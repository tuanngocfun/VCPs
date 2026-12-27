"""Render static figures directly from the audited rows. No model inference."""
import csv

import matplotlib
matplotlib.use("Agg")
from matplotlib import pyplot as plt
import numpy as np

from eval.review_io import output, sibling


INK = "#132d43"
TEAL = "#00796f"
CORAL = "#c14d27"
BLUE = "#395bb6"
GRID = "#dce4ea"


def read(path):
    with path.open() as f:
        return list(csv.DictReader(f))


def style(ax):
    ax.set_axisbelow(True)
    ax.grid(axis="x", color=GRID, lw=.8)
    ax.spines[:].set_visible(False)
    ax.tick_params(length=0, pad=7, colors=INK)
    ax.set_facecolor("white")


def pen():
    rows = read(output() / "augflow_seeds.csv")
    data = [(r["model"], float(r["rmse_mm"])) for r in rows if r["split"] == "extra"]
    fig, ax = plt.subplots(figsize=(10.7, 5.7))
    fig.subplots_adjust(left=.26, right=.93, bottom=.19, top=.79)
    style(ax)
    fig.text(.035, .91, "Pen-tip error across training seeds", color=INK, weight="bold", fontsize=18)
    fig.text(.035, .85, "500 additional synthetic clips at 10 dB    /    Each dot is one fit. Diamonds and labels show means.",
             color=INK, fontsize=10.5)
    order = [("flow_video", "Video flow"), ("flow_av", "Multimodal flow"),
             ("grpo", "GRPO"), ("unet_av", "Direct U-Net"), ("original", "Video TCN"),
             ("randomized", "Randomized TCN"), ("combined", "Randomized TCN + line"),
             ("augflow", "Randomized video flow")]
    mx = max(v for _, v in data)
    for i, (key, text) in enumerate(order):
        x = np.array([v for k, v in data if k == key])
        assert len(x) == 5
        c = TEAL if i >= 5 else BLUE
        ax.hlines(i, x.min(), x.max(), color=c, lw=1, alpha=.55)
        ax.scatter(x, i + np.linspace(-.14, .14, 5), color=c, alpha=.6, s=29, linewidths=0)
        ax.scatter(x.mean(), i, s=65, marker="D", color=c, edgecolor="white", lw=.9, zorder=5)
        ax.text(1.016, i, f"{x.mean():.2f}", ha="left", va="center", transform=ax.get_yaxis_transform(),
                color=c, weight="bold", fontsize=10.5)
    ax.axhline(4.5, color=GRID, lw=1.2)
    ax.set(yticks=np.arange(len(order)), yticklabels=[name for key, name in order],
           xlim=(0, mx*1.04), ylim=(7.55, -.55))
    ax.set_xlabel("Tip RMSE (mm)    •    Lower is better", labelpad=9)
    fig.text(.035, .018, "Exploratory comparison. The last three rows use varied training geometry and sensor noise.",
             color=INK, fontsize=9.5)
    fig.savefig(output() / "pen.png", dpi=160)
    plt.close(fig)


def dice():
    rows = read(sibling("loop-008_scores") / "scores_b.csv")
    values = {(r["split"], r["group"], r["model"]): float(r["brier"]) for r in rows}
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.9), sharex=True, sharey=True)
    fig.subplots_adjust(left=.10, right=.975, wspace=.13, top=.70, bottom=.24)
    fig.text(.035, .90, "Dice forecasts by release conditions", fontsize=18, color=INK, weight="bold")
    fig.text(.035, .83, "500 paired releases per group    /    Brier score, lower is better", fontsize=11, color=INK)
    for ax, split, label in zip(axes, ("fresh_s2", "fresh_s3"), ("Corrected MuJoCo", "Event solver")):
        style(ax)
        ax.set_title(label, loc="left", color=INK, weight="bold", fontsize=12)
        ax.axvline(5/6, color=INK, lw=1.25, linestyle=(0, (4, 3)), label="Uniform (0.833)")
        for key, legend, color, offset in [("rank_height", "Face rank + height", TEAL, -.21),
                                          ("mlp_release", "Release MLP", CORAL, 0),
                                          ("fmpe", "Flow", BLUE, .21)]:
            x = [values[split, k, key] for k in ("low", "mid", "high")]
            ax.barh(np.arange(3) + offset, x, height=.178, label=legend, color=color)
            for pos, score in enumerate(x):
                ax.text(score+.012, pos+offset, f"{score:.3f}", va="center", color=color, fontsize=9)
        ax.set(yticks=[0, 1, 2], yticklabels=["Low", "Mid", "High"], xticks=np.arange(6)/5,
               ylim=(2.5, -.5), xlim=(0, 1.02))
    fig.legend(*axes[0].get_legend_handles_labels(), ncol=4, frameon=False, loc="lower center",
               bbox_to_anchor=(.5, .067), fontsize=10)
    fig.text(.035, .025, "Means over five fits for MLP and flow. Rank frequencies use the training set. Groups describe release, not impact count.",
             fontsize=9, color=INK)
    fig.savefig(output() / "dice.png", dpi=160)
    plt.close(fig)


if __name__ == "__main__":
    plt.rcParams.update({"font.family": "DejaVu Sans", "axes.labelcolor": INK, "font.size": 10.5})
    pen()
    dice()
