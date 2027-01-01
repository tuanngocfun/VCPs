"""Check proof boundaries independently of benchmark output equivalence."""
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "native"))
from backend import Emitter
from frontend import Checker, Parser
from ranges import MAX, MIN, arithmetic


def body(code, reference=False):
    parsed = Parser("budget 1000000; use input; use output; " + code).program()
    Checker(parsed).check()
    generated = Emitter(parsed, {}, optimize=not reference).source()
    return generated.split("static Word fn_main(void) {")[-1]


class ProofTests(unittest.TestCase):
    def test_endpoints(self):
        self.assertIsNone(arithmetic("+", (MAX, MAX), (0, 1)))
        self.assertIsNone(arithmetic("-", (MIN, 0), (1, 1)))
        self.assertIsNone(arithmetic("*", (MIN, MAX), (-1, 0)))
        self.assertIsNone(arithmetic("/", (MIN, MIN), (-1, -1)))
        self.assertIsNone(arithmetic("%", (-1, 1), (0, 0)))
        for x, y in product(range(-12, 13), range(1, 6)):
            q = (-1 if x < 0 else 1) * (abs(x) // y)
            for op, v in (("/", q), ("%", x - q*y)):
                lo, hi = arithmetic(op, (-12, 12), (y, y))
                self.assertLessEqual(lo, v)
                self.assertLessEqual(v, hi)

    def test_row_update(self):
        code = """array a[4]; array b[4];
            fn main() -> int {
                let i: int = 0;
                while (i < 4) {
                    a[i] = read();
                    b[i] = b[i] + a[i] * a[i];
                    i = i + 1;
                }
                return 0;
            }"""
        for check in ("ls_add(", "ls_index(", "ls_mul("):
            self.assertIn(check, body(code, reference=True))
            self.assertNotIn(check, body(code))
        self.assertIn("ls_index(", body(code.replace("i < 4", "i < 5")))
        self.assertIn("ls_index(", body(code.replace("a[i] = read()", "i = read(); a[i] = 1")))

    def test_indirect_stores_and_additive_limits(self):
        code = """array a[1]; array b[1];
            fn fill() -> int { a[0] = read(); return 0; }
            fn main() -> int {
                fill();
                b[0] = a[0];
                print(b[0] + 1);
                return 0;
            }"""
        self.assertNotIn("ls_add(", body(code))
        self.assertIn("ls_add(", body(code.replace("read()", str(MAX))))
        growth = "array a[1]; fn main() -> int { a[0] = a[0] + 100; return 0; }"
        self.assertNotIn("ls_add(", body(growth))
        self.assertIn("ls_add(", body(growth.replace("100", str(MAX))))

    def test_meter_observers_and_loop_variants(self):
        code = """fn f() -> int { return 1; }
            fn main() -> int {
                let i: int = 0; let n: int = 10;
                while (i < n) { write(i); i = i + 1; }
                return 0;
            }"""
        self.assertIn("ls_budget - 1", body(code))
        for replacement in ("write(f())", "n = n - 1", "i = i + 1"):
            self.assertNotIn("ls_budget - 1", body(code.replace("write(i)", replacement)))


if __name__ == "__main__":
    unittest.main()
