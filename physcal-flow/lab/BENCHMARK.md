# Dice lab prediction check

31 December 2026 · Exploratory, simulation only

## Question and design

Does a distribution from nearby starts predict the nominal simulation's final face better than assigning equal probability to each face? We held the simulator and default parameters fixed. Each of 16 fresh seeds (2026123100 through 2026123115) defines one group with three drive patterns. For each pattern the script constructs its forecast from trials 1–32, then evaluates it against trial 0. Trial 0 contributes no votes. These 48 comparisons use 1,536 perturbed runs plus 48 nominal runs.

All runs in a comparison share the initial upward face, cup path, geometry, contact law and integrator. Trial 0 starts at the nominal position. Other trials perturb horizontal position by up to 0.5 mm on each axis and yaw by up to 2°. This is a test of sensitivity to assumed starting errors. The reference shares the simulation's assumptions and is neither a camera recording nor an independently measured die.

## Scoring

Use the unscaled multiclass Brier score, the sum over outcomes of the squared difference between the forecast probability and the observed indicator. Lower is better. Each simulation must land in one of seven categories (faces 1–6 or unresolved at five seconds). We include every run. The uniform reference assigns 1/6 to each face and zero to unresolved, giving 5/6 for a settled reference and 7/6 otherwise. The paired difference is ensemble minus uniform. A negative difference favors the ensemble.

A sensitivity check excludes unresolved references and renormalizes the six settled face counts per group and pattern. If all 32 forecasts are unresolved, the conditional score is unavailable. The finite batch size itself adds noise to forecast probabilities. No correction is applied.

## Results

**The ensemble did not demonstrate an advantage.** All three sample means favored uniform. Just 5 of 16 seed groups favored the ensemble when averaging the three motions within each seed.

| Drive | Ensemble Brier | Uniform Brier | Difference | Unresolved references | Unresolved perturbations |
|---|---:|---:|---:|---:|---:|
| Swirl | 0.87500 | 0.85417 | +0.02083 | 1/16 | 3/512 |
| Linear | 0.87073 | 0.83333 | +0.03739 | 0/16 | 7/512 |
| Gentle | 0.89417 | 0.83333 | +0.06083 | 0/16 | 0/512 |
| **All** | **0.87996** | **0.84028** | **+0.03969** | **1/48** | **10/1,536** |

The paired standard error across the 16 group averages was 0.02917. The corresponding descriptive 95% t interval for the difference is −0.0225 to +0.1019. It spans zero. Each seed group contributes one independent value. On the 47 settled references, the renormalized six-face score was 0.87516 versus 0.83333 for uniform.

Changing a start by a fraction of a millimetre can change the result. The vote counts describe what happened under this particular perturbation rule. They do not establish a calibrated probability for a hidden real die. Independent physical measurements would be needed to test that claim. This exploratory run did not tune the solver, set a pass criterion or alter any earlier study decision.

## Dashboard check with 128 trials

We repeated the comparison at the dashboard batch size, using the same 48 references and extending each set of 32 starts to 128. These are nested samples. The number of independent seed groups remains 16. The [48 rows of counts](trials128.csv) retain all 6,144 perturbations.

| Drive | Ensemble Brier | Uniform Brier | Difference | Unresolved perturbations |
|---|---:|---:|---:|---:|
| Circular | 0.87428 | 0.85417 | +0.02012 | 13/2,048 |
| Side to side | 0.82960 | 0.83333 | −0.00374 | 16/2,048 |
| Gentle | 0.87067 | 0.83333 | +0.03734 | 0/2,048 |
| **All** | **0.85818** | **0.84028** | **+0.01791** | **29/6,144** |

Six of 16 groups favored the ensemble. The paired standard error was 0.02593 with a descriptive 95% t interval of −0.0374 to +0.0732 for the difference. On the 47 settled references, the conditional score was 0.85240 versus 0.83333. Treating the most frequent face as a prediction gives **8/48 correct (16.7%)** with the lowest face breaking six ties and the unresolved reference counted as a miss. Random tie breaking would give an expected 8.5 correct. This secondary summary was chosen after the run. The probability scores remain the main comparison.

## Reproducibility across runtimes

For the circular demo at seed 2304, Chromium 161.0.8219.4 exactly reproduced its own 128 outcomes. In Node 24.22.3 the same compiled worker agreed with direct Node simulation but disagreed with Chromium on **111 of 128 individual outcomes**. This comparison used one drive and one seed. It describes numerical sensitivity and cannot measure accuracy. Keep the exported trajectories and report the runtime along with a seed. Neither the default demonstration nor a selected match should be counted as independent validation.

## Reproduction

The numbers above came from Slurm jobs 5149 and 5151 with Node 24.22.3 and cannon-es 0.20.0.

From `physcal-flow/lab` after `npm ci`, run `node tests/benchmark.js` for 32 and `node tests/benchmark.js 128` for the dashboard check. The script prints each reference face, vote counts (unresolved last), paired scores and summaries. On the shared lab host use `srun --partition=gpu --account=lab --cpus-per-task=1 --mem=1G --time=00:05:00 node tests/benchmark.js`. This CPU job requires no GPU. The motion simulation can be sensitive to small numerical differences across JS engines.
