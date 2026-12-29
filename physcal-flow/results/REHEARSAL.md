# STEP 1: FAILED

**Geometry reduced character error for all 20 unseen writers. The average improvement was 4.17 percentage points, below the required 5.** Stop at Gate 1. Keep both the geometry-only control and the matched comparison for a future recording study. There is no methodological reason to repeat the simulation.

**Real hidden-tip clips so far** · 0

**People so far** · 0 newly recorded. The simulation reused public strokes from 60 UJI writers, with 32 for fitting, 8 for development and 20 for evaluation.

**Still not tested** · Real mark tracking, calibrated hardware, genuine audio and lift detection, hand occlusion, real strings or reliance on word priors.

## Gate, copied word for word

> **Gate 1:** P1 is at least **5 points** better and the interval stays above zero. First check that the true path is read with at most 20% error. If it is not, the reader is broken, so fix that before you look at P0 and P1. Report how much the 20 writers differ: if the standard deviation is above 8 points, 20 people are too few to find a 5-point gain reliably.

## Results

The true-path reader passed first at **10.21% CER**. All 1,000 test strings were scored in each run. Each had six random characters, with at least one digit. We averaged three runs within each writer, then used a paired t interval with 19 degrees of freedom. Lower character error rate (CER) is better.

| Path and reader | CER | Exact strings | Contact RMSE, mm |
|---|---:|---:|---:|
| True path and true lifts | 10.21% | 55.10% | 0.000 |
| **P0 · Mark coordinates and detected lifts** | **17.11%** | **36.33%** | 4.426 |
| **P1 · Same inputs plus calibrated position** | **12.94%** | **46.93%** | 0.513 |
| Geometry alone and detected lifts | 17.06% | 36.43% | 1.060 |
| Fixed six-zero guess without inputs | 96.70% | 0.00% | — |
| P0 with shared noisy-path reader | 20.70% | 29.17% | 4.426 |
| P1 with shared noisy-path reader | 13.68% | 44.63% | 0.513 |

![Simulated reading errors by method and paired differences for all 20 unseen writers](rehearsal/writers.png)

**Main number with interval.** P0 minus P1 was **4.167 pp** with a **95% CI of 3.339 to 4.994 pp**. The 20 differences had sample SD **1.769 pp**, below the 8-point warning, and ranged from 0.56 to 7.33 pp. The interval stayed positive. The gain missed the precommitted minimum by 0.83 pp. Individual seed gains were 3.13, 3.92 and 5.45 pp. Choosing the best seed would have reversed the decision.

**Later check of training length.** Added by the reviewer (Claude Opus 5.6) after the decision. It uses only the eight development writers and the same four new seeds for both lengths. The gain was 3.65 pp with 1,600 position updates and 1.91 pp with 8,000. The drop is 1.74 pp, with a 95% interval over writers of 0.43 to 3.05 pp. P0 improved by 1.83 pp and P1 by 0.09 pp. The update budget and learning-rate schedule changed together. This shows sensitivity on development writers. How much the held-out gain would change remains unknown. [Numbers](rehearsal/training_length.json) · [Script](../ops/check_training_length.py)

**29 December interpretation update.** The original interval holds the three trained pairs fixed. A [separate analysis of the saved scores](../docs/STUDY_PLAN.md#what-the-archived-evidence-supports) estimated a standard error of 0.704 pp when allowing both runs and writers to vary, compared with 0.396 pp for writers alone. This exploratory calculation uses only three runs. All original scores and the failed gate stand.

**Strongest simple method.** A direct three-mark position solution followed by its own trained reader scored 17.06% CER. Its reading error was close to P0's 17.11%, despite much smaller absolute position errors. Translation removal in the reader can absorb consistent offsets.

**What differs between the two.** P1 receives an XY estimate computed using the mark distances and calibrated camera. P0 receives zeros in the same channels. Both have 124,866 parameters, the same fitting data, one setting, 1,600 updates, and the same frozen detector (simulated lift F1 0.9915). The primary readers each have 344,005 parameters and 1,200 updates on their own method's training outputs. No language model or character cuts were used. The secondary shared reader gave a 7.02 pp gain (95% interval 6.15 to 7.89). Its greater sensitivity to P0 shows why the reader choice matters. The primary comparison determines the decision.

**Changes to the protocol, and why.** None after scoring. The [protocol](../docs/STEP1_PROTOCOL.md) specified mixed strings with at least one digit to avoid dictionary words. The run used synchronized mark arrays and simulated sound with real stroke shapes. We validated complete simulated session files separately. The benchmark starts at annotated mark coordinates. Workspace rules require keeping shared data read-only, so the 346 MB campaign lives under local experiments.

**What went wrong.** The improvement fell short even with nearly perfect simulated lift detection. Simulated friction depends directly on contact, exact camera calibration is assumed, and each writer supplies just two exemplars per symbol. Real accuracy is unknown. We made one attempt and stopped.

**What only Ngọc can do next.** If proceeding to a later recording study, obtain and test the tablet and ink pen, then record only yourself pending approval or written exemption for other participants. No Step 2 work was started.

**Reproduction.** Run `bash slurm/rehearse.sh all` from the project. See [commands and methods](../docs/REHEARSAL.md), [aggregate scores](rehearsal/gate.json), [writer rows](rehearsal/writers.csv) and [file hashes](rehearsal/evidence.json). Three true-path models, six position models and twelve additional readers ran on one 10 GB A100 slice. A separate checkpoint replay reproduced all 21,000 method-by-seed string scores, including deterministic references. The 110 project tests passed. The kit returned `ALL AS EXPECTED` on both [41 synthetic checks](../realdata/test_result.json) and [7 film checks](../realdata/test_result_films.json).
