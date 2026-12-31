#!/usr/bin/env python3
"""Replay a Leash plan against its source without calling the C++ planner."""

import json
import re
import sys
from bisect import bisect_right
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def parse_source(path):
    with path.open("rb") as stream:
        raw = stream.read(8193)
    require(len(raw) <= 8192, "source exceeds 8192 bytes")
    require(all(b in (9, 10, 13) or 32 <= b <= 126 for b in raw),
            "use printable ASCII, tab, CR or LF")
    rows = []
    for line in raw.decode("ascii").split("\n"):
        code = line.partition("#")[0].strip(" \t\r")
        if code:
            rows.append(re.split(r"[ \t\r]+", code))
    require(6 <= len(rows) <= 69, "expected five directives and 1 to 64 operations")
    require(rows[0] == ["leash", "1"], "expected leash 1")
    require(rows[4] == ["effects", "none"], "expected effects none")

    def number(token, low, high):
        require(re.fullmatch(r"0|-?[1-9][0-9]*", token), "invalid integer")
        value = int(token)
        require(low <= value <= high, f"integer outside [{low}, {high}]")
        return value

    source = {"format": "leash-1", "effects": "none", "ops": []}
    limits = [("pixels", 1, 67108864), ("steps", 0, 10000000000), ("table", 0, 256)]
    for row, (name, low, high) in zip(rows[1:4], limits):
        require(len(row) == 2 and row[0] == name, f"expected {name} directive")
        source[name] = number(row[1], low, high)
    ranges = {
        "invert": [],
        "add": [(-255, 255)],
        "muldiv": [(0, 255), (1, 255)],
        "clip": [(0, 255), (0, 255)],
        "threshold": [(0, 255)],
        "quantize": [(1, 255)],
    }
    for name, *args in rows[5:]:
        require(name in ranges and len(args) == len(ranges[name]), f"invalid operation {name}")
        args = [number(arg, *bounds) for arg, bounds in zip(args, ranges[name])]
        require(name != "clip" or args[0] <= args[1], "reversed clip range")
        source["ops"].append([name, *args])
    return source


def evaluate(ops, x):
    for name, *args in ops:
        if name == "invert":
            x = 255 - x
        elif name == "add":
            x += args[0]
        elif name == "muldiv":
            x = x * args[0] // args[1]
        elif name == "clip":
            x = min(args[1], max(args[0], x))
        elif name == "threshold":
            x = 255 if x >= args[0] else 0
        elif name == "quantize":
            x -= x % args[0]
        else:
            raise ValueError("unknown operation")
        x = max(0, min(x, 255))
    return x


def unique_fields(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON field")
    return obj


def verify(source, plan):
    metrics = {"steps_per_pixel", "worst_steps", "table_bytes"}
    fields = set(source) | metrics | {"kind", "shift", "bias", "threshold", "keys", "values"}
    require(type(plan) is dict and set(plan) == fields, "wrong plan fields")
    # JSON booleans and floats can compare equal to Python integers.
    for field in metrics | {"shift", "bias", "threshold", "pixels", "steps", "table"}:
        require(type(plan[field]) is int, f"expected integer {field}")
    for field, expected in source.items():
        require(plan[field] == expected, f"source mismatch in {field}")
    require(all(type(n) is int for op in plan["ops"] for n in op[1:]), "non-integer argument")
    keys, values, shift = plan["keys"], plan["values"], plan["shift"]
    for array in (keys, values):
        require(type(array) is list and all(type(b) is int and 0 <= b <= 255 for b in array),
                "expected array of bytes")
    size = len(keys) + len(values)
    require(plan["table_bytes"] == size <= source["table"], "incorrect or excessive table size")

    kind = plan["kind"]
    bias = plan["bias"]
    require(kind == "offset" or bias == 0, "unexpected bias")
    require(kind == "threshold" or plan["threshold"] == 0, "unexpected threshold")
    if kind == "direct":
        require(shift == 0 and size == 0, "invalid direct plan")
        cost = len(source["ops"]) + 2
    elif kind == "threshold":
        require(shift == 0 and size == 0 and 1 <= plan["threshold"] <= 255, "invalid threshold")
        cost = 3
    elif kind in ("lut", "prefix"):
        require(shift == 0 if kind == "lut" else 1 <= shift <= 8, "invalid shift")
        require(not keys and len(values) == 256 >> shift, "invalid lookup table")
        cost = 3 if kind == "lut" else 4
    elif kind == "offset":
        require(1 <= shift <= 8 and 1 <= bias < 2**shift, "invalid offset partition")
        require(not keys and len(values) == 1 + (255 + bias) // 2**shift, "invalid offset table")
        cost = 5
    elif kind == "runs":
        require(shift == 0 and len(values) == len(keys) + 1, "invalid run lengths")
        require(all(a < b for a, b in zip([0] + keys, keys)), "invalid run boundaries")
        cost = 3 + 2 * len(keys).bit_length()
    else:
        raise ValueError("unknown plan kind")

    require(plan["steps_per_pixel"] == cost, "incorrect cost per pixel")
    total = cost * source["pixels"]
    require(plan["worst_steps"] == total <= source["steps"], "incorrect or excessive work")
    for x in range(256):
        expected = evaluate(source["ops"], x)
        if kind == "direct":
            actual = evaluate(plan["ops"], x)
        elif kind == "threshold":
            actual = 255 if x >= plan["threshold"] else 0
        elif kind == "runs":
            actual = values[bisect_right(keys, x)]
        else:
            actual = values[(x + bias) // (2**shift)]
        require(actual == expected, f"input {x} gives {actual}, expected {expected}")
    return f"OK {kind} | 256/256 inputs | {total} worst-case steps | {size} table bytes"


if __name__ == "__main__":
    try:
        require(len(sys.argv) == 3, "usage: python3 check_plan.py SOURCE PLAN")
        program = parse_source(Path(sys.argv[1]))
        with Path(sys.argv[2]).open("rb") as stream:
            raw = stream.read(16385)
        require(len(raw) <= 16384, "plan exceeds 16384 bytes")
        certificate = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields)
        print(verify(program, certificate))
    except (ValueError, OSError, RecursionError) as error:
        print(f"REJECT {error}", file=sys.stderr)
        sys.exit(1)
