"""Compare compositional bounds with the native runtime and an independent meter check."""

import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
COMPILER = [sys.executable, "-B", ROOT / "native/leashc.py"]


class CallBounds(unittest.TestCase):
    def setUp(self):
        build = ROOT / "build"
        build.mkdir(exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=build)
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)
        self.source = self.work / "case.lsh"
        self.filters = []

    def program(self, budget, body):
        self.source.write_text(f"budget {budget};\n{body}\n", encoding="ascii")

    def invoke(self, argv, status=0, data=b""):
        result = subprocess.run(argv, cwd=self.work, capture_output=True, input=data,
                                env={**os.environ, "TMPDIR": str(self.work)}, timeout=60)
        self.assertEqual(result.returncode, status,
                         f"{argv}: stdout={result.stdout[:800]!r} stderr={result.stderr[:1200]!r}")
        return result

    def bounds(self, statements, reads, writes, extra=0, status=0):
        result = self.invoke([*COMPILER, "bound", self.source, *self.filters], status)
        report = json.loads(result.stdout)
        self.assertIs(report["proven"], status == 0)
        self.assertEqual(report["statements"], statements)
        self.assertEqual(report["work_bound"], statements + extra)
        self.assertEqual(report["read_bound"], reads)
        self.assertEqual(report["write_bound"], writes)
        return report

    def build(self, *, require=True, status=0):
        name = "refused" if status else "checked" if require else "dynamic"
        binary = self.work / (name + (".exe" if os.name == "nt" else ""))
        flags = ["--require-bound"] if require else []
        self.invoke([*COMPILER, "build", "--meter", *flags, self.source, *self.filters,
                     "-o", binary], status)
        self.assertEqual(binary.exists(), status == 0)
        return binary

    def measured(self, binary, data, output, work):
        result = self.invoke([binary], data=data)
        self.assertEqual(result.stdout, output)
        self.assertEqual(result.stderr.splitlines(), [f"LEASH_WORK={work}".encode()])

    def trapped(self, data, output, message):
        result = self.invoke([self.build(require=False)], 70, data)
        self.assertEqual(result.stdout, output)
        self.assertIn(message, result.stderr)

    def test_repeated_arguments_and_shared_callee(self):
        # main (2), combine (1), next twice (2), echo three times (6).
        # Both paths to echo contribute, and argument evaluation order matters.
        body = """
            use input; use output;
            fn echo(v: int) -> int { write(v); return v; }
            fn next() -> int { return echo(read()); }
            fn combine(a: int, b: int) -> int { return echo(10 * a + b); }
            fn main() -> int { combine(next(), next()); return 0; }
        """
        data, output = bytes([2, 4]), bytes([2, 4, 24])
        self.program(11, body)
        self.bounds(11, 2, 3)
        self.measured(self.build(), data, output, 11)
        self.program(10, body)
        self.bounds(11, 2, 3, status=3)
        self.build(status=3)
        # A complete output stream alone would miss the trap on main's return.
        self.trapped(data, output, b"work budget exhausted")

    def test_short_circuit_and_early_return(self):
        self.program(10, """
            use input; use output;
            fn present() -> bool { return read() == 1; }
            fn emit(x: int) -> int { write(x); return x; }
            fn choose(x: int) -> int {
                if (x != 0 && present()) { return emit(7); }
                return emit(8);
            }
            fn main() -> int { write(choose(read())); write(read()); return 0; }
        """)
        # Charge one return for choose, both possible emit calls and present.
        self.bounds(10, 3, 4)
        binary = self.build()
        self.measured(binary, bytes([0, 1, 2]), bytes([8, 8, 1]), 7)
        self.measured(binary, bytes([1, 0, 2]), bytes([8, 8, 2]), 8)
        self.measured(binary, bytes([1, 1, 2]), bytes([7, 7, 2]), 8)

    def test_filter_limit_across_loop_invocations(self):
        self.program(51, """
            use input; use output; filter tone;
            fn row() -> int {
                let i: int = 0;
                while (i < 3) { write(tone(read())); i = i + 1; }
                return 0;
            }
            fn main() -> int {
                let j: int = 0;
                while (j < 2) { row(); j = j + 1; }
                return 0;
            }
        """)
        source, plan = self.work / "mask.leash", self.work / "mask.json"
        self.filters = ["--filter", "tone", source, plan]
        template = (ROOT / "examples/mask.leash").read_text(encoding="ascii")
        base = json.loads((ROOT / "evidence/study/mask.json").read_text(encoding="ascii"))
        data, output = bytes([0, 126, 127, 128, 255, 12]), bytes([0, 0, 255, 255, 255, 0])
        for limit, status in [(6, 0), (5, 3)]:
            with self.subTest(limit=limit):
                steps = 3 * limit
                text = template.replace(f"pixels {base['pixels']}", f"pixels {limit}")
                text = text.replace(f"steps {base['steps']}", f"steps {steps}")
                source.write_text(text, encoding="ascii")
                plan.write_text(json.dumps(dict(base, pixels=limit, steps=steps,
                                                worst_steps=steps)), encoding="ascii")
                # Nine statements in main, twelve per row, three extra units per pixel.
                report = self.bounds(9 + 2 * 12, 6, 6, extra=18, status=status)
                self.assertEqual(report["filters"]["tone"], {"calls": 6, "limit": limit, "work": 18})
                binary = self.build(status=status)
                if status:
                    self.trapped(data, output[:limit], b"filter pixel limit exceeded")
                else:
                    self.measured(binary, data, output, 51)

    def test_reachable_cycles_are_unknown(self):
        cases = {
            "main": "fn main() -> int { return main(); }",
            "direct": """
                fn loop() -> int { return loop(); }
                fn main() -> int { return loop(); }
            """,
            "mutual": """
                fn left() -> int { return right(); }
                fn right() -> int { return left(); }
                fn main() -> int { return left(); }
            """,
        }
        for name, body in cases.items():
            with self.subTest(name=name):
                self.program(100, body)
                self.invoke([*COMPILER, "check", self.source])
                self.invoke([*COMPILER, "bound", self.source], 4)
                self.build(status=4)

    def test_unused_recursion_is_irrelevant(self):
        self.program(1, """
            fn unused() -> int { return unused(); }
            fn main() -> int { return 0; }
        """)
        self.bounds(1, 0, 0)
        self.measured(self.build(), b"", b"", 1)

    def test_depth_counts_main(self):
        for depth, status in [(128, 0), (129, 3)]:
            with self.subTest(depth=depth):
                functions = ["main", *(f"f{i}" for i in range(1, depth))]
                body = [f"fn {a}() -> int {{ return {b}(); }}"
                        for a, b in zip(functions, functions[1:])]
                body.append(f"fn {functions[-1]}() -> int {{ return 0; }}")
                self.program(depth, "\n".join(body))
                self.bounds(depth, 0, 0, status=status)
                binary = self.build(status=status)
                if status:
                    self.trapped(b"", b"", b"call depth exceeded")
                else:
                    self.measured(binary, b"", b"", depth)

    def test_mnist_centroid(self):
        source = ROOT / "native/mnist/centroid.lsh"
        result = self.invoke([*COMPILER, "bound", source])
        report = json.loads(result.stdout)
        self.assertIs(report["proven"], True)
        # One label per training image and a final EOF probe. Predictions follow
        # ten centroid images. Test labels never enter the classifier.
        self.assertEqual(report["read_bound"], 60_000 * 785 + 10_000 * 784 + 1)
        self.assertEqual(report["write_bound"], 10 * 784 + 10_000)


if __name__ == "__main__":
    unittest.main(verbosity=2)
