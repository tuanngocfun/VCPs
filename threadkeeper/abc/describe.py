"""Describe anonymous Threadkeeper exports. Supply one file per person."""

import argparse
import json
from collections import Counter
from pathlib import Path
from statistics import median


CROSSOVER = "threadkeeper-abc-1"
PARALLEL = "threadkeeper-abc-parallel-1"
ARMS = ("ABC", "BCA", "CAB", "ACB", "CBA", "BAC")
TOPICS = ("123", "312", "231", "213", "321", "132")
OUTCOMES = ("same", "partial", "different", "changed", "unsure", "pass", "missing")
FIELDS = {"position", "topic", "arm", "outcome", "agency", "breakMs", "replyMs", "skipped"}


def unique_keys(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate key")
    return obj


def validate(data):
    if not isinstance(data, dict) or data.keys() != {"schema", "order", "rounds"}:
        raise ValueError("unexpected or missing export fields")
    schema, order, rows = data["schema"], data["order"], data["rounds"]
    if schema not in (CROSSOVER, PARALLEL):
        raise ValueError("unknown schema")
    if type(order) is not int or not 1 <= order <= (6 if schema == CROSSOVER else 18):
        raise ValueError("invalid order")
    if not isinstance(rows, list) or len(rows) != 3:
        raise ValueError("expected three rounds")
    group, sequence = divmod(order - 1, 6)
    arms = ARMS[sequence] if schema == CROSSOVER else "ABC"[group] * 3
    for i, row in enumerate(rows):
        if not isinstance(row, dict) or row.keys() != FIELDS:
            raise ValueError("unexpected or missing round fields")
        if (type(row["position"]) is not int or row["position"] != i + 1
                or type(row["topic"]) is not int or row["topic"] != int(TOPICS[sequence][i])
                or row["arm"] != arms[i]):
            raise ValueError("round does not match assigned order")
        if row["outcome"] not in OUTCOMES or type(row["skipped"]) is not bool:
            raise ValueError("invalid outcome or skipped flag")
        agency = row["agency"]
        if agency is not None and (type(agency) is not int or not 1 <= agency <= 5):
            raise ValueError("invalid agency")
        if (row["replyMs"] is None) != (row["outcome"] == "missing"):
            raise ValueError("replyMs must be null exactly when outcome is missing")
        for ms in (row["breakMs"], row["replyMs"] if row["replyMs"] is not None else 0):
            if type(ms) is not int or ms < 0:
                raise ValueError("invalid duration")


def summarize(rows, files):
    outcomes = Counter(r["outcome"] for r in rows)
    replies = [r["replyMs"] for r in rows if r["replyMs"] is not None]
    ratings = [r["agency"] for r in rows if r["agency"] is not None]
    agency = {str(i): ratings.count(i) for i in range(1, 6)}
    agency["missing"] = len(rows) - len(ratings)
    return {
        "files": files,
        "rounds": len(rows),
        "outcomes": {o: outcomes[o] for o in OUTCOMES},
        "sameOverAll": outcomes["same"] / len(rows) if rows else None,
        "medianReplyMs": median(replies) if replies else None,
        "agency": agency,
        "medianAgency": median(ratings) if ratings else None,
    }


def describe(paths, practice=False):
    schema = None
    seen = set()
    files = Counter()
    rows = {arm: [] for arm in "ABC"}
    practice_files = 0
    for n, path in enumerate(paths, 1):
        try:
            stat = path.stat()
            key = (stat.st_dev, stat.st_ino)
            if key in seen:
                raise ValueError("repeated file")
            seen.add(key)
            data = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=unique_keys)
            validate(data)
            if schema and schema != data["schema"]:
                raise ValueError("separate crossover and parallel exports")
            schema = data["schema"]
            skipped = any(r["skipped"] for r in data["rounds"])
            if skipped and not practice:
                raise ValueError("skipped break detected, use --practice for rehearsals")
            practice_files += skipped
            if 0 < practice_files < n:
                raise ValueError("separate practice and unskipped exports")
            files.update({r["arm"] for r in data["rounds"]})
            for row in data["rounds"]:
                rows[row["arm"]].append(row)
        except (OSError, UnicodeError, json.JSONDecodeError, RecursionError):
            raise ValueError(f"input {n} is unreadable or malformed") from None
        except ValueError as exc:
            raise ValueError(f"input {n} {exc}") from None
    if not seen:
        raise ValueError("supply at least one export")
    return {
        "schema": schema,
        "files": len(seen),
        "practiceFiles": practice_files,
        "warning": "Repeated observations within one person are dependent. Supply one file per person.",
        "arms": {arm: summarize(rows[arm], files[arm]) for arm in "ABC"},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--practice", action="store_true", help="allow skipped breaks in a separate batch")
    parser.add_argument("files", metavar="FILE", type=Path, nargs="+")
    args = parser.parse_args()
    try:
        print(json.dumps(describe(args.files, args.practice), indent=2, allow_nan=False))
    except ValueError as error:
        parser.error(str(error))
