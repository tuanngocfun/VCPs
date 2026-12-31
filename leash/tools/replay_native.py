#!/usr/bin/env python3
"""Check the archived experiments offline without a compiler, VM or MNIST data."""

import csv
import hashlib
import json
from pathlib import Path
import re
from statistics import median

from check_plan import parse_source, verify

HERE = Path(__file__).resolve().parents[1]
EVIDENCE = HERE / "evidence/native"
MNIST = EVIDENCE / "mnist"


def check(ok, what):
    if not ok:
        raise ValueError(f"inconsistent evidence: {what}")


def load(file):
    return json.loads(file.read_bytes())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def rows(name, cols, count):
    with (MNIST / name).open(encoding="ascii", newline="") as f:
        data = list(csv.reader(f))
    if isinstance(cols, list):
        check(data.pop(0) == cols, name + " header")
        cols = len(cols)
    check(len(data) == count and all(len(row) == cols for row in data), name + " dimensions")
    return [list(map(int, row)) for row in data]


def digits():
    raw, combined = load(MNIST / "mnist.json"), load(MNIST / "mnist_combined.json")
    baseline = rows("mnist_predictions.csv", ["test_index", "truth", "leash", "numpy"], 10000)
    paired = rows("mnist_paired.csv", ["test_index", "truth", "raw", "filtered", "numpy_filtered"], 10000)
    original = [[0] * 10 for _ in range(10)]
    filtered = [[0] * 10 for _ in range(10)]
    fixed = lost = changed = 0
    for i, (a, b) in enumerate(zip(baseline, paired)):
        j, label, before, after, expected = b
        check(i == j and a == [i, label, before, before] and after == expected, f"digit {i}")
        check(all(0 <= d < 10 for d in (label, before, after)), f"range {i}")
        original[label][before] += 1
        filtered[label][after] += 1
        if before != after:
            changed += 1
            fixed += label == after
            lost += label == before
    counts = rows("mnist_confusion.csv", ["true_digit", *map(str, range(10))], 10)
    check(counts == [[d] + row for d, row in enumerate(original)], "confusion CSV")
    check(original == raw["confusion_truth_rows"] and filtered == combined["confusion_truth_rows"],
          "confusion JSON")
    score = sum(row[d] for d, row in enumerate(original))
    score2 = sum(row[d] for d, row in enumerate(filtered))
    check(raw["correct"] == combined["raw_correct"] == score == raw["numpy_correct"]
          and raw["test"] == combined["test"] == 10000 and score / 10000 == raw["accuracy"]
          and score2 == combined["filtered_correct"] == score + fixed - lost, "scores")
    check([fixed, lost, changed] == [combined[k] for k in ("fixed", "lost", "different_predictions")],
          "paired changes")
    check(raw["train"] == sum(raw["train_counts"]) == combined["labels_preserved"] == 60000
          and combined["pixels"] == 70000 * 784 and raw["stdin_bytes"] == 60000 + combined["pixels"]
          and raw["stdin_sha256"] == combined["input_sha256"], "input framing")
    check(raw["median_ms"] == median(raw["elapsed_ms"]), "baseline median")
    model = b"".join(map(bytes, rows("mnist_centroids.csv", 784, 10)))
    model2 = b"".join(map(bytes, rows("mnist_filtered_centroids.csv", 784, 10)))
    stdout = model + bytes(r[2] for r in paired)
    stdout2 = model2 + bytes(r[3] for r in paired)
    check(stdout == (EVIDENCE / "ubuntu-local/raw.u8").read_bytes(), "raw Linux stdout")
    check(stdout2 == (EVIDENCE / "ubuntu-local/offset.u8").read_bytes(), "filtered Linux pipeline")
    check(len(stdout) == raw["stdout_bytes"] and digest(stdout) == raw["stdout_sha256"], "raw output")
    check(set(combined["plans"]) == {"direct", "offset", "lut"}, "plan coverage")
    for name, arm in combined["plans"].items():
        path = MNIST / f"mnist_{name}.json"
        plan = load(path)
        verify(parse_source(path.with_suffix(".leash")), plan)
        check(plan["kind"] == name and arm["plan_sha256"] == digest(path.read_bytes())
              and plan["worst_steps"] == arm["work"] and plan["table_bytes"] == arm["bytes"]
              and plan["pixels"] == combined["pixels"] and arm["stdout_sha256"] == digest(stdout2)
              and median(arm["filter_ms"]) == arm["median_ms"], name)
    print(f"MNIST {score}/10000 -> {score2}/10000, {fixed} fixed, {lost} lost, {changed} changed")
    print("Three checked plans, same filtered model and predictions")
    return stdout


