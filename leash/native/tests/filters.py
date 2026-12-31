"""Run the Leash 1 planner, interpreter and Leash 2 native lowering on all bytes."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from check_plan import evaluate, parse_source

PLANNER = ROOT / "build/leash"
COMPILER = [sys.executable, "-B", ROOT / "native/leashc.py"]
DOMAIN = bytes(range(256))

# Local table limits force the named implementation. Runs have two code paths.
CASES = (
    ("direct", 0, "add -4\ninvert\nquantize 3\nmuldiv 5 4\nclip 20 240\nthreshold 122"),
    ("lut", 256, "clip 0 213\nquantize 4"),
    ("prefix", 8, "quantize 32\nadd 100\ninvert"),
    ("offset", 17, "add 1\nquantize 16\ninvert\nmuldiv 7 8\nadd 8"),
    ("runs", 5, "add 2\ninvert\nclip 98 100\nmuldiv 3 2\ninvert\nadd -2"),
    ("runs", 1, "invert\nthreshold 0\nadd -12"),
    ("threshold", 0, "add 4\nclip 16 239\nmuldiv 9 8\nthreshold 147"),
)

STREAM = """budget 100000;
use input;
use output;
filter tone;
fn main() -> int {
    let x: int = read();
    while (x != -1) {
        write(tone(x));
        x = read();
    }
    return 0;
}
"""


def invoke(work, name, cmd, data=b"", code=0, error=""):
    env = {**os.environ, "TMPDIR": str(work), "PYTHONDONTWRITEBYTECODE": "1"}
    result = subprocess.run(cmd, input=data, capture_output=True, env=env,
                            cwd=work, timeout=30)
    stderr = result.stderr.decode("utf-8", "replace")
    if result.returncode != code or error not in stderr:
        raise RuntimeError(f"{name}: {cmd} exited {result.returncode}, expected {code} "
                           f"with diagnostic {error!r}. stderr={stderr[:1500]!r}")
    return result.stdout


def compare(name, got, expected):
    if len(got) != len(expected):
        raise RuntimeError(f"{name}: received {len(got)} bytes, expected {len(expected)}")
    for x, (a, b) in enumerate(zip(got, expected)):
        if a != b:
            raise RuntimeError(f"{name}: input {x} produced {a}, expected {b}")


def exercise(work):
    src, plan, app = work / "tone.leash", work / "tone.json", work / "app.lsh"
    exe = work / "app"
    binding = ["--filter", "tone", src, plan]
    build = [*COMPILER, "build", app, "-o", exe, *binding]
    app.write_text(STREAM, encoding="ascii")
    records = []
    for kind, table, body in CASES:
        case = f"{kind}, table cap {table}"
        src.write_text(f"leash 1\npixels 256\nsteps 65536\ntable {table}\n"
                       f"effects none\n{body}\n", encoding="ascii")
        plan.write_bytes(invoke(work, case, [PLANNER, "plan", src]))
        p = json.loads(plan.read_bytes())
        if p["kind"] != kind:
            raise RuntimeError(f"{case}: planner selected {p['kind']}")
        parsed = parse_source(src)
        expected = bytes(evaluate(parsed["ops"], x) for x in DOMAIN)
        cpp = invoke(work, case, [PLANNER, "run", src, plan], DOMAIN)
        compare(case + " C++", cpp, expected)
        invoke(work, case, build)
        native = invoke(work, case, [exe], DOMAIN)
        compare(case + " native", native, expected)

        # Unlike v1's buffered CLI, a streaming program can emit a valid prefix
        # before discovering that a later call exceeds the imported pixel limit.
        prefix = invoke(work, case, [exe], DOMAIN + b"x", 70, "filter pixel limit exceeded")
        compare(case + " before limit", prefix, expected)
        records.append({"kind": kind, "source": body.splitlines(), "table_bytes": p["table_bytes"],
                        "steps_per_pixel": p["steps_per_pixel"], "exact_matches": len(native),
                        "output_sha256": hashlib.sha256(native).hexdigest(),
                        "pixel_257_exit": 70})

    # The final threshold fixture has a validly typed but now incorrect mapping.
    wrong = work / "changed.json"
    wrong.write_text(json.dumps(p | {"threshold": p["threshold"] + 1}), encoding="ascii")
    invoke(work, "altered plan", [*COMPILER, "check", app, "--filter", "tone", src, wrong],
           code=1, error="input 127 gives")
    invoke(work, "missing binding", [*COMPILER, "check", app],
           code=1, error="supply --filter")

    # A write and a return cost two statements. The threshold costs three extra
    # ticks. At three total ticks, evaluation fails before write() can run.
    for name, x, budget, error in (
        ("exact work", 127, 5, ""),
        ("work exhausted", 127, 3, "work budget exhausted"),
        ("negative input", -1, 5, "index out of bounds"),
        ("oversized input", 256, 5, "index out of bounds"),
    ):
        app.write_text(f"budget {budget}; use output; filter tone;\n"
                       f"fn main() -> int {{ write(tone({x})); return 0; }}\n", encoding="ascii")
        invoke(work, name, build)
        got = invoke(work, name, [exe], code=70 if error else 0, error=error)
        compare(name, got, b"" if error else b"\xff")

    return {
        "verified": True,
        "reference": "Python source semantics vs C++ plan execution and compiled Leash 2",
        "kinds": len({r["kind"] for r in records}),
        "comparisons_per_backend": sum(r["exact_matches"] for r in records),
        "cases": records,
        "threshold_checks": {"changed_plan_exit": 1, "missing_filter_exit": 1,
                             "budget_5_exit": 0, "budget_3_exit": 70,
                             "input_minus_1_exit": 70, "input_256_exit": 70},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    out = parser.parse_args().out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    report = out / "mnist_bridge.json"
    report.write_text('{"verified":false}\n')
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        summary = exercise(Path(tmp))
    report.write_text(json.dumps(summary, indent=2) + "\n", encoding="ascii")
    print(f"Bridge OK: {summary['kinds']} plan families, {len(CASES)} cases, "
          f"{summary['comparisons_per_backend']} matching bytes per backend, "
          "plan rejection, input range, work and pixel caps checked.")


if __name__ == "__main__":
    main()
