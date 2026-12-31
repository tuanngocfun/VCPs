"""Train and evaluate the native Leash program on the complete MNIST split."""
import argparse
import csv
import gzip
import hashlib
import json
import platform
import struct
import subprocess
import sys
import urllib.request
from pathlib import Path
from statistics import median
from time import perf_counter_ns

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path("native/mnist/centroid.lsh")
COMPILER = Path("native/leashc.py")
TRAIN, TEST, PIXELS, CLASSES = 60000, 10000, 784, 10
MODEL_SIZE = PIXELS * CLASSES
# TensorFlow Datasets' MNIST compressed file manifest, linked in README.md.
DATA = {
    "train-images-idx3-ubyte.gz": "440fcabf73cc546fa21475e81ea370265605f56be210a4024d2ca8f203523609",
    "train-labels-idx1-ubyte.gz": "3552534a0a558bbed6aed32b30c495cca23d567ec52cac8be1a0730e8010255c",
    "t10k-images-idx3-ubyte.gz": "8d422c7b0a1c1c79245a5bcf07fe86e33eeafee792b84584aec276f5a2dbc4e6",
    "t10k-labels-idx1-ubyte.gz": "f7ae60f92e00ec6debd23a6088c31dbd2371eca3ffa0defaefb259924204aec6",
}
MIRRORS = ("https://storage.googleapis.com/cvdf-datasets/mnist/",
           "https://ossci-datasets.s3.amazonaws.com/mnist/")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def download(work, name):
    target = work / name
    if target.exists() and sha(target.read_bytes()) == DATA[name]:
        return "verified local cache"
    failures = []
    for mirror in MIRRORS:
        try:
            with urllib.request.urlopen(mirror + name, timeout=60) as response:
                payload = response.read(11_000_000)
            if sha(payload) != DATA[name]:
                raise ValueError("compressed SHA-256 mismatch")
            target.write_bytes(payload)
            return mirror + name
        except (OSError, ValueError) as exc:
            failures.append(f"{mirror} {exc}")
    raise RuntimeError(f"cannot fetch {name} from {failures}")


def split(work, prefix, count):
    images = gzip.decompress((work / f"{prefix}-images-idx3-ubyte.gz").read_bytes())
    labels = gzip.decompress((work / f"{prefix}-labels-idx1-ubyte.gz").read_bytes())
    if (struct.unpack(">4I", images[:16]) != (2051, count, 28, 28)
            or len(images) != 16 + count * PIXELS
            or struct.unpack(">2I", labels[:8]) != (2049, count)
            or len(labels) != 8 + count):
        raise ValueError(f"invalid {prefix} IDX headers or payload size")
    y = np.frombuffer(labels, np.uint8, offset=8)
    if int(y.max()) >= CLASSES:
        raise ValueError("invalid digit label")
    return np.frombuffer(images, np.uint8, offset=16).reshape(count, PIXELS), y


