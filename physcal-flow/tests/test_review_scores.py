"""Regression checks for the audit's comparisons, sampling unit, and controls."""
import numpy as np
import pytest
import torch

from eval.review_scores import case_weights, groups_a, paired_effect, score_a, score_b
from models.review_controls import ranked_baseline
from models.review_direct import direct
from models.fmpe_backbone import TrackAFlowPolicy
from physics.review_paired_b import corrected_mujoco_states


def test_contact_counts_and_radial_rmse():
    d = {"z_true": np.zeros((1, 4, 6)), "contact_mask": np.array([[1, 1, 0, 0]])}
    pred = {"xy": np.broadcast_to([3., 4.], (1, 4, 2)), "contact": np.ones((1, 4), bool)}
    f, mse = score_a(d, pred)
    row = f(np.ones(1, bool))
    assert row["rmse_mm"] == 5 and row["energy_xy"] == 10
    assert row["lift_f1"] == 0 and row["balanced_accuracy"] == .5
    assert row["contact_f1"] == pytest.approx(2/3)
    assert mse[0] == 25


def test_pilot_cases_and_matched_noise_weights():
    d = {"snr_db": np.repeat([20, 10, 0], 500), "glyph_id": np.zeros(1500),
         "z_true": np.zeros(1500)}
    masks = dict(groups_a("v0", d))
    assert masks["pilot600"].sum() == 600
    assert masks["unused900"].sum() == 900
    assert np.all(masks["pilot600"] != masks["unused900"])
    rng = np.random.default_rng(20)
    w = case_weights("a", "v0", d, rng, 10)
    assert np.allclose(w.reshape(10, 3, 500).sum(2), 1/3)
    w = case_weights("a", "fresh", {"pair_id": np.tile(np.arange(5), 3)}, rng, 100)
    assert np.allclose(w.sum(axis=1), 1.)
    assert np.array_equal(w[:, :5], w[:, 5:10]) and np.array_equal(w[:, :5], w[:, 10:])


def test_bootstrap_recomputes_rmse_and_pairs_seed_and_case():
    x = np.array([[0., 8.], [0., 32.]])
    w = np.tile([.5, .5], (20, 1))
    rng = np.random.default_rng(123)
    result = paired_effect(x, np.zeros((1, 2)), w, "a", rng)
    assert result["delta"] == 3.0
    assert result["cases_lo"] == result["cases_hi"] == 3.0
    same = paired_effect(x, x, w, "a", rng)
    assert all(same[k] == 0 for k in ("delta", "crossed_lo", "crossed_hi", "seed_lo", "seed_hi"))


def test_uniform_score_and_ties():
    f, loss = score_b({"face_true": np.array([2, 5])}, {"probs": np.full((2, 6), 1/6)})
    row = f(np.array([True, True]))
    assert np.allclose(loss, 5/6)
    assert row["nll"] == pytest.approx(np.log(6.))
    assert row["accuracy"] == pytest.approx(1/6)
    assert row["argmax_accuracy"] == 0


def test_height_control_uses_no_oracle_inputs():
    # Identity and 90 degrees around y put +z and +x up.
    rel = np.array([[1., 0, 0, 0, 1, 0, .021, 0, 0], [0., 0, 1, 0, 1, 0, .022, 0, 0]])
    p = ranked_baseline({"obs_release": rel, "face_true": np.array([0, 1])}, rel, True)
    assert np.array_equal(p.argmax(1), [0, 1])
    assert np.allclose(p.max(1), 3/8)
    assert np.allclose(p.sum(1), 1.)


def test_spin_frame_and_world_truth_preservation():
    z = np.array([[0., 0, 1, 0, 1, 0, .1, 0, 0, 0, 0, 0, 5]])
    original = z.copy()
    corrected, err = corrected_mujoco_states(z)
    assert np.array_equal(z, original)
    assert np.allclose(corrected[0, -3:], [5, 0, 0])
    assert err["legacy"]["mean_world_spin_error_rad_s"] > 1
    assert err["s2"]["max_world_spin_error_rad_s"] < 1e-9


def test_direct_uses_same_backbone_and_has_gradients():
    model = TrackAFlowPolicy()
    y = direct(model, torch.randn(2, 64, 4), torch.randn(2, 64, 4))
    assert y.shape == (2, 64, 3)
    y.square().mean().backward()
    assert model.encoder.vis_net[0].weight.grad.abs().sum() > 0


def test_rerender_agrees_between_flow_and_direct_without_changing_targets():
    from models.review_robust import rerender, video_features

    rng = np.random.default_rng(8)
    z = rng.normal(size=(6, 64, 6)).astype("float32")
    z[..., 4] = 1.
    orig = z.copy()
    x, shifted = rerender(z, 112, return_state=True)
    np.testing.assert_array_equal(z, orig)
    np.testing.assert_array_equal(shifted[..., :4], z[..., :4])
    np.testing.assert_array_equal(x, rerender(z, 112))
    assert not np.allclose(shifted[..., 4:], z[..., 4:])
    assert not np.allclose(x, rerender(z, 113))
    assert torch.isfinite(video_features(x, True)).all()
    assert torch.count_nonzero(video_features(x, False)[..., -4:]) == 0


def test_views_alternate_without_changing_updates():
    from models.review_augflow import AlternatingViews
    from torch.utils.data import TensorDataset

    views = [TensorDataset(torch.full((9,), i)) for i in (1, 2)]
    loader = AlternatingViews(views, 4)
    for expected in (1, 2, 1, 2):
        batches = list(loader)
        assert len(batches) == 2
        assert all(torch.all(b[0] == expected) for b in batches)
