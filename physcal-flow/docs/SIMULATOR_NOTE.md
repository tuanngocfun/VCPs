# PhysCal-Flow simulator review

**Decision.** Close the model search. Keep calibrated geometry, a small video predictor and a separate lift detector for one end-to-end rehearsal. The project has **zero real hidden-tip clips**. None of the four rounds establishes a character error rate for that task.

## 1. What survived the audit

The pilot tested whether a physics model could recover the pen trajectory and whether reinforcement learning improved it enough to justify further training. Follow-up rounds tested the effects of changing the simulated observations, losing keypoints and shifting audio. The historical position comparisons below have **no measured character error rate (CER)**. Lower root mean square error (RMSE) means closer positions. Higher lift F1 means better detection of time off the page.

| Evidence | Result | What it supports |
|---|---|---|
| [Pilot](../results/PHASE0_REPORT.md), quoted | Tip RMSE in mm, CER unmeasured. Video 7.47, physics 7.98, black box 15.52. | Video won. The apparent halving of error depends on picking the weakest comparator. |
| [Replication](../results/REVIEW.md), 500 additional clips | Tip RMSE in mm, CER unmeasured. Video temporal convolution 5.36, GRPO 7.63, video flow with comparable training views about 6.2. | The 29.7% reduction changes model and training views together. Matching views shrinks the advantage to about 0.85 mm (CER unmeasured). The protocol changed after fitting began. |
| [Sensor loss](../results/ROBUSTNESS.md), 900 confirmation trajectories | Lift F1 rose from .765 to .959 with sound. A per-clip loudness split reached .963–.973 without training. | Simulated scratching switches on with true contact. This tests timing and exposes an easy shortcut. |
| [Synchronization](../results/SYNC.md), fixed session offset | Lift F1 was .647 with delayed sound, .769 with video alone and .870 after startup calibration. | Calibration gained about .10 over video alone. Applying it to streams already aligned degraded detection. Preserve timestamps. |
| [Shared versus separate predictors](../results/SYNC.md) | Tip RMSE in mm, CER unmeasured. Shared 5.644, separate 5.537, required gain 0.15. | The difference fell short. Resampling letter shapes gave an interval that included zero. Separate outputs still make it possible to audit contact independently. |

**Both written pilot gates failed.** The [plan](05_plan_overview.md) required stopping reinforcement learning at G1. At G2, GRPO lost to rejection sampling on contact F1 (.745 versus .776). The [gate code](../eval/gate_check.py) omitted that comparison. Withdraw the 1.42 mm audio result (CER unmeasured). The [probe](../physics/probe_slant_a.py) took the true pen angle and used no audio. The pilot report also omitted timed-out job 4407.

The parallel dice study illustrates the value of a simple control. At 32 draws the release lookup beat the flow on Brier score on both simulators. Correcting the initial spin coordinates changed 916 of 1,500 simulated faces. That measures sensitivity to the implementation. No physical dice were observed.

## 2. Why the next endpoint is reading

The independent review evaluated nine possible letter shapes with true pen lifts supplied. Its 900 simulated clips show how a ranking can reverse when we score what a reader gets wrong. The percentages below are **single-letter classification errors** calculated from rounded accuracies. Sequence CER remains unmeasured.

| Method | Original size, 22 mm, letter error | Realistic size, 5.6 mm, letter error | Realistic size, tip RMSE in mm |
|---|---:|---:|---:|
| Page centre | 89% | 89% | 2.7 |
| Video network | 9% | 46% | — |
| Same network with solved pen pose | 6% | 26% | — |
| Measured pen geometry alone | 6% | 21% | 4.2 |

A constant guess stays near the centre of small letters while losing their shape. Geometry preserves much of the motion but occasionally chooses a mirrored pose. Those large errors dominate RMSE. The dashes indicate values omitted from the review table. These results motivate a geometry-only control and a reader scored on full strings.

**Recorded controls have narrower scope.** [OnHW](../results/ROBUSTNESS.md) contains one writer with a visible tip. Its .2210 to .1881 comparison gave joint kernel regression 45 tuning choices and the neural method fixed settings. The camera-only kernel scored .2073, so adding pen channels reduced normalized error by .0192 within the kernel family. The validation set had already informed the analysis. On [Pendigits](../results/SYNC.md), filling two missing tablet samples gave .002446 normalized error against .008118 for a line and .002767 for a natural cubic spline. That is about 12% over the spline across 14 test writers. Neither task measures reading with a hidden tip.

**Limits.** The original simulator reuses nine test shapes and slows too little through corners. Its known horizontal blocking plane provides a geometric constraint that a real screen may lose. The proposed three marks have only synthetic evidence. Pen angles sampled from children writing on a tablet may differ from adults writing on paper. Real rubbing noise, occlusion, camera distortion and synchronization errors remain untested.

**Decision rule for the rehearsal.** Freeze the protocol before opening unseen writers. Check a true-path reader first. Compare matched predictors with and without a geometric estimate, using the same detected lifts. Average repeated runs within each writer before estimating uncertainty. The rehearsal can validate the evaluation pipeline. Only synchronized recordings with measured tip truth can establish real performance.

**Provenance.** Run `bash slurm/check_claims.sh` from the project with the archived experiment files available. Round 1 is quoted. Rounds 2–4 use saved evidence. The independent review of 27 December 2026 supplied the size experiment and the additional controls. The loudness and matched-view analyses were chosen after inspecting earlier scores.
