# Release and acceptance checks

Run from `threadkeeper/`. The public demo has no dependencies beyond a browser. The test runner uses Node 22+ for the JavaScript tests, Python 3.10+ for the pilot tests and a separate Playwright environment for the browser tests.

```sh
node --test tests/*.test.cjs
python3 -B -m unittest discover -s pilot -v
python3 -B tests/preflight.py
```

For the end-to-end tests, use a disposable environment outside the checkout with Playwright and Chromium installed. For example, with a fresh directory set in `TEST_ENV`, run

```sh
python3 -m venv "$TEST_ENV"
"$TEST_ENV/bin/python" -m pip install playwright==1.66.1
"$TEST_ENV/bin/python" -m playwright install chromium
"$TEST_ENV/bin/python" -B tests/browser.py
```

If you change the browser source, run `python3 pack.py` before testing and commit the updated [portable copy](Threadkeeper.html) too. The preflight compares bytes and verifies the content policy against the actual inline code. Set `THREADKEEPER_CAPTURE` to an existing local directory to save screenshots with the browser suite. Only use fictional data.

## What the checks cover

| Area | Expected behaviour | Evidence |
| --- | --- | --- |
| Selector | Exact contiguous text, word cap, filler removal, negation handling and Unicode | [Cue tests](tests/cue.test.cjs) |
| Features | All orderings, distinct choices, timers, permitted steps, lost attempts and allowed export fields | [Trial tests](tests/trial.test.cjs) |
| Study design | Counterbalanced prompts, positions, arms and reproducible CSV output | [Schedule tests](pilot/test_schedule.py) |
| Analysis | Deadline, adjudication, missing trials, invalid counts, refusals, paired differences and bootstrap determinism | [Scoring tests](pilot/test_score.py) |
| Privacy and packaging | Local resources only, content policy, no microphone or storage APIs in shipped code, verified single-file build | [Preflight](tests/preflight.py) |
| Browser | Actual controls in offline Chromium, keyboard-only round, mobile widths, full comparison, erase, reload, download, visible text and facilitated pilot | [Browser tests](tests/browser.py) |

## Product owner walkthrough

These scenarios specify what to show a reviewer. They are not a claim of user sign-off. Ask a first-time participant to talk through the actions without prompting them. Stop if they feel uncomfortable.

1. **Student at a desk.** Start with the library example. Keep the intended point on a covered card. Take the break and request the cue. Confirm that no suggested ending appears. A different point on the same topic must be recordable.
2. **Writer with their own text.** Replace the example, take a real break using Skip numbers, then resume. Check an example in Vietnamese. Ask if the effort of entering the text fits the writer’s normal workflow.
3. **Person who cannot remember.** Choose I lost it. Check the miss in the table. The export must show a lost attempt with no private continuation. No incentive to guess is needed.
4. **Privacy-conscious user.** Erase while on each page, reload and inspect the downloaded metrics. The previous answer must be absent. Confirm that a download remains the user’s responsibility to delete.
5. **Facilitator.** Follow [PILOT.md](PILOT.md) for a practice trial with an invented plan. Check that the clock includes the delay before the speaker requests the cue. Exercise the no-response control and the late-response label. Keep arm labels off rater cards.
6. **Decision maker.** Ask whether the prototype recovers intentions, whether a generated answer would do better and whether people would use this twice. The current software cannot settle those questions. Collect voluntary reuse choices and blinded evidence before deciding to extend it.

The automated suite checks one browser engine with simulated viewport widths. Real touchscreen ergonomics, screen readers, other engines, concurrent observers, acceptance by people and the actual intervention effect need separate assessment. These are functional and defensive checks, not a formal security audit.
