/* MLQuest Interactive Visual Labs & 3D Simulations (100% offline, zero external deps) */
const renderLab = (function () {
  'use strict';

  const C = {
    purple: '#6944eb',
    purpleDark: '#4a28c9',
    purpleSoft: '#f0ecff',
    mint: '#159481',
    mintDark: '#0e6f60',
    mintSoft: '#dff7f2',
    rose: '#e45387',
    roseDark: '#b62d5f',
    roseSoft: '#ffe6ef',
    amber: '#e59419',
    amberDark: '#a36405',
    amberSoft: '#fff3db',
    blue: '#3d81e7',
    blueSoft: '#e5f0ff',
    ink: '#181936',
    muted: '#5d627e',
    line: '#dfe1ee',
    paper: '#f7f8fe',
    white: '#ffffff'
  };

  const CLUSTER_COLORS = [C.purple, C.mint, C.rose, C.amber, C.blue];
  const DOC_COLORS = [C.purple, C.mint, C.amber, C.blue, C.rose, '#78ab33', '#9b51e0', '#0ea5e9'];

  function safeEsc(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  function isQuiet() {
    if (typeof quiet === 'function') return !!quiet();
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function addCleanup(fn) {
    if (typeof cleanups !== 'undefined' && Array.isArray(cleanups)) {
      cleanups.push(fn);
    }
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function fmt(v, digits = 2) {
    if (!Number.isFinite(v)) return '0';
    return v.toFixed(digits);
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function erf(x) {
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * ax);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return sign * y;
  }

  function normalCdf(x, mu, sigma) {
    return 0.5 * (1 + erf((x - mu) / (sigma * Math.SQRT2)));
  }

  function normalPdf(x, mu, sigma) {
    const z = (x - mu) / sigma;
    return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
  }

  function ensureStyle() {
    if (document.getElementById('mlq-labs-style')) return;
    const st = document.createElement('style');
    st.id = 'mlq-labs-style';
    st.textContent = `
.mlq-lab{
  background:#fff;
  border:1.5px solid #d9dcef;
  border-radius:20px;
  box-shadow:0 4px 0 #2125520c;
  padding:22px 24px;
  margin:22px 0;
  color:#181936;
  font-family:"DM Sans",sans-serif;
  max-width:100%;
  overflow:hidden;
}
.mlq-lab-head{
  display:flex;
  align-items:flex-start;
  justify-content:space-between;
  gap:14px;
  flex-wrap:wrap;
  margin-bottom:16px;
}
.mlq-lab-badge{
  display:inline-flex;
  align-items:center;
  gap:6px;
  background:#f0ecff;
  color:#5634c9;
  font-family:Outfit,sans-serif;
  font-size:11.5px;
  font-weight:800;
  letter-spacing:1.1px;
  text-transform:uppercase;
  padding:4px 10px;
  border-radius:8px;
  margin-bottom:6px;
}
.mlq-lab-title{
  font-family:Outfit,sans-serif;
  font-size:clamp(19px,2vw,23px);
  font-weight:750;
  letter-spacing:-.025em;
  line-height:1.18;
  margin:0;
  color:#181936;
}
.mlq-lab-sub{
  margin:5px 0 0;
  font-size:14px;
  color:#5d627e;
  line-height:1.48;
  max-width:66ch;
}
.mlq-lab-kpis{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(122px,1fr));
  gap:10px;
  margin:14px 0;
}
.mlq-kpi{
  background:#f7f8fe;
  border:1px solid #e3e5f2;
  border-radius:12px;
  padding:10px 12px;
  min-width:0;
}
.mlq-kpi-label{
  display:block;
  font-size:11.5px;
  font-weight:700;
  color:#5d627e;
  letter-spacing:.02em;
  text-transform:uppercase;
}
.mlq-kpi-val{
  display:block;
  font-family:Outfit,sans-serif;
  font-size:19px;
  font-weight:750;
  color:#181936;
  font-variant-numeric:tabular-nums;
  line-height:1.25;
  margin-top:2px;
  overflow-wrap:anywhere;
}
.mlq-kpi-val.purple{color:#6944eb}
.mlq-kpi-val.mint{color:#159481}
.mlq-kpi-val.rose{color:#e45387}
.mlq-kpi-val.amber{color:#c97c08}
.mlq-lab-stage{
  background:#f7f8fe;
  border:1px solid #e2e4f2;
  border-radius:15px;
  padding:12px;
  position:relative;
  overflow:hidden;
}
.mlq-lab-stage svg{
  width:100%;
  height:auto;
  display:block;
  user-select:none;
}
.mlq-lab-grid2{
  display:grid;
  grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);
  gap:14px;
  align-items:stretch;
}
.mlq-lab-grid2.eq{
  grid-template-columns:repeat(2,minmax(0,1fr));
}
.mlq-lab-controls{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(190px,1fr));
  gap:12px 16px;
  margin-top:14px;
}
.mlq-ctrl{
  display:flex;
  flex-direction:column;
  gap:6px;
  min-width:0;
}
.mlq-ctrl-top{
  display:flex;
  justify-content:space-between;
  align-items:baseline;
  gap:8px;
  font-size:13.5px;
  font-weight:700;
  color:#26294a;
}
.mlq-ctrl-top code,.mlq-mono{
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-variant-numeric:tabular-nums;
  font-size:13px;
  color:#5634c9;
  background:#f0ecff;
  padding:1px 7px;
  border-radius:6px;
}
.mlq-ctrl input[type=range]{
  width:100%;
  margin:0;
  accent-color:#6944eb;
  cursor:pointer;
  height:22px;
}
.mlq-lab-actions{
  display:flex;
  flex-wrap:wrap;
  align-items:center;
  gap:8px;
  margin-top:14px;
}
.mlq-btn{
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:6px;
  min-height:36px;
  padding:6px 13px;
  border-radius:10px;
  border:1.5px solid #d3d6e8;
  background:#fff;
  color:#181936;
  font-family:"DM Sans",sans-serif;
  font-size:13.5px;
  font-weight:700;
  cursor:pointer;
  transition:background .15s,border-color .15s,transform .12s;
}
.mlq-btn:hover:not(:disabled){
  background:#f4f1ff;
  border-color:#b29eff;
}
.mlq-btn.primary{
  background:#6944eb;
  border-color:#4c28c9;
  color:#fff;
  box-shadow:0 2px 0 #3f1fb2;
}
.mlq-btn.primary:hover:not(:disabled){
  background:#7855f6;
}
.mlq-btn.mint{
  background:#159481;
  border-color:#0e6f60;
  color:#fff;
}
.mlq-btn.mint:hover:not(:disabled){
  background:#1aa792;
}
.mlq-btn.active{
  background:#f0ecff;
  border-color:#6944eb;
  color:#4c28c9;
}
.mlq-seg{
  display:inline-flex;
  background:#eef0fa;
  padding:3px;
  border-radius:11px;
  gap:3px;
  flex-wrap:wrap;
}
.mlq-seg button{
  min-height:32px;
  padding:4px 11px;
  border-radius:8px;
  border:0;
  background:transparent;
  color:#4c5170;
  font-size:13px;
  font-weight:700;
  cursor:pointer;
}
.mlq-seg button.active{
  background:#fff;
  color:#5634c9;
  box-shadow:0 1px 3px #1819361a;
}
.mlq-lab-note{
  margin-top:14px;
  padding:11px 14px;
  border-radius:12px;
  background:#f4f2ff;
  border-left:3.5px solid #6944eb;
  font-size:13.5px;
  line-height:1.5;
  color:#272a4b;
}
.mlq-lab-note.warn{
  background:#fff4df;
  border-left-color:#e59419;
  color:#5b3804;
}
.mlq-lab-note.danger{
  background:#ffeaf1;
  border-left-color:#e45387;
  color:#6c1836;
}
.mlq-lab-note.ok{
  background:#e2f8f3;
  border-left-color:#159481;
  color:#0c4d43;
}
.mlq-canvas-wrap{
  position:relative;
  width:100%;
  border-radius:12px;
  overflow:hidden;
  background:radial-gradient(circle at 30% 20%,#ffffff 0%,#f2f4fc 100%);
  border:1px solid #dfe2f1;
}
.mlq-canvas-wrap canvas{
  display:block;
  width:100%;
  height:320px;
  cursor:grab;
  touch-action:none;
}
.mlq-canvas-wrap canvas:active{cursor:grabbing}
.mlq-canvas-hint{
  position:absolute;
  left:10px;
  bottom:10px;
  font-size:12px;
  font-weight:700;
  color:#4f5472;
  background:#ffffffd9;
  border:1px solid #dfe1ee;
  padding:3px 9px;
  border-radius:8px;
  pointer-events:none;
}
.mlq-legend{
  display:flex;
  flex-wrap:wrap;
  gap:12px;
  font-size:12.5px;
  font-weight:650;
  color:#484d6b;
  margin-top:8px;
}
.mlq-legend span{
  display:inline-flex;
  align-items:center;
  gap:6px;
}
.mlq-dot{
  width:10px;
  height:10px;
  border-radius:50%;
  display:inline-block;
  flex:none;
}
.mlq-meter-list{
  display:grid;
  grid-template-columns:repeat(auto-fit,minmax(160px,1fr));
  gap:10px;
  margin-top:12px;
}
.mlq-meter{
  background:#fff;
  border:1px solid #e3e5f2;
  border-radius:11px;
  padding:9px 11px;
}
.mlq-meter-top{
  display:flex;
  justify-content:space-between;
  font-size:12.5px;
  font-weight:700;
  margin-bottom:6px;
  color:#2b2f52;
  font-variant-numeric:tabular-nums;
}
.mlq-meter-bar{
  height:8px;
  border-radius:99px;
  background:#eceef7;
  overflow:hidden;
}
.mlq-meter-bar i{
  display:block;
  height:100%;
  border-radius:inherit;
  transition:width .18s;
}
.mlq-group-cards{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:8px;
}
.mlq-gcard{
  border:1.5px solid #d9dcef;
  background:#fff;
  border-radius:12px;
  padding:10px 8px;
  text-align:center;
  cursor:pointer;
  transition:border-color .15s,background .15s;
}
.mlq-gcard:hover{border-color:#9e85f7}
.mlq-gcard.pass{border-color:#159481;background:#edfaf7}
.mlq-gcard.fail{border-color:#e45387;background:#fff3f7}
.mlq-gcard strong{
  display:block;
  font-family:Outfit,sans-serif;
  font-size:14px;
}
.mlq-gcard .rpill{
  display:inline-block;
  margin:5px 0;
  padding:2px 9px;
  border-radius:99px;
  font-size:12px;
  font-weight:800;
  color:#fff;
}
.mlq-gcard.pass .rpill{background:#159481}
.mlq-gcard.fail .rpill{background:#e45387}
.mlq-gcard .aval{
  display:block;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:12.5px;
  font-weight:700;
  color:#272a4b;
}
.mlq-pack-rows{
  display:flex;
  flex-direction:column;
  gap:6px;
}
.mlq-pack-row{
  display:flex;
  align-items:center;
  gap:6px;
  font-size:12px;
  font-weight:700;
  color:#4c5170;
}
.mlq-pack-strip{
  flex:1;
  display:flex;
  height:24px;
  border-radius:7px;
  overflow:hidden;
  border:1px solid #d9dcef;
  background:#eef0f8;
}
.mlq-pack-seg{
  display:flex;
  align-items:center;
  justify-content:center;
  color:#fff;
  font-size:11px;
  font-weight:800;
  border-right:1.5px solid #fff;
  white-space:nowrap;
  overflow:hidden;
}
.mlq-pack-pad{
  background:repeating-linear-gradient(-45deg,#eceef7,#eceef7 5px,#dfe2f0 5px,#dfe2f0 10px);
  color:#6c7291;
  font-size:10.5px;
  font-weight:700;
  display:flex;
  align-items:center;
  justify-content:center;
  overflow:hidden;
}
@media(max-width:760px){
  .mlq-lab{padding:16px 14px;border-radius:16px}
  .mlq-lab-grid2,.mlq-lab-grid2.eq{grid-template-columns:1fr}
  .mlq-lab-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mlq-canvas-wrap canvas{height:270px}
  .mlq-group-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
}
`;
    document.head.appendChild(st);
  }

  function makeShell(host, badge, title, subtitle) {
    ensureStyle();
    host.hidden = false;
    host.innerHTML = `<div class="mlq-lab" role="region" aria-label="${safeEsc(title)}">
      <div class="mlq-lab-head">
        <div>
          <span class="mlq-lab-badge">${safeEsc(badge)}</span>
          <h3 class="mlq-lab-title">${safeEsc(title)}</h3>
          <p class="mlq-lab-sub">${safeEsc(subtitle)}</p>
        </div>
      </div>
      <div class="mlq-lab-body"></div>
    </div>`;
    return host.querySelector('.mlq-lab-body');
  }

  /* =========================================================================
   * 1. NUCLEUS (Top-p & Temperature Sampler)
   * ========================================================================= */
  function labNucleus(host) {
    const body = makeShell(
      host,
      'Interactive Visual Lab',
      'Top-p (Nucleus) & Temperature Sampler',
      'Adjust temperature T and cumulative threshold p to see which tokens survive—including the exact crossing token—then sample empirically.'
    );

    const presets = {
      llm: {
        label: 'LLM 8-token logits',
        tokens: [
          { id: 0, word: 'model', logit: 3.15 },
          { id: 1, word: 'system', logit: 2.60 },
          { id: 2, word: 'agent', logit: 2.05 },
          { id: 3, word: 'matrix', logit: 1.50 },
          { id: 4, word: 'vector', logit: 1.02 },
          { id: 5, word: 'batch', logit: 0.52 },
          { id: 6, word: 'noise', logit: 0.05 },
          { id: 7, word: 'zebra', logit: -0.55 }
        ]
      },
      stage2: {
        label: 'Stage-2 [0.15, 0.50, 0.10, 0.25]',
        tokens: [
          { id: 0, word: 'tok#0', logit: Math.log(0.15) },
          { id: 1, word: 'tok#1', logit: Math.log(0.50) },
          { id: 2, word: 'tok#2', logit: Math.log(0.10) },
          { id: 3, word: 'tok#3', logit: Math.log(0.25) }
        ]
      }
    };

    const st = {
      mode: 'llm',
      p: 0.75,
      T: 1.0,
      counts: {},
      totalSamples: 0,
      lastSample: null
    };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="nuc-svg-wrap"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Kept in nucleus</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Crossing token (retained)</span>
        <span><i class="mlq-dot" style="background:#cfd3e3"></i>Pruned (prob = 0)</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Cumulative sum</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Empirical sample freq</span>
      </div>
      <div class="mlq-lab-kpis" id="nuc-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Top-p threshold (p)</span><code id="nuc-p-val">0.75</code></span>
          <input type="range" id="nuc-p" min="0.10" max="1.00" step="0.01" value="0.75" aria-label="Top-p threshold">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Temperature (T)</span><code id="nuc-t-val">1.00</code></span>
          <input type="range" id="nuc-t" min="0.30" max="2.50" step="0.05" value="1.00" aria-label="Sampling temperature">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="nuc-s1">Sample 1</button>
        <button class="mlq-btn mint" type="button" id="nuc-s200">Sample 200</button>
        <button class="mlq-btn" type="button" id="nuc-clear">Reset counts</button>
        <span class="mlq-seg" role="group" aria-label="Distribution preset">
          <button type="button" id="nuc-m-llm" class="active">LLM 8 tokens</button>
          <button type="button" id="nuc-m-s2">Stage-2 example</button>
        </span>
      </div>
      <div class="mlq-lab-note" id="nuc-note"></div>
    `;

    const svgWrap = body.querySelector('#nuc-svg-wrap');
    const kpis = body.querySelector('#nuc-kpis');
    const pSlider = body.querySelector('#nuc-p');
    const tSlider = body.querySelector('#nuc-t');
    const pVal = body.querySelector('#nuc-p-val');
    const tVal = body.querySelector('#nuc-t-val');
    const note = body.querySelector('#nuc-note');

    function compute() {
      const toks = presets[st.mode].tokens;
      const scaled = toks.map(t => ({ ...t, z: t.logit / st.T }));
      const peak = Math.max(...scaled.map(t => t.z));
      const exps = scaled.map(t => ({ ...t, w: Math.exp(t.z - peak) }));
      const sumW = exps.reduce((a, b) => a + b.w, 0);
      const sorted = exps
        .map(t => ({ ...t, prob: t.w / sumW }))
        .sort((a, b) => (b.prob - a.prob) || (a.id - b.id));

      let cum = 0;
      let k = sorted.length;
      if (st.p < 1 - 1e-12) {
        for (let i = 0; i < sorted.length; i++) {
          cum += sorted[i].prob;
          if (cum + 1e-12 >= st.p) {
            k = i + 1;
            break;
          }
        }
      }

      let running = 0;
      const keptMass = sorted.slice(0, k).reduce((a, b) => a + b.prob, 0);
      const items = sorted.map((item, idx) => {
        running += item.prob;
        const kept = idx < k;
        const crossing = idx === k - 1 && st.p < 1 - 1e-12;
        const renorm = kept ? item.prob / keptMass : 0;
        return { ...item, rank: idx, cum: Math.min(1, running), kept, crossing, renorm };
      });
      return { items, k, keptMass };
    }

    function drawSamples(n) {
      const { items, k } = compute();
      const kept = items.slice(0, k);
      for (let s = 0; s < n; s++) {
        let r = Math.random();
        let chosen = kept[kept.length - 1];
        for (let i = 0; i < kept.length; i++) {
          r -= kept[i].renorm;
          if (r <= 0) {
            chosen = kept[i];
            break;
          }
        }
        st.counts[chosen.id] = (st.counts[chosen.id] || 0) + 1;
        st.totalSamples++;
        st.lastSample = chosen;
      }
      render();
    }

    function render() {
      pVal.textContent = fmt(st.p, 2);
      tVal.textContent = fmt(st.T, 2);
      const { items, k, keptMass } = compute();
      const V = items.length;
      const W = 640, H = 278;
      const padL = 48, padR = 26, padT = 26, padB = 56;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const step = plotW / V;
      const barW = Math.min(48, step * 0.56);
      const yOf = val => padT + plotH * (1 - clamp(val, 0, 1));

      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = g * 0.25;
        const y = yOf(val);
        grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e4e6f2" stroke-width="1"/>`;
        grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="${C.muted}">${Math.round(val * 100)}%</text>`;
      }

      let bars = '';
      const cumPts = [];
      items.forEach((it, idx) => {
        const cx = padL + step * (idx + 0.5);
        const x = cx - barW / 2;
        const y = yOf(it.prob);
        const h = Math.max(2, yOf(0) - y);
        const fill = it.crossing ? C.mint : it.kept ? C.purple : '#d6d9e8';
        const stroke = it.kept ? 'none' : '#b2b7ce';
        const dash = it.kept ? '' : 'stroke-dasharray="3 2"';
        bars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${fill}" stroke="${stroke}" ${dash}/>`;

        // Empirical overlay bar (narrow right stripe)
        if (st.totalSamples > 0) {
          const emp = (st.counts[it.id] || 0) / st.totalSamples;
          if (emp > 0) {
            const ey = yOf(emp);
            const eh = Math.max(2, yOf(0) - ey);
            const ew = Math.max(6, barW * 0.26);
            bars += `<rect x="${(x + barW - ew - 2).toFixed(1)}" y="${ey.toFixed(1)}" width="${ew.toFixed(1)}" height="${eh.toFixed(1)}" rx="3" fill="${C.rose}" opacity="0.92"/>`;
          }
        }

        // Top value label
        bars += `<text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${it.kept ? C.ink : C.muted}">${(it.prob * 100).toFixed(1)}%</text>`;

        if (it.crossing) {
          bars += `<rect x="${(cx - 28).toFixed(1)}" y="${(padT - 20).toFixed(1)}" width="56" height="16" rx="5" fill="${C.mintSoft}" stroke="${C.mint}" stroke-width="1"/>`;
          bars += `<text x="${cx.toFixed(1)}" y="${(padT - 9).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.mintDark}">CROSSING</text>`;
        }

        // X-axis token label + renormalized q
        bars += `<text x="${cx.toFixed(1)}" y="${(H - 35).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${it.kept ? C.ink : C.muted}">${safeEsc(it.word)}</text>`;
        bars += `<text x="${cx.toFixed(1)}" y="${(H - 20).toFixed(1)}" text-anchor="middle" font-size="10" fill="${it.kept ? C.purpleDark : '#8c91ad'}">q=${it.kept ? (it.renorm * 100).toFixed(1) + '%' : '0%'}</text>`;
        bars += `<text x="${cx.toFixed(1)}" y="${(H - 7).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#8c91ad">id ${it.id}</text>`;

        cumPts.push([cx, yOf(it.cum), it.cum, it.kept]);
      });

      // Threshold line at p
      const py = yOf(st.p);
      const cutX = padL + step * k;
      const poly = cumPts.map(pt => `${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ');
      const cumDots = cumPts.map(pt =>
        `<circle cx="${pt[0].toFixed(1)}" cy="${pt[1].toFixed(1)}" r="4" fill="#fff" stroke="${C.amber}" stroke-width="2.5"/>`
      ).join('');

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sorted token probabilities and cumulative top-p nucleus cutoff">
        ${grid}
        <line x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" stroke="${C.amber}" stroke-width="2" stroke-dasharray="6 4"/>
        <rect x="${W - padR - 60}" y="${Math.max(4, py - 19).toFixed(1)}" width="58" height="17" rx="5" fill="${C.amberSoft}" stroke="${C.amber}"/>
        <text x="${W - padR - 31}" y="${Math.max(15, py - 7).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${C.amberDark}">p = ${fmt(st.p, 2)}</text>
        ${bars}
        ${k < V ? `<line x1="${cutX.toFixed(1)}" y1="${padT - 4}" x2="${cutX.toFixed(1)}" y2="${yOf(0) + 6}" stroke="${C.ink}" stroke-width="2" stroke-dasharray="4 4"/>` : ''}
        <polyline points="${poly}" fill="none" stroke="${C.amber}" stroke-width="2.5" stroke-linejoin="round"/>
        ${cumDots}
      </svg>`;

      const entropy = -items.reduce((acc, it) => acc + (it.renorm > 1e-12 ? it.renorm * Math.log2(it.renorm) : 0), 0);
      const lastStr = st.lastSample ? `${st.lastSample.word} (#${st.lastSample.id})` : '—';
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Nucleus Size</span><span class="mlq-kpi-val purple">${k} / ${V}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Retained Mass</span><span class="mlq-kpi-val mint">${(keptMass * 100).toFixed(1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Post-Filter Entropy</span><span class="mlq-kpi-val">${fmt(entropy, 2)} bits</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Draws (${st.totalSamples})</span><span class="mlq-kpi-val rose">${safeEsc(lastStr)}</span></div>
      `;

      const crossItem = items[k - 1];
      note.innerHTML = st.p >= 0.999
        ? `At <strong>p = 1.00</strong>, all ${V} valid tokens remain in the candidate set—no truncation occurs.`
        : `Prefix stops at <strong>#${crossItem.id} (${safeEsc(crossItem.word)})</strong> where cumulative mass reaches <strong>${(keptMass * 100).toFixed(1)}% ≥ ${(st.p * 100).toFixed(0)}%</strong>. Dropping the crossing token would under-cover <em>p</em>. Renormalizing divides each kept probability by ${fmt(keptMass, 3)}.`;
    }

    pSlider.addEventListener('input', () => { st.p = parseFloat(pSlider.value); render(); });
    tSlider.addEventListener('input', () => { st.T = parseFloat(tSlider.value); st.counts = {}; st.totalSamples = 0; st.lastSample = null; render(); });
    body.querySelector('#nuc-s1').addEventListener('click', () => drawSamples(1));
    body.querySelector('#nuc-s200').addEventListener('click', () => drawSamples(200));
    body.querySelector('#nuc-clear').addEventListener('click', () => { st.counts = {}; st.totalSamples = 0; st.lastSample = null; render(); });

    const bLlm = body.querySelector('#nuc-m-llm');
    const bS2 = body.querySelector('#nuc-m-s2');
    function setMode(m) {
      st.mode = m;
      st.counts = {};
      st.totalSamples = 0;
      st.lastSample = null;
      if (m === 'stage2') {
        st.T = 1.0;
        tSlider.value = '1.00';
        st.p = 0.70;
        pSlider.value = '0.70';
      }
      bLlm.classList.toggle('active', m === 'llm');
      bS2.classList.toggle('active', m === 'stage2');
      render();
    }
    bLlm.addEventListener('click', () => setMode('llm'));
    bS2.addEventListener('click', () => setMode('stage2'));

    render();
  }

  /* =========================================================================
   * 2. K-MEANS (Interactive 3D Rotating K-Means Clustering)
   * ========================================================================= */
  function labKmeans(host) {
    const body = makeShell(
      host,
      '3D Interactive Simulation',
      '3D Rotating K-Means Clustering (Lloyd’s Algorithm)',
      'Drag to orbit the 3D point cloud. Compare Random vs k-means++ seeding and step through Assign and Update to watch inertia J drop monotonically.'
    );

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div>
          <div class="mlq-canvas-wrap">
            <canvas id="km-canvas" aria-label="Interactive 3D K-Means point cloud"></canvas>
            <span class="mlq-canvas-hint">Drag to rotate 3D cloud</span>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px;justify-content:space-between">
          <div class="mlq-lab-kpis" id="km-kpis" style="margin:0;grid-template-columns:repeat(2,minmax(0,1fr))"></div>
          <div class="mlq-lab-stage" style="flex:1;display:flex;flex-direction:column;justify-content:center">
            <div style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Inertia J History</div>
            <div id="km-spark"></div>
          </div>
        </div>
      </div>
      <div class="mlq-lab-actions" style="justify-content:space-between">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          <span style="font-size:13px;font-weight:700;color:${C.muted}">k:</span>
          <span class="mlq-seg" id="km-k-seg" role="group" aria-label="Number of clusters">
            <button type="button" data-k="2">2</button>
            <button type="button" data-k="3">3</button>
            <button type="button" data-k="4" class="active">4</button>
            <button type="button" data-k="5">5</button>
          </span>
          <span class="mlq-seg" id="km-init-seg" role="group" aria-label="Initialization method">
            <button type="button" data-init="pp" class="active">k-means++</button>
            <button type="button" data-init="rand">Random</button>
          </span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button class="mlq-btn primary" type="button" id="km-assign">Step Assign</button>
          <button class="mlq-btn mint" type="button" id="km-update">Step Update</button>
          <button class="mlq-btn" type="button" id="km-run">Run</button>
          <button class="mlq-btn" type="button" id="km-reset">Reset</button>
        </div>
      </div>
      <div class="mlq-lab-note" id="km-note"></div>
    `;

    const canvas = body.querySelector('#km-canvas');
    const ctx = canvas.getContext('2d');
    const kpis = body.querySelector('#km-kpis');
    const sparkWrap = body.querySelector('#km-spark');
    const note = body.querySelector('#km-note');
    const btnRun = body.querySelector('#km-run');

    let seedCounter = 42;
    const st = {
      k: 4,
      initMode: 'pp',
      points: [],
      centers: [],
      labels: [],
      history: [],
      iter: 0,
      phase: 'Init',
      converged: false,
      running: false,
      yaw: 0.55,
      pitch: 0.36,
      dragging: false,
      lastX: 0,
      lastY: 0
    };

    function dist2(a, b) {
      const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2];
      return dx * dx + dy * dy + dz * dz;
    }

    function genCloud() {
      const rng = mulberry32(1337);
      const gauss = () => {
        const u = Math.max(1e-7, rng()), v = rng();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
      };
      const anchors = [
        [-0.82, 0.58, -0.52],
        [0.80, 0.55, 0.55],
        [-0.55, -0.68, 0.65],
        [0.68, -0.62, -0.58]
      ];
      const pts = [];
      for (let a = 0; a < anchors.length; a++) {
        for (let i = 0; i < 18; i++) {
          pts.push([
            clamp(anchors[a][0] + gauss() * 0.28, -1.35, 1.35),
            clamp(anchors[a][1] + gauss() * 0.28, -1.35, 1.35),
            clamp(anchors[a][2] + gauss() * 0.28, -1.35, 1.35)
          ]);
        }
      }
      st.points = pts;
    }

    function computeInertia() {
      let J = 0;
      for (let i = 0; i < st.points.length; i++) {
        const lbl = st.labels[i];
        if (lbl >= 0 && st.centers[lbl]) J += dist2(st.points[i], st.centers[lbl]);
      }
      return J;
    }

    function initCenters() {
      stopRun();
      const rng = mulberry32(seedCounter += 17);
      const n = st.points.length;
      const chosen = [];
      if (st.initMode === 'rand') {
        const pool = Array.from({ length: n }, (_, i) => i);
        for (let c = 0; c < st.k; c++) {
          const idx = Math.floor(rng() * pool.length);
          chosen.push(pool.splice(idx, 1)[0]);
        }
      } else {
        chosen.push(Math.floor(rng() * n));
        for (let c = 1; c < st.k; c++) {
          const d2s = st.points.map(p => {
            let best = Infinity;
            for (let j = 0; j < chosen.length; j++) {
              const d = dist2(p, st.points[chosen[j]]);
              if (d < best) best = d;
            }
            return best;
          });
          const sum = d2s.reduce((a, b) => a + b, 0) || 1;
          let r = rng() * sum;
          let pick = n - 1;
          for (let i = 0; i < n; i++) {
            r -= d2s[i];
            if (r <= 0) { pick = i; break; }
          }
          chosen.push(pick);
        }
      }
      st.centers = chosen.map(i => st.points[i].slice());
      st.labels = new Array(n).fill(-1);
      st.iter = 0;
      st.converged = false;
      st.phase = 'Init';
      st.history = [];
      stepAssign(true);
    }

    function stepAssign(initial = false) {
      let changed = false;
      for (let i = 0; i < st.points.length; i++) {
        let bestJ = 0, bestD = Infinity;
        for (let j = 0; j < st.centers.length; j++) {
          const d = dist2(st.points[i], st.centers[j]);
          if (d < bestD - 1e-12) { bestD = d; bestJ = j; }
        }
        if (st.labels[i] !== bestJ) { st.labels[i] = bestJ; changed = true; }
      }
      const J = computeInertia();
      st.phase = initial ? 'Assigned (init)' : 'Assigned';
      st.history.push({ label: initial ? 'Init' : `A${st.iter + 1}`, J, kind: 'assign' });
      if (!initial && !changed) {
        st.converged = true;
        st.phase = 'Converged';
      }
      renderMeta();
      draw3D();
      return changed;
    }

    function stepUpdate() {
      if (st.converged) return false;
      const sums = Array.from({ length: st.k }, () => [0, 0, 0]);
      const counts = new Array(st.k).fill(0);
      for (let i = 0; i < st.points.length; i++) {
        const j = st.labels[i];
        if (j < 0) continue;
        counts[j]++;
        sums[j][0] += st.points[i][0];
        sums[j][1] += st.points[i][1];
        sums[j][2] += st.points[i][2];
      }
      let moved = false;
      for (let j = 0; j < st.k; j++) {
        if (counts[j] > 0) {
          const nx = sums[j][0] / counts[j];
          const ny = sums[j][1] / counts[j];
          const nz = sums[j][2] / counts[j];
          if (Math.hypot(nx - st.centers[j][0], ny - st.centers[j][1], nz - st.centers[j][2]) > 1e-5) {
            moved = true;
          }
          st.centers[j] = [nx, ny, nz];
        }
      }
      st.iter++;
      const J = computeInertia();
      st.history.push({ label: `U${st.iter}`, J, kind: 'update' });
      if (!moved) {
        st.converged = true;
        st.phase = 'Converged';
      } else {
        st.phase = 'Updated';
      }
      renderMeta();
      draw3D();
      return moved;
    }

    let runTimer = null;
    function stopRun() {
      st.running = false;
      if (runTimer) { clearInterval(runTimer); runTimer = null; }
      btnRun.textContent = 'Run';
    }

    function toggleRun() {
      if (st.running) { stopRun(); return; }
      if (st.converged) initCenters();
      st.running = true;
      btnRun.textContent = 'Pause';
      let expectUpdate = st.phase.startsWith('Assigned');
      const tick = () => {
        if (st.converged || st.iter >= 25) { stopRun(); return; }
        if (expectUpdate) {
          stepUpdate();
        } else {
          stepAssign(false);
        }
        expectUpdate = !expectUpdate;
        if (st.converged) stopRun();
      };
      tick();
      if (st.running) {
        runTimer = setInterval(tick, isQuiet() ? 220 : 420);
      }
    }

    function renderMeta() {
      const currJ = st.history.length ? st.history[st.history.length - 1].J : 0;
      const initJ = st.history.length ? st.history[0].J : currJ;
      const dropPct = initJ > 1e-9 ? ((initJ - currJ) / initJ * 100) : 0;
      const counts = new Array(st.k).fill(0);
      st.labels.forEach(l => { if (l >= 0) counts[l]++; });

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Inertia J</span><span class="mlq-kpi-val purple">${fmt(currJ, 2)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">J Drop</span><span class="mlq-kpi-val mint">−${fmt(dropPct, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Step / Phase</span><span class="mlq-kpi-val" style="font-size:15px">${st.iter} · ${safeEsc(st.phase)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Cluster Sizes</span><span class="mlq-kpi-val" style="font-size:15px">${counts.join(' / ')}</span></div>
      `;

      // Sparkline SVG
      const W = 280, H = 128, pL = 34, pR = 12, pT = 14, pB = 22;
      const hist = st.history;
      const maxJ = Math.max(1, ...hist.map(h => h.J));
      const minJ = Math.max(0, Math.min(...hist.map(h => h.J)) * 0.85);
      const span = Math.max(0.5, maxJ - minJ);
      const xOf = idx => hist.length <= 1 ? (pL + W - pR) / 2 : pL + (idx / (hist.length - 1)) * (W - pL - pR);
      const yOf = val => pT + (1 - (val - minJ) / span) * (H - pT - pB);
      const pts = hist.map((h, idx) => `${xOf(idx).toFixed(1)},${yOf(h.J).toFixed(1)}`).join(' ');
      const area = hist.length > 1
        ? `M ${xOf(0).toFixed(1)},${H - pB} L ${pts} L ${xOf(hist.length - 1).toFixed(1)},${H - pB} Z`
        : '';
      const dots = hist.map((h, idx) =>
        `<circle cx="${xOf(idx).toFixed(1)}" cy="${yOf(h.J).toFixed(1)}" r="3.5" fill="${h.kind === 'update' ? C.mint : C.purple}" stroke="#fff" stroke-width="1.5"/>`
      ).join('');

      sparkWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Inertia J convergence history">
        <line x1="${pL}" y1="${pT}" x2="${W - pR}" y2="${pT}" stroke="#e3e5f2"/>
        <line x1="${pL}" y1="${H - pB}" x2="${W - pR}" y2="${H - pB}" stroke="#cfd3e6"/>
        <text x="${pL - 5}" y="${pT + 4}" text-anchor="end" font-size="10" fill="${C.muted}">${fmt(maxJ, 1)}</text>
        <text x="${pL - 5}" y="${H - pB + 3}" text-anchor="end" font-size="10" fill="${C.muted}">${fmt(minJ, 1)}</text>
        ${area ? `<path d="${area}" fill="${C.purple}" opacity="0.10"/>` : ''}
        ${hist.length > 1 ? `<polyline points="${pts}" fill="none" stroke="${C.purple}" stroke-width="2.4" stroke-linejoin="round"/>` : ''}
        ${dots}
        <text x="${(pL + W - pR) / 2}" y="${H - 5}" text-anchor="middle" font-size="10" fill="${C.muted}">Purple = Assign · Mint = Update</text>
      </svg>`;

      note.className = 'mlq-lab-note' + (st.converged ? ' ok' : '');
      note.innerHTML = st.converged
        ? `<strong>Fixed point reached!</strong> Neither nearest-centroid assignment nor cluster means can reduce <em>J = ${fmt(currJ, 2)}</em> further. Try <strong>Reset</strong> or switch between <em>Random</em> and <em>k-means++</em> to compare local optima.`
        : `Each <strong>Assign</strong> step minimizes point-to-center distance for fixed μ; each <strong>Update</strong> moves μ to each cluster’s 3D mean. Neither step can ever increase inertia <em>J</em>.`;
    }

    function project(pt, w, h) {
      const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      const x1 = pt[0] * cy + pt[2] * sy;
      const z1 = -pt[0] * sy + pt[2] * cy;
      const y2 = pt[1] * cp - z1 * sp;
      const z2 = pt[1] * sp + z1 * cp;
      const cam = 4.2;
      const scale = Math.min(w, h) * 0.42;
      const persp = cam / (cam - z2);
      return {
        x: w * 0.5 + x1 * scale * persp,
        y: h * 0.5 - y2 * scale * persp,
        z: z2,
        persp
      };
    }

    function sizeCanvas() {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || 440));
      const cssH = Math.max(240, Math.round(rect.height || 320));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      return { w: cssW, h: cssH, dpr };
    }

    function draw3D() {
      const { w, h, dpr } = sizeCanvas();
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Subtle 3D cube wireframe
      const r = 1.25;
      const verts = [
        [-r, -r, -r], [r, -r, -r], [r, r, -r], [-r, r, -r],
        [-r, -r, r], [r, -r, r], [r, r, r], [-r, r, r]
      ].map(v => project(v, w, h));
      const edges = [
        [0, 1], [1, 2], [2, 3], [3, 0],
        [4, 5], [5, 6], [6, 7], [7, 4],
        [0, 4], [1, 5], [2, 6], [3, 7]
      ];
      ctx.strokeStyle = 'rgba(130, 138, 175, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      edges.forEach(([a, b]) => {
        ctx.moveTo(verts[a].x, verts[a].y);
        ctx.lineTo(verts[b].x, verts[b].y);
      });
      ctx.stroke();

      // Faint 3D origin axes
      const o = project([0, 0, 0], w, h);
      [['X', [1.4, 0, 0]], ['Y', [0, 1.4, 0]], ['Z', [0, 0, 1.4]]].forEach(([lbl, vec]) => {
        const p = project(vec, w, h);
        ctx.strokeStyle = 'rgba(105, 68, 235, 0.22)';
        ctx.beginPath();
        ctx.moveTo(o.x, o.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.fillStyle = '#737999';
        ctx.font = '700 10px "DM Sans", sans-serif';
        ctx.fillText(lbl, p.x + 3, p.y + 3);
      });

      const projCenters = st.centers.map((c, j) => ({ ...project(c, w, h), j, isCenter: true }));
      const projPts = st.points.map((p, i) => ({ ...project(p, w, h), i, lbl: st.labels[i], isCenter: false }));

      // Dashed centroid rays
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      projPts.forEach(p => {
        if (p.lbl < 0 || !projCenters[p.lbl]) return;
        const c = projCenters[p.lbl];
        ctx.strokeStyle = CLUSTER_COLORS[p.lbl % CLUSTER_COLORS.length] + '44';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      });
      ctx.restore();

      // Depth-sorted spheres + centroids
      const drawList = [...projPts, ...projCenters].sort((a, b) => a.z - b.z);
      drawList.forEach(item => {
        if (!item.isCenter) {
          const col = item.lbl >= 0 ? CLUSTER_COLORS[item.lbl % CLUSTER_COLORS.length] : '#8f95b2';
          const rad = clamp(4.6 * item.persp, 3.2, 8.2);
          const alpha = clamp(0.45 + (item.z + 1.5) / 3.2 * 0.55, 0.35, 1);
          ctx.save();
          ctx.globalAlpha = alpha;
          const grad = ctx.createRadialGradient(item.x - rad * 0.32, item.y - rad * 0.32, rad * 0.1, item.x, item.y, rad);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.35, col);
          grad.addColorStop(1, '#181936');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(item.x, item.y, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          const col = CLUSTER_COLORS[item.j % CLUSTER_COLORS.length];
          const rad = clamp(9.5 * item.persp, 7.5, 13.5);
          // Outer halo
          ctx.fillStyle = col + '2e';
          ctx.beginPath();
          ctx.arc(item.x, item.y, rad + 5, 0, Math.PI * 2);
          ctx.fill();
          // Diamond centroid
          ctx.fillStyle = col;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(item.x, item.y - rad);
          ctx.lineTo(item.x + rad, item.y);
          ctx.lineTo(item.x, item.y + rad);
          ctx.lineTo(item.x - rad, item.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = '800 9.5px Outfit, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(item.j + 1), item.x, item.y + 0.5);
        }
      });

      ctx.restore();
    }

    // Pointer rotation
    canvas.addEventListener('pointerdown', e => {
      st.dragging = true;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    canvas.addEventListener('pointermove', e => {
      if (!st.dragging) return;
      const dx = e.clientX - st.lastX;
      const dy = e.clientY - st.lastY;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.yaw += dx * 0.011;
      st.pitch = clamp(st.pitch + dy * 0.011, -1.25, 1.25);
      draw3D();
    });
    const endDrag = () => { st.dragging = false; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    // Controls
    body.querySelector('#km-k-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-k]');
      if (!btn) return;
      st.k = parseInt(btn.dataset.k, 10);
      body.querySelectorAll('#km-k-seg button').forEach(b => b.classList.toggle('active', b === btn));
      initCenters();
    });
    body.querySelector('#km-init-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-init]');
      if (!btn) return;
      st.initMode = btn.dataset.init;
      body.querySelectorAll('#km-init-seg button').forEach(b => b.classList.toggle('active', b === btn));
      initCenters();
    });
    body.querySelector('#km-assign').addEventListener('click', () => { stopRun(); stepAssign(false); });
    body.querySelector('#km-update').addEventListener('click', () => { stopRun(); stepUpdate(); });
    btnRun.addEventListener('click', toggleRun);
    body.querySelector('#km-reset').addEventListener('click', () => initCenters());

    // Gentle auto-orbit when !quiet()
    let rafId = null;
    let alive = true;
    function loop() {
      if (!alive) return;
      if (!isQuiet() && !st.dragging) {
        st.yaw += 0.0042;
        draw3D();
      }
      rafId = requestAnimationFrame(loop);
    }

    let ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => { if (alive) draw3D(); });
      ro.observe(canvas);
    }

    addCleanup(() => {
      alive = false;
      stopRun();
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
    });

    genCloud();
    initCenters();
    rafId = requestAnimationFrame(loop);
  }

  /* =========================================================================
   * 3. UNIFORM (Sum of Two Uniforms Convolution Lab)
   * ========================================================================= */
  function labUniform(host) {
    const body = makeShell(
      host,
      'Interactive Probability Lab',
      'Sum of Two Uniforms Convolution (Z = X + Y)',
      'Slide z across [0, 2] to inspect the sliding overlap [0, 1] ∩ [z − 1, z], the exact triangular PDF/CDF, and Monte Carlo draws.'
    );

    const st = {
      z: 1.50,
      bins: null,
      simN: 0,
      simTailCount: 0,
      samples: []
    };

    body.innerHTML = `
      <div class="mlq-lab-stage" style="margin-bottom:12px">
        <div style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px">1. Sliding Convolution Overlap: f_Z(z) = length([0, 1] ∩ [z − 1, z])</div>
        <div id="uni-conv"></div>
      </div>
      <div class="mlq-lab-stage">
        <div style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em;margin-bottom:4px">2. Exact Triangular PDF f_Z(z), CDF F_Z(z) & Empirical Histogram</div>
        <div id="uni-pdf"></div>
      </div>
      <div class="mlq-lab-kpis" id="uni-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Sum value (z)</span><code id="uni-z-val">1.50</code></span>
          <input type="range" id="uni-z" min="0" max="2" step="0.02" value="1.50" aria-label="Sum value z">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="uni-sim">Simulate 1,000 draws</button>
        <button class="mlq-btn" type="button" id="uni-clear">Clear histogram</button>
        <button class="mlq-btn" type="button" data-z="0.40">z = 0.40</button>
        <button class="mlq-btn" type="button" data-z="1.00">z = 1.00</button>
        <button class="mlq-btn" type="button" data-z="1.50">z = 1.50</button>
      </div>
      <div class="mlq-lab-note" id="uni-note"></div>
    `;

    const convWrap = body.querySelector('#uni-conv');
    const pdfWrap = body.querySelector('#uni-pdf');
    const kpis = body.querySelector('#uni-kpis');
    const zSlider = body.querySelector('#uni-z');
    const zVal = body.querySelector('#uni-z-val');
    const note = body.querySelector('#uni-note');

    const pdfOf = z => z < 0 || z > 2 ? 0 : (z <= 1 ? z : 2 - z);
    const cdfOf = z => z <= 0 ? 0 : z >= 2 ? 1 : (z <= 1 ? 0.5 * z * z : 1 - 0.5 * (2 - z) * (2 - z));

    function render() {
      const z = st.z;
      zVal.textContent = fmt(z, 2);
      const a = Math.max(0, z - 1);
      const b = Math.min(1, z);
      const overlap = Math.max(0, b - a);
      const fz = pdfOf(z);
      const Fz = cdfOf(z);
      const tail = 1 - Fz;

      // 1. Convolution overlap SVG (x from -1 to 2)
      const W = 640, H1 = 122, pL = 42, pR = 24;
      const x1 = v => pL + ((v + 1) / 3) * (W - pL - pR);
      const ticks1 = [-1, -0.5, 0, 0.5, 1, 1.5, 2].map(v => {
        const px = x1(v);
        return `<line x1="${px.toFixed(1)}" y1="22" x2="${px.toFixed(1)}" y2="96" stroke="#e4e6f2"/>
          <text x="${px.toFixed(1)}" y="112" text-anchor="middle" font-size="11" fill="${C.muted}">${v}</text>`;
      }).join('');

      convWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H1}" role="img" aria-label="Sliding overlap between [0,1] and [z-1, z]">
        ${ticks1}
        <line x1="${pL}" y1="96" x2="${W - pR}" y2="96" stroke="#bfc4dc" stroke-width="1.5"/>
        <rect x="${x1(0).toFixed(1)}" y="28" width="${(x1(1) - x1(0)).toFixed(1)}" height="28" rx="6" fill="${C.purple}" opacity="0.22" stroke="${C.purple}" stroke-width="2"/>
        <text x="${x1(0.5).toFixed(1)}" y="46" text-anchor="middle" font-size="11.5" font-weight="800" fill="${C.purpleDark}">f_X(x) on [0, 1]</text>
        <rect x="${x1(z - 1).toFixed(1)}" y="60" width="${(x1(z) - x1(z - 1)).toFixed(1)}" height="28" rx="6" fill="${C.amber}" opacity="0.24" stroke="${C.amber}" stroke-width="2"/>
        <text x="${x1(z - 0.5).toFixed(1)}" y="78" text-anchor="middle" font-size="11.5" font-weight="800" fill="${C.amberDark}">f_Y(z − x) on [${fmt(z - 1, 2)}, ${fmt(z, 2)}]</text>
        ${overlap > 0.001 ? `<rect x="${x1(a).toFixed(1)}" y="24" width="${(x1(b) - x1(a)).toFixed(1)}" height="70" rx="5" fill="${C.mint}" opacity="0.22" stroke="${C.mint}" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${x1((a + b) / 2).toFixed(1)}" y="17" text-anchor="middle" font-size="11.5" font-weight="800" fill="${C.mintDark}">Overlap = ${fmt(overlap, 2)}</text>` : ''}
      </svg>`;

      // 2. Triangular PDF + CDF + Empirical Histogram SVG
      const H2 = 224, pT = 20, pB = 34;
      const x2 = v => pL + (v / 2) * (W - pL - pR);
      const y2 = v => pT + (1 - clamp(v, 0, 1.25) / 1.25) * (H2 - pT - pB);

      let grid2 = '';
      [0, 0.25, 0.5, 0.75, 1.0].forEach(val => {
        const py = y2(val);
        grid2 += `<line x1="${pL}" y1="${py.toFixed(1)}" x2="${W - pR}" y2="${py.toFixed(1)}" stroke="#e4e6f2"/>`;
        grid2 += `<text x="${pL - 7}" y="${(py + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="${C.muted}">${val.toFixed(2)}</text>`;
      });
      [0, 0.5, 1.0, 1.5, 2.0].forEach(val => {
        const px = x2(val);
        grid2 += `<text x="${px.toFixed(1)}" y="${H2 - 12}" text-anchor="middle" font-size="11" fill="${C.muted}">${val.toFixed(1)}</text>`;
      });

      // Shaded CDF polygon (0 to z)
      let leftPoly = `${x2(0).toFixed(1)},${y2(0).toFixed(1)} `;
      if (z <= 1) {
        leftPoly += `${x2(z).toFixed(1)},${y2(z).toFixed(1)} ${x2(z).toFixed(1)},${y2(0).toFixed(1)}`;
      } else {
        leftPoly += `${x2(1).toFixed(1)},${y2(1).toFixed(1)} ${x2(z).toFixed(1)},${y2(2 - z).toFixed(1)} ${x2(z).toFixed(1)},${y2(0).toFixed(1)}`;
      }
      // Shaded upper tail polygon (z to 2)
      let rightPoly = `${x2(z).toFixed(1)},${y2(0).toFixed(1)} ${x2(z).toFixed(1)},${y2(fz).toFixed(1)} `;
      if (z < 1) {
        rightPoly += `${x2(1).toFixed(1)},${y2(1).toFixed(1)} ${x2(2).toFixed(1)},${y2(0).toFixed(1)}`;
      } else {
        rightPoly += `${x2(2).toFixed(1)},${y2(0).toFixed(1)}`;
      }

      // Empirical histogram overlay (20 bins on [0, 2], width 0.1)
      let histSvg = '';
      if (st.bins && st.simN > 0) {
        const bw = 0.1;
        for (let i = 0; i < st.bins.length; i++) {
          const dens = st.bins[i] / (st.simN * bw);
          const bx = x2(i * bw) + 1;
          const bwPx = Math.max(2, x2((i + 1) * bw) - x2(i * bw) - 2);
          const by = y2(dens);
          const bh = Math.max(0, y2(0) - by);
          histSvg += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bwPx.toFixed(1)}" height="${bh.toFixed(1)}" fill="${C.amber}" opacity="0.32" stroke="${C.amber}" stroke-width="0.8"/>`;
        }
      }

      // CDF curve points
      const cdfPts = [];
      for (let i = 0; i <= 80; i++) {
        const xv = (i / 80) * 2;
        cdfPts.push(`${x2(xv).toFixed(1)},${y2(cdfOf(xv)).toFixed(1)}`);
      }

      pdfWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H2}" role="img" aria-label="Triangular PDF and CDF for sum of two Uniform(0,1) variables">
        ${grid2}
        ${histSvg}
        <polygon points="${leftPoly}" fill="${C.purple}" opacity="0.22"/>
        <polygon points="${rightPoly}" fill="${C.rose}" opacity="0.18"/>
        <polyline points="${x2(0).toFixed(1)},${y2(0).toFixed(1)} ${x2(1).toFixed(1)},${y2(1).toFixed(1)} ${x2(2).toFixed(1)},${y2(0).toFixed(1)}" fill="none" stroke="${C.purple}" stroke-width="2.8" stroke-linejoin="round"/>
        <polyline points="${cdfPts.join(' ')}" fill="none" stroke="${C.mint}" stroke-width="2.2" stroke-dasharray="6 4"/>
        <line x1="${x2(z).toFixed(1)}" y1="${pT}" x2="${x2(z).toFixed(1)}" y2="${y2(0).toFixed(1)}" stroke="${C.ink}" stroke-width="1.8" stroke-dasharray="4 3"/>
        <circle cx="${x2(z).toFixed(1)}" cy="${y2(fz).toFixed(1)}" r="5" fill="${C.purple}" stroke="#fff" stroke-width="2"/>
        <circle cx="${x2(z).toFixed(1)}" cy="${y2(Fz).toFixed(1)}" r="5" fill="${C.mint}" stroke="#fff" stroke-width="2"/>
        <text x="${x2(0.28).toFixed(1)}" y="${pT + 14}" font-size="11" font-weight="800" fill="${C.purpleDark}">— PDF f_Z(z)</text>
        <text x="${x2(0.95).toFixed(1)}" y="${pT + 14}" font-size="11" font-weight="800" fill="${C.mintDark}">-- CDF F_Z(z)</text>
        ${st.simN > 0 ? `<text x="${x2(1.55).toFixed(1)}" y="${pT + 14}" font-size="11" font-weight="800" fill="${C.amberDark}">■ Sim (N=${st.simN})</text>` : ''}
      </svg>`;

      let empTailStr = '—';
      if (st.simN > 0) {
        const empCount = st.samples.reduce((acc, v) => acc + (v > z ? 1 : 0), 0);
        empTailStr = (empCount / st.simN * 100).toFixed(1) + '%';
      }

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Density f_Z(z)</span><span class="mlq-kpi-val purple">${fmt(fz, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">CDF P(Z ≤ z)</span><span class="mlq-kpi-val mint">${(Fz * 100).toFixed(1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Upper Tail P(Z > z)</span><span class="mlq-kpi-val rose">${(tail * 100).toFixed(1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Sim P(Z > z)</span><span class="mlq-kpi-val amber">${empTailStr}</span></div>
      `;

      note.innerHTML = `At <strong>z = ${fmt(z, 2)}</strong>, the density height <strong>f_Z(${fmt(z, 2)}) = ${fmt(fz, 3)}</strong> equals the overlap width of [${fmt(a, 2)}, ${fmt(b, 2)}], whereas the tail probability <strong>P(Z > ${fmt(z, 2)}) = ${fmt(tail, 3)}</strong> is the shaded triangle area on the right—two distinct quantities!`;
    }

    zSlider.addEventListener('input', () => { st.z = parseFloat(zSlider.value); render(); });
    body.querySelector('#uni-sim').addEventListener('click', () => {
      if (!st.bins) st.bins = new Array(20).fill(0);
      for (let i = 0; i < 1000; i++) {
        const s = Math.random() + Math.random();
        st.samples.push(s);
        const bi = Math.min(19, Math.floor(s / 0.1));
        st.bins[bi]++;
      }
      st.simN += 1000;
      render();
    });
    body.querySelector('#uni-clear').addEventListener('click', () => {
      st.bins = null;
      st.simN = 0;
      st.samples = [];
      render();
    });
    body.querySelectorAll('button[data-z]').forEach(btn => {
      btn.addEventListener('click', () => {
        st.z = parseFloat(btn.dataset.z);
        zSlider.value = String(st.z);
        render();
      });
    });

    render();
  }

  /* =========================================================================
   * 4. ROPE (Rotary Position Embedding Lab)
   * ========================================================================= */
  function labRope(host) {
    const body = makeShell(
      host,
      'Interactive Geometry Lab',
      'RoPE: Rotary Position Embedding Invariance',
      'Rotate query q by mθ and key k by nθ in the 2D complex plane. Shift both positions together to prove ⟨R_{mθ}q, R_{nθ}k⟩ depends only on (m − n).'
    );

    const st = {
      m: 5,
      n: 9,
      theta: 0.35,
      q: [0.92, 0.39],
      k: [0.62, 0.78]
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="rope-plane"></div>
        <div class="mlq-lab-stage" id="rope-curve"></div>
      </div>
      <div class="mlq-lab-kpis" id="rope-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Query position (m)</span><code id="rope-m-val">5</code></span>
          <input type="range" id="rope-m" min="0" max="32" step="1" value="5" aria-label="Query position m">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Key position (n)</span><code id="rope-n-val">9</code></span>
          <input type="range" id="rope-n" min="0" max="32" step="1" value="9" aria-label="Key position n">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Frequency (θ rad/pos)</span><code id="rope-th-val">0.35</code></span>
          <input type="range" id="rope-th" min="0.05" max="1.00" step="0.05" value="0.35" aria-label="Rotation frequency theta">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="rope-shift1">Shift both +1</button>
        <button class="mlq-btn mint" type="button" id="rope-shift7">Shift both +7 (Stage 2)</button>
        <button class="mlq-btn" type="button" id="rope-reset">Reset</button>
      </div>
      <div class="mlq-lab-note ok" id="rope-note"></div>
    `;

    const planeWrap = body.querySelector('#rope-plane');
    const curveWrap = body.querySelector('#rope-curve');
    const kpis = body.querySelector('#rope-kpis');
    const mSlider = body.querySelector('#rope-m');
    const nSlider = body.querySelector('#rope-n');
    const thSlider = body.querySelector('#rope-th');
    const mVal = body.querySelector('#rope-m-val');
    const nVal = body.querySelector('#rope-n-val');
    const thVal = body.querySelector('#rope-th-val');
    const note = body.querySelector('#rope-note');

    function rot(v, ang) {
      const c = Math.cos(ang), s = Math.sin(ang);
      return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
    }
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

    function arrow(cx, cy, vx, vy, r, color, label, dashed = false) {
      const ex = cx + vx * r;
      const ey = cy - vy * r;
      const ang = Math.atan2(ey - cy, ex - cx);
      const ah = 9;
      const p1x = ex - ah * Math.cos(ang - 0.38);
      const p1y = ey - ah * Math.sin(ang - 0.38);
      const p2x = ex - ah * Math.cos(ang + 0.38);
      const p2y = ey - ah * Math.sin(ang + 0.38);
      const lx = cx + vx * (r + 18);
      const ly = cy - vy * (r + 18);
      return `
        <line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${color}" stroke-width="${dashed ? 1.6 : 3}" ${dashed ? 'stroke-dasharray="4 3" opacity="0.45"' : ''} stroke-linecap="round"/>
        ${dashed ? '' : `<polygon points="${ex.toFixed(1)},${ey.toFixed(1)} ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}" fill="${color}"/>`}
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="${dashed ? 10.5 : 12}" font-weight="800" fill="${color}" ${dashed ? 'opacity="0.65"' : ''}>${label}</text>
      `;
    }

    function render() {
      mVal.textContent = String(st.m);
      nVal.textContent = String(st.n);
      thVal.textContent = fmt(st.theta, 2);

      const qm = rot(st.q, st.m * st.theta);
      const kn = rot(st.k, st.n * st.theta);
      const relK = rot(st.k, (st.n - st.m) * st.theta);
      const directDot = dot(qm, kn);
      const relDot = dot(st.q, relK);
      const delta = st.m - st.n;

      // Left SVG: 2D Complex Plane
      const W1 = 330, H1 = 276, cx = 165, cy = 142, R = 96;
      const aq = Math.atan2(qm[1], qm[0]);
      const ak = Math.atan2(kn[1], kn[0]);
      // Draw smallest angle arc between q_m and k_n
      let diff = ak - aq;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      const arcR = 38;
      const xStart = cx + arcR * Math.cos(aq);
      const yStart = cy - arcR * Math.sin(aq);
      const xEnd = cx + arcR * Math.cos(aq + diff);
      const yEnd = cy - arcR * Math.sin(aq + diff);
      const sweep = diff >= 0 ? 0 : 1;

      planeWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="2D complex plane showing rotated query q_m and key k_n">
        <text x="12" y="18" font-size="11.5" font-weight="800" fill="${C.muted}">2D COMPLEX PLANE (Re, Im)</text>
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="#fff" stroke="#d5d8ec" stroke-width="1.5"/>
        <circle cx="${cx}" cy="${cy}" r="${R * 0.5}" fill="none" stroke="#eceef8" stroke-dasharray="3 3"/>
        <line x1="${cx - R - 18}" y1="${cy}" x2="${cx + R + 18}" y2="${cy}" stroke="#dfe2f1"/>
        <line x1="${cx}" y1="${cy - R - 18}" x2="${cx}" y2="${cy + R + 18}" stroke="#dfe2f1"/>
        <path d="M ${cx} ${cy} L ${xStart.toFixed(1)} ${yStart.toFixed(1)} A ${arcR} ${arcR} 0 0 ${sweep} ${xEnd.toFixed(1)} ${yEnd.toFixed(1)} Z" fill="${C.amber}" opacity="0.24"/>
        <path d="M ${xStart.toFixed(1)} ${yStart.toFixed(1)} A ${arcR} ${arcR} 0 0 ${sweep} ${xEnd.toFixed(1)} ${yEnd.toFixed(1)}" fill="none" stroke="${C.amber}" stroke-width="2"/>
        ${arrow(cx, cy, st.q[0], st.q[1], R, C.purple, 'q₀', true)}
        ${arrow(cx, cy, st.k[0], st.k[1], R, C.mint, 'k₀', true)}
        ${arrow(cx, cy, qm[0], qm[1], R, C.purple, 'q_m')}
        ${arrow(cx, cy, kn[0], kn[1], R, C.mint, 'k_n')}
        <circle cx="${cx}" cy="${cy}" r="3.5" fill="${C.ink}"/>
      </svg>`;

      // Right SVG: Dot product vs relative offset (m - n)
      const W2 = 300, H2 = 276, pL = 38, pR = 16, pT = 36, pB = 34;
      const dMin = -16, dMax = 16;
      const xOf = d => pL + ((d - dMin) / (dMax - dMin)) * (W2 - pL - pR);
      const yOf = v => pT + ((1.2 - v) / 2.4) * (H2 - pT - pB);
      const curvePts = [];
      for (let i = 0; i <= 120; i++) {
        const d = dMin + (i / 120) * (dMax - dMin);
        const val = dot(st.q, rot(st.k, -d * st.theta));
        curvePts.push(`${xOf(d).toFixed(1)},${yOf(val).toFixed(1)}`);
      }
      const clampedD = clamp(delta, dMin, dMax);
      const mx = xOf(clampedD), my = yOf(directDot);

      curveWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="Inner product versus relative offset m minus n">
        <text x="12" y="18" font-size="11.5" font-weight="800" fill="${C.muted}">SCORE vs RELATIVE OFFSET (m − n)</text>
        <line x1="${pL}" y1="${yOf(0).toFixed(1)}" x2="${W2 - pR}" y2="${yOf(0).toFixed(1)}" stroke="#cfd3e6" stroke-dasharray="4 3"/>
        <line x1="${xOf(0).toFixed(1)}" y1="${pT}" x2="${xOf(0).toFixed(1)}" y2="${H2 - pB}" stroke="#e3e5f2"/>
        <text x="${pL - 6}" y="${yOf(1).toFixed(1)}" text-anchor="end" font-size="10" fill="${C.muted}">+1</text>
        <text x="${pL - 6}" y="${(yOf(0) + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="${C.muted}">0</text>
        <text x="${pL - 6}" y="${yOf(-1).toFixed(1)}" text-anchor="end" font-size="10" fill="${C.muted}">−1</text>
        <polyline points="${curvePts.join(' ')}" fill="none" stroke="${C.purple}" stroke-width="2.5"/>
        <line x1="${mx.toFixed(1)}" y1="${pT}" x2="${mx.toFixed(1)}" y2="${H2 - pB}" stroke="${C.mint}" stroke-width="1.5" stroke-dasharray="3 3"/>
        <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="6" fill="${C.mint}" stroke="#fff" stroke-width="2"/>
        <text x="${(pL + W2 - pR) / 2}" y="${H2 - 10}" text-anchor="middle" font-size="10.5" fill="${C.muted}">m − n ∈ [−16, +16]  (current: ${delta})</text>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Offset (m − n)</span><span class="mlq-kpi-val purple">${delta}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">⟨R_mθ q, R_nθ k⟩</span><span class="mlq-kpi-val mint">${fmt(directDot, 5)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">qᵀ R_(n−m)θ k</span><span class="mlq-kpi-val">${fmt(relDot, 5)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">|Difference|</span><span class="mlq-kpi-val amber">${Math.abs(directDot - relDot).toExponential(1)}</span></div>
      `;

      note.innerHTML = `<strong>Shift invariance verified:</strong> Clicking <em>Shift both +7</em> spins both vectors around the circle, yet <strong>m − n = ${delta}</strong> stays fixed and the dot product remains locked at <strong>${fmt(directDot, 5)}</strong>.`;
    }

    mSlider.addEventListener('input', () => { st.m = parseInt(mSlider.value, 10); render(); });
    nSlider.addEventListener('input', () => { st.n = parseInt(nSlider.value, 10); render(); });
    thSlider.addEventListener('input', () => { st.theta = parseFloat(thSlider.value); render(); });
    function shiftBoth(delta) {
      const maxShift = Math.min(32 - st.m, 32 - st.n);
      const step = delta <= maxShift ? delta : -Math.min(st.m, st.n);
      st.m += step;
      st.n += step;
      mSlider.value = String(st.m);
      nSlider.value = String(st.n);
      render();
    }
    body.querySelector('#rope-shift1').addEventListener('click', () => shiftBoth(1));
    body.querySelector('#rope-shift7').addEventListener('click', () => shiftBoth(7));
    body.querySelector('#rope-reset').addEventListener('click', () => {
      st.m = 5; st.n = 9; st.theta = 0.35;
      mSlider.value = '5'; nSlider.value = '9'; thSlider.value = '0.35';
      render();
    });

    render();
  }

  /* =========================================================================
   * 5. PPO & GRPO (Group Advantage & Clipped Surrogate Lab)
   * ========================================================================= */
  function labPpoGrpo(host, id) {
    const isGrpo = id === 'grpo';
    const body = makeShell(
      host,
      'Interactive RL Lab',
      isGrpo ? 'GRPO Group Advantage & Policy Ratio Clipping' : 'PPO Clipped Surrogate & GRPO Group Advantage',
      isGrpo
        ? 'Toggle binary verifier rewards r₁..r₄ to see group-relative advantages Aᵢ = (rᵢ − r̄)/σ, zero-variance ties, and how clipping gates the policy gradient.'
        : 'Compare group-normalized GRPO advantages with PPO’s clipped surrogate L(ρ) = min(ρA, clip(ρ, 1−ε, 1+ε)A) across positive and negative A.'
    );

    const st = {
      rewards: [1, 0, 0, 0],
      rho: 1.40,
      eps: 0.20,
      sign: 1 // +1 or -1 for surrogate plot
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2 eq">
        <div class="mlq-lab-stage" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px">
          <div>
            <div style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px">GRPO Rollout Group (click to toggle rᵢ ∈ {0, 1})</div>
            <div class="mlq-group-cards" id="pg-cards"></div>
          </div>
          <div id="pg-adv-bars"></div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            <button class="mlq-btn" type="button" id="pg-tie0">All tie (0,0,0,0)</button>
            <button class="mlq-btn" type="button" id="pg-tie1">All tie (1,1,1,1)</button>
            <button class="mlq-btn" type="button" id="pg-one">1/4 pass (Stage 2)</button>
          </div>
        </div>
        <div class="mlq-lab-stage" id="pg-svg-wrap"></div>
      </div>
      <div class="mlq-lab-kpis" id="pg-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Policy ratio (ρ = π_θ / π_old)</span><code id="pg-rho-val">1.40</code></span>
          <input type="range" id="pg-rho" min="0.40" max="1.80" step="0.02" value="1.40" aria-label="Policy ratio rho">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Clip width (ε)</span><code id="pg-eps-val">0.20</code></span>
          <input type="range" id="pg-eps" min="0.05" max="0.40" step="0.01" value="0.20" aria-label="Clip width epsilon">
        </label>
        <div class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Surrogate advantage sign</span><code id="pg-sign-val">+A</code></span>
          <span class="mlq-seg" role="group" aria-label="Advantage sign">
            <button type="button" id="pg-pos" class="active">+A (Positive)</button>
            <button type="button" id="pg-neg">−A (Negative)</button>
          </span>
        </div>
      </div>
      <div class="mlq-lab-note" id="pg-note"></div>
    `;

    const cardsWrap = body.querySelector('#pg-cards');
    const advBars = body.querySelector('#pg-adv-bars');
    const svgWrap = body.querySelector('#pg-svg-wrap');
    const kpis = body.querySelector('#pg-kpis');
    const rhoSlider = body.querySelector('#pg-rho');
    const epsSlider = body.querySelector('#pg-eps');
    const rhoVal = body.querySelector('#pg-rho-val');
    const epsVal = body.querySelector('#pg-eps-val');
    const signVal = body.querySelector('#pg-sign-val');
    const btnPos = body.querySelector('#pg-pos');
    const btnNeg = body.querySelector('#pg-neg');
    const note = body.querySelector('#pg-note');

    function render() {
      rhoVal.textContent = fmt(st.rho, 2);
      epsVal.textContent = fmt(st.eps, 2);

      const mean = st.rewards.reduce((a, b) => a + b, 0) / 4;
      const variance = st.rewards.reduce((a, r) => a + (r - mean) * (r - mean), 0) / 4;
      const sigma = Math.sqrt(variance);
      const zeroVar = sigma < 1e-12;
      const advs = st.rewards.map(r => zeroVar ? 0 : (r - mean) / sigma);

      // Magnitude for surrogate chart: take matching-sign completion advantage, or 1.0 if zero-variance
      let activeA = 0;
      if (!zeroVar) {
        const match = advs.find(a => (st.sign > 0 ? a > 0 : a < 0));
        activeA = match !== undefined ? match : st.sign * 1.0;
      } else {
        activeA = st.sign * 1.0;
      }
      signVal.textContent = `${activeA >= 0 ? '+' : ''}${fmt(activeA, 2)}`;

      // Render group cards
      cardsWrap.innerHTML = st.rewards.map((r, i) => `
        <button type="button" class="mlq-gcard ${r ? 'pass' : 'fail'}" data-idx="${i}" aria-label="Toggle completion ${i + 1} reward">
          <strong>#${i + 1}</strong>
          <span class="rpill">r = ${r}</span>
          <span class="aval">A = ${advs[i] >= 0 ? '+' : ''}${fmt(advs[i], 2)}</span>
        </button>
      `).join('');

      // Signed horizontal advantage bars SVG
      const BW = 290, BH = 96;
      const midX = BW * 0.52;
      const scaleX = 52;
      const barRows = advs.map((a, i) => {
        const y = 8 + i * 21;
        const w = Math.abs(a) * scaleX;
        const x = a >= 0 ? midX : midX - w;
        const col = Math.abs(a) < 1e-9 ? '#b8bdd4' : a > 0 ? C.mint : C.rose;
        return `
          <text x="4" y="${y + 12}" font-size="11" font-weight="700" fill="${C.muted}">A${i + 1}</text>
          <rect x="${x.toFixed(1)}" y="${y + 2}" width="${Math.max(2, w).toFixed(1)}" height="13" rx="4" fill="${col}"/>
          <text x="${(a >= 0 ? x + w + 5 : x - 5).toFixed(1)}" y="${y + 12}" text-anchor="${a >= 0 ? 'start' : 'end'}" font-size="10.5" font-weight="700" fill="${C.ink}">${a >= 0 ? '+' : ''}${fmt(a, 2)}</text>
        `;
      }).join('');
      advBars.innerHTML = `<svg viewBox="0 0 ${BW} ${BH}" role="img" aria-label="Normalized group advantages">
        <line x1="${midX}" y1="4" x2="${midX}" y2="${BH - 4}" stroke="#bfc4dc" stroke-width="1.5"/>
        ${barRows}
      </svg>`;

      // Surrogate SVG
      const W = 340, H = 248, pL = 44, pR = 16, pT = 26, pB = 34;
      const rMin = 0.4, rMax = 1.8;
      const A = activeA;
      const surr = r => Math.min(r * A, clamp(r, 1 - st.eps, 1 + st.eps) * A);
      const yMaxAbs = Math.max(2.2, Math.abs(A) * 1.9);
      const xOf = r => pL + ((r - rMin) / (rMax - rMin)) * (W - pL - pR);
      const yOf = v => pT + ((yMaxAbs - v) / (2 * yMaxAbs)) * (H - pT - pB);

      const unclipPts = [], surrPts = [];
      for (let i = 0; i <= 140; i++) {
        const rv = rMin + (i / 140) * (rMax - rMin);
        unclipPts.push(`${xOf(rv).toFixed(1)},${yOf(rv * A).toFixed(1)}`);
        surrPts.push(`${xOf(rv).toFixed(1)},${yOf(surr(rv)).toFixed(1)}`);
      }
      const rawVal = st.rho * A;
      const clipRatio = clamp(st.rho, 1 - st.eps, 1 + st.eps);
      const clipVal = clipRatio * A;
      const Lval = Math.min(rawVal, clipVal);
      const isFlat = (A > 0 && st.rho > 1 + st.eps) || (A < 0 && st.rho < 1 - st.eps);

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="PPO clipped surrogate objective versus policy ratio rho">
        <text x="10" y="16" font-size="11.5" font-weight="800" fill="${C.muted}">SURROGATE L(ρ) WITH A = ${A >= 0 ? '+' : ''}${fmt(A, 2)}</text>
        <rect x="${xOf(1 - st.eps).toFixed(1)}" y="${pT}" width="${(xOf(1 + st.eps) - xOf(1 - st.eps)).toFixed(1)}" height="${H - pT - pB}" fill="${C.purple}" opacity="0.10"/>
        <line x1="${xOf(1 - st.eps).toFixed(1)}" y1="${pT}" x2="${xOf(1 - st.eps).toFixed(1)}" y2="${H - pB}" stroke="${C.purple}" stroke-dasharray="4 3" opacity="0.6"/>
        <line x1="${xOf(1 + st.eps).toFixed(1)}" y1="${pT}" x2="${xOf(1 + st.eps).toFixed(1)}" y2="${H - pB}" stroke="${C.purple}" stroke-dasharray="4 3" opacity="0.6"/>
        <line x1="${pL}" y1="${yOf(0).toFixed(1)}" x2="${W - pR}" y2="${yOf(0).toFixed(1)}" stroke="#c7cce0"/>
        <line x1="${xOf(1).toFixed(1)}" y1="${pT}" x2="${xOf(1).toFixed(1)}" y2="${H - pB}" stroke="#dfe2f1"/>
        <text x="${pL - 6}" y="${(yOf(0) + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="${C.muted}">0</text>
        <text x="${xOf(1 - st.eps).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="700" fill="${C.purpleDark}">${fmt(1 - st.eps, 2)}</text>
        <text x="${xOf(1).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" fill="${C.muted}">1.0</text>
        <text x="${xOf(1 + st.eps).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="700" fill="${C.purpleDark}">${fmt(1 + st.eps, 2)}</text>
        <polyline points="${unclipPts.join(' ')}" fill="none" stroke="#9ea4bf" stroke-width="1.8" stroke-dasharray="5 4"/>
        <polyline points="${surrPts.join(' ')}" fill="none" stroke="${A >= 0 ? C.mint : C.rose}" stroke-width="3" stroke-linejoin="round"/>
        <line x1="${xOf(st.rho).toFixed(1)}" y1="${pT}" x2="${xOf(st.rho).toFixed(1)}" y2="${H - pB}" stroke="${C.ink}" stroke-width="1.4" stroke-dasharray="3 3"/>
        <circle cx="${xOf(st.rho).toFixed(1)}" cy="${yOf(Lval).toFixed(1)}" r="6" fill="${isFlat ? C.amber : C.purple}" stroke="#fff" stroke-width="2"/>
        <text x="${W - pR}" y="${pT + 12}" text-anchor="end" font-size="10.5" font-weight="800" fill="${isFlat ? C.amberDark : C.mintDark}">${isFlat ? 'CLIPPED (∇ = 0)' : 'ACTIVE (∇ ≠ 0)'}</text>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Group Mean / Std</span><span class="mlq-kpi-val">${fmt(mean, 2)} / ${fmt(sigma, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Unclipped ρA</span><span class="mlq-kpi-val">${fmt(rawVal, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Clipped L(ρ)</span><span class="mlq-kpi-val ${A >= 0 ? 'mint' : 'rose'}">${fmt(Lval, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Gradient State</span><span class="mlq-kpi-val ${isFlat ? 'amber' : 'purple'}">${zeroVar ? 'Zero-Var Tie' : isFlat ? 'Clipped (0)' : 'Active'}</span></div>
      `;

      if (zeroVar) {
        note.className = 'mlq-lab-note warn';
        note.innerHTML = `<strong>Zero-variance group (σ = 0)!</strong> All 4 completions received identical reward (${st.rewards[0]}), so every group-relative advantage <strong>Aᵢ = 0</strong>. This rollout produces zero policy-gradient signal (only an external KL penalty can still update weights).`;
      } else if (isFlat) {
        note.className = 'mlq-lab-note ok';
        note.innerHTML = `At <strong>ρ = ${fmt(st.rho, 2)}</strong> with <strong>A = ${fmt(A, 2)}</strong>, the min-clip hits the flat cap at <strong>${fmt(clipRatio, 2)} · A = ${fmt(Lval, 3)}</strong>, zeroing the gradient so the policy does not overshoot.`;
      } else {
        note.className = 'mlq-lab-note';
        note.innerHTML = `At <strong>ρ = ${fmt(st.rho, 2)}</strong> with <strong>A = ${fmt(A, 2)}</strong>, <strong>ρA = ${fmt(rawVal, 3)}</strong> is ≤ clipped <strong>${fmt(clipVal, 3)}</strong>, so the gradient remains active (notice clipping is asymmetric—it never stops correcting a move in the wrong direction).`;
      }
    }

    cardsWrap.addEventListener('click', e => {
      const btn = e.target.closest('button[data-idx]');
      if (!btn) return;
      const idx = parseInt(btn.dataset.idx, 10);
      st.rewards[idx] = st.rewards[idx] ? 0 : 1;
      render();
    });
    body.querySelector('#pg-tie0').addEventListener('click', () => { st.rewards = [0, 0, 0, 0]; render(); });
    body.querySelector('#pg-tie1').addEventListener('click', () => { st.rewards = [1, 1, 1, 1]; render(); });
    body.querySelector('#pg-one').addEventListener('click', () => { st.rewards = [1, 0, 0, 0]; render(); });
    rhoSlider.addEventListener('input', () => { st.rho = parseFloat(rhoSlider.value); render(); });
    epsSlider.addEventListener('input', () => { st.eps = parseFloat(epsSlider.value); render(); });
    btnPos.addEventListener('click', () => { st.sign = 1; btnPos.classList.add('active'); btnNeg.classList.remove('active'); render(); });
    btnNeg.addEventListener('click', () => { st.sign = -1; btnNeg.classList.add('active'); btnPos.classList.remove('active'); render(); });

    render();
  }

  /* =========================================================================
   * 6. CACHE (KV-Cache Memory & GQA Capacity Lab)
   * ========================================================================= */
  function labCache(host) {
    const body = makeShell(
      host,
      'Interactive Systems Lab',
      'KV-Cache Memory & GQA GPU Capacity Sizer',
      'Size exact KV-cache memory (2 · L · n_kv · d_h · S · B · b) against an 80 GB HBM GPU and compare Grouped-Query Attention against MHA.'
    );

    const ctxSteps = [1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072];
    const qHeadSteps = [8, 16, 32, 64];
    const st = {
      L: 32,
      nq: 32,
      nkv: 8,
      dh: 128,
      Sidx: 3, // 8192
      B: 16,
      prec: 'FP16'
    };
    const precBytes = { FP16: 2, FP8: 1, INT4: 0.5 };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="kv-svg-wrap"></div>
      <div class="mlq-lab-kpis" id="kv-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Layers (L)</span><code id="kv-L-val">32</code></span>
          <input type="range" id="kv-L" min="16" max="80" step="4" value="32" aria-label="Number of layers">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Query heads (n_q)</span><code id="kv-nq-val">32</code></span>
          <input type="range" id="kv-nq" min="0" max="3" step="1" value="2" aria-label="Query heads">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>GQA KV heads (n_kv)</span><code id="kv-nkv-val">8</code></span>
          <input type="range" id="kv-nkv" min="0" max="5" step="1" value="3" aria-label="KV heads">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Context length (S)</span><code id="kv-S-val">8,192</code></span>
          <input type="range" id="kv-S" min="0" max="7" step="1" value="3" aria-label="Context length">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Batch size (B)</span><code id="kv-B-val">16</code></span>
          <input type="range" id="kv-B" min="1" max="64" step="1" value="16" aria-label="Batch size">
        </label>
        <div class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>KV Precision</span><code id="kv-p-val">FP16 (2 B)</code></span>
          <span class="mlq-seg" id="kv-prec-seg" role="group" aria-label="KV cache precision">
            <button type="button" data-p="FP16" class="active">FP16</button>
            <button type="button" data-p="FP8">FP8</button>
            <button type="button" data-p="INT4">INT4</button>
          </span>
        </div>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn" type="button" id="kv-pre-8b">8B GQA (8k)</button>
        <button class="mlq-btn" type="button" id="kv-pre-mha">8B MHA (8k)</button>
        <button class="mlq-btn" type="button" id="kv-pre-long">Long Context (64k)</button>
      </div>
      <div class="mlq-lab-note" id="kv-note"></div>
    `;

    const svgWrap = body.querySelector('#kv-svg-wrap');
    const kpis = body.querySelector('#kv-kpis');
    const note = body.querySelector('#kv-note');
    const sL = body.querySelector('#kv-L');
    const sNq = body.querySelector('#kv-nq');
    const sNkv = body.querySelector('#kv-nkv');
    const sS = body.querySelector('#kv-S');
    const sB = body.querySelector('#kv-B');

    function validNkvOptions(nq) {
      const opts = [];
      for (let v = 1; v <= nq; v *= 2) opts.push(v);
      return opts;
    }

    function syncNkvSlider() {
      const opts = validNkvOptions(st.nq);
      if (st.nkv > st.nq) st.nkv = st.nq;
      let idx = opts.indexOf(st.nkv);
      if (idx < 0) { idx = opts.length - 1; st.nkv = opts[idx]; }
      sNkv.max = String(opts.length - 1);
      sNkv.value = String(idx);
    }

    function render() {
      syncNkvSlider();
      const S = ctxSteps[st.Sidx];
      const b = precBytes[st.prec];
      const d = st.nq * st.dh;
      const bytesPerToken = 2 * st.L * st.nkv * st.dh * b;
      const kvBytes = bytesPerToken * S * st.B;
      const kvGB = kvBytes / (1024 ** 3);
      const mhaBytes = 2 * st.L * st.nq * st.dh * b * S * st.B;
      const mhaGB = mhaBytes / (1024 ** 3);
      const gqaRatio = st.nq / st.nkv;
      const attnType = st.nkv === 1 ? 'MQA' : st.nkv === st.nq ? 'MHA' : 'GQA';

      // Realistic transformer weight size (FP16 weights: attention + SwiGLU FFN + vocab)
      const layerParams = (2 + 2 * (st.nkv / st.nq) + 8) * d * d;
      const totalParams = st.L * layerParams + 128000 * d * 2;
      const weightsGB = (totalParams * 2) / (1024 ** 3);
      const gpuGB = 80;
      const totalGB = weightsGB + kvGB;
      const oom = totalGB > gpuGB;
      const maxBatch = Math.max(0, Math.floor(((gpuGB - weightsGB) * (1024 ** 3)) / (bytesPerToken * S)));

      body.querySelector('#kv-L-val').textContent = String(st.L);
      body.querySelector('#kv-nq-val').textContent = String(st.nq);
      body.querySelector('#kv-nkv-val').textContent = `${st.nkv} (${attnType})`;
      body.querySelector('#kv-S-val').textContent = S.toLocaleString();
      body.querySelector('#kv-B-val').textContent = String(st.B);
      body.querySelector('#kv-p-val').textContent = `${st.prec} (${b} B)`;

      // HBM Bar SVG
      const W = 640, H = 152, pL = 18, pR = 18, barW = W - pL - pR;
      const maxScale = Math.max(gpuGB * 1.12, totalGB * 1.05, Math.min(gpuGB * 2.2, weightsGB + mhaGB * 1.02));
      const xOf = gb => pL + (Math.min(gb, maxScale) / maxScale) * barW;
      const limX = xOf(gpuGB);

      const wPx = xOf(weightsGB) - pL;
      const kvPx = xOf(weightsGB + kvGB) - xOf(weightsGB);
      const mhaPx = xOf(weightsGB + mhaGB) - xOf(weightsGB);

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="GPU 80 GB HBM breakdown comparing weights and KV cache">
        <text x="${pL}" y="20" font-size="11.5" font-weight="800" fill="${C.muted}">ACTIVE (${attnType}, ${st.prec}): Weights ${fmt(weightsGB, 1)} GB + KV ${fmt(kvGB, 1)} GB = ${fmt(totalGB, 1)} / 80 GB</text>
        <rect x="${pL}" y="28" width="${barW}" height="32" rx="8" fill="#eaecf6" stroke="#d5d8ec"/>
        <rect x="${pL}" y="28" width="${Math.max(4, wPx).toFixed(1)}" height="32" rx="8" fill="${C.purple}"/>
        <rect x="${(pL + wPx).toFixed(1)}" y="28" width="${Math.max(2, kvPx).toFixed(1)}" height="32" rx="6" fill="${oom ? C.rose : C.mint}"/>
        ${wPx > 102 ? `<text x="${(pL + wPx / 2).toFixed(1)}" y="48" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">Weights ${fmt(weightsGB, 1)} GB</text>` : ''}
        ${kvPx > 78 ? `<text x="${(pL + wPx + kvPx / 2).toFixed(1)}" y="48" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">KV ${fmt(kvGB, 1)} GB</text>` : ''}

        <text x="${pL}" y="84" font-size="11.5" font-weight="800" fill="${C.muted}">MHA BASELINE (n_kv = ${st.nq}): KV ${fmt(mhaGB, 1)} GB (${fmt(gqaRatio, 1)}× larger)</text>
        <rect x="${pL}" y="92" width="${barW}" height="24" rx="7" fill="#eaecf6" stroke="#d5d8ec"/>
        <rect x="${pL}" y="92" width="${Math.max(4, wPx).toFixed(1)}" height="24" rx="7" fill="${C.purple}" opacity="0.55"/>
        <rect x="${(pL + wPx).toFixed(1)}" y="92" width="${Math.max(2, mhaPx).toFixed(1)}" height="24" rx="5" fill="${C.amber}" opacity="0.78"/>
        ${mhaPx > 88 ? `<text x="${(pL + wPx + mhaPx / 2).toFixed(1)}" y="108" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fff">MHA KV ${fmt(mhaGB, 1)} GB</text>` : ''}

        <line x1="${limX.toFixed(1)}" y1="22" x2="${limX.toFixed(1)}" y2="128" stroke="${C.ink}" stroke-width="2.2" stroke-dasharray="5 3"/>
        <rect x="${Math.min(W - 86, Math.max(pL, limX - 38)).toFixed(1)}" y="130" width="76" height="18" rx="5" fill="${oom ? C.roseSoft : C.ink}"/>
        <text x="${Math.min(W - 48, Math.max(pL + 38, limX)).toFixed(1)}" y="142.5" text-anchor="middle" font-size="10.5" font-weight="800" fill="${oom ? C.roseDark : '#fff'}">80 GB GPU</text>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">KV Bytes / Token</span><span class="mlq-kpi-val purple">${(bytesPerToken / 1024).toFixed(0)} KB</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Total KV Cache</span><span class="mlq-kpi-val ${oom ? 'rose' : 'mint'}">${fmt(kvGB, 2)} GB</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">GQA Savings</span><span class="mlq-kpi-val amber">${fmt(gqaRatio, 1)}×</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Max Batch @ 80GB</span><span class="mlq-kpi-val">${maxBatch} seqs</span></div>
      `;

      note.className = 'mlq-lab-note ' + (oom ? 'danger' : 'ok');
      note.innerHTML = oom
        ? `<strong>OOM! ${fmt(totalGB, 1)} GB exceeds 80 GB HBM</strong> (${fmt(weightsGB, 1)} GB weights + ${fmt(kvGB, 1)} GB KV cache). Lower <em>n_kv</em> (GQA), quantize KV to FP8/INT4, or cap batch size ≤ <strong>${maxBatch}</strong>.`
        : `<strong>Fits in 80 GB HBM</strong> (${fmt(totalGB, 1)} / 80 GB used, ${fmt(gpuGB - totalGB, 1)} GB headroom). Exact formula: <code>2 × ${st.L} × ${st.nkv} × ${st.dh} × ${b} B = ${bytesPerToken.toLocaleString()} B/token</code>.`;
    }

    sL.addEventListener('input', () => { st.L = parseInt(sL.value, 10); render(); });
    sNq.addEventListener('input', () => { st.nq = qHeadSteps[parseInt(sNq.value, 10)]; render(); });
    sNkv.addEventListener('input', () => {
      const opts = validNkvOptions(st.nq);
      st.nkv = opts[clamp(parseInt(sNkv.value, 10), 0, opts.length - 1)];
      render();
    });
    sS.addEventListener('input', () => { st.Sidx = parseInt(sS.value, 10); render(); });
    sB.addEventListener('input', () => { st.B = parseInt(sB.value, 10); render(); });
    body.querySelector('#kv-prec-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-p]');
      if (!btn) return;
      st.prec = btn.dataset.p;
      body.querySelectorAll('#kv-prec-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    body.querySelector('#kv-pre-8b').addEventListener('click', () => {
      st.L = 32; st.nq = 32; st.nkv = 8; st.Sidx = 3; st.B = 16; st.prec = 'FP16';
      sL.value = '32'; sNq.value = '2'; sS.value = '3'; sB.value = '16';
      body.querySelectorAll('#kv-prec-seg button').forEach(b => b.classList.toggle('active', b.dataset.p === 'FP16'));
      render();
    });
    body.querySelector('#kv-pre-mha').addEventListener('click', () => {
      st.L = 32; st.nq = 32; st.nkv = 32; st.Sidx = 3; st.B = 16; st.prec = 'FP16';
      sL.value = '32'; sNq.value = '2'; sS.value = '3'; sB.value = '16';
      body.querySelectorAll('#kv-prec-seg button').forEach(b => b.classList.toggle('active', b.dataset.p === 'FP16'));
      render();
    });
    body.querySelector('#kv-pre-long').addEventListener('click', () => {
      st.L = 32; st.nq = 32; st.nkv = 8; st.Sidx = 6; st.B = 8; st.prec = 'FP8';
      sL.value = '32'; sNq.value = '2'; sS.value = '6'; sB.value = '8';
      body.querySelectorAll('#kv-prec-seg button').forEach(b => b.classList.toggle('active', b.dataset.p === 'FP8'));
      render();
    });

    render();
  }

  /* =========================================================================
   * 7. KL (Forward vs Reverse KL Divergence Lab)
   * ========================================================================= */
  function labKl(host) {
    const body = makeShell(
      host,
      'Interactive Distribution Lab',
      'Forward vs Reverse KL Divergence (Mode-Covering vs Mode-Seeking)',
      'Fit a unimodal Gaussian Q(x) = N(μ, σ²) to a bimodal target P(x). Watch how D_KL(P‖Q) forces mass over both modes while D_KL(Q‖P) locks onto one mode.'
    );

    const st = { mu: 0.0, sigma: 2.32 };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="kl-svg-wrap"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Target bimodal P(x)</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Approximation Q(x) = N(μ, σ²)</span>
      </div>
      <div class="mlq-lab-kpis" id="kl-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Q Mean (μ)</span><code id="kl-mu-val">0.00</code></span>
          <input type="range" id="kl-mu" min="-3.50" max="3.50" step="0.05" value="0.00" aria-label="Gaussian mean mu">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Q Std Dev (σ)</span><code id="kl-sig-val">2.32</code></span>
          <input type="range" id="kl-sig" min="0.35" max="3.50" step="0.05" value="2.32" aria-label="Gaussian standard deviation sigma">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="kl-fwd">Fit Forward KL (Mode-Covering)</button>
        <button class="mlq-btn mint" type="button" id="kl-rev">Fit Reverse KL (Mode-Seeking)</button>
        <button class="mlq-btn" type="button" id="kl-left">Lock Left Mode</button>
      </div>
      <div class="mlq-lab-note" id="kl-note"></div>
    `;

    const svgWrap = body.querySelector('#kl-svg-wrap');
    const kpis = body.querySelector('#kl-kpis');
    const muSlider = body.querySelector('#kl-mu');
    const sigSlider = body.querySelector('#kl-sig');
    const muVal = body.querySelector('#kl-mu-val');
    const sigVal = body.querySelector('#kl-sig-val');
    const note = body.querySelector('#kl-note');

    const targetP = x => 0.5 * normalPdf(x, -2.2, 0.75) + 0.5 * normalPdf(x, 2.2, 0.75);

    function computeKLs(mu, sigma) {
      const N = 400, xMin = -8, xMax = 8, dx = (xMax - xMin) / N;
      let fwd = 0, rev = 0;
      for (let i = 0; i < N; i++) {
        const x = xMin + (i + 0.5) * dx;
        const p = Math.max(1e-300, targetP(x));
        const q = Math.max(1e-300, normalPdf(x, mu, sigma));
        if (p > 1e-18) fwd += p * Math.log(p / q) * dx;
        if (q > 1e-18) rev += q * Math.log(q / p) * dx;
      }
      return { fwd: Math.max(0, fwd), rev: Math.max(0, rev) };
    }

    function render() {
      muVal.textContent = fmt(st.mu, 2);
      sigVal.textContent = fmt(st.sigma, 2);
      const { fwd, rev } = computeKLs(st.mu, st.sigma);

      const W = 640, H = 240, pL = 42, pR = 18, pT = 20, pB = 32;
      const xMin = -5.5, xMax = 5.5;
      const yMax = Math.max(0.42, normalPdf(0, 0, st.sigma) * 1.08);
      const xOf = x => pL + ((x - xMin) / (xMax - xMin)) * (W - pL - pR);
      const yOf = y => pT + (1 - y / yMax) * (H - pT - pB);

      const pPts = [], qPts = [];
      for (let i = 0; i <= 160; i++) {
        const x = xMin + (i / 160) * (xMax - xMin);
        pPts.push(`${xOf(x).toFixed(1)},${yOf(targetP(x)).toFixed(1)}`);
        qPts.push(`${xOf(x).toFixed(1)},${yOf(normalPdf(x, st.mu, st.sigma)).toFixed(1)}`);
      }
      const pArea = `${xOf(xMin).toFixed(1)},${yOf(0).toFixed(1)} ${pPts.join(' ')} ${xOf(xMax).toFixed(1)},${yOf(0).toFixed(1)}`;
      const qArea = `${xOf(xMin).toFixed(1)},${yOf(0).toFixed(1)} ${qPts.join(' ')} ${xOf(xMax).toFixed(1)},${yOf(0).toFixed(1)}`;

      let ticks = '';
      for (let t = -5; t <= 5; t++) {
        const px = xOf(t);
        ticks += `<line x1="${px.toFixed(1)}" y1="${pT}" x2="${px.toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="#eaecf6"/>`;
        ticks += `<text x="${px.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${t}</text>`;
      }

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Bimodal target P(x) and adjustable Gaussian Q(x)">
        ${ticks}
        <line x1="${pL}" y1="${yOf(0).toFixed(1)}" x2="${W - pR}" y2="${yOf(0).toFixed(1)}" stroke="#bfc4dc" stroke-width="1.5"/>
        <polygon points="${pArea}" fill="${C.purple}" opacity="0.20"/>
        <polygon points="${qArea}" fill="${C.mint}" opacity="0.24"/>
        <polyline points="${pPts.join(' ')}" fill="none" stroke="${C.purple}" stroke-width="2.6"/>
        <polyline points="${qPts.join(' ')}" fill="none" stroke="${C.mint}" stroke-width="2.8"/>
        <line x1="${xOf(st.mu).toFixed(1)}" y1="${pT}" x2="${xOf(st.mu).toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="${C.mintDark}" stroke-width="1.6" stroke-dasharray="4 3"/>
        <text x="${xOf(st.mu).toFixed(1)}" y="${pT - 5}" text-anchor="middle" font-size="11" font-weight="800" fill="${C.mintDark}">μ = ${fmt(st.mu, 2)}</text>
      </svg>`;

      const regime = Math.abs(st.mu) < 0.6 && st.sigma > 1.7
        ? 'Mode-Covering'
        : Math.abs(Math.abs(st.mu) - 2.2) < 0.7 && st.sigma < 1.15
          ? 'Mode-Seeking'
          : 'Intermediate';

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Forward D_KL(P‖Q)</span><span class="mlq-kpi-val purple">${fmt(fwd, 3)} nats</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Reverse D_KL(Q‖P)</span><span class="mlq-kpi-val rose">${fmt(rev, 3)} nats</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Behavior</span><span class="mlq-kpi-val mint">${regime}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Q(0) Valley Mass</span><span class="mlq-kpi-val amber">${fmt(normalPdf(0, st.mu, st.sigma), 3)}</span></div>
      `;

      note.innerHTML = regime === 'Mode-Covering'
        ? `<strong>Forward KL (Zero-Avoiding):</strong> Minimizing E_P[log(P/Q)] forces Q to cover both modes (μ = 0, σ ≈ 2.32), placing high density in the low-probability valley x = 0.`
        : regime === 'Mode-Seeking'
          ? `<strong>Reverse KL (Zero-Forcing):</strong> Minimizing E_Q[log(Q/P)] locks onto one mode (D_KL(Q‖P) ≈ ln 2 ≈ 0.693 nats) while D_KL(P‖Q) explodes (${fmt(fwd, 1)} nats) because Q ignores the other mode.`
          : `Drag μ and σ or click the 1-click presets to compare the exact Forward KL (moment-matching) vs Reverse KL (single-mode) optima.`;
    }

    muSlider.addEventListener('input', () => { st.mu = parseFloat(muSlider.value); render(); });
    sigSlider.addEventListener('input', () => { st.sigma = parseFloat(sigSlider.value); render(); });
    body.querySelector('#kl-fwd').addEventListener('click', () => {
      st.mu = 0.0; st.sigma = 2.32;
      muSlider.value = '0.00'; sigSlider.value = '2.32';
      render();
    });
    body.querySelector('#kl-rev').addEventListener('click', () => {
      st.mu = 2.20; st.sigma = 0.75;
      muSlider.value = '2.20'; sigSlider.value = '0.75';
      render();
    });
    body.querySelector('#kl-left').addEventListener('click', () => {
      st.mu = -2.20; st.sigma = 0.75;
      muSlider.value = '-2.20'; sigSlider.value = '0.75';
      render();
    });

    render();
  }

  /* =========================================================================
   * 8. THRESHOLD (Review Budget & Threshold Trade-off Lab)
   * ========================================================================= */
  function labThreshold(host) {
    const body = makeShell(
      host,
      'Interactive Decision Lab',
      'Review Budget & Decision Threshold Trade-off',
      'Slide or drag threshold τ across 10,000 daily shipments (50 actual errors, 100 max reviews). Watch TP/FP/FN/TN, Precision/Recall/F1, and review queue capacity.'
    );

    const N_POS = 50, N_NEG = 9950, BUDGET = 100;
    const MU0 = 0.24, SIG0 = 0.14;
    const MU1 = 0.64, SIG1 = 0.16;
    const st = { tau: 0.585 };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="th-svg-wrap"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.blue}"></i>Clean shipments (9,950)</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>True errors (50) · FP right of τ</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Caught errors (TP)</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Missed errors (FN)</span>
      </div>
      <div class="mlq-lab-kpis" id="th-kpis"></div>
      <div class="mlq-meter-list" id="th-meters"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Decision Threshold (τ)</span><code id="th-tau-val">0.59</code></span>
          <input type="range" id="th-tau" min="0.15" max="0.90" step="0.005" value="0.585" aria-label="Decision threshold tau">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="th-fit">Fit 100-Review Budget</button>
        <button class="mlq-btn" type="button" id="th-f1">Maximize F1</button>
        <button class="mlq-btn" type="button" id="th-hi">High Precision (τ = 0.70)</button>
      </div>
      <div class="mlq-lab-note" id="th-note"></div>
    `;

    const svgWrap = body.querySelector('#th-svg-wrap');
    const kpis = body.querySelector('#th-kpis');
    const meters = body.querySelector('#th-meters');
    const tauSlider = body.querySelector('#th-tau');
    const tauVal = body.querySelector('#th-tau-val');
    const note = body.querySelector('#th-note');

    function statsAt(tau) {
      const tp = Math.round(N_POS * (1 - normalCdf(tau, MU1, SIG1)));
      const fn = N_POS - tp;
      const fp = Math.round(N_NEG * (1 - normalCdf(tau, MU0, SIG0)));
      const tn = N_NEG - fp;
      const flagged = tp + fp;
      const prec = flagged > 0 ? tp / flagged : 0;
      const rec = tp / N_POS;
      const f1 = (prec + rec) > 0 ? (2 * prec * rec) / (prec + rec) : 0;
      const savings = 20 * tp - 2 * flagged;
      return { tp, fp, fn, tn, flagged, prec, rec, f1, savings };
    }

    const W = 640, H = 216, pL = 36, pR = 18, pT = 26, pB = 30;
    const xOf = s => pL + clamp(s, 0, 1) * (W - pL - pR);
    const sOfX = px => clamp((px - pL) / (W - pL - pR), 0.15, 0.90);

    function render() {
      tauVal.textContent = fmt(st.tau, 3);
      const m = statsAt(st.tau);
      const yMax = 3.1;
      const yOf = d => pT + (1 - d / yMax) * (H - pT - pB);

      const negPts = [], posPts = [], tpPoly = [], fnPoly = [], fpPoly = [];
      for (let i = 0; i <= 160; i++) {
        const s = i / 160;
        const d0 = normalPdf(s, MU0, SIG0);
        const d1 = normalPdf(s, MU1, SIG1);
        const px = xOf(s);
        negPts.push(`${px.toFixed(1)},${yOf(d0).toFixed(1)}`);
        posPts.push(`${px.toFixed(1)},${yOf(d1).toFixed(1)}`);
        if (s >= st.tau) {
          tpPoly.push(`${px.toFixed(1)},${yOf(d1).toFixed(1)}`);
          fpPoly.push(`${px.toFixed(1)},${yOf(d0).toFixed(1)}`);
        } else {
          fnPoly.push(`${px.toFixed(1)},${yOf(d1).toFixed(1)}`);
        }
      }
      const tx = xOf(st.tau);
      const baseY = yOf(0);
      const tpArea = `${tx.toFixed(1)},${baseY.toFixed(1)} ${tx.toFixed(1)},${yOf(normalPdf(st.tau, MU1, SIG1)).toFixed(1)} ${tpPoly.join(' ')} ${xOf(1).toFixed(1)},${baseY.toFixed(1)}`;
      const fnArea = `${xOf(0).toFixed(1)},${baseY.toFixed(1)} ${fnPoly.join(' ')} ${tx.toFixed(1)},${yOf(normalPdf(st.tau, MU1, SIG1)).toFixed(1)} ${tx.toFixed(1)},${baseY.toFixed(1)}`;
      const fpArea = `${tx.toFixed(1)},${baseY.toFixed(1)} ${tx.toFixed(1)},${yOf(normalPdf(st.tau, MU0, SIG0)).toFixed(1)} ${fpPoly.join(' ')} ${xOf(1).toFixed(1)},${baseY.toFixed(1)}`;

      let ticks = '';
      for (let i = 0; i <= 10; i += 2) {
        const v = i / 10;
        ticks += `<text x="${xOf(v).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10.5" fill="${C.muted}">${v.toFixed(1)}</text>`;
      }

      svgWrap.innerHTML = `<svg id="th-svg" viewBox="0 0 ${W} ${H}" style="cursor:ew-resize;touch-action:none" role="img" aria-label="Overlapping positive and negative score densities with draggable threshold tau">
        ${ticks}
        <line x1="${pL}" y1="${baseY.toFixed(1)}" x2="${W - pR}" y2="${baseY.toFixed(1)}" stroke="#bfc4dc" stroke-width="1.5"/>
        <polygon points="${fnArea}" fill="${C.amber}" opacity="0.20"/>
        <polygon points="${tpArea}" fill="${C.mint}" opacity="0.28"/>
        <polygon points="${fpArea}" fill="${C.rose}" opacity="0.24"/>
        <polyline points="${negPts.join(' ')}" fill="none" stroke="${C.blue}" stroke-width="2.4"/>
        <polyline points="${posPts.join(' ')}" fill="none" stroke="${C.rose}" stroke-width="2.6"/>
        <line x1="${tx.toFixed(1)}" y1="${pT - 4}" x2="${tx.toFixed(1)}" y2="${baseY.toFixed(1)}" stroke="${C.purple}" stroke-width="2.6"/>
        <rect x="${clamp(tx - 38, pL, W - pR - 76).toFixed(1)}" y="3" width="76" height="20" rx="8" fill="${C.purple}"/>
        <text x="${clamp(tx, pL + 38, W - pR - 38).toFixed(1)}" y="16.5" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">τ = ${fmt(st.tau, 2)} ⇄</text>
      </svg>`;

      const overBudget = m.flagged > BUDGET;
      const utilPct = Math.min(100, (m.flagged / BUDGET) * 100);

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">TP / FN (50 err)</span><span class="mlq-kpi-val mint">${m.tp} / ${m.fn}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">FP / TN (9,950 ok)</span><span class="mlq-kpi-val rose">${m.fp} / ${m.tn.toLocaleString()}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Reviews Flagged</span><span class="mlq-kpi-val ${overBudget ? 'rose' : 'purple'}">${m.flagged} / ${BUDGET}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Net Savings</span><span class="mlq-kpi-val ${m.savings >= 0 ? 'mint' : 'rose'}">${m.savings >= 0 ? '+' : ''}${m.savings}</span></div>
      `;

      meters.innerHTML = `
        <div class="mlq-meter"><div class="mlq-meter-top"><span>Precision</span><span>${(m.prec * 100).toFixed(1)}%</span></div><div class="mlq-meter-bar"><i style="width:${(m.prec * 100).toFixed(1)}%;background:${C.purple}"></i></div></div>
        <div class="mlq-meter"><div class="mlq-meter-top"><span>Recall</span><span>${(m.rec * 100).toFixed(1)}%</span></div><div class="mlq-meter-bar"><i style="width:${(m.rec * 100).toFixed(1)}%;background:${C.mint}"></i></div></div>
        <div class="mlq-meter"><div class="mlq-meter-top"><span>F1 Score</span><span>${(m.f1 * 100).toFixed(1)}%</span></div><div class="mlq-meter-bar"><i style="width:${(m.f1 * 100).toFixed(1)}%;background:${C.blue}"></i></div></div>
        <div class="mlq-meter"><div class="mlq-meter-top"><span>Queue Budget (${overBudget ? 'OVER!' : 'OK'})</span><span>${m.flagged}/${BUDGET}</span></div><div class="mlq-meter-bar"><i style="width:${utilPct.toFixed(1)}%;background:${overBudget ? C.rose : C.amber}"></i></div></div>
      `;

      note.className = 'mlq-lab-note ' + (overBudget ? 'danger' : 'ok');
      note.innerHTML = overBudget
        ? `<strong>Review queue overloaded!</strong> ${m.flagged} shipments exceed the 100-review daily limit by ${m.flagged - BUDGET}. Raise τ to stay within human capacity.`
        : `<strong>Within budget (${m.flagged}/100 reviews):</strong> Catches ${m.tp}/50 errors (${(m.rec * 100).toFixed(0)}% recall) at ${(m.prec * 100).toFixed(1)}% precision. Net daily value (20×TP − 2×Reviews) = <strong>${m.savings >= 0 ? '+' : ''}${m.savings} units</strong>.`;
    }

    // Smooth pointer drag attached once to stable container
    let draggingTau = false;
    const updateTauFromClientX = clientX => {
      const svgEl = svgWrap.firstElementChild;
      if (!svgEl) return;
      const rect = svgEl.getBoundingClientRect();
      if (!rect.width) return;
      const svgX = ((clientX - rect.left) / rect.width) * W;
      st.tau = Math.round(sOfX(svgX) * 200) / 200;
      tauSlider.value = String(st.tau);
      render();
    };
    svgWrap.addEventListener('pointerdown', e => {
      draggingTau = true;
      if (svgWrap.setPointerCapture) { try { svgWrap.setPointerCapture(e.pointerId); } catch (_) {} }
      updateTauFromClientX(e.clientX);
    });
    svgWrap.addEventListener('pointermove', e => { if (draggingTau) updateTauFromClientX(e.clientX); });
    const stopTauDrag = () => { draggingTau = false; };
    svgWrap.addEventListener('pointerup', stopTauDrag);
    svgWrap.addEventListener('pointercancel', stopTauDrag);

    tauSlider.addEventListener('input', () => { st.tau = parseFloat(tauSlider.value); render(); });
    body.querySelector('#th-fit').addEventListener('click', () => {
      let bestTau = 0.585, bestDiff = Infinity;
      for (let t = 0.2; t <= 0.9; t += 0.005) {
        const f = statsAt(t).flagged;
        if (f <= BUDGET && (BUDGET - f) < bestDiff) { bestDiff = BUDGET - f; bestTau = t; }
      }
      st.tau = Math.round(bestTau * 200) / 200;
      tauSlider.value = String(st.tau);
      render();
    });
    body.querySelector('#th-f1').addEventListener('click', () => {
      let bestTau = 0.58, bestF1 = -1;
      for (let t = 0.2; t <= 0.9; t += 0.005) {
        const f1 = statsAt(t).f1;
        if (f1 > bestF1) { bestF1 = f1; bestTau = t; }
      }
      st.tau = Math.round(bestTau * 200) / 200;
      tauSlider.value = String(st.tau);
      render();
    });
    body.querySelector('#th-hi').addEventListener('click', () => {
      st.tau = 0.70;
      tauSlider.value = '0.70';
      render();
    });

    render();
  }

  /* =========================================================================
   * 9. PACKING (Sequence Packing & Block-Diagonal Mask Lab)
   * ========================================================================= */
  function labPacking(host) {
    const body = makeShell(
      host,
      'Interactive Attention Lab',
      'Sequence Packing & Block-Diagonal Causal Mask',
      'Compare Naive Padding against First-Fit Decreasing (FFD) packing, then inspect the block-diagonal causal mask preventing cross-document leakage.'
    );

    const st = {
      L: 10,
      lengths: [6, 6, 4, 4, 3, 2, 5],
      selectedRow: 0,
      inspect: null
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" style="display:flex;flex-direction:column;gap:12px">
          <div>
            <div style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">Naive Padding (1 doc / row)</div>
            <div class="mlq-pack-rows" id="pk-naive"></div>
          </div>
          <div>
            <div style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">First-Fit Decreasing Packed (click row to inspect mask)</div>
            <div class="mlq-pack-rows" id="pk-packed"></div>
          </div>
        </div>
        <div class="mlq-lab-stage" style="display:flex;flex-direction:column;justify-content:space-between;gap:8px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <span style="font-size:12px;font-weight:800;color:${C.muted};text-transform:uppercase;letter-spacing:.06em" id="pk-mask-title">Block-Diagonal Mask · Row 1</span>
            <span class="mlq-seg" id="pk-row-tabs"></span>
          </div>
          <div id="pk-mask-svg"></div>
          <div style="font-size:12.5px;color:${C.ink};font-weight:600;min-height:20px" id="pk-cell-info">Click any cell in the grid to inspect causal & segment visibility.</div>
        </div>
      </div>
      <div class="mlq-lab-kpis" id="pk-kpis"></div>
      <div class="mlq-lab-actions" style="justify-content:space-between">
        <button class="mlq-btn primary" type="button" id="pk-gen">Generate new lengths</button>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <span style="font-size:13px;font-weight:700;color:${C.muted}">Context L:</span>
          <span class="mlq-seg" id="pk-L-seg" role="group" aria-label="Context length L">
            <button type="button" data-l="8">8</button>
            <button type="button" data-l="10" class="active">10</button>
            <button type="button" data-l="12">12</button>
            <button type="button" data-l="16">16</button>
          </span>
        </div>
      </div>
      <div class="mlq-lab-note" id="pk-note"></div>
    `;

    const naiveWrap = body.querySelector('#pk-naive');
    const packedWrap = body.querySelector('#pk-packed');
    const rowTabs = body.querySelector('#pk-row-tabs');
    const maskTitle = body.querySelector('#pk-mask-title');
    const maskSvg = body.querySelector('#pk-mask-svg');
    const cellInfo = body.querySelector('#pk-cell-info');
    const kpis = body.querySelector('#pk-kpis');
    const note = body.querySelector('#pk-note');

    function packFFD(lengths, cap) {
      const order = lengths.map((len, id) => ({ id, len })).sort((a, b) => (b.len - a.len) || (a.id - b.id));
      const rows = [];
      const free = [];
      order.forEach(doc => {
        let placed = false;
        for (let r = 0; r < rows.length; r++) {
          if (free[r] >= doc.len) {
            rows[r].push(doc);
            free[r] -= doc.len;
            placed = true;
            break;
          }
        }
        if (!placed) {
          rows.push([doc]);
          free.push(cap - doc.len);
        }
      });
      return rows;
    }

    function render() {
      const L = st.L;
      const clampedLens = st.lengths.map(v => clamp(v, 1, L));
      const rows = packFFD(clampedLens, L);
      if (st.selectedRow >= rows.length) st.selectedRow = 0;

      const totalTokens = clampedLens.reduce((a, b) => a + b, 0);
      const naiveSlots = clampedLens.length * L;
      const packedSlots = rows.length * L;
      const naiveWaste = (naiveSlots - totalTokens) / naiveSlots * 100;
      const packedWaste = (packedSlots - totalTokens) / packedSlots * 100;
      const validTargets = clampedLens.reduce((a, len) => a + Math.max(0, len - 1), 0);

      // Naive rows (compact)
      naiveWrap.innerHTML = clampedLens.map((len, i) => {
        const col = DOC_COLORS[i % DOC_COLORS.length];
        const pad = L - len;
        return `<div class="mlq-pack-row">
          <span style="width:26px">D${i + 1}</span>
          <div class="mlq-pack-strip">
            <div class="mlq-pack-seg" style="width:${(len / L * 100).toFixed(2)}%;background:${col}">${len}</div>
            ${pad > 0 ? `<div class="mlq-pack-pad" style="width:${(pad / L * 100).toFixed(2)}%">pad ${pad}</div>` : ''}
          </div>
        </div>`;
      }).join('');

      // Packed rows
      packedWrap.innerHTML = rows.map((row, rIdx) => {
        const used = row.reduce((a, d) => a + d.len, 0);
        const pad = L - used;
        const segs = row.map(d => {
          const col = DOC_COLORS[d.id % DOC_COLORS.length];
          return `<div class="mlq-pack-seg" style="width:${(d.len / L * 100).toFixed(2)}%;background:${col}">D${d.id + 1}(${d.len})</div>`;
        }).join('');
        const activeStyle = rIdx === st.selectedRow ? `outline:2.5px solid ${C.purple};outline-offset:1px;` : '';
        return `<div class="mlq-pack-row" style="cursor:pointer" data-row="${rIdx}">
          <span style="width:26px;color:${rIdx === st.selectedRow ? C.purple : C.muted}">R${rIdx + 1}</span>
          <div class="mlq-pack-strip" style="${activeStyle}">
            ${segs}
            ${pad > 0 ? `<div class="mlq-pack-pad" style="width:${(pad / L * 100).toFixed(2)}%">pad</div>` : ''}
          </div>
        </div>`;
      }).join('');

      rowTabs.innerHTML = rows.map((_, i) =>
        `<button type="button" data-rtab="${i}" class="${i === st.selectedRow ? 'active' : ''}">R${i + 1}</button>`
      ).join('');

      // Build token slot metadata for selected row
      const selRow = rows[st.selectedRow];
      const slots = [];
      selRow.forEach(doc => {
        for (let pos = 0; pos < doc.len; pos++) {
          slots.push({ docId: doc.id, pos, pad: false, color: DOC_COLORS[doc.id % DOC_COLORS.length] });
        }
      });
      while (slots.length < L) slots.push({ docId: -1, pos: -1, pad: true, color: '#dfe2f0' });

      maskTitle.textContent = `Block-Diagonal Mask · Row ${st.selectedRow + 1} (${selRow.map(d => 'D' + (d.id + 1)).join(' + ')})`;

      // Draw L x L attention mask SVG
      const S = 276, padT = 30, padL = 30, padB = 10, padR = 10;
      const cell = (S - padL - padR) / L;
      let cells = '';
      for (let i = 0; i < L; i++) {
        const qi = slots[i];
        const cy = padT + i * cell + cell * 0.65;
        cells += `<text x="${padL - 5}" y="${cy.toFixed(1)}" text-anchor="end" font-size="${L > 12 ? 8.5 : 10}" font-weight="700" fill="${qi.pad ? '#9aa0ba' : qi.color}">${qi.pad ? '·' : qi.pos}</text>`;
        const cx = padL + i * cell + cell * 0.5;
        cells += `<text x="${cx.toFixed(1)}" y="${padT - 8}" text-anchor="middle" font-size="${L > 12 ? 8.5 : 10}" font-weight="700" fill="${qi.pad ? '#9aa0ba' : qi.color}">${qi.pad ? '·' : qi.pos}</text>`;
        for (let j = 0; j < L; j++) {
          const kj = slots[j];
          const x = padL + j * cell;
          const y = padT + i * cell;
          let fill = '#f1f3fa', mark = '';
          if (qi.pad || kj.pad) {
            fill = '#eceef7';
          } else if (j > i) {
            fill = '#f3f4fb';
          } else if (qi.docId === kj.docId) {
            fill = qi.color;
          } else {
            // Cross-document causal pair — MUST BE BLOCKED!
            fill = '#ffe2ec';
            mark = `<text x="${(x + cell / 2).toFixed(1)}" y="${(y + cell * 0.7).toFixed(1)}" text-anchor="middle" font-size="${L > 12 ? 8 : 10}" font-weight="800" fill="${C.roseDark}">×</text>`;
          }
          const isSel = st.inspect && st.inspect[0] === i && st.inspect[1] === j;
          cells += `<rect x="${(x + 0.8).toFixed(1)}" y="${(y + 0.8).toFixed(1)}" width="${(cell - 1.6).toFixed(1)}" height="${(cell - 1.6).toFixed(1)}" rx="3" fill="${fill}" stroke="${isSel ? C.ink : '#fff'}" stroke-width="${isSel ? 2 : 0.8}" data-q="${i}" data-k="${j}" style="cursor:pointer"/>${mark}`;
        }
      }

      maskSvg.innerHTML = `<svg viewBox="0 0 ${S} ${S}" role="img" aria-label="Block-diagonal causal attention mask for packed sequence row">
        <text x="${padL + (S - padL - padR) / 2}" y="11" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.muted}">KEYS (reset pos IDs)</text>
        ${cells}
      </svg>`;

      if (st.inspect) {
        const [qi, kj] = st.inspect;
        const qs = slots[qi], ks = slots[kj];
        if (qs && ks) {
          if (qs.pad || ks.pad) {
            cellInfo.textContent = `Slot (${qi}, ${kj}): Padding token — masked out of attention and loss.`;
          } else if (kj > qi) {
            cellInfo.textContent = `Query ${qi} (D${qs.docId + 1}, pos ${qs.pos}) → Key ${kj}: Future token — causal mask (−∞).`;
          } else if (qs.docId === ks.docId) {
            cellInfo.innerHTML = `<span style="color:${C.mintDark}">ALLOWED:</span> Query ${qi} (D${qs.docId + 1}, pos ${qs.pos}) attends to Key ${kj} (same doc, pos ${ks.pos}).`;
          } else {
            cellInfo.innerHTML = `<span style="color:${C.roseDark}">BLOCKED (−∞):</span> Query ${qi} (D${qs.docId + 1}) cannot see earlier Key ${kj} (D${ks.docId + 1}) — zero cross-doc leakage!`;
          }
        }
      }

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Naive Padding</span><span class="mlq-kpi-val rose">${naiveWaste.toFixed(1)}% waste</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Packed Padding</span><span class="mlq-kpi-val mint">${packedWaste.toFixed(1)}% waste</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Batch Rows</span><span class="mlq-kpi-val purple">${clampedLens.length} → ${rows.length} (${(clampedLens.length / rows.length).toFixed(2)}×)</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Valid Targets</span><span class="mlq-kpi-val">${validTargets} tokens</span></div>
      `;

      note.innerHTML = `Packing shrinks <strong>${clampedLens.length} rows → ${rows.length} rows</strong> while the block-diagonal mask (<span style="color:${C.roseDark};font-weight:700">× cells</span>) guarantees <strong>zero cross-document attention</strong> and resets local position IDs at every boundary. Valid next-token targets = ${totalTokens} − ${clampedLens.length} = <strong>${validTargets}</strong> (no cross-join predictions).`;
    }

    packedWrap.addEventListener('click', e => {
      const rowEl = e.target.closest('[data-row]');
      if (!rowEl) return;
      st.selectedRow = parseInt(rowEl.dataset.row, 10);
      st.inspect = null;
      render();
    });
    rowTabs.addEventListener('click', e => {
      const btn = e.target.closest('button[data-rtab]');
      if (!btn) return;
      st.selectedRow = parseInt(btn.dataset.rtab, 10);
      st.inspect = null;
      render();
    });
    maskSvg.addEventListener('click', e => {
      const cell = e.target.closest('rect[data-q]');
      if (!cell) return;
      st.inspect = [parseInt(cell.dataset.q, 10), parseInt(cell.dataset.k, 10)];
      render();
    });
    body.querySelector('#pk-gen').addEventListener('click', () => {
      const n = 6 + Math.floor(Math.random() * 3);
      st.lengths = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * Math.max(2, st.L - 1)));
      st.selectedRow = 0;
      st.inspect = null;
      render();
    });
    body.querySelector('#pk-L-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-l]');
      if (!btn) return;
      st.L = parseInt(btn.dataset.l, 10);
      body.querySelectorAll('#pk-L-seg button').forEach(b => b.classList.toggle('active', b === btn));
      st.selectedRow = 0;
      st.inspect = null;
      render();
    });

    render();
  }

  /* =========================================================================
   * 10. FLASH-ATTN (FlashAttention SRAM Tiling Visualizer)
   * ========================================================================= */
  function labFlashAttn(host) {
    const body = makeShell(
      host,
      'Interactive Hardware Lab',
      'FlashAttention SRAM Tiling & Online Softmax',
      'Scrub through tiled Q_i, K_j, V_j streaming from slow HBM into fast on-chip SRAM. Watch running (m_i, ℓ_i) online softmax eliminate O(N²) HBM writes.'
    );

    const TILES = 4;
    // Deterministic local tile score maxima and exp-sums for realistic online softmax rescaling
    const tileMax = [
      [1.2, 2.4, 1.9, 3.1],
      [2.1, 1.5, 2.8, 2.2],
      [0.9, 1.7, 2.5, 2.5],
      [1.8, 3.0, 2.1, 1.4]
    ];
    const tileSum = [
      [2.4, 3.1, 2.8, 2.2],
      [2.7, 2.0, 3.4, 2.5],
      [1.9, 2.6, 3.0, 2.9],
      [2.5, 3.2, 2.3, 2.1]
    ];

    const st = {
      step: 0, // 0..15 (outer i = floor(step/4), inner j = step%4)
      N: 4096,
      playing: false
    };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="fa-svg-wrap"></div>
      <div class="mlq-lab-kpis" id="fa-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Tiling Step (i, j)</span><code id="fa-step-val">Step 1 / 16 (Q₀ × K₀)</code></span>
          <input type="range" id="fa-step" min="0" max="15" step="1" value="0" aria-label="FlashAttention tiling step">
        </label>
        <div class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Sequence Length (N)</span><code id="fa-n-val">4,096</code></span>
          <span class="mlq-seg" id="fa-n-seg" role="group" aria-label="Sequence length N">
            <button type="button" data-n="2048">2k</button>
            <button type="button" data-n="4096" class="active">4k</button>
            <button type="button" data-n="8192">8k</button>
            <button type="button" data-n="16384">16k</button>
          </span>
        </div>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn" type="button" id="fa-prev">Prev</button>
        <button class="mlq-btn primary" type="button" id="fa-next">Next tile</button>
        <button class="mlq-btn mint" type="button" id="fa-play">Play</button>
        <button class="mlq-btn" type="button" id="fa-reset">Reset</button>
      </div>
      <div class="mlq-lab-note" id="fa-note"></div>
    `;

    const svgWrap = body.querySelector('#fa-svg-wrap');
    const kpis = body.querySelector('#fa-kpis');
    const stepSlider = body.querySelector('#fa-step');
    const stepVal = body.querySelector('#fa-step-val');
    const nVal = body.querySelector('#fa-n-val');
    const btnPlay = body.querySelector('#fa-play');
    const note = body.querySelector('#fa-note');

    let timer = null;
    function stopPlay() {
      st.playing = false;
      if (timer) { clearInterval(timer); timer = null; }
      btnPlay.textContent = 'Play';
    }
    addCleanup(stopPlay);

    function onlineState(i, j) {
      let mPrev = -Infinity, lPrev = 0;
      let mNew = -Infinity, lNew = 0, rescale = 0;
      for (let k = 0; k <= j; k++) {
        mPrev = mNew;
        lPrev = lNew;
        const mij = tileMax[i][k];
        mNew = Math.max(mPrev, mij);
        rescale = k === 0 ? 0 : Math.exp(mPrev - mNew);
        const pScale = Math.exp(mij - mNew);
        lNew = rescale * lPrev + pScale * tileSum[i][k];
      }
      return { mPrev, lPrev, mNew, lNew, rescale, mij: tileMax[i][j] };
    }

    function render() {
      const i = Math.floor(st.step / TILES);
      const j = st.step % TILES;
      const doneRow = j === TILES - 1;
      const os = onlineState(i, j);
      stepVal.textContent = `Step ${st.step + 1}/16 (Q${i} × K${j})`;
      nVal.textContent = st.N.toLocaleString();

      // HBM Traffic Calculation (FP16 = 2 bytes, d = 128, SRAM M = 100 KB -> B_c = floor(M/(4*d*2)) ~ 96 -> ~100)
      const d = 128, bytes = 2;
      const Mbytes = 100 * 1024;
      const Bc = Math.max(32, Math.floor(Mbytes / (4 * d * bytes))); // ~102
      const Br = Math.min(Bc, d);
      const Tr = Math.ceil(st.N / Br);
      // Standard Attention: read Q,K,V (3Nd) + write S (N^2) + read S (N^2) + write P (N^2) + read P (N^2) + write O (Nd) = 4Nd + 4N^2
      const stdMB = (4 * st.N * d + 4 * st.N * st.N) * bytes / (1024 * 1024);
      // FlashAttention: read Q,O + write O (2Nd) + Tr passes reading K,V (2*Tr*Nd) ≈ O(N^2 d / M)
      const flashMB = (2 * st.N * d + 2 * Tr * st.N * d) * bytes / (1024 * 1024);
      const ratio = stdMB / flashMB;

      const W = 640, H = 278;
      // Draw HBM block on left, SRAM block on right, comparison bars at bottom
      const block = (x, y, w, h, lbl, fill, active, done = false) => `
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${active ? fill : done ? C.mintSoft : '#fff'}" stroke="${active ? C.ink : done ? C.mint : '#cfd3e6'}" stroke-width="${active ? 2.4 : 1.3}"/>
        <text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-size="11" font-weight="800" fill="${active ? '#fff' : done ? C.mintDark : C.ink}">${lbl}</text>
      `;

      let hbmBlocks = '';
      for (let t = 0; t < TILES; t++) {
        hbmBlocks += block(26, 48 + t * 32, 46, 26, `Q${t}`, C.purple, t === i, t < i);
        hbmBlocks += block(84, 48 + t * 32, 54, 26, `K${t},V${t}`, C.amber, t === j, false);
        const oDone = t < i || (t === i && doneRow);
        hbmBlocks += block(150, 48 + t * 32, 46, 26, `O${t}`, C.mint, t === i && doneRow, oDone);
      }

      // Comparison bars at bottom (y=198..264)
      const bL = 136, bW = 478;
      const flashW = Math.max(12, bW * (flashMB / stdMB));

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="FlashAttention SRAM tiling flow and HBM traffic comparison">
        <!-- Slow HBM box -->
        <rect x="14" y="14" width="196" height="168" rx="12" fill="#f1f2fa" stroke="#cfd3e6" stroke-width="1.5"/>
        <text x="26" y="34" font-size="11" font-weight="800" fill="${C.roseDark}">SLOW HBM (~3 TB/s)</text>
        ${hbmBlocks}

        <!-- Streaming arrows -->
        <path d="M 212 72 L 266 72" stroke="${C.purple}" stroke-width="3" stroke-linecap="round"/>
        <polygon points="274,72 264,66 264,78" fill="${C.purple}"/>
        <text x="241" y="64" text-anchor="middle" font-size="10" font-weight="800" fill="${C.purpleDark}">Q${i}, K${j}, V${j}</text>

        <path d="M 274 134 L 220 134" stroke="${doneRow ? C.mint : '#c8cde0'}" stroke-width="${doneRow ? 3 : 2}" stroke-dasharray="${doneRow ? '' : '4 3'}" stroke-linecap="round"/>
        <polygon points="212,134 222,128 222,140" fill="${doneRow ? C.mint : '#c8cde0'}"/>
        <text x="243" y="150" text-anchor="middle" font-size="9.5" font-weight="800" fill="${doneRow ? C.mintDark : C.muted}">${doneRow ? `Write O${i}` : 'No S/P write!'}</text>

        <!-- Fast SRAM box -->
        <rect x="278" y="14" width="348" height="168" rx="12" fill="#edfaf7" stroke="${C.mint}" stroke-width="2"/>
        <text x="292" y="34" font-size="11" font-weight="800" fill="${C.mintDark}">FAST ON-CHIP SRAM (~19 TB/s, 100 KB)</text>

        <!-- Mini tile S_ij -->
        <rect x="292" y="48" width="108" height="114" rx="9" fill="#fff" stroke="#bfe8df"/>
        <text x="346" y="66" text-anchor="middle" font-size="11" font-weight="800" fill="${C.ink}">Tile S_${i},${j} = Q${i}K${j}ᵀ</text>
        <rect x="308" y="76" width="76" height="52" rx="6" fill="${C.purpleSoft}" stroke="${C.purple}"/>
        <text x="346" y="100" text-anchor="middle" font-size="11" font-weight="800" fill="${C.purpleDark}">max = ${fmt(os.mij, 1)}</text>
        <text x="346" y="116" text-anchor="middle" font-size="10" fill="${C.muted}">Fused in SRAM</text>
        <text x="346" y="149" text-anchor="middle" font-size="10" font-weight="700" fill="${C.mintDark}">B_r×B_c tile only</text>

        <!-- Online Softmax Registers -->
        <rect x="412" y="48" width="200" height="114" rx="9" fill="#fff" stroke="#bfe8df"/>
        <text x="424" y="66" font-size="11" font-weight="800" fill="${C.ink}">Online Softmax State (Row i=${i})</text>
        <text x="424" y="88" font-size="11.5" font-weight="700" fill="${C.purpleDark}">m_${i}: ${j === 0 ? '−∞' : fmt(os.mPrev, 2)} → ${fmt(os.mNew, 2)}</text>
        <text x="424" y="108" font-size="11.5" font-weight="700" fill="${C.mintDark}">ℓ_${i}: ${fmt(os.lPrev, 2)} → ${fmt(os.lNew, 2)}</text>
        <text x="424" y="128" font-size="11" font-weight="700" fill="${C.amberDark}">Rescale e^(m_old−m_new) = ${j === 0 ? 'init' : fmt(os.rescale, 3)}</text>
        <text x="424" y="149" font-size="10" fill="${C.muted}">${doneRow ? `O_${i} finalized & flushed to HBM!` : `Accumulating O_${i} on-chip (${j + 1}/4)`}</text>

        <!-- HBM Traffic Comparison Bars -->
        <text x="16" y="214" font-size="11" font-weight="800" fill="${C.roseDark}">Standard O(N²)</text>
        <rect x="${bL}" y="201" width="${bW}" height="18" rx="6" fill="${C.rose}"/>
        <text x="${bL + bW - 8}" y="214" text-anchor="end" font-size="10.5" font-weight="800" fill="#fff">${fmt(stdMB, 1)} MB HBM</text>

        <text x="16" y="246" font-size="11" font-weight="800" fill="${C.mintDark}">Flash O(N²d/M)</text>
        <rect x="${bL}" y="233" width="${bW}" height="18" rx="6" fill="#eaecf6"/>
        <rect x="${bL}" y="233" width="${flashW.toFixed(1)}" height="18" rx="6" fill="${C.mint}"/>
        ${flashW > 220
          ? `<text x="${(bL + flashW - 8).toFixed(1)}" y="246" text-anchor="end" font-size="10.5" font-weight="800" fill="#fff">${fmt(flashMB, 1)} MB (${fmt(ratio, 1)}× less HBM)</text>`
          : `<text x="${(bL + flashW + 8).toFixed(1)}" y="246" font-size="10.5" font-weight="800" fill="${C.mintDark}">${fmt(flashMB, 1)} MB (${fmt(ratio, 1)}× less HBM I/O!)</text>`}
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Active Tile</span><span class="mlq-kpi-val purple">Q${i} × (K${j}, V${j})</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Running m / ℓ</span><span class="mlq-kpi-val mint">${fmt(os.mNew, 2)} / ${fmt(os.lNew, 2)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Standard HBM</span><span class="mlq-kpi-val rose">${fmt(stdMB, 1)} MB</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Flash HBM</span><span class="mlq-kpi-val mint">${fmt(flashMB, 1)} MB (${fmt(ratio, 1)}×)</span></div>
      `;

      note.className = 'mlq-lab-note ' + (doneRow ? 'ok' : '');
      note.innerHTML = doneRow
        ? `<strong>Row O${i} complete!</strong> All 4 key/value blocks were fused in SRAM; O${i} writes to HBM once without ever materializing the full N×N attention matrix.`
        : `Tile <strong>S_${i},${j}</strong> stays inside SRAM. Online softmax rescales prior accumulator by <code>e^(m_old − m_new) = ${j === 0 ? 'init' : fmt(os.rescale, 3)}</code> so the final result is mathematically exact.`;
    }

    stepSlider.addEventListener('input', () => { stopPlay(); st.step = parseInt(stepSlider.value, 10); render(); });
    body.querySelector('#fa-prev').addEventListener('click', () => { stopPlay(); st.step = (st.step + 15) % 16; stepSlider.value = String(st.step); render(); });
    body.querySelector('#fa-next').addEventListener('click', () => { stopPlay(); st.step = (st.step + 1) % 16; stepSlider.value = String(st.step); render(); });
    body.querySelector('#fa-reset').addEventListener('click', () => { stopPlay(); st.step = 0; stepSlider.value = '0'; render(); });
    btnPlay.addEventListener('click', () => {
      if (st.playing) { stopPlay(); return; }
      st.playing = true;
      btnPlay.textContent = 'Pause';
      timer = setInterval(() => {
        st.step = (st.step + 1) % 16;
        stepSlider.value = String(st.step);
        render();
      }, 650);
    });
    body.querySelector('#fa-n-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-n]');
      if (!btn) return;
      st.N = parseInt(btn.dataset.n, 10);
      body.querySelectorAll('#fa-n-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });

    render();
  }

  /* =========================================================================
   * 11. SPEC-DECODE (Speculative Decoding Speedup Lab)
   * ========================================================================= */
  function labSpecDecode(host) {
    const body = makeShell(
      host,
      'Interactive Inference Lab',
      'Speculative Decoding Speedup & Optimal Draft Length K*',
      'Balance per-token acceptance α, draft length K, and draft/target cost ratio c to maximize lossless wall-clock speedup.'
    );

    const st = { alpha: 0.80, K: 5, c: 0.08 };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="sd-svg-wrap"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Net Wall-Clock Speedup</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Expected Tokens / Step</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Optimal Draft Length K*</span>
      </div>
      <div class="mlq-lab-kpis" id="sd-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Acceptance Rate (α)</span><code id="sd-a-val">0.80</code></span>
          <input type="range" id="sd-a" min="0.30" max="0.98" step="0.01" value="0.80" aria-label="Per-token acceptance rate alpha">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Draft Length (K)</span><code id="sd-k-val">5</code></span>
          <input type="range" id="sd-k" min="1" max="10" step="1" value="5" aria-label="Draft length K">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Draft/Target Cost Ratio (c)</span><code id="sd-c-val">0.08</code></span>
          <input type="range" id="sd-c" min="0.02" max="0.35" step="0.01" value="0.08" aria-label="Draft to target cost ratio c">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="sd-opt">Jump to Optimal K*</button>
        <button class="mlq-btn" type="button" id="sd-good">Well-Matched Draft (α=0.88, c=0.06)</button>
        <button class="mlq-btn" type="button" id="sd-bad">Slow Mismatched Draft (α=0.45, c=0.22)</button>
      </div>
      <div class="mlq-lab-note" id="sd-note"></div>
    `;

    const svgWrap = body.querySelector('#sd-svg-wrap');
    const kpis = body.querySelector('#sd-kpis');
    const aSlider = body.querySelector('#sd-a');
    const kSlider = body.querySelector('#sd-k');
    const cSlider = body.querySelector('#sd-c');
    const note = body.querySelector('#sd-note');

    function expectedTokens(alpha, K) {
      if (Math.abs(1 - alpha) < 1e-9) return K + 1;
      return (1 - Math.pow(alpha, K + 1)) / (1 - alpha);
    }

    function speedupAt(alpha, K, c) {
      return expectedTokens(alpha, K) / (K * c + 1);
    }

    function render() {
      body.querySelector('#sd-a-val').textContent = fmt(st.alpha, 2);
      body.querySelector('#sd-k-val').textContent = String(st.K);
      body.querySelector('#sd-c-val').textContent = fmt(st.c, 2);

      const ks = Array.from({ length: 10 }, (_, idx) => idx + 1);
      const exps = ks.map(k => expectedTokens(st.alpha, k));
      const spds = ks.map(k => speedupAt(st.alpha, k, st.c));
      let optIdx = 0;
      for (let i = 1; i < spds.length; i++) {
        if (spds[i] > spds[optIdx]) optIdx = i;
      }
      const Kstar = ks[optIdx];
      const maxSpd = spds[optIdx];
      const curExp = expectedTokens(st.alpha, st.K);
      const curSpd = speedupAt(st.alpha, st.K, st.c);

      const W = 640, H = 246, pL = 44, pR = 24, pT = 24, pB = 34;
      const yMax = Math.max(4, Math.ceil(Math.max(...exps, ...spds) * 1.12));
      const xOf = k => pL + ((k - 1) / 9) * (W - pL - pR);
      const yOf = v => pT + (1 - v / yMax) * (H - pT - pB);

      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const v = (g / 4) * yMax;
        const y = yOf(v);
        grid += `<line x1="${pL}" y1="${y.toFixed(1)}" x2="${W - pR}" y2="${y.toFixed(1)}" stroke="#e4e6f2"/>`;
        grid += `<text x="${pL - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="${C.muted}">${fmt(v, 1)}</text>`;
      }
      ks.forEach(k => {
        grid += `<text x="${xOf(k).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="11" font-weight="${k === st.K ? 800 : 600}" fill="${k === st.K ? C.purpleDark : C.muted}">K=${k}</text>`;
      });

      const expLine = ks.map((k, i) => `${xOf(k).toFixed(1)},${yOf(exps[i]).toFixed(1)}`).join(' ');
      const spdLine = ks.map((k, i) => `${xOf(k).toFixed(1)},${yOf(spds[i]).toFixed(1)}`).join(' ');
      const oneY = yOf(1);

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Expected accepted tokens and net speedup versus draft length K">
        ${grid}
        <rect x="${pL}" y="${oneY.toFixed(1)}" width="${W - pL - pR}" height="${Math.max(0, yOf(0) - oneY).toFixed(1)}" fill="${C.rose}" opacity="0.09"/>
        <line x1="${pL}" y1="${oneY.toFixed(1)}" x2="${W - pR}" y2="${oneY.toFixed(1)}" stroke="${C.rose}" stroke-width="1.5" stroke-dasharray="5 4"/>
        <text x="${W - pR - 4}" y="${(oneY - 5).toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="${C.roseDark}">1.0× break-even</text>

        <polyline points="${expLine}" fill="none" stroke="${C.mint}" stroke-width="2.4" stroke-dasharray="6 4"/>
        <polyline points="${spdLine}" fill="none" stroke="${C.purple}" stroke-width="3" stroke-linejoin="round"/>

        <!-- Optimal K* marker -->
        <circle cx="${xOf(Kstar).toFixed(1)}" cy="${yOf(maxSpd).toFixed(1)}" r="8" fill="${C.amberSoft}" stroke="${C.amber}" stroke-width="2.2"/>
        <text x="${xOf(Kstar).toFixed(1)}" y="${Math.max(15, yOf(maxSpd) - 13).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${C.amberDark}">K*=${Kstar} (${fmt(maxSpd, 2)}×)</text>

        <!-- Current K marker -->
        <line x1="${xOf(st.K).toFixed(1)}" y1="${pT}" x2="${xOf(st.K).toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="${C.ink}" stroke-width="1.5" stroke-dasharray="3 3"/>
        <circle cx="${xOf(st.K).toFixed(1)}" cy="${yOf(curSpd).toFixed(1)}" r="5.5" fill="${C.purple}" stroke="#fff" stroke-width="2"/>
        <circle cx="${xOf(st.K).toFixed(1)}" cy="${yOf(curExp).toFixed(1)}" r="4.5" fill="${C.mint}" stroke="#fff" stroke-width="1.8"/>
      </svg>`;

      const draftShare = (st.K * st.c) / (st.K * st.c + 1) * 100;
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">E[tokens / step]</span><span class="mlq-kpi-val mint">${fmt(curExp, 2)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Net Speedup @ K=${st.K}</span><span class="mlq-kpi-val ${curSpd >= 1 ? 'purple' : 'rose'}">${fmt(curSpd, 2)}×</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Optimal K*</span><span class="mlq-kpi-val amber">K* = ${Kstar} (${fmt(maxSpd, 2)}×)</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Draft Cost Share</span><span class="mlq-kpi-val">${fmt(draftShare, 1)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (curSpd < 1 ? 'danger' : 'ok');
      note.innerHTML = curSpd < 1
        ? `<strong>Net slowdown (${fmt(curSpd, 2)}× &lt; 1.0×)!</strong> Draft overhead (K·c = ${fmt(st.K * st.c, 2)}) outweighs the ${fmt(curExp, 2)} expected accepted tokens. Reduce K or use a faster/better-aligned draft model.`
        : `<strong>Lossless ${fmt(curSpd, 2)}× speedup:</strong> Exact rejection sampling preserves the target model’s output distribution identically while emitting <strong>${fmt(curExp, 2)} tokens per target verification step</strong> (peak ${fmt(maxSpd, 2)}× at K* = ${Kstar}).`;

      return Kstar;
    }

    let lastOpt = 5;
    const sync = () => { lastOpt = render(); };
    aSlider.addEventListener('input', () => { st.alpha = parseFloat(aSlider.value); sync(); });
    kSlider.addEventListener('input', () => { st.K = parseInt(kSlider.value, 10); sync(); });
    cSlider.addEventListener('input', () => { st.c = parseFloat(cSlider.value); sync(); });
    body.querySelector('#sd-opt').addEventListener('click', () => { st.K = lastOpt; kSlider.value = String(st.K); sync(); });
    body.querySelector('#sd-good').addEventListener('click', () => {
      st.alpha = 0.88; st.c = 0.06; st.K = 7;
      aSlider.value = '0.88'; cSlider.value = '0.06'; kSlider.value = '7';
      sync();
    });
    body.querySelector('#sd-bad').addEventListener('click', () => {
      st.alpha = 0.45; st.c = 0.22; st.K = 5;
      aSlider.value = '0.45'; cSlider.value = '0.22'; kSlider.value = '5';
      sync();
    });

    sync();
  }

  /* =========================================================================
   * 12. LORA (LoRA & QLoRA Rank/Memory Visualizer)
   * ========================================================================= */
  function labLora(host) {
    const body = makeShell(
      host,
      'Interactive Architecture Lab',
      'LoRA & QLoRA Rank Decomposition and Memory Visualizer',
      'Explore W + (α/r)BA across hidden dimension d, rank r, layers L, and BF16 vs NF4 base quantization, plus zero-overhead inference weight merging.'
    );

    const dSteps = [1024, 2048, 4096, 8192];
    const rSteps = [4, 8, 16, 32, 64, 128];
    const st = {
      dIdx: 2, // 4096
      rIdx: 2, // 16
      L: 32,
      quant: 'BF16',
      merged: false
    };

    body.innerHTML = `
      <div class="mlq-lab-stage" id="lr-svg-wrap"></div>
      <div class="mlq-lab-kpis" id="lr-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Hidden dim (d)</span><code id="lr-d-val">4,096</code></span>
          <input type="range" id="lr-d" min="0" max="3" step="1" value="2" aria-label="Hidden dimension d">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>LoRA Rank (r)</span><code id="lr-r-val">16</code></span>
          <input type="range" id="lr-r" min="0" max="5" step="1" value="2" aria-label="LoRA rank r">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Transformer Layers (L)</span><code id="lr-l-val">32</code></span>
          <input type="range" id="lr-l" min="12" max="80" step="4" value="32" aria-label="Number of layers L">
        </label>
      </div>
      <div class="mlq-lab-actions" style="justify-content:space-between">
        <span class="mlq-seg" id="lr-q-seg" role="group" aria-label="Base weight quantization">
          <button type="button" data-q="BF16" class="active">BF16 Base (LoRA)</button>
          <button type="button" data-q="NF4">NF4 Base (QLoRA)</button>
        </span>
        <button class="mlq-btn primary" type="button" id="lr-merge">Inference: Unmerged → Merge W′</button>
      </div>
      <div class="mlq-lab-note" id="lr-note"></div>
    `;

    const svgWrap = body.querySelector('#lr-svg-wrap');
    const kpis = body.querySelector('#lr-kpis');
    const sD = body.querySelector('#lr-d');
    const sR = body.querySelector('#lr-r');
    const sL = body.querySelector('#lr-l');
    const btnMerge = body.querySelector('#lr-merge');
    const note = body.querySelector('#lr-note');

    function render() {
      const d = dSteps[st.dIdx];
      const r = rSteps[st.rIdx];
      const L = st.L;
      body.querySelector('#lr-d-val').textContent = d.toLocaleString();
      body.querySelector('#lr-r-val').textContent = String(r);
      body.querySelector('#lr-l-val').textContent = String(L);

      // 4 adapted d×d projections (Q, K, V, O) per layer; total transformer layer ≈ 12 d^2 (4 attn + 8 FFN)
      const baseParams = 12 * L * d * d;
      const adaptedBase = 4 * L * d * d;
      const loraParams = 4 * L * (2 * d * r);
      const trainPctFull = (loraParams / baseParams) * 100;
      const trainPctAdapted = (loraParams / adaptedBase) * 100;

      // Memory (GB): Full FT = 2B weights + 2B grads + 12B FP32 AdamW (master + m + v) = 16 B/param
      const fullFtGB = (16 * baseParams) / (1024 ** 3);
      const fullAdamGB = (12 * baseParams) / (1024 ** 3);

      const baseBytesPerParam = st.quant === 'NF4' ? 0.55 : 2.0; // NF4 + double quant overhead
      const loraBaseGB = (baseBytesPerParam * baseParams) / (1024 ** 3);
      const loraTrainGB = (16 * loraParams) / (1024 ** 3);
      const loraAdamGB = (12 * loraParams) / (1024 ** 3);
      const loraTotalGB = loraBaseGB + loraTrainGB;
      const memSavingsPct = (1 - loraTotalGB / fullFtGB) * 100;
      const adamRatio = fullAdamGB / Math.max(1e-9, loraAdamGB);

      btnMerge.textContent = st.merged
        ? 'Merged: W′ = W + (α/r)BA (0% latency)'
        : 'Inference: Unmerged → Merge W′';
      btnMerge.classList.toggle('mint', st.merged);
      btnMerge.classList.toggle('primary', !st.merged);

      // Visual matrix decomposition + memory bar SVG
      const W = 640, H = 258;
      const sq = 112;
      // Scale bottleneck visual thickness with log(r/d)
      const rVis = clamp(12 + Math.log2(r / 4) * 7, 12, 48);
      const wFill = st.quant === 'NF4' ? C.amberSoft : C.purpleSoft;
      const wStroke = st.quant === 'NF4' ? C.amber : C.purple;
      const wText = st.quant === 'NF4' ? C.amberDark : C.purpleDark;

      let matSvg = '';
      if (!st.merged) {
        matSvg = `
          <!-- Frozen W -->
          <rect x="34" y="34" width="${sq}" height="${sq}" rx="10" fill="${wFill}" stroke="${wStroke}" stroke-width="2.2"/>
          <text x="${34 + sq / 2}" y="78" text-anchor="middle" font-size="16" font-weight="800" fill="${wText}">W</text>
          <text x="${34 + sq / 2}" y="97" text-anchor="middle" font-size="11" font-weight="700" fill="${wText}">${d} × ${d}</text>
          <text x="${34 + sq / 2}" y="114" text-anchor="middle" font-size="10" font-weight="800" fill="${wText}">FROZEN (${st.quant})</text>

          <text x="176" y="96" text-anchor="middle" font-size="22" font-weight="800" fill="${C.ink}">+</text>
          <rect x="202" y="75" width="44" height="28" rx="7" fill="${C.purpleSoft}" stroke="${C.purple}"/>
          <text x="224" y="93" text-anchor="middle" font-size="12" font-weight="800" fill="${C.purpleDark}">α / r</text>

          <!-- Tall thin B (d x r) -->
          <rect x="272" y="34" width="${rVis.toFixed(1)}" height="${sq}" rx="7" fill="${C.mintSoft}" stroke="${C.mint}" stroke-width="2.2"/>
          <text x="${(272 + rVis / 2).toFixed(1)}" y="86" text-anchor="middle" font-size="14" font-weight="800" fill="${C.mintDark}">B</text>
          <text x="${(272 + rVis / 2).toFixed(1)}" y="160" text-anchor="middle" font-size="10" font-weight="700" fill="${C.mintDark}">d×${r} (init 0)</text>

          <text x="${(288 + rVis).toFixed(1)}" y="96" text-anchor="middle" font-size="18" font-weight="800" fill="${C.muted}">×</text>

          <!-- Wide thin A (r x d) -->
          <rect x="${(308 + rVis).toFixed(1)}" y="${(90 - rVis / 2).toFixed(1)}" width="${sq}" height="${rVis.toFixed(1)}" rx="7" fill="${C.roseSoft}" stroke="${C.rose}" stroke-width="2.2"/>
          <text x="${(308 + rVis + sq / 2).toFixed(1)}" y="94" text-anchor="middle" font-size="13" font-weight="800" fill="${C.roseDark}">A (${r}×d)</text>
          <text x="${(308 + rVis + sq / 2).toFixed(1)}" y="${(90 + rVis / 2 + 16).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${C.roseDark}">init ~ N(0, σ²)</text>

          <!-- Latency badge -->
          <rect x="494" y="54" width="128" height="68" rx="10" fill="#fff" stroke="#d5d8ec"/>
          <text x="558" y="76" text-anchor="middle" font-size="10.5" font-weight="800" fill="${C.muted}">TRAINING PATH</text>
          <text x="558" y="95" text-anchor="middle" font-size="11.5" font-weight="800" fill="${C.ink}">Wx + (α/r)B(Ax)</text>
          <text x="558" y="112" text-anchor="middle" font-size="10" fill="${C.purpleDark}">Only A, B get grads</text>
        `;
      } else {
        matSvg = `
          <!-- Merged single W' -->
          <rect x="44" y="32" width="166" height="116" rx="12" fill="${C.mintSoft}" stroke="${C.mint}" stroke-width="2.6"/>
          <text x="127" y="75" text-anchor="middle" font-size="14" font-weight="800" fill="${C.mintDark}">W′ = W + (α/r)BA</text>
          <text x="127" y="98" text-anchor="middle" font-size="11.5" font-weight="700" fill="${C.mintDark}">${d} × ${d} Single Matrix</text>
          <text x="127" y="118" text-anchor="middle" font-size="10.5" font-weight="800" fill="${C.mintDark}">MERGED FOR INFERENCE</text>

          <rect x="232" y="42" width="382" height="96" rx="12" fill="#fff" stroke="${C.mint}" stroke-width="1.6"/>
          <text x="250" y="69" font-size="13.5" font-weight="800" fill="${C.mintDark}">Zero Extra Inference Latency &amp; Zero Extra FLOPs!</text>
          <text x="250" y="92" font-size="11.5" fill="${C.ink}">Linearity lets you fold ΔW = (α/r)BA offline into W′ before serving.</text>
          <text x="250" y="113" font-size="11" fill="${C.muted}">${st.quant === 'NF4' ? 'Note: NF4 QLoRA dequantizes W to BF16 to merge, or swaps adapters online.' : 'Hot-swap tasks by subtracting (α/r)B₁A₁ and adding (α/r)B₂A₂.'}</text>
        `;
      }

      // Memory bars at bottom (y=182..246)
      const bL = 140, bW = 474;
      const loraBasePx = Math.max(8, bW * (loraBaseGB / fullFtGB));
      const loraTrainPx = Math.max(3, bW * (loraTrainGB / fullFtGB));
      const loraBarTotalPx = loraBasePx + loraTrainPx;

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="LoRA matrix decomposition and training memory comparison">
        <text x="18" y="20" font-size="11" font-weight="800" fill="${C.muted}">LOW-RANK DECOMPOSITION PER ADAPTED LINEAR LAYER (Q, K, V, O)</text>
        ${matSvg}

        <line x1="18" y1="172" x2="${W - 18}" y2="172" stroke="#dfe2f1"/>
        <text x="18" y="198" font-size="11" font-weight="800" fill="${C.roseDark}">Full FT (AdamW)</text>
        <rect x="${bL}" y="184" width="${bW}" height="19" rx="6" fill="${C.rose}"/>
        <text x="${bL + bW - 8}" y="197.5" text-anchor="end" font-size="10.5" font-weight="800" fill="#fff">${fmt(fullFtGB, 1)} GB (${fmt(fullAdamGB, 1)} GB AdamW)</text>

        <text x="18" y="232" font-size="11" font-weight="800" fill="${C.mintDark}">${st.quant === 'NF4' ? 'QLoRA (NF4)' : 'LoRA (BF16)'}</text>
        <rect x="${bL}" y="218" width="${bW}" height="19" rx="6" fill="#eaecf6"/>
        <rect x="${bL}" y="218" width="${loraBasePx.toFixed(1)}" height="19" rx="6" fill="${st.quant === 'NF4' ? C.amber : C.purple}"/>
        <rect x="${(bL + loraBasePx).toFixed(1)}" y="218" width="${loraTrainPx.toFixed(1)}" height="19" rx="3" fill="${C.mint}"/>
        ${loraBarTotalPx > 320
          ? `<text x="${(bL + loraBarTotalPx - 8).toFixed(1)}" y="231.5" text-anchor="end" font-size="10.5" font-weight="800" fill="#fff">${fmt(loraTotalGB, 1)} GB (−${fmt(memSavingsPct, 1)}%)</text>`
          : `<text x="${(bL + loraBarTotalPx + 8).toFixed(1)}" y="231.5" font-size="10.5" font-weight="800" fill="${C.ink}">${fmt(loraTotalGB, 1)} GB (−${fmt(memSavingsPct, 1)}%)</text>`}
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Trainable Params</span><span class="mlq-kpi-val purple">${(loraParams / 1e6).toFixed(1)}M (${fmt(trainPctFull, 2)}%)</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Rank Ratio (2r / d)</span><span class="mlq-kpi-val mint">${fmt(trainPctAdapted, 2)}% of W</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">AdamW State Drop</span><span class="mlq-kpi-val amber">${fmt(adamRatio, 0)}× smaller</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Total Train Memory</span><span class="mlq-kpi-val">${fmt(loraTotalGB, 1)} vs ${fmt(fullFtGB, 1)} GB</span></div>
      `;

      note.className = 'mlq-lab-note ' + (st.merged ? 'ok' : '');
      note.innerHTML = st.merged
        ? `<strong>Zero-overhead serving active:</strong> Merging <code>W′ = W + (α/r)BA</code> collapses the low-rank branch into the original ${d}×${d} matmul. Because B starts at 0, training begins at the exact pretrained function.`
        : `With <strong>r = ${r}</strong> on <strong>d = ${d.toLocaleString()}</strong> across ${L} layers (${(baseParams / 1e9).toFixed(1)}B base params), AdamW optimizer states shrink from <strong>${fmt(fullAdamGB, 1)} GB → ${fmt(loraAdamGB, 2)} GB</strong> (${fmt(adamRatio, 0)}× reduction).`;
    }

    sD.addEventListener('input', () => { st.dIdx = parseInt(sD.value, 10); render(); });
    sR.addEventListener('input', () => { st.rIdx = parseInt(sR.value, 10); render(); });
    sL.addEventListener('input', () => { st.L = parseInt(sL.value, 10); render(); });
    body.querySelector('#lr-q-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-q]');
      if (!btn) return;
      st.quant = btn.dataset.q;
      body.querySelectorAll('#lr-q-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    btnMerge.addEventListener('click', () => { st.merged = !st.merged; render(); });

    render();
  }

  /* =========================================================================
   * DISPATCHER
   * ========================================================================= */
  const REGISTRY = {
    'nucleus': labNucleus,
    'kmeans': labKmeans,
    'uniform': labUniform,
    'rope': labRope,
    'ppo': host => labPpoGrpo(host, 'ppo'),
    'grpo': host => labPpoGrpo(host, 'grpo'),
    'cache': labCache,
    'kl': labKl,
    'threshold': labThreshold,
    'packing': labPacking,
    'flash-attn': labFlashAttn,
    'spec-decode': labSpecDecode,
    'lora': labLora
  };

  function renderLabImpl(q, host) {
    if (!q || !host || !q.id) return false;
    const fn = REGISTRY[q.id];
    if (!fn) {
      host.hidden = true;
      host.innerHTML = '';
      return false;
    }
    fn(host);
    return true;
  }

  if (typeof window !== 'undefined') {
    window.renderLab = renderLabImpl;
  }
  return renderLabImpl;
})();
