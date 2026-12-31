# Track A review of PhysInk v0

**Recommendation at commit `3af0127` — major revision.** The pilot shows that projected pen keypoints carry information about synthetic tip motion. The evidence for an acoustic benefit, accurate contact detection, or a reason to add RL is insufficient. This review uses the archived [measurements](../results/exp1_track_a.json) and [report](../results/PHASE0_REPORT.md#L14-L31). The inputs are precomputed keypoints and four acoustic descriptors per frame. Real recordings and tracking failures remain untested.

| Phase 0 method | Tip RMSE, mm ↓ | Contact F1 ↑ | XY energy score ↓ | Mean stage time, s |
| --- | ---: | ---: | ---: | ---: |
| B1 video only | 7.470 | 0.935 | 42.58 | 36.24 |
| B0 multimodal | 7.975 | 0.766 | 47.40 | 38.66 |
| B2 rejection sampling | 8.014 | 0.776 | 46.78 | 20.34 extra |
| B3 differentiable physics | 8.357 | 0.701 | 53.25 | 26.64 extra |
| B5 untempered GRPO | 7.695 | 0.745 | 46.54 | 90.79 extra |

B5 improves mean RMSE by 0.280 mm over its B0 initialization while losing 0.021 contact F1. Video alone leads B5 on all three reported measures. These are descriptive averages across three training seeds on the same 600 clips.

## Blocking concerns

1. **The slant probe uses ground truth.** In [probe_slant_a.py, lines 69–109](../physics/probe_slant_a.py#L69-L109), the static arm uses true azimuth. The dual arm uses true dynamic slant to place the cap, assumes contact and never consumes audio. The lift arm even uses the true 3.5 mm height to place the cap. The reported 41.549 versus 1.424 mm at 5° measures sensitivity to assumptions supplied by the simulator. Reclassify G0 as an oracle geometry check. For a sensor comparison, infer pose from keypoints and compare predicted contact with and without audio on the same clips.

2. **Timing alone predicts most contact frames.** The [generator](../physics/stroke_generator.py#L99-L164) allocates 4–6 frames at each end and a 6–9 frame lift for three of nine equally likely test glyphs. A fixed rule declares contact on frames 5 through 58 inclusive, counting from zero. Across many generated clips it predicts 54 positives per clip against 51.5 expected actual contacts, with 51.5 − 2/3 expected true positives. Its **analytical** pooled F1 approaches 0.964. Report a training-only time prior, lift F1, balanced accuracy and onset timing error. For posterior draws, estimate contact probability per frame by averaging the contact indicator. [Thresholding mean force and mean height](../eval/metrics.py#L173-L185) can misclassify a mixture of lifted and writing states.

3. **The comparison confounds model capacity, supervision and objective.** [B1-BlackBox](../models/fmpe_backbone.py#L256-L361) has 203,091 parameters by layer count and a shallow convolutional head. B0 has 2,067,510 parameters, a temporal U-Net and extra state targets. The 15.523 versus 7.975 mm gap cannot identify a physical representation effect. Compare equal-backbone supervised prediction with and without auxiliary state labels, and include standardized ridge regression. [Only the flows use the Heun sampler](../models/run_exp1_track_a.py#L136-L175).

4. **G2 selects a test winner.** [The gate](../eval/gate_check.py#L150-L164) takes the better of two GRPO settings on test RMSE and checks only B2 and B3. It omits B0 from the decision despite computing the minimum including B0. B5 also costs 4.46 times B2 per post-training stage despite the [equal-budget plan](06_plan_detailed.md#L45-L53). Select settings on validation, lock the comparator and compare both equal time and equal reward evaluations. Treat the 0.15 mm margin as a proposed engineering threshold until linked to a task tolerance.

## Further review comments

- **Scope and uncertainty.** The [runner](../models/run_exp1_track_a.py#L213-L237) takes the first 200 clips per SNR from the [configured 500](../configs/phase0_10g.yaml#L17-L27). [Seed summaries](../models/run_exp1_track_a.py#L436-L471) discard paired scores. Retain per-seed, per-clip errors and report paired differences with separate training-seed and clip uncertainty. Resample entire trajectories together across noise levels. Report glyph-specific errors because the generator supports only nine held-out shapes.
- **Mechanism.** [The SNR loop](../physics/sim_test_oom_a.py#L139-L188) changes trajectories, cameras, pen lengths and room acoustics between strata. Even video-only RMSE varies from 7.246 to 7.844 mm. Matching trajectories across SNR isolates noise-level effects. Identifying the roles of grain, room response or encoder freezing requires separate interventions.
- **Physical visibility.** [The rim calculation](../physics/sim_train_a.py#L57-L66) clamps distance to at most pen length minus 5 mm. With an allowed 130 mm pen at 36° in contact, the cap is 76.4 mm high and the fabricated rim 73.5 mm high. Both fall below the 85 mm barrier. [Both keypoints are always emitted](../physics/sim_test_oom_a.py#L161-L183). Count affected clips and test visibility masks before interpreting robustness.
- **Calibration controls.** [NC2](../models/run_exp1_track_a.py#L411-L433) resamples held-out targets, including potential self-draws. Label this as an oracle marginal diagnostic and add a training-only prior. [BlackBox TARP](../models/run_exp1_track_a.py#L184-L194) is hard-coded to 0.5 and should be marked unavailable. The [classifier diagnostic](../eval/metrics.py#L124-L158) pools observations, standardizes before splitting and can separate a clip’s true and sampled rows into different folds. Group folds by clip and fit scalers inside each fold. A pooled accuracy near chance cannot establish local calibration.
