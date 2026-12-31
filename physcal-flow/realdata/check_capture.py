"""Small deterministic recording checks for the OpenCV environment. No devices."""
import json
from fractions import Fraction
from pathlib import Path
import shutil
import tempfile

import numpy as np
import export_session as ex
import provenance
import phone_check
import validate_session as qa


def rejected(fn, *args):
    try:
        fn(*args)
    except (ValueError, PermissionError):
        return
    raise AssertionError(f"{fn.__name__} accepted invalid input")


def rates():
    def run(intervals):
        timestamps = np.cumsum(np.r_[0, intervals]) * 1_000_000
        report = qa.Report("synthetic")
        t = object.__new__(qa.Take)
        t.add = lambda key, *args: report.add(key, "T00", *args)
        t.s = {"camera": {"fps_nominal": 120}}
        t.frames = {"pts_ns": np.arange(10)*1e9/120}
        t.tablet = {"event_ns": timestamps, "pressure": np.ones(len(timestamps))}
        t.timing()
        return report
    assert not run([5]*100).failed
    irregular = run([5,5,19]*20)
    assert irregular.failed == ["V14"]
    row = next(x for x in irregular.rows if x["what"].startswith("sustained"))
    assert abs(row["value"] - 103.448) < .001
    for bad in (0, -1, 21):
        assert run([5]*100+[bad]).failed == ["V14"]


def calibration():
    t = object.__new__(qa.Take)
    for code, limit, bad_cases in (
        ("V20", 1.0, ([.12, .12, 1.1, .12], [.12, .12, 5., .12])),
        ("V21", .6, ([.12, .12, .7, .12], [.12, .12, 5., .12])),
    ):
        points = dict(when=np.array(["after"]*4), point_id=np.array(["C00","C04","C15","C19"]))
        for case, fail in [([.12]*4, False), *((c, True) for c in bad_cases)]:
            rep = qa.Report("synthetic")
            t.add = lambda key, *args: rep.add(key, "T00", *args)
            t.returns(code, points, np.array(case), limit)
            assert (code in rep.failed) == fail
    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        cam = dict(width_px=1080, height_px=1920, phone_model="test",
                   lens_id="lens1", fps_nominal=120, intrinsics={"fx":2600})
        profile = dict(cam, frames=list(range(25)), video_sha256="a"*64)
        (folder/"lens_profile.json").write_text(json.dumps(profile))
        session = dict(camera=cam, tablet={"acceptance_report":"missing.md"})
        assert len(qa.acquisition_issues(folder, session)) == 1
        for key, value in (("lens_id","lens2"), ("width_px",1920), ("fps_nominal",240)):
            session["camera"] = dict(cam, **{key:value})
            assert "Mismatched lens calibration" in qa.acquisition_issues(folder, session)


def strings():
    def run(items):
        rep = qa.Report("synthetic")
        take = object.__new__(qa.Take)
        take.add = lambda key, *args: rep.add(key, "T01", *args)
        take.t = np.array([.5, 1.5, 2.5])
        take.on = np.ones(3, dtype=bool)
        take.items = items
        take.strings()
        return rep.failed

    word = dict(item_id="a", pair_id="pair", kind="word", flags="", prompt_text="orange",
                written_text="orange", start_ns=0, end_ns=10**9)
    twin = dict(word, item_id="b", kind="shuffled", prompt_text="egnaro",
                written_text="egnaro", start_ns=10**9, end_ns=2*10**9)
    assert not run([word, twin])
    assert "V60" in run([dict(word, flags="not_skipped"), twin])
    assert "V60" in run([dict(word, pair_id=""), dict(twin, pair_id="")])
    assert "V60" in run([word, twin, dict(word, item_id="c", start_ns=2*10**9, end_ns=3*10**9)])


def authority():
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        original, edited, permission = base/"original", base/"edited", base/"permission.json"
        original.mkdir()
        meta = dict(stage="pilot", consent=dict(research_use=True,external_ai_upload=True))
        (original/"session.json").write_text(json.dumps(meta))
        (original/"T00").mkdir()
        (original/"T00"/"tablet.csv").write_text("raw")
        (original/"T00"/"frames.csv").write_text("frame,pts_ns,checked\n0,123,0\n")
        ex.checksums(original)
        shutil.copytree(original,edited)
        current = dict(service="fixture",original_sha256=qa.digest(original/"SHA256SUMS"),
                       research_use=True,external_ai_upload=True,withdrawn=False)
        permission.write_text(json.dumps(current))
        (edited/"T00"/"frames.csv").write_text("frame,pts_ns,checked\n0,123,1\n")
        provenance.authorize(edited,original,permission)
        for diff in (dict(withdrawn=True),dict(external_ai_upload=False),
                     dict(service=""),dict(original_sha256="wrong")):
            permission.write_text(json.dumps(dict(current, **diff)))
            rejected(provenance.authorize,edited,original,permission)
        (edited/"T00"/"frames.csv").write_text("frame,pts_ns,checked\n0,124,1\n")
        rejected(provenance.verify,edited,original)
        rejected(provenance.verify,edited,edited)


if __name__ == "__main__":
    info = dict(width=1080, height=1920, audio_present=True, source_rate=48000)
    pts = np.arange(500) * 10**9 // 120
    assert not phone_check.evaluate(info,pts,120)["timeline_failures"]
    assert phone_check.evaluate(info,pts*4,120)["timeline_failures"]
    assert phone_check.evaluate(info,np.delete(pts,200),120)["timeline_failures"]
    assert phone_check.evaluate(dict(info,source_rate=44100),pts,120)["timeline_failures"]
    rates()
    strings()
    calibration()
    authority()
    ex.check_line(np.array([[-20.,36.]]),0)
    for pos in ([20.,36.],[-20.,28.]):
        rejected(ex.check_line,np.array([pos]),0)
    assert ex.aligned_audio(Fraction(1, 1000),48000,48)
    assert ex.aligned_audio(Fraction(1, 1000),48000,47)
    assert not ex.aligned_audio(Fraction(1, 1000),48000,46)
    print("Capture timing, print position, return corners, lens and permission checks passed")
