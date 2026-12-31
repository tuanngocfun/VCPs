"""CPU comparison of v0 DiceChaos release estimates, independent of face prediction.

Only the reference bank uses training targets. Test targets enter scoring alone.
The two empirical conditional distributions use the same sampled training rows.
Both assume that neighborhoods transfer across solvers, including padded impact
slots. The residual variant additionally assumes local measurement errors transfer.
These are descriptive scores for supplied draws, with no calibration guarantee.
"""

from __future__ import annotations

import numpy as np
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

from eval.metrics import continuous_energy_score_np
from physics.so3_utils import geodesic_angle_rad_np, mat_to_rot6d_np, rot6d_to_mat_np


def _copy_release(cues: np.ndarray) -> np.ndarray:
    # obs_release = [rot6d, height, vz, speed]. Speed alone gives no xy direction.
    point = np.zeros((len(cues), 13), dtype=np.float64)
    point[:, :7] = cues[:, :7]
    point[:, 9] = cues[:, 7]
    return point


def _features(ds: dict[str, np.ndarray]) -> np.ndarray:
    cues = ds["obs_release"]
    return np.column_stack((cues, ds["obs_impacts"].reshape(len(cues), -1)))


def _rotation_mean(draws: np.ndarray) -> np.ndarray:
    """Map each sample to SO(3), then project the mean matrix onto SO(3)."""
    rotations = rot6d_to_mat_np(draws[..., :6])
    if np.any(np.linalg.det(rotations) < 0.99999):
        raise ValueError("Degenerate rotation in posterior draws")
    u, _, vt = np.linalg.svd(rotations.mean(axis=1))
    # Correct reflections along the smallest singular direction.
    u[:, :, -1] *= np.sign(np.linalg.det(u @ vt))[:, None]
    return u @ vt


def _energy(draws: np.ndarray, truth: np.ndarray) -> float:
    # Bound workspace for O(M^2) pair distances. A single draw is a point mass.
    score = 0.0
    for start in range(0, len(truth), 128):
        y = truth[start:start + 128]
        score += len(y) * continuous_energy_score_np(draws[start:start + 128], y)
    return score / len(truth)


def _metrics(draws: np.ndarray, truth: np.ndarray, scale: np.ndarray) -> dict[str, float]:
    error = draws.mean(axis=1) - truth
    angles = geodesic_angle_rad_np(_rotation_mean(draws), rot6d_to_mat_np(truth[:, :6]))

    def rmse(cols: slice) -> float:
        return float(np.sqrt(np.mean(np.sum(error[:, cols] ** 2, axis=1))))

    return {
        "rotation_mae_deg": float(np.mean(np.rad2deg(angles))),
        "height_rmse_mm": 1000 * rmse(slice(6, 7)),
        "velocity_rmse_m_s": rmse(slice(7, 10)),
        "vz_rmse_m_s": rmse(slice(9, 10)),
        "spin_rmse_rad_s": rmse(slice(10, 13)),
        "energy_score_z": _energy(draws, truth),
        "energy_score_z_std": _energy(draws / scale, truth / scale),
    }


def compare_states(
    train: dict[str, np.ndarray],
    test: dict[str, np.ndarray],
    flow_samples: np.ndarray,
    seed: int = 123,
) -> dict[str, dict[str, float]]:
    """Score decoded B0 samples [N, M, 13] and train-only references on one split.

    Each stochastic baseline uses M independent draws with replacement. The
    conditional bank comprises the closest 64 training observations in Euclidean
    distance after training-set standardization of all release and impact cues.
    Copy-release sets horizontal velocity and spin to zero. Copy-residual-kNN
    transfers the neighbors' inverse orientation noise by matrix composition,
    plus additive errors for the other coordinates, without support clipping.

    Rotation error is mean angular distance to the chordal mean, which can be
    unstable for a diffuse distribution. Vector RMSE uses Euclidean distance to
    the draw mean. Energy uses the original 13 coordinates (including the raw
    6D rotation representation), then the same coordinates divided by training
    SD, floored at 1e-4 as in the pilot. Centering cancels in pair differences.
    The first score mixes physical units and is sensitive to spin magnitude.
    """
    z = np.asarray(train["z_true"], dtype=np.float64)
    truth = np.asarray(test["z_true"], dtype=np.float64)
    flow = np.asarray(flow_samples, dtype=np.float64)
    if len(z) < 2 or not len(truth) or z.shape != (len(z), 13) or truth.shape != (len(truth), 13):
        raise ValueError("Expected at least two training states and one test state, each 13D")
    if flow.ndim != 3 or flow.shape[::2] != truth.shape or flow.shape[1] < 2 or not np.isfinite(flow).all():
        raise ValueError("Expected finite flow_samples of shape [N, M, 13] with M >= 2")
    rng = np.random.default_rng(seed)
    shape = flow.shape[:2]
    prior_idx = rng.integers(len(z), size=shape)
    scaler = StandardScaler()
    nn = NearestNeighbors(n_neighbors=min(64, len(z)), algorithm="brute", n_jobs=1)
    nn.fit(scaler.fit_transform(_features(train)))
    bank = nn.kneighbors(scaler.transform(_features(test)), return_distance=False)
    idx = np.take_along_axis(bank, rng.integers(bank.shape[1], size=shape), axis=1)

    train_copy = _copy_release(train["obs_release"])
    point = _copy_release(test["obs_release"])[:, None, :]
    residual = point + (z - train_copy)[idx]
    correction = rot6d_to_mat_np(z[:, :6]) @ rot6d_to_mat_np(train_copy[:, :6]).swapaxes(-1, -2)
    residual[..., :6] = mat_to_rot6d_np(correction[idx] @ rot6d_to_mat_np(point[..., :6]))

    scale = np.maximum(z.std(axis=0, ddof=1), 1e-4)
    return {
        name: _metrics(draws, truth, scale)
        for name, draws in (
            ("B0-FMPE", flow),
            ("Copy-release", point),
            ("Train-prior", z[prior_idx]),
            ("kNN", z[idx]),
            ("Copy-residual-kNN", residual),
        )
    }
