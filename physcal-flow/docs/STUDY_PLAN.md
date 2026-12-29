# PhysCal-Flow study decisions

29 December 2026 · Revision after the Neon council review · Planning document, pending pilot protocol freeze

**Continue with measurement checks only.** The [simulation](../results/REHEARSAL.md) missed Gate 1. There are zero real hidden-tip sessions. The next evidence comes from the [phone check, Linux tests and two self sessions](STEP2_READINESS.md). Neither the simulated accuracy nor a successful phone check establishes performance on real handwriting.

## What changes after review

| Council proposal | Decision and reason |
|---|---|
| Test the phone before buying hardware | Adopt. Check the native file, lens, printed crosses, hand occlusion and physical order of the bands. All tablet or pen substitutions must pass the same [D1–D9](../realdata/DAY_ONE.md). A camera-only study would need a new reference measurement and protocol. |
| Extend the deadline and relax timing checks | Keep 31 January 2027 for both validated days unless a hardware delay is documented in advance. Plan backwards for the second labeling pass. Test suspected clock rounding on actual files before changing code. An unresolved measurement failure stays open. |
| Make word advantage the lead question based on expected power | Retain the two original questions. No real effect or variance is known. Choose meaningful targets in advance. Size the main study separately for each eligible population. |
| Add a shielding experiment | Defer. [Views A and B](../realdata/DATA_SPEC.md#3-the-rig) change angle, direction, orientation and card height together. T04 also changes the item mix. T03 is always last. These comparisons cannot isolate a causal effect of shield height or pen marks. Keep them descriptive. |
| Promise a public benchmark | Defer. Record separate choices for research, outside processing, path release and video release. A code license gives no permission to release recordings. Document eligibility, withdrawals, exclusions and missing data before any release decision. |

## What the archived evidence supports

I checked the [score digest](../results/rehearsal/evidence.json) and recomputed the [frozen decision](../results/rehearsal/gate.json) on 20 evaluation writers, 50 simulated strings each and three paired runs. Character error rate (CER) fell from 17.11% to 12.94%. The true-path reader scored 10.21%. The average gain was **4.167 percentage points** (pp), below the required 5 pp. All 20 writer averages favored P1.

* **Fixed trained systems.** Averaging over the three paired runs within writer gives a standard error of 0.396 pp and the original 95% interval of 3.339–4.994 pp. Retain this interval for Gate 1.
* **Variation across training runs.** Paired gains were 3.13, 3.92 and 5.45 pp. A balanced two-way random-effects calculation gives an exploratory standard error of 0.704 pp. For the run-by-writer gain matrix, subtract the row and column means and add back the grand mean. Divide the residual sum of squares by 38. The resulting residual variance is subtracted from each factor mean square before dividing by the other factor's count. Estimated SDs are 1.008 pp for runs, 0.801 for writers and 2.732 for the residual. Combine variances as run variance / 3 + writer variance / 20 + residual variance / 60. Only three runs inform the run component. Tracker and reader changed together. This check cannot attribute the variation to either component or establish a precise interval for future training runs.
* **Budget sensitivity.** On eight development writers with four paired seeds, [1,600 versus 8,000 updates](../results/rehearsal/training_length.json) gave 3.65 versus 1.91 pp. The [schedule](../models/rehearsal.py) changed with the budget. Neither convergence nor the direction of a further change follows from two budgets. Do not extrapolate to test writers.
* **Scope of generalization.** [Generation](../realdata/generate.py) partitions UJI stroke writers but draws tilt sequences from a common DiaGraMo pool. It supplies exact calibration and generates sound using true contact. The split tests new stroke writers under those assumptions. It provides no independent test of new tilt sources, real lift errors or calibration drift. A shared pose pool alone does not demonstrate transcript leakage.

## Before the pilot

Complete the [readiness checklist](STEP2_READINESS.md) and obtain approval or written exemption before enrolling anyone. Freeze the pilot protocol and scorer tests before seeing pilot results. Retain the original comparison for continuity. Make the following additions explicit in the pilot protocol if they are used.

1. **Keep P0 and P1 matched.** Both receive the same automatic band tracks and lift estimates. Only P1 receives the calibrated XY estimate. Match training examples, architecture, seeds, reader training, update schedules and selection budgets, and freeze an explicit LR convergence criterion/budget ladder before Stage 3 pilot lock. Separate absolute page error from centered shape error. A squared-error decomposition cannot say what fraction of the [weighted absolute and displacement loss](../models/rehearsal.py) was wasted. Test a centered objective in both arms as a secondary comparison only.
2. **Strengthen the controls.** Report true path, no input, direct geometry and a smoothed geometry reference. Specify filter width, timing assumptions and equal reader conditions before evaluation. Any settings must come from development data. A smoothing result with a shared reader cannot be subtracted from an own-reader result. Retain the original raw reference. Do not tune against the archived test set.
3. **Distinguish fixed-system performance from training variability.** Freeze checkpoints and pin run counts (including `--network-runs`) in advance before Stage 3 pilot lock. Show all paired gains, the writer average and between-run variation. Averaging per-run errors estimates a different quantity from combining predictions in an ensemble. Five runs would still give limited evidence about retraining variability.
4. **Check transfer assumptions.** On the unscored self days measure timing residuals, missing marks, repeat-label disagreement and sound contrast. Check lift detection against tablet contact separately from reading accuracy. Keep manual corrections and tablet truth out of scored predictors. No training on real sessions. Any future simulation revision must log pose-source identities by split and distinguish held-out sources from shared ones.

## Pilot decision

Keep the work order's three Gate 3 checks. Implement and test them separately from [the two-question scorer](../realdata/score.py) before enrolling anyone. Record numerators, denominators and reasons for missing outcomes. A required result without eligible observations stays open.

| Check | Required evidence |
|---|---|
| Completion | At least 7 of 8 writers have all five takes validated with exit code 0. At least 90% of scored strings in the qualifying takes are valid. Report counts by writer and take. |
| True-path readability | On T01 and T02 words, true-path CER is ≤10% for the AI reader and ≤20% for the Step 1 reader. |
| Range of errors | On T01 and T02 shuffled and digit strings the lower of the P0 and P1 CERs is below 90% and the higher is above 10%. For AI clips, word CER is below 90% and shuffled CER is above 10%. |

If completion or readability fails, pause enrollment and repair the capture process or reader. If only the range check fails, the work order permits one documented change to string length or view. Update the specification, checks and approvals as applicable and retry that check with two new writers. Stop if it fails again. Keep results from different task versions separate.

## What the main study would estimate

Use [T01 and T02 and the recorded scoring rules](../realdata/DATA_SPEC.md#9-study-design). Compute outcomes per writer and give writers equal weight. Report both estimates with two-sided 97.5% paired t intervals. Keep the two-question allocation fixed. Report each question separately. The power calculations below are marginal for each question.

* **Q1, calibration.** P0 CER minus P1 CER on the same valid shuffled and digit strings. Positive values favor calibration. Show both component rates and counts. The effect includes access to measured calibration.
* **Q2, extra word advantage.** For each input type subtract word CER from shuffled CER on intact twins. Subtract the true-path gap from the clip gap. Publish all four rates. A positive difference is consistent with several explanations, including motor fluency and presentation differences. It cannot identify the AI's reasoning. Use one fixed reader version and three isolated runs per eligible input. Distinguish lack of consent from a missing prediction on an eligible input.

## How many writers

Choose the smallest useful effect for each question **before** the pilot. Treat the eight-person pilot as a feasibility and variance study. Do not pick the target from the observed gain. Compute required evaluable writers using a two-sided paired t test at alpha 0.025 and 80% power. For each candidate n, use a noncentral t distribution with n−1 degrees of freedom and noncentrality √n × target / planning SD. Sum both tails beyond the central t critical values at 0.0125 and 0.9875.

| Illustrative target (pp) | Final planning SD (pp) | Power at 24 | Evaluable writers for 80% |
|---:|---:|---:|---:|
| 2 | 4 | 53.0% | 41 |
| 2 | 5 | 34.9% | 62 |
| 5 | 10 | 53.0% | 41 |
| 5 | 15 | 24.3% | 89 |
| 10 | 15 | 80.1% | 24 |
| 10 | 20.25 | 51.8% | 42 |

**Apply the allowance once.** The standard sets planning SD to 1.35 times the observed pilot SD. If the pilot SD is 15 pp, the last row applies for a 10 pp target. The multiplier approximates an 80% one-sided upper bound under normality with eight independent writers. With seven it would be about 1.40. Retain the specified 1.35 and show a sensitivity calculation using each endpoint's actual eligible count. If fewer than two eligible writers contribute, the SD cannot be estimated. Zero estimated spread also needs investigation before sizing.

**Decision before main enrollment.** Use the [pilot criteria](STEP2_READINESS.md#c-before-inviting-a-pilot-participant) and record all eight dispositions. Size each question separately with a minimum of 12 evaluable writers. Estimate invitations separately from required completions using observed eligibility, consent and retention. If a requirement exceeds 40, narrow that claim in writing before recruiting, for example to estimation with a declared precision limit, or stop that question. Preserve both outcomes and document any amendment. Do not change alpha based on the pilot's observed advantage.

Freeze the eligibility rules, planned sample, protocol, software, reader versions and analysis before opening any main recordings. Use new writers only. Report the results regardless of sign.
