"""Independent PhysInk holdout with varied timing and paired visibility masks.

From the project root run `python -B -m physics.robustness_holdout` with
RESULTS_DIR set to an experiment output directory. Each trajectory has a
single rich rendering. Use visible for natural occlusions and tracked for
the same rendering with additional contiguous tracking losses. Apply the
chosen mask *before* interpolation or feature extraction. The latent state,
durations, glyph ID and pen length are evaluation metadata only.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import numpy as np

from physics.sim_test_oom_a import _project_oom_camera, _synth_oom_audio
from physics.sim_train_a import extract_ir_invariant_audio_features
from physics.stroke_generator import OOM_SHARP_GLYPHS, build_tip_trajectory

SEED = 381507
N_PER_SNR = 300
SNRS_DB = (20.0, 10.0, 0.0)
T = 64
FPS = 60.0
BARRIER_MM = 85.0
# Disjoint from the 4–6 frame endpoints and 6–9 frame lift of the pilot.
EDGE_LENGTHS = (2, 3, *range(7, 16))
GAP_LENGTHS = (5, *range(10, 17))
BURST_PROB = 0.45


def _trajectory(glyph: str, rng: np.random.Generator) -> tuple[np.ndarray, tuple[int, int, int]]:
    """Resample each in-contact stroke, then join with positive-height lifts."""
    xy0, _, force0, mask0 = build_tip_trajectory(glyph, T, rng, oom_sharp=True)
    spans = np.flatnonzero(np.diff(np.r_[0, mask0, 0])).reshape(-1, 2)
    lead, tail = map(int, rng.choice(EDGE_LENGTHS, size=2))
    gap = int(rng.choice(GAP_LENGTHS)) if len(spans) == 2 else 0
    budget = T - lead - tail - gap
    if len(spans) == 1:
        sizes = [budget]
    elif len(spans) == 2:
        # Preserve the approximate stroke-length ratio but vary the split time.
        share = (spans[0, 1] - spans[0, 0]) / mask0.sum() + rng.uniform(-0.12, 0.12)
        first = int(np.clip(round(budget * share), 8, budget - 8))
        sizes = [first, budget - first]
    else:
        raise ValueError("Expected one or two contact strokes for a held-out glyph")

    state = np.zeros((T, 6), dtype=np.float64)
    xy, z, force = state[:, :2], state[:, 2], state[:, 3]
    cursor = lead
    for i, ((start, stop), size) in enumerate(zip(spans, sizes)):
        shape = xy0[start:stop].astype(np.float64)
        arc = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(shape, axis=0), axis=1))]
        grid = np.linspace(0, arc[-1], size)
        target = slice(cursor, cursor + size)
        for axis in range(2):
            xy[target, axis] = np.interp(grid, arc, shape[:, axis])
        force[target] = np.interp(grid, arc, force0[start:stop])
        cursor += size
        if i == 0 and gap:
            # Endpoints belong to the adjacent contact strokes. Exclude them
            # from the lift so no airborne frame has zero clearance.
            u = np.arange(1, gap + 1) / (gap + 1)
            transfer = (u**2 * (3 - 2 * u))[:, None]
            end = xy0[spans[1, 0]]
            xy[cursor:cursor + gap] = shape[-1] + transfer * (end - shape[-1])
            z[cursor:cursor + gap] = rng.uniform(2.8, 6.0) * np.sin(np.pi * u)
            cursor += gap

    for segment, anchor, u, peak in (
        (slice(0, lead), lead, np.arange(lead, 0, -1) / lead, rng.uniform(3.0, 5.5)),
        (slice(-tail, None), -tail-1, np.arange(1, tail + 1) / tail, rng.uniform(2.5, 5.0)),
    ):
        z[segment] = peak * np.sin(np.pi * u / 2)
        xy[segment] = xy[anchor] + u[:, None] * rng.normal(0, 0.35, size=2)

    # Recompute wrist motion from the new horizontal velocity, following the
    # rich simulator's slant and azimuth distributions.
    t = np.linspace(0.0, 1.0, T)
    vx = np.diff(xy[:, 0], prepend=xy[0, 0])
    alpha0 = np.deg2rad(rng.uniform(46, 66))
    pivot = np.deg2rad(rng.uniform(-12, 12)) * np.sin(2 * np.pi * t + rng.uniform(0, 2 * np.pi))
    state[:, 4] = np.clip(alpha0 + pivot + 0.04 * vx, np.deg2rad(36), np.deg2rad(74))
    phi0 = np.deg2rad(rng.uniform(-65, 65))
    state[:, 5] = phi0 + np.deg2rad(rng.uniform(-15, 15)) * np.cos(1.5 * np.pi * t + rng.uniform(0, np.pi))
    return state.astype(np.float32), (lead, gap, tail)


def _keypoints(z: np.ndarray, lengths: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Physical cap and rim positions in mm with validity flags, cap first."""
    tip = z[..., :3]
    alpha, phi = z[..., 4], z[..., 5]
    axis = np.stack((np.cos(alpha) * np.cos(phi), np.cos(alpha) * np.sin(phi), np.sin(alpha)), -1)
    if np.any(axis[..., 2] <= 0):
        raise ValueError("Expected a pen pointing upwards from the tip")
    cap = tip + lengths[:, None, None] * axis
    reach = (BARRIER_MM - tip[..., 2]) / axis[..., 2]
    # In invisible frames use the nearest physical endpoint for the camera's
    # rolling-shutter difference, then suppress that observation entirely.
    rim = tip + np.clip(reach, 0, lengths[:, None])[..., None] * axis
    cap_visible = cap[..., 2] >= BARRIER_MM
    rim_visible = (tip[..., 2] <= BARRIER_MM) & (cap[..., 2] > BARRIER_MM)
    return np.stack((cap, rim), axis=2), np.stack((cap_visible, rim_visible), axis=2)


