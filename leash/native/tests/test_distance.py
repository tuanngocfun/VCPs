"""Exercise the fast reduction and the checked fallback on the native backend."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


NATIVE = Path(__file__).resolve().parents[1]
COMPILER = [sys.executable, "-B", NATIVE / "leashc.py"]
PROGRAM = """budget 43;
use output;
array a[8]; array b[8];
fn main() -> int {
    let acc: int = 0;
    let i: int = 0;
    let base: int = 0;
    let start: int = 0;
    a[0] = 3;
    b[0] = 5;
    a[7] = 255;
    while (i < 8) {
        let d: int = a[start + i] - b[base + start + i];
        acc = acc + d * d;
        i = i + 1;
    }
    print(acc);
    print(i);
    return 0;
}
"""


class Distance(unittest.TestCase):
    def setUp(self):
        build = NATIVE.parent / "build"
        build.mkdir(exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=build)
        self.addCleanup(temp.cleanup)
        self.source = Path(temp.name) / "case.lsh"
        self.binary = self.source.with_name("case.exe" if os.name == "nt" else "case")

    def check(self, program, stdout=b"", work=43, trap=None):
        self.source.write_text(program, encoding="ascii")
        subprocess.run([*COMPILER, "build", self.source, "--meter", "-o", self.binary],
                       check=True, timeout=60)
        run = subprocess.run([self.binary], capture_output=True, timeout=10)
        self.assertEqual(run.returncode, 70 if trap else 0, run.stderr)
        self.assertEqual(run.stdout, stdout)
        self.assertEqual(run.stderr.splitlines(), [trap or f"LEASH_WORK={work}".encode()])

    def test_emitted_only_for_the_pure_recurrence(self):
        for code, expected in [
            (PROGRAM, True),
            (PROGRAM.replace("a[start + i]", "a[i]"), True),
            (PROGRAM.replace("base + start", "acc + start"), False),
            (PROGRAM.replace("i + 1", "i + 2"), False),
            (PROGRAM.replace("d * d", "d * acc"), False),
            (PROGRAM.replace("acc = acc", "d = d"), False),
            (PROGRAM.replace("start + i]", "i + i]"), False),
            (PROGRAM.replace("i = i + 1", "print(i); i = i + 1"), False),
        ]:
            with self.subTest(code=code):
                self.source.write_text(code, encoding="ascii")
                source = subprocess.check_output([*COMPILER, "emit", self.source], timeout=30)
                self.assertEqual(b"ls_squared" in source, expected)

    def test_distance_and_final_counter(self):
        # Seven initial statements, eight iterations of four, exit test,
        # two print calls and one return.
        self.check(PROGRAM, b"65029\n8\n")
        self.check(PROGRAM.replace("i: int = 0", "i: int = 1"), b"65025\n8\n", 39)
        self.check(PROGRAM.replace("a[0] = 3", "a[0] = -1"), b"65061\n8\n")

    def test_preserves_the_first_trap(self):
        for old, new, trap in [
            ("budget 43", "budget 39", b"Leash line 12: work budget exhausted"),
            ("base: int = 0", "base: int = 1", b"Leash line 13: index out of bounds"),
            ("a[0] = 3", "a[0] = -9223372036854775808", b"Leash line 13: signed overflow"),
            ("a[0] = 3", "a[0] = 4294967296", b"Leash line 14: signed overflow"),
            ("acc: int = 0", "acc: int = 9223372036854775807", b"Leash line 14: signed overflow"),
        ]:
            with self.subTest(old=old, new=new):
                self.check(PROGRAM.replace(old, new), trap=trap)


if __name__ == "__main__":
    unittest.main()
