#!/usr/bin/env python3
"""Check archived scaling evidence offline without invoking the compiler or training."""
import csv
import hashlib
import json
import math
from pathlib import Path
import re
from statistics import median
import sys


ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "evidence/scale"
PRIOR = ROOT / "evidence/native/ubuntu-local"
ARMS = ("original", "k1", "k4", "k16")
TRAIN, TEST, PIXELS = 60_000, 10_000, 784
DEPTHS = (4, 8, 12, 16, 24, 32, 38, 39)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def check_fields(record, context, **expected):
    for key, value in expected.items():
        require(record[key] == value, f"{context} disagrees on {key}")


def predictions(path):
    with path.open(encoding="ascii", newline="") as stream:
        rows = csv.reader(stream)
        require(next(rows, None) == ["index", "truth", *ARMS], "unexpected prediction header")
        data = []
        for i, row in enumerate(rows):
            index, *digits = map(int, row)
            require(index == i and len(digits) == 5 and all(0 <= d <= 9 for d in digits),
                    f"bad prediction row {i}")
            data.append(digits)
    require(len(data) == TEST, "wrong prediction count")
    return data


def score(data, column):
    confusion = [[0] * 10 for _ in range(10)]
    fixed = lost = changed = 0
    for row in data:
        truth, base, guess = row[0], row[1], row[column]
        confusion[truth][guess] += 1
        fixed += base != truth == guess
        lost += base == truth != guess
        changed += base != guess
    return dict(confusion=confusion, correct=sum(confusion[d][d] for d in range(10)),
                fixed=fixed, lost=lost, changed=changed)


def source_text(original, k):
    # read_text translates checkout line endings to LF before hashing.
    if original:
        return (ROOT / "native/mnist/centroid.lsh").read_text(encoding="ascii")
    text = (ROOT / "native/scale/prototypes.lsh.in").read_text(encoding="ascii")
    return (text.replace("@K@", str(k)).replace("@CENTERS@", str(10 * k))
            .replace("@SIZE@", str(10 * k * PIXELS)))


def functions(original, k):
    """Hand-count the two source programs independently of the bound analyzer."""
    def loop(n, body):
        # Initialization, final test, and n repetitions of test, body, increment.
        return 2 + n * (2 + body)

    def fn(visits, body, **calls):
        return dict(invocations=visits, local_statements=body + 1,  # one return
                    calls_per_invocation=calls)

    centers = 10 * k
    cells = centers * PIXELS
    read_pixels = loop(PIXELS, 3)
    distance = loop(PIXELS, 2)
    if original:
        return {
            "main": fn(1, 2 + loop(cells, 1) + loop(TEST, read_pixels + 2) + 1,
                       train=1, classify=TEST),
            "train": fn(1, loop(TRAIN, 4 + read_pixels) + loop(cells, 3)),
            "classify": fn(TEST, 2 + loop(10, 2 + distance + 3)),
        }
    # Take the assignment branch at every opportunity for an upper bound.
    copy_pixels = loop(PIXELS, 1)
    update = (loop(centers, 1) + loop(cells, 1)
              + loop(TRAIN, 8 + loop(k, 5) + copy_pixels) + loop(cells, 3))
    return {
        "main": fn(1, 2 + loop(2, 2) + loop(cells, 1) + loop(TEST, 3) + 1,
                   seed=1, update=2, readImage=TEST, predict=TEST),
        "seed": fn(1, loop(TRAIN, 6 + copy_pixels) + loop(10, 1), readImage=TRAIN),
        "update": fn(2, update, readImage=TRAIN, squaredDistance=TRAIN * k),
        "predict": fn(TEST, 2 + loop(centers, 4), squaredDistance=centers),
        "squaredDistance": fn(2 * TRAIN * k + TEST * centers, 2 + distance),
        "readImage": fn(3 * TRAIN + TEST, read_pixels),
    }


def check_program(name, arm, scores, prior_sha):
    original = name == "original"
    k, passes = (1, 1) if original else (int(name[1:]), 3)
    source = source_text(original, k)
    arrays = re.findall(r"^array \w+\[(\d+)\];$", source, re.M)
    budget = int(re.search(r"^budget (\d+);$", source, re.M)[1])
    model_bytes = 10 * k * PIXELS
    check_fields(arm, name, **scores, k=k, passes=passes, matched_predictions=TEST,
                 matched_model_bytes=model_bytes, arrays_bytes=8 * sum(map(int, arrays)),
                 source_sha256=hashlib.sha256(source.encode("ascii")).hexdigest())
    require(re.fullmatch("[0-9a-f]{64}", arm["stdout_sha256"]), f"{name} invalid output hash")
    if k == 1:
        require(arm["stdout_sha256"] == prior_sha, f"{name} differs from prior Ubuntu output")

    breakdown = functions(original, k)
    work = sum(f["invocations"] * f["local_statements"] for f in breakdown.values())
    reads = passes * TRAIN * (PIXELS + 1) + TEST * PIXELS + 1  # includes EOF
    check_fields(arm["bound"], name, proven=True, budget=budget, filters={},
                 statements=work, work_bound=work, functions=breakdown,
                 call_depth_bound=2 if original else 3, read_bound=reads,
                 write_bound=model_bytes + TEST)
    require(0 < arm["measured_work"] <= work <= budget, f"{name} invalid work or budget")
    samples = arm["measurements"]
    require([m["round"] for m in samples] == list(range(5))
            and all(math.isfinite(m["ms"]) and m["ms"] > 0 for m in samples),
            f"{name} invalid timing samples")
    check_fields(arm, name, median_ms=median(m["ms"] for m in samples[1:]))


