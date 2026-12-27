"""Re-render aligned acoustic features for retimed training and paired stress clips.

Run python -B -m physics.robustness_sound inside a CPU Slurm allocation.
The training simulator already adds noise. The second training view adds a
separate white-noise term relative to that returned waveform. Its SNR is not
the final signal-to-total-noise ratio. No stress data enter train synthesis.
"""

from __future__ import annotations

import hashlib
import json
import multiprocessing
import os
from concurrent.futures import ProcessPoolExecutor
from itertools import repeat

import numpy as np

from eval.review_io import MANIFEST, load_v0, output, sibling, write_json
from physics.sim_test_oom_a import _synth_oom_audio
from physics.sim_train_a import _synth_train_audio, extract_ir_invariant_audio_features

RETIME_SEEDS = (101201, 101202)
SNRS_DB = (20., 10., 0.)
TRAIN_SEED = 106501
WHITE_SEED = 106502
STRESS_SEED = 106503
FPS, SR, FRAMES = 60., 16000, 64


def _white_noise(wav, snr_db, rng):
    """Scale the realized white-noise power against the input clip power."""
    wave = np.asarray(wav, dtype=np.float64)
    noise = rng.standard_normal(wave.shape)
    scale = np.sqrt(np.mean(wave**2) / np.mean(noise**2)) * 10.**(-snr_db / 20.)
    return (wave + scale * noise).astype(np.float32)


def train_clip(view, index, state):
    """One training waveform, with a deterministic RNG stream per view and clip."""
    rng = np.random.default_rng([TRAIN_SEED, view, index])
    wav, _ = _synth_train_audio(state[:, :2], state[:, 2], state[:, 3], FPS, rng, SR)
    if view == 1:
        aug = np.random.default_rng([WHITE_SEED, index])
        wav = _white_noise(wav, aug.uniform(0., 20.), aug)
    return extract_ir_invariant_audio_features(wav, SR, FRAMES)


def stress_clip(index, state):
    """Reuse the acoustic draw, including the colored noise, across all levels."""
    features = []
    for db in SNRS_DB:
        rng = np.random.default_rng([STRESS_SEED, index])
        wav = _synth_oom_audio(state[:, :2], state[:, 2], state[:, 3], FPS, db, rng, SR)
        features.append(extract_ir_invariant_audio_features(wav, SR, FRAMES))
    return np.stack(features)


def _stress_input(folder):
    path = folder / "stress.npz"
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != json.loads((folder / "stress.json").read_text())["sha256"]:
        raise ValueError("Stress data hash mismatch")
    with np.load(path, allow_pickle=False) as data:
        state = data["z_true"]
    if state.shape != (900, FRAMES, 6) or not np.isfinite(state).all():
        raise ValueError("Expected 900 complete stress trajectories")
    return state, digest


def main():
    from models.robustness_train import retime

    train = load_v0("physink", "train")
    stress, stress_digest = _stress_input(sibling("loop-003_stress"))
    z, c = train["z_true"], train["contact_mask"]
    if z.shape != (8000, FRAMES, 6) or c.shape != z.shape[:2]:
        raise ValueError("Unexpected PhysInk train shapes")
    workers = max(1, min(3, int(os.environ.get("SLURM_CPUS_PER_TASK", 1))))
    # Spawn after validation. Avoid inheriting threaded math runtimes and RNGs.
    for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
        os.environ[key] = "1"
    train_audio = np.empty((len(RETIME_SEEDS), len(z), FRAMES, 4), dtype=np.float32)
    with ProcessPoolExecutor(max_workers=workers, mp_context=multiprocessing.get_context("spawn")) as pool:
        for view, seed in enumerate(RETIME_SEEDS):
            states, labels = retime(z, c, seed)
            if not np.array_equal(states[..., 2] < .08, labels.astype(bool)):
                raise ValueError("Retimed heights and contact labels disagree")
            clips = pool.map(train_clip, repeat(view), range(len(z)), states, chunksize=32)
            train_audio[view] = np.stack(list(clips))
            print(f"Rendered training view {view} with retime seed {seed}", flush=True)
        clips = pool.map(stress_clip, range(len(stress)), stress, chunksize=16)
        stress_audio = np.stack(list(clips), axis=1)
    if stress_audio.shape != (3, 900, FRAMES, 4) or stress_audio.dtype != np.float32:
        raise ValueError("Unexpected stress feature layout")
    if not np.isfinite(train_audio).all() or not np.isfinite(stress_audio).all():
        raise ValueError("Nonfinite acoustic features")
    if (np.diff(stress_audio, axis=0) == 0).all(axis=(2, 3)).any():
        raise ValueError("Identical stress features across SNR levels")

    dest = output()
    dest.mkdir(parents=True, exist_ok=True)
    path = dest / "sound.npz"
    tmp = dest / "sound.tmp.npz"
    np.savez_compressed(tmp, train_audio=train_audio, stress_audio=stress_audio)
    tmp.replace(path)
    metadata = {
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "train_sha256": MANIFEST["files"]["datasets/physink_v0/train.npz"]["sha256"],
        "stress_sha256": stress_digest,
        "train_audio_shape": list(train_audio.shape),
        "stress_audio_shape": list(stress_audio.shape),
        "dtype": "float32", "fps": FPS, "sample_rate_hz": SR, "workers": workers,
        "retime_seeds": list(RETIME_SEEDS), "snrs_db": list(SNRS_DB),
        "train_seed": TRAIN_SEED, "white_seed": WHITE_SEED, "stress_seed": STRESS_SEED,
        "streams": "NumPy default_rng([train_seed, view, row]) or [white_seed or stress_seed, row], zero-based",
        "features": "physics.sim_train_a.extract_ir_invariant_audio_features",
        "train_source": "PhysInk v0 train in original order, models.robustness_train.retime per view",
        "train_synthesis": "One _synth_train_audio draw per clip and view with native 12–25 dB noise",
        "augmentation": "View 1 only adds white noise at U(0,20) dB relative to returned waveform power",
        "stress_source": "loop-003_stress/stress.npz z_true in original order, all 900 cases per level",
        "stress_synthesis": "Reset _synth_oom_audio RNG for each SNR on the same row. Only noise amplitude "
                            "varies before the simulator's final peak normalization.",
        "independent_stress_cases": len(stress),
    }
    write_json(dest / "sound.json", metadata)
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()
