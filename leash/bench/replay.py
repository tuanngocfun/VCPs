#!/usr/bin/env python3
"""Check the native benchmark archives without executing benchmark programs."""
import argparse
import csv
from hashlib import sha256
import json
from pathlib import Path
import re
from statistics import median
import sys


ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "evidence/bench"
LANGUAGES = ["leash", "c", "rust", "lua"]
VARIANTS = {
    "wc": "tiny medium large", "rle": "long alternating random", "hist": "zeros uniform",
    "matmul": "dense", "stencil": "smooth", "chase": "l1 blocked wide", "fib": "26 33",
    "sort": "ordered random few", "centroid": "train-test", "classify": "predict",
}
EDGES = {
    "wc": "empty allbytes whitespace unfinished carry",
    "rle": "empty allbytes single run254 run255 run256 run510 run511 carry flush",
    "hist": "empty allbytes skew", "fib": "n0 n1 n2 n9 empty outside trailing",
    "sort": "truncated trailing", "centroid": "badlabel truncated",
    "classify": "truncated noqueries allties",
}
INVALID = {
    "fib/empty": 2, "fib/outside": 2, "fib/trailing": 2, "sort/truncated": 2,
    "sort/trailing": 2, "centroid/badlabel": 10, "centroid/truncated": 11,
    "classify/truncated": 11, "classify/noqueries": 13,
}
COLUMNS = ("case round position language wall_ns user_us system_us maxrss_kib minor_faults "
           "major_faults voluntary involuntary exit bytes sha256").split()
METRICS = COLUMNS[4:-1]
CASE_KEYS = ("program", "input_bytes", "input_sha256", "output_bytes", "output_sha256",
             "units", "unit", "leash_ticks")
EMPTY = sha256(b"").hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def labels(groups):
    return {f"{name}/{tag}" for name, tags in groups.items() for tag in tags.split()}


def unique(pairs):
    # Silently overwriting a duplicate JSON key can hide a second measurement.
    obj = {}
    for key, value in pairs:
        require(key not in obj, f"duplicate JSON key {key}")
        obj[key] = value
    return obj


def integrity(size, digest, label):
    require(type(size) is int and size >= 0, f"{label} byte count")
    require(isinstance(digest, str) and re.fullmatch("[0-9a-f]{64}", digest),
            f"{label} SHA-256")
    require((size == 0) == (digest == EMPTY), f"{label} empty stream digest")


def sources(programs):
    require(programs.keys() == VARIANTS.keys(), "missing or unexpected program")
    extensions = dict(zip(LANGUAGES, ("lsh", "c", "rs", "lua")))
    existing = {"wc": "native/apps/wc.lsh", "rle": "native/apps/rle_encode.lsh",
                "centroid": "native/mnist/centroid.lsh"}
    for program, info in programs.items():
        files = info["sources"]
        require(set(files) == set(LANGUAGES), f"{program} source languages")
        for lang, item in files.items():
            path = f"bench/programs/{program}.{extensions[lang]}"
            if lang == "leash":
                path = existing.get(program, path)
            require(path == item["path"], f"{program} {lang} source path")
            source = (ROOT / path).read_bytes()
            require(sha256(source).hexdigest() == item["sha256"] and len(source) == item["bytes"]
                    and len(source.splitlines()) == item["lines"],
                    f"{program} {lang} source changed")
            if lang == "leash":
                budget = int(re.search(rb"budget (\d+);", source)[1])
                bound = info["leash_bound"]
                require(info["budget"] == budget and (bound is None or
                        (type(bound) is int and 0 < bound <= budget)), f"{program} bound")


def cases(entries, programs):
    require(entries.keys() == labels(VARIANTS), "incomplete runtime matrix")
    for label, case in entries.items():
        require(label.startswith(case["program"] + "/") and label.split("/", 1)[1],
                f"{label} program mismatch")
        for side in ("input", "output"):
            integrity(case[side + "_bytes"], case[side + "_sha256"], f"{label} {side}")
        require(type(case["units"]) is int and case["units"] > 0 and
                isinstance(case["unit"], str) and case["unit"], f"{label} workload units")
        info = programs[case["program"]]
        work = case["leash_ticks"]
        require(type(work) is int and 0 < work <= (info["leash_bound"] or info["budget"]),
                f"{label} work outside limit")


