"""Replay UJI Pen Characters strokes under simulated pen poses and cameras.

UJI supplies the shape and order of pen-down strokes only. Timing, millimetres,
pen lifts, force, cameras and observation loss are all simulated. Evaluate the
XY endpoint on contact frames and keep writers together for uncertainty.
"""

from __future__ import annotations

import hashlib
from collections import Counter
from io import BytesIO
from pathlib import Path
import re
import string
from zipfile import ZipFile

import numpy as np

from eval.review_io import output, sibling, write_json
from physics.robustness_holdout import FPS, T, render

SOURCE_SHA256 = "06e484103d21ead80ec7675059d3ffe66f39f51bfcb9c77a00fbbfb1c85546dc"
SEED = 659802
BOX_MM = 22.0
WRITERS = range(1, 12)
GLYPHS = string.ascii_letters + string.digits


def parse_writer(text: str):
    """Read a UNIPEN-like file. Disregard the artificial DT 100 markers."""
    glyph = current = None
    strokes = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith((".COMMENT", ".LEXICON", ".HIERARCHY", ".DT ")):
            continue
        if line.startswith(".SEGMENT"):
            match = re.fullmatch(r'\.SEGMENT CHARACTER \d+(?:-\d+)? \? "([A-Za-z0-9])"', line)
            if not match or current is not None:
                raise ValueError("Malformed or interrupted UJI segment")
            if glyph is not None:
                if not strokes:
                    raise ValueError("Missing UJI stroke")
                yield glyph, strokes
            glyph, strokes = match.group(1), []
        elif line == ".PEN_DOWN" and glyph is not None and current is None:
            current = []
        elif line == ".PEN_UP" and current:
            strokes.append(np.asarray(current, dtype=np.float64))
            current = None
        elif current is not None:
            x, y = map(int, line.split())
            if not current or (x, y) != current[-1]:
                current.append((x, y))
        else:
            raise ValueError("Unexpected UJI record")
    if current is not None or not strokes:
        raise ValueError("Missing or unfinished UJI stroke")
    yield glyph, strokes


def records(path: Path):
    """Verify the original archive, then read only named text members in memory."""
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA256:
        raise ValueError("Unexpected UJI archive hash")
    with ZipFile(BytesIO(raw)) as archive:
        for writer in WRITERS:
            name = f"UJIpenchars-w{writer:02d}"
            rows = list(parse_writer(archive.read(name).decode("ascii")))
            if Counter(g for g, _ in rows) != Counter(GLYPHS * 2):
                raise ValueError(f"Expected two samples per glyph in {name}")
            repetitions = Counter()
            for glyph, strokes in rows:
                repetitions[glyph] += 1
                yield writer, glyph, repetitions[glyph], strokes


def replay(strokes, rng: np.random.Generator) -> np.ndarray:
    """Map the whole glyph to one box and resample each stroke independently."""
    points = np.concatenate(strokes)
    lo, hi = points.min(0), points.max(0)
    extent = (hi - lo).max()
    if extent <= 0:
        raise ValueError("Cannot scale a point glyph")
    scale = np.array([BOX_MM, -BOX_MM]) / extent  # screen Y increases downwards
    offset = rng.uniform(-5, 5, 2)
    paths = [(st - (lo + hi) / 2) * scale + offset for st in strokes]
    arcs = [np.r_[0., np.cumsum(np.linalg.norm(np.diff(st, axis=0), axis=1))] for st in paths]

    lead, tail = rng.integers(2, 13, 2)
    gaps = rng.integers(4, 11, len(paths) - 1)
    # Preserve both endpoints, even for a dot. Divide remaining contact frames
    # proportionally to stroke length by the largest-remainder method.
    spare = T - lead - tail - gaps.sum() - 2 * len(paths)
    lengths = np.array([arc[-1] for arc in arcs])
    if spare < 0 or lengths.sum() <= 0:
        raise ValueError("Unsupported stroke count or zero total path length")
    quota = spare * lengths / lengths.sum()
    sizes = 2 + np.floor(quota).astype(int)
    sizes[np.argsort(-(quota % 1))[:spare - (sizes - 2).sum()]] += 1

    state = np.zeros((T, 6), dtype=np.float64)
    xy, height, force = state[:, :2], state[:, 2], state[:, 3]
    cursor = lead
    for i, (path, arc, size) in enumerate(zip(paths, arcs, sizes)):
        u = np.linspace(0, 1, size)
        contact = slice(cursor, cursor + size)
        for axis in range(2):
            xy[contact, axis] = np.interp(u * arc[-1], arc, path[:, axis])
        force[contact] = rng.uniform(0.65, 1.65) * (0.75 + 0.35 * np.sin(np.pi * u))
        cursor += size
        if i < len(gaps):
            gap = gaps[i]
            u = np.arange(1, gap + 1) / (gap + 1)
            lift = slice(cursor, cursor + gap)
            xy[lift] = path[-1] + (u**2 * (3 - 2*u))[:, None] * (paths[i+1][0] - path[-1])
            height[lift] = rng.uniform(2.8, 6.0) * np.sin(np.pi * u)
            cursor += gap

    xy[:lead], xy[-tail:] = xy[lead], xy[-tail-1]
    height[:lead] = rng.uniform(3, 5.5) * np.sin(np.pi / 2 * np.arange(lead, 0, -1) / lead)
    height[-tail:] = rng.uniform(2.5, 5) * np.sin(np.pi / 2 * np.arange(1, tail+1) / tail)

    # Same pose distribution as the varied-timing holdout, independent draws.
    t = np.linspace(0, 1, T)
    vx = np.diff(xy[:, 0], prepend=xy[0, 0])
    alpha0 = np.deg2rad(rng.uniform(46, 66))
    pivot = np.deg2rad(rng.uniform(-12, 12)) * np.sin(2*np.pi*t + rng.uniform(0, 2*np.pi))
    state[:, 4] = np.clip(alpha0 + pivot + 0.04*vx, np.deg2rad(36), np.deg2rad(74))
    phi0 = np.deg2rad(rng.uniform(-65, 65))
    state[:, 5] = phi0 + np.deg2rad(rng.uniform(-15, 15)) * np.cos(1.5*np.pi*t + rng.uniform(0, np.pi))
    return state.astype(np.float32)


