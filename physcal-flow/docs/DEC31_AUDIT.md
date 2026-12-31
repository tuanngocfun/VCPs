# PhysCal evidence review · 31 December 2026

**Use the dice lab to examine simulated motion. Keep the handwriting hardware gate open.** The two experiments answer different questions. Neither has established accuracy on hidden objects in physical recordings.

## What the two reviews established

| Review | Rechecked evidence | Interpretation |
| --- | --- | --- |
| Claude Opus, through `75619cb` | The [frozen rule](STEP1_PROTOCOL.md) predates the [result](../results/REHEARSAL.md). Averaging the 20 [writer differences](../results/rehearsal/writers.csv) gives 4.167 percentage points, with a paired 95% interval of 3.339–4.994. | The five-point criterion failed. A positive improvement was insufficient. The interval treats three trained model pairs as fixed. The code and document licenses added in that revision do not grant rights to publish recordings. |
| Claude's training check, `9d373a9` | On eight development writers, the [four matched seeds](../results/rehearsal/training_length.json) gave a 3.646-point gain at 1,600 updates and 1.906 at 8,000. | The [learning-rate schedule](../models/rehearsal.py) also stretched. This establishes sensitivity to training procedure. It cannot quantify how much of the held-out gain would disappear, prove convergence, or select the best model for a new camera. |
| Gemini Neon, `87b2a4c` | The [capture checks](../results/STEP2_TOOLS.md) cover original-file verification, review coverage, timing and several planted faults. The [return-corner checks](../realdata/validate_session.py) use 1.0 mm tablet and 0.6 mm camera maxima alongside 0.5 and 0.3 mm medians. | The handoff reports that two of twelve clean synthetic fixtures failed the earlier camera maximum. Neon revised the maximum after observing those fixtures. The resulting twelve passes are regression evidence. Estimate false rejection on independent recordings before treating these limits as validated. |

The [hardware checklist](STEP2_READINESS.md) still applies. Verify native 120 fps timing, audio continuity, physical band order, Linux pen reporting and calibration on the intended equipment. A second AI opinion cannot replace the two people reviewing a hidden take. The [scorer](../realdata/score.py) excludes self sessions. Resolve ambiguous or skipped strings and the unmarked T03 workflow before pilot enrollment.

## Defects reproduced and repaired in this revision

* **V20 and V21 calibration.** The validator trusted the CSV split. Relabeling seven held-out points as fitting points in a copy of synthetic T01 left one test point. V20 still passed and reported 0.125 mm for both median and 95th percentile. Both calibration paths now check the [printed IDs and prescribed 12/8 split](../realdata/touch_points.py) before fitting. The tablet expects four return corners and the camera expects 20 return points. The original five fixture takes retained 4, 20, 20, 20 and 20 segmented strings.
* **V14 timing.** A pressure release 21 ms after the last pressed sample gave zero logger gaps, even though validation counted one. The [logger](../realdata/log_tablet.py) now checks through release. The exact 20 ms boundary remains valid.
* **V60 exclusions.** The label checker treated `not_skipped` as a skip and accepted missing pair IDs. A repeated member could overwrite a previous one. [Validation](../realdata/validate_session.py) checks pair membership, and validation and scoring now share an [exact flag parser](../realdata/review_evidence.py). This does not solve how to assign boundaries when a writer actually skips a prompt.

## What the dice simulation can show

The [archived dice experiment](review_track_b.md) tested release information on simulated drops. At 32 draws, the release lookup scored **0.6570 vs 0.6775** for the flow on the corrected MuJoCo solver and **0.6342 vs 0.6590** on the event solver. Lower multiclass Brier score is better. Correcting the initial spin convention changed [916 of 1,500 paired outcomes](../results/review/paired_diagnostics.json). That is sensitivity to a modeling choice, not a physical error rate.

The browser cup experiment has different forcing, contacts and initial uncertainty. Its face frequencies describe simulated trials under the chosen assumptions. A single matching reveal cannot validate prediction. For a predictive test, freeze the input cutoff and forecast before each independent reveal, retain unsettled trials and report their frequency, then compare the six probabilities against uniform and a simple baseline using paired Brier differences across independent shakes. Never count perturbations of one shake as independent recordings.

## Reproduce the checks

From `physcal-flow`, use the project test environment for pytest and the recording-kit environment for the standalone capture checks.

```bash
python -B -m pytest -q -p no:cacheprovider tests/test_recording_acceptance.py tests/test_recording_tablet.py tests/test_review_evidence.py tests/test_recording_lists.py
python -B realdata/check_capture.py
```

The numerical cross-check below needs only the committed summary files and SciPy. It does not retrain or tune any model.

```python
import csv, json, math, statistics as st
from pathlib import Path
from scipy.stats import t

p = Path("results/rehearsal")
g = [float(r["gain_pp"]) for r in csv.DictReader((p / "writers.csv").read_text().splitlines())]
radius = t.ppf(.975, len(g)-1) * st.stdev(g) / math.sqrt(len(g))
print(len(g), st.mean(g), st.mean(g)-radius, st.mean(g)+radius)
runs = json.loads((p / "training_length.json").read_text())
for steps in (1600, 8000):
    paired = [r for r in runs if r["updates"] == steps and r["seed"] in range(201, 205)]
    print(steps, st.mean(st.mean(r["p0"])-st.mean(r["p1"]) for r in paired))

p = Path("results/review")
for r in csv.DictReader((p / "scores_b.csv").read_text().splitlines()):
    if r["split"] in ("fresh_s2", "fresh_s3") and r["group"] == "all" and r["model"] in ("rank_height", "fmpe"):
        print(r["split"], r["model"], r["brier"])
overall = json.loads((p / "paired_diagnostics.json").read_text())["by_release"]["overall"]
print(overall["face_pairs"]["legacy_vs_s2"]["flips"], overall["n"])
```
