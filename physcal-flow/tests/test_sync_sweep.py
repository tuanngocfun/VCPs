"""Sign, edge treatment and blind-estimation invariants for the timing sweep."""

import numpy as np
import pytest

from eval.sync_sweep import estimate_lag, lag_scores, shift_audio


def test_inverse_shift_cannot_restore_lost_edges_or_wrap_between_clips():
    audio = np.arange(10).reshape(2, 5, 1)
    delays = np.array([2, -1])
    observed = shift_audio(audio, delays)
    np.testing.assert_array_equal(observed[..., 0], [[0, 0, 0, 1, 2], [6, 7, 8, 9, 9]])
    np.testing.assert_array_equal(shift_audio(observed, -delays)[..., 0],
                                  [[0, 1, 2, 2, 2], [6, 6, 7, 8, 9]])
    np.testing.assert_array_equal(shift_audio(audio, 0), audio)
    with pytest.raises(ValueError):
        shift_audio(audio, 1.5)


def test_pearson_recovers_all_signed_lags_without_edge_information():
    delays = np.arange(-12, 13)
    video = np.random.default_rng(310).uniform(size=(len(delays), 64))
    observed = shift_audio(2.5*video - 16, delays)
    np.testing.assert_array_equal(estimate_lag(video, observed), delays)
    # Extreme and invalid edge sentinels must have no effect on alignment.
    observed[:, :12] = np.nan
    observed[:, 52:] = 1e8
    np.testing.assert_array_equal(estimate_lag(video, observed), delays)


def test_undetermined_lags_default_to_zero_and_ties_prefer_no_shift():
    periodic = np.tile([0., 1.], (3, 32))
    video, sound = periodic.copy(), periodic.copy()
    video[0] = 1
    sound[1] = 0
    np.testing.assert_array_equal(estimate_lag(video, sound), np.zeros(3))


def test_lag_error_is_signed_and_tolerance_is_inclusive():
    scores = lag_scores(np.array([0, -2, 3, 4]), np.array([0, 0, 0, 2]))
    assert scores == dict(lag_mae_frames=1.75, lag_bias_frames=.75, lag_within2=.75,
                          lag_exact=.25, correction_rate=.75)
