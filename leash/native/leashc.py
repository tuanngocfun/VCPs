#!/usr/bin/env python3
"""Command line compiler for the Leash 2 native language."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from backend import Emitter
from bounds import Unknown, analyze
from frontend import Checker, Error, Parser

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import check_plan


def load_filters(program, specs):
    tables = {}
    for name, source, path in specs:
        if name in tables or name not in program.filters:
            raise Error("duplicate or undeclared filter " + name)
        parsed = check_plan.parse_source(Path(source))
        with Path(path).open("rb") as stream:
            raw = stream.read(16385)
        if len(raw) > 16384:
            raise Error("plan exceeds 16384 bytes")
        plan = json.loads(raw.decode("utf-8"), object_pairs_hook=check_plan.unique_fields)
        check_plan.verify(parsed, plan)
        tables[name] = plan
    missing = sorted(program.filters - tables.keys())
    if missing:
        raise Error("supply --filter NAME SOURCE PLAN for " + ", ".join(missing))
    return tables


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["check", "bound", "layout", "emit", "build", "optimize"])
    parser.add_argument("source", type=Path)
    parser.add_argument("-o", "--out", type=Path)
    parser.add_argument("--cc", default=os.environ.get("CC", "clang" if os.name == "nt" else "cc"))
    parser.add_argument("--calibration", type=Path, help="training-only stream for optimize")
    parser.add_argument("--expected", type=Path, help="reference output for the calibration stream")
    parser.add_argument("--rounds", type=int, help="odd timed rounds for optimize (default 3)")
    parser.add_argument("--filter", action="append", nargs=3, default=[],
                        metavar=("NAME", "SOURCE", "PLAN"))
    parser.add_argument("--static", action="store_true", help="request a static executable on Linux")
    parser.add_argument("--meter", action="store_true",
                        help="report consumed work on stderr after a normal return")
    parser.add_argument("--reference", action="store_true",
                        help="use original statement-by-statement lowering for build or emit")
    parser.add_argument("--no-compact", action="store_true",
                        help="keep 64-bit array storage while retaining arithmetic proofs")
    parser.add_argument("--no-simd", action="store_true",
                        help="disable explicit SIMD (the C compiler may still vectorize)")
    parser.add_argument("--require-bound", action="store_true",
                        help="require a static work and filter-call bound before proceeding")
    parser.add_argument("--linux-init-stream", action="store_true",
                        help="run as Linux PID 1 with /input.u8 and hex-framed serial output")
    args = parser.parse_args()
    if args.reference and args.action not in ("build", "emit"):
        parser.error("--reference requires build or emit")
    if args.no_compact and args.action not in ("build", "emit", "layout"):
        parser.error("--no-compact requires build, emit or layout")
    if args.no_simd and args.action not in ("build", "emit"):
        parser.error("--no-simd requires build or emit")
    if args.action == "optimize":
        from optimizer.search import tune
        if not args.out:
            parser.error("optimize requires -o NEW_DIRECTORY")
        if args.static or args.filter or args.linux_init_stream:
            parser.error("optimize supports native prototype classifiers with no filter imports")
        try:
            report = tune(args.source, args.out, args.calibration, args.expected,
                          3 if args.rounds is None else args.rounds, args.cc)
            if report["winner"] is None:
                return 5 if any(r["status"] == "mismatch" for r in report["candidates"].values()) else 3
            return 0
        except (ValueError, RecursionError, OSError, subprocess.SubprocessError) as exc:
            print(f"optimization failed: {exc}", file=sys.stderr)
            return 1
    if any(x is not None for x in (args.calibration, args.expected, args.rounds)):
        parser.error("calibration, expected and rounds options require optimize")
    if args.action == "build" and not args.out:
        parser.error("build requires -o PATH")
    if args.out and args.out.resolve() == args.source.resolve():
        parser.error("choose a different output path")
    try:
        text = args.source.read_text(encoding="utf-8")
        program = Parser(text).program()
        Checker(program).check()
        if args.linux_init_stream and not {"input", "output"} <= program.uses:
            raise Error("the Linux stream target requires use input and use output")
        tables = load_filters(program, args.filter)
        if args.action == "bound" or args.require_bound:
            try:
                result = analyze(program, tables)
            except Unknown as exc:
                print(f"UNKNOWN {exc}", file=sys.stderr)
                return 4
            if args.action == "bound":
                print(json.dumps(result, indent=2))
            if not result["proven"]:
                print("work, call depth or filter-call upper bound exceeds the limit", file=sys.stderr)
                return 3
            if args.action == "bound":
                return 0
        if args.action == "check":
            print(f"OK {len(program.functions)} functions, {8 * sum(program.arrays.values())} array bytes,"
                  f" {program.budget} work units, {len(tables)} checked filters")
            return 0
        emitter = Emitter(program, tables, optimize=not args.reference,
                          compact=not args.no_compact, simd=not args.no_simd)
        if args.action == "layout":
            print(json.dumps(emitter.layout(), indent=2))
            return 0
        c = emitter.source()
        if args.meter:
            c = f"#define LEASH_METER_BUDGET {program.budget}\n" + c
        if args.linux_init_stream:
            c = "#define LEASH_INIT_STREAM 1\n" + c
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
        if args.action == "emit":
            if args.out:
                args.out.write_text(c, encoding="ascii")
            else:
                print(c, end="")
            return 0
        cc = shutil.which(args.cc)
        if not cc:
            raise Error(f"compiler {args.cc!r} unavailable, set CC to GCC or Clang")
        with tempfile.TemporaryDirectory(dir=args.out.parent) as tmp:
            src = Path(tmp).resolve() / "generated.c"
            src.write_text(c, encoding="ascii")
            binary = src.with_name("app.exe" if os.name == "nt" else "app")
            cmd = [cc, "-std=c11", "-O2", "-Werror=return-type"]
            if args.static:
                cmd.append("-static")
            result = subprocess.run([*cmd, str(src), "-o", str(binary)], cwd=src.parent)
            if result.returncode:
                raise Error("native compilation failed")
            os.replace(binary, args.out)
    except (ValueError, OSError, RecursionError) as exc:
        print(f"{args.source}:{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
