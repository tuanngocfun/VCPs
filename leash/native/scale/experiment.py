"""Evaluate bounded native programs from the original MNIST input and a three-pass stream."""
import argparse
import csv
import json
import os
from pathlib import Path
import platform
import re
from statistics import median
import subprocess
import sys
from time import perf_counter_ns

import numpy as np
from reference import fit_predict, _self_test
from graphs import study

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "native/mnist"))
from run import DATA, PIXELS, TRAIN, TEST, confusion, download, sha, split

COMPILER = [sys.executable, "-B", str(ROOT / "native/leashc.py")]
TEMPLATE = Path(__file__).with_name("prototypes.lsh.in")
SIZES = (1, 4, 16)
ARMS = ("original", "k1", "k4", "k16")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def invoke(*args):
    return subprocess.check_output([*COMPILER, *args], timeout=60, cwd=ROOT)


def prepare(work, x, y, tx):
    train = np.column_stack((y, x))
    streams = {}
    for passes in (1, 3):
        target = work / f"input{passes}.u8"
        with target.open("wb") as stream:
            for _ in range(passes):
                train.tofile(stream)
            tx.tofile(stream)
        streams[passes] = target
    return streams


def build(work, name, k, expected_size, stream):
    binary = work / name
    if name == "original":
        source = ROOT / "native/mnist/centroid.lsh"
    else:
        source = work / f"{name}.lsh"
        template = TEMPLATE.read_text(encoding="ascii")
        for key, n in (("K", k), ("CENTERS", 10 * k), ("SIZE", 7840 * k)):
            template = template.replace(f"@{key}@", str(n))
        source.write_text(template, encoding="ascii")
    analysis = json.loads(invoke("bound", source))
    require(analysis["proven"] and analysis["read_bound"] == stream.stat().st_size + 1
            and analysis["write_bound"] == expected_size, f"{name}: stream bounds")
    if name != "original":
        require(analysis["functions"]["squaredDistance"]["invocations"] == 220000 * k,
                "wrong distance multiplicity")
    invoke("build", "--meter", "--require-bound", source, "-o", binary)
    return {"k": k, "source_sha256": sha(source.read_bytes()), "bound": analysis,
            "arrays_bytes": 8 * sum(map(int, re.findall(r"^array \w+\[(\d+)\];$",
                                                        source.read_text(), re.M))),
            "measurements": []}


def exercise(work, name, stream, expected, arm, round_number):
    with stream.open("rb") as src:
        start = perf_counter_ns()
        result = subprocess.run([work / name], stdin=src, capture_output=True, timeout=180)
        ms = (perf_counter_ns() - start) / 1e6
    match = re.fullmatch(rb"LEASH_WORK=(\d+)\n", result.stderr)
    require(result.returncode == 0 and match, f"{name}: exit {result.returncode} {result.stderr[:200]!r}")
    require(result.stdout == expected, f"{name}: model or prediction mismatch")
    ticks = int(match[1])
    require(0 < ticks <= arm["bound"]["work_bound"], f"{name}: invalid work bound")
    require(ticks == arm.setdefault("measured_work", ticks), f"{name}: tick drift")
    arm["measurements"].append({"round": round_number, "ms": ms})
    print(f"{name:8s} round={round_number} {ms:.3f} ms, ticks={ticks}, "
          f"bound={arm['bound']['work_bound']}, {len(expected)} bytes match", flush=True)
    if round_number == 0:
        (work / f"{name}.u8").write_bytes(result.stdout)
        arm["stdout_sha256"] = sha(result.stdout)


def run(out, cache):
    work = out / "work"
    work.mkdir(exist_ok=True, parents=True)
    cache.mkdir(parents=True, exist_ok=True)
    _self_test()
    graphs = study(work)
    for name in DATA:
        print(name, download(cache, name), flush=True)
    x, y = split(cache, "train", TRAIN)
    tx, ty = split(cache, "t10k", TEST)
    streams = prepare(work, x, y, tx)
    arms, oracle = {}, {}
    base = ROOT / "evidence/native/ubuntu-local/raw.u8"
    for k in SIZES:
        model, pred, history = fit_predict(x, y, tx, k)
        oracle[k] = model.tobytes() + pred.tobytes()
        if k == 1:
            require(oracle[k] == base.read_bytes(), "K=1 differs from Slurm 5258")
        (work / f"k{k}_reference.json").write_text(json.dumps(history))
    for name in ARMS:
        k = 1 if name == "original" else int(name[1:])
        passes = 1 if name == "original" else 3
        arms[name] = build(work, name, k, len(oracle[k]), streams[passes])
        arms[name]["passes"] = passes
    # Round 0 warms up all programs. In rounds 1..4 each occupies every position.
    for index in range(5):
        start = max(0, index - 1)
        for name in ARMS[start:] + ARMS[:start]:
            arm = arms[name]
            exercise(work, name, streams[arm["passes"]], oracle[arm["k"]], arm, index)

    guesses = {}
    for name, arm in arms.items():
        raw = (work / f"{name}.u8").read_bytes()
        pred = np.frombuffer(raw[-TEST:], dtype=np.uint8)
        guesses[name] = pred
        baseline = guesses["original"]
        arm.update(correct=int((pred == ty).sum()), fixed=int(((pred == ty) & (baseline != ty)).sum()),
                   lost=int(((pred != ty) & (baseline == ty)).sum()),
                   changed=int((pred != baseline).sum()), confusion=confusion(ty, pred).tolist(),
                   median_ms=median(row["ms"] for row in arm["measurements"][1:]),
                   matched_model_bytes=len(raw) - TEST, matched_predictions=TEST)
        print(f"{name} {arm['correct']}/{TEST} fixed={arm['fixed']} lost={arm['lost']} "
              f"median={arm['median_ms']:.3f} ms")
    with (out / "predictions.csv").open("w", newline="", encoding="ascii") as f:
        rows = csv.writer(f, lineterminator="\n")
        rows.writerow(["index", "truth", *ARMS])
        rows.writerows(zip(range(TEST), ty, *guesses.values(), strict=True))
    summary = {
        "schema": "leash-scale-1", "os": platform.system(), "kernel": platform.release(),
        "machine": platform.machine(), "python": platform.python_version(), "numpy": np.__version__,
        "cc": subprocess.check_output([os.environ.get("CC", "cc"), "--version"],
                                      text=True).splitlines()[0],
        "train": TRAIN, "test": TEST, "passes_to_seed": 1, "lloyd_updates": 2,
        "streams_sha256": {str(n): sha(path.read_bytes()) for n, path in streams.items()},
        "timing": "native process, file input through captured stdout and metering, round 0 excluded",
        "programs": arms, "graphs": graphs,
    }
    (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "build/scale")
    parser.add_argument("--cache", type=Path, default=ROOT / "build/mnist/work")
    args = parser.parse_args()
    run(args.out.resolve(), args.cache.resolve())
