"""Calibrated page-plane reference for the synthetic three-mark rehearsal."""

import numpy as np


def _radial(x):
    r2 = (x * x).sum(axis=-1, keepdims=True)
    return 1.0 + r2 * (-0.03 + 0.01 * r2)


def _continuous(xy, error, frames):
    """Minimum cost branch sequence, with a soft motion penalty across gaps."""
    # Cost of one pixel of residual per coordinate, or 2 mm motion per frame.
    delta = xy[1:, :, None] - xy[:-1, None, :]
    transition = (delta * delta).sum(-1) / (2 * np.diff(frames)[:, None, None]) ** 2
    # Cap the cost of genuine jumps and uncertain estimates near a double root.
    transition = np.minimum(transition, 36.0)
    cost = error[0]
    previous = np.empty((len(frames) - 1, 2), dtype=int)
    for i, penalty in enumerate(transition):
        total = penalty + cost
        previous[i] = total.argmin(axis=1)
        cost = error[i + 1] + total.min(axis=1)
    best = np.empty(len(frames), dtype=int)
    best[-1] = cost.argmin()
    for i in range(len(previous) - 1, -1, -1):
        best[i] = previous[i, best[i + 1]]
    return xy[np.arange(len(frames)), best]


def solve(uv, visible, R, t, K, marks):
    """Return page XY per frame. Only the calibration and observations enter.

    A ray w with vertical component -1 meets mark m at C + (Cz - m*q)*w,
    where C is the camera centre and q the unknown vertical pen component.
    Fit a line against mark distance m. Its slope is affine in q and has
    unit length, giving two possible poses. Score both using reprojection.
    During lifts this remains a page-plane proxy, with no height estimate.
    """
    uv = np.asarray(uv, dtype=float)
    out = np.zeros((len(uv), 2))
    frames = np.flatnonzero(np.asarray(visible, bool).all(1) & np.isfinite(uv).all((1, 2)))
    if not len(frames):
        return out
    R, K, m = (np.asarray(a, dtype=float) for a in (R, K, marks))
    C = -R.T @ np.asarray(t, dtype=float).reshape(3)
    f, center = K.diagonal()[:2], K[:2, 2]
    distorted = (uv[frames] - center) / f
    norm = distorted
    for _ in range(5):
        norm = distorted / _radial(norm)
    rays = norm @ R[:2] + R[2]
    down = (rays[:, :, 2] < -1e-6).all(1)
    frames, rays = frames[down], rays[down]
    if not len(frames):
        return out
    w = rays / -rays[..., 2:]
    weights = (m - m.mean()) / np.sum((m - m.mean()) ** 2)
    a = C[2] * (weights @ w)
    b = -(m * weights @ w)
    # ||a + q*b||^2 = 1. If noise makes the two roots complex, take
    # the closest approach and normalize the direction before projecting.
    bb = (b * b).sum(1)
    mid = -(a * b).sum(1) / bb
    gap = np.sqrt(np.maximum(0.0, mid * mid + (1 - (a * a).sum(1)) / bb))
    q = mid[:, None] + gap[:, None] * [-1, 1]
    direction = a[:, None] + q[..., None] * b[:, None]
    direction /= np.maximum(np.linalg.norm(direction, axis=-1, keepdims=True), 1e-12)
    mean_ray = w.mean(1)[:, None]
    mean_m_ray = (m @ w)[:, None] / len(m)
    tip = C + C[2] * mean_ray - direction[..., 2:] * mean_m_ray - m.mean() * direction
    tip[..., 2] = 0.0
    xyz = tip[:, :, None] + m[:, None] * direction[:, :, None]
    cam = (xyz - C) @ R.T
    unit = cam[..., :2] / np.maximum(cam[..., 2:], 1e-9)
    residual = unit * _radial(unit) * f + center - uv[frames, None]
    error = (residual * residual).sum(axis=(2, 3))
    valid = (direction[..., 2] > 0) & (cam[..., 2] > 0).all(2) & (error <= 6 * 3**2)
    error[~valid] = np.inf
    keep = valid.any(axis=1)
    frames = frames[keep]
    if len(frames):
        xy = _continuous(tip[keep, :, :2], error[keep], frames)
        for k in range(2):
            out[:, k] = np.interp(np.arange(len(uv)), frames, xy[:, k])
    return out
