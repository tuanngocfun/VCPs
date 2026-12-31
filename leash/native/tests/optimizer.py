"""Test optimizer certificates and admission decisions without the MNIST corpus."""

from pathlib import Path
import json
import re
import subprocess
import sys
import tempfile
import unittest

NATIVE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(NATIVE))

from optimizer.generate import generate, instantiate
from optimizer.search import choose
from optimizer.validate import validate


CAP = 12_500_000_000
ORDERS = ("full", "rows", "middle")
WIDTHS = (1, 4, 14)


class Rewrites(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.original = instantiate(16, CAP)
        cls.variants = generate(cls.original)

    def test_all_schedules(self):
        expected = {f"{order}-{width}" for order in ORDERS for width in WIDTHS}
        self.assertEqual(set(self.variants), expected)
        self.assertEqual(len(set(self.variants.values())), len(expected))
        for name, text in self.variants.items():
            order, width = name.split("-")
            with self.subTest(name=name):
                cert = validate(self.original, text)
                self.assertEqual((cert["order"], cert["width"]), (order, int(width)))
                self.assertEqual(cert["k"], 16)
                self.assertEqual(cert["pixels"], 28 * 28)
                self.assertEqual(cert["max_distance"], 28 * 28 * 255**2)
                # The scalar baseline and row scans were measured in the prior study.
                # Width 4 saves 980 ticks per call, width 14 saves 1,400.
                scalar = 12_252_854_391 if order == "full" else 12_844_214_391
                saving = {1: 0, 4: 980, 14: 1400}[int(width)]
                self.assertEqual(cert["bound"], scalar - 3_520_000 * saving)

    def test_other_model_sizes(self):
        for k, prior_bound in ((1, 1_863_719_091), (4, 3_941_546_151)):
            with self.subTest(k=k):
                original = instantiate(k, CAP)
                variants = generate(original)
                cert = validate(original, variants["full-1"])
                self.assertEqual((cert["k"], cert["bound"]), (k, prior_bound))
                self.assertLess(validate(original, variants["full-14"])["bound"], prior_bound)

    def test_reject_out_of_domain_parameters(self):
        for k, budget in ((0, CAP), (17, CAP), (True, CAP), (16, 0), (16, 10**12 + 1)):
            with self.subTest(k=k, budget=budget), self.assertRaises(ValueError):
                instantiate(k, budget)

    def test_rejected_edits(self):
        # All these changes are well-typed. Each patch must actually modify the
        # source, otherwise a renamed identifier could silently invalidate a test.
        cases = (
            ("cap", "full-1", rf"budget\s+{CAP}", f"budget {CAP + 1}"),
            ("row order", "middle-1", r"row\s*%\s*2", "row % 3"),
            ("end condition", "rows-1", r"row\s*<\s*28\b", "row < 27"),
            ("early return", "middle-4", r"distance\s*>=\s*incumbent", "distance <= incumbent"),
            ("lane", "full-4", r"image\[\s*i\s*\+\s*3\s*\]", "image[i + 2]"),
            ("center", "rows-14", r"base\s*\+\s*i\s*\+\s*13\b", "base + i + 12"),
            ("sum", "middle-14", r"d1\s*\*\s*d1\b", "d1 * d0"),
            ("caller", "middle-1", r"candidateDistance\(\s*id\s*,\s*minimum\s*\)",
             "candidateDistance(id, 0)"),
            ("tie", "rows-4", r"distance\s*<\s*minimum", "distance <= minimum"),
            ("output", "full-14", r"write\(\s*digit\s*\)", "write(0)"),
        )
        for edit, name, pattern, replacement in cases:
            with self.subTest(edit=edit, name=name):
                altered, count = re.subn(pattern, replacement, self.variants[name], count=1)
                self.assertEqual(count, 1)
                with self.assertRaises(ValueError):
                    validate(self.original, altered)

    def test_cannot_change_both_callers_to_allow_ties(self):
        # Agreement with a caller supplied by the generator would be insufficient.
        def edit(text):
            result, count = re.subn(r"distance\s*<\s*minimum", "distance <= minimum", text)
            self.assertEqual(count, 2)
            return result

        original, candidate = edit(self.original), edit(self.variants["rows-1"])
        with self.assertRaises(ValueError):
            validate(original, candidate)

    def test_strict_compiler_boundary(self):
        build = NATIVE.parent / "build"
        build.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=build) as work:
            path = Path(work) / "candidate.lsh"
            limit = 9_394_614_391
            for budget, status in ((limit, 0), (limit - 1, 3)):
                with self.subTest(budget=budget):
                    source = instantiate(16, budget)
                    candidate = generate(source)["middle-4"]
                    self.assertEqual(validate(source, candidate)["bound"], limit)
                    path.write_text(candidate, encoding="ascii")
                    proc = subprocess.run(
                        [sys.executable, "-B", NATIVE / "leashc.py", "check", "--require-bound", path],
                        cwd=work, capture_output=True, text=True, timeout=30)
                    self.assertEqual(proc.returncode, status, proc.stderr)


def record(median, bound, status="verified"):
    return {"median_ns": median, "bound": bound, "status": status}


class Selection(unittest.TestCase):
    def test_empty_feasible_set_leaves_no_executable(self):
        build = NATIVE.parent / "build"
        build.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=build) as work:
            path, out = Path(work) / "tiny.lsh", Path(work) / "out"
            path.write_text(instantiate(16, 7_324_854_390), encoding="ascii")
            cmd = [sys.executable, "-B", NATIVE / "leashc.py", "optimize", path, "-o", out]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
            self.assertEqual(proc.returncode, 3, proc.stderr)
            result = json.loads((out / "search.json").read_bytes())
            self.assertIsNone(result["winner"])
            self.assertTrue(all(r["status"] == "over-budget" for r in result["candidates"].values()))
            self.assertEqual(list((out / "candidates").iterdir()), [])
            self.assertEqual(list(out.glob("selected*")), [])

    def test_only_eligible_and_matching_candidates_compete(self):
        records = {
            "wrong": record(1, 10, "mismatch"),
            "unchecked": record(None, 100, "over-budget"),
            "too-costly": record(2, 101),
            "slow": record(8, 90),
            "exact": record(7, 100),
        }
        self.assertEqual(choose(records, 100), "exact")
        self.assertEqual(choose(records, 99), "slow")
        self.assertIsNone(choose(records, 89))
        self.assertIsNone(choose({}, 100))

    def test_stable_tie_break(self):
        records = {"a": record(5, 95), "c": record(5, 90), "b": record(5, 90)}
        self.assertEqual(choose(records, 100), "b")
        self.assertEqual(choose(dict(reversed(records.items())), 100), "b")


if __name__ == "__main__":
    unittest.main()
