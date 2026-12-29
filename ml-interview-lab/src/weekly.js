// Weekly Practice Planner & Toggleable Email Reminders (100% offline-first).
function weeklyView() {
  if (!Array.isArray(state.missed)) state.missed = [];

  if (!$('#mlq-weekly-style')) {
    const st = document.createElement('style');
    st.id = 'mlq-weekly-style';
    st.textContent = `
.mlq-wk{display:grid;gap:22px}
.mlq-wk-grid{display:grid;grid-template-columns:1.15fr .85fr;gap:20px;align-items:start}
.mlq-wk-card{padding:24px;display:grid;gap:16px}
.mlq-wk-badge{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;font-size:12.5px;font-weight:800;max-width:100%;flex-wrap:wrap}
.mlq-wk-badge.off{background:#eef0f8;color:#555a78;border:1px solid #d7daea}
.mlq-wk-badge.on{background:#e7fbf3;color:#0a6b4f;border:1px solid #8de0c4}
.mlq-wk-badge.week{background:var(--soft);color:#5436c6;border:1px solid #ccbfff}
.mlq-wk-list{display:grid;gap:10px}
.mlq-wk-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 15px;border-radius:13px;border:1px solid var(--line);background:#fbfbff;flex-wrap:wrap}
.mlq-wk-item.done{background:#f1fcf7;border-color:#a5e5ce}
.mlq-wk-item-main{display:flex;align-items:center;gap:11px;min-width:0;flex:1}
.mlq-wk-check{width:24px;height:24px;border-radius:7px;display:inline-grid;place-items:center;flex:none;border:1.5px solid #c9cde2;background:#fff;color:#fff;font-size:13px;font-weight:900}
.mlq-wk-item.done .mlq-wk-check{background:#0e9c74;border-color:#0e9c74}
.mlq-wk-item-title{font-weight:750;font-size:15px;color:var(--ink)}
.mlq-wk-item-sub{font-size:12.5px;color:var(--muted)}
.mlq-sr-summary{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:13px;color:var(--muted);padding:9px 13px;border-radius:11px;background:#f5f6fd;border:1px solid #e3e5f3}
.mlq-sr-filters{display:inline-flex;gap:6px;flex-wrap:wrap}
.mlq-sr-filter{padding:4px 10px;border-radius:8px;border:1px solid #d5d8ea;background:#fff;font-size:12px;font-weight:750;color:#4f5472}
.mlq-sr-filter[aria-pressed="true"]{background:var(--soft);border-color:var(--purple);color:#5032c2}
.mlq-sr-badge{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:800;margin-left:6px;vertical-align:middle}
.mlq-sr-badge.quiz-miss{background:#ffe5ec;color:#a5163a;border:1px solid #f4b2c4}
.mlq-sr-badge.hint-heavy{background:#fff3d6;color:#7e4e00;border:1px solid #ecc66c}
.mlq-sr-badge.spaced-review{background:#ece6ff;color:#4f2ebf;border:1px solid #cbbcff}
.mlq-sr-badge.in-progress{background:#e4f1ff;color:#1b5bb3;border:1px solid #b5d4fb}
.mlq-sr-badge.new{background:#e8fbf4;color:#0d6e52;border:1px solid #9de2cb}
.mlq-sr-badge.done{background:#eef0f8;color:#555a78;border:1px solid #d7daea}
.mlq-wk-switch-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:16px 18px;border-radius:14px;border:1.5px solid var(--line);background:#fafbff;flex-wrap:wrap}
.mlq-wk-switch-row.on{border-color:#7ad8b9;background:#f0fcf7}
.mlq-wk-switch{position:relative;width:54px;height:30px;border-radius:999px;background:#cfd3e6;border:0;padding:0;transition:background .18s;flex:none}
.mlq-wk-switch[aria-checked="true"]{background:#0e9c74}
.mlq-wk-switch::after{content:'';position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 2px 5px #18193633;transition:transform .18s}
.mlq-wk-switch[aria-checked="true"]::after{transform:translateX(24px)}
.mlq-wk-field{display:grid;gap:6px;font-size:14px;font-weight:700}
.mlq-wk-field input[type="email"],.mlq-wk-field input[type="password"]{width:100%;background:#fff;border:1px solid #d5d8ea;border-radius:11px;padding:11px 14px;font-size:15px;font-weight:500}
.mlq-wk-row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.mlq-wk-chips{display:flex;flex-wrap:wrap;gap:7px}
.mlq-wk-chip{padding:6px 11px;border-radius:9px;border:1px solid var(--line);background:#fff;font-size:13px;font-weight:700;color:#4f5472}
.mlq-wk-chip[aria-pressed="true"]{background:var(--soft);border-color:var(--purple);color:#5032c2}
.mlq-wk-preview{background:#f7f8fe;border:1px solid var(--line);border-radius:12px;padding:14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;color:#232645}
.mlq-wk-cloud{border-top:1px solid #eceef8;padding-top:16px;display:grid;gap:12px}
.mlq-wk-status-box{padding:11px 14px;border-radius:11px;background:#f4f5fc;border:1px solid var(--line);font-size:13.5px;color:#333758}
.mlq-wk-status-box.ok{background:#edfbf5;border-color:#98e2c9;color:#0b6148}
.mlq-wk-status-box.err{background:#fff1f5;border-color:#f3b5c4;color:#981b3b}
@media(max-width:900px){
  .mlq-wk-grid{grid-template-columns:1fr}
}
@media(max-width:520px){
  .mlq-wk-card{padding:18px}
  .mlq-wk-row2{grid-template-columns:1fr}
}
`;
    document.head.appendChild(st);
  }

  const DAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  const DAY_SHORT = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const isHosted = location.protocol === 'http:' || location.protocol === 'https:';

  function getIsoWeekInfo(date = new Date()) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    const keyStr = `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
    const mon = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    mon.setUTCDate(mon.getUTCDate() - ((mon.getUTCDay() + 6) % 7));
    const sun = new Date(mon.getTime() + 6 * 86400000);
    const fmt = dt => dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return { key: keyStr, weekNo, year: d.getUTCFullYear(), range: `${fmt(mon)} – ${fmt(sun)}` };
  }

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function ensureReminder() {
    const base = {
      enabled: false,
      email: 'josuangoc@gmail.com',
      dayOfWeek: 0,
      hourUtc: 14,
      tracks: [],
      cloudSynced: false
    };
    if (!state.reminder || typeof state.reminder !== 'object') {
      state.reminder = base;
    } else {
      state.reminder = {
        ...base,
        ...state.reminder,
        enabled: Boolean(state.reminder.enabled),
        dayOfWeek: Number.isInteger(Number(state.reminder.dayOfWeek)) ? Math.max(0, Math.min(6, Number(state.reminder.dayOfWeek))) : 0,
        hourUtc: Number.isInteger(Number(state.reminder.hourUtc)) ? Math.max(0, Math.min(23, Number(state.reminder.hourUtc))) : 14,
        tracks: Array.isArray(state.reminder.tracks) ? state.reminder.tracks : []
      };
    }
    return state.reminder;
  }

  const weekInfo = getIsoWeekInfo();
  const rem = ensureReminder();
  const SEVEN_DAYS_MS = 7 * 86400000;

  function classifyRound(q) {
    const w = state.work[q.id];
    if (state.missed.includes(q.id)) {
      return { tier: 1, key: 'quiz-miss', badge: 'Quiz miss · Retry', isSR: true };
    }
    const maxHint = Math.max(Number(w?.maxHint) || 0, ...(Array.isArray(w?.hints) ? w.hints : [0]));
    if (maxHint >= 3) {
      return { tier: 2, key: 'hint-heavy', badge: 'Used Hint 3 · Reinforce', isSR: true };
    }
    const reviewedAt = Number(w?.lastReviewed || w?.when || 0);
    if (done(q) && reviewedAt > 0 && (Date.now() - reviewedAt) >= SEVEN_DAYS_MS) {
      return { tier: 3, key: 'spaced-review', badge: 'Spaced review · 7d+', isSR: true };
    }
    if (w && !done(q)) {
      return { tier: 4, key: 'in-progress', badge: 'In progress', isSR: false };
    }
    if (!w) {
      return { tier: 5, key: 'new', badge: 'New this week', isSR: false };
    }
    return { tier: 6, key: 'done', badge: 'Completed', isSR: false };
  }

  function currentSrSignature() {
    return rounds
      .map(q => ({ id: q.id, cls: classifyRound(q) }))
      .filter(x => x.cls.isSR)
      .sort((a, b) => a.cls.tier - b.cls.tier || a.id.localeCompare(b.id))
      .map(x => `${x.cls.tier}:${x.id}`)
      .join(',');
  }

  function buildWeeklyPack(forceSeedOffset = 0) {
    const seed = hashSeed(weekInfo.key + ':' + forceSeedOffset);
    const preferredTracks = rem.tracks.length ? new Set(rem.tracks) : null;

    const scored = rounds.map((q, i) => {
      const cls = classifyRound(q);
      const tierBase = (7 - cls.tier) * 100;
      const prefBonus = preferredTracks && preferredTracks.has(q.category) ? 15 : 0;
      const jitter = ((hashSeed(q.id + ':' + seed) + i * 31) % 1000) / 1000;
      return { q, cls, score: tierBase + prefBonus + jitter };
    });

    const srItems = scored
      .filter(x => x.cls.isSR)
      .sort((a, b) => a.cls.tier - b.cls.tier || b.score - a.score)
      .map(x => x.q);

    const freshItems = scored
      .filter(x => !x.cls.isSR)
      .sort((a, b) => b.score - a.score)
      .map(x => x.q);

    const chosen = srItems.slice(0, 4);
    const usedTracks = new Set(chosen.map(q => q.category));

    for (const q of freshItems) {
      if (chosen.length >= 4) break;
      if (!usedTracks.has(q.category)) {
        chosen.push(q);
        usedTracks.add(q.category);
      }
    }
    for (const q of freshItems) {
      if (chosen.length >= 4) break;
      if (!chosen.includes(q)) chosen.push(q);
    }

    const sysIdx = (weekInfo.weekNo + weekInfo.year + forceSeedOffset) % systems.length;
    return {
      week: weekInfo.key,
      roundIds: chosen.map(q => q.id),
      systemId: systems[sysIdx].id,
      startQuizzes: state.quizzes || 0,
      designDone: false,
      refreshCount: forceSeedOffset,
      srSig: currentSrSignature()
    };
  }

  function ensurePack() {
    const p = state.weeklyPack;
    const srSig = currentSrSignature();
    const valid = p && p.week === weekInfo.key &&
      Array.isArray(p.roundIds) && p.roundIds.length === 4 &&
      p.roundIds.every(id => !!byId(id)) &&
      systems.some(s => s.id === p.systemId) &&
      (p.srSig === srSig);
    if (!valid) {
      state.weeklyPack = buildWeeklyPack(p && p.week === weekInfo.key ? (p.refreshCount || 0) : 0);
      save();
    }
    return state.weeklyPack;
  }

  let pack = ensurePack();
  let packFilter = 'all';
  let previewOpen = false;
  let cloudMsg = '';
  let cloudTone = '';
  let cloudBusy = false;
  let passphrase = '';
  try { passphrase = sessionStorage.getItem('mlquest.reminder.pass') || ''; } catch {}

  function formatHour(h) {
    return String(h).padStart(2, '0') + ':00 UTC';
  }

  function buildDigestText() {
    const packRounds = pack.roundIds.map(byId).filter(Boolean);
    const sys = systems.find(s => s.id === pack.systemId) || systems[0];
    const baseUrl = isHosted ? location.origin + location.pathname : 'MLQuest (local index.html)';
    const lines = [
      `MLQuest Weekly Study Pack — ${weekInfo.key} (${weekInfo.range})`,
      '',
      '4 Curated Interview Rounds:',
      ...packRounds.map((q, i) => `  ${i + 1}. ${q.title} [${q.category} · ${q.difficulty}] ${done(q) ? '(Done)' : '(Todo)'}${isHosted ? ` — ${baseUrl}#round/${q.id}` : ''}`),
      '',
      `1 C4 System Design Case:`,
      `  • ${sys.title}${isHosted ? ` — ${baseUrl}#design/${sys.id}` : ''}`,
      '',
      `1 Quiz Arena Sprint:`,
      `  • Complete a 5-question timed or untimed sprint${isHosted ? ` — ${baseUrl}#quiz` : ''}`,
      '',
      `Schedule: ${rem.enabled ? `${DAY_NAMES[rem.dayOfWeek]} at ${formatHour(rem.hourUtc)}` : 'Reminders currently OFF'}`,
      'Tip: Open MLQuest -> Weekly Plan to toggle reminders ON or OFF anytime.'
    ];
    return lines.join('\n');
  }

  function escapeIcs(text) {
    return String(text)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function nextUtcOccurrence(dayOfWeek, hourUtc) {
    const now = new Date();
    const target = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc, 0, 0));
    let diff = (dayOfWeek - target.getUTCDay() + 7) % 7;
    if (diff === 0 && target.getTime() <= now.getTime()) diff = 7;
    target.setUTCDate(target.getUTCDate() + diff);
    return target;
  }

  function formatIcsUtc(dt) {
    const p = n => String(n).padStart(2, '0');
    return `${dt.getUTCFullYear()}${p(dt.getUTCMonth() + 1)}${p(dt.getUTCDate())}T${p(dt.getUTCHours())}${p(dt.getUTCMinutes())}${p(dt.getUTCSeconds())}Z`;
  }

  function downloadIcs() {
    const start = nextUtcOccurrence(rem.dayOfWeek, rem.hourUtc);
    const stamp = formatIcsUtc(new Date());
    const dtStart = formatIcsUtc(start);
    const byDay = ICS_DAYS[rem.dayOfWeek];
    const desc = buildDigestText();
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//MLQuest//Weekly Practice Planner//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:mlquest-weekly-${weekInfo.key}-${rem.dayOfWeek}-${rem.hourUtc}@mlquest.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dtStart}`,
      'DURATION:PT45M',
      `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
      'SUMMARY:MLQuest Weekly ML Interview Practice',
      `DESCRIPTION:${escapeIcs(desc)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'TRIGGER:-PT15M',
      'DESCRIPTION:MLQuest weekly study pack starts in 15 minutes',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
      ''
    ].join('\r\n');

    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'mlquest-weekly-reminder.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Downloaded weekly calendar reminder (.ics)');
  }

  function copyDigest() {
    const text = buildDigestText();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => toast('Weekly digest copied to clipboard'),
        () => toast('Copy blocked by browser — select text from preview')
      );
    } else {
      toast('Select and copy text from the preview box');
    }
  }

  async function syncCloud(method, overrideEnabled) {
    if (!isHosted || cloudBusy) return;
    if (!passphrase.trim()) {
      cloudTone = 'err';
      cloudMsg = 'Enter your Netlify reminder passphrase first (configured as REMINDER_SECRET).';
      renderWeekly();
      return;
    }
    cloudBusy = true;
    cloudTone = '';
    cloudMsg = method === 'GET' ? 'Checking Netlify reminder status…' : 'Syncing reminder settings to Netlify…';
    renderWeekly();

    try {
      const headers = { 'X-Reminder-Secret': passphrase.trim() };
      const init = { method, headers };
      if (method === 'POST') {
        if (typeof overrideEnabled === 'boolean') {
          rem.enabled = overrideEnabled;
          save();
        }
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify({
          enabled: rem.enabled,
          email: rem.email.trim(),
          dayOfWeek: rem.dayOfWeek,
          hourUtc: rem.hourUtc,
          tracks: rem.tracks
        });
      }
      const res = await fetch('/.netlify/functions/reminder-config', init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        cloudTone = 'err';
        cloudMsg = data.error || `Netlify returned HTTP ${res.status}`;
      } else {
        rem.cloudSynced = true;
        if (method === 'GET' && data.configured) {
          rem.enabled = Boolean(data.enabled);
          if (data.email) rem.email = data.email;
          if (Number.isInteger(data.dayOfWeek)) rem.dayOfWeek = data.dayOfWeek;
          if (Number.isInteger(data.hourUtc)) rem.hourUtc = data.hourUtc;
          if (Array.isArray(data.tracks)) rem.tracks = data.tracks;
        }
        save();
        cloudTone = 'ok';
        cloudMsg = data.enabled
          ? `Cloud reminders ON · ${data.email} · ${DAY_NAMES[data.dayOfWeek ?? rem.dayOfWeek]} ${formatHour(data.hourUtc ?? rem.hourUtc)}`
          : 'Cloud reminders are OFF on Netlify.';
      }
    } catch {
      cloudTone = 'err';
      cloudMsg = 'Could not reach /.netlify/functions/reminder-config. Deploy to Netlify with Blobs enabled.';
    } finally {
      cloudBusy = false;
      renderWeekly();
    }
  }

  function renderWeekly() {
    pack = ensurePack();
    const packRounds = pack.roundIds.map(byId).filter(Boolean);
    const classified = packRounds.map(q => ({ q, cls: classifyRound(q) }));
    const srCount = classified.filter(x => x.cls.isSR).length;
    const freshCount = classified.length - srCount;
    const visibleRounds = packFilter === 'sr'
      ? classified.filter(x => x.cls.isSR)
      : packFilter === 'fresh'
        ? classified.filter(x => !x.cls.isSR)
        : classified;
    const sys = systems.find(s => s.id === pack.systemId) || systems[0];
    const designComplete = Boolean(pack.designDone) || (byId(sys.id) ? done(byId(sys.id)) : false);
    const quizComplete = (state.quizzes || 0) > (pack.startQuizzes || 0);
    const doneRounds = classified.filter(x => done(x.q) && x.cls.key !== 'spaced-review').length;
    const totalDone = doneRounds + (designComplete ? 1 : 0) + (quizComplete ? 1 : 0);
    const pct = Math.round((totalDone / 6) * 100);
    const mailtoHref = `mailto:${encodeURIComponent(rem.email || 'josuangoc@gmail.com')}?subject=${encodeURIComponent(`MLQuest Weekly Study Pack (${weekInfo.key})`)}&body=${encodeURIComponent(buildDigestText())}`;

    app.innerHTML = `<section class="mlq-wk">
      <div>
        ${back('home', 'Practice')}
        <div class="row between" style="flex-wrap:wrap;gap:12px">
          <div>
            <div class="eyebrow">Study cadence · Spaced repetition</div>
            <h1>Weekly Plan &amp; Reminders</h1>
          </div>
          <span class="mlq-wk-badge week">${icon('clock', 15)} ${esc(weekInfo.key)} · ${esc(weekInfo.range)}</span>
        </div>
      </div>

      <div class="mlq-wk-grid">
        <div class="panel mlq-wk-card">
          <div class="row between" style="flex-wrap:wrap;gap:10px">
            <div>
              <h2>This week’s practice pack</h2>
              <p class="muted" style="font-size:14px;margin-top:4px">${totalDone} of 6 weekly goals completed (${pct}%)</p>
            </div>
            <button type="button" class="btn small" id="wk-refresh">${icon('refresh', 15)} Rotate pack</button>
          </div>
          <div class="progress" aria-label="Weekly progress"><i style="width:${pct}%"></i></div>
          <div class="mlq-sr-summary">
            <span><strong>${srCount}</strong> spaced-repetition review${srCount === 1 ? '' : 's'} · <strong>${freshCount}</strong> fresh rotation</span>
            <div class="mlq-sr-filters" role="group" aria-label="Filter weekly rounds">
              <button type="button" class="mlq-sr-filter" data-wk-filter="all" aria-pressed="${packFilter === 'all'}">All (${classified.length})</button>
              <button type="button" class="mlq-sr-filter" data-wk-filter="sr" aria-pressed="${packFilter === 'sr'}">Spaced (${srCount})</button>
              <button type="button" class="mlq-sr-filter" data-wk-filter="fresh" aria-pressed="${packFilter === 'fresh'}">Fresh (${freshCount})</button>
            </div>
          </div>

          <div class="mlq-wk-list">
            ${visibleRounds.length ? visibleRounds.map(({ q, cls }) => {
              const isDone = done(q) && cls.key !== 'spaced-review';
              const ctaLabel = cls.key === 'spaced-review' ? 'Review again' : isDone ? 'Review' : 'Practice';
              return `<div class="mlq-wk-item ${isDone ? 'done' : ''}" data-sr-tier="${cls.key}">
                <div class="mlq-wk-item-main">
                  <span class="mlq-wk-check" aria-hidden="true">${isDone ? '✓' : ''}</span>
                  <div>
                    <div class="mlq-wk-item-title">${esc(q.title)}<span class="mlq-sr-badge ${cls.key}">${esc(cls.badge)}</span></div>
                    <div class="mlq-wk-item-sub">${esc(q.category)} · ${esc(q.difficulty)} · ${q.minutes} min</div>
                  </div>
                </div>
                <button type="button" class="btn small" data-open-round="${esc(q.id)}">${ctaLabel} ${icon('arrow', 15)}</button>
              </div>`;
            }).join('') : `<p class="muted" style="font-size:14px;padding:8px 4px">No rounds in this filter yet.</p>`}

            <div class="mlq-wk-item ${designComplete ? 'done' : ''}">
              <div class="mlq-wk-item-main">
                <span class="mlq-wk-check" aria-hidden="true">${designComplete ? '✓' : ''}</span>
                <div>
                  <div class="mlq-wk-item-title">C4 Architecture: ${esc(sys.title)}</div>
                  <div class="mlq-wk-item-sub">System Design · 4 C4 zoom levels · ${designComplete ? 'Reviewed' : 'Scheduled this week'}</div>
                </div>
              </div>
              <div class="row" style="gap:8px">
                <button type="button" class="btn small" id="wk-toggle-design">${designComplete ? 'Undo' : 'Mark reviewed'}</button>
                <button type="button" class="btn small" id="wk-open-design">Open C4 ${icon('arrow', 15)}</button>
              </div>
            </div>

            <div class="mlq-wk-item ${quizComplete ? 'done' : ''}">
              <div class="mlq-wk-item-main">
                <span class="mlq-wk-check" aria-hidden="true">${quizComplete ? '✓' : ''}</span>
                <div>
                  <div class="mlq-wk-item-title">Quiz Arena Sprint</div>
                  <div class="mlq-wk-item-sub">5-question drill · ${quizComplete ? 'Completed this week' : 'Finish 1 sprint to check off'}</div>
                </div>
              </div>
              <button type="button" class="btn small" id="wk-open-quiz">Play Quiz ${icon('arrow', 15)}</button>
            </div>
          </div>
        </div>

        <div class="panel mlq-wk-card">
          <div class="row between" style="flex-wrap:wrap;gap:10px">
            <h2>Weekly Email Reminder</h2>
            <span class="mlq-wk-badge ${rem.enabled ? 'on' : 'off'}" id="wk-status-badge">
              ${rem.enabled ? `Reminders ON · ${DAY_NAMES[rem.dayOfWeek]} ${formatHour(rem.hourUtc)}` : 'Reminders OFF'}
            </span>
          </div>

          <div class="mlq-wk-switch-row ${rem.enabled ? 'on' : ''}">
            <div>
              <strong>${rem.enabled ? 'Weekly reminders enabled' : 'Weekly reminders paused'}</strong>
              <div class="muted" style="font-size:13px">Never permanent — toggle OFF here anytime or via 1-click email unsubscribe.</div>
            </div>
            <button type="button" class="mlq-wk-switch" id="wk-toggle" role="switch" aria-checked="${rem.enabled}" aria-label="Toggle weekly email reminders"></button>
          </div>

          <label class="mlq-wk-field">
            <span>Recipient email</span>
            <input type="email" id="wk-email" value="${esc(rem.email)}" placeholder="you@example.com" autocomplete="email">
          </label>

          <div class="mlq-wk-row2">
            <label class="mlq-wk-field">
              <span>Day of week</span>
              <select id="wk-day">
                ${DAY_SHORT.map((d, i) => `<option value="${i}" ${rem.dayOfWeek === i ? 'selected' : ''}>${d}</option>`).join('')}
              </select>
            </label>
            <label class="mlq-wk-field">
              <span>Time (UTC)</span>
              <select id="wk-hour">
                ${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${rem.hourUtc === h ? 'selected' : ''}>${formatHour(h)}</option>`).join('')}
              </select>
            </label>
          </div>

          <div class="mlq-wk-field">
            <span>Focus tracks (optional — empty means all tracks)</span>
            <div class="mlq-wk-chips">
              ${tracks.map(t => `<button type="button" class="mlq-wk-chip" data-track="${esc(t[0])}" aria-pressed="${rem.tracks.includes(t[0])}">${esc(t[1])}</button>`).join('')}
            </div>
          </div>

          <div style="display:grid;gap:10px;border-top:1px solid #eceef8;padding-top:16px">
            <strong style="font-size:14px">Offline-first reminder tools (zero network requests)</strong>
            <button type="button" class="btn primary" id="wk-ics">${icon('clock', 17)} Download Weekly Calendar Reminder (.ics)</button>
            <div class="row" style="flex-wrap:wrap;gap:10px">
              <button type="button" class="btn small" id="wk-preview-btn">${icon('list', 16)} ${previewOpen ? 'Hide digest preview' : 'Preview & Copy Weekly Digest'}</button>
              <a class="btn small" id="wk-mailto" style="text-decoration:none;color:var(--ink)" href="${mailtoHref}">${icon('chat', 16)} Open in Email Client</a>
            </div>
            ${previewOpen ? `
              <div class="mlq-wk-preview" id="wk-preview-text">${esc(buildDigestText())}</div>
              <button type="button" class="btn small" id="wk-copy-digest">${icon('check', 15)} Copy digest</button>
            ` : ''}
          </div>

          ${isHosted ? `
            <div class="mlq-wk-cloud">
              <strong style="font-size:14px">Netlify Scheduled Email Delivery</strong>
              <p class="muted" style="font-size:13px">Hosted mode detected. Sync your toggle &amp; schedule to Netlify Blobs so the hourly scheduled function sends your digest via Resend only when ON.</p>
              <label class="mlq-wk-field">
                <span>Admin passphrase (REMINDER_SECRET)</span>
                <input type="password" id="wk-pass" value="${esc(passphrase)}" placeholder="Enter Netlify REMINDER_SECRET" autocomplete="off">
              </label>
              <div class="row" style="flex-wrap:wrap;gap:10px">
                <button type="button" class="btn small" id="wk-sync-btn" ${cloudBusy ? 'disabled' : ''}>Sync reminder to Netlify</button>
                <button type="button" class="btn small" id="wk-check-btn" ${cloudBusy ? 'disabled' : ''}>Check cloud status</button>
                ${rem.enabled ? `<button type="button" class="btn small" id="wk-cloud-off-btn" ${cloudBusy ? 'disabled' : ''}>Turn OFF cloud reminders</button>` : ''}
              </div>
              ${cloudMsg ? `<div class="mlq-wk-status-box ${cloudTone}" role="status">${esc(cloudMsg)}</div>` : ''}
            </div>
          ` : `
            <div class="mlq-wk-status-box">
              <b>Offline mode (file://):</b> Zero network requests are made. Use the <b>.ics</b> recurring calendar file above, or deploy <code>ml-interview-lab</code> to Netlify to enable optional automated Resend email digests.
            </div>
          `}
        </div>
      </div>
    </section>`;

    app.querySelectorAll('[data-open-round]').forEach(btn => {
      btn.addEventListener('click', () => go('round/' + btn.dataset.openRound));
    });
    app.querySelectorAll('[data-wk-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        packFilter = btn.dataset.wkFilter;
        renderWeekly();
      });
    });
    $('#wk-open-design')?.addEventListener('click', () => go('design/' + sys.id));
    $('#wk-open-quiz')?.addEventListener('click', () => go('quiz'));
    $('#wk-toggle-design')?.addEventListener('click', () => {
      pack.designDone = !pack.designDone;
      save();
      renderWeekly();
    });
    $('#wk-refresh')?.addEventListener('click', () => {
      state.weeklyPack = buildWeeklyPack((pack.refreshCount || 0) + 1);
      save();
      toast('Rotated weekly study pack');
      renderWeekly();
    });

    $('#wk-toggle')?.addEventListener('click', () => {
      rem.enabled = !rem.enabled;
      rem.cloudSynced = false;
      save();
      toast(rem.enabled ? 'Weekly reminders turned ON' : 'Weekly reminders turned OFF');
      renderWeekly();
    });
    $('#wk-email')?.addEventListener('input', e => {
      rem.email = e.target.value.trim();
      rem.cloudSynced = false;
      save();
      const ml = $('#wk-mailto');
      if (ml) {
        ml.href = `mailto:${encodeURIComponent(rem.email || 'josuangoc@gmail.com')}?subject=${encodeURIComponent(`MLQuest Weekly Study Pack (${weekInfo.key})`)}&body=${encodeURIComponent(buildDigestText())}`;
      }
    });
    $('#wk-day')?.addEventListener('change', e => {
      rem.dayOfWeek = Number(e.target.value);
      rem.cloudSynced = false;
      save();
      renderWeekly();
    });
    $('#wk-hour')?.addEventListener('change', e => {
      rem.hourUtc = Number(e.target.value);
      rem.cloudSynced = false;
      save();
      renderWeekly();
    });
    app.querySelectorAll('[data-track]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.track;
        rem.tracks = rem.tracks.includes(t) ? rem.tracks.filter(x => x !== t) : [...rem.tracks, t];
        rem.cloudSynced = false;
        save();
        renderWeekly();
      });
    });

    $('#wk-ics')?.addEventListener('click', downloadIcs);
    $('#wk-preview-btn')?.addEventListener('click', () => {
      previewOpen = !previewOpen;
      renderWeekly();
    });
    $('#wk-copy-digest')?.addEventListener('click', copyDigest);

    if (isHosted) {
      $('#wk-pass')?.addEventListener('input', e => {
        passphrase = e.target.value;
        try { sessionStorage.setItem('mlquest.reminder.pass', passphrase); } catch {}
      });
      $('#wk-sync-btn')?.addEventListener('click', () => syncCloud('POST'));
      $('#wk-check-btn')?.addEventListener('click', () => syncCloud('GET'));
      $('#wk-cloud-off-btn')?.addEventListener('click', () => syncCloud('POST', false));
    }
  }

  renderWeekly();
}
