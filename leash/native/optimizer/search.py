"""Search checked Leash distance schedules. No evaluation data enters this module."""
from hashlib import sha256
import json
from pathlib import Path
import platform
import re
import shutil
from statistics import median
import subprocess
import sys
from time import perf_counter_ns

from frontend import Parser
from .generate import generate
from .validate import validate

NATIVE = Path(__file__).resolve().parents[1]
EXE = ".exe" if sys.platform == "win32" else ""


def digest(data):
    return sha256(data).hexdigest()


def file_digest(path):
    checksum = sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            checksum.update(chunk)
    return checksum.hexdigest()


def choose(records, cap):
    """A missing, incomplete or failed measurement can never win."""
    ranked = [(r["median_ns"], r["bound"], name) for name, r in records.items()
              if r["status"] == "verified" and r["bound"] <= cap
              and type(r["median_ns"]) is int and r["median_ns"] > 0]
    return min(ranked)[2] if ranked else None


def frontier(records, cap):
    # Only consider tighter caps. Never extrapolate to an unmeasured implementation.
    limits = {r["bound"] for r in records.values() if r["bound"] <= cap}
    if limits:
        limits.add(min(limits) - 1)
    return [[limit, choose(records, limit)] for limit in sorted(limits | {cap})]


def run_once(executable, stream, expected, bound, index):
    with stream.open("rb") as stdin:
        start = perf_counter_ns()
        proc = subprocess.run([str(executable.resolve())], stdin=stdin, capture_output=True, timeout=180)
        elapsed = perf_counter_ns() - start
    meter = re.fullmatch(rb"LEASH_WORK=(\d+)\r?\n", proc.stderr)
    ticks = int(meter[1]) if meter else None
    row = dict(round=index, ns=elapsed, ticks=ticks, stdout_sha256=digest(proc.stdout),
               exit=proc.returncode, bytes=len(proc.stdout))
    if proc.returncode != 0:
        row["error"] = f"exit {proc.returncode}"
    elif ticks is None or not 0 < ticks <= bound:
        row["error"] = "meter missing or outside bound"
    elif proc.stdout != expected:
        row["error"] = "output differs from reference"
    return row


def rotation(names, index, rounds):
    # Spread starting positions across the list, preserving a reproducible order.
    shift = max(index - 1, 0) * len(names) // rounds
    return names[shift:] + names[:shift]


def tune(source, out, calibration, reference, rounds=3, cc="cc"):
    started = perf_counter_ns()
    if rounds not in range(3, 32, 2):
        raise ValueError("choose an odd number of timed rounds from 3 to 31")
    original = source.read_text(encoding="utf-8")
    programs = generate(original)
    cap = Parser(original).program().budget
    records = {}
    report = dict(schema="leash-opt-1", cap=cap, source_sha256=digest(original.encode()),
                  rounds=rounds, os=platform.system(), machine=platform.machine(),
                  python=platform.python_version(), candidates=records,
                  calibration_sha256=None, reference_sha256=None)
    for name, text in programs.items():
        cert = validate(original, text)
        if name != f"{cert['order']}-{cert['width']}":
            raise ValueError(f"{name} does not identify its checked implementation")
        status = "admitted" if cert["bound"] <= cap else "over-budget"
        records[name] = dict(**cert, source_sha256=digest(text.encode()), status=status,
                             median_ns=None, trials=[])
        print(f"{name:10} {status:12} bound={cert['bound']} cap={cap}", flush=True)
    admitted = [name for name, r in records.items() if r["status"] == "admitted"]
    if admitted:
        if calibration is None or reference is None:
            raise ValueError("optimization requires --calibration INPUT and --expected OUTPUT")
        if calibration.stat().st_size != 149_140_000:
            raise ValueError("calibration input must contain three training passes and 10000 images")
        if reference.stat().st_size != 7840 * records[admitted[0]]["k"] + 10000:
            raise ValueError("wrong reference output size")
        expected = reference.read_bytes()
        report.update(calibration_sha256=file_digest(calibration), reference_sha256=digest(expected))
        report["cc"] = subprocess.check_output([cc, "--version"], text=True, timeout=15).splitlines()[0]
    # A fresh directory prevents stale executables from surviving a failed search.
    out.mkdir(parents=True, exist_ok=False)
    work = out / "candidates"
    work.mkdir()
    (out / "original.lsh").write_bytes(original.encode())
    for name in admitted:
        path, binary = work / (name + ".lsh"), work / (name + EXE)
        path.write_bytes(programs[name].encode())
        subprocess.run([sys.executable, "-B", NATIVE / "leashc.py", "build", path,
                        "--cc", cc, "--meter", "--require-bound", "-o", binary],
                       check=True, timeout=90)
        records[name]["executable_bytes"] = binary.stat().st_size
        records[name]["executable_sha256"] = file_digest(binary)
    report["setup_ns"] = perf_counter_ns() - started

    for index in range(rounds + 1):
        for name in rotation(admitted, index, rounds):
            item = records[name]
            if item["status"] != "admitted":
                continue
            row = run_once(work / (name + EXE), calibration, expected, item["bound"], index)
            trials = item["trials"]
            if trials and row["ticks"] != trials[0]["ticks"]:
                row["error"] = "work changed across identical inputs"
            trials.append(row)
            print(f"calibrate {name:10} round={index} ns={row['ns']} ticks={row['ticks']} "
                  f"exit={row['exit']} bytes={row['bytes']} {row.get('error', 'match')}", flush=True)
            if "error" in row:
                item["status"] = "mismatch"
            elif index == rounds:
                item["median_ns"] = median(t["ns"] for t in trials[1:])
                item["status"] = "verified"

    if admitted and file_digest(calibration) != report["calibration_sha256"]:
        raise ValueError("calibration stream changed during search")
    winner = choose(records, cap)
    report.update(winner=winner, frontier=frontier(records, cap))
    if winner is not None:
        binary = work / (winner + EXE)
        if file_digest(binary) != records[winner]["executable_sha256"]:
            raise ValueError("winning executable changed during search")
        (out / "selected.lsh").write_bytes(programs[winner].encode())
        shutil.copy2(binary, out / ("selected" + EXE))
    report["elapsed_ns"] = perf_counter_ns() - started
    (out / "search.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print("selected", winner or "NONE", flush=True)
    return report
