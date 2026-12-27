"""Render paired synchronization results directly from the campaign tables."""

import csv
import json

import matplotlib
matplotlib.use("Agg")
from matplotlib import pyplot as plt
from matplotlib.lines import Line2D
import numpy as np

from eval.review_io import output, sibling


INK = "#162E40"
MUTED = "#4C6374"
GRID = "#DAE3E9"
BLUE = "#2558AD"
RUST = "#BA491D"
TEAL = "#00786C"


def read(path):
    with path.open(newline="") as f:
        return list(csv.DictReader(f))


def text(fig, x, y, label, size=10.5, color=INK, align="left", bold=False):
    fig.text(x, y, label, fontsize=size, color=color, ha=align, va="center",
             weight="bold" if bold else "normal")


def finish(fig, name):
    fig.savefig(output() / name, dpi=165, facecolor="white")
    plt.close(fig)


def timing():
    data = [r for r in read(sibling("loop-003_sweep") / "sync_scores.csv")
            if r["snr_db"] == "all" and r["delay_frames"] != "random"]
    styles = (
        ("video", "Video only", INK, (0, (5, 3)), None),
        ("split", "Audio + video, uncorrected", RUST, "-", "o"),
        ("blind", "Blind correction", BLUE, "-", "D"),
        ("known", "Known offset correction", TEAL, "-", "^"),
    )
    curves = {}
    for name, *_ in styles:
        rows = sorted((r for r in data if r["model"] == name), key=lambda r: float(r["delay_ms"]))
        curves[name] = np.array([[float(r["delay_ms"]), float(r["lift_f1"])] for r in rows])
    delays = curves["video"][:, 0]
    if len(np.unique(delays)) != len(delays) or 0 not in delays:
        raise ValueError("Delay sweep must include one zero-delay observation per method")

    fig, ax = plt.subplots(figsize=(11.4, 6.35))
    fig.subplots_adjust(left=.092, bottom=.194, top=.803, right=.963)
    text(fig, .036, .932, "Pen-lift detection across audio delays", 18.5, bold=True)
    text(fig, .037, .866,
         f'{data[0]["n"]} synthetic clips at each offset, averaged over {data[0]["fits"]} fits. Positive delay means the audio arrives late.',
         11, MUTED)
    ax.spines[:].set_visible(False)
    ax.set_axisbelow(True)
    ax.grid(axis="y", color=GRID, lw=.8)
    ax.tick_params(length=0, labelsize=10.5, colors=MUTED, pad=7)
    ax.axvline(0, color="#8B9DAA", linestyle=(0, (2, 3)), linewidth=1.35)
    for name, label, color, style, marker in styles:
        x, y = curves[name].T
        if not np.array_equal(x, delays) or not np.all((y >= 0) & (y <= 1)):
            raise ValueError(f"Invalid delay series for {name}")
        ax.plot(x, y, color=color, linestyle=style, lw=2.15 if marker else 1.8,
                marker=marker, ms=5.8 if marker == "^" else 5.1,
                markeredgecolor="white", markeredgewidth=.65, label=label)
    ax.set(xlim=(delays.min() - 6, delays.max() + 6), ylim=(0, 1),
           xticks=np.arange(-200, 201, 50), yticks=np.arange(6) / 5)
    ax.set_xlabel("Audio delay relative to video (ms)", fontsize=11, color=INK, labelpad=9)
    ax.set_ylabel("Lift F1", fontsize=11, color=INK, labelpad=9)
    ax.legend(loc="lower left", bbox_to_anchor=(.025, .046), borderaxespad=0,
              handlelength=2.65, handletextpad=.8, labelspacing=.65,
              labelcolor=INK, frameon=True, framealpha=1, edgecolor="white", fontsize=10.3)
    zero = np.flatnonzero(delays == 0)[0]
    ax.text(12, .248, "At zero delay", color=INK, weight="bold", fontsize=11)
    ax.text(12, .166, f'Uncorrected     {curves["split"][zero, 1]:.3f}', color=RUST, fontsize=10.5)
    ax.text(12, .094, f'Blind correction     {curves["blind"][zero, 1]:.3f}', color=BLUE, fontsize=10.5)
    text(fig, .037, .036,
         "Blind correction estimates delay from the sensor signals. Known offset correction reverses the shift but cannot recover clipped edges.",
         9.7, MUTED)
    finish(fig, "timing.png")


