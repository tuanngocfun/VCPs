"""Locate blue printed crosses in stored frames. A person must approve both views.

First use extract to obtain two stored frames without rotation. Read off the four
approximate outer cross centers in order C00 C04 C15 C19. Use propose with those
coordinates. Inspect every ID and center on both overlays. Only then use confirm
to create camera_points.csv. Re-extract if the camera or sheet moved.
"""
import argparse
import csv
import hashlib
from pathlib import Path

import av
import cv2
import numpy as np


POINTS = np.array([(x, y) for y in (-38, -13, 13, 38) for x in (-44, -22, 0, 22, 44)],
                  dtype=np.float32)
OUTER = [0, 4, 15, 19]
TEST = {1, 3, 6, 8, 11, 13, 16, 18}
HEADER = ["point_id", "when", "paper_x_mm", "paper_y_mm", "u", "v", "role"]


def extract(movie, frames, folder):
    if not 0 <= frames[0] < frames[1]:
        raise ValueError("Expected before and after frame indices in order")
    folder.mkdir()
    with av.open(str(movie)) as container:
        for index, frame in enumerate(container.decode(video=0)):
            if index in frames:
                when = "before" if index == frames[0] else "after"
                output = folder / f"{when}.png"
                if not cv2.imwrite(str(output), frame.to_ndarray(format="bgr24")):
                    raise IOError(output)
                if when == "after":
                    return
    raise ValueError("Requested index exceeds video length")


def locate(image, anchors):
    corners = np.asarray(anchors, dtype=np.float32).reshape(4, 2)
    if not np.isfinite(corners).all() or not cv2.isContourConvex(corners[[0, 1, 3, 2]]):
        raise ValueError("Check corner order and coordinates")
    H = cv2.getPerspectiveTransform(POINTS[OUTER], corners)
    expected = cv2.perspectiveTransform(POINTS[:, None], H)[:, 0]
    mask = cv2.inRange(cv2.cvtColor(image, cv2.COLOR_BGR2HSV), (90, 55, 60), (134, 255, 255))
    _, _, stats, centers = cv2.connectedComponentsWithStats(mask)
    centers = centers[1:][stats[1:, cv2.CC_STAT_AREA] >= 5]
    result = []
    for i, prediction in enumerate(expected):
        near = np.linalg.norm(expected-prediction, axis=1)
        distance = np.linalg.norm(centers-prediction, axis=1)
        candidates = np.flatnonzero(distance < .35 * np.partition(near, 1)[1])
        if len(candidates) != 1:
            raise ValueError(f"Missing or ambiguous C{i:02d}. Refine anchors or inspect sheet.")
        result.append(centers[candidates[0]])
    if len(np.unique(result, axis=0)) != 20:
        raise ValueError("An image point was assigned twice")
    return np.array(result)


def approval_code(path):
    digest = hashlib.sha256()
    for name in ("before.png", "after.png", "proposal.csv"):
        digest.update((path/name).read_bytes())
    return digest.hexdigest()[:16]


def propose(source, output, anchors, bars):
    scale = np.asarray(bars) / 100.
    if not np.isfinite(scale).all() or np.any(scale <= 0):
        raise ValueError("Supply the lengths of both printed bars")
    output.mkdir()
    rows = []
    for when in ("before", "after"):
        image = cv2.imread(str(source/f"{when}.png"))
        if image is None:
            raise ValueError(f"Missing {when} image")
        points = locate(image, anchors)
        for i, ((x, y), (u, v)) in enumerate(zip(POINTS*scale, points)):
            label = f"C{i:02d}"
            rows.append([label, when, x, y, f"{u:.4f}", f"{v:.4f}", "test" if i in TEST else "fit"])
            center = (round(u), round(v))
            cv2.circle(image, center, 6, (0, 0, 255), 1)
            cv2.putText(image, label, (center[0]+7, center[1]-5),
                        cv2.FONT_HERSHEY_SIMPLEX, .4, (0, 0, 220), 1, cv2.LINE_AA)
        if not cv2.imwrite(str(output/f"{when}.png"), image):
            raise IOError("Cannot save cross preview")
    with (output/"proposal.csv").open("x", newline="") as f:
        csv.writer(f).writerows([HEADER, *rows])
    return approval_code(output)


def confirm(preview, code, output):
    if code != approval_code(preview):
        raise ValueError("Incorrect human approval code or changed preview")
    with output.open("xb") as f:
        f.write((preview/"proposal.csv").read_bytes())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    a = sub.add_parser("extract")
    a.add_argument("movie", type=Path)
    a.add_argument("source", type=Path)
    a.add_argument("--frames", nargs=2, type=int, required=True, metavar=("BEFORE", "AFTER"))
    b = sub.add_parser("propose")
    b.add_argument("source", type=Path)
    b.add_argument("preview", type=Path)
    b.add_argument("--corners", nargs=8, type=float, required=True, metavar="PIXEL")
    b.add_argument("--bars-mm", nargs=2, type=float, required=True, metavar=("HORIZONTAL", "VERTICAL"))
    c = sub.add_parser("confirm")
    c.add_argument("preview", type=Path)
    c.add_argument("output", type=Path)
    c.add_argument("--reviewed", required=True, help="Code printed by propose after checking both views")
    args = parser.parse_args()
    if args.action == "extract":
        extract(args.movie, args.frames, args.source)
    elif args.action == "propose":
        code = propose(args.source, args.preview, args.corners, args.bars_mm)
        print(f"Inspect before.png and after.png in {args.preview}. If all 40 points agree, use --reviewed {code}")
    else:
        confirm(args.preview, args.reviewed, args.output)
