# Office Bridge client pilot

**Decision.** Does the firm want to pay for a second close with this workflow? A working demo establishes that a comparison can run. Only a client pilot can establish how much work it saves, which cases it misses and whether a firm will renew.

## Invite the right team

Start with three bookkeeping practices that already compare two monthly exports. Look for a stable reference on both sides, one currency, one relevant amount and a named reviewer who owns the final decision. Ask for an independent checker to establish the answer key. Distinct supplier namespaces, split settlements and foreign exchange need separate analysis. Decline a pilot that requires direct ledger updates or unattended payment approval.

An invitation the facilitator can adapt

> Do you compare invoice and ledger exports at month-end? We can demonstrate a local tool that flags discrepancies and keeps row references. The first meeting uses synthetic data. If the workflow fits, your team can repeat a historical close on your own equipment with redacted copies and compare review time and errors. We would then ask whether a second close is worth $49 for the firm. You keep all accounting decisions and control of your files.

The proposed monthly fee is a price test. Confirm the actual scope and fee with each buyer before starting any paid work.

## Run the first meeting

| Minutes | Facilitator | Reviewer |
| --- | --- | --- |
| 0–5 | Ask where the exports come from and what makes a close complete. | Describe a recent exception and who approved the next action. |
| 5–10 | Open **Sample studio**. Inspect INV-1042 and the repeated ID INV-1044. | Verify A and B against their source rows and explain the next check. |
| 10–15 | Save a handoff and export exceptions. | Confirm there are five groups to review and seven CSV data rows, since repeated IDs expand. |
| 15–20 | Show the [buyer scorecard](../opportunity.html#trial). Click **Try an example**. | Explain why a missed issue still matters when time savings look attractive. |
| 20–25 | Agree on a historical comparison, stop conditions and data handling. | Nominate reviewers and name the person who can authorize a repeat. |

Open the scorecard in the running app under **Market ranking**, or open the HTML file locally in a browser. Use **Clear trial** before entering measurements. Editing an example retains its illustrative label until cleared.

## Keep the trial controlled

1. Use trusted, redacted historical exports on a client-controlled computer. Preserve the same opaque reference on both sides, blank IDs, duplicates, signs, leading zeros and relative discrepancies. Remove names, bank details, comments, unused columns and hidden worksheets before import. Start from synthetic data when authorization is unclear.
2. Follow the [installation guide](../README.md). Use a dedicated private data directory for the trial. Keep access local, leave outside assistants disconnected and avoid putting sign-in links or real data in recordings. A workspace is an organizational boundary within a single owner’s installation.
3. Agree on one source pair, a single currency, the same cutoff, amount units, reference definition and a written definition of an exception. Include the time required to prepare compatible exports. Preserve the input snapshots unchanged.
4. Have one reviewer use the usual procedure and a second reviewer independently use Office Bridge on the same inputs. Each starts before recurring file preparation and stops after producing a checked handoff. Include recurring support and correction time in both measurements. Record one-time installation and training separately. On another batch, swap reviewers to reduce differences in individual speed.
5. Have a third reviewer adjudicate every group independently before looking at the tool’s results. Keep the answer key on the client’s machine. Compare flagged groups with that key. This measures alert quality. Independently compare both final handoffs with the key to catch human review errors. If the firm cannot verify the full batch, report timing only and leave accuracy unclaimed.
6. Review material misses, sign discrepancies, duplicates and wrong columns with the client before any expansion. The reviewer owns follow-up and any action in the accounting system. The pilot changes no ledger data.

## Record evidence without sending invoices

The local scorecard accepts only aggregate inputs. Count each comparison group once. A repeated ID forms one group, and each blank or formula key forms its own invalid group. Use both sources, including IDs missing from one side. The number of lines in the downloaded exception CSV can be larger.

| Field | Definition |
| --- | --- |
| Correctly flagged issues | The tool flagged a group that the independent checker judged exceptional. |
| False alarms | The tool flagged a group that the checker judged normal. |
| Issues missed | The checker judged a group exceptional and the tool marked it matched. |
| Correct matches | Total groups less the previous three counts. A negative remainder indicates inconsistent data. |
| Precision | Correct flags divided by all flags. With zero flags the rate is unavailable. |
| Recall | Correct flags divided by all actual issues. With zero actual issues the rate is unavailable. |
| Time difference per 100 groups | Manual minutes minus assisted minutes, multiplied by 100 and divided by total groups. A negative value means slower work. |

Enter the firm’s expected volume of similar groups per month, loaded hourly cost and one-time setup minutes. Change the subscription price in the provider calculator above the scorecard. Save the JSON to client-approved storage before closing the page. Missing rates and unreachable recovery periods are recorded as `null`. After the meeting, follow the agreed retention policy for the local database, original files, independent handoffs and all downloaded copies. Keep private evidence out of public repositories.

Use this short log alongside the JSON. Avoid client and invoice identifiers in shared results.

| Measurement | Trial entry |
| --- | --- |
| Anonymous trial code, close period and app revision | |
| Export formats, comparison rule and cutoff | |
| Independent check complete, yes or no | |
| Material handoff errors by method | |
| Support minutes by issue, including custom mapping work | |
| Missing capability and impact on the close | |
| Trial fee offered, accepted, invoiced and collected | |
| Next decision, responsible role and date | |

## Interpret the numbers

In the synthetic scorecard example, reviewing 100 groups takes 90 minutes manually and 50 with assistance. Eight correct flags, two false alarms and one missed issue imply 80% precision and 88.9% recall. At 600 comparable groups per month the model frees four hours. At $30 per hour that time is worth $120, or $71 after a $49 subscription. Setup takes 150 minutes worth $75, so two full paid months would cover it. **The missed issue still needs investigation.** These inputs are independent of Sample studio’s 24 synthetic groups.

Capacity value depends on how staff can use those hours. Actual payroll may stay flat. The estimate assumes comparable batches and excludes losses from errors, taxes, extra software, equipment and other unmodeled costs. Where exception rates differ substantially, measure more closes and report the range. Track the provider’s support labor separately from the buyer’s effort.

For this pilot, use the following proposed decision rules, agreed in advance.

- **Pause** if an important issue is missed, sensitive information leaves the agreed environment, or the correct mapping is uncertain. Investigate and repeat with a fresh batch.
- **Revise** if the assisted review takes longer, the expected value fails to cover the fee, the buyer rejects the workflow or custom work erases provider contribution. Record the exact blocker.
- **Offer a paid repeat** once a second review confirms acceptable quality and positive buyer value. Record whether the buyer actually pays and how much support the repeat requires.
- **Expand carefully** if at least two of the first three firms complete paid repeats using the same workflow, support costs fit the model and no material issue remains unresolved. Three firms can guide another trial. They cannot establish market-wide demand.
