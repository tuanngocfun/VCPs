"""Release-cue sensitivity of the original S1 face-rank lookup. CPU only."""

from __future__ import annotations

import csv
import hashlib
import json
import os
from pathlib import Path

import numpy as np

from eval.review_io import MANIFEST, ROOT, load_v0, output, write_json
from models.review_controls import ranked_baseline
from physics.so3_utils import mat_to_rot6d_np, perturb_so3_np, rot6d_to_mat_np

SEED = 781923
DRAWS = 32
RESAMPLES = 4000
# Additional standard deviations in mm and degrees, applied to the observed cues.
NOISE = {"unchanged": (0, 0), "joint_1x": (4, 2), "joint_2x": (8, 4),
         "joint_4x": (16, 8), "height_4x": (16, 0), "angle_4x": (0, 8)}
MODELS = ("uniform", "rank_height", "refit")
SOLVERS = ("s2", "s3")
METRICS = ("brier", "nll")


def read_paired(folder: Path):
    """Check provenance and shared case order before using held-out labels."""
    meta = json.loads((folder / "paired_diagnostics.json").read_text())
    hashes, labels = {}, []
    obs = groups = None
    for solver in SOLVERS:
        path = folder / f"paired_{solver}.npz"
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != meta["files"][path.name]:
            raise ValueError(f"Paired input hash mismatch for {path.name}")
        hashes[path.name] = digest
        with np.load(path, allow_pickle=False) as f:
            rel, group, face = f["obs_release"], f["bounce_regime"], f["face_true"]
        if obs is None:
            obs, groups = rel, group
        elif not np.array_equal(obs, rel) or not np.array_equal(groups, group):
            raise ValueError("Mismatched solver release order or strata")
        if face.shape != (len(obs),) or face.dtype.kind not in "iu" or not np.isin(face, range(6)).all():
            raise ValueError(f"Invalid labels in {path.name}")
        labels.append(face)

    if obs.shape != (1500, 9) or not np.isfinite(obs).all() or groups.shape != (1500,):
        raise ValueError("Unexpected release observations")
    if not np.array_equal(np.bincount(groups), [500, 500, 500]):
        raise ValueError("Unexpected release stratum sizes")
    return obs, groups, np.column_stack(labels), hashes


def corrupt(obs, noise, height_mm, angle_deg):
    """Use shared standard normal variates across severities, leaving other cues intact."""
    result = obs.copy()
    if height_mm:
        result[:, 6] += noise[:, 0] * (height_mm / 1000.0)
    if angle_deg:
        rotation = rot6d_to_mat_np(obs[:, :6].astype(float))
        changed = perturb_so3_np(rotation, noise[:, 1:4], noise[:, 4] * np.deg2rad(angle_deg))
        result[:, :6] = mat_to_rot6d_np(changed)
    return result


def losses(probabilities, faces):
    """Return one Brier and NLL per release and solver."""
    p = np.asarray(probabilities, dtype=float)
    if p.shape != (len(faces), 6) or np.any(p <= 0) or not np.allclose(p.sum(1), 1):
        raise ValueError("Expected strictly positive normalized probabilities")
    hit = np.take_along_axis(p, faces, axis=1)
    brier = 1 + (p**2).sum(1, keepdims=True) - 2*hit
    return np.stack((brier, -np.log(hit)), axis=-1)


def simulate(train, obs, faces, draws=DRAWS, seed=SEED):
    """Average losses over draws before any resampling of held-out releases."""
    out = np.zeros((len(obs), len(NOISE), len(MODELS), len(SOLVERS), len(METRICS)))
    uniform = losses(np.full((len(obs), 6), 1/6), faces)
    original = {"obs_release": train["obs_release"], "face_true": train["face_true"]}
    train_rng, test_rng = map(np.random.default_rng, np.random.SeedSequence(seed).spawn(2))
    for draw in range(draws):
        # Each refit has the same number of training examples and pseudocounts.
        train_noise = train_rng.standard_normal((len(original["face_true"]), 5))
        test_noise = test_rng.standard_normal((len(obs), 5))
        for i, (height, angle) in enumerate(NOISE.values()):
            if i == 0 and draw:
                continue
            x = corrupt(obs, test_noise, height, angle)
            matched = {
                "obs_release": corrupt(original["obs_release"], train_noise, height, angle),
                "face_true": original["face_true"],
            }
            frozen = ranked_baseline(original, x, stratify=True)
            refit = ranked_baseline(matched, x, stratify=True)
            out[:, i, 1] += losses(frozen, faces)
            out[:, i, 2] += losses(refit, faces)
    out[:, 1:] /= draws
    out[:, :, 0] = uniform[:, None]
    if not np.array_equal(out[:, 0, 1], out[:, 0, 2]):
        raise ValueError("The unchanged refit differs from the original lookup")
    return out


