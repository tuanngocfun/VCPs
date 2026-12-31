"""Sensor-free, linear and nonlinear baselines. Fits only use the training set."""
import time

import numpy as np
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from eval.review_io import SEEDS, load_v0, output, save_cases, test_sets, write_json
from models.review_geometry import project_to_paper_line
from physics.so3_utils import FACE_NORMALS_NP, rot6d_to_mat_np


def run_a():
    tr = load_v0("physink", "train")
    targets = tr["z_true"][..., :2]
    tests = test_sets("a")
    time_mask = tr["contact_mask"].mean(axis=0) > .5
    print("train-majority contact indices", np.flatnonzero(time_mask))
    for split, ds in tests.items():
        n = len(ds["z_true"])
        xy = np.broadcast_to(targets.mean(axis=0), (n, *targets.shape[1:]))
        cm = np.broadcast_to(time_mask, xy.shape[:2])
        for name, pred, contact in [
            ("zero", np.zeros_like(xy), np.ones_like(cm)), ("clock", xy, cm),
            ("geometry", project_to_paper_line(ds["obs_vision"], xy), cm),
        ]:
            save_cases("a", split, name, 0, xy=pred, contact=contact)

    def features(ds, mode):
        x = ds["obs_vision"] if mode == "video" else np.concatenate([ds["obs_vision"], ds["obs_audio"]], axis=2)
        return x.reshape(len(x), -1).astype("float64")

    for mode in ["video", "av"]:
        x = features(tr, mode)
        y = np.concatenate([targets.reshape(len(x), -1), tr["contact_mask"]], axis=1)
        model = make_pipeline(StandardScaler(), Ridge(alpha=10.)).fit(x, y)
        for split, ds in tests.items():
            yhat = model.predict(features(ds, mode))
            save_cases("a", split, "ridge_" + mode, 0,
                       xy=yhat[:, :128].reshape(-1, 64, 2), contact=yhat[:, 128:] > .5)


def orientation(rel):
    # Rank the six body faces by vertical component at measured release.
    normal_z = rot6d_to_mat_np(rel[:, :6].astype(float))[:, 2, :] @ FACE_NORMALS_NP.T
    return np.argsort(-normal_z, axis=1)


def ranked_baseline(train, rel, stratify):
    """Laplace-smoothed S1 frequencies for the *rank* of the landing face.

    Coarse height thresholds are midpoints between the training generator's
    disjoint release ranges. No true regime or observed bounce count is used.
    """
    def group(x):
        return np.digitize(x[:, 6], [.046, .1425]) if stratify else np.zeros(len(x), int)

    orders = orientation(train["obs_release"])
    ranks = (orders == train["face_true"][:, None]).argmax(1)
    counts = np.ones((3, 6))
    np.add.at(counts, (group(train["obs_release"]), ranks), 1)
    rank_p = counts / counts.sum(1, keepdims=True)
    return np.take_along_axis(rank_p[group(rel)], np.argsort(orientation(rel), axis=1), axis=1)


def run_b():
    train = load_v0("dicechaos", "train")
    tests = test_sets("b")
    timing = []
    for split, ds in tests.items():
        x = ds["obs_release"]
        for name, p in [("uniform", np.full((len(x), 6), 1/6)),
                        ("rank", ranked_baseline(train, x, False)),
                        ("rank_height", ranked_baseline(train, x, True))]:
            save_cases("b", split, name, 0, probs=p)

    def features(ds, mode):
        imp = ds["obs_impacts"].reshape(len(ds["obs_impacts"]), -1)
        rel = ds["obs_release"]
        return {"release": rel, "impact": imp, "joint": np.column_stack([rel, imp])}[mode].astype(float)

    for mode in ("release", "impact", "joint"):
        x = features(train, mode)
        for name, make, seeds in [
            ("logit", lambda s: LogisticRegression(C=1., max_iter=500), [0]),
            ("knn", lambda s: KNeighborsClassifier(n_neighbors=100), [0]),
            ("trees", lambda s: ExtraTreesClassifier(n_estimators=160, min_samples_leaf=12,
                                                      n_jobs=2, random_state=s), SEEDS),
            ("mlp", lambda s: MLPClassifier(hidden_layer_sizes=(128, 64), batch_size=256,
                                             max_iter=80, early_stopping=True, n_iter_no_change=8,
                                             random_state=s), SEEDS),
        ]:
            for seed in seeds:
                start = time.monotonic()
                clf = make_pipeline(StandardScaler(), make(seed)).fit(x, train["face_true"])
                record = dict(model=name+"_"+mode, seed=seed, fit_sec=round(time.monotonic()-start, 4))
                for split, ds in tests.items():
                    p = clf.predict_proba(features(ds, mode))
                    # One uniform pseudo-neighbor prevents undefined log scores.
                    if name == "knn":
                        p = (100*p + 1/6) / 101
                    save_cases("b", split, name+"_"+mode, seed, probs=p)
                timing.append(record)
                print(record)
    write_json(output() / "timing_b.json", timing)


if __name__ == "__main__":
    run_b()
    run_a()
