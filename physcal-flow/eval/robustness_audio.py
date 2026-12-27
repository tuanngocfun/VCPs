"""Offline paired acoustic interventions, after training on a separate camera and sound model."""
import hashlib
import json

import numpy as np
import torch

from eval.review_io import MANIFEST, output, sibling, write_json
from eval.review_scores import csv_file
from eval.robustness_eval import _generated, _summary
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap
from models.review_robust import video_features
from models.robustness_audio import MODES, fit, network, select
from models.robustness_train import SEEDS, interpolate


@torch.inference_mode()
def evaluate(data, sounds, snrs):
    # A cyclic offset is a fixed derangement, shared across methods and SNRs.
    shifted = np.roll(np.arange(len(data["z_true"])), 173)
    assert (shifted != np.arange(len(shifted))).all()
    scores = {}
    for seed in SEEDS:
        for mode in MODES:
            ck = torch.load(output()/f"sound_{mode}_{seed}.pt", map_location="cpu", weights_only=True)
            model = network()
            model.load_state_dict(ck["state"])
            model.eval().cuda()
            filled = interpolate(data["obs_vision"], data["tracked"], ck["fallback"].numpy())
            visual = video_features(filled, True)
            for db, sound in zip(snrs, sounds):
                for control in ("aligned", "shuffled") if mode != "video" else ("aligned",):
                    audio = torch.from_numpy(sound if control == "aligned" else sound[shifted])
                    x = ((torch.cat((visual, audio), 2)-ck["mu"])/ck["scale"]).clamp(-4, 4)
                    y = model(select(x, mode).cuda()).cpu().numpy()
                    stats = case_stats(12*y[..., :2], y[..., 2] > 0,
                                       data["z_true"][..., :2], data["contact_mask"])
                    scores.setdefault((mode, db, control), []).append(stats)
    return scores


def summarize(scores, levels):
    seeds, means, contrasts = [], [], []
    for (mode, db, control), stats in scores.items():
        key = dict(mode=mode, snr_db=db, control=control)
        vals = [aggregate(s) for s in stats]
        seeds.extend(dict(**key, seed=seed, **row) for seed, row in zip(SEEDS, vals))
        means.append(dict(**key, **_summary(vals)))
        np.savez_compressed(output()/f"audio_cases_{mode}_{db:g}_{control}.npz",
                            **{k: np.stack([r[k] for r in stats]) for k in stats[0]})
    def compare(a, b):
        effects = paired_bootstrap(scores[a], scores[b], seed=844116, repetitions=4000)
        for name, effect in effects.items():
            contrasts.append(dict(first=a[0], second=b[0], first_db=a[1], second_db=b[1],
                                  first_input=a[2], second_input=b[2], metric=name, **effect))
    for mode in MODES[1:]:
        for db in levels:
            a = (mode, db, "aligned")
            compare(a, ("video", db, "aligned"))
            compare(a, (mode, db, "shuffled"))
            if mode in ("energy", "drop"):
                compare(a, ("av", db, "aligned"))
        compare((mode, levels[-1], "aligned"), (mode, levels[0], "aligned"))
    csv_file("audio_seeds.csv", seeds)
    csv_file("audio_scores.csv", means)
    csv_file("audio_contrasts.csv", contrasts)


def main():
    folder = sibling("loop-009_sound")
    path = folder / "sound.npz"
    info = json.loads((folder/"sound.json").read_text())
    if (hashlib.sha256(path.read_bytes()).hexdigest() != info["sha256"]
            or MANIFEST["files"]["datasets/physink_v0/train.npz"]["sha256"] != info["train_sha256"]):
        raise ValueError("Acoustic inputs changed")
    with np.load(path, allow_pickle=False) as f:
        fit(f["train_audio"], info["retime_seeds"])
        data, digest = _generated("loop-003_stress", "stress")
        if digest != info["stress_sha256"]:
            raise ValueError("Stress data changed")
        scores = evaluate(data, f["stress_audio"], info["snrs_db"])
    summarize(scores, info["snrs_db"])
    write_json(output() / "audio_manifest.json", dict(
        sound_sha256=info["sha256"], stress_sha256=digest, independent_cases=len(data["z_true"]),
        masks="tracked only", seeds=list(SEEDS), modes=MODES, snrs_db=info["snrs_db"],
        control="np.roll(audio,173,axis=0) within SNR, no fixed points",
        bootstrap="4000 paired seed and whole-clip draws, RNG 844116, percentile limits",
        training="Two fixed retimed views with keypoint interruptions, no original view",
        parameters="Matched 20-input residual TCN, 18 epochs, 256 batch size, AdamW .003 cosine"))


if __name__ == "__main__":
    main()
