"""Lower checked Leash syntax to one portable C translation unit."""
from pathlib import Path

from frontend import BUILTINS, symbol
from counted import emit_counted
from distance import emit_distance
from ranges import infer


def signature(fn):
    params = ", ".join("Word " + symbol(t) for t, _ in fn.params) or "void"
    return f"static Word fn_{fn.name.text}({params})"


def embed_filter(name, plan):
    """Embed the verified representation, with its local pixel and work limits."""
    result = [f"static Word filter_{name}(int line, Word x) {{",
              f"    static Word remaining = {plan['pixels']};",
              '    if (!remaining) ls_fail(line, "filter pixel limit exceeded");',
              "    --remaining;",
              f"    ls_tick({plan['steps_per_pixel']}, line);",
              "    ls_index(x, 256, line);"]
    for key in ("keys", "values"):
        if plan[key]:
            values = ", ".join(map(str, plan[key]))
            result.append(f"    static const unsigned char {key}[] = {{ {values} }};")
    kind = plan["kind"]
    if kind == "direct":
        for op, *args in plan["ops"]:
            a, b = (args + [0, 0])[:2]
            rhs = {
                "invert": "255 - x",
                "add": f"x + ({a})",
                "clip": f"x < {a} ? {a} : (x > {b} ? {b} : x)",
                "quantize": f"x / {a} * {a}",
                "threshold": f"x >= {a} ? 255 : 0",
                "muldiv": f"x * {a} / {b}",
            }[op]
            result.extend([f"    x = {rhs};", "    x = x < 0 ? 0 : (x > 255 ? 255 : x);"])
        result.append("    return x;")
    elif kind == "threshold":
        result.append(f"    return x >= {plan['threshold']} ? 255 : 0;")
    elif kind == "runs" and plan["keys"]:
        result.extend(["    Word lo = 0, hi = sizeof keys;",
                       "    while (lo < hi) {",
                       "        Word mid = (lo + hi) / 2;",
                       "        if (x < keys[mid]) hi = mid; else lo = mid + 1;",
                       "    }", "    return values[lo];"])
    elif kind == "runs":
        result.append("    return values[0];")
    else:
        result.append(f"    return values[(x + {plan['bias']}) >> {plan['shift']}];")
    return "\n".join(result + ["}"])


