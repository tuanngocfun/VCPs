# Track B peer review · DiceChaos v0

**Recommendation — major revision.** Keep G3 as unconfirmed. The pilot supports useful six-face forecasts for gentle drops. At higher releases, a predictor that assigns probability 1/6 to each face beats **every** published model on both mean Brier score and mean negative log likelihood (NLL) on each solver. The pilot cannot establish that GRPO improves calibration or that dynamics erase overconfidence.

This review concerns commit `3af0127`. Source line numbers below refer to that snapshot. All comparisons are on synthetic data.

## Where prediction works

Five-seed means from [the original score file](../results/exp2_track_b.json), under each model's `by_regime` key. The table uses the actual sampling strata, with 500 releases per stratum and solver. Lower Brier and NLL are better.

| Test solver | Model | Top-1 low / mid / high (%) | Brier low / mid / high | NLL low / mid / high (nats) |
|---|---|---|---|---|
| S2 MuJoCo | PointMLP | 80.96 / 16.48 / 15.92 | .342 / .910 / .852 | .793 / 2.028 / 1.860 |
| S2 MuJoCo | FMPE | 79.64 / 16.32 / 16.28 | .349 / .871 / .861 | 1.142 / 1.984 / 1.900 |
| S3 event | PointMLP | 76.32 / 16.48 / 15.80 | .459 / .843 / .841 | .966 / 1.821 / 1.813 |
| S3 event | FMPE | 85.04 / 17.08 / 17.36 | .266 / .861 / .857 | .567 / 1.917 / 1.905 |
| Either | Uniform | 16.67 expected with random ties | .833 in all strata | 1.792 in all strata |

The low-release group starts near a face-up orientation with small spin. The observed release already contains a noisy orientation and height. Check how much is gained over simply retaining the upper face there and using a train-fitted probability distribution elsewhere. The overall 37–40% accuracy of the flow methods weights this easy group as one third of all rolls. It depends on that mixture.

## Priority 1 · Correct the physical comparison

