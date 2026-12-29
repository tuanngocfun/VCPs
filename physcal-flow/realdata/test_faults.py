"""Prove that the checks work: clean sessions must pass, and every planted mistake must be noticed by the check meant for it.

  python test_faults.py [--clean-seeds 3] [--work DIR]
  python test_faults.py --films SESSION [--work DIR]      SESSION was made with  make_rehearsal.py --full --video

The second form tests the rules for real recordings (films, scans, all five takes, both reviews) on a copy of a complete session.
"""
import argparse
import csv
import json
import os
import shutil
import tempfile
from pathlib import Path

import numpy as np
import validate_session as qa
from unittest.mock import patch

from make_rehearsal import AUDIO_PPM, FAULTS, VIDEO_PPM, make, sums
from validate_session import check_session, main as validate
from review_evidence import review_template

PLANTED = dict(sound=AUDIO_PPM * 1e6, video=VIDEO_PPM * 1e6)    # the check must find these clock errors, not only stay under its limit


def note(rows, name, expected, report, good, **more):
    rows.append(dict(session=name, expected=expected, failed=report.failed, open=report.open, as_expected=bool(good), **more))
    print(f"{'ok  ' if good else 'MISS'} {name:36s} expected {expected:26s} failed: {', '.join(report.failed) or 'none':16s} open: {', '.join(report.open) or 'none'}", flush=True)


def simulated(work, clean_seeds, rows):
    for seed in range(clean_seeds):
        rep, _ = check_session(make(work / f"clean_{seed}", seed=seed, writer=41 + seed))
        ppm = {k: float(np.median([r["value"] for r in rep.rows if r["check"] == "V12" and r["what"].startswith(k)])) for k in PLANTED}
        note(rows, f"clean, writer {41 + seed}", "nothing failed, V42 open", rep, not rep.failed and rep.open == ["V42"] and all(abs(ppm[k] - v) < 60 for k, v in PLANTED.items()), clock_ppm=ppm)
        shutil.rmtree(work / f"clean_{seed}")
    for name, blank in (("writer_just_left_cells_empty", True), ("writer_just_left_visibility_0", False)):
        p = make(work / name, seed=1)
        unlabelled(p, blank)
        rep, want = check_session(p)[0], sorted(LATER + ["V44"] * blank)
        note(rows, name, "nothing failed, labels open", rep, not rep.failed and rep.open == want and validate([str(p), "--quiet"]) == 2)
        shutil.rmtree(p)
    for name, (check, status) in FAULTS.items():
        rep, _ = check_session(make(work / name, seed=3, fault=name))
        note(rows, name, f"{check} {status}", rep, check in rep.having(status))
        shutil.rmtree(work / name)
    p = make(work / "session", seed=1)
    (work / "splits.json").write_text(json.dumps(dict(pilot=["W041"], main=["W041", "W042"])))
    code, rep = validate([str(p), "--splits", str(work / "splits.json"), "--json", str(work / "qa.json"), "--quiet"]), check_session(p)[0]
    hit = [r["check"] for r in json.loads((work / "qa.json").read_text()) if r["status"] == "FAIL"]
    rep.add("V70", "-", "writer appears in exactly one split", "", "", not hit)
    note(rows, "same_writer_in_pilot_and_main", "V70 FAIL", rep, code == 1 and hit == ["V70"])
    set_stage(p, "pilot")
    rep, _ = check_session(p)
    note(rows, "simulated_session_called_a_pilot", "V03, V04, V05 FAIL", rep, rep.failed == ["V03", "V04", "V05"])


def unlabelled(folder, blank):
    """The state of a session when the writer leaves: raw files, times and prompts, no labels. blank: label cells are empty, otherwise visibility 0."""
    for t in sorted(folder.glob("T0*")):
        for name in ("camera_points.csv", "marks_second.csv", "leak_review.json", "scan.png"):
            (t / name).unlink(missing_ok=True)
        for name, keep in (("frames.csv", ("frame", "pts_ns")), ("items.csv", ("item_id", "pair_id", "kind", "prompt_text", "start_ns", "end_ns", "flags"))):
            with open(t / name, newline="") as f:
                data = list(csv.DictReader(f))
            data = [{k: v if k in keep else "0" if not blank and (k == "checked" or k.endswith("_vis")) else "" for k, v in r.items()} for r in data]
            (t / name).unlink()
            with open(t / name, "w", newline="") as f:
                out = csv.DictWriter(f, data[0])
                out.writeheader()
                out.writerows(data)
    (folder / "SHA256SUMS").unlink()


LATER = ["V02", "V11", "V21", "V23", "V30", "V31", "V40", "V42", "V43", "V45", "V60"]    # must be OPEN, not FAIL, when the writer leaves


