"""CPU invariants for paired dice perturbation and resampling."""

import numpy as np

from eval.robustness_dice import NOISE, bootstrap, corrupt, losses, simulate
from models.review_controls import ranked_baseline


def releases():
    x = np.tile([1., 0., 0., 0., 1., 0., 0., .1, .2], (6, 1))
    x[:, 6] = [.03, .045, .047, .140, .145, .18]
    return x


def test_corrupt_preserves_other_cues_and_scales_units():
    x = releases()
    noise = np.tile([1., 0., 0., 1., 1.], (len(x), 1))
    np.testing.assert_array_equal(corrupt(x, noise, 0, 0), x)
    y = corrupt(x, noise, 4, 90)
    np.testing.assert_allclose(y[0, :6], [0., 1., 0., -1., 0., 0.], atol=1e-12)
    np.testing.assert_allclose(y[:, 6] - x[:, 6], .004)
    np.testing.assert_array_equal(y[:, 7:], x[:, 7:])
    np.testing.assert_array_equal(x, releases())


def test_face_loss_normalization_and_solver_alignment():
    p = np.array([[1/6]*6, [.5, .1, .1, .1, .1, .1]])
    labels = np.array([[2, 4], [0, 3]])
    data = losses(p, labels)
    np.testing.assert_allclose(data[0, :, 0], 5/6)
    np.testing.assert_allclose(data[0, :, 1], np.log(6))
    np.testing.assert_allclose(data[1, :, 0], [.3, 1.1])
    np.testing.assert_allclose(data[1, :, 1], -np.log([.5, .1]))


def test_unchanged_matches_prior_and_solver_labels_are_for_scoring_only():
    x = releases()
    train = {"obs_release": x, "face_true": np.arange(6)}
    labels = np.stack((np.arange(6), np.arange(5, -1, -1)), axis=1)
    result = simulate(train, x, labels, draws=2)
    assert result.shape == (len(x), len(NOISE), 3, 2, 2)
    expected = losses(ranked_baseline(train, x, True), labels)
    np.testing.assert_allclose(result[:, 0, 1], expected)
    np.testing.assert_array_equal(result[:, 0, 1], result[:, 0, 2])
    # Reversing the labels between solvers should only swap the score columns.
    swapped = simulate(train, x, labels[:, ::-1], draws=2)
    np.testing.assert_allclose(result, swapped[:, :, :, ::-1, :])


def test_paired_bootstrap_preserves_strata_and_correspondence():
    groups = np.array([0, 0, 0, 1, 1, 2])
    x = np.arange(6)
    values = np.stack([x, x + 3, groups], axis=1)
    rows = list(bootstrap(values, groups, repetitions=80))
    assert [row[1] for row in rows] == [3, 2, 1, 6]
    for _, _, mean, boot in rows:
        np.testing.assert_allclose(boot[:, 1] - boot[:, 0], 3.)
        np.testing.assert_allclose(boot[:, 2], mean[2])
    np.testing.assert_allclose(rows[-1][2], values.mean(0))
