"""Small controls for threshold fitting, temporal alignment and output selection."""

import numpy as np
import pytest

from eval.robustness_confirmation import compose, delay_audio, fit_threshold


def test_threshold_matches_brute_force_with_tied_values_and_unequal_class_sizes():
    x = np.array([[3., -1., -1., 0., 2.], [0., 2., 2., 3., -1.]])
    y = np.array([[1, 0, 1, 0, 1], [1, 1, 1, 1, 0]], dtype=bool)
    candidates = np.unique(x)
    scores = [.5*((x[y] >= cut).mean() + (x[~y] < cut).mean()) for cut in candidates]
    cut, balanced = fit_threshold(x, y)
    assert cut == candidates[np.argmax(scores)]
    assert balanced == pytest.approx(max(scores))
    assert fit_threshold(np.ones_like(x), y) == (1., .5)


def test_threshold_requires_training_support():
    with pytest.raises(ValueError, match="Both"):
        fit_threshold(np.arange(8), np.ones(8))
    with pytest.raises(ValueError, match="finite"):
        fit_threshold(np.array([0., np.nan]), np.array([1, 0]))


def test_delay_has_no_wraparound_or_cross_clip_contamination():
    original = np.arange(2*10*4).reshape(2, 10, 4)
    delayed = delay_audio(original)
    np.testing.assert_array_equal(delayed[:, :6], np.repeat(original[:, :1], 6, axis=1))
    np.testing.assert_array_equal(delayed[:, 6:], original[:, :-6])
    np.testing.assert_array_equal(delay_audio(original, 0), original)


def test_split_keeps_matched_video_xy_and_switches_only_contact():
    video = ("video xy", "video mask")
    av = ("av xy", "av mask")
    outputs = compose(video, av, ("energy xy", "energy mask"), ("delayed xy", "delayed mask"), "scalar")
    assert outputs == {
        "video": video,
        "av": av,
        "split": ("video xy", "energy mask"),
        "delay6": ("video xy", "delayed mask"),
        "threshold": ("video xy", "scalar"),
    }
