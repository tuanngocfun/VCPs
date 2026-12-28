"""Additional invariants for the synthetic pipeline."""
import numpy as np
import torch

from models import rehearsal as r


def test_arms_differ_only_in_geometry(monkeypatch):
    monkeypatch.setattr(r, "DEVICE", "cpu")
    x = np.random.default_rng(7).normal(size=(9, 18)).astype("f")
    a, b = [r.position_features({"features":x}, arm) for arm in ("p0", "p1")]
    torch.testing.assert_close(a[:, :-2], b[:, :-2])
    assert torch.count_nonzero(a[:, -2:]) == 0
    np.testing.assert_array_equal(b.numpy(), x)
    another = x.copy()
    another[:, -2:] = 500
    torch.testing.assert_close(a, r.position_features({"features":another}, "p0"))


def test_reader_ignores_air_and_preserves_stroke_boundaries():
    xy = np.random.default_rng(6).normal(size=(24, 2))
    down = np.arange(24) % 12 < 7
    a = r.resample(xy, down)
    xy[~down] = np.nan
    np.testing.assert_array_equal(a, r.resample(xy, down))
    np.testing.assert_array_equal(np.unique(a[:,2]), [1, 2])
    assert np.isfinite(a).all()
    assert not np.any(r.resample(xy, np.zeros(24, bool)))


def test_reader_translation_and_shapes():
    rng = np.random.default_rng(1)
    xy = rng.normal(size=(48, 2))
    down = np.ones(48, bool)
    lengths = np.array([24, 24])
    x, y = [r.descriptors(torch.tensor(r.ink(xy + delta, down, lengths))) for delta in (0, 6)]
    torch.testing.assert_close(x, y, atol=2e-5, rtol=2e-5)
    assert r.reader()(x).shape == (2, 37, 48)
    assert r.tracker()(torch.randn(2, 18, 192)).shape == (2, 2, 192)
