"""Case-level pen trajectory scores and paired, crossed bootstrap intervals.

The evaluation unit is an entire clip. Only changes inside a clip are observable
events. A clip starting or ending in contact has a censored boundary there.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence

import numpy as np

Stats = dict[str, np.ndarray]


def _event_counts(pred: np.ndarray, true: np.ndarray, tolerance: int) -> tuple[np.ndarray, ...]:
    """Match sorted frame indices one-to-one within each clip, earliest feasible first."""
    n_pred, n_true = pred.sum(1), true.sum(1)
    matched = np.zeros_like(n_true)
    for i in np.flatnonzero((n_pred > 0) & (n_true > 0)):
        candidates = np.flatnonzero(pred[i])
        j = 0
        for t in np.flatnonzero(true[i]):
            while j < len(candidates) and candidates[j] < t - tolerance:
                j += 1
            if j == len(candidates):
                break
            if candidates[j] <= t + tolerance:
                matched[i] += 1
                j += 1
    return matched, n_pred, n_true


def case_stats(xy, contact, true_xy, true_contact, tolerance: int = 2) -> Stats:
    """Return one vector of sufficient statistics per field, aligned to the N clips.

    Positions are [N,T,2] in mm. Contact masks are binary [N,T]. Each event is
    timed at the first frame of the new state. Tolerance is inclusive in frames.
    """
    xy, true_xy = (np.asarray(x, dtype=np.float64) for x in (xy, true_xy))
    contact, true_contact = map(np.asarray, (contact, true_contact))
    if xy.ndim != 3 or xy.shape[-1] != 2 or xy.shape != true_xy.shape or not xy.size:
        raise ValueError("Expected two nonempty position arrays of shape [N,T,2]")
    if not np.isfinite(xy).all() or not np.isfinite(true_xy).all():
        raise ValueError("Positions must be finite")
    for mask in (contact, true_contact):
        if mask.shape != xy.shape[:2] or not np.all((mask == 0) | (mask == 1)):
            raise ValueError("Contact masks must be binary arrays of shape [N,T]")
    if not isinstance(tolerance, (int, np.integer)) or tolerance < 0:
        raise ValueError("Event tolerance must be a nonnegative integer")
    p, y = contact.astype(bool), true_contact.astype(bool)
    squared = ((xy - true_xy) ** 2).sum(axis=2)
    stats = {
        "sse": squared.sum(1),
        "contact_sse": (squared * y).sum(1),
        "tp": (p & y).sum(1),
        "tn": (~p & ~y).sum(1),
        "fp": (p & ~y).sum(1),
        "fn": (~p & y).sum(1),
    }
    dp, dy = np.diff(p.astype(np.int8), axis=1), np.diff(y.astype(np.int8), axis=1)
    for event, sign in (("onset", 1), ("offset", -1)):
        counts = _event_counts(dp == sign, dy == sign, tolerance)
        for suffix, values in zip(("matched", "pred", "true"), counts):
            stats[f"{event}_{suffix}"] = values
    return stats


def _f1(matched, predicted, actual):
    return float(2 * matched / (predicted + actual)) if actual else None


def aggregate(stats: Stats) -> dict[str, float | None]:
    """Pool frames for radial RMSE, pool counts for F1, weight clips equally for p95.

    Return None for a class or event with no ground-truth instances. Balanced
    accuracy requires both contact and lift. Contact RMSE uses true contacts.
    """
    totals = {k: v.sum() for k, v in stats.items()}
    tp, tn, fp, fn = (totals[k] for k in ("tp", "tn", "fp", "fn"))
    positive, negative = tp + fn, tn + fp
    lengths = stats["tp"] + stats["tn"] + stats["fp"] + stats["fn"]
    if not len(lengths) or np.any(lengths <= 0):
        raise ValueError("Cannot score empty cases")
    result = {
        "rmse_mm": float(np.sqrt(totals["sse"] / (positive + negative))),
        "contact_rmse_mm": float(np.sqrt(totals["contact_sse"] / positive)) if positive else None,
        "contact_f1": _f1(tp, tp + fp, positive),
        "lift_f1": _f1(tn, tn + fn, negative),
        "balanced_accuracy": float(.5 * (tp / positive + tn / negative)) if positive and negative else None,
        "p95_clip_rmse_mm": float(np.quantile(np.sqrt(stats["sse"] / lengths), .95)),
    }
    for event in ("onset", "offset"):
        result[f"{event}_f1"] = _f1(*(totals[f"{event}_{k}"] for k in ("matched", "pred", "true")))
    return result


def _case_matrix(first, second):
    """Return [case, seed, model, statistic] with aligned truth counts."""
    arms = [[arm] if isinstance(arm, Mapping) else list(arm) for arm in (first, second)]
    n_seeds = max(map(len, arms))
    if not n_seeds or any(len(arm) not in (1, n_seeds) for arm in arms):
        raise ValueError("Use matched seed lists or one fixed comparator")
    fields = ("sse", "tp", "tn", "fp", "fn", "contact_sse")
    data = np.stack([
        np.stack([np.column_stack([s[k] for k in fields]) for s in arm] *
                 (n_seeds // len(arm)), axis=1)
        for arm in arms
    ], axis=2).astype(np.float64, copy=False)
    if not len(data) or not np.isfinite(data).all():
        raise ValueError("Expected finite nonempty case statistics")
    for support in (data[..., 1] + data[..., 4], data[..., 2] + data[..., 3]):
        if not np.all(support == support[:, :1, :1]):
            raise ValueError("Ground-truth counts must match for each case")
    return data


def _effects(sums):
    """Compute pooled metrics per seed before subtracting model scores."""
    sse, tp, tn, fp, fn, contact_sse = np.moveaxis(sums, -1, 0)
    scores = [np.sqrt(sse / (tp + tn + fp + fn))]
    for hits, misses in ((tp, fn), (tn, fp)):
        scores.append(np.divide(2 * hits, 2 * hits + fp + fn,
                                out=np.full_like(hits, np.nan), where=hits + misses > 0))
    scores.append(np.sqrt(np.divide(contact_sse, tp + fn, out=np.full_like(tp, np.nan),
                                    where=tp + fn > 0)))
    return np.stack([score[..., 0] - score[..., 1] for score in scores], axis=-1)


def paired_bootstrap(
    first: Stats | Sequence[Stats],
    second: Stats | Sequence[Stats],
    clusters=None,
    repetitions: int = 4000,
    seed: int = 123,
) -> dict[str, dict]:
    """First minus second, averaged over matched fits. Return 95% percentile limits.

    Pass one case_stats dict per arm or a sequence in matching seed order. A
    singleton arm is held fixed. All rows must be in the same order. Cluster IDs
    (one per row) should identify independent units such as writers, or strokes
    repeated across conditions. All rows of a sampled unit move together, keeping
    the original frame weighting. Without IDs each clip is a separate unit.

    Each replicate resamples seeds and clusters independently with replacement,
    sharing the same indices across arms. A singleton dimension contributes no
    uncertainty. F1 and contact RMSE use replicates with true class support.
    Check valid_repetitions before interpreting rare-class intervals. Missing
    support yields None. These intervals do not cover new tasks or model selection.
    """
    if not isinstance(repetitions, (int, np.integer)) or repetitions < 1:
        raise ValueError("repetitions must be a positive integer")
    data = _case_matrix(first, second)
    n, n_seeds = data.shape[:2]
    delta = _effects(data.sum(axis=0)).mean(axis=0)
    matrix = data.reshape(n, -1)
    if clusters is not None:
        labels = np.asarray(clusters)
        if labels.shape != (n,) or (labels.dtype.kind in "fc" and not np.isfinite(labels).all()):
            raise ValueError("Expected one cluster ID per case")
        unique, inverse = np.unique(labels, return_inverse=True)
        matrix = np.zeros((len(unique), matrix.shape[1]))
        np.add.at(matrix, inverse, data.reshape(n, -1))

    rng = np.random.default_rng(seed)
    g = len(matrix)
    probabilities = np.full(g, 1. / g)
    # Sum the case statistics once per cluster. Bound the resampling matrix size.
    batch = max(1, min(512, 2**20 // g))
    metrics = ("rmse_mm", "contact_f1", "lift_f1", "contact_rmse_mm")
    boot = np.empty((repetitions, len(metrics)))
    for i in range(0, repetitions, batch):
        b = min(batch, repetitions - i)
        weights = rng.multinomial(g, probabilities, size=b)
        totals = (weights @ matrix).reshape(b, *data.shape[1:])
        effects = _effects(totals)
        fits = rng.integers(n_seeds, size=(b, n_seeds))
        boot[i:i+b] = effects[np.arange(b)[:, None], fits].mean(axis=1)
    result = {}
    for k, name in enumerate(metrics):
        valid = boot[np.isfinite(boot[:, k]), k]
        lo, hi = np.quantile(valid, (.025, .975)).tolist() if len(valid) else (None, None)
        result[name] = dict(delta=float(delta[k]) if np.isfinite(delta[k]) else None,
                            lo=lo, hi=hi, valid_repetitions=len(valid))
    return result
