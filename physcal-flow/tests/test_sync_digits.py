"""Offline tests for the digit gap benchmark. No network requests."""

import numpy as np
import pytest

from eval import sync_digits as digits


def test_no_window_crosses_a_pen_lift():
    text = '.SEGMENT DIGIT 0-1 ? "7"\n.COMMENT 7 12 85\n'
    for start, stop in ((1, 10), (80, 88)):
        coords = "".join(f"{i} {i+2}\n" for i in range(start, stop))
        text += ".PEN_DOWN\n" + coords + ".PEN_UP\n.DT 100\n"
    strokes, meta = digits.parse_unipen(text)
    np.testing.assert_array_equal(meta, [[7, 12, 85]])
    x, index = digits.native_windows(strokes)
    np.testing.assert_array_equal(index, [0, 0, 0])
    np.testing.assert_allclose(x[:, 0, 0] * 500, [1, 2, 80])
    np.testing.assert_allclose(np.diff(x, axis=1) * 500, 1)
    with pytest.raises(ValueError, match="mismatch"):
        digits.parse_unipen(text.replace(".COMMENT 7", ".COMMENT 5"))


def test_all_interior_pairs_are_hidden_from_features():
    rng = np.random.default_rng(854)
    x = rng.normal(size=(12, 8, 2))
    for start in range(1, 6):
        masked = x.copy()
        masked[:, start:start+2] = np.nan
        observed, ticks = digits.observations(masked, start)
        assert observed.shape == (len(x), 6, 2)
        assert np.isfinite(digits.features(observed, ticks)).all()
        expected = (x[:, start-1:start] * np.array([2, 1])[None, :, None]
                    + x[:, start+2:start+3] * np.array([1, 2])[None, :, None]) / 3
        np.testing.assert_allclose(digits.linear_bridge(observed, start), expected)
    for start in (0, 6):
        with pytest.raises(ValueError, match="interior"):
            digits.observations(x, start)


def test_prediction_does_not_read_any_hidden_test_xy(monkeypatch):
    monkeypatch.setattr(digits, "N_FREQ", 16)
    rng = np.random.default_rng(823)
    train, test = rng.random((64, 8, 2)), rng.random((5, 8, 2))
    base = digits.predict(train, test, start=3, seed=5)
    test[:, 3:5] = np.nan
    hidden = digits.predict(train, test, start=3, seed=5)
    for model in digits.METHODS:
        assert base[model].shape == (5, 2, 2)
        assert np.isfinite(hidden[model]).all()
        np.testing.assert_allclose(base[model], hidden[model])


def test_overlap_and_writer_averaging():
    owners = np.array([0, 0, 0, 2, 3])
    truth = np.zeros((5, 2, 2))
    y = truth.copy()
    y[:, :, 0] = np.array([1., 1., 1., 3., 4.])[:, None]
    pooled, keep = digits.digit_mse(dict.fromkeys(digits.METHODS, y), truth, owners, 4)
    np.testing.assert_array_equal(keep, [True, False, True, True])
    np.testing.assert_allclose(pooled[:, 0, 0], [1., 9., 16.])
    writer = digits.writer_scores(pooled, np.array([1, 1, 2]))
    np.testing.assert_allclose(writer[:, 0, 0], [5., 16.])
    assert writer[:, 0, 0].mean() == pytest.approx(10.5)


def test_paired_writer_intervals_are_exact_for_identical_methods(monkeypatch):
    monkeypatch.setattr(digits, "N_BOOT", 64)
    x = np.arange(14)[:, None, None] * np.ones((14, len(digits.METHODS), 2))
    reports = dict(scores=[], writers=[], contrasts=[])
    digits.summarize("native", 3, x, np.arange(1, 15), 1000, reports)
    assert reports["scores"][0]["rmse"] == pytest.approx(np.sqrt(13))
    assert all(r["lo"] == r["delta"] == r["hi"] == 0 for r in reports["contrasts"])
