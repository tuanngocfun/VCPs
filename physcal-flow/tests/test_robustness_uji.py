"""UJI stroke parser and synthetic replay checks without network access."""

import numpy as np
import pytest

from physics.robustness_uji import BOX_MM, parse_writer, records, replay


SAMPLE = """
.HIERARCHY CHARACTER
.COMMENT Lines ".DT 100" are artificial
.SEGMENT CHARACTER 0-1 ? "i"
.COMMENT Class [I]
.PEN_DOWN
10 30
10 30
10 70
.PEN_UP
.DT 100
.PEN_DOWN
10 10
.PEN_UP
.DT 100
.SEGMENT CHARACTER 2 ? "L"
.PEN_DOWN
20 10
20 30
30 30
.PEN_UP
.DT 100
"""


def test_parse_preserves_stroke_boundaries_case_and_dots():
    rows = list(parse_writer(SAMPLE))
    assert [glyph for glyph, _ in rows] == ["i", "L"]
    first, second = rows[0][1]
    np.testing.assert_array_equal(first, [[10, 30], [10, 70]])
    np.testing.assert_array_equal(second, [[10, 10]])
    with pytest.raises(ValueError):
        list(parse_writer(SAMPLE.rsplit(".PEN_UP", 1)[0]))


def test_resample_inverts_screen_y_and_preserves_aspect_ratio():
    _, strokes = next(parse_writer(SAMPLE))
    z = replay(strokes, np.random.default_rng(17))
    ink = z[z[:, 2] == 0]
    np.testing.assert_allclose(ink[:, 0], ink[0, 0])
    assert ink[0, 1] > ink[1, 1]
    assert ink[-1, 1] > ink[0, 1]
    np.testing.assert_allclose(np.ptp(ink[:, 1]), BOX_MM, atol=1e-5)
    np.testing.assert_allclose(ink[-1, 1] - ink[0, 1], BOX_MM / 3, atol=1e-5)


@pytest.mark.parametrize("n", [1, 2, 3])
def test_replay_has_exact_number_of_strokes_and_positive_clearance(n):
    strokes = [np.array([[0., 0.], [0., 10.]]) + i for i in range(n)]
    z = replay(strokes, np.random.default_rng(502))
    assert z.shape == (64, 6) and z.dtype == np.float32 and np.isfinite(z).all()
    assert (z[:, 2:4] >= 0).all()
    mask = z[:, 2] == 0
    assert not mask[0] and not mask[-1]
    assert np.count_nonzero(mask[1:] & ~mask[:-1]) == n
    np.testing.assert_array_equal(mask, z[:, 3] > 0)
    np.testing.assert_array_equal(z, replay(strokes, np.random.default_rng(502)))


def test_unverified_archive_is_rejected_before_reading_members(tmp_path):
    path = tmp_path / "uji.zip"
    path.write_bytes(b"unverified")
    with pytest.raises(ValueError, match="hash"):
        list(records(path))
