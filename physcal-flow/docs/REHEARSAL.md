# Reproducing the real-size rehearsal

Run from the physcal-flow folder on the configured Slurm host. The [protocol](STEP1_PROTOCOL.md) was committed as `1327173` before the session checks or test data generation. The generator was committed as `b14c68c`, geometry and gate as `24f8f76`, budgets as `8287a94` and neural implementation as `4d340df`. All are local revisions.

## Commands

```bash
bash slurm/check_claims.sh
bash slurm/rehearse.sh all
```

The second command creates a new meta-harness campaign with five stages. It needs the Slurm account, the two local Python environments and the two public sources below. It writes model weights, generated arrays and scores under the campaign. It uses one 10 GB A100 slice at a time. An independent training run can differ slightly because GPU kernels can be nondeterministic. The frozen replay checks every clip for exact equality of edit counts.

To verify the existing weights without fitting again, use the following command. It adds a verification loop to the local campaign. No new training or test selection occurs.

```bash
bash slurm/rehearse.sh replay /home/ngocnt/experiments/meta-harness/2026-12-28_physcal-rehearsal-095313-2076875
```

The standalone fault checks need the OpenCV environment. Run them in a private copy. The film test hard-links its fixture internally, so copy the source to the working filesystem first. These fixtures stay separate from the benchmark. This recipe retains the copied files for inspection.

```bash
work=$(mktemp -d /home/ngocnt/experiments/2026-12-26_physcal-flow/gates/recheck.XXXXXXXX)
cp -r realdata "$work/kit"
cv=/data/ngocnt/physcal-review/venv/bin/python
cpu=(srun --partition=gpu --account=lab --cpus-per-task=3 --mem=8G --time=00:30:00)
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 TMPDIR="$work"
"${cpu[@]}" "$cv" -B "$work/kit/test_faults.py" --clean-seeds 12 --work "$work"
cp -r /data/ngocnt/physcal-review/root/rehearsal/full_v5 "$work/source"
"${cpu[@]}" "$cv" -B "$work/kit/test_faults.py" --films "$work/source" --work "$work"
"${cpu[@]}" /data/ngocnt/physcal-flow/venv/bin/python -B -m pytest -q -p no:cacheprovider
```

## Interpretation

* [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) supplies the two exemplars per character per writer. [DiaGraMo](https://zenodo.org/records/21236910) supplies the tilt sequences. Both sources are CC BY 4.0. Read-only paths are in [the copied kit](../realdata/make_rehearsal.py). The rehearsal transforms the strokes into simulated strings at measured scale. Its 36 symbols distinguish o from zero, unlike UJI's merged 35-class reference task. This is a new string task using the official writer split. Exemplar reuse means that additional strings do not create additional independent writers.
* [Generation](../realdata/generate.py) trims one string from the kit path, moves it to a random printed line, and samples the camera at 120 Hz. It synchronizes simulated 48 kHz stereo sound to each observation while preserving propagation delay. It uses exact simulated camera calibration, annotation noise and missing marks. The upper band is constrained to fit the barrel. Pen length limits mark placement. Only the measured distances are necessary to solve for XY.
* [Preprocessing](../physics/rehearsal_inputs.py) fits the contact detector once. Raw lost marks are zero, flags are explicit, and interpolated tracks supply relative motion features for both arms. [Geometry](../physics/rehearsal_geometry.py) uses three calibrated rays, a unit-length pen axis and the page plane. It chooses between two candidate poses by reprojection and temporal continuity. Missing or invalid positions are interpolated. This proxy assumes the page plane during lifts too. There is no recovery of airborne height.
* [Models](../models/rehearsal.py) predict page XY on random crops, with an absolute position loss and displacement losses at lags 1 and 5. The CTC readers take only the path during estimated contact, resampled as a whole string and normalized for translation and height. The true reference uses true contact. Neither model receives letter cuts. Readers trained on their own arm's fitting outputs may learn to compensate for that arm's errors. The common noisy reader tests sensitivity to that choice. Its training noise cannot reproduce every correlated tracking error.
* [Scoring](../eval/rehearsal_gate.py) uses a paired interval across writers. The common reader and all comparisons with geometry alone are secondary. Contact RMSE pools contact frames within a run, then averages runs. Exact-string accuracy counts only zero edits. No strings are removed. The no-input guess is deliberately fixed. It is a lower reference for accuracy, with no optimized prior.
* [Replay](../ops/replay_rehearsal.py) verifies split integrity, rig ranges, the visibility convention, every method's per-string error, and the main decision from integer edit totals. The artifact digests omit prompt text and predictions. The full datasets, weights and per-clip scores stay outside Git.

To export aggregate files after a successful replay, set `CAMPAIGN` to the campaign directory printed by the launcher. Give the new report its own destination.

```bash
srun --partition=gpu --account=lab --cpus-per-task=3 --mem=8G --time=00:10:00 \
    /data/ngocnt/physcal-flow/venv/bin/python -B -m ops.export_rehearsal "$CAMPAIGN" "$CAMPAIGN/report"
```
