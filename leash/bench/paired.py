#!/usr/bin/env python3
"""Compare two native Leash compilers on identical programs and one logical CPU.

From leash/, run python3 -B bench/paired.py --baseline OLD/leash --out NEW_DIR
[--mnist INPUT1.U8]. Use the compiler at revision 8e23e3c as OLD. Archive
paired.json, trials.csv and io.csv. Check those via bench/paired.py --replay DIR.
The I/O experiment compares locked vs default stdio on the new compiler only.
"""
import argparse
import csv
import json
import os
from pathlib import Path
import platform
from statistics import geometric_mean
import subprocess
import sys

from fixtures import ROOT, cases, edges, sha
from replay import ARCHIVE, replay, unique
from study import CC, FIELDS, METRICS, PROGRAMS, ROUNDS, first, journal, record, require, source, ticks, timed
from summary import compare, distribution

PAIR = ("before", "after")
IO = ("locked", "after")
PROFILES = {"wc/large", "rle/alternating", "centroid/train-test"}


def machine():
    require(sys.platform == "linux", "Linux required")
    os.sched_setaffinity(0, {min(os.sched_getaffinity(0))})
    cpu = next((s.split(":", 1)[1].strip() for s in Path("/proc/cpuinfo").read_text().splitlines()
                if s.startswith("model name")), platform.machine())
    return dict(cpu=cpu, kernel=platform.release(), arch=platform.machine(),
                affinity_count=len(os.sched_getaffinity(0)), gcc=first("gcc", "--version"),
                python=platform.python_version(), libc=platform.libc_ver())


def compiler_files(root):
    files = [*sorted((root / "native").glob("*.py")), *sorted((root / "native").glob("*.h")),
             root / "tools/check_plan.py"]
    return {str(f.relative_to(root)): sha(f.read_bytes()) for f in files}


def build(work, compilers):
    subprocess.run([*CC, "bench/measure.c", "-o", work / "measure"], check=True)
    binaries = {}
    for name in PROGRAMS:
        src = source(name, "leash")
        for kind, root in compilers.items():
            cmd = [sys.executable, "-B", root / "native/leashc.py"]
            exe = work / f"{name}-{kind}"
            subprocess.run([*cmd, "build", src, "-o", exe], check=True)
            subprocess.run([*cmd, "build", "--meter", src, "-o", str(exe) + "-meter"], check=True)
            binaries[exe.name] = sha(exe.read_bytes())
        if any(label.startswith(name + "/") for label in PROFILES):
            generated, locked = work / f"{name}.c", work / f"{name}-locked"
            subprocess.run([sys.executable, "-B", ROOT / "native/leashc.py", "emit", src, "-o", generated],
                           check=True)
            require("LEASH_LOCKED_IO" in generated.read_text(), "missing locked I/O control")
            subprocess.run(["gcc", "-std=c11", "-O2", "-Werror=return-type", "-DLEASH_LOCKED_IO",
                            generated, "-o", locked], check=True)
            binaries[locked.name] = sha(locked.read_bytes())
    return binaries


def check_edges(work):
    results = []
    for name, tag, data, expected, status in edges():
        for kind in PAIR:
            p = subprocess.run([work / f"{name}-{kind}"], input=data, capture_output=True, timeout=60)
            require((p.returncode, p.stdout) == (status, expected), f"{name}/{tag} {kind} edge mismatch")
            results.append(dict(case=f"{name}/{tag}", language=kind, exit=p.returncode,
                                bytes=len(p.stdout), sha256=sha(p.stdout)))
    print(f"{len(results)} edge checks matched", flush=True)
    return results


def order(pair, i, r):
    return pair[::-1] if (i + max(r - 1, 0)) % 2 else pair


def measure(work, writer, i, label, pair, expected):
    name = label.split("/")[0]
    for r in range(ROUNDS + 1):
        for pos, kind in enumerate(order(pair, i, r)):
            stats = timed(work, [work / f"{name}-{kind}"], work / "input")
            output = (work / "stdout").read_bytes()
            record(writer, label, r, pos, kind, stats, output)
            require(output == expected, f"{label} {kind} round {r} mismatch")