def render(z: np.ndarray, lengths: np.ndarray, seed: int) -> dict[str, np.ndarray]:
    """Project [N,64,6] physical states with [N] pen lengths, without audio.

    obs_vision holds [u_cap,v_cap,u_rim,v_rim]. Naturally invisible pairs are
    zero-filled. tracked is a subset of visible. Neither mask uses force or
    contact labels. Dropout is independent of simulated camera noise.
    """
    z = np.asarray(z, dtype=np.float64)
    lengths = np.asarray(lengths, dtype=np.float64)
    if z.ndim != 3 or z.shape[1:] != (T, 6) or lengths.shape != (len(z),):
        raise ValueError("Expected states [N,64,6] and lengths [N]")
    if not np.isfinite(z).all() or not np.isfinite(lengths).all() or np.any(lengths <= 0):
        raise ValueError("Require finite states and positive finite pen lengths")
    points, visible = _keypoints(z, lengths)
    camera_seed, burst_seed = np.random.SeedSequence(seed).spawn(2)
    camera = np.random.default_rng(camera_seed)
    bursts = np.random.default_rng(burst_seed)
    detected = np.empty((*visible.shape, 2), dtype=np.float32)
    tracked = visible.copy()
    for i, pair in enumerate(points):
        k1 = camera.uniform(-0.14, -0.04)
        rs_ms = camera.uniform(6, 11)
        for j, jitter in enumerate(((0.0045, 0.0032), (0.0038, 0.0030))):
            uv = _project_oom_camera(pair[:, j], k1, rs_ms, FPS)
            detected[i, :, j] = uv + camera.normal(0, jitter, size=(T, 2))
        if bursts.random() < BURST_PROB:
            width = int(bursts.integers(5, 15))
            start = int(bursts.integers(0, T - width + 1))
            target = int(bursts.integers(3))
            tracked[i, start:start + width, target if target < 2 else slice(None)] = False
    detected[~visible] = 0
    return {"obs_vision": detected.reshape(len(z), T, 4), "visible": visible, "tracked": tracked}


def generate(n_per_snr: int = N_PER_SNR, seed: int = SEED) -> dict[str, np.ndarray]:
    """Generate independent trajectories at each noise level."""
    if n_per_snr < 1:
        raise ValueError("n_per_snr must be positive")
    # Separate trajectories, audio and camera RNG streams. Keep render directly
    # reproducible from the saved states, lengths and public seed.
    pose = np.random.default_rng([seed, 1])
    sound = np.random.default_rng([seed, 2])
    snr = np.repeat(np.array(SNRS_DB, dtype=np.float32), n_per_snr)
    n = len(snr)
    ids = pose.integers(len(OOM_SHARP_GLYPHS), size=n, dtype=np.int32)
    lengths = pose.uniform(130, 160, size=n).astype(np.float32)
    state = np.empty((n, T, 6), dtype=np.float32)
    timings = np.empty((n, 3), dtype=np.int32)
    audio = np.empty((n, T, 4), dtype=np.float32)
    for i, index in enumerate(ids):
        state[i], timings[i] = _trajectory(OOM_SHARP_GLYPHS[index], pose)
        z = state[i]
        wav = _synth_oom_audio(z[:, :2], z[:, 2], z[:, 3], FPS, float(snr[i]), sound)
        audio[i] = extract_ir_invariant_audio_features(wav, 16000, T)
    return {
        **render(state, lengths, seed),
        "obs_audio": audio,
        "z_true": state,
        "contact_mask": (state[..., 2] == 0).astype(np.uint8),
        "glyph_id": ids + 100,
        "snr_db": snr,
        "pen_length_mm": lengths,
        "lead_gap_tail": timings,
    }


def main() -> None:
    out = Path(os.environ["RESULTS_DIR"])
    out.mkdir(parents=True, exist_ok=True)
    ds = generate()
    if not all(np.isfinite(a).all() for a in ds.values()):
        raise ValueError("Nonfinite holdout data")
    path = out / "stress.npz"
    np.savez_compressed(path, **ds)
    visible, tracked = ds["visible"], ds["tracked"]
    report = {
        "seed": SEED, "n_per_snr": N_PER_SNR, "snrs_db": SNRS_DB,
        "barrier_mm": BARRIER_MM, "fps": FPS, "edge_lengths": EDGE_LENGTHS,
        "multi_stroke_gap_lengths": GAP_LENGTHS, "burst_probability": BURST_PROB,
        "contact_fraction": float(ds["contact_mask"].mean()),
        "keypoint_order": ["cap", "rim"],
        "visible_fraction": visible.mean((0, 1)).tolist(),
        "tracked_fraction": tracked.mean((0, 1)).tolist(),
        "clips_with_extra_loss": int((visible & ~tracked).any((1, 2)).sum()),
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }
    (out / "stress.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
