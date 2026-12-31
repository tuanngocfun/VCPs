"""Independent enumeration for a controlled sweep, plus descriptive timing stats."""
import json
import subprocess
import tempfile
import sys
from itertools import product
from pathlib import Path
from statistics import median
from time import perf_counter_ns

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from check_plan import evaluate, parse_source, unique_fields, verify

OUT = ROOT / "results"
EXE = ROOT / "build/leash"
GRID = json.loads((ROOT / "config/study.json").read_text())
DOMAIN = bytes(range(256))


def feasible(source, truth):
    """Exhaust all power-of-two partitions, independently of C++ transition analysis."""
    fits = set()

    def admit(family, steps, size):
        if steps * source["pixels"] <= source["steps"] and size <= source["table"]:
            fits.add(family)

    admit("direct", len(source["ops"]) + 2, 0)
    admit("lut", 3, 256)
    changes = [x for x in range(1, 256) if truth[x] != truth[x-1]]
    if len(changes) == 1 and truth[0] == 0 and truth[-1] == 255:
        admit("threshold", 3, 0)
    admit("runs", 3 + 2 * len(changes).bit_length(), 2 * len(changes) + 1)
    for shift in range(1, 9):
        width = 2**shift
        for bias in range(width):
            size = 1 + (255 + bias) // width
            if size > source["table"]:
                continue
            # Reconstruct all slots from samples at each bucket's first in-range input.
            values = [truth[max(0, i * width - bias)] for i in range(size)]
            if all(values[(x + bias) // width] == truth[x] for x in DOMAIN):
                admit("offset" if bias else "prefix", 5 if bias else 4, size)
    return fits


def check_case(path, dest):
    source = parse_source(path)
    truth = bytes(evaluate(source["ops"], x) for x in DOMAIN)
    possible = feasible(source, truth)
    result = subprocess.run([EXE, "plan", path], capture_output=True, timeout=5)
    if result.returncode != (0 if possible else 3):
        raise RuntimeError(f"admission disagreement for {source}, {possible}, {result.stderr!r}")
    row = {"baseline": bool(possible - {"offset"}), "kind": "reject",
           "truth": list(truth), "feasible": sorted(possible)}
    if possible:
        dest.write_bytes(result.stdout)
        plan = json.loads(result.stdout, object_pairs_hook=unique_fields)
        verify(source, plan)
        got = subprocess.run([EXE, "run", path, dest], input=DOMAIN, check=True,
                             capture_output=True, timeout=5).stdout
        if got != truth or plan["kind"] not in possible:
            raise RuntimeError(f"incorrect plan execution for {source}")
        row.update({k: plan[k] for k in ("kind", "shift", "bias", "steps_per_pixel", "table_bytes")})
    return row


def summary(values):
    # Each series has 13 entries. Positions 3, 6 and 9 give the inclusive quartiles.
    if len(values) != 13 or min(values) <= 0:
        raise ValueError("invalid timing sample")
    ordered = sorted(values)
    return {"median": median(ordered), "q1": ordered[3], "q3": ordered[9]}


def main():
    OUT.mkdir(exist_ok=True)
    for name in ("aligned", "mask", "tone", "reject"):
        path = ROOT / "examples" / f"{name}.leash"
        row = check_case(path, OUT / f"{name}.json")
        result = subprocess.run([EXE, "explain", path], capture_output=True, timeout=5)
        if result.returncode != (3 if row["kind"] == "reject" else 0):
            raise RuntimeError(f"unexpected explain result for {name}")
        (OUT / f"{name}.txt").write_bytes(result.stdout)

    rows = []
    with tempfile.TemporaryDirectory(dir=ROOT / "build") as d:
        path = Path(d) / "case.leash"
        for q, a in product(GRID["quantize"], GRID["add"]):
            n = GRID["pixels"]
            body = "\n".join([f"add {a}", f"quantize {q}", *GRID["tail"]])
            path.write_text(f"leash 1\npixels {n}\nsteps {n * GRID['steps_per_pixel']}\n"
                            f"table {GRID['table_bytes']}\neffects none\n{body}\n")
            rows.append({"add": a, "quantize": q, **check_case(path, Path(d) / "plan.json")})
    (OUT / "grid.json").write_text(json.dumps(rows, separators=(",", ":")) + "\n")

    src = parse_source(ROOT / "examples/tone.leash")
    plan = json.loads((OUT / "tone.json").read_bytes())
    verify(src, plan)
    checks = []
    for _ in range(13):
        start = perf_counter_ns()
        for _ in range(10):
            verify(src, plan)
        checks.append((perf_counter_ns() - start) / 10000)
    timing = json.loads((OUT / "timing.json").read_text())
    report = {"cases": len(rows), "baseline": sum(row["baseline"] for row in rows),
              "accepted": sum(row["kind"] != "reject" for row in rows),
              "unit": "microseconds", "prepare": summary(timing["prepare"]),
              "check": summary(checks), "check_samples": checks,
              "timing": {str(b["pixels"]): {k: summary(v) for k, v in b.items() if k != "pixels"}
                         for b in timing["batches"]}}
    (OUT / "summary.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f"Admission at the same budgets: {report['baseline']} without offset, "
          f"{report['accepted']} with offset, {report['cases']} total.")
    print(f"Median planning + JSON {report['prepare']['median']:.2f} us, "
          f"checker on parsed objects {report['check']['median']:.2f} us.")
    print("Median kernel microseconds per call")
    for n, arms in report["timing"].items():
        print(n, "  ".join(f"{k} {v['median']:.3f}" for k, v in arms.items()))
    html = (ROOT / "benchmarks/demo.template.html").read_text()
    (OUT / "demo.html").write_text(html.replace("__GRID__", json.dumps(rows, separators=(",", ":")))
                                  .replace("__REPORT__", json.dumps(report)))


if __name__ == "__main__":
    main()