def run(out, old, mnist, ref):
    os.environ.update(LC_ALL="C", CC="gcc", PYTHONDONTWRITEBYTECODE="1")
    compilers = {"before": old, "after": ROOT}
    files = {k: compiler_files(v) for k, v in compilers.items()}
    require(files["before"] != files["after"], "identical compiler sources")
    out.mkdir(parents=True, exist_ok=False)
    work = out / "work"
    work.mkdir()
    meta = machine()
    print(json.dumps(meta), flush=True)
    binaries = build(work, compilers)
    report = dict(schema="leash-paired-1", rounds=ROUNDS, environment=meta, compilers=files,
                  binaries=binaries, checks=check_edges(work), cases={})
    with (out / "trials.csv").open("w", newline="", buffering=1) as main, \
         (out / "io.csv").open("w", newline="", buffering=1) as profile:
        trials, io = journal(main), journal(profile)
        for i, (name, tag, data, expected, _, _) in enumerate(cases(work, mnist)):
            label = f"{name}/{tag}"
            require(label not in report["cases"], f"duplicate {label}")
            reference = ref["cases"][label]
            path = work / "input"
            path.write_bytes(data)
            row = dict(input_sha256=sha(data), output_sha256=sha(expected))
            require(all(v == reference[k] for k, v in row.items()), f"{label} fixture changed")
            row["leash_ticks"] = {k: ticks(work, f"{name}-{k}", path, expected, ref["programs"][name])
                                  for k in PAIR}
            require(set(row["leash_ticks"].values()) == {reference["leash_ticks"]}, f"{label} work changed")
            report["cases"][label] = row
            measure(work, trials, i, label, PAIR, expected)
            if label in PROFILES:
                measure(work, io, i, label, IO, expected)
            print(f"matched {label} bytes={len(expected)} ticks={reference['leash_ticks']}", flush=True)
    require(files == {k: compiler_files(v) for k, v in compilers.items()}, "compiler changed during run")
    (out / "paired.json").write_text(json.dumps(report, indent=2) + "\n")


def read_trials(path, pair, ref):
    results = {}
    with path.open(newline="") as f:
        reader = csv.DictReader(f)
        require(reader.fieldnames == FIELDS, f"{path} columns")
        for i, (label, spec) in enumerate(ref["cases"].items()):
            if pair == IO and label not in PROFILES:
                continue
            runs = {k: [] for k in pair}
            for r in range(ROUNDS + 1):
                for pos, kind in enumerate(order(pair, i, r)):
                    row = next(reader, None)
                    where = f"{path.name} row {reader.line_num}"
                    require(row and None not in row and
                            [row[k] for k in FIELDS[:4]] == [label, str(r), str(pos), kind], where + " order")
                    require(row["sha256"] == spec["output_sha256"] and
                            row["bytes"] == str(spec["output_bytes"]), where + " output")
                    stats = {k: int(row[k]) for k in METRICS + ["bytes"]}
                    require(stats["wall_ns"] > 0 and stats["exit"] == 0 and min(stats.values()) >= 0,
                            where + " metrics")
                    runs[kind].append(stats)
            a, b = (distribution(runs[k]) for k in pair)
            effect = compare(b, a)
            results[label] = effect
            print(f"{label:20} {pair[0]}={a['median_ns']/1e6:.3f}ms after={b['median_ns']/1e6:.3f}ms "
                  f"speedup={1/effect['ratio']:.3f}x wins={effect['wins']}/8 {effect['decision']}")
        require(next(reader, None) is None, f"{path.name} extra trial")
    return results


def verify(out, ref):
    report = json.loads((out / "paired.json").read_bytes(), object_pairs_hook=unique)
    require(report["schema"] == "leash-paired-1" and report["rounds"] == ROUNDS and
            report["environment"]["affinity_count"] == 1, "unexpected protocol")
    require(report["compilers"]["before"] != report["compilers"]["after"], "identical sources")
    expected = [dict(case=c["case"], language=k, exit=c["exit"], bytes=c["bytes"], sha256=c["sha256"])
                for c in ref["checks"] if c["language"] == "leash" for k in PAIR]
    require(report["checks"] == expected, "edge records")
    require(report["cases"].keys() == ref["cases"].keys(), "case coverage")
    for label, row in report["cases"].items():
        spec = ref["cases"][label]
        require(row["input_sha256"] == spec["input_sha256"] and row["output_sha256"] == spec["output_sha256"]
                and row["leash_ticks"] == dict.fromkeys(PAIR, spec["leash_ticks"]), f"{label} fixture or ticks")
    results = read_trials(out / "trials.csv", PAIR, ref)
    ratios = [geometric_mean(v["ratio"] for k, v in results.items() if k.startswith(p + "/")) for p in PROGRAMS]
    counts = {d: sum(v["decision"] == d for v in results.values()) for d in ("faster", "slower", "unclear")}
    print(f"Program-balanced speedup {1/geometric_mean(ratios):.4f}x, {counts}")
    print("Locked versus default I/O using the new compiler")
    read_trials(out / "io.csv", IO, ref)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--mnist", type=Path)
    parser.add_argument("--replay", type=Path)
    args = parser.parse_args()
    if args.replay and any((args.baseline, args.out, args.mnist)):
        parser.error("--replay takes only an archive directory")
    if not args.replay and not (args.out and args.baseline):
        parser.error("supply --baseline OLD/leash --out NEW_DIR or --replay DIR")
    folder = (args.replay or args.out).resolve()
    baseline = args.baseline.resolve() if args.baseline else None
    stream = args.mnist.resolve() if args.mnist else None
    os.chdir(ROOT)
    reference = replay(ARCHIVE / "local")
    if not args.replay:
        run(folder, baseline, stream, reference)
    verify(folder, reference)
