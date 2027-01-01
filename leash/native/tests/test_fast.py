"""Compare optimized and reference native executables against independent answers."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

COMPILER = Path(__file__).resolve().parents[1] / "leashc.py"


class NativeComparison(unittest.TestCase):
    def build_pair(self, source):
        build = COMPILER.parents[1] / "build"
        build.mkdir(exist_ok=True)
        tmp = tempfile.TemporaryDirectory(dir=build)
        self.addCleanup(tmp.cleanup)
        path = Path(tmp.name) / "program.lsh"
        path.write_bytes(source.encode("ascii"))
        self.binaries = []
        for name, flags in (("reference", ["--reference"]), ("optimized", [])):
            binary = path.with_name(name + (".exe" if os.name == "nt" else ""))
            subprocess.run([sys.executable, "-B", str(COMPILER), "build", str(path),
                            "--meter", *flags, "-o", str(binary)], check=True, timeout=90)
            self.binaries.append(str(binary))

    def check(self, data, status, output, *, ticks=None, trap=None):
        results = [subprocess.run([path], input=data, capture_output=True, timeout=15)
                   for path in self.binaries]
        for result in results:
            self.assertEqual(result.returncode, status, result.stderr)
            self.assertEqual(result.stdout, output)
            if trap is None:
                self.assertEqual(result.stderr.splitlines(), [f"LEASH_WORK={ticks}".encode()])
            else:
                self.assertIn(trap, result.stderr)
        # In particular, a combined tick charge must preserve the faulting line.
        self.assertEqual(results[0].stderr, results[1].stderr)

    def test_binary_stream(self):
        self.build_pair("""budget 1000000;
use input;
use output;
fn main() -> int {
    let c: int = read();
    while (c != -1) {
        write(c);
        c = read();
    }
    return 0;
}
""")
        for data in (b"", b"\x00\x1a\r\n\xff", bytes(range(256)) * 257):
            with self.subTest(size=len(data)):
                self.check(data, 0, data, ticks=3 * len(data) + 3)

    def test_every_budget_boundary(self):
        # The prefix costs 3 + d ticks. Varying d reaches every possible
        # interruption in both the output loop and the arithmetic-only loop.
        self.build_pair("""budget 99;
use input;
use output;
fn main() -> int {
    let d: int = read();
    if (d % 2 == 1) { d = d - 1; }
    while (d > 1) { d = d - 2; }
    let total: int = 0;
    let i: int = 0;
    while (i < 16) {
        total = total + i;
        write(i);
        i = i + 1;
    }
    print(total);
    let j: int = 0;
    while (j < 8) {
        total = total + j;
        j = j + 1;
    }
    print(total);
    return i;
}
""")
        for delay in range(100):
            with self.subTest(delay=delay):
                left = 99 - (5 + delay)
                expected = bytes(i for i in range(16) if 4 * i + 3 <= left)
                if left >= 66:
                    expected += b"120\n"
                if left >= 93:
                    expected += b"148\n"
                if delay:
                    self.check(bytes([delay]), 70, expected, trap=b"work budget exhausted")
                else:
                    self.check(bytes([delay]), 16, expected, ticks=99)

    def test_destination_precedes_overflow(self):
        self.build_pair("""budget 45;
use input;
use output;
array a[8];
fn main() -> int {
    let start: int = read();
    let value: int = 9223372036854775807 - read();
    let i: int = 0;
    while (i < 8) {
        a[start + i] = value + 1;
        value = a[start + i];
        write(i);
        i = i + 1;
    }
    return 0;
}
""")
        self.check(bytes([0, 8]), 0, bytes(range(8)), ticks=45)
        for start, room in ((0, 7), (3, 1), (3, 6), (3, 5), (8, 0)):
            with self.subTest(start=start, room=room):
                good = 8 - start
                error = b"index out of bounds" if good <= room else b"signed overflow"
                self.check(bytes([start, room]), 70, bytes(range(min(good, room))), trap=error)

    def test_mutable_counter_and_empty_loop(self):
        self.build_pair("""budget 100;
use input;
use output;
fn main() -> int {
    let i: int = read();
    let total: int = 0;
    while (i < 10) {
        if (i == 2) { i = i + 1; }
        total = total + i;
        i = i + 1;
    }
    print(total);
    return i;
}
""")
        for start in (0, 2, 3, 9, 10, 255):
            with self.subTest(start=start):
                values = [i for i in range(start, 10) if i != 2]
                ticks = 5 + 4 * len(values) + int(start <= 2)
                self.check(bytes([start]), max(start, 10), f"{sum(values)}\n".encode(), ticks=ticks)


if __name__ == "__main__":
    unittest.main()