def reference(train, labels, test):
    """Score via 2 x·c - ||c||². The omitted ||x||² is constant for each row."""
    counts = np.bincount(labels, minlength=CLASSES).reshape(-1, 1)
    totals = np.stack([train[labels == i].sum(axis=0, dtype=np.int64) for i in range(CLASSES)])
    centers = ((2 * totals + counts) // (2 * counts)).astype(np.int32)
    scores = 2 * (test.astype(np.int32) @ centers.T) - (centers * centers).sum(axis=1)
    return centers.astype(np.uint8), scores.argmax(axis=1).astype(np.uint8)


def confusion(labels, guesses):
    matrix = np.zeros((CLASSES, CLASSES), dtype=np.int64)
    np.add.at(matrix, (labels, guesses), 1)
    return matrix


def measure(stream, binary):
    with stream.open("rb") as data:
        start = perf_counter_ns()
        result = subprocess.run([str(binary)], cwd=ROOT, stdin=data, capture_output=True, timeout=180)
        elapsed = (perf_counter_ns() - start) / 1e6
    if result.returncode or len(result.stdout) != MODEL_SIZE + TEST:
        raise RuntimeError(f"native process exited {result.returncode}, {len(result.stdout)} output bytes"
                           f"\n{result.stderr.decode(errors='replace')[:1000]}")
    return result.stdout, elapsed


def run(out, log):
    work = out / "work"
    work.mkdir(exist_ok=True)
    log("MNIST native Leash experiment, independent NumPy reference")
    sources = {}
    for name in DATA:
        sources[name] = download(work, name)
        log(f"{name} checked {DATA[name]} from {sources[name]}")
    x, y = split(work, "train", TRAIN)
    tx, ty = split(work, "t10k", TEST)
    stream = work / "input.u8"
    with stream.open("wb") as target:
        np.column_stack((y, x)).tofile(target)
        tx.tofile(target)  # Test labels stay outside the native process.
    log(f"stdin {stream.stat().st_size} bytes, train {len(y)}, test {len(ty)}")

    binary = (work / ("centroid.exe" if sys.platform == "win32" else "centroid")).resolve()
    command = [sys.executable, str(COMPILER), "build", str(SOURCE), "-o", str(binary)]
    log(f"python3 {COMPILER} build {SOURCE} -o <out>/work/{binary.name}")
    subprocess.run(command, cwd=ROOT, check=True, timeout=120)
    expected_model, expected = reference(x, y, tx)
    expected_matrix = confusion(ty, expected)
    timings = []
    for index in range(4):
        raw, ms = measure(stream, binary)
        model = np.frombuffer(raw, np.uint8, count=MODEL_SIZE).reshape(CLASSES, PIXELS)
        guesses = np.frombuffer(raw, np.uint8, offset=MODEL_SIZE)
        np.testing.assert_array_equal(model, expected_model)
        np.testing.assert_array_equal(guesses, expected)
        matrix = confusion(ty, guesses)
        np.testing.assert_array_equal(matrix, expected_matrix)
        log(f"{'warmup' if index == 0 else 'trial ' + str(index)} {ms:.3f} ms, "
            f"{MODEL_SIZE} model bytes and {TEST} predictions match, stdout sha256 {sha(raw)}")
        if index:
            timings.append(ms)
    # CSV files preserve the complete native model and all predictions, with no raw scans.
    with (out / "mnist_predictions.csv").open("w", newline="", encoding="ascii") as f:
        rows = csv.writer(f, lineterminator="\n")
        rows.writerow(["test_index", "truth", "leash", "numpy"])
        rows.writerows(zip(range(TEST), ty, guesses, expected))
    np.savetxt(out / "mnist_centroids.csv", model, fmt="%d", delimiter=",")
    with (out / "mnist_confusion.csv").open("w", newline="", encoding="ascii") as f:
        rows = csv.writer(f, lineterminator="\n")
        rows.writerow(["true_digit", *range(CLASSES)])
        for digit, row in enumerate(matrix):
            rows.writerow([digit, *row])
    correct = int(matrix.trace())
    result = {
        "experiment": "MNIST integer nearest centroid, squared Euclidean distance",
        "os": platform.system(), "release": platform.release(), "architecture": platform.machine(),
        "python": platform.python_version(), "numpy": np.__version__,
        "compressed_sha256": DATA, "retrieved_from": sources,
        "source_sha256": sha((ROOT / SOURCE).read_bytes()),
        "compiler_driver_sha256": sha((ROOT / COMPILER).read_bytes()),
        "stdin_bytes": stream.stat().st_size, "stdin_sha256": sha(stream.read_bytes()),
        "stdout_bytes": len(raw), "stdout_sha256": sha(raw),
        "train": TRAIN, "test": TEST, "train_counts": np.bincount(y).tolist(),
        "correct": correct, "accuracy": correct / TEST,
        "numpy_correct": int(expected_matrix.trace()), "numpy_accuracy": float((ty == expected).mean()),
        "matched_predictions": int(np.count_nonzero(expected == guesses)),
        "matched_centroid_bytes": int(np.count_nonzero(model == expected_model)),
        "confusion_truth_rows": matrix.tolist(), "confusion_matches_numpy": True,
        "time_scope": "native process launch through exit, training, prediction and I/O, one warmup excluded",
        "elapsed_ms": timings, "median_ms": median(timings),
    }
    (out / "mnist.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    log(f"test {correct}/{TEST} = {correct / TEST:.2%}, median {median(timings):.3f} ms")
    log("Confusion matrix, rows true digit 0..9 and columns predictions 0..9")
    for row in matrix:
        log(" ".join(f"{n:4d}" for n in row))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "build/mnist")
    output = parser.parse_args().out.resolve()
    output.mkdir(parents=True, exist_ok=True)
    with (output / "mnist.log").open("w", encoding="utf-8") as timeline:
        def record(line):
            print(line, flush=True)
            print(line, file=timeline, flush=True)
        run(output, record)
