"""Regression fixtures for Linux capture and day-one measurements. No device I/O."""
import csv
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from realdata import day_one, log_tablet as pen, touch_points as touch


def reader():
    return pen.Reports({pen.X: 33, pen.Y: 55, pen.PRESSURE: 0})


@pytest.mark.parametrize("in_range", [True, False])
def test_pencil_capabilities_and_start_state(monkeypatch, in_range):
    fcntl = pytest.importorskip("fcntl")
    fake = SimpleNamespace(open=Mock(return_value=7), close=Mock(),
                           O_RDONLY=0, O_CLOEXEC=0, O_NOFOLLOW=0)
    monkeypatch.setattr(pen, "os", fake)
    device = SimpleNamespace(resolve=lambda strict: "/dev/input/event0")

    def ioctl(fd, request, data):
        assert fd == 7
        number = request & 255
        if number == 0x21 or (number == 0x18 and in_range):
            data[pen.PENCIL // 8] |= 1 << (pen.PENCIL % 8)
        if number == 0x23:
            for code in (pen.X, pen.Y, pen.PRESSURE):
                data[code // 8] |= 1 << (code % 8)

    monkeypatch.setattr(fcntl, "ioctl", ioctl)
    if in_range:
        with pytest.raises(ValueError, match="Move the stylus"):
            pen.open_pen(device)
        fake.close.assert_called_once_with(7)
    else:
        fd, reports = pen.open_pen(device)
        assert fd == 7 and reports.axes == {pen.X: 0, pen.Y: 0, pen.PRESSURE: 0}


@pytest.mark.parametrize("tool", pen.INK_TOOLS)
def test_release_during_proximity_loss_and_reentry(tool):
    log = reader()
    for i, value in enumerate([8, 0, 9, 0]):
        log.feed(i, 100, pen.EV_KEY, tool, int(bool(value)))
        log.feed(i, 100, pen.EV_ABS, pen.PRESSURE, value)
        assert log.feed(i, 100, pen.EV_SYN, 0, 0)[4] == value
    assert log.feed(5, 100, pen.EV_SYN, 0, 0) is None
    assert log.total == 4


def test_ambiguous_loss_and_invalid_tools():
    log = reader()
    with pytest.raises(pen.Dropped, match="Unsupported"):
        log.feed(1, 100, pen.EV_KEY, 0x141, 1)  # eraser
    log.feed(1, 100, pen.EV_KEY, pen.PEN, 1)
    log.feed(1, 100, pen.EV_ABS, pen.PRESSURE, 10)
    log.feed(1, 100, pen.EV_SYN, 0, 0)
    log.feed(2, 100, pen.EV_KEY, pen.PEN, 0)
    with pytest.raises(pen.Dropped, match="Ambiguous"):
        log.feed(2, 100, pen.EV_SYN, 0, 0)


def block(us, *events):
    return b"".join(pen.EVENT.pack(0, us, *event) for event in events)


@pytest.mark.parametrize("end,reason", [
    ([KeyboardInterrupt], "missing final release"),
    ([b""], "disconnected"),
    ([block(50, (0, pen.SYN_DROPPED, 0))], "SYN_DROPPED"),
    ([block(20, (0, 0, 0))], "repeated"),
    ([block(22000, (0, 0, 0)), KeyboardInterrupt], "gaps"),
    ([block(20020, (pen.EV_ABS, pen.PRESSURE, 0), (0, 0, 0)), KeyboardInterrupt], None),
    ([block(20021, (pen.EV_ABS, pen.PRESSURE, 0), (0, 0, 0)), KeyboardInterrupt], "gaps"),
    ([block(40, (pen.EV_ABS, pen.PRESSURE, 0)), KeyboardInterrupt], "Incomplete"),
    ([block(40, (pen.EV_ABS, pen.PRESSURE, 0), (pen.EV_KEY, pen.PEN, 0), (0, 0, 0)),
      KeyboardInterrupt], None),
])
def test_atomic_publish(monkeypatch, tmp_path, end, reason):
    down = block(20, (pen.EV_KEY, pen.PEN, 1), (pen.EV_ABS, pen.PRESSURE, 8), (0, 0, 0))
    fake = SimpleNamespace(read=Mock(side_effect=[down, *end]), close=Mock(),
                           link=pen.os.link, fsync=pen.os.fsync)
    monkeypatch.setattr(pen, "os", fake)
    monkeypatch.setattr(pen, "open_pen", lambda _: (7, reader()))
    out = tmp_path / "tablet.csv"
    partial = tmp_path / "tablet.csv.partial"
    if reason:
        with pytest.raises(pen.Dropped, match=reason):
            pen.capture(None, out)
        assert partial.is_file() and not out.exists()
    else:
        pen.capture(None, out)
        assert not partial.exists()
        with out.open() as fp:
            assert [int(r["pressure"]) for r in csv.DictReader(fp)] == [8, 0]
    fake.close.assert_called_once_with(7)
    with pytest.raises(FileExistsError):
        pen.capture(None, out)


def test_standalone_crosses():
    events = []
    for x, y in touch.POINTS:
        for step in range(201):
            events.append(dict(event_ns=len(events)*5_000_000, pressure=int(step < 200),
                               x_count=100*x, y_count=100*y))
    bars = (100, 100)
    points = touch.extract(events, bars, day_one=True)
    assert len(points) == 20 and sum(p[-1] == "fit" for p in points) == 12
    for incomplete in (events[:-1], events[:-201], events + [dict(events[0], event_ns=10**12),
                                                              dict(events[-1], event_ns=10**12+1)]):
        with pytest.raises(ValueError):
            touch.extract(incomplete, bars, day_one=True)
    with pytest.raises(ValueError):
        touch.extract(events, bars)  # normal session still requires taps and retouches
    repeat = [list(r) for r in points]
    for r in repeat:
        r[4] += 500  # retape
        if r[-1] == "test":
            r[4] += 40  # 0.4 mm change hidden from the fit
    assert touch.day_metrics(repeat, points) == pytest.approx(
        dict(median_mm=.4, p95_mm=.4, change_mm=.4))


def test_day_one_record(tmp_path):
    template = Path(day_one.__file__).with_name("DAY_ONE.md")
    assert day_one.check_report(template)
    out = tmp_path / "day.md"
    record = json.loads(template.read_text().split("```json")[1].split("```")[0])
    for name, value in record.items():
        if value == "":
            record[name] = "test"
    record.update(date_utc="2026-12-29", signed_pass=True, bar_x_mm=100, bar_y_mm=100)
    values = [
        dict(seconds=60, continuous=True, no_drops=True),
        dict(seconds=60, hz=190, max_gap_ms=20),
        dict(median_mm=.5, p95_mm=1),
        dict(median_mm=.5, max_mm=1),
        dict(detected=29), dict(seconds=30, contacts=0),
        dict(highest_mm=2), dict(air_before=18),
        dict(elapsed_min=60, retaped=True, median_mm=.5, p95_mm=1, change_mm=.3),
    ]
    for i, row in enumerate(values, 1):
        record[f"D{i}"].update(row, evidence=f"example{i}.csv")

    def check():
        out.write_text("```json\n" + json.dumps(record) + "\n```\n")
        return day_one.check_report(out)

    assert not check()
    session = dict(recorded_utc="2026-12-30T00:00:00Z", pen=dict(model="test"),
                   tablet=dict(model="test", driver="test"))
    assert not day_one.check_report(out, session)
    assert day_one.check_report(out, dict(session, pen=dict(model="different")))
    assert day_one.check_report(out, dict(session, recorded_utc="2026-12-27T00:00:00Z"))
    for i, item in enumerate([("no_drops", False), ("hz", 103), ("p95_mm", 1.1),
                              ("max_mm", float("nan")), ("detected", 28), ("contacts", 1),
                              ("evidence", " "), ("air_before", 17), ("change_mm", .31)], 1):
        field, value = item
        key = f"D{i}"
        old = record[key][field]
        record[key][field] = value
        assert key in check()
        record[key][field] = old
    record["signed_pass"] = False
    assert check()
    record["signed_pass"] = True
    for field, value in (("median_mm", .6), ("p95_mm", 1.1)):
        old = record["D9"][field]
        old_change = record["D9"]["change_mm"]
        record["D9"][field] = value
        record["D9"]["change_mm"] = .1
        assert "D9" in check()
        record["D9"][field] = old
        record["D9"]["change_mm"] = old_change


@pytest.mark.parametrize("camera", [False, True])
def test_take_calibration_split(camera):
    held_out = {1, 3, 6, 8, 11, 13, 16, 18}
    before = [dict(when="before", point_id=f"C{i:02d}", role="test" if i in held_out else "fit")
              for i in range(20)]
    repeat = [dict(before[i], when="after", role=before[i]["role"] if camera else "test")
              for i in (range(20) if camera else (0, 4, 15, 19))]
    touch.validate_roster(repeat + before, camera=camera)
    changed = [dict(r, role="fit") if i != 1 else r for i, r in enumerate(before)]
    swapped = [dict(r, role="fit" if i == 1 else "test" if i == 0 else r["role"])
               for i, r in enumerate(before)]
    for invalid in (changed + repeat, swapped + repeat, before[1:] + repeat,
                    before + repeat[1:], before + repeat + [repeat[0]],
                    before + repeat + [dict(before[0], when="unexpected")]):
        with pytest.raises(ValueError):
            touch.validate_roster(invalid, camera=camera)
