"""Build a new, private, recording-day session. Nothing is uploaded or overwritten.

  python export_session.py session SOURCE NEW_OUT
  python export_session.py media video.mov NEW_OUT

SOURCE contains session.json, the day-one report for real sessions, and Txx/
directories with take.json, video.mov (or .mp4), tablet.csv, touch_points.csv,
and prompts.csv (item_id,pair_id,kind,prompt_text, in presentation order).
A take must contain three groups of target taps and an unambiguous pause
between strings. Compare every proposed boundary against the scan.
"""
import argparse
import csv
import json
import shutil
import tempfile
import wave
from pathlib import Path

import av
import jsonschema
import numpy as np

if __package__:
    from . import validate_session as qa
else:
    import validate_session as qa

HERE = Path(__file__).resolve().parent
PROMPTS = ("item_id", "pair_id", "kind", "prompt_text")
LABELS = [f"{mark}_{key}" for mark in ("m1", "m2", "m3", "tip") for key in ("u", "v", "vis")]
NS = 10**9


def checked_json(source, name):
    value = json.loads((source / f"{name}.json").read_text())
    schema = json.loads((HERE / f"{name}.schema.json").read_text())
    jsonschema.Draft202012Validator(schema).validate(value)
    return value


def aligned_audio(elapsed, rate, samples):
    # Preserve the one-sample limit until native recordings justify a correction.
    return abs(elapsed * rate - samples) <= 1


