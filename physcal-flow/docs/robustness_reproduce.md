# Reproducing the pen and dice robustness study

On the Slurm login host, run the following command from `physcal-flow`.

```bash
bash slurm/reproduce_robustness.sh
```

The [launcher](../slurm/reproduce_robustness.sh) creates a dated `physcal-robustness-repeat-*` campaign under `/home/ngocnt/experiments/meta-harness`. An optional argument sets a name suffix. Existing campaign names are rejected. The original `2026-12-26_physcal-robustness` evidence remains in place. The launcher waits for each job to finish. Three training jobs request one A100 2g.10gb MIG slice each, one at a time. The rest run on CPUs.

The workspace needs its meta-harness scripts and templates, Slurm account `lab`, a Git checkout, the [PhysInk v0 inputs](../manifests/dataset_sha256.json) and the [Python environment](../manifests/requirements-lock.txt). Defaults are `META_HARNESS_WORKSPACE=/home/ngocnt`, `PHYSCAL_INPUT=/data/ngocnt/physcal-flow` and `PHYSCAL_PYTHON=/data/ngocnt/physcal-flow/venv/bin/python`. Set each variable separately if relocating. The launcher scopes logs, caches, downloads and model outputs to the new campaign.

## Inputs and interpretation

The [dataset job](../ops/robustness_data.py) needs outbound HTTPS to UCI and Hugging Face. It checks both archive hashes and saves the sources in `loops/loop-001_datasets/results/sources.json`. Keep the archives and derived data within the research campaign.

- [UJI Pen Characters](https://doi.org/10.24432/C5731G) by Llorens et al. (2007), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [replay](../physics/robustness_uji.py) rescales and resamples tablet strokes. It simulates timing, pen pose, lift paths and camera measurements. Score contact trajectories in simulated millimetres and group by writer.
- [OnHW WACV 2022](https://huggingface.co/datasets/FelixOtt/OnHW_datasets#license) by Ott et al., [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), for noncommercial use. The [original Fraunhofer page](https://www.iis.fraunhofer.de/de/ff/lv/dataanalytics/anwproj/schreibtrainer/onhw-dataset.html) states CC BY-NC-SA 4.0 instead. This repository contains only scores and checksums, no OnHW recordings. The [paper](https://openaccess.thecvf.com/content/WACV2022/papers/Ott_Joint_Classification_and_Trajectory_Regression_of_Online_Handwriting_Using_a_WACV_2022_paper.pdf#page=5) describes one writer, three camera views and a tablet reference. The loader interpolates measured features to 100 steps. Report errors in target coordinates separately from simulated millimetres.

## Finding the results

Read the [protocol](robustness_protocol.md) before comparing scores. The launcher places a [compact export](../ops/robustness_export.py) in the new campaign’s `report/` folder. Each stage under `loops/` contains a `loop.json` with the command, input fingerprints and execution status. Model checkpoints and case arrays stay in the stage’s `results/` directory. The original study’s [manifest](../results/robustness/run_manifest.json) lists all jobs including one failed startup. The published tables and figures live beside the manifest.

| Stage in a new run | Outputs and checks |
| --- | --- |
| 001 datasets | Source digests, resampled OnHW signals and split overlap |
| 002 fit, 003 stress, 004 replay, 006 evaluate | Video checkpoints, new trajectories, replay paths, per-case errors and bootstrap tables |
| 005 real, 013 kernel, 015 modalities | Grouped OnHW fits, internal tuning grid, frozen and single-sensor evaluations |
| 007 tests | Full pytest suite in the Slurm log |
| 008 paired, 011 dice | Regenerated corrected releases and [measurement sensitivity](robustness_dice.md) |
| 009 sound, 010 audio, 014 confirmation | Matched training and evaluation acoustics, five model variants and [independent holdout](robustness_confirmation.md) |
| 012 figures | Tracking and OnHW plots after evaluating the kernel |

In the original campaign the real models ran in `loop-008_real-retry` after a CUDA startup failure in loop 005. For the dice comparison we reused `2026-12-26_physcal-review/loops/loop-004_paired/results`. The repeat script regenerates those releases from the same seeds under loop 008 and checks the prior unchanged scores. The archived campaign used loop 015 for revised charts and 016 for the final sensor comparison. The launcher generates the final charts directly.

## Fitting and scoring

* The [video fits](../models/robustness_train.py) alternate two new camera views per seed for the randomized arm. Mixed arms cycle each clip through two varied views and one clean view. The retiming code resamples within each training contact or lift segment, changing lead and tail to 2–14 frames and the interstroke gap to 3–13 frames. In the gap arm a varied view is equally likely to have an intact track or a 4–16 frame interruption of cap, rim or both. We use the first varied view for feature normalization in mixed models. All models use training statistics. Input to the network excludes true pose and duration.
* [Acoustic fits](../models/robustness_audio.py) use the same two fixed retiming draws for every seed. One gets additional white noise at a level drawn uniformly from 0–20 dB relative to the synthesized waveform. Four audio features are log RMS, spectral flux, centroid and high-frequency energy. Zeroing unused standardized inputs preserves the 20-channel architecture. For both synthetic studies, training uses AdamW at .003 with cosine decay, weight decay .0001, batch 256, gradient clipping at 1 and 18 epochs. The loss adds MSE in 12 mm units to half the contact binary cross entropy. The final checkpoint supplies predictions.
* The [real fits](../models/robustness_real.py) use standardized centroid and spread across 20 camera pixels, and/or 13 pen channels. Camera and sensor signals are linearly resampled to the 100 tablet steps. We compare ridge applied to frame centroids or 20 sequence positions, a 64-channel residual TCN trained for 40 epochs, and [kernel ridge](../eval/robustness_kernel.py) on the same 20 positions. Training uses no character IDs. The 25-step camera intervention is applied before feature extraction. Every view of a recording shares the gap start. The [single-sensor check](../eval/robustness_modalities.py) reproduces the joint model’s losses and verifies that pen-only predictions are invariant to camera gaps.
* [Synthetic metrics](../eval/robustness_metrics.py) pool squared 2D distances or confusion counts within a fit. A contact logit above zero predicts pen down. The lift class reverses positives and negatives. Onsets and offsets inside the clip count once each within two frames. Summaries average metrics across fits. Exact numerical identity after GPU retraining is not assumed.
