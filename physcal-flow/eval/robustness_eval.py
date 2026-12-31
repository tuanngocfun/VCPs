"""Evaluate frozen PhysInk video models and the training-set clock on CPU.

Run python -B -m eval.robustness_eval in a Slurm allocation with RESULTS_DIR.
The primary comparison is robust minus random on all tracked stress clips.
For UJI the endpoint is contact-frame radial RMSE in simulated mm. Its timing,
lift, camera, and tracking metrics describe the simulator, not human sensors.
"""

from __future__ import annotations

import csv
import hashlib
import json
import os

import numpy as np

from eval.review_io import load_v0, output, sibling, write_json
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap

REPETITIONS = 4000
BOOT_SEED = 812417
PAIRS = (
    ("robust", "random"), ("robust", "clock"), ("clean", "clock"),
    ("random", "clean"), ("mix", "random"), ("retime", "mix"),
    ("robust", "retime"), ("robust_only", "robust"),
)


def _generated(loop, split):
    folder = sibling(loop)
    path = folder / f"{split}.npz"
    metadata = json.loads((folder / f"{split}.json").read_text())
    if hashlib.sha256(path.read_bytes()).hexdigest() != metadata["sha256"]:
        raise ValueError(f"Unexpected digest for {path}")
    with np.load(path, allow_pickle=False) as data:
        ds = dict(data)
    if split == "uji":
        if len(ds["writer_id"]) != metadata["n"] or len(np.unique(ds["writer_id"])) != metadata["writers"]:
            raise ValueError("UJI writer or sample count mismatch")
    elif len(ds["z_true"]) != 900:
        raise ValueError("The primary stress set must have 900 independent cases")
    return ds, metadata["sha256"]


def input_masks(ds):
    """The v0 split has all supplied keypoints. New sets have two paired views."""
    shape = (*ds["obs_vision"].shape[:2], 2)
    if "visible" not in ds and "tracked" not in ds:
        return {"full": np.ones(shape, bool)}
    masks = {k: ds[k] for k in ("visible", "tracked")}
    if any(m.dtype != bool or m.shape != shape for m in masks.values()):
        raise ValueError("Expected boolean keypoint masks [N,T,2]")
    if np.any(masks["tracked"] & ~masks["visible"]):
        raise ValueError("Tracked keypoints must be visible")
    return masks


def evaluate_view(ds, mask, clock, checkpoints, predict):
    """Pass only usable keypoints to predict, before interpolation and normalization."""
    truth = ds["z_true"][..., :2]
    labels = ds["contact_mask"]
    vis = np.where(np.repeat(mask, 2, axis=-1), ds["obs_vision"], 0.)
    xy, contact = clock
    fits = {"clock": {0: case_stats(np.broadcast_to(xy, truth.shape),
                                   np.broadcast_to(contact, labels.shape), truth, labels)}}
    for arm, paths in checkpoints.items():
        fits[arm] = {}
        for seed, path in paths.items():
            xy, contact = predict(path, vis, mask)
            fits[arm][seed] = case_stats(xy, contact, truth, labels)
    return fits


def _select(fits, rows):
    return [{key: values[rows] for key, values in fits[seed].items()} for seed in sorted(fits)]


def _summary(scores):
    """Average nonlinear metrics across fits, keeping singleton SD undefined."""
    out = {"fits": len(scores)}
    for metric in scores[0]:
        values = [s[metric] for s in scores]
        valid = None not in values
        out[metric] = float(np.mean(values)) if valid else None
        out[metric + "_sd"] = float(np.std(values, ddof=1)) if valid and len(values) > 1 else None
    return out


def _paired(first, second, rows, clusters):
    if len(first) > 1 and len(second) > 1 and first.keys() != second.keys():
        raise ValueError("Both models must have the same training seeds")
    return paired_bootstrap(
        _select(first, rows), _select(second, rows), clusters=clusters[rows],
        seed=BOOT_SEED, repetitions=REPETITIONS,
    )


def _save_cases(path, views, clusters, affected):
    # Columns are clips in the original dataset order. Rows identify fitted models.
    flat = [(arm, seed, stats) for arm, fits in views.items() for seed, stats in fits.items()]
    np.savez_compressed(
        path, model=np.array([x[0] for x in flat]), seed=np.array([x[1] for x in flat]),
        cluster_id=clusters, affected=affected, case_id=np.arange(len(clusters)),
        **{k: np.stack([stats[k] for _, _, stats in flat]) for k in flat[0][2]},
    )


