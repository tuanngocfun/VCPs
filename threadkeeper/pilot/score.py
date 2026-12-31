"""Score a complete blinded desk pilot. Print only aggregate JSON.

Run python3 pilot/score.py ratings.csv --seed 42 with the allocation seed.
Supply one UTF-8 CSV row for each scheduled session and trial in any order.
Use this exact header, with no names, source text or continuation text:

session,trial,source_words,shown_words,latency_ms,rater_a,rater_b,adjudication

Sessions are S01 through S24, trials 1 through 6. Count whitespace-delimited
words. Each 24–40 word source yields zero displayed words in none, all in full (zero on a declined screen) and
zero to six in excerpt (never more than the source). Time in integer ms from
interruption end through completion of the first new clause, including access
to the cue. Leave time blank only for no_response (timeout or abstention).

Two condition-blind raters independently use same, different, echo or
no_response. Use the same vocabulary for adjudication only on disagreement.
Only same within 15000 ms succeeds. All no_response and late responses count
as timeouts. Wrong turns count different, even if late, so counts can overlap.

Exposure pools displayed words over source words. Agreement is raw agreement
before adjudication. Differences and intervals use proportions. For each
contrast, resample 24 whole paired sessions with replacement 2000 times, RNG
seed 0. Report linearly interpolated 2.5th and 97.5th percentiles.
"""

import argparse
import csv
import json
import random
import statistics
from collections import Counter
from pathlib import Path

from schedule import ARMS, schedule

HEADER = "session,trial,source_words,shown_words,latency_ms,rater_a,rater_b,adjudication"
CODES = {"same", "different", "echo", "no_response"}


def count(value):
    if not value.isascii() or not value.isdecimal():
        raise ValueError("Expected a nonnegative integer.")
    return int(value)


def contrast(differences):
    """Bootstrap paired differences in session success rates."""
    rng = random.Random(0)
    draws = [
        sum(rng.choices(differences, k=len(differences))) / len(differences)
        for _ in range(2000)
    ]
    cuts = statistics.quantiles(draws, n=40, method="inclusive")
    return {"difference": statistics.mean(differences), "ci95": [cuts[0], cuts[-1]]}


def score(stream, seed):
    plan = {(s, str(t)): arm for s, t, _, arm, _ in schedule(seed)}
    sessions = sorted({s for s, _ in plan})
    totals = {arm: Counter() for arm in ARMS}
    hits = Counter()
    rows = csv.reader(stream, strict=True)
    fields = HEADER.split(",")
    if next(rows, None) != fields:
        raise ValueError("Expected exact header " + HEADER)

    for row in rows:
        if len(row) != len(fields):
            raise ValueError("Unexpected number of fields.")
        session, trial, source, shown, latency, a, b, decision = row
        arm = plan.pop((session, trial), None)
        if arm is None:
            raise ValueError("Unknown or duplicate session and trial.")
        source, shown = count(source), count(shown)
        if (not 24 <= source <= 40 or shown > source or (arm == "none" and shown)
                or (arm == "full" and shown not in (0, source))
                or (arm == "excerpt" and shown > 6)):
            raise ValueError("Word counts inconsistent with assigned arm.")
        if a not in CODES or b not in CODES:
            raise ValueError("Two valid ratings required.")
        if (a == b and decision) or (a != b and decision not in CODES):
            raise ValueError("Adjudicate disagreements only.")
        outcome = decision or a
        elapsed = count(latency) if latency else None
        if (elapsed is None) != (outcome == "no_response"):
            raise ValueError("Leave latency blank exactly for no_response.")
        if elapsed is not None and elapsed > 30000:
            raise ValueError("After 30 seconds record no_response.")
        if arm == "full" and shown == 0 and outcome != "no_response":
            raise ValueError("An unrevealed screen requires no_response.")
        timeout = outcome == "no_response" or elapsed > 15000
        success = outcome == "same" and not timeout

        hits[session, arm] += success
        totals[arm].update(trials=1, correct_by_15s=success, timeouts=timeout,
                           wrong_turns=outcome == "different", echoes=outcome == "echo",
                           source=source, shown=shown, agreements=a == b)

    if plan:
        raise ValueError("Missing scheduled trials.")
    summaries = {}
    for arm, data in totals.items():
        summaries[arm] = {
            "trials": data["trials"],
            "correct_by_15s": data["correct_by_15s"],
            "success_rate": data["correct_by_15s"] / data["trials"],
            "timeouts": data["timeouts"],
            "wrong_turns": data["wrong_turns"],
            "echoes": data["echoes"],
            "word_exposure": data["shown"] / data["source"],
            "rater_agreement": data["agreements"] / data["trials"],
        }

    # The complete schedule guarantees exactly two trials per arm per session.
    paired = {
        "excerpt_minus_" + other: contrast([
            (hits[s, "excerpt"] - hits[s, other]) / 2 for s in sessions
        ])
        for other in ("full", "none")
    }
    return {"arms": summaries, "paired": paired}


def main():
    parser = argparse.ArgumentParser(description="Score a complete desk pilot as aggregate JSON.")
    parser.add_argument("ratings", type=Path)
    parser.add_argument("--seed", type=int, required=True, help="Schedule allocation seed")
    args = parser.parse_args()
    try:
        with args.ratings.open(encoding="utf-8", newline="") as stream:
            report = score(stream, args.seed)
    except (OSError, csv.Error, UnicodeError):
        parser.error("Cannot read UTF-8 ratings CSV.")
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
