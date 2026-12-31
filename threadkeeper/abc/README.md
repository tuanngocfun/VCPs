# Threadkeeper A/B/C

**After a short interruption, does seeing a self-made reminder help a speaker return to the intended point while retaining control over what they say?**

[Download the Vietnamese app](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/threadkeeper-abc/threadkeeper/abc/Threadkeeper-ABC.html) · [Study plan in Vietnamese](PROTOCOL.md) · [Check or describe JSON files](describe.py)

This is an offline rehearsal built for invented situations. There are no participant results. It is separate from the earlier [six-word experiment](../PILOT.md).

## Try it

1. Save [Threadkeeper-ABC.html](Threadkeeper-ABC.html) and open the file locally. The UI is in Vietnamese. Have a pen and paper ready.
2. Leave **Tập thử A/B/C** selected and start with card 1. Choose a specific answer to the fictional question on screen. Write it on paper and cover it. Enter one short reminder symbol or word.
3. Choose the larger numbers for 30 seconds. The skip control marks a rehearsal. Then resume and say your point before looking at the paper. The app has no microphone.
4. End the response or choose **Chưa nhớ ra**. Uncover the paper. Rate the match and your sense of control privately. You can report an intentional change of mind, decline either rating or erase the whole session.
5. The three rounds lead to an optional local JSON download. **Xóa phiên** clears page state. Downloads remain on disk.

## What each comparison means

| Arm | After the interruption | Interpretation |
| --- | --- | --- |
| A | No displayed reminder | Everyone has already prepared a cue. This is a control for seeing it again. |
| B | One summary of the public scenario and one plausible next step | An AI-authored, fixed stimulus for each fictional topic. No live generation and no access to the intended point. |
| C | Only the speaker's own mark or word | A direct replay of the trimmed text. No inference or completion. |

C versus A estimates the added value of showing a prepared mark under these conditions. C versus B compares two support strategies that also differ in length, wording and source label. This cannot isolate authorship or measure AI in general. To test the effect of making a mark alone, add a separate no-preparation arm in a later study.

**Ba nhóm riêng** is a proposed between-person study. Use a shuffled block of the 18 card IDs. Each person draws one and stays in a single arm for all three topics. Every topic appears twice in every position in each arm per complete block. Six speakers per arm is a rehearsal size, not a powered efficacy sample. Only the default practice mode cycles through all three methods. Do not pool designs. Never use in traffic.

## Data boundaries

The speaker's plan and spoken answer stay outside this app. It exports only the schema, card and three numeric or categorical rows. No account, local storage, API calls or analytics. Avoid sensitive content even in the mark. Browser, keyboard, device logs and backups are outside the app's control. The export can be linkable to a person through card and timing information. Keep it off shared machines and out of Git. The file contains completed rounds only after all three are finished. Keep a separate aggregate flow count for incomplete and withdrawn sessions as permitted by the study plan.

## Reproduce the checks

Use Python 3.10+ and the [Playwright environment](../CHECKS.md) with its Chromium build installed. Run in this directory. The browser scripts use only synthetic data and write screenshots under the ignored build directory.

```sh
python3 -B pack_abc.py
python3 -B -m unittest discover -s . -p 'test_*.py' -v
python3 -B browser_test.py Threadkeeper-ABC.html
python3 -B clock_test.py
```

The clock test advances a simulated browser clock for all 18 parallel allocations. The other browser script checks the skip path, six crossover allocations and three parallel allocations. A recorded time includes reading the reminder, speaking and operating the control. **It is not time to the first recovered thought.** The app provides no independent measure of semantic accuracy.

Use one complete file per person in a private directory. Pass the list explicitly, for example `python3 -B describe.py session1.json session2.json`. For skipped rehearsals run `python3 -B describe.py --practice example.json`. The script separates schemas, rejects unexpected fields and does not infer effects. It checks duplicate file references, but cannot detect a copied file or a repeated participant under a different filename. The report describes complete exports only.
