"""Independent checks for per-slot write limits and compact array lowering."""
from itertools import product
from collections import Counter
from pathlib import Path
import os
import subprocess
import sys
import tempfile
import unittest

NATIVE = Path(__file__).resolve().parents[1]
ROOT = NATIVE.parent
sys.path.insert(0, str(NATIVE))
from backend import Emitter
from frontend import Checker, Parser
from indices import multiplicity


def layout(source, compact=True):
    program = Parser(source).program()
    Checker(program).check()
    return Emitter(program, {}, compact=compact).layout()


def small(body, size=16):
    return f"""budget 1000000; use output; array a[{size}];
               fn main() -> int {{ {body} return 0; }}"""


class Layout(unittest.TestCase):
    def test_injective_subset_against_enumeration(self):
        axes = dict(i=3, j=4, k=5)
        points = list(product(*(range(n) for n in axes.values())))
        for strides in product(range(-4, 5), repeat=3):
            visits = Counter(sum(i*s for i, s in zip(point, strides)) for point in points)
            self.assertGreaterEqual(multiplicity(axes, dict(zip(axes, strides))),
                                    max(visits.values()), strides)

    def test_per_cell(self):
        source = (ROOT / "bench/programs/matmul.lsh").read_text()
        data = layout(source)
        self.assertEqual(data["logical_bytes"], 3 * 65536 * 8)
        self.assertEqual(data["storage_bytes"], 65536 * (2 + 2 + 4))
        self.assertEqual(data["arrays"]["product"]["interval"], (-16646400, 16646400))
        self.assertEqual(layout(source, False)["storage_bytes"], data["logical_bytes"])

    def test_aliases_and_multiple_updates(self):
        for body in (
                """let i: int = 0; while(i < 3) {
                     let j: int = 0; while(j < 3) {
                         a[i+j] = a[i+j] + 1500000000;
                         j = j + 1;
                     } i = i + 1;
                }""",
                """let i: int = 0; while(i < 4) {
                     let base: int = 3 - i;
                     a[base+i] = a[base+i] + 1500000000; i = i + 1;
                }""",
                """let i: int = 0; while(i < 4) {
                     a[i+1] = a[i] + 1500000000; i = i + 1;
                }""",
                "a[0] = a[0]+1500000000; a[0] = a[0]+1500000000;",
                "a[0] = a[0]+1500000000; if (a[0]<2000000000) { main(); }",
                """let i: int = 0; while (i < 4) {
                     if (i == 2) { i = 1; }
                     a[i] = a[i]+1500000000; i = i + 1;
                }"""):
            with self.subTest(body=body):
                self.assertEqual(layout(small(body))["arrays"]["a"]["storage"], "Word")

    def test_indirect_store_and_incomplete_analysis(self):
        source = "budget 1000; " + "".join(f"array a{i}[1]; " for i in range(12))
        source += "fn set() -> int { a0[0] = 9223372036854775807; return 0; }"
        source += "fn main() -> int { set(); "
        source += "".join(f"a{i}[0] = a{i-1}[0]; " for i in range(1, 12))
        source += "return 0; }"
        self.assertTrue(all(a["storage"] == "Word" for a in layout(source)["arrays"].values()))

    def test_loads_widen_before_arithmetic(self):
        source = small("a[0] = 65536; print(a[0]*a[0]);")
        self.assertEqual(layout(source)["arrays"]["a"]["storage"], "int32_t")
        (ROOT / "build").mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=ROOT / "build") as d:
            path = Path(d) / "case.lsh"
            path.write_text(source)
            app = Path(d) / ("case.exe" if os.name == "nt" else "case")
            for flags in ([], ["--no-compact"], ["--reference"]):
                subprocess.run([sys.executable, "-B", NATIVE / "leashc.py", "build", path,
                                *flags, "-o", app], check=True, timeout=60)
                self.assertEqual(subprocess.check_output([app], timeout=10), b"4294967296\n")


if __name__ == "__main__":
    unittest.main()
