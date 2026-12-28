"""Synthetic projection checks independent of the kit and its datasets."""

import unittest

import numpy as np

from physics.rehearsal_geometry import solve


def fixture(tilt=50):
    C = np.array([-290., 290., 287.])
    forward = [0, 0, 130] - C
    forward /= np.linalg.norm(forward)
    right = np.cross(forward, [0., 0., 1.])
    right /= np.linalg.norm(right)
    R = np.stack([right, np.cross(forward, right), forward])
    K = np.array([[2550., 0., 540.], [0., 2550., 960.], [0., 0., 1.]])
    marks = np.array([74., 104., 127.])
    angle = np.deg2rad(tilt)
    d = [np.cos(angle) * .6, -np.cos(angle) * .8, np.sin(angle)]
    path = np.column_stack([np.linspace(-25., 25., 101), np.full(101, 14.), np.zeros(101)])
    cam = (path[:, None] + marks[:, None] * d - C) @ R.T
    norm = cam[..., :2] / cam[..., 2:]
    r2 = np.square(norm).sum(2, keepdims=True)
    uv = 2550 * norm * (1 - .03 * r2 + .01 * r2**2) + [540., 960.]
    return path[:, :2], uv, np.ones(uv.shape[:2], bool), (R, -R @ C, K, marks)


class TestRehearsalGeometry(unittest.TestCase):
    def test_disambiguates_both_sides_of_the_mirror(self):
        for tilt in (36, 74):
            xy, uv, seen, cal = fixture(tilt)
            np.testing.assert_allclose(solve(uv, seen, *cal), xy, atol=1e-5)

    def test_missing_and_inconsistent_marks_are_interpolated(self):
        xy, uv, seen, cal = fixture()
        seen[20:30, 2] = False
        uv[~seen] = 0
        uv[55, 1] += [100, -100]
        np.testing.assert_allclose(solve(uv, seen, *cal), xy, atol=1e-5)
        seen[:] = False
        np.testing.assert_array_equal(solve(uv, seen, *cal), np.zeros_like(xy))

    def test_motion_continuity_with_noisy_marks(self):
        xy, uv, seen, cal = fixture(40)
        noisy = uv + np.random.default_rng(413).normal(size=uv.shape)
        est = solve(noisy, seen, *cal)
        self.assertLess(np.median(np.linalg.norm(est - xy, axis=1)), 2.)
        self.assertTrue(np.isfinite(est).all())
