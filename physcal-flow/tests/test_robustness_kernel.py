"""Tiny CPU checks for grouped selection and the weighted OnHW kernel."""

import numpy as np
import pytest

from eval import robustness_kernel as k


def _data():
    rng = np.random.default_rng(413)
    groups = np.repeat(np.arange(10), [2, 3] * 5)
    camera = rng.standard_normal((len(groups), 100, 40))
    imu = rng.standard_normal((10, 100, 13))
    imu[:, 0, 0] = np.arange(10)
    target = rng.standard_normal((10, 100, 2))
    return dict(camera=camera, imu=imu[groups], target=target[groups], group=groups)


def test_grouped_split_and_fit_only_recording_weights():
    data = _data()
    sub, held = k.split_train(data)
    internal, tune = [set(d["imu"][:, 0, 0]) for d in (sub, held)]
    assert len(internal) == 8 and len(tune) == 2 and not internal & tune
    model, residual, weights = k.prepare(sub)
    _, first = np.unique(sub["group"], return_index=True)
    np.testing.assert_allclose(model["prior"], sub["target"][first].mean(0))
    np.testing.assert_allclose(model["mean"][4:], sub["imu"][first].mean((0, 1)))
    np.testing.assert_allclose(np.average(residual, weights=weights, axis=0), 0., atol=1e-12)
    np.testing.assert_allclose(np.bincount(sub["group"], weights), len(weights) / 8)
    assert model["support"].shape == (len(weights), 20, 17)


def test_modality_scales_and_weighted_dual_equation():
    x = np.zeros((2, 20, 17))
    x[1, :, :4] = 2.
    x[1, :, 4:] = 3.
    d = k.distances(x, x)
    assert d[0][0, 1] == 4. and d[1][0, 1] == 9.
    assert k.kernel(d, .5, 0.)[0, 1] == pytest.approx(np.exp(-4.5))
    assert k.kernel(d, .5, 1.)[0, 1] == pytest.approx(np.exp(-2.))
    gram = k.kernel(d, .125, .25)
    np.testing.assert_array_equal(np.diag(gram), 1.)
    y, w = np.eye(2), np.array([.5, 1.5])
    dual = k.fit_dual(gram, y, w, .1)
    np.testing.assert_allclose(np.diag(w) @ (y - gram @ dual), .1 * dual, atol=1e-12)


def test_derangement_and_camera_only_negative_control():
    data = _data()
    groups = data["group"]
    donor, rows = k.shuffled_donors(groups)
    np.testing.assert_array_equal(np.sort(donor), np.arange(10))
    np.testing.assert_array_equal(groups[rows], donor[groups])
    assert (groups[rows] != groups).all()
    model = k.refit(data, dict(gamma=.125, camera_weight=1., alpha=.1))
    starts = k.real.gap_starts(groups, np.random.default_rng(k.real.GAP_SEED))
    cases, _ = k.predict(model, data, starts)
    for c in ("clean", "burst"):
        np.testing.assert_allclose(cases[c], cases["shuffled_" + c], atol=1e-12)


def test_selection_uses_only_internal_training_targets():
    data = _data()
    _, held = k.split_train(data)
    best, grid, counts = k.select(data)
    assert counts["tune"]["recordings"] == 2
    assert len(grid) == 45 and sum(r["selected"] for r in grid) == 1
    assert best["objective"] == min(.5 * (r["clean_mse"] + r["burst_mse"]) for r in grid)
    # Changing only the two internal scoring groups cannot affect the fitted
    # centering, kernel support or coefficients at a fixed hyperparameter.
    sub, _ = k.split_train(data)
    model = k.refit(sub, best)
    match = np.isin(data["imu"][:, 0, 0], held["imu"][:, 0, 0])
    data["target"][match] += 1e6
    data["camera"][match] -= 1e6
    new_sub, _ = k.split_train(data)
    after = k.refit(new_sub, best)
    for field in ("mean", "scale", "prior", "support", "dual"):
        np.testing.assert_array_equal(model[field], after[field])


def test_recording_and_seed_bootstrap_uses_unpooled_errors(tmp_path, monkeypatch):
    monkeypatch.setattr(k.real, "BOOT", 100)
    monkeypatch.setattr(k.real, "SEEDS", (811, 812))
    ones = np.ones((4, 2))
    for model, seed, value in (("ridge_fusion", 0, 1.), ("robust", 811, 1.), ("robust", 812, 4.)):
        np.savez(tmp_path / f"real_cases_{model}_{seed}.npz", clean=value * ones, burst=value * ones)
    cases = {name: ones for name in ("clean", "burst", "shuffled_clean", "shuffled_burst")}
    _, differences = k.summaries(cases, tmp_path, 12)
    assert len(differences) == 7
    for row in differences:
        if row["second"] == "robust":
            assert row["n_seeds"] == 2
            assert row["delta"] == pytest.approx(-np.sqrt(2.) / 2.)
        else:
            assert row["delta"] == row["cases_lo"] == row["cases_hi"] == 0.
