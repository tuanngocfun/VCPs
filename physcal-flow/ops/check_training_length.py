"""Does the Step 1 gain depend on training length? Development writers only: the test split is never loaded.

  python -B -m ops.check_training_length train MULTIPLIER FIRST_SEED RUNS OUT.json    needs CAMPAIGN_DIR and a GPU
  python -B -m ops.check_training_length show results/rehearsal/training_length.json

MULTIPLIER scales the 1,600 updates of both position networks. The readers keep their 1,200 updates.
"""
import json
from pathlib import Path
import sys

import numpy as np
from scipy import stats


def train(multiplier, first, runs, out):
    from models import rehearsal as r
    original, rows = r.optimize, []
    r.optimize = lambda model, steps, objective: original(model, steps * multiplier if steps == 1600 else steps, objective)
    fit, dev = r.load("fit", True), r.load("dev", True)
    writer = dev["writer"]
    ids = np.unique(writer)
    assert len(ids) == 8

    def strokes(path, data):
        return r.ink(path, data["detected"], data["lengths"])

    def error(reader, path):
        e = r.read(reader, strokes(path, dev), dev["text"])
        return [100 * float(e[writer == i].mean()) for i in ids]

    for seed in range(first, first + runs):
        row = dict(updates=1600 * multiplier, seed=seed)
        for arm in ("p0", "p1"):
            net = r.fit_position(seed, fit, arm)
            reader = r.fit_reader(seed, strokes(r.track(net, fit, arm), fit), fit["text"])
            path = r.track(net, dev, arm)
            row[arm], row[arm + "_rmse_mm"] = error(reader, path), r.rmse(path, dev)
        row["geometry"] = error(r.fit_reader(seed, strokes(fit["geometry"], fit), fit["text"]), dev["geometry"])
        rows.append(row)
        Path(out).write_text(json.dumps(rows, indent=1) + "\n")


def interval(x):
    half = stats.t.ppf(.975, len(x) - 1) * np.std(x, ddof=1) / len(x) ** .5
    return f"{np.mean(x):.2f} (95% interval {np.mean(x) - half:.2f} to {np.mean(x) + half:.2f})"


def show(path):
    rows = json.loads(Path(path).read_text())
    gain = {(r["updates"], r["seed"]): np.subtract(r["p0"], r["p1"]) for r in rows}
    for updates in sorted({r["updates"] for r in rows}):
        part = [r for r in rows if r["updates"] == updates]
        g = np.array([gain[updates, r["seed"]] for r in part])
        level = "  ".join(f"{m} {np.mean([r[m] for r in part]):.2f}" for m in ("p0", "p1", "geometry"))
        print(f"{updates} updates, {len(part)} runs: {level}  gain over writers {interval(g.mean(0))}, runs {g.mean(1).min():.2f} to {g.mean(1).max():.2f}")
    short, long = min(r["updates"] for r in rows), max(r["updates"] for r in rows)
    seeds = [s for u, s in gain if u == long and (short, s) in gain]
    drop = np.array([gain[short, s] - gain[long, s] for s in seeds])
    print(f"Same {len(seeds)} seeds, drop in gain: over writers {interval(drop.mean(0))}, over runs {interval(drop.mean(1))}")


if __name__ == "__main__":
    if sys.argv[1] == "train":
        train(*map(int, sys.argv[2:5]), sys.argv[5])
    else:
        show(sys.argv[2])
