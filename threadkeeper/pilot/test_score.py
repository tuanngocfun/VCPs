"""Controlled in-memory fixtures, unrelated to any human study data."""

import csv
import io
import json
import unittest

from schedule import schedule
from score import HEADER, score


class ScoreTests(unittest.TestCase):
    def setUp(self):
        self.rows = [HEADER.split(",")]
        self.indices = {"none": [], "excerpt": [], "full": []}
        for session, trial, _, arm, _ in schedule(42):
            self.indices[arm].append(len(self.rows))
            shown = {"none": 0, "excerpt": 6, "full": 24}[arm]
            self.rows.append([session, trial, 24, shown, 15000, "same", "same", ""])

    def report(self, seed=42):
        stream = io.StringIO()
        csv.writer(stream).writerows(self.rows)
        stream.seek(0)
        return score(stream, seed)

    def test_counts_boundaries_and_adjudication(self):
        for i, values in zip(self.indices["excerpt"], [
            [15001, "same", "same", ""],
            ["", "no_response", "no_response", ""],
            [1250, "same", "different", "different"],
            [800, "echo", "echo", ""],
            [15000, "echo", "same", "same"],
        ]):
            self.rows[i][4:] = values
        report = self.report()
        self.assertNotIn("S01", json.dumps(report))
        for arm in report["arms"].values():
            self.assertEqual(arm["trials"], 48)
        self.assertEqual(report["arms"]["excerpt"], {
            "trials": 48, "correct_by_15s": 44, "success_rate": 44 / 48,
            "timeouts": 2, "wrong_turns": 1, "echoes": 1,
            "word_exposure": .25, "rater_agreement": 46 / 48,
        })
        self.assertEqual(report["arms"]["none"]["word_exposure"], 0)
        self.assertEqual(report["arms"]["full"]["word_exposure"], 1)

    def test_pooled_exposure_and_constant_paired_differences(self):
        self.rows[self.indices["excerpt"][0]][2:4] = [36, 0]
        for i in self.indices["full"][::2] + self.indices["none"]:
            self.rows[i][5:7] = ["different", "different"]
        self.rows[1:] = reversed(self.rows[1:])
        report = self.report()
        self.assertEqual(report["arms"]["excerpt"]["word_exposure"], 47 * 6 / (47 * 24 + 36))
        self.assertEqual(report["paired"], {
            "excerpt_minus_full": {"difference": .5, "ci95": [.5, .5]},
            "excerpt_minus_none": {"difference": 1, "ci95": [1, 1]},
        })

    def test_pairing_preserves_shared_failures(self):
        for arm in ("excerpt", "full"):
            for i in self.indices[arm][:24]:
                self.rows[i][5:7] = ["echo", "echo"]
        paired = self.report()["paired"]
        self.assertEqual(paired["excerpt_minus_full"], {"difference": 0, "ci95": [0, 0]})
        lower, upper = paired["excerpt_minus_none"]["ci95"]
        self.assertLess(lower, -.5)
        self.assertGreater(upper, -.5)
        self.assertEqual(self.report()["paired"], paired)

    def test_schema_duplicates_and_missing_trials(self):
        with self.assertRaises(ValueError):
            self.report(seed=43)
        self.rows[0].append("notes")
        with self.assertRaises(ValueError):
            self.report()
        self.rows[0].pop()
        self.rows[1].append("notes")
        with self.assertRaises(ValueError):
            self.report()
        self.rows[1].pop()
        self.rows.pop()
        with self.assertRaises(ValueError):
            self.report()
        self.rows.append(self.rows[1])
        with self.assertRaises(ValueError):
            self.report()

    def test_declined_screen_is_a_miss_without_exposure(self):
        row = self.rows[self.indices["full"][0]]
        row[3] = 0
        with self.assertRaises(ValueError):
            self.report()
        row[5:7] = ["no_response", "no_response"]
        with self.assertRaises(ValueError):
            self.report()
        row[4] = ""
        full = self.report()["arms"]["full"]
        self.assertEqual(full["correct_by_15s"], 47)
        self.assertEqual(full["word_exposure"], 47 / 48)

    def test_invalid_fields(self):
        for arm, column, bad in [
            ("none", 0, "unknown"), ("none", 1, 7), ("none", 2, 0), ("none", 2, 23),
            ("none", 2, 41), ("none", 4, 30001),
            ("none", 3, 1), ("excerpt", 3, 7), ("excerpt", 3, -1),
            ("excerpt", 2, 5), ("full", 3, 23), ("none", 4, ""),
            ("none", 4, -1), ("none", 4, 1.2), ("none", 5, "other"),
            ("none", 6, "echo"), ("none", 7, "same"),
        ]:
            with self.subTest(arm=arm, column=column, bad=bad):
                row = self.rows[self.indices[arm][0]]
                original = row[column]
                row[column] = bad
                with self.assertRaises(ValueError):
                    self.report()
                row[column] = original
