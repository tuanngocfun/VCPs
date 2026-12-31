# Purchasing review

Baseline 70f3db57 · 2026-12-31

Each AI reviewer voted for the single most valuable feature. The table counts first choices. These votes set engineering priorities and provide no evidence of buyer demand.

GitHub returned no pull requests from feature/office-bridge, issues matching Office Bridge, or comments on the baseline commit. The feedback below summarizes the internal review.

| Rank | Feature | Votes |
| ---: | --- | ---: |
| 1 | Compare saved runs | 2 |
| 2 | Excel workbook and evidence ZIP | 1 |
| 3 | MCP preview and shared handoff | 0 |

## Ballots

- **Matching engine** voted for Compare saved runs. Supplier corrections should leave unchanged lines out of the review queue.
- **Evidence exports** voted for Compare saved runs. A receiving update can resolve one discrepancy and introduce another. Reviewers need to see both sets of values after deleting the imports.
- **Storage and API** voted for Excel workbook and evidence ZIP. A recipient can open the workbook in existing office software. Comparing snapshots comes next because it supports repeat use.

## Findings and resolutions

### Comparison identity

Reordering two invoice prices with equal gaps and different decimal scales could alter a reason.

Choose the most precise scale on ties and compare multisets of source values without row numbers. Check the decimal tie and reordered receipt regressions.

### Run selection

An older confirmation could target a newly selected run.

Bind actions to the displayed run ID, disable the review panel during requests and test the in-flight state in Chromium.

### Changing rules

A tolerance change can alter notes without altering status.

Show both policies and count line changes separately. Two lines change when tolerance rises to 0.02, only one becomes a match.

### Column choices

A workbook title could override the worksheet or hide multiple candidate columns.

Prefer sheet names and exact role-specific fields. Leave ambiguous matches unselected and require the user to review the mapping.

### Disclosure and retention

Saved values, header names, exported files and shared reports have different lifetimes.

Show the scope before save, export, share and deletion. Test that source deletion preserves the snapshot and that deleting it leaves the shared copy.

### Review scope

A filter might imply an Excel workbook contains just the visible page.

Show complete run counts, identify removed lines as comparison data and provide filtered CSV across all pages. Exercise all three downloads in a filtered view.

### Agent response size

A single order line might contain thousands of deliveries.

Page evidence independently by source, expose counts and test the second slice through stdio.

### Scale and display

Workbook generation dominates large exports. Phone navigation labels overlapped.

Display a busy indicator during export and lay out mobile tabs in five columns with wrapping. Check Chromium at 360, 768 and 1440 pixels.
