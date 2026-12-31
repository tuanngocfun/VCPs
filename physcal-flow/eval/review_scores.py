"""Per-seed metrics and paired uncertainty for the review. Does not select a winner."""
from collections import defaultdict
import csv
import json

import numpy as np
from scipy.stats import t
import torch

from eval.review_io import SEEDS, load_v0, output, sibling, test_sets, write_json
from eval.review_states import compare_states


def csv_file(filename, rows):
    fields = list(dict.fromkeys(k for row in rows for k in row))
    with (output() / filename).open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: round(float(v), 8) if isinstance(v, (np.floating, float)) else v
                             for k, v in row.items()})


def groups_a(split, d):
    yield "all", np.ones(len(d["z_true"]), bool)
    if split != "val":
        for s in (20, 10, 0):
            yield f"{s}dB", d["snr_db"] == s
        for i, glyph in enumerate("LTVZEMW47"):
            yield f"glyph_{glyph}", d["glyph_id"] == 100 + i
    if split == "v0":
        selected = np.zeros(len(d["z_true"]), bool)
        for s in (20, 10, 0):
            selected[np.flatnonzero(d["snr_db"] == s)[:200]] = True
        yield "pilot600", selected
        yield "unused900", ~selected


def groups_b(split, d):
    yield "all", np.ones(len(d["z_true"]), bool)
    for k, name in enumerate(("low", "mid", "high")):
        yield name, d["bounce_regime"] == k


def contact_scores(p, y):
    tp, tn = np.sum(p & y), np.sum(~p & ~y)
    diff = np.sum(p != y)
    return dict(contact_f1=2*tp/max(2*tp+diff, 1), lift_f1=2*tn/max(2*tn+diff, 1),
                balanced_accuracy=.5*(tp / y.sum() + tn / (~y).sum()))


def score_a(d, pred):
    contact = d["contact_mask"].astype(bool)
    sq = ((pred["xy"].astype(float) - d["z_true"][..., :2])**2).sum(-1)
    cp = pred["contact"]
    assert cp.shape == sq.shape == contact.shape and cp.dtype == bool
    es = pred.get("energy", np.sqrt(sq.sum(1)))
    def metrics(m):
        result = dict(rmse_mm=np.sqrt(sq[m].mean()), contact_rmse_mm=np.sqrt(sq[m][contact[m]].mean()),
                      energy_xy=es[m].mean(), **contact_scores(cp[m], contact[m]))
        if "prob" in pred:
            result["draw_vote_contact_f1"] = contact_scores(pred["prob"][m] > .5, contact[m])["contact_f1"]
        return result
    return metrics, sq.mean(axis=1)


def score_b(d, pred):
    p = pred["probs"].astype(float)
    y = d["face_true"]
    assert p.shape == (len(y), 6) and np.min(p) >= 0 and np.allclose(p.sum(1), 1.)
    p = p / p.sum(1, keepdims=True)
    true_p = p[np.arange(len(y)), y]
    nll = -np.log(np.maximum(true_p, 1e-15))
    brier = ((p - np.eye(6)[y])**2).sum(1)
    # Expected top-1 accuracy under uniform tie breaking, plus old argmax convention.
    ties = p == p.max(axis=1, keepdims=True)
    top = ties[np.arange(len(y)), y] / ties.sum(1)
    entropy = -(p * np.log2(np.maximum(p, 1e-15))).sum(1)
    def metrics(m):
        return dict(brier=brier[m].mean(), nll=nll[m].mean(), entropy_bits=entropy[m].mean(),
                    accuracy=top[m].mean(), argmax_accuracy=(p[m].argmax(1) == y[m]).mean())
    return metrics, brier


def case_weights(track, split, d, rng, repetitions):
    # One independent unit per physical case. Condition on the design's stratum mix.
    if track == "a" and split == "fresh":
        ids = d["pair_id"]
        _, inverse, counts = np.unique(ids, return_inverse=True, return_counts=True)
        if not (counts == 3).all():
            raise ValueError("Each held-out stroke must have three SNR versions")
        n = len(counts)
        return rng.multinomial(n, np.full(n, 1/n), size=repetitions)[:, inverse] / len(ids)
    groups = d["snr_db" if track == "a" else "bounce_regime"]
    weights = np.empty((repetitions, len(groups)))
    for g in np.unique(groups):
        m = groups == g
        n = int(m.sum())
        weights[:, m] = rng.multinomial(n, np.full(n, 1/n), size=repetitions)
    return weights / len(groups)


def paired_effect(a, b, w, track, rng):
    """Return differences between seed-mean metrics with three uncertainty views."""
    a, b = np.broadcast_arrays(a, b)
    transform = np.sqrt if track == "a" else lambda x: x
    delta = transform(a.mean(1)) - transform(b.mean(1))
    case_samples = transform(w @ a.T) - transform(w @ b.T)
    cases = case_samples.mean(1)
    k = len(delta)
    resampled = rng.integers(k, size=case_samples.shape)
    crossed = np.take_along_axis(case_samples, resampled, axis=1).mean(1)
    result = dict(delta=delta.mean(), n_seeds=k, seed_wins=int((delta < 0).sum()),
                  cases_lo=np.quantile(cases, .025), cases_hi=np.quantile(cases, .975),
                  crossed_lo=np.quantile(crossed, .025), crossed_hi=np.quantile(crossed, .975))
    if k > 1:
        half = t.ppf(.975, k-1) * delta.std(ddof=1) / np.sqrt(k)
        result.update(seed_lo=delta.mean()-half, seed_hi=delta.mean()+half)
    return result


