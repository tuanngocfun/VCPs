# Dice release measurement sensitivity

[This experiment](../eval/robustness_dice.py) checks whether the face-rank lookup from [the first review](../results/REVIEW.md) still works as measurement noise grows. The data remain synthetic. We reuse the **same 1,500 releases** and score each twice, once against corrected MuJoCo (S2) and once against the event solver (S3). The low, mid and high groups each contain 500 releases assigned by the generator before simulation. The two solver results share observations.

## Design

- The [original lookup](../models/review_controls.py) ranks six faces by vertical orientation at observed release. Within each observed height band (cuts at 46 and 142.5 mm), it counts which rank lands on top in 12,000 v0 S1 training cases and adds one pseudocount per rank. Only the training set supplies labels for fitting.
- The original [observation generator](../physics/build_datasets_v0.py#L50-L66) already adds noise. The unchanged control checks archived Brier and NLL within 0.0000001. Three stress levels add independent Gaussian height and signed rotation noise with standard deviations of (4 mm, 2°), (8 mm, 4°) or (16 mm, 8°). These are **additional** errors. Each rotation acts about an isotropic axis in world coordinates. We leave noisy height readings unclipped. Two further checks add only the largest height or angle perturbation. These are hypothetical sensor stresses.
- Each of 32 draws uses independent training and evaluation noise streams. Within a draw, the same standardized perturbations apply across severities and models, with identical evaluation observations across solvers. Compare exact uniform, the original lookup and a lookup refitted once per draw on all S1 examples with matching extra noise. Each version sees one reading per release at prediction time.
- Average six-class Brier loss and negative log likelihood (natural logarithm) over draws **after scoring**, then take the mean across releases. Draws do not increase the independent sample count. The 95% percentile intervals use 4,000 paired bootstrap samples of entire releases within each group, preserving group sizes. They condition on the archived training sample and sampled perturbations. Treat results as descriptive, with no adjustment for multiple comparisons.

## Inputs and evidence

Set `PHYSCAL_PAIRED` to the first review’s `loops/loop-004_paired/results` directory. The CPU job checks both ZIP-format NPZ files against `paired_diagnostics.json`, verifies matching release observations and group order, and reads the hash-verified v0 S1 training file. It requires no solver runs.

`dice_scores.csv` contains mean scores and intervals. `dice_contrasts.csv` gives first minus second, with negative values favoring the first method. Check `second_scenario` to distinguish the same-noise comparison from the unmodified reference. `dice_losses.npz` retains per-release mean losses in the original order. `dice_manifest.json` records axes, seeds and hashes.
