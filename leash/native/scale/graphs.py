"""Measure analysis on compact programs with exponentially many calls."""
import json
from pathlib import Path
from statistics import median
import subprocess
import sys
from time import perf_counter_ns

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "native"))
from bounds import analyze
from frontend import Checker, Parser


def graph(depth):
    # f0 has one return. Each additional level executes two calls inside
    # one return. The root is main and there are depth edges to each leaf.
    lines = ["budget 1000000000000;", "fn f0() -> int { return 0; }"]
    for i in range(1, depth + 1):
        name = "main" if i == depth else "f" + str(i)
        lines.append(f"fn {name}() -> int {{ return f{i-1}() + f{i-1}(); }}")
    return "\n".join(lines) + "\n"


def study(work):
    records = []
    for depth in (4, 8, 12, 16, 24, 32, 38, 39):
        source = graph(depth)
        program = Parser(source).program()
        Checker(program).check()
        timings = []
        for repeat in range(12):
            start = perf_counter_ns()
            report = analyze(program, {})
            elapsed = perf_counter_ns() - start
            if repeat:
                timings.append(elapsed)
        expected = 2**(depth + 1) - 1
        if (report["work_bound"] != expected or report["proven"] != (expected <= program.budget)
                or report["call_depth_bound"] != depth + 1 or len(report["functions"]) != depth + 1):
            raise RuntimeError(f"incorrect summary at depth {depth}")
        dynamic = None
        if depth <= 16:
            path, binary = work / f"graph{depth}.lsh", work / f"graph{depth}"
            path.write_text(source, encoding="ascii")
            subprocess.run([sys.executable, "-B", "native/leashc.py", "build", "--meter",
                            "--require-bound", path, "-o", binary], check=True, cwd=ROOT, timeout=60)
            proc = subprocess.run([binary], check=True, capture_output=True, timeout=30)
            if proc.stderr != f"LEASH_WORK={expected}\n".encode():
                raise RuntimeError(f"incorrect execution at depth {depth}: {proc.stderr!r}")
            dynamic = expected
        records.append({"functions": depth + 1, "source_bytes": len(source),
                        "predicted_calls": expected, "measured_ticks": dynamic,
                        "fits_budget": report["proven"], "analysis_ns": timings,
                        "median_analysis_ns": median(timings)})
        print(f"{depth+1} functions -> {expected} calls, metered={dynamic}, fits={report['proven']}")
    return records


if __name__ == "__main__":
    out = Path(sys.argv[1]).resolve()
    work = out / "work"
    work.mkdir(exist_ok=True, parents=True)
    (out / "graphs.json").write_text(json.dumps(study(work), indent=2) + "\n")
