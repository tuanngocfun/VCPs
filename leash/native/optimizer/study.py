"""Train-only selection followed by an independent evaluation of all admitted schedules."""
import argparse
import json
from pathlib import Path
from statistics import median
import subprocess
import sys
import tempfile

import numpy as np

NATIVE = Path(__file__).resolve().parents[1]
ROOT = NATIVE.parent
sys.path.insert(0, str(NATIVE))
from limits.test_budget import witness
from optimizer.generate import instantiate
from optimizer.search import EXE, file_digest, rotation, run_once
from scale.reference import fit_predict

CAP = 12_500_000_000
K = 16
ROUNDS = 3
ARCHIVE = ROOT / "evidence/scale"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def calibration(stream, folder):
    # Only the first training block is read here. Copy its first 10,000 pixel
    # rows (without labels) into the prediction part of the timing workload.
    block = np.fromfile(stream, dtype=np.uint8, count=60_000 * 785).reshape(60_000, 785)
    pixels, labels = block[:, 1:], block[:, 0]
    with (folder / "train.u8").open("wb") as out:
        for _ in range(3):
            block.tofile(out)
        pixels[:10_000].tofile(out)
    model, guesses, _ = fit_predict(pixels, labels, pixels[:10_000], K)
    (folder / "calibration.u8").write_bytes(model.tobytes() + guesses.tobytes())
    (folder / "source.lsh").write_text(instantiate(K, CAP), encoding="ascii")


def evaluate(stream, out):
    result = json.loads((out / "search.json").read_bytes())
    winner, records = result["winner"], result["candidates"]
    names = [name for name, r in records.items() if r["status"] == "verified"]
    require(winner in names and len(names) == 7 and
            all(r["status"] in ("verified", "over-budget") for r in records.values()),
            "wrong admission decisions or a failed calibration launch")
    require(file_digest(out / ("selected" + EXE)) == records[winner]["executable_sha256"],
            "selected executable changed")
    # Open held-out input and outputs only after the CLI has exited and committed its choice.
    prior = json.loads((ARCHIVE / "summary.json").read_bytes())
    sha = file_digest(stream)
    require(sha == prior["streams_sha256"]["3"], "unexpected evaluation stream")
    expected = (ARCHIVE / "models/k16.u8").read_bytes()
    require(file_digest(ARCHIVE / "models/k16.u8") == prior["programs"]["k16"]["stdout_sha256"],
            "wrong held-out reference")
    trials = {name: [] for name in names}
    for index in range(1, ROUNDS + 1):
        for name in rotation(list(reversed(names)), index, ROUNDS):
            binary = out / ("selected" + EXE) if name == winner else out / "candidates" / (name + EXE)
            row = run_once(binary, stream, expected, records[name]["bound"], index)
            require("error" not in row, f"{name}: {row}")
            trials[name].append(row)
            print(f"evaluate {name:10} round={index} ns={row['ns']} ticks={row['ticks']} "
                  f"exit={row['exit']} bytes={row['bytes']} match", flush=True)
    stress = {}
    with tempfile.TemporaryDirectory(dir=out) as folder:
        path = Path(folder) / "witness.u8"
        for label, position in (("first", 13), ("last", 27)):
            expected = witness(path, position)
            row = run_once(out / ("selected" + EXE), path, expected, records[winner]["bound"], 1)
            require("error" not in row, f"{label}: {row}")
            stress[label] = dict(input_sha256=file_digest(path), **row)
            print(f"stress {label} ticks={row['ticks']} exit={row['exit']} bytes={row['bytes']} match")
    evaluation = dict(winner=winner, input_sha256=sha, trials=trials, stress=stress)
    (out / "evaluation.json").write_text(json.dumps(evaluation, indent=2) + "\n", encoding="utf-8")
    for name, values in trials.items():
        observed = median(t["ns"] for t in values)
        print(f"{name:10} calibration_ns={records[name]['median_ns']} evaluation_ns={observed}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=ROOT / "build/scale/work/input3.u8")
    parser.add_argument("--out", type=Path, default=ROOT / "build/optimizer")
    args = parser.parse_args()
    folder = args.out.resolve()
    folder.mkdir(parents=True, exist_ok=False)
    calibration(args.input, folder)
    out = folder / "result"
    subprocess.run([sys.executable, "-B", NATIVE / "leashc.py", "optimize", folder / "source.lsh",
                    "--calibration", folder / "train.u8", "--expected", folder / "calibration.u8",
                    "--rounds", str(ROUNDS), "-o", out], check=True)
    evaluate(args.input, out)


if __name__ == "__main__":
    main()
