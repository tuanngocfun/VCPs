"""Batch the budget charge for a loop whose complete iterations cost the same."""
from frontend import BUILTINS
from ranges import modified


def local(e):
    return ((e.tag != "call" or e.token.text in BUILTINS)
            and all(local(t) for t in e.args))


def simple(stmt):
    if stmt.tag in ("let", "call", "return"):
        return local(stmt.parts[-1])
    if stmt.tag == "set":
        return all(local(t) for t in stmt.parts)
    return False


def cost(body):
    """Count the while test and each statement, including explicit returns."""
    stride = 1
    exits = {}
    for stmt in body:
        stride += 1
        if stmt.tag == "if":
            cond, yes, no = stmt.parts
            if not local(cond) or not all(simple(s) for s in yes + no):
                return None
            if not no and len(yes) == 1 and yes[0].tag == "return":
                exits[id(yes[0])] = stride + 1
            elif len(yes) == len(no) and all(s.tag != "return" for s in yes + no):
                stride += len(yes)
            else:
                return None
        elif stmt.tag == "return" or not simple(stmt):
            return None
    return stride, exits


def emit_counted(emitter, stmt):
    """Use a guarded fast path. The caller emits the original loop in the else."""
    test, body = stmt.parts
    if (test.tag != "binary" or test.token.text != "<" or not body
            or body[-1].tag != "set"):
        return False
    counter, stop = test.args
    if counter.tag != "var" or stop.tag not in ("int", "var"):
        return False
    i = counter.binding
    target, step = body[-1].parts
    if (target.tag != "var" or target.binding != i or step.tag != "binary"
            or step.token.text != "+" or step.args[0].binding != i
            or step.args[1].tag != "int" or step.args[1].binding != "1"):
        return False
    info = cost(body)
    if info is None:
        return False
    changed = modified(body[:-1])
    if i in changed or (stop.tag == "var" and (stop.binding == i or stop.binding in changed)):
        return False

    stride, exits = info
    limit = emitter.expr(stop)
    # Nonnegative i and limit >= i make subtraction safe. Check headroom by
    # division before multiplying. The final false condition costs one tick.
    emit = emitter.line
    emit(f"if ({i} >= 0 && {limit} >= {i} && ls_budget > 0 && "
         f"{limit} - {i} <= (ls_budget - 1) / {stride}) {{")
    emitter.indent += 1
    start = emitter.temp(i)
    emit(f"for (; {i} < {limit}; ++{i}) {{")
    # No user calls or filters in this path. Builtins cannot observe the meter.
    # On early return charge just completed iterations and the actual prefix.
    emitter.batch = {key: f"({i} - {start}) * {stride} + {prefix}" for key, prefix in exits.items()}
    emitter.block(body[:-1])
    emitter.batch = None
    emit("}")
    emit(f"ls_budget -= ({i} - {start}) * {stride} + 1;")
    emitter.indent -= 1
    emit("} else {")
    return True
