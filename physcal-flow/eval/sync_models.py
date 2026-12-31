"""Score every frozen architecture at the same signed displacements."""
from collections import defaultdict
import hashlib
import json
import os

import numpy as np
import torch

from eval.review_io import output, sibling, write_json
from eval.review_scores import csv_file
from eval.robustness_eval import _save_cases, _summary
from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap
from models.review_robust import video_features
from models.robustness_train import interpolate
from models.sync_models import Predictors, SEEDS, MODES, delay_energy


@torch.inference_mode()
def run(data):
    d = torch.tensor(data["delay"])
    folder = sibling("loop-002_models")
    first = torch.load(folder/"video_911.pt", map_location="cpu", weights_only=True)
    vis = interpolate(data["obs_vision"], data["tracked"], first["fallback"].numpy())
    raw = torch.cat((video_features(vis, True), torch.from_numpy(data["obs_audio"][..., :1])), dim=2)
    x = ((raw-first["mu"])/first["sd"]).clamp(-4, 4)
    inputs = {"aligned": x, "random": delay_energy(x, d)}
    inputs["known"] = delay_energy(inputs["random"], -d)
    fits = {key: defaultdict(dict) for key in inputs}
    hashes = {}
    for mode in MODES:
        for seed in SEEDS:
            path = folder/f"{mode}_{seed}.pt"
            ck = torch.load(path, map_location="cpu", weights_only=True)
            hashes[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
            assert ck["mode"] == mode and ck["seed"] == seed
            for key in ("mu", "sd", "fallback"):
                torch.testing.assert_close(ck[key], first[key], rtol=0, atol=0)
            net = Predictors(mode)
            net.load_state_dict(ck["state"])
            net.eval()
            for condition, inp in inputs.items():
                y = torch.cat([net(b) for b in inp.split(256)]).numpy()
                fits[condition][mode][seed] = case_stats(
                    y[..., :2]*12, y[..., 2]>0, data["z_true"][..., :2], data["contact_mask"])
            if not mode.startswith("shared"):
                np.testing.assert_array_equal(fits["aligned"][mode][seed]["sse"],
                                              fits["random"][mode][seed]["sse"])
        print("Finished", mode, flush=True)
    return fits, hashes


def main():
    torch.set_num_threads(min(3, int(os.getenv("SLURM_CPUS_PER_TASK", "1"))))
    path = sibling("loop-001_holdout")/"timing.npz"
    if hashlib.sha256(path.read_bytes()).hexdigest() != json.loads(path.with_suffix(".json").read_text())["sha256"]:
        raise ValueError("Timing cases changed")
    with np.load(path, allow_pickle=False) as f:
        data = dict(f)
    fits, hashes = run(data)
    idx = np.arange(len(data["delay"]))
    affected = (data["visible"] & ~data["tracked"]).any((1, 2))
    means, seeds, effects = [], [], []
    for condition, group in fits.items():
        _save_cases(output()/f"model_cases_{condition}.npz", group, idx, affected)
        for mode, arm in group.items():
            values = [aggregate(arm[seed]) for seed in SEEDS]
            key = dict(condition=condition, mode=mode, n=len(idx))
            means.append(dict(**key, **_summary(values)))
            seeds.extend(dict(**key, seed=s, **row) for s, row in zip(SEEDS, values))
        for left, right in (("separate_jitter", "shared_jitter"), ("separate", "shared"),
                            ("shared_jitter", "shared"), ("separate_jitter", "separate"),
                            ("wide_jitter", "separate_jitter"), ("wide", "separate"),
                            ("separate_jitter", "video"), ("shared_jitter", "video")):
            a, b = [[group[arm][s] for s in SEEDS] for arm in (left, right)]
            for name, effect in paired_bootstrap(a, b, seed=7259105).items():
                effects.append(dict(condition=condition, first=left, second=right,
                                    metric=name, **effect))
    csv_file("model_scores.csv", means)
    csv_file("model_seeds.csv", seeds)
    csv_file("model_contrasts.csv", effects)
    write_json(output()/"models.json", dict(checkpoints=hashes, n=len(idx), seeds=list(SEEDS),
        primary="separate_jitter minus shared_jitter, random delay, rmse_mm",
        interval="4000 paired seed and clip draws, 95% percentile", bootstrap_seed=7259105))


if __name__ == "__main__":
    main()