def architectures():
    rows = read(sibling("loop-009_compare") / "model_scores.csv")
    scores = {(r["mode"], r["condition"]): r for r in rows}
    fits = json.loads((sibling("loop-002_models") / "model_fits.json").read_text())
    modes = [
        ("video", "Video only", "—"),
        ("shared", "Shared", "No"),
        ("shared_jitter", "Shared", "Yes"),
        ("separate", "Separate", "No"),
        ("separate_jitter", "Separate", "Yes"),
        ("wide", "Wide separate", "No"),
        ("wide_jitter", "Wide separate", "Yes"),
    ]
    fig = plt.figure(figsize=(13, 6.35), facecolor="white")
    text(fig, .029, .934, "Position and lift accuracy under audio delay", 18.5, bold=True)
    text(fig, .030, .866,
         f'{rows[0]["n"]} synthetic clips, {rows[0]["fits"]} fits per model. Random delay applies one shift per clip from −200 to +200 ms in 60 Hz frame steps.',
         11, MUTED)
    top, bottom = .710, .181
    step = (top - bottom) / len(modes)
    for k in (0, 1, 3, 5, len(modes)):
        y = top - step * k
        fig.add_artist(Line2D([.029, .973], [y, y], transform=fig.transFigure, color=GRID, lw=1))
    text(fig, .030, .748, "Architecture", bold=True)
    text(fig, .186, .748, "Parameters", bold=True, align="center")
    text(fig, .285, .774, "Training", bold=True, align="center")
    text(fig, .285, .738, "jitter", bold=True, align="center")
    for i, (mode, label, jitter) in enumerate(modes):
        params = {f["parameters"] for f in fits if f["mode"] == mode}
        if len(params) != 1:
            raise ValueError(f"Missing or inconsistent parameter count for {mode}")
        y = top - (i + .5) * step
        text(fig, .030, y, label)
        text(fig, .186, y, f"{params.pop():,}", color=MUTED, align="center")
        text(fig, .285, y, jitter, align="center")

    panels = [
        ("rmse_mm", "Tip RMSE (mm)  ·  lower is better", .337, .516, .561, .635,
         (5.24, 6.75), (5.4, 5.8, 6.2, 6.6)),
        ("lift_f1", "Lift F1  ·  higher is better", .681, .839, .884, .954,
         (.58, 1.015), (.6, .7, .8, .9, 1.0)),
    ]
    for metric, title, left, right, zero_col, random_col, limits, ticks in panels:
        ax = fig.add_axes([left, bottom, right - left, top - bottom], facecolor="none")
        ax.set(xlim=limits, xticks=ticks, ylim=(len(modes) - .5, -.5), yticks=[])
        ax.spines[:].set_visible(False)
        ax.tick_params(length=0, labelsize=9.5, colors=MUTED, pad=6)
        ax.set_axisbelow(True)
        ax.grid(axis="x", color=GRID, lw=.75)
        text(fig, (left + random_col) / 2, .794, title, size=11, bold=True, align="center")
        for x, color, label in ((zero_col, BLUE, "Zero"), (random_col, RUST, "Random")):
            text(fig, x, .742, label, size=9.8, color=color, bold=True, align="center")
        for i, (mode, _, _) in enumerate(modes):
            a, b = [float(scores[mode, condition][metric]) for condition in ("aligned", "random")]
            if not limits[0] <= min(a, b) <= max(a, b) <= limits[1]:
                raise ValueError(f"Update {metric} axis to include all scores")
            ax.plot([a, b], [i-.115, i+.115], color="#97ABB8", lw=1.5)
            for v, offset, color, marker, col in (
                (a, -.115, BLUE, "o", zero_col), (b, .115, RUST, "D", random_col)
            ):
                ax.scatter(v, i + offset, s=42, marker=marker, color=color, zorder=3,
                           edgecolor="white", linewidth=.7)
                text(fig, col, top - (i + .5) * step, f"{v:.3f}", color=color, align="center")
    text(fig, .030, .083,
         "Blue circles show zero delay. Orange diamonds show random delay. Training jitter adds random audio offsets during fitting.",
         9.8, MUTED)
    text(fig, .030, .043,
         "Shared models use both sensors for both tasks. Separate models estimate position from video alone and contact from both sensors.",
         9.8, MUTED)
    finish(fig, "architectures.png")


if __name__ == "__main__":
    output().mkdir(parents=True, exist_ok=True)
    with plt.rc_context({"font.family": "DejaVu Sans"}):
        timing()
        architectures()