class Emitter:
    def __init__(self, program, imports, optimize=True, compact=True, simd=True):
        self.p = program
        self.imports = imports
        self.optimize = optimize
        self.ranges, self.invariants = infer(program) if optimize else ({}, {})
        self.storage = dict.fromkeys(program.arrays, "Word")
        if compact:
            for name, (lo, hi) in self.invariants.items():
                if -1 <= lo and hi <= 255:
                    self.storage[name] = "int16_t"
                elif -(1 << 31) <= lo and hi < (1 << 31):
                    self.storage[name] = "int32_t"
        self.simd = simd and optimize
        self.use_simd = False
        self.batch = None
        self.output = []
        self.indent = 0
        self.counter = 0

    def line(self, code):
        self.output.append("    " * self.indent + code)

    def temp(self, rhs):
        self.counter += 1
        name = f"tmp_{self.counter}"
        self.line(f"Word {name} = {rhs};")
        return name

    def element(self, e):
        name = e.token.text
        i = self.expr(e.args[0])
        bounds = self.ranges.get(id(e.args[0]))
        if bounds and 0 <= bounds[0] <= bounds[1] < self.p.arrays[name]:
            return f"array_{name}[{i}]"
        valid = self.temp(f"ls_index({i}, {self.p.arrays[name]}, {e.token.line})")
        return f"array_{name}[{valid}]"

    def expr(self, e):
        # Freeze calls and memory reads in source order. C does not otherwise
        # specify the evaluation order of arguments or arithmetic operands.
        op, line = e.token.text, e.token.line
        if e.tag == "int":
            return "INT64_MIN" if e.binding.startswith("-") else f"INT64_C({e.binding})"
        if e.tag == "bool":
            return "1" if op == "true" else "0"
        if e.tag == "string":
            return '"' + "".join(f"\\{ord(c):03o}" for c in e.binding) + '"'
        if e.tag == "var":
            return e.binding
        if e.tag == "index":
            return self.temp(self.element(e))
        if e.tag == "call":
            args = [self.expr(arg) for arg in e.args]
            if op in BUILTINS or op in self.p.filters:
                prefix = "ls_" if op in BUILTINS else "filter_"
                args.insert(0, str(line))
            else:
                prefix = "fn_"
            return self.temp(f"{prefix}{op}({', '.join(args)})")
        x = self.expr(e.args[0])
        if e.tag == "unary":
            return self.temp(f"!{x}" if op == "!" else f"ls_sub(0, {x}, {line})")
        if op in ("&&", "||"):
            value = self.temp(x)
            condition = value if op == "&&" else "!" + value
            self.line(f"if ({condition}) {{")
            self.indent += 1
            right = self.expr(e.args[1])
            self.line(f"{value} = {right};")
            self.indent -= 1
            self.line("}")
            return value
        y = self.expr(e.args[1])
        if id(e) in self.ranges:
            return self.temp(f"{x} {op} {y}")
        if op in ("+", "-", "*"):
            name = {"+": "add", "-": "sub", "*": "mul"}[op]
            return self.temp(f"ls_{name}({x}, {y}, {line})")
        if op in ("/", "%"):
            return self.temp(f"ls_divrem({x}, {y}, {line}, {int(op == '%')})")
        return self.temp(f"{x} {op} {y}")

    def block(self, body):
        self.indent += 1
        for s in body:
            a, line = s.parts, s.token.line
            if s.tag == "while":
                guarded = self.optimize and (emit_distance(self, s) or emit_counted(self, s))
                if guarded:
                    self.indent += 1
                self.line("for (;;) {")
                self.indent += 1
            if self.batch is None:
                self.line(f"ls_tick(1, {line});")
            if s.tag == "let":
                value = self.expr(a[1])
                self.line(f"Word {s.binding} = {value};")
            elif s.tag == "set":
                lhs = a[0].binding if a[0].tag == "var" else self.element(a[0])
                value = self.expr(a[1])
                self.line(f"{lhs} = {value};")
            elif s.tag == "return":
                value = self.expr(a[0])
                if self.batch is not None:
                    self.line(f"ls_budget -= {self.batch[id(s)]};")
                self.line("--ls_depth;")
                self.line(f"return {value};")
            elif s.tag == "call":
                self.line(f"(void){self.expr(a[0])};")
            elif s.tag == "if":
                condition = self.expr(a[0])
                self.line(f"if ({condition}) {{")
                self.block(a[1])
                if a[2]:
                    self.line("} else {")
                    self.block(a[2])
                self.line("}")
            elif s.tag == "while":
                check = self.expr(a[0])
                self.line(f"if (!{check}) break;")
                self.block(a[1])
                self.indent -= 1
                self.line("}")
                if guarded:
                    self.indent -= 1
                    self.line("}")
        self.indent -= 1

    def layout(self):
        sizes = {"int16_t": 2, "int32_t": 4, "Word": 8}
        arrays = {name: dict(elements=count, storage=self.storage[name],
                             bytes=count * sizes[self.storage[name]],
                             interval=self.invariants.get(name))
                  for name, count in self.p.arrays.items()}
        return dict(logical_bytes=8 * sum(self.p.arrays.values()),
                    storage_bytes=sum(a["bytes"] for a in arrays.values()), arrays=arrays)

    def source(self):
        if not self.optimize:
            self.line("#define LEASH_LOCKED_IO 1")
        self.line(Path(__file__).with_name("runtime.h").read_text(encoding="ascii"))
        header_index = len(self.output)
        for name, size in self.p.arrays.items():
            self.line(f"static {self.storage[name]} array_{name}[{size}];")
        for name in sorted(self.imports):
            self.line(embed_filter(name, self.imports[name]))
        for fn in self.p.functions.values():
            self.line(signature(fn) + ";")
        for fn in self.p.functions.values():
            self.line(signature(fn) + " {")
            self.line(f'    if (++ls_depth > 128) ls_fail({fn.name.line}, "call depth exceeded");')
            self.block(fn.body)
            self.line("}")
        if self.use_simd and self.simd:
            self.output.insert(header_index, Path(__file__).with_name("simd.h").read_text(encoding="ascii"))
        self.line("int main(void) {")
        self.line("    ls_init();")
        self.line(f"    ls_budget = INT64_C({self.p.budget});")
        self.line("    Word code = fn_main();")
        self.line('    if (fflush(stdout)) ls_fail(0, "output failed");')
        self.line('    if (code < 0 || code > 255) ls_fail(0, "invalid exit status");')
        self.line("    return ls_finish((int)code);")
        self.line("}")
        return "\n".join(self.output) + "\n"
