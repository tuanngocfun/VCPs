"""Protocol invariants, including deliberate damage to private archive copies."""
import json
from pathlib import Path
import shutil
import tempfile
import unittest

from replay import ARCHIVE, replay
from summary import compare, distribution, summarize


def sample(values):
    rows = [dict(wall_ns=v, user_us=1, system_us=1, maxrss_kib=16, bytes=1)
            for v in [10_000_000, *values]]
    return distribution(rows)


class Comparisons(unittest.TestCase):
    def test_warmup_and_thresholds(self):
        peer = sample([100] * 8)
        a = sample([95] * 7 + [300])
        self.assertEqual(a["median_ns"], 95)
        self.assertEqual(len(a["wall_ns"]), 8)
        self.assertEqual(compare(a, peer)["decision"], "faster")
        self.assertEqual(compare(peer, a)["decision"], "slower")
        for times in ([96] * 8, [80] * 6 + [100, 101], [100] * 8):
            self.assertEqual(compare(sample(times), peer)["decision"], "unclear")

    def test_archived_ratio(self):
        for host, c, rust, lua in (("local", 2.699, 2.336, 0.115), ("hosted", 2.756, 2.117, 0.126)):
            data, _ = summarize(ARCHIVE / host)
            for lang, value in zip(("c", "rust", "lua"), (c, rust, lua)):
                self.assertAlmostEqual(data["pairs"][lang]["ratio"], value, places=3)

    def test_replay_detects_bad_records(self):
        with tempfile.TemporaryDirectory() as root:
            folder = Path(root) / "fixture"
            shutil.copytree(ARCHIVE / "local", folder)
            trials = folder / "trials.csv"
            rows = trials.read_text().splitlines(keepends=True)
            for changed in (rows[:-1], rows + rows[-1:], rows[:1] + [rows[2], rows[1]] + rows[3:]):
                trials.write_text("".join(changed))
                with self.assertRaises(ValueError):
                    replay(folder)
            trials.write_text("".join(rows))
            metadata = folder / "bench.json"
            original = metadata.read_bytes()
            for field in ("output_sha256", "median_ns", "leash_ticks"):
                data = json.loads(original)
                data["cases"]["wc/tiny"][field] = 0
                metadata.write_text(json.dumps(data))
                with self.assertRaises(ValueError):
                    replay(folder)
            metadata.write_bytes(original)
            replay(folder)


if __name__ == "__main__":
    unittest.main()
