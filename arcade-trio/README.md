# After Hours Arcade

Eight browser games — **Tetris**, **Alien Shooter**, **Chess**, **Tidewall**, **Glide Hockey**, **Signwright**, **Quarter Turn** and **Skyline Shift** — unified in a single retro-modern arcade hub and served from a lightweight **Cloudflare Worker** with static asset hosting.

The project began as *Arcade Trio*. The folder, Worker name, web address, health-check name and saved-data keys keep that name so existing links and records still work.

- Zero frontend build step (native ES modules, HTML5 Canvas, and CSS)
- A walkable 3D arcade with eight live cabinet demos, a playable robot and the 20-second Spark Rush challenge
- The Last Ferry, an optional 21-stage story with three difficulty settings and seven radio messages
- Eight original songs, six with a dynamic second layer. Skyline Shift shares the menu theme. The mute setting persists (see [`audio/README.md`](audio/README.md))
- Saved settings: music, effects and screen-shake levels, softer flashes, less motion, Tetris symbols, scanlines and control hints
- 27 tokens to earn across the eight games
- Automatic high-score and match-record persistence via `localStorage` on the current browser and origin (not accounts, cloud sync, or a shared leaderboard)
- SPA deep-linking (`/`, `/play/<game>`) with security headers and JSON API endpoints (`/api/health`, `/api/games`)
- Responsive desktop and mobile layouts

## Play online

