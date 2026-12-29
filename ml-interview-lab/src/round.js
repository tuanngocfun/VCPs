// Phased practice round view: scenario, optional visual lab, 3-stage walkthrough,
// escalating hints, KaTeX/code solution, follow-up, and rubric completion.
function roundView(q) {
  const hintTiers = ['Nudge', 'Direction', 'Key Step'];
  const tIdx = Math.max(0, trackIndex(q.category));
  const trackMeta = tracks[tIdx] || ['Practice', q.category, '', '#ece6ff', '#6944eb'];
  const hasSystem = systems.some(s => s.id === q.id);

  function normalizeWork(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const n = Array.isArray(r.notes) ? r.notes : [];
    const a = Array.isArray(r.asked) ? r.asked : [];
    const h = Array.isArray(r.hints) ? r.hints : [];
    const rb = Array.isArray(r.rubric) ? r.rubric : [];
    const hints = q.stages.map((_, i) => Math.max(0, Math.min(3, Number(h[i]) || 0)));
    const when = typeof r.when === 'number' ? r.when : Date.now();
    return {
      stage: Number.isInteger(r.stage) && r.stage >= 0 && r.stage < q.stages.length ? r.stage : 0,
      notes: q.stages.map((_, i) => String(n[i] ?? '')),
      asked: q.stages.map((_, i) => Boolean(a[i])),
      hints,
      maxHint: Math.max(Number(r.maxHint) || 0, ...hints),
      mockHints: Math.max(0, Number(r.mockHints) || 0),
      rubric: q.rubric.map((_, i) => Boolean(rb[i])),
      final: String(r.final ?? ''),
      revealed: Boolean(r.revealed),
      followRevealed: Boolean(r.followRevealed),
      done: Boolean(r.done),
      when,
      lastReviewed: typeof r.lastReviewed === 'number' ? r.lastReviewed : when
    };
  }

  const work = normalizeWork(state.work[q.id]);
  if (state.work[q.id]) state.work[q.id] = work;

  function persist() {
    const now = Date.now();
    work.when = now;
    work.lastReviewed = now;
    state.work[q.id] = work;
    save();
  }

  let activeCodeTab = (q.code && q.code.trim()) ? 'code' : 'pseudocode';

  const mock = {
    open: false,
    presetMin: 45,
    remainingSec: 45 * 60,
    running: false,
    active: false,
    elapsedSec: 0,
    sessionHints: 0,
    pendingHintStage: null,
    debrief: null,
    timerId: null
  };

  function formatClock(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function stopMockTimer() {
    if (mock.timerId) {
      clearInterval(mock.timerId);
      mock.timerId = null;
    }
    mock.running = false;
  }
  cleanups.push(stopMockTimer);

  function nextRoundTarget() {
    const idx = rounds.findIndex(r => r.id === q.id);
    const ordered = rounds.slice(idx + 1).concat(rounds.slice(0, idx));
    return ordered.find(r => !state.work[r.id] && !done(r))
      || ordered.find(r => !done(r))
      || ordered[0]
      || q;
  }

  function copyCodeText(text, btn) {
    const finish = ok => {
      if (!ok) {
        toast('Could not copy automatically. Select and copy manually.');
        return;
      }
      toast('Code copied to clipboard');
      if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = `${icon('check', 16)} Copied`;
        btn.classList.add('is-copied');
        const t = setTimeout(() => {
          if (btn.isConnected) {
            btn.innerHTML = orig;
            btn.classList.remove('is-copied');
          }
        }, 1800);
        cleanups.push(() => clearTimeout(t));
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => finish(true), () => fallbackCopy(text, finish));
    } else {
      fallbackCopy(text, finish);
    }
  }

  function fallbackCopy(text, cb) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      cb(ok);
    } catch {
      cb(false);
    }
  }

  function stageHasProgress(i) {
    return work.asked[i] || work.notes[i].trim().length > 0 || work.hints[i] > 0;
  }

  app.innerHTML = `<article class="round" style="--track-tone:${trackMeta[3]};--track-accent:${trackMeta[4]}">
    <div class="round-nav-bar row between">
      ${back('bank', 'Question bank')}
      <div class="round-top-actions row">
        <button type="button" class="btn small round-mock-toggle" data-mock-toggle aria-expanded="false">${icon('clock', 16)} <span data-mock-toggle-label>Mock timer</span></button>
        ${hasSystem ? `<button class="btn small round-c4-btn" data-open-c4>${icon('network', 17)} Open C4 Architecture</button>` : ''}
        ${bookmark(q)}
      </div>
    </div>

    <section class="panel round-mock-bar" data-mock-bar hidden aria-label="Mock interview timer"></section>
    <section class="panel round-debrief-card" data-mock-debrief hidden aria-label="Mock interview debrief"></section>

    <div class="round-header">
      <div class="round-badges row">
        <span class="round-track-pill">${esc(trackMeta[1])}</span>
        <span class="round-done-pill" data-done-pill ${work.done ? '' : 'hidden'}>${icon('check', 15)} Completed</span>
      </div>
      <h1>${esc(q.title)}</h1>
      <div class="round-meta-slot" data-meta-slot>${meta(q, true)}</div>
    </div>

    <section class="panel round-brief" aria-label="Scenario and interview prompt">
      <div class="round-brief-grid">
        <div class="round-brief-block">
          <div class="eyebrow">Scenario</div>
          <div class="round-scenario-text">${paragraphs(q.scenario)}</div>
        </div>
        <div class="round-prompt-box">
          <div class="eyebrow">Your Prompt</div>
          <p class="round-prompt-text">${richText(q.prompt)}</p>
        </div>
      </div>
    </section>

    <section data-stage aria-label="Core idea animation"></section>
    ${scenes[q.id] && q.id !== 'cache'
      ? `<details class="panel numbers" data-numbers><summary>${q.category === 'Behavioral' ? 'Rehearse the wording' : 'Check the numbers'} <small class="muted">${q.category === 'Behavioral' ? 'Sample sentences, line by line' : 'Step through a small example with its pseudocode'}</small>${icon('down', 18)}</summary><section data-trace aria-label="Interactive example"></section></details>`
      : '<section data-trace aria-label="Interactive example"></section>'}
    <section class="round-lab-slot" id="round-lab-slot" hidden></section>

    <section class="panel round-walkthrough" aria-label="3-stage interview walkthrough">
      <div class="round-section-head row between">
        <div>
          <div class="eyebrow">Phased interview walkthrough</div>
          <h2>Work through the problem in 3 stages</h2>
        </div>
        <span class="round-stage-summary" data-stage-summary></span>
      </div>
      <div class="round-stepper" role="tablist" aria-label="Interview stages" data-stepper></div>
      <div class="round-stage-body" role="tabpanel" data-stage-panel></div>
    </section>

    <section class="panel round-solution" id="round-solution" aria-label="Worked solution" data-solution-section></section>

    <section class="panel round-followup" aria-label="Follow-up and self-assessment">
      <div class="round-followup-block">
        <div class="eyebrow">Interviewer follow-up</div>
        <h3>${richText(q.follow)}</h3>
        <div class="round-field-head row between">
          <label for="round-final-notes">Your follow-up response</label>
          <span class="round-saved-note" data-final-saved aria-live="polite">${work.final.trim() ? 'Saved locally' : 'Auto-saves locally'}</span>
        </div>
        <textarea id="round-final-notes" class="round-textarea" rows="4" placeholder="Outline how you would respond to this follow-up question...">${esc(work.final)}</textarea>
        <div class="round-follow-actions row">
          <button class="btn small" data-toggle-follow aria-expanded="${work.followRevealed}">
            ${icon('chat', 16)} <span data-follow-btn-label>${work.followRevealed ? 'Hide sample reply' : 'Reveal sample reply'}</span>
          </button>
        </div>
        <div class="round-reply-card" data-follow-reply ${work.followRevealed ? '' : 'hidden'}>
          <div class="round-sublabel">Strong follow-up angle</div>
          ${paragraphs(q.reply)}
        </div>
      </div>

      <div class="round-rubric-block">
        <div class="row between round-rubric-head">
          <div>
            <div class="eyebrow">Self-assessment rubric</div>
            <h3>Check your coverage before finishing</h3>
          </div>
          <span class="round-rubric-count" data-rubric-count></span>
        </div>
        <div class="round-rubric-list" data-rubric-list>
          ${q.rubric.map((item, idx) => `
            <label class="round-rubric-item ${work.rubric[idx] ? 'is-checked' : ''}">
              <input type="checkbox" data-rubric="${idx}" ${work.rubric[idx] ? 'checked' : ''}>
              <span>${richText(item)}</span>
            </label>`).join('')}
        </div>
      </div>

      <div class="round-complete-bar" data-complete-bar></div>
    </section>

    <section class="panel round-ref-card row between" aria-label="Primary reference">
      <div>
        <div class="eyebrow">Reference</div>
        <p class="round-ref-link">${link(q.url, q.ref)}</p>
      </div>
      ${hasSystem ? `<button class="btn small" data-open-c4>${icon('network', 16)} C4 System Diagram</button>` : ''}
    </section>
  </article>`;

  const root = app.querySelector('.round');
  const qSel = sel => root.querySelector(sel);

  const traceSlot = qSel('[data-trace]');
  const stopTrace = mountTrace(q, traceSlot);
  const numbers = qSel('[data-numbers]');
  if (numbers) numbers.ontoggle = () => { if (!numbers.open) stopTrace(); };
  const stageSlot = qSel('[data-stage]');
  const stopStage = mountStage(q, stageSlot);

  // Mount interactive visual lab if available for this question
  const labSlot = qSel('#round-lab-slot');
  if (labSlot && typeof renderLab === 'function') {
    const mounted = renderLab(q, labSlot);
    if (mounted || labSlot.childElementCount > 0 || labSlot.textContent.trim().length > 0) {
      labSlot.hidden = false;
    }
  }

  function renderStepper() {
    const activeCount = q.stages.filter((_, i) => stageHasProgress(i)).length;
    qSel('[data-stage-summary]').textContent = `${activeCount} / ${q.stages.length} stages touched`;
    qSel('[data-stepper]').innerHTML = q.stages.map((st, i) => {
      const active = work.stage === i;
      const touched = stageHasProgress(i);
      const hasNotes = work.notes[i].trim().length > 0;
      return `<button
        type="button"
        role="tab"
        id="round-tab-${i}"
        aria-selected="${active}"
        aria-controls="round-panel-${i}"
        class="round-step-tab ${active ? 'is-active' : ''} ${touched ? 'is-touched' : ''}"
        data-stage-tab="${i}">
        <span class="round-step-num">${hasNotes ? icon('check', 14) : i + 1}</span>
        <span class="round-step-copy">
          <small>Stage ${i + 1}</small>
          <strong>${richText(st.name)}</strong>
        </span>
        ${work.hints[i] > 0 ? `<span class="round-step-chip" title="${work.hints[i]} hint${work.hints[i] === 1 ? '' : 's'} used">${work.hints[i]}/3</span>` : ''}
      </button>`;
    }).join('');
  }

  function syncMockClockUI() {
    const disp = qSel('[data-mock-display]');
    if (disp) {
      disp.textContent = formatClock(mock.remainingSec);
      disp.classList.toggle('is-warn', mock.active && mock.remainingSec > 0 && mock.remainingSec <= 300);
      disp.classList.toggle('is-over', mock.remainingSec === 0);
    }
    const toggleBtn = qSel('[data-mock-toggle]');
    const toggleLabel = qSel('[data-mock-toggle-label]');
    if (toggleBtn && toggleLabel) {
      toggleBtn.classList.toggle('is-live', mock.active);
      toggleBtn.setAttribute('aria-expanded', String(mock.open));
      toggleLabel.textContent = mock.active ? `Mock ${formatClock(mock.remainingSec)}` : 'Mock timer';
    }
  }

  function renderMockBar() {
    traceSlot.hidden = mock.active;
    if (numbers) numbers.hidden = mock.active;
    stageSlot.hidden = mock.active || !scenes[q.id];
    if (mock.active) { stopTrace(); stopStage(); }
    const bar = qSel('[data-mock-bar]');
    const debriefEl = qSel('[data-mock-debrief]');
    syncMockClockUI();

    if (bar) {
      bar.hidden = !mock.open;
      if (mock.open) {
        const warnCls = mock.remainingSec === 0 ? 'is-over' : (mock.active && mock.remainingSec <= 300 ? 'is-warn' : '');
        bar.innerHTML = `
          <div class="round-mock-left row">
            <span class="round-mock-badge ${mock.active ? 'is-live' : ''} ${warnCls}" data-mock-display>${formatClock(mock.remainingSec)}</span>
            <div class="round-mock-presets row" role="group" aria-label="Mock duration">
              ${[30, 45, 60].map(m => `<button type="button" class="round-mock-preset ${mock.presetMin === m ? 'is-selected' : ''}" data-mock-preset="${m}" ${mock.running ? 'disabled' : ''}>${m} min</button>`).join('')}
            </div>
          </div>
          <div class="round-mock-controls row">
            ${mock.running
              ? `<button type="button" class="btn small" data-mock-pause>${icon('pause', 15)} Pause</button>`
              : `<button type="button" class="btn small primary" data-mock-start>${icon('play', 15)} ${mock.active ? 'Resume' : 'Start'}</button>`}
            <button type="button" class="btn small" data-mock-reset>${icon('refresh', 15)} Reset</button>
            ${mock.active || mock.elapsedSec > 0 ? `<button type="button" class="btn small" data-mock-finish>${icon('check', 15)} Finish &amp; debrief</button>` : ''}
          </div>`;
      }
    }

    if (debriefEl) {
      debriefEl.hidden = !mock.debrief;
      if (mock.debrief) {
        const d = mock.debrief;
        const rubricScore = work.rubric.filter(Boolean).length;
        const followupYes = work.final.trim().length > 0;
        debriefEl.innerHTML = `
          <div class="row between round-debrief-head">
            <div>
              <div class="eyebrow">Mock interview debrief${d.timedOut ? ' · Time elapsed' : ''}</div>
              <h3>Session summary</h3>
            </div>
            <button type="button" class="btn small" data-mock-dismiss>Dismiss</button>
          </div>
          <div class="round-debrief-grid">
            <div class="round-debrief-stat">
              <small>Time spent</small>
              <strong>${formatClock(d.elapsedSec)} <span class="muted">/ ${formatClock(d.budgetSec)}</span></strong>
            </div>
            <div class="round-debrief-stat">
              <small>Hints used</small>
              <strong>${d.hintsUsed}</strong>
            </div>
            <div class="round-debrief-stat">
              <small>Rubric score</small>
              <strong>${rubricScore} / ${q.rubric.length}</strong>
            </div>
            <div class="round-debrief-stat">
              <small>Follow-up drafted</small>
              <strong>${followupYes ? 'Yes' : 'No'}</strong>
            </div>
          </div>`;
      }
    }
  }

  function startMock() {
    if (mock.remainingSec <= 0) {
      mock.remainingSec = mock.presetMin * 60;
      mock.elapsedSec = 0;
      mock.sessionHints = 0;
    }
    mock.open = true;
    mock.active = true;
    mock.debrief = null;
    stopMockTimer();
    mock.running = true;
    mock.timerId = setInterval(() => {
      mock.remainingSec = Math.max(0, mock.remainingSec - 1);
      mock.elapsedSec += 1;
      syncMockClockUI();
      if (mock.remainingSec <= 0) {
        finishMock(true);
      }
    }, 1000);
    renderMockBar();
  }

  function pauseMock() {
    stopMockTimer();
    renderMockBar();
  }

  function resetMock(minutes = mock.presetMin) {
    stopMockTimer();
    mock.presetMin = minutes;
    mock.remainingSec = minutes * 60;
    mock.active = false;
    mock.elapsedSec = 0;
    mock.sessionHints = 0;
    mock.pendingHintStage = null;
    mock.debrief = null;
    renderMockBar();
    const hintsBox = qSel('[data-hints-box]');
    if (hintsBox) hintsBox.innerHTML = renderHintsMarkup(work.stage);
  }

  function finishMock(timedOut = false) {
    stopMockTimer();
    mock.debrief = {
      elapsedSec: mock.elapsedSec,
      budgetSec: mock.presetMin * 60,
      hintsUsed: mock.sessionHints,
      timedOut
    };
    mock.active = false;
    mock.pendingHintStage = null;
    if (timedOut) toast('Mock interview time is up — review your debrief');
    renderMockBar();
    const hintsBox = qSel('[data-hints-box]');
    if (hintsBox) hintsBox.innerHTML = renderHintsMarkup(work.stage);
  }

  function revealHintForStage(i, fromMockConfirm = false) {
    if (work.hints[i] < q.stages[i].hints.length) {
      work.hints[i] += 1;
      work.maxHint = Math.max(work.maxHint || 0, ...work.hints);
      if (mock.active || fromMockConfirm) {
        work.mockHints = (work.mockHints || 0) + 1;
        mock.sessionHints += 1;
      }
      mock.pendingHintStage = null;
      persist();
      renderStepper();
      const hintsBox = qSel('[data-hints-box]');
      if (hintsBox) hintsBox.innerHTML = renderHintsMarkup(i);
    }
  }

  function renderHintsMarkup(i) {
    const st = q.stages[i];
    const count = work.hints[i];
    const revealedList = st.hints.slice(0, count).map((h, hIdx) => `
      <li class="round-hint-item">
        <span class="round-hint-badge">Hint ${hIdx + 1} · ${hintTiers[hIdx]}</span>
        <p>${richText(h)}</p>
      </li>`).join('');
    let footMarkup;
    if (count >= st.hints.length) {
      footMarkup = `<span class="round-hints-done">${icon('check', 15)} All ${st.hints.length} hints revealed for this stage</span>`;
    } else if (mock.active && mock.pendingHintStage === i) {
      footMarkup = `<div class="round-mock-hint-warn" role="alert">
        <span>Mock mode active — reveal hint anyway?</span>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="btn small primary" data-confirm-mock-hint="${i}">Reveal Hint ${count + 1}</button>
          <button type="button" class="btn small" data-cancel-mock-hint>Keep thinking</button>
        </div>
      </div>`;
    } else {
      footMarkup = `<button type="button" class="btn small round-hint-btn" data-reveal-hint="${i}">
          ${icon('bulb', 16)} Reveal Hint ${count + 1} of ${st.hints.length} (${hintTiers[count]})
        </button>`;
    }
    return `
      <div class="round-hints-head row between">
        <span class="round-sublabel">${icon('bulb', 16)} Escalating hints</span>
        <span class="muted">${count} of ${st.hints.length} revealed</span>
      </div>
      ${count > 0 ? `<ol class="round-hints-list">${revealedList}</ol>` : '<p class="round-hints-empty">Stuck? Reveal one progressive hint at a time without spoiling the full solution.</p>'}
      <div class="round-hints-foot">${footMarkup}</div>`;
  }

  function renderStagePanel() {
    const i = work.stage;
    const st = q.stages[i];
    const panel = qSel('[data-stage-panel]');
    panel.id = `round-panel-${i}`;
    panel.setAttribute('aria-labelledby', `round-tab-${i}`);
    const hasNote = work.notes[i].trim().length > 0;

    panel.innerHTML = `
      <div class="round-stage-top row between">
        <div>
          <span class="round-stage-tag">Stage ${i + 1} of ${q.stages.length}</span>
          <h3>${richText(st.name)}</h3>
        </div>
      </div>

      <div class="round-ask-area">
        <button type="button" class="round-ask-btn ${work.asked[i] ? 'is-asked' : ''}" data-ask-stage="${i}" aria-expanded="${work.asked[i]}">
          <span class="round-ask-icon">${icon('chat', 18)}</span>
          <span class="round-ask-copy">
            <span class="round-ask-label">Ask the interviewer ${work.asked[i] ? '· Answered' : ''}</span>
            <strong>“${richText(st.ask)}”</strong>
          </span>
          <span class="round-ask-action">${work.asked[i] ? 'Shown' : 'Ask'}</span>
        </button>
        <div class="round-dialogue" data-dialogue ${work.asked[i] ? '' : 'hidden'}>
          <div class="round-dialogue-who">${icon('chat', 15)} Interviewer</div>
          <p>${richText(st.context)}</p>
        </div>
      </div>

      <div class="round-task-box">
        <div class="round-task-label">${icon('target', 17)} Your task</div>
        <p>${richText(st.task)}</p>
      </div>

      <div class="round-notes-area">
        <div class="round-field-head row between">
          <label for="round-stage-notes">${icon('pen', 15)} Scratchpad — Stage ${i + 1}</label>
          <span class="round-saved-note" data-stage-saved aria-live="polite">${hasNote ? 'Saved locally' : 'Auto-saves locally'}</span>
        </div>
        <textarea id="round-stage-notes" class="round-textarea" rows="5" placeholder="Write your derivation, edge cases, complexity, or design choices...">${esc(work.notes[i])}</textarea>
      </div>

      <div class="round-hints-box" data-hints-box>
        ${renderHintsMarkup(i)}
      </div>

      <div class="round-stage-footer row between">
        <button type="button" class="btn small" data-prev-stage ${i === 0 ? 'disabled' : ''}>${icon('back', 16)} Previous stage</button>
        <span class="round-stage-counter">Stage ${i + 1} / ${q.stages.length}</span>
        ${i < q.stages.length - 1
          ? `<button type="button" class="btn small primary" data-next-stage>Next stage ${icon('arrow', 16)}</button>`
          : `<button type="button" class="btn small primary" data-jump-solution>Go to worked solution ${icon('arrow', 16)}</button>`}
      </div>`;

    const stageTextarea = panel.querySelector('#round-stage-notes');
    const savedBadge = panel.querySelector('[data-stage-saved]');
    stageTextarea.addEventListener('input', () => {
      work.notes[i] = stageTextarea.value;
      persist();
      savedBadge.textContent = 'Saved locally';
      savedBadge.classList.add('is-fresh');
      renderStepper();
    });
  }

  function renderSolution() {
    const sec = qSel('[data-solution-section]');
    const reachedFinal = work.stage === q.stages.length - 1 || work.notes[q.stages.length - 1].trim().length > 0 || work.done;
    if (!work.revealed) {
      sec.innerHTML = `
        <div class="round-solution-gate">
          <div class="eyebrow">Worked solution</div>
          <h2>${reachedFinal ? 'Ready to compare against the worked answer?' : 'Try all 3 stages before revealing the solution'}</h2>
          <p class="muted">${reachedFinal
            ? 'You have reached the final stage. Reveal the reference walkthrough, math formulation, and code to audit your reasoning.'
            : 'Working through the staged hints first builds much stronger recall. You can jump to Stage 3 or unlock the answer early.'}</p>
          <div class="row round-gate-actions">
            ${reachedFinal
              ? `<button type="button" class="btn primary" data-reveal-solution>${icon('check', 18)} Reveal worked solution</button>`
              : `<button type="button" class="btn primary" data-goto-final-stage>Continue to Stage 3 ${icon('arrow', 17)}</button>
                 <button type="button" class="btn" data-reveal-solution>Unlock worked answer early</button>`}
          </div>
        </div>`;
      return;
    }

    const hasMath = Boolean(q.math && q.math.trim());
    const hasPseudo = Boolean(q.pseudocode && q.pseudocode.trim());
    const hasCode = Boolean(q.code && q.code.trim());
    const hasProgression = Array.isArray(q.progression) && q.progression.length > 0;
    if (activeCodeTab === 'code' && !hasCode && hasPseudo) activeCodeTab = 'pseudocode';
    if (activeCodeTab === 'pseudocode' && !hasPseudo && hasCode) activeCodeTab = 'code';
    const shownCode = activeCodeTab === 'pseudocode' ? (q.pseudocode || '') : (q.code || '');

    sec.innerHTML = `
      <div class="round-section-head row between">
        <div>
          <div class="eyebrow">Worked solution</div>
          <h2>Reference walkthrough</h2>
        </div>
        <button type="button" class="btn small" data-hide-solution>Hide solution</button>
      </div>
      <div class="round-solution-body">${paragraphs(q.solution)}</div>
      ${hasProgression ? `
        <div class="round-progression-box">
          <div class="round-sublabel">${icon('layers', 16)} Brute-Force → SOTA Engineering Progression</div>
          <ol class="round-prog-steps">
            ${q.progression.map((step, idx) => `
              <li class="round-prog-step">
                <div class="round-prog-step-head row">
                  <span class="round-prog-num">0${idx + 1}</span>
                  <strong>${richText(step.stage)}</strong>
                </div>
                <p>${richText(step.summary)}</p>
              </li>`).join('')}
          </ol>
        </div>` : ''}
      ${hasMath ? `
        <div class="round-math-box">
          <div class="round-sublabel">Key formulation</div>
          <div class="round-math" data-math></div>
        </div>` : ''}
      ${(hasPseudo || hasCode) ? `
        <div class="round-code-box">
          <div class="round-code-head row between">
            ${(hasPseudo && hasCode) ? `
              <div class="round-code-tabs" role="tablist" aria-label="Reference implementation tabs">
                <button type="button" role="tab" class="round-code-tab ${activeCodeTab === 'pseudocode' ? 'is-active' : ''}" aria-selected="${activeCodeTab === 'pseudocode'}" data-code-tab="pseudocode">Pseudocode</button>
                <button type="button" role="tab" class="round-code-tab ${activeCodeTab === 'code' ? 'is-active' : ''}" aria-selected="${activeCodeTab === 'code'}" data-code-tab="code">Python / PyTorch</button>
              </div>
            ` : `<span class="round-sublabel">${icon('code', 16)} ${hasPseudo ? 'Pseudocode' : 'Python / PyTorch'}</span>`}
            <button type="button" class="btn small round-copy-btn" data-copy-code>${icon('list', 15)} Copy</button>
          </div>
          <pre class="round-code"><code data-code-content>${esc(shownCode)}</code></pre>
        </div>` : ''}`;

    if (hasMath) {
      const mathEl = sec.querySelector('[data-math]');
      mathEl.innerHTML = equationGroup(q.math);
    }
  }

  function renderRubricCount() {
    const checked = work.rubric.filter(Boolean).length;
    qSel('[data-rubric-count]').textContent = `${checked} / ${q.rubric.length} checked`;
  }

  function renderCompletionBar() {
    const nextQ = nextRoundTarget();
    qSel('[data-meta-slot]').innerHTML = meta(q, true);
    qSel('[data-done-pill]').hidden = !work.done;
    qSel('[data-complete-bar]').innerHTML = `
      <div class="round-complete-primary row">
        <button type="button" class="btn ${work.done ? 'round-done-btn' : 'primary'}" data-toggle-done aria-pressed="${work.done}">
          ${icon('check', 18)} ${work.done ? `Round completed (+${xp(q)} XP)` : `Mark round complete (+${xp(q)} XP)`}
        </button>
        ${work.done ? '<span class="round-complete-hint">Click again to toggle back to in-progress</span>' : ''}
      </div>
      <div class="round-next-actions row">
        ${nextQ && nextQ.id !== q.id ? `<button type="button" class="btn small" data-next-unseen="${nextQ.id}">Next unseen round ${icon('arrow', 16)}</button>` : ''}
        <button type="button" class="btn small" data-goto-quiz>${icon('game', 16)} Test in Quiz Arena</button>
      </div>`;
  }

  // Bind follow-up textarea
  const finalTextarea = qSel('#round-final-notes');
  const finalSaved = qSel('[data-final-saved]');
  finalTextarea.addEventListener('input', () => {
    work.final = finalTextarea.value;
    persist();
    finalSaved.textContent = 'Saved locally';
    finalSaved.classList.add('is-fresh');
    if (mock.debrief) renderMockBar();
  });

  // Bind rubric checkboxes
  qSel('[data-rubric-list]').addEventListener('change', evt => {
    const box = evt.target.closest('input[data-rubric]');
    if (!box) return;
    const idx = Number(box.dataset.rubric);
    work.rubric[idx] = box.checked;
    box.closest('.round-rubric-item').classList.toggle('is-checked', box.checked);
    persist();
    renderRubricCount();
    if (mock.debrief) renderMockBar();
  });

  // Delegated click handler for round interactions
  root.addEventListener('click', evt => {
    const btn = evt.target.closest('button');
    if (!btn || btn.disabled) return;
    const d = btn.dataset;

    if ('mockToggle' in d) {
      mock.open = !mock.open;
      renderMockBar();
      return;
    }
    if ('mockPreset' in d) {
      resetMock(Number(d.mockPreset));
      return;
    }
    if ('mockStart' in d) {
      startMock();
      return;
    }
    if ('mockPause' in d) {
      pauseMock();
      return;
    }
    if ('mockReset' in d) {
      resetMock(mock.presetMin);
      return;
    }
    if ('mockFinish' in d) {
      finishMock(false);
      return;
    }
    if ('mockDismiss' in d) {
      mock.debrief = null;
      renderMockBar();
      return;
    }
    if ('openC4' in d) {
      go('design/' + q.id);
      return;
    }
    if ('stageTab' in d) {
      work.stage = Number(d.stageTab);
      mock.pendingHintStage = null;
      persist();
      renderStepper();
      renderStagePanel();
      if (!work.revealed) renderSolution();
      return;
    }
    if ('askStage' in d) {
      const i = Number(d.askStage);
      work.asked[i] = true;
      persist();
      renderStepper();
      renderStagePanel();
      return;
    }
    if ('revealHint' in d) {
      const i = Number(d.revealHint);
      if (mock.active && mock.pendingHintStage !== i) {
        mock.pendingHintStage = i;
        const hintsBox = qSel('[data-hints-box]');
        if (hintsBox) hintsBox.innerHTML = renderHintsMarkup(i);
        return;
      }
      revealHintForStage(i, false);
      return;
    }
    if ('confirmMockHint' in d) {
      revealHintForStage(Number(d.confirmMockHint), true);
      return;
    }
    if ('cancelMockHint' in d) {
      mock.pendingHintStage = null;
      const hintsBox = qSel('[data-hints-box]');
      if (hintsBox) hintsBox.innerHTML = renderHintsMarkup(work.stage);
      return;
    }
    if ('prevStage' in d && work.stage > 0) {
      work.stage -= 1;
      mock.pendingHintStage = null;
      persist();
      renderStepper();
      renderStagePanel();
      return;
    }
    if ('nextStage' in d && work.stage < q.stages.length - 1) {
      work.stage += 1;
      mock.pendingHintStage = null;
      persist();
      renderStepper();
      renderStagePanel();
      if (!work.revealed) renderSolution();
      return;
    }
    if ('gotoFinalStage' in d) {
      work.stage = q.stages.length - 1;
      mock.pendingHintStage = null;
      persist();
      renderStepper();
      renderStagePanel();
      if (!work.revealed) renderSolution();
      qSel('.round-walkthrough').scrollIntoView({ behavior: quiet() ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    if ('jumpSolution' in d) {
      qSel('#round-solution').scrollIntoView({ behavior: quiet() ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    if ('revealSolution' in d) {
      work.revealed = true;
      persist();
      renderSolution();
      return;
    }
    if ('hideSolution' in d) {
      work.revealed = false;
      persist();
      renderSolution();
      return;
    }
    if ('codeTab' in d) {
      activeCodeTab = d.codeTab === 'pseudocode' ? 'pseudocode' : 'code';
      const codeEl = qSel('[data-code-content]');
      if (codeEl) codeEl.textContent = activeCodeTab === 'pseudocode' ? (q.pseudocode || '') : (q.code || '');
      root.querySelectorAll('[data-code-tab]').forEach(tab => {
        const isSel = tab.dataset.codeTab === activeCodeTab;
        tab.classList.toggle('is-active', isSel);
        tab.setAttribute('aria-selected', String(isSel));
      });
      return;
    }
    if ('copyCode' in d) {
      const text = activeCodeTab === 'pseudocode' ? (q.pseudocode || '') : (q.code || '');
      copyCodeText(text, btn);
      return;
    }
    if ('toggleFollow' in d) {
      work.followRevealed = !work.followRevealed;
      persist();
      btn.setAttribute('aria-expanded', String(work.followRevealed));
      qSel('[data-follow-btn-label]').textContent = work.followRevealed ? 'Hide sample reply' : 'Reveal sample reply';
      qSel('[data-follow-reply]').hidden = !work.followRevealed;
      return;
    }
    if ('toggleDone' in d) {
      const wasDone = work.done;
      const now = Date.now();
      work.done = !wasDone;
      work.when = now;
      work.lastReviewed = now;
      state.work[q.id] = work;
      if (work.done) {
        award();
        toast(`Round complete! +${xp(q)} XP`);
      } else {
        save();
        topbar();
        toast('Marked as in progress');
      }
      renderCompletionBar();
      if (!work.revealed) renderSolution();
      return;
    }
    if ('nextUnseen' in d) {
      go('round/' + d.nextUnseen);
      return;
    }
    if ('gotoQuiz' in d) {
      go('quiz');
    }
  });

  renderMockBar();
  renderStepper();
  renderStagePanel();
  renderSolution();
  renderRubricCount();
  renderCompletionBar();
}
