"""Unit checks for the grouped, camera-interrupted OnHW benchmark."""

import numpy as np
import pytest
import torch

from models import robustness_real as real


def test_imu_and_target_ids_must_be_bijective():
    result = real.recording_groups(["b", "a", "b", "a"], ["1", "2", "1", "2"])
    np.testing.assert_array_equal(result, [1, 0, 1, 0])
    with pytest.raises(ValueError, match="one-to-one"):
        real.recording_groups(["a", "a"], ["1", "2"])
    with pytest.raises(ValueError, match="one-to-one"):
        real.recording_groups(["a", "b"], ["1", "1"])


def test_repeated_views_share_gap_and_replay_seed():
    groups = np.array([0, 1, 2, 0, 2, 1, 0, 1])
    starts = real.gap_starts(groups, np.random.default_rng(527))
    assert np.all((0 <= starts) & (starts <= 75))
    for group in np.unique(groups):
        assert len(np.unique(starts[groups == group])) == 1
    np.testing.assert_array_equal(starts, real.gap_starts(groups, np.random.default_rng(527)))
    assert (real.gap_starts(groups, np.random.default_rng(527), 0) == -1).all()


def test_interpolate_ignores_corrupted_samples_including_boundary_gaps():
    starts = torch.tensor([0, 7, 75, -1])
    original = torch.arange(100, dtype=torch.float64).square()[None, :, None].repeat(4, 1, 40)
    corrupt = original.clone()
    for i, start in enumerate(starts.tolist()[:3]):
        corrupt[i, start:start + 25] = float("nan")
    repaired = real.interrupt(corrupt, starts)
    assert torch.isfinite(repaired).all()
    torch.testing.assert_close(repaired, real.interrupt(original, starts))
    torch.testing.assert_close(repaired[3], original[3])
    torch.testing.assert_close(repaired[0, :25], original[0, 25:26].expand(25, -1))
    torch.testing.assert_close(repaired[2, 75:], original[2, 74:75].expand(25, -1))
    expected = torch.linspace(6**2, 32**2, 27, dtype=torch.float64)
    torch.testing.assert_close(repaired[1, 6:33, 0], expected)
    torch.testing.assert_close(repaired[1, 32:], original[1, 32:])


def test_camera_features_and_channel_ablations():
    pixels = torch.tensor([0., 2., 4., 8.]).repeat(10).reshape(1, 1, 40)
    camera = real.video_features(pixels)
    torch.testing.assert_close(camera, torch.tensor([[[2., 5., 2., 3.]]]))
    joint = torch.cat((camera, torch.ones((1, 1, 13))), dim=-1)
    visual = real.select_channels(joint, "video")
    inertial = real.select_channels(joint, "imu")
    assert not visual[..., 4:].any()
    assert not inertial[..., :4].any()
    torch.testing.assert_close(visual + inertial, joint)
    for name in ("fusion", "robust"):
        torch.testing.assert_close(real.select_channels(joint, name), joint)


def test_group_weight_and_loss_before_pooling():
    # Opposite errors in the same recording must not cancel.
    groups = np.array([0, 0, 0, 1, 1])
    pred = np.array([[0., 0.], [0., 0.], [0., 0.], [3., 4.], [-3., -4.]])[:, None, :]
    losses = real.recording_mse(pred, np.zeros_like(pred), groups)
    np.testing.assert_allclose(losses, [[0., 0.], [9., 16.]])
    summary = real.metrics(losses)
    assert summary["mse_x"] == 4.5 and summary["mse_y"] == 8.0
    assert summary["mse"] == 6.25
    assert summary["rmse"] == pytest.approx(np.sqrt(12.5))


def test_bootstrap_pairs_same_recording_and_seed(monkeypatch):
    monkeypatch.setattr(real, "BOOT", 64)
    losses, rows = {}, []
    names = (*real.MODES, "mean", "ridge_frame", "ridge_fusion", "ridge_imu", "ridge_video")
    for mode in names:
        for cond in real.CONDITIONS:
            group = losses[cond, mode] = {}
            for seed in (real.SEEDS if mode in real.MODES else [0]):
                cases = np.arange(1, 9, dtype=float).reshape(4, 2) + seed / 100
                group[seed] = cases.sum(1)
                rows.append(dict(condition=cond, model=mode, recordings=4, views=11,
                                 **real.metrics(cases)))
    means, differences = real.summarize(rows, losses)
    assert len(means) == 2 * len(names)
    for row in differences:
        if row["first"] == row["second"] or row["second"] in real.MODES:
            assert row["delta"] == row["cases_lo"] == row["cases_hi"] == 0
            assert row["crossed_lo"] == row["crossed_hi"] == 0
        elif row["second"] == "mean":
            assert row["n_seeds"] == 5 and row["crossed_lo"] > 0
            expected = np.mean([np.sqrt(9 + 2 * seed / 100) - 3 for seed in real.SEEDS])
            assert row["delta"] == pytest.approx(expected)
