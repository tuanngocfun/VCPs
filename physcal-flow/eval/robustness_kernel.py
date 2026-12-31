"""Post-hoc OnHW kernel ridge benchmark on CPU, run as eval.robustness_kernel.

The supplied validation partition is scored only after selection and refitting.
Gaps are applied to camera tracks before computing any features. The shuffle
control measures sensitivity to a mismatched pen recording for a fixed camera.
"""

import hashlib
import json
import os
import time
from itertools import product

import numpy as np
import torch
from scipy.linalg import solve
from threadpoolctl import threadpool_limits

from eval.review_io import output, sibling, write_json
from eval.review_scores import csv_file, paired_effect
from models import robustness_real as real

STEPS = np.rint(np.linspace(0, 99, 20)).astype(int)
GAMMAS = (.125, .5, 2.)
CAMERA_WEIGHTS = (0., .25, .5, .75, 1.)
ALPHAS = (.01, .1, 1.)
SPLIT_SEED, TUNE_GAP_SEED, SHUFFLE_SEED = 513401, 513402, 513403


def split_train(data):
    """Partition recording IDs once, keeping all their views on the same side."""
    ids = np.random.default_rng(SPLIT_SEED).permutation(np.unique(data["group"]))
    cut = round(.8 * len(ids))
    if not 0 < cut < len(ids):
        raise ValueError("Too few training recordings")
    train = np.isin(data["group"], ids[:cut])

    def subset(keep):
        d = {k: data[k][keep] for k in ("camera", "imu", "target")}
        # recording_mse expects dense group IDs starting at zero.
        d["group"] = np.unique(data["group"][keep], return_inverse=True)[1].ravel()
        return d

    return subset(train), subset(~train)


def features(data, starts=None):
    camera = torch.as_tensor(data["camera"], dtype=torch.float32)
    if starts is not None:
        camera = real.interrupt(camera, torch.as_tensor(starts))
    return np.concatenate((real.video_features(camera).numpy(), data["imu"]), axis=-1).astype(float)


def prepare(data):
    """Fit channel z-scores and per-position target prior on this partition only."""
    counts = np.bincount(data["group"])
    weights = len(data["group"]) / (len(counts) * counts[data["group"]])
    x = features(data)
    mean = np.average(x.mean(1), weights=weights, axis=0)
    var = np.average(((x - mean)**2).mean(1), weights=weights, axis=0)
    prior = np.average(data["target"], axis=0, weights=weights)
    model = dict(mean=mean, scale=np.maximum(np.sqrt(var), 1e-6), prior=prior, steps=STEPS)
    model["support"] = standardize(x, model)
    residual = (data["target"] - prior).reshape(len(x), -1)
    return model, residual, weights


def standardize(x, model):
    return (x[:, model["steps"]] - model["mean"]) / model["scale"]


def distances(x, y):
    """Two matrices of mean squared distances, normalized by modality width."""
    def block(cols):
        a = np.ascontiguousarray(x[..., cols].reshape(len(x), -1))
        b = a if x is y else np.ascontiguousarray(y[..., cols].reshape(len(y), -1))
        sq = a @ b.T
        sq *= -2
        sq += (a * a).sum(1)[:, None]
        sq += (b * b).sum(1)[None, :]
        np.maximum(sq, 0, out=sq)
        if x is y:
            np.fill_diagonal(sq, 0.)
        sq /= a.shape[1]
        return sq
    return block(slice(0, 4)), block(slice(4, None))


def kernel(d, gamma, camera_weight):
    k = camera_weight * d[0] + (1. - camera_weight) * d[1]
    k *= -gamma
    return np.exp(k, out=k)


def fit_dual(gram, residual, weights, alpha):
    """Weighted kernel ridge, solving (K + alpha W^-1) B = Y with Cholesky."""
    a = gram.copy(order="F")
    a[np.diag_indices_from(a)] += alpha / weights
    return solve(a, residual, assume_a="pos", overwrite_a=True, check_finite=False)


def evaluate(k, dual, prior, data):
    pred = prior + (k @ dual).reshape(-1, 100, 2)
    return real.recording_mse(pred, data["target"], data["group"])


