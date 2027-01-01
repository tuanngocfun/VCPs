#!/usr/bin/env python3
"""Single-CPU 2x2 experiment for array compaction and explicit SIMD.

Run from leash/ with --out NEW_DIR [--mnist input1.u8]. Archive ablation.json
and trials.csv together. Replay their consistency with --replay DIR.
Static integer instruction counts describe emitted code. Neither disassembly
nor CPU feature exposure determines which paths ran or how many cache misses
occurred. GCC can still auto-vectorize builds with --no-simd.
"""
import argparse
from collections import Counter
import csv
from itertools import chain, islice
import json
import os
from pathlib import Path
import re
from statistics import median
import subprocess

import compute
from fixtures import ROOT, mnist, sha
from paired import compiler_files, machine
from replay import ARCHIVE, replay, unique
from study import (CC, FIELDS, LANGS, LCA, METRICS, ROUNDS, first, journal,
                   order, record, require, source, ticks, timed)
from summary import compare, distribution


FLAGS = {"plain": ["--no-compact", "--no-simd"], "simd": ["--no-compact"],
         "compact": ["--no-simd"], "default": []}
CASES = ("matmul/dense", "stencil/smooth", "centroid/train-test", "classify/predict")
# Selected x86 packed integer arithmetic mnemonics, excluding scalar floating
# point and vector-register moves. Include SSE and AVX encodings.
PACKED = re.compile(r"v?p(?:add|sub|mul|madd|avg|abs|min|max|sad)[a-z0-9]+")


def schedule(index, round_id):
    # Reuse the four-language Williams order with these four treatments.
    mapping = dict(zip(LANGS, FLAGS))
    return [mapping[lang] for lang in order(index, round_id)]


def environment():
    meta = machine()
    require(meta["arch"] in ("x86_64", "i686"), "x86 binutils required")
    cpu = min(os.sched_getaffinity(0))
    sections = Path("/proc/cpuinfo").read_text().split("\n\n")
    fields = next(dict(line.split(":", 1) for line in block.splitlines() if ":" in line)
                  for block in sections if re.search(rf"^processor\s*:\s*{cpu}\s*$", block, re.M))
    flags = next(v for k, v in fields.items() if k.strip() == "flags").split()
    meta.update(cpu_features={k: k in flags for k in ("sse2", "sse4_1", "avx", "avx2", "avx512f")},
                objdump=first("objdump", "--version"), size=first("size", "--version"))
    return meta


def inspect(exe):
    sizes = subprocess.check_output(["size", "-B", "-d", exe], text=True)
    text, data, bss = map(int, sizes.splitlines()[1].split()[:3])
    asm = subprocess.check_output(["objdump", "-d", "--no-show-raw-insn", exe], text=True)
    instructions = re.findall(r"^\s*[0-9a-f]+:\s+([a-z0-9]+)", asm, re.M)
    require(instructions, f"{exe.name}: unrecognized objdump format")
    counts = Counter(m for m in instructions if PACKED.fullmatch(m))
    return dict(text_bytes=text, data_bytes=data, bss_bytes=bss, packed=dict(sorted(counts.items())),
                sha256=sha(exe.read_bytes()))


def compiler():
    return {**compiler_files(ROOT),
            **{str(p.relative_to(ROOT)): sha(p.read_bytes()) for p in sorted((ROOT / "native").glob("*.h"))}}


