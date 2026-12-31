"""Run from threadkeeper with python3 -B -m unittest discover -s pilot."""

import csv
import io
import itertools
import subprocess
import sys
import unittest
from collections import Counter, defaultdict
from pathlib import Path

from schedule import ARMS, FIELDS, PROMPTS, schedule


class PilotScheduleTests(unittest.TestCase):
    def test_sessions_and_orders(self):
        self.assertEqual(set(ARMS), {"none", "excerpt", "full"})
        sessions = defaultdict(list)
        for session, trial, block, arm, prompt in schedule(42):
            sessions[session].append((trial, block, arm, prompt))
        self.assertEqual(list(sessions), [f"S{i:02d}" for i in range(1, 25)])
        orders = Counter()
        for rows in sessions.values():
            trials, blocks, arms, prompts = zip(*rows)
            self.assertEqual(trials, (1, 2, 3, 4, 5, 6))
            self.assertEqual(blocks, (1, 1, 1, 2, 2, 2))
            self.assertEqual(len(set(prompts)), 6)
            self.assertEqual(set(prompts), set(PROMPTS))
            self.assertEqual(arms[:3], arms[3:])
            self.assertTrue(all(a != b for a, b in zip(arms, arms[1:])))
            orders[arms[:3]] += 1
        self.assertEqual(orders, {order: 4 for order in itertools.permutations(ARMS)})

    def test_balance_survives_randomization(self):
        for seed in (0, 1, 42, 2026):
            with self.subTest(seed=seed):
                _, trials, _, arms, prompts = zip(*schedule(seed))
                for x, y, groups, count in (
                    (trials, arms, 18, 8),
                    (prompts, arms, 18, 8),
                    (prompts, trials, 36, 4),
                ):
                    counts = Counter(zip(x, y))
                    self.assertEqual(len(counts), groups)
                    self.assertEqual(set(counts.values()), {count})

    def test_reproducible_csv(self):
        output = subprocess.check_output(
            [sys.executable, "-B", str(Path(__file__).with_name("schedule.py")), "--seed", "42"],
            text=True,
        )
        header, *rows = csv.reader(io.StringIO(output))
        self.assertEqual(header, list(FIELDS))
        self.assertEqual(rows, [list(map(str, row)) for row in schedule(42)])
        self.assertNotEqual(list(schedule(42)), list(schedule(43)))