def select(train):
    """Use one clean and one interrupted rendering of each internal holdout view."""
    sub, held = split_train(train)
    model, residual, weights = prepare(sub)
    x = model["support"]
    fit_d = distances(x, x)
    starts = real.gap_starts(held["group"], np.random.default_rng(TUNE_GAP_SEED))
    held_d = {key: distances(standardize(features(held, gap), model), x)
              for key, gap in (("clean", None), ("burst", starts))}
    grid = []
    for gamma, w in product(GAMMAS, CAMERA_WEIGHTS):
        k_train = kernel(fit_d, gamma, w)
        k_test = {key: kernel(d, gamma, w) for key, d in held_d.items()}
        for alpha in ALPHAS:
            dual = fit_dual(k_train, residual, weights, alpha)
            mse = {key: float(evaluate(k, dual, model["prior"], held).mean())
                   for key, k in k_test.items()}
            grid.append(dict(gamma=gamma, camera_weight=w, alpha=alpha,
                             clean_mse=mse["clean"], burst_mse=mse["burst"],
                             objective=.5 * (mse["clean"] + mse["burst"])))
        print("Internal grid", len(grid), "settings evaluated", flush=True)
    best = min(grid, key=lambda r: r["objective"])
    for row in grid:
        row["selected"] = row is best
    counts = {k: dict(views=len(d["group"]), recordings=len(np.unique(d["group"])))
              for k, d in (("fit", sub), ("tune", held))}
    return best, grid, counts


def refit(train, best):
    model, residual, weights = prepare(train)
    x = model["support"]
    model.update({name: best[name] for name in ("gamma", "camera_weight", "alpha")})
    gram = kernel(distances(x, x), model["gamma"], model["camera_weight"])
    model["dual"] = fit_dual(gram, residual, weights, model["alpha"])
    return model


def shuffled_donors(groups):
    """Assign one other complete IMU recording to all camera views in a group."""
    ids, first = np.unique(groups, return_index=True)
    if len(ids) < 2 or not np.array_equal(ids, np.arange(len(ids))):
        raise ValueError("Expected at least two contiguous recording IDs")
    order = np.random.default_rng(SHUFFLE_SEED).permutation(ids)
    donor = np.empty_like(ids)
    donor[order] = np.roll(order, 1)
    return donor, first[donor[groups]]


def predict(model, val, starts):
    donor, rows = shuffled_donors(val["group"])
    cases = {}
    for condition, gap in (("clean", None), ("burst", starts)):
        x = standardize(features(val, gap), model)
        for shuffle in (False, True):
            if shuffle:
                x[..., 4:] = x[rows, :, 4:]
            k = kernel(distances(x, model["support"]), model["gamma"], model["camera_weight"])
            key = ("shuffled_" if shuffle else "") + condition
            cases[key] = evaluate(k, model["dual"], model["prior"], val)
    return cases, donor


def check_reference(stage, meta, val, starts):
    """Never compare rows solely on the basis of a matching array length."""
    manifest = json.loads((stage / "real_manifest.json").read_text())
    for split in ("train", "val"):
        if manifest[split]["sha256"] != meta[split]["sha256"]:
            raise ValueError("OnHW input files differ from the reference run")
    if manifest["burst_length"] != real.GAP or manifest["gap_seed"] != real.GAP_SEED:
        raise ValueError("Different camera gap design")
    with np.load(stage / "real_groups.npz", allow_pickle=False) as saved:
        for key, current in (("recording_id", np.unique(val["target_id"])),
                             ("view_group", val["group"]), ("gap_start_by_view", starts)):
            if not np.array_equal(saved[key], current):
                raise ValueError(f"Reference mismatch in {key}")


