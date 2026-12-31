"""Checks for pen evaluation with hand-computable fixtures and no checkpoints."""

import numpy as np
import pytest

from eval import robustness_eval as evaluation
from eval.robustness_metrics import case_stats, paired_bootstrap


def test_contact_rmse_pools_only_true_contact_frames():
    y = np.array([[0, 1, 0], [1, 1, 1]])
    xy = np.zeros((2, 3, 2))
    xy[0, :, 0] = [100., 6., 100.]
    zeros = np.zeros_like(xy)
    a = case_stats(xy, 1-y, zeros, y)
    b = case_stats(zeros, y, zeros, y)
    score = paired_bootstrap(a, b, repetitions=40)["contact_rmse_mm"]
    assert score["delta"] == 3.  # 36 mm² over four contact frames
    empty = case_stats(xy, y, zeros, np.zeros_like(y))
    unsupported = paired_bootstrap(empty, empty, repetitions=40)["contact_rmse_mm"]
    assert unsupported == dict(delta=None, lo=None, hi=None, valid_repetitions=0)


def test_v0_full_and_impossible_tracker_mask():
    ds = {"obs_vision": np.ones((2, 64, 4))}
    assert evaluation.input_masks(ds)["full"].all()
    ds["visible"] = np.zeros((2, 64, 2), bool)
    ds["tracked"] = np.ones_like(ds["visible"])
    with pytest.raises(ValueError, match="visible"):
        evaluation.input_masks(ds)


def test_paired_views_and_whole_writer_resampling(tmp_path, monkeypatch):
    monkeypatch.setattr(evaluation, "REPETITIONS", 100)
    monkeypatch.setattr(evaluation, "PAIRS", (("robust", "random"),))
    # Each writer has two clips. Exactly one per writer loses the cap.
    visible = np.ones((4, 4, 2), bool)
    tracked = visible.copy()
    tracked[::2, :, 0] = False
    ds = dict(writer_id=np.array([1, 1, 2, 2]), visible=visible, tracked=tracked,
              obs_vision=np.ones((4, 4, 4)), z_true=np.zeros((4, 4, 6)),
              contact_mask=np.tile([0, 1, 1, 0], (4, 1)))
    clock = (np.zeros((4, 2)), np.array([0, 1, 1, 0]))
    paths = {"robust": {811: 2., 812: 2.}, "random": {811: 3., 812: 3.}}

    def predict(size, vis, mask):
        assert (vis[..., :2][~mask[..., 0]] == 0.).all()
        assert (vis[..., 2:] == 1.).all()
        xy = np.zeros((4, 4, 2))
        xy[..., 0] = size * (1. - vis[..., 0])
        return xy, np.broadcast_to(clock[1], xy.shape[:2])

    tables = {k: [] for k in ("seeds", "scores", "contrasts", "uji_writers")}
    evaluation.score_split("uji", ds, clock, paths, predict, tables, tmp_path)
    rows = [r for r in tables["contrasts"] if r["metric"] == "contact_rmse_mm"
            and r["first"] == r["second"] == "robust"]
    assert len(rows) == 2
    for row in rows:
        expected = np.sqrt(2.) if row["group"] == "all" else 2.
        assert row["first_mask"] == "tracked" and row["second_mask"] == "visible"
        assert row["n_units"] == 2 and row["unit"] == "writer"
        assert row["delta"] == row["lo"] == row["hi"] == expected
    assert len(tables["uji_writers"]) == 2 * 2 * 3
    with np.load(tmp_path / "cases_uji_tracked.npz") as cases:
        np.testing.assert_array_equal(cases["affected"], [True, False, True, False])
        assert cases["contact_sse"].shape == (5, 4)
