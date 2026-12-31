"""Automatic three-ring baseline for marked takes of the PhysCal recording kit.

Use dark opaque rings on a light barrel, against a lighter background. Supply
the view and the tip-nearest band centre on one clear setup frame before writing.
This identifies the physical order only. Never supply edited tracks or labels.
The grip must remain consistent throughout the take. Use the stored raster.
Confidence measures shape and spacing agreement, not a calibrated probability.
If no complete unambiguous triple is found, all three observations are missing.
"""
import argparse
import csv
import hashlib
import json
from itertools import combinations
from pathlib import Path
from tempfile import TemporaryDirectory

import av
import cv2
import numpy as np


FIELDS = (["frame", "pts_ns"] +
          [f"m{i}_{suffix}" for i in (1, 2, 3) for suffix in ("u", "v", "vis")] +
          [f"m{i}_confidence" for i in (1, 2, 3)])


def _triple(gray, threshold):
    """Find a single plausible triple. The endpoints have no physical order yet."""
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
    possible = []
    for triple in combinations(rings, 3):
        points, fill, width = map(np.asarray, zip(*triple))
        if width.min() < width.max() * .7:
            continue
        # Order along the axis with the greater spread, independent of rotation.
        order = np.argsort(points[:, np.ptp(points, axis=0).argmax()])
        points, fill = points[order], fill[order]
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


def order_axis(gray, threshold, m1):
    """Resolve reflection on an unscored setup frame. Only the sign is supervised."""
    found = _triple(gray, threshold)
    if found is None:
        raise ValueError("Order frame needs one clear triple of bands")
    points, _ = found
    uv = np.asarray(m1, dtype=float)
    if uv.shape != (2,) or not ((uv >= 0) & (uv < gray.shape[::-1])).all():
        raise ValueError("Expected m1 coordinates inside the stored raster")
    distance = np.linalg.norm(points - uv, axis=1)
    tolerance = .25 * np.linalg.norm(np.diff(points, axis=0), axis=1).min()
    if distance.argmin() == 1 or distance.min() > tolerance:
        raise ValueError("Identify the centre of the tip-nearest end band on the setup frame")
    axis = points[2] - points[0]
    if distance.argmin() == 2:
        axis *= -1
    return axis / np.linalg.norm(axis)


def detect(gray, axis, threshold):
    """Assign IDs from the measured setup axis. Reject ambiguous rotations."""
    axis = np.asarray(axis, dtype=float)
    if axis.shape != (2,) or not np.isclose(np.linalg.norm(axis), 1):
        raise ValueError("Supply a unit vector from order_axis")
    found = _triple(gray, threshold)
    if found is None:
        return None
    points, confidence = found
    delta = points[2] - points[0]
    alignment = delta @ axis / np.linalg.norm(delta)
    # Require consistency with the fixed grip to within 60 degrees.
    if abs(alignment) < .5:
        return None
    return found if alignment > 0 else (points[::-1], confidence[::-1])


def setup(movie, index, threshold, m1):
    with av.open(str(movie)) as container:
        for i, frame in enumerate(container.decode(video=0)):
            if i == index:
                return order_axis(frame.to_ndarray(format="gray"), threshold, m1)
    raise ValueError("Order frame outside video")


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def verify_order(movie, tracks, view):
    """Check that the saved order record still describes this movie and track."""
    sidecar = tracks.with_name(tracks.name + ".order.json")
    if not sidecar.is_file():
        raise ValueError("Missing physical band order evidence")
    record = json.loads(sidecar.read_text())
    if not isinstance(record, dict) or view not in ("A", "B") or record.get("view") != view:
        raise ValueError("Order record does not match the recording view")
    if record.get("tracks_sha256") != digest(tracks) or record.get("video_sha256") != digest(movie):
        raise ValueError("Order record does not match the track CSV or movie")
    index, threshold = record.get("order_frame"), record.get("threshold")
    if type(index) is not int or index < 0 or type(threshold) is not int or not 0 <= threshold <= 255:
        raise ValueError("Invalid order frame index or detection threshold")
    for key in ("m1", "axis"):
        values = record.get(key)
        if (not isinstance(values, list) or len(values) != 2 or
                not all(type(v) in (int, float) and np.isfinite(v) for v in values)):
            raise ValueError(f"Invalid {key} in band order evidence")
    axis = setup(movie, index, threshold, record["m1"])
    if not np.allclose(axis, record["axis"], rtol=0, atol=1e-5):
        raise ValueError("Setup frame no longer agrees with the saved order")
    with tracks.open(newline="") as f:
        row = next((r for i, r in enumerate(csv.DictReader(f)) if i == index), None)
    if row is None or row.get("frame") != str(index):
        raise ValueError("Order frame missing from tracks")
    try:
        delta = np.array([float(row["m3_"+k]) - float(row["m1_"+k]) for k in ("u", "v")])
    except (KeyError, TypeError, ValueError) as error:
        raise ValueError("Order frame missing band coordinates") from error
    if not np.isfinite(delta).all() or delta @ axis <= 0:
        raise ValueError("Track disagrees with setup band order")
    return record


def track(movie, output, view, threshold, order_frame, m1):
    if not 0 <= threshold <= 255:
        raise ValueError("threshold must be in [0,255]")
    if view not in ("A", "B") or order_frame < 0:
        raise ValueError("Supply a view and nonnegative order-frame index")
    evidence = output.with_name(output.name + ".order.json")
    if output.exists() or evidence.exists() or output.name == "frames.csv":
        raise ValueError("Supply a fresh raw track path separate from frames.csv")
    axis = setup(movie, order_frame, threshold, m1)
    # Publish the CSV only when decoding and the associated audit record succeed.
    with TemporaryDirectory(dir=output.parent) as work:
        temp = Path(work) / "tracks.csv"
        hits, total = _write_tracks(movie, temp, axis, threshold)
        record = dict(view=view, order_frame=order_frame, m1=list(m1), axis=axis.tolist(),
                      threshold=threshold, video_sha256=digest(movie), tracks_sha256=digest(temp))
        with evidence.open("x") as f:
            json.dump(record, f, allow_nan=False, indent=2)
            f.write("\n")
        output.hardlink_to(temp)
    print(f"{hits}/{total} frames with three marks ({hits/total:.2%})")


def _write_tracks(movie, output, axis, threshold):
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
            found = detect(frame.to_ndarray(format="gray"), axis, threshold)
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
    return hits, total


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("movie", type=Path)
    p.add_argument("output", type=Path, help="New raw track CSV, separate from frames.csv")
    p.add_argument("--view", choices=["A", "B"], required=True)
    p.add_argument("--order-frame", type=int, required=True, help="Zero-based setup frame before writing")
    p.add_argument("--m1", type=float, nargs=2, required=True, metavar=("U", "V"),
                   help="Stored pixel centre of the band nearest the tip on the setup frame")
    p.add_argument("--threshold", type=int, default=40, help="Maximum grayscale level for dark bands")
    args = p.parse_args()
    if args.output.name == "frames.csv":
        p.error("Keep raw tracks separate from frames.csv")
    cv2.setNumThreads(1)
    track(args.movie, args.output, args.view, args.threshold, args.order_frame, args.m1)
