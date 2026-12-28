> **Correction after independent review.** Loudness alone scores .963–.973 lift F1 because simulated contact gates the sound. The acoustic result tests synchronization and cannot establish a learning advantage. OnHW kernel regression searched 45 settings while the neural models used fixed settings. Within the kernel comparison, adding the pen signal reduced normalized error by .019 for one writer with a visible tip. See the [simulator note](../docs/SIMULATOR_NOTE.md).

# PhysCal-Flow under sensor loss

The [next study](SYNC.md) tests timing correction, separate position and contact predictors, and additional tablet data from held-out writers.

**Keep the randomized video model as the synthetic position benchmark. Evaluate contact separately.** With unreliable tracking and variable timing, the new video training recipe reduced tip RMSE by **0.484 mm** across 900 clips. In a second experiment, a separate contact detector using video and sound energy improved lift F1 by **0.195** on 900 fresh clips. A 100 ms audio delay erased that benefit.

For recorded handwriting, **Gaussian kernel ridge regression** set a stronger baseline than the neural models in this study. The recorded task uses a visible tip and an instrumented pen. The original hidden-tip application still lacks a physical accuracy estimate. These results give no new reason to promote reinforcement learning. We did not retrain RL here.

| Evidence | Independent units | Measured outcome | Scope |
| --- | ---: | --- | --- |
| Synthetic tracking challenge | 900 trajectories | Radial tip RMSE, mm | Primary video comparison |
| Handwriting replay | 1,364 characters from 11 writers | Pen-down RMSE, simulated mm | New stroke shapes, simulated camera |
| Acoustic confirmation | 900 additional trajectories | Lift and transition F1 | Frozen predictors, same simulator family |
| OnHW | 332 validation recordings, one writer | Normalized radial RMSE | Real camera, pen sensors and tablet |
| Dice | 1,500 previously scored releases | Six-face Brier and NLL | Matched measurement perturbations on two solvers |

The [video protocol](../docs/robustness_protocol.md) preceded fitting. Audio feature comparisons, kernel regression and dice sensitivity were exploratory. We specified the [acoustic confirmation](../docs/robustness_confirmation.md) after seeing the first audio results and before generating the second set. These are local protocols. No external preregistration or independent replication is claimed.

## 1. Training for gaps helped position more than changing stroke timing

The [video study](../models/robustness_train.py) used **30 fits** of one 16,163-parameter temporal convolutional network (TCN). Each variant used all 8,000 training clips, the same five initializations and permutations, 18 epochs and 576 updates. Inputs included projected pen-line geometry, with train-standardized features clipped at four standard deviations. The time baseline uses the training mean path and majority contact at each frame.

| Training variant | Original validation, mm | Original shifted test, mm | New tracking challenge, mm | Lift F1 on challenge |
| --- | ---: | ---: | ---: | ---: |
| Time only | 9.44 | 10.30 | 10.72 | .555 |
| Original views | **1.92** | 22.49 | 23.40 | .732 |
| Randomized geometry | 3.90 | 5.37 | 6.08 | .631 |
| Mixed original and randomized views | 3.73 | **5.28** | 5.97 | .637 |
| Mixed with retimed strokes | 3.75 | 5.43 | 6.01 | .781 |
| Mixed with retiming and tracking gaps | 3.77 | 5.33 | **5.60** | .762 |
| Only retimed randomized views with gaps | 4.01 | 5.44 | 5.66 | **.784** |

The [new generator](../physics/robustness_holdout.py) uses nine held-out glyph templates with start, end and interstroke lift durations outside the original ranges. It hides keypoints below the 85 mm barrier. We then remove 5–14 consecutive frames of cap, rim or both from a random subset. **429 of 900** clips lost at least one additional visible keypoint. The model interpolates missing observations before computing any features, using the nearest endpoint at boundaries. This requires future context and assumes known tracking validity.

![Paired error and transition scores by training condition](robustness/tracking.png)

