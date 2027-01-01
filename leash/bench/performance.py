"""Rebuild the paired comparisons alongside the new four-language results."""
import csv
import json
from pathlib import Path
from statistics import geometric_mean
import subprocess
import sys

import ablation
import widths
from fixtures import sha
from paired import compiler_files, verify
from replay import ARCHIVE, ROOT, comparable, replay, require
from summary import compare, distribution, groups, export

FAST = ARCHIVE.parent / "fast"
SIMD = ARCHIVE.parent / "simd"


def snapshot(folder):
    """The preceding compiler is pinned by its original measurement hashes."""
    return {path: digest for digest, path in (
        line.split() for line in (folder / "local/inputs.sha256").read_text().splitlines())
        if path.startswith("native/") and path.count("/") == 1}


def performance(out, study=SIMD):
    baseline = replay(ARCHIVE / "local")
    prior = FAST if study == SIMD else ARCHIVE
    current = export(study, out)
    with (out / "speedups.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["host", "experiment", "case", "baseline_ms", "optimized_ms",
                         "speedup", "faster_rounds", "slower_rounds", "verdict"])
        for host, data in current.items():
            directory = study / host
            require(comparable(replay(directory)) == comparable(baseline), "fixture or bound changed")
            folder = directory / "paired"
            verify(folder, baseline)
            report = json.loads((folder / "paired.json").read_bytes())
            files = report["compilers"]
            for key, where in (("before", prior), ("after", study)):
                expected = snapshot(where)
                expected["tools/check_plan.py"] = sha((ROOT / "tools/check_plan.py").read_bytes())
                require(files[key] == expected, f"{key} compiler differs from its snapshot")
            require(report["environment"]["cpu"] == data["environment"]["cpu"], "host mismatch")
            if study == SIMD:
                require(files["after"] == compiler_files(ROOT), "different optimized compiler")
            trials = groups(folder, "trials.csv")
            control = groups(folder, "io.csv")
            effects = {}
            for key, item in data["cases"].items():
                for name, records, other in (("compiler", trials, "before"), ("io", control, "locked")):
                    if key not in records:
                        continue
                    old = distribution(records[key][other])
                    new = distribution(records[key]["after"])
                    effect = compare(new, old)
                    writer.writerow([host, name, key, old["median_ns"]/1e6, new["median_ns"]/1e6,
                                     1/effect["ratio"], effect["wins"], effect["losses"], effect["decision"]])
                    if name == "compiler":
                        item["matched"] = dict(before=old, after=new, **effect)
                        effects[key] = effect
                    else:
                        item["io_speedup"] = 1/effect["ratio"]
            counts = {d: sum(e["decision"] == d for e in effects.values())
                      for d in ("faster", "slower", "unclear")}
            ratio = geometric_mean(geometric_mean(v["ratio"] for k, v in effects.items()
                                                  if k.startswith(p + "/")) for p in data["programs"])
            data["pairs"]["before"] = dict(ratio=ratio, counts=counts)
    if study == SIMD:
        controls(current, out, baseline)
        cpu, medians = widths.verify(SIMD / "local/widths", baseline)
        require(cpu == current["local"]["environment"]["cpu"], "width control host differs")
        for key, values in medians.items():
            current["local"]["cases"][key]["widths"] = values
    return current


def controls(current, out, baseline):
    layouts = {}
    for key, program in baseline["programs"].items():
        path = program["sources"]["leash"]["path"]
        layouts[key] = json.loads(subprocess.check_output(
            [sys.executable, "-B", "native/leashc.py", "layout", path], cwd=ROOT))
    (out / "layouts.json").write_text(json.dumps(layouts, indent=2) + "\n")
    with (out / "controls.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["host", "case", "config", "median_ms", "plain_over_config",
                         "faster_rounds", "decision", "bss_bytes", "text_bytes",
                         "packed_instructions", "binary_sha256"])
        for host, data in current.items():
            folder = SIMD / host / "controls"
            study = ablation.verify(folder, baseline)
            require(study["compiler"] == compiler_files(ROOT), "control compiler differs")
            require(study["environment"]["cpu"] == data["environment"]["cpu"], "control host differs")
            trials = groups(folder, "trials.csv")
            for program, layout in layouts.items():
                data["programs"][program]["layout"] = layout
            for key, case in study["cases"].items():
                samples = {k: distribution(v) for k, v in trials[key].items()}
                data["cases"][key]["controls"] = case["builds"]
                for name, info in case["builds"].items():
                    effect = compare(samples[name], samples["plain"])
                    writer.writerow([host, key, name, info["median_ns"] / 1e6, 1/effect["ratio"],
                                     effect["wins"], effect["decision"], info["bss_bytes"],
                                     info["text_bytes"], sum(info["packed"].values()), info["sha256"]])


if __name__ == "__main__":
    # The earlier optimization study remains independently reproducible.
    performance(Path(sys.argv[1]), FAST)
