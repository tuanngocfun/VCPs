# Office Bridge review round

Baseline 44a96a75 · 2026-12-31

Three AI reviewers exchanged comments and each ranked all six changes by expected pilot impact and effort. These judgments do not represent customer votes. Each ballot awards six points for first place through one for sixth. Ties favor the better sorted list of positions, then the proposal ID.

Searched PRs with head feature/office-bridge, issues mentioning Office Bridge, and comments on the baseline commit before this review.

No matching public feedback was found.

Peer comments below are summaries of the discussion.

| Rank | Change | Workflow | Platform | Commercial | Points |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | W1 · Record review decisions | 1 | 1 | 1 | 18 |
| 2 | P1 · Revoke one named connection | 2 | 2 | 2 | 15 |
| 3 | W2 · Reuse verified column mappings | 3 | 3 | 4 | 11 |
| 4 | C1 · Measure a client pilot | 4 | 4 | 3 | 10 |
| 5 | P2 · Download Markdown in one request | 5 | 5 | 6 | 5 |
| 6 | C2 · Calculate value to the buyer | 6 | 6 | 5 | 4 |

## Differences in priorities

- **Workflow**. Accountability first, then individual control and repeatability. Buyer economics depend on credible timing.
- **Platform**. Finish the review loop and give each assistant separate access. Bulk export matters mainly on long documents.
- **Commercial**. The trial needs evidence before sales claims. A buyer should be able to test the price even at low volume.

## W1 · Record review decisions

A saved exception had no review status. Teams could repeat work or lose a follow-up.

- **Platform**. Keep Checked distinct from financial approval and prevent stale decisions after a mapping change.
- **Commercial**. Do not imply approval when a reviewer checks a record.

**Acceptance test**

Persist an exception decision for one comparison. Confirm it appears in CSV and a saved handoff, and that changing inputs cannot carry a decision onto another comparison.

## P1 · Revoke one named connection

Two readers shared one grant and could only be disconnected together.

- **Workflow**. Per-assistant grants complement the review workflow and do not conflict with preset reuse.
- **Commercial**. Show a name and issuance date for each grant and explain the shared Unix account boundary.

**Acceptance test**

Issue two read grants. Revoke one, keep the other working, preserve old grants until revoked and hide connection paths by default.

## W2 · Reuse verified column mappings

Monthly exports need the same four choices again, even when only column order changes.

- **Platform**. Reject partial matches. Require a check when columns change.
- **Commercial**. Confirm units, currency and source direction at reuse.

**Acceptance test**

Resolve a named preset by header, reject an incompatible source, and require confirmation of direction and units.

## C1 · Measure a client pilot

No consistent way to compare assisted and manual work or count misses.

- **Workflow**. Count one case per duplicate group and a separate case per unusable ID.
- **Platform**. Do not transmit any trial information or request identifiers.

**Acceptance test**

Provide a local trial scorecard with matched time inputs, false alarms, misses, no-exception handling, a downloadable record and a client guide.

## P2 · Download Markdown in one request

Each 20-section page triggered a separate request during a full export.

- **Workflow**. Quote Markdown control characters in uploaded titles and cell values.
- **Commercial**. Protect Markdown quoting and make clear that downloaded copies survive revocation.

**Acceptance test**

Export more than 40 sections in order with Unicode intact. Restrict download to the owner of the workspace.

## C2 · Calculate value to the buyer

Seller contribution alone does not show whether the customer recovers the fee.

- **Workflow**. Allow for recurring overhead and value reclaimed time separately from cash saved.
- **Platform**. Separate sample assumptions from measurements.

**Acceptance test**

Model recurring capacity value and setup payback with an explicit slower-workflow case. Identify illustrative data.
