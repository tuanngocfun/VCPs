"""Gate 0 must fail closed even with optimized Python and absent artifacts."""
import numpy as np
import pytest

from ops import check_claims as claims


def test_claim_precision():
    claims.verify("gain", .85248, "0.85")
    for changed in (.844, .856, np.nan, np.inf):
        with pytest.raises(ValueError):
            claims.verify("gain", changed, "0.85")


def test_missing_or_edited_report(tmp_path, monkeypatch):
    original = claims.PROJECT / "results/PHASE0_REPORT.md"
    monkeypatch.setattr(claims, "PROJECT", tmp_path)
    with pytest.raises(FileNotFoundError):
        claims.pilot()
    report = tmp_path / "results/PHASE0_REPORT.md"
    report.parent.mkdir()
    report.write_text(original.read_text().replace("15.523", "15.999"))
    with pytest.raises(ValueError, match="Original text changed"):
        claims.pilot()


def test_missing_trajectory_archive(tmp_path, monkeypatch):
    monkeypatch.setattr(claims, "R2", tmp_path)
    with pytest.raises(FileNotFoundError, match="extra.npz"):
        claims.views()


def test_clip_specific_thresholds_are_label_free():
    a = np.array([[1, 9, 2, 10], [101, 109, 102, 110]])
    for lift in claims.loudness(a):
        np.testing.assert_array_equal(lift, [[True, False, True, False]] * 2)
    with pytest.raises(ValueError):
        claims.loudness(np.ones((1, 4)))
