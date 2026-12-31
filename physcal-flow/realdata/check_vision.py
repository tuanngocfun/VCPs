"""Offline checks using rendered objects only. Keep synthetic reference labels out of tracking."""
import argparse
import csv
import hashlib
import json
from itertools import zip_longest
from pathlib import Path
import tempfile

import av
import cv2
import numpy as np

import calibrate_lens as lens
import find_crosses as crosses
import track_marks as tracker


def film(path, images, fps=25):
    with av.open(str(path), mode="w") as f:
        stream = f.add_stream("ffv1", rate=fps)
        stream.codec_context.width, stream.codec_context.height = 1280, 900
        stream.codec_context.pix_fmt = "yuv444p"
        for image in images:
            frame = av.VideoFrame.from_ndarray(image, format="gray" if image.ndim == 2 else "bgr24")
            f.mux(stream.encode(frame))
        f.mux(stream.encode())


def drawn_board():
    source = lens.board().generateImage((2000, 1400))
    corners = np.array([[0, 0], [1999, 0], [1999, 1399], [0, 1399]], np.float32)
    obj = np.array([[-125., -87.5, 0], [125., -87.5, 0], [125., 87.5, 0], [-125., 87.5, 0]])
    k = np.array([[1500., 0, 640], [0, 1500., 450], [0, 0, 1.]])
    rng = np.random.default_rng(905)
    for _ in range(25):
        r = rng.uniform(-.4, .4, 3) * [1., 1., .4]
        t = rng.uniform([-30., -20., 450.], [30., 20., 560.])
        dst = cv2.projectPoints(obj, r, t, k, None)[0][:, 0].astype(np.float32)
        H = cv2.getPerspectiveTransform(corners, dst)
        image = cv2.warpPerspective(source, H, (1280, 900), borderValue=255)
        yield cv2.GaussianBlur(image, (5, 5), .95)


def test_lens(tmp):
    path = tmp / "board.mkv"
    film(path, drawn_board(), fps=120)
    shape, views = lens.observations(path, list(range(25)), 120)
    try:
        lens.observations(path, list(range(25)), 240)
    except ValueError as e:
        assert "timing" in str(e)
    else:
        raise AssertionError("Incorrect nominal calibration FPS accepted")
    k = lens.calibrate(shape, views)
    np.testing.assert_allclose([k["fx"], k["fy"]], [1500., 1500.], rtol=.05)
    output = tmp / "intrinsics.json"
    lens.write_profile(path, output, shape, list(range(25)), k, "synthetic", "A", 120)
    profile = json.loads((tmp / "intrinsics.json.profile.json").read_text())
    assert profile["intrinsics"] == json.loads(output.read_text()) == k
    assert (profile["width_px"], profile["height_px"]) == shape
    assert profile["frames"] == list(range(25))
    assert profile["video_sha256"] == hashlib.sha256(path.read_bytes()).hexdigest()
    repeated = list(views)
    repeated[-1] = (views[0][0], views[0][1] + .2)
    for function, args, message in (
            (lens.calibrate, (shape, repeated), "near-duplicates"),
            (lens.check_tilts, ([np.array([0., 0., i * .1]) for i in range(20)],), "tilt")):
        try:
            function(*args)
        except ValueError as e:
            assert message in str(e)
        else:
            raise AssertionError(f"Missing board check for {message}")
    print(f"Synthetic lens held-out RMS {k['test_rms_px']:.4f} px, fx {k['fx']:.2f}, fy {k['fy']:.2f}")
    views[-1][1][0] += 50
    try:
        lens.calibrate(shape, views)
    except ValueError as e:
        assert "RMS gate" in str(e)
    else:
        raise AssertionError("Bad held-out corners passed lens gate")


def test_crosses(tmp):
    image = np.full((900, 1280, 3), 255, np.uint8)
    anchors = np.array([[325, 665], [970, 680], [380, 190], [954, 235]], np.float32)
    H = cv2.getPerspectiveTransform(crosses.POINTS[crosses.OUTER], anchors)
    pts = cv2.perspectiveTransform(crosses.POINTS[:, None], H)[:, 0]
    for point in pts:
        cv2.drawMarker(image, tuple(np.rint(point).astype(int)), (208, 111, 29),
                       markerSize=24, thickness=2)
    src, preview = tmp / "stills", tmp / "preview"
    path = tmp / "sheet.mkv"
    film(path, [image, image])
    crosses.extract(path, [0, 1], src)
    code = crosses.propose(src, preview, anchors+3, [99., 101.])
    output = tmp / "camera_points.csv"
    try:
        crosses.confirm(preview, "wrong", output)
    except ValueError:
        assert not output.exists()
    else:
        raise AssertionError("Incorrect approval token accepted")
    crosses.confirm(preview, code, output)
    with output.open() as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 40
    for when in ("before", "after"):
        part = [r for r in rows if r["when"] == when]
        assert [r["point_id"] for r in part if r["role"] == "test"] == [
            "C01", "C03", "C06", "C08", "C11", "C13", "C16", "C18"]
        np.testing.assert_allclose([[float(r["u"]), float(r["v"])] for r in part], pts, atol=1.)
        np.testing.assert_allclose([[float(r["paper_x_mm"]), float(r["paper_y_mm"])]
                                    for r in part], crosses.POINTS * [.99, 1.01])
    print("Synthetic crosses: all 40 centers within 1 px per axis")