**[Launch After Hours Arcade](https://arcade-trio.tuanngoccs50.workers.dev/)** — the public production release is hosted on Cloudflare Workers. No installation or account is required.

- [Tetris](https://arcade-trio.tuanngoccs50.workers.dev/play/tetris)
- [Alien Shooter](https://arcade-trio.tuanngoccs50.workers.dev/play/alien-shooter)
- [Chess](https://arcade-trio.tuanngoccs50.workers.dev/play/chess)
- [Tidewall](https://arcade-trio.tuanngoccs50.workers.dev/play/tidewall)
- [Glide Hockey](https://arcade-trio.tuanngoccs50.workers.dev/play/glide-hockey)
- [Signwright](https://arcade-trio.tuanngoccs50.workers.dev/play/signwright)
- [Quarter Turn](https://arcade-trio.tuanngoccs50.workers.dev/play/quarter-turn)

High scores and match records are stored in your browser, not a shared online leaderboard.

## Explore the arcade

Walk the robot up to a cabinet. An arrow marks the machine in reach, and the Play button shows up beside your record. Returning from a game puts you back where you left the robot.

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Move | WASD or arrows, hold Shift to run | Click or tap the floor, or drag to steer |
| Approach a machine | Focus its button with Tab and press Enter | Select the machine |
| Play after arriving | E, or activate the focused cabinet again | Select Play or the same machine again |
| Cancel the walk | Escape | Choose another destination |

Choose **Games** for the original menu, or press **1–8** from the hub to launch a game directly. The star coin opens the token tray. **Less motion** in Settings freezes the demos and idle animations while keeping the robot controllable.

**Spark Rush** turns the room into a 20-second chase. Run through each gold bolt or tap it to send the robot sprinting. The next bolt appears across the floor as soon as you collect one. Settings, a hidden tab or loss of window focus pause the timer. Finish the round to save your personal best in this browser. Escape or **End rush** cancels the round.

## The Last Ferry

Your father’s ferry vanished in a storm. A crate at the docks carries his customs stamp, dated tomorrow. Seven cabinets hold clues to what happened. Skyline Shift is a standalone game. Opening Story there takes you to the campaign map.

Walk up to a machine and select **Story** to open its first unfinished stage. You can also start from the middle of the room, the games menu or a game’s top bar. All 21 stages are open from the start. Choose any cabinet, stage and difficulty, then select **Start stage**. The bar above the game tracks the objective.

| Cabinet | Three crossings |
| --- | --- |
| Tetris | Clear a loaded dock, make two doubles, then cut a channel with a four-line clear. |
| Alien Shooter | Clear the opening wave, survive two hunter waves and confront a carrier with Nova ready. |
| Chess | Find checkmates in one, two and three moves. Black plays the forced replies. |
| Tidewall | Run a 110 m route, deliver three floats over 180 m and navigate three turns over 260 m. |
| Glide Hockey | Face Pip, Kit and Sol in short matches. The last two use Overdrive. Sol starts two goals ahead. |
| Signwright | Rewrite a wall rule, trade places with cats and guide a fuse into water on three new boards. |
| Quarter Turn | Revisit three towers in reverse with new starting angles and lamp positions. |

**Drift** gives route clues and gentler rules, including manual block drops, automatic cornering and unlimited puzzle moves. **Voyage** uses standard speed and allows five moves or turns above par in the puzzle games. **Tempest** asks for optimal puzzle routes, one guess per chess position and faster reactions in the action games. Select **Story** to restart on another setting. **Retry** repeats a stage at the same difficulty.

Every clear earns a stamp. Each machine’s three lights show the highest difficulty cleared per stage in cyan, lime or coral. Clear all three to recover a radio message. Reopen that cabinet on the map to read it again. Every difficulty can reach the ending.

The browser saves progress under `arcade-trio:last-ferry:v1` and keeps a separate record for each stage and difficulty earned. Open tabs share the highest stamps. If the browser blocks storage, keep that tab open until you can change difficulty or earn a stamp after storage becomes available again. Story runs leave free-play records, token awards, puzzle selections and saved chess matches alone. Refreshing opens the regular cabinet. Select **Story** again to resume from a stage boundary.

### Design notes

The first dock takes a single well-placed drop. The next two ask you to spot a pattern and then change pieces. Each cabinet follows that progression, with a quick retry to try a different solution. The separate assists for aiming, timing and planning draw on [Xbox’s difficulty guidance](https://docs.xbox.com/build/game-principles/accessibility/xag-deep-dives/xag-108-difficulty-options) and [the Celeste team’s discussion of Assist Mode](https://www.vice.com/en/article/celeste-difficulty-assist-mode/). A player can solve a tower at minimum par and use automatic steering on the sea wall in the same journey.

## Games

### 1. Tetris (`/play/tetris`)

Classic falling-block puzzle game built on a deterministic engine.

- **Features**: 7-bag randomizer, SRS rotation with wall kicks, ghost piece preview, 500 ms lock delay, hold slot (1 hold per turn), next-3 queue, combo multipliers, 1.5× back-to-back bonus, level acceleration, pause/resume, and local high score / best lines tracking.
- **Modes**: Marathon, or Sprint 40 (clear 40 lines as fast as possible, with its own best time).
- **Controls**:
  - `←` / `→` or `A` / `D` — Move left / right
  - `↑` / `X` — Rotate clockwise · `Z` — Rotate counter-clockwise
  - `↓` / `S` — Soft drop
  - `Space` — Hard drop (`+2` pts/cell)
  - `C` / `Shift` — Hold piece
  - `P` — Pause / Resume · `R` — Restart

### 2. Alien Shooter (`/play/alien-shooter`)

Fast-paced vertical arcade shooter against escalating alien waves. Simulation steps are clamped (`MAX_DT = 0.05s`) and subdivided (`MAX_SUBSTEP = 1/120s`) with swept circle collision (`sweptCirclesOverlap`) to prevent high-speed tunneling between steps; on slow or suspended tabs, gameplay time still advances slower than wall-clock time.

- **Features**: Kill chains up to a 3× multiplier, a chargeable Nova blast, multi-HP strikers, diving hunters from wave 4 with a lock-on warning, Mothership Boss encounters every 3rd wave with three volley patterns, a flawless-wave bonus, power-up pickups (`spread` 3-bolt shot, `shield` hit absorption, `multiplier` 2× score), invulnerability frames, particle bursts, and persistent high score / best wave tracking.
- **Controls**:
  - `←` / `→` or `A` / `D` — Move ship (pointer/touch drag also supported; touch steers relative to your thumb)
  - `Space` — Fire plasma cannon
  - `E` / `N` — Release the Nova when charged
  - `P` — Pause / Resume · `R` — Restart

### 3. Chess (`/play/chess`)

Casual 8×8 chess with both local AI and two-player pass-and-play modes. Threefold repetition and the 50-move rule are treated as automatic draws in this implementation rather than requiring a player claim; this is not a tournament adjudicator. Once an AI match result is recorded locally, undo is disabled to prevent recording the same result again; choose New Game to replay.

- **Features**: Complete legal move generation (pins, check, checkmate, stalemate), castling (kingside & queenside), en passant (including horizontal discovered-check pin safety), pawn promotion modal (Q/R/B/N), SAN move history, draw detection (insufficient material, 50-move rule, threefold repetition), FEN round-tripping, undo, hints, autosave and resume, PGN copy, board flip, and local win/draw/loss tracking.
- **Modes & AI**: `vs AI` (Easy depth-1, Medium depth-2, Hard depth-3 with quiescence search, Expert time-limited iterative deepening), all in a background worker, or two players at one board.
- **Controls**: Drag a piece, or click/tap it and then a highlighted square. On a keyboard, move with the arrow keys and select with `Enter` or `Space`.

### 4. Tidewall (`/play/tidewall`)

An endless runner. A lighthouse keeper runs along a sea wall with the tide close behind.

- **Features**: three lanes, real corners, crates and gaps to jump, nets to slide under, winches to go round, glass floats to gather, a life buoy that forgives one mistake and a whistle that draws in floats from every lane for eight seconds. A stumble lets the water gain on you. The course always leaves a way through; a test runner checks this over many random courses.
- **Controls**: `←` / `→` change lane or turn at a corner · `↑` / `Space` jump · `↓` slide · `P` pause · `R` restart. On touch, swipe in the same directions.

### 5. Glide Hockey (`/play/glide-hockey`)

Air hockey, first to seven. Eight hits in a row make the puck hot, and a goal with a hot puck counts double. Holding the puck still for three seconds gives it to the other side.

**Classic** is the default table. In **Overdrive**, aim through the moving cyan gate at the centre line. A clean crossing boosts your shot and leaves a cyan trail. Either side can earn one boost per return. Both tables use the same scoring and support single-player and local two-player matches. Changing tables starts a fresh match.

- **Modes**: three AI levels, or two players on one screen. The table lies sideways on wide screens and upright on phones.
- **Controls**: mouse, or drag on your half. Keyboard: `W` `A` `S` `D` for player one, arrow keys for player two (either set works alone) · `P` pause · `R` restart.

### 6. Signwright (`/play/signwright`)

A rule-pushing puzzle in a neon sign workshop. A thing followed by a verb is a rule: `CRATE ROLLS`, `WALL BLOCKS`. Rules read left to right or top to bottom, and only lit signs are true. Push the tiles to change what is true.

- **Verbs**: walks, rolls, blocks, shines (reach it to finish), shorts (burns out with whatever touches it), swaps (step on it to trade kinds everywhere).
- **Levels**: ten, all solved by a breadth-first solver in the unit tests.
- **Controls**: arrow keys or `W` `A` `S` `D`, or swipe · `Z` undo · `R` restart.

### 7. Quarter Turn (`/play/quarter-turn`)

A lamplighter crosses impossible buildings. If two paths look joined, they are joined, so turn the building until they do. Light every lamp, then reach the door. Pale stone marks where you can walk now.

- **Levels**: eight buildings, some with a brass block to ride. Tests prove that each can be finished, that none can be finished without an illusion, and that the turn target shown is the true minimum.
- **Controls**: click or tap pale stone, or use the arrow keys (on touch screens, the four arrow buttons, which also reach tiles hidden behind a wall) · `Q` / `E`, the buttons or a sideways swipe turn the building · `Space` ride the brass block · `Z` undo · `R` restart.

Tidewall, Glide Hockey, Signwright and Quarter Turn are original games in familiar genres, with their own rules text, levels, characters, art and music.

### 8. Skyline Shift (`/play/skyline-shift`)

Build a neighbourhood above the harbour, one suspended apartment at a time. The crane gets faster and the landing strip narrows as you reach High Line at five floors, Cloudbank at twelve and Star Pier at twenty. Keep climbing for a new record.

- Tap the playfield or press **Space** or **↓** to release. The arrow predicts where the load will land, including sideways drift. Aim for the mint strip. Three misses end the shift.
- Press **B** or **Brake** to slow the current load. You start with two charges. Hit the gold centre to align the floor perfectly and recover one charge.
- Each floor scores 100 points. Consecutive perfect drops add 50 points per streak step, up to a 250-point bonus. A regular landing or a miss breaks the streak.
- Press **P** to pause and **R** to restart. Your highest score and tallest tower are saved independently after each record landing.

Skyline Shift stores records under `arcade-trio:skyline:stats:v1` and awards under `arcade-trio:skyline:tokens:v1`. Older arcade tabs can still save their own progress. Opening the updated arcade copies any Skyline records or tokens found in the earlier shared saves.

If a free-play record or token cannot be saved, keep the tab open. Use **Retry save** once storage is available. Refocusing the tab also retries pending changes against the latest saved data. Closing the tab while the warning is visible can lose unsaved progress.

Concurrent tabs save each batch separately before combining the batches under a Web Lock. While combining shared stats, the arcade keeps a separate copy of the totals and batch IDs until cleanup finishes. This lets an older tab save another game without making the updated arcade count a win twice. Browsers without Web Locks read the separate batches directly, which can use more local storage.

### Accessibility limits

All eight games can be played from the keyboard. Chess, Signwright and Quarter Turn have no clock, and the buttons in the two puzzle games are at least 44 px on touch screens. Signwright announces its rules and Quarter Turn shows its lamp and turn counts as text. Skyline Shift announces landings and misses. Board positions and the moving crane guide are visual.

Each machine in the room is a keyboard-accessible button. The room announces the game in reach. Spark Rush has a keyboard-accessible pickup button, but the positions of the robot and sparks are visual.

Use the top bar inside any game to switch titles, toggle sound, open settings, or return to the hub. Opening settings pauses Tetris, Alien Shooter, Tidewall, Glide Hockey and Skyline Shift. Chess and the two puzzle games have no clock, so they carry on.

## Architecture

```text
arcade-trio/
├── public/                     # Static assets served via Cloudflare Workers ASSETS binding
│   ├── index.html              # SPA shell
│   ├── _headers                # Security headers for directly served assets
│   ├── js/
│   │   ├── app.js              # Router, game loader, shared top bar
│   │   ├── voyage.js, ferryPanel.js  # Story stages, game rules, progress and illustrated map
│   │   ├── room.js             # Room controls, proximity prompts and challenge lifecycle
│   │   ├── roomMotion.js, sparkRush.js   # Movement, bounds, pickups and scoring
│   │   ├── roomCamera.js, roomArt.js, roomPilot.js  # Perspective, scenery and robot
│   │   ├── hub.js              # Cabinets, records and token tray
│   │   ├── attract.js, bots.js, demoScripts.js  # Live cabinet demos and what drives them
│   │   ├── stage.js            # Frame shared by the four newer games: sizing, loop, pause, keys, results
│   │   ├── levels.js           # Level buttons shared by the puzzle games
│   │   ├── sound.js, songs.js  # Effects, mute preference, volume and looping songs
│   │   ├── music.js            # Synthesised stand-in score for when a song cannot load
│   │   ├── audioManifest.js    # Generated list of audio files and loop points
│   │   ├── settings.js, settingsPanel.js  # Saved preferences and their dialog
│   │   ├── tokens.js, toast.js, coach.js  # Tokens, notices and control hints
│   │   └── storage.js, persist.js         # localStorage records and safe read/write
│   ├── audio/                  # Songs, effects and their licence notices (built from ../audio)
│   ├── fonts/                  # Bungee and Barlow Semi Condensed (SIL OFL, licences included)
│   ├── styles/                 # room.css, hub.css, ferry.css and stage.css
│   └── games/
│       ├── tetris/             # tetrisEngine.js, tetrisView.js, tetrisArt.js, tetris.css
│       ├── alien-shooter/      # alienEngine.js, alienView.js, alienArt.js, alien.css
│       ├── chess/              # chessEngine.js, chessAI.js, chessWorker.js, chessBrain.js,
│       │                       # chessSave.js, chessPieces.js, chessView.js, chess.css
│       ├── tidewall/           # tidewallEngine.js, tidewallView.js, tidewallArt.js, tidewall.css
│       ├── glide-hockey/       # hockeyEngine.js, hockeyView.js, hockeyArt.js, hockey.css
│       ├── signwright/         # signwrightEngine.js, signwrightLevels.js, signwrightView.js, signwrightArt.js
│       ├── skyline-shift/      # skylineEngine.js, skylineArt.js, skylineView.js, skyline.css
│       └── quarter-turn/       # quarterEngine.js, quarterLevels.js, quarterView.js, quarterArt.js
├── audio/                      # Sources of the music and effects, and the script that renders them
├── src/
│   └── worker.js               # Cloudflare Worker: /api/health, /api/games, 404 API, SPA fallback + headers
├── tests/
│   ├── unit/                   # Room movement, projection, Spark Rush, engines, levels, settings, storage and audio
│   ├── worker.test.js          # 11 Worker route & security-header tests
│   ├── e2e.mjs                 # Modular Playwright Chromium E2E runner against live wrangler dev
│   └── e2e/                    # platform.e2e.mjs, room.e2e.mjs, voyage.e2e.mjs, tetris.e2e.mjs, alien.e2e.mjs, chess.e2e.mjs,
│                               # action.e2e.mjs, puzzles.e2e.mjs, skyline.e2e.mjs, audio.e2e.mjs, regressions.e2e.mjs
├── wrangler.jsonc              # Cloudflare Workers config
└── package.json
```

Each game strictly separates pure, testable simulation logic (`*Engine.js`, `chessAI.js`) from DOM/Canvas rendering (`*View.js`).

The room uses a fixed perspective camera. Canvas draws the scenery from 3D coordinates at startup and on resize. CSS projects each live game demo onto its cabinet glass. A separate canvas draws the robot as it moves. The same camera maps floor taps back into the walkable area. This works without WebGL or a frontend build step.

### Worker Routes

| Route | Method | Behavior |
| --- | --- | --- |
| `/api/health` | `GET`, `HEAD` | Returns `200` JSON `{ ok: true, service: "arcade-trio", games, timestamp }` |
| `/api/games` | `GET`, `HEAD` | Returns `200` JSON array of the 8 game metadata objects |
| `/api/*` | Any | Returns `404` JSON `{ error: "Not Found" }` |
| Static assets | `GET`, `HEAD` | Served directly from `public/` by Workers Static Assets, with headers set via `public/_headers` |
| `/`, `/play`, the eight named game routes (with optional trailing slash) | `GET`, `HEAD` | Serves the SPA shell with `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` |
| Unknown page or missing asset | `GET`, `HEAD` | Returns `404` instead of the HTML shell |
| Non-API routes | Other (`POST`, etc.) | Returns `405 Method Not Allowed` with `Allow: GET, HEAD` |

## Local Development

Prerequisites: Node.js **22.19.0 or newer** and npm (required by the pinned Wrangler version). For Cloudflare Builds, the default Node.js 24 runtime is suitable.

```bash
cd arcade-trio
npm ci
npm run dev
```

Open `http://127.0.0.1:8787`.

> **Note**: In environments where the global `npx` shim is broken, invoke Wrangler directly via `./node_modules/.bin/wrangler` or `npm exec -- wrangler` (all `npm run` scripts already resolve local binaries automatically).

## Testing

```bash
cd arcade-trio
npm run test:unit     # 179 unit/mock tests
npm run test:worker   # 11 Worker route & security-header tests
npm run test:e2e      # 95 Chromium scenarios and 1 HTTP suite against live wrangler dev
node tests/e2e.mjs progress     # Concurrent writes and simultaneous retries from two Chromium tabs
node tests/e2e.mjs skyline      # Crane timing, records, tokens, retries and touch controls
node tests/e2e.mjs voyage       # Two tabs, storage recovery, compact keyboard navigation and all 21 stages
node tests/e2e.mjs room action  # Focus on the arcade, Spark Rush, Tidewall and Glide Hockey
npm test              # Runs unit, worker, and E2E suites sequentially
```

Verify Cloudflare Workers bundling without deploying:

```bash
./node_modules/.bin/wrangler deploy --dry-run
```

If using a preinstalled Chromium binary for Playwright E2E, set `CHROMIUM_PATH` (and `LD_LIBRARY_PATH` if needed) before running `npm run test:e2e`. The modular E2E suite starts a live local Wrangler server on an OS-assigned port and waits for readiness from its spawned child process. It covers desktop (`1280×800`), emulated touch mobile portrait (`390×844`) and landscape (`844×390`), keyboard access, storage recovery, module retries, XSS safety, animation-loop and interval leaks, and live `wrangler dev` routes. Physical phones, Safari and screen readers need separate checks.

The campaign playthrough starts with an empty browser profile and checks the saved stamps after every win. It uses real-time keyboard and mouse input. For Alien Shooter and Glide Hockey a test observer reads positions to aim the mouse. The puzzles use keyboard solutions, including a six-turn walk around the Bell lift. Expect a few minutes for the full crossing.

**Earlier verification (24 December 2026).** The counts in this section describe the suites before the UX update. The authoring-agent report for revision `e9eacd89d61a77d8f8587640d2c79212e5757b73` records successful clean verification on gpu-a240 (Chrome for Testing 159.0.8154.6, Wrangler 4.177.0): 41/41 unit tests, 11/11 Worker mocks, dry-run bundling, and 17/17 Chromium E2E scenarios. This is historical reported evidence for that revision, not an independent browser replay of the subsequent review fixes.

The subsequent review added a single-activation touch regression mock, an explicit **Reload Page** recovery option for failed nested module imports (entry-only Retry cannot clear an already cached dependency failure), and child-specific E2E readiness guards. At that point the suite contained 44 unit/mock tests, 11 Worker mocks and 18 E2E scenarios. Independent re-audit of the amended source and test runner reproduced **44/44** unit/mock tests, **11/11** Worker mocks, dry-run bundling, **20/20** additional local Wrangler HTTP probes, and **18/18** full Chromium E2E scenarios (Chromium 158.0.8127.0, Wrangler 4.177.0). This includes the newly added nested-module reload scenario and exact single hard-drop assertion for a native emulated touch tap. Browser rAF cadence is not a game-render FPS measurement. No production Cloudflare deployment was performed during verification; smoke-test the live URL after deploying.

## Free Cloudflare Workers Deployment Guide

After Hours Arcade fits comfortably within the **Cloudflare Workers Free plan**, which includes **unlimited static asset requests** and **100,000 Worker requests/day** on a free `*.workers.dev` subdomain.

### Option A — Deploy via CLI

```bash
cd arcade-trio
npm ci
./node_modules/.bin/wrangler login   # or: npx wrangler login
npm run deploy
```

Wrangler reads `wrangler.jsonc`, uploads the static files in `./public`, deploys `src/worker.js`, and prints your live `https://arcade-trio.<your-subdomain>.workers.dev` URL.

### Option B — Deploy via GitHub CI / Cloudflare Dashboard

1. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Import a repository**.
2. Connect `tuanngocfun/vibe-coding-projects`.
3. Select branch `projects` (after merging) or `arcade-trio`.
4. Configure the build settings:
   - **Root Directory**: `arcade-trio`
   - **Project name**: `arcade-trio` (matches the Wrangler configuration)
   - **Build command**: leave empty (there is no frontend compilation step; dependencies are installed automatically)
   - **Deploy command**: `npm run deploy`
5. Click **Save and Deploy**. Every push to the selected branch will automatically redeploy the arcade.