def bootstrap(values, groups, repetitions=RESAMPLES, seed=SEED+1):
    """Use the same release counts for all methods, severities and solvers."""
    rng = np.random.default_rng(seed)
    pooled = np.zeros((repetitions, *values.shape[1:]))
    for g, name in enumerate(("low", "mid", "high")):
        data = values[groups == g]
        n = len(data)
        w = rng.multinomial(n, np.full(n, 1/n), size=repetitions) / n
        resampled = (w @ data.reshape(n, -1)).reshape(pooled.shape)
        pooled += resampled * (n / len(values))
        yield name, n, data.mean(0), resampled
    yield "all", len(values), values.mean(0), pooled


def summarize(values, groups):
    scores, contrasts = [], []
    for group, n, mean, boot in bootstrap(values, groups):
        for i, (scenario, (height, angle)) in enumerate(NOISE.items()):
            for s, solver in enumerate(SOLVERS):
                base = dict(solver=solver, group=group, n=n, scenario=scenario,
                            added_height_sd_mm=height, added_angle_sd_deg=angle,
                            draws=DRAWS if i else 1)
                for m, name in enumerate(MODELS):
                    row = dict(base, model=name)
                    for k, metric in enumerate(METRICS):
                        low, high = np.quantile(boot[:, i, m, s, k], [.025, .975])
                        row[metric] = mean[i, m, s, k]
                        row[metric+"_lo"], row[metric+"_hi"] = low, high
                    scores.append(row)
                # Compare forecasts at fixed noise, then quantify degradation
                # relative to the original lookup on the unmodified cues.
                pairs = [(1, i, 0), (2, i, 0), (2, i, 1)]
                if i:
                    pairs.extend([(1, 0, 1), (2, 0, 1)])
                for a, j, b in pairs:
                    for k, metric in enumerate(METRICS):
                        delta = mean[i, a, s, k] - mean[j, b, s, k]
                        dist = boot[:, i, a, s, k] - boot[:, j, b, s, k]
                        low, high = np.quantile(dist, [.025, .975])
                        contrasts.append(dict(base, first=MODELS[a], second=MODELS[b],
                                              second_scenario=list(NOISE)[j], metric=metric,
                                              delta=delta, lo=low, hi=high))
    return scores, contrasts


def check_archive(scores):
    """Check that unaltered records reproduce the original published aggregates."""
    with (ROOT / "results/review/scores_b.csv").open() as f:
        prior = {(r["split"], r["group"], r["model"]): r for r in csv.DictReader(f)}
    for r in scores:
        if r["scenario"] == "unchanged" and r["model"] != "refit":
            old = prior["fresh_"+r["solver"], r["group"], r["model"]]
            if any(abs(r[key] - float(old[key])) > 1e-7 for key in METRICS):
                raise ValueError(f"Unchanged scenario failed to match {old}")


def main():
    folder = Path(os.environ["PHYSCAL_PAIRED"])
    target = output()
    target.mkdir(parents=True, exist_ok=True)
    train = load_v0("dicechaos", "train")
    obs, groups, faces, hashes = read_paired(folder)
    values = simulate(train, obs, faces)
    scores, contrasts = summarize(values, groups)
    check_archive(scores)
    for filename, rows in (("dice_scores.csv", scores), ("dice_contrasts.csv", contrasts)):
        with (target / filename).open("w", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=rows[0].keys())
            writer.writeheader()
            writer.writerows(rows)

    np.savez_compressed(target / "dice_losses.npz", losses=values, release_group=groups,
                        scenarios=list(NOISE), models=MODELS, solvers=SOLVERS, metrics=METRICS)
    info = {
        "seed": SEED, "draws_per_corruption": DRAWS, "bootstrap": RESAMPLES,
        "bootstrap_seed": SEED+1, "n_releases": len(obs),
        "levels_extra_sd_mm_deg": NOISE, "n_train": len(train["face_true"]),
        "train_sha256": MANIFEST["files"]["datasets/dicechaos_v0/train.npz"]["sha256"],
        "paired_sha256": hashes, "archive_scores_verified": True,
        "loss_axes": ["paired_release", "scenario", "model", "solver", "metric"],
        "interval": "Paired percentile 95% by release within fixed strata, conditional on perturbations and fits",
    }
    write_json(target / "dice_manifest.json", info)
    print(f"Verified unchanged scores, wrote {len(scores)} scores and {len(contrasts)} contrasts")


if __name__ == "__main__":
    main()