def score_split(split, ds, clock, checkpoints, predict, tables, dest):
    n = len(ds["z_true"])
    clusters = ds["writer_id"] if split == "uji" else np.arange(n)
    masks = input_masks(ds)
    if (split in ("stress", "uji")) != ("tracked" in masks):
        raise ValueError(f"Unexpected mask design for {split}")
    subsets = {"all": np.ones(n, bool)}
    if "tracked" in masks:
        # Include a clip only if a burst actually removed a visible keypoint.
        subsets["affected"] = (masks["visible"] & ~masks["tracked"]).any(axis=(1, 2))
    views = {}
    for mask_name, mask in masks.items():
        fits = evaluate_view(ds, mask, clock, checkpoints, predict)
        views[mask_name] = fits
        _save_cases(dest / f"cases_{split}_{mask_name}.npz", fits, clusters,
                    subsets.get("affected", np.zeros(n, bool)))
        if split == "uji":
            for writer in np.unique(clusters):
                rows = clusters == writer
                for model, arm in fits.items():
                    scores = [aggregate(stats) for stats in _select(arm, rows)]
                    tables["uji_writers"].append(dict(
                        split=split, mask=mask_name, writer_id=int(writer), n=int(rows.sum()),
                        model=model, **_summary(scores)))

    for group, rows in subsets.items():
        if not rows.any():
            continue
        info = dict(split=split, group=group, n=int(rows.sum()),
                    n_units=len(np.unique(clusters[rows])), unit="writer" if split == "uji" else "clip")
        for mask_name, fits in views.items():
            for model, arm in fits.items():
                key = dict(**info, model=model, mask=mask_name)
                scores = [aggregate(stats) for stats in _select(arm, rows)]
                for seed, score in zip(sorted(arm), scores):
                    tables["seeds"].append(dict(**key, seed=seed, **score))
                tables["scores"].append(dict(**key, **_summary(scores)))

        def compare(a, b, left, right):
            effects = _paired(views[left][a], views[right][b], rows, clusters)
            for metric, values in effects.items():
                tables["contrasts"].append(dict(
                    **info, first=a, second=b, first_mask=left, second_mask=right,
                    metric=metric, **values))

        for mask_name in masks:
            for a, b in PAIRS if group == "all" else PAIRS[:1]:
                compare(a, b, mask_name, mask_name)
        if "tracked" in masks:
            for model in checkpoints:
                compare(model, model, "tracked", "visible")
    print(f"Scored {split} with {n} clips and {len(np.unique(clusters))} units", flush=True)


def main():
    import torch
    from threadpoolctl import threadpool_limits
    from models.robustness_train import ARMS, SEEDS, predict

    torch.set_num_threads(min(3, int(os.environ.get("SLURM_CPUS_PER_TASK", 1))))
    dest = output()
    dest.mkdir(parents=True, exist_ok=True)
    train = load_v0("physink", "train")
    clock = (train["z_true"][..., :2].mean(0), train["contact_mask"].mean(0) > .5)
    directory = sibling("loop-002_fit")
    paths = {arm: {s: directory / f"{arm}_{s}.pt" for s in SEEDS} for arm in ARMS}
    manifest = {
        "seeds": list(SEEDS), "clock_seed_placeholder": 0,
        "checkpoint_sha256": {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                              for arm in paths.values() for p in arm.values()},
        "bootstrap_seed": BOOT_SEED, "bootstrap_repetitions": REPETITIONS,
        "interval": "95% paired percentile, crossed seeds and clips or UJI writers, first minus second",
        "primary": "stress tracked all, robust minus random, radial RMSE in simulated mm",
        "uji": "Contact RMSE in simulated mm. Timing, lifts, pose and sensor channels are synthetic.",
        "affected": "A burst removed at least one naturally visible keypoint in the clip.",
        "event_tolerance_frames": 2,
    }
    tables = {k: [] for k in ("seeds", "scores", "contrasts", "uji_writers")}
    with threadpool_limits(limits=1, user_api="blas"):
        for split in ("val_id", "test_oom", "stress", "uji"):
            if split in ("val_id", "test_oom"):
                ds = load_v0("physink", split)
            else:
                loop = "loop-003_stress" if split == "stress" else "loop-004_replay"
                ds, manifest[split + "_sha256"] = _generated(loop, split)
            score_split(split, ds, clock, paths, predict, tables, dest)
    for name, rows in tables.items():
        with (dest / f"{name}.csv").open("w", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    write_json(dest / "evaluation.json", manifest)


if __name__ == "__main__":
    main()
