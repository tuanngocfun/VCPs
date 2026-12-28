# Recording readiness and next steps

28 December 2026 · Reviewed revision `53d15a8` · Three independent reviews plus a local reproduction pass

**Decision. Proceed with equipment checks only. Hold the two formal self sessions until the capture checks below are reliable. Keep Gate 2 open, keep inputs local and defer recruitment.** The [software checks](../results/STEP2_TOOLS.md) establish that the example workflow ran. They leave several ways for incomplete measurements to pass inspection. There are still zero real hidden-tip sessions.

## 1. What we verified

The cases below use invented events, drawn bands and temporary metadata. Each targets one function. They describe software behavior only. No hardware or real session was evaluated. No outside service received any data.

| Check | Observed at the reviewed revision | Consequence |
|---|---|---|
| [Release handling](../realdata/log_tablet.py#L35) | Pressure went to zero and proximity cleared in one report. The logger emitted no row for the release. | Two contacts can merge. Failed captures can also leave normal-looking CSV files. |
| [Sampling rate, V14](../realdata/validate_session.py#L349) | Repeating gaps of 5, 5 and 19 ms during continuous contact averaged 103.28 reports/s. The check used the median gap and passed at 200 reports/s. | A sustained rate below the 190 Hz requirement can pass. |
| [Ring identity](../realdata/track_marks.py#L43) | On a drawing of three evenly spaced bands, rotating the stored raster 180° moved the reported lowest band to the opposite end. Error was 260 px at confidence 1.0. | High confidence measures geometric consistency. It cannot establish which band is nearest the tip. |
| [Day-one crosses](../realdata/touch_points.py#L34) | A log of 20 complete holds was rejected because the helper also expects take taps and repeat corners. | The helper cannot perform the standalone D3 or D9 check in the [day-one sheet](../realdata/DAY_ONE.md). |
| [Leak review, V42](../realdata/validate_session.py#L479) | A single reviewer ID supplied as a string and five item IDs passed the check. The code counts distinct characters in the string. | The validator cannot substantiate the two-person review. The [clip builder](../realdata/make_inputs.py#L194) repeats the same check. |
| [Repeat labeling, V45](../realdata/validate_session.py#L465) | Of 40 checked frames, eight had repeat rows. Only one band in one row had comparable coordinates. No tip was repeated. The check passed at 0 px median error. | Row count and a pooled median can hide missing measurements. |
| [Label finalization](../realdata/labels.py#L14) | With dummy metadata, finalization accepted a change from denied to allowed external AI use. It checked raw file integrity and recreated the wider manifest. | A labeling copy cannot serve as the authority for changed permissions. The direct AI refusal test still holds for unchanged metadata. |

The [two-day wrapper](../realdata/check_gate2.py#L8) checks dates, visit IDs, writer and validator results. A test with an intentionally stubbed validator returned zero for two identical placeholder data files with different visit metadata. This demonstrates the wrapper has no independent duplicate-content check. It does **not** demonstrate that two complete duplicated sessions passed the real validator.

Reproduction on the lab host uses `bash /home/ngocnt/experiments/2026-12-28_physcal-readiness/commands.sh`. The adjacent `review.py` and `results/review.log` record the cases and observed outputs. This diagnostic prints findings. Its exit code measures execution only.

## 2. Work in order

### A. Before counting either recording day

| Owner | Work | Evidence required to move on |
|---|---|---|
| Engineering | Preserve releases, mark ambiguous proximity exits, and keep interrupted captures separate from completed logs. Validate elapsed-time throughput in sustained contact and keep the 20 ms limit. | Tests cover release plus proximity loss, rapid re-entry, disconnect, dropped events and irregular timestamps. A normal 200 Hz trace passes and the 103 Hz trace fails. The exporter refuses incomplete logs. |
| Engineering | Add a standalone 20-cross D3/D9 path. Check the day-one report contents. [V05](../realdata/validate_session.py#L558) currently accepts any nonempty file. | Fit 12 and test 8. Require measured results and sign-off for all nine checks. A blank report stays open. Save repeated measurements and compare after one hour and retaping. |
| Engineering and operator | Verify physical band order in a preflight frame. Bind the calibration to stored dimensions, lens and mode. Keep the original raster. | Test all four quarter-turn orientations. Correctly identify the physical order or reject ambiguity. Reject a mismatched lens profile. Check actual board pose diversity. |
| Engineering | Make V42 and V45 inspect the evidence. Provide private local playback for the two reviewers before any clip is released. | Two distinct nonblank reviewer IDs, at least five valid reviewed items per reviewer, no reported leak, matching movie and item list. Count unique checked frames with usable repeat marks. Include T00 tip comparisons. Missing evidence remains open. |
| Engineering | Keep original acquisition metadata and consent separate from label edits. Bind the reviewed copy to that original. Reject repeated recordings between days by comparing raw video and tablet digests. | Changed consent or acquisition fields, copied takes, stale reviews and a failed or open validation cannot enable AI preparation. Withdrawal always takes precedence. Keep AI preparation off for self sessions. |

Run regression checks after each change. Repeat [the full software suite](../slurm/check_recording_tools.sh) on the final revision. Preserve the original gate limits and record implementation changes before viewing any reading outcome.

### B. Equipment and self sessions

1. **Bench work can start now.** Ngọc checks the final pen, paper, tablet and Linux input combination locally. Start with 60 seconds of ink and signal, circles, light strokes, hover and repeated taps. Keep the logs as diagnostics. Repeat the affected checks with the corrected logger before signing off D1–D9. Do not count a bench run as a study visit.
2. **Open take first.** After A and D1–D9 pass, verify the actual camera mode, the 20/5 lens split and the paper crosses. Exercise T00 and verify V30 against the tablet. Require median ≤0.5 mm, 95th percentile ≤1.0 mm and shape error ≤0.5 mm. These are calibration checks. No character score is collected.
3. **Two different days.** Follow the [Linux guide](../realdata/LINUX.md) for unscored T00 and T01 on each day. Verify boundaries against the scan. Preserve failed takes. Resolve every pending label, second marking and leak review. Two validation exits of zero are required. The second marking may be a self-repeat after at least a week, labeled repeatability. The separate two-viewer leak rule remains.
4. **Decision.** Report actual marking discrepancies, missing marks, middle-tap residuals, pen angles and lift-to-writing sound levels. Treat agreement between annotators separately from true tracking error. If both days have not passed by **31 January 2027**, follow the work order's stop rule unless Ngọc documents a hardware-related schedule change. Any external publication remains a separate decision.

### C. Before inviting a pilot participant

* Obtain the approval or written exemption and consent options specified in the [recording standard](../realdata/DATA_SPEC.md#10-people-and-privacy). Freeze the enrollment roster, split, exclusions, writer disposition table and run counts. Verify the declared stage against the actual split. The [current check](../realdata/validate_session.py#L581) only counts memberships.
* Resolve the mismatch between [pause-based segmentation](../realdata/export_session.py#L134) and the scoring rule for skipped strings. A long pause and a merged pair can cancel in the item count. Require line and scan agreement, define how an actual skip is recorded without invented timestamps, and test paired exclusions.
* Specify how the pilot handles unmarked T03. The current tracker needs three rings. Either validate a suitable separate measurement workflow or formally amend the protocol before enrollment. Include the five-take completion check, valid-string share, true-path reader, geometry and no-input references. [Current scoring](../realdata/score.py#L50) covers the two main contrasts only.
* Reconcile the recording standard's single reading with the work order and scorer's three runs. Preserve three independent runs per eligible input unless amended. Require an explicit, current decision about the named outside service. Keep the full writer roster, count refusals as specified and report how many writers qualify for each question.
* Only then run the eight-person feasibility pilot. Require at least seven complete writers, ≥90% valid scored strings in the qualifying takes, the planned true-path reading checks and the prespecified floor and ceiling checks. Use the pilot to estimate feasibility and variation. Make no superiority claim.

## 3. Scientific decisions to preserve

**Keep Step 1 failed.** The [primary result](../results/REHEARSAL.md) was 4.167 percentage points with a writer-level 95% interval of 3.339 to 4.994. The five-point minimum was missed. On the eight development writers, the four paired seeds gave 3.65 versus 1.91 points. All nine short-budget runs averaged 3.31 points. The [training procedure](../models/rehearsal.py#L94) stretches the learning-rate schedule with the budget. This supports sensitivity to training budget and schedule. It cannot establish convergence or quantify how much of the held-out gain would disappear.

**Keep the two questions separate.** Use the paired change in character error for geometry and the difference in word advantage between clip and true-path conditions. The second contrast alone cannot identify a guessing mechanism. Keep writer-level 97.5% intervals for the two primary questions. Make any amendment before collecting outcomes.

**Do not promise 24 writers.** Specify the smallest useful difference or desired precision for each question. Use 1.35 times its pilot writer SD in the existing planning procedure. At 80% power and 97.5% two-sided confidence, the archived examples require 24 writers for a 10-point effect at SD 15, but 41 for a 5-point effect at SD 10 and 89 at SD 15. These are planning scenarios. The real effects remain unknown. If the requirement exceeds the 40-writer cap, narrow the claim before recruitment. Count consenting writers separately for the second question.

**Defer model work.** No new simulator sweep, hardware accuracy claim, external upload or main-study inference is justified by this review.