def summaries(cases, stage, n_views):
    """Bootstrap paired recording errors, crossing seeds for the neural comparison."""
    n = len(cases["clean"])
    rng = np.random.default_rng(real.BOOT_SEED)
    weights = rng.multinomial(n, np.full(n, 1/n), size=real.BOOT) / n
    losses = {("kernel", key): x[None] for key, x in cases.items()}
    for name, seeds in (("ridge_fusion", [0]), ("robust", real.SEEDS)):
        loaded = []
        for seed in seeds:
            with np.load(stage / f"real_cases_{name}_{seed}.npz", allow_pickle=False) as f:
                loaded.append({c: f[c] for c in real.CONDITIONS})
        for c in real.CONDITIONS:
            losses[name, c] = np.stack([fit[c] for fit in loaded])

    scores, comparisons = [], []
    for (model, condition), fits in losses.items():
        if fits.shape[1:] != (n, 2) or not np.isfinite(fits).all() or (fits < 0).any():
            raise ValueError(f"Invalid recording losses for {model}, {condition}")
        per_fit = [real.metrics(x) for x in fits]
        scores.append(dict(model=model, condition=condition, fits=len(fits), views=n_views, recordings=n,
                           **{k: np.mean([s[k] for s in per_fit]) for k in per_fit[0]}))

    def contrast(first, second):
        a, b = [losses[key].sum(axis=2) for key in (first, second)]
        effect = paired_effect(a, b, weights, "a", rng)
        comparisons.append(dict(first=first[0], first_condition=first[1], second=second[0],
                                second_condition=second[1], metric="rmse", recordings=n, **effect))

    for c in real.CONDITIONS:
        contrast(("kernel", c), ("ridge_fusion", c))
        contrast(("kernel", c), ("robust", c))
        contrast(("kernel", "shuffled_" + c), ("kernel", c))
    contrast(("kernel", "burst"), ("kernel", "clean"))
    return scores, comparisons


def main():
    start = time.monotonic()
    dest = output()
    dest.mkdir(parents=True, exist_ok=True)
    threads = min(3, max(1, int(os.environ.get("SLURM_CPUS_PER_TASK", 1))))
    torch.set_num_threads(threads)
    train, val, meta = real.load_data()
    stage_name = os.environ.get("REAL_STAGE", "loop-005_real")
    stage = sibling(stage_name)
    with threadpool_limits(limits=threads, user_api="blas"):
        best, grid, counts = select(train)
        csv_file("kernel_grid.csv", grid)
        print("Selected on grouped train split", best, flush=True)
        model = refit(train, best)
        model_path = dest / "kernel_model.npz"
        np.savez_compressed(model_path, **model)
        starts = real.gap_starts(val["group"], np.random.default_rng(real.GAP_SEED))
        check_reference(stage, meta, val, starts)
        cases, donor = predict(model, val, starts)
        scores, differences = summaries(cases, stage, len(val["target"]))
    np.savez_compressed(dest / "kernel_cases.npz", recording_id=np.unique(val["target_id"]),
                        sensor_donor_group=donor, **cases)
    csv_file("kernel_scores.csv", scores)
    csv_file("kernel_contrasts.csv", differences)
    meta.update(
        study="Post-hoc OnHW control on the existing validation partition, one writer",
        reference_loop=stage_name, threads=threads, selected=best, internal_groups=counts,
        split_seed=SPLIT_SEED, tune_gap_seed=TUNE_GAP_SEED, gap_seed=real.GAP_SEED,
        gap_length=real.GAP, shuffle_seed=SHUFFLE_SEED, steps=STEPS.tolist(),
        grid_size=len(grid), criterion="Equal mean of clean and burst per-recording coordinate MSE",
        grid_order="gamma, camera_weight, alpha ascending, first minimum breaks ties",
        design="80/20 recording split of train. Refit all learned quantities on full train after selection.",
        standardization="Fit-only channel means and population SD at all 100 times. Equal recording weights.",
        target="Subtract fit-only mean trajectory, then predict all 100 normalized XY pairs.",
        kernel="exp(-gamma * (camera_weight * camera_MSD + (1 - camera_weight) * pen_MSD))",
        predictors="4 camera channels (centroid and population spread) and 13 pen channels at 20 steps",
        weighting="Mean squared distance per modality. Each recording receives equal total training weight.",
        corruption="Fit on clean data. Interpolate 25 missing camera steps before extracting features.",
        shuffle="One fixed cyclic derangement of pen recordings shared across views and conditions.",
        units="Normalized target coordinates. RMSE is sqrt(mean squared radial distance).",
        intervals="Paired recording percentiles, crossed with robust fit seeds. Conditional on kernel fit, "
                  "gap and shuffle. No selection, multiple-comparison or writer uncertainty.",
        bootstrap_repetitions=real.BOOT, bootstrap_seed=real.BOOT_SEED, robust_seeds=real.SEEDS,
        model_sha256=hashlib.sha256(model_path.read_bytes()).hexdigest(),
        elapsed_seconds=round(time.monotonic() - start, 3),
    )
    write_json(dest / "kernel_manifest.json", meta)
    print(scores, flush=True)


if __name__ == "__main__":
    main()
