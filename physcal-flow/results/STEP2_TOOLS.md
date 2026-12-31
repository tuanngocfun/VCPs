# Step 2 · Software checks repaired and passing, physical gate open

**31 December update.** The [independent review](../docs/DEC31_AUDIT.md) added regression tests and corrected three validation defects. The expanded suite passed 163 tests, 12 clean synthetic cases, 29 planted faults and 7 film checks. The 154-test count below records the earlier run.

**No real hidden-tip clips and no participant sessions.** No new training, thresholds or study endpoints. The [Linux recording guide](../realdata/LINUX.md) covers local operation. All figures below are software checks. No result measures reading accuracy.

> **Gate 2:** `validate_session.py` ends with **exit code 0 for both days**. That includes the leak review (V42) and the second marking (V45). V30 is the important one: the filmed tip and the tablet tip must agree within 0.5 mm.

The two-day wrapper rejects simulated sessions, repeated dates, different writers, duplicated raw video/tablet digests and any failed or pending validation. A real decision requires two self sessions and a completed day-one report. The work order names 31 January 2027 as the stop date unless the hardware schedule changes.

## Local checks on 29 December 2026

| Tool | Evidence | Remaining limit |
|---|---|---|
| Linux logger, day-one & return corners | `log_tablet.py` (`0x140`/`0x143`, release row on proximity clear, `.partial` atomic publish), `touch_points.py --day-one`, `day_one.py` (D1–D9 including D9 absolute D3 limits), `check_capture.py` (103.448 Hz V14 catch, V20 `1.0 mm` / V21 `0.6 mm` max corner checks, lens mismatch, `check_line`, `aligned_audio`) | **Not tested on a physical tablet.** Static-hold gaps, same-µs timestamps, tilt axes, and real KP13300D tool codes remain hardware checks |
| Phone pre-check & calibration | `phone_check.py` (rejects 30 fps `feel-good.mov` at 120 fps target), `calibrate_lens.py` (`lens_profile.json`, pose diversity, RMS 0.2465 px on 20/5 synthetic split) | **Not tested on a real 120 fps phone lens** |
| Mark tracker & crosses | `track_marks.py` (`--order-frame`/`--m1` + `.order.json` rejecting 4 quarter-turn swaps), 40 drawn cross centers, 17,569 simulated T01 frame times | No real hands, blur, glare or finger occlusion |
| Provenance & human reviews | `provenance.py`, `labels.py`, `review_evidence.py`, `check_labels.py`, `check_gate2.py` (blocks metadata/consent tamper, duplicate raw digests, invalid V42/V45 reviews) | Real full-take human reviews pending |
| Session export & clips | `export_session.py`, `make_inputs.py`, `check_export.py`, `check_inputs.py` (shared `decoded_timeline()`, AI consent/original/order-frame guards, 20 local T01 clips) | 1-sample AAC tolerance, pause-only split, 10-bit HDR and unmarked `T03` remain open before real sessions |
| Test suites | `pytest` (bare and `python -m pytest`, with `pythonpath = .` in `pytest.ini`): **154 passed**, 0 collection errors. `test_faults.py` refreshed: **12 clean seeds + faults (`ALL AS EXPECTED`, including `reviewers_saw_ink` triggering `"tip or ink reported"`)** and **`--films` (`ALL AS EXPECTED`)** | No real recordings or predictions scored |

## Recheck

Run `bash slurm/check_recording_tools.sh` from the project root on the configured host, or run `pytest -q -p no:cacheprovider` directly using `/data/ngocnt/physcal-flow/venv/bin/pytest`. The two Python environments are separate. The movie tests use the local read-only `full_v5` rehearsal and `feel-good.mov` fixtures. The latter stays local, as specified by the work order. No new data is downloaded. Private outputs stay in a fresh experiment directory. Logs from the 28 December audit are in `/home/ngocnt/experiments/2026-12-28_physcal-tools/logs`, and pruned 29 December QA logs are in `/home/ngocnt/experiments/2026-12-29_physcal-capture-qa/logs`.

The next measurements are real marking noise, lost marks, synchronization errors, pen angles and sound during lifts. They remain unknown until the hardware checks and recordings exist.
