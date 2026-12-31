"""Exercise three-way snapshots and evidence exports using temporary synthetic data.

Run from the project directory with
    .venv/bin/python -B scripts/bench_purchase.py 100 1000 5000 9999

Each size uses a fresh file-backed SQLite database. Save includes matching and
commit after CSV import. Read times are medians of five calls on one connection.
Export includes reading the entire snapshot, building the XLSX and packaging it.
These are in-process wall times, excluding HTTP, browser work and network I/O.
"""

import argparse
import csv
import io
import json
import platform
import sqlite3
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from bridge import evidence, extract, procurement, runs, store

# Each short data row and the header consume one chunk on the normal CSV path.
MAX_LINES = extract.MAX_CHUNKS - 1
PAGE_SIZE = 25
READS = 5


def source(db, sid, role, lines, revised=False):
    """Five lines per PO. Every tenth invoice line changes in the revised batch."""
    fields = procurement.FIELDS[role]
    sheet = io.StringIO(newline="")
    writer = csv.DictWriter(sheet, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for i in range(lines):
        writer.writerow(
            {
                "po": f"PO-{i // 5:06}",
                "line": f"{i % 5 + 1:03}",
                "qty": 1 + i % 12,
                "price": "15.25" if revised and i % 10 == 0 else "15.00",
                "ref": f"{role}-{i // 5:06}",
            }
        )
    data = sheet.getvalue().encode()
    title = f"{role}{'-revised' if revised else ''}.csv"
    item = store.add(
        db,
        sid,
        title,
        "csv",
        "Benchmark",
        extract.extract(title, data),
        tables=extract.tables(title, data),
        digest=store.fingerprint(data),
    )["item"]
    return {"id": item["id"], "sheet": 0, **{k: i for i, k in enumerate(fields)}}


def measure(call, repeats=1):
    timings = []
    for _ in range(repeats):
        start = time.perf_counter_ns()
        result = call()
        timings.append(time.perf_counter_ns() - start)
    return result, round(statistics.median(timings) / 1_000_000, 3)


def benchmark(path, lines):
    store.init(path, demo=False)
    with store.connect(path) as db:
        sid = db.execute("SELECT id FROM spaces").fetchone()[0]
        config = {"name": "Original", "currency": "USD"}
        for role in procurement.FIELDS:
            config[role] = source(db, sid, role, lines)
        original = runs.create(db, sid, config)
        config.update(name="Revised", invoices=source(db, sid, "invoices", lines, True))
        db.commit()
        before = path.stat().st_size

        def save():
            with db:
                return runs.create(db, sid, config)

        current, save_ms = measure(save)
        growth = path.stat().st_size - before
        rid = current["id"]
        changed = (lines + 9) // 10
        if original["counts"]["match"] != lines or current["counts"] != {
            "match": lines - changed,
            "exception": changed,
            "pending": 0,
        }:
            raise RuntimeError("Unexpected synthetic match results")

        def page(**filters):
            with db:
                return runs.detail(db, sid, rid, {"limit": PAGE_SIZE, **filters})

        first, page_ms = measure(page, READS)
        diff, diff_ms = measure(
            lambda: page(against=original["id"], change="changed"), READS
        )
        if (
            len(first["rows"]) != min(lines, PAGE_SIZE)
            or diff["diff"]["unchanged"] != lines - changed
            or diff["diff"]["changed"] != changed
            or diff["filtered"] != changed
            or len(diff["rows"]) != min(changed, PAGE_SIZE)
        ):
            raise RuntimeError("Unexpected page or comparison results")

        archive, export_ms = measure(lambda: evidence.bundle(runs.full(db, sid, rid)))
        manifest, verify_ms = measure(lambda: evidence.verify_bundle(archive))
        return {
            "lines": lines,
            "changed": changed,
            "save_ms": save_ms,
            "first_page_ms": page_ms,
            "diff_ms": diff_ms,
            "export_ms": export_ms,
            "verify_ms": verify_ms,
            "db_growth_bytes": growth,
            "xlsx_bytes": manifest["files"]["evidence.xlsx"]["bytes"],
            "zip_bytes": len(archive),
        }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sizes", type=int, nargs="*", default=[100, 1000, 5000])
    args = parser.parse_args()
    if not all(1 <= n <= MAX_LINES for n in args.sizes):
        parser.error(f"Each CSV size must be between 1 and {MAX_LINES} lines.")
    print(
        json.dumps(
            {
                "python": platform.python_version(),
                "sqlite": sqlite3.sqlite_version,
                "algorithm": procurement.ALGORITHM_VERSION,
                "csv_max_lines": MAX_LINES,
                "page_size": PAGE_SIZE,
                "page_and_diff_repeats": READS,
            }
        ),
        flush=True,
    )
    scratch = ROOT / ".tmp"
    scratch.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch, prefix="bench-") as directory:
        # Keep openpyxl's temporary sheet files alongside the benchmark databases.
        tempfile.tempdir = directory
        for i, lines in enumerate(args.sizes):
            result = benchmark(Path(directory) / f"run-{i}.sqlite", lines)
            print(json.dumps(result), flush=True)


if __name__ == "__main__":
    main()
