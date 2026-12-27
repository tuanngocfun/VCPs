"""Integrity checks for independent, physically masked pen observations."""

import numpy as np

from physics.robustness_holdout import (
    BARRIER_MM,
    EDGE_LENGTHS,
    GAP_LENGTHS,
    _keypoints,
    _trajectory,
    generate,
    render,
)
from physics.stroke_generator import OOM_SHARP_GLYPHS


def test_timing_and_unilateral_contact_for_every_glyph():
    rng = np.random.default_rng(417)
    edges, gaps = set(), set()
    for glyph in OOM_SHARP_GLYPHS:
        for _ in range(12):
            state, (lead, gap, tail) = _trajectory(glyph, rng)
            h, force = state[:, 2], state[:, 3]
            assert state.shape == (64, 6)
            assert np.isfinite(state).all()
            assert (h >= 0).all() and (force >= 0).all()
            np.testing.assert_array_equal(h == 0, force > 0)
            # The rich audio generator uses 0.08 mm for airborne samples.
            np.testing.assert_array_equal(h > 0.08, force == 0)
            assert lead in EDGE_LENGTHS and tail in EDGE_LENGTHS
            edges.update((lead, tail))
            assert np.all(np.diff(h[:lead+1]) < 0)
            assert np.all(np.diff(h[-tail-1:]) > 0)
            airborne = np.flatnonzero(h[lead:-tail] > 0)
            assert len(airborne) == gap
            if glyph in ("T", "E", "4"):
                assert gap in GAP_LENGTHS
                gaps.add(gap)
                assert np.all(np.diff(airborne) == 1)
                assert airborne[0] >= 8 and 64 - lead - tail - airborne[-1] - 1 >= 8
            else:
                assert gap == 0
    assert len(edges) > 4 and edges.isdisjoint((4, 5, 6))
    assert len(gaps) > 2 and gaps.isdisjoint((6, 7, 8, 9))


def test_cap_and_rim_geometry_and_missing_coordinates():
    z = np.zeros((1, 64, 6))
    z[..., 4] = np.deg2rad(36.0)
    z[:, 1, 4] = np.arcsin(86 / 130)  # 1 mm vertical clearance, no clamp
    z[:, 2, 2] = 10.0                 # the lifted tip makes the cap visible
    z[:, 3, 2] = 90.0                 # entire pen above the barrier
    lengths = np.array([130.0])
    points, natural = _keypoints(z, lengths)
    np.testing.assert_array_equal(natural[0, :4],
                                  [[False, False], [True, True], [True, True], [True, False]])
    np.testing.assert_allclose(points[0, 1:3, 1, 2], BARRIER_MM, atol=1e-10)
    np.testing.assert_allclose(np.linalg.norm(points[:, :, 0] - z[..., :3], axis=2), 130.0)
    observed = render(z, lengths, seed=451)
    np.testing.assert_array_equal(observed["visible"], natural)
    uv = observed["obs_vision"].reshape(1, 64, 2, 2)
    assert (uv[~natural] == 0).all()
    assert (np.linalg.norm(uv[natural], axis=1) > 0).all()


def test_tracker_bursts_are_reproducible_and_independent_of_force():
    z = np.zeros((64, 64, 6), dtype=np.float32)
    z[..., 4] = np.deg2rad(55)
    lengths = np.full(len(z), 140.0)
    base = render(z, lengths, seed=24)
    assert base["visible"].all()
    assert base["visible"].dtype == base["tracked"].dtype == np.bool_
    loss = ~base["tracked"]
    assert loss.any() and (~loss.any((1, 2))).any()
    for clip in loss:
        frames = np.flatnonzero(clip.any(axis=1))
        if len(frames):
            assert 5 <= len(frames) <= 14
            assert np.all(np.diff(frames) == 1)
            assert np.all(clip[frames] == clip[frames[0]])
    z[..., 3] = 1.25
    replay = render(z, lengths, seed=24)
    for key, value in base.items():
        np.testing.assert_array_equal(value, replay[key])
    assert not np.array_equal(base["tracked"], render(z, lengths, seed=25)["tracked"])


def test_matched_renderings_and_independent_noise_cases():
    d = generate(n_per_snr=2, seed=517)
    np.testing.assert_array_equal(d["snr_db"], [20, 20, 10, 10, 0, 0])
    assert len(np.unique(d["z_true"], axis=0)) == 6
    assert d["obs_vision"].shape == d["obs_audio"].shape == (6, 64, 4)
    assert np.isfinite(d["obs_audio"]).all() and np.std(d["obs_audio"]) > 0
    assert np.isin(d["glyph_id"], np.arange(100, 100 + len(OOM_SHARP_GLYPHS))).all()
    assert not (d["tracked"] & ~d["visible"]).any()
    np.testing.assert_array_equal(d["contact_mask"], d["z_true"][..., 3] > 0)
    for key, value in render(d["z_true"], d["pen_length_mm"], seed=517).items():
        np.testing.assert_array_equal(d[key], value)
    np.testing.assert_array_equal(generate(n_per_snr=2, seed=517)["obs_audio"], d["obs_audio"])
