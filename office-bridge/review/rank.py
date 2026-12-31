"""Validate the review round and generate a traceable roll-up. Stdlib only."""

import json
from collections import Counter
from pathlib import Path


def rank(review):
    findings = review["findings"]
    reviewers = review["reviewers"]
    if not reviewers or len({r["name"] for r in reviewers}) != len(reviewers):
        raise ValueError("Each reviewer needs one unique ballot")
    for r in reviewers:
        if sorted(r["ballot"]) != sorted(findings):
            raise ValueError("Rank every proposal exactly once")
        if not set(r["comments"]) <= set(findings):
            raise ValueError("Unrecognized comment target")
        if any(not isinstance(c, str) or not c.strip() for c in r["comments"].values()):
            raise ValueError("Peer comments must have content")
    output = []
    for key in findings:
        places = [r["ballot"].index(key) + 1 for r in reviewers]
        if sum(key in r["comments"] for r in reviewers) < 2:
            raise ValueError("Each proposal needs two peer reviews")
        points = sum(len(findings) + 1 - p for p in places)
        output.append((key, points, places))
    return sorted(output, key=lambda x: (-x[1], sorted(x[2]), x[0]))


def render(review):
    reviewers = review["reviewers"]
    names = " | ".join(r["name"] for r in reviewers)
    github = review["github"]
    feedback = [
        f"- {category.replace('_', ' ')} · {entry}"
        for category in ("pull_requests", "issues", "commit_comments")
        for entry in github[category]
    ]
    lines = [
        "# Office Bridge review round",
        "",
        f"Baseline {review['baseline'][:8]} · {review['date']}",
        "",
        "Three AI reviewers exchanged comments and each ranked all six changes by expected pilot impact and effort. These judgments do not represent customer votes. Each ballot awards six points for first place through one for sixth. Ties favor the better sorted list of positions, then the proposal ID.",
        "",
        github["scope"],
        "",
        *(feedback or ["No matching public feedback was found."]),
        "",
        "Peer comments below are summaries of the discussion.",
        "",
        f"| Rank | Change | {names} | Points |",
        "| --- | --- |" + " ---: |" * (len(reviewers) + 1),
    ]
    for i, (key, points, places) in enumerate(rank(review), 1):
        positions = " | ".join(map(str, places))
        lines.append(
            f"| {i} | {key} · {review['findings'][key]['title']} | {positions} | {points} |"
        )
    lines += ["", "## Differences in priorities", ""]
    lines += [f"- **{r['name']}**. {r['rationale']}" for r in reviewers]
    for key, _, _ in rank(review):
        finding = review["findings"][key]
        lines += ["", f"## {key} · {finding['title']}", "", finding["gap"], ""]
        lines += [
            f"- **{r['name']}**. {r['comments'][key]}"
            for r in reviewers
            if key in r["comments"]
        ]
        lines += ["", "**Acceptance test**", "", finding["accept"]]
    return "\n".join(lines) + "\n"


def purchasing(review):
    """This round used one first choice per reviewer, without inferred ranks."""
    ballots = review["ballots"]
    if not ballots or len({b["reviewer"] for b in ballots}) != len(ballots):
        raise ValueError("Expected one vote per reviewer")
    choices = review["choices"]
    totals = Counter(b["choice"] for b in ballots)
    if not set(totals) <= set(choices) or not all(b["why"].strip() for b in ballots):
        raise ValueError("Each vote must name a proposal and explain why")
    lines = [
        "# Purchasing review",
        "",
        f"Baseline {review['baseline'][:8]} · {review['date']}",
        "",
        "Each AI reviewer voted for the single most valuable feature. The table counts first choices. These votes set engineering priorities and provide no evidence of buyer demand.",
        "",
        review["scope"],
        "",
        "| Rank | Feature | Votes |",
        "| ---: | --- | ---: |",
    ]
    for choice in sorted(choices, key=lambda key: (-totals[key], key)):
        place = 1 + sum(totals[key] > totals[choice] for key in choices)
        lines.append(f"| {place} | {choices[choice]} | {totals[choice]} |")
    lines += ["", "## Ballots", ""]
    for b in ballots:
        lines.append(
            f"- **{b['reviewer']}** voted for {choices[b['choice']]}. {b['why']}"
        )
    lines += ["", "## Findings and resolutions", ""]
    for title, issue, fix in review["findings"]:
        lines.extend([f"### {title}", "", issue, "", fix, ""])
    return "\n".join(lines)


if __name__ == "__main__":
    root = Path(__file__).parent
    data = json.loads((root / "ballots.json").read_text())
    (root / "README.md").write_text(render(data))

    current = json.loads((root / "purchasing.json").read_text())
    (root / "purchasing.md").write_text(purchasing(current))
