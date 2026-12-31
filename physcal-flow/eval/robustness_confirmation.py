"""Frozen contact and XY predictors on a new variable-timing PhysInk holdout.

The only fitted quantity is a pooled log-RMS threshold computed from the
two retimed training views. The primary contrast is split minus video lift F1.
"""

from __future__ import annotations

import hashlib
import json

import numpy as np
import torch

from eval.review_io import MANIFEST, load_v0, output, sibling, write_json
from eval.review_scores import csv_file
from eval.robustness_eval import _save_cases, _select, _summary
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap
from models.review_robust import video_features
from models.robustness_audio import network, select
from models.robustness_train import SEEDS, interpolate, retime
from physics.robustness_holdout import FPS, SNRS_DB, generate

HOLDOUT_SEED = 9127417
PER_SNR = 300
DELAY = 6
BOOT_SEED = 9127418
REPETITIONS = 4000
CONTROLS = ("video", "av", "delay6", "threshold")


def fit_threshold(energy, contact):
    """Maximize balanced accuracy for contact iff log RMS >= cut.

    Evaluate complete tie groups only. In case of equal optimal scores, take
    the smallest observed cut. All-negative ties all-positive at 0.5.
    """
    energy, contact = np.asarray(energy), np.asarray(contact)
    if energy.shape != contact.shape or not np.isfinite(energy).all():
        raise ValueError("Expected one finite energy per label")
    if not np.isin(contact, [0, 1]).all() or np.unique(contact).size != 2:
        raise ValueError("Both contact and lift are required")
    order = np.argsort(energy.ravel())
    x = energy.ravel()[order]
    y = contact.ravel()[order]
    starts = np.r_[0, np.flatnonzero(x[1:] != x[:-1]) + 1]
    cumulative = np.r_[0, np.cumsum(y, dtype=np.int64)]
    positives = cumulative[-1]
    negatives = len(y) - positives
    fn = cumulative[starts]
    tn = starts - fn
    # Integer equivalent of maximizing 0.5 * (1 - fn/P + tn/N).
    best = np.argmax(tn * positives - fn * negatives)
    score = .5 * (1 - fn[best] / positives + tn[best] / negatives)
    return float(x[starts[best]]), float(score)


def training_control():
    folder = sibling("loop-009_sound")
    path = folder / "sound.npz"
    info = json.loads((folder / "sound.json").read_text())
    provenance = json.loads((sibling("loop-010_audio") / "audio_manifest.json").read_text())
    if (hashlib.sha256(path.read_bytes()).hexdigest() != info["sha256"]
            or info["sha256"] != provenance["sound_sha256"]
            or info["train_sha256"] != MANIFEST["files"]["datasets/physink_v0/train.npz"]["sha256"]):
        raise ValueError("Acoustic training input mismatch")
    train = load_v0("physink", "train")
    labels = np.stack([retime(train["z_true"], train["contact_mask"], key)[1]
                       for key in info["retime_seeds"]])
    with np.load(path, allow_pickle=False) as archive:
        energy = archive["train_audio"][..., 0]
    threshold, accuracy = fit_threshold(energy, labels)
    return dict(threshold=threshold, train_balanced_accuracy=accuracy,
                training_frames=labels.size, retime_seeds=info["retime_seeds"],
                sound_sha256=info["sha256"], train_sha256=info["train_sha256"])


def delay_audio(audio, frames=DELAY):
    """Delay each clip independently, repeating its first frame on the left."""
    if frames < 0:
        raise ValueError("Expected a nonnegative delay")
    return audio[:, np.maximum(0, np.arange(audio.shape[1]) - frames)]


@torch.inference_mode()
def predict(path, mode, seed, vis, tracked, audio):
    """Follow the original acoustic preprocessing on CPU, with frozen weights."""
    ck = torch.load(path, map_location="cpu", weights_only=True)
    if ck["mode"] != mode or ck["seed"] != seed:
        raise ValueError(f"Wrong weights in {path.name}")
    model = network()
    model.load_state_dict(ck["state"])
    model.eval()
    visual = video_features(interpolate(vis, tracked, ck["fallback"].numpy()), True)
    features = torch.cat((visual, torch.from_numpy(audio)), dim=2)
    x = ((features - ck["mu"]) / ck["scale"]).clamp(-4, 4)
    y = model(select(x, mode)).numpy()
    if not np.isfinite(y).all():
        raise ValueError("Nonfinite network outputs")
    return 12*y[..., :2], y[..., 2] > 0