def generate(path: Path, seed: int = SEED) -> dict[str, np.ndarray]:
    writer, glyph, repetition, strokes = zip(*records(path))
    rng = np.random.default_rng([seed, 1])
    lengths = rng.uniform(130, 160, size=len(writer)).astype(np.float32)
    state = np.stack([replay(sample, rng) for sample in strokes])
    return {
        "writer_id": np.array(writer, dtype=np.int16),
        "glyph": np.array(glyph, dtype="U1"),
        "repetition": np.array(repetition, dtype=np.int8),
        "n_strokes": np.array(list(map(len, strokes)), dtype=np.int8),
        "z_true": state,
        "contact_mask": state[..., 2] == 0,
        "pen_length_mm": lengths,
        **render(state, lengths, seed),
    }


def main():
    ds = generate(sibling("loop-001_datasets") / "uji.zip")
    output().mkdir(parents=True, exist_ok=True)
    target = output() / "uji.npz"
    np.savez_compressed(target, **ds)
    contact = ds["contact_mask"]
    report = {
        "source": "Llorens, D., Prat, F., Marzal, A., & Vilar, J. (2007). UJI Pen Characters. UCI Machine Learning Repository.",
        "doi": "https://doi.org/10.24432/C5731G",
        "url": "https://archive.ics.uci.edu/dataset/160/uji%2Bpen%2Bcharacters",
        "license": "CC BY 4.0",
        "license_url": "https://creativecommons.org/licenses/by/4.0/",
        "source_sha256": SOURCE_SHA256,
        "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
        "seed": SEED,
        "n": len(contact),
        "writers": len(np.unique(ds["writer_id"])),
        "glyphs": len(np.unique(ds["glyph"])),
        "repetitions_per_writer_glyph": 2,
        "stroke_count_histogram": dict(Counter(map(int, ds["n_strokes"]))),
        "excluded_samples": 0,
        "contact_frames": int(contact.sum()),
        "contact_fraction": float(contact.mean()),
        "keypoint_order": ["cap", "rim"],
        "visible_fraction": ds["visible"].mean((0, 1)).tolist(),
        "tracked_fraction": ds["tracked"].mean((0, 1)).tolist(),
        "measured": "Tablet stroke XY shapes and stroke order only",
        "modifications": [
            "Drop consecutive duplicate positions and artificial DT 100 markers",
            "Invert screen Y, center the glyph, scale uniformly by longest box side, shift by up to 5 mm per axis",
            "Resample by stroke arc length and synthesize 2–12 lead/tail frames and 4–10 frames per interstroke lift",
            "Generate force, slant, azimuth, pen length, camera projections, noise and tracking loss in simulation",
        ],
        "simulated_longest_box_side_mm": BOX_MM,
        "simulated_fps": FPS,
        "endpoint": "XY RMSE on resampled contact frames in simulated mm, clustered by writer",
        "limits": "No measured physical scale, timing, lift paths, camera observations or audio",
    }
    write_json(output() / "uji.json", report)
    print(f"Saved {target} with {len(contact)} glyph samples from {report['writers']} writers")


if __name__ == "__main__":
    main()
