"""Synthetic evdev reports only. No hardware access."""
import pytest

from realdata import log_tablet as pen
from realdata.touch_points import extract


def test_linux_reports():
    reader = pen.Reports({pen.X:0,pen.Y:0,pen.PRESSURE:0})
    def event(kind,code,value,t=100):
        return reader.feed(t,t+500,kind,code,value)

    assert event(pen.EV_SYN,0,0) is None
    event(pen.EV_KEY,pen.PEN,1)
    for code,value in ((pen.X,33),(pen.Y,400),(pen.PRESSURE,17)):
        event(pen.EV_ABS,code,value)
    assert event(pen.EV_SYN,0,0)==(100,600,33,400,17,"")
    event(pen.EV_SYN,0,0,21_000_100)
    assert reader.gaps==1
    with pytest.raises(pen.Dropped,match="SYN_DROPPED"):
        event(pen.EV_SYN,pen.SYN_DROPPED,0)


def test_clock_and_distance():
    reader = pen.Reports({pen.X:5,pen.Y:7,pen.PRESSURE:0,pen.DISTANCE:12})
    reader.feed(0,1,pen.EV_KEY,pen.PEN,1)
    assert reader.feed(1000,1200,0,0,0)[-1]==12
    with pytest.raises(pen.Dropped):
        reader.feed(999,1300,0,0,0)
    with pytest.raises(pen.Dropped):
        reader.feed(1500,1400,0,0,0)


def test_ordered_cross_holds_and_repeat():
    rows=[]
    for i in range(42):
        n = 200 if i<20 or i>=38 else 16
        for j in range(n+1):
            rows.append(dict(event_ns=5_000_000*len(rows),x_count=i,y_count=100+i,pressure=int(j<n)))
    result = extract(rows,(99,101))
    assert len(result)==24 and sum(r[-1]=="fit" for r in result)==12
    assert [r[1] for r in result[-4:]]==["C00","C04","C15","C19"]
    assert result[0][2:4]==pytest.approx((-43.56,-38.38))
    with pytest.raises(ValueError):
        extract(rows[130:],(100,100))


def test_two_days_gate(tmp_path):
    import json
    from realdata.check_gate2 import gate
    days = [tmp_path/"a",tmp_path/"b"]
    for d in days:
        d.mkdir()

    def write(i, date, writer="W001", stage="self"):
        (days[i]/"session.json").write_text(json.dumps(dict(stage=stage, writer=dict(id=writer),
            session_id=f"S0{i+1}", recorded_utc=f"2026-12-{date}T12:00:00Z")))

    import shutil
    from realdata.provenance import digest
    originals = [tmp_path/"raw1",tmp_path/"raw2"]

    def retain(i):
        d = days[i]
        (d/"RAW_SHA256SUMS").write_text("test")
        files = sorted(f for f in d.rglob("*") if f.is_file() and "SHA256" not in f.name)
        (d/"SHA256SUMS").write_text("".join(f"{digest(f)}  {f.relative_to(d)}\n" for f in files))
        shutil.copytree(d,originals[i],dirs_exist_ok=True)

    for i in range(2):
        write(i,27+i)
        for take in ("T00","T01"):
            folder = days[i]/take
            folder.mkdir()
            for name in ("video.mov","tablet.csv"):
                (folder/name).write_text(f"{i}-{take}-{name}")
        retain(i)
    assert gate(days,lambda args:0, originals)==0
    for code in (1,2):
        assert gate(days,lambda args:code if args[0]==str(days[1]) else 0, originals)==code
    for name in ("video.mov","tablet.csv"):
        path = days[1]/"T00"/name
        saved = path.read_bytes()
        shutil.copyfile(days[0]/"T01"/name,path)
        retain(1)
        with pytest.raises(ValueError,match="Repeated"):
            gate(days,lambda args:0, originals)
        path.write_bytes(saved)
        retain(1)
    for values in [(27,),(28,"W002"),(28,"W001","rehearsal")]:
        write(1,*values)
        with pytest.raises(ValueError):
            gate(days,lambda args:0, originals)
