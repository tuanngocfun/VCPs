> **Correction after independent review.** The 29.7% headline changes training views and model together. With equal randomized training views, the video TCN improved over the video flow by 0.85 mm (character error unmeasured). The original protocol was edited after fitting began. Treat the comparison as exploratory. See the [simulator note](../docs/SIMULATOR_NOTE.md).

# PhysCal-Flow review and replication

The [second study](ROBUSTNESS.md) tests the recommendations below on new simulations and a separate measured handwriting dataset. The results on this page describe the first review.

**Major revision.** Prioritize training variation for pen reconstruction and keep the release-only lookup table as the first dice benchmark. Untempered GRPO delivered a small, reproducible improvement over its own starting model. The evidence does not support promoting it over the best simpler methods.

This reviews commit `3af0127`. All data are synthetic. Pen models receive tracked keypoints and acoustic descriptors. Dice models receive noisy release cues and impact summaries. Results say nothing yet about real videos, unseen writers or physical dice.

**Practical result.** On 500 additional 10 dB clips the randomized video TCN with geometry achieved 5.36 mm against 7.63 mm for GRPO, a **29.7% reduction**. All five pairs favored the TCN. Its mean difference was −2.27 mm, with a 95% interval of [−2.61, −1.94] mm when resampling seeds and clips. This exploratory comparison changes both the model and the training observations. The randomized video flow gave the best trajectory energy. For dice, the lookup table gave better probability forecasts on both solvers at the pilot's 32-draw budget.

## What replicated

The main experiment used five new paired seeds (701–705). The pilot tested 600 clips. We scored that subset, the other 900, all 1,500 original shifted clips and 300 independent new strokes each rendered at three noise levels. For the latter, the camera, trajectory, room and noise realization stay fixed across SNRs. The 900 renders count as 300 cases. The original and new training seeds share the same training data.

| Pen model | All 1,500 v0 RMSE, mm | New matched RMSE, mm | New contact F1 | New lift F1 | New XY energy ↓ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Training time prior | 10.30 | 10.30 | .962 | .822 | 81.23 |
| Time prior projected onto pen line | 8.32 | 8.21 | .962 | .822 | 63.77 |
| Video ridge | 12.23 | 11.88 | .942 | .749 | 88.17 |
| Direct multimodal U-Net | 12.49 | 12.17 | .862 | .499 | 89.84 |
| Video flow | 7.96 | 7.73 | .924 | .707 | 44.64 |
| Multimodal flow | 7.91 | 7.67 | .795 | .491 | 44.90 |
| Untempered GRPO | 7.61 | 7.39 | .767 | .505 | 44.13 |

The U-Net control uses the flow backbone's 2,067,510 nominal parameters, constant state and time inputs, and three active outputs. The flow still performs better on shifted scenes. Its extra state supervision, loss and sampling all differ, so the result cannot isolate an effect of physical latent variables. [All models and subgroups](review/scores_a.csv) · [Per-seed results](review/seeds_a.csv)

**GRPO versus its base.** On the new matched strokes, GRPO reduced tip RMSE by 0.276 mm in the five-seed mean. All five differences favored GRPO. The paired 95% seed interval for GRPO minus base was [−0.384, −0.168] mm. Resampling both seeds and cases gave [−0.390, −0.162] mm. That clears the proposed 0.15 mm margin against the base, while contact F1 fell from .795 to .767. The extra stage took about 91 seconds per fit after about 40 seconds of base training. [Paired differences](review/contrasts.csv) · [Training durations](review/times.csv)

**GRPO versus video.** GRPO won two of five seed pairs. Its mean difference of −0.344 mm had a paired 95% seed interval of [−1.406, +0.718] mm. Video had much stronger contact and lift F1. The original gate also requires matched-budget comparisons with rejection sampling and differentiable physics. Those arms were reviewed from the archived pilot and were not re-run here.

**Audio still needs a controlled explanation.** On the same strokes, the video model stayed at 7.73 mm across the three noise levels. Multimodal error moved from 7.44 mm at 20 dB to 7.87 mm at 0 dB. Its contact F1 actually increased from .725 to .893 while lift F1 fell from .524 to .398. This rules out a simple reading of contact F1 as sensor quality. It does not identify which acoustic simulator component, model layer or threshold caused the difference.

