#!/usr/bin/env python3
"""Boot a static Leash MNIST classifier as Linux PID 1 and check all output."""
import argparse
import csv
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from functools import partial
from pathlib import Path

from run import ROOT, QEMU, boot, make_initramfs, output, sha256, ubuntu_kernel

SOURCE = ROOT / "native/mnist/centroid.lsh"
INPUT_SIZE = 60000 * 785 + 10000 * 784
MODEL_SIZE = 10 * 784
TEST_SIZE = 10000
OUTPUT_SIZE = MODEL_SIZE + TEST_SIZE


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def read_reference(folder):
    report = json.loads((folder / "mnist.json").read_text(encoding="utf-8"))
    stream = folder / "work/input.u8"
    require(report["source_sha256"] == sha256(SOURCE), "classifier source changed since host run")
    require(stream.stat().st_size == INPUT_SIZE and sha256(stream) == report["stdin_sha256"],
            "input does not match the native run")
    require(report["matched_predictions"] == TEST_SIZE and report["matched_centroid_bytes"] == MODEL_SIZE,
            "host reference was not fully verified")
    with (folder / "mnist_centroids.csv").open(encoding="ascii", newline="") as f:
        centers = [bytes(map(int, row)) for row in csv.reader(f)]
    require(len(centers) == 10 and all(len(row) == 784 for row in centers), "bad centroids")
    predictions = bytearray()
    truth = bytearray()
    with (folder / "mnist_predictions.csv").open(encoding="ascii", newline="") as f:
        for i, row in enumerate(csv.DictReader(f)):
            label, native = int(row["truth"]), int(row["leash"])
            require(int(row["test_index"]) == i and 0 <= label <= 9 and 0 <= native <= 9
                    and native == int(row["numpy"]), f"bad reference row {i}")
            predictions.append(native)
            truth.append(label)
    expected = b"".join(centers) + predictions
    require(len(predictions) == TEST_SIZE and hashlib.sha256(expected).hexdigest() == report["stdout_sha256"],
            "reference CSV files disagree with native stdout")
    return stream, expected, truth, report


def verify_digits(serial, expected, truth, report):
    version = re.search(r"\bLinux version (\S+)", serial)
    require(version and "rdinit=/init" in serial, "missing Linux banner or init command")
    require("Kernel panic" not in serial and "Oops:" not in serial, "guest kernel error")
    # The VM shares one UART between printk and /init. Remove only timestamped
    # kernel messages. The archived serial.log itself is never rewritten.
    start = serial.find("LEASH_PID\n")
    require(start >= 0, "missing Leash PID marker")
    clean = re.sub(r"\[[ \t]*\d+\.\d{6}\] [^\n]*\n", "", serial[start:])
    frames = re.findall(r"^LEASH_PID\n1\nLEASH_HEX\n([0-9a-f]+)\nLEASH_STATUS\n0\nLEASH_DONE\n",
                        clean, re.MULTILINE)
    require(len(frames) == 1 and len(frames[0]) == 2 * OUTPUT_SIZE,
            "expected a single complete PID 1 serial frame with status 0")
    raw = bytes.fromhex(frames[0])
    require(raw[:MODEL_SIZE] == expected[:MODEL_SIZE], "guest centroid bytes differ")
    predictions = raw[MODEL_SIZE:]
    require(predictions == expected[MODEL_SIZE:], "guest digit predictions differ")
    digest = hashlib.sha256(raw).hexdigest()
    require(digest == report["stdout_sha256"], "guest stdout digest differs")
    correct = sum(y == p for y, p in zip(truth, predictions))
    require(correct == report["correct"], "guest accuracy differs")
    return version.group(1), {
        "pid": 1, "status": 0, "train": 60000, "test": TEST_SIZE,
        "correct": correct, "accuracy": correct / TEST_SIZE,
        "matched_centroid_bytes": MODEL_SIZE, "matched_predictions": TEST_SIZE,
        "stdout_bytes": len(raw), "stdout_sha256": digest,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mnist", type=Path, required=True, help="verified native MNIST output directory")
    parser.add_argument("--out", type=Path, required=True, help="separate guest report directory")
    parser.add_argument("--kernel", type=Path, help="x86_64 Linux bzImage, skips APT download")
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    serial, result = out / "serial.log", out / "guest.json"
    serial.write_bytes(b"")
    result.write_text('{"verified":false}\n', encoding="utf-8")
    folder = args.mnist.resolve()
    stream, expected, truth, report = read_reference(folder)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        work = Path(tmp)
        init, archive = work / "init", work / "init.cpio"
        subprocess.run([sys.executable, "native/leashc.py", "build", "--static", "--linux-init-stream",
                        SOURCE, "-o", init], cwd=ROOT, check=True)
        require("INTERP" not in output("readelf", "-lW", init)
                and "NEEDED" not in output("readelf", "-dW", init), "dynamic init executable")
        if args.kernel:
            kernel, package = args.kernel.resolve(), "supplied"
        else:
            kernel, package = ubuntu_kernel(work)
        make_initramfs(init, archive, input_path=stream)
        check = partial(verify_digits, expected=expected, truth=truth, report=report)
        try:
            version, values, elapsed = boot(kernel, archive, serial, verifier=check, timeout=240)
        except Exception:
            print(serial.read_bytes()[-512:].decode("utf-8", "replace"), file=sys.stderr)
            raise
        record = {
            "verified": True, "kernel_release": version, "kernel_package": package,
            "emulator": output(QEMU, "--version").splitlines()[0],
            "machine": "x86_64 pc, TCG, 1 vCPU, 512 MiB, no disks or NIC",
            "init": "native/mnist/centroid.lsh compiled as static Linux /init",
            "stdin_bytes": INPUT_SIZE, "observed": values,
            "oracle": "host Leash model and predictions verified independently by NumPy",
            "seconds_to_marker": round(elapsed, 3),
            "sha256": {name: sha256(path) for name, path in (
                ("source", SOURCE), ("init", init), ("initramfs", archive), ("kernel", kernel),
                ("input", stream), ("native_report", folder / "mnist.json"), ("serial_log", serial))},
        }
        result.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
        print(result.read_text(encoding="utf-8"), end="")


if __name__ == "__main__":
    main()
