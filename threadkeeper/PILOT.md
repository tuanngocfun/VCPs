# A test for recovering an intended idea

**Design note** · The current schedule balances prompts and positions separately but leaves 12 of 36 prompt-by-position cells without an excerpt in each of 100 checked seeds. This timed design needs revision and a matching scorer before data collection. See the separate [A/B/C rehearsal](abc/README.md) for a different question.

**Status** — Proposed feasibility study. The examples are fictional. No participants, outcomes or endorsements are represented here.

## The unresolved question

After an interruption, does seeing up to six words of one's own unfinished explanation improve the chance of expressing the intended next point within 15 seconds, compared with no cue? How much of the benefit of seeing the whole draft survives that limit?

| Related work | What it changes about this test |
| --- | --- |
| [Truong and Abowd, Personal Audio Loop](https://sites.cc.gatech.edu/fce/ahri/publications/personal_audio_loop.pdf) | Replaying recent speech for conversational recovery has a long history. The baseline should include replay of the entire available text. |
| [Villing, ACL 2010](https://aclanthology.org/P10-1082/) | Resumption strategies in interrupted in-vehicle dialogues have been studied. Restrict the first test to a desk. |
| [Wolter, Benjamin and Elmqvist, Souffleur](https://arxiv.org/abs/2611.08443) | In a 48-person voice chat study, brief phrases had no reliable advantage over a transcript for short conversations. A shorter display alone is weak evidence of benefit. |
| [Doshi and Hauser, Science Advances 2024](https://pubmed.ncbi.nlm.nih.gov/38996021/) | Their story-writing study motivates a concern about convergence when AI supplies ideas. It cannot establish a conversational effect. A later study would need a generated-suggestion arm to measure such steering directly. |

The proposed contribution is a test of **intention recovery under a word limit**. It keeps the intended continuation outside the selector, scores meaning before speed and charges for the time spent requesting the cue. It makes no priority claim. The test cannot prove preservation of authorship or identify the minimum sufficient cue length.

## Before involving people

Seek the applicable institutional review and consent process. Recruit 24 consenting adults at desks, without a grading or supervisory relationship to the recruiter. Explain that participation is optional, payment does not depend on performance, and participants can decline a trial or withdraw. Use neutral prompts, invented details and a private screen. Never test in traffic. No recording, real names, student records or sensitive disclosures.

Lock the code revision, language, allocation seed, analysis, scoring examples, card task and stopping rules before collecting data. Rehearse with staff using synthetic answers. Keep consent and payment records separate from trial sheets. Specify who handles cards, how to withdraw and when to destroy them. Do not put individual records in source control. Share only appropriately reviewed aggregates.

## Design and procedure

Run the commands from this folder, with outputs in a private study directory outside the checkout.

```sh
python3 -B pilot/schedule.py --seed 42 > "$STUDY_DIR/schedule.csv"
```

- The [scheduler](pilot/schedule.py) allocates 24 session codes, six distinct prompts per person and two trials per arm. All six condition orders occur four times in each block. Every prompt and every position gets each arm eight times. Each person repeats the first order in block two. This simplifies balance and risks anticipation. Assign the next unused session in arrival order. Hide the schedule from speakers and raters.
- Use [pilot/desk.html](pilot/desk.html) from a checkout, with its sibling files. A facilitator chooses **None**, **Excerpt** or **Full** out of sight. The public quick demo uses a shorter task and self-ratings, so its downloads cannot be study inputs.
- The speaker reads the assigned prompt, privately writes one specific intended next action and a distinguishing detail on a folded card, then types 24–40 words leading up to that action. Keep the next action off screen. Writing a plan may itself improve recall. The resulting test concerns planned explanations.
- On **Begin interruption**, hide the draft and sort the same shuffled deck of 52 playing cards by suit and rank for 60 seconds. Restore the fixed starting order between rounds. The facilitator says “return” at the end of the minute. Timing starts at the scheduled end of the interruption. The speaker presses **Continue** to see a neutral instruction, an excerpt or the full draft. A withheld excerpt gives the neutral instruction. No hints or corrections.
- The speaker resumes aloud. A facilitator presses **Clause complete** at the end of the first attempted clause, even if late or a repetition, and transcribes that clause on paper. Use **No response** for a pass. If no clause finishes by 30 seconds the app marks a nonresponse automatically. Allow a declined screen before reveal. Record the actual word counts and latency shown. Keep typing out of the response interval. Button timing and transcription can introduce observer error.
- Give two independent raters only shuffled pairs of plan and continuation cards, with no cue, timings, condition, identity or session order. For an echo check, also provide the same full pre-break draft in every condition on paper. A separate scribe copies it before the interruption. Remove identifying details. Resolve disagreements through a third blinded rater. Log a participant's private judgement separately as a secondary qualitative check.
- After six trials, offer a new optional explanation with a choice of no cue, quote or full text. Record opt-in and choice rates separately. Ask when the tool would get in the way. Do not count this as an extra trial in the primary analysis.

## Scoring

Suppose the private plan says “return seeds after the first harvest”. “Give some seeds back when your plants produce them” matches. “Plant a garden on the roof” is a different point. Merely repeating “the seed exchange” is an echo. Keep errors and nonresponses in the denominator.

The [scorer](pilot/score.py) requires a complete, de-identified UTF-8 CSV with this exact header and 144 unique scheduled rows.

```csv
session,trial,source_words,shown_words,latency_ms,rater_a,rater_b,adjudication
```

Use S01 through S24, trials 1–6, integer counts, and integer milliseconds. Raters choose `same`, `different`, `echo` or `no_response`. Supply adjudication only on disagreement. Leave latency blank exactly when the final result is `no_response`. A declined or unopened screen means zero words shown and no response. The scorer reconstructs conditions from the schedule seed. Retain the original schedule and verify it before scoring.

```sh
python3 -B pilot/score.py "$STUDY_DIR/ratings.csv" --seed 42 > "$STUDY_DIR/aggregate.json"
```

Success requires a match completed by 15,000 ms inclusive. A late match fails. Report the arm rates, raw rater agreement, timeouts including abstentions, wrong turns, echoes and the ratio of total words displayed to total available. A late wrong turn counts in both categories. Estimate paired differences by averaging each person's two-trial success rates per arm, then subtracting control rates within person. Compute descriptive 95% percentile intervals by resampling whole sessions 2,000 times with replacement, seed 0. The 144 trials are clustered within 24 people.

Log withdrawals, hidden tabs, timing failures and unverifiable cards separately. Withdrawals remove the person's records according to consent. Never code missing data as a miss or silently replace a participant. If the planned matrix is incomplete, the scorer stops. Report feasibility and attrition, review the design and document any new protocol before another cohort.

## Decision after the pilot

Proposed engineering thresholds, chosen before data, with substantial uncertainty at this size.

- Advance to a larger replication if the excerpt beats no cue by at least 10 percentage points, is at most 5 points below full text and causes no increase in wrong turns versus full text. Verify that the display constraint held. Six words from a minimum of 24 limits exposure to 25% by design. Report uncertainty even if every threshold is met. This pilot cannot establish equivalence.
- If the excerpt fails to improve on silence, publish the null or negative finding and stop the voice path. If full text dominates, keep full recall available for people who choose it. If wrong turns increase, inspect where a quote lost a qualifier. If nobody asks to use it again, revisit the workflow before training a model.
- A replication can compare three, six and twelve words, a simple last-six-words baseline and a learned extractive selector on held-out prompts. Evaluate English and Vietnamese separately with speakers who can judge meaning. The current whitespace count does not equal a linguistic word in all languages.

**Longer-term value** — A successful result could help a student answer a question and then finish their own explanation. A negative result would still establish a reproducible test that authors of note-taking and tutoring tools can use to detect when fast resumption hides a lost idea.
