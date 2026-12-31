"""Compare selection policies over the same canonical Leash menus.

Each source processes 256 pixels. All work figures are abstract steps for the
whole pool. A claim concerns the declared menu and payload accounting only.
"""

import json
import subprocess
import sys
import tempfile
from collections import Counter
from itertools import permutations, product
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from check_plan import evaluate, parse_source, require, unique_fields
from check_pool import menu, totals, verify_pool

EXE = ROOT / "build/leash-pool"
OUT = ROOT / "results"
PIXELS = 256
HEADER = f"leash 1\npixels {PIXELS}\nsteps {20 * PIXELS}\ntable 256\neffects none\n"
KIND_ORDER = ("direct", "lut", "prefix", "offset", "runs", "threshold")


def cases():
    def tone(i, final=8):
        return HEADER + f"add {i}\nquantize 16\ninvert\nmuldiv 7 8\nadd {final}\n"

    tones = [tone(i) for i in range(6)]
    yield "tones", 17, tones
    # Match the instruction count in the control and the intervention. Only
    # entry zero of the last shifted table changes from 231 to 230.
    yield "matched", 17, [s + "clip 0 231\n" for s in tones]
    yield "one-byte", 17, [s + f"clip 0 {230 if i == 5 else 231}\n"
                           for i, s in enumerate(tones)]
    yield "distinct", 17, [tone(i, 8 + i) for i in range(6)]
    yield "masks", 3, [HEADER + f"add 4\nclip 16 239\nmuldiv 9 8\nthreshold {t}\nadd -1\n"
                       for t in (76, 75)]


def private_best(menus, cap):
    """Charge each plan separately even if its table occurs elsewhere."""
    candidates = ((sum(p["worst_steps"] for p in plans),
                   sum(p["table_bytes"] for p in plans)) for plans in product(*menus))
    steps, size = min((w, b) for w, b in candidates if b <= cap)
    return {"steps": steps, "bytes": size}


def greedy_steps(menus, cap):
    """Use the native local ranking among choices that still fit. Never backtrack."""
    def rank(p):
        return p["worst_steps"], p["table_bytes"], KIND_ORDER.index(p["kind"])

    ranked = [sorted(options, key=rank) for options in menus]
    counts = Counter()
    for order in permutations(ranked):
        picked = []
        for options in order:
            # Full payload equality permits zero incremental cost. Direct
            # interpretation always fits for these particular sources.
            picked.append(next(p for p in options if totals([*picked, p])[0] <= cap))
        counts[totals(picked)[1]] += 1
    return dict(sorted(counts.items()))


def measure(paths, sources, cap, prefix):
    flags = ["--prefix-sharing"] if prefix else []

    def checked(limit):
        raw = subprocess.check_output([EXE, *flags, str(cap), str(limit), *paths],
                                      timeout=60)
        claim = json.loads(raw, object_pairs_hook=unique_fields)
        verify_pool(sources, cap, limit, claim, prefix_sharing=prefix)
        path = paths[0].parent / "checked.json"
        path.write_bytes(raw)
        output = subprocess.run([EXE, *flags, "--run", path, str(cap), str(limit), *paths],
                                input=bytes(range(256)) * len(sources),
                                timeout=30, capture_output=True)
        if claim["choice"] is None:
            require(output.returncode == 3 and output.stdout == b"", "expected refusal to execute")
        else:
            expected = bytes(evaluate(s["ops"], x) for s in sources for x in range(256))
            require(output.returncode == 0 and output.stdout == expected, "wrong pooled output")
        return claim

    # Ask for the best work at this cap before setting a tight work budget.
    broad = checked(sum(s["steps"] for s in sources))
    best = broad["worst_steps"]
    require(best is not None and best > 0, "expected a feasible direct plan")
    positive = checked(best)
    negative = checked(best - 1)
    require(positive["choice"] is not None and negative["choice"] is None,
            "work boundary did not separate feasible and infeasible claims")
    summary = {"steps": best, "bytes": positive["table_bytes"],
               "kinds": [p["kind"] for p in positive["choice"]],
               "frontier": positive["frontier"]}
    return summary, {"positive": positive, "negative": negative}


def main():
    summary, claims = {}, {}
    with tempfile.TemporaryDirectory(dir=ROOT / "build") as tmp:
        for name, cap, programs in cases():
            paths = [Path(tmp) / f"{i}.leash" for i in range(len(programs))]
            for path, program in zip(paths, programs):
                path.write_text(program, encoding="ascii")
            sources = [parse_source(path) for path in paths]
            menus = [menu(s) for s in sources]
            row = {"byte_limit": cap, "private": private_best(menus, cap),
                   "greedy_step_counts": greedy_steps(menus, cap)}
            record = {"programs": programs}
            for policy in ("exact", "prefix-sharing"):
                row[policy], record[policy] = measure(paths, sources, cap,
                                                      policy == "prefix-sharing")
            require(row["prefix-sharing"]["steps"] <= row["exact"]["steps"]
                    <= min(row["private"]["steps"], min(row["greedy_step_counts"])),
                    "shared optimum inconsistent with baseline choices")
            summary[name], claims[name] = row, record
            print(name, "private", row["private"]["steps"], "exact", row["exact"]["steps"],
                  "prefix-sharing", row["prefix-sharing"]["steps"],
                  "greedy steps and counts", row["greedy_step_counts"])

    OUT.mkdir(exist_ok=True)
    template = (ROOT / "benchmarks/frontier.template.html").read_text(encoding="utf-8")
    (OUT / "frontier.html").write_text(template.replace("__POOLS__", json.dumps(summary)),
                                       encoding="utf-8")
    (OUT / "pools.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="ascii")
    (OUT / "claims.json").write_text(json.dumps(claims, separators=(",", ":")) + "\n",
                                     encoding="ascii")


if __name__ == "__main__":
    main()
