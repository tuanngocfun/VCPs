"""Render paired tracking and OnHW comparisons from the audit's score tables."""

import csv
import os

import matplotlib
matplotlib.use("Agg")
from matplotlib import pyplot as plt
from matplotlib.lines import Line2D
import numpy as np

from eval.review_io import output, sibling


INK = "#162E40"
MUTED = "#506779"
GRID = "#DAE3E9"
BLUE = "#2359A6"
RUST = "#AF4819"
TEAL = "#00786C"


def read(path):
    with path.open(newline="") as f:
        return list(csv.DictReader(f))


def paired_rows(scores, seeds, column, metric):
    """Verify reported means against individual fits and align conditions by seed."""
    summaries = {(r["model"], r[column]): r for r in scores}
    values = {}
    for r in seeds:
        key = (r["model"], r[column])
        values.setdefault(key, {})[int(r["seed"])] = float(r[metric])
    for key, row in summaries.items():
        runs = values[key]
        if len(runs) != int(row["fits"]) or not np.isclose(
            np.mean(list(runs.values())), float(row[metric]), atol=2e-8, rtol=0
        ):
            raise ValueError(f"Aggregate and seed rows disagree for {key}")

    def pair(name, before, after):
        x, y = values[name, before], values[name, after]
        if x.keys() != y.keys():
            raise ValueError(f"Seed mismatch for {name}")
        return np.array([(x[k], y[k]) for k in sorted(x)])
    return summaries, pair


def label(fig, x, y, text, size=10.5, color=INK, align="left", bold=False):
    fig.text(x, y, text, ha=align, va="center", color=color, fontsize=size,
             weight="bold" if bold else "normal")


def layout(labels, title, subtitle, separators):
    """Shared row positions for text columns and dot plots."""
    n = len(labels)
    fig = plt.figure(figsize=(12, 2.65 + n * .49), facecolor="white")
    label(fig, .032, .934, title, size=18, bold=True)
    label(fig, .033, .873, subtitle, size=10.7, color=MUTED)
    top, bottom = .711, .17
    step = (top - bottom) / n
    rows = top - (np.arange(n) + .5) * step
    for y in (top, bottom, *(top - k * step for k in separators)):
        fig.add_artist(Line2D([.032, .968], [y, y], transform=fig.transFigure,
                              color=GRID, lw=1.0, zorder=0))
    for text, y in zip(labels.values(), rows):
        label(fig, .033, y, text, size=10.5)

    def panel(left, right, limits, ticks):
        ax = fig.add_axes([left, bottom, right - left, top - bottom])
        ax.set_facecolor("none")
        ax.set_ylim(n - .5, -.5)
        ax.set_yticks([])
        ax.set_xlim(*limits)
        ax.set_xticks(ticks)
        ax.tick_params(axis="x", labelsize=9.5, colors=MUTED, length=0, pad=6)
        ax.spines[:].set_visible(False)
        ax.set_axisbelow(True)
        ax.grid(axis="x", color=GRID, lw=.75)
        return ax
    return fig, rows, panel


def key(fig, x, text, color, marker):
    fig.add_artist(Line2D([x], [.748], marker=marker, markersize=6.5, lw=0,
                          color=color, transform=fig.transFigure))
    label(fig, x + .012, .748, text, color=color, size=10)


def save(fig, name):
    fig.savefig(output() / name, dpi=165, facecolor="white")
    plt.close(fig)


def tracking():
    root = sibling("loop-006_evaluate")
    def stress(file, group="all"):
        return [r for r in read(root / file) if r["split"] == "stress" and r["group"] == group]
    scores, pair = paired_rows(stress("scores.csv"), stress("seeds.csv"), "mask", "rmse_mm")
    bounds = {r["first"]: r for r in stress("contrasts.csv")
              if r["first"] == r["second"] and r["first_mask"] == "tracked"
              and r["second_mask"] == "visible" and r["metric"] == "rmse_mm"}
    affected = int(stress("scores.csv", "affected")[0]["n"])
    n = scores["clock", "visible"]["n"]
    labels = {
        "clock": "Time only",
        "clean": "Standard geometry",
        "random": "Varied geometry",
        "mix": "Mixed geometry",
        "retime": "Mixed + retiming",
        "robust": "Mixed + retiming + gaps",
        "robust_only": "Varied + retiming + gaps",
    }
    fig, rows, panel = layout(
        labels, "Pen tracking under intermittent keypoint loss",
        f"{n} paired synthetic clips with varied stroke timing. Extra tracking gaps removed visible points in {affected} clips.",
        separators=(1, 4),
    )
    label(fig, .033, .748, "Training condition", bold=True)
    label(fig, .345, .798, "Tip RMSE (mm)", align="center", bold=True)
    label(fig, .303, .748, "Natural", color=MUTED, align="center")
    label(fig, .391, .748, "Gaps", color=TEAL, align="center")
    label(fig, .588, .798, "Added error (mm)", bold=True, align="center")
    label(fig, .588, .748, "Gaps minus natural", color=MUTED, align="center", size=10)
    label(fig, .863, .798, "Event F1 with gaps", align="center", bold=True)
    key(fig, .775, "Pen down", BLUE, "o")
    key(fig, .883, "Lift-off", RUST, "D")
    change = panel(.461, .715, (-.018, .443), np.arange(5) / 10)
    events = panel(.766, .961, (0, .64), [0, .2, .4, .6])
    for i, (model, y) in enumerate(zip(labels, rows)):
        runs = pair(model, "visible", "tracked")
        before, after = runs.mean(axis=0)
        label(fig, .303, y, f"{before:.2f}", color=MUTED, align="center")
        label(fig, .391, y, f"{after:.2f}", color=TEAL, align="center", bold=True)
        delta = after - before
        if model != "clock":
            ci = bounds[model]
            if not np.isclose(delta, float(ci["delta"])):
                raise ValueError(f"Unexpected direction for {model} contrast")
            change.hlines(i, float(ci["lo"]), float(ci["hi"]), color=TEAL, lw=2.0)
        change.scatter(delta, i, s=50, color=TEAL, edgecolor="white", linewidth=.9, zorder=3)
        row = scores[model, "tracked"]
        for field, offset, color, marker in [("onset_f1", -.11, BLUE, "o"), ("offset_f1", .11, RUST, "D")]:
            events.scatter(float(row[field]), i + offset, color=color, marker=marker, s=34, zorder=3)
    label(fig, .033, .074, "Natural visibility includes physical occlusions. Each video TCN score averages five fits. The time-only baseline uses no sensors.",
          size=9.6, color=MUTED)
    label(fig, .033, .033, "Lines show 95% paired bootstrap intervals over clips and seeds. A pen event counts as matched within two frames.",
          size=9.6, color=MUTED)
    save(fig, "tracking.png")


