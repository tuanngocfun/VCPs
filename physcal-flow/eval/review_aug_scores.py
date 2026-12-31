"""Secondary matched video-flow experiment. Reuse fixed primary models."""
from collections import defaultdict

import numpy as np

from eval.review_io import SEEDS, sibling, test_sets
from eval.review_scores import case_weights, csv_file, paired_effect, score_a


def main():
    folder = sibling("loop-009_robust")
    tests = test_sets("a")
    tests["extra"] = dict(np.load(folder / "extra.npz"))
    rows, scores, deltas = [], [], []
    for split, data in tests.items():
        vals, losses = defaultdict(list), defaultdict(list)
        for method in ("flow_video", "flow_av", "grpo", "unet_av", "original", "randomized", "combined", "augflow"):
            if method in ("original", "randomized", "combined"):
                run = folder
            elif method == "augflow" or split == "extra":
                run = sibling("loop-011_augflow")
            elif method == "unet_av":
                run = sibling("loop-006_direct")
            else:
                run = sibling("loop-005_inference")
            for seed in SEEDS:
                with np.load(run / f"a--{split}--{method}--{seed}.npz") as f:
                    pred = dict(f)
                metric, mse = score_a(data, pred)
                result = metric(np.ones(len(mse), bool))
                if split == "fresh" and method in ("augflow", "flow_video"):
                    # The video and sampling noise are paired across all noise levels.
                    assert np.array_equal(pred["xy"][:300], pred["xy"][300:600])
                    assert np.array_equal(pred["xy"][:300], pred["xy"][600:])
                vals[method].append(result)
                losses[method].append(mse)
                rows.append(dict(split=split, model=method, seed=seed, **result))
            scores.append(dict(split=split, model=method, fits=len(vals[method]),
                               **{k: np.mean([v[k] for v in vals[method]]) for k in result}))
        if split != "val":
            rng = np.random.default_rng(312)
            w = case_weights("a", split, data, rng, 4000)
            for first, second in [("augflow", "flow_video"), ("augflow", "randomized"),
                                  ("augflow", "combined"), ("combined", "grpo"), ("combined", "flow_video")]:
                deltas.append(dict(split=split, first=first, second=second,
                                   **paired_effect(np.stack(losses[first]), np.stack(losses[second]), w, "a", rng)))
    csv_file("augflow_seeds.csv", rows)
    csv_file("augflow_scores.csv", scores)
    csv_file("augflow_contrasts.csv", deltas)


if __name__ == "__main__":
    main()
