// Interactive 5-Stage Training Pipeline Comparator for GRPO, Dr. GRPO, DAPO, GSPO, and CISPO.
// Paper-faithful formulas & defaults:
// - GRPO:     Shao et al., arXiv:2402.03300 (Eq. 3)
// - Dr. GRPO: Liu et al.,  arXiv:2503.20783
// - DAPO:     Yu et al.,   arXiv:2503.14476 (Eq. 8)
// - GSPO:     Zheng et al., arXiv:2507.18071 (§§4–5, Eqs. 5–10; §5.1 eps_low=3e-4, eps_high=4e-4)
// - CISPO:    MiniMax-M1,  arXiv:2506.13585 (Eq. 4)
function grpoVariantsLab(host) {
  'use strict';

  const math = (parts, ...args) => tex(String.raw(parts, ...args));
  const fmt = (n, digits = 4) => {
    if (!Number.isFinite(n)) return '0';
    const v = Math.abs(n) < 1e-12 ? 0 : n;
    return Number(v.toFixed(digits)).toString();
  };
  const fmtSigned = (n, digits = 4) => {
    if (!Number.isFinite(n) || Math.abs(n) < 1e-12) return '0';
    const s = Number(Math.abs(n).toFixed(digits)).toString();
    return (n > 0 ? '+' : '-') + s;
  };
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

  const L_MAX = 400;

  // Concrete 5-token MoE routing-jitter multipliers around the base ratio.
  // Product of jitter factors is 1.0000 so geometric mean cancels opposing spikes cleanly.
  const MOE_JITTER_LOG_DELTAS = [0.4700, -0.4700, 0.3716, -0.3716, 0.0000];
  const MOE_TOKEN_LABELS = ['Step', 'Wait', 'factor', 'check', '42'];

  const REWARD_PRESETS = [
    { id: 'mixed',    label: '[1, 0, 0, 0]', tag: 'Hard · 1/4 pass', rewards: [1, 0, 0, 0] },
    { id: 'balanced', label: '[1, 1, 0, 0]', tag: 'Mid · 2/4 pass',  rewards: [1, 1, 0, 0] },
    { id: 'allpass',  label: '[1, 1, 1, 1]', tag: 'All-pass tie',    rewards: [1, 1, 1, 1] },
    { id: 'allfail',  label: '[0, 0, 0, 0]', tag: 'All-fail tie',    rewards: [0, 0, 0, 0] }
  ];

  const VARIANTS = {
    grpo: {
      id: 'grpo',
      name: 'Vanilla GRPO',
      short: 'GRPO',
      paper: 'DeepSeekMath (2402.03300)',
      epsLow: 0.20,
      epsHigh: 0.20,
      isSeq: false,
      isDetached: false,
      modified: new Set(),
      tagline: 'Critic-free baseline: group z-score advantage, token-level PPO clipping, and per-response average reduction.',
      problem: 'Baseline (suffers difficulty bias, length bias, tie waste, token clip saturation, and MoE routing noise)'
    },
    dr_grpo: {
      id: 'dr_grpo',
      name: 'Dr. GRPO',
      short: 'Dr. GRPO',
      paper: 'Understanding R1-Zero (2503.20783)',
      epsLow: 0.20,
      epsHigh: 0.20,
      isSeq: false,
      isDetached: false,
      modified: new Set([2, 5]),
      tagline: 'Fixes two systematic GRPO biases: removes \\(1/\\sigma_r\\) difficulty scaling in Stage 2 and replaces \\(1/|y_i|\\) with fixed \\(1/L_{\\max}\\) in Stage 5.',
      problem: 'Removes difficulty reweighting and response-length bias'
    },
    dapo: {
      id: 'dapo',
      name: 'DAPO',
      short: 'DAPO',
      paper: 'ByteDance DAPO (2503.14476)',
      epsLow: 0.20,
      epsHigh: 0.28,
      isSeq: false,
      isDetached: false,
      modified: new Set([1, 4, 5]),
      tagline: 'Modifies Stages 1, 4, and 5: drops zero-variance groups (Dynamic Sampling), widens upper clip to \\(\\epsilon_{\\text{high}}=0.28\\) (Clip-Higher), and normalizes per token.',
      problem: 'Stops entropy collapse (Clip-Higher), tie waste (Dynamic Sampling), and long-CoT dilution'
    },
    gspo: {
      id: 'gspo',
      name: 'GSPO',
      short: 'GSPO',
      paper: 'Qwen GSPO (2507.18071)',
      epsLow: 0.0003,
      epsHigh: 0.0004,
      isSeq: true,
      isDetached: false,
      modified: new Set([3, 4]),
      tagline: 'Aligns importance ratio with reward granularity: replaces token ratios with length-normalized sequence ratio \\(s_i(\\theta)\\) and clips entire responses at \\(3\\!\\times\\!10^{-4}/4\\!\\times\\!10^{-4}\\).',
      problem: 'Stabilizes MoE & long-horizon RL via sequence-level geometric-mean ratio and response clipping'
    },
    cispo: {
      id: 'cispo',
      name: 'CISPO',
      short: 'CISPO',
      paper: 'MiniMax-M1 (2506.13585)',
      epsLow: 1.00, // No positive lower floor in MiniMax-M1 Eq. 4: clip(r, 0, 1 + eps_high)
      epsHigh: 0.28,
      isSeq: false,
      isDetached: true,
      modified: new Set([4, 5]),
      tagline: 'Clips the detached importance weight instead of the surrogate branch, so \\(\\nabla_\\theta \\log \\pi_\\theta\\) never zeroes out on rare reflection tokens — plus token-level reduction.',
      problem: 'Preserves non-zero gradient on high-leverage low-prob tokens ("Wait", "Aha") while capping IS weight'
    }
  };

  const VARIANT_ORDER = ['grpo', 'dr_grpo', 'dapo', 'gspo', 'cispo'];

  const state = {
    tab: 'grpo',         // 'grpo' | 'dr_grpo' | 'dapo' | 'gspo' | 'cispo' | 'compare'
    preset: 'mixed',     // 'mixed' | 'balanced' | 'allpass' | 'allfail'
    sign: 'pos',         // 'pos' (winning response) | 'neg' (losing response)
    lenPos: 100,         // L+
    lenNeg: 300,         // L-
    tokRatio: 1.60,      // r_{i,t} in [0.50, 1.80]
    seqRatio: 1.0002,    // s_i(theta) in [0.9990, 1.0012]
    moeJitter: false
  };

  function getPreset() {
    return REWARD_PRESETS.find(p => p.id === state.preset) || REWARD_PRESETS[0];
  }

  function computeGroupStats(rewards) {
    const G = rewards.length;
    const mean = rewards.reduce((a, b) => a + b, 0) / G;
    const variance = rewards.reduce((a, r) => a + (r - mean) ** 2, 0) / G;
    const std = Math.sqrt(variance);
    const isTie = std < 1e-12;
    const lengths = rewards.map(r => (r > 0 ? state.lenPos : state.lenNeg));
    const totalTokens = lengths.reduce((a, b) => a + b, 0);
    return { G, mean, std, isTie, lengths, totalTokens };
  }

  function evaluateVariant(variantId, signOverride, ratioOverride) {
    const v = VARIANTS[variantId];
    const preset = getPreset();
    const gs = computeGroupStats(preset.rewards);
    const sign = signOverride || state.sign;

    // Pick inspected response matching the requested sign (or fallback to response 0 on tie).
    let inspectedIdx = preset.rewards.findIndex(r => (sign === 'pos' ? r > 0 : r === 0));
    let signAvailable = inspectedIdx !== -1;
    if (!signAvailable) inspectedIdx = 0;

    const rVal = preset.rewards[inspectedIdx];
    const L_i = gs.lengths[inspectedIdx];

    // Stage 1: Group Filter
    const dropped = variantId === 'dapo' && gs.isTie;

    // Stage 2: Advantage
    let A = 0;
    if (!gs.isTie) {
      A = variantId === 'dr_grpo' ? (rVal - gs.mean) : (rVal - gs.mean) / gs.std;
    }

    // Stage 3: Policy Ratio
    let ratio;
    if (typeof ratioOverride === 'number') {
      ratio = ratioOverride;
    } else if (v.isSeq) {
      ratio = state.seqRatio;
    } else {
      ratio = state.tokRatio;
    }

    // MoE jitter token breakdown centered on the realistic sequence ratio s_i(theta)
    const baseForMoe = state.seqRatio;
    const moeTokens = MOE_JITTER_LOG_DELTAS.map((dl, idx) => {
      const tr = baseForMoe * Math.exp(dl);
      return { token: MOE_TOKEN_LABELS[idx], ratio: tr, logDelta: dl };
    });
    const moeGeomMean = Math.exp(
      moeTokens.reduce((acc, tk) => acc + Math.log(tk.ratio), 0) / moeTokens.length
    );

    const lo = 1 - v.epsLow;
    const hi = 1 + v.epsHigh;
    const clippedRatio = clamp(ratio, lo, hi);

    // Stage 4: Clipping Mechanism & Pre-Reduction Derivative w.r.t. log pi_theta(y_{i,t})
    let preDeriv = 0;
    let status = 'active'; // 'dropped' | 'tie' | 'saturated' | 'capped-active' | 'active'
    let statusLabel = 'Active gradient';

    if (dropped) {
      status = 'dropped';
      statusLabel = 'Group dropped & refilled';
      preDeriv = 0;
    } else if (gs.isTie || Math.abs(A) < 1e-12) {
      status = 'tie';
      statusLabel = 'Zero advantage (tie)';
      preDeriv = 0;
    } else if (v.isDetached) {
      // CISPO: sg(clip(r, 1-eps_low, 1+eps_high)) * A * log pi
      preDeriv = clippedRatio * A;
      if (ratio > hi || ratio < lo) {
        status = 'capped-active';
        statusLabel = 'Weight capped · grad ≠ 0';
      } else {
        status = 'active';
        statusLabel = 'Unclipped · grad active';
      }
    } else {
      // PPO-style min(u*A, clip(u)*A) — applies to both token ratio r and GSPO sequence ratio s_i
      const rawBranch = ratio * A;
      const clipBranch = clippedRatio * A;
      // Saturated iff the constant clipped branch is strictly smaller than the raw branch
      const isSaturated = (A > 0 && ratio > hi) || (A < 0 && ratio < lo);
      if (isSaturated) {
        status = 'saturated';
        statusLabel = 'Clipped · gradient = 0';
        preDeriv = 0;
      } else {
        status = 'active';
        const outOtherSide = (A > 0 && ratio < lo) || (A < 0 && ratio > hi);
        statusLabel = outOtherSide ? 'Raw branch active (unclipped side)' : 'Active inside band';
        preDeriv = rawBranch; // d/d(log pi) of r*A is r*A; for GSPO d(s_i)/d(ell_{i,t}) = s_i / L_i handled below
      }
      void clipBranch;
    }

    // Stage 5: Loss Reduction multiplier on d/d(ell_{i,t})
    let redFactor = 0;
    if (!dropped) {
      if (variantId === 'grpo') {
        redFactor = 1 / (gs.G * L_i);
      } else if (variantId === 'dr_grpo') {
        redFactor = 1 / (gs.G * L_MAX);
      } else if (variantId === 'dapo' || variantId === 'cispo') {
        redFactor = 1 / gs.totalTokens;
      } else if (variantId === 'gspo') {
        // J_GSPO = (1/G) sum_i f(s_i, A_i), and d(s_i)/d(ell_{i,t}) = s_i / L_i
        redFactor = 1 / (gs.G * L_i);
      }
    }

    const tokenGrad = preDeriv * redFactor;

    // For GSPO, pre-reduction derivative w.r.t. single token log-prob is (s_i * A / L_i) when active
    const singleTokenPreDeriv = v.isSeq ? (preDeriv / L_i) : preDeriv;

    // Length-bias ratio between L+ and L- (at ratio = 1, comparing per-token weight magnitudes on pos vs neg)
    let lenBiasRatio = 1;
    if (variantId === 'grpo' || variantId === 'gspo') {
      lenBiasRatio = state.lenNeg / state.lenPos;
    }

    return {
      variant: v,
      preset,
      gs,
      sign,
      signAvailable,
      inspectedIdx,
      rVal,
      L_i,
      dropped,
      A,
      ratio,
      lo,
      hi,
      clippedRatio,
      preDeriv,
      singleTokenPreDeriv,
      redFactor,
      tokenGrad,
      status,
      statusLabel,
      lenBiasRatio,
      moeTokens,
      moeGeomMean
    };
  }

  function renderStageCards(ev) {
    const v = ev.variant;
    const mod = n => v.modified.has(n);
    const badge = n => {
      if (v.id === 'grpo') return `<span class="grpo-badge is-base">Baseline</span>`;
      return mod(n)
        ? `<span class="grpo-badge is-mod">Modified by ${esc(v.short)}</span>`
        : `<span class="grpo-badge is-base">Unchanged (GRPO)</span>`;
    };

    // Stage 1 content
    let s1Formula, s1Detail;
    if (v.id === 'dapo') {
      s1Formula = math`0 < \sum_{i=1}^G r_i < G`;
      s1Detail = ev.dropped
        ? `Tie group ${esc(ev.preset.label)} is <b>dropped &amp; refilled</b> — zero wasted gradient step.`
        : `Mixed group ${esc(ev.preset.label)} passes Dynamic Sampling (${ev.gs.G} kept).`;
    } else {
      s1Formula = math`\text{Keep all } G=${ev.gs.G}`;
      s1Detail = ev.gs.isTie
        ? `Tie group ${esc(ev.preset.label)} is kept even though ${math`\hat A_i=0`} (wasted rollout compute).`
        : `All ${ev.gs.G} sampled responses kept in batch.`;
    }

    // Stage 2 content
    let s2Formula, s2Detail;
    if (v.id === 'dr_grpo') {
      s2Formula = math`\hat A_i = r_i - \bar r`;
      s2Detail = ev.gs.isTie
        ? `Tie: ${math`\bar r=${fmt(ev.gs.mean, 2)},\; \hat A_i=0`}.`
        : `No ${math`1/\sigma_r`} division: ${math`\hat A_i=${fmtSigned(ev.A, 3)}`} (drops difficulty bias).`;
    } else {
      s2Formula = math`\hat A_i = \frac{r_i - \bar r}{\sigma_r}`;
      s2Detail = ev.dropped
        ? `Skipped — group filtered in Stage 1.`
        : ev.gs.isTie
          ? `Tie (${math`\sigma_r=0`}): guarded to ${math`\hat A_i=0`}.`
          : `${math`\bar r=${fmt(ev.gs.mean, 2)},\ \sigma_r=${fmt(ev.gs.std, 3)} \implies \hat A_i=${fmtSigned(ev.A, 3)}`}.`;
    }

    // Stage 3 content
    let s3Formula, s3Detail;
    if (v.id === 'gspo') {
      s3Formula = math`s_i(\theta)=\exp\!\Bigl(\frac{1}{|y_i|}\sum_t \log r_{i,t}\Bigr)`;
      s3Detail = `Sequence geometric mean ${math`s_i=${fmt(ev.ratio, 4)}`} — cancels per-token routing jitter across ${math`|y_i|=${ev.L_i}`}.`;
    } else {
      s3Formula = math`r_{i,t}(\theta)=\frac{\pi_\theta(y_{i,t}\mid x,y_{i,<t})}{\pi_{\text{old}}(y_{i,t}\mid x,y_{i,<t})}`;
      s3Detail = `Per-token ratio ${math`r_{i,t}=${fmt(ev.ratio, 2)}`} evaluated independently at each token.`;
    }

    // Stage 4 content
    let s4Formula, s4Detail;
    if (v.id === 'cispo') {
      s4Formula = math`\operatorname{sg}\!\bigl(c(r_{i,t})\bigr)\hat A_i \log\pi_\theta`;
      s4Detail = `Detached weight ${math`c\in[0,\ ${fmt(ev.hi, 2)}]`} (${math`\epsilon_{\text{high}}=0.28`}); gradient ${math`\nabla_\theta\log\pi_\theta`} is <b>never zeroed</b>.`;
    } else if (v.id === 'gspo') {
      s4Formula = math`\min\!\bigl(s_i\hat A_i,\; c(s_i)\hat A_i\bigr)`;
      s4Detail = `Response-level clip at §5.1 band ${math`[${fmt(ev.lo, 4)},\ ${fmt(ev.hi, 4)}]`} (${math`3\!\times\!10^{-4}\!/4\!\times\!10^{-4}`}).`;
    } else if (v.id === 'dapo') {
      s4Formula = math`\min\!\bigl(r_{i,t}\hat A_i,\; c(r_{i,t})\hat A_i\bigr)`;
      s4Detail = `Clip-Higher widens upper bound to ${math`\epsilon_{\text{high}}=0.28`} (${math`[0.80,\ 1.28]`}) vs GRPO's ${math`0.20`}.`;
    } else {
      s4Formula = math`\min\!\bigl(r_{i,t}\hat A_i,\; c(r_{i,t})\hat A_i\bigr)`;
      s4Detail = `Symmetric PPO min-clip at ${math`[${fmt(ev.lo, 2)},\ ${fmt(ev.hi, 2)}]`}; clips ${math`A>0`} above ${math`1.20`} and ${math`A<0`} below ${math`0.80`}.`;
    }

    // Stage 5 content
    let s5Formula, s5Detail;
    if (v.id === 'dr_grpo') {
      s5Formula = math`\frac{1}{G\,L_{\max}}\sum_{i=1}^G\sum_{t=1}^{|y_i|}`;
      s5Detail = `Fixed denominator ${math`G L_{\max}=${ev.gs.G * L_MAX}`} removes ${math`1/|y_i|`} length bias completely.`;
    } else if (v.id === 'dapo' || v.id === 'cispo') {
      s5Formula = math`\frac{1}{\sum_{j=1}^G |y_j|}\sum_{i=1}^G\sum_{t=1}^{|y_i|}`;
      s5Detail = `Token-level average over ${math`\sum_j |y_j|=${ev.gs.totalTokens}`} valid tokens (equal weight per token).`;
    } else if (v.id === 'gspo') {
      s5Formula = math`\frac{1}{G}\sum_{i=1}^G f(s_i,\hat A_i)`;
      s5Detail = `Group mean over ${math`G=${ev.gs.G}`} sequences; ${math`\partial s_i/\partial \ell_{i,t}=s_i/|y_i|`} spreads ${math`1/|y_i|`} across tokens.`;
    } else {
      s5Formula = math`\frac{1}{G}\sum_{i=1}^G \frac{1}{|y_i|}\sum_{t=1}^{|y_i|}`;
      s5Detail = `Per-response mean: ${math`1/(G|y_i|)=1/${ev.gs.G * ev.L_i}`} (${fmt(ev.lenBiasRatio, 2)}× length ratio ${math`L^-/L^+`}).`;
    }

    const stages = [
      { num: 1, title: '1. Group Filter', formula: s1Formula, detail: s1Detail },
      { num: 2, title: '2. Advantage', formula: s2Formula, detail: s2Detail },
      { num: 3, title: '3. Policy Ratio', formula: s3Formula, detail: s3Detail },
      { num: 4, title: '4. Clipping', formula: s4Formula, detail: s4Detail },
      { num: 5, title: '5. Reduction', formula: s5Formula, detail: s5Detail }
    ];

    return `<div class="grpo-pipeline" role="list" aria-label="5-stage training pipeline">
      ${stages.map((st, idx) => `
        <div class="grpo-stage ${mod(st.num) ? 'is-modified' : 'is-baseline'}" role="listitem">
          <div class="grpo-stage-head">
            <span class="grpo-stage-title">${esc(st.title)}</span>
            ${badge(st.num)}
          </div>
          <div class="grpo-stage-eq">${st.formula}</div>
          <p class="grpo-stage-desc">${st.detail}</p>
        </div>
        ${idx < stages.length - 1 ? `<div class="grpo-arrow" aria-hidden="true">${icon('arrow', 18)}</div>` : ''}
      `).join('')}
    </div>`;
  }

  function renderClipCurveSvg(ev) {
    const v = ev.variant;
    const W = 440, H = 196;
    const padL = 52, padR = 18, padT = 22, padB = 34;
    const pW = W - padL - padR;
    const pH = H - padT - padB;

    const xMin = v.isSeq ? 0.9990 : 0.50;
    const xMax = v.isSeq ? 1.0012 : 1.80;
    const signNum = ev.gs.isTie ? (state.sign === 'pos' ? 1 : -1) : (ev.A >= 0 ? 1 : -1);
    const A_plot = ev.gs.isTie ? signNum : ev.A; // unit advantage fallback on tie so curve shape stays visible
    const baseEv = evaluateVariant('grpo', ev.sign, ev.ratio);
    const A_base = ev.gs.isTie ? signNum : baseEv.A;
    const yAbsMax = Math.max(2.0, Math.max(Math.abs(A_plot), Math.abs(A_base)) * xMax * 1.08);
    const yMin = -yAbsMax;
    const yMax = yAbsMax;

    const sx = x => padL + ((x - xMin) / (xMax - xMin)) * pW;
    const sy = y => padT + ((yMax - y) / (yMax - yMin)) * pH;

    // Evaluate pre-reduction derivative curve for a given variant at ratio u
    function derivAt(vid, u, A_val) {
      const vr = VARIANTS[vid];
      const lo = 1 - vr.epsLow, hi = 1 + vr.epsHigh;
      if (vr.isDetached) return clamp(u, lo, hi) * A_val;
      if ((A_val > 0 && u > hi) || (A_val < 0 && u < lo)) return 0;
      return u * A_val;
    }

    const steps = 160;
    const makeSegments = (vid, A_val) => {
      // Split polyline on discontinuities so zero-drops look crisp instead of sloped diagonals
      const segs = [];
      let cur = [];
      let prevY = null;
      for (let i = 0; i <= steps; i++) {
        const u = xMin + (i / steps) * (xMax - xMin);
        const y = derivAt(vid, u, A_val);
        if (prevY !== null && Math.abs(y - prevY) > Math.abs(A_val) * 0.35) {
          if (cur.length) segs.push(cur);
          cur = [];
        }
        cur.push(`${sx(u).toFixed(1)},${sy(y).toFixed(1)}`);
        prevY = y;
      }
      if (cur.length) segs.push(cur);
      return segs;
    };

    const activeSegs = makeSegments(v.id, A_plot);
    const baseSegs = (!v.isSeq && v.id !== 'grpo') ? makeSegments('grpo', A_base) : [];

    const bandLeft = sx(clamp(ev.lo, xMin, xMax));
    const bandRight = sx(clamp(ev.hi, xMin, xMax));
    const curX = sx(clamp(ev.ratio, xMin, xMax));
    const curYVal = ev.dropped || ev.gs.isTie ? 0 : derivAt(v.id, ev.ratio, A_plot);
    const curY = sy(curYVal);

    const xTicks = v.isSeq
      ? [0.9990, 0.9997, 1.0000, 1.0004, 1.0012]
      : (v.id === 'dapo' || v.id === 'cispo')
        ? [0.50, 0.80, 1.00, 1.28, 1.80]
        : [0.50, 0.80, 1.00, 1.20, 1.80];

    const yZero = sy(0);
    const strokeCol = v.id === 'cispo' ? '#139884' : v.id === 'gspo' ? '#d97706' : '#6444d8';

    const xAxisCaption = v.isSeq
      ? 'Sequence ratio s<tspan dy="3" font-size="75%">i</tspan><tspan dy="-3">(θ)</tspan>'
      : 'Token ratio r<tspan dy="3" font-size="75%">i,t</tspan><tspan dy="-3">(θ)</tspan>';

    return `<svg class="grpo-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Derivative of policy objective versus importance ratio">
      <rect x="${bandLeft.toFixed(1)}" y="${padT}" width="${Math.max(2, bandRight - bandLeft).toFixed(1)}" height="${pH}" fill="${v.id === 'cispo' ? '#e7f8f3' : '#f1edff'}" opacity="0.85"/>
      <line x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" stroke="#b8bdd6" stroke-width="1.2"/>
      <line x1="${sx(1.0).toFixed(1)}" y1="${padT}" x2="${sx(1.0).toFixed(1)}" y2="${H - padB}" stroke="#d2d6ea" stroke-dasharray="3 3"/>
      ${baseSegs.map(pts => `<polyline points="${pts.join(' ')}" fill="none" stroke="#9ea4bf" stroke-width="1.7" stroke-dasharray="5 4"/>`).join('')}
      ${activeSegs.map(pts => `<polyline points="${pts.join(' ')}" fill="none" stroke="${strokeCol}" stroke-width="2.8" stroke-linecap="round"/>`).join('')}
      <line x1="${curX.toFixed(1)}" y1="${padT}" x2="${curX.toFixed(1)}" y2="${H - padB}" stroke="${strokeCol}" stroke-width="1" stroke-dasharray="2 3" opacity="0.7"/>
      <circle cx="${curX.toFixed(1)}" cy="${curY.toFixed(1)}" r="5.5" fill="${strokeCol}" stroke="#fff" stroke-width="2"/>
      <text x="${padL}" y="14" font-size="10.5" font-weight="750" fill="#464d6b">∂(obj)/∂(log π)  ${ev.gs.isTie ? '(shape at unit A; actual tie = 0)' : ''}</text>
      <text x="${W - padR}" y="14" text-anchor="end" font-size="10" font-weight="700" fill="${strokeCol}">${esc(v.short)}${baseSegs.length ? ' (solid) vs GRPO (dashed)' : ''}</text>
      <text x="${padL - 7}" y="${(yZero + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#5e6584">0</text>
      <text x="${padL - 7}" y="${(padT + 8).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#5e6584">+${yAbsMax.toFixed(1)}</text>
      <text x="${padL - 7}" y="${(H - padB).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#5e6584">−${yAbsMax.toFixed(1)}</text>
      ${xTicks.map(t => {
        const tx = sx(t);
        const lbl = v.isSeq ? t.toFixed(4) : t.toFixed(2);
        return `<line x1="${tx.toFixed(1)}" y1="${H - padB}" x2="${tx.toFixed(1)}" y2="${H - padB + 4}" stroke="#9aa0bc"/>
                <text x="${tx.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle" font-size="9.2" fill="#525978">${lbl}</text>`;
      }).join('')}
      <text x="${(padL + pW / 2).toFixed(1)}" y="${H - 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#464d6b">${xAxisCaption}</text>
    </svg>`;
  }

  function renderMoePanel(ev) {
    const v = ev.variant;
    const lo = 1 - v.epsLow, hi = 1 + v.epsHigh;
    const grpoLo = 0.80, grpoHi = 1.20;
    const isPos = ev.gs.isTie ? (state.sign === 'pos') : (ev.A >= 0);

    const bars = ev.moeTokens.map(tk => {
      const pct = clamp(((tk.ratio - 0.4) / 1.8) * 100, 6, 100);
      const tokenClipped = isPos ? tk.ratio > grpoHi : tk.ratio < grpoLo;
      const cls = tokenClipped ? 'is-spike' : 'is-calm';
      return `<div class="grpo-moe-row">
        <span class="grpo-moe-tok">${esc(tk.token)}</span>
        <div class="grpo-moe-track"><i class="${cls}" style="width:${pct.toFixed(1)}%"></i></div>
        <span class="grpo-moe-num">${math`${fmt(tk.ratio, 3)}`}</span>
        <span class="grpo-moe-flag ${cls}">${tokenClipped ? 'Token clipped' : 'Inside band'}</span>
      </div>`;
    }).join('');

    const seqClipped = isPos ? ev.moeGeomMean > (1 + VARIANTS.gspo.epsHigh) : ev.moeGeomMean < (1 - VARIANTS.gspo.epsLow);
    const activeNote = v.isSeq
      ? `GSPO collapses all 5 jittered token ratios into one sequence ratio ${math`s_i(\theta)=${fmt(ev.moeGeomMean, 4)}`} (${seqClipped ? 'whole response clipped coherently' : `inside §5.1 band ${math`[${fmt(lo, 4)}, ${fmt(hi, 4)}]`}`}).`
      : `Under token-level ${esc(v.short)}, MoE expert-routing switches push individual tokens far outside ${math`[0.80, 1.20]`} even when the response's geometric mean stays at ${math`s_i=${fmt(ev.moeGeomMean, 4)}`}.`;

    return `<section class="grpo-moe-box" aria-label="MoE expert-routing jitter breakdown">
      <div class="grpo-moe-head">
        <strong>MoE Expert-Routing Jitter (5-token rollout slice)</strong>
        <span class="grpo-moe-summary">Geometric mean ${math`s_i(\theta)=\exp\!\bigl(\tfrac{1}{5}\sum_t\log r_t\bigr)=${fmt(ev.moeGeomMean, 4)}`}</span>
      </div>
      <div class="grpo-moe-bars">${bars}</div>
      <p class="grpo-moe-note">${activeNote}</p>
    </section>`;
  }

  function renderSignContrast(ev) {
    const v = ev.variant;
    const posEv = evaluateVariant(v.id, 'pos', ev.ratio);
    const negEv = evaluateVariant(v.id, 'neg', ev.ratio);

    // Also compute Vanilla GRPO on same inputs when inspecting CISPO to highlight the exact contrast!
    const extraCispo = v.id === 'cispo' ? (() => {
      const gPos = evaluateVariant('grpo', 'pos', ev.ratio);
      const gNeg = evaluateVariant('grpo', 'neg', ev.ratio);
      return `<div class="grpo-contrast-note">
        <b>CISPO vs PPO/GRPO at ${math`r_{i,t}=${fmt(ev.ratio, 2)}`}:</b>
        For ${math`\hat A_i>0`}, GRPO gives ${math`${fmtSigned(gPos.preDeriv, 3)}`} vs CISPO ${math`${fmtSigned(posEv.preDeriv, 3)}`} (never zeroes gradient on rare reflection tokens).
        For ${math`\hat A_i<0`}, GRPO gives ${math`${fmtSigned(gNeg.preDeriv, 3)}`} vs CISPO ${math`${fmtSigned(negEv.preDeriv, 3)}`} (caps upside weight at ${math`1+\epsilon_{\text{high}}=${fmt(v.epsHigh + 1, 2)}`}).
      </div>`;
    })() : '';

    const ratioSym = v.isSeq ? `s_i=${fmt(ev.ratio, 4)}` : `r_{i,t}=${fmt(ev.ratio, 2)}`;

    return `<div class="grpo-sign-grid">
      <div class="grpo-sign-card ${state.sign === 'pos' ? 'is-selected' : ''}">
        <div class="grpo-sign-head">
          <span>Winning response (${math`\hat A_i > 0,\ L^+=${state.lenPos}`})</span>
          <span class="grpo-status is-${posEv.status}">${esc(posEv.statusLabel)}</span>
        </div>
        <div class="grpo-sign-vals">
          <div><span>Pre-reduction ${math`\frac{\partial\,\text{obj}}{\partial \ell_{i,t}}`}</span><b>${math`${fmtSigned(posEv.singleTokenPreDeriv, 4)}`}</b></div>
          <div><span>Final ${math`\frac{\partial J}{\partial \ell_{i,t}}`}</span><b>${math`${fmtSigned(posEv.tokenGrad, 6)}`}</b></div>
        </div>
      </div>
      <div class="grpo-sign-card ${state.sign === 'neg' ? 'is-selected' : ''}">
        <div class="grpo-sign-head">
          <span>Losing response (${math`\hat A_i < 0,\ L^-=${state.lenNeg}`})</span>
          <span class="grpo-status is-${negEv.status}">${esc(negEv.statusLabel)}</span>
        </div>
        <div class="grpo-sign-vals">
          <div><span>Pre-reduction ${math`\frac{\partial\,\text{obj}}{\partial \ell_{i,t}}`}</span><b>${math`${fmtSigned(negEv.singleTokenPreDeriv, 4)}`}</b></div>
          <div><span>Final ${math`\frac{\partial J}{\partial \ell_{i,t}}`}</span><b>${math`${fmtSigned(negEv.tokenGrad, 6)}`}</b></div>
        </div>
      </div>
    </div>
    ${extraCispo || `<div class="grpo-contrast-note">Comparing both advantage signs at ${math`${ratioSym}`} with lengths ${math`L^+=${state.lenPos}`} vs ${math`L^-=${state.lenNeg}`}. Reduction ratio ${math`w_{\text{red}}^+/w_{\text{red}}^- = ${fmt(ev.lenBiasRatio, 2)}\times`}.</div>`}`;
  }

  function renderCompareAll() {
    const preset = getPreset();
    const gs = computeGroupStats(preset.rewards);

    const rows = VARIANT_ORDER.map(vid => {
      const v = VARIANTS[vid];
      const ev = evaluateVariant(vid, state.sign, v.isSeq ? state.seqRatio : state.tokRatio);
      const cell = (stageNum, html) => `<td class="${v.modified.has(stageNum) ? 'is-mod' : ''}">${html}</td>`;

      const s1 = vid === 'dapo' ? `Dynamic Sampling<br><small>${ev.dropped ? 'DROPPED tie' : 'Kept (mixed)'}</small>` : 'Keep all';
      const s2 = vid === 'dr_grpo' ? math`r_i-\bar r` : math`\frac{r_i-\bar r}{\sigma_r}`;
      const s3 = vid === 'gspo' ? math`s_i(\theta)` : math`r_{i,t}(\theta)`;
      const s4 = vid === 'grpo' ? `Min-clip<br>${math`[0.80,1.20]`}`
        : vid === 'dr_grpo' ? `Min-clip<br>${math`[0.80,1.20]`}`
        : vid === 'dapo' ? `Clip-Higher<br>${math`[0.80,1.28]`}`
        : vid === 'gspo' ? `Seq clip (§5.1)<br>${math`[0.9997,1.0004]`}`
        : `Detached IS<br>${math`\operatorname{sg}(c)\,\hat A\,\ell`}`;
      const s5 = vid === 'grpo' ? math`\frac{1}{G|y_i|}`
        : vid === 'dr_grpo' ? math`\frac{1}{G L_{\max}}`
        : vid === 'gspo' ? math`\frac{1}{G}\sum_i f(s_i)`
        : math`\frac{1}{\sum_j |y_j|}`;

      const liveGrad = ev.dropped
        ? `<span class="grpo-status is-dropped">Dropped</span>`
        : `${math`${fmtSigned(ev.tokenGrad, 6)}`}<br><small class="grpo-status is-${ev.status}">${esc(ev.statusLabel)}</small>`;

      return `<tr>
        <th scope="row"><button type="button" class="grpo-row-jump" data-jump-tab="${vid}">${esc(v.name)}</button><small>${esc(v.paper)}</small></th>
        ${cell(1, s1)}
        ${cell(2, s2)}
        ${cell(3, s3)}
        ${cell(4, s4)}
        ${cell(5, s5)}
        <td class="grpo-live-cell">${liveGrad}</td>
      </tr>`;
    }).join('');

    return `<section class="grpo-compare" aria-label="Side-by-side comparison of all 5 GRPO variants">
      <div class="grpo-compare-banner">
        <strong>All 5 variants on identical rollouts:</strong>
        <span>Rewards ${esc(preset.label)} (${math`G=${gs.G}`}), ${math`L^+=${state.lenPos}`}, ${math`L^-=${state.lenNeg}`}, token ${math`r_{i,t}=${fmt(state.tokRatio, 2)}`}, sequence ${math`s_i=${fmt(state.seqRatio, 4)}`}, inspecting ${state.sign === 'pos' ? math`\hat A_i > 0` : math`\hat A_i < 0`}. Highlighted cells mark stages modified relative to Vanilla GRPO.</span>
      </div>
      <div class="grpo-table-wrap">
        <table class="grpo-table">
          <thead>
            <tr>
              <th scope="col">Variant</th>
              <th scope="col">1. Group Filter</th>
              <th scope="col">2. Advantage</th>
              <th scope="col">3. Policy Ratio</th>
              <th scope="col">4. Clipping</th>
              <th scope="col">5. Reduction</th>
              <th scope="col">Live ${math`\partial J/\partial \ell_{i,t}`}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="grpo-compare-hint">Click any variant name in the left column to inspect its 5-stage pipeline diagram and clipping curve in detail.</p>
    </section>`;
  }

  host.hidden = false;
  host.innerHTML = `<section class="grpo-lab panel" aria-label="Interactive GRPO variants 5-stage pipeline comparator">
    <div class="eyebrow">RLVR lab · 5-Stage Training Pipeline Comparator</div>
    <h3>Five GRPO variants, five different pipeline edits</h3>
    <p>Each method modifies a distinct subset of the reward-to-gradient pipeline. Toggle variants and perturb rewards, lengths, importance ratios, and MoE routing jitter to see why GSPO and CISPO solve completely different failure modes.</p>

    <div class="grpo-tabs" role="tablist" aria-label="GRPO variant selector">
      ${VARIANT_ORDER.map(vid => `<button type="button" role="tab" data-tab="${vid}" aria-selected="${vid === state.tab}">${esc(VARIANTS[vid].name)}</button>`).join('')}
      <button type="button" role="tab" data-tab="compare" aria-selected="false">Compare all 5</button>
    </div>

    <div class="grpo-controls" aria-label="Interactive rollout parameters">
      <div class="grpo-ctrl-group">
        <span class="grpo-ctrl-label">Group rewards (${math`G=4`})</span>
        <div class="grpo-seg" id="grpo-preset-seg" role="group" aria-label="Group reward presets">
          ${REWARD_PRESETS.map(p => `<button type="button" data-preset="${p.id}" aria-pressed="${p.id === state.preset}" title="${esc(p.tag)}">${esc(p.label)}</button>`).join('')}
        </div>
      </div>

      <div class="grpo-ctrl-group">
        <span class="grpo-ctrl-label">Inspected response sign</span>
        <div class="grpo-seg" id="grpo-sign-seg" role="group" aria-label="Advantage sign">
          <button type="button" data-sign="pos" aria-pressed="true">${math`\hat A_i > 0`} (Pass)</button>
          <button type="button" data-sign="neg" aria-pressed="false">${math`\hat A_i < 0`} (Fail)</button>
        </div>
      </div>

      <div class="grpo-ctrl-group grpo-len-ctrls">
        <label for="grpo-lpos" class="grpo-ctrl-label">Lengths: ${math`L^+`} = <b id="grpo-lpos-val">${state.lenPos}</b> · ${math`L^-`} = <b id="grpo-lneg-val">${state.lenNeg}</b> <small>(${math`L_{\max}=${L_MAX}`})</small></label>
        <div class="grpo-dual-range">
          <input type="range" id="grpo-lpos" min="40" max="400" step="10" value="${state.lenPos}" aria-label="Winning response length L plus">
          <input type="range" id="grpo-lneg" min="40" max="400" step="10" value="${state.lenNeg}" aria-label="Losing response length L minus">
        </div>
      </div>

      <div class="grpo-ctrl-group grpo-ratio-ctrl">
        <div class="grpo-ratio-head">
          <label for="grpo-ratio" class="grpo-ctrl-label" id="grpo-ratio-label"></label>
          <button type="button" id="grpo-moe-btn" class="grpo-moe-toggle" aria-pressed="false">MoE routing jitter: OFF</button>
        </div>
        <input type="range" id="grpo-ratio" min="0.50" max="1.80" step="0.01" value="${state.tokRatio}" aria-label="Importance ratio">
        <div class="grpo-ratio-presets" id="grpo-ratio-presets" role="group" aria-label="Ratio quick presets"></div>
      </div>
    </div>

    <div id="grpo-stage-view"></div>

    <div class="grpo-sources">
      ${link('https://arxiv.org/abs/2402.03300', 'GRPO · DeepSeekMath')}
      ${link('https://arxiv.org/abs/2503.20783', 'Dr. GRPO · 2503.20783')}
      ${link('https://arxiv.org/abs/2503.14476', 'DAPO · 2503.14476')}
      ${link('https://arxiv.org/abs/2507.18071', 'GSPO · 2507.18071')}
      ${link('https://arxiv.org/abs/2506.13585', 'CISPO · MiniMax-M1')}
    </div>
  </section>`;

  const sel = s => host.querySelector(s);
  const ratioSlider = sel('#grpo-ratio');
  const ratioLabel = sel('#grpo-ratio-label');
  const ratioPresetsEl = sel('#grpo-ratio-presets');
  const lposSlider = sel('#grpo-lpos');
  const lnegSlider = sel('#grpo-lneg');
  const moeBtn = sel('#grpo-moe-btn');
  const stageView = sel('#grpo-stage-view');

  function syncRatioControl() {
    const isSeq = state.tab === 'gspo';
    if (isSeq) {
      ratioSlider.min = '0.9990';
      ratioSlider.max = '1.0012';
      ratioSlider.step = '0.0001';
      ratioSlider.value = state.seqRatio.toFixed(4);
      ratioLabel.innerHTML = `Sequence ratio ${math`s_i(\theta) = ${state.seqRatio.toFixed(4)}`} <small>(GSPO §5.1 band ${math`[0.9997, 1.0004]`})</small>`;
      const chips = [
        [0.9994, '0.9994 (low clip)'],
        [1.0000, '1.0000 (on-policy)'],
        [1.0002, '1.0002 (inside)'],
        [1.0008, '1.0008 (high clip)']
      ];
      ratioPresetsEl.innerHTML = chips.map(([val, lbl]) =>
        `<button type="button" data-rchip="${val}" aria-pressed="${Math.abs(state.seqRatio - val) < 1e-6}">${esc(lbl)}</button>`
      ).join('');
    } else {
      ratioSlider.min = '0.50';
      ratioSlider.max = '1.80';
      ratioSlider.step = '0.01';
      ratioSlider.value = state.tokRatio.toFixed(2);
      const bandHint = state.tab === 'dapo'
        ? `DAPO ${math`[0.80, 1.28]`}`
        : state.tab === 'cispo'
          ? `CISPO ${math`[0, 1.28]`}`
          : `GRPO ${math`[0.80, 1.20]`}`;
      ratioLabel.innerHTML = `Token ratio ${math`r_{i,t}(\theta) = ${state.tokRatio.toFixed(2)}`} <small>(${bandHint})</small>`;
      const chips = [
        [0.65, '0.65 (low)'],
        [1.00, '1.00 (on-policy)'],
        [1.24, '1.24 (DAPO band)'],
        [1.60, '1.60 (high spike)']
      ];
      ratioPresetsEl.innerHTML = chips.map(([val, lbl]) =>
        `<button type="button" data-rchip="${val}" aria-pressed="${Math.abs(state.tokRatio - val) < 1e-3}">${esc(lbl)}</button>`
      ).join('');
    }
  }

  function render(animate = false) {
    host.querySelectorAll('[data-tab]').forEach(b => {
      b.setAttribute('aria-selected', String(b.dataset.tab === state.tab));
    });
    host.querySelectorAll('[data-preset]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.preset === state.preset));
    });
    host.querySelectorAll('[data-sign]').forEach(b => {
      b.setAttribute('aria-pressed', String(b.dataset.sign === state.sign));
    });
    sel('#grpo-lpos-val').textContent = String(state.lenPos);
    sel('#grpo-lneg-val').textContent = String(state.lenNeg);
    moeBtn.setAttribute('aria-pressed', String(state.moeJitter));
    moeBtn.textContent = `MoE routing jitter: ${state.moeJitter ? 'ON' : 'OFF'}`;
    syncRatioControl();

    if (state.tab === 'compare') {
      stageView.innerHTML = renderCompareAll();
      stageView.querySelectorAll('[data-jump-tab]').forEach(btn => {
        btn.onclick = () => { state.tab = btn.dataset.jumpTab; render(true); };
      });
      return;
    }

    const ev = evaluateVariant(state.tab);
    const v = ev.variant;
    const modCount = v.modified.size;
    const modBanner = v.id === 'grpo'
      ? `Baseline reference across all 5 stages (${esc(v.paper)})`
      : `Modifies ${modCount} of 5 stages: Stage${modCount > 1 ? 's' : ''} ${[...v.modified].join(' & ')} (${esc(v.paper)})`;

    const tieWarning = (!ev.signAvailable && !ev.dropped)
      ? ` — tie preset ${esc(ev.preset.label)} has no ${state.sign === 'pos' ? 'passing' : 'failing'} response, so ${math`\hat A_i=0`}.`
      : '';

    stageView.innerHTML = `
      <div class="grpo-variant-banner">
        <div>
          <strong>${esc(v.name)}</strong>
          <span class="grpo-mod-pill">${esc(modBanner)}</span>
        </div>
        <p>${richText(v.tagline)}</p>
      </div>

      ${renderStageCards(ev)}

      ${state.moeJitter ? renderMoePanel(ev) : ''}

      <div class="grpo-bottom-grid">
        <section class="grpo-readout" aria-label="Exact numeric readout">
          <div class="grpo-readout-head">
            <h4>Live exact readout</h4>
            <span class="grpo-status is-${ev.status}">${esc(ev.statusLabel)}</span>
          </div>
          <div class="grpo-kpis">
            <div class="grpo-kpi">
              <span>Group status</span>
              <b>${ev.dropped ? 'Dropped &amp; refilled' : `Kept (${math`G=${ev.gs.G}`})`}</b>
            </div>
            <div class="grpo-kpi">
              <span>Advantage ${math`\hat A_i`}</span>
              <b>${ev.dropped ? '—' : math`${fmtSigned(ev.A, 4)}`}</b>
            </div>
            <div class="grpo-kpi">
              <span>${v.isSeq ? `Seq ratio ${math`s_i`}` : `Token ratio ${math`r_{i,t}`}`}</span>
              <b>${math`${fmt(ev.ratio, v.isSeq ? 4 : 2)}`} <small>(clip ${math`${fmt(ev.clippedRatio, v.isSeq ? 4 : 2)}`})</small></b>
            </div>
            <div class="grpo-kpi">
              <span>Reduction factor</span>
              <b>${ev.dropped ? '0' : math`${fmt(ev.redFactor, 6)}`}</b>
            </div>
            <div class="grpo-kpi is-wide">
              <span>Per-token gradient coeff ${math`\frac{\partial J}{\partial \ell_{i,t}}`}</span>
              <b>${math`${fmtSigned(ev.tokenGrad, 6)}`}</b>
            </div>
          </div>
          ${renderSignContrast(ev)}
          ${tieWarning ? `<p class="grpo-tie-note">Note${tieWarning}</p>` : ''}
        </section>

        <section class="grpo-chart-card" aria-label="Clipping derivative curve">
          <h4>Gradient vs ratio curve <small>${v.isSeq ? 'GSPO sequence scale' : 'Token ratio scale'}</small></h4>
          ${renderClipCurveSvg(ev)}
          <p class="grpo-chart-note">${v.id === 'cispo'
            ? `CISPO detaches ${math`c(r_{i,t})`} so the derivative plateaus at ${math`(1+\epsilon_{\text{high}})\hat A_i`} instead of collapsing to zero like PPO/GRPO.`
            : v.id === 'gspo'
              ? `GSPO averages log ratios over ${math`|y_i|=${ev.L_i}`} tokens, shrinking variance so §5.1 clips at ${math`3\!\times\!10^{-4}\!/4\!\times\!10^{-4}`} (vs GRPO's ${math`0.20/0.27`}).`
              : v.id === 'dapo'
                ? `DAPO raises ${math`\epsilon_{\text{high}}`} from ${math`0.20`} to ${math`0.28`}, keeping positive updates active across ${math`r_{i,t}\in(1.20, 1.28]`}.`
                : `PPO-style min-clip zeros the derivative when ${math`\hat A_i>0`} exceeds ${math`1+\epsilon_{\text{high}}`} or ${math`\hat A_i<0`} falls below ${math`1-\epsilon_{\text{low}}`}.`
          }</p>
        </section>
      </div>
    `;

    if (animate && !quiet()) {
      stageView.querySelectorAll('.grpo-stage.is-modified').forEach(el => {
        el.animate([{ transform: 'translateY(-2px)', boxShadow: '0 0 0 3px #8c6ff044' }, { transform: 'none', boxShadow: 'none' }], { duration: 360 });
      });
    }
  }

  host.querySelectorAll('[data-tab]').forEach(btn => {
    btn.onclick = () => {
      state.tab = btn.dataset.tab;
      render(true);
    };
  });
  host.querySelectorAll('[data-preset]').forEach(btn => {
    btn.onclick = () => {
      state.preset = btn.dataset.preset;
      render(false);
    };
  });
  host.querySelectorAll('[data-sign]').forEach(btn => {
    btn.onclick = () => {
      state.sign = btn.dataset.sign;
      render(false);
    };
  });
  lposSlider.oninput = e => {
    state.lenPos = parseInt(e.target.value, 10);
    render(false);
  };
  lnegSlider.oninput = e => {
    state.lenNeg = parseInt(e.target.value, 10);
    render(false);
  };
  ratioSlider.oninput = e => {
    const val = parseFloat(e.target.value);
    if (state.tab === 'gspo') state.seqRatio = val;
    else state.tokRatio = val;
    render(false);
  };
  ratioPresetsEl.onclick = e => {
    const btn = e.target.closest('[data-rchip]');
    if (!btn) return;
    const val = parseFloat(btn.dataset.rchip);
    if (state.tab === 'gspo') state.seqRatio = val;
    else state.tokRatio = val;
    render(false);
  };
  moeBtn.onclick = () => {
    state.moeJitter = !state.moeJitter;
    render(false);
  };

  let disposed = false;
  cleanups.push(() => { disposed = true; void disposed; });
  render(false);
}
