"""Offline six-symbol rehearsal at measured scale. See docs/STEP1_PROTOCOL.md.

Inputs are UJI Pen Characters v2 and DiaGraMo (both CC BY 4.0). The answer
field and true path are private score/training targets. Keep NPZ files outside Git.
"""
import argparse
import glob
import os
import re
import string
import zipfile
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, sosfilt

from realdata import make_rehearsal as kit


ALPHABET = np.array(list(string.ascii_lowercase + string.digits))
SEED = 20261228
POSE_FILES = sorted(glob.glob(kit.DIAGRAMO))
RATE = 48000
SAMPLES = RATE // kit.FPS
BANDS = {low: butter(2, [low, high], "band", fs=RATE, output="sos")
         for low, high in [(1200, 9000), (800, 9000), (60, 10000)]}


def partitions():
    """Use the data's trn/tst tags, never guess a split from writer numbers."""
    with zipfile.ZipFile(kit.UJI) as archive:
        text = archive.read("ujipenchars2.txt").decode("utf-8")
    tags = re.findall(r"\bWORD \S+ (trn|tst)_(?:UJI|UPV)_W(\d+)-\d+", text)
    train, test = [sorted({int(w) for s, w in tags if s == group}) for group in ("trn", "tst")]
    if len(train) != 40 or len(test) != 20 or set(train).intersection(test):
        raise ValueError("Unexpected official UJI split")
    return {"fit": train[:32], "dev": train[32:], "test": test}


@lru_cache(maxsize=None)
def angles(path):
    """Cache the smoothed series from kit.pose_series before azimuth jitter."""
    samples = np.fromstring(Path(path).read_text().split("\n", 1)[1], sep=" ").reshape(-1, 7)
    samples = samples[np.r_[True, np.diff(samples[:, 2]) > 0]]
    samples = samples[(samples[:, 3] > 0) & (samples[:, 5] < 89)]
    grid = np.arange(0, min(len(samples) * .005, 60), .005)
    time = np.arange(len(samples)) * .005
    alt = gaussian_filter1d(np.interp(grid, time, np.deg2rad(samples[:, 5])), 20)
    az = gaussian_filter1d(np.interp(grid, time, np.unwrap(np.deg2rad(samples[:, 4]))), 20)
    return alt, az - az.mean()


def pen_axis(ms, rng):
    alt, az = angles(POSE_FILES[rng.integers(len(POSE_FILES))])
    az = az + np.deg2rad(-45 + rng.normal(0, 6))
    n = len(alt)
    phase = np.abs((ms / 5 + rng.uniform(0, n)) % (2 * n - 2) - (n - 1))
    a, z = [np.interp(phase, np.arange(n), v) for v in (alt, az)]
    return np.c_[np.cos(a) * np.cos(z), np.cos(a) * np.sin(z), np.sin(a)]