## The largest pen improvement came from training variation

The plain temporal convolutional network (TCN) scored 1.99 mm on in-distribution validation but 19.44 mm on the shifted v0 set. That gap motivated a [separate exploratory study](../docs/review_extension.md). We fixed four variants and generated **500 additional trajectories at 10 dB**. The randomized arms alternated between two new training views of each original trajectory. They varied pen length, angular drift and keypoint jitter using the training camera. The geometry feature projects the origin onto the inferred pen line on the paper. Each TCN has 16,163 parameters.

![Per-seed pen errors for the 500 additional clips](review/pen.png)

| Video model | Validation RMSE, mm | Extra 500 RMSE, mm | Contact F1 | Lift F1 | XY energy ↓ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original TCN | 1.99 | 18.97 | .887 | .649 | 126.38 |
| Clip standardized inputs | 1.99 | 19.23 | .892 | .651 | 127.41 |
| Clip and add geometry | 1.87 | 19.81 | .913 | .700 | 126.57 |
| Clip and randomize training sensors | 4.22 | 5.47 | .962 | .825 | 40.25 |
| Clip, randomize and add geometry | 3.90 | **5.36** | .966 | .841 | 39.51 |
| Original video flow | 3.19 | 7.75 | .924 | .707 | 44.83 |
| Video flow with the same randomized training views | 3.71 | 6.21 | .959 | .791 | **33.05** |

On the extra set the combined TCN reduced RMSE by **13.61 mm** against the original, winning all five seed pairs. The paired 95% seed interval for the change was [−17.54, −9.69] mm. Adding geometry to randomization alone changed RMSE by −0.11 mm with a seed interval of [−0.25, +0.04]. The incremental benefit of geometry is uncertain. The gain on shifted data also came at a cost on the standard validation distribution. [Factor comparison](review/extension_scores.csv) · [Intervals](review/extension_contrasts.csv)

The strong TCN result motivated a **secondary check on those same clips**. Randomizing the video flow improved RMSE in five of five fits, by 1.54 mm on average. The randomized flow still trailed the combined TCN by 0.85 mm [0.48, 1.22] across seeds, but gave better trajectory energy scores. The energy score rewards a useful predictive distribution, while the TCN supplies a point estimate. Keep the TCN as the point benchmark and the randomized video flow as the distributional benchmark. This comparison is exploratory and conditional on the same nine synthetic glyph templates. [Head-to-head results](review/augflow_scores.csv) · [Paired intervals](review/augflow_contrasts.csv)

## A simple release model sets the dice benchmark

The reference orders the six faces by how upward they point at measured release. For each of three measured height bands it uses the training frequency with which each rank finishes on top. It requires no impacts, learned neural encoder or simulator at prediction time.

The two corrected tests share **1,500 fresh releases**, 500 per release group. Brier and negative log likelihood (NLL) are lower when probability forecasts are better. Top-1 accuracy shares credit across tied maxima. Numbers in each cell give corrected MuJoCo first and the event solver second.

| Predictor | Brier ↓ | NLL, nats ↓ | Top-1 accuracy ↑ |
| --- | ---: | ---: | ---: |
| Uniform | .833 / .833 | 1.792 / 1.792 | 16.7% / 16.7% |
| Nearest neighbors, release | .682 / .669 | 1.492 / 1.468 | 39.4% / 39.9% |
| Extra trees, release | .670 / .656 | 1.465 / 1.432 | 38.8% / 39.9% |
| MLP, release | .679 / .666 | 1.484 / 1.460 | 39.4% / 40.1% |
| MLP, release and impacts | .897 / .708 | 2.141 / 1.531 | 30.0% / 39.7% |
| Flow, 32 draws | .678 / .659 | 1.620 / 1.446 | 39.2% / 39.5% |
| **Face rank and height** | **.657 / .634** | **1.443 / 1.367** | 39.9% / 39.3% |

The lookup beat all five flow fits on Brier for each solver. Flow minus lookup was +.0205 on MuJoCo and +.0247 on the event solver. The paired 95% intervals resampling releases and fits were [.0141, .0270] and [.0155, .0338]. The ordering by top-1 accuracy differs. Adding impact summaries worsened Brier in all five MLP and extra-tree fits on both fresh solvers. This suggests a transfer problem for these features. [Scores](review/scores_b.csv) · [Per-seed results](review/seeds_b.csv) · [Paired comparisons](review/contrasts.csv)