* **Primary contrast.** The mixed, retimed model trained with gaps beat randomized geometry in all five seed pairs, with mean difference −0.484 mm and paired 95% interval [−0.628, −0.329]. That is a 7.95% reduction. Its 95th percentile clip RMSE was still 9.23 mm.
* **Which change mattered.** Retiming alone changed error by +0.039 mm [−0.032, +0.110] and improved lift F1 by .144. Adding simulated tracking gaps then reduced error by 0.405 mm [0.300, 0.510] but cost .019 lift F1. Among the 429 affected clips, losing keypoints added 0.657 mm for randomized geometry and 0.226 mm for the full recipe.
* **Where it failed.** On the original shifted set the full recipe changed RMSE by −0.041 mm [−0.171, +0.092] and reduced lift F1 by .079 versus randomized geometry. On the new challenge its contact F1 was .895, yet onset and offset F1 reached only .510 and .410. The time baseline alone scored .846 contact F1. Framewise contact can hide severe timing errors.

[All scores](robustness/scores.csv) · [Individual fits](robustness/seeds.csv) · [Paired differences](robustness/contrasts.csv) · [Visibility audit](robustness/stress.json)

### Handwriting shape transfer

We replayed every character in [UJI Pen Characters, Llorens et al. (2007)](https://doi.org/10.24432/C5731G), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Only stroke shape and order come from the tablet. The [replay code](../physics/robustness_uji.py) rescales each bounding box to a 22 mm longest side, resamples the strokes and generates timing, lifts, pose, camera distortion and outages. No UJI data went into fitting.

On the 64,686 resampled pen-down frames with the interrupted tracker, the full recipe reduced RMSE from **5.631 to 5.001 simulated mm**, a change of −0.630 [−0.768, −0.491] when resampling whole writers and seeds. All 11 writer means improved. The camera is still synthetic and the physical scale is arbitrary. [By writer](robustness/uji_writers.csv) · [Source and transformations](robustness/uji.json)

## 2. Audio carried timing information and hurt position estimates

The [acoustic experiment](../eval/robustness_audio.py) used **25 new fits** with 16,291 parameters each. Every model saw the same two fixed retimed training views with keypoint outages. One view had extra white noise. We synthesized fresh matched sound at three noise levels on the first 900 trajectories, holding motion, camera, room and noise realization fixed within a trajectory. This yields 900 independent cases across 2,700 renders.

| Inputs | RMSE at 10 dB, mm | Lift F1 at 20 dB | 10 dB | 0 dB |
| --- | ---: | ---: | ---: | ---: |
| Video only | **5.60** | .774 | .774 | .774 |
| Four acoustic features only | 12.91 | .217 | .095 | .014 |
| Video and all four features | 6.84 | .268 | .152 | .039 |
| Same with audio dropout in training | 6.02 | .627 | .624 | .641 |
| Video and log RMS energy | 6.08 | **.987** | **.984** | **.909** |

At 10 dB adding energy cost 0.478 mm [0.384, 0.570] in position error. Its lift F1 dropped by .331 when we reassigned the sounds to other clips at the same SNR. This suggested keeping video XY and taking contact from a second model that sees video and energy. [All interventions](robustness/audio_scores.csv) · [Paired differences](robustness/audio_contrasts.csv) · [Synthesis details](robustness/sound.json)

### Frozen comparison on 900 new clips

The [confirmation run](../eval/robustness_confirmation.py) used 300 independent new trajectories at each SNR. Extra gaps removed visible points in 387 clips. Each row below uses the same held-out clips. The scalar threshold maximized balanced accuracy on the two training views. All event scores use one-to-one matches within two frames.

| Predictor | RMSE, mm | Contact F1 | Lift F1 | Onset F1 | Offset F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Video only | 5.67 | .889 | .765 | .496 | .413 |
| Full audiovisual model | 6.84 | .650 | .176 | .129 | .201 |
| Video XY and energy threshold | 5.67 | .918 | .821 | .740 | .738 |
| Video XY and video-plus-energy contact | 5.67 | **.978** | **.959** | **.903** | **.887** |
| Same two models, audio 100 ms late | 5.67 | .808 | .644 | .082 | .003 |

The two-model system improved lift F1 by **.195 [.184, .207]** against video and **.138 [.118, .160]** against the threshold. Its lift F1 reached .906 even at 0 dB. It uses 32,582 parameters over two forward passes. Its position estimates are identical to video by construction. The [sound simulator](../physics/sim_test_oom_a.py) explicitly gates the scratch signal by contact. This makes acoustic timing a plausible shortcut. The delay test demonstrates dependence on synchronization. Real microphone performance remains unknown. [Scores by SNR](robustness/confirmation_scores.csv) · [Uncertainty](robustness/confirmation_contrasts.csv) · [Hashes and threshold](robustness/confirmation.json)

## 3. Recorded handwriting favored kernel ridge regression

The [OnHW WACV 2022 release](https://huggingface.co/datasets/FelixOtt/OnHW_datasets#pen-tip-reconstruction-and-classification-from-online-handwriting) provides measurements from one writer. We trained separate models to predict a normalized tablet path using camera coordinates from **visible tip pixels**, the instrumented pen’s 13 inertial and force channels, or both. This tests offline sequence reconstruction. There is no hidden-tip camera setup, microphone test or direct application of the synthetic checkpoints here.

**Split and denominator.** The [published partition](https://openaccess.thecvf.com/content/WACV2022/papers/Ott_Joint_Classification_and_Trajectory_Regression_of_Online_Handwriting_Using_a_WACV_2022_paper.pdf#page=5) gives 822 training and 332 validation recordings. We verified zero exact overlap of camera, pen or tablet sequences. Tablet and pen sequence IDs matched one-to-one. Of 992 validation views, 328 recordings had three views and four had two. We averaged squared distances across time and views within each recording, then across recordings, then took the square root. Each view is a distinct prediction. Results use **normalized radial RMSE**, with lower values better.

**Camera loss.** The stress condition hides one contiguous block of 25 out of 100 resampled camera positions at a random location shared by all views of each recording. Interpolation uses available neighbors before extracting pixel centroids and spread. This measures an artificial interruption after time normalization. Native sequence lengths differ. The setup does not reproduce loss of 25 original frames or failures of the pixel detector.

![OnHW normalized trajectory error and training seed ranges](robustness/real.png)

The initial comparison used four linear fits, a training mean and **20 neural fits**. The video TCN improved over the linear video sequence model by .0670 [.0597, .0741] on clean inputs. With interruptions, the gap-trained fusion TCN beat the video TCN by .0270 [.0051, .0472]. The gain over ordinary fusion was uncertain, with a difference of −.0034 [−.0089, +.0017]. Linear fusion already scored .2202 under interruption against .2217 for gap-trained neural fusion. [Scores](robustness/real_scores.csv) · [Seeds](robustness/real_seeds.csv) · [Comparisons](robustness/real_contrasts.csv)

### Stronger classical benchmark

We added a [Gaussian kernel ridge model](../eval/robustness_kernel.py) after inspecting the initial table. To choose settings we divided **training only** into 658 fit and 164 tuning recordings, keeping camera views together. We searched three bandwidth coefficients, three ridge penalties and five camera weights. The criterion averaged coordinate MSE equally across clean and interrupted inputs. The winning setting used equal weight on the two modalities’ mean squared distances, gamma .5 and penalty .1. We refitted on all 822 recordings. Separate sensor models used the same split and nine settings each at their fixed modality weights.

| Kernel ridge inputs | Clean RMSE | Interrupted RMSE | Increase |
| --- | ---: | ---: | ---: |
| Camera only | .2073 | .2318 | .0245 |
| Instrumented pen only | .2236 | .2236 | .0000 |
| Both | **.1881** | **.1907** | .0026 |

On interrupted recordings, the combined kernel reduced error by **.0411 [.0332, .0489]** against the camera kernel and **.0329 [.0267, .0391]** against the pen kernel. It also outperformed all five gap-trained neural fits by an average of .0310 [.0131, .0508]. Mismatching the pen recording while retaining the correct camera path raised the combined kernel’s clean error to .4173. Refitting reproduced the original combined model’s per-recording losses. [Training grid](robustness/kernel_grid.csv) · [Paired kernel results](robustness/kernel_contrasts.csv) · [Single-sensor controls](robustness/modalities_scores.csv) · [Intervals](robustness/modalities_contrasts.csv)

**Comparison with published work.** Ott et al. report regression-only MSE-trained baseline RMSE of .1360 for vision and .1705 for the pen in [Tables 2 and 3](https://openaccess.thecvf.com/content/WACV2022/papers/Ott_Joint_Classification_and_Trajectory_Regression_of_Online_Handwriting_Using_a_WACV_2022_paper.pdf#page=6). Our radial metric sums coordinate errors before the root. For reference, taking the root of our mean per-coordinate MSE gives .1466 for camera-only kernel ridge and .1581 for pen-only. The paper uses different input processing and architectures. We have not verified identical reduction, weighting or checkpoint selection, so these figures do not establish a win over the published models.

The kernel comparison reuses the same validation set that motivated it. Its intervals are conditional on one training sample, internal split, validation writer and gap realization. The next credible test needs held-out writers and a new capture setup. For the hidden-tip problem, collect synchronized cap and rim tracks, tablet XY and contact, and microphone samples from those sessions. Keep timing offsets and naturally missing keypoints in the evaluation.

## 4. Height errors matter most for the dice lookup

We reused the first study’s 1,500 releases, 500 per low, middle and high group. The unchanged six-face Brier scores and negative log likelihood matched the archived values within 0.0000001. We applied 32 matched noise draws per perturbed condition and averaged **losses within each release** before resampling. Additional errors below are standard deviations on top of the original measurement noise.

| Extra height and angle noise | MuJoCo Brier | Event solver Brier | MuJoCo NLL | Event solver NLL |
| --- | ---: | ---: | ---: | ---: |
| None | .6570 | .6342 | 1.443 | 1.367 |
| 4 mm and 2° | .6573 | .6347 | 1.445 | 1.370 |
| 8 mm and 4° | .6587 | .6366 | 1.449 | 1.377 |
| 16 mm and 8° | .6741 | .6551 | 1.487 | 1.428 |
| 16 mm only | .6742 | .6541 | 1.486 | 1.420 |
| 8° only | .6568 | .6354 | 1.443 | 1.376 |

At the strongest joint perturbation, refitting the height-and-rank lookup on noisy training cues changed Brier by −.00279 [−.00403, −.00162] for MuJoCo and −.00073 [−.00183, +.00037] for the event solver. The original lookup’s middle-group Brier was .848 and .847, both worse than uniform at .833. Preserve the uniform reference, report by release group and prioritize measuring height uncertainty. These synthetic perturbations do not calibrate a real camera. [Methods](../docs/robustness_dice.md) · [Scores](robustness/dice_scores.csv) · [Intervals](robustness/dice_contrasts.csv)

## Reproducibility and limits

The [launcher and reproduction guide](../docs/robustness_reproduce.md) describe the data, fits and job order. The [manifest](robustness/run_manifest.json) records stage outcomes and artifact hashes. All 71 tests passed. A CUDA memory-counter call failed before the first real training run. Initializing CUDA before reading the counter fixed the issue. The successful replacement and the failed log remain in the campaign. One A100 2g.10gb MIG was allocated at a time. New files stayed under the experiment workspace.

Unless specified otherwise, estimates average fitted-model scores over seeds 811–815. Intervals use 4,000 paired percentile resamples, crossing matched fits with whole cases where applicable. UJI resamples writers, OnHW resamples recordings, and dice resamples releases within each group. Five fits give limited information about training variability. Intervals are descriptive and unadjusted for the number of comparisons. Multiple observations of the same underlying case never increase the independent sample count.
