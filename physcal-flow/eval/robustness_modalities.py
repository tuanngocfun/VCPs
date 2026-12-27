"""Refit tuned single-modality OnHW kernels and reproduce the joint benchmark.

Run python -B -m eval.robustness_modalities inside a CPU Slurm allocation.
Only training-split grid scores determine hyperparameters. The validation cases
are reused for descriptive paired comparisons on the original recording order.
"""

import csv
import hashlib
import json
import os
from itertools import product

import numpy as np
import torch
from threadpoolctl import threadpool_limits

from eval import robustness_kernel as k
from eval.review_io import output, sibling, write_json
from eval.review_scores import csv_file
from models import robustness_real as real

PARAMS = ("gamma", "camera_weight", "alpha")
MODALITIES = {"kernel_pen": 0., "kernel_video": 1.}


def settings(path, reference, train):
    """Read the existing train-only grid. Break rounding ties at full precision."""
    keys = (*PARAMS, "objective", "clean_mse", "burst_mse")
    with path.open(newline="") as handle:
        rows = [{name: float(row[name]) for name in keys} for row in csv.DictReader(handle)]
    expected = list(product(k.GAMMAS, k.CAMERA_WEIGHTS, k.ALPHAS))
    if [tuple(row[p] for p in PARAMS) for row in rows] != expected:
        raise ValueError("Unexpected kernel grid or grid order")
    if any(not np.isfinite(list(row.values())).all()
           or abs(row["objective"] - .5 * (row["clean_mse"] + row["burst_mse"])) > 1.1e-8
           for row in rows):
        raise ValueError("Invalid internal grid objective")
    best = reference["selected"]
    winner = next(row for row in rows if all(row[p] == best[p] for p in PARAMS))
    if winner["objective"] != min(row["objective"] for row in rows):
        raise ValueError("Saved joint kernel is inconsistent with the grid")
    selected = {"kernel_fusion": {key: best[key] for key in keys}}
    replayed = False
    for name, w in MODALITIES.items():
        candidates = [row for row in rows if row["camera_weight"] == w]
        values = sorted(r["objective"] for r in candidates)
        if values[0] == values[1] and not replayed:
            _, rows, _ = k.select(train)
            replayed = True
            candidates = [row for row in rows if row["camera_weight"] == w]
        choice = min(candidates, key=lambda row: row["objective"])
        selected[name] = {key: choice[key] for key in keys}
    return selected, replayed


def compare(losses, selected, views):
    """Use identical recording resamples for every model and both gap conditions."""
    n = len(losses["kernel_fusion", "clean"])
    rng = np.random.default_rng(real.BOOT_SEED)
    weights = rng.multinomial(n, np.full(n, 1/n), size=real.BOOT) / n
    scores, contrasts, samples, estimates = [], [], {}, {}
    for key, mse in losses.items():
        name, condition = key
        if mse.shape != (n, 2) or not np.isfinite(mse).all() or (mse < 0).any():
            raise ValueError(f"Unexpected case losses for {key}")
        metrics = real.metrics(mse)
        estimates[key] = metrics["rmse"]
        samples[key] = np.sqrt(weights @ mse.sum(axis=1))
        lo, hi = np.quantile(samples[key], [.025, .975])
        scores.append(dict(model=name, condition=condition, recordings=n, views=views,
                           **{p: selected[name][p] for p in PARAMS}, **metrics,
                           rmse_lo=lo, rmse_hi=hi))

    def contrast(a, b):
        lo, hi = np.quantile(samples[a] - samples[b], [.025, .975])
        contrasts.append(dict(first=a[0], first_condition=a[1], second=b[0], second_condition=b[1],
                              metric="rmse", recordings=n, delta=estimates[a] - estimates[b],
                              cases_lo=lo, cases_hi=hi))

    for condition in real.CONDITIONS:
        for comparator in MODALITIES:
            contrast(("kernel_fusion", condition), (comparator, condition))
        contrast(("kernel_pen", condition), ("kernel_video", condition))
    for name in selected:
        contrast((name, "burst"), (name, "clean"))
    return scores, contrasts


