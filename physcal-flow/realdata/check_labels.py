"""Check tamper detection and label initialization on tiny local fixtures."""
import tempfile
import shutil
from pathlib import Path
import csv

import labels
import export_session as ex

with tempfile.TemporaryDirectory() as root:
    base = Path(root)
    source = base/"session"
    t = source/"T00"
    t.mkdir(parents=True)
    (t/"tablet.csv").write_text("raw\n")
    frames = t/"frames.csv"
    with frames.open("x",newline="") as f:
        csv.writer(f).writerows([["frame","pts_ns","checked",*ex.LABELS],[0,123,0,*([""]*12)]])
    (source/"session.json").write_text('{"consent":{"external_ai_upload":false}}')
    ex.checksums(source)
    original = base/"original"
    shutil.copytree(source,original)
    tracks = base/"tracks.csv"
    with tracks.open("x",newline="") as f:
        csv.writer(f).writerows([["frame","pts_ns",*ex.LABELS[:9]],[0,123,1,2,2,3,4,2,5,6,2]])
    labels.start_labels(frames,tracks,base/"draft.csv")
    with (base/"draft.csv").open() as f:
        row = next(csv.DictReader(f))
        assert row["checked"]=="0" and row["tip_vis"]=="0" and row["m3_u"]=="5"
    (base/"draft.csv").replace(frames)
    final = labels.finalize(source,base/"done",original)
    assert (final.parent/"SHA256SUMS.v1").read_bytes()==(source/"SHA256SUMS").read_bytes()
    assert (final/"RAW_SHA256SUMS").read_bytes()==(source/"RAW_SHA256SUMS").read_bytes()
    (source/"session.json").write_text('{"consent":{"external_ai_upload":true}}')
    try:
        labels.finalize(source,base/"changed",original)
    except ValueError:
        assert not (base/"changed").exists()
    else:
        raise AssertionError("Permission escalation accepted")
    shutil.copyfile(original/"session.json",source/"session.json")
    (t/"tablet.csv").write_text("changed\n")
    try:
        labels.finalize(source,base/"bad",original)
    except ValueError:
        assert not (base/"bad").exists()
    else:
        raise AssertionError("Changed raw file accepted")
print("LABEL CHECKS PASSED")
