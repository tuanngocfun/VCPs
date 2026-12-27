"""Checks for alignment, noise levels and reproducible acoustic features."""

import numpy as np
import pytest

from physics import robustness_sound as sound


def _state():
    z = np.zeros((64, 6), dtype=np.float32)
    z[:, 0] = np.linspace(-9., 11., 64)
    z[:, 2] = 2.
    z[8:52, 2] = 0.
    z[8:52, 3] = 1.
    return z


def test_added_noise_uses_returned_waveform_power():
    wav = np.linspace(-.7, .9, 8192, dtype=np.float32)
    noisy = sound._white_noise(wav, 8.5, np.random.default_rng(72))
    ratio = np.mean(wav**2) / np.mean((noisy - wav)**2)
    assert 10 * np.log10(ratio) == pytest.approx(8.5, abs=1e-5)


def test_first_view_unchanged_and_second_view_reproducible():
    z = _state()
    for view in range(2):
        rng = np.random.default_rng([sound.TRAIN_SEED, view, 19])
        wav, _ = sound._synth_train_audio(z[:, :2], z[:, 2], z[:, 3], 60., rng, 16000)
        original = sound.extract_ir_invariant_audio_features(wav, 16000, 64)
        features = sound.train_clip(view, 19, z)
        assert features.shape == (64, 4) and features.dtype == np.float32
        assert np.array_equal(original, features) == (view == 0)
        np.testing.assert_array_equal(features, sound.train_clip(view, 19, z))
        assert not np.array_equal(features, sound.train_clip(view, 20, z))


def test_paired_stress_rng_and_snr_order(monkeypatch):
    draws = []
    synth = sound._synth_oom_audio

    def record(xy, z, force, fps, db, rng, sr):
        draws.append((db, rng.bit_generator.state))
        return synth(xy, z, force, fps, db, rng, sr)

    monkeypatch.setattr(sound, "_synth_oom_audio", record)
    features = sound.stress_clip(4, _state())
    assert features.shape == (3, 64, 4) and np.isfinite(features).all()
    assert [db for db, _ in draws] == [20., 10., 0.]
    assert draws[0][1] == draws[1][1] == draws[2][1]
    assert (np.diff(features, axis=0) != 0).any(axis=(1, 2)).all()
    sound.stress_clip(5, _state())
    assert draws[0][1] != draws[3][1]


def test_hash_checked_before_stress_decode(tmp_path):
    (tmp_path / "stress.npz").write_bytes(b"unexpected")
    (tmp_path / "stress.json").write_text('{"sha256": "different"}')
    with pytest.raises(ValueError, match="hash mismatch"):
        sound._stress_input(tmp_path)