def check_graphs(graphs):
    require(len(graphs) == len(DEPTHS), "wrong number of call graphs")
    for d, record in zip(DEPTHS, graphs):
        calls = 2 ** (d + 1) - 1
        samples = record["analysis_ns"]
        require(len(samples) == 11 and all(type(t) is int and t > 0 for t in samples),
                f"invalid analysis samples at depth {d}")
        # A leaf and d functions each calling their predecessor twice.
        size = len("budget 1000000000000;\nfn f0() -> int { return 0; }\n")
        for i in range(1, d + 1):
            name = "main" if i == d else f"f{i}"
            size += len(f"fn {name}() -> int {{ return f{i-1}() + f{i-1}(); }}\n")
        check_fields(record, f"graph depth {d}", functions=d + 1, source_bytes=size,
                     predicted_calls=calls, measured_ticks=calls if d <= 16 else None,
                     fits_budget=calls <= 10**12, median_analysis_ns=median(samples))


def check_log(path, report):
    """Reconstruct the ordered log at the precision printed by the runner."""
    expected = [
        f"{g['functions']} functions -> {g['predicted_calls']} calls, "
        f"metered={g['measured_ticks']}, fits={g['fits_budget']}" for g in report["graphs"]
    ]
    programs = report["programs"]
    for trial in range(5):
        start = max(0, trial - 1)
        for name in ARMS[start:] + ARMS[:start]:
            p = programs[name]
            ms = p["measurements"][trial]["ms"]
            expected.append(f"{name:8s} round={trial} {ms:.3f} ms, ticks={p['measured_work']}, "
                            f"bound={p['bound']['work_bound']}, {p['matched_model_bytes']+TEST} bytes match")
    for name in ARMS:
        p = programs[name]
        expected.append(f"{name} {p['correct']}/{TEST} fixed={p['fixed']} lost={p['lost']} "
                        f"median={p['median_ms']:.3f} ms")
    actual = [line for line in path.read_text(encoding="utf-8").splitlines()
              if " functions -> " in line or " round=" in line or " fixed=" in line]
    require(len(actual) == len(expected), f"missing or extra results in {path.name}")
    for line, target in zip(actual, expected):
        require(line == target, f"{path.name} expected {target}")


def check_pruning(folder, baseline):
    arms = json.loads((folder / "pruning.json").read_bytes())
    order = ("full", "rows", "middle")
    require(set(arms) == set(order), "unexpected distance variants")
    source = source_text(False, 16)
    partial = (ROOT / "native/scale/partial.lsh.in").read_text(encoding="ascii")
    for name in order:
        arm = arms[name]
        text = source
        expected = baseline["bound"].copy()
        if name == "full":
            check_fields(arm, name, measured_work=baseline["measured_work"])
        else:
            row = "row" if name == "rows" else "(13 + (row % 2) * row - row / 2)"
            text = (source[:source.index("fn squaredDistance(")] + partial.replace("@ROW@", row)
                    + "\n" + source[source.index("fn update()"):])
            text = text.replace("squaredDistance(id)", "candidateDistance(id, minimum)")
            counts = functions(False, 16)
            for caller in ("predict", "update"):
                calls = counts[caller]["calls_per_invocation"]
                calls["candidateDistance"] = calls.pop("squaredDistance")
            distance = counts.pop("squaredDistance")
            # Base, accumulator, row init, last test, return. Per row charge
            # test, first, column init, 28 pixel loops, final test, if, increment.
            distance["local_statements"] = 5 + 28 * (6 + 28 * 4)
            counts["candidateDistance"] = distance
            work = sum(v["invocations"] * v["local_statements"] for v in counts.values())
            expected.update(functions=counts, work_bound=work, statements=work)
        check_fields(arm, name, source_sha256=hashlib.sha256(text.encode("ascii")).hexdigest(),
                     bound=expected, stdout_sha256=baseline["stdout_sha256"])
        require(0 < arm["measured_work"] <= expected["work_bound"], f"{name} invalid ticks")
        samples = arm["measurements"]
        require([m["round"] for m in samples] == list(range(4))
                and all(math.isfinite(m["ms"]) and m["ms"] > 0 for m in samples),
                f"{name} invalid measurements")
        check_fields(arm, name, median_ms=median(m["ms"] for m in samples[1:]))
    log = []
    for trial in range(4):
        start = max(0, trial - 1)
        for name in order[start:] + order[:start]:
            a = arms[name]
            ms = a["measurements"][trial]["ms"]
            log.append(f"{name:8s} round={trial} {ms:.3f} ms, ticks={a['measured_work']}, "
                       f"bound={a['bound']['work_bound']}, 135440 bytes match")
    for name in order:
        a = arms[name]
        log.append(f"{name} median {a['median_ms']:.3f} ms, work {a['measured_work']}")
    require((folder / "pruning.log").read_text().splitlines() == log, "pruning log mismatch")
    print(folder.name, "12 matched launches in ms", *(f"{k}={arms[k]['median_ms']:.3f}" for k in order))
    return [arms[k]["measured_work"] for k in order]