![Brier scores by release group on both fresh solvers](review/dice.png)

**Most of the signal is in gentle drops.** The flow lost to exact uniform on both mid and high release groups on both solvers. The lookup was approximately uniform there. Release groups describe the generator's height, velocity, spin and orientation ranges. The groups are assigned before any impact. [Observed impact counts](review/impact_counts.csv)

**A sampling effect explains much of the apparent entropy pattern.** The expected entropy of 32 independent uniform draws with the pilot's smoothing is 2.46723 bits even without any physics. On high releases in the event solver, increasing nested draws from 8 to 32 to 128 on the archived seed-11 checkpoint moved entropy from 2.044 to 2.471 to 2.557 bits. Its Brier improved from .932 to .858 to .838, still worse than .833 for exact uniform. Treat the pilot's explanation of physical re-randomization as unproven.

At 128 draws the same checkpoint's overall Brier reached .6684 / .6361, narrowing the gap to the lookup to .0114 / .0018. The five-seed comparison applies to the 32-draw budget only.

**State inference is a separate task.** On the archived seed-11 checkpoint, the flow achieved training-standardized state energy of 1.244 / 1.223 versus 1.329 / 1.281 for the conditional neighbor-residual distribution. Yet copying the noisy observations gave 3.97 mm height RMSE and 1.56° rotation error on both tests, versus 14.29 / 8.11 mm and 4.21° / 1.88° for the flow. These are single-checkpoint diagnostics. A better aggregate distribution score does not imply more accurate estimates of each physical quantity. [State scores](review/state_scores.json)

## Corrections and next decisions

1. **Replace the pen probe before asserting an acoustic benefit.** The [1.42 mm calculation](../physics/probe_slant_a.py#L76-L109) supplies true slant and assumes contact. It never processes audio. The simulator also reports keypoints when the cap falls below the barrier in [6 of 300 fresh trajectories](review/paired_a.json). Require a visibility mask, variable lead and trailing times, and evaluation on actual sensor traces. A training-only time rule already gives .964 contact F1 on v0.
2. **Hold the RL promotion.** The [written gate](../docs/05_plan_overview.md#L19-L20) stops after G1 fails. The [implemented gate](../eval/gate_check.py#L150-L164) selects the lower of two GRPO test errors and ignores contact and cost. In the pilot, untempered GRPO lost to rejection sampling on contact F1 (.745 versus .776) and took 90.79 versus 20.34 seconds per seed. Lock the comparator and training budget before the next test.
3. **Correct the spin frame in future datasets and retain v0 for historical comparisons.** [MuJoCo free joints](https://mujoco.readthedocs.io/en/latest/overview.html#floating-objects) expect body-local spin. Converting world components reduced mean initial spin error from 10.93 rad/s to numerical precision and changed **916 of 1,500 faces** in a paired simulation. This measures sensitivity to initialization. It cannot estimate real-world label error. Corrected MuJoCo and the event solver agreed on 75.2%, 17.0% and 15.0% of low, mid and high releases. Contact laws, event detection and horizons still differ. [Paired diagnostics](review/paired_diagnostics.json)
4. **Keep the calibration claim unconfirmed.** Both point-model TARP errors were hard-coded to .5. The original prior-only diagnostic used test labels, and the reported classifier was global. Replace these checks and evaluate any future claims on untouched data. The historical metrics and pilot code remain intact for audit.

## Evidence and scope

Read the [pen review](../docs/review_track_a.md), [dice review](../docs/review_track_b.md) and [statistical review](../docs/review_statistics.md) for code-level comments and sources. The [protocol](../docs/review_protocol.md) and [reproduction guide](../docs/review_reproduction.md) describe the splits and single-MIG workflow. All intervals are descriptive, without adjustment for multiple comparisons. Five fits and fixed synthetic templates limit generalization.

The host exposed a writable shared mount. This review read v0 inputs and stored new artifacts under experiments. The first six harness wrappers lacked an OCR-specific bookkeeping key after payload execution. The adapter was fixed and those job outcomes were reconciled against Slurm accounting. Campaign validation passed. All 23 tests passed.
