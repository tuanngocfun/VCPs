"""Estimate session.camera.intrinsics from the kit's printed ChArUco board.

Before processing, select 25 steady, distinct board views in acquisition order,
one stored frame index per view. The first 20 fit intrinsics. The final five fit
their own pose only and independently measure pooled pixel reprojection RMS.
Record in the session's exact video mode. Never rotate frames at decode.
"""
import argparse
import hashlib
import json
from pathlib import Path

import av
import cv2
import numpy as np


def board():
    return cv2.aruco.CharucoBoard((10, 7), 25., 18.,
                                  cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_5X5_100))


def observations(movie, frames, fps):
    if len(frames) != 25 or min(frames) < 0 or sorted(set(frames)) != frames:
        raise ValueError("Provide 25 increasing zero-based indices")
    target = board()
    detector = cv2.aruco.CharucoDetector(target)
    points = np.asarray(target.getChessboardCorners(), np.float32).reshape(-1, 3)
    views = []
    shape = None
    timestamps = []
    with av.open(str(movie)) as container:
        if len(container.streams.video) != 1:
            raise ValueError("Expected one calibration video stream")
        for i, frame in enumerate(container.decode(video=0)):
            if shape is None:
                shape = (frame.width, frame.height)
            if shape != (frame.width, frame.height):
                raise ValueError("Resolution changed between calibration views")
            if frame.pts is None:
                raise ValueError(f"Missing time in calibration frame {i}")
            timestamps.append(float(frame.pts * frame.time_base))
            if i not in frames:
                continue
            corners, ids, _, _ = detector.detectBoard(frame.to_ndarray(format="gray"))
            if ids is None or len(ids) < 12 or target.checkCharucoCornersCollinear(ids):
                raise ValueError(f"Frame {i} needs at least 12 non-collinear ChArUco corners")
            views.append((points[ids.ravel()], np.asarray(corners, np.float32).reshape(-1, 2)))
            if i == frames[-1]:
                break
    if len(views) != 25:
        raise ValueError("Movie ended before the last chosen frame")
    # Enforce the same V13 limits through the last selected frame.
    steps = np.diff(timestamps) * fps
    if steps.min() <= 0 or abs(steps.mean() - 1.) >= .02 or (steps > 1.5).mean() > .001:
        raise ValueError("Calibration film timing disagrees with the selected camera mode")
    return shape, views


def distinct_boards(shape, views):
    """Reject near-duplicates even when different subsets of corners are visible."""
    anchors = np.array([[[25, 25], [225, 25], [25, 150], [225, 150]]], np.float32)
    footprints = []
    for i, (xyz, uv) in enumerate(views):
        h, _ = cv2.findHomography(xyz[:, :2], uv)
        if h is None:
            raise ValueError("Degenerate board view")
        footprint = cv2.perspectiveTransform(anchors, h)[0]
        if not np.isfinite(footprint).all():
            raise ValueError("Invalid board projection")
        for j, other in enumerate(footprints):
            rms = np.sqrt(np.mean(((footprint - other)**2).sum(axis=1)))
            # Setup heuristic, separate from the held-out calibration error.
            if rms < .005 * min(shape):
                raise ValueError(f"Board poses {j+1} and {i+1} are near-duplicates")
        footprints.append(footprint)


def check_tilts(rotations):
    # Require visible tilt variation about two axes in the *fitting* views.
    # In-plane spins or translation of a front-facing board do not suffice.
    normals = np.array([cv2.Rodrigues(r)[0][:2, 2] for r in rotations])
    spread = np.linalg.svd(normals - normals.mean(axis=0), compute_uv=False) / np.sqrt(len(normals))
    if spread.min() < .03:
        raise ValueError("Vary the board tilt around two axes in the 20 fitting views")


def calibrate(shape, views):
    if len(views) != 25:
        raise ValueError("Expected 20 fitting and 5 test views")
    distinct_boards(shape, views)
    objects, pixels = zip(*views[:20])
    _, K, dist, rotations, _ = cv2.calibrateCamera(list(objects), list(pixels), shape, None, None)
    check_tilts(rotations)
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


def write_profile(movie, output, shape, frames, intrinsics, phone_model, lens_id, fps):
    if not phone_model.strip() or not lens_id.strip() or fps not in (120, 240):
        raise ValueError("Identify the phone model, physical lens and locked frame rate")
    profile = output.with_name(output.name + ".profile.json")
    if output.exists() or profile.exists():
        raise FileExistsError("Use a fresh calibration output path")
    with movie.open("rb") as source:
        digest = hashlib.file_digest(source, "sha256").hexdigest()
    record = dict(width_px=shape[0], height_px=shape[1], phone_model=phone_model.strip(),
                  lens_id=lens_id.strip(), fps_nominal=fps, intrinsics=intrinsics,
                  video_sha256=digest, frames=frames)
    for path, obj in ((profile, record), (output, intrinsics)):
        with path.open("x") as f:
            json.dump(obj, f, indent=2, allow_nan=False)
            f.write("\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("movie", type=Path)
    p.add_argument("output", type=Path, help="New JSON object to use as camera.intrinsics")
    p.add_argument("--frames", type=int, nargs=25, required=True, metavar="INDEX")
    p.add_argument("--phone-model", required=True)
    p.add_argument("--lens-id", required=True, help="Physical camera, zoom and focus mode")
    p.add_argument("--fps", type=int, choices=(120, 240), required=True, help="Locked nominal camera rate")
    args = p.parse_args()
    shape, views = observations(args.movie, args.frames, args.fps)
    intrinsics = calibrate(shape, views)
    write_profile(args.movie, args.output, shape, args.frames, intrinsics,
                  args.phone_model, args.lens_id, args.fps)
    print(f"{shape[0]} × {shape[1]} stored pixels. Held-out RMS {intrinsics['test_rms_px']:.4f} px.")
