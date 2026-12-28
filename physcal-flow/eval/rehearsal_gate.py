"""The precommitted writer-level decision in docs/STEP1_PROTOCOL.md.

CERs are fractions. Gains, their sample SD and confidence limits are percentage
points. All three methods must use the same ordered set of clips and seeds.
"""
from fractions import Fraction
from math import sqrt

import numpy as np
from scipy.stats import t

SEEDS = (101, 102, 103)
WRITERS = 20
CLIPS = 50
LENGTH = 6


def cer(reference, prediction):
    """Clipped Levenshtein distance per reference character, including failures."""
    ref = "".join(reference.lower().split())
    if len(ref) != LENGTH:
        raise ValueError("Expected a six-character reference")
    if prediction is None:
        return 1.0
    pred = "".join(prediction.lower().split())
    if not pred or len(pred) >= 2 * LENGTH:
        return 1.0
    previous = list(range(LENGTH + 1))
    for i, symbol in enumerate(pred, 1):
        current = [i]
        for j, target in enumerate(ref, 1):
            current.append(min(previous[j] + 1, current[-1] + 1,
                               previous[j-1] + (symbol != target)))
        previous = current
    return min(previous[-1], LENGTH) / LENGTH


def _groups(writer):
    ids = np.asarray(writer)
    if ids.shape != (WRITERS * CLIPS,) or ids.dtype.kind not in "iu":
        raise ValueError("Expected one integer writer ID per clip")
    unique, counts = np.unique(ids, return_counts=True)
    if len(unique) != WRITERS or not np.all(counts == CLIPS):
        raise ValueError("Expected 20 writers with 50 clips each")
    return [(int(w), ids == w) for w in unique]


def _scores(errors, groups):
    a = np.asarray(errors)
    if a.shape != (len(SEEDS), WRITERS * CLIPS) or a.dtype.kind not in "iuf":
        raise ValueError("Expected a numeric 3 by 1000 CER matrix")
    if not np.isfinite(a).all() or np.any((a < 0) | (a > 1)):
        raise ValueError("Every CER must be finite and in [0,1]")
    # Recover exact k/6 from floating-point CERs to avoid rejecting an exact
    # five-point gain. Preserve other supplied fractions without snapping them.
    exact = {}
    if a.dtype.kind == "f":
        exact = {a.dtype.type(k / LENGTH): Fraction(k, LENGTH) for k in range(LENGTH + 1)}
    for value in np.unique(a):
        if value not in exact:
            exact[value] = Fraction(str(value))
    return [[sum(exact[v] for v in run[mask]) / CLIPS for _, mask in groups] for run in a]


def _mean(values):
    return sum(values) / len(values)


def _writer_means(scores):
    return [_mean(column) for column in zip(*scores)]


def _checked_true(errors, groups):
    scores = _scores(errors, groups)
    value = _mean(_writer_means(scores))
    if value > Fraction(1, 5):
        raise ValueError(f"True-path CER {float(value):.9%} exceeds 20%. Stop before comparing P0 and P1.")
    return scores


def check_true(errors, writer):
    """Run before opening either competing method's test predictions."""
    return float(_mean(_writer_means(_checked_true(errors, _groups(writer)))))


def _summary(true, p0, p1):
    return dict(true_cer=float(true), p0_cer=float(p0), p1_cer=float(p1),
                gain_pp=float(100 * (p0 - p1)))


def decide(true, p0, p1, writer):
    groups = _groups(writer)
    # The reader prerequisite must be checked before either competing matrix.
    truth = _checked_true(true, groups)
    scores = (truth, _scores(p0, groups), _scores(p1, groups))
    by_writer = [_writer_means(method) for method in scores]
    differences = [100 * (a - b) for a, b in zip(by_writer[1], by_writer[2])]
    gain = _mean(differences)
    variance = sum((d - gain)**2 for d in differences) / (WRITERS - 1)
    radius = float(t.ppf(.975, WRITERS - 1)) * sqrt(variance / WRITERS)
    interval = [float(gain) - radius, float(gain) + radius]
    per_writer = [dict(writer=w, **_summary(*values))
                  for (w, _), values in zip(groups, zip(*by_writer))]
    per_seed = [dict(seed=s, **_summary(*map(_mean, runs)))
                for s, runs in zip(SEEDS, zip(*scores))]
    return {
        **_summary(*map(_mean, by_writer)),
        "sd_pp": sqrt(variance),
        "ci95_pp": interval,
        "pass": gain >= 5 and interval[0] > 0,
        "underpowered": variance > 8**2,
        "per_writer": per_writer,
        "per_seed": per_seed,
    }
