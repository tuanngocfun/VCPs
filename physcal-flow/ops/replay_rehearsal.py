"""Recreate all test CERs from frozen local weights and validate the data split."""
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from scipy.stats import t
import torch

from models import rehearsal as r
from physics.rehearsal_inputs import completed


def check_inputs():
    seen = set()
    for split, n, count in (("fit", 32, 128), ("dev", 8, 50), ("test", 20, 50)):
        with np.load(completed("data") / f"{split}.npz") as d:
            writers, counts = np.unique(d["writer"], return_counts=True)
            if len(writers) != n or np.any(counts != count) or seen.intersection(writers):
                raise ValueError("Invalid writer split")
            seen.update(writers)
            if not all(len(s) == 6 and not s.isalpha() and set(s) <= set(r.CHARS[1:]) for s in d["text"]):
                raise ValueError("Invalid prompt")
            if (d["uv"][~d["visible"]] != 0).any():
                raise ValueError("Lost marks are not zero")
            camera = -np.einsum("nji,nj->ni", d["R"], d["t"])
            elevation = np.degrees(np.arcsin(camera[:,2] / 500))
            azimuth = np.degrees(np.arctan2(camera[:,0], -camera[:,1])) % 360
            for arr, center, limit in [(azimuth,225,10), (elevation,35,5), (d["K"][:,0,0],2600,130),
                                       (d["pen_length"],132.6,5), (d["marks"],[75,102,128],5)]:
                if not np.isfinite(arr).all() or np.max(np.abs(arr-center)) > limit or np.ptp(arr) == 0:
                    raise ValueError("Invalid rig variation")
            print(split, n, "writers", len(d["lengths"]), "strings")


def restore(model, path):
    model.load_state_dict(torch.load(path, map_location="cpu", weights_only=True))
    return model.to(r.DEVICE).eval()


def audit():
    check_inputs()
    truth = completed("true")
    root = completed("compare")
    gate = json.loads((root/"gate.json").read_text())
    raw = r.load("test", True)
    saved = np.load(root/"scores.npz")
    np.testing.assert_array_equal(raw["writer"], saved["writer"])

    def score(path, contact, net):
        seq = r.ink(path, contact, raw["lengths"])
        return r.read(net, seq, raw["text"])

    clean = np.stack([score(raw["xy"], raw["contact"], restore(r.reader(), truth/f"true_{s}.pt"))
                      for s in r.SEEDS])
    r.check_true(clean, raw["writer"])
    np.testing.assert_array_equal(clean, saved["true"])
    fixed = np.array([r.cer(x, "000000") for x in raw["text"]])
    for i, seed in enumerate(r.SEEDS):
        np.testing.assert_array_equal(fixed, saved["floor"][i])
        geo = restore(r.reader(), root/f"geometry_{seed}.pt")
        np.testing.assert_array_equal(score(raw["geometry"], raw["detected"], geo), saved["geometry"][i])
        shared = restore(r.reader(), root/f"shared_{seed}.pt")
        for arm in ("p0", "p1"):
            tracker = restore(r.tracker(), root/f"tracker_{arm}_{seed}.pt")
            own = restore(r.reader(), root/f"reader_{arm}_{seed}.pt")
            xy = r.track(tracker, raw, arm)
            np.testing.assert_allclose(r.rmse(xy,raw), gate["rmse_mm_by_seed"][arm][i], atol=1e-5)
            for method, net in [(arm, own), ("shared_"+arm, shared)]:
                np.testing.assert_array_equal(score(xy,raw["detected"],net), saved[method][i])
        print("All error counts replayed", seed)

    # Separate calculation using integer edit counts and Student quantiles.
    writer = saved["writer"]
    def means(method):
        scores = np.rint(saved[method] * 6).astype(int)
        np.testing.assert_allclose(saved[method], scores/6)
        return np.array([100*scores[:,writer==w].sum()/900 for w in np.unique(writer)])

    for method, value in gate["means"].items():
        np.testing.assert_allclose(means(method).mean(), value*100)
    delta = means("p0") - means("p1")
    sd = delta.std(ddof=1)
    ci = delta.mean() + t.ppf([.025,.975],19)*sd/np.sqrt(20)
    np.testing.assert_allclose([delta.mean(),sd,*ci], [gate["gain_pp"],gate["sd_pp"],*gate["ci95_pp"]])
    edit_gain = np.rint(saved["p0"]*6).sum() - np.rint(saved["p1"]*6).sum()
    if gate["pass"] != bool(edit_gain >= 900 and ci[0] > 0):
        raise ValueError("Gate decision mismatch")
    print("Verified writer interval", ci, "pass", gate["pass"])
    files = {}
    for stage in ("data","prepare","true","compare"):
        for p in sorted(completed(stage).glob("*")):
            if p.suffix in (".npz", ".pt", ".json"):
                files[f"{stage}/{p.name}"] = hashlib.sha256(p.read_bytes()).hexdigest()
    Path(os.environ["RESULTS_DIR"], "evidence.json").write_text(json.dumps(files, indent=2)+"\n")


if __name__ == "__main__":
    torch.backends.cudnn.allow_tf32 = True
    audit()
