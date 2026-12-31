"""Offline integrity checks using fabricated pen traces only."""

from hashlib import sha256
import io
import zipfile

import numpy as np
import pytest

from ops import sync_tablet as tablet


def _segment(x, task=0, n=128):
    rows = np.zeros((n, 7), dtype=np.int64)
    rows[:, 0] = x + np.arange(n)
    rows[:, 1] = 11
    rows[:, 3] = 45
    rows[:, 5] = 3_000_000_000 + 5 * np.arange(n)
    rows[:, 6] = task
    return rows


def test_only_native_nonoverlap_relative_time_and_label_proxy():
    rows = _segment(1, task=2, n=270)
    rows[:128, :2] = 7
    rows[:192, 3] = 0
    rows[192:, 3] = 1
    rows[50:, 5] += 35  # The maximum accepted gap is 40 ms.
    ds, counts = tablet._windows([rows])
    assert set(ds) == {"xy", "time_ms", "contact", "writer_id", "cluster_id",
                       "session_id", "task_id"}
    assert counts["short_segment_and_tail_samples"] == 14
    assert ds["xy"].shape == (2, 128, 2)
    assert ds["xy"].dtype == np.float32 and ds["contact"].dtype == np.bool_
    assert ds["time_ms"].dtype == np.int32
    np.testing.assert_array_equal(ds["xy"].reshape(-1, 2), rows[:256, :2])
    np.testing.assert_array_equal(ds["time_ms"][:, 0], [0, 0])
    np.testing.assert_array_equal(ds["time_ms"][:, -1], [670, 635])
    np.testing.assert_array_equal(ds["session_id"], [0, 0])
    stats = tablet._summary(ds, slice(None))
    assert stats["mixed_windows"] == stats["within_window_transitions"] == 1
    assert stats["constant_xy_windows"] == 1
    assert stats["positive_pressure_frames"] == 64


@pytest.mark.parametrize("gap,new_task", [(0, 0), (-1, 0), (41, 0), (5, 1)])
def test_clock_and_task_boundaries_drop_partial_windows(gap, new_task):
    rows = _segment(0, n=267)
    rows[139:, 5] += gap - 5
    rows[139:, 6] = new_task
    ds, stats = tablet._windows([rows])
    assert stats["source_segments"] == 2
    np.testing.assert_array_equal(ds["xy"][:, 0, 0], [0, 139])
    np.testing.assert_array_equal(ds["task_id"], [0, new_task])
    np.testing.assert_array_equal(ds["session_id"], [0, 1])


def test_duplicate_segments_link_transitively_and_count_once():
    a, b = _segment(100, 0), _segment(200, 1)
    records = [np.vstack((a, _segment(1, 2))), np.vstack((b, _segment(2, 2))),
               np.vstack((a, b, _segment(3, 2))), _segment(4, 2)]
    ds, stats = tablet._windows(records)
    assert stats["source_files"] == 4
    assert stats["repeated_segments_removed"] == 2
    assert stats["repeated_segment_samples_removed"] == 256
    np.testing.assert_array_equal(ds["writer_id"], [0, 0, 1, 1, 2, 3])
    np.testing.assert_array_equal(ds["cluster_id"], [0, 0, 0, 0, 0, 1])
    assert len(set(ds["session_id"])) == 6


def test_partial_xy_overlap_across_clusters_is_flagged():
    a, b = _segment(0), _segment(0)
    b[:, 5] += 200
    with pytest.raises(ValueError, match="crosses tablet clusters"):
        tablet._windows([a, b])


def test_hash_checked_before_zip_decode(monkeypatch):
    junk = b"untrusted"
    monkeypatch.setattr(tablet, "SIZE", len(junk))
    with pytest.raises(ValueError, match="hash mismatch"):
        list(tablet._records(junk))


def test_hash_order_does_not_depend_on_folders_or_filenames(monkeypatch):
    def read(reverse):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("a/readme.txt", "ignored")
            for i in range(77):
                x = 76 - i if reverse else i
                z.writestr(f"a/group{i % 2}/{i}.txt", f"{x};1;2;3;4;5;0\n")
        raw = buf.getvalue()
        monkeypatch.setattr(tablet, "SIZE", len(raw))
        monkeypatch.setattr(tablet, "SHA256", sha256(raw).hexdigest())
        return [int(a[0, 0]) for a in tablet._records(raw)]

    assert read(False) == read(True)
