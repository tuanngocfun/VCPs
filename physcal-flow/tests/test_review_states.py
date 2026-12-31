"""Small deterministic checks for release scoring and train-only conditioning."""

import json

import numpy as np
import pytest

from eval.review_states import compare_states


def _states(n):
    z = np.zeros((n, 13))
    z[:, [0, 4]] = 1.0  # Identity rotation
    z[:, 6] = 0.25
    cues = np.column_stack((z[:, :7], z[:, 9], np.zeros(n)))
    return {"z_true": z, "obs_release": cues, "obs_impacts": np.zeros((n, 8, 3))}


def test_release_point_units_and_prior_uses_training_rows():
    tr, te = _states(4), _states(1)
    te["obs_release"][0, :6] = [0., 1., 0., -1., 0., 0.]
    te["obs_release"][0, 6:] = [0.254, 0.25, 10.]
    te["z_true"][0, 7:13] = [3., 4., 0.25, 0., -12., 5.]
    flow = np.repeat(te["z_true"][:, None], 32, axis=1).astype(np.float32)
    scores = compare_states(tr, te, flow)
    json.dumps(scores, allow_nan=False)
    assert all(x == 0.0 for x in scores["B0-FMPE"].values())
    point = scores["Copy-release"]
    assert point["rotation_mae_deg"] == pytest.approx(90.)
    assert point["height_rmse_mm"] == pytest.approx(4.)
    assert point["velocity_rmse_m_s"] == 5.
    assert point["spin_rmse_rad_s"] == 13.
    assert point["vz_rmse_m_s"] == 0.
    assert scores["Train-prior"]["vz_rmse_m_s"] == 0.25


def test_conditional_residual_corrects_rotation_and_uses_impact_neighborhood():
    tr, te = _states(128), _states(3)
    # Identical release cues, disjoint impact patterns and state errors.
    tr["obs_impacts"][64:, 0] = [0.1, 0.4, 1.]
    te["obs_impacts"][:, 0] = [0.1, 0.4, 1.]
    tr["z_true"][64:, 10] = te["z_true"][:, 10] = 10.
    # Training cue is +90 degrees around z relative to truth. Test cue is
    # the same left error on a +90-degree rotation around x.
    tr["obs_release"][:, :6] = [0., 1., 0., -1., 0., 0.]
    te["z_true"][:, :6] = [1., 0., 0., 0., 0., 1.]
    te["obs_release"][:, :6] = [0., 1., 0., 0., 0., 1.]
    flow = np.repeat(te["z_true"][:, None], 4, axis=1)
    scores = compare_states(tr, te, flow)
    assert scores["kNN"]["spin_rmse_rad_s"] == 0.
    assert scores["kNN"]["rotation_mae_deg"] == pytest.approx(90.)
    assert scores["Copy-residual-kNN"]["energy_score_z"] == 0.
    assert scores["Train-prior"]["energy_score_z"] > 0.
    assert scores == compare_states(tr, te, flow)


def test_standardized_energy_uses_training_scale_and_distinct_draw_pairs():
    tr, te = _states(3), _states(1)
    tr["z_true"][:, 9] = [-2., 0., 2.]  # Training sample SD = 2
    flow = np.repeat(te["z_true"][:, None], 2, axis=1)
    flow[0, :, 9] = [2., 6.]
    scores = compare_states(tr, te, flow)["B0-FMPE"]
    # Average distance to truth 4, minus half the distinct-pair distance 4.
    assert scores["energy_score_z"] == 2.
    assert scores["energy_score_z_std"] == 1.
    with pytest.raises(ValueError, match="flow_samples"):
        compare_states(tr, te, flow[:, :1])