def loudness(path, down, frames, rng):
    """Kit friction, onset clicks, hand rub and room noise at 48 kHz.

    Average PCM energy over both channels in centered 1/120 s windows. The
    clocks are synchronized here, retaining the half-meter acoustic delay.
    """
    count = frames * SAMPLES
    ms = (np.arange(count) - SAMPLES // 2) * (1000 / RATE) - 500 / 343
    speed = gaussian_filter1d(np.linalg.norm(np.gradient(path[:, :2], axis=0), axis=1) * 1000, 4)
    gain = np.where(down, .010 + .0012 * np.minimum(speed, 150), .0012 * (speed > 5))

    def noise(low, n):
        return sosfilt(BANDS[low], rng.normal(size=n))

    sound = noise(1200, count) * np.interp(ms, np.arange(len(gain)), gain, left=0, right=0)
    for k in np.flatnonzero(np.diff(down.astype(int)) == 1):
        start = np.searchsorted(ms, k + 1)
        size = min(900, count - start)
        if size:
            sound[start:start + size] += noise(800, size) * np.exp(-np.arange(size) / 140) * .08
    power = np.zeros(frames)
    for _ in range(2):
        pcm = (np.clip(sound + .004 * noise(60, count), -1, 1) * 32767).astype("<i2")
        power += np.mean((pcm.reshape(frames, SAMPLES) / 32767.) ** 2, axis=1) / 2
    return (.5 * np.log(np.maximum(power, 1e-12))).astype(np.float32)


def camera(tip, axis, rng):
    view = kit.VIEWS["A"]
    az = rng.uniform(215, 235)
    R, t = kit.look_at(rng.uniform(30, 40), az, view["aim"])
    K = kit.K.copy()
    K[:2, :2] *= rng.uniform(.95, 1.05)
    length = kit.END + rng.uniform(-5, 5)
    # The upper band must fit on the barrel, including its 1.5 mm half-width.
    marks = kit.MARKS + rng.uniform(-5, 5, 3)
    marks[2] = rng.uniform(kit.MARKS[2] - 5, min(kit.MARKS[2] + 5, length - 1.5))
    points = (tip[:, None] + axis[:, None] * marks[None, :, None]).reshape(-1, 3)
    uv = cv2.projectPoints(points, cv2.Rodrigues(R)[0], t, K, kit.DIST)[0].reshape(-1, 3, 2)
    uv += rng.normal(size=uv.shape)
    visible = rng.random(uv.shape[:2]) >= .03
    visible &= (uv > 0).all(-1) & (uv < [kit.W, kit.H]).all(-1)
    edge = kit.card(az, view["card"])
    visible &= ~kit.behind(points, -R.T @ t, edge).reshape(visible.shape)
    uv[~visible] = 0
    return dict(uv=uv.astype(np.float32), visible=visible, R=R, t=t, K=K, marks=marks, pen_length=length)


def clip(writer, index, bank):
    rng = np.random.default_rng([SEED, writer, index])
    text = "".join(rng.choice(ALPHABET, 6))
    while text.isalpha():
        text = "".join(rng.choice(ALPHABET, 6))
    path, down, (item,) = kit.write_strings([{"prompt_text": text}], bank, rng)
    first, last = [round(item[k] * 1000) for k in ("start", "end")]
    path, down = path[first:last].copy(), down[first:last]
    # A single-string take starts on line 0. Translate the clipped trajectory
    # to one of the actual sheet lines, independently of the transcript.
    path[:, :2] += np.subtract(kit.LINES[rng.integers(len(kit.LINES))], kit.LINES[0])
    ms = np.arange(0, len(path) - 1, 1000 / kit.FPS)
    time = np.arange(len(path))
    tip = np.stack([np.interp(ms, time, x) for x in path.T], axis=1)
    contact = np.interp(ms, time, down) > .999
    observed = camera(tip, pen_axis(ms, rng), rng)
    return dict(**observed, loud=loudness(path, down, len(ms), rng), xy=tip[:, :2].astype(np.float32),
                contact=contact, lengths=len(ms), writer=writer, text=text)


def writer_clips(args):
    writer, n = args
    bank = kit.letters(writer)
    if any(len(bank.get(c, [])) != 2 for c in ALPHABET):
        raise ValueError(f"Missing UJI exemplars for writer {writer}")
    return [clip(writer, i, bank) for i in range(n)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("splits", nargs="+", choices=("fit", "dev", "test"))
    args = parser.parse_args()
    root = Path(os.environ["RESULTS_DIR"])
    root.mkdir(parents=True, exist_ok=True)
    groups = partitions()
    per_frame = {"uv", "visible", "loud", "xy", "contact"}
    with ProcessPoolExecutor(max_workers=4) as pool:
        for split in args.splits:
            target = root / f"{split}.npz"
            if target.exists():
                raise FileExistsError(target)
            n = 128 if split == "fit" else 50
            clips = []
            for block in pool.map(writer_clips, [(w, n) for w in groups[split]]):
                clips.extend(block)
                print(split, len(clips), "clips", flush=True)
            arrays = {k: (np.concatenate if k in per_frame else np.asarray)([c[k] for c in clips])
                      for k in clips[0]}
            if any(not np.isfinite(a).all() for k, a in arrays.items() if k != "text"):
                raise ValueError("Nonfinite rehearsal values")
            np.savez(target, **arrays)
            print(split, len(groups[split]), "writers", len(arrays["xy"]), "frames",
                  "visible fractions", arrays["visible"].mean(0), flush=True)


if __name__ == "__main__":
    main()
