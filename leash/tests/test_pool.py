import copy
import json
import random
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from check_plan import evaluate, parse_source
from check_pool import verify_pool

EXE = ROOT / "build/leash-pool"
DOMAIN = bytes(range(256))


def program(ops, steps=20000, table=256):
    return f"leash 1\npixels 256\nsteps {steps}\ntable {table}\neffects none\n{ops}\n"


def tone(i, final=8):
    return program(f"add {i}\nquantize 16\ninvert\nmuldiv 7 8\nadd {final}")


class PoolTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=ROOT / "build")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.claim = self.root / "pool.json"

    def compare(self, texts, cap, steps, prefix=False):
        paths = [self.root / f"{i}.leash" for i in range(len(texts))]
        for path, text in zip(paths, texts):
            path.write_text(text)
        self.sources = [parse_source(path) for path in paths]
        flags = ["--prefix-sharing"] if prefix else []
        args = [str(cap), str(steps), *paths]
        raw = subprocess.check_output([EXE, *flags, *args], timeout=10)
        self.claim.write_bytes(raw)
        obj = json.loads(raw)
        verify_pool(self.sources, cap, steps, obj, prefix_sharing=prefix)
        cmd = [EXE, *flags, "--run", self.claim, *args]
        result = subprocess.run(cmd, input=DOMAIN * len(paths), capture_output=True, timeout=10)
        if obj["choice"] is None:
            self.assertEqual((result.returncode, result.stdout), (3, b""))
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(result.stdout, bytes(evaluate(s["ops"], x)
                                                   for s in self.sources for x in DOMAIN))
        self.command = cmd
        return obj

    def test_overlapping_tables(self):
        inputs = [tone(i) for i in range(6)]
        exact = self.compare(inputs, 17, 8192)
        self.assertEqual(exact["worst_steps"], 8192)
        self.assertIsNone(self.compare(inputs, 17, 8191)["choice"])
        for texts in [inputs, inputs[::-1]]:
            p = self.compare(texts, 17, 7424, True)
            self.assertEqual((p["table_bytes"], p["worst_steps"]), (17, 7424))
            self.assertIsNone(self.compare(texts, 17, 7423, True)["choice"])
        self.assertEqual(self.compare(inputs, 16, 20000, True)["worst_steps"], 9984)
        self.assertEqual(self.compare([tone(i, 8+i) for i in range(6)],
                                      17, 20000, True)["worst_steps"], 9984)

    def test_empty_menu_and_no_tables(self):
        self.assertEqual(self.compare([program("invert", steps=0)], 256, 5000)["frontier"], [])
        p = self.compare([tone(4), program("invert")], 0, 2560)
        self.assertEqual(p["table_bytes"], 0)
        # The same payload can stand behind different shifts and bias values.
        masks = [program(f"add 4\nclip 16 239\nmuldiv 9 8\nthreshold {t}\nadd -1")
                 for t in [76, 75]]
        self.assertEqual(self.compare(masks, 3, 2560)["table_bytes"], 2)

    def test_forged_results_and_framing(self):
        texts = [tone(0), tone(1)]
        good = self.compare(texts, 17, 4096)
        # With only one shifted client, paying for the aligned prefix wins.
        # Two shifted clients can amortize one offset table instead.
        self.assertEqual((good["table_bytes"], good["worst_steps"]), (16, 11 * 256))
        altered = copy.deepcopy(good)
        altered["choice"][0]["ops"][0][1] = 5
        for bad in (altered, good | {"frontier": good["frontier"][1:]},
                    good | {"choice": None, "table_bytes": None, "worst_steps": None},
                    good | {"worst_steps": True}, good | {"table_bytes": good["table_bytes"] + 1}):
            with self.assertRaises(ValueError):
                verify_pool(self.sources, 17, 4096, bad)
        with self.assertRaises(ValueError):
            verify_pool(self.sources, 17, 4096, good, prefix_sharing=True)
        for data in (DOMAIN, DOMAIN * 2 + b"x"):
            result = subprocess.run(self.command, input=data, capture_output=True)
            self.assertEqual((result.returncode, result.stdout), (1, b""))
        self.claim.write_text(json.dumps(good) + " ")
        result = subprocess.run(self.command, input=DOMAIN * 2, capture_output=True)
        self.assertEqual((result.returncode, result.stdout), (1, b""))
        # A feasible direct assignment still fails verification if it is suboptimal.
        direct = self.compare(texts, 0, 4096)
        direct.update(table=17)
        with self.assertRaises(ValueError):
            verify_pool(self.sources, 17, 4096, direct)
        three = self.compare([tone(0), tone(1), tone(2)], 17, 17 * 256)
        self.assertEqual((three["table_bytes"], three["worst_steps"]), (17, 17 * 256))

    def test_random_mixed_pools(self):
        rng = random.Random(6781)
        library = [tone(i) for i in range(6)] + [
            program("add 2\ninvert\nclip 98 100\nmuldiv 3 2\ninvert\nadd -2", table=5),
            program("clip 9 143\nquantize 3"), program("threshold 0\ninvert"),
            program("muldiv 2 1\nthreshold 99"), program("quantize 4\nadd -10"),
        ]
        for _ in range(36):
            texts = rng.choices(library, k=rng.randrange(1, 5))
            for mode in (False, True):
                self.compare(texts, rng.choice([0, 2, 5, 16, 17, 33, 256, 512]),
                             15000, mode)

    def test_limits(self):
        for args in (["01", "0", "src"], ["0", "1"] + ["src"] * 7,
                     ["1537", "0", "src"], ["3", "60000000001", "src"]):
            result = subprocess.run([EXE, *args], capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(result.stdout)


if __name__ == "__main__":
    unittest.main()
