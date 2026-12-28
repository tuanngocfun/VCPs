"""Write the two pages to print, at exact size (print at 100 %, never "fit to page").

  sheet_a5.pdf       A5 landscape writing sheet. One new sheet per take. Coordinates in mm, origin = centre of the writing box,
                     x = writer's right, y = away from the writer. Same crosses as make_rehearsal.py.
  sheet_a5_left.pdf  the same for left-handed writers: tap target and card line are mirrored, the crosses are not.
  charuco_a4.pdf     board for the lens calibration, 10 x 7 squares of 25 mm.

  python make_sheet.py [--out DIR]
"""
import argparse
from pathlib import Path

import cv2
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

CROSSES = [(x, y) for y in (-38, -13, 13, 38) for x in (-44, -22, 0, 22, 44)]
BASELINES = [34 - 8 * i for i in range(10)]            # ten rows, two columns
MM = 1 / 25.4


def page(w, h):
    fig = plt.figure(figsize=(w * MM, h * MM)); ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(-w / 2, w / 2); ax.set_ylim(-h / 2, h / 2); ax.axis("off"); return fig, ax


def sheet(path, side=1):
    """side = 1 for right-handed, -1 for left-handed writers."""
    fig, ax = page(210, 148); line = lambda x, y, **k: ax.plot(x, y, solid_capstyle="butt", **k)
    ax.add_patch(plt.Rectangle((-45, -40), 90, 80, fill=False, ec="#9AA5AE", lw=.7))
    for y in BASELINES:
        for a, b in ((-41, -2), (3, 42)):
            line([a, b], [y, y], color="#C9D1D8", lw=.5)
    for i, (x, y) in enumerate(CROSSES):
        for dx, dy in ((2, 0), (0, 2)):
            line([x - dx, x + dx], [y - dy, y + dy], color="#1D6FD0", lw=.85)      # blue, so a scan can separate them from black ink
    x = -55 * side; ax.add_patch(plt.Circle((x, 0), 3, fill=False, ec="#C0483A", lw=1.)); line([x - 1, x + 1], [0, 0], color="#C0483A", lw=.6); line([x, x], [-1, 1], color="#C0483A", lw=.6); ax.text(x, -6.5, "tap here", ha="center", fontsize=6, color="#C0483A")
    c = 90 / 2 ** .5; ax.plot([-side * 103, -side * 56], [2 * c - 103, 2 * c - 56], color="#5B6770", lw=.8, dashes=(5, 3)); line([-side * (c - 2), -side * (c + 2)], [c - 2, c + 2], color="#5B6770", lw=.8)      # foot of the card, 90 mm from the page centre
    ax.text(-side * (c + 14), c - 7.5, "card, view A", rotation=45 * side, ha="center", va="center", fontsize=6.5, color="#5B6770")
    for (x, y), (dx, dy) in (((-50, 52), (100, 0)), ((85 * side, -50), (0, 100))):
        line([x, x + dx], [y, y + dy], color="#1F2933", lw=.6)
        for t in range(0, 101, 10):
            u, v = x + dx * t / 100, y + dy * t / 100; s = 2 if t % 50 == 0 else 1; line([u - (s if dy else 0), u + (s if dy else 0)], [v - (s if dx else 0), v + (s if dx else 0)], color="#1F2933", lw=.6)
    ax.text(0, 57, "Must measure 100 mm with a steel ruler. If not, write down what you measured.", ha="center", fontsize=7, color="#5B6770"); ax.text(90 * side, 0, "100 mm", ha="center", rotation=90, va="center", fontsize=7, color="#5B6770")
    ax.text(-100, -66, f"Writer W____   Session S____   Take T____   {'RIGHT' if side > 0 else 'LEFT'}-handed. This line is nearest to the writer", fontsize=7, color="#1F2933"); fig.savefig(path); plt.close(fig)


def board(path):
    b = cv2.aruco.CharucoBoard((10, 7), 25., 18., cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_5X5_100)); im = b.generateImage((5000, 3500), marginSize=0, borderBits=1); fig, ax = page(297, 210)
    ax.imshow(im, cmap="gray", extent=(-125, 125, -87.5, 87.5), interpolation="nearest"); ax.set_xlim(-148.5, 148.5); ax.set_ylim(-105, 105)
    ax.text(0, -96, "ChArUco board, 10 x 7 squares of 25 mm, markers 18 mm, DICT_5X5_100. Glue it to something flat and stiff.", ha="center", fontsize=8, color="#5B6770"); fig.savefig(path, dpi=600); plt.close(fig)


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--out", default=str(Path(__file__).parent / "print")); v = a.parse_args(); out = Path(v.out); out.mkdir(parents=True, exist_ok=True)
    sheet(out / "sheet_a5.pdf"); sheet(out / "sheet_a5_left.pdf", -1); board(out / "charuco_a4.pdf"); print("wrote", out)