def synthetic(row):
    """Reconstruct test digests directly from the single nonzero pixel."""
    def image(value):
        data = bytearray(784)
        data[28 * row + 27] = value
        return bytes(data)

    stream = hashlib.sha256()
    for _ in range(3):
        for count, value in ((16, 0), (5984, 255)):
            digit_block = b"".join(bytes([d]) + image(value) for d in range(10))
            for _ in range(count):
                stream.update(digit_block)
    for _ in range(TEST):
        stream.update(image(128))
    expected = (image(255) + bytes(15 * PIXELS)) * 10 + bytes(TEST)
    return stream.hexdigest(), expected


def check_budget(folder, summary):
    study = json.loads((folder / "budget.json").read_bytes())
    base = summary["programs"]["k16"]
    cap = 12_500_000_000
    arms = study["programs"]
    require(study["cap"] == cap and set(arms) == {"full", "rows", "middle", "four"},
            "wrong budget experiment")
    reports = json.loads((folder / "pruning.json").read_bytes())
    # The grouped loop replaces 28 iterations costing four ticks each with
    # seven costing eleven each. The outer test and early return are unchanged.
    savings = (28 * 4 - 7 * 11) * 28 * 3_520_000
    expected_log = []
    for case, row in (("mnist", None), ("first", 13), ("last", 27)):
        if row is None:
            sha, output = summary["streams_sha256"]["3"], base["stdout_sha256"]
        else:
            sha, raw = synthetic(row)
            output = hashlib.sha256(raw).hexdigest()
        check_fields(study["inputs"][case], case, sha256=sha, expected_sha256=output)
        for name in ("full", "rows", "middle", "four"):
            arm = arms[name]
            key = "middle" if name == "four" else name
            bound = reports[key]["bound"]["work_bound"] - (savings if name == "four" else 0)
            check_fields(arm, name, bound=bound, strict_exit=3 if bound > cap else 0)
            trial = arm["runs"][case]
            require(math.isfinite(trial["ms"]) and trial["ms"] > 0, "invalid duration")
            if case == "last" and name in ("rows", "middle"):
                require(0 < trial["bytes"] < len(raw) and "work budget exhausted" in trial["stderr"],
                        "expected incomplete output")
                check_fields(trial, name, exit=70, ticks=None,
                             sha256=hashlib.sha256(raw[:trial["bytes"]]).hexdigest())
            else:
                ticks = trial["ticks"]
                require(0 < ticks <= min(cap, bound), "meter outside bound")
                check_fields(trial, name, exit=0, bytes=135440, sha256=output,
                             stderr=f"LEASH_WORK={ticks}")
                if case == "mnist" and name in reports:
                    require(ticks == reports[name]["measured_work"], "different MNIST work")
            expected_log.append(f"{case:5} {name:6} bound={bound} strict={arm['strict_exit']} "
                                f"exit={trial['exit']} bytes={trial['bytes']} {trial['stderr']}")
    require((folder / "budget.log").read_text().splitlines() == expected_log, "budget log mismatch")
    print(folder.name, "10 complete outputs and 2 expected work-limit exits at 12.5B ticks.")
    return expected_log


def verify(folder, scores, prior, prior_sha):
    report = json.loads((folder / "summary.json").read_bytes())
    check_fields(report, folder.name, schema="leash-scale-1", train=TRAIN, test=TEST,
                 passes_to_seed=1, lloyd_updates=2)
    streams = report["streams_sha256"]
    require(set(streams) == {"1", "3"} and streams["1"] == prior["stdin_sha256"]
            and re.fullmatch("[0-9a-f]{64}", streams["3"]), "invalid stream hashes")
    programs = report["programs"]
    require(set(programs) == set(ARMS), "unexpected program list")
    check_graphs(report["graphs"])
    for name in ARMS:
        check_program(name, programs[name], scores[name], prior_sha)
    log = folder / "trials.log"
    check_log(log, report)
    return report