def media(movie, out, session=None):
    """Write the decoded timeline in original stored orientation."""
    (w, h), timeline, audio = qa.decoded_timeline(movie)
    pts = timeline.tolist()
    if session is not None:
        cam = session["camera"]
        if (w, h) != (cam["width_px"], cam["height_px"]):
            raise ValueError("Stored video dimensions disagree with session.json")
        if not audio:
            raise ValueError("Phone file has no audio")
    with (out / "frames.csv").open("x", newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow(["frame", "pts_ns", "checked", *LABELS])
        for i, t in enumerate(pts):
            writer.writerow([i, t, 0] + [""] * len(LABELS))
    info = dict(frames=len(pts), width=w, height=h, video_first_ns=pts[0], video_last_ns=pts[-1],
                audio_present=audio)
    if not audio:
        return info
    # The WAV starts at its first decoded sample. The two clocks are synchronized
    # separately with the outer tap groups by validate_session, never by frame index.
    with av.open(str(movie)) as f, wave.open(str(out / "audio.wav"), "wb") as wav:
        a = f.streams.audio[0]
        codec = a.codec_context.name
        original = a.codec_context.sample_rate
        layout = a.codec_context.layout
        channels = len(layout.channels)
        wav.setparams((channels, 2, 48000, 0, "NONE", "not compressed"))
        if session is not None:
            if original != 48000 or not codec.startswith(session["audio"]["codec"]):
                raise ValueError("Unexpected source audio rate or codec")
        resampler = av.AudioResampler(format="s16", layout=layout, rate=48000)
        start, total = None, 0

        def emit(block):
            for frame in resampler.resample(block):
                data = frame.to_ndarray().astype("<i2", copy=False)
                if data.size != frame.samples * channels:
                    raise ValueError("Unexpected decoded channel count")
                wav.writeframesraw(data.tobytes())

        for frame in f.decode(a):
            if frame.pts is None or frame.sample_rate != original:
                raise ValueError("Untimed or variable-rate audio")
            now = frame.pts * frame.time_base
            if start is None:
                start = now
            if not aligned_audio(now - start, original, total):
                raise ValueError("Discontinuous audio timeline")
            emit(frame)
            total += frame.samples
        if not total:
            raise ValueError("Empty audio track")
        emit(None)
        info.update(audio_first_ns=int(start * NS), samples=wav.getnframes(), channels=channels,
                    source_rate=original, codec=codec)
    return info


def check_line(ink, index):
    """Require the bulk of each item to lie on its expected printed line."""
    column, row = divmod(index, 10)
    if column > 1 or not len(ink) or not np.isfinite(ink).all():
        raise ValueError("Invalid writing coordinates")
    x, y = np.median(ink, axis=0)
    # Lines start at y=34 mm and step down 8 mm. Allow descenders.
    baseline = 34 - 8 * row
    if not (-45 < x < 0 if column == 0 else 0 < x < 45) or not -2 < y - baseline < 6:
        raise ValueError(f"Writing does not match printed line {index+1}. Check pauses and scan.")


def bounds(folder, target, count):
    """Segment pressure runs using the target position and the two writing blocks."""
    touch, _ = qa.table(folder / "touch_points.csv")
    fit = (touch["when"] == "before") & (touch["role"] == "fit")
    counts = np.column_stack((touch["x_count"], touch["y_count"]))[fit]
    coords = np.column_stack((touch["paper_x_mm"], touch["paper_y_mm"]))[fit]
    if len(counts) < 3 or np.linalg.matrix_rank(counts - counts.mean(0)) != 2:
        raise ValueError("Need non-collinear calibration touches")
    transform = qa.fit_affine(counts, coords)
    with (folder / "tablet.csv").open(newline="") as fp:
        events = np.array([[int(r[k]) for k in ("event_ns", "x_count", "y_count", "pressure")]
                           for r in csv.DictReader(fp)], dtype=np.int64)
    if not events.size or np.any(np.diff(events[:, 0]) <= 0):
        raise ValueError("Missing or unordered tablet events")
    ts = events[:, 0]
    on = events[:, 3] > 0
    if on[-1] or (folder / "tablet.csv.partial").exists():
        raise ValueError("Incomplete tablet capture")
    edges = np.diff(np.r_[0, on, 0])
    first, last = np.flatnonzero(edges == 1), np.flatnonzero(edges == -1) - 1
    xy = transform(events[first, 1:3])
    tap = np.flatnonzero(np.linalg.norm(xy - np.array(target), axis=1) < 8)
    groups = np.split(tap, np.flatnonzero(np.diff(ts[first[tap]]) > 2_500_000_000) + 1)
    if len(groups) != 3 or any(len(g) < 6 or np.any(np.diff(g) != 1) for g in groups):
        raise ValueError("Need three separate blocks of at least six target taps")
    spans = []
    for i, (before, after) in enumerate(zip(groups, groups[1:])):
        strokes = np.arange(before[-1] + 1, after[0])
        if not len(strokes):
            raise ValueError("No writing between tap groups")
        pauses = ts[first[strokes[1:]]] - ts[last[strokes[:-1]]]
        chunks = np.split(strokes, np.flatnonzero(pauses > 1_200_000_000) + 1)
        if len(chunks) != (count // 2 if i == 0 else count - count // 2):
            raise ValueError("Ambiguous string boundaries. Review tablet pauses and printed lines.")
        for chunk in chunks:
            # A split and a merge can cancel in the item count. Check against
            # the row and column printed on the sheet, in presentation order.
            samples = slice(first[chunk[0]], last[chunk[-1]] + 1)
            ink = transform(events[samples, 1:3][on[samples]])
            check_line(ink, len(spans))
            spans.append((int(ts[first[chunk[0]]]) - 50_000_000,
                          int(ts[last[chunk[-1]]]) + 50_000_000))
    return spans


def items(source, out, take):
    with (source / "prompts.csv").open(newline="") as fp:
        prompts = list(csv.DictReader(fp))
    if not prompts or len({p["item_id"] for p in prompts}) != len(prompts):
        raise ValueError("Missing prompts or duplicate item IDs")
    spans = bounds(out, take["tap_target_mm"], len(prompts))
    with (out / "items.csv").open("x", newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow([*PROMPTS, "written_text", "start_ns", "end_ns", "flags"])
        for prompt, (start, end) in zip(prompts, spans, strict=True):
            writer.writerow([*(prompt[k] for k in PROMPTS), "", start, end, ""])


def checksums(out):
    files = {p.relative_to(out).as_posix(): qa.digest(p) for p in out.rglob("*") if p.is_file()}
    for name, raw_only in (("RAW_SHA256SUMS", True), ("SHA256SUMS", False)):
        with (out / name).open("x") as fp:
            for key in sorted(files):
                if not raw_only or any(Path(key).match(pattern) for pattern in qa.RAW_FILES):
                    fp.write(f"{files[key]}  {key}\n")


def session(source, out):
    meta = checked_json(source, "session")
    if not meta["consent"]["research_use"]:
        raise ValueError("No permission for research use")
    shutil.copyfile(source / "session.json", out / "session.json")
    if meta["stage"] != "rehearsal":
        issues = qa.acquisition_issues(source, meta)
        if issues:
            raise ValueError("Equipment checks incomplete: " + ", ".join(issues))
        shutil.copyfile(source / "lens_profile.json", out / "lens_profile.json")
        report = meta["tablet"]["acceptance_report"]
        if Path(report).name != report or not report.endswith(".md") or not (source / report).stat().st_size:
            raise ValueError("Missing day-one Markdown report")
        shutil.copyfile(source / report, out / report)
    folders = sorted(p for p in source.glob("T[0-9][0-9]") if p.is_dir())
    if not set(qa.NEEDED[meta["stage"]]).issubset({p.name for p in folders}):
        raise ValueError("Missing takes for session stage")
    result = {}
    for folder in folders:
        take = checked_json(folder, "take")
        if take["take_id"] != folder.name or folder.name not in qa.TAKES:
            raise ValueError("Unknown or inconsistent take ID")
        movies = [p for p in folder.iterdir() if p.stem == "video" and p.suffix.lower() in (".mov", ".mp4")]
        if len(movies) != 1:
            raise ValueError(f"Expected one video.mov or video.mp4 for {folder.name}")
        if (folder / "tablet.csv.partial").exists():
            raise ValueError("Interrupted tablet capture")
        dest = out / folder.name
        dest.mkdir()
        for name in ("take.json", "tablet.csv", "touch_points.csv", movies[0].name):
            shutil.copyfile(folder / name, dest / name)
        items(folder, dest, take)
        result[folder.name] = media(dest / movies[0].name, dest, meta)
    checksums(out)
    return result


def export(mode, source, destination):
    if destination.exists() or destination.is_symlink():
        raise FileExistsError(destination)
    if mode == "session" and destination.resolve().is_relative_to(source.resolve()):
        raise ValueError("Keep output separate from source")
    with tempfile.TemporaryDirectory(dir=destination.parent) as staging:
        out = Path(staging) / "result"
        out.mkdir(mode=0o700)
        info = {"media": media, "session": session}[mode](source, out)
        out.rename(destination)
    return info


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("mode", choices=("media", "session"))
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    print(json.dumps(export(args.mode, args.source, args.destination), indent=2))
