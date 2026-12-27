import numpy as np
import pytest
import torch

from models.robustness_audio import network, select
from models.robustness_train import interpolate, interrupted, retime


def test_retime_preserves_stroke_topology_and_contact_physics():
    c = np.zeros((200, 64), dtype=np.uint8)
    c[:, 5:-5] = 1
    c[100:, 25:32] = 0
    z = np.zeros((len(c), 64, 6), np.float32)
    z[..., 0] = np.arange(64)
    z[..., 2] = 1-c
    z[..., 3] = c
    state, mask = retime(z, c, 123)
    assert np.array_equal(mask, state[..., 3])
    assert np.array_equal(1-mask, state[..., 2])
    assert np.all(np.diff(state[..., 0], axis=1) > 0)
    assert np.array_equal(np.count_nonzero(np.diff(mask), axis=1),
                          np.count_nonzero(np.diff(c), axis=1))
    assert np.unique(mask.argmax(1)).size > 6
    assert np.array_equal(state, retime(z, c, 123)[0])


def test_masked_values_cannot_leak_into_interpolation():
    v = np.arange(2*64*4, dtype=np.float32).reshape(2, 64, 4)
    valid = np.ones((2, 64, 2), bool)
    valid[0, 12:28, 1] = False
    valid[0, :7, 0] = False
    valid[1, :, 0] = False
    invalid = ~np.repeat(valid, 2, axis=2)
    fallback = np.arange(4, dtype=np.float32)
    first = interpolate(v, valid, fallback)
    v[invalid] = np.nan
    second = interpolate(v, valid, fallback)
    np.testing.assert_array_equal(first, second)
    np.testing.assert_array_equal(first[1, :, :2], np.tile(fallback[:2], (64, 1)))
    assert (first[0, :7, :2] == first[0, 7, :2]).all()
    assert (first[0, 12:28, 2] == np.arange(12, 28)*4+2).all()
    with pytest.raises(ValueError):
        interpolate(v, valid[:, :, 0], fallback)


def test_simulated_gaps_reproducible():
    v = np.random.default_rng(10).normal(size=(64, 64, 4)).astype(np.float32)
    out = interrupted(v, np.zeros(4), 5)
    np.testing.assert_array_equal(out, interrupted(v, np.zeros(4), 5))
    changed = (out != v).any(axis=(1, 2))
    assert 0 < changed.sum() < len(v)


def test_acoustic_modalities_and_capacity():
    x = torch.ones(2, 64, 20)
    assert not select(x, "video")[..., 16:].any()
    assert not select(x, "audio")[..., :16].any()
    assert not select(x, "energy")[..., 17:].any()
    assert select(x, "energy")[..., 16].all()
    assert torch.equal(x, select(x, "av"))
    assert torch.equal(x, select(x, "drop"))
    assert x.all()
    assert sum(p.numel() for p in network().parameters()) == 16291