def main():
    dest = output()
    dest.mkdir(parents=True, exist_ok=True)
    source = os.environ.get("KERNEL_STAGE", "loop-013_kernel")
    stage = sibling(source)
    reference = json.loads((stage / "kernel_manifest.json").read_text())
    threads = min(3, max(1, int(os.environ.get("SLURM_CPUS_PER_TASK", 1))))
    torch.set_num_threads(threads)
    train, val, meta = real.load_data()
    for split in ("train", "val"):
        if meta[split]["sha256"] != reference[split]["sha256"]:
            raise ValueError(f"Input digest mismatch for {split}")
    if (reference["split_seed"], reference["tune_gap_seed"], reference["steps"]) != (
            k.SPLIT_SEED, k.TUNE_GAP_SEED, k.STEPS.tolist()):
        raise ValueError("Different training split, inner gaps or feature times")
    starts = real.gap_starts(val["group"], np.random.default_rng(real.GAP_SEED))
    k.check_reference(sibling(reference["reference_loop"]), meta, val, starts)
    grid = stage / "kernel_grid.csv"
    losses = {}
    with threadpool_limits(limits=threads, user_api="blas"):
        selected, replayed = settings(grid, reference, train)
        for name, params in selected.items():
            model = k.refit(train, params)
            for condition, gap in (("clean", None), ("burst", starts)):
                x = k.standardize(k.features(val, gap), model)
                gram = k.kernel(k.distances(x, model["support"]), params["gamma"], params["camera_weight"])
                losses[name, condition] = k.evaluate(gram, model["dual"], model["prior"], val)
            print(name, params, flush=True)
        scores, contrasts = compare(losses, selected, len(val["group"]))

    differences = {}
    with np.load(stage / "kernel_cases.npz", allow_pickle=False) as previous:
        np.testing.assert_array_equal(previous["recording_id"], np.unique(val["target_id"]))
        for c in real.CONDITIONS:
            reproduced = losses["kernel_fusion", c]
            np.testing.assert_allclose(reproduced, previous[c], rtol=1e-8, atol=1e-10)
            differences[c] = float(np.max(np.abs(reproduced - previous[c])))
    np.testing.assert_allclose(losses["kernel_pen", "clean"], losses["kernel_pen", "burst"],
                               rtol=1e-10, atol=1e-12)
    csv_file("modalities_scores.csv", scores)
    csv_file("modalities_contrasts.csv", contrasts)
    meta.update(
        study="Post-hoc OnHW modality comparison on reused single-writer validation data",
        kernel_loop=source, kernel_grid_sha256=hashlib.sha256(grid.read_bytes()).hexdigest(),
        selected=selected, replayed_grid_for_ties=replayed, threads=threads,
        criterion="Internal grouped train split, equal clean and burst coordinate MSE",
        selection="Joint model searches all 45 settings. Each single modality searches 9 gamma/alpha "
                  "settings at its own fixed camera weight. Refit all three on complete training data.",
        split_seed=k.SPLIT_SEED, tune_gap_seed=k.TUNE_GAP_SEED, gap_seed=real.GAP_SEED,
        gap_length=real.GAP, fusion_max_abs_case_mse_difference=differences,
        pen_camera_gap_invariance_verified=True,
        bootstrap_repetitions=real.BOOT, bootstrap_seed=real.BOOT_SEED,
        intervals="Paired 95% recording percentiles conditional on fitted models and camera gap. "
                  "No training, writer or multiplicity adjustment.",
        units="Normalized target coordinates. Negative RMSE differences favor the first model.",
    )
    write_json(dest / "modalities.json", meta)
    print(scores, contrasts, flush=True)


if __name__ == "__main__":
    main()
