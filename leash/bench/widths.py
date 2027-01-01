"""Follow-up on two layout-sensitive workloads. Keep the primary suite intact."""
import argparse
import csv
import json
import os
from pathlib import Path
from statistics import median
import subprocess

import compute
from fixtures import ROOT, sha
from paired import compiler_files
from replay import ARCHIVE, replay, unique
from study import (CC, FIELDS, LCA, RUSTC, journal, machine, record, require,
                   source, timed)

CASES = ("matmul/dense", "chase/wide")
CONFIGS = ("leash64", "c64", "rust64", "leash", "c", "rust")
# All matrix inputs are bytes. A complete dot product is <= 16,646,400.
# Links are validated indices into <= 1,048,576 entries. Totals stay i64.
EDITS = {
    ("matmul", "c"): [
        ("int64_t a[N][N], b[N][N], product", "int16_t a[N][N], b[N][N];\nstatic int32_t product"),
        ("int64_t matrix", "int16_t matrix"), ("int64_t scale", "int32_t scale")],
    ("matmul", "rust"): [
        ("Vec<[i64;", "Vec<[i16;"), ("i64::from(value)", "i16::from(value)"),
        ("0_i64", "0_i32"), ("let scale = a[i][k]", "let scale = i32::from(a[i][k])"),
        ("scale * b[k][j]", "scale * i32::from(b[k][j])")],
    ("chase", "c"): [("int64_t links", "int32_t links")],
    ("chase", "rust"): [
        ("0_i64; count", "0_i32; count"), ("*slot = value;", "*slot = value as i32;"),
        ("node = links[node as usize];", "node = i64::from(links[node as usize]);")],
}


def variant(name, config):
    lang = config.removesuffix("64")
    path = source(name, lang)
    text = path.read_text()
    for pattern, replace in EDITS.get((name, config), []):
        require(text.count(pattern) == 1, f"unexpected baseline source {pattern}")
        text = text.replace(pattern, replace)
    return lang, path.suffix, text.encode()


def schedule(index, r):
    # Balanced six-treatment design, twice through all positions after warmup.
    return [CONFIGS[(index + max(0, r-1) + offset) % 6] for offset in (0, 1, 5, 2, 4, 3)]


def run(out, baseline):
    os.environ.update(LC_ALL="C", CC="gcc", PYTHONDONTWRITEBYTECODE="1")
    work = out / "work"
    work.mkdir(parents=True, exist_ok=False)
    info = dict(environment=machine(), compiler=compiler_files(ROOT), sources={})
    subprocess.run([*CC, "bench/measure.c", "-o", work / "measure"], check=True)
    with (out / "trials.csv").open("w", newline="") as fp:
        writer = journal(fp)
        for program, tag, data, expected, _, _ in compute.cases():
            key = f"{program}/{tag}"
            if key not in CASES:
                continue
            ref = baseline["cases"][key]
            require(sha(data) == ref["input_sha256"] and sha(expected) == ref["output_sha256"], key)
            path = work / "input"
            path.write_bytes(data)
            for config in CONFIGS:
                lang, suffix, src = variant(program, config)
                target = work / f"{program}_{config}"
                target.with_suffix(suffix).write_bytes(src)
                info["sources"][target.name] = sha(src)
                flags = {"leash": [*LCA, "build"], "rust": RUSTC, "c": CC}[lang]
                if config == "leash64":
                    flags.append("--no-compact")
                subprocess.run([*flags, target.with_suffix(suffix), "-o", target], check=True)
            for r in range(13):
                for pos, config in enumerate(schedule(CASES.index(key), r)):
                    stats = timed(work, [work / f"{program}_{config}"], path)
                    output = (work / "stdout").read_bytes()
                    require(output == expected, f"{key} {r} {config} output")
                    record(writer, key, r, pos, config, stats, output)
    (out / "widths.json").write_text(json.dumps(info, indent=2) + "\n")


def verify(folder, baseline):
    medians = {}
    info = json.loads((folder / "widths.json").read_bytes(), object_pairs_hook=unique)
    require(info["environment"]["affinity_count"] == 1 and info["compiler"] == compiler_files(ROOT),
            "width control environment or compiler")
    with (folder / "trials.csv").open(newline="") as fp:
        rows = csv.DictReader(fp)
        require(rows.fieldnames == FIELDS, "trial columns")
        for i, key in enumerate(CASES):
            ref = baseline["cases"][key]
            times = {c: [] for c in CONFIGS}
            for config in CONFIGS:
                name = key.split("/")[0]
                require(info["sources"][f"{name}_{config}"] == sha(variant(name, config)[2]), "source changed")
            for r in range(13):
                for pos, config in enumerate(schedule(i, r)):
                    row = next(rows)
                    require([row[k] for k in FIELDS[:4]] == [key, str(r), str(pos), config]
                            and row["exit"] == "0" and int(row["wall_ns"]) > 0
                            and row["sha256"] == ref["output_sha256"]
                            and int(row["bytes"]) == ref["output_bytes"], "invalid trial")
                    if r:
                        times[config].append(int(row["wall_ns"]))
            medians[key] = {k: median(v) for k, v in times.items()}
        require(next(rows, None) is None, "extra trials")
    return info["environment"]["cpu"], medians


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--out", type=Path)
    group.add_argument("--replay", type=Path)
    args = parser.parse_args()
    folder = (args.out or args.replay).resolve()
    os.chdir(ROOT)
    manifest = replay(ARCHIVE / "local")
    if args.out:
        run(folder, manifest)
    cpu, medians = verify(folder, manifest)
    print(cpu, "median ms (12 measured launches, 1 warmup)")
    for key, values in medians.items():
        print(key, " ".join(f"{k}={v/1e6:.3f}" for k, v in values.items()))
