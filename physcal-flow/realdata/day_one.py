"""Validate the signed equipment record. This checks reported measurements only."""
import argparse
from datetime import date
import json
import math
from pathlib import Path
import re


def number(value, lo=0, hi=math.inf):
    if type(value) not in (int, float):
        return False
    return lo <= value <= hi and (type(value) is int or math.isfinite(value))


def text(value):
    return isinstance(value, str) and bool(value.strip())


def position(d):
    return (number(d["median_mm"], hi=.5)
            and number(d["p95_mm"], d["median_mm"], 1))


CHECKS = {
    "D1": lambda d: number(d["seconds"], 60) and d["continuous"] is True
                    and d["no_drops"] is True,
    "D2": lambda d: number(d["seconds"], 60) and number(d["hz"], 190)
                    and number(d["max_gap_ms"], hi=20),
    "D3": position,
    "D4": lambda d: number(d["median_mm"], hi=.5)
                    and number(d["max_mm"], d["median_mm"], 1),
    "D5": lambda d: type(d["detected"]) is int and 29 <= d["detected"] <= 30,
    "D6": lambda d: number(d["seconds"], 30) and number(d["contacts"], hi=0),
    "D7": lambda d: type(d["highest_mm"]) is int and d["highest_mm"] in (0, 1, 2, 3, 5),
    "D8": lambda d: type(d["air_before"]) is int and 18 <= d["air_before"] <= 20,
    "D9": lambda d: position(d)
                    and number(d["elapsed_min"], 60) and d["retaped"] is True
                    and number(d["change_mm"], hi=.3),
}


def unique_fields(pairs):
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError("Repeated field in day-one report")
    return fields


def check_report(path, session=None):
    """Return [] for a complete reported pass or the list of outstanding issues."""
    try:
        raw = Path(path).read_text(encoding="utf-8")
        blocks = re.findall(r"^```json\s*\n(.*?)^```[ \t]*$", raw, re.M | re.S)
        if len(blocks) != 1:
            return ["Expected one JSON record in DAY_ONE.md"]
        record = json.loads(blocks[0], object_pairs_hook=unique_fields)
        if not isinstance(record, dict):
            return ["Expected a JSON object"]
        tested = date.fromisoformat(record["date_utc"])
    except (OSError, ValueError, TypeError, KeyError):
        return ["Unreadable day-one record or missing UTC date"]
    issues = [key for key in ("operator", "linux", "tablet", "driver", "pen", "refill",
                              "paper", "tape") if not text(record.get(key))]
    if session is not None:
        try:
            if tested > date.fromisoformat(session["recorded_utc"][:10]):
                issues.append("Day-one report postdates session")
            if (record.get("tablet") != session["tablet"]["model"]
                    or record.get("driver") != session["tablet"]["driver"]
                    or record.get("pen") != session["pen"]["model"]):
                issues.append("Day-one hardware or driver mismatch")
        except (KeyError, ValueError, TypeError):
            issues.append("Cannot match session to equipment record")
    if record.get("signed_pass") is not True:
        issues.append("Missing operator sign-off")
    for key in ("bar_x_mm", "bar_y_mm"):
        if not number(record.get(key)) or record[key] <= 0:
            issues.append(key)
    for key, check in CHECKS.items():
        row = record.get(key)
        try:
            ok = isinstance(row, dict) and text(row.get("evidence")) and check(row)
        except (KeyError, OverflowError, TypeError):
            ok = False
        if not ok:
            issues.append(key)
    return issues


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    issues = check_report(parser.parse_args().report)
    if issues:
        parser.exit(1, "Incomplete or failing report: " + ", ".join(issues) + "\n")
    print("Reported measurements and operator sign-off complete. Verify the original logs.")