def checks(rows):
    expected = {}
    seen = set()
    for row in rows:
        label, lang = row["case"], row["language"]
        key = label, lang
        require(label.split("/", 1)[0] in VARIANTS and lang in LANGUAGES and key not in seen,
                f"unexpected or duplicate check {key}")
        seen.add(key)
        outcome = (row["expected_exit"], row["expected_bytes"], row["expected_sha256"])
        require(type(outcome[0]) is int and outcome[0] == INVALID.get(label, 0), f"{label} expected exit")
        require(not outcome[0] or outcome[1] == 0, f"{label} nonempty output on failure")
        integrity(outcome[1], outcome[2], label)
        require(outcome == expected.setdefault(label, outcome), f"{label} inconsistent reference")
        integrity(row["bytes"], row["sha256"], str(key))
        require(type(row["exit"]) is int and (row["exit"], row["bytes"], row["sha256"]) == outcome,
                f"{label} {lang} incorrect edge result")
    require(expected.keys() == labels(EDGES) and len(seen) == len(expected) * len(LANGUAGES),
            "incomplete edge checks")
    return expected


def validate_csv(file, entries, rounds, build=False):
    """Reconstruct the balanced four-language order, including each warmup."""
    with file.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        require(reader.fieldnames == COLUMNS, f"{file.name} columns")
        for case_index, (label, info) in enumerate(entries.items()):
            samples = {lang: [] for lang in LANGUAGES}
            for r in range(rounds + 1):
                for position, offset in enumerate((0, 1, 3, 2)):
                    lang = LANGUAGES[(offset + case_index + max(r - 1, 0)) % 4]
                    key = (label, str(r), str(position), lang)
                    row = next(reader, None)
                    where = f"{file.name} row {reader.line_num} {key}"
                    require(row is not None and None not in row and
                            tuple(row[col] for col in COLUMNS[:4]) == key, where + " order")
                    for field in METRICS:
                        require(re.fullmatch("[0-9]+", row[field]), f"{where} invalid {field}")
                    wall, size = int(row["wall_ns"]), int(row["bytes"])
                    require(wall > 0 and int(row["exit"]) == 0, where + " exit or duration")
                    integrity(size, row["sha256"], where)
                    if build:
                        require(size > 0, where + " empty build")
                        if lang == "lua":
                            src = info["sources"]["lua"]
                            require((size, row["sha256"]) == (src["bytes"], src["sha256"]),
                                    where + " Lua source digest")
                    else:
                        require((size, row["sha256"]) == (info["output_bytes"], info["output_sha256"]),
                                where + " output differs from reference")
                    if r:
                        samples[lang].append(wall)
            if not build:
                medians = {lang: median(times) for lang, times in samples.items()}
                require(info["median_ns"] == medians, f"{label} runtime medians")
        require(next(reader, None) is None, f"{file.name} unexpected extra row")


def replay(folder: Path) -> dict:
    """Verify every saved measurement, then return its benchmark manifest."""
    folder = Path(folder)
    try:
        report = json.loads((folder / "bench.json").read_bytes(), object_pairs_hook=unique)
        require(report["schema"] == "leash-bench-1" and report["languages"] == LANGUAGES,
                "unexpected schema or language order")
        require(report["rounds"] == 8 and report["build_rounds"] == 4, "unexpected round count")
        require(report["environment"]["affinity_count"] == 1, "expected single-CPU affinity")
        sources(report["programs"])
        cases(report["cases"], report["programs"])
        checks(report["checks"])
        validate_csv(folder / "trials.csv", report["cases"], report["rounds"])
        validate_csv(folder / "builds.csv", report["programs"], report["build_rounds"], build=True)
        return report
    except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError, csv.Error) as exc:
        raise ValueError(f"{folder}: {exc}") from exc


def comparable(report):
    """Allow compiler, timing, binary and host differences between archives."""
    workloads = {name: tuple(item[key] for key in CASE_KEYS)
                 for name, item in report["cases"].items()}
    programs = {(name, lang): (src["path"], src["sha256"])
                for name, item in report["programs"].items()
                for lang, src in item["sources"].items()}
    bounds = {name: info["leash_bound"] for name, info in report["programs"].items()}
    return workloads, programs, bounds, checks(report["checks"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", type=Path, nargs="*")
    folders = parser.parse_args().folders
    if not folders:
        folders = [ARCHIVE / "local"]
        if (ARCHIVE / "hosted").exists():
            folders.append(ARCHIVE / "hosted")
    reference = None
    for folder in folders:
        report = replay(folder)
        current = comparable(report)
        if reference is not None:
            require(reference == current, f"{folder}: workload, reference or source mismatch")
        reference = current
        print(f"{folder.name} verified {len(report['cases'])} cases, 720 launches, "
              f"200 build rows and {len(report['checks'])} edge checks")
    if len(folders) > 1:
        print("All archives agree on source, input and reference output digests.")


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        sys.exit(f"REJECT {exc}")
