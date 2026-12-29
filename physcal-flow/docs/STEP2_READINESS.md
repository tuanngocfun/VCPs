# Recording readiness and next steps

28 December 2026 · Reviewed revision `53d15a8` · Updated 29 December 2026 after implementing and verifying the Step-2 software and validation repairs

**Decision. Software/validation repairs are now implemented and verified on synthetic and local fixture suites; proceed with equipment checks only. Hold the two formal self sessions until the real-phone check and hardware D1–D9 pass. Keep Gate 2 open, keep inputs local and defer recruitment.** The [software checks](../results/STEP2_TOOLS.md) verify the repaired tools on fixtures. There are still zero real hidden-tip sessions.

**Next decision.** Can the intended phone and Linux setup produce trustworthy measurements? Run the phone check now. Only D1–D9 and two independently validated days can establish recording readiness. The [scientific plan](STUDY_PLAN.md) explains the revised comparisons, uncertainty and enrollment calculation. No physical equipment pass is implied by this revision.

## 1. Software repairs verified on 29 December 2026

The cases below were originally reproduced against `53d15a8` using invented events, drawn bands and temporary metadata, then repaired and turned into regression tests on 29 December 2026. They verify software behavior only. No hardware or real session has been evaluated. No outside service received any data.

| Check | Historical defect at `53d15a8` | 29 December repair status |
|---|---|---|
| [Release handling](../realdata/log_tablet.py) (`Reports.feed`, `capture`) | Pressure went to zero and proximity cleared in one report with no emitted release row. | **Fixed.** Emits a final release row, rejects ambiguous exits, writes `.partial` and publishes atomically. Static-hold `>20 ms` gap abort, same-µs `SYN_REPORT`, and tilt axes remain real-hardware checks. |
| [Sampling rate, V14](../realdata/validate_session.py) (`Take.timing`) | Repeating gaps of 5, 5 and 19 ms during continuous contact passed at 200 reports/s via median gap. | **Fixed.** Checks strictly increasing timestamps and elapsed sustained rate (rejects `103.448 Hz`). |
| [Ring identity](../realdata/track_marks.py) (`verify_order`) | Rotating a 3-band drawing 180° swapped Mark 1 and Mark 3 at confidence 1.0. | **Fixed.** Requires setup-frame `--order-frame`/`--m1` and verifies `.order.json`. Real lighting, glare and finger occlusion remain hardware checks. |
| [Day-one crosses](../realdata/touch_points.py) (`extract`, `day_metrics`) | Rejected standalone 20-hold D3/D9 logs lacking take taps and repeat corners. | **Fixed.** Added `--day-one` and `--baseline` modes, plus [day_one.py](../realdata/day_one.py) enforcing D1–D9 including D9's absolute D3 limits (`median ≤0.5 mm`, `p95 ≤1.0 mm`). |
| [Leak review, V42](../realdata/validate_session.py) (`review_evidence.leak_status`) | Counted characters in a single reviewer string and lacked movie/item hashes. | **Fixed.** Requires structured per-viewer records, ≥2 distinct reviewers, ≥5 valid items each, zero leaks, and matching SHA-256 hashes (also in [make_inputs.py](../realdata/make_inputs.py)). |
| [Repeat labeling, V45](../realdata/validate_session.py) (`review_evidence.repeat_status`) | Pooled median passed with sparse band overlaps and zero tip repeats. | **Fixed.** Requires complete band repeats on ≥20% of checked and checked-writing frames, plus T00 writing tip repeats. |
| [Label finalization](../realdata/labels.py) (`provenance.verify`) | Allowed metadata changes (including denied→allowed AI upload) during finalization. | **Fixed.** Separates original acquisition metadata and consent from label edits via [provenance.py](../realdata/provenance.py); withdrawal takes precedence. |

The [two-day wrapper](../realdata/check_gate2.py) now also compares raw video and tablet digests across both sessions to reject duplicated recordings with altered metadata.

Local diagnostic artifacts from the initial 28 December audit remain under `/home/ngocnt/experiments/2026-12-28_physcal-readiness/`; the 29 December verification suite and logs are summarized in [STEP2_TOOLS.md](../results/STEP2_TOOLS.md).

## 2. Work in order

### A. Before counting either recording day

