# Step 2 · Linux self-recording guide

**Equipment checks only.** Start with the [phone check and required software repairs](../docs/STEP2_READINESS.md#a-before-counting-either-recording-day). Hold formal visits until those checks and D1–D9 pass. The tablet logger has not been tested on hardware. The lens, paper-cross and three-ring methods have only seen drawings. The real phone fixture tested timing and orientation only. See the [test report](../results/STEP2_TOOLS.md).

Record only yourself at this stage. Use the supplied synthetic task, with unrelated names, documents, other people and speech out of frame and sound. Never record personal messages, signatures or real credentials. Follow [the standard](DATA_SPEC.md) for the rig, consent, storage, repeat rules and eligibility for any future study. These tools work offline and do not upload anything.

## 1. Prepare the recording computer

Use a private directory outside Git. Keep a second copy separately. Run the following from `realdata/` on the recording computer. Python 3.12 and the [pinned packages](requirements.txt) were used for the film tests. The Linux logger needs only the Python standard library and read access to the selected pen input device.

```bash
umask 077
mkdir -p "$HOME/physcal-private"
base="$HOME/physcal-private"
python3 -m venv "$base/env"
source "$base/env/bin/activate"
python -m pip install -r requirements.txt
ls -l /dev/input/by-id/
```

Before buying equipment if possible, film a short private test of the blank sheet with a few loops and no identifying content. Use the intended locked mode with audio. Transfer the original file without editing, then run the diagnostic in the private environment.

```bash
python phone_check.py "$base/phone-test.mov" --fps 120 --work "$base"
```

Exit 1 or an error requires investigation. Exit 0 covers decoded timing, source sound rate and raster size only. Inspect focus, exposure, lens lock, actual cross visibility, band order and motion blur separately. Follow the [phone checklist](../docs/STEP2_READINESS.md#a-before-counting-either-recording-day). Do not count the diagnostic as a visit.

Identify the tablet's stylus event device. Set `pen` to its device path. The logger checks for absolute X, Y, pressure and a pen tool. Start with the pen away from the tablet, then use Ctrl-C to finish. Keep unrelated input devices inaccessible. Never change global device permissions.

```bash
python log_tablet.py "$pen" "$base/D1.csv"
```

Use the final paper and ink refill for the [nine acceptance checks](DATA_SPEC.md#4-day-one-test-tablet-and-pen-before-anything-else). Record the measured results in a private copy of [the blank report](DAY_ONE.md). Fill the JSON block including the actual model and driver strings from the intended session. The checker evaluates the reported measurements and operator sign-off. Inspect every supporting log yourself. For D3 and D9 use two separate logs of exactly 20 holds. Set `horizontal` and `vertical` to the measured lengths of the two printed bars in mm. Retape for D9 after at least an hour.

```bash
python touch_points.py "$base/D3.csv" "$base/D3_crosses.csv" --day-one --bars-mm "$horizontal" "$vertical"
python touch_points.py "$base/D9.csv" "$base/D9_crosses.csv" --day-one --bars-mm "$horizontal" "$vertical" --baseline "$base/D3_crosses.csv"
python day_one.py "$base/DAY_ONE.md"
```

D9 compares matched held-out residuals after a separate 12-point fit on each sheet. Preserve both point sets. Do not start the two sessions until D1–D9 are satisfactory.

## 2. Prepare each visit

Print [the right-handed sheet](print/sheet_a5.pdf) or [the left-handed sheet](print/sheet_a5_left.pdf) at 100%, one fresh sheet per take. Measure the actual horizontal and vertical bars in millimetres. Print the [lens board](print/charuco_a4.pdf) flat and use the final locked camera mode. Film 25 distinct board angles. Pick one steady stored frame per angle, in recording order. Put the indices into a 25-element Bash array named `indices`. Pixel coordinates always use the stored raster. Ignore rotation flags.

```bash
python calibrate_lens.py "$base/board.mov" "$base/intrinsics.json" --frames "${indices[@]}" \
    --phone-model "$phone_model" --lens-id "$lens_id" --fps 120
```

Set `phone_model` and `lens_id` to stable names for the phone and physical lens. Use the actual locked frame rate. The first 20 views fit intrinsics. The last five test reprojection with a 0.5 px RMS limit. Copy the JSON object to `camera.intrinsics`, enter the same `camera.phone_model` and `camera.lens_id`, and preserve the profile and original board video. Recalibrate when changing camera mode.

Use the same pseudonymous writer ID on both days, with separate visit IDs and output paths. Supply the NGSL 1.2 research CSV and a large UTF-8 English dictionary with one entry per line. Omitting `--dictionary` uses the system Vim English spell list. Keep the same sources across visits. The source hashes and seed are saved privately. NGSL 1.2 is credited in the generated manifest under CC BY-SA 4.0.

```bash
visit=W001_S01
work="$base/$visit"
raw="$work/source"
mkdir -p "$raw/T00" "$raw/T01"
cp "$base/intrinsics.json.profile.json" "$raw/lens_profile.json"
python make_prompts.py --stage self --writer W001 --session S01 --seed 20261228 \
    --ngsl "$ngsl" --dictionary "$dictionary" --out "$work/lists"
cp "$work/lists/T00.csv" "$raw/T00/prompts.csv"
cp "$work/lists/T01.csv" "$raw/T01/prompts.csv"
```

Print only the two text files. Keep them off camera and do not read them aloud. On day two use S02 in both the visit and prompt command. Fill out `source/session.json` using the [session schema](session.schema.json), stage `self`, and a truthful UTC timestamp. Copy the completed day-one report to the filename in `tablet.acceptance_report`. Supply each `Txx/take.json` per the [take schema](take.schema.json). Record the quiet interval using the tablet computer’s monotonic clock. The command `python -c "import time; print(time.monotonic_ns())"` reads it in nanoseconds. Do not invent values for unmeasured quantities.

## 3. Capture T00, then T01

Follow the full [take sequence](DATA_SPEC.md#5-one-session-step-by-step). T00 is open with four strings. T01 uses a physical card and 20 strings. Both have three dark bands on a light barrel. Before writing, include a steady setup frame with all three bands visible and identify the band nearest the tip. Keep the grip consistent throughout the take. Identical rings cannot reveal a complete end-for-end flip. Write down the left column first, then the right column. T00 uses the first four lines of the left column. Keep the original phone file, with audio, as `video.mov` or `video.mp4`. For each take run the logger first. Touch C00–C19 in order for one second each. After the phone stops, touch C00, C04, C15 and C19 in that order. Lift completely between touches. Finish the logger after the last lift.

```bash
take=T00
python log_tablet.py "$pen" "$raw/$take/tablet.csv"
python touch_points.py "$raw/$take/tablet.csv" "$raw/$take/touch_points.csv" \
    --bars-mm "$horizontal" "$vertical"
```

Repeat for T01. The logger records kernel monotonic report timestamps and the arrival time of each read batch. It preserves the driver's pressure and optional distance. A dropped event, repeated timestamp or contact gap over 20 ms makes the log unsuitable. Failed or interrupted captures can leave a `.partial` file. Preserve it for diagnosis and start a fresh capture directory. Never rename a partial file to complete it. Preserve failed attempts. Calibration uses the middle portion of each held touch. Verify the order and printed scales.

```bash
day="$work/day"
python export_session.py session "$raw" "$day"
python validate_session.py "$day"
```

The exporter preserves the movie, extracts original presentation times and 48 kHz audio, finds the three tap groups, and splits pressure runs at pauses longer than 1.2 s. Leave about two seconds between strings. It checks each chunk against the expected column and line and pads the first and last contacts by 50 ms. This catches some compensating splits and merges. Repeat an ambiguous take under the recording standard. Verify every boundary against the scan. Exit 2 means some later reviews remain open. Resolve any exit 1 before ending the visit.

## 4. Labels and the two-day decision

Keep the day export untouched. Make a separate editable copy for labeling. Keep automatic tracks and approval previews outside both session directories. For each take choose stored frame indices with the card away before and after writing. Enter approximate centers of C00, C04, C15 and C19 as eight alternating u,v numbers in the `corners` array. Inspect all 20 IDs on both overlays. Use the printed approval code only after that inspection. Set `order_frame` to a clear setup frame before writing and `m1_u`, `m1_v` to the centre of the tip-nearest band in stored pixels. The point identifies physical order only. Never use labels from a writing frame.

```bash
cp -r "$day" "$work/edited"
take=T00
src="$day/$take"
dst="$work/edited/$take"
python find_crosses.py extract "$src/video.mov" "$work/$take-stills" --frames "$before" "$after"
python find_crosses.py propose "$work/$take-stills" "$work/$take-preview" \
    --corners "${corners[@]}" --bars-mm "$horizontal" "$vertical"
python find_crosses.py confirm "$work/$take-preview" "$dst/camera_points.csv" --reviewed "$code"
python track_marks.py "$src/video.mov" "$work/$take-tracks.csv" --view A \
    --order-frame "$order_frame" --m1 "$m1_u" "$m1_v"
python labels.py start "$src/frames.csv" "$work/$take-tracks.csv" "$work/$take-draft.csv"
```

Use the correct movie suffix. Retain the `.order.json` file beside the automatic CSV for the clip builder. Follow the [private playback and repeat-mark instructions](REVIEWING.md). Replace only the blank `frames.csv` in the edited copy with the draft. Review uncertain frames and the required random sample. Add tip labels only in T00. Complete the second independent marking, scan, checked transcriptions, flags and T01 leak review per [section 6](DATA_SPEC.md#6-labels). Repeat the labeling commands for T01. No tool supplies human approvals. For self-study, a second marking by the same operator at least a week later measures repeatability. V42 still requires two viewers.

```bash
python labels.py finalize "$work/edited" "$work/final" --original "$day"
python validate_session.py "$work/final/edited"
python check_gate2.py "$base/W001_S01/final/edited" "$base/W001_S02/final/edited" \
    --originals "$base/W001_S01/day" "$base/W001_S02/day"
```

Finalization makes a separate copy and archives the previous checksum list outside it. Keep the original day export separately protected. Finalization checks its manifest and compares all acquisition fields, permission flags, item identities, boundaries and frame times. The gate rejects identical movie or tablet content across takes and visits. The gate requires distinct UTC dates, distinct visit IDs, the same writer and two validator exits of zero. Preserve the prior manifests. An open or failed check blocks progression.

## 5. Offline clip and scoring tools

For a validated marked take, a reviewer records continuous card coverage in a private JSON file with `video_sha256` and `card_present_pts_ns`, a list of two-element arrays of integer start/end times in the original movie clock. Record separate intervals for any interruption. Determine actual coverage by viewing the movie. The program checks the review against the movie hash. It cannot establish physical coverage on its own.

```bash
python make_inputs.py "$work/final/edited/T01" "$work/T01-tracks.csv" \
    "$work/card-review.json" "$work/local-clips" --mode local
```

Use unedited tracking output for synchronization. The outer tap groups fit the clocks and the middle group tests them. Each item gets another 250 ms on both sides. Overlap with other items, tap groups or unconfirmed card coverage rejects the take. Keep `PRIVATE.csv` separate. Local clip folders contain the movie and calibration only. AI-mode preparation requires explicit external AI consent and leak review and omits the calibration. Self and rehearsal sessions cannot use AI mode. A future pilot or main session also requires full validation, `--original` pointing to the retained export and `--permission` pointing to the current, separately maintained decision outside both copies. The permission JSON needs the SHA-256 digest of the original SHA256SUMS file in `original_sha256`, the named `service`, boolean `research_use` and `external_ai_upload` set to true and `withdrawn` set to false. The operator must obtain this directly from the authorized permission record, check the named service, record withdrawals immediately and protect that record. File comparison alone cannot establish consent or freshness. Nothing is transmitted. Neither the tracker nor this clock pipeline supports unmarked T03. No study model is trained here.

`score.py` is for separately validated pilot or main sessions only. Supply a CSV headed `writer,take,item_id,method,run,prediction`. Use methods `p0,p1` for the fixed network runs and `clip,path` for three runs each in eligible sessions. Number runs from 1. Leave refused predictions empty. A missing answer counts as full error. Use `python score.py --answers "$answers" --network-runs 3 "${sessions[@]}"` with a frozen run count and one folder per writer. The current two questions use 97.5% paired t intervals. The self sessions never enter a score.
