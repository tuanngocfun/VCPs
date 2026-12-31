# Statistical review of the PhysCal-Flow pilot

**Recommendation at commit `3af0127` — pause the RL claim.** The pilot establishes that the training pipeline runs and that some synthetic tasks carry signal. The strongest evidence for Track A is the contact deficit of multimodal inference relative to video alone. For Track B the headline face scores average over very different regimes. The existing outputs cannot establish posterior calibration, identify the cause of either deficit or show an advantage of RL at matched cost.

All calculations here use the checked-in [Track A](../results/exp1_track_a.json) and [Track B](../results/exp2_track_b.json) pilot summaries. New benchmarks should be reported separately.

## Decision rules and code review

1. **Blocking — the published G2 retention conflicts with the written protocol.** [The decision matrix](05_plan_overview.md#L19-L20) (lines 19–20) stops RL at a failed G1 and requires both lower tip RMSE and higher contact F1 than B2 and B3, at matched cost with no energy score or TARP regression. Both B5 variants trail B2 on contact F1 (0.745 and 0.765 versus 0.776). B5 untempered took 90.79 seconds per seed for post-training versus 20.34 for B2 and 26.64 for B3. [The evaluator](../eval/gate_check.py#L150-L164) takes the lower of two B5 test RMSEs and checks only a 0.15 mm margin against B2 and B3. It computes a minimum including B0, then leaves it out of the test. Even B5's best mean RMSE trails video alone. **The written G2 is unmet.** Record G2 as blocked after G1 fails and keep the observed comparisons descriptive. Choose beta on validation data and run a cost curve before making a new decision.

2. **Major — G0, G1 and G3 also test narrower conditions than their names suggest.** [G0/G1](../eval/gate_check.py#L116-L148) compare one shuffled run to a multi-seed mean, use only Track B's prior TARP and classifier accuracy for NC2, check contact F1 only against video and allow B0 to be up to 0.5 mm worse than the black box. The report template [prints a constant 0% flip rate](../eval/gate_check.py#L242) even if the measured rate changes. [G3](../eval/gate_check.py#L166-L187) combines two pairs of alternatives involving Brier, NLL and entropy. It can pass without a deterioration on the second solver, and the loaded B4 never enters that decision. Preserve the current negative G3 result. Write tests for every required comparator, metric, solver, missing observation and threshold boundary, and save the exact rules alongside each run.

3. **Major — the implemented objective cannot identify a Gibbs likelihood exponent.** The [variational identity](01_domain_logics_and_math.md#L60-L70) (lines 60–70) concerns an unrestricted endpoint distribution with a fixed reward and endpoint KL. [The training loop](../models/posttrain_harness.py#L149-L191) uses standardized group advantages, clipped per-step ratios, and summed Gaussian transition penalties. [The verifier](../models/v_phys.py#L195-L215) clips a weighted surrogate discrepancy. Even positive rescaling of unclipped rewards cancels in group normalization above the standard-deviation floor, while it would change the endpoint tilt. The nominal beta thus does not imply a 1,001-fold likelihood exponent in these runs. Report sensitivity to this particular penalty. Verify any sharpening separately with conditional coverage and dispersion at fixed observations.

4. **Major — the baseline names hide differences in training and inference.** [The plan](06_plan_detailed.md#L45-L61) (lines 45–61) specifies equal wall-clock budgets, 12 candidates on A, a differentiable Heun unroll and an energy-plus-Brier B4 loss. [The config](../configs/phase0_10g.yaml#L38-L77) uses 10 candidates on A. [B3 and B4](../models/posttrain_harness.py#L79-L123) use midpoint integration and B4 minimizes normalized energy plus a flow-matching anchor, with no face Brier term. [The B runner](../models/run_exp2_track_b.py#L229-L231) caps B5 at 55 rollout batches while B4 runs 140. [Evaluation](../models/run_exp2_track_b.py#L135-L187) computes continuous energy on the decoded raw state, mixing units. Include train-standardized energy and per-variable errors. Heun parity applies to the flow methods. The point baselines make a single forward pass. Report inference latency including the downstream simulator and distinguish incremental costs from full training costs.

## What the saved uncertainty supports

[Track A aggregation](../models/run_exp1_track_a.py#L436-L475) and [Track B aggregation](../models/run_exp2_track_b.py#L349-L384) discard the per-seed and per-case rows. The [promised paired item bootstrap](06_plan_detailed.md#L74) is absent. The three or five seeds share one fixed test set. A uses the first 200 clips per SNR, 600 total ([selection](../models/run_exp1_track_a.py#L223-L237)). Repeating a training seed does not create another set of independent test cases.

The mean of paired differences equals the difference of the means for matched seed sets. The exact paired interval needs the missing covariance. If the published marginal 95% Student-t half-widths are `h1` and `h2`, the corresponding paired half-width is `sqrt(h1² + h2² − 2 r h1 h2)`. Over unknown seed correlation `r` in [−1, 1], its bounds are `abs(h1 − h2)` and `h1 + h2`. The last column gives **bounds on the half-width alone**. Values inherit rounding and the pilot's small-sample assumptions. No multiplicity or case-sampling correction is possible here.

| Dataset and metric | First model minus second | Mean difference | Possible 95% half-width |
| --- | --- | ---: | ---: |
| A tip RMSE, mm | B5 untempered − B0 | −0.27994 | 0.01995 to 1.49947 |
| A tip RMSE, mm | B5 untempered − B2 | −0.31895 | 0.16087 to 1.64039 |
| A tip RMSE, mm | B5 untempered − Video | +0.22554 | 1.76363 to 3.24315 |
| A contact F1 | B5 untempered − Video | −0.19059 | 0.09096 to 0.13392 |
| A contact F1 | B0 − Video | −0.16977 | 0.08466 to 0.12762 |
| S2 Brier | B5 untempered − B0 | +0.00291 | 0.00290 to 0.01454 |
| S3 Brier | B5 untempered − B0 | −0.00618 | 0.00090 to 0.01190 |
| S2 face NLL, nats | PointMLP − B0 | −0.11532 | 0.03146 to 0.10464 |
| S3 face NLL, nats | PointMLP − B0 | +0.07063 | 0.01232 to 0.01994 |
| S3 state energy | B4 − B0 | +0.07151 | 0.00661 to 0.04409 |

The contact deficit against video and the reversal in PointMLP versus B0 face NLL survive even the largest possible seed half-width. By contrast, overlapping marginal CIs alone cannot settle the B5 versus B2 RMSE comparison. The claim that B4 completely eliminated degradation in the [pilot narrative](../results/PHASE0_REPORT.md#L71-L74) is inconsistent with its higher mean state energy on S2 (+0.05495) and S3 (+0.07151). Neither equivalence to B0 nor calibration follows from failing to detect a difference.

## Calibration checks

**A uniform histogram explains the reported entropy level.** Each flow prediction uses [32 samples](../configs/phase0_10g.yaml#L76-L77) and [0.001 uniform mixing](../models/v_phys.py#L217-L230). Under independent uniform face draws, each face count has marginal law `K ~ Binomial(M, 1/6)` and reported probability `q = 0.999 K/M + 0.001/6`. By symmetry the expected plug-in entropy is `−6 E[q log₂ q]`, the Brier score against an independent face is `1 − 2/6 + 6 E[q²]`, and expected NLL is `−E[ln q]`. Direct finite sums give the following references.

| Uniform predictor | Entropy in bits | Brier | NLL in nats |
| --- | ---: | ---: | ---: |
| Exact probabilities | 2.58496 | 0.83333 | 1.79176 |
| 32 independent draws | 2.46723 | 0.85932 | 1.89824 |
| 128 independent draws | 2.55657 | 0.83983 | 1.81205 |
| 512 independent draws | 2.57792 | 0.83496 | 1.79668 |

S2's high-regime B0 entropy (2.46705), Brier (0.86140) and NLL (1.90004) are close to the 32-draw null. In both the transition and high regimes, **every pilot method has worse mean Brier and NLL than exact uniform on each solver**. The overall improvement is driven by the low regime. These observations cannot distinguish physical mixing from an uninformative forecast sampled with a small budget. Keep exact uniform as a decision baseline and add a sampled uniform control to isolate numerical error. Repeat the evaluation over common random draws, larger sample counts and fixed smoothing settings.

**The pilot compares measured TARP to constants.** [Lemos et al.](https://proceedings.mlr.press/v202/lemos23a/lemos23a.pdf#page=9) describe the need for observation-dependent reference points in the prior-only case. [BlackBox](../models/run_exp1_track_a.py#L184-L194) and [PointMLP](../models/run_exp2_track_b.py#L182-L188) assign 0.500 by hand. Use “unavailable” for deterministic state predictors and add a probabilistic regression baseline. [The coverage routine](../eval/metrics.py#L53-L67) estimates scales from test truth and compares discrete ranks divided by M to a continuous uniform reference. With continuous exchangeable distances and fixed independent scaling, even ideal ranks satisfy `P(rank/M ≤ a) = (floor(M a) + 1)/(M + 1)`. The resulting mean absolute grid discrepancy at the population level is 0.01933 for 16 draws and 0.01053 for 32, before sampling noise. Use train-fitted scales, randomized ranks with tie handling or the discrete null, and show calibration by regime. For example, S2 B0's 0.023 overall TARP error coexists with 0.170 in the low regime.

**The classifier is a global diagnostic.** [The classifier routine](../eval/metrics.py#L123-L158) pools true and generated pairs, fits the scaler on all rows, then randomly splits rows so the same observation can appear in training and evaluation. It returns one accuracy without a local statistic or null distribution. Group both rows of a case together, fit preprocessing within folds, and calibrate the statistic by swapping labels within pairs and rerunning the full procedure. Near-chance accuracy by itself cannot certify calibration.

**NC2 is a test-marginal oracle.** [A](../models/run_exp1_track_a.py#L411-L429) and [B](../models/run_exp2_track_b.py#L327-L347) sample from the very test truths they score, despite the [training-marginal specification](06_plan_detailed.md#L71). This is confined to that diagnostic. Label it separately, add a genuine train-only prior and repeat controls for each seed with the matched unmodified predictor. The first seeds are 101 and 11, despite the report's “seed 0” label.

## Minimum evidence for a follow-up decision

- Lock a primary endpoint and practical margin per task, one comparator and the validation selection rule. Reserve newly generated, independently seeded test cases after using the pilot sets to guide design. Use common release states across solvers when estimating solver effects.
- Save case IDs, training and sampling seeds, predictions, targets, subgroup labels and compute logs. Resample entire paired trajectories or releases within strata, preserving all repeated measures of each case. Resample training seeds separately and jointly with cases, recomputing nonlinear metrics from the resampled cases. Treat additional comparisons as exploratory or adjust for multiplicity.
- Match data access and sweep several equal time budgets. Include a continued supervised baseline and an uncertainty-bearing non-flow baseline. Compare matched frozen and unfrozen encoders before attributing a deficit to freezing. Require evidence on independent physical observations before extrapolating from synthetic tasks.
