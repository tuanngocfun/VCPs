# Reproducing the synchronization study

Run from the PhysCal-Flow project root on the Slurm host with the Python environment and v0 files described in the [previous run guide](robustness_reproduce.md).

```bash
bash slurm/reproduce_sync.sh
```

The [launcher](../slurm/reproduce_sync.sh) creates a new dated meta-harness campaign in the experiments tree. It checks for the previous study’s training sounds, frozen video and energy models, OnHW arrays and kernel model. The default input directory is `/home/ngocnt/experiments/meta-harness/2026-12-26_physcal-robustness/loops`. Set `ROBUSTNESS_LOOPS` to another complete robustness campaign’s `loops` directory to use those checkpoints. If the inputs are absent, reproduce the [previous study](robustness_reproduce.md) first. Keep the referenced real model stage available for the original kernel manifest.

The script runs tests and serializes the stages. Only model training requests an A100 2g.10gb MIG. The published campaign, `2026-12-27_physcal-sync`, allowed a second CPU job at the same time. The individual jobs ran through the meta-harness. The combined launcher expresses their dependencies without fixed job IDs. The [export script](../ops/sync_export.py) checks completion and saves the compact tables, plots and hashes under the repeat campaign’s `report/` directory.

## Inputs, outputs and methods

| Stage | Role |
| --- | --- |
| 001 holdout | Generate 900 cases, the SNR groups, interrupted masks and fixed signed delay vector |
| 002 models, 009 compare | Fit seven variants across five seeds and compare aligned, random and known-correction conditions |
| 003 sweep | Re-evaluate the previous study’s video and video-plus-energy checkpoints at 15 fixed lags and one random-lag condition |
| 004 tablet, 005 writers | Verify, de-duplicate and group UCI 395 windows, then evaluate held-out groups |
| 006 digits | Verify and parse native and preprocessed UCI Pendigits in memory, then score writer-independent interpolation |
| 007 onhw | Check frozen kernel against original losses, then perturb normalized sensor time and correct it |
| 008 tests, 010 figures | Run pytest, verify chart inputs and render both plots |
| 011 calibration | Generate 1,800 further clips partitioned into 100 mock sessions with disjoint calibration and scoring halves |

[Training code](../models/sync_models.py) regenerates the two fixed retimed camera views aligned to the previous training acoustics. Each model receives the same standardized video inputs. Audio-enabled models additionally receive standardized log RMS. For the separate estimator only the contact network receives audio. The shared model has 32 hidden channels. The compact separate model uses 23 for position and 22 for contact. The wide model uses 32 for both. All have five dilated residual convolutions per network. Training uses 18 epochs, AdamW at .003, weight decay .0001, cosine decay, batches of 256 and gradient norm clipping at 1. The loss sums mean squared position error in 12 mm units and half the contact binary cross entropy. Checkpoints come from the last epoch. The training schedule and random seeds are matched. Different networks have different weight shapes and gradient interactions.

[Delay estimation](../eval/sync_sweep.py) scans signed integer shifts on audio samples 12–51 inclusive. It uses frozen video contact probabilities and repeats endpoint values when shifting. The fixed audio comparison window excludes artificial padding. Each clip contributes once to any one comparison. The [session follow-up](../eval/sync_calibration.py) pools those central samples across nine independent calibration clips using one correlation per lag. The varying condition adds up to two frames of additional displacement on each scoring clip. Both studies keep audio shifts constant within each clip.

RMSE is the root of mean squared two-dimensional distance. Pen metrics pool within a fit before averaging across seeds. Onsets and offsets match one-to-one within two sample steps. For synthetic comparisons, 4,000 paired draws resample matched training seeds and clips, or sessions for the startup study. OnHW resamples 332 recordings, with all views together. Tablet cross-validation resamples linked groups of out-of-fold predictions and keeps fitted models fixed. Pendigits uses 10,000 draws of the 14 held-out writers. No repeated window or noise intervention is counted as an independent person.

## Sources

The CPU jobs need HTTPS to UCI and the system `gzip` utility for UNIPEN. Archive hashes are pinned in the respective readers.

* [Alpaydin and Alimoglu, Pen-Based Recognition of Handwritten Digits](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We parsed eight-sample windows within pen-down strokes, divided XY by the 500-unit box size and masked the two central positions. The secondary published representation uses the authors’ preprocessed points.
* [UCI 395, Parkinson Disease Spiral Drawings Using Digitized Graphics Tablet](https://doi.org/10.24432/C5Q01S), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We retained motion windows and relative time, derived positive-pressure labels, excluded participant characteristics, removed duplicate segments and linked files sharing them. Gaps over 40 ms, timestamp ties or reversals and task boundaries split segments. We discard incomplete trailing windows. This study draws no clinical conclusions.
* [Ott et al., OnHW WACV 2022](https://huggingface.co/datasets/FelixOtt/OnHW_datasets#license), [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The [original Fraunhofer page](https://www.iis.fraunhofer.de/de/ff/lv/dataanalytics/anwproj/schreibtrainer/onhw-dataset.html) states CC BY-NC-SA 4.0 instead. This repository contains only scores and checksums, no OnHW recordings. We reused resampled data and the trained kernel from the [previous campaign](../results/ROBUSTNESS.md) for noncommercial research. The 100-step time axis is relative to each recording.

The original Slurm logs and per-case outputs stay in the campaign. The [manifest](../results/sync/run_manifest.json) gives the stage, log name and SHA-256 hashes. No trained weights, downloaded archives or raw participant records are included in the compact export.