def boundaries():
    report = load(EVIDENCE / "bounds/mnist_cost.json")
    summary = load(MNIST / "mnist_combined.json")
    check(report["verified"] and report["input_sha256"] == summary["input_sha256"]
          and report["transformed_sha256"] == summary["transformed_sha256"], "boundary inputs")
    ticks = 3 * 54880000 + 5 * 70000 + 3 * 60000 + 4
    for kind, cost in (("direct", 7), ("offset", 5), ("lut", 3)):
        record = report["plans"][kind]
        bound = record["bound"]
        total = ticks + cost * 54880000
        check(bound["proven"] and bound["work_bound"] == total and bound["statements"] == ticks
              and bound["read_bound"] == 54940001 and bound["write_bound"] == 54940000
              and not record["one_extra_call"]["proven"], "static accounting " + kind)
        for key, delta, build, status in (("exact", 0, 0, 0), ("short", 1, 3, 70)):
            sample = record[key]
            run = sample["runtime"]
            check(sample["budget"] == total - delta and sample["required_build_exit"] == build
                  and run["exit"] == status and run["bytes"] == 54940000
                  and run["sha256"] == summary["transformed_sha256"], "boundary " + kind + key)
            if delta:
                check(run["diagnostic"] == "Leash line 28: work budget exhausted", "last tick")
    print("Six full filter outputs agree, three exited successfully and three failed at return")


def guests(stdout):
    for name in ("boot", "guest"):
        folder = EVIDENCE / name
        record = load(folder / (name + ".json"))
        data = (folder / "serial.log").read_bytes()
        check(record["verified"] and digest(data) == record["sha256"]["serial_log"], name + " console")
        serial = data.decode("ascii").replace("\r", "")
        check("Linux version " + record["kernel_release"] in serial
              and "Run /init as init process" in serial and "Kernel panic" not in serial, name)
        # The kernel and /init share ttyS0. Keep the original hash check above,
        # then ignore timestamped kernel messages between the application records.
        serial = re.sub(r"^\[[ \t]*\d+\.\d{6}\] [^\n]*\n", "", serial, flags=re.MULTILINE)
        if name == "guest":
            check(record["sha256"]["native_report"] == digest((MNIST / "mnist.json").read_bytes()),
                  "guest host reference")
            sample = re.findall(r"LEASH_PID\n1\nLEASH_HEX\n([0-9a-f]+)\nLEASH_STATUS\n0\nLEASH_DONE\n",
                                serial)
            check(len(sample) == 1 and bytes.fromhex(sample[0]) == stdout
                  and record["observed"]["stdout_sha256"] == digest(stdout), "PID 1 classifier")
        else:
            check("LEASH_PID\n1\nLEASH_LIMIT\n10000\nLEASH_COUNT\n1229\nLEASH_SUM\n5736396\nLEASH_DONE"
                  in serial, "PID 1 sieve")
    print(f"Both Linux boots reached PID 1, all {len(stdout)} classifier bytes recovered from serial")


def portability():
    reference = None
    example = EVIDENCE / "examples"
    corpus = (example / "wc-input.txt").read_bytes()
    expected = [corpus.count(b"\n"), len(corpus.split()), len(corpus)]
    check(list(map(int, (example / "wc-output.txt").read_text().split())) == expected, "wc count")
    for name in ("portable-ubuntu-24.04", "portable-macos-15", "portable-windows-2022", "ubuntu-local"):
        folder = EVIDENCE / name
        record = load(folder / "summary.json")
        cases = {row["case"]: row for row in record["checks"]}
        check(record["passed"] and record["check_count"] == len(cases) == 86, name)
        check(record["wc"]["input_sha256"] == digest(corpus) and record["wc"]["counts"] == expected, name)
        for case, file in (("maze/sample", "maze-output.txt"), ("wc/source", "wc-output.txt")):
            check(cases[case]["output_sha256"] == digest((example / file).read_bytes()), name + case)
        if reference is None:
            reference = cases
        check(cases == reference, name + " per-case records")
        print(f"{name} {record['machine']} {len(cases)} consistent checks")


def replication():
    host = EVIDENCE / "ubuntu-local"
    sums = (host / "csv.sha256").read_text().splitlines()
    check(len(sums) == 5, "local table count")
    for item, table in zip(sums, sorted(MNIST.glob("*.csv")), strict=True):
        check(item.split() == [digest(table.read_bytes()), table.name], "local CSV " + table.name)
    raw, other = load(host / "mnist.json"), load(MNIST / "mnist.json")
    for key in ("stdin_sha256", "stdout_sha256", "correct", "confusion_truth_rows", "source_sha256"):
        check(raw[key] == other[key], "local classifier " + key)
    first, second = load(host / "mnist_combined.json"), load(MNIST / "mnist_combined.json")
    for key in ("transformed_sha256", "fixed", "lost", "different_predictions", "filtered_correct"):
        check(first[key] == second[key], "local comparison " + key)
    for name, arm in first["plans"].items():
        check(arm["stdout_sha256"] == second["plans"][name]["stdout_sha256"]
              and median(arm["filter_ms"]) == arm["median_ms"], "local arm " + name)
    print("Local Slurm run matches the hosted model, paired predictions and all five CSVs")


if __name__ == "__main__":
    portability()
    guests(digits())
    boundaries()
    replication()
