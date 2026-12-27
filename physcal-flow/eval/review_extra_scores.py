"""Exploratory sensor randomization comparison, separate from the main table."""
import hashlib
import json

import numpy as np

from eval.review_io import SEEDS, load_v0, output, sibling, test_sets
from eval.review_scores import case_weights, csv_file, paired_effect, score_a
from models.review_geometry import project_to_paper_line


def main():
    tr = load_v0("physink", "train")
    folder = sibling("loop-009_robust")
    tests = test_sets("a")
    extra = folder / "extra.npz"
    if hashlib.sha256(extra.read_bytes()).hexdigest() != json.loads((folder / "extra.json").read_text())["sha256"]:
        raise ValueError("Holdout digest mismatch")
    tests["extra"] = dict(np.load(extra))
    rows, contrasts, summary = [], [], []
    for split, d in tests.items():
        majority = np.broadcast_to(tr["contact_mask"].mean(0) > .5, d["contact_mask"].shape)
        prior = np.broadcast_to(tr["z_true"][..., :2].mean(0), d["z_true"][..., :2].shape)
        losses = {}
        for name in ("clock", "geometry", "original", "clipped", "line", "randomized", "combined"):
            group, mses = [], []
            for seed in ([0] if name in ("clock", "geometry") else SEEDS):
                if seed == 0:
                    xy = prior if name == "clock" else project_to_paper_line(d["obs_vision"], prior)
                    pred = {"xy": xy, "contact": majority}
                else:
                    pred = dict(np.load(folder / f"a--{split}--{name}--{seed}.npz"))
                if name == "original" and split != "extra":
                    prev = np.load(sibling("loop-003_supervised") / f"a--{split}--tcn_video--{seed}.npz")
                    np.testing.assert_allclose(pred["xy"], prev["xy"], atol=1e-5)
                    np.testing.assert_array_equal(pred["contact"], prev["contact"])
                metrics, mse = score_a(d, pred)
                group.append(metrics(np.ones(len(mse), dtype=bool)))
                rows.append(dict(split=split, model=name, seed=seed, **group[-1]))
                mses.append(mse)
            losses[name] = np.stack(mses)
            summary.append(dict(split=split, model=name, fits=len(group),
                                **{k: np.mean([g[k] for g in group]) for k in group[0]}))
        if split != "val":
            rng = np.random.default_rng(1057)
            w = case_weights("a", split, d, rng, 4000)
            for first, second in [("combined", "original"), ("combined", "clipped"), ("combined", "line"),
                                  ("combined", "randomized"), ("combined", "geometry")]:
                contrasts.append(dict(split=split, first=first, second=second,
                                      **paired_effect(losses[first], losses[second], w, "a", rng)))
    csv_file("extension_seeds.csv", rows)
    csv_file("extension_scores.csv", summary)
    csv_file("extension_contrasts.csv", contrasts)
    for r in summary:
        if r["split"] == "extra":
            print(r)


if __name__ == "__main__":
    main()
