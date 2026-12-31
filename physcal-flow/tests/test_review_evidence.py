"""Local, invented reviews and repeat labels. No media or hardware required."""
import json

import numpy as np
import pytest

from realdata import review_evidence as evidence


@pytest.fixture
def review(tmp_path):
    (tmp_path / "video.mov").write_bytes(b"simulated movie")
    ids = [f"I{i}" for i in range(6)]
    (tmp_path / "items.csv").write_text("item_id\n" + "\n".join(ids))
    data = evidence.review_template(tmp_path)
    for index, viewer in enumerate(("A", "B")):
        data["reviews"].append(dict(viewer=viewer, items_viewed=ids[index:index+5], items_with_tip_or_ink=[]))

    def status():
        (tmp_path / "leak_review.json").write_text(json.dumps(data))
        return evidence.leak_status(tmp_path, [dict(item_id=i) for i in ids], 5)[0]
    return data, status


def test_two_viewers_with_matching_frozen_material(review, tmp_path):
    data, status = review
    assert status() is True
    data["reviews"][0]["items_viewed"].pop()
    assert status() is None
    data["reviews"][0]["items_with_tip_or_ink"] = ["I0"]
    assert status() is False
    assert evidence.leak_status(tmp_path / "no-such-session", [], 5)[0] is None


@pytest.mark.parametrize("field,value", [
    ("viewer", "a"), ("viewer", " "), ("viewer", " A"), ("viewer", None),
    ("items_viewed", "abcde"), ("items_viewed", ["I1"] * 5),
    ("items_viewed", ["I0", "I1", "I2", "I3", "outside"]),
    ("items_with_tip_or_ink", ["I2"]), ("items_with_tip_or_ink", ""),
])
def test_invalid_review(review, field, value):
    data, status = review
    data["reviews"][1][field] = value
    assert status() is False


def test_string_viewer_and_one_reviewer_cannot_pass(review):
    data, status = review
    data["reviews"].pop()
    assert status() is None
    data.update(viewers="alice", items_viewed=["I0", "I1", "I2", "I3", "I4"], items_with_tip_or_ink=[])
    data.pop("reviews")
    assert status() is False


@pytest.mark.parametrize("source", ["items.csv", "video.mov"])
def test_stale_review(review, tmp_path, source):
    _, status = review
    (tmp_path / source).write_text("new contents")
    assert status() is False


@pytest.fixture
def labels():
    names = ["m1", "m2", "m3", "tip"]
    first = dict(frame=np.arange(40), checked=np.ones(40))
    repeat = dict(frame=np.arange(8, dtype=float))
    writing = np.ones(40, dtype=bool)
    for name in names:
        first[name + "_vis"] = np.full(40, 2)
        for axis in ("_u", "_v"):
            first[name + axis] = np.arange(40, dtype=float)
            repeat[name + axis] = np.arange(8, dtype=float) + .5
    return repeat, writing, lambda fields=names: evidence.repeat_status(first, repeat, writing, fields, .2)[0]


def test_repeat_threshold_and_tip_requirement(labels):
    repeat, _, status = labels
    assert status() is True
    repeat["tip_u"][:] = repeat["tip_v"][:] = np.nan
    assert status() is None
    assert status(["m1", "m2", "m3"]) is True
    repeat["m2_u"][:1] = repeat["m2_v"][:1] = np.nan
    assert status(["m1", "m2", "m3"]) is None
    assert status(["m3"]) is True
    repeat["m3_u"] += 4
    assert status(["m3"]) is False


def test_sparse_repeat_rows_are_not_evidence(labels):
    repeat, _, status = labels
    for key in repeat:
        if key != "frame":
            repeat[key][:] = np.nan
    repeat["m1_u"][0] = repeat["m1_v"][0] = 0.
    assert status() is None


@pytest.mark.parametrize("value", [1, -1, .5, 40, np.inf, np.nan])
def test_invalid_repeat_index(labels, value):
    repeat, _, status = labels
    repeat["frame"][0] = value
    assert status() is False


def test_repeat_rows_need_writing_and_paired_coordinates(labels):
    repeat, writing, status = labels
    writing[:8] = False
    assert status() is None
    repeat["m1_u"][0] = np.nan
    assert status() is False


@pytest.mark.parametrize("bad", [None, "not_skipped", "skipped;", ";", "unclear;unclear"])
def test_item_flags(bad):
    assert not evidence.item_flags("")
    assert evidence.item_flags("unclear;disturbed") == {"unclear", "disturbed"}
    with pytest.raises(ValueError):
        evidence.item_flags(bad)
