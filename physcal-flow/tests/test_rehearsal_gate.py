"""Tests for the frozen Step 1 writer-level gate, independent of training."""
import json

import numpy as np
import pytest

from eval.rehearsal_gate import cer, check_true, decide

WRITER = np.tile(np.arange(41, 61), 50)


def constant(x):
    return np.full((3, 1000), x, dtype=float)


def test_cer_includes_insertions_deletions_and_failures():
    assert cer("abc012", " A\tbC0 1 2\n") == 0
    for prediction in ("abc012!", "bc012", "abcd12"):
        assert cer("abc012", prediction) == 1/6
    for prediction in (None, "", " ", "abc012abc012"):
        assert cer("abc012", prediction) == 1
    with pytest.raises(ValueError):
        cer("abc", "abc")


def test_reader_first_and_exact_twenty_percent():
    errors = constant(1/6)
    errors[:, :200] = 2/6
    assert check_true(errors, WRITER) == .2
    errors[0, 0] = 3/6
    # Both other matrices are deliberately unusable and must remain untouched.
    with pytest.raises(ValueError, match="True-path CER"):
        decide(errors, None, None, WRITER)


def test_five_points_is_inclusive_unrounded():
    p0 = constant(1/6)
    p0[:, :300] = 2/6
    result = decide(constant(0), p0, constant(1/6), WRITER)
    assert result["pass"] and not result["underpowered"]
    assert result["ci95_pp"] == [5., 5.]
    assert len(result["per_writer"]) == 20
    assert [r["seed"] for r in result["per_seed"]] == [101, 102, 103]
    json.dumps(result, allow_nan=False)
    p0[0, 0] = 1/6
    below = decide(constant(0), p0, constant(1/6), WRITER)
    assert below["ci95_pp"][0] > 0
    assert not below["pass"]


def test_cluster_interval_and_seed_averaging():
    # Two writers improve by 50 pp and 18 see no change. Averaging over
    # clips instead of writers would incorrectly exclude zero.
    p0 = constant(0)
    p0[:, WRITER <= 42] = np.array([0., .5, 1.])[:, None]
    result = decide(constant(0), p0, constant(0), WRITER)
    assert result["gain_pp"] == 5.
    assert result["per_writer"][0]["gain_pp"] == 50.
    assert [r["gain_pp"] for r in result["per_seed"]] == [0., 5., 10.]
    sd = np.sqrt((2 * 45**2 + 18 * 5**2) / 19)
    assert result["sd_pp"] == pytest.approx(sd)
    radius = 2.0930240544 * sd / np.sqrt(20)
    assert result["ci95_pp"] == pytest.approx([5 - radius, 5 + radius])
    assert result["underpowered"] and not result["pass"]


def test_sd_warning_is_strict_and_does_not_veto_success():
    half = [8] * 7 + [12, 4, 0]
    delta = np.array(half + [-x for x in half])
    p0 = np.tile((25 + delta) / 100, (3, 50))
    result = decide(constant(0), p0, constant(0), WRITER)
    assert result["sd_pp"] == 8 and not result["underpowered"]
    p0[:, WRITER == 41] = .5
    result = decide(constant(0), p0, constant(0), WRITER)
    assert result["underpowered"] and result["pass"]


def test_incomplete_or_invalid_evidence_rejected():
    zero = constant(0)
    unbalanced = WRITER.copy()
    unbalanced[0] += 1
    for ids in (unbalanced, WRITER[:-1], WRITER % 19):
        with pytest.raises(ValueError):
            check_true(zero, ids)
    for invalid in (zero[:2], zero[:, :-1], constant(np.nan), constant(-.01), constant(1.01)):
        with pytest.raises(ValueError):
            decide(zero, invalid, zero, WRITER)
