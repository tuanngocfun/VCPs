#!/usr/bin/env python3
"""Linux native, Rust and Lua process benchmark. No timing without exact output."""
import argparse
import csv
import json
import os
from pathlib import Path
import platform
import re
from statistics import median
import subprocess
import sys

from fixtures import ROOT, cases, edges, sha

LANGS = ["leash", "c", "rust", "lua"]
EXT = dict(zip(LANGS, ("lsh", "c", "rs", "lua")))
PROGRAMS = ("wc", "rle", "hist", "matmul", "stencil", "chase", "fib", "sort", "centroid", "classify")
EXISTING = {"wc": "native/apps/wc.lsh", "rle": "native/apps/rle_encode.lsh",
            "centroid": "native/mnist/centroid.lsh"}
CC = ["gcc", "-std=c11", "-O2", "-Wall", "-Wextra", "-Werror"]
RUSTC = ["rustc", "--edition=2021", "-Copt-level=2", "-Cdebuginfo=0", "-Ccodegen-units=1"]
LCA = [sys.executable, "-B", "native/leashc.py"]
METRICS = "wall_ns user_us system_us maxrss_kib minor_faults major_faults voluntary involuntary exit".split()
FIELDS = ["case", "round", "position", "language", *METRICS, "bytes", "sha256"]
BUILD_ROUNDS, ROUNDS = 4, 8


def require(condition, what):
    if not condition:
        raise ValueError(what)


def first(*args):
    return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT).splitlines()[0]


def machine():
    require(sys.platform == "linux", "The wait4 timer requires Linux")
    allowed = os.sched_getaffinity(0)
    os.sched_setaffinity(0, {min(allowed)})
    cpu = next((s.split(":", 1)[1].strip() for s in Path("/proc/cpuinfo").read_text().splitlines()
                if s.startswith("model name")), platform.machine())
    return dict(cpu=cpu, kernel=platform.release(), arch=platform.machine(),
                affinity_count=len(os.sched_getaffinity(0)), gcc=first("gcc", "--version"),
                rust=first("rustc", "--version"), lua=first("lua5.4", "-v"), python=platform.python_version(),
                libc=platform.libc_ver(), flags=dict(c=CC, rust=RUSTC, lua=["lua5.4", "SOURCE"],
                leash=["python3", "-B", "native/leashc.py", "build", "SOURCE", "-o", "OUTPUT"]))


def order(i, r):
    # A four-treatment Williams design. Every position and every ordered
    # pair of consecutive treatments within a round occurs once per cycle.
    return [LANGS[(a + i + max(r - 1, 0)) % 4] for a in (0, 1, 3, 2)]


def source(program, lang):
    if lang == "leash" and program in EXISTING:
        return Path(EXISTING[program])
    return Path("bench/programs") / f"{program}.{EXT[lang]}"


def artifact(work, name, lang):
    return source(name, lang) if lang == "lua" else work / f"{name}-{lang}"


def compile_cmd(name, lang, work):
    src, binary = source(name, lang), artifact(work, name, lang)
    if lang == "lua":
        return ["luac5.4", "-p", src]
    if lang == "leash":
        return [*LCA, "build", src, "-o", binary]
    return [*(CC if lang == "c" else RUSTC), src, "-o", binary]


def run_cmd(work, name, lang):
    binary = artifact(work, name, lang)
    return ["lua5.4", binary] if lang == "lua" else [binary]


def timed(work, cmd, stdin=None):
    # Timer processes finish before reading the output, computing digests
    # or appending to the journal. Every row represents one fresh process.
    result = work / "timing.txt"
    with (stdin or Path(os.devnull)).open("rb") as inp, (work / "stdout").open("wb") as out:
        p = subprocess.run([work / "measure", result, *cmd], stdin=inp, stdout=out,
                           stderr=subprocess.PIPE, timeout=180)
    require(p.returncode == 0, f"timer failed {p.stderr[:300]!r}")
    stats = list(map(int, result.read_text().split()))
    require(len(stats) == len(METRICS), "invalid timer output")
    if stats[-1]:
        raise RuntimeError(f"command failed {cmd!r} exit={stats[-1]} {p.stderr[:900]!r}")
    require(not p.stderr, f"unexpected diagnostics for {cmd!r}: {p.stderr[:800]!r}")
    return dict(zip(METRICS, stats))


def journal(stream):
    writer = csv.DictWriter(stream, fieldnames=FIELDS, lineterminator="\n")
    writer.writeheader()
    return writer


def record(writer, name, r, position, lang, stats, payload):
    writer.writerow(dict(case=name, round=r, position=position, language=lang,
                         **stats, bytes=len(payload), sha256=sha(payload)))


