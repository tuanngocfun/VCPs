"""Upper bounds on additive writes to any one slot of a Leash array."""
from bounds import induction, Unknown


def affine(e, env):
    """Constant plus coefficients of enclosing induction variables, or unknown."""
    if e.tag == "int":
        return int(e.binding), {}
    if e.tag == "var":
        return env.get(e.binding)
    if e.tag != "binary" or e.token.text not in ("+", "-", "*"):
        return None
    left, right = (affine(arg, env) for arg in e.args)
    if left is None or right is None:
        return None
    a, x = left
    b, y = right
    if e.token.text == "*":
        if x and y:
            return None
        offset = a*b
        terms = {k: v * (b if x else a) for k, v in (x or y).items()}
    else:
        sign = 1 if e.token.text == "+" else -1
        offset = a + sign*b
        terms = {k: x.get(k, 0) + sign*y.get(k, 0) for k in x.keys() | y.keys()}
    # Bound analysis cost even for repeated squaring in local definitions.
    if all(abs(v) <= 2**63 for v in (offset, *terms.values())):
        return offset, {k: v for k, v in terms.items() if v}
    return None


def multiplicity(axes, strides):
    """Freeze colliding counters. Remaining strides give an injective map."""
    span, count = 0, 1
    for stride, n in sorted((abs(strides.get(k, 0)), v) for k, v in axes.items()):
        if stride > span:
            # A change here cannot be canceled by all smaller axes combined.
            span += stride * (n - 1)
        else:
            count *= n
    return count


def cell_counts(main, changed):
    """Call only for a single entry to main. Other stores get no local bound."""
    counts = {}

    def walk(body, env, axes):
        env = env.copy()
        for i, stmt in enumerate(body):
            args = stmt.parts
            if stmt.tag == "let" and stmt.binding not in changed:
                env[stmt.binding] = affine(args[1], env)
            elif stmt.tag == "while":
                try:
                    counter, limit = induction(body[i-1] if i else None, stmt)
                except Unknown:
                    continue
                if limit and counter not in assignments(args[1][:-1]):
                    walk(args[1], env | {counter: (0, {counter: 1})}, axes | {counter: limit})
            elif stmt.tag == "if":
                for arm in args[1:]:
                    walk(arm, env, axes)
            elif stmt.tag == "set":
                dst, rhs = args
                if (dst.tag != "index" or rhs.tag != "binary" or rhs.token.text != "+"
                        or rhs.args[0].tag != "index" or dst.token.text != rhs.args[0].token.text):
                    continue
                index = affine(dst.args[0], env)
                if index is not None and index == affine(rhs.args[0].args[0], env):
                    counts[id(rhs)] = multiplicity(axes, index[1])

    walk(main.body, {}, {})
    return counts


def assignments(body):
    changed = set()
    for s in body:
        if s.tag == "set" and s.parts[0].tag == "var":
            changed.add(s.parts[0].binding)
        elif s.tag in ("if", "while"):
            for arm in s.parts[1:]:
                changed.update(assignments(arm))
    return changed