def run(out, existing, reference):
    os.environ.update(LC_ALL="C", CC="gcc", PYTHONDONTWRITEBYTECODE="1")
    out.mkdir(parents=True, exist_ok=False)
    work = out / "work"
    work.mkdir()
    report = dict(schema="leash-ablation-1", environment=environment(), rounds=ROUNDS,
                  configurations=FLAGS, compiler=compiler(), cases={})
    print(json.dumps(report["environment"]), flush=True)
    subprocess.run([*CC, "bench/measure.c", "-o", work / "measure"], check=True)
    fixtures = chain(islice(compute.cases(), 2), mnist(work, existing))
    with (out / "trials.csv").open("w", newline="", buffering=1) as fp:
        writer = journal(fp)
        for index, (name, tag, data, expected, _, _) in enumerate(fixtures):
            label = f"{name}/{tag}"
            require(label == CASES[index], "fixture order changed")
            case = reference["cases"][label]
            entry = dict(input_sha256=sha(data), output_sha256=sha(expected))
            require(all(case[k] == v for k, v in entry.items()), f"{label} reference changed")
            report["cases"][label] = entry
            entry["builds"] = {}
            path = work / "input"
            path.write_bytes(data)
            for key, flags in FLAGS.items():
                binary = work / f"{name}-{key}"
                cmd = [*LCA, "build", *flags, source(name, "leash")]
                subprocess.run([*cmd, "-o", binary], check=True)
                subprocess.run([*cmd, "--meter", "-o", str(binary) + "-meter"], check=True)
                count = ticks(work, binary.name, path, expected, reference["programs"][name])
                require(count == case["leash_ticks"], f"{label} {key} work changed")
                entry["builds"][key] = dict(**inspect(binary), leash_ticks=count)
            samples = {key: [] for key in FLAGS}
            for r in range(ROUNDS + 1):
                for pos, key in enumerate(schedule(index, r)):
                    stats = timed(work, [work / f"{name}-{key}"], path)
                    output = (work / "stdout").read_bytes()
                    record(writer, label, r, pos, key, stats, output)
                    require(output == expected, f"{label} {key} round {r} output mismatch")
                    if r:
                        samples[key].append(stats["wall_ns"])
            for key, times in samples.items():
                entry["builds"][key]["median_ns"] = median(times)
            print(f"matched {label} bytes={len(expected)} ticks={case['leash_ticks']}", flush=True)
    require(report["compiler"] == compiler(), "compiler changed during experiment")
    (out / "ablation.json").write_text(json.dumps(report, indent=2) + "\n")


def verify(out, reference):
    report = json.loads((out / "ablation.json").read_bytes(), object_pairs_hook=unique)
    require(report["schema"] == "leash-ablation-1" and report["rounds"] == ROUNDS
            and report["environment"]["affinity_count"] == 1 and report["configurations"] == FLAGS
            and set(report["cases"]) == set(CASES), "unexpected ablation protocol")
    print("Wall medians in ms, static BSS bytes and selected packed instructions in the executable")
    print("Speedup = control median / default median. Wins compare default against control.")
    with (out / "trials.csv").open(newline="") as fp:
        rows = csv.DictReader(fp)
        require(rows.fieldnames == FIELDS, "unexpected columns")
        for index, label in enumerate(CASES):
            info, case = report["cases"][label], reference["cases"][label]
            require(set(info["builds"]) == set(FLAGS) and all(
                info[k] == case[k] for k in ("input_sha256", "output_sha256")), f"{label} fixtures")
            runs = {key: [] for key in FLAGS}
            for r in range(ROUNDS + 1):
                for pos, key in enumerate(schedule(index, r)):
                    row = next(rows, None)
                    where = f"ablation trial line {rows.line_num}"
                    require(row and None not in row and [row[k] for k in FIELDS[:4]]
                            == [label, str(r), str(pos), key], where + " order")
                    require(row["sha256"] == case["output_sha256"] and row["bytes"] == str(case["output_bytes"]),
                            where + " output")
                    stats = {k: int(row[k]) for k in METRICS + ["bytes"]}
                    require(min(stats.values()) >= 0 and stats["exit"] == 0 and stats["wall_ns"] > 0,
                            where + " metrics")
                    runs[key].append(stats)
            samples = {key: distribution(records) for key, records in runs.items()}
            for key, sample in samples.items():
                build = info["builds"][key]
                require(build["median_ns"] == sample["median_ns"] and build["leash_ticks"] == case["leash_ticks"]
                        and re.fullmatch("[0-9a-f]{64}", build["sha256"])
                        and all(type(build[f]) is int and build[f] >= 0 for f in ("bss_bytes", "data_bytes", "text_bytes"))
                        and all(PACKED.fullmatch(m) and type(n) is int and n > 0 for m, n in build["packed"].items()),
                        f"{label} {key} build record")
                effect = compare(samples["default"], sample)
                suffix = (f"speedup={1/effect['ratio']:.3f}x wins={effect['wins']}/8 {effect['decision']}"
                          if key != "default" else "")
                print(f"{label:20} {key:7} {sample['median_ns']/1e6:8.3f}ms "
                      f"BSS={build['bss_bytes']} packed={sum(build['packed'].values())} {suffix}".rstrip())
        require(next(rows, None) is None, "unexpected extra measurements")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--out", type=Path)
    mode.add_argument("--replay", type=Path)
    parser.add_argument("--mnist", type=Path)
    args = parser.parse_args()
    if args.replay and args.mnist:
        parser.error("--mnist requires --out")
    directory = (args.replay or args.out).resolve()
    stream = args.mnist.resolve() if args.mnist else None
    os.chdir(ROOT)
    baseline = replay(ARCHIVE / "local")
    if args.out:
        run(directory, stream, baseline)
    verify(directory, baseline)
