# MLQuest — Offline-First ML Interview Practice Lab

**Live site:** [https://mlquest-lab.netlify.app/](https://mlquest-lab.netlify.app/)

MLQuest is a self-contained, single-file HTML practice lab for machine learning research engineer, applied scientist, and ML systems interviews. Open `index.html` directly from disk (`file://`) with **zero network requests**, **zero model/GPU dependencies**, and full offline persistence in your browser.

## What’s Inside

- **33 Staged Interview Rounds** across 6 tracks (*ML Foundations*, *ML Coding*, *Deep Learning*, *ML Systems*, *Research*, and *Behavioral*):
  - Phased 3-stage interviewer dialogue with `"Ask the interviewer"` prompts and persisted scratchpad notes.
  - Escalating 3-level hint ladder (*Nudge → Direction → Key Step*) that avoids premature spoilers.
  - Explicit solution reveal with locally bundled KaTeX math rendering, copyable code, follow-up questions, and a 3-point self-assessment rubric.
- **Interactive Visual Labs** (pure SVG/Canvas, zero external libraries) embedded directly inside key rounds (e.g., Top-p cumulative mass, rotating 3D K-means, Sum of two uniforms, RoPE / attention, KV-cache & GQA sizing, GRPO, KL divergence, FlashAttention, LoRA, speculative decoding).
- **Quiz Arena (`#quiz`)**: 5-question sprints, Track Focus, and Retry Missed modes with 3 pixel hearts, combo streaks, optional 30s countdown timer, optional synthesized Web Audio SFX, keyboard shortcuts (`1`–`4`, `Enter`), instant explanations, and deduplicated XP tracking.
- **Interactive C4 System Design Workshop (`#design`)**: 4 ML architecture studies (*One song at login*, *Train a math solver*, *Parcel delivery ETA*, *Research copilot*), each with 4 zoom levels (Context, Containers, Components, Code) and animated step-by-step data flow inspection.
- **30 Sourced Field Notes (`#notes`)**: 22 firsthand interview accounts and 8 official hiring guides, searchable and filterable, each paired with an original practice drill.
- **Weekly Practice Planner & Toggleable Reminders (`#weekly`)**: deterministic ISO-week study pack (4 rounds + 1 C4 case + 1 quiz sprint), offline `.ics` calendar export, digest preview + `mailto:`, and optional Netlify scheduled email delivery.

---

## Quick Start (100% Offline)

1. Open `index.html` directly in any modern browser (`file:///.../ml-interview-lab/index.html`).
2. Progress, notes, bookmarks, streaks, and weekly reminder preferences are stored locally in `localStorage` under `mlquest.v1`.
3. Use **Progress & settings → Download notes (.md)** to export your written notes anytime.

## Rebuilding `index.html`

`build.py` compiles all fonts, artwork, KaTeX assets, CSS, JSON datasets, and JavaScript into a single offline `index.html` file using Python 3.10+ standard library only (no `pip` or `npm` required for the static build):

```bash
cd ml-interview-lab
python3 -B build.py
```

The build validates unique round IDs, 3 stages × 3 hints per round, 4 quiz options, 30 field notes with valid `reportedDrills` links, and all 4 × 4 C4 system diagrams.

---

## Deploying to Netlify (Optional Hosted Mode + Toggleable Weekly Emails)

Live deployment: [https://mlquest-lab.netlify.app/](https://mlquest-lab.netlify.app/)

MLQuest works completely offline as a single file, and can also be deployed on Netlify if you want browser access from anywhere and optional weekly email digests (e.g., to `josuangoc@gmail.com`).

### 1. Netlify Site Configuration

Connect this repository in Netlify with:

- **Base directory:** `ml-interview-lab`
- **Publish directory:** `.` (already configured in `netlify.toml`)
- **Functions directory:** `netlify/functions` (already configured in `netlify.toml`)

Netlify will install `@netlify/blobs` from `package.json` and bundle the two ESM functions (`reminder-config.mjs` and `weekly-digest.mjs`).

### 2. Environment Variables (No Hardcoded Secrets)

Set these environment variables in **Netlify Site Configuration → Environment variables**:

| Variable | Required | Description |
| --- | --- | --- |
| `REMINDER_SECRET` | Yes (for cloud sync) | Passphrase you choose; checked via `crypto.timingSafeEqual` against the `X-Reminder-Secret` header before reading or updating cloud reminder settings. |
| `RESEND_API_KEY` | Yes (to send emails) | API key from [Resend](https://resend.com). |
| `FROM_EMAIL` | Optional | Verified sender address, e.g. `MLQuest <reminders@yourdomain.com>`. Defaults to `MLQuest <onboarding@resend.dev>` (Resend test mode only delivers to your own Resend account email until you verify a domain). |
| `SITE_URL` | Optional | Canonical base URL for digest deep links and unsubscribe links, e.g. `https://mlquest-lab.netlify.app` (auto-detected from Netlify's `URL` env var if omitted). |

### 3. Turning Weekly Email Reminders ON or OFF

Weekly reminders are **OFF by default** and are **never permanent**:

1. Open your deployed site and go to **Weekly Plan** ([https://mlquest-lab.netlify.app/#weekly](https://mlquest-lab.netlify.app/#weekly)).
2. Toggle the **Weekly Email Reminder** switch **ON**, enter your recipient email (pre-filled with `josuangoc@gmail.com`, editable), choose your preferred day of week and UTC hour, and optionally select focus tracks.
3. Enter your `REMINDER_SECRET` passphrase and click **Sync reminder to Netlify**.
4. The scheduled function (`netlify/functions/weekly-digest.mjs`, running hourly at `0 * * * *`) checks Netlify Blobs. If reminders are **ON** and the current UTC day/hour matches your schedule (and this ISO week has not been sent yet), it sends a digest via Resend.

**How to turn reminders OFF anytime:**
- **In the UI:** Toggle the switch to **OFF** and click **Sync reminder to Netlify** (or click **Turn OFF cloud reminders**).
- **From any reminder email:** Click the **Turn off weekly reminders (1-click)** link at the bottom of the email. It calls `GET /.netlify/functions/reminder-config?unsubscribe=<token>`, verifies the token in constant time, immediately sets `enabled: false` in Netlify Blobs, and shows a confirmation page.

### Offline Calendar Alternative (`.ics` + `mailto:`)

If you prefer not to deploy or configure email credentials, open **Weekly Plan (`#weekly`)** locally via `file://`:
- Click **Download Weekly Calendar Reminder (.ics)** to import a recurring `RRULE:FREQ=WEEKLY` event with a 15-minute `VALARM` into Google Calendar, Apple Calendar, or Outlook (removable anytime in your calendar app).
- Use **Preview & Copy Weekly Digest** or **Open in Email Client (`mailto:`)** to save or email yourself the current week’s pack with zero backend requests.

---

## Sources, Attribution & Licensing

- **Editorial separation:** All 33 interview rounds, worked solutions, quizzes, visual labs, and 4 C4 system design studies are **original practice exercises** with hypothetical scale and latency figures. The 30 entries in **Field Notes** (`src/reports.json`) summarize public firsthand interview accounts and official company hiring guides; outcomes are self-reported and linked directly to their original public sources.
- **Inspiration:** Inspired in part by Kev Lopez’s writeup on [FAANG Research Engineer Interviews in Zurich](https://kevlopez.com/posts/faang-research-engineer-interviews-zurich/).
- **Bundled third-party assets:** KaTeX (MIT), DM Sans (OFL), and Outfit (OFL) are bundled locally in `assets/` and their license notices are embedded at the bottom of the compiled `index.html`.

## Limitations

- **Browser-local persistence:** Progress and notes live in `localStorage` (`mlquest.v1`) for the browser/origin where you open `index.html`. Moving the local file path or clearing site data can reset storage; export notes regularly via **Download notes (.md)**.
- **Hypothetical numbers in System Design:** Scale, QPS, memory, and latency targets in C4 studies are realistic practice assumptions rather than proprietary metrics from any employer.
- **Resend sender verification:** Using the default `onboarding@resend.dev` sender only delivers to the email address owning the Resend account; verify a custom domain in Resend and set `FROM_EMAIL` to send to arbitrary addresses.
- **No live code execution:** Coding rounds provide structured scratchpads, hints, and worked reference code without executing Python in the browser.
