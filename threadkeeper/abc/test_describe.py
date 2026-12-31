"""In-memory tests with synthetic exports only."""

import json
import unittest
from unittest.mock import Mock

from describe import CROSSOVER, PARALLEL, describe


def export(order=1, parallel=False):
    i = (order - 1) % 6
    arms = "ABC BCA CAB ACB CBA BAC".split()[i]
    if parallel:
        arms = "ABC"[(order - 1) // 6] * 3
    topics = "123 312 231 213 321 132".split()[i]
    return {
        "schema": PARALLEL if parallel else CROSSOVER,
        "order": order,
        "rounds": [
            dict(position=j + 1, topic=int(topics[j]), arm=arm, outcome="same",
                 agency=4, breakMs=100, replyMs=10, skipped=False)
            for j, arm in enumerate(arms)
        ],
    }


def source(data):
    path = Mock()
    path.read_text.return_value = data if isinstance(data, str) else json.dumps(data)
    return path


class TestDescribe(unittest.TestCase):
    def test_all_assignments(self):
        for parallel, count in [(False, 6), (True, 18)]:
            result = describe([source(export(i, parallel)) for i in range(1, count + 1)])
            self.assertEqual(result["files"], count)
            self.assertEqual(result["practiceFiles"], 0)
            self.assertIn("dependent", result["warning"])
            for arm in "ABC":
                summary = result["arms"][arm]
                self.assertEqual(summary["files"], 6)
                self.assertEqual(summary["rounds"], count)
                self.assertEqual(summary["sameOverAll"], 1)

    def test_denominators_and_medians(self):
        values = "same partial different changed unsure pass missing".split()
        files = []
        for i, outcome in enumerate(values):
            data = export()
            data["rounds"][0].update(outcome=outcome, replyMs=None if i == 6 else i,
                                     agency=[5, 1, 5, 2, None, None, None][i])
            files.append(source(data))
        summary = describe(files)["arms"]["A"]
        self.assertEqual(summary["outcomes"], dict.fromkeys(values, 1))
        self.assertEqual(summary["sameOverAll"], 1 / 7)
        self.assertEqual(summary["medianReplyMs"], 2.5)
        self.assertEqual(summary["medianAgency"], 3.5)
        self.assertEqual(summary["agency"], {"1": 1, "2": 1, "3": 0, "4": 0, "5": 2, "missing": 3})

    def test_empty_and_missing(self):
        data = export(7, True)
        for row in data["rounds"]:
            row.update(outcome="missing", agency=None, replyMs=None)
        groups = describe([source(data)])["arms"]
        self.assertEqual(groups["A"]["files"], 0)
        self.assertIsNone(groups["A"]["sameOverAll"])
        self.assertEqual(groups["B"]["outcomes"]["missing"], 3)
        self.assertEqual(groups["B"]["sameOverAll"], 0)
        self.assertIsNone(groups["B"]["medianReplyMs"])
        self.assertIsNone(groups["B"]["medianAgency"])

    def test_batches(self):
        data = export()
        data["rounds"][1]["skipped"] = True
        rehearsal, regular = source(data), source(export())
        with self.assertRaisesRegex(ValueError, "--practice"):
            describe([rehearsal])
        self.assertEqual(describe([rehearsal], practice=True)["practiceFiles"], 1)
        for batch in ([], [regular, regular], [regular, source(export(1, True))],
                      [regular, rehearsal], [rehearsal, regular]):
            with self.assertRaises(ValueError):
                describe(batch, practice=True)

    def test_invalid_exports(self):
        for change in (dict(extra="private"), dict(order=True), dict(order=7), dict(schema="other"),
                       dict(order=0), dict(order=19, schema=PARALLEL), dict(rounds=[])):
            data = export()
            data.update(change)
            with self.assertRaises(ValueError):
                describe([source(data)])
        for malformed in ('{"key":"private","key":1}', '["private"', "null"):
            with self.assertRaises(ValueError) as error:
                describe([source(malformed)])
            self.assertNotIn("private", str(error.exception))

    def test_invalid_rounds(self):
        for change in (dict(extra="private"), dict(position=True), dict(topic=1.0), dict(arm="B"),
                       dict(topic=2), dict(outcome="other"), dict(outcome="missing"),
                       dict(replyMs=None), dict(replyMs=-1), dict(replyMs=False), dict(skipped=1),
                       dict(breakMs=None), dict(breakMs=-1), dict(agency=True), dict(agency=6)):
            data = export()
            data["rounds"][0].update(change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                describe([source(data)], practice=True)


if __name__ == "__main__":
    unittest.main()
