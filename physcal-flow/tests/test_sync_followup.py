"""Synthetic fixtures for the synchronization, masking and grouping contracts."""
import numpy as np
import torch

from eval.sync_calibration import pool_lag
from eval.sync_onhw import estimate, shift
from eval.sync_writers import folds, hide
from models.sync_models import Predictors, delay_energy


def test_equal_budget_and_position_isolation():
    torch.manual_seed(8)
    x = torch.randn(7, 64, 17)
    d = torch.arange(-3, 4)
    shifted = delay_energy(x, d)
    torch.testing.assert_close(x[..., :16], shifted[..., :16])
    assert shifted[6, 4, -1] == x[6, 1, -1]
    assert shifted[0, 0, -1] == x[0, 3, -1]
    sizes = {}
    with torch.no_grad():
        for mode in ("shared", "video", "separate", "wide"):
            net = Predictors(mode).eval()
            sizes[mode] = sum(p.numel() for p in net.parameters())
            if mode != "shared":
                assert torch.equal(net(x)[..., :2], net(shifted)[..., :2])
    assert abs(sizes["shared"]/sizes["separate"]-1) < .01


def test_onhw_delay_sign_and_no_padding_cues():
    z = np.random.default_rng(3).normal(size=(33,100,13))
    lag = np.arange(-16,17)
    observed = shift(z, lag)
    observed[:, :16] = np.nan
    observed[:, -16:] = np.nan
    np.testing.assert_array_equal(estimate(z, observed), lag)


def test_pool_recovers_shift_on_disjoint_calibration_sequences():
    z = np.random.default_rng(5).normal(size=(25,9,64))
    lag = np.arange(-12,13)
    obs = shift(z.reshape(-1,64), np.repeat(lag, 9)).reshape(z.shape)
    obs[..., :12] = obs[..., -12:] = np.nan
    np.testing.assert_array_equal(pool_lag(z, obs), lag)
    np.testing.assert_array_equal(pool_lag(z, np.zeros_like(z)), np.zeros(25))


def test_linked_groups_never_span_folds():
    groups = np.tile(np.arange(69),3)
    labels = folds(groups)
    assert len(set(labels)) == 5
    assert all(len(np.unique(labels[groups==g])) == 1 for g in np.unique(groups))


def test_interpolation_and_features_ignore_hidden_xy():
    xy = np.random.default_rng(7).normal(size=(8,128,2))
    t = np.tile(np.arange(128), (8,1))
    for width in (2,8,24):
        idx, features, estimates = hide(xy, t, width)
        changed = xy.copy()
        changed[:, idx] = np.nan
        _, other, predictions = hide(changed, t, width)
        np.testing.assert_array_equal(features, other)
        for key in estimates:
            np.testing.assert_array_equal(estimates[key], predictions[key])
