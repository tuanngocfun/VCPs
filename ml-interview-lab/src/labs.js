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
.mlq-lab,.mlq-lab *{box-sizing:border-box}
.mlq-lab-grid3{
  display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));
  gap:10px;
  align-items:stretch;
}
.mlq-chip-row{
  display:flex;
  flex-wrap:wrap;
  gap:8px;
  margin-top:12px;
}
.mlq-chip{
  display:inline-flex;
  align-items:center;
  gap:7px;
  min-height:34px;
  padding:5px 11px;
  border-radius:10px;
  border:1.5px solid #d3d6e8;
  background:#fff;
  color:#26294a;
  font-size:12.5px;
  font-weight:700;
  cursor:pointer;
  transition:border-color .14s,background .14s,color .14s;
  max-width:100%;
  text-align:left;
}
.mlq-chip:hover{border-color:#9e85f7;background:#f7f5ff}
.mlq-chip.on{border-color:#e45387;background:#fff0f5;color:#9b1b4a}
.mlq-chip.ok-on{border-color:#159481;background:#e6f9f4;color:#0c5c50}
.mlq-chip-dot{
  width:9px;height:9px;border-radius:50%;flex:none;background:#c5c9dc;
}
.mlq-chip.on .mlq-chip-dot{background:#e45387}
.mlq-chip.ok-on .mlq-chip-dot{background:#159481}
.mlq-pipe-grid{
  display:grid;
  grid-template-columns:repeat(5,minmax(0,1fr));
  gap:8px;
}
.mlq-pipe-card{
  background:#fff;
  border:1.5px solid #dfe1ee;
  border-radius:11px;
  padding:9px 9px 10px;
  min-width:0;
  display:flex;
  flex-direction:column;
  gap:5px;
}
.mlq-pipe-card.ok{border-color:#bfe8df}
.mlq-pipe-card.warn{border-color:#e59419;background:#fffbf0}
.mlq-pipe-card.fail{border-color:#e45387;background:#fff0f5;box-shadow:0 0 0 2px #e4538728}
.mlq-pipe-card.prop{border-color:#e4538788;background:#fff7fa}
.mlq-pipe-name{font-size:11px;font-weight:800;color:#4a4f6d;text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mlq-pipe-val{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;font-weight:800;color:#181936;overflow-wrap:anywhere}
.mlq-pipe-badge{
  display:inline-flex;align-self:flex-start;
  font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;letter-spacing:.03em;
}
.mlq-pipe-badge.ok{background:#dff7f2;color:#0e6f60}
.mlq-pipe-badge.warn{background:#fff3db;color:#a36405}
.mlq-pipe-badge.fail{background:#e45387;color:#fff}
.mlq-pipe-badge.prop{background:#ffe6ef;color:#b62d5f}
.mlq-rank-col{
  background:#fff;
  border:1px solid #dfe2f1;
  border-radius:12px;
  padding:10px;
  min-width:0;
}
.mlq-rank-head{
  display:flex;justify-content:space-between;align-items:center;gap:6px;
  margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #eceef8;
  font-family:Outfit,sans-serif;font-size:13px;font-weight:800;color:#181936;
}
.mlq-rank-item{
  display:flex;align-items:flex-start;gap:7px;
  padding:6px 7px;border-radius:8px;margin-bottom:5px;
  background:#f7f8fe;border:1px solid #e6e8f4;font-size:11.5px;line-height:1.32;
}
.mlq-rank-item.rel{background:#edfaf7;border-color:#9ce0d3}
.mlq-rank-num{
  flex:none;width:20px;height:20px;border-radius:6px;
  display:inline-flex;align-items:center;justify-content:center;
  font-family:Outfit,sans-serif;font-size:11px;font-weight:800;
  background:#e6e8f4;color:#3d4261;
}
.mlq-rank-item.rel .mlq-rank-num{background:#159481;color:#fff}
.mlq-rank-body{min-width:0;flex:1}
.mlq-rank-title{font-weight:750;color:#181936;display:block;overflow-wrap:anywhere}
.mlq-rank-meta{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;color:#5d627e}
.mlq-code-hunter{
  background:#15172c;
  color:#e8eaf9;
  border-radius:13px;
  border:1.5px solid #2a2e52;
  padding:10px 6px;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:12px;
  line-height:1.45;
  overflow-x:auto;
  max-width:100%;
}
.mlq-cline{
  display:flex;align-items:flex-start;gap:8px;
  width:100%;border:0;background:transparent;color:#e8eaf9;
  font:inherit;text-align:left;padding:3px 8px;border-radius:7px;
  cursor:pointer;transition:background .12s;
}
.mlq-cline:hover{background:#25294a}
.mlq-cline.found{background:#123d36;box-shadow:inset 3px 0 0 #2ad1b6}
.mlq-cline.miss{background:#3a1d2d;box-shadow:inset 3px 0 0 #e45387}
.mlq-cline.hinted{background:#2c2459;box-shadow:inset 3px 0 0 #a48bff}
.mlq-lnum{
  flex:none;width:24px;text-align:right;color:#7c84ad;
  user-select:none;font-variant-numeric:tabular-nums;
}
.mlq-lcode{
  flex:1;min-width:0;white-space:pre-wrap;word-break:break-word;
}
.mlq-ltag{
  flex:none;font-size:10px;font-weight:800;padding:1px 6px;border-radius:5px;
  font-family:"DM Sans",sans-serif;align-self:center;
}
.mlq-ltag.ok{background:#159481;color:#fff}
.mlq-ltag.hint{background:#6944eb;color:#fff}
.mlq-diff-box{
  margin-top:12px;
  background:#15172c;
  color:#e8eaf9;
  border-radius:12px;
  border:1.5px solid #2f355f;
  padding:10px 12px;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:11.5px;
  line-height:1.48;
  overflow-x:auto;
}
.mlq-diff-del{display:block;background:#44182a;color:#ffb3cc;padding:1px 6px;border-radius:4px;white-space:pre-wrap;word-break:break-word}
.mlq-diff-add{display:block;background:#103c34;color:#8bf3de;padding:1px 6px;border-radius:4px;white-space:pre-wrap;word-break:break-word;margin-bottom:6px}
.mlq-fix-pre{
  margin:0;
  background:#181a33;
  color:#e7e9f8;
  border-radius:11px;
  padding:11px 12px;
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-size:11.5px;
  line-height:1.48;
  white-space:pre-wrap;
  word-break:break-word;
  overflow-x:auto;
}
@media(max-width:760px){
  .mlq-lab{padding:16px 14px;border-radius:16px}
  .mlq-lab-grid2,.mlq-lab-grid2.eq,.mlq-lab-grid3{grid-template-columns:1fr}
  .mlq-lab-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mlq-pipe-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mlq-canvas-wrap canvas{height:270px}
  .mlq-group-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
  .mlq-code-hunter{font-size:11px;padding:8px 4px}
  .mlq-cline{padding:4px 5px;gap:6px}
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
   * 13. DDP (Ring All-Reduce & Uneven Micro-Batch Weighting Lab)
   * ========================================================================= */
  function labDdp(host) {
    const body = makeShell(
      host,
      'Distributed Systems Lab',
      'DDP Ring All-Reduce & Uneven Micro-Batch Weighting',
      'Compare naive rank-averaged DDP gradients against exact token-weighted All-Reduce across uneven shards, and inspect bucketed backward-pass overlap.'
    );

    const st = {
      gpus: 4,
      skew: 4.0,
      bucketMB: 25
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="ddp-bias-svg"></div>
        <div class="mlq-lab-stage" id="ddp-time-svg"></div>
      </div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Exact Token-Weighted Mean</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Naive Unweighted Mean (Biased)</span>
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Backward Compute</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Ring All-Reduce Comm</span>
      </div>
      <div class="mlq-lab-kpis" id="ddp-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Rank Token Skew (Max / Min)</span><code id="ddp-sk-val">4.0×</code></span>
          <input type="range" id="ddp-sk" min="1.0" max="8.0" step="0.5" value="4.0" aria-label="Rank token skew ratio">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Gradient Bucket Size</span><code id="ddp-bk-val">25 MB</code></span>
          <input type="range" id="ddp-bk" min="1" max="100" step="1" value="25" aria-label="Gradient bucket size in megabytes">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <span class="mlq-seg" id="ddp-g-seg" role="group" aria-label="Number of GPUs">
          <button type="button" data-g="2">2 GPUs</button>
          <button type="button" data-g="4" class="active">4 GPUs</button>
          <button type="button" data-g="8">8 GPUs</button>
        </span>
        <button class="mlq-btn" type="button" id="ddp-bal">Balanced (1×)</button>
        <button class="mlq-btn primary" type="button" id="ddp-strag">Heavy Pad Skew (7×)</button>
      </div>
      <div class="mlq-lab-note" id="ddp-note"></div>
    `;

    const biasWrap = body.querySelector('#ddp-bias-svg');
    const timeWrap = body.querySelector('#ddp-time-svg');
    const kpis = body.querySelector('#ddp-kpis');
    const note = body.querySelector('#ddp-note');
    const skSlider = body.querySelector('#ddp-sk');
    const bkSlider = body.querySelector('#ddp-bk');

    function render() {
      body.querySelector('#ddp-sk-val').textContent = fmt(st.skew, 1) + '×';
      body.querySelector('#ddp-bk-val').textContent = st.bucketMB >= 100 ? '100 MB (Full)' : st.bucketMB + ' MB';

      const W = st.gpus;
      // Construct per-rank valid token counts & per-token gradient norms
      const ranks = [];
      const minTok = 64;
      for (let r = 0; r < W; r++) {
        const frac = W === 1 ? 0 : r / (W - 1);
        // Rank 0 gets dense long sequences (more tokens, higher gradient magnitude); higher ranks have heavy padding
        const mult = st.skew - frac * (st.skew - 1);
        const tokens = Math.round(minTok * mult);
        const grad = 0.75 + 1.65 * (1 - frac); // distinct true per-token gradient signal per shard
        ranks.push({ r, tokens, grad });
      }
      const totalTokens = ranks.reduce((a, b) => a + b.tokens, 0);
      const exactGrad = ranks.reduce((a, b) => a + b.tokens * b.grad, 0) / totalTokens;
      const naiveGrad = ranks.reduce((a, b) => a + b.grad, 0) / W;
      const biasPct = Math.abs(naiveGrad - exactGrad) / exactGrad * 100;
      const ringFactor = 2 * (W - 1) / W;

      // Left SVG: Per-rank valid tokens + Naive vs Weighted comparison
      const W1 = 340, H1 = 256;
      const maxTok = Math.max(...ranks.map(x => x.tokens), 1);
      const bPadL = 34, bPadR = 14, bTop = 36, bH = 112;
      const stepX = (W1 - bPadL - bPadR) / W;
      const barW = Math.min(34, stepX * 0.62);
      let rankBars = '';
      ranks.forEach((rk, i) => {
        const cx = bPadL + stepX * (i + 0.5);
        const h = Math.max(8, (rk.tokens / maxTok) * bH);
        const y = bTop + bH - h;
        const fill = i === 0 ? C.purple : i === W - 1 ? '#9da3c4' : C.blue;
        rankBars += `<rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${fill}"/>`;
        rankBars += `<text x="${cx.toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.ink}">${rk.tokens}</text>`;
        rankBars += `<text x="${cx.toFixed(1)}" y="${bTop + bH + 13}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${C.muted}">R${rk.r}</text>`;
      });

      // Gradient comparison bars at bottom of Left SVG
      const gMax = 2.6;
      const gX = 114, gW = 172;
      const exW = clamp(exactGrad / gMax, 0, 1) * gW;
      const nvW = clamp(naiveGrad / gMax, 0, 1) * gW;
      biasWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="Per-rank valid tokens and naive versus token-weighted DDP gradient">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">VALID TOKENS / RANK (${W} GPUs, ΣN=${totalTokens})</text>
        <line x1="${bPadL}" y1="${bTop + bH}" x2="${W1 - bPadR}" y2="${bTop + bH}" stroke="#d5d8ec"/>
        ${rankBars}
        <line x1="12" y1="176" x2="${W1 - 12}" y2="176" stroke="#e2e4f2"/>
        <text x="12" y="198" font-size="10.5" font-weight="800" fill="${C.mintDark}">Token-Weighted</text>
        <rect x="${gX}" y="186" width="${gW}" height="16" rx="5" fill="#e9ecf7"/>
        <rect x="${gX}" y="186" width="${exW.toFixed(1)}" height="16" rx="5" fill="${C.mint}"/>
        <text x="${(gX + exW + 6).toFixed(1)}" y="198" font-size="10" font-weight="800" fill="${C.mintDark}">${fmt(exactGrad, 3)}</text>

        <text x="12" y="226" font-size="10.5" font-weight="800" fill="${C.roseDark}">Naive (1/W)</text>
        <rect x="${gX}" y="214" width="${gW}" height="16" rx="5" fill="#e9ecf7"/>
        <rect x="${gX}" y="214" width="${nvW.toFixed(1)}" height="16" rx="5" fill="${C.rose}"/>
        <text x="${(gX + nvW + 6).toFixed(1)}" y="226" font-size="10" font-weight="800" fill="${C.roseDark}">${fmt(naiveGrad, 3)}</text>
        <text x="12" y="247" font-size="9.5" font-weight="700" fill="${C.muted}">Fix: scale rank loss by W / ΣN_r before DDP all_reduce</text>
      </svg>`;

      // Right SVG: Backward Compute vs Ring All-Reduce Overlap Timeline
      // Model gradients = 100 MB, backward compute = 40 ms, ring all-reduce bandwidth scales with ringFactor
      const modelMB = 100;
      const bwdMs = 40;
      const totalCommMs = 24 * ringFactor; // 24 ms for 2*(W-1)/W = 1.0, 36 ms for 4 GPUs (1.5), 42 ms for 8 GPUs (1.75)
      const nBuckets = Math.max(1, Math.min(20, Math.ceil(modelMB / st.bucketMB)));
      const launchOverhead = 0.45 * nBuckets; // small kernel launch overhead per bucket
      const firstReadyMs = bwdMs / nBuckets;
      const perBucketComm = totalCommMs / nBuckets + 0.45;
      // Pipeline finish time of bucketed all-reduce:
      let commEnd = 0;
      const commSpans = [];
      for (let b = 0; b < nBuckets; b++) {
        const ready = ((b + 1) / nBuckets) * bwdMs;
        const start = Math.max(ready, commEnd);
        const end = start + perBucketComm;
        commSpans.push([start, end]);
        commEnd = end;
      }
      const bucketStepMs = Math.max(bwdMs, commEnd);
      const exposedBucketMs = Math.max(0, bucketStepMs - bwdMs);
      const unbucketStepMs = bwdMs + totalCommMs;
      const savedPct = ((unbucketStepMs - bucketStepMs) / unbucketStepMs) * 100;

      const W2 = 310, H2 = 256, pL = 14, pR = 14;
      const maxT = unbucketStepMs * 1.05;
      const xOf = t => pL + (t / maxT) * (W2 - pL - pR);

      // Draw up to 10 visible bucket segments for clarity
      let bwdBlocks = '';
      let bktCommBlocks = '';
      const drawN = Math.min(nBuckets, 10);
      for (let i = 0; i < drawN; i++) {
        const t0 = (i / drawN) * bwdMs;
        const t1 = ((i + 1) / drawN) * bwdMs;
        bwdBlocks += `<rect x="${xOf(t0).toFixed(1)}" y="50" width="${Math.max(3, xOf(t1) - xOf(t0) - 1.5).toFixed(1)}" height="24" rx="4" fill="${C.purple}" opacity="${0.72 + 0.25 * (i % 2)}"/>`;
      }
      commSpans.slice(0, 12).forEach((sp, i) => {
        const x0 = xOf(sp[0]);
        const w = Math.max(2.5, xOf(sp[1]) - x0 - 1);
        bktCommBlocks += `<rect x="${x0.toFixed(1)}" y="84" width="${w.toFixed(1)}" height="22" rx="4" fill="${sp[1] > bwdMs ? C.amber : C.mint}"/>`;
      });
      if (commSpans.length > 12) {
        const tailStart = commSpans[12][0];
        const tailEnd = commSpans[commSpans.length - 1][1];
        bktCommBlocks += `<rect x="${xOf(tailStart).toFixed(1)}" y="84" width="${Math.max(4, xOf(tailEnd) - xOf(tailStart)).toFixed(1)}" height="22" rx="4" fill="${C.amber}"/>`;
      }

      timeWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="DDP bucketed versus unbucketed backward and All-Reduce overlap timeline">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">OVERLAP TIMELINE (${nBuckets} bucket${nBuckets === 1 ? '' : 's'} × ${st.bucketMB}MB)</text>
        <text x="14" y="42" font-size="10" font-weight="800" fill="${C.purpleDark}">Bucketed DDP — Total: ${fmt(bucketStepMs, 1)} ms</text>
        ${bwdBlocks}
        ${bktCommBlocks}
        <line x1="${xOf(bwdMs).toFixed(1)}" y1="46" x2="${xOf(bwdMs).toFixed(1)}" y2="215" stroke="${C.ink}" stroke-width="1.4" stroke-dasharray="4 3"/>
        <text x="${(xOf(bwdMs) + 4).toFixed(1)}" y="122" font-size="9.5" font-weight="800" fill="${C.amberDark}">Exposed: +${fmt(exposedBucketMs, 1)} ms</text>

        <text x="14" y="148" font-size="10" font-weight="800" fill="${C.roseDark}">Unbucketed (Wait for End) — Total: ${fmt(unbucketStepMs, 1)} ms</text>
        <rect x="${xOf(0).toFixed(1)}" y="156" width="${(xOf(bwdMs) - xOf(0)).toFixed(1)}" height="22" rx="4" fill="${C.purple}"/>
        <text x="${((xOf(0) + xOf(bwdMs)) / 2).toFixed(1)}" y="171" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">Backward (${bwdMs} ms)</text>
        <rect x="${xOf(bwdMs).toFixed(1)}" y="156" width="${(xOf(unbucketStepMs) - xOf(bwdMs)).toFixed(1)}" height="22" rx="4" fill="${C.rose}"/>
        <text x="${((xOf(bwdMs) + xOf(unbucketStepMs)) / 2).toFixed(1)}" y="171" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">Stall +${fmt(totalCommMs, 1)}ms</text>

        <line x1="${pL}" y1="204" x2="${W2 - pR}" y2="204" stroke="#d5d8ec"/>
        <text x="${pL}" y="220" font-size="9.5" fill="${C.muted}">0 ms</text>
        <text x="${xOf(bwdMs).toFixed(1)}" y="220" text-anchor="middle" font-size="9.5" fill="${C.ink}">Bwd end</text>
        <text x="${(W2 - pR)}" y="220" text-anchor="end" font-size="9.5" fill="${C.muted}">${fmt(unbucketStepMs, 0)} ms</text>
        <text x="14" y="244" font-size="9.5" font-weight="700" fill="${C.mintDark}">Ring vol/GPU: 2(W−1)/W = ${fmt(ringFactor, 2)}×M (ovhd ${fmt(launchOverhead, 1)}ms)</text>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Weighted Grad</span><span class="mlq-kpi-val mint">${fmt(exactGrad, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Naive Bias Error</span><span class="mlq-kpi-val ${biasPct > 5 ? 'rose' : 'mint'}">${fmt(biasPct, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Ring Volume Factor</span><span class="mlq-kpi-val purple">${fmt(ringFactor, 2)}× M</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Overlap Step Saved</span><span class="mlq-kpi-val amber">−${fmt(savedPct, 1)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (biasPct > 10 ? 'danger' : biasPct > 1 ? 'warn' : 'ok');
      note.innerHTML = biasPct < 0.5
        ? `<strong>Balanced shards (1.0× skew):</strong> Naive rank averaging matches the global token mean. Bucketed DDP (${st.bucketMB} MB buckets) hides <strong>${fmt(totalCommMs - exposedBucketMs, 1)} ms</strong> of Ring All-Reduce behind backward compute.`
        : `<strong>Naive DDP is biased by ${fmt(biasPct, 1)}%!</strong> Rank 0 holds ${ranks[0].tokens} valid tokens while Rank ${W - 1} holds ${ranks[W - 1].tokens}, yet unweighted averaging gives both 1/${W} weight. All-reduce total valid tokens <code>N_tot = ${totalTokens}</code> first and scale each rank’s loss sum by <code>W / N_tot</code>.`;
    }

    skSlider.addEventListener('input', () => { st.skew = parseFloat(skSlider.value); render(); });
    bkSlider.addEventListener('input', () => { st.bucketMB = parseInt(bkSlider.value, 10); render(); });
    body.querySelector('#ddp-g-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-g]');
      if (!btn) return;
      st.gpus = parseInt(btn.dataset.g, 10);
      body.querySelectorAll('#ddp-g-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    body.querySelector('#ddp-bal').addEventListener('click', () => { st.skew = 1.0; skSlider.value = '1.0'; render(); });
    body.querySelector('#ddp-strag').addEventListener('click', () => { st.skew = 7.0; skSlider.value = '7.0'; render(); });
    render();
  }

  /* =========================================================================
   * 14. BATCHNORM & DEBUG-RMSNORM (SyncBatchNorm vs LayerNorm vs RMSNorm Lab)
   * ========================================================================= */
  function labNorms(host, mode) {
    const isRms = mode === 'debug-rmsnorm';
    const body = makeShell(
      host,
      isRms ? 'Numerical Stability & Norm Lab' : 'Distributed Normalization Lab',
      isRms ? 'RMSNorm BF16 vs FP32 Accumulation & Norm Axes' : 'SyncBatchNorm vs LayerNorm vs RMSNorm ([B, T, C] Slices)',
      isRms
        ? 'Inspect which [B, T, C] axes each normalization reduces over, and toggle BF16 vs FP32 variance accumulation to catch silent precision collapse.'
        : 'Visualize [B, T, C] reduction slices across GPUs, watch local BatchNorm variance noise spike at small B=2, and compare SyncBN, LayerNorm, and RMSNorm.'
    );

    const st = {
      norm: isRms ? 'rmsnorm' : 'localbn', // localbn | syncbn | layernorm | rmsnorm
      B: isRms ? 4 : 2,
      scale: isRms ? 28 : 4,
      dtype: isRms ? 'bf16' : 'fp32'
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="nm-cube-svg"></div>
        <div class="mlq-lab-stage" id="nm-plot-svg"></div>
      </div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Active Reduction Group (GPU 0)</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Cross-GPU Synced Shard (GPU 1)</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Variance Noise / BF16 Drift</span>
      </div>
      <div class="mlq-lab-kpis" id="nm-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Per-GPU Batch Size (B)</span><code id="nm-b-val">${st.B}</code></span>
          <input type="range" id="nm-b" min="1" max="32" step="1" value="${st.B}" aria-label="Per-GPU batch size B">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Activation Magnitude Scale</span><code id="nm-s-val">${st.scale}</code></span>
          <input type="range" id="nm-s" min="1" max="80" step="1" value="${st.scale}" aria-label="Activation magnitude scale">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <span class="mlq-seg" id="nm-mode-seg" role="group" aria-label="Normalization type">
          <button type="button" data-m="localbn" class="${st.norm === 'localbn' ? 'active' : ''}">Local BN</button>
          <button type="button" data-m="syncbn" class="${st.norm === 'syncbn' ? 'active' : ''}">SyncBN (4 GPUs)</button>
          <button type="button" data-m="layernorm" class="${st.norm === 'layernorm' ? 'active' : ''}">LayerNorm</button>
          <button type="button" data-m="rmsnorm" class="${st.norm === 'rmsnorm' ? 'active' : ''}">RMSNorm</button>
        </span>
        <span class="mlq-seg" id="nm-dt-seg" role="group" aria-label="Variance accumulation precision">
          <button type="button" data-d="bf16" class="${st.dtype === 'bf16' ? 'active' : ''}">BF16 Accum (Buggy)</button>
          <button type="button" data-d="fp32" class="${st.dtype === 'fp32' ? 'active' : ''}">FP32 Upcast (Safe)</button>
        </span>
      </div>
      <div class="mlq-lab-note" id="nm-note"></div>
    `;

    const cubeWrap = body.querySelector('#nm-cube-svg');
    const plotWrap = body.querySelector('#nm-plot-svg');
    const kpis = body.querySelector('#nm-kpis');
    const note = body.querySelector('#nm-note');
    const bSlider = body.querySelector('#nm-b');
    const sSlider = body.querySelector('#nm-s');

    // Simulate BF16 rounding (7 mantissa bits => ~1/128 relative step)
    function qBf16(x) {
      if (x === 0 || !Number.isFinite(x)) return x;
      const exp = Math.floor(Math.log2(Math.abs(x)));
      const step = Math.pow(2, exp - 7);
      return Math.round(x / step) * step;
    }

    function simRmsAccum(scale, dtype) {
      // Simulate hidden dim C=2048 with one outlier channel + small channels
      const Cdim = 2048;
      let sumFp32 = 0;
      let sumBf16 = 0;
      for (let i = 0; i < Cdim; i++) {
        const v = i < 4 ? scale * 2.6 : (i % 7 === 0 ? scale * 0.14 : scale * 0.05);
        const sq = v * v;
        sumFp32 += sq;
        sumBf16 = qBf16(sumBf16 + qBf16(sq));
      }
      const rmsFp32 = Math.sqrt(sumFp32 / Cdim + 1e-6);
      const rmsBf16 = Math.sqrt(qBf16(sumBf16 / Cdim) + 1e-6);
      const relErr = Math.abs(rmsBf16 - rmsFp32) / rmsFp32 * 100;
      return { rmsFp32, rmsBf16, relErr: dtype === 'bf16' ? relErr : 0.0 };
    }

    function drawMiniCube(ox, oy, Bvis, Tvis, Cvis, highlightFn, label, accent) {
      // Isometric-style layered [B, T, C] grid (back slices to front slices)
      const cw = 20, ch = 18, dx = 11, dy = -8;
      let out = `<text x="${ox}" y="${oy - 32}" font-size="10.5" font-weight="800" fill="${C.ink}">${label}</text>`;
      for (let b = Bvis - 1; b >= 0; b--) {
        const bx = ox + b * dx;
        const by = oy + b * dy;
        for (let t = 0; t < Tvis; t++) {
          for (let c = 0; c < Cvis; c++) {
            const hi = highlightFn(b, t, c);
            const x = bx + c * cw;
            const y = by + t * ch;
            const fill = hi ? accent : (b === 0 ? '#ffffff' : '#eef0fa');
            const stroke = hi ? C.ink : '#cfd3e6';
            out += `<rect x="${x}" y="${y}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="${hi ? 1.5 : 0.9}" opacity="${hi ? 0.96 : 0.72}"/>`;
          }
        }
      }
      // Axis annotations on front slice
      out += `<text x="${ox + (Cvis * cw) / 2}" y="${oy + Tvis * ch + 14}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${C.muted}">Channels C →</text>`;
      out += `<text x="${ox - 6}" y="${oy + (Tvis * ch) / 2}" text-anchor="end" font-size="9.5" font-weight="700" fill="${C.muted}">T</text>`;
      out += `<text x="${ox + Bvis * dx + Cvis * cw - 4}" y="${oy - Bvis * 6}" font-size="9.5" font-weight="700" fill="${C.muted}">B</text>`;
      return out;
    }

    function render() {
      body.querySelector('#nm-b-val').textContent = String(st.B);
      body.querySelector('#nm-s-val').textContent = String(st.scale);

      const gpus = 4;
      const T = 4, Cvis = 4, Bvis = 3;
      const isSync = st.norm === 'syncbn';
      const isBn = st.norm === 'localbn' || isSync;
      const effB = isSync ? st.B * gpus : st.B;

      // Left SVG: [B, T, C] 3D slice visualizer
      const W1 = 340, H1 = 248;
      let cubesSvg = '';
      if (isBn) {
        cubesSvg += drawMiniCube(24, 92, Bvis, T, Cvis, (b, t, c) => c === 1, 'GPU 0 [B, T, C]', C.purple);
        cubesSvg += drawMiniCube(196, 92, Bvis, T, Cvis, (b, t, c) => isSync && c === 1, 'GPU 1 [B, T, C]', C.mint);
        if (isSync) {
          cubesSvg += `<path d="M 118 118 Q 168 92 214 118" fill="none" stroke="${C.mint}" stroke-width="2.5" stroke-dasharray="5 3"/>`;
          cubesSvg += `<rect x="122" y="88" width="88" height="18" rx="6" fill="${C.mintSoft}" stroke="${C.mint}"/>`;
          cubesSvg += `<text x="166" y="100" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.mintDark}">AllReduce Σx, Σx²</text>`;
        } else {
          cubesSvg += `<text x="236" y="188" text-anchor="middle" font-size="9.5" font-weight="700" fill="${C.roseDark}">Isolated shard (no sync)</text>`;
        }
      } else {
        // LayerNorm / RMSNorm reduce across C for a single (b=0, t=1) token
        cubesSvg += drawMiniCube(96, 90, Bvis, T, Cvis, (b, t, c) => b === 0 && t === 1, st.norm === 'rmsnorm' ? 'RMSNorm: 1 Token Vector [C]' : 'LayerNorm: 1 Token Vector [C]', C.purple);
        cubesSvg += `<text x="170" y="198" text-anchor="middle" font-size="10" font-weight="700" fill="${C.mintDark}">${st.norm === 'rmsnorm' ? 'No mean subtraction: x / sqrt(mean(x²) + ε)' : 'Per-token mean & var over C: independent of B!'}</text>`;
      }

      const axesLabel = st.norm === 'localbn' ? '(B_local, T)' : st.norm === 'syncbn' ? '(W·B_local, T)' : '(C) per token';
      cubeWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="3D tensor slice visualization for ${safeEsc(st.norm)}">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">TENSOR [B, T, C] — REDUCE OVER ${axesLabel}</text>
        ${cubesSvg}
        <text x="12" y="236" font-size="9.5" font-weight="700" fill="${C.muted}">${isBn ? 'Channel c=1 highlighted across batch & tokens' : 'Batch size B has zero effect on normalized output'}</text>
      </svg>`;

      // Right SVG: Variance estimator noise vs B curve + BF16 vs FP32 accumulation gauge
      const W2 = 310, H2 = 248;
      const pL = 40, pR = 16, pT = 36, pB = 108;
      const xOfB = b => pL + ((b - 1) / 31) * (W2 - pL - pR);
      const noiseOf = b => Math.sqrt(2 / Math.max(1, b * 2 - 1)); // std of sample variance estimator ~ sqrt(2/(n-1))
      const yMaxN = 1.5;
      const yOfN = v => pT + (1 - clamp(v / yMaxN, 0, 1)) * (H2 - pT - pB);

      const locPts = [], syncPts = [];
      for (let b = 1; b <= 32; b++) {
        locPts.push(`${xOfB(b).toFixed(1)},${yOfN(noiseOf(b)).toFixed(1)}`);
        syncPts.push(`${xOfB(b).toFixed(1)},${yOfN(noiseOf(b * gpus)).toFixed(1)}`);
      }
      const curNoise = isBn ? noiseOf(effB) : 0.03;
      const sim = simRmsAccum(st.scale, st.dtype);
      const errBarW = clamp(sim.relErr / 18, 0, 1) * 185;

      plotWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="Batch variance noise curve and BF16 accumulation error">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">BATCH STAT NOISE vs B &amp; PRECISION DRIFT</text>
        <line x1="${pL}" y1="${yOfN(0).toFixed(1)}" x2="${W2 - pR}" y2="${yOfN(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${pL - 5}" y="${(yOfN(1.2) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">High</text>
        <text x="${pL - 5}" y="${(yOfN(0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0</text>
        <polyline points="${locPts.join(' ')}" fill="none" stroke="${C.rose}" stroke-width="2.2" opacity="${st.norm === 'localbn' ? 1 : 0.35}"/>
        <polyline points="${syncPts.join(' ')}" fill="none" stroke="${C.mint}" stroke-width="2.2" opacity="${st.norm === 'syncbn' ? 1 : 0.45}"/>
        <line x1="${xOfB(st.B).toFixed(1)}" y1="${pT}" x2="${xOfB(st.B).toFixed(1)}" y2="${yOfN(0).toFixed(1)}" stroke="${C.purple}" stroke-dasharray="3 3"/>
        <circle cx="${xOfB(st.B).toFixed(1)}" cy="${yOfN(curNoise).toFixed(1)}" r="5.5" fill="${isBn ? (st.norm === 'localbn' && st.B <= 4 ? C.rose : C.mint) : C.purple}" stroke="#fff" stroke-width="2"/>
        ${st.B > 5 ? `<text x="${pL}" y="${yOfN(0) + 14}" font-size="9.5" fill="${C.muted}">B=1</text>` : ''}
        <text x="${xOfB(st.B).toFixed(1)}" y="${yOfN(0) + 14}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.purpleDark}">B=${st.B}</text>
        ${st.B < 27 ? `<text x="${W2 - pR}" y="${yOfN(0) + 14}" text-anchor="end" font-size="9.5" fill="${C.muted}">B=32</text>` : ''}

        <line x1="12" y1="168" x2="${W2 - 12}" y2="168" stroke="#e2e4f2"/>
        <text x="12" y="186" font-size="10.5" font-weight="800" fill="${st.dtype === 'bf16' ? C.roseDark : C.mintDark}">RMS/Var Accum (${st.dtype.toUpperCase()}): ${fmt(sim.relErr, 2)}% error</text>
        <rect x="12" y="194" width="286" height="14" rx="5" fill="#e9ecf7"/>
        <rect x="12" y="194" width="${Math.max(4, errBarW * 1.5).toFixed(1)}" height="14" rx="5" fill="${st.dtype === 'bf16' && sim.relErr > 1 ? C.rose : C.mint}"/>
        <text x="12" y="224" font-size="9.5" fill="${C.muted}">True FP32 RMS: ${fmt(sim.rmsFp32, 3)} | Computed: ${fmt(st.dtype === 'bf16' ? sim.rmsBf16 : sim.rmsFp32, 3)}</text>
        <text x="12" y="239" font-size="9.5" font-weight="700" fill="${C.ink}">Rule: x.float().pow(2).mean(-1, keepdim=True)</text>
      </svg>`;

      const syncWarn = st.norm === 'localbn' && st.B <= 4;
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Reduced Axes</span><span class="mlq-kpi-val purple">${axesLabel}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Effective Batch</span><span class="mlq-kpi-val ${syncWarn ? 'rose' : 'mint'}">${isBn ? effB + ' samples' : 'B-invariant'}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Var Noise (CV)</span><span class="mlq-kpi-val ${syncWarn ? 'rose' : 'mint'}">${fmt(curNoise * 100, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">${st.dtype.toUpperCase()} Accum Error</span><span class="mlq-kpi-val ${sim.relErr > 1 ? 'rose' : 'mint'}">${fmt(sim.relErr, 2)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (sim.relErr > 1 || syncWarn ? 'danger' : 'ok');
      if (st.dtype === 'bf16' && sim.relErr > 1) {
        note.innerHTML = `<strong>BF16 Accumulation Drift (${fmt(sim.relErr, 2)}%):</strong> With only 7 mantissa bits (ε ≈ 7.8×10⁻³), summing 2048 squared activations in BF16 drops small terms once the running sum grows large! Upcast <code>x_fp32 = x.float()</code> before <code>.pow(2).mean()</code> and <code>rsqrt(ms + eps)</code>.`;
      } else if (syncWarn) {
        note.innerHTML = `<strong>Small-Batch Instability at B=${st.B}:</strong> Local BatchNorm variance noise spikes to <strong>${fmt(curNoise * 100, 1)}%</strong>. Switching to <strong>SyncBN</strong> all-reduces <code>(N_k, Σx_k, Σx_k²)</code> — never average local variances directly because that drops the between-shard mean term <code>(μ_k − μ)²</code>!`;
      } else if (isSync) {
        note.innerHTML = `<strong>SyncBatchNorm active:</strong> Exact global variance combines shards via <code>Var = E[X²] − (E[X])²</code> (or Chan’s parallel merge with <code>(μ_k − μ)²</code>), cutting noise from ${fmt(noiseOf(st.B) * 100, 1)}% down to <strong>${fmt(curNoise * 100, 1)}%</strong>.`;
      } else {
        note.innerHTML = `<strong>${st.norm === 'rmsnorm' ? 'RMSNorm' : 'LayerNorm'} + FP32 accumulation:</strong> Normalizing across channels <code>C</code> per token eliminates cross-GPU batch sync entirely, and FP32 variance/RMS accumulation keeps numerical error at <strong>0.00%</strong>.`;
      }
    }

    bSlider.addEventListener('input', () => { st.B = parseInt(bSlider.value, 10); render(); });
    sSlider.addEventListener('input', () => { st.scale = parseInt(sSlider.value, 10); render(); });
    body.querySelector('#nm-mode-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-m]');
      if (!btn) return;
      st.norm = btn.dataset.m;
      body.querySelectorAll('#nm-mode-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    body.querySelector('#nm-dt-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-d]');
      if (!btn) return;
      st.dtype = btn.dataset.d;
      body.querySelectorAll('#nm-dt-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    render();
  }

  /* =========================================================================
   * 15. NAN (First-NaN Mixed-Precision & GradScaler Debugger)
   * ========================================================================= */
  function labNan(host) {
    const body = makeShell(
      host,
      'Mixed-Precision Debugger',
      'First-NaN Mixed-Precision & GradScaler Telemetry',
      'Sweep max logit magnitude, dtype (FP16 vs BF16 vs FP32), and loss scale 2^k to pinpoint the exact operator where Inf/NaN first appears—then fix it.'
    );

    const st = {
      maxLogit: 18,
      dtype: 'fp16', // fp16 | bf16 | fp32
      scaleExp: 12,  // 2^12 = 4096
      maxShift: false,
      dynScaler: false
    };

    body.innerHTML = `
      <div class="mlq-pipe-grid" id="nan-pipes"></div>
      <div class="mlq-lab-stage" id="nan-svg-wrap" style="margin-top:12px"></div>
      <div class="mlq-lab-kpis" id="nan-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Max Logit Magnitude max|x|</span><code id="nan-x-val">18</code></span>
          <input type="range" id="nan-x" min="10" max="100" step="1" value="18" aria-label="Maximum logit magnitude">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>GradScaler Loss Scale (2^k)</span><code id="nan-s-val">2¹² (4,096)</code></span>
          <input type="range" id="nan-s" min="0" max="16" step="1" value="12" aria-label="GradScaler loss scale exponent">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <span class="mlq-seg" id="nan-dt-seg" role="group" aria-label="Floating-point dtype">
          <button type="button" data-d="fp16" class="active">FP16 (max 65,504)</button>
          <button type="button" data-d="bf16">BF16 (max 3.4e38)</button>
          <button type="button" data-d="fp32">FP32 (max 3.4e38)</button>
        </span>
        <button class="mlq-chip" type="button" id="nan-shift"><i class="mlq-chip-dot"></i>Max-Shift Softmax (x − max)</button>
        <button class="mlq-chip" type="button" id="nan-dyn"><i class="mlq-chip-dot"></i>Dynamic GradScaler Backoff</button>
      </div>
      <div class="mlq-lab-note" id="nan-note"></div>
    `;

    const pipesWrap = body.querySelector('#nan-pipes');
    const svgWrap = body.querySelector('#nan-svg-wrap');
    const kpis = body.querySelector('#nan-kpis');
    const note = body.querySelector('#nan-note');
    const xSlider = body.querySelector('#nan-x');
    const sSlider = body.querySelector('#nan-s');
    const btnShift = body.querySelector('#nan-shift');
    const btnDyn = body.querySelector('#nan-dyn');

    function fmtSci(v) {
      if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : 'Inf';
      if (v === 0) return '0';
      if (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) return v.toExponential(2);
      return fmt(v, 2);
    }

    function render() {
      const scale = Math.pow(2, st.scaleExp);
      body.querySelector('#nan-x-val').textContent = String(st.maxLogit);
      body.querySelector('#nan-s-val').textContent = `2^${st.scaleExp} (${scale.toLocaleString()})`;
      btnShift.classList.toggle('ok-on', st.maxShift);
      btnDyn.classList.toggle('ok-on', st.dynScaler);

      const dtypeMax = st.dtype === 'fp16' ? 65504 : 3.4e38;
      const logMax = Math.log10(dtypeMax);

      // Stage 1: exp(x)
      const expIn = st.maxShift ? 0 : st.maxLogit;
      const expRaw = Math.exp(expIn);
      const expOv = expRaw > dtypeMax || !Number.isFinite(expRaw);
      const expStatus = expOv ? 'fail' : (expRaw > dtypeMax * 0.25 ? 'warn' : 'ok');

      // Stage 2: softmax
      const smNan = expOv;
      const smStatus = smNan ? 'prop' : 'ok';

      // Stage 3: loss
      const lossVal = smNan ? NaN : Math.max(0.15, Math.log(8) - 0.015 * st.maxLogit + 1.1);
      const lossStatus = smNan ? 'prop' : 'ok';

      // Stage 4: scaled grad (true grad ~ 0.18 * (1 + maxLogit/12))
      const trueGrad = 0.18 * (1 + st.maxLogit / 12);
      let effScale = scale;
      let backoffSteps = 0;
      let scaledGrad = smNan ? NaN : trueGrad * effScale;
      let gradOv = !smNan && (scaledGrad > dtypeMax);

      if (gradOv && st.dynScaler && st.dtype === 'fp16') {
        while (trueGrad * effScale > dtypeMax && effScale > 1) {
          effScale = effScale / 2;
          backoffSteps++;
        }
      }
      const sgStatus = smNan ? 'prop' : gradOv ? (st.dynScaler ? 'warn' : 'fail') : (scaledGrad > dtypeMax * 0.35 ? 'warn' : 'ok');

      // Stage 5: unscaled grad / optimizer step
      let ugStatus = 'ok';
      let ugValStr = fmtSci(trueGrad);
      let ugBadge = 'OK';
      if (smNan) {
        ugStatus = 'prop'; ugValStr = 'NaN'; ugBadge = 'NAN';
      } else if (gradOv && !st.dynScaler) {
        ugStatus = 'fail'; ugValStr = 'Inf → NaN'; ugBadge = 'CORRUPT';
      } else if (gradOv && st.dynScaler) {
        ugStatus = 'warn'; ugValStr = 'SKIPPED'; ugBadge = `2^${st.scaleExp - backoffSteps}`;
      }

      const stages = [
        { name: '1. exp(x)', val: expOv ? 'Inf' : fmtSci(expRaw), mag: expOv ? logMax + 1 : Math.log10(Math.max(1e-6, expRaw)), status: expStatus, badge: expOv ? 'FIRST INF' : 'OK' },
        { name: '2. softmax', val: smNan ? 'Inf/Inf=NaN' : '0.842', mag: smNan ? logMax + 1 : 0, status: smStatus, badge: smNan ? 'FIRST NAN' : 'OK' },
        { name: '3. loss', val: smNan ? 'NaN' : fmt(lossVal, 3), mag: smNan ? logMax + 1 : Math.log10(Math.max(1e-6, lossVal)), status: lossStatus, badge: smNan ? 'PROP NAN' : 'OK' },
        { name: '4. scaled ∇L', val: smNan ? 'NaN' : (gradOv ? 'Inf (>max)' : fmtSci(scaledGrad)), mag: (smNan || gradOv) ? logMax + 1 : Math.log10(Math.max(1e-6, scaledGrad)), status: sgStatus, badge: smNan ? 'PROP NAN' : gradOv ? (st.dynScaler ? 'CAUGHT' : 'FIRST INF') : 'OK' },
        { name: '5. unscaled ∇L', val: ugValStr, mag: smNan || (gradOv && !st.dynScaler) ? logMax + 1 : Math.log10(Math.max(1e-6, trueGrad)), status: ugStatus, badge: ugBadge }
      ];

      pipesWrap.innerHTML = stages.map(s => `
        <div class="mlq-pipe-card ${s.status}">
          <span class="mlq-pipe-name">${safeEsc(s.name)}</span>
          <span class="mlq-pipe-val">${safeEsc(s.val)}</span>
          <span class="mlq-pipe-badge ${s.status}">${safeEsc(s.badge)}</span>
        </div>
      `).join('');

      // SVG dynamic-range meter vs dtype ceiling
      const W = 640, H = 162, pL = 112, pR = 24, barW = W - pL - pR;
      const ceilX = pL + barW * 0.82;
      let bars = '';
      stages.forEach((s, idx) => {
        const y = 24 + idx * 25;
        const frac = s.mag > logMax ? 1.0 : clamp((s.mag + 2) / (logMax + 2), 0.05, 0.81);
        const w = frac * barW;
        const fill = s.status === 'fail' ? C.rose : s.status === 'prop' ? '#f08db1' : s.status === 'warn' ? C.amber : C.mint;
        bars += `<text x="${pL - 8}" y="${y + 12}" text-anchor="end" font-size="10.5" font-weight="800" fill="${C.ink}">${safeEsc(s.name)}</text>`;
        bars += `<rect x="${pL}" y="${y}" width="${barW}" height="16" rx="5" fill="#e9ecf7"/>`;
        bars += `<rect x="${pL}" y="${y}" width="${w.toFixed(1)}" height="16" rx="5" fill="${fill}"/>`;
        bars += w > barW * 0.78
          ? `<text x="${(pL + w - 8).toFixed(1)}" y="${y + 12}" text-anchor="end" font-size="9.5" font-weight="800" fill="#fff">${safeEsc(s.val)}</text>`
          : `<text x="${(pL + w + 6).toFixed(1)}" y="${y + 12}" font-size="9.5" font-weight="800" fill="${C.ink}">${safeEsc(s.val)}</text>`;
      });

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Log-scale telemetry magnitude versus floating-point overflow ceiling">
        <text x="14" y="14" font-size="10.5" font-weight="800" fill="${C.muted}">DYNAMIC RANGE TELEMETRY (LOG10 MAGNITUDE vs ${st.dtype.toUpperCase()} MAX)</text>
        ${bars}
        <line x1="${ceilX.toFixed(1)}" y1="20" x2="${ceilX.toFixed(1)}" y2="${H - 12}" stroke="${C.rose}" stroke-width="2" stroke-dasharray="5 3"/>
        <text x="${(ceilX + 4).toFixed(1)}" y="${H - 4}" font-size="9.5" font-weight="800" fill="${C.roseDark}">${st.dtype.toUpperCase()} max (${st.dtype === 'fp16' ? '6.55e4' : '3.4e38'})</text>
      </svg>`;

      const firstOp = expOv ? '1. exp(x) → Inf' : gradOv ? '4. scaled grad → Inf' : 'None (Clean)';
      const stepState = smNan ? 'CORRUPTED (NaN weights!)' : (gradOv && !st.dynScaler) ? 'CORRUPTED (Inf grad!)' : (gradOv && st.dynScaler) ? `SAFE SKIP (backoff ×${backoffSteps})` : 'CLEAN UPDATE';

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">First Invalid Op</span><span class="mlq-kpi-val ${firstOp === 'None (Clean)' ? 'mint' : 'rose'}">${safeEsc(firstOp)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Dtype Max Finite</span><span class="mlq-kpi-val purple">${st.dtype === 'fp16' ? '65,504' : '3.4×10³⁸'}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Next Loss Scale</span><span class="mlq-kpi-val amber">2^${st.scaleExp - backoffSteps}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Optimizer Step</span><span class="mlq-kpi-val ${stepState.startsWith('CORRUPTED') ? 'rose' : 'mint'}">${safeEsc(stepState)}</span></div>
      `;

      note.className = 'mlq-lab-note ' + (stepState.startsWith('CORRUPTED') ? 'danger' : backoffSteps > 0 ? 'warn' : 'ok');
      if (expOv) {
        note.innerHTML = `<strong>Forward Overflow at exp(${st.maxLogit})!</strong> In FP16, <code>exp(x) > 65,504</code> whenever <code>x > 11.09</code>, turning softmax into <code>Inf / Inf = NaN</code> before backward even runs. Enable <strong>Max-Shift Softmax (x − max(x))</strong> or switch to <strong>BF16</strong>!`;
      } else if (gradOv && !st.dynScaler) {
        note.innerHTML = `<strong>Backward GradScaler Overflow!</strong> Forward passed cleanly, but <code>S · ∇L = ${fmtSci(scaledGrad)} > 65,504</code> overflowed FP16. Enable <strong>Dynamic GradScaler Backoff</strong> so <code>scaler.step()</code> detects Inf, skips the corrupted update, and halves the scale.`;
      } else if (gradOv && st.dynScaler) {
        note.innerHTML = `<strong>Dynamic GradScaler Saved the Run:</strong> Detected overflow at scale 2^${st.scaleExp}, skipped <code>optimizer.step()</code> (zero NaN weight corruption), and backed off ${backoffSteps}× to <strong>2^${st.scaleExp - backoffSteps}</strong>.`;
      } else {
        note.innerHTML = `<strong>All 5 stages finite in ${st.dtype.toUpperCase()}:</strong> ${st.maxShift ? 'Max-shift keeps exp(x − max) ≤ 1.0 regardless of logit magnitude. ' : ''}No Inf/NaN detected across forward or backward passes.`;
      }
    }

    xSlider.addEventListener('input', () => { st.maxLogit = parseInt(xSlider.value, 10); render(); });
    sSlider.addEventListener('input', () => { st.scaleExp = parseInt(sSlider.value, 10); render(); });
    body.querySelector('#nan-dt-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-d]');
      if (!btn) return;
      st.dtype = btn.dataset.d;
      body.querySelectorAll('#nan-dt-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    btnShift.addEventListener('click', () => { st.maxShift = !st.maxShift; render(); });
    btnDyn.addEventListener('click', () => { st.dynScaler = !st.dynScaler; render(); });
    render();
  }

  /* =========================================================================
   * 16. CONTRASTIVE (CLIP / InfoNCE Similarity Matrix & Temperature Lab)
   * ========================================================================= */
  function labContrastive(host) {
    const body = makeShell(
      host,
      'Multimodal Representation Lab',
      'CLIP / InfoNCE Similarity Matrix & Temperature τ',
      'Inspect the N×N cosine similarity and row-softmax matrix. Sweep temperature τ and alignment noise to watch symmetric InfoNCE loss and diagonal sharpness react.'
    );

    const labels = ['dog', 'cat', 'plane', 'boat', 'bike', 'mug'];
    // Base cosine similarities (symmetric realistic embeddings)
    const baseOff = [
      [0.00, 0.34, 0.04, 0.07, 0.09, 0.02],
      [0.34, 0.00, 0.05, 0.06, 0.08, 0.05],
      [0.04, 0.05, 0.00, 0.31, 0.16, 0.03],
      [0.07, 0.06, 0.31, 0.00, 0.14, 0.06],
      [0.09, 0.08, 0.16, 0.14, 0.00, 0.08],
      [0.02, 0.05, 0.03, 0.06, 0.08, 0.00]
    ];

    const st = {
      tau: 0.07,
      noise: 0.16,
      falseNeg: false,
      view: 'prob' // prob | cos
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="cl-mat-svg"></div>
        <div class="mlq-lab-stage" id="cl-curve-svg"></div>
      </div>
      <div class="mlq-lab-kpis" id="cl-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Temperature (τ)</span><code id="cl-t-val">0.07</code></span>
          <input type="range" id="cl-t" min="0.02" max="0.50" step="0.01" value="0.07" aria-label="InfoNCE temperature tau">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Embedding Alignment Noise</span><code id="cl-n-val">0.16</code></span>
          <input type="range" id="cl-n" min="0.00" max="0.75" step="0.01" value="0.16" aria-label="Embedding alignment noise">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <span class="mlq-seg" id="cl-v-seg" role="group" aria-label="Heatmap value mode">
          <button type="button" data-v="prob" class="active">Softmax P(t|i)</button>
          <button type="button" data-v="cos">Cosine Sim S_ij</button>
        </span>
        <button class="mlq-chip" type="button" id="cl-fn"><i class="mlq-chip-dot"></i>Inject False Negative (cat ≈ dog dup)</button>
        <button class="mlq-btn" type="button" id="cl-opt">CLIP τ=0.07</button>
      </div>
      <div class="mlq-lab-note" id="cl-note"></div>
    `;

    const matWrap = body.querySelector('#cl-mat-svg');
    const curveWrap = body.querySelector('#cl-curve-svg');
    const kpis = body.querySelector('#cl-kpis');
    const note = body.querySelector('#cl-note');
    const tSlider = body.querySelector('#cl-t');
    const nSlider = body.querySelector('#cl-n');
    const btnFn = body.querySelector('#cl-fn');

    function buildSim(noise, falseNeg) {
      const N = labels.length;
      const S = Array.from({ length: N }, (_, i) => Array.from({ length: N }, (__, j) => {
        if (i === j) return clamp(0.88 - noise * 0.62 - (i % 2) * 0.03, 0.12, 0.96);
        let v = baseOff[i][j] + noise * (0.28 + 0.14 * Math.sin(i * 3 + j * 5));
        if (falseNeg && ((i === 0 && j === 1) || (i === 1 && j === 0))) v = Math.max(v, 0.85 - noise * 0.4);
        return clamp(v, -0.2, 0.94);
      }));
      return S;
    }

    function evalClip(S, tau) {
      const N = S.length;
      let lossI2T = 0, lossT2I = 0, diagProbSum = 0;
      const P = Array.from({ length: N }, () => new Array(N).fill(0));
      // Image -> Text (rows)
      for (let i = 0; i < N; i++) {
        const logits = S[i].map(v => v / tau);
        const mx = Math.max(...logits);
        const ex = logits.map(z => Math.exp(z - mx));
        const sm = ex.reduce((a, b) => a + b, 0);
        for (let j = 0; j < N; j++) P[i][j] = ex[j] / sm;
        lossI2T += -Math.log(Math.max(1e-12, P[i][i]));
        diagProbSum += P[i][i];
      }
      // Text -> Image (cols)
      for (let j = 0; j < N; j++) {
        const logits = S.map(row => row[j] / tau);
        const mx = Math.max(...logits);
        const ex = logits.map(z => Math.exp(z - mx));
        const sm = ex.reduce((a, b) => a + b, 0);
        lossT2I += -Math.log(Math.max(1e-12, ex[j] / sm));
      }
      lossI2T /= N;
      lossT2I /= N;
      return { P, lossI2T, lossT2I, symLoss: 0.5 * (lossI2T + lossT2I), diagProb: diagProbSum / N };
    }

    function render() {
      body.querySelector('#cl-t-val').textContent = fmt(st.tau, 2);
      body.querySelector('#cl-n-val').textContent = fmt(st.noise, 2);
      btnFn.classList.toggle('on', st.falseNeg);

      const S = buildSim(st.noise, st.falseNeg);
      const res = evalClip(S, st.tau);
      const N = labels.length;

      // Left SVG: 6x6 heatmap
      const W1 = 330, H1 = 264, ox = 56, oy = 46, cell = 33;
      let cells = '';
      for (let j = 0; j < N; j++) {
        cells += `<text x="${ox + j * cell + cell / 2}" y="${oy - 8}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.muted}">${labels[j]}</text>`;
      }
      for (let i = 0; i < N; i++) {
        cells += `<text x="${ox - 7}" y="${oy + i * cell + cell / 2 + 3.5}" text-anchor="end" font-size="9.5" font-weight="800" fill="${C.ink}">${labels[i]}</text>`;
        for (let j = 0; j < N; j++) {
          const val = st.view === 'prob' ? res.P[i][j] : S[i][j];
          const intensity = clamp(val, 0, 1);
          const isDiag = i === j;
          const isFN = st.falseNeg && ((i === 0 && j === 1) || (i === 1 && j === 0));
          const bg = isFN
            ? `rgba(228,83,135,${(0.25 + intensity * 0.72).toFixed(2)})`
            : isDiag
              ? `rgba(21,148,129,${(0.18 + intensity * 0.80).toFixed(2)})`
              : `rgba(105,68,235,${(0.06 + intensity * 0.78).toFixed(2)})`;
          const txCol = intensity > 0.52 ? '#fff' : C.ink;
          const x = ox + j * cell, y = oy + i * cell;
          cells += `<rect x="${x}" y="${y}" width="${cell - 2}" height="${cell - 2}" rx="5" fill="${bg}" stroke="${isDiag ? C.mintDark : isFN ? C.roseDark : '#e1e4f2'}" stroke-width="${isDiag || isFN ? 1.8 : 1}"/>`;
          cells += `<text x="${x + cell / 2 - 1}" y="${y + cell / 2 + 3}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${txCol}">${st.view === 'prob' ? (val * 100).toFixed(0) + '%' : fmt(val, 2)}</text>`;
        }
      }

      matWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="6 by 6 CLIP similarity and softmax probability heatmap">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">N×N ${st.view === 'prob' ? 'ROW SOFTMAX P(text | image)' : 'COSINE SIMILARITY S_ij'}</text>
        ${cells}
        <text x="${ox + (N * cell) / 2}" y="${H1 - 8}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${C.muted}">Rows = Images (I), Cols = Captions (T), Green border = True Pairs</text>
      </svg>`;

      // Right SVG: Symmetric InfoNCE Loss vs tau
      const W2 = 310, H2 = 264, pL = 42, pR = 16, pT = 34, pB = 38;
      const taus = [];
      const losses = [];
      for (let k = 0; k <= 48; k++) {
        const t = 0.02 + (k / 48) * 0.48;
        taus.push(t);
        losses.push(evalClip(S, t).symLoss);
      }
      const yMax = Math.max(2.2, Math.min(8, Math.max(...losses) * 1.1));
      const xOf = t => pL + ((t - 0.02) / 0.48) * (W2 - pL - pR);
      const yOf = l => pT + (1 - clamp(l / yMax, 0, 1)) * (H2 - pT - pB);
      const pts = taus.map((t, i) => `${xOf(t).toFixed(1)},${yOf(losses[i]).toFixed(1)}`).join(' ');
      const cx = xOf(st.tau), cy = yOf(res.symLoss);

      curveWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="Symmetric CLIP InfoNCE loss versus temperature tau">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">SYMMETRIC INFONCE LOSS vs τ</text>
        <line x1="${pL}" y1="${yOf(Math.log(N)).toFixed(1)}" x2="${W2 - pR}" y2="${yOf(Math.log(N)).toFixed(1)}" stroke="#cfd3e6" stroke-dasharray="4 3"/>
        <text x="${W2 - pR - 2}" y="${(yOf(Math.log(N)) - 4).toFixed(1)}" text-anchor="end" font-size="9" fill="${C.muted}">random ln(${N})=${fmt(Math.log(N), 2)}</text>
        <line x1="${pL}" y1="${yOf(0).toFixed(1)}" x2="${W2 - pR}" y2="${yOf(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${pL - 5}" y="${(yOf(yMax) + 4).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">${fmt(yMax, 1)}</text>
        <text x="${pL - 5}" y="${(yOf(0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0</text>
        <polyline points="${pts}" fill="none" stroke="${C.purple}" stroke-width="2.5"/>
        <line x1="${cx.toFixed(1)}" y1="${pT}" x2="${cx.toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="${C.mint}" stroke-dasharray="3 3"/>
        <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5.5" fill="${C.mint}" stroke="#fff" stroke-width="2"/>
        <text x="${pL}" y="${H2 - 14}" font-size="9.5" fill="${C.muted}">τ=0.02</text>
        <text x="${cx.toFixed(1)}" y="${H2 - 14}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.mintDark}">τ=${fmt(st.tau, 2)}</text>
        <text x="${W2 - pR}" y="${H2 - 14}" text-anchor="end" font-size="9.5" fill="${C.muted}">τ=0.50</text>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Image → Text CE</span><span class="mlq-kpi-val purple">${fmt(res.lossI2T, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Text → Image CE</span><span class="mlq-kpi-val purple">${fmt(res.lossT2I, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Symmetric Loss</span><span class="mlq-kpi-val ${res.symLoss > 1.2 ? 'rose' : 'mint'}">${fmt(res.symLoss, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Mean Diag P(i=j)</span><span class="mlq-kpi-val ${res.diagProb > 0.7 ? 'mint' : 'amber'}">${(res.diagProb * 100).toFixed(1)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (st.falseNeg ? 'warn' : res.diagProb > 0.75 ? 'ok' : '');
      note.innerHTML = st.falseNeg
        ? `<strong>False Negative Penalty Active:</strong> Off-diagonal pair <code>(dog, cat)</code> shares high similarity, so single-positive InfoNCE pushes true matches apart (diagonal prob drops to <strong>${(res.diagProb * 100).toFixed(1)}%</strong>). Fix: use multi-positive SigLIP / soft-target BCE loss.`
        : `Dividing cosine similarity by <strong>τ = ${fmt(st.tau, 2)}</strong> (logit scale <code>1/τ = ${fmt(1 / st.tau, 1)}</code>) controls softmax sharpness. Very large τ flattens probabilities toward uniform <code>1/N = ${(100 / N).toFixed(1)}%</code>; very small τ focuses gradients almost exclusively on the hardest negative.`;
    }

    tSlider.addEventListener('input', () => { st.tau = parseFloat(tSlider.value); render(); });
    nSlider.addEventListener('input', () => { st.noise = parseFloat(nSlider.value); render(); });
    body.querySelector('#cl-v-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-v]');
      if (!btn) return;
      st.view = btn.dataset.v;
      body.querySelectorAll('#cl-v-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    btnFn.addEventListener('click', () => { st.falseNeg = !st.falseNeg; render(); });
    body.querySelector('#cl-opt').addEventListener('click', () => { st.tau = 0.07; tSlider.value = '0.07'; render(); });
    render();
  }

  /* =========================================================================
   * 17. LEAKAGE (Causal Attention Mask & Decoder Leakage Inspector)
   * ========================================================================= */
  function labLeakage(host) {
    const body = makeShell(
      host,
      'Decoder Audit Lab',
      'Causal Attention Mask & Decoder Leakage Inspector',
      'Toggle three classic transformer masking bugs on a 6-token sequence to watch leaked future and padding cells light up in crimson with exact PyTorch fixes.'
    );

    const tokens = ['The', 'cat', 'sat', 'down', '<PAD>', '<PAD>'];
    const isPad = [false, false, false, false, true, true];
    // Deterministic pre-mask attention logits
    const rawLogits = [
      [1.4, 0.8, 0.5, 0.4, 0.7, 0.6],
      [0.9, 1.5, 1.1, 0.6, 0.7, 0.6],
      [0.6, 1.0, 1.6, 1.2, 0.8, 0.7],
      [0.5, 0.7, 1.1, 1.7, 0.9, 0.8],
      [0.3, 0.3, 0.4, 0.4, 1.0, 0.9],
      [0.2, 0.3, 0.3, 0.4, 0.9, 1.0]
    ];

    const st = {
      noTriu: true,
      padLeak: true,
      kvOffByOne: false,
      selected: null
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="lk-mat-svg"></div>
        <div class="mlq-lab-stage" style="display:flex;flex-direction:column;gap:10px">
          <div style="font-size:11px;font-weight:800;color:${C.muted};letter-spacing:.03em">EXACT PYTORCH FIX PREVIEW</div>
          <pre class="mlq-fix-pre" id="lk-fix-code"></pre>
          <div id="lk-cell-info" style="font-size:12.5px;color:${C.ink};background:#fff;border:1px solid #e2e4f2;border-radius:10px;padding:9px 11px"></div>
        </div>
      </div>
      <div class="mlq-chip-row">
        <button class="mlq-chip on" type="button" id="lk-b1"><i class="mlq-chip-dot"></i>Missing upper-triangular mask</button>
        <button class="mlq-chip on" type="button" id="lk-b2"><i class="mlq-chip-dot"></i>Padding tokens leaking into softmax</button>
        <button class="mlq-chip" type="button" id="lk-b3"><i class="mlq-chip-dot"></i>KV-cache decode offset off-by-one</button>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn mint" type="button" id="lk-fix-all">Fix All Bugs (Clean Causal)</button>
        <button class="mlq-btn" type="button" id="lk-all-bugs">Enable All 3 Bugs</button>
      </div>
      <div class="mlq-lab-kpis" id="lk-kpis"></div>
      <div class="mlq-lab-note" id="lk-note"></div>
    `;

    const matWrap = body.querySelector('#lk-mat-svg');
    const fixCode = body.querySelector('#lk-fix-code');
    const cellInfo = body.querySelector('#lk-cell-info');
    const kpis = body.querySelector('#lk-kpis');
    const note = body.querySelector('#lk-note');
    const b1 = body.querySelector('#lk-b1');
    const b2 = body.querySelector('#lk-b2');
    const b3 = body.querySelector('#lk-b3');

    function render() {
      b1.classList.toggle('on', st.noTriu);
      b2.classList.toggle('on', st.padLeak);
      b3.classList.toggle('on', st.kvOffByOne);

      const N = tokens.length;
      const attn = [];
      const leakedFuture = [];
      const leakedPad = [];
      const masked = [];

      let leakedCount = 0;
      let futureMass = 0;
      let padMass = 0;
      let activeRows = 0;

      for (let i = 0; i < N; i++) {
        const rowMask = new Array(N).fill(false);
        for (let j = 0; j < N; j++) {
          // Legal causal boundary is j <= i (and !isPad[j])
          let isMasked = false;
          if (!st.noTriu) {
            const boundary = st.kvOffByOne ? i + 1 : i; // off-by-one lets query i peek at key i+1!
            if (j > boundary) isMasked = true;
          }
          if (!st.padLeak && isPad[j]) {
            isMasked = true;
          }
          rowMask[j] = isMasked;
        }
        masked.push(rowMask);

        const vals = rawLogits[i].map((v, j) => rowMask[j] ? -Infinity : v);
        const mx = Math.max(...vals);
        const ex = vals.map(v => Number.isFinite(v) ? Math.exp(v - mx) : 0);
        const sm = ex.reduce((a, b) => a + b, 0) || 1;
        const probs = ex.map(e => e / sm);
        attn.push(probs);

        const lf = new Array(N).fill(false);
        const lp = new Array(N).fill(false);
        if (!isPad[i]) activeRows++;
        for (let j = 0; j < N; j++) {
          if (probs[j] > 1e-4) {
            if (!isPad[i] && j > i && !isPad[j]) {
              lf[j] = true; leakedCount++; futureMass += probs[j];
            } else if (!isPad[i] && isPad[j]) {
              lp[j] = true; leakedCount++; padMass += probs[j];
            }
          }
        }
        leakedFuture.push(lf);
        leakedPad.push(lp);
      }

      const avgFuturePct = (futureMass / activeRows) * 100;
      const avgPadPct = (padMass / activeRows) * 100;

      // Render clickable 6x6 SVG matrix
      const W1 = 336, H1 = 276, ox = 60, oy = 48, cell = 34;
      let gridSvg = '';
      for (let j = 0; j < N; j++) {
        gridSvg += `<text x="${ox + j * cell + cell / 2}" y="${oy - 9}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${isPad[j] ? C.roseDark : C.muted}">${safeEsc(tokens[j])}</text>`;
      }
      for (let i = 0; i < N; i++) {
        gridSvg += `<text x="${ox - 7}" y="${oy + i * cell + cell / 2 + 3.5}" text-anchor="end" font-size="9.5" font-weight="800" fill="${isPad[i] ? C.muted : C.ink}">${safeEsc(tokens[i])}</text>`;
        for (let j = 0; j < N; j++) {
          const p = attn[i][j];
          const isLeak = leakedFuture[i][j] || leakedPad[i][j];
          const isM = masked[i][j];
          const isSel = st.selected && st.selected[0] === i && st.selected[1] === j;
          let fill = '#eceef7';
          let txt = '−∞';
          let txCol = '#8c91ad';
          if (!isM) {
            txt = (p * 100).toFixed(0) + '%';
            if (isLeak) {
              fill = `rgba(228,83,135,${(0.38 + clamp(p * 1.4, 0, 0.60)).toFixed(2)})`;
              txCol = '#fff';
            } else if (isPad[i]) {
              fill = '#eef0f8';
              txCol = '#7b809e';
            } else {
              fill = `rgba(105,68,235,${(0.16 + clamp(p * 1.15, 0, 0.80)).toFixed(2)})`;
              txCol = p > 0.35 ? '#fff' : C.ink;
            }
          }
          const x = ox + j * cell, y = oy + i * cell;
          gridSvg += `<g data-cell="${i},${j}" style="cursor:pointer">
            <rect x="${x}" y="${y}" width="${cell - 2}" height="${cell - 2}" rx="5" fill="${fill}" stroke="${isSel ? C.ink : isLeak ? C.roseDark : '#d6d9ec'}" stroke-width="${isSel ? 2.4 : isLeak ? 1.8 : 1}"/>
            <text x="${x + cell / 2 - 1}" y="${y + cell / 2 + 3}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${txCol}">${txt}</text>
          </g>`;
        }
      }

      matWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="6 by 6 causal attention weight matrix showing leaked future and padding cells">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">6×6 ATTENTION MATRIX (CLICK ANY CELL TO INSPECT)</text>
        ${gridSvg}
        <text x="${ox + (N * cell) / 2}" y="${H1 - 8}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${C.muted}">Rows = Queries (i), Cols = Keys (j) | Crimson = Illegal Leak</text>
      </svg>`;

      // Wire cell clicks
      matWrap.querySelectorAll('g[data-cell]').forEach(g => {
        g.addEventListener('click', () => {
          const [ci, cj] = g.dataset.cell.split(',').map(Number);
          st.selected = [ci, cj];
          render();
        });
      });

      // Dynamic fix preview code
      const fixLines = [];
      if (st.noTriu || st.kvOffByOne) {
        fixLines.push('# 1. Exact causal mask supporting KV-cache offset past_len');
        fixLines.push('q_pos = torch.arange(past_len, past_len + T, device=x.device)[:, None]');
        fixLines.push('k_pos = torch.arange(0, S, device=x.device)[None, :]');
        fixLines.push('causal_mask = k_pos <= q_pos  # True where allowed');
        fixLines.push("scores = scores.masked_fill(~causal_mask, float('-inf'))");
      }
      if (st.padLeak) {
        fixLines.push('# 2. Mask padding keys BEFORE softmax');
        fixLines.push("scores = scores.masked_fill(~key_pad_mask[:, None, None, :], float('-inf'))");
      }
      if (!fixLines.length) {
        fixLines.push('# Clean causal + padding-safe attention!');
        fixLines.push('out = F.scaled_dot_product_attention(');
        fixLines.push('    q, k, v, attn_mask=combined_mask, dropout_p=0.0');
        fixLines.push(')');
        fixLines.push('# Regression test: perturb x[:, t+1:] -> assert logits[:, :t+1] identical!');
      }
      fixCode.textContent = fixLines.join('\n');

      if (st.selected) {
        const [si, sj] = st.selected;
        const p = attn[si][sj];
        const statusTxt = leakedFuture[si][sj]
          ? `<strong style="color:${C.roseDark}">FUTURE LEAK!</strong> Query <code>${safeEsc(tokens[si])}</code> (pos ${si}) attends <strong>${(p * 100).toFixed(1)}%</strong> to future key <code>${safeEsc(tokens[sj])}</code> (pos ${sj}).`
          : leakedPad[si][sj]
            ? `<strong style="color:${C.roseDark}">PADDING LEAK!</strong> Query <code>${safeEsc(tokens[si])}</code> wastes <strong>${(p * 100).toFixed(1)}%</strong> softmax mass on <code>&lt;PAD&gt;</code>.`
            : masked[si][sj]
              ? `<strong style="color:${C.mintDark}">Properly Masked (−∞ → 0%).</strong>`
              : `<strong style="color:${C.purpleDark}">Valid Causal Edge:</strong> Query <code>${safeEsc(tokens[si])}</code> attends <strong>${(p * 100).toFixed(1)}%</strong> to past/self key <code>${safeEsc(tokens[sj])}</code>.`;
        cellInfo.innerHTML = statusTxt;
      } else {
        cellInfo.innerHTML = `Click any matrix cell to inspect <code>(query i, key j)</code>. Valid tokens are <code>[0..3]</code>; indices <code>4, 5</code> are <code>&lt;PAD&gt;</code>.`;
      }

      const pass = leakedCount === 0;
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Leaked Cells</span><span class="mlq-kpi-val ${pass ? 'mint' : 'rose'}">${leakedCount}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Future Mass Leaked</span><span class="mlq-kpi-val ${avgFuturePct > 0 ? 'rose' : 'mint'}">${fmt(avgFuturePct, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Pad Mass Leaked</span><span class="mlq-kpi-val ${avgPadPct > 0 ? 'rose' : 'mint'}">${fmt(avgPadPct, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Perturb Future Test</span><span class="mlq-kpi-val ${pass ? 'mint' : 'rose'}">${pass ? 'PASS' : 'FAIL'}</span></div>
      `;

      note.className = 'mlq-lab-note ' + (pass ? 'ok' : 'danger');
      note.innerHTML = pass
        ? `<strong>Regression test PASSED:</strong> Zero future or padding leakage! Perturbing tokens <code>j &gt; i</code> (with dropout=0, cache off) leaves prefix logits <code>logits[:, :i+1]</code> bit-for-bit invariant.`
        : `<strong>Leakage detected (${leakedCount} illegal cells):</strong> ${st.noTriu ? 'Missing upper-triangular mask leaks future tokens. ' : ''}${st.kvOffByOne ? 'KV-cache off-by-one lets query i peek at key i+1. ' : ''}${st.padLeak ? 'Unmasked &lt;PAD&gt; keys steal softmax mass from real context.' : ''}`;
    }

    b1.addEventListener('click', () => { st.noTriu = !st.noTriu; render(); });
    b2.addEventListener('click', () => { st.padLeak = !st.padLeak; render(); });
    b3.addEventListener('click', () => {
      st.kvOffByOne = !st.kvOffByOne;
      if (st.kvOffByOne) st.noTriu = false; // make off-by-one clearly visible
      render();
    });
    body.querySelector('#lk-fix-all').addEventListener('click', () => { st.noTriu = false; st.padLeak = false; st.kvOffByOne = false; render(); });
    body.querySelector('#lk-all-bugs').addEventListener('click', () => { st.noTriu = true; st.padLeak = true; st.kvOffByOne = true; render(); });
    render();
  }

  /* =========================================================================
   * 18. WORKERS (Concurrent Reward Workers & 429/Timeout Backoff Simulator)
   * ========================================================================= */
  function labWorkers(host) {
    const body = makeShell(
      host,
      'Async Concurrency Simulator',
      'Concurrent Reward Workers & 429/Timeout Backoff',
      'Tune semaphore concurrency C, upstream rate limit, and per-call timeout to inspect 429 retry storms, exponential backoff + jitter recovery, and p99 latency.'
    );

    const st = {
      C: 8,
      rate: 8,
      timeout: 1.6,
      backoff: true,
      cursorT: 6.0,
      playing: false
    };

    let timer = null;
    function stopPlay() {
      st.playing = false;
      if (timer) { clearInterval(timer); timer = null; }
      const b = body.querySelector('#wk-play');
      if (b) b.textContent = 'Play Timeline';
    }
    addCleanup(stopPlay);

    body.innerHTML = `
      <div class="mlq-lab-stage" id="wk-svg-wrap"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.mint}"></i>200 OK (Scored)</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Exp Backoff + Jitter</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>429 Throttled</span>
        <span><i class="mlq-dot" style="background:#7f1d1d"></i>Timeout (Fallback)</span>
      </div>
      <div class="mlq-lab-kpis" id="wk-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Semaphore Concurrency (C)</span><code id="wk-c-val">8</code></span>
          <input type="range" id="wk-c" min="1" max="32" step="1" value="8" aria-label="Worker concurrency semaphore C">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Upstream Rate Limit (req/s)</span><code id="wk-r-val">8 req/s</code></span>
          <input type="range" id="wk-r" min="2" max="24" step="1" value="8" aria-label="Upstream rate limit">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Per-Call Timeout</span><code id="wk-t-val">1.6 s</code></span>
          <input type="range" id="wk-t" min="0.4" max="4.0" step="0.2" value="1.6" aria-label="Per-call timeout in seconds">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="wk-step">Step +0.5s</button>
        <button class="mlq-btn mint" type="button" id="wk-play">Play Timeline</button>
        <button class="mlq-chip ok-on" type="button" id="wk-bo"><i class="mlq-chip-dot"></i>Exp Backoff + Full Jitter</button>
        <button class="mlq-btn" type="button" id="wk-herd">Thundering Herd</button>
      </div>
      <div class="mlq-lab-note" id="wk-note"></div>
    `;

    const svgWrap = body.querySelector('#wk-svg-wrap');
    const kpis = body.querySelector('#wk-kpis');
    const note = body.querySelector('#wk-note');
    const cSlider = body.querySelector('#wk-c');
    const rSlider = body.querySelector('#wk-r');
    const tSlider = body.querySelector('#wk-t');
    const btnBo = body.querySelector('#wk-bo');
    const btnPlay = body.querySelector('#wk-play');

    function simulate() {
      const rng = mulberry32(20261229);
      const N = 32;
      const lanes = Math.min(8, st.C);
      const laneFree = new Array(st.C).fill(0);
      // Token-bucket upstream capacity (bucket size = max(2, rate * 0.5))
      const minGap = 1 / st.rate;
      let nextTokenAt = 0;
      const segs = [];
      let totalCalls = 0, throttleCount = 0, okCount = 0, timeoutCount = 0;
      const latencies = [];

      for (let j = 0; j < N; j++) {
        // Pick earliest free semaphore slot
        let slot = 0;
        for (let s = 1; s < st.C; s++) {
          if (laneFree[s] < laneFree[slot]) slot = s;
        }
        const jobStart = laneFree[slot];
        let t = jobStart;
        let done = false;
        let attempt = 0;
        const laneVis = slot % lanes;

        while (!done && attempt < 6) {
          totalCalls++;
          // Congestion factor when C > rate * 0.9
          const callLat = 0.22 + rng() * 0.32 + (rng() < 0.14 ? 0.55 : 0) + Math.max(0, (st.C - st.rate) * 0.015);
          const canAdmit = t + 0.08 >= nextTokenAt;

          if (!canAdmit) {
            throttleCount++;
            const hitEnd = t + 0.08;
            if (hitEnd - jobStart >= st.timeout) {
              segs.push({ lane: laneVis, t0: t, t1: jobStart + st.timeout, type: 'timeout' });
              t = jobStart + st.timeout;
              timeoutCount++;
              done = true;
              break;
            }
            segs.push({ lane: laneVis, t0: t, t1: hitEnd, type: '429' });
            const wait = st.backoff
              ? Math.min(1.6, 0.16 * Math.pow(2, attempt)) * (0.25 + 0.75 * rng())
              : 0.05; // tight hammer retry without backoff
            const boEnd = Math.min(jobStart + st.timeout, hitEnd + wait);
            if (boEnd > hitEnd + 0.01) {
              segs.push({ lane: laneVis, t0: hitEnd, t1: boEnd, type: 'backoff' });
            }
            t = boEnd;
            if (t - jobStart >= st.timeout - 1e-6) {
              timeoutCount++;
              done = true;
              break;
            }
            attempt++;
          } else {
            nextTokenAt = Math.max(t, nextTokenAt) + minGap;
            const endT = t + callLat;
            if (endT - jobStart > st.timeout) {
              segs.push({ lane: laneVis, t0: t, t1: jobStart + st.timeout, type: 'timeout' });
              t = jobStart + st.timeout;
              timeoutCount++;
              done = true;
            } else {
              segs.push({ lane: laneVis, t0: t, t1: endT, type: 'ok' });
              t = endT;
              okCount++;
              latencies.push((t - jobStart) * 1000);
              done = true;
            }
          }
        }
        if (!done) {
          timeoutCount++;
        }
        laneFree[slot] = t + 0.02;
      }

      const maxT = Math.max(2.5, Math.min(10, Math.max(...segs.map(s => s.t1), 2.5)));
      latencies.sort((a, b) => a - b);
      const p99 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.99))] : st.timeout * 1000;
      const goodput = okCount / Math.max(0.5, maxT);
      const rate429 = totalCalls ? (throttleCount / totalCalls) * 100 : 0;
      const toPct = (timeoutCount / N) * 100;
      return { segs, lanes, maxT, p99, goodput, rate429, toPct, okCount, N };
    }

    function render() {
      body.querySelector('#wk-c-val').textContent = String(st.C);
      body.querySelector('#wk-r-val').textContent = `${st.rate} req/s`;
      body.querySelector('#wk-t-val').textContent = `${fmt(st.timeout, 1)} s`;
      btnBo.classList.toggle('ok-on', st.backoff);

      const sim = simulate();
      if (st.cursorT > sim.maxT) st.cursorT = sim.maxT;
      const W = 640, H = 228, pL = 56, pR = 18, pT = 26, pB = 30;
      const plotW = W - pL - pR;
      const laneH = (H - pT - pB) / sim.lanes;
      const xOf = t => pL + clamp(t / sim.maxT, 0, 1) * plotW;

      let rows = '';
      for (let l = 0; l < sim.lanes; l++) {
        const y = pT + l * laneH;
        rows += `<rect x="${pL}" y="${(y + 2).toFixed(1)}" width="${plotW}" height="${Math.max(10, laneH - 4).toFixed(1)}" rx="4" fill="#eef0f8"/>`;
        rows += `<text x="${pL - 7}" y="${(y + laneH / 2 + 3.5).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="800" fill="${C.muted}">Slot ${l + 1}</text>`;
      }

      const colorOf = { ok: C.mint, backoff: C.amber, '429': C.rose, timeout: '#7f1d1d' };
      let bars = '';
      sim.segs.forEach(s => {
        if (s.t0 > st.cursorT) return;
        const x0 = xOf(s.t0);
        const x1 = xOf(Math.min(s.t1, st.cursorT));
        const w = Math.max(2.5, x1 - x0 - 0.8);
        const y = pT + s.lane * laneH + 3;
        const h = Math.max(8, laneH - 6);
        bars += `<rect x="${x0.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${colorOf[s.type]}"/>`;
      });

      const curX = xOf(st.cursorT);
      let ticks = '';
      for (let i = 0; i <= 5; i++) {
        const tv = (i / 5) * sim.maxT;
        const tx = xOf(tv);
        ticks += `<line x1="${tx.toFixed(1)}" y1="${pT}" x2="${tx.toFixed(1)}" y2="${H - pB}" stroke="#dfe2f1" stroke-dasharray="2 3"/>`;
        ticks += `<text x="${tx.toFixed(1)}" y="${H - 11}" text-anchor="middle" font-size="9.5" fill="${C.muted}">${fmt(tv, 1)}s</text>`;
      }

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Concurrent reward worker lanes showing 200 OK, 429 throttles, backoff, and timeouts">
        <text x="14" y="16" font-size="10.5" font-weight="800" fill="${C.muted}">ASYNC SEMAPHORE LANES (${sim.lanes} of ${st.C} shown | t = ${fmt(st.cursorT, 1)}s / ${fmt(sim.maxT, 1)}s)</text>
        ${rows}
        ${ticks}
        ${bars}
        <line x1="${curX.toFixed(1)}" y1="${pT - 2}" x2="${curX.toFixed(1)}" y2="${H - pB + 2}" stroke="${C.purple}" stroke-width="2"/>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Goodput</span><span class="mlq-kpi-val mint">${fmt(sim.goodput, 1)} req/s</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">429 Throttle Rate</span><span class="mlq-kpi-val ${sim.rate429 > 25 ? 'rose' : sim.rate429 > 8 ? 'amber' : 'mint'}">${fmt(sim.rate429, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">p99 Latency</span><span class="mlq-kpi-val purple">${Math.round(sim.p99)} ms</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Timeout Rate</span><span class="mlq-kpi-val ${sim.toPct > 15 ? 'rose' : 'mint'}">${fmt(sim.toPct, 1)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (sim.rate429 > 35 || sim.toPct > 25 ? 'danger' : sim.rate429 > 12 ? 'warn' : 'ok');
      note.innerHTML = !st.backoff && sim.rate429 > 20
        ? `<strong>Retry Storm!</strong> Without backoff + jitter, ${st.C} workers hammer the ${st.rate} req/s judge immediately on 429 (${fmt(sim.rate429, 1)}% throttled, ${fmt(sim.toPct, 1)}% timed out). Enable <strong>Exp Backoff + Full Jitter</strong> and bound semaphore <code>C</code>!`
        : sim.toPct > 20
          ? `<strong>Tight Timeout (${fmt(st.timeout, 1)}s):</strong> ${fmt(sim.toPct, 1)}% of reward calls hit timeout and fall back to partial-failure policy. Remember: start the timeout when work begins (not while queued behind the semaphore) and never silently impute 0 for an essential judge!`
          : `<strong>Healthy Concurrency:</strong> Semaphore <code>C=${st.C}</code> against ${st.rate} req/s achieves <strong>${fmt(sim.goodput, 1)} req/s</strong> goodput (${sim.okCount}/${sim.N} scored) with p99 = <strong>${Math.round(sim.p99)} ms</strong>.`;
    }

    cSlider.addEventListener('input', () => { st.C = parseInt(cSlider.value, 10); st.cursorT = 10; render(); });
    rSlider.addEventListener('input', () => { st.rate = parseInt(rSlider.value, 10); st.cursorT = 10; render(); });
    tSlider.addEventListener('input', () => { st.timeout = parseFloat(tSlider.value); st.cursorT = 10; render(); });
    btnBo.addEventListener('click', () => { st.backoff = !st.backoff; st.cursorT = 10; render(); });
    body.querySelector('#wk-step').addEventListener('click', () => {
      stopPlay();
      const sim = simulate();
      st.cursorT = st.cursorT >= sim.maxT - 0.05 ? 0.5 : Math.min(sim.maxT, st.cursorT + 0.5);
      render();
    });
    btnPlay.addEventListener('click', () => {
      if (st.playing) { stopPlay(); return; }
      const sim = simulate();
      if (isQuiet()) { st.cursorT = sim.maxT; render(); return; }
      st.playing = true;
      if (st.cursorT >= sim.maxT - 0.05) st.cursorT = 0.2;
      btnPlay.textContent = 'Pause';
      timer = setInterval(() => {
        const cur = simulate();
        st.cursorT += 0.25;
        if (st.cursorT >= cur.maxT) {
          st.cursorT = cur.maxT;
          stopPlay();
        }
        render();
      }, 180);
    });
    body.querySelector('#wk-herd').addEventListener('click', () => {
      stopPlay();
      st.C = 28; st.rate = 6; st.timeout = 1.4; st.backoff = false; st.cursorT = 10;
      cSlider.value = '28'; rSlider.value = '6'; tSlider.value = '1.4';
      render();
    });

    render();
  }

  /* =========================================================================
   * 19. RAG (Hybrid RAG: BM25 + Dense RRF & Cross-Encoder Reranking Lab)
   * ========================================================================= */
  function labRag(host) {
    const body = makeShell(
      host,
      'Retrieval & Ranking Lab',
      'Hybrid RAG: BM25 + Dense RRF & Cross-Encoder Reranking',
      'Switch between exact-code, semantic, and mixed queries. Tune RRF constant k, dense/sparse blend, and cross-encoder reranking to measure Recall@3 and MRR lift.'
    );

    const presets = {
      code: {
        label: 'Exact Error Code',
        query: 'CUDA_ERROR_ILLEGAL_ADDRESS in FlashAttn-2 kv_cache',
        docs: [
          { id: 'D1', title: 'FlashAttn-2 kv_cache stride bug (CUDA_ERROR_ILLEGAL_ADDRESS)', rel: true, bm25: 18.4, dense: 0.62, ce: 0.97 },
          { id: 'D2', title: 'Fix illegal address when paged kv_cache block_table overflows', rel: true, bm25: 15.9, dense: 0.68, ce: 0.94 },
          { id: 'D3', title: 'CUDA_ERROR_ILLEGAL_ADDRESS triage checklist for custom kernels', rel: true, bm25: 14.2, dense: 0.54, ce: 0.88 },
          { id: 'D4', title: 'Intro to GPU memory hierarchy and HBM bandwidth', rel: false, bm25: 4.1, dense: 0.84, ce: 0.24 },
          { id: 'D5', title: 'Attention caching patterns in modern LLM serving', rel: false, bm25: 5.8, dense: 0.86, ce: 0.36 },
          { id: 'D6', title: 'PyTorch CUDA out-of-memory allocator tuning guide', rel: false, bm25: 7.2, dense: 0.81, ce: 0.31 }
        ]
      },
      semantic: {
        label: 'Semantic Concept',
        query: 'why autoregressive models lose accuracy over very long contexts',
        docs: [
          { id: 'D1', title: 'Lost in the Middle: U-shaped retrieval recall across context windows', rel: true, bm25: 4.2, dense: 0.93, ce: 0.96 },
          { id: 'D2', title: 'RoPE base frequency extrapolation & attention sink entropy drift', rel: true, bm25: 3.9, dense: 0.89, ce: 0.92 },
          { id: 'D3', title: 'Needle-in-a-Haystack failure modes in 128k decoder Transformers', rel: true, bm25: 5.1, dense: 0.86, ce: 0.89 },
          { id: 'D4', title: 'Evaluating model accuracy on short-context GLUE benchmarks', rel: false, bm25: 13.6, dense: 0.56, ce: 0.22 },
          { id: 'D5', title: 'Autoregressive decoding latency vs batch size scaling', rel: false, bm25: 12.8, dense: 0.59, ce: 0.27 },
          { id: 'D6', title: 'Why loss curves plateau during very long training runs', rel: false, bm25: 11.4, dense: 0.52, ce: 0.19 }
        ]
      },
      mixed: {
        label: 'Mixed Technical',
        query: 'RMSNorm BF16 variance underflow vs LayerNorm stability',
        docs: [
          { id: 'D1', title: 'FP32 upcast inside RMSNorm prevents BF16 mantissa variance drift', rel: true, bm25: 13.2, dense: 0.88, ce: 0.98 },
          { id: 'D2', title: 'Comparing LayerNorm vs RMSNorm gradient norms in 70B pretraining', rel: true, bm25: 14.8, dense: 0.77, ce: 0.91 },
          { id: 'D3', title: 'Numerical precision pitfalls: BF16 7-bit significand in reductions', rel: true, bm25: 8.6, dense: 0.90, ce: 0.93 },
          { id: 'D4', title: 'RMSNorm Triton kernel speed benchmarks (no accuracy analysis)', rel: false, bm25: 15.4, dense: 0.61, ce: 0.34 },
          { id: 'D5', title: 'BF16 mixed precision overview for vision backbones', rel: false, bm25: 11.1, dense: 0.82, ce: 0.28 },
          { id: 'D6', title: 'BatchNorm vs GroupNorm stability on small mini-batches', rel: false, bm25: 7.4, dense: 0.79, ce: 0.21 }
        ]
      }
    };

    const st = {
      preset: 'mixed',
      k: 60,
      denseW: 0.50,
      rerank: true
    };

    body.innerHTML = `
      <div class="mlq-lab-actions" style="margin-top:0;margin-bottom:10px">
        <span class="mlq-seg" id="rag-q-seg" role="group" aria-label="Query preset">
          <button type="button" data-q="code">Exact Error Code</button>
          <button type="button" data-q="semantic">Semantic Concept</button>
          <button type="button" data-q="mixed" class="active">Mixed Technical</button>
        </span>
        <button class="mlq-chip ok-on" type="button" id="rag-ce"><i class="mlq-chip-dot"></i>Cross-Encoder Reranker</button>
      </div>
      <div style="font-size:12.5px;color:${C.ink};background:#f0ecff;border:1px solid #d7cdfc;border-radius:10px;padding:7px 11px;margin-bottom:12px">
        <strong>Query:</strong> <code id="rag-q-text" style="color:${C.purpleDark};font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace"></code>
      </div>
      <div class="mlq-lab-grid3" id="rag-lists"></div>
      <div class="mlq-lab-stage" id="rag-svg-wrap" style="margin-top:12px"></div>
      <div class="mlq-lab-kpis" id="rag-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>RRF Smoothing Constant (k)</span><code id="rag-k-val">60</code></span>
          <input type="range" id="rag-k" min="10" max="100" step="5" value="60" aria-label="RRF constant k">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Dense vs Sparse Blend (α)</span><code id="rag-w-val">50% Dense / 50% BM25</code></span>
          <input type="range" id="rag-w" min="0.00" max="1.00" step="0.05" value="0.50" aria-label="Dense versus sparse weight">
        </label>
      </div>
      <div class="mlq-lab-note" id="rag-note"></div>
    `;

    const listsWrap = body.querySelector('#rag-lists');
    const svgWrap = body.querySelector('#rag-svg-wrap');
    const kpis = body.querySelector('#rag-kpis');
    const note = body.querySelector('#rag-note');
    const qText = body.querySelector('#rag-q-text');
    const kSlider = body.querySelector('#rag-k');
    const wSlider = body.querySelector('#rag-w');
    const btnCe = body.querySelector('#rag-ce');

    function evalMetrics(list) {
      const totalRel = list.filter(d => d.rel).length || 1;
      const top3Rel = list.slice(0, 3).filter(d => d.rel).length;
      const recall3 = top3Rel / totalRel;
      let mrr = 0;
      for (let i = 0; i < list.length; i++) {
        if (list[i].rel) { mrr = 1 / (i + 1); break; }
      }
      return { recall3, mrr };
    }

    function renderCol(title, list, scoreFn, badgeColor) {
      const m = evalMetrics(list);
      const rows = list.map((d, idx) => `
        <div class="mlq-rank-item ${d.rel ? 'rel' : ''}">
          <span class="mlq-rank-num">${idx + 1}</span>
          <div class="mlq-rank-body">
            <span class="mlq-rank-title">${safeEsc(d.title)}</span>
            <span class="mlq-rank-meta">${safeEsc(d.id)} · ${safeEsc(scoreFn(d))}${d.rel ? ' · ★ relevant' : ''}</span>
          </div>
        </div>
      `).join('');
      return `<div class="mlq-rank-col">
        <div class="mlq-rank-head">
          <span>${safeEsc(title)}</span>
          <span style="font-size:11px;color:${badgeColor}">R@3 ${(m.recall3 * 100).toFixed(0)}%</span>
        </div>
        ${rows}
      </div>`;
    }

    function render() {
      const p = presets[st.preset];
      qText.textContent = p.query;
      body.querySelector('#rag-k-val').textContent = String(st.k);
      body.querySelector('#rag-w-val').textContent = `${Math.round(st.denseW * 100)}% Dense / ${Math.round((1 - st.denseW) * 100)}% BM25`;
      btnCe.classList.toggle('ok-on', st.rerank);

      const bm25List = [...p.docs].sort((a, b) => b.bm25 - a.bm25);
      const denseList = [...p.docs].sort((a, b) => b.dense - a.dense);
      const bmRank = Object.fromEntries(bm25List.map((d, i) => [d.id, i + 1]));
      const dnRank = Object.fromEntries(denseList.map((d, i) => [d.id, i + 1]));

      const fusedRaw = p.docs.map(d => {
        const rrf = (1 - st.denseW) / (st.k + bmRank[d.id]) + st.denseW / (st.k + dnRank[d.id]);
        return { ...d, rrf };
      }).sort((a, b) => b.rrf - a.rrf);

      const fusedList = st.rerank
        ? [...fusedRaw].sort((a, b) => (b.ce * 0.85 + b.rrf * 10) - (a.ce * 0.85 + a.rrf * 10))
        : fusedRaw;

      const mBm = evalMetrics(bm25List);
      const mDn = evalMetrics(denseList);
      const mFu = evalMetrics(fusedList);

      listsWrap.innerHTML =
        renderCol('1. BM25 Sparse', bm25List, d => `BM25=${fmt(d.bm25, 1)}`, C.purpleDark) +
        renderCol('2. Dense Vector', denseList, d => `cos=${fmt(d.dense, 2)}`, C.blue) +
        renderCol(st.rerank ? '3. RRF + Cross-Enc' : '3. Fused RRF Only', fusedList, d => st.rerank ? `CE=${fmt(d.ce, 2)} (RRF ${fmt(d.rrf * 1000, 1)})` : `RRF=${fmt(d.rrf * 1000, 2)}`, C.mintDark);

      // Comparison bar chart SVG
      const W = 640, H = 132, pL = 134, pR = 26, bW = W - pL - pR;
      const rowsData = [
        { lbl: 'BM25 Sparse', r3: mBm.recall3, mrr: mBm.mrr, col: C.purple },
        { lbl: 'Dense Vector', r3: mDn.recall3, mrr: mDn.mrr, col: C.blue },
        { lbl: st.rerank ? 'RRF + Cross-Encoder' : 'Fused RRF', r3: mFu.recall3, mrr: mFu.mrr, col: C.mint }
      ];
      let bars = '';
      rowsData.forEach((row, i) => {
        const y = 26 + i * 33;
        const wR3 = Math.max(8, row.r3 * (bW * 0.46));
        const wMrr = Math.max(8, row.mrr * (bW * 0.46));
        bars += `<text x="${pL - 8}" y="${y + 14}" text-anchor="end" font-size="10.5" font-weight="800" fill="${C.ink}">${row.lbl}</text>`;
        bars += `<rect x="${pL}" y="${y}" width="${(bW * 0.46).toFixed(1)}" height="18" rx="5" fill="#e9ecf7"/>`;
        bars += `<rect x="${pL}" y="${y}" width="${wR3.toFixed(1)}" height="18" rx="5" fill="${row.col}"/>`;
        bars += `<text x="${(pL + 6).toFixed(1)}" y="${y + 13}" font-size="9.5" font-weight="800" fill="#fff">R@3 ${Math.round(row.r3 * 100)}%</text>`;

        const x2 = pL + bW * 0.52;
        bars += `<rect x="${x2.toFixed(1)}" y="${y}" width="${(bW * 0.46).toFixed(1)}" height="18" rx="5" fill="#e9ecf7"/>`;
        bars += `<rect x="${x2.toFixed(1)}" y="${y}" width="${wMrr.toFixed(1)}" height="18" rx="5" fill="${row.col}" opacity="0.82"/>`;
        bars += `<text x="${(x2 + 6).toFixed(1)}" y="${y + 13}" font-size="9.5" font-weight="800" fill="#fff">MRR ${fmt(row.mrr, 2)}</text>`;
      });

      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Recall at 3 and Mean Reciprocal Rank comparison across BM25, Dense, and Fused RRF">
        <text x="${pL}" y="15" font-size="10.5" font-weight="800" fill="${C.muted}">RECALL@3</text>
        <text x="${(pL + bW * 0.52).toFixed(1)}" y="15" font-size="10.5" font-weight="800" fill="${C.muted}">MEAN RECIPROCAL RANK (MRR)</text>
        ${bars}
      </svg>`;

      const bestSingleR3 = Math.max(mBm.recall3, mDn.recall3);
      const r3Lift = (mFu.recall3 - bestSingleR3) * 100;
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">BM25 R@3 / MRR</span><span class="mlq-kpi-val purple">${(mBm.recall3 * 100).toFixed(0)}% / ${fmt(mBm.mrr, 2)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Dense R@3 / MRR</span><span class="mlq-kpi-val">${(mDn.recall3 * 100).toFixed(0)}% / ${fmt(mDn.mrr, 2)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Fused Recall@3</span><span class="mlq-kpi-val mint">${(mFu.recall3 * 100).toFixed(0)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Fused MRR (Lift)</span><span class="mlq-kpi-val ${r3Lift >= 0 ? 'mint' : 'amber'}">${fmt(mFu.mrr, 2)} (${r3Lift >= 0 ? '+' : ''}${fmt(r3Lift, 0)}pp R@3)</span></div>
      `;

      note.className = 'mlq-lab-note ' + (mFu.recall3 >= 0.99 ? 'ok' : '');
      note.innerHTML = `<strong>Why Hybrid RRF works:</strong> Reciprocal Rank Fusion <code>Σ w_m / (k + rank_m)</code> merges uncalibrated BM25 and cosine scales cleanly without score normalization. Smaller <strong>k=${st.k}</strong> weights #1 hits aggressively, while <strong>Cross-Encoder reranking</strong> applies full query–chunk cross-attention over top candidates to eliminate lexical traps.`;
    }

    body.querySelector('#rag-q-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-q]');
      if (!btn) return;
      st.preset = btn.dataset.q;
      body.querySelectorAll('#rag-q-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    kSlider.addEventListener('input', () => { st.k = parseInt(kSlider.value, 10); render(); });
    wSlider.addEventListener('input', () => { st.denseW = parseFloat(wSlider.value); render(); });
    btnCe.addEventListener('click', () => { st.rerank = !st.rerank; render(); });
    render();
  }

  /* =========================================================================
   * 20. ETA (Asymmetric Pinball Loss & Quantile ETA Lab)
   * ========================================================================= */
  function labEta(host) {
    const body = makeShell(
      host,
      'Probabilistic Forecasting Lab',
      'Asymmetric Pinball Loss & Quantile ETA Optimization',
      'Sweep target quantile τ and late-vs-early customer pain ratio r to watch the optimal ETA shift along a right-skewed delivery distribution.'
    );

    const st = {
      tau: 0.80,
      ratio: 4.0 // late pain / early pain -> optimal tau* = r / (1 + r) = 0.80
    };

    // Precompute right-skewed delivery-time distribution (shifted log-normal + traffic tail, minutes 14..78)
    const gridN = 220;
    const xMin = 14, xMax = 78;
    const dx = (xMax - xMin) / (gridN - 1);
    const xs = [];
    const pdfRaw = [];
    for (let i = 0; i < gridN; i++) {
      const y = xMin + i * dx;
      const u = Math.max(0.5, y - 12);
      const lnPdf = Math.exp(-Math.pow((Math.log(u) - 2.88) / 0.40, 2) / 2) / (u * 0.40 * Math.sqrt(2 * Math.PI));
      const tail = 0.14 * normalPdf(y, 49, 8.5);
      xs.push(y);
      pdfRaw.push(0.86 * lnPdf + tail);
    }
    const area = pdfRaw.reduce((a, b) => a + b, 0) * dx;
    const pdf = pdfRaw.map(v => v / area);
    const cdf = [];
    let acc = 0;
    for (let i = 0; i < gridN; i++) {
      acc += pdf[i] * dx;
      cdf.push(Math.min(1, acc));
    }
    const meanEta = xs.reduce((s, y, i) => s + y * pdf[i] * dx, 0);

    function quantileOf(q) {
      for (let i = 0; i < gridN; i++) {
        if (cdf[i] >= q) return xs[i];
      }
      return xs[gridN - 1];
    }

    function expectedPain(eta, ratio) {
      let cost = 0;
      for (let i = 0; i < gridN; i++) {
        const diff = xs[i] - eta;
        const loss = diff > 0 ? ratio * diff : -diff;
        cost += loss * pdf[i] * dx;
      }
      return cost;
    }

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="eta-pdf-svg"></div>
        <div class="mlq-lab-stage" id="eta-pin-svg"></div>
      </div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Promised ETA (Quantile τ)</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Bayes-Optimal τ* = r/(1+r)</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Late Delivery Tail (y &gt; ETA)</span>
        <span><i class="mlq-dot" style="background:#8d92ad"></i>MSE Mean (${fmt(meanEta, 1)}m)</span>
      </div>
      <div class="mlq-lab-kpis" id="eta-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Target Quantile (τ)</span><code id="eta-t-val">0.80</code></span>
          <input type="range" id="eta-t" min="0.10" max="0.95" step="0.01" value="0.80" aria-label="Target quantile tau">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Late / Early Customer Pain Ratio (r)</span><code id="eta-r-val">4.0 : 1</code></span>
          <input type="range" id="eta-r" min="0.5" max="10.0" step="0.5" value="4.0" aria-label="Late versus early customer pain ratio">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="eta-match">Snap to Bayes-Optimal τ* = r/(1+r)</button>
        <button class="mlq-btn" type="button" id="eta-p50">P50 Median</button>
        <button class="mlq-btn mint" type="button" id="eta-p90">P90 SLA (9:1)</button>
      </div>
      <div class="mlq-lab-note" id="eta-note"></div>
    `;

    const pdfWrap = body.querySelector('#eta-pdf-svg');
    const pinWrap = body.querySelector('#eta-pin-svg');
    const kpis = body.querySelector('#eta-kpis');
    const note = body.querySelector('#eta-note');
    const tSlider = body.querySelector('#eta-t');
    const rSlider = body.querySelector('#eta-r');

    function render() {
      body.querySelector('#eta-t-val').textContent = fmt(st.tau, 2);
      body.querySelector('#eta-r-val').textContent = `${fmt(st.ratio, 1)} : 1`;

      const etaTau = quantileOf(st.tau);
      const tauStar = st.ratio / (1 + st.ratio);
      const etaStar = quantileOf(tauStar);
      const lateRate = (1 - st.tau) * 100;
      const painTau = expectedPain(etaTau, st.ratio);
      const painMean = expectedPain(meanEta, st.ratio);
      const painStar = expectedPain(etaStar, st.ratio);
      const painSavedPct = ((painMean - painTau) / painMean) * 100;

      // Left SVG: Skewed delivery PDF
      const W1 = 340, H1 = 248, pL = 34, pR = 16, pT = 34, pB = 34;
      const maxP = Math.max(...pdf) * 1.15;
      const xOf = y => pL + ((y - xMin) / (xMax - xMin)) * (W1 - pL - pR);
      const yOf = p => pT + (1 - p / maxP) * (H1 - pT - pB);

      const earlyPts = [`${xOf(xMin).toFixed(1)},${yOf(0).toFixed(1)}`];
      const latePts = [];
      let lateStarted = false;
      const linePts = [];
      for (let i = 0; i < gridN; i++) {
        const px = xOf(xs[i]).toFixed(1), py = yOf(pdf[i]).toFixed(1);
        linePts.push(`${px},${py}`);
        if (xs[i] <= etaTau) {
          earlyPts.push(`${px},${py}`);
        } else {
          if (!lateStarted) {
            latePts.push(`${xOf(etaTau).toFixed(1)},${yOf(0).toFixed(1)}`);
            latePts.push(`${xOf(etaTau).toFixed(1)},${py}`);
            lateStarted = true;
          }
          latePts.push(`${px},${py}`);
        }
      }
      earlyPts.push(`${xOf(etaTau).toFixed(1)},${yOf(0).toFixed(1)}`);
      if (latePts.length) latePts.push(`${xOf(xMax).toFixed(1)},${yOf(0).toFixed(1)}`);

      pdfWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="Right-skewed delivery time density with promised quantile ETA marker">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">SKEWED DELIVERY TIME PDF (MINUTES)</text>
        <polygon points="${earlyPts.join(' ')}" fill="${C.mint}" opacity="0.22"/>
        ${latePts.length ? `<polygon points="${latePts.join(' ')}" fill="${C.rose}" opacity="0.34"/>` : ''}
        <polyline points="${linePts.join(' ')}" fill="none" stroke="${C.ink}" stroke-width="2.2"/>
        <line x1="${xOf(meanEta).toFixed(1)}" y1="${pT + 10}" x2="${xOf(meanEta).toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="#8d92ad" stroke-width="1.6" stroke-dasharray="4 3"/>
        <line x1="${xOf(etaStar).toFixed(1)}" y1="${pT + 4}" x2="${xOf(etaStar).toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="${C.amber}" stroke-width="2" stroke-dasharray="5 3"/>
        <line x1="${xOf(etaTau).toFixed(1)}" y1="${pT}" x2="${xOf(etaTau).toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="${C.purple}" stroke-width="2.8"/>
        <rect x="${clamp(xOf(etaTau) - 34, pL, W1 - 76).toFixed(1)}" y="${pT - 2}" width="68" height="17" rx="5" fill="${C.purple}"/>
        <text x="${clamp(xOf(etaTau), pL + 34, W1 - 42).toFixed(1)}" y="${pT + 10}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">ETA ${fmt(etaTau, 1)}m</text>
        <line x1="${pL}" y1="${yOf(0).toFixed(1)}" x2="${W1 - pR}" y2="${yOf(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${xOf(20).toFixed(1)}" y="${H1 - 12}" text-anchor="middle" font-size="9.5" fill="${C.muted}">20m</text>
        <text x="${xOf(40).toFixed(1)}" y="${H1 - 12}" text-anchor="middle" font-size="9.5" fill="${C.muted}">40m</text>
        <text x="${xOf(60).toFixed(1)}" y="${H1 - 12}" text-anchor="middle" font-size="9.5" fill="${C.muted}">60m</text>
        <text x="${xOf(75).toFixed(1)}" y="${H1 - 12}" text-anchor="middle" font-size="9.5" fill="${C.muted}">75m</text>
      </svg>`;

      // Right SVG: Asymmetric Pinball Loss V-Curve rho_tau(e) vs residual e = y - y_hat
      const W2 = 300, H2 = 248, qL = 38, qR = 16, qT = 34, qB = 34;
      const eMin = -20, eMax = 20;
      const maxLoss = 20;
      const xe = e => qL + ((e - eMin) / (eMax - eMin)) * (W2 - qL - qR);
      const yl = v => qT + (1 - clamp(v / maxLoss, 0, 1)) * (H2 - qT - qB);

      const pinLeft = `${xe(eMin).toFixed(1)},${yl((1 - st.tau) * Math.abs(eMin)).toFixed(1)}`;
      const pinMid = `${xe(0).toFixed(1)},${yl(0).toFixed(1)}`;
      const pinRight = `${xe(eMax).toFixed(1)},${yl(st.tau * eMax).toFixed(1)}`;

      const msePts = [];
      for (let e = eMin; e <= eMax; e += 1) {
        msePts.push(`${xe(e).toFixed(1)},${yl(0.045 * e * e).toFixed(1)}`);
      }

      pinWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="Asymmetric pinball loss V-curve versus residual error">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">PINBALL LOSS ρ_τ(y − ŷ) V-CURVE</text>
        <line x1="${xe(0).toFixed(1)}" y1="${qT}" x2="${xe(0).toFixed(1)}" y2="${yl(0).toFixed(1)}" stroke="#cfd3e6" stroke-dasharray="3 3"/>
        <line x1="${qL}" y1="${yl(0).toFixed(1)}" x2="${W2 - qR}" y2="${yl(0).toFixed(1)}" stroke="#d5d8ec"/>
        <polyline points="${msePts.join(' ')}" fill="none" stroke="#b5bad1" stroke-width="1.8" stroke-dasharray="4 3"/>
        <polyline points="${pinLeft} ${pinMid} ${pinRight}" fill="none" stroke="${C.purple}" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="${xe(0).toFixed(1)}" cy="${yl(0).toFixed(1)}" r="4" fill="${C.purple}"/>
        <text x="${xe(-11).toFixed(1)}" y="${Math.max(qT + 14, yl((1 - st.tau) * 11) - 8).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="${C.mintDark}">Early slope −${fmt(1 - st.tau, 2)}</text>
        <text x="${xe(11).toFixed(1)}" y="${Math.max(qT + 14, yl(st.tau * 11) - 8).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="800" fill="${C.roseDark}">Late slope +${fmt(st.tau, 2)}</text>
        <text x="${qL + 4}" y="${H2 - 12}" font-size="9.5" fill="${C.muted}">−20m (Early)</text>
        <text x="${xe(0).toFixed(1)}" y="${H2 - 12}" text-anchor="middle" font-size="9.5" fill="${C.ink}">0</text>
        <text x="${W2 - qR}" y="${H2 - 12}" text-anchor="end" font-size="9.5" fill="${C.muted}">+20m (Late)</text>
      </svg>`;

      const gap = Math.abs(st.tau - tauStar);
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Promised ETA (<span style="text-transform:none">ŷ_τ</span>)</span><span class="mlq-kpi-val purple">${fmt(etaTau, 1)} min</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Late Rate (<span style="text-transform:none">1 − τ</span>)</span><span class="mlq-kpi-val ${lateRate > 25 ? 'rose' : 'mint'}">${fmt(lateRate, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Optimal <span style="text-transform:none">τ* = r/(1+r)</span></span><span class="mlq-kpi-val amber">${fmt(tauStar, 2)} (${fmt(etaStar, 1)}m)</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Customer Pain vs MSE</span><span class="mlq-kpi-val ${painSavedPct >= 0 ? 'mint' : 'rose'}">${fmt(painTau, 1)} (${painSavedPct >= 0 ? '−' : '+'}${fmt(Math.abs(painSavedPct), 1)}%)</span></div>
      `;

      note.className = 'mlq-lab-note ' + (gap < 0.03 ? 'ok' : 'warn');
      note.innerHTML = gap < 0.03
        ? `<strong>Bayes-optimal SLA achieved!</strong> When late minutes hurt <strong>${fmt(st.ratio, 1)}×</strong> more than early minutes, training with Pinball Loss at <strong>τ* = r/(1+r) = ${fmt(tauStar, 2)}</strong> cuts expected customer pain from ${fmt(painMean, 1)} (MSE mean ${fmt(meanEta, 1)}m) down to <strong>${fmt(painStar, 1)}</strong>.`
        : `<strong>Suboptimal quantile (τ=${fmt(st.tau, 2)} vs τ*=${fmt(tauStar, 2)}):</strong> Current expected pain is <strong>${fmt(painTau, 1)}</strong> vs minimum achievable <strong>${fmt(painStar, 1)}</strong> at <code>${fmt(etaStar, 1)} min</code>. Click <em>Snap to Bayes-Optimal τ*</em> to align the loss slope with business pain.`;
    }

    tSlider.addEventListener('input', () => { st.tau = parseFloat(tSlider.value); render(); });
    rSlider.addEventListener('input', () => { st.ratio = parseFloat(rSlider.value); render(); });
    body.querySelector('#eta-match').addEventListener('click', () => {
      st.tau = clamp(Math.round((st.ratio / (1 + st.ratio)) * 100) / 100, 0.10, 0.95);
      tSlider.value = fmt(st.tau, 2);
      render();
    });
    body.querySelector('#eta-p50').addEventListener('click', () => {
      st.tau = 0.50; st.ratio = 1.0; tSlider.value = '0.50'; rSlider.value = '1.0'; render();
    });
    body.querySelector('#eta-p90').addEventListener('click', () => {
      st.tau = 0.90; st.ratio = 9.0; tSlider.value = '0.90'; rSlider.value = '9.0'; render();
    });
    render();
  }

  /* =========================================================================
   * 21. DEBUG-TRANSFORMER (Interactive PyTorch Bug-Hunter Lab!)
   * ========================================================================= */
  function labDebugTransformer(host) {
    const body = makeShell(
      host,
      'OpenAI / Anthropic Coding Screen',
      'Interactive PyTorch Bug-Hunter: CausalSelfAttention.forward()',
      'Click the 4 buggy lines hidden in this 22-line KV-cached RoPE self-attention forward pass. Each click diagnoses the root cause and unlocks the clean diff.'
    );

    const lines = [
      { n: 1, code: 'class CausalSelfAttention(nn.Module):', ok: 'Class definition header is clean.' },
      { n: 2, code: '    def forward(self, x, kv_cache=None):', ok: 'Method signature cleanly accepts optional (k, v) cache.' },
      { n: 3, code: '        B, T, C = x.shape', ok: 'Standard [Batch, SeqLen, ModelDim] unpacking.' },
      { n: 4, code: '        H, D = self.n_head, C // self.n_head', ok: 'Head count H and per-head dimension D are computed cleanly.' },
      { n: 5, code: '        q, k, v = self.qkv(x).chunk(3, dim=-1)', ok: 'Fused QKV projection split into 3 tensors along last dim is valid.' },
      { n: 6, code: '        q = q.view(B, T, H, D).transpose(1, 2)', ok: 'Reshaping q to [B, H, T, D] works cleanly here (qkv output is contiguous).' },
      { n: 7, code: '        k = k.view(B, T, H, D).transpose(1, 2)', ok: 'Reshaping k to [B, H, T, D] matches q layout.' },
      { n: 8, code: '        v = v.view(B, T, H, D).transpose(1, 2)', ok: 'Reshaping v to [B, H, T, D] matches q and k layout.' },
      { n: 9, code: '        past_len = 0 if kv_cache is None else kv_cache[0].size(2)', ok: 'Correctly reads cached sequence length along dim=2 of [B, H, S_past, D].' },
      {
        n: 10,
        code: '        pos = torch.arange(T, device=x.device)',
        bugId: 3,
        bugTitle: 'Bug #3: RoPE positions ignore past_len during KV-cache decode!',
        root: 'During incremental decode (T=1, past_len>0), torch.arange(T) always passes position [0] to RoPE! Every new token is rotated at angle 0, breaking relative offsets against cached keys.',
        fix: 'pos = torch.arange(past_len, past_len + T, device=x.device)'
      },
      { n: 11, code: '        q, k = apply_rope(q, k, pos)', ok: 'Applying RoPE before concatenating k to kv_cache is right—look at line 10 for what pos passed in!' },
      { n: 12, code: '        if kv_cache is not None:', ok: 'Cache guard is valid.' },
      { n: 13, code: '            k = torch.cat([kv_cache[0], k], dim=2)', ok: 'Concatenating cached keys along sequence dim=2 is correct.' },
      { n: 14, code: '            v = torch.cat([kv_cache[1], v], dim=2)', ok: 'Concatenating cached values along sequence dim=2 is correct.' },
      { n: 15, code: '        S = k.size(2)', ok: 'S = past_len + T is the full key/value length.' },
      {
        n: 16,
        code: '        att = q @ k.transpose(-2, -1)',
        bugId: 1,
        bugTitle: 'Bug #1: Missing 1 / math.sqrt(D) attention scaling!',
        root: 'Without dividing by math.sqrt(D), dot-product variance scales as O(D), saturating softmax into near one-hot peaks and causing vanishing gradients.',
        fix: 'att = (q @ k.transpose(-2, -1)) / math.sqrt(D)'
      },
      {
        n: 17,
        code: '        mask = torch.triu(torch.ones(T, S, device=x.device), 1).bool()',
        bugId: 2,
        bugTitle: 'Bug #2: Wrong causal mask diagonal when past_len > 0!',
        root: 'diagonal=1 assumes query 0 sits at key 0. During KV-cache decode (T=1, past_len=50, S=51), triu(..., 1) masks keys 1..50—wiping out almost all cached history! Must use diagonal=past_len + 1.',
        fix: 'mask = torch.triu(torch.ones(T, S, device=x.device, dtype=torch.bool), diagonal=past_len + 1)'
      },
      { n: 18, code: "        att = att.masked_fill(mask, float('-inf'))", ok: "Masking True positions to -inf before softmax is standard (the bug is how mask was built on line 17!)." },
      { n: 19, code: '        probs = F.softmax(att, dim=-1)', ok: 'Softmax along key dimension dim=-1 is correct.' },
      { n: 20, code: '        out = probs @ v', ok: 'Weighted value sum [B, H, T, S] @ [B, H, S, D] -> [B, H, T, D] is correct.' },
      {
        n: 21,
        code: '        out = out.transpose(1, 2).view(B, T, C)',
        bugId: 4,
        bugTitle: 'Bug #4: .transpose(1, 2).view(...) without .contiguous()!',
        root: 'transpose(1, 2) swaps strides without copying memory, so .view(B, T, C) throws RuntimeError: view size is not compatible with input tensor size and stride.',
        fix: 'out = out.transpose(1, 2).contiguous().view(B, T, C)  # or .reshape(B, T, C)'
      },
      { n: 22, code: '        return self.out_proj(out), (k, v)', ok: 'Returning output projection and updated (k, v) cache tuple is clean.' }
    ];

    const st = {
      found: new Set(),
      hintedLine: null,
      lastMiss: null,
      lastFeedback: null,
      clicks: 0,
      showDiff: false
    };

    body.innerHTML = `
      <div class="mlq-lab-kpis" id="dt-kpis" style="margin-top:0"></div>
      <div class="mlq-code-hunter" id="dt-code" role="group" aria-label="Clickable 22-line PyTorch CausalSelfAttention snippet"></div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn primary" type="button" id="dt-diff-btn">Show clean diff</button>
        <button class="mlq-btn" type="button" id="dt-hint-btn">Hint next bug</button>
        <button class="mlq-btn" type="button" id="dt-reset-btn">Reset hunt</button>
      </div>
      <div class="mlq-lab-note" id="dt-feedback"></div>
      <div class="mlq-diff-box" id="dt-diff-box" hidden></div>
    `;

    const kpis = body.querySelector('#dt-kpis');
    const codeWrap = body.querySelector('#dt-code');
    const fb = body.querySelector('#dt-feedback');
    const diffBox = body.querySelector('#dt-diff-box');
    const diffBtn = body.querySelector('#dt-diff-btn');

    function render() {
      const foundCount = st.found.size;
      const done = foundCount === 4;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Bugs Diagnosed</span><span class="mlq-kpi-val ${done ? 'mint' : 'purple'}">${foundCount} / 4</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Lines Inspected</span><span class="mlq-kpi-val">${st.clicks}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Accuracy</span><span class="mlq-kpi-val ${done ? 'mint' : 'amber'}">${st.clicks ? Math.round((foundCount / st.clicks) * 100) + '%' : '—'}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Status</span><span class="mlq-kpi-val ${done ? 'mint' : 'rose'}">${done ? 'ALL 4 FIXED!' : (4 - foundCount) + ' left'}</span></div>
      `;

      codeWrap.innerHTML = lines.map(ln => {
        const isFound = ln.bugId && st.found.has(ln.bugId);
        const isMiss = st.lastMiss === ln.n;
        const isHint = st.hintedLine === ln.n && !isFound;
        const cls = isFound ? 'found' : isMiss ? 'miss' : isHint ? 'hinted' : '';
        const tag = isFound ? `<span class="mlq-ltag ok">BUG #${ln.bugId}</span>` : isHint ? `<span class="mlq-ltag hint">HINT</span>` : '';
        return `<button type="button" class="mlq-cline ${cls}" data-line="${ln.n}"${ln.bugId ? ` data-bug="${ln.bugId}"` : ''}>
          <span class="mlq-lnum">${ln.n}</span>
          <span class="mlq-lcode">${safeEsc(ln.code)}</span>
          ${tag}
        </button>`;
      }).join('');

      codeWrap.querySelectorAll('button.mlq-cline').forEach(btn => {
        btn.addEventListener('click', () => {
          const lnNum = parseInt(btn.dataset.line, 10);
          const item = lines.find(x => x.n === lnNum);
          if (!item) return;
          st.clicks++;
          if (item.bugId) {
            st.found.add(item.bugId);
            st.lastMiss = null;
            if (st.hintedLine === lnNum) st.hintedLine = null;
            st.lastFeedback = {
              kind: 'ok',
              html: `<strong>Bug found on Line ${item.n}! ${safeEsc(item.bugTitle)}</strong><br>${safeEsc(item.root)}<br><strong>Fix:</strong> <code>${safeEsc(item.fix)}</code>`
            };
          } else {
            st.lastMiss = lnNum;
            st.lastFeedback = {
              kind: 'warn',
              html: `<strong>Line ${item.n} is clean:</strong> ${safeEsc(item.ok)} Keep scanning for shape/stride, RoPE offset, scaling, and KV-cache masking bugs.`
            };
          }
          render();
        });
      });

      if (st.lastFeedback) {
        fb.className = 'mlq-lab-note ' + st.lastFeedback.kind;
        fb.innerHTML = st.lastFeedback.html;
      } else {
        fb.className = 'mlq-lab-note';
        fb.innerHTML = `<strong>Screen prompt:</strong> Inspect lines 1–22 and click every line that causes silent numerical corruption, wrong KV-cached decoding, or a PyTorch runtime crash. (<strong>0 / 4 bugs diagnosed</strong> so far.)`;
      }

      diffBtn.textContent = st.showDiff ? 'Hide clean diff' : 'Show clean diff';
      diffBox.hidden = !st.showDiff;
      if (st.showDiff) {
        const buggy = lines.filter(l => l.bugId);
        diffBox.innerHTML = buggy.map(b => `
          <div style="color:#9ea6cc;font-weight:700;margin-bottom:3px">@@ Line ${b.n} — ${safeEsc(b.bugTitle)} @@</div>
          <span class="mlq-diff-del">- ${safeEsc(b.code.trim())}</span>
          <span class="mlq-diff-add">+ ${safeEsc(b.fix)}</span>
        `).join('');
      }
    }

    diffBtn.addEventListener('click', () => { st.showDiff = !st.showDiff; render(); });
    body.querySelector('#dt-hint-btn').addEventListener('click', () => {
      const next = lines.find(l => l.bugId && !st.found.has(l.bugId));
      if (next) {
        st.hintedLine = next.n;
        st.lastMiss = null;
        st.lastFeedback = {
          kind: '',
          html: `<strong>Hint:</strong> Look closely at <strong>Line ${next.n}</strong> — think about what happens when <code>past_len &gt; 0</code>, head dimension <code>D</code> grows, or tensor strides change!`
        };
      }
      render();
    });
    body.querySelector('#dt-reset-btn').addEventListener('click', () => {
      st.found.clear();
      st.hintedLine = null;
      st.lastMiss = null;
      st.lastFeedback = null;
      st.clicks = 0;
      st.showDiff = false;
      render();
    });

    render();
  }

  /* =========================================================================
   * 22. LLM-SERVING (Continuous Batching & Prefill/Decode Disaggregation Lab)
   * ========================================================================= */
  function labLlmServing(host) {
    const body = makeShell(
      host,
      'Inference Systems Simulator',
      'Continuous Batching & Prefill/Decode Disaggregation',
      'Switch between Static Batching, Continuous Batching, and Prefill/Decode Disaggregation across skewed prompt/output lengths to compare GPU bubbles, TTFT p95, and Decode ITL p95.'
    );

    const st = {
      mode: 'continuous', // static | continuous | disagg
      skew: 3.5
    };

    body.innerHTML = `
      <div class="mlq-lab-actions" style="margin-top:0;margin-bottom:12px">
        <span class="mlq-seg" id="ls-m-seg" role="group" aria-label="Serving architecture mode">
          <button type="button" data-m="static">Static Batching</button>
          <button type="button" data-m="continuous" class="active">Continuous Batching</button>
          <button type="button" data-m="disagg">Prefill/Decode Disaggregated</button>
        </span>
      </div>
      <div class="mlq-lab-stage" id="ls-svg-wrap"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Prefill (Compute-Bound)</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Decode (Memory-BW-Bound)</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Prefill Stall on Decode / KV Xfer</span>
        <span><i class="mlq-dot" style="background:#cfd3e3"></i>Idle Padding Bubble</span>
      </div>
      <div class="mlq-lab-kpis" id="ls-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Prompt / Output Length Skew</span><code id="ls-sk-val">3.5×</code></span>
          <input type="range" id="ls-sk" min="1.0" max="6.0" step="0.5" value="3.5" aria-label="Prompt and output length skew">
        </label>
      </div>
      <div class="mlq-lab-note" id="ls-note"></div>
    `;

    const svgWrap = body.querySelector('#ls-svg-wrap');
    const kpis = body.querySelector('#ls-kpis');
    const note = body.querySelector('#ls-note');
    const skSlider = body.querySelector('#ls-sk');

    function buildWorkload(skew) {
      // 8 requests with skewed prefill & decode durations (in ms units scaled for visual clarity)
      const base = [
        { id: 'R1', arr: 0, p: 18, d: 22, heavy: false },
        { id: 'R2', arr: 2, p: 42, d: 68, heavy: true },
        { id: 'R3', arr: 4, p: 14, d: 18, heavy: false },
        { id: 'R4', arr: 6, p: 24, d: 34, heavy: false },
        { id: 'R5', arr: 18, p: 46, d: 24, heavy: true },
        { id: 'R6', arr: 22, p: 16, d: 20, heavy: false },
        { id: 'R7', arr: 28, p: 38, d: 52, heavy: true },
        { id: 'R8', arr: 34, p: 15, d: 22, heavy: false }
      ];
      return base.map(r => {
        const mult = r.heavy ? (0.65 + 0.35 * skew) : (1.15 - 0.08 * skew);
        return {
          id: r.id,
          arr: r.arr,
          prefill: Math.round(r.p * clamp(mult, 0.55, 2.6)),
          decode: Math.round(r.d * clamp(mult, 0.55, 2.8))
        };
      });
    }

    function simulate(mode, skew) {
      const reqs = buildWorkload(skew);
      const lanes = []; // { name, segs: [{t0, t1, type, label}] }
      let busyTime = 0, bubbleTime = 0;
      const ttfts = [];
      let itlP95 = 0;

      if (mode === 'static') {
        for (let s = 0; s < 4; s++) lanes.push({ name: `GPU Slot ${s}`, segs: [] });
        // Two static waves of 4
        let waveStart = 0;
        for (let w = 0; w < 2; w++) {
          const wave = reqs.slice(w * 4, w * 4 + 4);
          const waveArr = Math.max(waveStart, wave[wave.length - 1].arr);
          const maxP = Math.max(...wave.map(r => r.prefill));
          const maxTot = Math.max(...wave.map(r => r.prefill + r.decode));
          wave.forEach((r, s) => {
            const p0 = waveArr;
            const p1 = p0 + r.prefill;
            const d0 = p0 + maxP; // padded prefill sync
            const d1 = d0 + r.decode;
            const wEnd = p0 + maxP + (maxTot - r.prefill < r.decode ? r.decode : Math.max(...wave.map(x => x.decode)));
            lanes[s].segs.push({ t0: p0, t1: p1, type: 'prefill', label: `${r.id} P` });
            if (d0 > p1) {
              lanes[s].segs.push({ t0: p1, t1: d0, type: 'bubble', label: '' });
              bubbleTime += (d0 - p1);
            }
            lanes[s].segs.push({ t0: d0, t1: d1, type: 'decode', label: `${r.id} D` });
            if (wEnd > d1) {
              lanes[s].segs.push({ t0: d1, t1: wEnd, type: 'bubble', label: 'IDLE' });
              bubbleTime += (wEnd - d1);
            }
            busyTime += r.prefill + r.decode;
            ttfts.push((d0 - r.arr) * 4.5);
          });
          waveStart = waveArr + maxP + Math.max(...wave.map(x => x.decode)) + 4;
        }
        itlP95 = 38 + skew * 7.5;
      } else if (mode === 'continuous') {
        const freeAt = [0, 0, 0, 0];
        for (let s = 0; s < 4; s++) lanes.push({ name: `Slot ${s} (Shared)`, segs: [] });
        let stallEvents = 0;
        reqs.forEach(r => {
          let s = 0;
          for (let i = 1; i < 4; i++) if (freeAt[i] < freeAt[s]) s = i;
          const start = Math.max(r.arr, freeAt[s]);
          if (start > freeAt[s] + 1) {
            lanes[s].segs.push({ t0: freeAt[s], t1: start, type: 'bubble', label: '' });
            bubbleTime += (start - freeAt[s]);
          }
          const p1 = start + r.prefill;
          lanes[s].segs.push({ t0: start, t1: p1, type: 'prefill', label: `${r.id} P` });
          // In shared engine, concurrent heavy prefills inject brief decode stall chunks
          const hasStall = r.decode > 32 && skew >= 2.0;
          if (hasStall) {
            stallEvents++;
            const mid = p1 + Math.round(r.decode * 0.45);
            const stallDur = Math.round(6 + skew * 2.2);
            lanes[s].segs.push({ t0: p1, t1: mid, type: 'decode', label: `${r.id} D` });
            lanes[s].segs.push({ t0: mid, t1: mid + stallDur, type: 'stall', label: 'Stall' });
            lanes[s].segs.push({ t0: mid + stallDur, t1: mid + stallDur + (r.decode - (mid - p1)), type: 'decode', label: '' });
            freeAt[s] = mid + stallDur + (r.decode - (mid - p1));
            bubbleTime += stallDur * 0.4;
          } else {
            lanes[s].segs.push({ t0: p1, t1: p1 + r.decode, type: 'decode', label: `${r.id} D` });
            freeAt[s] = p1 + r.decode;
          }
          busyTime += r.prefill + r.decode;
          ttfts.push((p1 - r.arr) * 3.8);
        });
        itlP95 = 26 + skew * 9.5 + stallEvents * 3;
      } else {
        // Prefill / Decode Disaggregated: 2 Prefill pool slots + 2 Decode pool slots
        lanes.push({ name: 'Prefill GPU-0', segs: [] });
        lanes.push({ name: 'Prefill GPU-1', segs: [] });
        lanes.push({ name: 'Decode GPU-2', segs: [] });
        lanes.push({ name: 'Decode GPU-3', segs: [] });
        const pFree = [0, 0];
        const dFree = [0, 0];
        reqs.forEach(r => {
          const ps = pFree[0] <= pFree[1] ? 0 : 1;
          const p0 = Math.max(r.arr, pFree[ps]);
          // Prefill pool runs faster (dedicated tensor cores, no decode contention)
          const pDur = Math.max(10, Math.round(r.prefill * 0.78));
          const p1 = p0 + pDur;
          lanes[ps].segs.push({ t0: p0, t1: p1, type: 'prefill', label: `${r.id} P` });
          pFree[ps] = p1;

          // Fast RDMA/NVLink KV handoff (4 units)
          const kvDur = 4;
          const ds = dFree[0] <= dFree[1] ? 0 : 1;
          const d0 = Math.max(p1 + kvDur, dFree[ds]);
          lanes[2 + ds].segs.push({ t0: p1, t1: p1 + kvDur, type: 'stall', label: 'KV' });
          const dDur = Math.max(14, Math.round(r.decode * 0.86));
          lanes[2 + ds].segs.push({ t0: d0, t1: d0 + dDur, type: 'decode', label: `${r.id} D` });
          dFree[ds] = d0 + dDur;
          busyTime += pDur + dDur;
          ttfts.push((p1 + kvDur - r.arr) * 3.2);
        });
        itlP95 = 16 + skew * 1.4; // flat, jitter-free decode ITL!
      }

      const endT = Math.max(...lanes.flatMap(l => l.segs.map(s => s.t1)), 80);
      const totalCap = endT * lanes.length;
      const utilPct = clamp((busyTime / totalCap) * 100, 12, 98);
      const bubblePct = mode === 'disagg' ? Math.max(2, (100 - utilPct) * 0.25) : clamp((bubbleTime / totalCap) * 100, 0, 70);
      ttfts.sort((a, b) => a - b);
      const ttftP95 = ttfts[Math.min(ttfts.length - 1, Math.floor(ttfts.length * 0.95))];
      return { lanes, endT, utilPct, bubblePct, ttftP95, itlP95 };
    }

    function render() {
      body.querySelector('#ls-sk-val').textContent = fmt(st.skew, 1) + '×';
      const sim = simulate(st.mode, st.skew);

      const W = 640, H = 210, pL = 94, pR = 16, pT = 28, pB = 28;
      const plotW = W - pL - pR;
      const laneH = (H - pT - pB) / sim.lanes.length;
      const xOf = t => pL + (t / (sim.endT * 1.03)) * plotW;

      const fillOf = { prefill: C.purple, decode: C.mint, bubble: '#dfe2f0', stall: C.amber };
      let rows = '';
      sim.lanes.forEach((ln, idx) => {
        const y = pT + idx * laneH;
        rows += `<rect x="${pL}" y="${(y + 4).toFixed(1)}" width="${plotW}" height="${(laneH - 8).toFixed(1)}" rx="6" fill="#eef0f8"/>`;
        rows += `<text x="${pL - 8}" y="${(y + laneH / 2 + 4).toFixed(1)}" text-anchor="end" font-size="10" font-weight="800" fill="${C.ink}">${safeEsc(ln.name)}</text>`;
        ln.segs.forEach(s => {
          const x0 = xOf(s.t0), x1 = xOf(s.t1);
          const w = Math.max(3, x1 - x0 - 1.2);
          rows += `<rect x="${x0.toFixed(1)}" y="${(y + 5).toFixed(1)}" width="${w.toFixed(1)}" height="${(laneH - 10).toFixed(1)}" rx="4" fill="${fillOf[s.type]}" ${s.type === 'bubble' ? 'stroke="#b8bdd4" stroke-dasharray="3 2"' : ''}/>`;
          if (s.label && w > 26) {
            rows += `<text x="${(x0 + w / 2).toFixed(1)}" y="${(y + laneH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="800" fill="${s.type === 'bubble' ? '#6c7291' : '#fff'}">${safeEsc(s.label)}</text>`;
          }
        });
      });

      const modeTitle = st.mode === 'static' ? 'STATIC BATCHING (WAVE SYNC BUBBLES)' : st.mode === 'continuous' ? 'CONTINUOUS BATCHING (ITERATION-LEVEL)' : 'PREFILL / DECODE DISAGGREGATED POOL';
      svgWrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="GPU slot Gantt chart for ${modeTitle}">
        <text x="14" y="17" font-size="10.5" font-weight="800" fill="${C.muted}">${modeTitle} — MAKESPAN ${Math.round(sim.endT * 3)} ms</text>
        ${rows}
        <line x1="${pL}" y1="${H - pB}" x2="${W - pR}" y2="${H - pB}" stroke="#d5d8ec"/>
        <text x="${pL}" y="${H - 10}" font-size="9.5" fill="${C.muted}">0 ms</text>
        <text x="${((pL + W - pR) / 2).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="${C.muted}">Wall-Clock Time →</text>
        <text x="${W - pR}" y="${H - 10}" text-anchor="end" font-size="9.5" fill="${C.muted}">${Math.round(sim.endT * 3)} ms</text>
      </svg>`;

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">GPU Utilization</span><span class="mlq-kpi-val ${sim.utilPct > 72 ? 'mint' : sim.utilPct > 52 ? 'amber' : 'rose'}">${fmt(sim.utilPct, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">TTFT p95</span><span class="mlq-kpi-val purple">${Math.round(sim.ttftP95)} ms</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Decode ITL p95</span><span class="mlq-kpi-val ${sim.itlP95 < 28 ? 'mint' : sim.itlP95 < 50 ? 'amber' : 'rose'}">${Math.round(sim.itlP95)} ms</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Idle Bubble Waste</span><span class="mlq-kpi-val ${sim.bubblePct > 20 ? 'rose' : 'mint'}">${fmt(sim.bubblePct, 1)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (st.mode === 'disagg' ? 'ok' : st.mode === 'static' ? 'danger' : 'warn');
      if (st.mode === 'static') {
        note.innerHTML = `<strong>Static Batching Bottleneck:</strong> At ${fmt(st.skew, 1)}× length skew, short requests idle in <strong>${fmt(sim.bubblePct, 1)}% padding bubbles</strong> waiting for the longest output in the wave, inflating TTFT p95 to <strong>${Math.round(sim.ttftP95)} ms</strong>.`;
      } else if (st.mode === 'continuous') {
        note.innerHTML = `<strong>Continuous Batching eliminates wave bubbles</strong> (utilization jumps to <strong>${fmt(sim.utilPct, 1)}%</strong>), but mixing long prefills on the same GPU still causes amber <strong>prefill-induced decode ITL spikes (${Math.round(sim.itlP95)} ms)</strong>!`;
      } else {
        note.innerHTML = `<strong>Prefill/Decode Disaggregation wins both SLAs:</strong> Compute-bound prefills run on dedicated Prefill GPUs, transfer KV blocks over NVLink/RDMA, and leave Decode GPUs completely free of prefill stalls—slashing Decode ITL p95 to <strong>${Math.round(sim.itlP95)} ms</strong>!`;
      }
    }

    body.querySelector('#ls-m-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-m]');
      if (!btn) return;
      st.mode = btn.dataset.m;
      body.querySelectorAll('#ls-m-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    skSlider.addEventListener('input', () => { st.skew = parseFloat(skSlider.value); render(); });
    render();
  }

  /* =========================================================================
   * 23. ALIGNMENT (DPO vs RLHF Preference Margin & Beta KL-Penalty Lab)
   * ========================================================================= */
  function labAlignment(host) {
    const body = makeShell(
      host,
      'Post-Training Alignment Lab',
      'DPO vs RLHF Preference Margin & β KL-Penalty',
      'Sweep KL weight β and policy log-ratio margin Δ = log(π_θ/π_ref)(y_w) − log(π_θ/π_ref)(y_l) to see DPO sigmoid loss, implicit gradient weighting, and KL-drift regimes.'
    );

    const st = {
      beta: 0.12,
      delta: 1.2
    };

    body.innerHTML = `
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="al-loss-svg"></div>
        <div class="mlq-lab-stage" id="al-grad-svg"></div>
      </div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Current β Curve</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Active Margin Δ Point</span>
        <span><i class="mlq-dot" style="background:#b5bad1"></i>Reference β=0.05 / β=0.50</span>
      </div>
      <div class="mlq-lab-kpis" id="al-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>KL Penalty Weight (β)</span><code id="al-b-val">0.12</code></span>
          <input type="range" id="al-b" min="0.02" max="0.80" step="0.02" value="0.12" aria-label="DPO KL penalty weight beta">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Log-Ratio Margin (Δ = r_w − r_l)</span><code id="al-d-val">+1.2</code></span>
          <input type="range" id="al-d" min="-4.0" max="6.0" step="0.1" value="1.2" aria-label="Policy log-ratio margin delta">
        </label>
      </div>
      <div class="mlq-lab-actions">
        <button class="mlq-btn" type="button" id="al-hack">Tiny β=0.02 (Reward Hack Risk)</button>
        <button class="mlq-btn primary" type="button" id="al-bal">Balanced β=0.10</button>
        <button class="mlq-btn" type="button" id="al-freeze">Huge β=0.70 (Near π_ref)</button>
        <button class="mlq-btn mint" type="button" id="al-hard">Hard Misranked (Δ=−2.0)</button>
      </div>
      <div class="mlq-lab-note" id="al-note"></div>
    `;

    const lossWrap = body.querySelector('#al-loss-svg');
    const gradWrap = body.querySelector('#al-grad-svg');
    const kpis = body.querySelector('#al-kpis');
    const note = body.querySelector('#al-note');
    const bSlider = body.querySelector('#al-b');
    const dSlider = body.querySelector('#al-d');

    function sigmoid(z) {
      if (z >= 0) { const ez = Math.exp(-z); return 1 / (1 + ez); }
      const ez = Math.exp(z); return ez / (1 + ez);
    }

    function dpoLoss(beta, delta) {
      const z = beta * delta;
      // Numerically stable -log(sigmoid(z)) = log(1 + exp(-z))
      return z >= 0 ? Math.log1p(Math.exp(-z)) : -z + Math.log1p(Math.exp(z));
    }

    function dpoGrad(beta, delta) {
      return beta * sigmoid(-beta * delta);
    }

    function render() {
      body.querySelector('#al-b-val').textContent = fmt(st.beta, 2);
      body.querySelector('#al-d-val').textContent = (st.delta >= 0 ? '+' : '') + fmt(st.delta, 1);

      const curLoss = dpoLoss(st.beta, st.delta);
      const curGrad = dpoGrad(st.beta, st.delta);
      const winProb = sigmoid(st.beta * st.delta);
      const klDrift = clamp(0.18 / st.beta, 0.2, 12.0); // illustrative KL divergence proxy ~ 1/beta

      const dMin = -4.0, dMax = 6.0;

      // Left SVG: DPO Loss -log sigma(beta * Delta)
      const W1 = 330, H1 = 248, pL = 38, pR = 16, pT = 32, pB = 34;
      const yMaxL = 4.0;
      const x1 = d => pL + ((d - dMin) / (dMax - dMin)) * (W1 - pL - pR);
      const y1 = v => pT + (1 - clamp(v / yMaxL, 0, 1)) * (H1 - pT - pB);

      const mkCurve = (fn, beta, xFn, yFn) => {
        const pts = [];
        for (let i = 0; i <= 100; i++) {
          const d = dMin + (i / 100) * (dMax - dMin);
          pts.push(`${xFn(d).toFixed(1)},${yFn(fn(beta, d)).toFixed(1)}`);
        }
        return pts.join(' ');
      };

      lossWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="DPO sigmoid loss versus policy log-ratio margin">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">DPO LOSS: −log σ(β · Δ)</text>
        <line x1="${x1(0).toFixed(1)}" y1="${pT}" x2="${x1(0).toFixed(1)}" y2="${y1(0).toFixed(1)}" stroke="#cfd3e6" stroke-dasharray="3 3"/>
        <line x1="${pL}" y1="${y1(0).toFixed(1)}" x2="${W1 - pR}" y2="${y1(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${pL - 5}" y="${(y1(yMaxL) + 4).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">4.0</text>
        <text x="${pL - 5}" y="${(y1(Math.LN2) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0.69</text>
        <text x="${pL - 5}" y="${(y1(0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0</text>
        <polyline points="${mkCurve(dpoLoss, 0.05, x1, y1)}" fill="none" stroke="#c0c4d9" stroke-width="1.6" stroke-dasharray="4 3"/>
        <polyline points="${mkCurve(dpoLoss, 0.50, x1, y1)}" fill="none" stroke="#c0c4d9" stroke-width="1.6" stroke-dasharray="2 3"/>
        <polyline points="${mkCurve(dpoLoss, st.beta, x1, y1)}" fill="none" stroke="${C.purple}" stroke-width="2.8"/>
        <line x1="${x1(st.delta).toFixed(1)}" y1="${pT}" x2="${x1(st.delta).toFixed(1)}" y2="${y1(0).toFixed(1)}" stroke="${C.mint}" stroke-dasharray="3 3"/>
        <circle cx="${x1(st.delta).toFixed(1)}" cy="${y1(curLoss).toFixed(1)}" r="5.5" fill="${C.mint}" stroke="#fff" stroke-width="2"/>
        <text x="${pL}" y="${H1 - 12}" font-size="9.5" fill="${C.muted}">Δ=−4</text>
        <text x="${x1(0).toFixed(1)}" y="${H1 - 12}" text-anchor="middle" font-size="9.5" fill="${C.ink}">0</text>
        <text x="${W1 - pR}" y="${H1 - 12}" text-anchor="end" font-size="9.5" fill="${C.muted}">Δ=+6</text>
      </svg>`;

      // Right SVG: Gradient Weight |dL/dDelta| = beta * sigma(-beta * Delta) + KL Drift bar
      const W2 = 310, H2 = 248, qL = 38, qR = 16, qT = 32, qB = 76;
      const yMaxG = 0.85;
      const x2 = d => qL + ((d - dMin) / (dMax - dMin)) * (W2 - qL - qR);
      const y2 = v => qT + (1 - clamp(v / yMaxG, 0, 1)) * (H2 - qT - qB);
      const klFrac = clamp(klDrift / 9.0, 0.03, 1.0);
      const klColor = st.beta < 0.06 ? C.rose : st.beta > 0.45 ? C.amber : C.mint;

      gradWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="DPO gradient magnitude curve and KL drift gauge">
        <text x="12" y="18" font-size="11" font-weight="800" fill="${C.muted}">GRADIENT WEIGHT: β · σ(−β · Δ)</text>
        <line x1="${x2(0).toFixed(1)}" y1="${qT}" x2="${x2(0).toFixed(1)}" y2="${y2(0).toFixed(1)}" stroke="#cfd3e6" stroke-dasharray="3 3"/>
        <line x1="${qL}" y1="${y2(0).toFixed(1)}" x2="${W2 - qR}" y2="${y2(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${qL - 5}" y="${(y2(0.8) + 4).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0.8</text>
        <text x="${qL - 5}" y="${(y2(0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0</text>
        <polyline points="${mkCurve(dpoGrad, 0.05, x2, y2)}" fill="none" stroke="#c0c4d9" stroke-width="1.6" stroke-dasharray="4 3"/>
        <polyline points="${mkCurve(dpoGrad, 0.50, x2, y2)}" fill="none" stroke="#c0c4d9" stroke-width="1.6" stroke-dasharray="2 3"/>
        <polyline points="${mkCurve(dpoGrad, st.beta, x2, y2)}" fill="none" stroke="${C.rose}" stroke-width="2.6"/>
        <circle cx="${x2(st.delta).toFixed(1)}" cy="${y2(curGrad).toFixed(1)}" r="5.5" fill="${C.mint}" stroke="#fff" stroke-width="2"/>
        <text x="${qL}" y="${y2(0) + 14}" font-size="9.5" fill="${C.muted}">Hard (−4)</text>
        <text x="${W2 - qR}" y="${y2(0) + 14}" text-anchor="end" font-size="9.5" fill="${C.muted}">Confident (+6)</text>

        <text x="14" y="210" font-size="10" font-weight="800" fill="${C.ink}">Implied KL Drift D_KL(π_θ ∥ π_ref) ~ 1/β: ${fmt(klDrift, 1)} nats</text>
        <rect x="14" y="218" width="${W2 - 28}" height="14" rx="5" fill="#e9ecf7"/>
        <rect x="14" y="218" width="${((W2 - 28) * klFrac).toFixed(1)}" height="14" rx="5" fill="${klColor}"/>
      </svg>`;

      const regime = st.beta < 0.06 ? 'Reward-Hack Risk' : st.beta > 0.45 ? 'Frozen Near π_ref' : 'Balanced Alignment';
      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">DPO Loss</span><span class="mlq-kpi-val purple">${fmt(curLoss, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Grad Weight <span style="text-transform:none">βσ(−βΔ)</span></span><span class="mlq-kpi-val rose">${fmt(curGrad, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Implicit <span style="text-transform:none">P(y_w ≻ y_l)</span></span><span class="mlq-kpi-val mint">${(winProb * 100).toFixed(1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">KL Regime</span><span class="mlq-kpi-val ${st.beta < 0.06 ? 'rose' : st.beta > 0.45 ? 'amber' : 'mint'}">${regime}</span></div>
      `;

      note.className = 'mlq-lab-note ' + (st.beta < 0.06 ? 'danger' : st.beta > 0.45 ? 'warn' : 'ok');
      if (st.beta < 0.06) {
        note.innerHTML = `<strong>Tiny β = ${fmt(st.beta, 2)} (Reward-Hacking Risk):</strong> Weak KL regularization lets <code>π_θ</code> drift far from <code>π_ref</code> (~${fmt(klDrift, 1)} nats), overfitting preference noise and causing verbosity/coherence collapse.`;
      } else if (st.beta > 0.45) {
        note.innerHTML = `<strong>Huge β = ${fmt(st.beta, 2)} (Policy Frozen Near π_ref):</strong> Strong KL anchoring keeps drift tiny (~${fmt(klDrift, 1)} nats), and for positive margins (Δ &gt; 0) the gradient <code>βσ(−βΔ) = ${fmt(curGrad, 3)}</code> collapses quickly—underfitting human preferences.`;
      } else {
        note.innerHTML = `<strong>Balanced DPO (β = ${fmt(st.beta, 2)}, Δ = ${fmt(st.delta, 1)}):</strong> DPO’s closed-form implicit reward <code>r̂(x,y) = β log(π_θ/π_ref)</code> replaces RLHF’s separate reward model + PPO loop, automatically upweighting misranked pairs (<code>Δ &lt; 0</code>) where <code>σ(−βΔ)</code> approaches 1.`;
      }
    }

    bSlider.addEventListener('input', () => { st.beta = parseFloat(bSlider.value); render(); });
    dSlider.addEventListener('input', () => { st.delta = parseFloat(dSlider.value); render(); });
    body.querySelector('#al-hack').addEventListener('click', () => { st.beta = 0.02; bSlider.value = '0.02'; render(); });
    body.querySelector('#al-bal').addEventListener('click', () => { st.beta = 0.10; bSlider.value = '0.10'; render(); });
    body.querySelector('#al-freeze').addEventListener('click', () => { st.beta = 0.70; bSlider.value = '0.70'; render(); });
    body.querySelector('#al-hard').addEventListener('click', () => { st.delta = -2.0; dSlider.value = '-2.0'; render(); });
    render();
  }

  /* =========================================================================
   * 24. GRPO-VARIANTS (Vanilla GRPO vs Dr. GRPO vs DAPO vs GSPO vs CISPO)
   * ========================================================================= */
  function labGrpoVariants(host) {
    const body = makeShell(
      host,
      '2025–2026 RL Post-Training Lab',
      'GRPO Variants Comparator: Vanilla vs Dr. GRPO vs DAPO vs GSPO vs CISPO',
      'Compare how 2025–2026 GRPO variants eliminate length bias, preserve rare "Wait / Aha" reflection gradients under clipping, and survive MoE routing noise.'
    );

    const ALGOS = {
      vanilla: {
        name: 'Vanilla GRPO',
        tag: 'Per-sample 1/|y| · Sym clip · Token r_t',
        symClip: true,
        lenUnbiased: false,
        seqRatio: false,
        cispoSg: false,
        color: C.rose
      },
      dr_grpo: {
        name: 'Dr. GRPO',
        tag: 'Const 1/L_max · No 1/std(r) · Sym clip',
        symClip: true,
        lenUnbiased: true,
        seqRatio: false,
        cispoSg: false,
        color: C.amber
      },
      dapo: {
        name: 'DAPO',
        tag: 'Clip-Higher (ε_high) · Dynamic Sample · Token loss',
        symClip: false,
        lenUnbiased: true,
        seqRatio: false,
        cispoSg: false,
        color: C.blue
      },
      gspo: {
        name: 'GSPO',
        tag: 'Sequence geo-mean s_i(θ) · MoE-stable clip',
        symClip: true,
        lenUnbiased: true,
        seqRatio: true,
        cispoSg: false,
        color: C.purple
      },
      cispo: {
        name: 'CISPO',
        tag: 'sg(clip(r_t))·Â·log π_θ · Never zeros grad',
        symClip: false,
        lenUnbiased: true,
        seqRatio: false,
        cispoSg: true,
        color: C.mint
      }
    };

    const st = {
      algo: 'cispo',
      lenRatio: 3.0,
      rt: 1.34,
      epsLow: 0.20,
      epsHigh: 0.28,
      moeNoise: false
    };

    body.innerHTML = `
      <div class="mlq-lab-actions" style="margin-top:0;margin-bottom:12px">
        <span class="mlq-seg" id="gv-a-seg" role="group" aria-label="GRPO variant selector">
          <button type="button" data-a="vanilla">Vanilla GRPO</button>
          <button type="button" data-a="dr_grpo">Dr. GRPO</button>
          <button type="button" data-a="dapo">DAPO</button>
          <button type="button" data-a="gspo">GSPO</button>
          <button type="button" data-a="cispo" class="active">CISPO</button>
        </span>
        <button class="mlq-chip" type="button" id="gv-moe"><i class="mlq-chip-dot"></i>MoE Routing Noise: OFF</button>
      </div>
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="gv-grad-svg"></div>
        <div class="mlq-lab-stage" id="gv-var-svg"></div>
      </div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Active Variant Grad</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Vanilla Hard-Clip (Drops to 0)</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Unbiased / GSPO s_i(θ) Stable</span>
        <span><i class="mlq-dot" style="background:${C.amber}"></i>Clipped / MoE Noise Spike</span>
      </div>
      <div class="mlq-lab-kpis" id="gv-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Wrong / Right Length Ratio (L⁻ / L⁺)</span><code id="gv-lr-val">3.0×</code></span>
          <input type="range" id="gv-lr" min="1.0" max="5.0" step="0.2" value="3.0" aria-label="Wrong answer to right answer completion length ratio">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Reflection Token Ratio r_t ("Wait/Aha")</span><code id="gv-rt-val">1.34</code></span>
          <input type="range" id="gv-rt" min="0.50" max="1.80" step="0.02" value="1.34" aria-label="Importance ratio r_t for rare reflection token">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Lower Clip Bound (ε_low)</span><code id="gv-el-val">0.20</code></span>
          <input type="range" id="gv-el" min="0.10" max="0.30" step="0.02" value="0.20" aria-label="Lower clip epsilon">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Upper Clip-Higher (ε_high)</span><code id="gv-eh-val">0.28</code></span>
          <input type="range" id="gv-eh" min="0.15" max="0.45" step="0.01" value="0.28" aria-label="Upper asymmetric clip epsilon">
        </label>
      </div>
      <div class="mlq-lab-note" id="gv-note"></div>
    `;

    const gradWrap = body.querySelector('#gv-grad-svg');
    const varWrap = body.querySelector('#gv-var-svg');
    const kpis = body.querySelector('#gv-kpis');
    const note = body.querySelector('#gv-note');
    const lrSlider = body.querySelector('#gv-lr');
    const rtSlider = body.querySelector('#gv-rt');
    const elSlider = body.querySelector('#gv-el');
    const ehSlider = body.querySelector('#gv-eh');
    const moeBtn = body.querySelector('#gv-moe');

    function gradWeight(algoKey, r, epsLow, epsHigh) {
      // Positive advantage A = +1.0 on a rare "Wait / Aha" reflection token
      const a = ALGOS[algoKey];
      const hi = 1 + (a.symClip ? epsLow : epsHigh);
      const lo = 1 - epsLow;
      if (a.cispoSg) {
        // CISPO: sg(clip(r, 1-e_lo, 1+e_hi)) * A * log pi => grad wrt log pi is clip(r), never 0!
        return clamp(r, lo, hi);
      }
      if (a.seqRatio) {
        // GSPO: sequence geometric mean s_i = exp((1/L) sum log r_t) damps single-token spike
        const sSeq = Math.exp(0.24 * Math.log(Math.max(0.05, r)));
        const seqHi = 1 + epsLow * 0.65;
        return sSeq <= seqHi ? sSeq : 0;
      }
      // Standard PPO/GRPO/Dr.GRPO/DAPO hard clip: min(r*A, clip(r)*A) has 0 grad when r > 1 + eps_hi (for A > 0)
      return r <= hi ? r : 0;
    }

    function computeTokenRatios(moeOn, rtFocus) {
      // 12 tokens in a completion; token #6 is the pivotal "Wait/Aha" reflection token
      const base = [0.96, 1.03, 0.92, 1.05, 0.98, rtFocus, 1.04, 0.95, 1.02, 0.97, 1.06, 0.94];
      const moeShift = [0.44, 1.86, 0.52, 1.72, 0.61, Math.min(2.35, rtFocus * 1.42), 1.94, 0.48, 1.65, 0.56, 2.12, 0.49];
      const vals = moeOn ? moeShift : base;
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const tokVar = vals.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vals.length;
      const logMean = vals.reduce((a, b) => a + Math.log(Math.max(0.05, b)), 0) / vals.length;
      const seqGeo = Math.exp(logMean);
      // Sequence-level variance across a group of rollouts shrinks as ~ 1 / L
      const seqVar = moeOn ? tokVar / 38 : tokVar / 12;
      return { vals, tokVar, seqGeo, seqVar };
    }

    function render() {
      const cfg = ALGOS[st.algo];
      body.querySelector('#gv-lr-val').textContent = fmt(st.lenRatio, 1) + '×';
      body.querySelector('#gv-rt-val').textContent = fmt(st.rt, 2);
      body.querySelector('#gv-el-val').textContent = fmt(st.epsLow, 2);
      body.querySelector('#gv-eh-val').textContent = cfg.symClip
        ? `${fmt(st.epsHigh, 2)} (sym=${fmt(st.epsLow, 2)})`
        : fmt(st.epsHigh, 2);
      moeBtn.classList.toggle('on', st.moeNoise);
      moeBtn.innerHTML = `<i class="mlq-chip-dot"></i>MoE Routing Noise: ${st.moeNoise ? 'ON (Exploding r_t)' : 'OFF'}`;

      const hiEff = 1 + (cfg.symClip ? st.epsLow : st.epsHigh);
      const loEff = 1 - st.epsLow;
      const curGrad = gradWeight(st.algo, st.rt, st.epsLow, st.epsHigh);
      const vanGrad = gradWeight('vanilla', st.rt, st.epsLow, st.epsHigh);
      const sim = computeTokenRatios(st.moeNoise, st.rt);
      const activeVar = cfg.seqRatio ? sim.seqVar : sim.tokVar;

      // Left SVG: Reflection-Token Gradient Magnitude vs r_t (0.50..1.80)
      const W1 = 336, H1 = 252, pL = 40, pR = 16, pT = 34, pB = 38;
      const rMin = 0.50, rMax = 1.80, gMax = 1.85;
      const x1 = r => pL + ((r - rMin) / (rMax - rMin)) * (W1 - pL - pR);
      const y1 = g => pT + (1 - clamp(g / gMax, 0, 1)) * (H1 - pT - pB);

      const bandX0 = x1(clamp(loEff, rMin, rMax));
      const bandX1 = x1(clamp(hiEff, rMin, rMax));

      // Build Vanilla reference path + Active algorithm path
      const buildPath = key => {
        const pts = [];
        for (let i = 0; i <= 130; i++) {
          const r = rMin + (i / 130) * (rMax - rMin);
          const g = gradWeight(key, r, st.epsLow, st.epsHigh);
          pts.push(`${x1(r).toFixed(1)},${y1(g).toFixed(1)}`);
        }
        return pts.join(' ');
      };

      const isZeroed = curGrad < 0.001;
      gradWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="Reflection token gradient magnitude versus importance ratio r_t">
        <text x="12" y="18" font-size="10.8" font-weight="800" fill="${C.muted}">REFLECTION TOKEN ("Wait/Aha") GRADIENT vs r_t</text>
        <rect x="${bandX0.toFixed(1)}" y="${pT}" width="${Math.max(2, bandX1 - bandX0).toFixed(1)}" height="${(H1 - pT - pB).toFixed(1)}" fill="${C.purpleSoft}" opacity="0.7"/>
        <line x1="${x1(1.0).toFixed(1)}" y1="${pT}" x2="${x1(1.0).toFixed(1)}" y2="${y1(0).toFixed(1)}" stroke="#c7cbe0" stroke-dasharray="3 3"/>
        <line x1="${bandX1.toFixed(1)}" y1="${pT}" x2="${bandX1.toFixed(1)}" y2="${y1(0).toFixed(1)}" stroke="${C.amber}" stroke-width="1.4" stroke-dasharray="4 3"/>
        <text x="${Math.min(W1 - 58, bandX1 + 3).toFixed(1)}" y="${pT + 11}" font-size="9" font-weight="800" fill="${C.amberDark}">1+${fmt(hiEff - 1, 2)}</text>

        <line x1="${pL}" y1="${y1(0).toFixed(1)}" x2="${W1 - pR}" y2="${y1(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${pL - 5}" y="${(y1(1.5) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">1.5</text>
        <text x="${pL - 5}" y="${(y1(1.0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">1.0</text>
        <text x="${pL - 5}" y="${(y1(0) + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${C.muted}">0.0</text>

        ${st.algo !== 'vanilla' ? `<polyline points="${buildPath('vanilla')}" fill="none" stroke="${C.rose}" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.65"/>` : ''}
        <polyline points="${buildPath(st.algo)}" fill="none" stroke="${cfg.color}" stroke-width="2.9"/>

        <line x1="${x1(st.rt).toFixed(1)}" y1="${pT}" x2="${x1(st.rt).toFixed(1)}" y2="${y1(0).toFixed(1)}" stroke="${C.ink}" stroke-width="1.2" stroke-dasharray="2 2"/>
        <circle cx="${x1(st.rt).toFixed(1)}" cy="${y1(curGrad).toFixed(1)}" r="6" fill="${isZeroed ? C.rose : cfg.color}" stroke="#fff" stroke-width="2"/>
        <rect x="${clamp(x1(st.rt) - 44, pL + 2, W1 - 102).toFixed(1)}" y="${clamp(y1(curGrad) - 26, pT + 2, y1(0) - 24).toFixed(1)}" width="94" height="19" rx="6" fill="${isZeroed ? C.roseSoft : C.mintSoft}" stroke="${isZeroed ? C.rose : C.mint}"/>
        <text x="${clamp(x1(st.rt) + 3, pL + 49, W1 - 55).toFixed(1)}" y="${clamp(y1(curGrad) - 13, pT + 15, y1(0) - 11).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${isZeroed ? C.roseDark : C.mintDark}">${isZeroed ? 'GRAD = 0!' : 'grad = +' + fmt(curGrad, 2)}</text>

        <text x="${pL}" y="${H1 - 18}" font-size="9.5" fill="${C.muted}">r_t=0.5</text>
        <text x="${x1(1.0).toFixed(1)}" y="${H1 - 18}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${C.ink}">1.0</text>
        <text x="${W1 - pR}" y="${H1 - 18}" text-anchor="end" font-size="9.5" fill="${C.muted}">1.8</text>
        <text x="12" y="${H1 - 4}" font-size="9.2" font-weight="700" fill="${C.muted}">${safeEsc(cfg.name)}: ${safeEsc(cfg.tag)}</text>
      </svg>`;

      // Right SVG: Top = Length-Bias Per-Token Push (Right vs Wrong); Bottom = MoE Token r_t vs GSPO s_i(theta)
      const W2 = 336, H2 = 252;
      const rightWeight = 1.0;
      const wrongWeight = cfg.lenUnbiased ? 1.0 : (1.0 / st.lenRatio);
      const bX = 104, bMaxW = 172;
      const rwPx = bMaxW * rightWeight;
      const wwPx = Math.max(10, bMaxW * wrongWeight);

      // MoE token bars (bottom half y=132..226)
      const mL = 16, mR = 14, mTop = 146, mH = 74;
      const mStep = (W2 - mL - mR) / sim.vals.length;
      const rCap = 2.4;
      const yTok = v => mTop + mH - clamp(v / rCap, 0.04, 1.0) * mH;
      let tokBars = '';
      sim.vals.forEach((v, idx) => {
        const x = mL + idx * mStep + 2;
        const bw = Math.max(8, mStep - 4);
        const y = yTok(v);
        const h = mTop + mH - y;
        const clipped = !cfg.seqRatio && (v > hiEff || v < loEff);
        const fill = idx === 5 ? C.purple : clipped ? C.rose : C.blue;
        tokBars += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${fill}" opacity="${cfg.seqRatio ? 0.35 : 0.92}"/>`;
      });
      const ySeq = yTok(sim.seqGeo);

      varWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="Completion length bias balance and MoE token versus sequence importance ratios">
        <text x="12" y="18" font-size="10.2" font-weight="800" fill="${C.muted}">LENGTH BIAS: RIGHT (L⁺) vs WRONG (${fmt(st.lenRatio, 1)}×L⁺)</text>
        <text x="12" y="45" font-size="9.8" font-weight="800" fill="${C.mintDark}">Right (L⁺=100)</text>
        <rect x="${bX}" y="33" width="${bMaxW}" height="15" rx="5" fill="#e9ecf7"/>
        <rect x="${bX}" y="33" width="${rwPx.toFixed(1)}" height="15" rx="5" fill="${C.mint}"/>
        <text x="${bX + bMaxW + 6}" y="44" font-size="9.5" font-weight="800" fill="${C.mintDark}">1.00×</text>

        <text x="12" y="70" font-size="9.8" font-weight="800" fill="${cfg.lenUnbiased ? C.mintDark : C.roseDark}">Wrong (L⁻=${Math.round(100 * st.lenRatio)})</text>
        <rect x="${bX}" y="58" width="${bMaxW}" height="15" rx="5" fill="#e9ecf7"/>
        <rect x="${bX}" y="58" width="${wwPx.toFixed(1)}" height="15" rx="5" fill="${cfg.lenUnbiased ? C.mint : C.rose}"/>
        <text x="${bX + bMaxW + 6}" y="69" font-size="9.5" font-weight="800" fill="${cfg.lenUnbiased ? C.mintDark : C.roseDark}">${fmt(wrongWeight, 2)}×</text>
        <text x="12" y="92" font-size="9.2" font-weight="700" fill="${cfg.lenUnbiased ? C.mintDark : C.roseDark}">${cfg.lenUnbiased ? '✓ Constant / token norm: zero wrong-answer bloat bias.' : '⚠ 1/|y_i| shrinks wrong grad ' + fmt(st.lenRatio, 1) + '× → rewards long wrong CoT!'}</text>

        <line x1="12" y1="106" x2="${W2 - 12}" y2="106" stroke="#dfe2f1"/>
        <text x="12" y="124" font-size="10.5" font-weight="800" fill="${C.muted}">${st.moeNoise ? 'MoE ROUTING SHIFT: TOKEN r_t vs GSPO s_i(θ)' : 'TOKEN RATIOS r_t (t₁..t₁₂) vs GSPO s_i(θ)'}</text>
        <text x="12" y="138" font-size="9.2" font-weight="700" fill="${cfg.seqRatio ? C.purpleDark : (st.moeNoise ? C.roseDark : C.muted)}">${cfg.seqRatio ? 'GSPO sequence geo-mean s_i = ' + fmt(sim.seqGeo, 2) + ' (Var=' + fmt(sim.seqVar, 3) + ')' : 'Token Var(r_t) = ' + fmt(sim.tokVar, 3) + (st.moeNoise ? ' — MoE top-k shift spikes!' : ' — Dense model steady')}</text>
        <line x1="${mL}" y1="${mTop + mH}" x2="${W2 - mR}" y2="${mTop + mH}" stroke="#d5d8ec"/>
        ${tokBars}
        <line x1="${mL}" y1="${ySeq.toFixed(1)}" x2="${W2 - mR}" y2="${ySeq.toFixed(1)}" stroke="${C.mint}" stroke-width="${cfg.seqRatio ? 2.8 : 1.5}" stroke-dasharray="${cfg.seqRatio ? '' : '4 3'}"/>
        <text x="${W2 - mR}" y="${(ySeq - 4).toFixed(1)}" text-anchor="end" font-size="9.2" font-weight="800" fill="${C.mintDark}">s_i(θ)=${fmt(sim.seqGeo, 2)}</text>
        <text x="${mL}" y="${H2 - 8}" font-size="9.2" fill="${C.muted}">t₁</text>
        <text x="${(mL + 5.5 * mStep).toFixed(1)}" y="${H2 - 8}" text-anchor="middle" font-size="9.2" font-weight="800" fill="${C.purpleDark}">"Wait"</text>
        <text x="${W2 - mR}" y="${H2 - 8}" text-anchor="end" font-size="9.2" fill="${C.muted}">t₁₂</text>
      </svg>`;

      // 4 KPI pills: Length Bias, Reflection Grad, Ratio Variance, Entropy Risk
      const lenBiasStr = cfg.lenUnbiased
        ? (st.algo === 'gspo' ? 'Seq-Norm (Low)' : '0% (Unbiased)')
        : `${fmt(st.lenRatio, 1)}× Wrong Bloat`;
      const lenBiasCls = cfg.lenUnbiased ? 'mint' : (st.lenRatio > 1.2 ? 'rose' : 'mint');

      const reflStr = isZeroed ? '0.00 (Clipped!)' : `+${fmt(curGrad, 2)}`;
      const reflCls = isZeroed ? 'rose' : (st.algo === 'cispo' && st.rt > hiEff ? 'mint' : 'purple');

      const varCls = activeVar > 0.12 ? 'rose' : activeVar > 0.03 ? 'amber' : 'mint';

      let entRisk = 'Moderate', entCls = 'amber';
      if (st.algo === 'vanilla') { entRisk = isZeroed ? 'High (Collapse)' : 'Elevated'; entCls = 'rose'; }
      else if (st.algo === 'dr_grpo') { entRisk = isZeroed ? 'High (Sym Clip)' : 'Moderate'; entCls = isZeroed ? 'rose' : 'amber'; }
      else if (st.algo === 'dapo') { entRisk = isZeroed ? 'Moderate' : 'Low (Clip-Higher)'; entCls = isZeroed ? 'amber' : 'mint'; }
      else if (st.algo === 'gspo') { entRisk = st.moeNoise ? 'MoE-Protected' : 'Low (Seq-Clip)'; entCls = 'mint'; }
      else if (st.algo === 'cispo') { entRisk = 'Protected (IS-sg)'; entCls = 'mint'; }

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Length Bias</span><span class="mlq-kpi-val ${lenBiasCls}">${lenBiasStr}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Reflection Grad</span><span class="mlq-kpi-val ${reflCls}">${reflStr}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Ratio Variance</span><span class="mlq-kpi-val ${varCls}">${fmt(activeVar, 3)}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Entropy Risk</span><span class="mlq-kpi-val ${entCls}">${entRisk}</span></div>
      `;

      note.className = 'mlq-lab-note ' + (isZeroed || (!cfg.lenUnbiased && st.lenRatio > 1.6) || (st.moeNoise && !cfg.seqRatio) ? 'danger' : 'ok');
      if (st.algo === 'vanilla') {
        note.innerHTML = `<strong>Vanilla GRPO pitfalls:</strong> Per-response <code>1/|y_i|</code> cuts wrong-token penalty by <strong>${fmt(st.lenRatio, 1)}×</strong> (causing verbose wrong CoTs), <code>1/std(r)</code> over-weights easy/hard groups, and symmetric clip <code>1+${fmt(st.epsLow, 2)}</code> zeros out rare "Wait/Aha" tokens once <code>r_t &gt; ${fmt(hiEff, 2)}</code>.`;
      } else if (st.algo === 'dr_grpo') {
        note.innerHTML = `<strong>Dr. GRPO (Liu et al., 2025):</strong> Replaces <code>1/|y_i|</code> with constant <code>1/L_max</code> and drops <code>1/std(r)</code>, completely removing length &amp; difficulty bias! However, symmetric hard clipping still zeros reflection-token gradients when <code>r_t = ${fmt(st.rt, 2)} &gt; ${fmt(hiEff, 2)}</code>.`;
      } else if (st.algo === 'dapo') {
        note.innerHTML = `<strong>DAPO (ByteDance Seed):</strong> Raises the upper clip bound to <code>1+ε_high = ${fmt(hiEff, 2)}</code> (Clip-Higher) to keep low-probability exploration tokens alive, drops zero-variance all-0/all-1 groups via Dynamic Sampling, and uses unbiased token-level loss. ${isZeroed ? 'Even with Clip-Higher, extreme r_t still hits 0 — compare CISPO!' : 'Current reflection token stays inside the widened Clip-Higher window!'}`;
      } else if (st.algo === 'gspo') {
        note.innerHTML = `<strong>GSPO (Qwen Team):</strong> Computes the sequence-level geometric-mean ratio <code>s_i(θ) = exp((1/|y_i|) Σ log r_t) = ${fmt(sim.seqGeo, 2)}</code> and clips at the sequence level. ${st.moeNoise ? 'With MoE routing noise ON, token-level variance explodes to <strong>' + fmt(sim.tokVar, 3) + '</strong> while GSPO stays rock-steady at <strong>' + fmt(sim.seqVar, 3) + '</strong>!' : 'Toggle MoE Routing Noise ON above to see why GSPO is the gold standard for MoE RL!'}`;
      } else {
        note.innerHTML = `<strong>CISPO (MiniMax-M1):</strong> Clips the importance weight <em>inside stop-gradient</em>: <code>sg(clip(r_t, 1−ε_lo, 1+ε_hi)) · Â · log π_θ</code>. Even at <code>r_t = ${fmt(st.rt, 2)}</code> (where Vanilla GRPO drops to <code>${fmt(vanGrad, 2)}</code>), CISPO preserves a smooth <strong>+${fmt(curGrad, 2)}</strong> gradient on pivotal reflection tokens!`;
      }
    }

    body.querySelector('#gv-a-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-a]');
      if (!btn) return;
      st.algo = btn.dataset.a;
      body.querySelectorAll('#gv-a-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    moeBtn.addEventListener('click', () => { st.moeNoise = !st.moeNoise; render(); });
    lrSlider.addEventListener('input', () => { st.lenRatio = parseFloat(lrSlider.value); render(); });
    rtSlider.addEventListener('input', () => { st.rt = parseFloat(rtSlider.value); render(); });
    elSlider.addEventListener('input', () => { st.epsLow = parseFloat(elSlider.value); render(); });
    ehSlider.addEventListener('input', () => { st.epsHigh = parseFloat(ehSlider.value); render(); });
    render();
  }

  /* =========================================================================
   * 25. AGENTIC-RL (Multi-Turn Agentic RL Credit Assignment: GRPO vs GiGPO vs SAO)
   * ========================================================================= */
  function labAgenticRl(host) {
    const body = makeShell(
      host,
      'Multi-Turn Agent RL Lab',
      'Multi-Turn Agentic RL Credit Assignment: GRPO vs GiGPO vs SAO',
      'Inspect 5-turn tool-using trajectories with shared anchor states and tool-observation nodes, then compare synchronous group straggler bubbles against SAO async streaming.'
    );

    const st = {
      algo: 'gigpo', // grpo | gigpo | sao
      straggler: 2.75,
      omega: 1.0,
      grpoMaskObs: false
    };

    body.innerHTML = `
      <div class="mlq-lab-actions" style="margin-top:0;margin-bottom:12px">
        <span class="mlq-seg" id="ag-a-seg" role="group" aria-label="Agentic RL algorithm switcher">
          <button type="button" data-a="grpo">GRPO (Episode)</button>
          <button type="button" data-a="gigpo" class="active">GiGPO (Anchor Micro)</button>
          <button type="button" data-a="sao">SAO (Skip-Obs + Async)</button>
        </span>
        <button class="mlq-chip" type="button" id="ag-mask-btn"><i class="mlq-chip-dot"></i>GRPO Obs Mask: OFF</button>
      </div>
      <div class="mlq-lab-stage" id="ag-tree-svg"></div>
      <div class="mlq-lab-stage" id="ag-time-svg" style="margin-top:12px"></div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Positive Step Credit (+Â)</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Negative Step Credit (−Â)</span>
        <span><i class="mlq-dot" style="background:${C.purple}"></i>GiGPO Shared Anchor State s₂*</span>
        <span><i class="mlq-dot" style="background:#9fa5c0"></i>Skip-Obs Masked (mask=0) / Bubble</span>
      </div>
      <div class="mlq-lab-kpis" id="ag-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Slow Sandbox Straggler Factor</span><code id="ag-st-val">2.75×</code></span>
          <input type="range" id="ag-st" min="1.0" max="4.0" step="0.25" value="2.75" aria-label="Slow sandbox straggler multiplier">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>GiGPO Micro-Group Weight (ω)</span><code id="ag-om-val">1.0</code></span>
          <input type="range" id="ag-om" min="0.0" max="1.5" step="0.1" value="1.0" aria-label="GiGPO micro advantage weight omega">
        </label>
      </div>
      <div class="mlq-lab-note" id="ag-note"></div>
    `;

    const treeWrap = body.querySelector('#ag-tree-svg');
    const timeWrap = body.querySelector('#ag-time-svg');
    const kpis = body.querySelector('#ag-kpis');
    const note = body.querySelector('#ag-note');
    const stSlider = body.querySelector('#ag-st');
    const omSlider = body.querySelector('#ag-om');
    const maskBtn = body.querySelector('#ag-mask-btn');

    function render() {
      body.querySelector('#ag-st-val').textContent = fmt(st.straggler, 2) + '×';
      body.querySelector('#ag-om-val').textContent = fmt(st.omega, 1);

      // Update obs mask button state
      if (st.algo === 'sao') {
        maskBtn.classList.add('ok-on');
        maskBtn.classList.remove('on');
        maskBtn.innerHTML = `<i class="mlq-chip-dot"></i>Skip-Obs GAE: mask=0 (Built-in)`;
      } else if (st.algo === 'gigpo') {
        maskBtn.classList.add('ok-on');
        maskBtn.classList.remove('on');
        maskBtn.innerHTML = `<i class="mlq-chip-dot"></i>Env Obs Masked (Action Steps)`;
      } else {
        maskBtn.classList.toggle('ok-on', st.grpoMaskObs);
        maskBtn.classList.toggle('on', !st.grpoMaskObs);
        maskBtn.innerHTML = `<i class="mlq-chip-dot"></i>GRPO Obs Mask: ${st.grpoMaskObs ? 'ON (Clean)' : 'OFF (Polluted!)'}`;
      }

      // ===== VIEW 1: 5-Turn Credit Assignment Tree (640 x 252) =====
      const W1 = 640, H1 = 252;
      const isGrpo = st.algo === 'grpo';
      const isGigpo = st.algo === 'gigpo';
      const isSao = st.algo === 'sao';
      const obsPolluted = isGrpo && !st.grpoMaskObs;

      // Node coordinates:
      // Shared prefix (T1 -> obs1 -> T2/Anchor s2*) then branches to Traj A (y=84, R=+1) & Traj B (y=182, R=0)
      const yA = 84, yB = 182, yMid = 133;
      const xs = { t1: 58, o1: 138, s2: 224, t3: 326, o3: 414, t4: 492, t5: 578 };

      const advA = isGrpo
        ? { t1: '+1.00', t2: '+1.00', t3: '+1.00', t4: '+1.00', t5: '+1.00' }
        : isGigpo
          ? { t1: '+0.40', t2: '+0.40', t3: '+' + fmt(1.0 + st.omega, 2), t4: '+1.00', t5: '+1.00' }
          : { t1: '+0.18', t2: '+0.26', t3: '+0.94', t4: '+0.36', t5: '+0.42' };

      const advB = isGrpo
        ? { t1: '−1.00', t2: '−1.00', t3: '−1.00', t4: '−1.00', t5: '−1.00' }
        : isGigpo
          ? { t1: '−0.40', t2: '−0.40', t3: '−' + fmt(1.0 + st.omega, 2), t4: '−1.00', t5: '−1.00' }
          : { t1: '+0.18', t2: '+0.26', t3: '−0.91', t4: '−0.44', t5: '−0.28' };

      function drawActNode(x, y, label, sub, val, tone, emph) {
        const bg = tone === 'pos' ? C.mintSoft : tone === 'neg' ? C.roseSoft : C.purpleSoft;
        const bd = tone === 'pos' ? C.mint : tone === 'neg' ? C.rose : C.purple;
        const tx = tone === 'pos' ? C.mintDark : tone === 'neg' ? C.roseDark : C.purpleDark;
        const w = 68, h = 44;
        return `
          <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="9" fill="${bg}" stroke="${bd}" stroke-width="${emph ? 2.8 : 1.7}"/>
          <text x="${x}" y="${y - 6}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.ink}">${label}</text>
          <text x="${x}" y="${y + 5}" text-anchor="middle" font-size="8.2" fill="${C.muted}">${sub}</text>
          <text x="${x}" y="${y + 17}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${tx}">${val}</text>
        `;
      }

      function drawObsNode(x, y, label, tone) {
        const w = 54, h = 34;
        if (isSao) {
          return `
            <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="7" fill="#eef0f6" stroke="#9ea4bf" stroke-width="1.4" stroke-dasharray="3 2"/>
            <text x="${x}" y="${y - 2}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#6f7592">${label}</text>
            <text x="${x}" y="${y + 11}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#505672">mask=0</text>
          `;
        }
        if (obsPolluted) {
          const fill = tone === 'pos' ? C.mintSoft : C.roseSoft;
          const bd = tone === 'pos' ? C.amber : C.rose;
          return `
            <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="7" fill="${fill}" stroke="${bd}" stroke-width="1.8"/>
            <text x="${x}" y="${y - 2}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${C.ink}">${label}</text>
            <text x="${x}" y="${y + 11}" text-anchor="middle" font-size="8" font-weight="800" fill="${C.roseDark}">GRAD LEAK</text>
          `;
        }
        return `
          <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="7" fill="#f1f3fa" stroke="#cfd3e6" stroke-width="1.2"/>
          <text x="${x}" y="${y - 2}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${C.muted}">${label}</text>
          <text x="${x}" y="${y + 11}" text-anchor="middle" font-size="8" font-weight="700" fill="${C.mintDark}">masked</text>
        `;
      }

      // Edges
      let edges = `
        <line x1="${xs.t1 + 34}" y1="${yA}" x2="${xs.o1 - 27}" y2="${yA}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.o1 + 27}" y1="${yA}" x2="${xs.s2 - 34}" y2="${isGigpo ? yMid : yA}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.t1 + 34}" y1="${yB}" x2="${xs.o1 - 27}" y2="${yB}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.o1 + 27}" y1="${yB}" x2="${xs.s2 - 34}" y2="${isGigpo ? yMid : yB}" stroke="#bcc1da" stroke-width="1.8"/>

        <line x1="${xs.s2 + 34}" y1="${isGigpo ? yMid : yA}" x2="${xs.t3 - 34}" y2="${yA}" stroke="${C.mint}" stroke-width="2.1"/>
        <line x1="${xs.t3 + 34}" y1="${yA}" x2="${xs.o3 - 27}" y2="${yA}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.o3 + 27}" y1="${yA}" x2="${xs.t4 - 34}" y2="${yA}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.t4 + 34}" y1="${yA}" x2="${xs.t5 - 34}" y2="${yA}" stroke="${C.mint}" stroke-width="1.8"/>

        <line x1="${xs.s2 + 34}" y1="${isGigpo ? yMid : yB}" x2="${xs.t3 - 34}" y2="${yB}" stroke="${C.rose}" stroke-width="2.1"/>
        <line x1="${xs.t3 + 34}" y1="${yB}" x2="${xs.o3 - 27}" y2="${yB}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.o3 + 27}" y1="${yB}" x2="${xs.t4 - 34}" y2="${yB}" stroke="#bcc1da" stroke-width="1.8"/>
        <line x1="${xs.t4 + 34}" y1="${yB}" x2="${xs.t5 - 34}" y2="${yB}" stroke="${C.rose}" stroke-width="1.8"/>
      `;

      // SAO Skip-Obs GAE curved bootstrap arcs jumping cleanly over masked obs nodes
      if (isSao) {
        edges += `
          <path d="M ${xs.t1 + 12} ${yA - 22} Q ${xs.o1} ${yA - 48} ${xs.s2 - 12} ${yA - 22}" fill="none" stroke="${C.purple}" stroke-width="2" stroke-dasharray="4 3"/>
          <path d="M ${xs.t3 + 12} ${yA - 22} Q ${xs.o3} ${yA - 48} ${xs.t4 - 12} ${yA - 22}" fill="none" stroke="${C.purple}" stroke-width="2" stroke-dasharray="4 3"/>
          <text x="${xs.o1}" y="${yA - 41}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${C.purpleDark}">Skip-Obs GAE V(a)</text>
          <text x="${xs.o3}" y="${yA - 41}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${C.purpleDark}">Skip-Obs GAE</text>
        `;
      }

      // GiGPO Anchor State circle & local micro-group bracket
      let anchorOverlay = '';
      if (isGigpo) {
        anchorOverlay = `
          <circle cx="${xs.s2}" cy="${yMid}" r="36" fill="${C.purpleSoft}" stroke="${C.purple}" stroke-width="2.6" stroke-dasharray="5 3"/>
          <text x="${xs.s2}" y="${yMid - 10}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${C.purpleDark}">ANCHOR s₂*</text>
          <text x="${xs.s2}" y="${yMid + 3}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${C.ink}">T2: open_file</text>
          <text x="${xs.s2}" y="${yMid + 16}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${C.purple}">overlap=2</text>

          <!-- Micro-group bracket around T3 diverging actions -->
          <rect x="${xs.t3 - 42}" y="${yA - 30}" width="84" height="${yB - yA + 60}" rx="12" fill="none" stroke="${C.purple}" stroke-width="2" stroke-dasharray="5 3"/>
          <rect x="${xs.t3 - 56}" y="${yMid - 10}" width="112" height="20" rx="6" fill="${C.purple}" />
          <text x="${xs.t3}" y="${yMid + 3}" text-anchor="middle" font-size="8.4" font-weight="800" fill="#fff">Micro-Group (±ω=${fmt(st.omega, 1)})</text>
        `;
      }

      const treeTitle = isGrpo
        ? 'GRPO CREDIT TREE — UNIFORM EPISODE ADVANTAGE (COARSE TURN CREDIT)'
        : isGigpo
          ? 'GiGPO CREDIT TREE — ANCHOR STATE s₂* MICRO-GROUP (Â_macro + ω·Â_micro)'
          : 'SAO CREDIT TREE — SKIP-OBS GAE (mask=0) + VALUE CRITIC TD ADVANTAGE';

      treeWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="5-turn agentic RL credit assignment tree for ${safeEsc(st.algo)}">
        <text x="12" y="17" font-size="10.5" font-weight="800" fill="${C.muted}">${treeTitle}</text>
        <text x="12" y="34" font-size="9.5" font-weight="800" fill="${C.mintDark}">Traj A (Success R = +1)</text>
        <text x="12" y="${yB + 44}" font-size="9.5" font-weight="800" fill="${C.roseDark}">${isSao ? 'Alt Rollout B (Critic TD Contrast, R = 0)' : 'Traj B (Fail R = 0 — shares identical T1/T2!)'}</text>
        ${edges}
        ${drawActNode(xs.t1, yA, 'T1: grep', 'good step', advA.t1, isSao ? 'pos' : 'pos', false)}
        ${drawObsNode(xs.o1, yA, 'obs₁', 'pos')}
        ${isGigpo ? '' : drawActNode(xs.s2, yA, 'T2: open', 'state s₂*', advA.t2, 'pos', false)}
        ${drawActNode(xs.t3, yA, 'T3: patch', 'pivotal fix', advA.t3, 'pos', isGigpo || isSao)}
        ${drawObsNode(xs.o3, yA, 'obs₃ ok', 'pos')}
        ${drawActNode(xs.t4, yA, 'T4: test', 'pytest', advA.t4, 'pos', false)}
        ${drawActNode(xs.t5, yA, 'T5: done', 'R = +1', advA.t5, 'pos', false)}

        ${drawActNode(xs.t1, yB, 'T1: grep', 'good step', advB.t1, isSao ? 'pos' : 'neg', false)}
        ${drawObsNode(xs.o1, yB, 'obs₁', 'neg')}
        ${isGigpo ? '' : drawActNode(xs.s2, yB, 'T2: open', 'state s₂*', advB.t2, isSao ? 'pos' : 'neg', false)}
        ${drawActNode(xs.t3, yB, 'T3: rm -rf', 'bad action', advB.t3, 'neg', isGigpo || isSao)}
        ${drawObsNode(xs.o3, yB, 'obs₃ err', 'neg')}
        ${drawActNode(xs.t4, yB, 'T4: loop', 'stuck', advB.t4, 'neg', false)}
        ${drawActNode(xs.t5, yB, 'T5: fail', 'R = 0', advB.t5, 'neg', false)}
        ${anchorOverlay}
      </svg>`;

      // ===== VIEW 2: Async Rollout Timeline Bar (640 x 180) =====
      const W2 = 640, H2 = 180, pL = 78, pR = 16, pT = 38, pB = 26;
      const plotW = W2 - pL - pR;
      const baseDur = 28;
      const slowDur = Math.round(baseDur * st.straggler);
      const workers = [
        { name: 'Worker 0', durs: [27, 29, 26, 28] },
        { name: 'Worker 1', durs: [30, 26, 28, 27] },
        { name: 'Worker 2', durs: [slowDur, 28, 27, 29], strag: true },
        { name: 'Worker 3', durs: [26, 30, 27, 28] }
      ];

      let horizon = Math.max(120, slowDur + 36);
      let busyTotal = 0, capTotal = 0, wasteTotal = 0;
      const laneH = (H2 - pT - pB) / 4;
      let laneSvg = '';

      if (!isSao) {
        // Group-of-4 synchronous barrier: wave 1 ends at max(d0) = slowDur; wave 2 runs after barrier
        const w1End = Math.max(27, 30, slowDur, 26);
        const w2End = w1End + 30;
        horizon = Math.max(130, w2End + 6);
        const xOf = t => pL + (t / horizon) * plotW;

        workers.forEach((wk, i) => {
          const y = pT + i * laneH;
          const d1 = wk.durs[0];
          const d2 = wk.durs[1];
          const wait1 = w1End - d1;
          busyTotal += d1 + d2;
          wasteTotal += wait1 + (30 - d2);
          capTotal += w2End;

          laneSvg += `<text x="${pL - 8}" y="${(y + laneH / 2 + 4).toFixed(1)}" text-anchor="end" font-size="9.8" font-weight="800" fill="${wk.strag ? C.roseDark : C.ink}">${wk.name}</text>`;
          laneSvg += `<rect x="${xOf(0).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${Math.max(4, xOf(d1) - xOf(0) - 1).toFixed(1)}" height="${(laneH - 8).toFixed(1)}" rx="5" fill="${wk.strag ? C.amber : C.purple}"/>`;
          laneSvg += `<text x="${((xOf(0) + xOf(d1)) / 2).toFixed(1)}" y="${(y + laneH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="8.8" font-weight="800" fill="#fff">${wk.strag ? 'Slow Sandbox ' + d1 + 's' : 'Prompt 1 · ' + d1 + 's'}</text>`;

          if (wait1 > 1) {
            laneSvg += `<rect x="${xOf(d1).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${Math.max(3, xOf(w1End) - xOf(d1) - 1).toFixed(1)}" height="${(laneH - 8).toFixed(1)}" rx="4" fill="#e6e8f4" stroke="#b3b8d2" stroke-dasharray="3 2"/>`;
            if (xOf(w1End) - xOf(d1) > 48) {
              laneSvg += `<text x="${((xOf(d1) + xOf(w1End)) / 2).toFixed(1)}" y="${(y + laneH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${C.roseDark}">BARRIER WAIT</text>`;
            }
          }
          // Wave 2
          laneSvg += `<rect x="${xOf(w1End + 2).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${Math.max(4, xOf(w1End + d2) - xOf(w1End + 2)).toFixed(1)}" height="${(laneH - 8).toFixed(1)}" rx="5" fill="${C.mint}"/>`;
          laneSvg += `<text x="${((xOf(w1End + 2) + xOf(w1End + d2)) / 2).toFixed(1)}" y="${(y + laneH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">P2</text>`;
        });
        // Group barrier vertical line
        const bx = xOf(w1End);
        laneSvg += `<line x1="${bx.toFixed(1)}" y1="${pT - 4}" x2="${bx.toFixed(1)}" y2="${H2 - pB}" stroke="${C.rose}" stroke-width="2" stroke-dasharray="4 3"/>`;
        laneSvg += `<text x="${clamp(bx, pL + 58, W2 - 64).toFixed(1)}" y="${pT - 8}" text-anchor="middle" font-size="8.8" font-weight="800" fill="${C.roseDark}">Group Barrier (${w1End}s)</text>`;
      } else {
        // SAO: single-rollout async stream (no group barrier!)
        horizon = Math.max(130, slowDur + 36);
        const xOf = t => pL + (t / horizon) * plotW;
        let pIdx = 1;
        workers.forEach((wk, i) => {
          const y = pT + i * laneH;
          laneSvg += `<text x="${pL - 8}" y="${(y + laneH / 2 + 4).toFixed(1)}" text-anchor="end" font-size="9.8" font-weight="800" fill="${wk.strag ? C.amberDark : C.ink}">${wk.name}</text>`;
          let tCur = 0;
          let k = 0;
          while (tCur < horizon - 6 && k < 6) {
            const rawD = wk.durs[k % wk.durs.length];
            const d = Math.min(rawD, horizon - tCur - 1.5);
            if (d < 5) break;
            const isSlowSeg = wk.strag && k === 0;
            const fill = isSlowSeg ? C.amber : (k % 2 === 0 ? C.mint : C.blue);
            laneSvg += `<rect x="${xOf(tCur).toFixed(1)}" y="${(y + 4).toFixed(1)}" width="${Math.max(4, xOf(tCur + d) - xOf(tCur) - 2).toFixed(1)}" height="${(laneH - 8).toFixed(1)}" rx="5" fill="${fill}"/>`;
            if (xOf(tCur + d) - xOf(tCur) > 34) {
              laneSvg += `<text x="${((xOf(tCur) + xOf(tCur + d)) / 2).toFixed(1)}" y="${(y + laneH / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">${isSlowSeg ? 'Slow ' + rawD + 's (async)' : 'P' + (pIdx++)}</text>`;
            }
            busyTotal += d;
            tCur += d + 1.5; // tiny 1.5s async handoff
            wasteTotal += 1.5;
            k++;
          }
          capTotal += horizon;
        });
      }

      const gpuUtil = clamp((busyTotal / Math.max(1, capTotal)) * 100, 15, 97);
      const wastePct = clamp((wasteTotal / Math.max(1, capTotal)) * 100, 1, 80);

      timeWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="Async rollout timeline showing GPU utilization and straggler wait bubbles">
        <text x="12" y="17" font-size="10.5" font-weight="800" fill="${C.muted}">${isSao ? 'SAO SINGLE-ROLLOUT ASYNC STREAM (ZERO GROUP BARRIER)' : st.algo.toUpperCase() + ' GROUP-OF-4 BARRIER TIMELINE'} — GPU UTIL ${fmt(gpuUtil, 1)}% · WASTE ${fmt(wastePct, 1)}%</text>
        ${laneSvg}
        <line x1="${pL}" y1="${H2 - pB}" x2="${W2 - pR}" y2="${H2 - pB}" stroke="#d5d8ec"/>
        <text x="${pL}" y="${H2 - 9}" font-size="9.2" fill="${C.muted}">0s</text>
        <text x="${((pL + W2 - pR) / 2).toFixed(1)}" y="${H2 - 9}" text-anchor="middle" font-size="9.2" fill="${C.muted}">Rollout Wall-Clock Time →</text>
        <text x="${W2 - pR}" y="${H2 - 9}" text-anchor="end" font-size="9.2" fill="${C.muted}">${horizon}s</text>
      </svg>`;

      const credLabel = isGrpo ? 'Episode-Only' : isGigpo ? `Anchor (ω=${fmt(st.omega, 1)})` : 'Skip-Obs GAE';
      const credCls = isGrpo ? 'rose' : isGigpo ? 'purple' : 'mint';
      const obsLabel = isSao ? 'Skip-Obs (0)' : isGigpo ? 'Masked (0)' : (st.grpoMaskObs ? 'Masked (0)' : 'Polluted!');
      const obsCls = obsPolluted ? 'rose' : 'mint';

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Credit Granularity</span><span class="mlq-kpi-val ${credCls}">${credLabel}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Tool Obs Tokens</span><span class="mlq-kpi-val ${obsCls}">${obsLabel}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">GPU Utilization</span><span class="mlq-kpi-val ${gpuUtil > 82 ? 'mint' : gpuUtil > 65 ? 'amber' : 'rose'}">${fmt(gpuUtil, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Straggler Waste</span><span class="mlq-kpi-val ${wastePct > 22 ? 'rose' : wastePct > 8 ? 'amber' : 'mint'}">${fmt(wastePct, 1)}%</span></div>
      `;

      note.className = 'mlq-lab-note ' + (isSao ? 'ok' : isGigpo ? (wastePct > 25 ? 'warn' : 'ok') : 'danger');
      if (isGrpo) {
        note.innerHTML = `<strong>Vanilla Multi-Turn GRPO breaks in 3 ways:</strong> (1) Every turn in Traj B gets uniform <code>−1.00</code>, punishing good prefix steps <code>T1/T2</code>; ${obsPolluted ? '(2) <strong>unmasked tool observations leak noisy gradients</strong> into policy loss; ' : '(2) masking obs helps, but turn credit is still coarse; '}(3) a ${fmt(st.straggler, 2)}× slow sandbox stalls all other group workers for <strong>${fmt(wastePct, 1)}%</strong> straggler waste!`;
      } else if (isGigpo) {
        note.innerHTML = `<strong>GiGPO (Feng et al., 2025):</strong> Zero critic &amp; zero extra rollouts! By matching the shared <strong>Anchor State s₂*</strong> across Traj A and B, GiGPO forms a local micro-group giving sharp step advantages <code>Â = Â_macro + ω·Â_micro = ±${fmt(1 + st.omega, 2)}</code> at the pivotal T3 split—though group-of-G sampling still incurs <strong>${fmt(wastePct, 1)}%</strong> straggler wait at ${fmt(st.straggler, 2)}× skew.`;
      } else {
        note.innerHTML = `<strong>SAO (Single-Rollout Async Optimization):</strong> Dropping group-of-G to <strong>1 rollout/prompt</strong> eliminates the group barrier completely (GPU utilization jumps to <strong>${fmt(gpuUtil, 1)}%</strong> even with a ${fmt(st.straggler, 2)}× slow sandbox!), while <strong>Skip-Obs GAE</strong> (<code>mask=0</code> on tool outputs) + a value critic + double-sided clipping delivers clean per-turn TD credit!`;
      }
    }

    body.querySelector('#ag-a-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-a]');
      if (!btn) return;
      st.algo = btn.dataset.a;
      body.querySelectorAll('#ag-a-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    maskBtn.addEventListener('click', () => {
      if (st.algo === 'grpo') {
        st.grpoMaskObs = !st.grpoMaskObs;
        render();
      }
    });
    stSlider.addEventListener('input', () => { st.straggler = parseFloat(stSlider.value); render(); });
    omSlider.addEventListener('input', () => { st.omega = parseFloat(omSlider.value); render(); });
    render();
  }

  /* =========================================================================
   * 26. MOPD-PIPELINE (On-Policy Distillation & 3-Stage MOPD — Kimi K3)
   * ========================================================================= */
  function labMopdPipeline(host) {
    const body = makeShell(
      host,
      'Frontier Consolidation Lab',
      'On-Policy Distillation & 3-Stage MOPD (Kimi K3)',
      'Compare Off-Policy SFT Distillation, Joint Multi-Domain RL, and 3-Stage MOPD across rollout horizon T and teacher specialization strength.'
    );

    const st = {
      mode: 'mopd', // offpolicy | joint_rl | mopd
      horizon: 128,
      spec: 0.85
    };

    body.innerHTML = `
      <div class="mlq-lab-actions" style="margin-top:0;margin-bottom:12px">
        <span class="mlq-seg" id="mp-m-seg" role="group" aria-label="Post-training distillation mode">
          <button type="button" data-m="offpolicy">Off-Policy SFT Distill</button>
          <button type="button" data-m="joint_rl">Joint Multi-Domain RL</button>
          <button type="button" data-m="mopd" class="active">3-Stage MOPD (Kimi K3)</button>
        </span>
      </div>
      <div class="mlq-lab-grid2">
        <div class="mlq-lab-stage" id="mp-dom-svg"></div>
        <div class="mlq-lab-stage" id="mp-tok-svg"></div>
      </div>
      <div class="mlq-legend">
        <span><i class="mlq-dot" style="background:#c5c9e0"></i>Isolated Stage-2 Expert Teacher</span>
        <span><i class="mlq-dot" style="background:${C.purple}"></i>Active Student Score</span>
        <span><i class="mlq-dot" style="background:${C.mint}"></i>Reverse-KL Reinforce (+Â_t)</span>
        <span><i class="mlq-dot" style="background:${C.rose}"></i>Reverse-KL Penalize (−Â_t) / Drop</span>
      </div>
      <div class="mlq-lab-kpis" id="mp-kpis"></div>
      <div class="mlq-lab-controls">
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Rollout Horizon (T tokens / steps)</span><code id="mp-t-val">128</code></span>
          <input type="range" id="mp-t" min="16" max="256" step="16" value="128" aria-label="Rollout horizon T">
        </label>
        <label class="mlq-ctrl">
          <span class="mlq-ctrl-top"><span>Teacher Specialization Strength</span><code id="mp-s-val">0.85</code></span>
          <input type="range" id="mp-s" min="0.20" max="1.00" step="0.05" value="0.85" aria-label="Teacher specialization strength">
        </label>
      </div>
      <div class="mlq-lab-note" id="mp-note"></div>
    `;

    const domWrap = body.querySelector('#mp-dom-svg');
    const tokWrap = body.querySelector('#mp-tok-svg');
    const kpis = body.querySelector('#mp-kpis');
    const note = body.querySelector('#mp-note');
    const tSlider = body.querySelector('#mp-t');
    const sSlider = body.querySelector('#mp-s');

    function render() {
      body.querySelector('#mp-t-val').textContent = String(st.horizon);
      body.querySelector('#mp-s-val').textContent = fmt(st.spec, 2);

      // 3 domains: Math, Coding Agent, General Agent
      const domains = [
        { name: 'Math', base: 58, lift: 34 },
        { name: 'Coding Agent', base: 54, lift: 36 },
        { name: 'General Agent', base: 59, lift: 31 }
      ];
      const teachers = domains.map(d => clamp(d.base + d.lift * st.spec, 50, 96));

      // Exposure-bias compounding drift grows superlinearly with horizon T in Off-Policy SFT
      const hFrac = st.horizon / 256;
      const offDrift = 22.0 * Math.pow(hFrac, 1.25);

      let scores = [];
      let seesawDrop = 0;
      let driftPct = 0;
      if (st.mode === 'offpolicy') {
        scores = teachers.map((tc, i) => clamp(tc * 0.94 - offDrift * (i === 1 ? 1.15 : 0.95), 32, 95));
        driftPct = offDrift;
        seesawDrop = 0;
      } else if (st.mode === 'joint_rl') {
        // Cross-domain see-saw: Math pushes up, Coding Agent & General Agent degrade due to reward/length interference
        const interference = 14.5 * (0.45 + 0.55 * st.spec);
        scores = [
          clamp(teachers[0] - 2.2 - 1.2 * hFrac, 40, 95),
          clamp(teachers[1] - interference * 0.92, 38, 95),
          clamp(teachers[2] - interference * 1.05, 38, 95)
        ];
        seesawDrop = ((teachers[1] - scores[1]) + (teachers[2] - scores[2])) / 2;
        driftPct = 1.4 * hFrac;
      } else {
        // 3-Stage MOPD: on-policy rollouts + isolated domain teachers -> unified peak, near-zero drift & zero see-saw!
        const synergy = 0.8 * st.spec;
        scores = teachers.map(tc => clamp(tc - 0.6 + synergy - 0.5 * hFrac, 50, 96.5));
        seesawDrop = 0;
        driftPct = 0.8 * hFrac;
      }

      const meanScore = scores.reduce((a, b) => a + b, 0) / 3;

      // ===== Left SVG: 3-Domain Capability Grouped Bar Chart (334 x 252) =====
      const W1 = 334, H1 = 252, pL = 36, pR = 14, pT = 36, pB = 54;
      const plotH = H1 - pT - pB;
      const yOf = v => pT + (1 - clamp(v / 100, 0, 1)) * plotH;
      const grpW = (W1 - pL - pR) / 3;
      let barsSvg = '';

      domains.forEach((d, i) => {
        const cx = pL + grpW * (i + 0.5);
        const bw = 28;
        const tVal = teachers[i];
        const sVal = scores[i];
        const diff = sVal - tVal;
        const sColor = st.mode === 'mopd' ? C.mint : (diff < -8 ? C.rose : C.purple);

        // Teacher ceiling bar (left)
        const ty = yOf(tVal);
        barsSvg += `<rect x="${(cx - bw - 3).toFixed(1)}" y="${ty.toFixed(1)}" width="${bw}" height="${(yOf(0) - ty).toFixed(1)}" rx="5" fill="#d5d9ec"/>`;
        barsSvg += `<text x="${(cx - bw / 2 - 3).toFixed(1)}" y="${(ty - 4).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="${C.muted}">${Math.round(tVal)}</text>`;

        // Student bar (right)
        const sy = yOf(sVal);
        barsSvg += `<rect x="${(cx + 3).toFixed(1)}" y="${sy.toFixed(1)}" width="${bw}" height="${(yOf(0) - sy).toFixed(1)}" rx="5" fill="${sColor}"/>`;
        barsSvg += `<text x="${(cx + bw / 2 + 3).toFixed(1)}" y="${(sy - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${sColor === C.mint ? C.mintDark : sColor === C.rose ? C.roseDark : C.purpleDark}">${Math.round(sVal)}</text>`;

        // Delta badge below domain name
        const deltaStr = (diff >= 0 ? '+' : '') + fmt(diff, 1);
        barsSvg += `<text x="${cx.toFixed(1)}" y="${H1 - 35}" text-anchor="middle" font-size="9.6" font-weight="800" fill="${C.ink}">${d.name}</text>`;
        barsSvg += `<text x="${cx.toFixed(1)}" y="${H1 - 21}" text-anchor="middle" font-size="8.8" font-weight="800" fill="${diff < -6 ? C.roseDark : C.mintDark}">${deltaStr} vs Tchr</text>`;
      });

      // Stage pipeline footer inside left SVG
      const modeCaption = st.mode === 'offpolicy'
        ? `Off-Policy SFT: −${fmt(driftPct, 1)} pts exposure drift at T=${st.horizon}`
        : st.mode === 'joint_rl'
          ? `Joint RL See-Saw: Coding & Agent drop −${fmt(seesawDrop, 1)} pts`
          : '3-Stage MOPD: SFT → 9 RL Teachers → On-Policy Distill';

      domWrap.innerHTML = `<svg viewBox="0 0 ${W1} ${H1}" role="img" aria-label="3-domain capability comparison across Math, Coding Agent, and General Agent">
        <text x="12" y="18" font-size="10.5" font-weight="800" fill="${C.muted}">3-DOMAIN CAPABILITY: TEACHER vs STUDENT</text>
        <line x1="${pL}" y1="${yOf(100).toFixed(1)}" x2="${W1 - pR}" y2="${yOf(100).toFixed(1)}" stroke="#eceef8"/>
        <line x1="${pL}" y1="${yOf(50).toFixed(1)}" x2="${W1 - pR}" y2="${yOf(50).toFixed(1)}" stroke="#e3e5f2" stroke-dasharray="3 3"/>
        <line x1="${pL}" y1="${yOf(0).toFixed(1)}" x2="${W1 - pR}" y2="${yOf(0).toFixed(1)}" stroke="#d5d8ec"/>
        <text x="${pL - 5}" y="${(yOf(100) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="${C.muted}">100</text>
        <text x="${pL - 5}" y="${(yOf(50) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="${C.muted}">50</text>
        <text x="${pL - 5}" y="${(yOf(0) + 3).toFixed(1)}" text-anchor="end" font-size="9" fill="${C.muted}">0</text>
        ${barsSvg}
        <text x="12" y="${H1 - 5}" font-size="9.2" font-weight="800" fill="${st.mode === 'mopd' ? C.mintDark : C.roseDark}">${modeCaption}</text>
      </svg>`;

      // ===== Right SVG: Token-Level Reverse-KL Advantage Strip (332 x 252) =====
      const W2 = 332, H2 = 252, qL = 16, qR = 14;
      const toks = ['Plan:', 'grep', 'bug', 'rm', 'patch', 'edge', 'test', 'pass'];
      const rawKL = [0.42, 0.74, 0.56, -0.92, 0.96, 0.68, 0.82, 0.48];
      const stepW = (W2 - qL - qR) / toks.length;
      const midY = 114;
      const maxBarH = 54;
      let tokSvg = '';

      if (st.mode === 'mopd') {
        toks.forEach((tk, i) => {
          const cx = qL + stepW * (i + 0.5);
          const adv = rawKL[i] * (0.45 + 0.75 * st.spec);
          const h = clamp(Math.abs(adv) / 1.25, 0.08, 1) * maxBarH;
          const pos = adv >= 0;
          const y = pos ? midY - h : midY;
          const fill = pos ? C.mint : C.rose;
          tokSvg += `<rect x="${(cx - 12).toFixed(1)}" y="${y.toFixed(1)}" width="24" height="${h.toFixed(1)}" rx="4" fill="${fill}"/>`;
          tokSvg += `<text x="${cx.toFixed(1)}" y="${(pos ? y - 4 : y + h + 11).toFixed(1)}" text-anchor="middle" font-size="8.4" font-weight="800" fill="${pos ? C.mintDark : C.roseDark}">${pos ? '+' : ''}${fmt(adv, 2)}</text>`;
          tokSvg += `<rect x="${(cx - 16).toFixed(1)}" y="186" width="32" height="19" rx="5" fill="${pos ? C.mintSoft : C.roseSoft}" stroke="${fill}"/>`;
          tokSvg += `<text x="${cx.toFixed(1)}" y="199" text-anchor="middle" font-size="8.4" font-weight="800" fill="${C.ink}">${tk}</text>`;
        });
        tokSvg += `<line x1="${qL}" y1="${midY}" x2="${W2 - qR}" y2="${midY}" stroke="#9ea4bf" stroke-width="1.3"/>`;
        tokSvg += `<text x="12" y="226" font-size="9.1" font-weight="700" fill="${C.mintDark}">On-policy y ~ π_student; frozen teacher scores EVERY token!</text>`;
        tokSvg += `<text x="12" y="241" font-size="9.0" font-weight="700" fill="${C.muted}">Â_t = sg[log π_teacher(y_t|y_&lt;t) − log π_student(y_t|y_&lt;t)]</text>`;
      } else if (st.mode === 'joint_rl') {
        toks.forEach((tk, i) => {
          const cx = qL + stepW * (i + 0.5);
          const isLast = i === toks.length - 1;
          const h = isLast ? 50 : 6;
          const y = midY - h;
          tokSvg += `<rect x="${(cx - 12).toFixed(1)}" y="${y.toFixed(1)}" width="24" height="${h.toFixed(1)}" rx="4" fill="${isLast ? C.amber : '#d4d8eb'}"/>`;
          tokSvg += `<text x="${cx.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="${isLast ? C.amberDark : C.muted}">${isLast ? '+1 bit' : '0'}</text>`;
          tokSvg += `<rect x="${(cx - 16).toFixed(1)}" y="186" width="32" height="19" rx="5" fill="#f1f3fa" stroke="#cfd3e6"/>`;
          tokSvg += `<text x="${cx.toFixed(1)}" y="199" text-anchor="middle" font-size="8.4" font-weight="700" fill="${C.ink}">${tk}</text>`;
        });
        tokSvg += `<line x1="${qL}" y1="${midY}" x2="${W2 - qR}" y2="${midY}" stroke="#9ea4bf" stroke-width="1.3"/>`;
        tokSvg += `<text x="12" y="226" font-size="9.1" font-weight="700" fill="${C.amberDark}">Sparse 1-bit scalar reward at t=T — no per-token credit!</text>`;
        tokSvg += `<text x="12" y="241" font-size="9.0" font-weight="700" fill="${C.muted}">Joint multi-domain RL triggers cross-domain see-saw!</text>`;
      } else {
        // Off-policy SFT: teacher-forced tokens + compounding exposure-bias drift curve over T
        const cTop = 44, cH = 96;
        const pts = [];
        for (let i = 0; i <= 40; i++) {
          const frac = i / 40;
          const tStep = frac * st.horizon;
          // P(off-distribution) = 1 - exp(-0.0042 * t^1.25)
          const errP = 1 - Math.exp(-0.0042 * Math.pow(tStep, 1.25));
          const px = qL + frac * (W2 - qL - qR);
          const py = cTop + (1 - clamp(errP, 0, 1)) * cH;
          pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
        }
        const endErr = (1 - Math.exp(-0.0042 * Math.pow(st.horizon, 1.25))) * 100;
        tokSvg += `<line x1="${qL}" y1="${cTop + cH}" x2="${W2 - qR}" y2="${cTop + cH}" stroke="#d5d8ec"/>`;
        tokSvg += `<polyline points="${pts.join(' ')}" fill="none" stroke="${C.rose}" stroke-width="2.8"/>`;
        tokSvg += `<text x="${qL}" y="${cTop + 10}" font-size="9" font-weight="800" fill="${C.roseDark}">Off-Distribution Drift: ${fmt(endErr, 0)}% at T=${st.horizon}</text>`;
        tokSvg += `<text x="${qL}" y="${cTop + cH + 14}" font-size="9" fill="${C.muted}">t=1 (teacher-forced)</text>`;
        tokSvg += `<text x="${W2 - qR}" y="${cTop + cH + 14}" text-anchor="end" font-size="9" font-weight="800" fill="${C.roseDark}">t=${st.horizon} (self-rollout)</text>`;

        // Golden prefix strip below
        toks.forEach((tk, i) => {
          const cx = qL + stepW * (i + 0.5);
          const drifted = i >= Math.max(2, Math.round(7 - 5 * hFrac));
          tokSvg += `<rect x="${(cx - 16).toFixed(1)}" y="182" width="32" height="19" rx="5" fill="${drifted ? C.roseSoft : C.blueSoft}" stroke="${drifted ? C.rose : C.blue}"/>`;
          tokSvg += `<text x="${cx.toFixed(1)}" y="195" text-anchor="middle" font-size="8.4" font-weight="800" fill="${drifted ? C.roseDark : C.ink}">${drifted ? 'err?' : tk}</text>`;
        });
        tokSvg += `<text x="12" y="224" font-size="9.1" font-weight="700" fill="${C.roseDark}">Exposure Bias: SFT never trains on student’s own errors!</text>`;
        tokSvg += `<text x="12" y="240" font-size="9.0" font-weight="700" fill="${C.muted}">Mistakes compound over horizon T=${st.horizon} without recovery.</text>`;
      }

      const rightTitle = st.mode === 'mopd'
        ? 'ON-POLICY REVERSE-KL ADVANTAGE STRIP (Â_t)'
        : st.mode === 'joint_rl'
          ? 'SPARSE OUTCOME REWARD (1 BIT / EPISODE)'
          : 'OFF-POLICY SFT EXPOSURE-BIAS DRIFT vs T';

      tokWrap.innerHTML = `<svg viewBox="0 0 ${W2} ${H2}" role="img" aria-label="${rightTitle}">
        <text x="12" y="18" font-size="10.5" font-weight="800" fill="${C.muted}">${rightTitle}</text>
        ${tokSvg}
      </svg>`;

      const sigLabel = st.mode === 'mopd' ? `${st.horizon} dense KL/rollout` : st.mode === 'joint_rl' ? '1 bit / episode' : 'Off-policy CE';
      const sigCls = st.mode === 'mopd' ? 'mint' : st.mode === 'joint_rl' ? 'amber' : 'rose';

      kpis.innerHTML = `
        <div class="mlq-kpi"><span class="mlq-kpi-label">Mean 3-Domain</span><span class="mlq-kpi-val ${meanScore > 78 ? 'mint' : meanScore > 68 ? 'amber' : 'rose'}">${fmt(meanScore, 1)}%</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">See-Saw Penalty</span><span class="mlq-kpi-val ${seesawDrop > 2 ? 'rose' : 'mint'}">${seesawDrop > 0.1 ? '−' + fmt(seesawDrop, 1) + ' pts' : '0.0 pts'}</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Exposure Drift</span><span class="mlq-kpi-val ${driftPct > 6 ? 'rose' : 'mint'}">${fmt(driftPct, 1)} pts</span></div>
        <div class="mlq-kpi"><span class="mlq-kpi-label">Signal Density</span><span class="mlq-kpi-val ${sigCls}">${sigLabel}</span></div>
      `;

      note.className = 'mlq-lab-note ' + (st.mode === 'mopd' ? 'ok' : st.mode === 'joint_rl' ? 'warn' : 'danger');
      if (st.mode === 'offpolicy') {
        note.innerHTML = `<strong>Off-Policy SFT Distillation (Exposure Bias):</strong> Training only on teacher-generated prefixes leaves the student blind to its own mistakes. As rollout horizon grows to <strong>T = ${st.horizon}</strong>, compounding drift cuts mean 3-domain score down to <strong>${fmt(meanScore, 1)}%</strong> (−${fmt(driftPct, 1)} pts).`;
      } else if (st.mode === 'joint_rl') {
        note.innerHTML = `<strong>Joint Multi-Domain RL (Cross-Domain See-Saw):</strong> On-policy RL eliminates exposure bias, but optimizing Math, Coding Agent, and General Agent in one run creates conflicting rollout lengths and gradient interference — causing a <strong>−${fmt(seesawDrop, 1)} pt see-saw drop</strong> on Coding/Agent with only 1-bit episode feedback.`;
      } else {
        note.innerHTML = `<strong>3-Stage MOPD (Kimi K3 Paradigm):</strong> Stage 1 SFT → Stage 2 isolated domain RL teachers (3 domains × 3 effort tiers = 9 experts) → Stage 3 <strong>On-Policy Reverse-KL Distillation</strong>! The student generates its own rollouts and receives <strong>${st.horizon} dense token-level advantages</strong> <code>Â_t = log π_teacher − log π_student</code>, consolidating all 3 domains to <strong>${fmt(meanScore, 1)}%</strong> with zero see-saw and zero exposure bias!`;
      }
    }

    body.querySelector('#mp-m-seg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-m]');
      if (!btn) return;
      st.mode = btn.dataset.m;
      body.querySelectorAll('#mp-m-seg button').forEach(b => b.classList.toggle('active', b === btn));
      render();
    });
    tSlider.addEventListener('input', () => { st.horizon = parseInt(tSlider.value, 10); render(); });
    sSlider.addEventListener('input', () => { st.spec = parseFloat(sSlider.value); render(); });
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
    'lora': labLora,
    'ddp': labDdp,
    'batchnorm': host => labNorms(host, 'batchnorm'),
    'debug-rmsnorm': host => labNorms(host, 'debug-rmsnorm'),
    'nan': labNan,
    'contrastive': labContrastive,
    'leakage': labLeakage,
    'workers': labWorkers,
    'rag': labRag,
    'eta': labEta,
    'debug-transformer': labDebugTransformer,
    'llm-serving': labLlmServing,
    'alignment': labAlignment,
    'grpo-variants': labGrpoVariants,
    'agentic-rl': labAgenticRl,
    'mopd-pipeline': labMopdPipeline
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