def compose(video, av, energy, delayed, threshold_contact):
    """Fix video XY for the split model and both scalar-energy interventions."""
    xy = video[0]
    return {"split": (xy, energy[1]), "video": video, "av": av,
            "delay6": (xy, delayed[1]), "threshold": (xy, threshold_contact)}


def evaluate(data, cut):
    folder = sibling("loop-010_audio")
    fits = {model: {} for model in ("split", *CONTROLS)}
    audio = data["obs_audio"]
    delayed = delay_audio(audio)
    scalar = audio[..., 0] >= cut
    hashes = {}
    for seed in SEEDS:
        def run(mode, sound):
            path = folder / f"sound_{mode}_{seed}.pt"
            hashes[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
            return predict(path, mode, seed, data["obs_vision"], data["tracked"], sound)

        estimates = compose(run("video", audio), run("av", audio), run("energy", audio),
                            run("energy", delayed), scalar)
        for name, (xy, contact) in estimates.items():
            fits[name][seed] = case_stats(xy, contact, data["z_true"][..., :2], data["contact_mask"])
    return fits, hashes


def summarize(fits, snrs):
    seeds, scores, contrasts = [], [], []
    subsets = {"all": np.ones(len(snrs), dtype=bool), **{str(int(s)): snrs == s for s in SNRS_DB}}
    for group, rows in subsets.items():
        by_model = {name: _select(arm, rows) for name, arm in fits.items()}
        key = dict(snr_db=group, n=int(rows.sum()))
        for name, stats in by_model.items():
            vals = [aggregate(x) for x in stats]
            seeds.extend(dict(**key, model=name, seed=seed, **row)
                         for seed, row in zip(SEEDS, vals))
            scores.append(dict(**key, model=name, **_summary(vals)))
        for control in CONTROLS:
            effects = paired_bootstrap(by_model["split"], by_model[control],
                                       repetitions=REPETITIONS, seed=BOOT_SEED)
            for metric, value in effects.items():
                contrasts.append(dict(**key, first="split", second=control, metric=metric, **value))
    csv_file("confirmation_seeds.csv", seeds)
    csv_file("confirmation_scores.csv", scores)
    csv_file("confirmation_contrasts.csv", contrasts)


def main():
    torch.set_num_threads(1)
    folder = output()
    folder.mkdir(parents=True, exist_ok=True)
    threshold = training_control()
    print("Frozen training threshold", threshold, flush=True)
    ds = generate(n_per_snr=PER_SNR, seed=HOLDOUT_SEED)
    snrs = ds["snr_db"]
    if len(snrs) != PER_SNR * len(SNRS_DB) or any((snrs == db).sum() != PER_SNR for db in SNRS_DB):
        raise ValueError("Unexpected SNR allocation")
    if not all(np.isfinite(v).all() for v in ds.values()):
        raise ValueError("Nonfinite holdout data")
    path = folder / "confirmation.npz"
    np.savez_compressed(path, **ds)
    fits, hashes = evaluate(ds, threshold["threshold"])
    lost = (ds["visible"] & ~ds["tracked"]).any(axis=(1, 2))
    _save_cases(folder / "confirmation_cases.npz", fits, np.arange(len(snrs)), lost)
    summarize(fits, snrs)
    write_json(folder / "confirmation.json", dict(
        sha256=hashlib.sha256(path.read_bytes()).hexdigest(), checkpoint_sha256=hashes,
        seed=HOLDOUT_SEED, n_per_snr=PER_SNR, snrs_db=SNRS_DB, independent_clips=len(snrs),
        masks="tracked", clips_with_added_loss=int(lost.sum()), seeds=list(SEEDS),
        primary="split minus video lift F1 on all independent synthetic clips",
        split="Video XY and contact from the video plus log-RMS model under each matched seed",
        av="Full four-descriptor audiovisual model used for both outputs",
        delay6=f"Split with audio delayed by {DELAY} frames ({DELAY/FPS:g} s), repeat first frame",
        threshold_control=threshold, threshold_rule="Video XY and contact if standardized log RMS >= threshold",
        bootstrap=dict(repetitions=REPETITIONS, seed=BOOT_SEED,
                       units="Paired seeds and independent whole clips, overall or within each SNR"),
    ))
    print(f"Saved {len(snrs)} independent holdout clips and paired results")


if __name__ == "__main__":
    main()