def model_outputs(folder, data, report):
    """Validate the archived native streams, including all prototype pixels."""
    models = []
    for i, k in enumerate((4, 16), 3):
        buf = (folder / "models" / f"k{k}.u8").read_bytes()
        digest = report["programs"][f"k{k}"]["stdout_sha256"]
        require(len(buf) == k * 10 * PIXELS + TEST and hashlib.sha256(buf).hexdigest() == digest,
                f"K={k} output mismatch")
        require(buf[-TEST:] == bytes(row[i] for row in data), f"K={k} CSV predictions differ")
        history = json.loads((folder / "models" / f"k{k}_reference.json").read_bytes())
        require(len(history) == 2, "wrong number of updates")
        for step in history:
            counts = step["sizes"]
            require(len(counts) == 10 * k and min(counts) > 1 and sum(counts) == TRAIN
                    and step["empty_counts"] == [0] * 10, f"K={k} cluster counts")
        models.append(buf[:-TEST])
    return models


def replay():
    data = predictions(EVIDENCE / "predictions.csv")
    prior = json.loads((PRIOR / "mnist.json").read_bytes())
    raw = (PRIOR / "raw.u8").read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    require(len(raw) == 10 * PIXELS + TEST and digest == prior["stdout_sha256"],
            "invalid prior Ubuntu output")
    require(all(original == k1 == expected
                for (_, original, k1, _, _), expected in zip(data, raw[-TEST:])),
            "one-center predictions differ from Ubuntu output")
    labels = ROOT / "evidence/native/mnist/mnist_predictions.csv"
    with labels.open(encoding="ascii", newline="") as stream:
        truth = [(int(r["test_index"]), int(r["truth"])) for r in csv.DictReader(stream)]
    require(truth == [(i, row[0]) for i, row in enumerate(data)], "test labels differ from prior run")

    scores = {name: score(data, index) for index, name in enumerate(ARMS, 1)}
    report = verify(EVIDENCE, scores, prior, digest)
    model_outputs(EVIDENCE, data, report)
    ticks = None
    budget_log = None
    for run in ("hosted-2", "hosted-3", "hosted-4", "local"):
        folder = EVIDENCE / run
        if run == "local" and not folder.exists():
            continue
        if run == "local":
            square = json.loads((folder / "square.json").read_bytes())
            check_fields(square, "square", proven=True, work_bound=4100, call_depth_bound=2)
            require(square["functions"]["square"]["invocations"] == 1024 and
                    (folder / "square.txt").read_text() == "10000\n" and
                    (folder / "square-meter.txt").read_text() == "LEASH_WORK=4100\n",
                    "square program results disagree")
            # Historical input digests describe the archived experiment. The CLI
            # can evolve independently of its original measurements.
            for line in (folder / "inputs.sha256").read_text().splitlines():
                sha, source = line.split()
                path = Path(source)
                archived = {"native/leashc.py", "native/backend.py", "native/runtime.h"}
                saved = folder / (path.name + ".txt") if source in archived else ROOT / path
                require(path.parts[0] == "native" and ".." not in path.parts and
                        hashlib.sha256(saved.read_bytes()).hexdigest() == sha,
                        f"local source differs at {source}")
        other = verify(folder, scores, prior, digest)
        if run in ("hosted-4", "local"):
            log = check_budget(folder, other)
            require(budget_log is None or log == budget_log, "budget outcomes disagree")
            budget_log = log
        require(other["streams_sha256"] == report["streams_sha256"], "stream mismatch")
        counts = check_pruning(folder, other["programs"]["k16"])
        require(ticks is None or ticks == counts, "pruning work differs across runs")
        ticks = counts
        for name in ARMS:
            # Timing samples and host metadata may legitimately differ.
            fixed = {k: v for k, v in report["programs"][name].items()
                     if k not in ("measurements", "median_ms")}
            check_fields(other["programs"][name], f"{folder.name} {name}", **fixed)
        print(folder.name, "agrees on inputs, program results and static bounds.")

    for name in ARMS:
        p = report["programs"][name]
        print(f"{name:8s} {p['correct']}/{TEST} fixed={p['fixed']} lost={p['lost']} "
              f"changed={p['changed']} work={p['measured_work']}/{p['bound']['work_bound']} "
              f"median={p['median_ms']:.3f} ms")
    print("Checked 8 call graphs and 20 model launches per run plus the prior Ubuntu output.")
    print("Verified K=4 and K=16 model bytes and predictions against the native output hashes.")


if __name__ == "__main__":
    try:
        replay()
    except (ValueError, KeyError, TypeError, OSError, csv.Error) as exc:
        sys.exit(f"REJECT {exc}")
