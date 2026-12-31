"""Geometry controls for the sensor-only paper-line projection."""

import numpy as np

from models.review_geometry import project_to_paper_line
from physics.sim_train_a import CAM_POS_MM, project_pinhole_np, rod_keypoints_3d_np


def test_projection_preserves_contact_trajectory():
    t = np.linspace(0, 2 * np.pi, 64)
    xy = np.stack([10 * np.cos(t), 8 * np.sin(t)], axis=-1)
    top, rim = rod_keypoints_3d_np(
        xy, np.zeros_like(t), np.deg2rad(55 + 5 * np.sin(t)), 0.4 * np.cos(t), 140, 85
    )
    vis = np.concatenate([project_pinhole_np(top), project_pinhole_np(rim)], axis=-1)
    out = project_to_paper_line(vis[None].astype(np.float32), xy[None].astype(np.float32))
    assert out.dtype == np.float32 and out.shape == (1, 64, 2)
    np.testing.assert_allclose(out[0], xy, atol=1e-3)


def test_projection_preserves_along_line_component():
    # Two rays intersect the paper on the line through (5, -3) along (3, 4).
    # The initial point differs from (5, -3) only by the normal (4, -3).
    endpoints = np.array([[5.0, -3.0, 0.0], [35.0, 37.0, 0.0]])
    uv = project_pinhole_np(endpoints)
    vis = np.stack([uv.ravel(), uv[::-1].ravel()]).astype(np.float32)[:, None]
    xy = np.tile(np.array([9.0, -6.0], dtype=np.float32), (2, 1, 1))
    out = project_to_paper_line(vis, xy)
    np.testing.assert_allclose(out, np.tile([5.0, -3.0], (2, 1, 1)), atol=1e-3)
    np.testing.assert_allclose(project_to_paper_line(vis, out), out, atol=1e-5)


def test_degenerate_observations_retain_prior():
    # Rays at the camera height span a plane parallel to the paper.
    horizontal = project_pinhole_np(
        np.array([[0.0, 0.0, CAM_POS_MM[2]], [20.0, 0.0, CAM_POS_MM[2]]])
    )
    vis = np.array([
        [0, 0, 0, 0],
        [0, 0, 1e-6, 1e-6],
        [np.nan, 0, 0, 1],
        horizontal.ravel(),
    ], dtype=np.float32)[None]
    xy = np.arange(8, dtype=np.float32).reshape(1, 4, 2)
    with np.errstate(all="raise"):
        np.testing.assert_array_equal(project_to_paper_line(vis, xy), xy)
