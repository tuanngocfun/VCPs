"""Closed integer ranges for expression occurrences in checked programs."""
from bounds import induction, Unknown
from indices import assignments as modified, cell_counts

MIN, MAX = -(1 << 63), (1 << 63) - 1


def enclosed(lo, hi):
    return (lo, hi) if MIN <= lo <= hi <= MAX else None


def arithmetic(op, x, y):
    if x is None or y is None:
        return None
    a, b = x
    c, d = y
    if op == "+":
        return enclosed(a + c, b + d)
    if op == "-":
        return enclosed(a - d, b - c)
    if op == "*":
        ends = (a*c, a*d, b*c, b*d)
        return enclosed(min(ends), max(ends))
    if op == "/" and c == d and c > 0:
        def quotient(v):
            return v // c if v >= 0 else -((-v) // c)
        return quotient(a), quotient(b)
    if op == "%" and c == d and c > 0:
        return (0 if a >= 0 else 1-c, c-1)
    return None


def infer(program):
    """Prove joint array invariants before removing individual checks."""
    if not program.arrays:
        return {}, {}
    calls_main = False
    changed = set()
    for fn in program.functions.values():
        changed.update(modified(fn.body))

    def scan(arrays):
        facts, stores = {}, {a: [] for a in program.arrays}

        def expr(e, env):
            nonlocal calls_main
            if e.tag == "call" and e.token.text == "main":
                calls_main = True
            args = [expr(arg, env) for arg in e.args]
            op = e.token.text
            bounds = None
            if e.tag == "var":
                bounds = env.get(e.binding)
            elif e.tag == "int":
                bounds = (int(e.binding),) * 2
            elif e.tag == "call" and op == "read":
                bounds = (-1, 255)
            elif e.tag == "index":
                bounds = arrays.get(op)
            elif e.tag == "binary":
                bounds = arithmetic(op, *args)
            if bounds is not None:
                facts[id(e)] = bounds
            return bounds

        def block(body, env):
            env = env.copy()
            for i, s in enumerate(body):
                a = s.parts
                if s.tag == "let":
                    value = expr(a[1], env)
                    if s.binding not in changed:
                        env[s.binding] = value
                elif s.tag == "set":
                    expr(a[0], env)
                    expr(a[1], env)
                    if a[0].tag == "index":
                        stores[a[0].token.text].append(a[1])
                elif s.tag == "while":
                    expr(a[0], env)
                    inner = env.copy()
                    try:
                        counter, limit = induction(body[i-1] if i else None, s)
                        if limit and counter not in modified(a[1][:-1]):
                            inner[counter] = (0, limit - 1)
                    except Unknown:
                        pass
                    block(a[1], inner)
                elif s.tag == "if":
                    expr(a[0], env)
                    for arm in a[1:]:
                        block(arm, env)
                else:
                    expr(a[-1], env)

        for fn in program.functions.values():
            block(fn.body, {})
        return facts, stores

    # Arrays start at zero. Remove candidates until all stores preserve the
    # joint invariant, including stores through calls and recursive functions.
    small = {}
    for lo, hi in ((-1, 255), (-(1 << 31), (1 << 31) - 1)):
        proposed = {a: (lo, hi) for a in program.arrays if a not in small}
        for _ in range(8):
            if not proposed:
                break
            facts, stores = scan(small | proposed)
            invalid = {a for a in proposed if any(
                id(e) not in facts or facts[id(e)][0] < lo or facts[id(e)][1] > hi
                for e in stores[a])}
            if not invalid:
                small.update(proposed)
                break
            for a in invalid:
                del proposed[a]
        # If iteration stopped early, keep only previously proven invariants.

    facts, stores = scan(small)
    counts = {} if calls_main else cell_counts(program.functions["main"], changed)

    # If each write adds a bounded term to some previous A element, the
    # largest magnitude can grow by at most that bound per statement.
    # Use only previously proven facts independent of this new bound.
    for name in stores.keys() - small.keys():
        peak = 0
        per_slot = 0
        for rhs in stores[name]:
            if (rhs.tag != "binary" or rhs.token.text != "+"
                    or rhs.args[0].tag != "index" or rhs.args[0].token.text != name
                    or id(rhs.args[1]) not in facts):
                break
            term = max(map(abs, facts[id(rhs.args[1])]))
            peak = max(peak, term)
            # A shifted read can propagate many prior increments in one
            # assignment. Fall back globally if even one site lacks a proof.
            if id(rhs) not in counts or per_slot is None:
                per_slot = None
            else:
                per_slot += term * counts[id(rhs)]
        else:
            bound = peak * program.budget
            if per_slot is not None:
                bound = min(bound, per_slot)
            if bound <= MAX:
                small[name] = (-bound, bound)
    return scan(small)[0], small
