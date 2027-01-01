"""Exercise distance dispatch, unaligned slices, tails and full-width validation."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


NATIVE = Path(__file__).resolve().parents[1]
CC = os.environ.get("CC", "clang" if os.name == "nt" else "cc")
PROBE = r"""
#include <stdint.h>
#include <stdio.h>
typedef int64_t Word;
#include "simd.h"

#ifdef LS_HAVE_AVX2
static int16_t a16[66054], b16[66054];
static int32_t a32[66054], b32[66054];
static Word a64[66054], b64[66054];
#define EXPECT(F, A, B) do {                                      \
    uint32_t got = 0;                                             \
    if (F(A + 1, B + 3, n, &got) != 0 || got != want) return 1;   \
} while (0)
static int test(int n, int avx2) {
    uint32_t want = 0;
    for (int i = 0; i < n; ++i) {
        int x = n == 66051 ? 255 : (i * 23 + 5) % 256;
        int y = n == 66051 ? 0 : (i * 61 + 17) % 256;
        a64[i+1] = a32[i+1] = a16[i+1] = x;
        b64[i+3] = b32[i+3] = b16[i+3] = y;
        want += (uint32_t)((x-y)*(x-y));
    }
    uint32_t out = 0;
    if (n < 32 && n % 4 == 0) {
        EXPECT(ls_short16, a16, b16);
        a16[n] = -1;
        if (!ls_short16(a16+1, b16+3, n, &out)) return 2;
        a16[n] = (int16_t)a64[n];
    }
    if (!avx2) return 0;
    EXPECT(ls_dist16_16, a16, b16);
    EXPECT(ls_dist16_32, a16, b32);
    EXPECT(ls_dist16_64, a16, b64);
    EXPECT(ls_dist32_32, a32, b32);
    EXPECT(ls_dist32_64, a32, b64);
    EXPECT(ls_dist64_64, a64, b64);
    for (int i = 1; i <= n; i += n < 50 ? 1 : n-1) {
        Word saved = a64[i];
        a64[i] = INT64_C(1) << 40;
        a32[i] = INT32_MIN;
        a16[i] = 256;
        if (!ls_dist16_64(a16+1, b64+3, n, &out) ||
            !ls_dist32_64(a32+1, b64+3, n, &out) ||
            !ls_dist64_64(a64+1, b64+3, n, &out)) return 3;
        a64[i] = a32[i] = a16[i] = (int16_t)saved;
    }
    return 0;
}
#endif

int main(void) {
#ifdef LS_HAVE_AVX2
    int avx2 = LS_HAVE_AVX2() != 0;
    printf("Distance paths exercised: SSE2%s\n", avx2 ? ", AVX2" : "");
    for (int n = 16; n <= 49; ++n) if (test(n, avx2)) return 1;
    if (test(784, avx2) || test(66051, avx2)) return 2;
#else
    puts("Distance path: scalar");
#endif
    return 0;
}
"""

PROGRAM = """budget 20000;
use input;
use output;
array x[787]; array y[786]; array wide[786];
fn main() -> int {
    let pos: int = 0;
    while (pos < 784) {
        x[3 + pos] = read();
        y[2 + pos] = read();
        wide[2 + pos] = y[2 + pos];
        pos = pos + 1;
    }
    if (read() == 1) { wide[785] = 4294967296; }
    let a: int = 3;
    let b: int = 2;
    let i: int = 0;
    let sum: int = 0;
    while (i < 28) {
        let delta: int = x[a + i] - y[b + i];
        sum = sum + delta * delta;
        i = i + 1;
    }
    print(sum);
    i = 0;
    while (i < 784) {
        let d: int = wide[b + i] - x[a + i];
        sum = sum + d * d;
        i = i + 1;
    }
    print(sum);
    return 0;
}
"""


class Simd(unittest.TestCase):
    def setUp(self):
        build = NATIVE.parent / "build"
        build.mkdir(exist_ok=True)
        folder = tempfile.TemporaryDirectory(dir=build)
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def binary(self, name, source, *flags):
        c = self.folder / (name + ".c")
        exe = c.with_suffix(".exe" if os.name == "nt" else "")
        c.write_bytes(source)
        subprocess.run([CC, "-std=c11", "-O2", *flags, "-I", NATIVE, c, "-o", exe],
                       check=True, cwd=self.folder, timeout=60)
        return exe

    def test_probe(self):
        for name, flags in (("native", []), ("portable", ["-DLEASH_NO_SIMD"])):
            exe = self.binary(name, PROBE.encode("ascii"), *flags)
            subprocess.run([exe], check=True, timeout=10)

    def test_emitted(self):
        path = self.folder / "test.lsh"
        path.write_text(PROGRAM, encoding="ascii")
        compiler = [sys.executable, "-B", NATIVE / "leashc.py", "emit", path, "--meter"]
        source = subprocess.check_output(compiler)
        self.assertIn(b"ls_bits = ls_short16(", source)
        self.assertIn(b"ls_bits = ls_dist16_64(", source)
        binaries = [self.binary("default", source),
                    self.binary("portable", source, "-DLEASH_NO_SIMD"),
                    self.binary("reference", subprocess.check_output(compiler + ["--reference"]))]
        data = bytes((i * 47 + 31) % 256 for i in range(1568))
        terms = [(x-y)**2 for x, y in zip(data[::2], data[1::2])]
        first = sum(terms[:28])
        expected = f"{first}\n{first + sum(terms)}\n".encode("ascii")
        for stream in (data, data[:43], data + b"\x01"):
            runs = [subprocess.run([p], input=stream, capture_output=True, timeout=10)
                    for p in binaries]
            self.assertEqual(len({(r.returncode, r.stdout, r.stderr) for r in runs}), 1)
            if stream == data:
                self.assertEqual((runs[0].returncode, runs[0].stdout), (0, expected))
            elif stream.endswith(b"\x01"):
                self.assertEqual(runs[0].returncode, 70)
                self.assertIn(b"signed overflow", runs[0].stderr)


if __name__ == "__main__":
    unittest.main()
