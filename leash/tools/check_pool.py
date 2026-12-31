#!/usr/bin/env python3
"""Check a Leash pool claim by enumerating the menu product independently."""

import json
import re
import sys
from itertools import product
from pathlib import Path

if __package__:
    from .check_plan import evaluate, parse_source, require, unique_fields, verify
else:
    from check_plan import evaluate, parse_source, require, unique_fields, verify


def buckets(outputs, shift, bias):
    """Return bucket contents only when every input in each bucket agrees."""
    values = []
    for x, y in enumerate(outputs):
        index = (x + bias) // (1 << shift)
        if index == len(values):
            values.append(y)
        elif values[index] != y:
            return None
    return values


def menu(source):
    """Build the canonical candidates, then apply only this source's limits."""
    options = []

    def offer(kind, cost, *, keys=(), values=(), shift=0, bias=0, threshold=0):
        size = len(keys) + len(values)
        work = cost * source["pixels"]
        if size <= source["table"] and work <= source["steps"]:
            options.append(dict(
                source, ops=[op.copy() for op in source["ops"]], kind=kind,
                keys=list(keys), values=list(values), shift=shift, bias=bias,
                threshold=threshold, steps_per_pixel=cost, worst_steps=work,
                table_bytes=size,
            ))

    outputs = [evaluate(source["ops"], x) for x in range(256)]
    keys = [x for x in range(1, 256) if outputs[x] != outputs[x - 1]]
    runs = [outputs[x] for x in [0, *keys]]
    offer("direct", len(source["ops"]) + 2)
    offer("lut", 3, values=outputs)
    offer("runs", 3 + 2 * len(keys).bit_length(), keys=keys, values=runs)
    if runs == [0, 255]:
        offer("threshold", 3, threshold=keys[0])

    # Width selection depends on exactness, even if the resulting plan
    # exceeds the local limits. Try sizes and offsets directly on all bytes.
    best_prefix = 0
    for shift in range(8, 0, -1):
        values = buckets(outputs, shift, 0)
        if values is not None:
            best_prefix = shift
            offer("prefix", 4, values=values, shift=shift)
            break
    for shift in range(8, best_prefix, -1):
        for bias in range(1, 1 << shift):
            values = buckets(outputs, shift, bias)
            if values is not None:
                offer("offset", 5, values=values, shift=shift, bias=bias)
                return options
    return options


def totals(plans, prefix_sharing=False):
    payloads = {(tuple(p["keys"]), tuple(p["values"])) for p in plans}
    size = sum(len(keys) + len(values) for keys, values in payloads if keys)
    arrays = [values for keys, values in payloads if not keys and values]
    if prefix_sharing:
        # A shorter table can use the start of a longer one. Only maximal
        # arrays need storage, even when several arrays share a prefix.
        arrays = [a for a in arrays if not any(
            len(b) > len(a) and b[:len(a)] == a for b in arrays
        )]
    size += sum(map(len, arrays))
    return size, sum(p["worst_steps"] for p in plans)


def frontier(menus, prefix_sharing=False):
    """Global limits do not prune the reported tradeoff curve."""
    best_at_size = {}
    for plans in product(*menus):
        size, work = totals(plans, prefix_sharing=prefix_sharing)
        if size not in best_at_size or work < best_at_size[size]:
            best_at_size[size] = work
    points = []
    for size, work in sorted(best_at_size.items()):
        if not points or work < points[-1][1]:
            points.append([size, work])
    return points


def verify_pool(sources, byte_limit, step_limit, claim, prefix_sharing=False):
    require(1 <= len(sources) <= 6, "expected 1 to 6 sources")
    require(type(byte_limit) is int and 0 <= byte_limit <= 1536, "invalid byte limit")
    require(type(step_limit) is int and 0 <= step_limit <= 60000000000, "invalid step limit")
    fields = {"format", "table", "steps", "frontier", "choice", "table_bytes", "worst_steps"}
    require(type(claim) is dict and set(claim) == fields, "wrong pool fields")
    expected_format = "leash-pool-prefix-1" if prefix_sharing else "leash-pool-1"
    require(claim["format"] == expected_format, "wrong pool format")
    for field, limit in (("table", byte_limit), ("steps", step_limit)):
        require(type(claim[field]) is int and claim[field] == limit, f"wrong pool {field}")
    points = claim["frontier"]
    require(type(points) is list and all(
        type(pair) is list and len(pair) == 2 and all(type(n) is int for n in pair)
        for pair in points
    ), "expected integer pairs on frontier")

    menus = [menu(source) for source in sources]
    expected = frontier(menus, prefix_sharing=prefix_sharing)
    require(points == expected, "incorrect pool frontier")
    optimum = min(((work, size) for size, work in expected
                   if size <= byte_limit and work <= step_limit), default=None)
    choice = claim["choice"]
    if optimum is None:
        require(choice is None and claim["table_bytes"] is None and claim["worst_steps"] is None,
                "infeasible pool requires null choice and totals")
        return f"OK infeasible | {len(points)} frontier points"

    require(type(choice) is list and len(choice) == len(sources), "expected a plan per source")
    for i, (source, plan, options) in enumerate(zip(sources, choice, menus), 1):
        verify(source, plan)
        require(plan in options, f"source {i} plan is outside its canonical menu")
    size, work = totals(choice, prefix_sharing=prefix_sharing)
    for field, actual in (("table_bytes", size), ("worst_steps", work)):
        require(type(claim[field]) is int and claim[field] == actual, f"incorrect pool {field}")
    require((work, size) == optimum, "choice is infeasible or suboptimal")
    return f"OK feasible | {len(points)} frontier points | {work} steps | {size} table bytes"


def decimal(token):
    require(re.fullmatch(r"0|[1-9][0-9]*", token), "expected canonical unsigned decimal")
    return int(token)


if __name__ == "__main__":
    try:
        args = sys.argv[1:]
        sharing = args[:1] == ["--prefix-sharing"]
        if sharing:
            args = args[1:]
        require(4 <= len(args) <= 9,
                "usage: python3 tools/check_pool.py [--prefix-sharing] BYTES STEPS "
                "CLAIM.json PROGRAM.leash [...]")
        limits = [decimal(token) for token in args[:2]]
        claim = json.loads(Path(args[2]).read_text(encoding="utf-8"),
                           object_pairs_hook=unique_fields)
        programs = [parse_source(Path(path)) for path in args[3:]]
        print(verify_pool(programs, *limits, claim, prefix_sharing=sharing))
    except (ValueError, OSError, RecursionError) as error:
        print(f"REJECT {error}", file=sys.stderr)
        sys.exit(1)
