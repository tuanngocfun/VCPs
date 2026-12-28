# Step 2 · Tool checks complete, physical gate open

**No real hidden-tip clips and no participant sessions.** No new training, thresholds or study endpoints. The [Linux recording guide](../realdata/LINUX.md) covers local operation. All figures below are software checks. No result measures reading accuracy.

> **Gate 2:** `validate_session.py` ends with **exit code 0 for both days**. That includes the leak review (V42) and the second marking (V45). V30 is the important one: the filmed tip and the tablet tip must agree within 0.5 mm.

The two-day wrapper rejects simulated sessions, repeated dates, different writers and any failed or pending validation. A real decision requires two self sessions and a completed day-one report. The work order names 31 January 2027 as the stop date unless the hardware schedule changes.

## Local checks on 28 December 2026

| Tool | Evidence | Remaining limit |
|---|---|---|
| Linux logger and calibration touches | Synthetic report parsing, gap and dropped-event handling, contact order, bar scale and repeated corners | **Not tested on a physical tablet.** No claim about the requested pen or driver |
| Prompt lists | 469 NGSL entries, with 100 reserved and 369 for the main study. Generated self lists using 12,180 six-letter dictionary entries. Tested stage separation, order and twin rules | A finite spelling list cannot reject every possible word |
| Lens | 20 rendered views for fitting and 5 held out. RMS 0.2465 px on held-out views | **Not tested on a real lens** |
| Crosses | 40 drawn centers across two images, each within 1 px per axis. Incorrect approval code rejected | Human confirmation required on real sheets |
| Mark tracker | All 17,569 simulated T01 frame times matched. All three bands found on every drawn frame. Median distance to noisy reference marks 0.595 px, 95th percentile 1.233 px | No real hands, blur or occluding fingers. Confidence is a heuristic |
| Session export | All 77,344 timestamps and all five WAV files matched the synthetic fixture exactly. Every one of 84 item bounds used first and last pressure samples with 50 ms margins. Largest deviation from continuous simulation 5.15 ms | The fresh recording-day export had zero failures and open human checks |
| Phone import | Independent decoding of all 388 frames of the local Dex-Writing test movie matched the emitted timestamps. Stored size 1920×1080, rotation −180°, intervals 31.67–35.00 ms | One existing phone file, solely a media test. No footage redistributed |
| Clips | Verified 20 local T01 clips with synchronized audio and relative frame times. Median middle-tap residuals 1.106 ms for video and 1.561 ms for sound. Eight taps matched in each of three groups for each clock | Continuous card coverage was known from the drawing. Real coverage requires review |
| Guard checks | Rejected an overlapping neighbor, taps, interrupted card coverage, edited frame labels as clock input, missing AI permission, altered raw files and an attempted simulated two-day gate | No uploads. No human review synthesized for real sessions |
| Scoring | Made-up answers, refusals, dropped twins, consent eligibility and known paired intervals. 118 project tests passed, plus separate OpenCV checks | No real predictions scored |

## Recheck

Run `bash slurm/check_recording_tools.sh` from the project root on the configured host. The two Python environments are separate. The movie tests use the local read-only `full_v5` rehearsal and `feel-good.mov` fixtures. The latter stays local, as specified by the work order. No new data is downloaded. Private outputs stay in a fresh experiment directory. The original check logs are in `/home/ngocnt/experiments/2026-12-28_physcal-tools/logs`.

The next measurements are real marking noise, lost marks, synchronization errors, pen angles and sound during lifts. They remain unknown until the hardware checks and recordings exist.