def contrasts(track, split, d, losses):
    rng = np.random.default_rng(720157)
    pairs = [
        ("grpo", "flow_av"), ("grpo", "flow_video"), ("flow_av", "flow_video"),
        ("tcn_av", "tcn_video"), ("tcn_drop", "tcn_video"),
        ("flow_video", "tcn_video"), ("flow_av", "tcn_av"), ("flow_video", "clock"),
        ("flow_av", "unet_av"), ("grpo", "unet_av"),
    ] if track == "a" else [
        ("fmpe", "rank_height"), ("fmpe", "uniform"), ("rank_height", "uniform"),
        ("trees_joint", "trees_release"), ("mlp_joint", "mlp_release"),
        ("fmpe", "mlp_joint"), ("fmpe", "trees_joint"),
    ]
    w = case_weights(track, split, d, rng, 4000)
    unit = d["pair_id"].max()+1 if split == "fresh" else len(d["z_true"])
    for a, b in pairs:
        if a not in losses or b not in losses:
            raise ValueError(f"Missing cases for {a} or {b}")
        arrays = [np.stack([losses[name][s] for s in sorted(losses[name])]) for name in (a, b)]
        yield dict(track=track, split=split, first=a, second=b, n_independent=unit,
                   metric="rmse_mm" if track == "a" else "brier", **paired_effect(*arrays, w, track, rng))


def main():
    rows = {"a": [], "b": []}
    diffs, counts, states = [], [], {}
    runs = [sibling(s) for s in ("loop-002_controls", "loop-003_supervised", "loop-005_inference", "loop-006_direct")]
    train_b = load_v0("dicechaos", "train")
    for track in ("a", "b"):
        for split, ds in test_sets(track).items():
            losses = defaultdict(dict)
            for run in runs:
                for path in sorted(run.glob(f"{track}--{split}--*.npz")):
                    _, _, name, seed = path.stem.split("--")
                    with np.load(path) as raw:
                        pred = dict(raw)
                    metric, loss = (score_a if track == "a" else score_b)(ds, pred)
                    if int(seed) in losses[name]:
                        raise ValueError("Duplicate prediction")
                    losses[name][int(seed)] = loss
                    for group, mask in (groups_a if track == "a" else groups_b)(split, ds):
                        rows[track].append(dict(split=split, group=group, model=name, seed=int(seed),
                                                n=int(mask.sum()), **metric(mask)))
            for name, cases in losses.items():
                expected = {11} if name.startswith("pilot11") else ({0} if 0 in cases else set(SEEDS))
                if set(cases) != expected:
                    raise ValueError(f"Incomplete seed coverage: {split} {name}")
            if split != "val":
                diffs.extend(contrasts(track, split, ds, losses))
            if track == "b":
                state_samples = torch.load(runs[2] / f"state_{split}.pt", weights_only=True).numpy()
                states[split] = compare_states(train_b, ds, state_samples)
                for group, mask in groups_b(split, ds):
                    n = ds["bounce_count"][mask]
                    counts.append(dict(split=split, group=group, n=len(n), mean=n.mean(), zero=(n == 0).sum(),
                                       one_two=((n >= 1) & (n <= 2)).sum(), three_four=((n >= 3) & (n <= 4)).sum(),
                                       five_plus=(n >= 5).sum()))
            print(track, split, len(losses), "methods", sum(map(len, losses.values())), "prediction sets")
    for track in ("a", "b"):
        csv_file(f"seeds_{track}.csv", rows[track])
        by = defaultdict(list)
        for r in rows[track]:
            by[r["split"], r["group"], r["model"]].append(r)
        scores = []
        for (split, group, model), vals in sorted(by.items()):
            line = dict(split=split, group=group, model=model, n=vals[0]["n"], fits=len(vals))
            for key in vals[0]:
                if key in ("seed", "model", "split", "group", "n"):
                    continue
                v = np.array([r[key] for r in vals])
                line[key] = v.mean()
                if len(v) > 1:
                    line[key+"_sd"] = v.std(ddof=1)
            scores.append(line)
        csv_file(f"scores_{track}.csv", scores)
    csv_file("contrasts.csv", diffs)
    csv_file("impact_counts.csv", counts)
    write_json(output() / "state_scores.json", states)
    timing = []
    for run, pattern in [(sibling("loop-001_flow"), "*_70?.json"), (runs[1], "tcn_*_70?.json"),
                         (runs[2], "fmpe_70?.json"), (runs[3], "unet_av_70?.json")]:
        for path in sorted(run.glob(pattern)):
            item = json.loads(path.read_text())
            if "train_sec" in item:
                timing.append({"name": "fmpe", **item})
    timing.extend(dict(name=row["model"], seed=row["seed"], train_sec=row["fit_sec"])
                  for row in json.loads((runs[0] / "timing_b.json").read_text()))
    csv_file("times.csv", timing)


if __name__ == "__main__":
    main()
