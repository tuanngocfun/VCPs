"""Held-out tablet groups. Separation of masked XY and pressure-proxy tasks."""
import hashlib
import json

import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import uniform_filter1d
from sklearn.ensemble import ExtraTreesClassifier, ExtraTreesRegressor
from sklearn.linear_model import Ridge, LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from eval.review_io import sibling, output, write_json
from eval.review_scores import csv_file
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap

SEED = 7259120


def folds(groups):
    ids = np.unique(groups)
    labels = np.random.default_rng(SEED).permutation(len(ids)) % 5
    return labels[np.searchsorted(ids, groups)]


def hide(xy, times, width):
    """Only observed points and timestamps enter the design and interpolators."""
    left = (xy.shape[1]-width)//2
    missing = np.arange(left, left+width)
    keep = np.r_[left-8:left, left+width:left+width+8]
    obs = xy[:, keep].astype(float)
    clock = times[:, keep].astype(float)
    u = (times[:, missing]-clock[:, 7:8])/(clock[:, 8:9]-clock[:, 7:8])
    linear = obs[:, 7:8]+(obs[:, 8:9]-obs[:, 7:8])*u[..., None]
    features = np.column_stack(((obs-obs[:, 7:8]).reshape(len(obs), -1),
                                np.diff(clock, axis=1), u))
    predictions = {"linear": linear}
    for name, interp in (("cubic", CubicSpline), ("pchip", PchipInterpolator)):
        predictions[name] = np.stack([interp(t, x)(q) for t, x, q in zip(clock, obs, times[:, missing])])
    return missing, features, predictions


def position(data):
    xy, t = data["xy"], data["time_ms"]
    groups, task = data["cluster_id"], data["task_id"]
    split = folds(groups)
    scores, pairs, saved = [], [], {}
    for width in (2, 8, 24):
        ids, x, pred = hide(xy, t, width)
        base = pred["linear"]
        residual = (xy[:, ids]-base).reshape(len(x), -1)
        for name in ("ridge", "trees"):
            pred[name] = np.empty_like(base)
            for f in range(5):
                tr, te = split != f, split == f
                model = (make_pipeline(StandardScaler(), Ridge(alpha=10)) if name == "ridge"
                         else ExtraTreesRegressor(n_estimators=48, min_samples_leaf=8,
                                                  max_features=.6, random_state=SEED, n_jobs=2))
                model.fit(x[tr], residual[tr])
                pred[name][te] = base[te]+model.predict(x[te]).reshape(-1, width, 2)
        losses = {k: ((y-xy[:, ids])**2).sum(2).mean(1) for k, y in pred.items()}
        saved.update({f"{k}_{width}": v for k, v in losses.items()})
        for dataset, use in (("spirals", task < 2), ("stationary", task == 2)):
            clusters = np.unique(groups[use])
            draws = np.random.default_rng(SEED+1).integers(len(clusters), size=(4000, len(clusters)))
            case = {k: np.array([v[use & (groups == g)].mean() for g in clusters]) for k,v in losses.items()}
            info = dict(subset=dataset, gap=width, windows=int(use.sum()), groups=len(clusters),
                        median_span_ms=np.median(t[use, ids[-1]+1]-t[use, ids[0]-1]))
            est = {k: np.sqrt(v.mean()) for k,v in case.items()}
            sim = {k: np.sqrt(v[draws].mean(1)) for k,v in case.items()}
            for k in est:
                lo, hi = np.quantile(sim[k], [.025, .975])
                scores.append(dict(**info, model=k, rmse=est[k], lo=lo, hi=hi))
                for ref in ("linear", "cubic", "pchip"):
                    if ref == k:
                        continue
                    lo, hi = np.quantile(sim[k]-sim[ref], [.025, .975])
                    pairs.append(dict(**info, first=k, second=ref, delta=est[k]-est[ref], lo=lo, hi=hi,
                                      groups_won=int((case[k]<case[ref]).sum())))
        print("Scored gap", width, flush=True)
    csv_file("tablet_xy.csv", scores)
    csv_file("tablet_xy_contrasts.csv", pairs)
    np.savez_compressed(output()/"tablet_cases.npz", fold=split, groups=groups, task=task, **saved)


def motion(xy, t):
    """Only local displacement magnitudes and sample intervals, no absolute position."""
    dist = np.linalg.norm(np.diff(xy.astype(float), axis=1), axis=-1)
    dt = np.diff(t.astype(float), axis=1)
    def smooth(a):
        padded = np.pad(a, ((0,0),(1,0)), mode="edge")
        return np.stack([uniform_filter1d(padded, w, axis=1, mode="nearest")
                         for w in (1, 5, 17, 41)], axis=-1)
    return smooth(dt), np.concatenate([smooth(np.log1p(dist)), smooth((dist==0.).astype(float)),
                                       smooth(np.log1p(dist/dt))], axis=-1)


def pressure(data):
    take = data["task_id"] == 2
    y, xy, t, groups = [data[k][take] for k in ("contact", "xy", "time_ms", "cluster_id")]
    split = folds(groups)
    clock, features = motion(xy, t)
    pred = {"positive": np.ones_like(y)}
    for name, source in (("clock", clock), ("logistic", features), ("trees", features)):
        p = np.empty_like(y)
        for f in range(5):
            tr, te = split != f, split == f
            model = (ExtraTreesClassifier(n_estimators=48, min_samples_leaf=100, class_weight="balanced",
                                          n_jobs=2, random_state=SEED) if name == "trees" else
                     make_pipeline(StandardScaler(), LogisticRegression(class_weight="balanced", max_iter=500)))
            design = source.reshape(len(y), y.shape[1], -1)
            model.fit(design[tr].reshape(-1, design.shape[-1]), y[tr].ravel())
            p[te] = model.predict(design[te].reshape(-1, design.shape[-1])).reshape(-1, y.shape[1])
        pred[name] = p
    scores, comparisons = [], []
    for subset, use in (("all", np.ones(len(y), bool)), ("mixed", y.any(1) & ~y.all(1))):
        stats = {k: case_stats(xy[use], v[use], xy[use], y[use]) for k, v in pred.items()}
        for k, s in stats.items():
            m = {name:v for name,v in aggregate(s).items() if "rmse" not in name}
            scores.append(dict(subset=subset, model=k, groups=len(np.unique(groups[use])),
                               windows=int(use.sum()), **m))
            if k != "positive":
                diff = paired_bootstrap(s, stats["positive"], clusters=groups[use], seed=SEED+2)
                comparisons.append(dict(subset=subset, first=k, second="positive", **diff["lift_f1"]))
    csv_file("tablet_pressure.csv", scores)
    csv_file("tablet_pressure_contrasts.csv", comparisons)


def main():
    path = sibling("loop-004_tablet")/"tablet.npz"
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    assert digest == json.loads(path.with_suffix(".json").read_text())["sha256"]
    with np.load(path, allow_pickle=False) as f:
        data = dict(f)
    position(data)
    pressure(data)
    write_json(output()/"writers.json", dict(sha256=digest, seed=SEED, folds=5, gaps=[2,8,24],
        grouping="Deduplicated, file-linked groups, disjoint folds within each task",
        xy="Central samples, eight known neighbors on each side. Equal group MSE before square root.",
        pressure="Task 2 only. Pressure > 0 proxy. Pooled frame scores and inclusive two-sample events.",
        bootstrap="4000 paired group draws of out-of-fold scores. Conditional on fits and folds."))


if __name__ == "__main__":
    main()
