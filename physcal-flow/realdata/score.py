"""Score frozen T01/T02 answers locally after validating each session.

CSV columns: writer,take,item_id,method,run,prediction. Methods p0,p1 use
--network-runs replicates (default 1). clip,path use 3 replicates each.
Number runs from 1. A missing row, refusal (empty prediction) or blank
prediction contributes 100% error. Never send the answer file to a reader.
"""
import argparse
import csv
import json
import math
import statistics
from collections import Counter, defaultdict
from pathlib import Path

from scipy.stats import t


def clean(text):
    return "".join(text.lower().split())


def cer(reference, prediction):
    ref, pred = clean(reference), clean(prediction or "")
    n = len(ref)
    if n == 0:
        raise ValueError("Missing unflagged written_text")
    if not pred or len(pred) >= 2 * n:
        return 1.0
    prev = list(range(n + 1))
    for i, token in enumerate(pred, 1):
        row = [i]
        for j, expected in enumerate(ref, 1):
            row.append(min(row[-1] + 1, prev[j] + 1, prev[j-1] + (token != expected)))
        prev = row
    return min(1.0, prev[-1] / n)


def interval(values):
    """Two-sided 97.5% paired interval. A single writer has no interval."""
    n = len(values)
    if n < 2:
        return dict(n=n, mean_pp=values[0] if n else None, sd_pp=None, ci97_5_pp=None)
    mean = statistics.mean(values)
    sd = statistics.stdev(values)
    radius = float(t.ppf(.9875, n-1)) * sd / math.sqrt(n)
    return dict(n=n, mean_pp=mean, sd_pp=sd, ci97_5_pp=[mean - radius, mean + radius])


def labels(folder):
    items, groups = {}, defaultdict(dict)
    for take in ("T01", "T02"):
        with (folder / take / "items.csv").open(newline="", encoding="utf-8-sig") as f:
            rows = list(csv.DictReader(f))
        if Counter(r["kind"] for r in rows) != {"word": 8, "shuffled": 8, "digits": 4}:
            raise ValueError(f"Missing or invalid {take} roster")
        for r in rows:
            k = (take, r["item_id"])
            if not k[1] or k in items:
                raise ValueError("Missing or duplicate item ID")
            flags = set(r["flags"].split(";")) - {""}
            if flags - {"unclear", "skipped", "disturbed"}:
                raise ValueError("Unrecognized flag")
            if not flags and not clean(r["written_text"] or ""):
                raise ValueError("Unflagged item needs a checked transcription")
            items[k] = r
            pair = r["pair_id"]
            if r["kind"] == "digits":
                if pair:
                    raise ValueError("Digits cannot belong to a pair")
                continue
            group = groups[take, pair]
            if not pair or r["kind"] in group:
                raise ValueError("Missing or duplicate pair member")
            group[r["kind"]] = k
    if any(set(g) != {"word", "shuffled"} for g in groups.values()):
        raise ValueError("Incomplete pair")
    for g in groups.values():
        a, b = (items[g[k]]["prompt_text"] for k in ("word","shuffled"))
        if len(a) != 6 or sorted(a) != sorted(b) or sum(i != j for i,j in zip(a,b)) < 4:
            raise ValueError("Invalid prompted twin")
    return items, list(groups.values())


def score(folders, answers, network_runs=1):
    if network_runs < 1:
        raise ValueError("Set a positive frozen run count")
    records = {}
    stage = None
    for folder in folders:
        meta = json.loads((folder / "session.json").read_text())
        writer = meta["writer"]["id"]
        if not writer or writer in records:
            raise ValueError("Use exactly one session per writer")
        if meta["stage"] not in ("pilot", "main") or stage and stage != meta["stage"]:
            raise ValueError("Score pilot or main separately. Never score rehearsal or self sessions.")
        stage = meta["stage"]
        if meta["consent"]["research_use"] is not True:
            raise ValueError("Missing permission for research use")
        records[writer] = (*labels(folder), meta["consent"]["external_ai_upload"] is True)
    if not records:
        raise ValueError("No sessions")
    runs = {"p0": network_runs, "p1": network_runs, "clip": 3, "path": 3}
    predictions = {}
    for r in answers:
        w, m, key = r["writer"], r["method"], (r["take"], r["item_id"])
        run = int(r["run"])
        if w not in records or key not in records[w][0] or not 1 <= run <= runs.get(m, 0):
            raise ValueError("Unknown writer, item, method or run")
        if m in ("clip", "path") and not records[w][2]:
            raise ValueError("AI answers supplied without external upload permission")
        index = (w, key, m, run)
        if index in predictions:
            raise ValueError("Duplicate prediction")
        if None in r or r["prediction"] is None:
            raise ValueError("Malformed answer row")
        predictions[index] = r["prediction"]

    rows = []
    for w, (items, pairs, allowed) in records.items():
        selected = [k for k,r in items.items() if r["kind"] != "word" and not r["flags"]]
        intact = [p for p in pairs if not any(items[k]["flags"] for k in p.values())]
        if not selected or allowed and not intact:
            raise ValueError(f"No usable items for a required question for {w}")
        missing = Counter()

        def rate(method, keys):
            values = []
            for key in keys:
                for run in range(1, runs[method]+1):
                    guess = predictions.get((w, key, method, run), "")
                    missing[method] += int(not clean(guess))
                    values.append(cer(items[key]["written_text"], guess))
            return statistics.mean(values)

        p0, p1 = (rate(m, selected) for m in ("p0", "p1"))
        row = dict(writer=w, q1_dropped=24-len(selected), p0_cer=p0, p1_cer=p1,
                   q1_gain_pp=100*(p0-p1), q2_extra_word_advantage_pp=None, q2_dropped=None)
        if allowed:
            row["q2_dropped"] = 2*(16-len(intact))
            for m in ("clip", "path"):
                for kind in ("word", "shuffled"):
                    row[f"{m}_{kind}_cer"] = rate(m, [p[kind] for p in intact])
            row["q2_extra_word_advantage_pp"] = 100*((row["clip_shuffled_cer"] - row["clip_word_cer"])
                                                      - (row["path_shuffled_cer"] - row["path_word_cer"]))
        row["missing_or_blank"] = dict(missing)
        rows.append(row)
    return dict(stage=stage, network_runs=network_runs, ai_runs=3, per_writer=rows,
                q1_gain=interval([r["q1_gain_pp"] for r in rows]),
                q2_extra_word_advantage=interval([r["q2_extra_word_advantage_pp"] for r in rows
                                                   if r["q2_extra_word_advantage_pp"] is not None]),
                q1_dropped=sum(r["q1_dropped"] for r in rows),
                q2_dropped=sum(r["q2_dropped"] or 0 for r in rows),
                q2_ineligible=sum(r["q2_dropped"] is None for r in rows))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--answers", required=True, type=Path)
    p.add_argument("--network-runs", type=int, default=1)
    p.add_argument("sessions", type=Path, nargs="+")
    args = p.parse_args()
    with args.answers.open(newline="", encoding="utf-8-sig") as f:
        data = csv.DictReader(f)
        if sorted(data.fieldnames or []) != sorted("writer take item_id method run prediction".split()):
            raise ValueError("Invalid answer header")
        print(json.dumps(score(args.sessions, data, args.network_runs), allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
