"""A vision-only geometric control under the training pinhole camera."""

from __future__ import annotations

import numpy as np

from physics.sim_train_a import CAM_FOCAL_PX, CAM_POS_MM, CAM_SCALE, camera_basis


def project_to_paper_line(vis: np.ndarray, xy: np.ndarray) -> np.ndarray:
    """Project each XY estimate onto the observed pen line on the z=0 plane.

    Inputs are normalized cap and rim coordinates [N, T, 4] and an initial
    estimate in mm [N, T, 2]. The along-line coordinate comes entirely from
    the initial estimate. This assumes contact on every frame, including lifts.
    """
    vis = np.asarray(vis, dtype=np.float64)
    xy = np.asarray(xy, dtype=np.float64)
    if vis.ndim != 3 or vis.shape[-1] != 4 or xy.shape != (*vis.shape[:2], 2):
        raise ValueError("Expected vis [N,T,4] and xy [N,T,2]")
    if not np.isfinite(xy).all():
        raise ValueError("The initial XY estimate must be finite")

    valid = np.isfinite(vis).all(axis=-1)
    pixels = np.where(valid[..., None], vis, 0.0) / CAM_SCALE
    cap, rim = pixels[..., :2], pixels[..., 2:]
    right, up, forward = camera_basis()

    def rays(uv: np.ndarray) -> np.ndarray:
        uv = uv / CAM_FOCAL_PX
        return forward + uv[..., :1] * right + uv[..., 1:] * up

    # Both rays lie in a plane through the camera C. Its intersection with
    # the paper has equation n_xy dot XY = n dot C.
    n = np.cross(rays(cap), rays(rim))
    n_xy = n[..., :2]
    norm_sq = np.sum(n_xy**2, axis=-1)
    # Preserve the prior for subpixel separation or near-parallel planes.
    valid &= np.sum((cap - rim) ** 2, axis=-1) >= 1.0
    valid &= norm_sq > 1e-8 * np.sum(n**2, axis=-1)
    residual = n @ CAM_POS_MM - np.sum(n_xy * xy, axis=-1)
    step = np.divide(residual, norm_sq, out=np.zeros_like(residual), where=valid)
    return (xy + step[..., None] * n_xy).astype(np.float32)
