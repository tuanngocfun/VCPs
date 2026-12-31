# MLQuest — Offline-First ML Interview Practice Lab

**Live site:** [https://mlquest-lab.netlify.app/](https://mlquest-lab.netlify.app/)

MLQuest is a self-contained, single-file HTML practice lab for machine learning research engineer, applied scientist, and ML systems interviews. Open `index.html` directly from disk (`file://`) with **zero network requests**, **zero model/GPU dependencies**, and full offline persistence in your browser.

## What’s Inside

- **49 Staged Interview Rounds** across 6 tracks (*ML Foundations*, *ML Coding*, *Deep Learning*, *ML Systems*, *Research*, and *Behavioral*), including 10 Frontier Labs 2026 rounds (*LLM Inference Serving*, *Agentic Tool-Use & Eval Harness*, *Constitutional AI / RLHF / DPO / KTO*, *Eval Awareness & CoT Faithfulness*, *Debug a Broken Transformer & KV-Cache*, *RMSNorm vs LayerNorm & Noisy Labels*, *Critique a Frontier Benchmark Paper*, plus the 2025–2026 RL post-training trilogy: *GRPO Variants: DAPO, Dr. GRPO, GSPO & CISPO*, *Multi-Turn Agentic RL: GRPO, GiGPO & SAO*, and *On-Policy Distillation & 3-Stage MOPD (Kimi K3)*) and a dedicated *GPU execution: threads, memory tiers & roofline* round:
  - Each round opens with a scenario, the core idea, a specific task and a first question. Eight coding rounds include input constraints, expected behavior, a small example, an optional prediction with feedback and an editable Python draft that follows you through the stages. The mock timer hides the study aids while you work.
  - Phased 3-stage interviewer dialogue with `"Ask the interviewer"` prompts and persisted scratchpad notes.
  - Escalating 3-level hint ladder (*Nudge → Direction → Key Step*) that avoids premature spoilers.
  - **Mock Interview Countdown Mode** (30 / 45 / 60 min presets, Start/Pause/Reset, inline hint-reveal guard while live, and an automatic **Mock Interview Debrief Card** summarizing time spent, hints used, rubric score, and follow-up status).
  - Explicit solution reveal with **step-by-step design comparisons**, locally bundled KaTeX math rendering, **multi-tab Pseudocode & Python / PyTorch reference code** with one-click Copy, follow-up questions, and a 3-point self-assessment rubric.
- **27+ Interactive Visual & Bug-Hunt Labs** (pure SVG/Canvas/DOM, zero external libraries) embedded directly inside key rounds — covering GPU execution (SM hierarchy, memory ladder, H100 roofline, and occupancy calculator), Top-p sampling, rotating 3D K-means, Sum of two uniforms, RoPE, KV-cache & GQA sizing, GRPO, KL divergence, FlashAttention, LoRA, speculative decoding, DDP gradient scaling, SyncBatchNorm, RMSNorm precision, NaN hunting, InfoNCE contrastive loss, causal mask leakage, async reward workers, RAG hybrid retrieval, ETA latency, LLM prefill/decode serving, DPO/RLHF alignment, an interactive **PyTorch Bug-Hunter** for debugging a broken Transformer + KV-cache, and 3 new **2025–2026 RL Post-Training labs** (GRPO variants comparator, multi-turn agentic RL credit assignment & async timeline, and 3-stage MOPD reverse-KL distillation).
- **Quiz Arena (`#quiz`)**: 5-question sprints, Track Focus, and Retry Missed modes with 3 pixel hearts, combo streaks, optional 30s countdown timer, optional synthesized Web Audio SFX, keyboard shortcuts (`1`–`4`, `Enter`), instant explanations, and deduplicated XP tracking.
- **Interactive C4 System Design Workshop (`#design`)**: **8 ML architecture studies (32 C4 diagrams)** — *One song at login*, *Train a math solver*, *Parcel delivery ETA*, *Research copilot*, *LLM inference serving*, *Agentic tool & eval harness*, *Fit a model on device* and *Can a tutor improve itself?* — each with 4 zoom levels (Context, Containers, Components, Code) and animated step-by-step data flow inspection.
- **43 sourced Field Notes** (`#notes`) pair 32 interview accounts and 11 hiring or practitioner guides with original drills.
- **Spaced-Repetition Weekly Plan & Toggleable Reminders (`#weekly`, in main top nav)**: prioritizes **Quiz misses → Heavy Hint 3 dependency → 7d+ overdue completed rounds → fresh ISO-week track rotation**, with offline `.ics` calendar export, digest preview + `mailto:`, and optional Netlify scheduled email delivery.
- **Cross-Device Portability & Print-Ready Exports**: export/import full progress as JSON (`mlquest-progress.json`), download Markdown notes (`.md`), compile-ready **LaTeX cheat sheets (`.tex`)** with equations and progressions, or **Print / Save PDF** with clean print stylesheets.
- **WebP-Optimized Offline Bundle**: hero artwork and sprite sheets are compressed to crisp alpha-preserving WebP (`peak.webp`, `items.webp`), dramatically shrinking the single-file `index.html` bundle.

---

## Quick Start (100% Offline)

1. Open `index.html` directly in any modern browser (`file:///.../ml-interview-lab/index.html`).
2. Progress, notes, bookmarks, streaks, spaced-repetition signals, and weekly reminder preferences are stored locally in `localStorage` under `mlquest.v1`.
3. Open **Progress & settings** to **Export / Import progress (.json)** across devices, **Download notes (.md)**, **Download LaTeX (.tex)**, or **Print / Save PDF**.

## Run a system design interview

Open **System Design** and choose **Switch case**. **Parts map** opens the components of a working container. Select a container, component or piece of code to follow one example through three internal operations. Search by operation or identifier such as `r44`. Use **Try failure** to see a changed input or state, predict the response and reveal it when ready. Selecting a connected message opens **C4 flow** at that relationship. C1 shows the system boundary. C2 through C4 have a total of 120 node examples, 360 operations and 120 fault paths. The values are teaching examples, and a failure demonstrates the local decision. **Stress test** varies one assumption under a fixed resource budget or evaluation target. Write a decision, reveal a hint, then compare the calculation and trade-offs. The trace button jumps to the responsible component. Notes stay in browser storage and are included in Markdown and JSON exports.

- `#design/llm-serving/2/0/parts/1/1` opens the private KV page allocation inside the block manager. The three `src/parts-*.json` files follow node order at each level. Update the examples whenever nodes change.
- `#design/compress/0/0/test` compares two distilled INT8 students on a tablet. The practice round also tests a four-bit path. The estimates include packed weights, scales, KV and temporary workspace. Device measurements are still necessary.
- `#design/self-improve/0/0/test` audits a two-generation training run. Check which wins survive contamination and whether a control with the same budget could explain the gain. The example measures a specific arithmetic task.

The two case files in `src/compress.json` and `src/self-improve.json` each contain a practice round, C4 study and message examples. The build adds them to both the offline HTML and the weekly catalog.

## See the core idea

All 49 rounds open with a paired animation. Two methods receive the same input and run on one clock. The FlashAttention, GRPO variant, GPU execution, long-context, and 4-bit outlier rounds also have dedicated labs. Change the query block size to trade on-chip space for repeated HBM reads. In the GRPO lab, compare the clipping decision and the normalization factor separately.

- [GPU execution](https://mlquest-lab.netlify.app/#round/gpu-exec) adds an interactive H100 SXM5 execution view linking the SM thread/warp/block hierarchy, memory ladder (registers through HBM3 and NVLink/PCIe), a log-log roofline chart (ridge ≈ 295 FLOP/byte) with LLM decode, prefill, GEMM, RMSNorm, and attention presets, and a live occupancy calculator, cross-linked with `#round/flash-attn` and `#round/llm-serving`. The decode preset also counts each chat's private KV cache, so you can see why batching alone does not reach the ridge at real context lengths.
- [Long context](https://mlquest-lab.netlify.app/#round/long-context) compares full attention, sliding windows, sparse attention, MLA, and a fixed-state hybrid on one 8B baseline. It separates bytes stored from bytes read, runs a small recall experiment in the browser, and rebuilds DeepSeek-V4.1-Flash's published 890 bytes per token.
- [4-bit outlier](https://mlquest-lab.netlify.app/#round/fp4-outlier) quantizes 32 values to E2M1. Move the outlier, change how many values share a scale, and count the ordinary values that become zero.

- [CIPS](https://mlquest-lab.netlify.app/#round/cips) uses two 3D views and a step-by-step lab. Shift both log scores equally or change the hypothetical final reward. The next segment uses the preceding prefix as in [Weers et al., §3](https://arxiv.org/html/2612.36549v1#S3). Scores and the fixed coefficient in the lab are illustrative.
- The stage plays once when it scrolls into view. Use Play, or pick a numbered step to replay only that step. **Enlarge** fills the window and Escape closes it.
- RoPE, contrastive learning, the sum of two uniforms and RMSNorm have 3D scenes. Drag them or use the arrow keys to rotate.
- Several scenes run a real calculation in the page: gradient descent for overfitting, KL fitting and quantile regression, Lloyd's algorithm, a serving scheduler, and 40 simulated A/A tests. Random draws use fixed seeds.
- With reduced motion turned on, nothing plays by itself and each step jumps to its result.
- The step-by-step table is now folded under **Check the numbers**, and under **Rehearse the wording** in behavioral rounds.

The player is `src/stage.js`. Scenes live in `stage-math.js`, `stage-systems.js`, `stage-rl.js`, `stage-people.js`, `stage-mechanisms.js` and `stage-frontier.js`. Each scene is a pure function of time, `draw(T, side)`, on a 440 × 310 canvas.

## Follow an example

Every round includes a playable example. Most are folded below the animation. Pick a row to inspect its inputs, intermediate values, result and pseudocode or interview response. Switch settings to compare the same example under another assumption. A dot identifies each changed value. Play advances through the rows at 0.5× to 2× speed. Starting the mock timer hides this example until the mock ends. The numbers are illustrative.

- In **Train a math solver** (`#round/grpo`), follow prompt q37 from four sampled answers to their verifier scores and per-token advantages. Compare a mixed group with a tie. From the mixed group, jump into the C4 learner to see the same sample IDs and an example update.
- In **Size a KV cache** (`#round/cache`), select Chat C and compare eight KV heads with two. Use Build to assemble one key/value cell, one token plane and the full chat. Drag or use the arrow keys to rotate the tensor. Payload sizes exclude allocator overhead.
- In **System Design**, each of 109 directed interactions has an example payload. The selected edge, explanation and example advance together.

The player lives in `src/trace.js`. The four scenario modules are `trace-math.js`, `trace-systems.js`, `trace-reasoning.js` and `trace-rl.js`. Topic-specific drawings live in `trace-figures.js` and `cache-volume.js`. Keep `src/packets.json` aligned with the edge order in `src/systems.json`.

## Rebuilding `index.html`

`build.py` compiles all fonts, WebP artwork, KaTeX assets, CSS, JSON datasets (including `src/frontier.json` and `src/enrichments.json`), and JavaScript into a single offline `index.html` file using Python 3.10+ standard library only (no `pip` or `npm` required for the static build):

```bash
cd ml-interview-lab
python3 -B build.py
```

The build validates unique round IDs, 3 stages × 3 hints per round, 4 quiz options, 4-step progressions, >=30 field notes with valid `reportedDrills` links, and all 8 × 4 C4 system diagrams — and automatically regenerates `netlify/lib/catalog.mjs` so scheduled weekly digest emails stay 100% in sync with the question and system design catalog.

---

After a build, run `python3 -B test_briefs.py` with Python Playwright and Chromium to check the prompts, coding workspaces, hints and mock controls. Run `python3 -B test_solutions.py` to exercise the reference implementations and examples. Install PyTorch and NumPy for full coverage.

Run `python3 -B test_stages.py` to check the animations. It compares the claims with reference values, looks for clipped or colliding labels at 1440, 390 and 320 pixels, and exercises playback. Run `python3 -B test_solutions.py` to execute every worked solution and recompute key figures in the Parts map. It skips NumPy and PyTorch solutions when those packages are missing. Run `python3 -B test_parts.py` for internal operations, fault paths and links. Run `python3 -B test_workshop.py` for stress tests, diagram layout, and the FlashAttention and GRPO labs. Then run `python3 -B test_traces.py` in an environment with Python Playwright and Chromium installed. Run `python3 -B test_gpu.py` for the GPU lab, and `python3 -B test_memory.py` for the long-context and 4-bit labs. The checks exercise the offline file at 1440, 390 and 320 pixels, including both settings, row selection, C4 payloads, the 3D canvas, playback and mock mode.

## Deploying to Netlify (Optional Hosted Mode + Toggleable Weekly Emails)

Live deployment: [https://mlquest-lab.netlify.app/](https://mlquest-lab.netlify.app/)

MLQuest works completely offline as a single file, and can also be deployed on Netlify if you want browser access from anywhere and optional weekly email digests (e.g., to `josuangoc@gmail.com`).

### 1. Netlify Site Configuration

Connect this repository in Netlify with:

- **Base directory:** `ml-interview-lab`
- **Publish directory:** `.` (already configured in `netlify.toml`)
- **Functions directory:** `netlify/functions` (already configured in `netlify.toml`)

Netlify will install `@netlify/blobs` from `package.json` and bundle the ESM functions (`reminder-config.mjs` and `weekly-digest.mjs`, which imports the auto-generated `netlify/lib/catalog.mjs` helper).

### 2. Environment Variables (No Hardcoded Secrets)

Set these environment variables in **Netlify Site Configuration → Environment variables**:

| Variable | Required | Description |
| --- | --- | --- |
| `REMINDER_SECRET` | Yes (for cloud sync) | Passphrase you choose; checked via `crypto.timingSafeEqual` against the `X-Reminder-Secret` header before reading or updating cloud reminder settings. |
| `RESEND_API_KEY` | Yes (to send emails) | API key from [Resend](https://resend.com). |
| `FROM_EMAIL` | Optional | Verified sender address, e.g. `MLQuest <reminders@yourdomain.com>`. Defaults to `MLQuest <onboarding@resend.dev>` (Resend test mode only delivers to your own Resend account email until you verify a domain). |
| `SITE_URL` | Optional | Canonical base URL prioritized by `weekly-digest.mjs` for digest deep links and unsubscribe links, e.g. `https://mlquest-lab.netlify.app` (falls back to Netlify's `URL` / `DEPLOY_PRIME_URL` if omitted). |

### 3. Turning Weekly Email Reminders ON or OFF

Weekly reminders are **OFF by default** and are **never permanent**:

1. Open your deployed site and go to **Weekly Plan** ([https://mlquest-lab.netlify.app/#weekly](https://mlquest-lab.netlify.app/#weekly)).
2. Toggle the **Weekly Email Reminder** switch **ON**, enter your recipient email (pre-filled with `josuangoc@gmail.com`, editable), choose your preferred day of week and UTC hour, and optionally select focus tracks.
3. Enter your `REMINDER_SECRET` passphrase and click **Sync reminder to Netlify**.
4. The scheduled function (`netlify/functions/weekly-digest.mjs`, importing `../lib/catalog.mjs` and running hourly at `0 * * * *`) checks Netlify Blobs. If reminders are **ON** and the current UTC day/hour matches your schedule (and this ISO week has not been sent yet), it sends a digest via Resend.

**How to turn reminders OFF anytime:**
- **In the UI:** Toggle the switch to **OFF** and click **Sync reminder to Netlify** (or click **Turn OFF cloud reminders**).
- **From any reminder email:** Click the **Turn off weekly reminders (1-click)** link at the bottom of the email. It calls `GET /.netlify/functions/reminder-config?unsubscribe=<token>`, verifies the token in constant time, immediately sets `enabled: false` in Netlify Blobs, and shows a confirmation page.

### Offline Calendar Alternative (`.ics` + `mailto:`)

If you prefer not to deploy or configure email credentials, open **Weekly Plan (`#weekly`)** locally via `file://`:
- Click **Download Weekly Calendar Reminder (.ics)** to import a recurring `RRULE:FREQ=WEEKLY` event with a 15-minute `VALARM` into Google Calendar, Apple Calendar, or Outlook (removable anytime in your calendar app).
- Use **Preview & Copy Weekly Digest** or **Open in Email Client (`mailto:`)** to save or email yourself the current week’s pack with zero backend requests.

---

## Sources, Attribution & Licensing

- **Editorial separation:** All 49 interview rounds, worked solutions, engineering progressions, quizzes, 27+ visual labs, and 8 C4 system design studies are **original practice exercises** with hypothetical scale and latency figures. The 43 entries in **Field Notes** (`src/reports.json`) summarize public firsthand interview accounts and guides from employers and practitioners. Interview outcomes are self-reported. Each entry links to the original public source.
- **Inspiration:** Inspired in part by Kev Lopez’s writeup on [FAANG Research Engineer Interviews in Zurich](https://kevlopez.com/posts/faang-research-engineer-interviews-zurich/).
- **Bundled third-party assets:** KaTeX (MIT), DM Sans (OFL), and Outfit (OFL) are bundled locally in `assets/` and their license notices are embedded at the bottom of the compiled `index.html`.

## Limitations

- **Browser-local persistence:** Progress and notes live in `localStorage` (`mlquest.v1`) for the browser/origin where you open `index.html`. Use **Export progress (.json)** to back up or transfer progress between devices.
- **Hypothetical numbers in System Design:** Scale, QPS, memory, and latency targets in C4 studies are realistic practice assumptions rather than proprietary metrics from any employer.
- **Resend sender verification:** Using the default `onboarding@resend.dev` sender only delivers to the email address owning the Resend account; verify a custom domain in Resend and set `FROM_EMAIL` to send to arbitrary addresses.
- **No live code execution:** Coding rounds provide structured scratchpads, hints, pseudocode, and worked Python/PyTorch reference code without executing Python in the browser.