**Phone check, before buying equipment if possible.** Work locally with a blank printed sheet, the [board and sheet files](../realdata/README.md), an approximate marked pen and your own hand drawing loops. Keep a short original recording with sound. Use the [locked camera mode](../realdata/DATA_SPEC.md#3-the-rig) and run [phone_check.py](../realdata/phone_check.py) to check actual decoded frame times, rotation metadata, audio continuity and 48 kHz sound. Confirm at least 1080p at 120 fps. Fit the lens on 20 distinct board views and check five reserved views at ≤0.5 px RMS. Verify detection of the printed crosses and ≥5 px/mm at page centre. In view A check all three bands by eye during movement behind the 100 mm card. Compare visibility against the 80% target and record swaps separately. Repeat for view B before the pilot. A substitute pen or hand-counted frames can only flag risks. Repeat with the final rig. Do not count this as V40 or a recording day.

**Software verification status (complete on synthetic/fixture suites; physical checks remain open).**

| Owner | Work | Status / remaining physical check |
|---|---|---|
| Engineering and operator | Stylus event codes, pressure/contact transitions, equal timestamps, stationary holds, moving strokes. | Logger accepts `0x140`/`0x143` and publishes atomically. **Still open (hardware):** save a real KP13300D `evtest` trace to verify tool codes and static-hold cadence. |
| Engineering | Native phone file vs exporter: decoded frames, presentation times, sample counts, first audio time. | Exporter and validator share `decoded_timeline()` and `aligned_audio()`. **Still open (hardware):** test a native 120 fps phone file (1-sample audio tolerance and 10-bit HDR remain risks). |
| Engineering | Inspect all four return corners for V20 and V21. | **Done.** Reports all four residuals and max. V20 requires median `≤0.5 mm` and each corner `≤1.0 mm`; V21 requires median `≤0.3 mm` and each corner `≤0.6 mm` (matching the 95% `before` bounds). |
| Engineering | Preserve releases, reject ambiguous exits, keep incomplete logs separate, check elapsed V14 throughput. | **Done** (`log_tablet.py`, `validate_session.py`, `check_capture.py`). |
| Engineering | Standalone 20-cross D3/D9 path and structured D1–D9 report check (`V05`). | **Done** (`touch_points.py --day-one`, `day_one.py`, `validate_session.acquisition_issues`). A blank or incomplete `DAY_ONE.md` returns **`FAIL` (exit 1)** in `validate_session.py`. |
| Engineering and operator | Verify physical band order in a setup frame and bind `lens_profile.json` to stored dimensions/lens/mode. | **Done** (`track_marks.py`, `calibrate_lens.py`, `check_vision.py`). Real-lighting threshold and occlusion checks remain open. |
| Engineering | Evidence-backed V42 and V45 checks with private local full-take playback before clip release. | **Done** (`review_evidence.py`, [REVIEWING.md](../realdata/REVIEWING.md)). |
| Engineering | Separate original metadata/consent from label edits; reject duplicate raw digests across days. | **Done** (`provenance.py`, `labels.py`, `check_gate2.py`). |

### B. Equipment and self sessions

1. **Bench work can start now.** Ngọc checks the final pen, paper, tablet and Linux input combination locally. Start with 60 seconds of ink and signal, circles, light strokes, hover and repeated taps. Keep the logs as diagnostics. Repeat the affected checks with the corrected logger before signing off D1–D9. Do not count a bench run as a study visit.
2. **Open take first.** After A and D1–D9 pass, verify the actual camera mode, the 20/5 lens split and the paper crosses. Exercise T00 and verify V30 against the tablet. Require median ≤0.5 mm, 95th percentile ≤1.0 mm and shape error ≤0.5 mm. These are calibration checks. No character score is collected.
3. **Two different days.** Follow the [Linux guide](../realdata/LINUX.md) for unscored T00 and T01 on each day. Verify boundaries against the scan. Preserve failed takes. Resolve every pending label, second marking and leak review. Two validation exits of zero are required. The second marking may be a self-repeat after at least a week, labeled repeatability. The separate two-viewer leak rule remains.
4. **Decision.** Report actual marking discrepancies, missing marks, middle-tap residuals, pen angles and lift-to-writing sound levels. Treat agreement between annotators separately from true tracking error. If both days have not passed by **31 January 2027**, follow the work order's stop rule unless Ngọc documents a hardware-related schedule change. Any external publication remains a separate decision.

### C. Before inviting a pilot participant

* Obtain the approval or written exemption and consent options specified in the [recording standard](../realdata/DATA_SPEC.md#10-people-and-privacy). Freeze the enrollment roster, split, exclusions, writer disposition table and run counts. `validate_session.py` (`V70`) now verifies the declared stage against the actual split membership.
* Resolve the mismatch between [pause-based segmentation](../realdata/export_session.py) (`bounds`) and the scoring rule for skipped strings. `check_line()` now guards against split+merge cancellations on unscaled sheets, but pause-only segmentation and bar-scaled print coordinates still need reconciliation before enrollment.
* Specify how the pilot handles unmarked T03. The current tracker needs three rings and [make_inputs.py](../realdata/make_inputs.py) blocks unmarked takes. Either validate a separate measurement workflow or formally amend the protocol before enrollment. Include the five-take completion check, valid-string share, true-path reader, geometry and no-input references. [Current scoring](../realdata/score.py) covers the two main contrasts only.
* Verify that the three isolated runs per eligible input in the revised recording standard agree with the work order and scorer (and pin `--network-runs` explicitly rather than relying on the CLI default of `1`). Require an explicit, current decision about the named outside service. Keep the full writer roster, count refusals as specified and report how many writers qualify for each question.
* Only then run the eight-person feasibility pilot. Apply [all three Gate 3 checks](STUDY_PLAN.md#pilot-decision). Use the pilot to estimate feasibility and variation. Make no superiority claim.

## 3. Scientific decisions to preserve

**Keep Step 1 failed.** The [primary result](../results/REHEARSAL.md) was 4.167 percentage points with a writer-level 95% interval of 3.339 to 4.994. The five-point minimum was missed. On the eight development writers, the four paired seeds gave 3.65 versus 1.91 points. All nine short-budget runs averaged 3.31 points. The [training procedure](../models/rehearsal.py) stretches the learning-rate schedule with the budget. This supports sensitivity to training budget and schedule. It cannot establish convergence or quantify how much of the held-out gain would disappear.

**Keep the two questions separate.** Use the paired change in character error for geometry and the difference in word advantage between clip and true-path conditions. The second contrast alone cannot identify a guessing mechanism. Keep writer-level 97.5% intervals for the two primary questions. Make any amendment before collecting outcomes.

**Do not promise 24 writers.** Set a useful difference for each question before the pilot. At 80% power and 97.5% two-sided confidence, a 10-point effect requires 24 writers if the **planning** SD is 15. A **pilot** SD of 15 gives a planning SD of 20.25 and requires 42 writers. Follow the [sample-size decision](STUDY_PLAN.md#how-many-writers) separately for each question.

**Defer model work.** No new simulator sweep, hardware accuracy claim, external upload or main-study inference is justified by this review.
