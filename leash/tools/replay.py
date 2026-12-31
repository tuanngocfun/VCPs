#!/usr/bin/env python3
"""Replay stored evidence without the C++ compiler. Run from any directory."""
import json
import sys
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory

from check_plan import parse_source, require, unique_fields
from check_pool import verify_pool

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / "evidence/study"


def read(name):
    return json.loads((EVIDENCE / name).read_bytes(), object_pairs_hook=unique_fields)


def minimum_at(points, cap):
    return min(work for size, work in points if size <= cap)


def replay():
    claims = read("claims.json")
    summary = read("pools.json")
    require(set(claims) == set(summary) == {"tones", "matched", "one-byte", "distinct", "masks"},
            "wrong case list")
    build = ROOT / "build"
    build.mkdir(exist_ok=True)
    for name, record in claims.items():
        row = summary[name]
        with TemporaryDirectory(dir=build) as tmp:
            sources = []
            for i, text in enumerate(record["programs"]):
                p = Path(tmp) / f"{i}.leash"
                p.write_text(text, encoding="ascii")
                sources.append(parse_source(p))
                if name == "tones":
                    (build / p.name).write_text(text, encoding="ascii")
        for policy in ("exact", "prefix-sharing"):
            for result, delta in (("positive", 0), ("negative", -1)):
                claim = record[policy][result]
                work = row[policy]["steps"] + delta
                verify_pool(sources, row["byte_limit"], work, claim,
                            prefix_sharing=policy == "prefix-sharing")
                require((claim["choice"] is not None) == (delta == 0), "wrong boundary")
                require(claim["frontier"] == row[policy]["frontier"], "incorrect summary")
                if delta == 0:
                    require(claim["table_bytes"] == row[policy]["bytes"], "incorrect total")
                    require([p["kind"] for p in claim["choice"]] == row[policy]["kinds"],
                            "incorrect plan selection")
        a, b = row["exact"]["frontier"], row["prefix-sharing"]["frontier"]
        caps = range(256 * len(sources) + 1)
        wins = sum(minimum_at(b, c) < minimum_at(a, c) for c in caps)
        print(f"{name}: verified 4 claims, prefix views improve {wins}/{len(caps)} byte caps")

    timing = read("timing.json")
    summary = read("summary.json")
    for batch in timing["batches"]:
        for arm in ("direct", "lut", "offset", "hand"):
            samples = batch[arm]
            stats = summary["timing"][str(batch["pixels"])][arm]
            require(len(samples) == 13 and median(samples) == stats["median"], "median mismatch")
    grid = read("grid.json")
    counts = len(grid), sum(r["baseline"] for r in grid), sum(r["kind"] != "reject" for r in grid)
    require(counts == (summary["cases"], summary["baseline"], summary["accepted"]), "grid counts")
    print("Timing medians and grid counts agree. To regenerate the native runs use make study.")


if __name__ == "__main__":
    try:
        replay()
    except (ValueError, KeyError, TypeError, OSError) as error:
        sys.exit(f"REJECT {error}")
