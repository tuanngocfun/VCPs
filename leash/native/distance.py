"""Version a pure squared-distance reduction over contiguous integer slices.

The fast path is speculative only over *reads*. If any guard fails, execute
the ordinary loop from its original state, including its exact diagnostics.
"""


def binary(e, op):
    return e.tag == "binary" and e.token.text == op


def same(e, binding):
    return e.tag == "var" and e.binding == binding


def slice_access(program, expr, counter, total, count, guards):
    """Accept A[i], A[b+i] or A[b+c+i] with loop-invariant offsets."""
    if expr.tag != "index":
        return None
    name = expr.token.text
    remaining = program.arrays[name] - count
    if remaining < 0:
        return None
    index = expr.args[0]
    if same(index, counter):
        return f"array_{name}"
    if not binary(index, "+") or not same(index.args[1], counter):
        return None
    base = index.args[0]
    terms = base.args if binary(base, "+") else [base]
    if any(t.tag != "var" or t.binding in (counter, total) for t in terms):
        return None
    # Each term is small and nonnegative before forming the signed sum.
    # The frontend limits the entire array pool to 2^24 elements.
    for term in terms:
        guards.append(f"(uint64_t){term.binding} <= {remaining}")
    offset = " + ".join(t.binding for t in terms)
    if len(terms) > 1:
        guards.append(f"{offset} <= {remaining}")
    return f"(&array_{name}[{offset}])"


def vector_path(emitter, operands, left, right, count):
    """Emit an ISA-specific candidate under the same slice and work guards."""
    if count < 16:
        return False
    sizes = {"int16_t": 16, "int32_t": 32, "Word": 64}
    x, y = [sizes[emitter.storage[e.token.text]] for e in operands]
    if x > y:
        # The guarded byte distance is symmetric. Rejected candidates still
        # return to the original scalar order for precise diagnostics.
        x, y, left, right = y, x, right, left
    emitter.use_simd = True
    emit = emitter.line
    emit("#ifdef LS_HAVE_AVX2")
    if y == 16 and count < 32 and count % 4 == 0:
        emit(f"    ls_bits = ls_short16({left}, {right}, {count}, &ls_squared);")
        emit("#else")
        return True
    emit("    if (LS_HAVE_AVX2()) {")
    emit(f"        ls_bits = ls_dist{x}_{y}({left}, {right}, {count}, &ls_squared);")
    emit("    } else")
    emit("#endif")
    return False


def emit_distance(emitter, stmt):
    """Open an alternate branch for the normal loop if this pattern matches."""
    cond, body = stmt.parts
    if not binary(cond, "<") or [s.tag for s in body] != ["let", "set", "set"]:
        return False
    index, stop = cond.args
    if index.tag != "var" or stop.tag != "int":
        return False
    count = int(stop.binding)
    if count < 1 or count * 255**2 > 2**32 - 1:
        return False
    counter = index.binding
    delta, update, increment = body
    target, rhs = update.parts
    dest, step = increment.parts
    if not (same(dest, counter) and binary(step, "+") and same(step.args[0], counter)
            and step.args[1].tag == "int" and step.args[1].binding == "1"):
        return False
    total = target.binding
    if not (target.tag == "var" and total not in (counter, delta.binding)
            and binary(rhs, "+") and same(rhs.args[0], total)
            and binary(rhs.args[1], "*")
            and all(same(term, delta.binding) for term in rhs.args[1].args)):
        return False
    diff = delta.parts[1]
    if not binary(diff, "-"):
        return False

    # Four ticks per lane (test and three statements), plus the exit test.
    cost = 4 * count + 1
    guards = [f"{counter} == 0", f"ls_budget >= {cost}",
              f"{total} <= INT64_MAX - {count * 255**2}"]
    left, right = [slice_access(emitter.p, e, counter, total, count, guards)
                   for e in diff.args]
    if left is None or right is None:
        return False

    # Unsigned arithmetic keeps speculation defined even for extreme signed
    # inputs. OR all 64 bits before narrowing. For accepted lanes, squaring
    # modulo 2^32 gives the exact square and their sum fits uint32_t.
    done = emitter.temp("0")
    guard = " && ".join(dict.fromkeys(guards))
    emit = emitter.line
    emit(f"if ({guard}) {{")
    emit("    uint64_t ls_bits = 0;")
    emit("    uint32_t ls_squared = 0;")
    close_if = vector_path(emitter, diff.args, left, right, count)
    emit(f"    for (Word ls_lane = 0; ls_lane < {count}; ++ls_lane) {{")
    emit(f"        uint64_t ls_a = (uint64_t){left}[ls_lane];")
    emit(f"        uint64_t ls_b = (uint64_t){right}[ls_lane];")
    emit("        ls_bits |= ls_a | ls_b;")
    emit("        uint32_t ls_diff = (uint32_t)(ls_a - ls_b);")
    emit("        ls_squared += ls_diff * ls_diff;")
    emit("    }")
    if close_if:
        emit("#endif")
    emit("    if (ls_bits <= 255) {")
    emit(f"        ls_budget -= {cost};")
    emit(f"        {total} += (Word)ls_squared;")
    emit(f"        {counter} = {count};")
    emit(f"        {done} = 1;")
    emit("    }")
    emit("}")
    emit(f"if (!{done}) {{")
    return True
