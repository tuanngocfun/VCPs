"""Validate the evidence for V42, V45 and V60. Print an empty V42 form on request."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np


def item_flags(raw):
    """Use exactly the same exclusion vocabulary during review and scoring."""
    if raw == "":
        return set()
    if not isinstance(raw, str):
        raise ValueError("Missing item flag field")
    entries = raw.split(";")
    flags = set(entries)
    if flags - {"unclear", "skipped", "disturbed"} or len(flags) != len(entries):
        raise ValueError("Unrecognized or duplicate item flag")
    return flags


def _sha256(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def review_template(folder):
    """Bind the form to this movie, item IDs, times, flags and transcriptions."""
    movie, = folder.glob("video.*")
    return {"video_sha256": _sha256(movie), "items_sha256": _sha256(folder / "items.csv"),
            "reviews": []}


def _ids(items):
    if not isinstance(items, list) or any(
            not isinstance(s, str) or not s or s != s.strip() for s in items):
        raise ValueError("Expected a list of nonblank IDs")
    if len(set(items)) != len(items):
        raise ValueError("Repeated ID")
    return set(items)


def leak_status(folder, items, minimum):
    """True means complete, None means pending, False means invalid or a leak."""
    path = folder / "leak_review.json"
    if not path.exists():
        return None, "not reviewed"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict) or set(data) != {"reviews", "video_sha256", "items_sha256"}:
            return False, "invalid review form"
        reviews = data["reviews"]
        if not isinstance(reviews, list):
            return False, "expected per-viewer review records"
        ids = _ids([row["item_id"] for row in items])
        viewers = set()
        counts = []
        for review in reviews:
            if not isinstance(review, dict) or set(review) != {"viewer", "items_viewed", "items_with_tip_or_ink"}:
                return False, "invalid viewer record"
            viewer = review["viewer"]
            if not isinstance(viewer, str) or not viewer.strip() or viewer != viewer.strip():
                return False, "invalid viewer ID"
            if viewer.casefold() in viewers:
                return False, "repeated viewer"
            viewers.add(viewer.casefold())
            viewed = _ids(review["items_viewed"])
            if not viewed <= ids:
                return False, "unknown item ID"
            if _ids(review["items_with_tip_or_ink"]):
                return False, "tip or ink reported"
            counts.append(len(viewed))
        expected = review_template(folder)
        if data["video_sha256"] != expected["video_sha256"] or data["items_sha256"] != expected["items_sha256"]:
            return False, "review does not match movie or items"
        if len(counts) < 2 or min(counts) < minimum:
            return None, "awaiting two complete reviews"
        return True, f"{len(counts)} viewers, at least {min(counts)} items each, no leaks"
    except (KeyError, TypeError, ValueError, OSError):
        return False, "invalid review file, IDs or sources"


def repeat_status(frames, second, writing, names, share):
    """Count actual comparisons on distinct checked frames, including T00 tips.

    A row needs all applicable bands. A blank tip cannot count as a tip repeat.
    Use the prespecified pooled median, reporting per-label medians for audit.
    """
    if not second or not len(second.get("frame", ())):
        return None, "awaiting repeat labels"
    try:
        checked = frames["checked"] == 1
        writing = np.asarray(writing, dtype=bool)
        ids = np.asarray(second["frame"], dtype=float)
        if (not np.array_equal(frames["frame"], np.arange(len(checked)))
                or not np.isfinite(ids).all() or (ids < 0).any() or (ids >= len(checked)).any()
                or (ids != np.floor(ids)).any() or len(np.unique(ids)) != len(ids)):
            return False, "invalid or duplicate frame numbers"
        idx = ids.astype(int)
        if not checked[idx].all():
            return False, "repeat frame outside checked set"
        diffs = {}
        for name in names:
            u, v = name + "_u", name + "_v"
            original = np.column_stack([frames[u][idx], frames[v][idx]]).astype(float)
            repeat = np.column_stack([second[u], second[v]]).astype(float)
            if np.isinf(repeat).any() or (np.isnan(repeat[:, 0]) != np.isnan(repeat[:, 1])).any():
                return False, "invalid paired repeat coordinates"
            comparable = (frames[name + "_vis"][idx] == 2) & np.isfinite(original).all(1)
            diffs[name] = np.where(comparable, np.linalg.norm(repeat - original, axis=1), np.nan)
        bands = [gap for name, gap in diffs.items() if name != "tip"]
        complete = np.isfinite(np.column_stack(bands)).all(axis=1)
        total, used = int(checked.sum()), int(complete.sum())
        nwriting = int((checked & writing).sum())
        detail = f"{used}/{total} complete band repeats"
        if (not nwriting or used < share * total
                or (complete & writing[idx]).sum() < share * nwriting):
            return None, detail + ", need more comparable repeats"
        if "tip" in diffs:
            ntip = int((checked & writing & (frames["tip_vis"] == 2)).sum())
            matched = int((writing[idx] & np.isfinite(diffs["tip"])).sum())
            detail += f", {matched}/{ntip} writing tip repeats"
            if not ntip or matched < share * ntip:
                return None, detail + ", need repeated tips"
        gaps = [g[np.isfinite(g)] for g in diffs.values()]
        median = float(np.median(np.concatenate(gaps)))
        per_mark = ", ".join(f"{name} {np.median(g):.2f}" for name, g in zip(names, gaps))
        return median <= 2., f"{detail}, median {median:.2f} px ({per_mark})"
    except (KeyError, TypeError, IndexError, ValueError):
        return False, "invalid repeat columns or values"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("take", type=Path)
    print(json.dumps(review_template(parser.parse_args().take), indent=2))
