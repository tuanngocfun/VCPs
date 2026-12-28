"""Gate 2. Two different UTC recording days for the same self-study writer."""
import argparse
from datetime import datetime
import json
from pathlib import Path


def gate(days, validate):
    if len(days) != 2:
        raise ValueError("Need two session directories")
    sessions = [json.loads((d/"session.json").read_text()) for d in days]
    if any(s["stage"] != "self" for s in sessions):
        raise ValueError("Only self sessions qualify")
    if len({s["writer"]["id"] for s in sessions}) != 1:
        raise ValueError("Expected one writer")
    dates = [datetime.strptime(s["recorded_utc"], "%Y-%m-%dT%H:%M:%SZ").date() for s in sessions]
    if len(set(dates)) != 2 or len({s["session_id"] for s in sessions}) != 2:
        raise ValueError("Need distinct days and visits")
    statuses = [validate([str(d)]) for d in days]
    if statuses == [0, 0]:
        return 0
    return 2 if all(code in (0, 2) for code in statuses) else 1


if __name__ == "__main__":
    from validate_session import main
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("days", type=Path, nargs=2)
    try:
        status = gate(p.parse_args().days, main)
    except (OSError, ValueError, KeyError) as e:
        p.exit(1, f"Gate 2 blocked: {e}\n")
    print({0:"Gate 2 passed", 1:"Gate 2 failed", 2:"Gate 2 open"}[status])
    raise SystemExit(status)
