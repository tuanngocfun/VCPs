"""Estimate session.camera.intrinsics from the kit's printed ChArUco board.

Before processing, select 25 steady, distinct board views in acquisition order,
one stored frame index per view. The first 20 fit intrinsics. The final five fit
their own pose only and independently measure pooled pixel reprojection RMS.
Record in the session's exact video mode. Never rotate frames at decode.
"""
import argparse
import json
from pathlib import Path

import av
import cv2
import numpy as np


def board():
    return cv2.aruco.CharucoBoard((10, 7), 25., 18.,
                                  cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_5X5_100))


def observations(movie, frames):
    if len(frames) != 25 or min(frames) < 0 or sorted(set(frames)) != frames:
        raise ValueError("Provide 25 increasing zero-based indices")
    target = board()
    detector = cv2.aruco.CharucoDetector(target)
    points = np.asarray(target.getChessboardCorners(), np.float32).reshape(-1, 3)
    views = []
    shape = None
    with av.open(str(movie)) as container:
        for i, frame in enumerate(container.decode(video=0)):
            if i not in frames:
                continue
            if shape is None:
                shape = (frame.width, frame.height)
            if shape != (frame.width, frame.height):
                raise ValueError("Resolution changed between calibration views")
            corners, ids, _, _ = detector.detectBoard(frame.to_ndarray(format="gray"))
            if ids is None or len(ids) < 12 or target.checkCharucoCornersCollinear(ids):
                raise ValueError(f"Frame {i} needs at least 12 non-collinear ChArUco corners")
            views.append((points[ids.ravel()], np.asarray(corners, np.float32).reshape(-1, 2)))
            if i == frames[-1]:
                break
    if len(views) != 25:
        raise ValueError("Movie ended before the last chosen frame")
    return shape, views


def calibrate(shape, views):
    if len(views) != 25:
        raise ValueError("Expected 20 fitting and 5 test views")
    objects, pixels = zip(*views[:20])
    _, K, dist, _, _ = cv2.calibrateCamera(list(objects), list(pixels), shape, None, None)
    residuals = []
    for xyz, uv in views[20:]:
        ok, r, t = cv2.solvePnP(xyz, uv, K, dist)
        if not ok:
            raise ValueError("Could not fit held-out board pose")
        pred = cv2.projectPoints(xyz, r, t, K, dist)[0].reshape(-1, 2)
        residuals.extend(((uv - pred)**2).sum(axis=1))
    rms = float(np.sqrt(np.mean(residuals)))
    if not 0 < rms <= .5:
        raise ValueError(f"Lens failed the held-out 0.5 px RMS gate ({rms:.4f} px)")
    if (not np.isfinite(K).all() or not np.isfinite(dist).all() or
            min(K[0, 0], K[1, 1]) <= 100 or not 0 < K[0, 2] < shape[0] or
            not 0 < K[1, 2] < shape[1]):
        raise ValueError("Invalid intrinsics")
    return dict(fx=float(K[0, 0]), fy=float(K[1, 1]), cx=float(K[0, 2]), cy=float(K[1, 2]),
                dist=dist.ravel().tolist(), views_fit=20, views_test=5, test_rms_px=rms)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("movie", type=Path)
    p.add_argument("output", type=Path, help="New JSON object to use as camera.intrinsics")
    p.add_argument("--frames", type=int, nargs=25, required=True, metavar="INDEX")
    args = p.parse_args()
    shape, views = observations(args.movie, args.frames)
    intrinsics = calibrate(shape, views)
    with args.output.open("x") as f:
        json.dump(intrinsics, f, indent=2, allow_nan=False)
        f.write("\n")
    print(f"{shape[0]} × {shape[1]} stored pixels. Held-out RMS {intrinsics['test_rms_px']:.4f} px.")
