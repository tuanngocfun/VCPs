"""Print a counterbalanced desk pilot schedule to standard output.

From threadkeeper, run python3 pilot/schedule.py --seed 42 > schedule.csv
Record the integer seed before recruitment. Assign the next unused session in
arrival order and keep upcoming conditions hidden from the speaker.

Each of 24 anonymous sessions repeats one permutation of the three conditions
in two blocks, with six different explanation prompts. Each ordering occurs
four times per block. A prompt and a trial position each see every condition
eight times. Each prompt appears in each position four times. The seed shuffles
prompts and allocation order without disturbing those counts. This is a plan
only. It contains neither participant information nor measured outcomes.
"""

import argparse
import csv
import random
import sys

ARMS = ("none", "excerpt", "full")
PROMPTS = (
    "Explain how to wrap a small gift.",
    "Explain how to make a paper airplane.",
    "Explain how to organize a bookshelf.",
    "Explain how to plan a picnic.",
    "Explain how to pack a bag for a weekend.",
    "Explain how to teach a friend a board game.",
)
FIELDS = ("session", "trial", "block", "arm", "prompt")


def rotate(items, distance):
    start = distance % len(items)
    return items[start:] + items[:start]


def schedule(seed):
    """Yield CSV rows in session and trial order, using a local random source."""
    rng = random.Random(seed)
    prompts = list(PROMPTS)
    rng.shuffle(prompts)
    sessions = []
    for direction in (ARMS, ARMS[::-1]):
        for offset in (0, 1):
            for shift in range(6):
                # Opposite rotations move a given prompt two arm slots per
                # shift, so it visits all three arms twice in six sessions.
                arms = rotate(direction, shift) * 2
                cards = rotate(prompts, offset - shift)
                sessions.append((arms, cards))
    rng.shuffle(sessions)
    for number, (arms, cards) in enumerate(sessions, start=1):
        for index, (arm, prompt) in enumerate(zip(arms, cards)):
            yield f"S{number:02d}", index + 1, 1 + index // 3, arm, prompt


def main():
    parser = argparse.ArgumentParser(description="Print the desk pilot schedule as CSV.")
    parser.add_argument("--seed", type=int, required=True, help="Allocation seed")
    args = parser.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(FIELDS)
    writer.writerows(schedule(args.seed))


if __name__ == "__main__":
    main()
