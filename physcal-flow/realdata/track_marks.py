"""Automatic three-ring baseline for marked takes of the PhysCal recording kit.

Use dark opaque rings on a light barrel, against a lighter background. Supply
the recording view, never edited labels. Input orientation is the stored raster.
Confidence measures shape and spacing agreement, not a calibrated probability.
If no complete unambiguous triple is found, all three observations are missing.
"""
import argparse
import csv
from itertools import combinations
from pathlib import Path

import av
import cv2
import numpy as np


FIELDS = (["frame", "pts_ns"] +
          [f"m{i}_{suffix}" for i in (1, 2, 3) for suffix in ("u", "v", "vis")] +
          [f"m{i}_confidence" for i in (1, 2, 3)])


def detect(gray, view, threshold):
    scale = min(gray.shape) / 1080.
    mask = cv2.inRange(gray, 0, threshold)
    contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    rings = []
    for contour in contours:
        x, y, w, h = cv2.boundingRect(contour)
        if x == 0 or y == 0 or x+w >= gray.shape[1] or y+h >= gray.shape[0]:
            continue
        if not 16 * scale < max(w, h) < 95 * scale:
            continue
        center, sides, _ = cv2.minAreaRect(contour)
        a, b = sorted(sides)
        if not 4*scale < a < 32*scale or not 20*scale < b < 85*scale or b < 1.4*a:
            continue
        fill = min(1., cv2.contourArea(contour) / (a*b))
        if fill >= .65:
            rings.append((np.array(center), fill, b))
    if not 3 <= len(rings) <= 20:
        return None
    # The far end points up in upright view A, right in sideways view B.
    rings.sort(key=lambda r: -r[0][1] if view == "A" else r[0][0])
    possible = []
    for triple in combinations(rings, 3):
        points, fill, width = map(np.asarray, zip(*triple))
        if width.min() < width.max() * .7:
            continue
        d = np.diff(points, axis=0)
        gaps = np.linalg.norm(d, axis=1)
        if gaps.min() < 35*scale or gaps.max() > 230*scale:
            continue
        ratio_error = abs(np.log(gaps[0]/gaps[1]))
        off = np.linalg.norm(d[0]/gaps[0] - d[1]/gaps[1])
        if off <= .12 and ratio_error <= .35:
            quality = np.exp(-.5*((off/.08)**2 + (ratio_error/.25)**2))
            possible.append((points, fill * quality))
    if len(possible) != 1:
        return None
    return possible[0]


def track(movie, output, view, threshold):
    if not 0 <= threshold <= 255:
        raise ValueError("threshold must be in [0,255]")
    hits = total = 0
    last = None
    with av.open(str(movie)) as container, output.open("x", newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow(FIELDS)
        for i, frame in enumerate(container.decode(video=0)):
            if frame.pts is None:
                raise ValueError(f"Missing presentation time at frame {i}")
            pts = int(frame.pts * frame.time_base * 1_000_000_000)
            if last is not None and pts <= last:
                raise ValueError(f"Non-increasing presentation time at frame {i}")
            last = pts
            found = detect(frame.to_ndarray(format="gray"), view, threshold)
            row = [i, pts]
            if found is None:
                row += ["", "", 0] * 3 + [0., 0., 0.]
            else:
                hits += 1
                points, confidence = found
                for u, v in points:
                    row += [f"{u:.3f}", f"{v:.3f}", 2]
                row += [f"{p:.5f}" for p in confidence]
            writer.writerow(row)
            total += 1
    if not total:
        raise ValueError("Empty video")
    print(f"{hits}/{total} frames with three marks ({hits/total:.2%})")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("movie", type=Path)
    p.add_argument("output", type=Path, help="New raw track CSV, separate from frames.csv")
    p.add_argument("--view", choices=["A", "B"], required=True)
    p.add_argument("--threshold", type=int, default=40, help="Maximum grayscale level for dark bands")
    args = p.parse_args()
    if args.output.name == "frames.csv":
        p.error("Keep raw tracks separate from frames.csv")
    cv2.setNumThreads(1)
    track(args.movie, args.output, args.view, args.threshold)