def test_rings(tmp):
    image = np.full((1080, 1080), 160, np.uint8)
    for i in range(3):
        cv2.rectangle(image, (400, 800-i*130), (445, 815-i*130), 16, -1)
        if i < 2:
            assert tracker.detect(image, [0, -1], 40) is None
    points = np.array([[422.5, 807.5-i*130] for i in range(3)])
    for turn in range(4):
        rotated = np.rot90(image, turn).copy()
        for expected in (points, points[::-1]):
            axis = tracker.order_axis(rotated, 40, expected[0]+2.)
            p, confidence = tracker.detect(rotated, axis, 40)
            np.testing.assert_allclose(confidence, 1.)
            np.testing.assert_allclose(p, expected, atol=.01)
            assert tracker.detect(rotated, [-axis[1], axis[0]], 40) is None
        points = np.column_stack((points[:, 1], 1079 - points[:, 0]))
    for bad in [points[1], [0, 0], [np.nan, 0]]:
        try:
            tracker.order_axis(image, 40, bad)
        except ValueError:
            pass
        else:
            raise AssertionError("Ambiguous band identification accepted")
    extra = image.copy()
    cv2.rectangle(extra, (400, 410), (445, 425), 16, -1)
    assert tracker.detect(extra, [0, -1], 40) is None
    movie, output = tmp / "setup.mkv", tmp / "tracks.csv"
    film(movie, [np.pad(im[:900], ((0, 0), (0, 200))) for im in (image, extra)])
    tracker.track(movie, output, "A", 40, 0, [422., 808.])
    evidence = json.loads((tmp / "tracks.csv.order.json").read_text())
    assert evidence["video_sha256"] == hashlib.sha256(movie.read_bytes()).hexdigest()
    assert evidence["tracks_sha256"] == hashlib.sha256(output.read_bytes()).hexdigest()
    with output.open() as f:
        first, second = csv.DictReader(f)
    assert first["m1_vis"] == "2" and second["m1_vis"] == "0"
    assert tracker.verify_order(movie, output, "A") == evidence
    for view in ("B", "A"):
        if view == "A":
            with output.open("a") as f:
                f.write("\n")
        try:
            tracker.verify_order(movie, output, view)
        except ValueError:
            pass
        else:
            raise AssertionError("Stale order evidence accepted")
    print("Synthetic rings passed four rotations, both physical orders and ambiguous cases")


def compare_fixture(movie, tracks):
    # This is a separate post-tracking comparison with noisy synthetic labels.
    error = []
    total = usable = 0
    with (movie.parent / "frames.csv").open() as labels, tracks.open() as raw:
        for i, (ref, obs) in enumerate(zip_longest(csv.DictReader(labels), csv.DictReader(raw))):
            if not ref or not obs or ref["frame"] != obs["frame"] or int(obs["frame"]) != i:
                raise AssertionError(f"Mismatched frame at row {i}")
            if ref["pts_ns"] != obs["pts_ns"]:
                raise AssertionError(f"Timestamp mismatch at row {i}")
            total += 1
            usable += all(obs[f"m{n}_vis"] == "2" for n in (1,2,3))
            for n in (1,2,3):
                k = f"m{n}_"
                if ref[k+"vis"] == obs[k+"vis"] == "2":
                    error.append(np.hypot(*[float(obs[k+d]) - float(ref[k+d]) for d in ("u", "v")]))
                if obs[k+"vis"] == "0":
                    assert obs[k+"u"] == obs[k+"v"] == ""
                assert 0 <= float(obs[k+"confidence"]) <= 1
    assert total and error and usable/total > .8 and np.median(error) <= 2.
    print(f"Simulated movie: {total} timestamps matched, {usable} complete triples. "
          f"Distance to noisy labels median {np.median(error):.3f}, p95 {np.quantile(error,.95):.3f} px.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--movie", type=Path, help="Existing synthetic rehearsal video.mov")
    p.add_argument("--tracks", type=Path, help="Automatic raw CSV from track_marks.py")
    args = p.parse_args()
    if bool(args.movie) != bool(args.tracks):
        p.error("Supply both --movie and --tracks, or neither")
    cv2.setNumThreads(1)
    with tempfile.TemporaryDirectory() as work:
        test_lens(Path(work))
        test_crosses(Path(work))
        test_rings(Path(work))
    if args.movie:
        compare_fixture(args.movie, args.tracks)
    print("VISION CHECKS PASSED (synthetic only)")
