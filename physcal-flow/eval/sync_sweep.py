"""Frozen pen models under signed, clip-constant audio delays.

Run python -m eval.sync_sweep with RESULTS_DIR and ROBUSTNESS_LOOPS set.
The blind estimator sees only video contact probabilities and the fixed
interior of the shifted log-RMS track. Positive delays mean late audio.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import numpy as np
import torch

from eval.review_io import output, sibling, write_json
from eval.review_scores import csv_file
from eval.robustness_confirmation import predict
from eval.robustness_eval import _select, _summary
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap
from models.review_robust import video_features
from models.robustness_audio import network, select
from models.robustness_train import SEEDS, interpolate
from physics.robustness_holdout import FPS, SNRS_DB, T

DELAYS = (-12, -9, -6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6, 9, 12)
LIMIT = 12
REPETITIONS = 4000
BOOT_SEED = 7259105
COMPARISONS = (("blind", "split"), ("blind", "video"), ("split", "video"),
               ("known", "blind"), ("known", "video"), ("known", "split"))


def shift_audio(audio, delay):
    """Return audio[t-delay] with nearest-edge padding, independently per clip."""
    audio, delay = np.asarray(audio), np.asarray(delay)
    n, t = audio.shape[:2]
    if delay.shape not in ((), (n,)) or delay.dtype.kind not in "iu":
        raise ValueError("Expected integer frames, scalar or one per clip")
    indices = np.arange(t) - delay.astype(np.int64).reshape(-1, 1)
    return audio[np.arange(n)[:, None], np.clip(indices, 0, t - 1)]


def estimate_lag(video, log_rms):
    """Maximize per-clip Pearson correlation on the same 40 real audio frames.

    At true delay d, recorded audio[t] corresponds to video[t-d]. For all
    allowed delays, no padded audio can appear at t=12 through 51 inclusive.
    Skip constant windows and prefer the smallest absolute lag in a tie.
    """
    video, log_rms = (np.asarray(x, np.float64) for x in (video, log_rms))
    if video.ndim != 2 or video.shape[1] != T or video.shape != log_rms.shape:
        raise ValueError("Expected paired [N,64] traces")
    sound = log_rms[:, LIMIT:T-LIMIT]
    if not np.isfinite(video).all() or not np.isfinite(sound).all():
        raise ValueError("Expected finite observations")
    sound = sound - sound.mean(1, keepdims=True)
    sound_norm = np.linalg.norm(sound, axis=1)
    best = np.full(len(video), -np.inf)
    estimate = np.zeros(len(video), np.int64)
    for lag in sorted(range(-LIMIT, LIMIT + 1), key=abs):
        v = video[:, LIMIT-lag:T-LIMIT-lag]
        v = v - v.mean(1, keepdims=True)
        norm = np.linalg.norm(v, axis=1) * sound_norm
        score = np.divide((v * sound).sum(1), norm, where=norm > 1e-12,
                          out=np.full_like(norm, -np.inf))
        improved = score > best
        best[improved] = score[improved]
        estimate[improved] = lag
    return estimate


def lag_scores(estimate, injected):
    """Measure the correction applied. A zero estimate represents doing nothing."""
    error = estimate - injected
    return dict(lag_mae_frames=float(np.abs(error).mean()), lag_bias_frames=float(error.mean()),
                lag_within2=float((np.abs(error) <= 2).mean()), lag_exact=float((error == 0).mean()),
                correction_rate=float((estimate != 0).mean()))


@torch.inference_mode()
def video_evidence(path, vis, tracked, hard_contact):
    """Recover continuous scores and verify agreement with the frozen predictor."""
    ck = torch.load(path, map_location="cpu", weights_only=True)
    model = network()
    model.load_state_dict(ck["state"])
    model.eval()
    visual = video_features(interpolate(vis, tracked, ck["fallback"].numpy()), True)
    x = torch.cat((visual, torch.zeros_like(visual[..., :4])), dim=2)
    x = ((x - ck["mu"]) / ck["scale"]).clamp(-4, 4)
    logits = model(select(x, "video"))[..., 2]
    if not np.array_equal(logits.numpy() > 0, hard_contact):
        raise ValueError("Video evidence and frozen predictor disagree")
    return logits.sigmoid().numpy()


def summarize(scenario, fits, corrections, injected, snrs, scores, seeds, contrasts):
    subsets = {"all": np.ones(len(snrs), dtype=bool), **{str(int(s)): snrs == s for s in SNRS_DB}}
    for group, rows in subsets.items():
        key = dict(delay_frames=scenario, delay_ms=None if scenario == "random" else 1000*scenario/FPS,
                   snr_db=group, n=int(rows.sum()))
        selected = {name: _select(arm, rows) for name, arm in fits.items()}
        for name, stats in selected.items():
            vals = []
            for seed, cases in zip(SEEDS, stats):
                val = aggregate(cases)
                if name in corrections:
                    val.update(lag_scores(corrections[name][seed][rows], injected[rows]))
                seeds.append(dict(**key, model=name, seed=seed, **val))
                vals.append(val)
            scores.append(dict(**key, model=name, **_summary(vals)))
        if scenario not in ("random", 0):
            continue
        for first, second in COMPARISONS if scenario == "random" else COMPARISONS[:1]:
            effects = paired_bootstrap(selected[first], selected[second],
                                       repetitions=REPETITIONS, seed=BOOT_SEED)
            for metric, value in effects.items():
                contrasts.append(dict(**key, first=first, second=second, metric=metric, **value))


def evaluate(data, folder):
    vis, tracked, audio = data["obs_vision"], data["tracked"], data["obs_audio"]
    truth = data["z_true"][..., :2], data["contact_mask"]
    paths = {(mode, seed): folder / f"sound_{mode}_{seed}.pt"
             for mode in ("video", "energy") for seed in SEEDS}
    hashes = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in paths.values()}
    video, evidence, xy = {}, {}, {}
    for seed in SEEDS:
        path = paths["video", seed]
        xy[seed], mask = predict(path, "video", seed, vis, tracked, np.zeros_like(audio))
        evidence[seed] = video_evidence(path, vis, tracked, mask)
        video[seed] = case_stats(xy[seed], mask, *truth)

    scores, seeds, contrasts, blind, applied = [], [], [], [], []
    scenarios = ("random", *DELAYS)
    for scenario in scenarios:
        injected = data["delay"] if scenario == "random" else np.full(len(audio), scenario)
        delayed = shift_audio(audio, injected)
        # Even perfect timing information cannot recover samples outside the recording.
        known = shift_audio(delayed, -injected)
        corrections = {"split": {}, "blind": {}, "known": {}}
        fits = {"video": video, **{name: {} for name in corrections}}
        for seed in SEEDS:
            lag = estimate_lag(evidence[seed], delayed[..., 0])
            corrections["split"][seed] = np.zeros_like(lag)
            corrections["blind"][seed] = lag
            corrections["known"][seed] = injected
            for name, signal in (("split", delayed), ("blind", shift_audio(delayed, -lag)),
                                 ("known", known)):
                if name == "known" and scenario == 0:
                    fits[name][seed] = fits["split"][seed]
                    continue
                _, mask = predict(paths["energy", seed], "energy", seed, vis, tracked, signal)
                fits[name][seed] = case_stats(xy[seed], mask, *truth)
        summarize(scenario, fits, corrections, injected, data["snr_db"], scores, seeds, contrasts)
        applied.append(injected)
        blind.append([corrections["blind"][seed] for seed in SEEDS])
        print(f"Scored delay {scenario}", flush=True)
    csv_file("sync_scores.csv", scores)
    csv_file("sync_seeds.csv", seeds)
    csv_file("sync_contrasts.csv", contrasts)
    np.savez_compressed(output() / "sync_lags.npz", scenario=np.asarray(scenarios, dtype=str),
                        seeds=list(SEEDS), snr_db=data["snr_db"], injected=np.asarray(applied, np.int8),
                        blind=np.asarray(blind, np.int8))
    return hashes


def main():
    torch.set_num_threads(1)
    output().mkdir(parents=True, exist_ok=True)
    source = sibling("loop-001_holdout")
    path = source / "timing.npz"
    info = json.loads((source / "timing.json").read_text())
    if hashlib.sha256(path.read_bytes()).hexdigest() != info["sha256"] or info["fps"] != FPS:
        raise ValueError("Timing holdout hash or frame rate mismatch")
    with np.load(path, allow_pickle=False) as f:
        data = {k: f[k] for k in ("obs_vision", "tracked", "obs_audio", "z_true",
                                  "contact_mask", "snr_db", "delay")}
    delay, snrs = data["delay"], data["snr_db"]
    if (snrs.shape != (900,) or any((snrs == db).sum() != 300 for db in SNRS_DB)
            or delay.shape != snrs.shape or delay.dtype.kind != "i" or np.any((delay < -LIMIT) | (delay > LIMIT))
            or not all(np.isfinite(v).all() for v in data.values())):
        raise ValueError("Unexpected timing holdout")
    hashes = evaluate(data, Path(os.environ["ROBUSTNESS_LOOPS"]) / "loop-010_audio" / "results")
    write_json(output() / "sync_manifest.json", dict(
        holdout=info, checkpoint_sha256=hashes, seeds=list(SEEDS), masks="tracked",
        delay_frames=DELAYS, frame_ms=1000/FPS, random="One fixed uniform integer from -12 to 12 per clip",
        sign="Late audio positive. Observed audio[t] = original audio[clip(t-delay, 0, 63)].",
        primary="Blind minus split lift F1 for all 900 random delays",
        video="Frozen video XY and contact. Identical across all delay conditions.",
        split="Same video XY. Contact from the matched frozen video plus log-RMS model without correction.",
        blind=("Split after shifting delayed audio by minus estimated lag. Max Pearson correlation "
               "of delayed log RMS at t=12..51 with frozen video sigmoid probabilities at t-lag. "
               "Integer lags -12..12. Prefer smallest absolute lag, negative first. Default zero "
               "if all candidates have near-zero norm. No holdout label or fitted threshold."),
        known="Split after undoing the true delay on observed audio. Both shifts repeat nearest edges.",
        lag_metrics=("Error = estimated minus injected frames. Split estimates zero, known uses truth. "
                     "within2 includes endpoints. correction_rate at delay 0 measures overcorrection."),
        lag_archive="injected[scenario,clip] and blind[scenario,seed,clip] in signed frames",
        bootstrap=dict(seed=BOOT_SEED, repetitions=REPETITIONS, confidence=.95,
                       units="Paired crossed resampling of whole clips and matched training seeds",
                       scope="Random delays and zero-delay overcorrection. Secondary intervals are pointwise."),
        scope=("Offline synthetic feature delays after extraction. No raw resampling, drift or clock jitter. "
               "Lost edges cannot be restored. Delay curves reuse clips. Weak interior variation can "
               "make lag unidentifiable. Scores are across matched fits, not a deployed ensemble."),
    ))


if __name__ == "__main__":
    main()
