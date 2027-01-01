"""Rebuild the paired comparisons alongside the new four-language results."""
import csv
import json
from statistics import geometric_mean

from paired import verify, compiler_files
from replay import ARCHIVE, ROOT, comparable, replay, require
from summary import compare, distribution, groups, export

FAST = ARCHIVE.parent / "fast"


def performance(out):
    baseline = replay(ARCHIVE / "local")
    current = export(FAST, out)
    with (out / "speedups.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["host", "experiment", "case", "baseline_ms", "optimized_ms",
                         "speedup", "faster_rounds", "slower_rounds", "verdict"])
        for host, data in current.items():
            directory = FAST / host
            require(comparable(replay(directory)) == comparable(baseline), "fixture or bound changed")
            folder = directory / "paired"
            verify(folder, baseline)
            report = json.loads((folder / "paired.json").read_bytes())
            files = report["compilers"]
            require(files["after"] == compiler_files(ROOT), "different optimized compiler")
            original = {path: digest for digest, path in (
                row.split() for row in (ARCHIVE / "local/inputs.sha256").read_text().splitlines())}
            for path, digest in original.items():
                if path.startswith("native/") and path.count("/") == 1:
                    require(files["before"][path] == digest, f"unexpected baseline {path}")
            require(report["environment"]["cpu"] == data["environment"]["cpu"], "host mismatch")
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
    return current
