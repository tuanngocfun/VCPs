"""End-to-end checks. Run with python3 -B tests.py after building build/leash."""
import collections
import json
import random
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "tools"))
import check_plan
EXE = HERE / "build/leash"
DOMAIN = bytes(range(256))


def program(body, pixels=256, work=65536, table=256):
    return f"leash 1\npixels {pixels}\nsteps {work}\ntable {table}\neffects none\n{body}\n".encode()


def invoke(*args, data=b"", code=0):
    result = subprocess.run(args, input=data, capture_output=True, timeout=5)
    if result.returncode != code:
        raise AssertionError(f"{args}: exit {result.returncode}, want {code}: {result.stderr!r}")
    if code and result.stdout:
        raise AssertionError(f"unexpected output on failure: {result.stdout[:80]!r}")
    return result


class LeashTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir=HERE / "build")
        self.addCleanup(temp.cleanup)
        self.src = Path(temp.name) / "test.leash"
        self.plan = Path(temp.name) / "test.json"

    def compile(self, raw, expected=None):
        self.src.write_bytes(raw)
        plan_bytes = invoke(EXE, "plan", self.src).stdout
        self.plan.write_bytes(plan_bytes)
        plan = json.loads(plan_bytes, object_pairs_hook=check_plan.unique_fields)
        source = check_plan.parse_source(self.src)
        check_plan.verify(source, plan)
        if expected:
            self.assertEqual(plan["kind"], expected)
        result = invoke(EXE, "run", self.src, self.plan, data=DOMAIN)
        self.assertEqual(result.stdout, bytes(check_plan.evaluate(source["ops"], x) for x in DOMAIN))
        return plan

    def test_examples_and_boundaries(self):
        def example(name):
            return (HERE / "examples" / (name + ".leash")).read_bytes()
        aligned = self.compile(example("aligned"), "prefix")
        self.assertEqual((aligned["shift"], aligned["table_bytes"]), (4, 16))
        self.src.write_bytes(example("reject"))
        for action in ("plan", "run"):
            self.assertIn(b"838860 pixels", invoke(EXE, action, self.src, code=3).stderr)
        mask = self.compile(example("mask"), "threshold")
        self.assertEqual((mask["threshold"], mask["table_bytes"]), (127, 0))
        self.assertEqual(self.compile(example("mask").replace(b"147", b"148"))["threshold"], 128)
        tone = self.compile(example("tone"), "offset")
        self.assertEqual((tone["shift"], tone["bias"], tone["table_bytes"]), (4, 1, 17))

    def test_all_plan_kinds(self):
        self.compile(program("add -4\ninvert", table=0), "direct")
        self.compile(program("clip 0 213\nquantize 4"), "lut")
        self.compile(program("add 2\ninvert\nclip 98 100\nmuldiv 3 2\ninvert\nadd -2",
                             table=5, work=7 * 256), "runs")
        self.compile(program("invert\nthreshold 0\nadd -12", table=1), "runs")
        self.compile(program("quantize 32\nadd 100\ninvert", table=8), "prefix")
        self.compile(program("add 23\nquantize 32\ninvert\nmuldiv 1 2", table=9), "offset")

    def test_work_and_table_edges(self):
        body = "add 1\nquantize 16\ninvert\nmuldiv 7 8\nadd 8"
        self.compile(program(body, work=1280, table=17), "offset")
        for work, table in [(1279, 17), (1280, 16), (767, 256), (0, 0)]:
            self.src.write_bytes(program(body, work=work, table=table))
            invoke(EXE, "plan", self.src, code=3)
        self.compile(program(body, work=768, table=256), "lut")
        self.compile(program(body, work=1792, table=0), "direct")
        # Worst-case work exceeds 32-bit range, even though the pixel cap fits.
        self.src.write_bytes(program("invert\n" * 64, pixels=67108864, work=2**32, table=0))
        invoke(EXE, "plan", self.src, code=3)
        self.src.write_bytes(program("invert\n" * 64, pixels=67108864, work=10**10, table=0))
        self.assertEqual(json.loads(invoke(EXE, "plan", self.src).stdout)["worst_steps"], 67108864 * 66)

    def test_input_length(self):
        self.compile(program("invert"))
        for size in (0, 1, 17, 255, 256):
            self.assertEqual(invoke(EXE, "run", self.src, data=DOMAIN[:size]).stdout,
                             bytes(reversed(DOMAIN))[:size])
        invoke(EXE, "run", self.src, self.plan, data=DOMAIN + b"x", code=1)

    def test_malformed_source(self):
        ok = program("invert")
        self.compile(b"# note\r\n" + ok.replace(b"\n", b"\r\n"))
        self.compile(ok + b"#" * (8192 - len(ok)))
        for raw in [b"", b"#" * 8193, ok + b"#\0", ok + b"#\xff", ok + b"table 1",
                    ok.replace(b"none", b"io"), ok.replace(b"1\n", b"01\n"),
                    ok.replace(b"pixels", b"Pixels"), program("invert", pixels=0),
                    program("invert", pixels=67108865), program("invert", table=257),
                    program("invert", work=10**10 + 1), program("invert", work=-1),
                    program("invert\n" * 65)] + [program(op) for op in [
                        "read", "", "invert 1", "add -256", "add -0", "muldiv 3 0",
                        "threshold 256", "muldiv -1 2", "quantize 0", "clip 5 4", "add +3"]]:
            with self.subTest(raw=raw[:100]):
                self.src.write_bytes(raw)
                invoke(EXE, "plan", self.src, code=1)
                with self.assertRaises(ValueError):
                    check_plan.parse_source(self.src)

    def test_plan_changes_and_binding(self):
        plan = self.compile((HERE / "examples/tone.leash").read_bytes())
        verifier = [sys.executable, "-B", HERE / "tools/check_plan.py", self.src, self.plan]
        invoke(*verifier)
        original = self.plan.read_bytes()
        for change in [{"values": [1, 255]}, {"bias": 2}, {"shift": 9},
                       {"table_bytes": 1}, {"steps_per_pixel": 4}, {"worst_steps": 0},
                       {"table": 3}, {"effects": "other"}, {"keys": [False]},
                       {"ops": [["invert"]]}, {"pixels": 1048576.0}, {"unknown": 0}]:
            self.plan.write_text(json.dumps(plan | change))
            invoke(*verifier, code=1)
            invoke(EXE, "run", self.src, self.plan, data=b"a", code=1)
        self.plan.write_bytes(original.replace(b'"bias":1', b'"bias":2'))
        invoke(*verifier, code=1)
        invoke(EXE, "run", self.src, self.plan, data=b"a", code=1)
        self.plan.write_text(json.dumps(plan))
        invoke(*verifier)
        invoke(EXE, "run", self.src, self.plan, data=b"a", code=1)
        self.plan.write_bytes(b'{"bias":1,' + original[1:])
        invoke(*verifier, code=1)
        self.plan.write_bytes(original)
        self.src.write_bytes(self.src.read_bytes().replace(b"add 1", b"add 0"))
        invoke(*verifier, code=1)
        invoke(EXE, "run", self.src, self.plan, data=b"a", code=1)

    def test_seeded_programs(self):
        rng = random.Random(314159)
        counts = collections.Counter()
        for _ in range(150):
            ops = []
            for _ in range(rng.randint(1, 15)):
                a, b = sorted(rng.choices(range(256), k=2))
                ops.append(rng.choice(["invert", f"add {rng.randint(-255,255)}",
                                       f"clip {a} {b}", f"threshold {b}",
                                       f"quantize {rng.randint(1,255)}",
                                       f"muldiv {b} {rng.randint(1,255)}"]))
            p = self.compile(program("\n".join(ops), table=rng.choice([0, 2, 8, 16, 64, 256])))
            counts[p["kind"]] += 1
        print(f"150 seeded programs x 256 inputs = 38400 byte comparisons, {dict(counts)}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
