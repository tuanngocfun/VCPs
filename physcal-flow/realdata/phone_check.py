"""Local phone mode diagnostic. No saved clips, uploads, or study gate decisions."""
import argparse
import csv
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import av
import numpy as np

if __package__:
    from . import export_session
else:
    import export_session


def evaluate(info, pts, fps):
    if fps not in (120, 240):
        raise ValueError("Use the locked 120 or 240 fps mode")
    dt = np.diff(pts)
    if not len(dt) or np.any(dt <= 0):
        raise ValueError("Need at least two frames with increasing times")
    period = 1e9 / fps
    gaps = float((dt > 1.5 * period).mean())
    failures = []
    short, long = sorted((info["height"], info["width"]))
    if short < 1080 or long < 1920:
        failures.append("Stored resolution below 1080p")
    if abs(dt.mean() / period - 1) >= .02:
        failures.append("Mean frame interval outside V13 limits")
    if gaps > .001:
        failures.append("Too many long frame gaps")
    if not info["audio_present"] or info.get("source_rate") != 48000:
        failures.append("Missing native 48 kHz sound")
    return dict(info, requested_fps=fps, measured_fps=float(1e9 / dt.mean()),
                long_gap_percent=100*gaps, max_gap_ms=float(dt.max()/1e6),
                timeline_failures=failures, gate_2_evaluated=False)


def check(movie, fps, work):
    # Use the production decoder and continuity checks, including source PTS.
    with TemporaryDirectory(dir=work) as name:
        out = Path(name)
        info = export_session.media(movie, out)
        with (out/"frames.csv").open(newline="") as f:
            pts = [int(r["pts_ns"]) for r in csv.DictReader(f)]
        with av.open(str(movie)) as f:
            info["rotation_deg"] = getattr(next(f.decode(video=0)), "rotation", None)
        return evaluate(info, pts, fps)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("movie", type=Path)
    parser.add_argument("--fps", type=int, choices=(120, 240), required=True)
    parser.add_argument("--work", type=Path, required=True, help="Private scratch directory")
    args = parser.parse_args()
    report = check(args.movie, args.fps, args.work)
    print(json.dumps(report, indent=2, allow_nan=False))
    raise SystemExit(1 if report["timeline_failures"] else 0)
