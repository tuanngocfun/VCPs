# Recording standard: a hidden pen with a measured truth

Version 1.0 from 27 December 2026, with recording checks and study design clarified on 29 December. The kit includes printable sheets, file schemas, a checker and a generator for a simulated session.

**How sure is each number?** Limits marked **[calc]** come from my own calculations with real handwriting and a simulated camera. Limits marked **[choice]** are design choices. Linked numbers come from the linked page. No limit here has been tested on real recordings yet. The first real recording does that.

## 1. What is missing, exactly

One recording must contain all of this at the same time:

1. **Video** of a real pen whose tip and ink are hidden by a real card.
2. **Sound** from the same phone.
3. **The true tip position** in millimetres with its time, from a pen tablet under the paper.
4. **Known text**, half of which nobody can guess.
5. **Several writers**, each used either for development or for the final test, never both.

I found no public dataset with all five after one day of searching. The closest is a [University of Rijeka study](https://pmc.ncbi.nlm.nih.gov/articles/PMC11991618/) with 60 people, but it used a stylus on glass, and access needs a signed confidentiality agreement.

![What one session looks like](figures/example_session.png)

### How accurate must it be?

Start from the goal: a letter must stay readable.

![Reading against shape error](figures/legibility.png)

- **Shape error** has one meaning in all files: shift the written string to fit best, then take the root mean square distance between the two paths.
- **Target: at most 0.5 mm of shape error [calc].** Real letters are read 93% of the time with a perfect path, 87 to 90% with 0.5 mm, and 77 to 85% with 1 mm. There, each letter was shifted by itself. The checker shifts a whole string, which is stricter.
- **A shifted word is still readable.** A wrong pen length or a turned camera mostly shifts the word. This spoils claims in millimetres but hardly affects reading.
- **Poorly located marks bend the letters.** So finding the pen marks to within one pixel matters most for reading.

![Error budget](figures/error_budget.png)

## 2. What to buy or borrow

| Part | Choice | Why, and what is still unproven |
|---|---|---|
| Pen tablet | Wacom Intuos Pro M, model **PTH-660**, connected by USB. [Used, ¥12,800](https://iosys.co.jp/items/pcgoods/pentablet/intuos_pro_medium_pth-660_k0/412475) on 27 December 2026 | [200 samples per second, 224 × 148 mm active area](https://files.bbystatic.com/RHnCuObmziv1rtitnEaIHw==/f877bff3-bdbd-41a0-9b1a-8845dc386770.pdf). A5 paper fits |
| Pen with real ink | **Wacom Ballpoint Pen KP13300D**. [$29.99](https://www.beachcamera.com/products/wacom-kp13300d-ballpoint-pen) on 27 December 2026 | [Works only with PTH-660 and PTH-860](https://estore.wacom.com/en-au/wacom-ballpoint-pen-for-wacom-intuos-pro.html), so not with newer tablets. **It is missing from the [Linux pen list](https://raw.githubusercontent.com/linuxwacom/libwacom/master/data/wacom.stylus). Test it on day one** |
| Fallback | Linux-verified fallback chain: (1) check `evtest` tool codes (`0x140–0x143`); (2) `KP13200D` Finetip or bundled Pro Pen 2 (`KP-504E`) on 2-ply carbonless NCR paper taped to PTH-660; (3) used Intuos 4/5 or Pro Gen-1 (`PTK-640`/`PTH-651`) + `KP-130` (in Linux `wacom_wac.c`); (4) Huion Note X10 ([¥12,700, pre-order, ships from 15 January 2027](https://huionjp.base.shop/items/88987909), streaming over USB while writing unproven) | Never attach the magnetic Paper Clip / Paper Mode on PTH-660. Wrap the black upper barrel in matte white tape for marked takes. Any substitute must pass D1–D9 |
| Phone | Any phone that records at least 1080p at 120 frames per second with a 2x lens, locked focus and locked exposure | See section 3 |
| Small parts | Tripod, stiff matte card, two stops for the card, paper tape, calipers, steel ruler, bright flicker-free lamp, A5 paper (80 g/m²) | |

Buy the pen and tablet together. One is useless without the other.

**Precedent for ink on paper over a tablet:** [OpenHandWrite](https://arxiv.org/pdf/2509.05335) used a Wacom ink pen on paper fixed to an older Intuos Pro at 200 samples per second. It detected the pen in the air up to 3 mm above that tablet.

**If no tablet works**, you can still record the same sheets without one and use the scanned ink as the reference. Both main questions survive, but every claim in millimetres and about pen lifts is lost. That is a different, weaker study. It needs its own protocol, and the checker does not cover it.

## 3. The rig

![The recording rig](figures/rig.png)

Coordinates: the origin is the centre of the writing box, x points to the writer's right, y points away from the writer, z points up, all in mm. Angles around the page are counted from the writer (0°) anticlockwise seen from above, so 90° is the writer's right.

| Item | View A (main) | View B (webcam-like) |
|---|---|---|
| Camera height angle | 35° | 25° |
| Camera direction | 225°, opposite and to the writer's left | 180°, straight opposite |
| Distance to the page centre | 50 cm | 50 cm |
| Phone held | upright | sideways |
| Card: distance from the page centre | 90 mm: on the dashed line printed on the sheet | 90 mm: 16 mm beyond the far edge of the sheet |
| Card: ends of the top edge, x and y | (−127, 0) and (0, 127) | (−90, 90) and (90, 90) |
| Card: top edge above the page | **100 mm** | **65 mm** |

- **The card is 180 mm wide and stands on the camera's side.** The writer sees the page as usual. Measure both ends of its top edge with the steel ruler and write them into `take.json`.
- **The card heights are calculated, not guessed [calc].** With these heights, the card hides the tip at all 91 positions I tested, and all marks stay visible in at least 99.8% of the cases. In view A, a 90 mm card already leaks at the edge. The calculation has no hand in it, so real clips still need the leak review.
- **Left-handed writer:** mirror everything and use `sheet_a5_left.pdf`. View A moves to 135°.
- **Why not from the side?** Seen side-on, small marking errors turn into large tip errors. The checker rejects a side-on view A.

### The pen

- Put **three thin marks** around the barrel, centred **75, 102 and 128 mm** from the tip. The sister pen of the same series is [132.6 mm long without its cap](https://files.bbystatic.com/RHnCuObmziv1rtitnEaIHw==/f877bff3-bdbd-41a0-9b1a-8845dc386770.pdf), so the last mark sits just below the end. Measure your own pen first.
- **Why three?** With two marks the camera sees two possible pen positions, about 2 cm apart on the page, and picks the wrong one about half the time. With three marks it is wrong in about 5% of frames at 1 px of marking noise and 1% at 0.5 px **[calc]**.
- **A steep pen is harder.** Among 60 real writers the usual angle above the page was 51°, and 7 of them held the pen steeper than 60°. For 6 of those 7, marks found to within 1 px no longer give the 0.5 mm target **[calc]**. At that noise a camera at 25°, 45° or 55° was worse overall. Keep these people and report their angle.
- **One camera cannot measure how high the pen is lifted.** In view A the error is about 9 mm with 0.5 px of marking noise and 18 mm with 1 px **[calc]**. Take pen lifts from the tablet, and never claim an air path from one camera.
- Write with your normal grip and check that your hand leaves all three marks visible.

### Phone settings

| Setting | Value |
|---|---|
| Size and speed | 1080p at 120 frames per second at least. 4K at the same speed is better if the phone has it |
| Sharpness | At least 5 pixels per mm at the page centre (2x lens at 50 cm) |
| Shutter | 1/1000 s. Never slower than 1/500 s |
| Locked for the whole session | focus, exposure, white balance, lens |
| Switched off | stabilization, HDR, slow-motion playback, sound enhancement, automatic gain |
| Sound | 48 kHz, uncompressed if the app allows it |
| Phone | flight mode, more than 20 GB free, started by remote or timer without touching it |

![Which phone mode](figures/phone_choice.png)

With marks found to within 1 px, 1080p at 120 frames per second and 4K at 60 are about equal (83% and 85% of letters read **[calc]**). I still ask for 120, because fast writers lose more at 60 (left chart).

**One rule for pixel coordinates:** decode the video without applying its rotation flag, and use that stored frame everywhere, including the lens calibration. Then one lens profile serves both views.

**Never compute time as frame number divided by 120.** Use the time stamp stored with each frame. In [one study](https://protyposis.net/files/mmm2015-timedrift-cameraready.pdf) of older devices, sound and video clocks drifted by up to 417 and 554 parts per million. Over five minutes, 554 ppm is 166 ms.

## 4. Day one: test tablet and pen before anything else

Use the final paper and tape. No volunteer until all of these pass.

| Test | How | Pass [choice] |
|---|---|---|
| D1 Ink and signal together | Write for 60 s on paper taped to the tablet | Ink and data both continuous, no dropped-event message |
| D2 Speed | Draw circles for 60 s | At least 190 intervals/s over elapsed consecutive contact time, strictly increasing timestamps, no gap over 20 ms while touching |
| D3 Position | Touch the 20 printed crosses. Fit on 12, test on 8 | Unused crosses: median ≤ 0.5 mm, 95% within 1.0 mm |
| D4 Tilt | Touch 5 crosses with the pen upright, then leaning 30° in four directions | Median shift ≤ 0.5 mm, largest ≤ 1.0 mm |
| D5 Light touch | Draw 30 very light 10 mm strokes | The tablet catches at least 29 inked strokes |
| D6 False touch | Hold the pen 1 to 3 mm above the paper for 30 s | No contact recorded |
| D7 Height | Hold the pen on card stacks of 1, 2, 3 and 5 mm | Write down the highest one with a signal. The sister pen is specified at [5 mm](https://files.bbystatic.com/RHnCuObmziv1rtitnEaIHw==/f877bff3-bdbd-41a0-9b1a-8845dc386770.pdf), and paper reduces that |
| D8 Taps | Tap 20 times on the red circle from 1 to 2 cm height | At least 18 taps have a sample in the air within 12 ms before the first contact. Otherwise tap more slowly |
| D9 Repeat | Repeat D3 after one hour and after taping again | Median change ≤ 0.3 mm |

Save the results as a short report. Every session folder gets a copy, and `session.json` names it.

## 5. One session, step by step

**Once per phone setup:** film the lens board (`charuco_a4.pdf`) from 25 angles in the exact video mode you will use. Fit the lens on 20 views and test it on the other 5. The test error must be at most 0.5 px.

**Once per session:** measure all three marks from the tip with calipers, three separate times. The readings must agree within 0.1 mm. Measure again after every refill change. Also measure both 100 mm bars on a printed sheet. If the printer changed the size, scale all printed coordinates by what you measured.

**The strings to write** are on a printed list beside the writer, **outside the picture**. Nobody says a string aloud, because the phone records sound.

### Every take

Each take uses **one new sheet**, printed at 100%.

1. Use lines from top to bottom in the left column first, then the right. T00 uses the first four lines in the left column. Tape the sheet to the tablet. Start the tablet log. Touch all 20 crosses with the pen, one second each.
2. With the card away, start the phone and keep everything still for 3 s. This films the crosses.
3. Put the card in its place (not in T00). Keep silent for 3 s with the pen away from the page.
4. **Tap the red circle 8 times.** Lift 1 to 2 cm each time and leave uneven gaps between 0.4 and 1.2 s. An extra tap does no harm. At least 6 per group must be found.
5. Write the first half of the strings, one on each printed line. Lift the pen and pause about 2 s after each one.
6. Tap 8 times again, in a different rhythm.
7. Write the second half.
8. Tap 8 times again, then 3 s of silence with the pen away.
9. Remove the card and keep still for 3 s. Stop the phone.
10. Touch the 4 corner crosses again. Stop the tablet log.
11. Copy the files, write `RAW_SHA256SUMS` (section 7) and **run the checker before the writer leaves**. Nothing may say `FAIL`. `OPEN` is fine at this point: it marks work that comes later, such as labels.

A take that fails may be repeated once, before anyone sees any model output. Move the failed one to `failed/` and write down why it failed.

**Why the taps?** The phone's picture, the phone's sound and the tablet have three separate clocks. Each tap shows up in all three. The clocks are aligned on the first and last group. The middle group is never used for fitting, so it measures the real remaining error.

### The five takes of one writer

| Take | Card | View | Marks on the pen | Strings | Purpose |
|---|---|---|---|---|---|
| T00, always first | no | A | yes | 2 pairs | Proves the truth: filmed tip against tablet tip |
| T01, T02 | yes | A | yes | 8 pairs + 4 digit strings in each | **Main result** |
| T04 | yes | B | yes | 10 pairs | Webcam-like position |
| T03, always last | yes | A | **no** | 10 pairs | Real pens have no marks |

That makes 80 scored strings per writer: 36 words, 36 shuffled strings and 8 digit strings. Every second writer records T04 before T01 and T02. For T03, take the marks off, or use a second pen of the same model.

### The strings

- Six characters each, lower case, letters not joined, normal size. The sheet has 20 lines: ten rows in two columns.
- **A pair is a word and the same six letters shuffled**, for example `planet` and `tnlaep`. Same letters, same length, so only the predictability differs. The shuffled string must differ from the word in at least four places and must not be a word itself. Check it against a large English dictionary. The short word list below is not enough: `silent` can turn into `listen`.
- **Word list:** the six-letter words of the [New General Service List 1.2](https://www.newgeneralservicelist.com/new-general-service-list) (2,809 common English words, CC BY-SA 4.0). I counted 469 of them. Set aside 100 for training and pilot, and use the others only in the main study.
- **Digit strings** are six random digits. Never use a real PIN, date or phone number.
- Every writer gets a different random selection in a random order. A word never stands next to its shuffled twin.

## 6. Labels

| Label | Who or what provides it | Never |
|---|---|---|
| Tip position while touching | Tablet, converted to page mm | Correct it to match a video or a model |
| Tip position in the air | Tablet, only up to the height found in D7 | Fill gaps by guessing. Leave them empty |
| Contact | Tablet pressure above zero | Use sound as truth |
| Written text | The prompt, corrected by a person looking at the scan | Let a recognition model decide |
| Marks on the pen | A tracking tool first, then a person checks | Show the tablet path to that person |
| Tip in the video | A person, **in T00 only** | Place it where it "should" be in a hidden take |

**These mark labels are for checking the rig only.** The scored methods must use the raw output of the tracking tool. Otherwise a person has done part of their work.

### Marking guide

| Situation | What to do |
|---|---|
| Normal mark | Click the centre of the ring, midway between both barrel edges |
| Blurred mark | Click the middle of the streak |
| Partly covered by the hand | Mark it only if both barrel edges are visible at the ring. Otherwise set visibility 0 |
| Out of the frame or hidden by the card | Visibility 0 and empty coordinates. Never guess |
| Tip in T00 | Click the point where the ball touches the paper |
| Take without marks | Click only the top end of the pen, in the columns of mark 3 |
| Written text differs from the prompt | Write what is on the paper. Keep the prompt unchanged |
| Crossed-out or unreadable character | Write `?` for it and add the flag `unclear` |

**How many frames?** In every take, a person checks 40 random frames with the pen writing, plus every frame where the tool is unsure, and sets `checked` to 1 for them. In T00, a person also marks the tip in at least 100 frames, at least 10 in every string.

**Second person:** marks at least 20% of the checked frames again, including the tip in T00, without seeing the first result. The median difference must be at most 2 px. If it is larger, improve this guide and mark both sets again. Any colleague can do this. For your own test sessions, you may do it yourself at least a week later, but call it repeatability, not agreement.

**Leak review:** two people privately watch the original hidden take locally per [REVIEWING.md](REVIEWING.md) and inspect at least 5 items each before any clip is cut or released, looking for the tip or fresh ink. One visible tip fails the take.

## 7. Files

```text
/data/ngocnt/physcal-real/
  W001_S01/
    session.json            phone, lens, tablet, pen, paper, consent flags
    lens_profile.json       calibration, mode, lens ID, board movie digest and chosen frame numbers
    day_one_tests.md        measured D1 to D9 results and operator sign-off
    RAW_SHA256SUMS          written before the writer leaves, never changed
    SHA256SUMS              written when the labels are finished, covers every file
    failed/                 takes that had to be repeated
    T00/ T01/ T02/ T03/ T04/
      video.mov             raw: original phone file, never re-encoded
      audio.wav             raw: sound taken from the phone file, 48 kHz, 16 bit, all channels
      tablet.csv            raw: every tablet event of this take
      touch_points.csv      raw: crosses touched with the pen
      take.json             condition, camera position, card edge
      frames.csv            one row per video frame: time on the day, marks later
      items.csv             what was asked and when on the day, what was written later
      camera_points.csv     later: the same crosses as the camera sees them
      scan.png              later: the written sheet, 300 dpi or more
      marks_second.csv      later: the second person's marks
      leak_review.json      later: hidden takes only
/data/ngocnt/physcal-inputs/v1/<random id>/     all that a reader may see: clip.mp4 and camera.json
```

Consent forms and the list linking names to numbers go in a separate, access-controlled place. They never enter the repository or the folders above.

| File | Columns or fields |
|---|---|
| `tablet.csv` | `event_ns, arrival_ns, x_count, y_count, pressure, distance` |
| `frames.csv` | `frame, pts_ns, checked`, then `_u, _v, _vis` for each of `m1, m2, m3, tip` |
| `touch_points.csv` | `when, point_id, paper_x_mm, paper_y_mm, x_count, y_count, role` |
| `camera_points.csv` | `point_id, when, paper_x_mm, paper_y_mm, u, v, role` |
| `items.csv` | `item_id, pair_id, kind, prompt_text, written_text, start_ns, end_ns, flags` |
| `marks_second.csv` | `frame`, then `_u, _v` for each of `m1, m2, m3, tip` |
| `leak_review.json` | `video_sha256, items_sha256, reviews` with [per-viewer evidence](REVIEWING.md) |

**Rules**

- All times are whole nanoseconds. `event_ns`, `start_ns`, `end_ns` and `quiet_ns` use the tablet computer's clock. `pts_ns` is the time stored in the video for that frame. Frames are counted from 0.
- **Start and end of a string come from the tablet:** `start_ns` is 0.05 s before its first touch and `end_ns` 0.05 s after its last touch. Each string has its own printed line and is followed by a pause, so a script can find both. A person compares the result with the scan.
- `u` and `v` are pixels in the stored frame, counted from the top left.
- `x_count`, `y_count`, `pressure` and `distance` are the tablet's own raw numbers. Leave `distance` empty if the driver does not report it.
- The checker looks for taps and loudness in the first sound channel, and for clipping in all channels.
- `when` is `before` or `after`. `role` is `fit` or `test`. `kind` is `word`, `shuffled` or `digits`. `flags` can be `unclear`, `skipped` or `disturbed`, separated by `;`.
- Visibility is 2 (seen, both coordinates filled) or 0 (not usable, both coordinates empty). Before the tracking tool has run, all label cells may be empty.
- **Something you did not measure is empty or `null`, never 0.**
- Mark 1 is physically nearest the tip. Use a setup frame before writing to identify it in the stored raster.
- The writing box is 90 × 80 mm. The tap target is at (−55, 0), or (55, 0) on the left-handed sheet. Crosses are numbered C00 to C19, left to right, starting with the row nearest to the writer. C01, C03, C06, C08, C11, C13, C16 and C18 are the 8 test crosses.
- Keep two copies in two places. Never edit a raw file. Corrected labels get a new `SHA256SUMS`, and the old one stays as `SHA256SUMS.v1`, outside the session folder.

The schemas `session.schema.json` and `take.schema.json` define the two JSON files exactly. The two lists come from these commands, run inside the session folder:

```bash
find . -type f \( -name 'video.*' -o -name audio.wav -o -name tablet.csv -o -name touch_points.csv \) -printf '%P\0' | sort -z | xargs -0 sha256sum > RAW_SHA256SUMS
find . -type f ! -name '*SHA256SUMS' -printf '%P\0' | sort -z | xargs -0 sha256sum > SHA256SUMS
```

### What a reader may see

![From recording to score](figures/data_flow.png)

- **One clip per string**, from 0.25 s before its `start_ns` to 0.25 s after its `end_ns`. A longer clip would show a word next to its shuffled twin, and the reader could solve one with the other.
- Each clip gets a random folder name. Remove the recording date and all other metadata from the file.
- `camera.json` holds the lens, the camera position, the mark distances and the time shift between sound and picture. P0, P1 and the geometry method may use it. **The AI agent gets only the clip.**
- No reader gets the writer number, the kind of string, the word list, the number of strokes or any tablet data.

## 8. The automatic check

```bash
python validate_session.py /data/ngocnt/physcal-real/W001_S01 --splits splits.json --json qa.json
```

| Exit code | Meaning |
|---|---|
| 0 | Everything passes and nothing is open. Only then is the session finished |
| 1 | Something failed |
| 2 | Nothing failed, but something is still open. Normal before the labels are done |

The checker recomputes everything from the files and never looks at a model's output. `splits.json` lists the writers of each group, for example `{"pilot": ["W001"], "main": ["W009"]}`.

| Check | Limit [choice unless marked] | If it fails |
|---|---|---|
| V01 to V03 Fields, checksums, files | Schemas valid, files unchanged. Film readable, same number of frames and same times as `frames.csv` | Correct the field or restore the original |
| V04 Plan | Card, view, marks and number of strings as in section 5. Pilot and main: all five takes | Record what is missing, or count the writer as incomplete |
| V05 Equipment | Signed D1–D9 record with passing measurements and matching device, driver, pen and lens profile | Do the tests |
| V10 Sound clock | Middle taps: median ≤ 3 ms, 75% within 6 ms, at least 6 taps found per group | Repeat the take |
| V11 Video clock | Middle taps: median ≤ 4 ms, 75% within 8 ms, at least 6 taps found per group | Repeat the take |
| V12 Clock speed | Within 600 ppm of the tablet | Look for a slow-motion or re-encoded file |
| V13 Frames | Mean interval within 2% of nominal, at most 0.1% long gaps | Free storage, cool the phone, repeat |
| V14 Tablet | At least 190 intervals/s over elapsed consecutive contact time, strictly increasing timestamps, no gap over 20 ms while touching | Check cable and computer load |
| V20 Tablet to page | Unused crosses: median ≤ 0.5 mm, 95% within 1.0 mm. Afterwards, median ≤ 0.5 mm and each of four corners ≤ 1.0 mm | Tape again, touch the crosses again |
| V21 Camera to page | Unused crosses: median ≤ 0.3 mm, 95% within 0.6 mm. Afterwards, median ≤ 0.3 mm and each of four corners ≤ 0.6 mm | Fix the tripod, calibrate again |
| V22 Mark distances | Three readings within 0.1 mm | Measure again |
| V23 Sharpness | At least 5 px per mm | Move closer or use the longer lens |
| V24 Camera direction | View A not side-on to the pen | Move the camera round |
| **V30 Truth check, T00** | Filmed tip against tablet tip: median ≤ 0.5 mm, 95% within 1.0 mm, shape error ≤ 0.5 mm | **Do not record other people yet** |
| V31 Marks to tip | Constant shift ≤ 1.0 mm. Your own sessions only: shape error ≤ 0.5 mm if the pen is held at 60° or less [calc] | Measure the marks again first |
| V40 Marks visible | At least 80% of writing frames | Move the marks or change the grip instruction |
| V41 No tip labels in hidden takes | 0 | Remove them |
| V42 Leak review | Two distinct reviewers, at least 5 valid items each per hidden take, no tip or ink, movie and item hashes match | Raise the card |
| V43 Card geometry | Blocks the line to the tip in 100% of writing frames | Raise the card or move it closer |
| V44 Visibility | Agrees with the coordinates in every row | Correct the table |
| V45 Checked marks | ≥40 checked writing frames per take. Complete repeat bands for ≥20% of checked frames and ≥20% of checked writing frames. T00 also requires ≥20% of checked visible writing tips repeated. Pooled median ≤2 px | Improve the marking guide |
| V50, V51 Sound | At most 0.01% clipped in any channel, writing at least 6 dB above silence | Lower the gain, quieter room |
| V60, V61 Strings | Pairs use the same letters, text filled in, times do not overlap | Fix the list or the times |
| V70 Writers | With --splits, each person occurs exactly once in their declared stage | Move them |

**Never drop a person because a method works badly for them.** V31 uses geometry, the same idea as our own method. In the pilot and the main study its shape error is therefore only reported (`NOTE`). Otherwise the study would keep the people who suit our method. Count everyone who was removed for any other reason, and publish the reasons.

**Evidence limits.** The [updated checks](../results/STEP2_TOOLS.md) use simulated sessions and local fixtures. The original test_result files describe an earlier validator. The operator verifies actual hardware, physical band order, independent human reviews and authorization. Record implementation changes and their effect on clean sessions before any scored reading.

## 9. Study design

Clarified 29 December 2026. See the [study decisions](../docs/STUDY_PLAN.md) for evidence, baseline comparisons and sample-size calculations. The two questions and interval levels are unchanged. The run count below follows the work order and [scorer](score.py).

### People

| Stage | Writers | Used for |
|---|---|---|
| Your own sessions | you, two sessions on two days | Proving the rig. Never scored |
| Pilot | **8** | Spread between writers, failures, time. No claims |
| Main | Determine separately for each question after the pilot | One final test on new writers |

- **Why 8 in the pilot?** The pilot has to estimate how much writers differ. With 3 writers the true spread could be 0.5 to 6.3 times the estimate, with 8 it is 0.7 to 2.0 times.
- **Why 24 is an example.** A 10-point target with a final planning SD of 15 points has about 80% power at 24 writers. Choose a useful effect before the pilot. Use 1.35 times each question's pilot SD for planning. A pilot SD of 15 gives a planning SD of 20.25 and requires 42 evaluable writers for that target. Never go below 12. If more than 40 are needed, narrow the claim before main recruitment. Allow separately for eligibility and attrition.
- **Question 2 needs people who allow the upload to an AI service.** Ask when you invite them. With only 16 such people, the same difference would be found in 58% of cases instead of 80%.
- **The writer is the unit.** Clips, frames and repeated model runs from one person are not independent evidence.
- Pilot writers never enter the main test. The method, its settings, all prompts and the scoring code are frozen before the first main recording is opened.

### The two questions

Both use T01 and T02, with sound.

1. **Physics.** Two networks of the same size get the same training. One sees only where the marks move in the picture. The other also gets the pen position solved from the measured marks and the calibrated camera. *Main number:* their difference in character error on the 24 shuffled and digit strings.
2. **Extra word advantage.** For writers who consent to the named service, a fixed AI version reads the 16 words and their 16 shuffled twins from each of two inputs, the clip and a picture of the true path. Use three isolated runs per input, each in a fresh session with the same instructions and time budget. Average the three character errors for each item and input. For each input subtract word error from shuffled error. Subtract the true-path gap from the clip gap. Report all four component rates. This contrast measures a difference in word advantage. Writing fluency and input presentation can also affect it, so it cannot establish a guessing mechanism.

**The picture of the true path** shows only the strokes that touched the paper: black lines on white, 10 px per mm, no labels.

**Character error** is the number of wrong, missing or extra characters divided by the true length, at most 100% per string. Put both texts in lower case and remove spaces first. A missing answer counts as 100%. Strings with the flag `unclear`, `skipped` or `disturbed` are not scored. In question 2 their twin is dropped too. Publish how many were dropped.

**Interval:** one number per writer, then the paired t interval over writers. There are two main questions, so use 97.5% for each. With 24 people the common bootstrap interval is too narrow: it contains the truth in only 93 to 96% of simulated studies. The t interval reaches 94 to 98%. It is also a little too narrow if a few people differ extremely from the rest, so publish every person's value (`analysis/e6b_interval.py`).

Everything else is secondary and must be labelled that way: words in question 1, view B, no marks, muted clips, shape error in mm, lift timing within 25 ms, guessed instead of measured pen length, human readers.

**Do not train the two networks on real clips.** All sessions share one pen and one rig. A network trained on them would learn this rig by heart, and the comparison would no longer mean anything. Train on simulated clips in which pen length, lens and camera position vary. Use the pilot only to set the noise level and thresholds, identically for both.

## 10. People and privacy

This is not legal advice.

- **Before recording anyone but yourself**, get ethics approval or a written exemption from an institution. Prepare a one-page description, the invitation text, the consent form, and a plan for storing and deleting the data. If you have no institution at the moment, a supervisor or partner lab must take this on. Until then, stop after your own two sessions.
- Ask separately for each of these: use in research, upload to a named outside AI service, publication of the pen path, publication of the video. `session.json` stores the answers. If `external_ai_upload` is false, neither a clip nor a picture of the path of that writer goes to an outside model.
- Say plainly that handwriting movement can identify a person, so full anonymity cannot be promised. Explain how to withdraw, and that published data cannot be called back.
- Film hand and pen only. No faces, no conversation, no real passwords, names, addresses or signatures.
- **For release:** aim for CC BY 4.0 on the pen paths and labels. Release video only for people who agreed to that. Do not publish a ready-to-use reading tool.

## 11. What this recording cannot show

- **Not "any pen".** One pen model, with marks in most takes. T03 is only a first look at an unmarked pen.
- **Not natural handwriting.** Six separate lower-case letters, written cooperatively in a quiet room.
- **Not errors below about half a millimetre in absolute position.** The tablet and its fit to the page limit that.
- **Not the sound of a normal desk.** A plastic tablet under the paper changes it.
- **Not finding where a string begins.** The clips are cut with the help of the tablet, equally for every method.
- **Not a live attack.** The distance is 50 cm, and the camera and the pen are measured.

## 12. Where the numbers come from

The scripts and results named here belong to the review of 27 December 2026 and are not in this repository.

| Number | Source |
|---|---|
| Reading against shape error | `analysis/e2_legibility.py`. Real strokes from [UJI Pen Characters v2](https://archive.ics.uci.edu/dataset/177/uji+pen+characters+version+2) (CC BY 4.0), 20 unseen writers, 36 characters |
| Error budget, third mark, lift height | `analysis/e4_budget.py`, `e4b_third_mark.py`. Real pen angles from [DiaGraMo](https://zenodo.org/records/21236910) (CC BY 4.0), simulated camera |
| Steep pens, other camera heights | `analysis/e7_steep_pens.py`, 60 DiaGraMo writers, simulated camera |
| Pixels per mm, card height | `analysis/e4c_field_of_view.py`, `e4d_card.py`. Geometry only |
| Phone mode | `analysis/e5_rig_reading.py`. Real letter shapes, simulated camera, contact known |
| Number of writers, interval | `analysis/e6_sample_size.py`, `e6b_interval.py` |
| Earlier version with marks at 75, 108 and 140 mm | `results/marks_75_140/`. Dropped because the pen is too short |

The DiaGraMo writers are [children aged 8 to 12, and 161 of the 276 in the full dataset have a handwriting disorder](https://zenodo.org/records/21236910). Adults may hold the pen differently. Check this with the pilot.
