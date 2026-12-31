import copy
import json
import unittest
from pathlib import Path

from review.rank import rank, render


class ReviewTest(unittest.TestCase):
    directory = Path(__file__).resolve().parents[1] / "review"
    data = json.loads((directory / "ballots.json").read_text())

    def test_rank_and_regenerate(self):
        actual = [(key, score) for key, score, _ in rank(self.data)]
        self.assertEqual(
            actual,
            [("W1", 18), ("P1", 15), ("W2", 11), ("C1", 10), ("P2", 5), ("C2", 4)],
        )
        self.assertEqual(render(self.data), (self.directory / "README.md").read_text())

    def test_include_public_feedback_and_reject_blank_peer_review(self):
        data = copy.deepcopy(self.data)
        for source in ("pull_requests", "issues", "commit_comments"):
            data["github"][source].append("Fixture for " + source)
        summary = render(data)
        self.assertNotIn("No matching public feedback", summary)
        self.assertEqual(summary.count("Fixture for "), 3)
        data["reviewers"][0]["comments"]["P1"] = "  "
        with self.assertRaises(ValueError):
            rank(data)

    def test_reject_repeated_votes_or_missing_discussion(self):
        for field in ("ballot", "comments"):
            data = copy.deepcopy(self.data)
            data["reviewers"][0][field] = ["W1"] * 6 if field == "ballot" else {}
            with self.assertRaises(ValueError):
                rank(data)