def real():
    root = sibling(os.environ.get("REAL_STAGE", "loop-005_real"))
    scores, pair = paired_rows(read(root / "real_scores.csv"), read(root / "real_seeds.csv"),
                               "condition", "rmse")
    row = scores["mean", "clean"]
    labels = {
        "mean": "Training mean trajectory",
        "ridge_frame": "Ridge · frame centroid",
        "ridge_video": "Ridge · video sequence",
        "ridge_imu": "Ridge · IMU sequence",
        "ridge_fusion": "Ridge · fusion",
        "video": "TCN · video",
        "imu": "TCN · IMU",
        "fusion": "TCN · fusion",
        "robust": "TCN · fusion + gap training",
    }
    data = {m: pair(m, "clean", "burst") for m in labels}
    kernel = {r["condition"]: r for r in read(sibling("loop-013_kernel") / "kernel_scores.csv")
              if r["model"] == "kernel"}
    if any(kernel[k]["recordings"] != row["recordings"] for k in ("clean", "burst")):
        raise ValueError("Kernel and TCN recording counts must agree")
    labels["kernel"] = "RBF kernel ridge · fusion"
    data["kernel"] = np.array([[float(kernel[k]["rmse"]) for k in ("clean", "burst")]])
    fig, rows, panel = layout(
        labels, "OnHW trajectory error with and without a camera gap",
        f'{row["views"]} validation views grouped into {row["recordings"]} equally weighted recordings. The gap removes 25 of 100 resampled camera positions.',
        separators=(1, 5, 9),
    )
    label(fig, .033, .748, "Estimator", bold=True)
    label(fig, .463, .798, "Normalized radial RMSE", bold=True, align="center")
    key(fig, .372, "Clean", BLUE, "o")
    key(fig, .471, "Camera gap", RUST, "D")
    for x, title, color in [(.739, "Clean", BLUE), (.832, "Gap", RUST), (.927, "Change", INK)]:
        label(fig, x, .748, title, color=color, align="center", bold=True)
    left = np.floor(20 * min(a.min() for a in data.values())) / 20
    right = np.ceil(20 * max(a.max() for a in data.values())) / 20
    ax = panel(.273, .666, (left - .008, right + .008), np.arange(left, right + .001, .05))
    for i, (values, y) in enumerate(zip(data.values(), rows)):
        clean, gap = values.mean(axis=0)
        ax.plot([clean, gap], [i-.11, i+.11], color="#8DA3AD", lw=1.6, zorder=1)
        for j, (color, marker, offset) in enumerate([(BLUE, "o", -.11), (RUST, "D", .11)]):
            seq = values[:, j]
            ax.hlines(i + offset, seq.min(), seq.max(), lw=2.0, color=color, alpha=.58)
            ax.scatter(seq.mean(), i + offset, color=color, s=43, marker=marker,
                       edgecolor="white", linewidth=.75, zorder=3)
        label(fig, .739, y, f"{clean:.4f}", color=BLUE, align="center")
        label(fig, .832, y, f"{gap:.4f}", color=RUST, align="center")
        delta = gap - clean
        label(fig, .927, y, f"{delta:+.4f}" if abs(delta) >= .00005 else "0.0000", align="center")
    label(fig, .033, .076, "Lower error is better. Change is gap minus clean. Horizontal lines show the range across five TCN fits, with markers at the mean.",
          size=9.6, color=MUTED)
    label(fig, .033, .036, "Fusion combines video with the pen’s IMU and force signals. The same gap affects all views of each recording.",
          size=9.6, color=MUTED)
    save(fig, "real.png")


if __name__ == "__main__":
    output().mkdir(exist_ok=True, parents=True)
    with plt.rc_context({"font.family": "DejaVu Sans", "text.color": INK}):
        tracking()
        real()