def set_stage(folder, stage, note_file=False):
    s = json.loads((folder / "session.json").read_text())
    s["stage"] = stage
    if note_file:
        s["tablet"]["acceptance_report"] = "day_one_tests.md"
        # Invented measurements only, never part of the source fixture.
        s["camera"]["lens_id"] = "simulated"
        profile = dict(s["camera"], frames=list(range(25)), video_sha256="0"*64)
        (folder / "lens_profile.json").write_text(json.dumps(profile))
        record = dict(date_utc=s["recorded_utc"][:10], operator="synthetic", linux="simulated",
                      tablet=s["tablet"]["model"], driver=s["tablet"]["driver"], pen=s["pen"]["model"],
                      paper="test", tape="test", refill="test", bar_x_mm=100, bar_y_mm=100, signed_pass=True)
        values = [dict(seconds=60, continuous=True, no_drops=True),
                  dict(seconds=60, hz=200, max_gap_ms=5), dict(median_mm=.2, p95_mm=.4),
                  dict(median_mm=.2, max_mm=.3), dict(detected=30), dict(seconds=30, contacts=0),
                  dict(highest_mm=2), dict(air_before=20),
                  dict(elapsed_min=60, retaped=True, median_mm=.2, p95_mm=.4, change_mm=.1)]
        for i, data in enumerate(values, 1):
            record[f"D{i}"] = dict(data, evidence="invented fixture")
        (folder / "day_one_tests.md").write_text("TEST ONLY\n```json\n" + json.dumps(record) + "\n```\n")
    replace(folder / "session.json", json.dumps(s, indent=1))
    sums(folder)


def replace(path, text):
    """Write a new file instead of changing the linked original."""
    path.unlink()
    path.write_text(text)


def with_films(source, work, rows):
    # Decode once per distinct movie, even across hard-linked fixture copies.
    # A changed or empty movie has a different digest and is checked afresh.
    decode, timelines = qa.decoded_timeline, {}

    def cached(movie):
        key = qa.digest(movie)
        if key not in timelines:
            timelines[key] = decode(movie)
        return timelines[key]

    with patch.object(qa, "decoded_timeline", cached):
        film_cases(source, work, rows)


def film_cases(source, work, rows):
    before = check_session(source)[0]
    def copy(name, stage, takes):
        """Large files are linked, not copied. Everything that this test writes must therefore be a new file, or it would change the source."""
        out, own = work / name, ("RAW_SHA256SUMS", "SHA256SUMS")
        shutil.copytree(source, out, copy_function=os.link, ignore=lambda d, names: [n for n in names if n in own or n.startswith("T") and Path(d, n).is_dir() and n not in takes])
        for t in takes:
            if t != "T00":
                ids = [line.split(",")[0] for line in (out / t / "items.csv").read_text().splitlines()[1:]]
                review = review_template(out/t)
                review["reviews"] = [dict(viewer=v, items_viewed=ids[:5], items_with_tip_or_ink=[])
                                     for v in ("OP01", "OP02")]
                (out / t / "leak_review.json").write_text(json.dumps(review))
        set_stage(out, stage, True)
        return out

    p = copy("complete_main_session", "main", ("T00", "T01", "T02", "T03", "T04"))
    code, (rep, _) = validate([str(p), "--quiet"]), check_session(p)
    note(rows, "complete session, five takes, films", "nothing failed or open", rep, code == 0 and not rep.failed and not rep.open)
    unlabelled(p, True)
    rep, _ = check_session(p)
    note(rows, "same session when the writer leaves", "nothing failed, labels open", rep, not rep.failed and rep.open == sorted(LATER + ["V03", "V44"]))
    shutil.rmtree(p)

    def lose_rows(p):
        text = (p / "T01/frames.csv").read_text().splitlines(True)
        replace(p / "T01/frames.csv", "".join(text[:-5]))

    def count_frames(p):                                      # time = frame number / 120, the classic mistake
        head, *lines = (p / "T01/frames.csv").read_text().splitlines()
        start = int(lines[0].split(",")[1])
        replace(p / "T01/frames.csv", "\n".join([head] + [",".join([c[0], str(start + int(c[0]) * 10 ** 9 // 120)] + c[2:]) for c in (x.split(",") for x in lines)]) + "\n")

    def empty_film(p):
        replace(p / "T01/video.mov", "")

    def no_scan(p):
        (p / "T01/scan.png").unlink()

    for name, change, expected in (("empty_film", empty_film, ("V03", "FAIL")), ("rows_missing_for_five_frames", lose_rows, ("V03", "FAIL")),
                                   ("time_from_frame_number", count_frames, ("V03", "FAIL")), ("sheet_not_scanned", no_scan, ("V03", "OPEN"))):
        p = copy(name, "self", ("T00", "T01"))
        change(p)
        sums(p)
        rep, _ = check_session(p)
        note(rows, name, " ".join(expected), rep, expected[0] in rep.having(expected[1]))
        shutil.rmtree(p)
    after = check_session(source)[0]
    note(rows, "the source session itself, afterwards", "same as before the test", after, after.rows == before.rows and not after.failed)


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--work")
    a.add_argument("--clean-seeds", type=int, default=3)
    a.add_argument("--films", type=Path)
    v = a.parse_args()
    work, rows = Path(tempfile.mkdtemp(dir=v.work)), []
    with_films(v.films, work, rows) if v.films else simulated(work, v.clean_seeds, rows)
    shutil.rmtree(work)
    good, name = all(r["as_expected"] for r in rows), "test_result_films.json" if v.films else "test_result.json"
    (Path(__file__).parent / name).write_text(json.dumps(rows, indent=1) + "\n")
    print("ALL AS EXPECTED" if good else "PROBLEM")
    raise SystemExit(0 if good else 1)
