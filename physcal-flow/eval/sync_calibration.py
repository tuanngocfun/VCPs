"""Exploratory startup calibration on independent mock recording sessions."""
import hashlib
import os
from pathlib import Path

import numpy as np
import torch

from eval.review_io import output, write_json
from eval.review_scores import csv_file
from eval.robustness_confirmation import predict
from eval.robustness_eval import _summary
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap
from eval.sync_sweep import estimate_lag, lag_scores, shift_audio, video_evidence, SEEDS
from physics.robustness_holdout import generate

SEED = 7259167
N = 100


def pool_lag(video, audio):
    """One correlation across calibration clips per session. Exclude padded audio."""
    def unit(x):
        x = x.astype(float).reshape(len(x), -1)
        x -= x.mean(1, keepdims=True)
        return x / np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-10)
    y = unit(audio[..., 12:52])
    lags = np.array(sorted(range(-12, 13), key=abs))
    r = np.stack([(unit(video[..., 12-d:52-d])*y).sum(1) for d in lags])
    return lags[r.argmax(0)]


def main():
    torch.set_num_threads(2)
    root = Path(os.environ["ROBUSTNESS_LOOPS"])/"loop-010_audio"/"results"
    rng = np.random.default_rng(SEED+1)
    # 3 examples per SNR in each half of each session. No test case enters calibration.
    ds = generate(n_per_snr=N*6, seed=SEED)
    ids = np.stack([rng.permutation(np.flatnonzero(ds["snr_db"] == db)).reshape(N, 2, 3)
                    for db in (20, 10, 0)], axis=-1).reshape(N, 2, 9)
    cal, test = ids[:,0], ids[:,1].ravel()
    assert np.unique(ids).size == N*18
    session = np.repeat(np.arange(N), 9)
    stable = rng.integers(-12, 13, N)
    variation = rng.integers(-2, 3, len(test))
    path = output()/"sessions.npz"
    np.savez_compressed(path, ids=ids, stable=stable, variation=variation, **ds)
    vis, valid, audio = ds["obs_vision"], ds["tracked"], ds["obs_audio"]
    conditions = {"stable": (stable, stable[session]), "aligned": (stable*0, stable[session]*0),
                  "varying": (stable, stable[session]+variation)}
    scores, pairs, detail = [], [], []
    methods = ("raw", "per_clip", "startup", "known")
    for label, (initial, applied) in conditions.items():
        fits = {m: [] for m in methods}
        timing = {m: [] for m in methods}
        ref = shift_audio(audio[cal.ravel()], np.repeat(initial, 9))[..., 0].reshape(N, 9, 64)
        received = shift_audio(audio[test], applied)
        for seed in SEEDS:
            vp = root/f"sound_video_{seed}.pt"
            xy, contact = predict(vp, "video", seed, vis, valid, np.zeros_like(audio))
            evidence = video_evidence(vp, vis, valid, contact)
            startup = pool_lag(evidence[cal], ref)
            offsets = dict(raw=applied*0, per_clip=estimate_lag(evidence[test], received[..., 0]),
                           startup=startup[session], known=applied)
            for name, offsets_used in offsets.items():
                _, mask = predict(root/f"sound_energy_{seed}.pt", "energy", seed, vis[test], valid[test],
                                  shift_audio(received, -offsets_used))
                stats = case_stats(xy[test], mask, ds["z_true"][test, :, :2], ds["contact_mask"][test])
                fits[name].append(stats)
                timing[name].append(lag_scores(offsets_used, applied))
                detail.append(dict(condition=label, model=name, seed=seed, **aggregate(stats),
                                   **timing[name][-1]))
        for name, rows in fits.items():
            scores.append(dict(condition=label, model=name,
                               **_summary([{**aggregate(s), **lag} for s,lag in zip(rows,timing[name])])))
            if name != "startup":
                contrast = paired_bootstrap(fits["startup"], rows, clusters=session, seed=SEED+2)
                for metric, row in contrast.items():
                    pairs.append(dict(condition=label, first="startup", second=name, metric=metric, **row))
        print("Scored", label, flush=True)
    csv_file("calibration_scores.csv", scores)
    csv_file("calibration_seeds.csv", detail)
    csv_file("calibration_contrasts.csv", pairs)
    write_json(output()/"calibration.json", dict(seed=SEED, sessions=N, calibrators=9, scored=9,
        archive_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
        conditions="Shared uniform +/-12 frame lag, zero, or shared plus iid +/-2 frame test changes",
        bootstrap="4000 paired session and fit draws. 100 sessions reused across conditions.",
        model="Frozen previous video and video-energy models. Grouped correlation on calibration clips."))


if __name__ == "__main__":
    main()
