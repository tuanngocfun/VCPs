"""Gate 0, Round 4. Read only the existing evidence, no fitting or downloads."""

import hashlib
import json
import os
import re
from pathlib import Path

import numpy as np

from eval.robustness_confirmation import predict
from eval.sync_calibration import pool_lag
from eval.sync_sweep import shift_audio, video_evidence


ROOT = Path(__file__).resolve().parents[1]
HARNESS = Path(os.getenv("META_HARNESS_ROOT", "/home/ngocnt/experiments/meta-harness"))
SYNC = HARNESS / "2026-12-27_physcal-sync/loops"
AUDIO = HARNESS / "2026-12-26_physcal-robustness/loops/loop-010_audio/results"
TABLES = ROOT / "results/sync"


def _checked(path, sha):
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
        raise ValueError(f"Round 4 evidence changed: {path}")
    return path


def _number(name, value, expected):
    places = len(expected.partition(".")[2])
    if f"{value:.{places}f}" != expected:
        raise ValueError(f"Round 4 {name}: got {value}, expected {expected}")
    print(f"recomputed Round 4 {name} = {value:.8f} (reported {expected})")


def _calibration():
    session_hash = json.loads((TABLES / "calibration.json").read_text())["archive_sha256"]
    path = _checked(SYNC / "loop-011_calibration/results/sessions.npz", session_hash)
    weights = _checked(ROOT / "results/robustness/confirmation.json",
                       "9c6d59d1826e508ad4955cf63b71e0801639e1e0ea080d2aacff6d3415f23ffb")
    hashes = json.loads(weights.read_text())["checkpoint_sha256"]
    with np.load(path, allow_pickle=False) as data:
        ids, lag = data["ids"], np.repeat(data["stable"], 9)
        vis, tracked, audio = data["obs_vision"], data["tracked"], data["obs_audio"]
        if ids.shape != (100, 2, 9) or not np.array_equal(np.sort(ids.ravel()), np.arange(1800)):
            raise ValueError("Expected 100 disjoint calibration and scoring blocks")
        cal, test = ids[:, 0], ids[:, 1].ravel()
        lifted = ~data["contact_mask"][test].astype(bool)

    def lift_f1(contact):
        pred = ~contact.astype(bool)
        return 2 * (pred & lifted).sum() / (pred.sum() + lifted.sum())

    reference = shift_audio(audio[cal.ravel()], lag)[..., 0].reshape(100, 9, 64)
    delayed = shift_audio(audio[test], lag)
    scores = {"raw": [], "video": [], "startup": []}
    for seed in range(811, 816):
        vp, ep = (_checked(AUDIO / name, hashes[name])
                  for name in (f"sound_video_{seed}.pt", f"sound_energy_{seed}.pt"))
        _, contact = predict(vp, "video", seed, vis, tracked, np.zeros_like(audio))
        scores["video"].append(lift_f1(contact[test]))
        evidence = video_evidence(vp, vis, tracked, contact)
        # Estimate on nine calibration clips only. Score on the other nine.
        estimated = np.repeat(pool_lag(evidence[cal], reference), 9)
        for name, sound in (("raw", delayed), ("startup", shift_audio(delayed, -estimated))):
            _, mask = predict(ep, "energy", seed, vis[test], tracked[test], sound)
            scores[name].append(lift_f1(mask))
    for name, expected in (("raw", "0.647"), ("video", "0.769"), ("startup", "0.870")):
        _number(f"stable lag, {name} lift F1", np.mean(scores[name]), expected)
    _number("startup minus video lift F1", np.mean(scores["startup"]) - np.mean(scores["video"]), "0.10")


