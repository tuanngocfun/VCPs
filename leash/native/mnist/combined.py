"""Compile the same MNIST filter three ways, then retrain on each resulting stream."""
import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path
from statistics import median
from time import perf_counter_ns

import numpy as np

from run import (ROOT, COMPILER, DATA, TRAIN, TEST, PIXELS, MODEL_SIZE,
                 sha, split, reference, measure, confusion)

COUNT = (TRAIN + TEST) * PIXELS
SOURCE = ROOT / "native/mnist/transform.lsh"
PLANNER = ROOT / "build/leash"
ARMS = {"direct": (0, 7), "offset": (17, 5), "lut": (256, 3)}


def require(test, message):
    if not test:
        raise RuntimeError(message)


def build(out):
    work = out / "work"
    ops = (ROOT / "examples/tone.leash").read_text().split("effects none\n")[1]
    plans = {}
    for name, (size, cost) in ARMS.items():
        source = out / f"mnist_{name}.leash"
        plan = source.with_suffix(".json")
        source.write_text(f"leash 1\npixels {COUNT}\nsteps {cost * COUNT}\n"
                          f"table {size}\neffects none\n{ops}", encoding="ascii")
        plan.write_bytes(subprocess.check_output([PLANNER, "plan", source], timeout=10))
        p = json.loads(plan.read_bytes())
        require((p["kind"], p["table_bytes"], p["steps_per_pixel"]) == (name, size, cost),
                f"unexpected plan for {name}")
        subprocess.run([sys.executable, ROOT / COMPILER, "build", SOURCE, "--filter",
                        "tone", source, plan, "-o", work / name], check=True, timeout=90)
        plans[name] = {"work": p["worst_steps"], "bytes": p["table_bytes"],
                       "plan_sha256": sha(plan.read_bytes()), "filter_ms": []}
    # Negative control. Removing one unit of work keeps all source operations fixed.
    tight = out / "mnist_tight.leash"
    tight.write_text((out / "mnist_offset.leash").read_text().replace(
        f"steps {COUNT * 5}", f"steps {COUNT * 5 - 1}"), encoding="ascii")
    refusal = subprocess.run([PLANNER, "plan", tight], capture_output=True, timeout=10)
    require(refusal.returncode == 3 and not refusal.stdout and b"REJECT:" in refusal.stderr,
            "expected one-unit-short plan to be rejected")
    (out / "mnist_tight.txt").write_bytes(refusal.stderr)
    return plans


def run(out, log):
    work = out / "work"
    stream, transformed = work / "input.u8", work / "transformed.u8"
    baseline = json.loads((out / "mnist.json").read_bytes())
    require(sha(stream.read_bytes()) == baseline["stdin_sha256"], "baseline input changed")
    for name, digest in DATA.items():
        require(sha((work / name).read_bytes()) == digest, f"{name} changed")
    x, y = split(work, "train", TRAIN)
    tx, ty = split(work, "t10k", TEST)
    raw, _ = measure(stream, work / "centroid")
    require(sha(raw) == baseline["stdout_sha256"], "baseline output changed")
    old = np.frombuffer(raw, np.uint8, offset=MODEL_SIZE)
    require(int((old == ty).sum()) == baseline["correct"], "baseline score changed")

    # Independent saturating byte arithmetic. uint16 avoids overflow at the black point.
    levels = np.minimum(255, np.arange(256, dtype=np.uint16) + 1) // 16
    table = ((255 - 16 * levels) * 7 // 8 + 8).astype(np.uint8)
    train, test = table[x], table[tx]
    target = np.column_stack((y, train)).tobytes() + test.tobytes()
    expected_model, expected = reference(train, y, test)
    plans = build(out)
    log(f"V1 planner -> V2 filter -> V2 classifier. {COUNT} pixels, {TRAIN} labels.")
    log("17 table bytes and one step short: refused before native compilation.")
    names = list(plans)
    for trial in range(4):
        # Warm once, then rotate the first arm so each occupies every position once.
        start = max(0, trial - 1)
        for name in names[start:] + names[:start]:
            with stream.open("rb") as src, transformed.open("wb") as dst:
                t = perf_counter_ns()
                subprocess.run([work / name], stdin=src, stdout=dst, check=True, timeout=120)
                elapsed = (perf_counter_ns() - t) / 1e6
            require(transformed.read_bytes() == target, f"{name} produced a wrong byte")
            if trial:
                plans[name]["filter_ms"].append(elapsed)
            log(f"round {trial} {name:6s} {elapsed:.3f} ms {len(target)} bytes agree")
            if trial != 3:
                continue
            result, ms = measure(transformed, work / "centroid")
            model = np.frombuffer(result, np.uint8, count=MODEL_SIZE).reshape(10, PIXELS)
            pred = np.frombuffer(result, np.uint8, offset=MODEL_SIZE)
            np.testing.assert_array_equal(model, expected_model)
            np.testing.assert_array_equal(pred, expected)
            plans[name].update(median_ms=median(plans[name]["filter_ms"]),
                               retrain_ms=ms, stdout_sha256=sha(result))
            log(f"{name}: model and predictions match NumPy, {ms:.3f} ms retraining + inference")

    improved = int(((old != ty) & (pred == ty)).sum())
    regressed = int(((old == ty) & (pred != ty)).sum())
    correct = int((pred == ty).sum())
    require(correct == baseline["correct"] + improved - regressed, "incorrect pair counts")
    summary = {
        "plans": plans, "pixels": COUNT, "labels_preserved": TRAIN,
        "timing_scope": "filter process from file to file, warmup excluded, rotated order, no fsync",
        "input_sha256": baseline["stdin_sha256"], "transformed_sha256": sha(target),
        "filter_program_sha256": sha(SOURCE.read_bytes()),
        "test": TEST, "raw_correct": baseline["correct"], "filtered_correct": correct,
        "fixed": improved, "lost": regressed, "different_predictions": int((old != pred).sum()),
        "confusion_truth_rows": confusion(ty, pred).tolist(),
        "matched_centroid_bytes": MODEL_SIZE, "matched_predictions": TEST,
        "tight_rejection_exit": 3,
    }
    (out / "mnist_combined.json").write_text(json.dumps(summary, indent=2) + "\n")
    np.savetxt(out / "mnist_filtered_centroids.csv", model, fmt="%d", delimiter=",")
    with (out / "mnist_paired.csv").open("w", newline="", encoding="ascii") as f:
        rows = csv.writer(f, lineterminator="\n")
        rows.writerow(["test_index", "truth", "raw", "filtered", "numpy_filtered"])
        rows.writerows(zip(range(TEST), ty, old, pred, expected))
    log(f"raw {baseline['correct']}/{TEST}, filtered {correct}/{TEST}, "
        f"fixed {improved}, lost {regressed}, changed {summary['different_predictions']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "build/mnist")
    output = parser.parse_args().out.resolve()
    with (output / "mnist_combined.log").open("w", encoding="ascii") as timeline:
        def record(line):
            print(line, flush=True)
            print(line, file=timeline, flush=True)
        run(output, record)
