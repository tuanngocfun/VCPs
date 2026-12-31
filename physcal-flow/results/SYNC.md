> **Correction after independent review.** Startup calibration raised lift F1 by about .10 over video alone (.769), a stronger control than misaligned audio. The separate-model improvement fell below the 0.15 mm margin (character error unmeasured), and the interval includes zero when resampling glyphs. No useful advantage was established. The digit result improved about 12% over a cubic spline. See the [simulator note](../docs/SIMULATOR_NOTE.md).

# What timing errors do to pen tracking

**Use video for position and a separate contact estimator. Preserve hardware timestamps.** A compact two-network model reduced position error by 0.107 mm compared with the shared model under artificial audio offsets. When a stable offset was unknown, estimating it from nine calibration clips improved lift detection. When the streams already matched, automatic correction made them worse.

This follows the [previous robustness study](ROBUSTNESS.md). The [protocol](../docs/sync_protocol.md) set the primary comparisons before fitting. We trained 35 neural models, tested earlier frozen models and ran three separate measured-data checks. No measured dataset here contains synchronized hidden-tip video, microphone audio and tablet truth together. The mm and audio results below are synthetic.

## 1. A correction can be worse than the delay

We introduced one signed offset of −12 through +12 frames per clip at 60 Hz, up to 200 ms either way. Our [900 new synthetic clips](sync/timing.json) have varying stroke timing, keypoint occlusions and 300 independent examples at each of 20, 10 and 0 dB. We applied shifts to extracted audio features with edge padding. All comparisons used the same clips and the same frozen video and video-plus-energy models from the previous study.

| Treatment | Lift F1, random delays | Lift F1, no delay |
| --- | ---: | ---: |
| Video only | .770 | .770 |
| Audio and video as received | .633 | **.957** |
| Estimate the delay separately for each clip | .777 | .793 |
| Undo the known delay | **.919** | **.957** |

Blind alignment raised lift F1 by **.144 [.128, .159]** versus using delayed sound as received. Its difference versus video alone was only +.007 [−.007, +.021]. The estimator correlated the video model’s contact probabilities with the central 40 samples of sound energy. It found the shift within two frames on 56% of randomly offset clips. With no delay it moved 84% of clips unnecessarily, losing .165 F1. Even an exact correction cannot restore samples cropped at the edges.

![Lift F1 across signed audio delays](sync/timing.png)

The orange curve crosses below the video baseline between three and four frames of error on both sides, about 50–67 ms. This is a property of the tested simulator and models. The simulation uses true contact to synthesize scratch noise, so a real microphone can behave differently. [Delay scores](sync/sync_scores.csv) · [Paired intervals](sync/sync_contrasts.csv) · [Estimator](../eval/sync_sweep.py)

### Can several clips identify one clock offset?

After inspecting the initial sweep, we tested a [startup procedure](../eval/sync_calibration.py) on **100 new synthetic sessions**. Each session used nine calibration clips and nine different scoring clips. Each half had three clips per sound level. We estimated one delay by pooling correlations over the calibration clips, then applied it to the scoring clips without using their labels. The sessions share a timing offset within each condition. They do not model a particular physical device or writer.

| Session timing | No correction | Per-clip estimate | Startup estimate | Known offset |
| --- | ---: | ---: | ---: | ---: |
| One constant random offset | .647 | .782 | **.870** | .926 |
| Already synchronized | **.958** | .797 | .875 | .958 |
| Same offset plus up to two frames of variation during scoring | .648 | .777 | **.842** | .923 |

Under a constant offset the startup procedure gained **.088 [.076, .100]** lift F1 over independent correction and reduced mean absolute lag error from 3.54 to 1.25 frames. It lost .084 versus leaving synchronized input alone. Prefer verified timestamps when available. Treat startup calibration as a fallback for a known synchronization problem. [Session results](sync/calibration_scores.csv) · [Session-level intervals](sync/calibration_contrasts.csv)

## 2. Separate position and contact at the same approximate cost

The shared temporal convolutional network uses video and energy to predict all outputs. The separate model predicts XY from video alone and contact from video and energy. These are independently parameterized networks trained together. We matched update counts, examples, initial seeds and shuffle order. The architectures differ by 83 parameters, about 0.5%. Here, training jitter means an independent signed shift per training clip each epoch. It does not simulate sample-by-sample clock drift.

![Position and pen-lift metrics for all seven variants](sync/architectures.png)

* **Primary architecture result.** With random delays in training and evaluation, separate predictors scored **5.537 mm** versus **5.644 mm** for the shared model. The difference was −0.107 [−0.154, −0.061] mm. The lift F1 difference of +.006 [−.001, +.013] was inconclusive. The position gain is modest and by itself falls short of the earlier proposed 0.15 mm engineering margin.
* **The gain depends on training.** Without delay augmentation the separate model scored 5.536 versus 6.531 mm under random test delays. Both had poor lift F1, .648 and .634. With synchronized measurements the unaugmented separate model achieved .971 lift F1. Training it with random delays lowered that synchronized score to .807.
* **Extra capacity helps.** The 32,259-parameter separate model trained with jitter achieved 5.390 mm and .816 lift F1 under random delays. It used nearly twice the compact model’s parameter budget. The [evaluator](../eval/sync_models.py) verified unchanged XY errors when sound was shifted for every separate model.

[All conditions](sync/model_scores.csv) · [Per-seed results](sync/model_seeds.csv) · [Contrasts](sync/model_contrasts.csv) · [Fit records](sync/model_fits.json)

## 3. Synchronization with recorded camera and pen measurements

