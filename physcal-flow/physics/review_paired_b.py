"""Generate a fresh paired DiceChaos holdout with a controlled MuJoCo spin correction.

Run from the project root in a CPU Slurm allocation, setting RESULTS_DIR to a
new experiment directory and limiting BLAS threads to one per worker.

    python -B -m physics.review_paired_b

The legacy file intentionally reproduces v0's angular-velocity interpretation.
Every file retains the original *intended* world state as z_true. Only the S2
solver input is transformed. The legacy file is a diagnostic counterfactual.
"""

from __future__ import annotations

import hashlib
import json
import os
from concurrent.futures import ProcessPoolExecutor
from itertools import combinations
from pathlib import Path

import mujoco
import numpy as np

from physics.build_datasets_v0 import _make_noisy_dice_obs
from physics.probe_lyapunov_b import sample_stratified_dice_states
from physics.so3_utils import mat_to_quat_wxyz_np, rot6d_to_mat_np
from physics.solver_event_fp64_b import rollout_event_fp64_batch
from physics.solver_mujoco_fp64_b import _DIE_XML, rollout_mujoco_fp64_batch

STATE_SEED = 20270143
NOISE_SEED = 20270144
N_PER_STRATUM = 500
K_MAX = 8
ANGLE_NOISE_DEG = 2.0


def corrected_mujoco_states(world: np.ndarray) -> tuple[np.ndarray, dict]:
    """Convert world spin to body coordinates and verify it before any impacts."""
    model = mujoco.MjModel.from_xml_string(_DIE_XML)
    data = mujoco.MjData(model)
    die_id = model.body("die").id
    corrected = world.astype(np.float64, copy=True)
    rotations = rot6d_to_mat_np(corrected[:, :6])
    corrected[:, 10:13] = np.einsum("nji,nj->ni", rotations, world[:, 10:13])
    velocity = np.empty(6, dtype=np.float64)
    diagnostics = {}
    for label, states in (("legacy", world), ("s2", corrected)):
        errors = []
        for rotation, row, target in zip(rotations, states, world):
            mujoco.mj_resetData(model, data)
            data.qpos[:3] = [0.0, 0.0, row[6]]
            data.qpos[3:7] = mat_to_quat_wxyz_np(rotation)
            data.qvel[:6] = row[7:13]
            mujoco.mj_forward(model, data)
            # World-frame angular velocity is the first half of the return buffer.
            mujoco.mj_objectVelocity(model, data, mujoco.mjtObj.mjOBJ_BODY, die_id, velocity, 0)
            if not np.allclose(velocity[3:], target[7:10], rtol=0, atol=1e-9):
                raise RuntimeError("Unexpected change in linear release velocity")
            errors.append(np.linalg.norm(velocity[:3] - target[10:13]))
        diagnostics[label] = {
            "mean_world_spin_error_rad_s": float(np.mean(errors)),
            "max_world_spin_error_rad_s": float(np.max(errors)),
        }
    if not diagnostics["s2"]["max_world_spin_error_rad_s"] < 1e-9:
        raise RuntimeError("MuJoCo angular-velocity frame check failed")
    return corrected, diagnostics


def generate() -> None:
    out = Path(os.environ["RESULTS_DIR"])
    out.mkdir(parents=True, exist_ok=True)
    workers = min(4, max(1, int(os.environ.get("SLURM_CPUS_PER_TASK", 1))))
    world, strata = sample_stratified_dice_states(N_PER_STRATUM, seed=STATE_SEED)
    corrected, velocities = corrected_mujoco_states(world)
    print("Pre-impact mj_objectVelocity checks", velocities, flush=True)
    summary = {
        "state_seed": STATE_SEED,
        "noise_seed": NOISE_SEED,
        "n_per_stratum": N_PER_STRATUM,
        "angle_noise_deg": ANGLE_NOISE_DEG,
        "k_max": K_MAX,
        "mujoco_version": mujoco.__version__,
        "pre_impact": velocities,
        "files": {},
        "by_release": {},
    }
    faces, counts = {}, {}
    release = None
    with ProcessPoolExecutor(max_workers=workers) as pool:
        for name, solver, states in (
            ("legacy", rollout_mujoco_fp64_batch, world),
            ("s2", rollout_mujoco_fp64_batch, corrected),
            ("s3", rollout_event_fp64_batch, world),
        ):
            pieces = np.array_split(states, workers)
            results = list(pool.map(solver, pieces, [K_MAX] * workers))
            impacts, faces[name], counts[name] = (
                np.concatenate(parts, axis=0) for parts in zip(*results)
            )
            # v0 draws jitter on fixed-size arrays before applying the validity
            # mask. Reusing this seed couples noise by release and impact slot.
            noisy, obs = _make_noisy_dice_obs(world, impacts, ANGLE_NOISE_DEG, NOISE_SEED)
            if release is not None and not np.array_equal(release, obs):
                raise RuntimeError("Release observations differ across solvers")
            release = obs
            path = out / f"paired_{name}.npz"
            np.savez_compressed(
                path,
                z_true=world,
                obs_impacts=noisy,
                obs_release=obs,
                face_true=faces[name],
                bounce_count=counts[name],
                bounce_regime=strata,
            )
            summary["files"][path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
            print(f"Saved {path}", flush=True)

    for i, label in enumerate(("low", "mid", "high", "overall")):
        mask = strata == i if i < 3 else np.ones(len(strata), dtype=bool)
        n = int(mask.sum())
        row = {
            "n": n,
            "mean_detected_impacts": {s: float(v[mask].mean()) for s, v in counts.items()},
            "face_pairs": {},
        }
        for a, b in combinations(faces, 2):
            flips = int(np.count_nonzero(faces[a][mask] != faces[b][mask]))
            row["face_pairs"][f"{a}_vs_{b}"] = {
                "flips": flips,
                "flip_rate": flips / n,
                "agreement": (n - flips) / n,
            }
        summary["by_release"][label] = row

    (out / "paired_diagnostics.json").write_text(
        json.dumps(summary, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    print(json.dumps(summary["by_release"], indent=2), flush=True)


if __name__ == "__main__":
    generate()

