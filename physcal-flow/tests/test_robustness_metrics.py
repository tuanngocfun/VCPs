"""Analytic cases for pooled pen scores, event matching and paired resampling."""

import json

import numpy as np
import pytest

from eval.robustness_metrics import aggregate, case_stats, paired_bootstrap


def _stats(pred, truth, errors=None, tolerance=2):
    xy = np.zeros((*np.shape(truth), 2))
    if errors is not None:
        xy[..., 0] = np.asarray(errors)[:, None]
    return case_stats(xy, pred, np.zeros_like(xy), truth, tolerance)


def test_radial_rmse_on_true_contact_frames_and_clip_percentile():
    truth = np.array([[0, 1, 1, 0], [0, 0, 1, 1]])
    pred = [[0, 0, 1, 1], [0, 0, 1, 1]]
    xy = np.zeros((2, 4, 2))
    xy[0, 1] = [3., 4.]  # A missed contact still counts for contact RMSE.
    xy[1, 0] = [0., 12.]
    stats = case_stats(xy, pred, np.zeros_like(xy), truth)
    assert all(v.shape == (2,) for v in stats.values())
    np.testing.assert_array_equal(stats["sse"], [25., 144.])
    scores = aggregate(stats)
    assert scores["rmse_mm"] == pytest.approx(np.sqrt(169 / 8))
    assert scores["contact_rmse_mm"] == 2.5
    assert scores["p95_clip_rmse_mm"] == pytest.approx(5.825)
    assert scores["contact_f1"] == scores["lift_f1"] == scores["balanced_accuracy"] == .75


def test_tolerance_inclusive_matching_maximizes_count_without_reusing_events():
    # True onsets 3 and 6 can both match (1 and 4) if the first event takes 1.
    truth = [[0, 0, 0, 1, 0, 0, 1, 0]]
    pred = [[0, 1, 0, 0, 1, 0, 0, 0]]
    for tolerance, expected in [(0, 0.), (1, .5), (2, 1.)]:
        scores = aggregate(_stats(pred, truth, tolerance=tolerance))
        assert scores["onset_f1"] == scores["offset_f1"] == expected
    pred[0][1] = 0
    scores = aggregate(_stats(pred, truth))
    assert scores["onset_f1"] == scores["offset_f1"] == pytest.approx(2/3)


def test_transitions_do_not_match_across_clip_boundaries():
    pred = [[1, 1, 1], [0, 1, 0]]
    truth = [[0, 1, 0], [1, 1, 1]]
    scores = aggregate(_stats(pred, truth))
    assert scores["onset_f1"] == scores["offset_f1"] == 0.


@pytest.mark.parametrize("state,missing", [(1, "lift_f1"), (0, "contact_f1")])
def test_missing_class_and_censored_boundaries_remain_undefined(state, missing):
    truth = np.full((4, 64), state)
    a, b = _stats(truth, truth), _stats(1 - truth, truth)
    for s in (a, b):
        scores = aggregate(s)
        assert scores[missing] is None
        assert scores["balanced_accuracy"] is None
        assert scores["onset_f1"] is scores["offset_f1"] is None
        if state == 0:
            assert scores["contact_rmse_mm"] is None
    result = paired_bootstrap(a, b, repetitions=20)
    assert result[missing] == dict(delta=None, lo=None, hi=None, valid_repetitions=0)
    json.dumps(result, allow_nan=False)


def test_cluster_resampling_preserves_conditions_and_pools_before_square_root():
    truth = np.tile([0, 1], (4, 1))
    a = _stats(truth, truth, [0., 0., 2., 2.])
    b = _stats(1 - truth, truth)
    paired = paired_bootstrap(a, b, ["A", "B", "A", "B"], repetitions=600)
    for name, value in (("rmse_mm", np.sqrt(2)), ("contact_f1", 1.), ("lift_f1", 1.)):
        assert paired[name]["delta"] == paired[name]["lo"] == paired[name]["hi"] == value
    separate = paired_bootstrap(a, b, repetitions=600)
    assert separate["rmse_mm"]["lo"] < separate["rmse_mm"]["hi"]


def test_matched_seed_effects_and_fixed_reference():
    truth = np.tile([0, 1], (3, 1))
    first = [_stats(truth, truth, [x] * 3) for x in (1., 3.)]
    second = [_stats(truth, truth, [x] * 3) for x in (0., 2.)]
    matched = paired_bootstrap(first, second, repetitions=100)
    assert matched["rmse_mm"] == dict(delta=1., lo=1., hi=1., valid_repetitions=100)
    fixed = paired_bootstrap(first, second[0], repetitions=100)
    assert fixed["rmse_mm"] == dict(delta=2., lo=1., hi=3., valid_repetitions=100)
    assert fixed == paired_bootstrap(first, second[0], repetitions=100)


def test_replicates_without_lift_support_are_counted_separately():
    y = np.array([[1, 1], [0, 1]])
    a, b = _stats(y, y), _stats(1-y, y)
    result = paired_bootstrap(a, b, repetitions=500)
    assert 0 < result["lift_f1"]["valid_repetitions"] < 500
    assert result["lift_f1"]["lo"] == result["lift_f1"]["hi"] == 1.
    assert result["contact_f1"]["valid_repetitions"] == 500
    with pytest.raises(ValueError, match="cluster"):
        paired_bootstrap(a, b, clusters=[1])
    with pytest.raises(ValueError, match="Ground-truth"):
        paired_bootstrap(a, _stats(1-y, 1-y))
    with pytest.raises(ValueError, match="binary"):
        _stats(y + .01, y)