def _position():
    path = _checked(SYNC / "loop-009_compare/results/model_cases_random.npz",
                    "8d6c52e016c4b5c70f82c606e78c3f804754d14ea674fed2b07773efafcfa3e5")
    digest = json.loads((TABLES / "timing.json").read_text())["sha256"]
    timing = _checked(SYNC / "loop-001_holdout/results/timing.npz", digest)
    with np.load(path, allow_pickle=False) as cases, np.load(timing, allow_pickle=False) as data:
        glyph = data["glyph_id"]
        n, frames = data["contact_mask"].shape
        np.testing.assert_array_equal(cases["case_id"], np.arange(n))
        arms = []
        for name in ("shared_jitter", "separate_jitter"):
            rows = cases["model"] == name
            np.testing.assert_array_equal(cases["seed"][rows], np.arange(911, 916))
            arms.append(cases["sse"][rows])
    squared = np.stack(arms)
    rmse = np.sqrt(squared.mean(axis=-1) / frames).mean(axis=-1)
    _number("shared RMSE mm (CER unavailable)", rmse[0], "5.644")
    _number("separate RMSE mm (CER unavailable)", rmse[1], "5.537")
    protocol = (ROOT / "docs/review_protocol.md").read_text()
    margin = float(re.search(r"improvement of at least ([0-9.]+) mm", protocol)[1])
    if margin != 0.15 or not 0 < rmse[0] - rmse[1] < margin:
        raise ValueError("The position gain or proposed margin changed")
    print(f"Round 4 gain {rmse[0]-rmse[1]:.6f} mm below {margin} mm (CER unavailable)")

    # Match the review's paired 2,000 draws of nine glyph templates and five
    # fit indices. Preserve unequal template counts when pooling squared errors.
    groups = np.unique(glyph)
    if len(groups) != 9:
        raise ValueError("Expected nine glyph templates")
    masks = (groups[:, None] == glyph).astype(float)
    sums = squared @ masks.T
    counts = masks.sum(1) * frames
    rng = np.random.default_rng(5)
    delta = []
    for _ in range(2000):
        weights = rng.multinomial(9, np.full(9, 1 / 9))
        seeds = rng.integers(5, size=5)
        shared, separate = np.sqrt((sums[:, seeds] @ weights) / (counts @ weights))
        delta.append(np.mean(separate - shared))
    lo, hi = np.quantile(delta, [0.025, 0.975])
    _number("glyph and seed 95% lower mm (CER unavailable)", lo, "-0.218")
    _number("glyph and seed 95% upper mm (CER unavailable)", hi, "0.016")


def _digits():
    path = _checked(SYNC / "loop-006_digits/results/digits_cases.npz",
                    "8e0e83afba4eba7675739c21db26a87b8b4c88383dafa1702261dce5abf21097")
    with np.load(path, allow_pickle=False) as cases:
        errors = cases["native_mse"][0].sum(axis=-1)
        writers = cases["native_writers"]
        methods = cases["methods"].tolist()
    if len(writers) != 3498 or len(np.unique(writers)) != 14:
        raise ValueError("Wrong Pendigits support")
    # Each saved MSE averages eligible windows for one digit. Weight writers equally.
    by_writer = [errors[writers == w].mean(axis=0) for w in np.unique(writers)]
    rmse = dict(zip(methods, np.sqrt(np.mean(by_writer, axis=0))))
    for method, expected in (("linear", "0.008118"), ("cubic", "0.002767"), ("fourier_ridge", "0.002446")):
        _number(f"Pendigits {method} radial RMSE", rmse[method], expected)
    _number("Pendigits reduction over cubic (%)", 100 * (1 - rmse["fourier_ridge"] / rmse["cubic"]), "12")


def check():
    manifest = _checked(TABLES / "run_manifest.json",
                        "d614b50bcae6262dfd6d2bcfb7f5949360baf8f0a5b5d1fb9818cfa5931bb059")
    hashes = json.loads(manifest.read_text())["artifacts"]
    for name in ("calibration.json", "calibration_scores.csv", "timing.json",
                 "model_scores.csv", "digits_scores.csv"):
        _checked(TABLES / name, hashes[name]["sha256"])
    _calibration()
    _position()
    _digits()


if __name__ == "__main__":
    check()