1. **Spin is expressed in different frames.** S1 and S3 left-multiply rotation increments and use world-space angular velocity ([S1 lines 28–47, 105–108](../physics/solver_surrogate_b.py#L28), [S3 lines 45–65, 111–113](../physics/solver_event_fp64_b.py#L45)). [S2 lines 56–65](../physics/solver_mujoco_fp64_b.py#L56) copy those components into a [MuJoCo free joint's body-local angular velocity](https://mujoco.readthedocs.io/en/latest/overview.html#floating-objects). For body-to-world rotation `R0`, S2 needs `R0.T @ omega_world`. As a result, nominally paired states can begin with different physical spins. Isotropic spin sampling can mask the error in aggregate distributions.
2. **Regime labels describe the release.** [The sampler, lines 61–90](../physics/probe_lyapunov_b.py#L61), assigns groups before simulating any impact. [The probe, lines 9–43](../results/probe_lyapunov_curve.json#L9), found 3.79, 6.55 and 8.26 mean S2 events in the groups labeled 1–2, 3–4 and 5+. S2 counts velocity jumps with an 18 ms separation, S3 counts impulses 25 ms apart ([S2 lines 79–89](../physics/solver_mujoco_fp64_b.py#L79), [S3 lines 136–143](../physics/solver_event_fp64_b.py#L136)). Use low, mid and high release throughout. Treat recorded counts as solver-specific diagnostics.
3. **G0 measures an endpoint contrast.** S2–S3 agreement is 73.81%, 11.90%, then 14.29%. S1–S2 begins at 59.52%. [Probe lines 104–123 and 178–200](../physics/probe_lyapunov_b.py#L104) compare the extremes and repeat S2 only on the first 24 low releases. S3 runs once. The 2,394 nominal simulations share 126 initial states. An endpoint face-flip curve does not estimate a Lyapunov exponent. Also compare settled states under a common stopping rule. S1 runs 900 ms for labels, 750 ms for forecasts, S2 up to 950 ms and S3 up to 900 ms ([S1 defaults](../physics/solver_surrogate_b.py#L51), [forecast code](../models/v_phys.py#L218), [S2](../physics/solver_mujoco_fp64_b.py#L43), [S3](../physics/solver_event_fp64_b.py#L36)).

### Paired holdout

The v0 S2 and S3 sets use different random draws ([builder lines 181–208](../physics/build_datasets_v0.py#L181)). For a controlled comparison, run `python -B -m physics.review_paired_b` from the project root inside a CPU Slurm job with `RESULTS_DIR` set to a fresh output directory. [The generator](../physics/review_paired_b.py) checks world spin with [mj_objectVelocity](https://mujoco.readthedocs.io/en/latest/APIreference/APIfunctions.html#mj-objectvelocity), reuses 1,500 new releases and shares noise by release and impact slot. It writes `paired_legacy.npz`, `paired_s2.npz`, `paired_s3.npz` and [the spin checks, hashes and paired face agreements](../results/review/paired_diagnostics.json). The legacy variant intentionally uses the wrong frame to isolate the effect of that convention. All files retain the intended world-state target. Cross-solver differences still include differences in contact, damping, event detection and stopping rules.

## Priority 2 · Separate Monte Carlo error from physical effects

The [report, lines 71–74](../results/PHASE0_REPORT.md#L71), attributes high-release entropy near 2.467 bits to a specific physical mechanism. The [32-draw budget](../configs/phase0_10g.yaml#L77) and [smoothed histogram, lines 218–230](../models/v_phys.py#L218), alone predict this value for an uninformative uniform generator.

For one face let `C ~ Binomial(32, 1/6)` and `q = 0.999 C / 32 + 0.001 / 6`. Summing the 33 binomial terms gives the following expectations for uniform draws independent of the outcome.

| Quantity | Exact uniform forecast | Uniform 32-draw histogram |
|---|---:|---:|
| Entropy, bits | 2.58496 | −6 E[q log₂ q] = 2.46723 |
| Brier | 0.83333 | E[(1 − q)² + 5q²] = 0.85932 |
| NLL, nats | 1.79176 | −E[ln q] = 1.89824 |

S2 high-release FMPE yields 2.46705, 0.86140 and 1.90004 respectively. The observed pattern is consistent with this null. Keep the exact uniform forecast as a practical baseline. For mechanistic claims, compare with the finite-draw null, raise the draw budget, repeat independent draw batches, and measure conditional spread before and after simulation.

## Priority 3 · Repair comparisons and uncertainty claims

- [PointMLP evaluation, lines 182–188](../models/run_exp2_track_b.py#L182), sets TARP error to a literal 0.5. Mark it unavailable. Point predictions repeated twice give zero energy-score spread by construction. Compare distributional scores with a conditional Gaussian or empirical residual model. [Raw state distances](../eval/metrics.py#L18) mix meters, rotation coordinates, meters/s and radians/s. Report train-scaled scores alongside angle, height and velocity errors.
- [NC2, lines 327–347](../models/run_exp2_track_b.py#L327), samples test truths with replacement on S2 only. Replace this diagnostic with independent training draws. [Coverage, lines 53–67](../eval/metrics.py#L53), rescales on each set of truths and compares discrete ranks against a continuous diagonal. With independent scaling and exchangeable continuous draws the reference CDF at level `a` is `(floor(M*a)+1)/(M+1)`. Inspect strata separately. S2 FMPE's global error is .023 versus .170 in the low group.
- [Classifier code, lines 123–158](../eval/metrics.py#L123), measures global joint classification accuracy. It fits a scaler before splitting and permits the two rows of a release in different folds. Group by release, fit preprocessing inside folds, and use an observation-specific statistic and null distribution for [Linhart et al.'s local test](https://proceedings.neurips.cc/paper_files/paper/2023/file/b0313c2f4501a81d0e0d4a1e8fbf4995-Paper-Conference.pdf#page=5). Near-chance classifier accuracy alone cannot certify calibration.
- [The Gibbs argument](01_domain_logics_and_math.md#L60) assumes an ideal terminal-distribution objective. [Clipped proxy rewards](../models/v_phys.py#L195), [group normalization, clipped ratios and transition KL](../models/posttrain_harness.py#L158), and [55 GRPO updates versus 140 EnergyCal updates](../models/run_exp2_track_b.py#L229) do not identify that optimum. Label these as β ablations. Untempered GRPO moves overall Brier by +.00291 on S2 and −.00618 on S3. Preserve per-release and per-seed paired differences before attributing either change to a mechanism.
