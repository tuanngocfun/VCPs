# Threadkeeper

**New study proposal** · [Vietnamese A/B/C rehearsal](abc/README.md) compares no displayed cue, a fixed AI suggestion and the speaker’s own mark. It has its own allocation and export format.

**Can six of your own words bring back the thought you hadn’t said yet?**

A student is explaining a seed library. Someone interrupts. The student remembers the topic, but loses the idea that borrowers could return seeds from their first harvest. A suggestion about building a rooftop garden might keep the conversation moving while displacing the student’s original idea.

Threadkeeper gives the student a small piece of what they already wrote and leaves the ending to them.

[Download the single-file demo](https://github.com/tuanngocfun/VCPs/raw/refs/heads/research/threadkeeper/threadkeeper/Threadkeeper.html) · [Read the pilot protocol](PILOT.md) · [Inspect the checks](CHECKS.md)

![The Threadkeeper desk demo with an editable unfinished idea and an option to compare three conditions](preview.png)

## Try it in one minute

1. Save [Threadkeeper.html](Threadkeeper.html) and open the downloaded file in a desktop or mobile browser. If GitHub shows code, use **Download raw file**. A checkout also works. Open [index.html](index.html) with the other files beside it.
2. Read the example or use **Use my words**. Pick a specific next point privately. Put it on a covered piece of paper if you want to check yourself.
3. Select **Pause my thought**. Choose the larger number in three pairs or skip the numbers for a real break. Select **Pick up the thread** when ready.
4. Continue in your own words. Compare the result with the point you had in mind. **I lost it** records a miss. **Erase session** clears the app at any stage.
5. **Compare 3 cues** runs a short quote, full text and no cue once each, independently shuffling example and condition order. **Save metrics** downloads a local JSON file without your writing.

This is a working text prototype and an untested hypothesis. Three self-ratings cannot tell you which condition is better. Time on the results screen includes reading and typing. The separate [facilitated version](pilot/desk.html) supports a longer, externally scored test. No participant findings are claimed.

## Why build this

The initial observation came from a passenger’s train of thought breaking when a car brakes. A desk is a better place to isolate the question. The first people to test it with are students explaining work to a peer and tutors who get interrupted by questions. A successful tool could fit inside the draft or shared notes they already use. Asking someone to transcribe their conversation solely to recover it would add friction at the worst moment.

The public benefit would be a way to measure whether assistance preserves a person’s intended contribution. A writing tool could pass a speed test while repeatedly replacing a learner’s idea. The [protocol](PILOT.md) gives developers a way to count that failure and a small baseline to beat. It also specifies when to stop building.

**Desk use only.** Never use while driving or supervising a vehicle. No road tests, vehicle integration, background listening, clinical use or claims of improved creativity. See [NHTSA’s guidance on driver engagement](https://www.nhtsa.gov/vehicle-safety/automated-vehicle-safety).

## How it works

- [cue.js](cue.js) chooses a contiguous slice of the most recent sentence or line. It skips edge hesitations, keeps up to six whitespace-delimited tokens, and can move the cut back to preserve a nearby English or Vietnamese negation. It never writes new words. This heuristic can still omit a qualifier or return the wrong phrase. A token is a poor proxy for a word in writing systems without spaces.
- [trial.js](trial.js) controls timing, valid transitions, shuffling and the exported fields. [app.js](app.js) handles the controls. There is no model call, microphone permission, account, analytics script or external asset. The next intended point stays off the device.
- Text lives in the page during a round. Completion, erasure and page exit discard the app’s references. The page does not persist drafts or upload them. This does not guarantee physical memory erasure or control the keyboard, clipboard, browser extensions or screenshots. Use fictitious text on shared computers.
- The optional export contains version, condition, outcome, source and shown token counts, number choices, correct choices, pause duration and response duration. Keep files private. Erasing the page cannot remove an existing download. The study scorer uses a different format and independent ratings.

If the desk study succeeds, the next experiment is to shorten the cue or stay silent when a quote would be misleading. Only then would an opt-in, on-device speech version be worth testing with consenting speakers in a stationary setting. A learned selector would have to beat the rule above at the same word budget.

## Development

No build is needed for the multi-file version. With Python 3.10+, run `python3 pack.py` to regenerate the portable file with content hashes for its inline scripts and style. Keep both forms in sync. [Checks and acceptance scenarios](CHECKS.md) include reproduction commands and the limits of automated testing.