def build_all(work, out):
    programs = {}
    with (out / "builds.csv").open("w", newline="", buffering=1) as fp:
        writer = journal(fp)
        for i, name in enumerate(PROGRAMS):
            sources = {}
            for lang in LANGS:
                path = source(name, lang)
                buf = path.read_bytes()
                sources[lang] = dict(path=str(path), sha256=sha(buf), bytes=len(buf),
                                     lines=len(buf.splitlines()))
            for r in range(BUILD_ROUNDS+1):
                for pos, lang in enumerate(order(i, r)):
                    binary = artifact(work, name, lang)
                    if lang != "lua":
                        binary.unlink(missing_ok=True)
                    stats = timed(work, compile_cmd(name, lang, work))
                    record(writer, name, r, pos, lang, stats, binary.read_bytes())
            # Independent Leash work measurements use a second executable.
            src = source(name, "leash")
            subprocess.run([*LCA, "build", "--meter", src, "-o", work / f"{name}-meter"], check=True)
            p = subprocess.run([*LCA, "bound", src], capture_output=True, text=True)
            require(p.returncode in (0, 4), f"bound checker: {p.stderr}")
            bound = json.loads(p.stdout)["work_bound"] if p.returncode == 0 else None
            programs[name] = dict(sources=sources, leash_bound=bound, reason=p.stderr.strip(),
                                  budget=int(re.search(r"budget (\d+);", src.read_text())[1]))
            print(f"built {name} on all four, static bound={bound}", flush=True)
    return programs


def edge_checks(work):
    checks = []
    for program, tag, data, expected, status in edges():
        for lang in LANGS:
            p = subprocess.run(run_cmd(work, program, lang), input=data, capture_output=True, timeout=60)
            row = dict(case=f"{program}/{tag}", language=lang, exit=p.returncode,
                       expected_exit=status, bytes=len(p.stdout), sha256=sha(p.stdout),
                       expected_bytes=len(expected), expected_sha256=sha(expected))
            require(p.returncode == status and p.stdout == expected, f"edge check {row} {p.stderr[:256]!r}")
            checks.append(row)
    print(f"{len(checks)} edge checks matched output and exit status", flush=True)
    return checks


def ticks(work, program, path, expected, info):
    with path.open("rb") as stream:
        p = subprocess.run([work / f"{program}-meter"], stdin=stream, capture_output=True, timeout=180)
    result = re.fullmatch(rb"LEASH_WORK=(\d+)\n", p.stderr)
    require(p.returncode == 0 and result and p.stdout == expected, f"{program} meter: {p.stderr[:240]!r}")
    count = int(result[1])
    require(0 < count <= (info["leash_bound"] or info["budget"]), f"{program} work outside bound")
    return count


def run(out, existing):
    os.chdir(ROOT)
    os.environ.update(LC_ALL="C", CC="gcc", PYTHONDONTWRITEBYTECODE="1")
    out.mkdir(parents=True, exist_ok=False)
    work = out / "work"
    work.mkdir()
    meta = machine()
    print(json.dumps(meta), flush=True)
    subprocess.run([*CC, "bench/measure.c", "-o", work / "measure"], check=True)
    programs = build_all(work, out)
    checks = edge_checks(work)
    report = dict(schema="leash-bench-1", languages=LANGS, cases={}, programs=programs,
                  checks=checks, rounds=ROUNDS, build_rounds=BUILD_ROUNDS, environment=meta)
    with (out / "trials.csv").open("w", newline="", buffering=1) as fp:
        writer = journal(fp)
        for i, (program, tag, data, expected, units, unit) in enumerate(cases(work, existing)):
            label = f"{program}/{tag}"
            require(label not in report["cases"], label)
            path = work / "input"
            path.write_bytes(data)
            (work / f"{program}-{tag}.expected").write_bytes(expected)
            count = ticks(work, program, path, expected, programs[program])
            times = {lang: [] for lang in LANGS}
            for r in range(ROUNDS+1):
                for pos, lang in enumerate(order(i, r)):
                    stats = timed(work, run_cmd(work, program, lang), path)
                    output = (work / "stdout").read_bytes()
                    record(writer, label, r, pos, lang, stats, output)
                    require(output == expected, f"{lang} {label} round {r} output mismatch")
                    if r:
                        times[lang].append(stats["wall_ns"])
            medians = {lang: median(samples) for lang, samples in times.items()}
            report["cases"][label] = dict(program=program, input_bytes=len(data), input_sha256=sha(data),
                output_bytes=len(expected), output_sha256=sha(expected), units=units, unit=unit,
                median_ns=medians, leash_ticks=count)
            print(f"{label:18} " + " ".join(f"{k}={t/1e6:.3f}ms" for k,t in medians.items()) +
                  f"  matched={len(expected)} bytes ticks={count}", flush=True)
    require(len(report["cases"]) == 20, "incomplete suite")
    (out / "bench.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "build/bench")
    parser.add_argument("--mnist", type=Path, help="optional prebuilt checked one-pass binary stream")
    args = parser.parse_args()
    run(args.out.resolve(), args.mnist.resolve() if args.mnist else None)
