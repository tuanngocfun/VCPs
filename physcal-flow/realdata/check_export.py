"""Check the offline exporter with the five simulated films and an optional local phone fixture."""
import argparse
import csv
import json
import tempfile
from pathlib import Path

import av
import numpy as np

if __package__:
    from . import export_session as ex
else:
    import export_session as ex


def read(path):
    with path.open(newline="") as fp:
        return list(csv.DictReader(fp))


def require(ok, reason):
    if not ok:
        raise AssertionError(reason)


def reject(error, *args):
    try:
        ex.export(*args)
    except error:
        return
    raise AssertionError("Unsafe export succeeded")


def check_fixture(fixture, work):
    src, out = work / "source", work / "session"
    src.mkdir()
    meta = json.loads((fixture / "session.json").read_text())
    for name in ex.qa.TAKES:
        base = fixture / name
        take = src / name
        take.mkdir()
        for f in ("video.mov", "tablet.csv", "touch_points.csv", "take.json"):
            (take / f).symlink_to((base / f).resolve())
        with (take / "prompts.csv").open("x", newline="") as fp:
            writer = csv.DictWriter(fp, fieldnames=ex.PROMPTS, extrasaction="ignore")
            writer.writeheader()
            writer.writerows(read(base / "items.csv"))
    denied = dict(meta, consent=dict(meta["consent"], research_use=False))
    (src / "session.json").write_text(json.dumps(denied))
    reject(ex.jsonschema.ValidationError, "session", src, out)
    require(not out.exists(), "Partial output on rejected session")
    (src / "session.json").write_text(json.dumps(meta))
    infos = ex.export("session", src, out)
    reject(FileExistsError, "session", src, out)
    require((out / "RAW_SHA256SUMS").read_bytes() == (fixture / "RAW_SHA256SUMS").read_bytes(),
            "Raw checksums differ, including one or more WAV files")
    for name, info in infos.items():
        dest, original = out / name, fixture / name
        frames = read(dest / "frames.csv")
        expected = read(original / "frames.csv")
        require([(r["frame"], r["pts_ns"]) for r in frames] ==
                [(r["frame"], r["pts_ns"]) for r in expected], f"{name} frame times differ")
        require(all(not r[k] for r in frames for k in ex.LABELS), "Unexpected labels")
        items, ref = read(dest / "items.csv"), read(original / "items.csv")
        tablet = read(dest / "tablet.csv")
        on = np.array([int(r["event_ns"]) for r in tablet if int(r["pressure"]) > 0])
        errors = []
        for row, truth in zip(items, ref, strict=True):
            require(not row["written_text"] and not row["flags"], "Copied answer")
            require(all(row[k] == truth[k] for k in ex.PROMPTS), "Prompt mismatch")
            lo, hi = int(truth["start_ns"]), int(truth["end_ns"])
            touches = on[(on > lo) & (on < hi)]
            a, b = int(row["start_ns"]), int(row["end_ns"])
            require(a == touches[0] - 50_000_000 and b == touches[-1] + 50_000_000,
                    f"{name} incorrect tablet margin")
            errors.extend((abs(a-lo), abs(b-hi)))
        print(name, info["frames"], "frame times exact, WAV byte exact,", len(items),
              "strings, max delta from continuous simulator (ms)", max(errors) / 1e6, flush=True)
    report, _ = ex.qa.check_session(out)
    require(not report.failed and "V60" in report.open, f"Unexpected validator outcome {report.failed}, {report.open}")
    print("Recording-day validation has zero failures and pending human checks", report.open)


def check_phone(movie, work):
    out = work / "phone"
    info = ex.export("media", movie, out)
    times = [int(r["pts_ns"]) for r in read(out / "frames.csv")]
    with av.open(str(movie)) as f:
        stream = f.streams.video[0]
        stream.codec_context.thread_count = 2
        frames = f.decode(stream)
        pic = next(frames)
        first = int(pic.pts * pic.time_base * ex.NS)
        decoded = [first] + [int(p.pts * p.time_base * ex.NS) for p in frames]
    require(len(times) == 388 and times == decoded, "Phone presentation times differ")
    require((info["width"], info["height"]) == (pic.width, pic.height), "Auto-rotation changed frame size")
    require(np.ptp(np.diff(times)) > 1, "Uneven frame spacing lost")
    print("Phone decoded timeline exact", info, "rotation", getattr(pic, "rotation", None),
          "frame interval range in ns", min(np.diff(times)), max(np.diff(times)), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", type=Path)
    parser.add_argument("--phone", type=Path)
    parser.add_argument("--work", type=Path, required=True)
    args = parser.parse_args()
    if not args.fixture and not args.phone:
        parser.error("Provide --fixture and/or --phone")
    with tempfile.TemporaryDirectory(dir=args.work) as tmp:
        if args.phone:
            check_phone(args.phone, Path(tmp))
        if args.fixture:
            check_fixture(args.fixture, Path(tmp))
    print("EXPORT CHECKS PASSED")
