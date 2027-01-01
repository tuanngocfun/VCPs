"""Closed integer ranges for expression occurrences in checked programs."""
from bounds import induction, Unknown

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


def modified(body):
    changed = set()
    for s in body:
        if s.tag == "set" and s.parts[0].tag == "var":
            changed.add(s.parts[0].binding)
        elif s.tag in ("if", "while"):
            for arm in s.parts[1:]:
                changed.update(modified(arm))
    return changed


def infer(program):
    """Prove joint array invariants before removing individual checks."""
    if not program.arrays:
        return {}
    changed = set()
    for fn in program.functions.values():
        changed.update(modified(fn.body))

    def scan(arrays):
        facts, stores = {}, {a: [] for a in program.arrays}

        def expr(e, env):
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
    small = {a: (-1, 255) for a in program.arrays}
    for _ in range(8):
        facts, stores = scan(small)
        invalid = {a for a in small if any(
            id(e) not in facts or facts[id(e)][0] < -1 or facts[id(e)][1] > 255
            for e in stores[a])}
        if not invalid:
            break
        for a in invalid:
            del small[a]
    else:
        # Never use the assumptions of an unfinished fixed point.
        return scan({})[0]

    # If each write adds a bounded term to some previous A element, the
    # largest magnitude can grow by at most that bound per statement.
    # Use only previously proven facts independent of this new bound.
    for name in stores.keys() - small.keys():
        peak = 0
        for rhs in stores[name]:
            if (rhs.tag != "binary" or rhs.token.text != "+"
                    or rhs.args[0].tag != "index" or rhs.args[0].token.text != name
                    or id(rhs.args[1]) not in facts):
                break
            peak = max(peak, *map(abs, facts[id(rhs.args[1])]))
        else:
            bound = peak * program.budget
            if bound <= MAX:
                small[name] = (-bound, bound)
    return scan(small)[0]
