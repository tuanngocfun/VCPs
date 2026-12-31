"""Conservative work/stream bounds for a counted-loop subset of Leash 2."""
from collections import Counter
from graphlib import CycleError, TopologicalSorter
from math import prod

from frontend import BUILTINS


class Unknown(Exception):
    """A program outside the analyzable subset can still use runtime metering."""


def literal(e):
    return int(e.binding) if e.tag == "int" else None


def volume(env):
    return prod(high - low for low, high in env.values())


def events(expr, count):
    # Charge both sides of short circuit expressions. Stopping early saves work.
    costs = Counter()
    if expr.tag == "call":
        name = expr.token.text
        if name not in BUILTINS:
            costs["call/" + name] += count
        elif name in ("read", "write"):
            costs[name] += count
    for arg in expr.args:
        costs.update(events(arg, count))
    return costs


def induction(prev, loop):
    test, body = loop.parts
    if (prev and prev.tag == "let" and literal(prev.parts[1]) == 0
            and test.tag == "binary" and test.token.text == "<"
            and test.args[0].binding == prev.binding and literal(test.args[1]) is not None
            and literal(test.args[1]) >= 0 and body and body[-1].tag == "set"):
        dest, inc = body[-1].parts
        if (dest.binding == prev.binding and inc.tag == "binary" and inc.token.text == "+"
                and inc.args[0].binding == prev.binding and literal(inc.args[1]) == 1):
            return prev.binding, literal(test.args[1])
    raise Unknown(f"line {loop.token.line}: expected zero-based counted loop")


def branch(test, yes, no, env):
    # An index partition exactly splits this rectangular iteration domain.
    if test.tag == "binary" and test.token.text == "<":
        key = test.args[0].binding
        threshold = literal(test.args[1])
        if key in env and threshold is not None:
            low, high = env[key]
            mid = max(low, min(high, threshold))
            return (block(yes, env | {key: (low, mid)})
                    + block(no, env | {key: (mid, high)}))
    # Unknown conditions can differ for each iteration. Summing the maxima of
    # branch totals would be unsafe if the branch costs varied with an index.
    # Summing both arms is conservative even for such mixed selections.
    return block(yes, env) + block(no, env)


def block(body, env):
    result = Counter()
    count = volume(env)
    for i, statement in enumerate(body):
        tag, a = statement.tag, statement.parts
        if tag == "while":
            key, n = induction(body[i-1] if i else None, statement)
            # The condition runs n+1 times. Charge each trailing increment
            # here so assignments to the induction variable anywhere else fail.
            result["statements"] += (2 * n + 1) * count
            result.update(block(a[1][:-1], env | {key: (0, n)}))
            continue
        if tag != "return":
            result["statements"] += count
        if tag == "if":
            result.update(events(a[0], count))
            result.update(branch(*a, env))
        elif tag == "set":
            if a[0].binding in env:
                raise Unknown(f"line {statement.token.line}: loop counter modified")
            result.update(events(a[0], count))
            result.update(events(a[1], count))
        elif tag in ("let", "return", "call"):
            result.update(events(a[-1], count))
        else:
            raise Unknown(f"unsupported statement {tag}")
    return result


def summarize(program):
    """Count each reachable body once. Compose calls without expanding paths."""
    pending = ["main"]
    direct, edges = {}, {}
    while pending:
        name = pending.pop()
        if name in direct:
            continue
        local = block(program.functions[name].body, {})
        # A function invocation executes at most one return. The expressions
        # at every possible return site were already included by block().
        local["statements"] += 1
        direct[name] = local
        edges[name] = {key[5:]: n for key, n in local.items()
                       if key.startswith("call/") and n and key[5:] in program.functions}
        pending.extend(edges[name])
    try:
        order = list(TopologicalSorter(edges).static_order())
    except CycleError as exc:
        raise Unknown("recursive calls: " + " -> ".join(exc.args[1])) from exc

    # Propagate invocation multiplicities from callers to callees. A second
    # edge to an already seen function adds to its count, not another AST walk.
    visits = Counter(main=1)
    depth = {"main": 1}
    totals = Counter()
    breakdown = {}
    for name in reversed(order):
        times = visits[name]
        for child, multiplicity in edges[name].items():
            visits[child] += times * multiplicity
            depth[child] = max(depth.get(child, 0), depth[name] + 1)
        for key, n in direct[name].items():
            if not key.startswith("call/") or key[5:] in program.filters:
                totals[key] += times * n
        breakdown[name] = {"invocations": times, "calls_per_invocation": edges[name],
                           "local_statements": direct[name]["statements"]}
    return totals, breakdown, max(depth.values())


def analyze(program, plans):
    counts, breakdown, depth = summarize(program)
    statements = counts["statements"]
    filters = {}
    for name, plan in sorted(plans.items()):
        calls = counts["call/" + name]
        filters[name] = {"calls": calls, "limit": plan["pixels"],
                         "work": calls * plan["steps_per_pixel"]}
    bound = statements + sum(info["work"] for info in filters.values())
    return {"proven": bound <= program.budget and depth <= 128 and all(
                f["calls"] <= f["limit"] for f in filters.values()),
            "budget": program.budget, "statements": statements, "work_bound": bound,
            "read_bound": counts["read"], "write_bound": counts["write"],
            "filters": filters, "call_depth_bound": depth, "functions": breakdown}
