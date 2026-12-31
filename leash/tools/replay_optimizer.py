#!/usr/bin/env python3
"""Replay optimizer decisions from recorded launches. No compiler or NumPy required."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
from statistics import median
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "native"))
from optimizer.generate import generate, instantiate
from optimizer.validate import validate

CAP = 12_500_000_000
SCALE = ROOT / "evidence/scale"
ARCHIVE = ROOT / "evidence/optimizer"
CALLS = (2 * 60_000 + 10 * 10_000) * 16
SIZE = 160 * 784 + 10_000


def require(ok, message):
    if not ok:
        raise ValueError(message)


def fields(record, label, **expected):
    for key, value in expected.items():
        require(type(record[key]) is type(value) and record[key] == value,
                f"{label} disagrees on {key}")


def digest(data):
    return sha256(data).hexdigest()


def samples(rows, rounds, bound, output_hash, label):
    require(len(rows) == len(rounds), f"{label} sample count")
    ticks = rows[0]["ticks"]
    require(type(ticks) is int and 0 < ticks <= bound <= CAP, f"{label} work limit")
    times = []
    for r, sample in zip(rounds, rows):
        fields(sample, f"{label} round {r}", round=r, stdout_sha256=output_hash,
               bytes=SIZE, exit=0, ticks=ticks)
        require("error" not in sample and type(sample["ns"]) is int and sample["ns"] > 0,
                f"{label} unsuccessful launch or duration")
        if r != 0:
            times.append(sample["ns"])
    return median(times), ticks


def check_order(path, names, records, tests):
    """Per-schedule JSON preserves within-schedule order. Also check the interleaving."""
    expected = []
    for stage, order, rounds in (("calibrate", names, range(4)),
                                 ("evaluate", names[::-1], range(1, 4))):
        for r in rounds:
            start = max(r - 1, 0) * len(order) // 3
            for name in order[start:] + order[:start]:
                row = records[name]["trials"][r] if stage == "calibrate" else tests[name][r - 1]
                expected.append(f"{stage} {name} round={r} ns={row['ns']} ticks={row['ticks']} "
                                f"exit=0 bytes={SIZE} match")
    actual = [" ".join(line.split()) for line in path.read_text(encoding="utf-8").splitlines()
              if re.match(r"^(?:calibrate|evaluate)\s+", line) and "round=" in line]
    require(actual == expected, f"{path.name} launch order or trial values")


def check_work(ticks, prior=None):
    # A grouped pixel loop uses one index calculation, two statements per
    # lane, a test and an increment. On full scans all 784 pixels are visited.
    full = ticks["full-1"]
    if prior is not None:
        require(full == prior["full"]["measured_work"], "MNIST baseline work")
    for width in (4, 14):
        saving = 4 * 784 - (784 // width) * (3 + 2 * width)
        require(ticks[f"full-{width}"] == full - CALLS * saving, "full scan work")

    # Grouping preserves each partial sum at a row boundary. One visited
    # row costs 7*11 inner ticks with four lanes and 2*31 with fourteen.
    for order in ("rows", "middle"):
        visited, leftover = divmod(ticks[f"{order}-4"] - ticks[f"{order}-14"], 15)
        require(not leftover and CALLS <= visited <= 28 * CALLS, f"{order} row count")
        if prior is not None:
            scalar = ticks[f"{order}-4"] + (28 * 4 - 7 * 11) * visited
            require(scalar == prior[order]["measured_work"], f"{order} MNIST work")


def stress_ticks(winner, case, full):
    """Use the controlled inputs' exact tie pattern to predict all visited rows."""
    order, width = winner.split("-")
    width = int(width)
    if order == "full":
        cost = 4 * 784 if width == 1 else (784 // width) * (3 + 2 * width)
        return full + CALLS * (cost - 4 * 784)

    # First candidate in each comparison group completes all rows. In the
    # second training update the dark examples also improve in slot 1.
    complete = 2 * 60_000 + 10_000 + 160
    # Each dark training example has 15 then 14 ties at zero, stopping after
    # one row. Every other losing candidate stops at the varying coordinate.
    zero_ties = 160 * (15 + 14)
    decisive = 28 if case == "last" else (1 if order == "middle" else 14)
    visited = complete * 28 + zero_ties + (CALLS - complete - zero_ties) * decisive
    row_cost = 6 + (28 // width) * (3 + 2 * width)
    # An early return skips its final outer increment and loop test.
    return full - CALLS * 4 * 784 + visited * row_cost - 2 * (CALLS - complete)


def replay(folder):
    search = json.loads((folder / "search.json").read_bytes())
    evaluation = json.loads((folder / "evaluation.json").read_bytes())
    source = instantiate(16, CAP)
    fields(search, folder.name, schema="leash-opt-1", cap=CAP, rounds=3,
           source_sha256=digest(source.encode("ascii")))
    known = json.loads((SCALE / "hosted-4/budget.json").read_bytes())
    prior = json.loads((SCALE / "hosted-4/pruning.json").read_bytes())
    output = (SCALE / "models/k16.u8").read_bytes()
    mnist = known["inputs"]["mnist"]
    require(len(output) == SIZE and digest(output) == mnist["expected_sha256"], "MNIST model")
    calibration, reference = search["calibration_sha256"], search["reference_sha256"]
    require(all(re.fullmatch("[0-9a-f]{64}", d) for d in (calibration, reference))
            and calibration != mnist["sha256"] and reference != digest(output),
            "expected a distinct calibration input and output")
    saved = folder / "calibration.u8"
    if saved.exists():
        raw = saved.read_bytes()
        require(len(raw) == SIZE and digest(raw) == reference and raw[:-10_000] == output[:-10_000],
                "calibration model")

    sources = generate(source)
    records = search["candidates"]
    require(set(records) == set(sources), "missing or extra schedules")
    bounds, times, work = {}, {}, {}
    for name, code in sources.items():
        cert = validate(source, code)
        require(name == f"{cert['order']}-{cert['width']}", "schedule label")
        entry = records[name]
        fields(entry, name, **cert, source_sha256=digest(code.encode("ascii")))
        if cert["bound"] > CAP:
            fields(entry, name, status="over-budget", trials=[], median_ns=None)
            continue
        bounds[name] = cert["bound"]
        times[name], work[name] = samples(entry["trials"], range(4), bounds[name], reference, name)
        fields(entry, name, status="verified", median_ns=times[name])
    check_work(work)

    def fastest(costs, cap):
        return min(((costs[n], bounds[n], n) for n in costs if bounds[n] <= cap),
                   default=(None, None, None))[2]

    winner = fastest(times, CAP)
    limits = sorted({min(bounds.values()) - 1, *bounds.values(), CAP})
    fields(search, "calibration", winner=winner, frontier=[[b, fastest(times, b)] for b in limits])
    selected = (folder / "selected.lsh").read_bytes()
    require(selected == sources[winner].encode("ascii")
            and digest(selected) == records[winner]["source_sha256"], "selected source mismatch")

    fields(evaluation, "evaluation", winner=winner, input_sha256=mnist["sha256"])
    require(set(evaluation["trials"]) == set(bounds), "evaluation candidate set")
    test_times, test_work = {}, {}
    for name, bound in bounds.items():
        test_times[name], test_work[name] = samples(
            evaluation["trials"][name], range(1, 4), bound, digest(output), "test " + name)
    check_work(test_work, prior)
    check_order(folder / "trials.log", list(bounds), records, evaluation["trials"])
    require(set(evaluation["stress"]) == {"first", "last"}, "stress cases")
    stress = {}
    for case, trial in evaluation["stress"].items():
        item = known["inputs"][case]
        fields(trial, case, input_sha256=item["sha256"])
        _, stress[case] = samples([trial], [1], bounds[winner], item["expected_sha256"], case)
        baseline = known["programs"]["full"]["runs"][case]["ticks"]
        require(stress[case] == stress_ticks(winner, case, baseline), f"{case} work")

    oracle = fastest(test_times, CAP)
    print(f"{folder.name} verified {len(times)} of {len(records)} within budget. "
          f"Selected {winner} at {times[winner] / 1e6:.3f} ms on calibration.")
    print(f"MNIST median {test_times[winner] / 1e6:.3f} ms, fastest {oracle} "
          f"at {test_times[oracle] / 1e6:.3f} ms. Both stress outputs and tick counts agree.")
    return calibration, reference, work, test_work


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folders", nargs="*", type=Path, help="directories with optimizer results")
    folders = parser.parse_args().folders
    if not folders:
        folders = [ARCHIVE / "hosted"]
        if (ARCHIVE / "local").exists():
            folders.append(ARCHIVE / "local")
    baseline = replay(folders[0])
    for folder in folders[1:]:
        require(replay(folder) == baseline, f"input, model or tick mismatch in {folder.name}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, IndexError) as exc:
        sys.exit(f"REJECT {exc}")
