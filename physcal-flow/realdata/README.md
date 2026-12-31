# Recording kit

**[Readiness review and next steps](../docs/STEP2_READINESS.md)** · Use the kit for equipment checks only until the capture and validation issues are resolved.

Start with the [Linux guide](LINUX.md) and [day-one checklist](DAY_ONE.md). The [tool checks](../results/STEP2_TOOLS.md) use drawings and a phone media sample. Both real self-recording days remain open.

This kit goes with `DATA_SPEC.md`. It checks whether a recorded session is good enough to use, before anyone looks at a result.

## Files

| File | Use |
|---|---|
| `DATA_SPEC.md` | The recording standard: equipment, sessions, labels, file formats and limits |
| `print/sheet_a5.pdf`, `print/sheet_a5_left.pdf` | Writing sheet with 20 crosses, tap target and two 100 mm bars, for right-handed and left-handed writers. One new sheet per take. Print at 100% |
| `print/charuco_a4.pdf` | Board for the lens calibration. Glue it to something flat |
| `session.schema.json`, `take.schema.json` | Exact definition of the two JSON files |
| `validate_session.py` | Checks one or more sessions |
| `make_rehearsal.py` | Writes a simulated example session in the same format |
| `test_faults.py` | Tests the checker: clean sessions must pass, planted mistakes must be noticed |
| `test_result.json`, `test_result_films.json` | Results of that test |
| `make_sheet.py` | Makes the pages again |

## Start

```bash
pip install -r requirements.txt

python make_rehearsal.py --out /tmp/example          # short simulated session, no films
python validate_session.py /tmp/example              # exit code 2: nothing failed, leak review still open
python make_rehearsal.py --out /tmp/bad --fault mark_typo_2mm
python validate_session.py /tmp/bad                  # exit code 1: fails at V31
python test_faults.py                                # must end with ALL AS EXPECTED
```

A complete example with all five takes, films and scans takes several minutes and about 400 MB:

```bash
python make_rehearsal.py --out /tmp/full --full --video
python test_faults.py --films /tmp/full              # rules for real recordings, on a copy of that session
```

## What the checker says

| Word | Meaning |
|---|---|
| `PASS` | The limit is met |
| `FAIL` | The limit is not met. The next line says what to do |
| `OPEN` | A step is still to be done, for example labels or the second person's marks |
| `NOTE` | A number for the report. It never decides anything |

Exit code 0: everything passes and nothing is open. 1: something failed. 2: nothing failed, but something is open.

**When the writer is about to leave**, only `FAIL` matters. **When the session is finished**, the exit code must be 0.

## Data for the example generator

`make_rehearsal.py` needs two open datasets, both CC BY 4.0: [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) and the copying task of [DiaGraMo](https://zenodo.org/records/21236910). Their paths are at the top of the file. The checker itself needs neither.

## What the kit does not prove

It has been tested on simulated sessions only. The simulated camera, clocks, tablet and sound are simpler than real ones. The checker also believes what people enter, for example that a card was used. Expect to adjust it with the first real session, and write down every change.
