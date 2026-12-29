// Quiz Arena: game-style ML interview sprint drawing from rounds[].quiz.
function arena(presetMode) {
  if (!Array.isArray(state.missed)) state.missed = [];

  if (!$('#mlq-game-style')) {
    const st = document.createElement('style');
    st.id = 'mlq-game-style';
    st.textContent = `
.mlq-game{display:grid;gap:20px}
.mlq-game-head{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap}
.mlq-game-head h1{margin:4px 0 0}
.mlq-game-stats{display:flex;gap:10px;flex-wrap:wrap}
.mlq-game-pill{display:inline-flex;align-items:center;gap:7px;padding:7px 13px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:13px;font-weight:750;color:#3b3f5c}
.mlq-game-pill.accent{background:var(--soft);border-color:#cbbcff;color:#5535c9}
.mlq-game-pill.combo{background:#fff3cf;border-color:#f0be52;color:#7a4b07}
.mlq-game-pill.warn{background:#ffe8ee;border-color:#f7b6c7;color:#a82046}
.mlq-game-setup{padding:26px;display:grid;gap:22px}
.mlq-game-modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.mlq-game-mode{text-align:left;padding:16px 18px;border-radius:14px;border:1.5px solid var(--line);background:#fbfbff;display:grid;gap:6px;transition:border-color .16s,background .16s,transform .16s}
.mlq-game-mode:hover:enabled{border-color:#b7a5f5;background:#f5f2ff;transform:translateY(-1px)}
.mlq-game-mode[aria-pressed="true"]{border-color:var(--purple);background:var(--soft);box-shadow:0 3px 0 #6944eb22}
.mlq-game-mode strong{font-family:Outfit,sans-serif;font-size:18px;font-weight:720;color:var(--ink)}
.mlq-game-mode span{font-size:13px;font-weight:500;color:var(--muted);line-height:1.45}
.mlq-game-controls{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding-top:4px;border-top:1px solid #eceef8}
.mlq-game-toggle{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:11px;border:1px solid var(--line);background:#fff;font-size:14px;font-weight:700;cursor:pointer;user-select:none}
.mlq-game-toggle:has(input:checked){border-color:#b7a5f5;background:var(--soft);color:#4f31be}
.mlq-game-toggle input{margin:0}
.mlq-game-hud{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 22px}
.mlq-game-hearts{display:inline-flex;align-items:center;gap:6px}
.mlq-game-heart{display:inline-flex;transition:transform .2s,opacity .2s,filter .2s}
.mlq-game-heart.lost{opacity:.24;filter:grayscale(1);transform:scale(.88)}
.mlq-game-timer-wrap{height:7px;background:#eceef7;border-radius:999px;overflow:hidden;margin-top:-10px}
.mlq-game-timer-bar{height:100%;background:linear-gradient(90deg,#159481,#6944eb);border-radius:inherit;transition:width .1s linear}
.mlq-game-timer-bar.low{background:linear-gradient(90deg,#e59419,#e14468)}
.mlq-game-card{padding:26px;display:grid;gap:18px}
.mlq-game-qmeta{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.mlq-game-track{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:8px;font-size:12.5px;font-weight:800;background:var(--tone,#ece6ff);color:var(--accent,#6944eb)}
.mlq-game-prompt{font-family:Outfit,sans-serif;font-size:clamp(20px,2.1vw,26px);font-weight:700;line-height:1.3;letter-spacing:-.02em;color:var(--ink)}
.mlq-game-opts{display:grid;gap:10px}
.mlq-game-opt{display:flex;align-items:flex-start;gap:13px;width:100%;text-align:left;padding:15px 18px;border-radius:14px;border:1.5px solid #d8daeb;background:#fff;font-size:15px;font-weight:600;line-height:1.45;transition:border-color .15s,background .15s,transform .15s}
.mlq-game-opt>span:last-child{min-width:0;overflow-wrap:anywhere}
.mlq-game-opt:hover:enabled{border-color:#9e88f8;background:#f7f5ff;transform:translateX(2px)}
.mlq-game-opt .keycap{flex:none;display:inline-grid;place-items:center;width:28px;height:28px;border-radius:8px;background:#f0f1fa;border:1px solid #d9dce9;font-size:13px;font-weight:800;color:#4a4f70;margin-top:-1px}
.mlq-game-opt.correct{border-color:#0e9c74;background:#e8fbf4;color:#0a543f;opacity:1}
.mlq-game-opt.correct .keycap{background:#0e9c74;border-color:#0e9c74;color:#fff}
.mlq-game-opt.wrong{border-color:#e14468;background:#fff0f4;color:#8e1836;opacity:1}
.mlq-game-opt.wrong .keycap{background:#e14468;border-color:#e14468;color:#fff}
.mlq-game-feedback{padding:18px 20px;border-radius:14px;border:1.5px solid #d5daf0;background:#f6f7fe;display:grid;gap:12px}
.mlq-game-feedback.ok{border-color:#8ee0c6;background:#eefcf6}
.mlq-game-feedback.bad{border-color:#f4b0c0;background:#fff3f6}
.mlq-game-feedback-title{font-family:Outfit,sans-serif;font-size:18px;font-weight:750;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.mlq-game-feedback.ok .mlq-game-feedback-title{color:#0a6a4f}
.mlq-game-feedback.bad .mlq-game-feedback-title{color:#a81d40}
.mlq-game-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.mlq-game-summary{padding:28px;display:grid;gap:22px}
.mlq-game-scoregrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.mlq-game-metric{padding:16px;border-radius:14px;border:1px solid var(--line);background:#fafbff;display:grid;gap:4px}
.mlq-game-metric small{font-size:12px;text-transform:uppercase;letter-spacing:.9px;font-weight:800;color:var(--muted)}
.mlq-game-metric strong{font-family:Outfit,sans-serif;font-size:28px;font-weight:800;color:var(--ink)}
.mlq-game-missed{display:grid;gap:10px}
.mlq-game-missed-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 16px;border-radius:13px;border:1px solid var(--line);background:#fff;flex-wrap:wrap}
.mlq-game-kbd-hint{font-size:13px;color:var(--muted)}
@media(max-width:760px){
  .mlq-game-modes{grid-template-columns:1fr}
  .mlq-game-scoregrid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mlq-game-setup,.mlq-game-card,.mlq-game-summary{padding:18px}
  .mlq-game-hud{padding:14px 16px}
}
`;
    document.head.appendChild(st);
  }

  let mode = presetMode || 'sprint';
  let selectedTrack = tracks[0][0];
  let timerOn = false;
  let sfxOn = false;

  let phase = 'setup'; // 'setup' | 'play' | 'summary'
  let deck = [];
  let idx = 0;
  let hearts = 3;
  let combo = 0;
  let maxCombo = 0;
  let correctCount = 0;
  let answeredCount = 0;
  let runXp = 0;
  let runMissed = [];
  let answered = false;
  let chosen = -1;
  let timedOut = false;
  let lastFirstWin = false;
  let runRecorded = false;

  const TIMER_SECONDS = 30;
  let timeLeftMs = TIMER_SECONDS * 1000;
  let timerId = 0;
  let audioCtx = null;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = 0;
    }
  }

  function beep(kind) {
    if (!sfxOn) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const playTone = (freq, start, dur, type = 'triangle', gain = 0.08) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now + start);
        g.gain.setValueAtTime(gain, now + start);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };
      if (kind === 'ok') {
        playTone(587.33, 0, 0.11);
        playTone(880, 0.08, 0.16);
      } else if (kind === 'bad') {
        playTone(220, 0, 0.14, 'sawtooth', 0.06);
        playTone(165, 0.11, 0.18, 'sawtooth', 0.06);
      } else if (kind === 'done') {
        playTone(523.25, 0, 0.12);
        playTone(659.25, 0.1, 0.12);
        playTone(783.99, 0.2, 0.22);
      }
    } catch {
      // AudioContext unavailable or blocked; ignore silently.
    }
  }

  function shuffleCopy(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function buildDeck() {
    if (mode === 'missed') {
      const missedSet = new Set(state.missed);
      const pool = rounds.filter(q => missedSet.has(q.id));
      if (pool.length) return shuffleCopy(pool).slice(0, 5);
    }
    if (mode === 'track') {
      const pool = rounds.filter(q => q.category === selectedTrack);
      const unwon = shuffleCopy(pool.filter(q => !state.wins[q.id]));
      const won = shuffleCopy(pool.filter(q => state.wins[q.id]));
      return [...unwon, ...won].slice(0, 5);
    }
    const unwon = shuffleCopy(rounds.filter(q => !state.wins[q.id]));
    const won = shuffleCopy(rounds.filter(q => state.wins[q.id]));
    return [...unwon, ...won].slice(0, 5);
  }

  function startRun(overrideMode) {
    if (overrideMode) mode = overrideMode;
    stopTimer();
    deck = buildDeck();
    if (!deck.length) {
      toast('No questions available for that mode.');
      mode = 'sprint';
      deck = buildDeck();
    }
    phase = 'play';
    idx = 0;
    hearts = 3;
    combo = 0;
    maxCombo = 0;
    correctCount = 0;
    answeredCount = 0;
    runXp = 0;
    runMissed = [];
    answered = false;
    chosen = -1;
    timedOut = false;
    lastFirstWin = false;
    runRecorded = false;
    renderArena();
    beginQuestionTimer();
  }

  function beginQuestionTimer() {
    stopTimer();
    if (!timerOn || phase !== 'play' || answered) return;
    timeLeftMs = TIMER_SECONDS * 1000;
    const startedAt = Date.now();
    timerId = setInterval(() => {
      if (phase !== 'play' || answered) {
        stopTimer();
        return;
      }
      const elapsed = Date.now() - startedAt;
      timeLeftMs = Math.max(0, TIMER_SECONDS * 1000 - elapsed);
      const bar = $('#mlq-timer-bar');
      const label = $('#mlq-timer-text');
      if (bar) {
        const pct = (timeLeftMs / (TIMER_SECONDS * 1000)) * 100;
        bar.style.width = pct.toFixed(1) + '%';
        bar.classList.toggle('low', timeLeftMs <= 8000);
      }
      if (label) label.textContent = Math.ceil(timeLeftMs / 1000) + 's';
      if (timeLeftMs <= 0) {
        stopTimer();
        submitAnswer(-1, true);
      }
    }, 100);
  }

  function submitAnswer(optionIdx, isTimeout = false) {
    if (phase !== 'play' || answered) return;
    stopTimer();
    const q = deck[idx];
    answered = true;
    chosen = optionIdx;
    timedOut = isTimeout;
    answeredCount++;

    const isCorrect = !isTimeout && optionIdx === q.quiz.correct;
    if (isCorrect) {
      const firstWin = !state.wins[q.id];
      lastFirstWin = firstWin;
      state.wins[q.id] = true;
      state.missed = state.missed.filter(id => id !== q.id);
      correctCount++;
      combo++;
      if (combo > maxCombo) maxCombo = combo;
      if (firstWin) runXp += 10;
      award();
      beep('ok');
    } else {
      lastFirstWin = false;
      hearts = Math.max(0, hearts - 1);
      combo = 0;
      if (!state.missed.includes(q.id)) state.missed.push(q.id);
      if (!runMissed.some(item => item.id === q.id)) runMissed.push(q);
      save();
      beep('bad');
    }
    renderArena();
  }

  function finishRun() {
    stopTimer();
    phase = 'summary';
    if (!runRecorded) {
      runRecorded = true;
      state.quizzes = (state.quizzes || 0) + 1;
      award();
      beep('done');
    }
    renderArena();
  }

  function nextQuestion() {
    if (phase !== 'play' || !answered) return;
    if (hearts <= 0 || idx >= deck.length - 1) {
      finishRun();
      return;
    }
    idx++;
    answered = false;
    chosen = -1;
    timedOut = false;
    lastFirstWin = false;
    renderArena();
    beginQuestionTimer();
  }

  function heartsHtml(count) {
    return `<span class="mlq-game-hearts" role="img" aria-label="Lives remaining: ${count} of 3">${[0, 1, 2]
      .map(i => `<span class="mlq-game-heart ${i >= count ? 'lost' : ''}" data-heart="${i}">${pixel('heart', 20)}</span>`)
      .join('')}</span>`;
  }

  function onKeyDown(e) {
    if (modal.open) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (phase === 'play') {
      if (!answered && e.key >= '1' && e.key <= '4') {
        e.preventDefault();
        submitAnswer(Number(e.key) - 1, false);
      } else if (answered && e.key === 'Enter') {
        e.preventDefault();
        nextQuestion();
      }
    }
  }

  window.addEventListener('keydown', onKeyDown);
  cleanups.push(() => {
    stopTimer();
    window.removeEventListener('keydown', onKeyDown);
    if (audioCtx && audioCtx.state !== 'closed') {
      try { audioCtx.close(); } catch {}
    }
  });

  function renderSetup() {
    const winsCount = rounds.filter(q => state.wins[q.id]).length;
    const missedCount = state.missed.length;
    if (mode === 'missed' && missedCount === 0) mode = 'sprint';

    const startLabel = mode === 'track'
      ? `Start ${selectedTrack} Sprint`
      : mode === 'missed'
        ? `Retry Missed (${Math.min(5, missedCount)})`
        : 'Start 5-Question Sprint';

    app.innerHTML = `<section class="mlq-game">
      <div class="mlq-game-head">
        <div>
          <div class="eyebrow">Arcade drill</div>
          <h1>Quiz Arena</h1>
        </div>
        <div class="mlq-game-stats">
          <span class="mlq-game-pill accent">${pixel('xp', 16)} ${winsCount} / ${rounds.length} mastered</span>
          <span class="mlq-game-pill">${pixel('trophy', 16)} ${state.quizzes || 0} sprints</span>
          ${missedCount ? `<span class="mlq-game-pill warn">${missedCount} missed queued</span>` : ''}
        </div>
      </div>

      <div class="panel mlq-game-setup">
        <p class="muted">Test interview intuition under pressure. You get <b>3 hearts</b> per run, instant explanations after each answer, and <b>+10 XP</b> for every new question mastered.</p>

        <div class="mlq-game-modes" role="group" aria-label="Quiz mode">
          <button type="button" class="mlq-game-mode" data-mode="sprint" aria-pressed="${mode === 'sprint'}">
            <strong>5-Question Sprint</strong>
            <span>Mixed ML tracks, prioritizing questions you have not mastered yet.</span>
          </button>
          <button type="button" class="mlq-game-mode" data-mode="track" aria-pressed="${mode === 'track'}">
            <strong>Track Focus</strong>
            <span>Drill up to 5 targeted questions from a single ML interview track.</span>
          </button>
          <button type="button" class="mlq-game-mode" data-mode="missed" aria-pressed="${mode === 'missed'}" ${missedCount ? '' : 'disabled'}>
            <strong>Retry Missed${missedCount ? ` (${missedCount})` : ''}</strong>
            <span>${missedCount ? 'Turn previous misses into wins and clear your review queue.' : 'Miss a question in any sprint to unlock targeted retries.'}</span>
          </button>
        </div>

        <div class="mlq-game-controls">
          ${mode === 'track' ? `
            <label class="row" style="gap:8px;font-size:14px;font-weight:700">
              <span>Track:</span>
              <select id="mlq-track-select" aria-label="Select track">
                ${tracks.map(t => `<option value="${esc(t[0])}" ${selectedTrack === t[0] ? 'selected' : ''}>${esc(t[1])}</option>`).join('')}
              </select>
            </label>
          ` : ''}
          <label class="mlq-game-toggle">
            <input type="checkbox" id="mlq-timer-toggle" ${timerOn ? 'checked' : ''}>
            ${icon('clock', 16)} 30s Timer
          </label>
          <label class="mlq-game-toggle">
            <input type="checkbox" id="mlq-sfx-toggle" ${sfxOn ? 'checked' : ''}>
            ${icon(sfxOn ? 'volume' : 'mute', 16)} Arcade SFX
          </label>
        </div>

        <div class="row between" style="flex-wrap:wrap;gap:12px">
          <button type="button" class="btn primary" id="mlq-start-btn">${icon('play', 17)} ${esc(startLabel)}</button>
          <span class="mlq-game-kbd-hint">Shortcuts during play: press <b>1</b>–<b>4</b> to answer, <b>Enter</b> for next</span>
        </div>
      </div>
    </section>`;

    app.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mode;
        renderArena();
      });
    });
    const trackSel = $('#mlq-track-select');
    if (trackSel) {
      trackSel.addEventListener('change', () => {
        selectedTrack = trackSel.value;
        renderArena();
      });
    }
    $('#mlq-timer-toggle')?.addEventListener('change', e => {
      timerOn = e.target.checked;
    });
    $('#mlq-sfx-toggle')?.addEventListener('change', e => {
      sfxOn = e.target.checked;
      renderArena();
    });
    $('#mlq-start-btn')?.addEventListener('click', () => startRun());
  }

  function renderPlay() {
    const q = deck[idx];
    const tInfo = tracks[trackIndex(q.category)] || tracks[0];
    const isCorrect = answered && !timedOut && chosen === q.quiz.correct;
    const isFinal = hearts <= 0 || idx >= deck.length - 1;

    app.innerHTML = `<section class="mlq-game">
      <div class="panel mlq-game-hud">
        <div class="row" style="gap:14px;flex-wrap:wrap">
          ${heartsHtml(hearts)}
          <span class="mlq-game-pill" aria-label="Question progress">${idx + 1} / ${deck.length}</span>
          ${combo >= 2 ? `<span class="mlq-game-pill combo">${pixel('fire', 15)} Combo ×${combo}</span>` : ''}
          ${timerOn ? `<span class="mlq-game-pill" id="mlq-timer-label">${icon('clock', 15)} <span id="mlq-timer-text">${Math.ceil(timeLeftMs / 1000)}s</span></span>` : ''}
        </div>
        <div class="row" style="gap:10px">
          <button type="button" class="btn small" id="mlq-quit-btn">Setup</button>
        </div>
      </div>

      ${timerOn ? `<div class="mlq-game-timer-wrap" aria-hidden="true"><div class="mlq-game-timer-bar ${timeLeftMs <= 8000 ? 'low' : ''}" id="mlq-timer-bar" style="width:${(timeLeftMs / (TIMER_SECONDS * 1000) * 100).toFixed(1)}%"></div></div>` : ''}

      <article class="panel mlq-game-card">
        <div class="mlq-game-qmeta">
          <span class="mlq-game-track" style="--tone:${tInfo[3]};--accent:${tInfo[4]}">${esc(tInfo[1])}</span>
          <span class="muted" style="font-size:13.5px;font-weight:700">${esc(q.title)} · ${esc(q.difficulty)}</span>
        </div>

        <h2 class="mlq-game-prompt">${richText(q.quiz.q)}</h2>

        <div class="mlq-game-opts" role="group" aria-label="Answer choices">
          ${q.quiz.options.map((opt, i) => {
            let cls = 'mlq-game-opt';
            if (answered) {
              if (i === q.quiz.correct) cls += ' correct';
              else if (i === chosen) cls += ' wrong';
            }
            return `<button type="button" class="${cls}" data-opt="${i}" ${answered ? 'disabled' : ''}>
              <span class="keycap" aria-hidden="true">${i + 1}</span>
              <span>${richText(opt)}</span>
            </button>`;
          }).join('')}
        </div>

        ${answered ? `
          <div class="mlq-game-feedback ${isCorrect ? 'ok' : 'bad'}" role="status">
            <div class="mlq-game-feedback-title">
              <span>${isCorrect ? 'Correct!' : timedOut ? "Time's up — lost 1 heart" : 'Not quite — lost 1 heart'}</span>
              <span style="font-size:14px">${isCorrect ? (lastFirstWin ? '+10 XP earned' : 'Already mastered (no duplicate XP)') : `Hearts left: ${hearts}`}</span>
            </div>
            <p>${richText(q.quiz.why)}</p>
            <div class="mlq-game-actions">
              <button type="button" class="btn small" id="mlq-review-btn">${icon('book', 16)} Review full round</button>
              <button type="button" class="btn primary" id="mlq-next-btn">${isFinal ? 'See results' : 'Next question'} ${icon('arrow', 17)}</button>
            </div>
          </div>
        ` : `<p class="mlq-game-kbd-hint">Press <b>1</b>–<b>4</b> or click an option to lock in your answer.</p>`}
      </article>
    </section>`;

    $('#mlq-quit-btn')?.addEventListener('click', () => {
      stopTimer();
      phase = 'setup';
      renderArena();
    });
    app.querySelectorAll('[data-opt]').forEach(btn => {
      btn.addEventListener('click', () => submitAnswer(Number(btn.dataset.opt), false));
    });
    $('#mlq-review-btn')?.addEventListener('click', () => go('round/' + q.id));
    $('#mlq-next-btn')?.addEventListener('click', nextQuestion);
  }

  function renderSummary() {
    const outOfLives = hearts === 0;
    const missedTotal = state.missed.length;
    const headline = outOfLives
      ? 'Out of hearts — great calibration run!'
      : correctCount === answeredCount
        ? 'Flawless Arena Sprint!'
        : 'Sprint complete!';

    app.innerHTML = `<section class="mlq-game">
      <div class="panel mlq-game-summary">
        <div class="row between" style="flex-wrap:wrap;gap:12px">
          <div>
            <div class="eyebrow">Run summary</div>
            <h1 style="margin:4px 0 0">${esc(headline)}</h1>
          </div>
          ${heartsHtml(hearts)}
        </div>

        <div class="mlq-game-scoregrid">
          <div class="mlq-game-metric">
            <small>Score</small>
            <strong>${correctCount} / ${answeredCount}</strong>
          </div>
          <div class="mlq-game-metric">
            <small>Hearts left</small>
            <strong>${hearts} / 3</strong>
          </div>
          <div class="mlq-game-metric">
            <small>Max combo</small>
            <strong>×${maxCombo}</strong>
          </div>
          <div class="mlq-game-metric">
            <small>XP this run</small>
            <strong>+${runXp} XP</strong>
          </div>
        </div>

        ${runMissed.length ? `
          <div class="mlq-game-missed">
            <h3>Missed in this run (${runMissed.length})</h3>
            ${runMissed.map(q => `
              <div class="mlq-game-missed-item">
                <div>
                  <b>${esc(q.title)}</b>
                  <div class="muted" style="font-size:13px">${esc(q.category)} · ${esc(q.difficulty)}</div>
                </div>
                <button type="button" class="btn small" data-round="${esc(q.id)}">Practice round ${icon('arrow', 15)}</button>
              </div>
            `).join('')}
          </div>
        ` : `<p class="muted">Zero misses this run! Every answered question is now cleared from your missed queue.</p>`}

        <div class="row" style="flex-wrap:wrap;gap:12px">
          <button type="button" class="btn primary" id="mlq-again-btn">${icon('refresh', 17)} Play again</button>
          ${missedTotal ? `<button type="button" class="btn" id="mlq-retry-missed-btn">${icon('target', 17)} Retry missed (${missedTotal})</button>` : ''}
          <button type="button" class="btn" id="mlq-setup-btn">Change mode</button>
        </div>
      </div>
    </section>`;

    app.querySelectorAll('[data-round]').forEach(btn => {
      btn.addEventListener('click', () => go('round/' + btn.dataset.round));
    });
    $('#mlq-again-btn')?.addEventListener('click', () => startRun(mode === 'missed' && !state.missed.length ? 'sprint' : mode));
    $('#mlq-retry-missed-btn')?.addEventListener('click', () => startRun('missed'));
    $('#mlq-setup-btn')?.addEventListener('click', () => {
      phase = 'setup';
      renderArena();
    });
  }

  function renderArena() {
    if (phase === 'setup') renderSetup();
    else if (phase === 'play') renderPlay();
    else renderSummary();
  }

  renderArena();
}
