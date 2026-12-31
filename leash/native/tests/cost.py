"""Check inferred resource limits against native MNIST runs and short control programs."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
COMPILER = [sys.executable, "-B", ROOT / "native/leashc.py"]
SOURCE = ROOT / "native/mnist/transform.lsh"
PIXELS = 70_000 * 784
STREAM_BYTES = PIXELS + 60_000  # Training labels only.
# Top level: row initialization, EOF guard, return. The extra test after
# the last iteration is charged for every while, including the outer one.
STATEMENTS = (3 + 70_001 + 70_000 * (1 + 1 + 785 + 2 * 784 + 1) + 60_000 * 3)


def require(ok, why):
    if not ok:
        raise RuntimeError(why)


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def compiler(work, args, code):
    result = subprocess.run([*COMPILER, *args], cwd=work, capture_output=True, timeout=90,
                            env={**os.environ, "TMPDIR": str(work)})
    require(result.returncode == code,
            f"{args}: exit {result.returncode}, expected {code}: "
            f"{result.stdout[:700]!r} {result.stderr[:1000]!r}")
    return result.stdout


def refuse(work, source, filters, status):
    path = work / "refused"
    compiler(work, ["build", "--require-bound", source, *filters, "-o", path], status)
    require(not path.exists(), f"{source.name}: refused build produced an executable")


def controls(work):
    # The expected counts are statements, input attempts and output bytes.
    fixtures = {
        "zero_trip": ("let i: int = 0; while (i < 0) { write(read()); i = i + 1; }",
                      (3, 0, 0)),
        "nested": ("let i: int = 0; while (i < 2) { let j: int = 0; "
                   "while (j < 3) { write(j); j = j + 1; } i = i + 1; }",
                   (29, 0, 6)),
        "split": ("let i: int = 0; while (i < 5) { if (i < 2) { write(read()); "
                  "write(read()); } else { write(i); } i = i + 1; }", (25, 4, 7)),
        "unreachable_guard": ("let i: int = 0; while (i < 3) { if (i < 0) { return 17; } "
                              "write(read()); i = i + 1; }", (15, 3, 3)),
        "early_return": ("if (read() < 0) { return 17; } write(42);", (3, 1, 1)),
        "mixed_branches": ("let i: int = 0; while (i < 4) { if (read() == 0) { "
                           "if (i < 2) { write(i); } } else { if (i < 2) {} else { write(i); } } "
                           "i = i + 1; }", (27, 4, 4)),
    }
    records = {}
    for name, (body, counts) in fixtures.items():
        source = work / f"{name}.lsh"
        source.write_text(f"budget {counts[0]}; use input; use output; "
                          f"fn main() -> int {{ {body} return 0; }}\n", encoding="ascii")
        bound = json.loads(compiler(work, ["bound", source], 0))
        got = (bound["statements"], bound["read_bound"], bound["write_bound"])
        require(bound["proven"] is True and got == counts and bound["work_bound"] == counts[0],
                f"{name}: expected {counts}, got {bound}")
        records[name] = {"work": counts[0], "reads": counts[1], "writes": counts[2]}

    unsupported = {
        "input_dependent": "fn main() -> int { while (read() != -1) { write(1); } return 0; }",
        "bad_induction": ("fn main() -> int { let i: int = 0; while (i < 5) { "
                          "i = 0; i = i + 1; } return 0; }"),
        "mutual_recursion": "fn helper() -> int { return main(); } fn main() -> int { return helper(); }",
        "recursive": "fn main() -> int { return main(); }",
    }
    for name, body in unsupported.items():
        source = work / f"{name}.lsh"
        source.write_text(f"budget 100; use input; use output; {body}\n", encoding="ascii")
        compiler(work, ["check", source], 0)
        compiler(work, ["bound", source], 4)
        refuse(work, source, [], 4)
        records[name] = {"bound_exit": 4, "required_build_exit": 4}
    return records


def execute(exe, stream, expected_hash, exit_code, return_line):
    path = exe.parent / "output.u8"
    with stream.open("rb") as src, path.open("wb") as dst:
        result = subprocess.run([exe], cwd=exe.parent, stdin=src, stdout=dst,
                                stderr=subprocess.PIPE, timeout=120)
    require(result.returncode == exit_code,
            f"{exe.name}: expected {exit_code}, got {result.returncode}: {result.stderr!r}")
    if exit_code:
        diagnostic = f"Leash line {return_line}: work budget exhausted"
        require(diagnostic.encode() in result.stderr, f"{exe.name}: {result.stderr!r}")
    size, observed = path.stat().st_size, digest(path)
    require(size == STREAM_BYTES and observed == expected_hash,
            f"{exe.name}: output {size} bytes, SHA-256 {observed}, expected {expected_hash}")
    return {"exit": result.returncode, "bytes": size, "sha256": observed,
            "diagnostic": result.stderr.decode("utf-8", "replace").strip()}


def exercise(out, work):
    combined = json.loads((out / "mnist_combined.json").read_bytes())
    stream = out / "work/input.u8"
    require(stream.stat().st_size == STREAM_BYTES and digest(stream) == combined["input_sha256"],
            "MNIST input differs from combined run")
    require(digest(SOURCE) == combined["filter_program_sha256"], "transform source changed")
    text = SOURCE.read_text(encoding="ascii")
    return_line, = [i for i, line in enumerate(text.splitlines(), 1) if line.strip() == "return 0;"]
    tests = controls(work)
    print(f"Bound controls: {len(tests)} passed", flush=True)
    plans = {}
    for name, per_pixel in (("direct", 7), ("offset", 5), ("lut", 3)):
        plan = out / f"mnist_{name}.json"
        require(digest(plan) == combined["plans"][name]["plan_sha256"], f"{name}: changed plan")
        filters = ["--filter", "tone", plan.with_suffix(".leash"), plan]
        original = json.loads(compiler(work, ["bound", SOURCE, *filters], 0))
        expected = STATEMENTS + PIXELS * per_pixel
        require(original["proven"] is True and original["work_bound"] == expected
                and original["statements"] == STATEMENTS
                and original["read_bound"] == STREAM_BYTES + 1
                and original["write_bound"] == STREAM_BYTES, f"{name}: unexpected bound {original}")
        tone = original["filters"]["tone"]
        require(tone["calls"] == tone["limit"] == PIXELS and tone["work"] == PIXELS * per_pixel,
                f"{name}: unexpected filter counts {tone}")
        # Isolate the imported pixel limit, with ample work available.
        excess = work / "too_many_calls.lsh"
        excess.write_text("budget 1000000000; filter tone; fn main() -> int { "
                          f"let i: int = 0; while (i < {PIXELS + 1}) {{ "
                          "tone(0); i = i + 1; } return 0; }", encoding="ascii")
        denied = json.loads(compiler(work, ["bound", excess, *filters], 3))
        require(denied["proven"] is False and denied["work_bound"] < 1_000_000_000
                and denied["filters"]["tone"]["calls"] == PIXELS + 1,
                f"{name}: filter-call refusal was not isolated")
        refuse(work, excess, filters, 3)
        record = {"bound": original, "one_extra_call": denied}
        for label, delta in (("exact", 0), ("short", 1)):
            budget = expected - delta
            source = work / f"{name}_{label}.lsh"
            code, count = re.subn(r"(?m)^budget [0-9]+;", f"budget {budget};", text)
            require(count == 1, "expected exactly one source budget")
            source.write_text(code, encoding="ascii")
            exe = work / f"{name}_{label}"
            if delta:
                short = json.loads(compiler(work, ["bound", source, *filters], 3))
                require(short["proven"] is False and short["work_bound"] == expected,
                        f"{name}: wrong decision for one unit short")
                refuse(work, source, filters, 3)
                flags = []  # Explicitly opt out so the dynamic trap can be observed.
            else:
                flags = ["--require-bound"]
            compiler(work, ["build", *flags, source, *filters, "-o", exe], 0)
            runtime = execute(exe, stream, combined["transformed_sha256"],
                              70 if delta else 0, return_line)
            record[label] = {"budget": budget, "required_build_exit": 3 if delta else 0,
                             "runtime": runtime}
            print(f"{name} budget={budget}: required build exit={3 if delta else 0}, "
                  f"runtime exit={runtime['exit']}, {runtime['bytes']} verified bytes "
                  f"{runtime['diagnostic']}", flush=True)
        plans[name] = record
    return {"verified": True, "input_sha256": combined["input_sha256"],
            "transformed_sha256": combined["transformed_sha256"],
            "final_return_line": return_line, "controls": tests, "plans": plans}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path)
    folder = parser.parse_args().out.resolve()
    result_path = folder / "mnist_cost.json"
    result_path.write_text('{"verified":false}\n')
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        result = exercise(folder, Path(temp))
    result_path.write_text(json.dumps(result, indent=2) + "\n", encoding="ascii")