We reused the one-writer [OnHW WACV 2022 dataset](https://huggingface.co/datasets/FelixOtt/OnHW_datasets#pen-tip-reconstruction-and-classification-from-online-handwriting) and our frozen joint kernel regression model. The [published split](https://openaccess.thecvf.com/content/WACV2022/papers/Ott_Joint_Classification_and_Trajectory_Regression_of_Online_Handwriting_Using_a_WACV_2022_paper.pdf#page=5) supplies 822 training and 332 validation recordings. The 992 validation camera views count as 332 recording units. We verified the original clean losses before perturbing the 13 pen channels. This comparison uses the supplied visible-tip coordinates and a complete camera track.

| Pen-sensor manipulation | Normalized radial RMSE |
| --- | ---: |
| Original data | .1881 |
| Original data with automatic correction | .1930 |
| Random offset, uncorrected | .2786 |
| Random offset, blind correction | .1968 |
| Random offset, known correction | .1927 |
| Random offset, correction wrong by one step | .1952 |

The [blind estimator](../eval/sync_onhw.py) learned to predict pen channels from camera measurements on the training recordings. It compared the central 68 received pen samples with candidate offsets, without using tablet labels to estimate delay. Blind correction lowered error by .0818 [.0720, .0921] with injected offsets, but increased it by .0050 [.0018, .0080] on original inputs. Offsets are up to 16 steps on a resampled 100-step trajectory. They have no fixed duration in milliseconds. This is a secondary analysis on the same validation writer as the earlier benchmark. [Results](sync/onhw_scores.csv) · [Recording-level differences](sync/onhw_contrasts.csv)

## 4. Generalization to other writers

### Missing tablet coordinates in handwritten digits

The [UCI Pendigits split](https://archive.ics.uci.edu/dataset/81/pen+based+recognition+of+handwritten+digits) separates 30 training and 14 test writers. We used the original variable-length pen-down strokes and hid the central two samples of each eight-sample window. Every eligible window contributes to its digit’s average, then each digit contributes equally within its writer. The **108,843 overlapping test windows** represent 3,498 digits from just 14 writers. Writer codes are inferred within each split from UNIPEN comments. No digit label or writer ID entered prediction.

| Method | Radial RMSE as fraction of the 500-unit box |
| --- | ---: |
| Linear interpolation | .008118 |
| Shape-preserving cubic interpolation | .004506 |
| 32 nearest neighbors | .003313 |
| Natural cubic spline | .002767 |
| Ridge residual correction | .002512 |
| Ridge with random Fourier features | **.002446** |

The Fourier model beat natural cubic interpolation for 12 of 14 writers. Its average reduction was .000321 [.000182, .000457] of the box side, approximately 0.16 tablet units. This supports a small learned correction for short gaps. The published eight-point representation already uses the whole path during preprocessing, so the full-trace rows in the [score table](sync/digits_scores.csv) are secondary. [Writer-level comparisons](sync/digits_contrasts.csv) · [Methods](../eval/sync_digits.py)

### Longer gaps and a pressure proxy

[UCI dataset 395](https://doi.org/10.24432/C5Q01S) supplies tablet traces from 77 participants. We used only motion, relative time and positive pressure as a target. The [related schema](https://archive.ics.uci.edu/dataset/358) describes the timestamp and pressure fields. We found three entire segments repeated across 11 files, including coordinates, pressure and timestamps. Removing eight redundant copies left **3,854 nonoverlapping windows**. We linked files sharing segments into 69 split groups before five-fold evaluation. File identity is a proxy for participant identity. The archive lacks an independent cross-folder identity key. [Integrity report](sync/tablet.json)

On 3,134 spiral windows from 68 groups we hid 2, 8 or 24 central XY samples. Predictions used the eight visible neighbors on either side and their timestamps. Values below are radial RMSE in native coordinate units. No physical conversion was assumed.

| Hidden samples | Linear | Cubic spline | Shape-preserving cubic | Ridge | Extra trees |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2 | .530 | .697 | .602 | .494 | **.487** |
| 8 | 1.345 | 1.338 | 1.106 | **.818** | 1.102 |
| 24 | 4.722 | 4.667 | **4.072** | 4.167 | 4.635 |

At eight samples, ridge beat shape-preserving cubic interpolation in 66 of 68 groups. Its advantage was .287 [.177, .409] units. At 24 samples that advantage disappeared. [Position results](sync/tablet_xy.csv) · [Paired intervals](sync/tablet_xy_contrasts.csv)

Both spiral tasks had positive pressure at every retained sample. Only the stationary-point task had both pressure states. Among its 720 windows, only 55 contained a state change. A motion-based tree classifier reached .706 lift F1 overall but just .014 onset and .027 offset F1 within two samples. On the 55 mixed windows its balanced accuracy fell from .790 to .593. Even sampling intervals alone gave .580 overall lift F1. This is weak evidence for detecting transitions. Positive pressure on a stationary task cannot validate microphone-based contact detection during handwriting. [Pressure scores](sync/tablet_pressure.csv) · [Window processing](../ops/sync_tablet.py)

## Evidence and recommendation

Keep the compact separate architecture as the primary synthetic baseline. When clock alignment is verified, retain aligned training. When uncertain, compare jitter training and session calibration against video-only inference under the expected offsets. The two approaches were evaluated separately. Their combined effect is unknown.

A physical validation still requires paired microphone, tracked pen, tablet coordinates and contact from multiple writers with independently measured timing. The writer tests above address missing tablet coordinates and the recorded timing test addresses camera and pen channels. Neither measures the full application.

[Reproduction instructions](../docs/sync_reproduce.md) · [Protocol](../docs/sync_protocol.md) · [Job and artifact manifest](sync/run_manifest.json). All 11 Slurm stages and 94 tests passed. Intervals are paired 95% percentile intervals conditional on the cases, models and sampling design described in the guide. They are unadjusted for multiple comparisons.
