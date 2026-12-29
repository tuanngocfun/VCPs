// Independent, deterministic miniatures. Each row follows one named item.
const systemsTraces = {
  cache: alt => {
    const heads = alt ? 2 : 8;
    const bytes = 2 * 16 * heads * 64 * 2;
    return {
      title: 'Who fills the KV cache?',
      intro: 'Three live chats share an \\(L = 16\\)-layer decoder with \\(d_h = 64\\), `BF16` (\\(b = 2\\text{ B}\\)), and no prefix sharing: \\(M_{\\text{KV}} = 2 L n_{\\text{kv}} d_h S b\\).',
      choices: ['8 KV heads', '2 KV heads'],
      columns: ['Chat', 'Tokens', 'Per token', 'KV payload'],
      rows: [128, 512, 2048].map((tokens, i) => {
        const mib = bytes * tokens / 2**20;
        return {
          cells: ['Chat ' + 'ABC'[i], String(tokens), bytes / 1024 + ' KiB', mib + ' MiB'],
          why: `Keys and values across \\(L = 16\\) layers use \\(${bytes / 1024}\\text{ KiB/token}\\) with \\(n_{\\text{kv}} = ${heads}\\). This chat needs \\(${mib}\\text{ MiB}\\) before allocator overhead.`,
          code: `mib = 2 * 16 * ${heads} * 64 * 2 * ${tokens} / 2**20`
        };
      })
    };
  },

  music: alt => ({
    title: 'Which song earns the slot?',
    intro: 'A listener has three eligible songs, each with predicted \\(P(\\text{tap})\\) and \\(P(\\text{play}_{30\\text{s}} \\mid \\text{tap})\\).',
    choices: ['Optimize taps', 'Optimize 30 s plays'],
    columns: ['Song', 'Tap chance', 'Stay if tapped', 'Score'],
    rows: [['Coast', 60, 30], ['Echo', 45, 80], ['Bloom', 25, 92]].map(([name, tap, stay]) => {
      const score = alt ? tap * stay / 100 : tap;
      const win = name === (alt ? 'Echo' : 'Coast');
      return {
        cells: [name, tap + '%', stay + '%', score + '%' + (win ? ' · winner' : '')],
        why: alt
          ? `\\(${tap}\\% \\times ${stay}\\% = ${score}\\%\\), giving \\(${score}\\) qualified plays per 100 displays in expectation. ${win ? 'Echo wins because most listeners stay.' : 'That falls short of Echo’s \\(36\\).'}`
          : `The tap objective gives ${name} \\(${tap}\\) taps per 100 displays. It ignores the \\(${100 - stay}\\%\\) of those taps expected to end early.`,
        code: alt ? `score = ${tap / 100} * ${stay / 100}` : `score = ${tap / 100}`
      };
    })
  }),

  eta: alt => {
    const q = alt ? 0.9 : 0.5;
    return {
      title: 'Price a late delivery',
      intro: 'Three parcels get a \\(40\\)-minute forecast \\(\\hat{y}\\), then actual first-attempt times \\(y\\) are scored with pinball loss \\(\\mathcal{L}_q(e) = \\max(q e,\\,(q - 1)e)\\).',
      choices: ['Median · P50', 'Promise · P90'],
      columns: ['Parcel', 'Actual time', 'Forecast error', 'Loss'],
      rows: [28, 40, 52].map((actual, i) => {
        const error = actual - 40;
        const cost = Math.max(q * error, (q - 1) * error);
        return {
          cells: ['Parcel ' + 'ABC'[i], actual + ' min', error > 0 ? '+12 min' : error + ' min', cost.toFixed(1)],
          why: error
            ? `The attempt arrived \\(12\\text{ min}\\) ${error > 0 ? 'late' : 'early'}. At \\(q = ${q}\\), each such minute costs \\(${(cost / 12).toFixed(1)}\\), giving \\(${cost.toFixed(1)}\\) loss units.`
            : 'The attempt arrived at minute \\(40\\). Residual \\(e = 0\\) yields zero loss at either quantile.',
          code: `loss = max(${q} * (${error}), (${q} - 1) * (${error}))`
        };
      })
    };
  },

  rag: alt => ({
    title: 'When two search lists agree',
    intro: 'Three paper passages compete under Reciprocal Rank Fusion \\(\\text{RRF}(d) = \\sum_r \\frac{1}{k + \\text{rank}_r(d)}\\) with \\(k = 60\\) and one-based ranks.',
    choices: ['Lexical only', 'Lexical + dense'],
    columns: ['Passage', 'Lexical rank', 'Dense rank', 'Fused score'],
    rows: [['Abstract', 1, null], ['Methods', 2, 3], ['Appendix', 8, 1]].map(([name, lex, vec]) => {
      const add = alt && vec !== null;
      const score = 1 / (60 + lex) + (add ? 1 / (60 + vec) : 0);
      const first = name === (alt ? 'Methods' : 'Abstract');
      return {
        cells: [name, '#' + lex, alt ? (vec ? '#' + vec : 'Missing') : 'Off', score.toFixed(4) + (first ? ' · first' : '')],
        why: `${name} contributes \\(\\frac{1}{${60 + lex}}\\) from lexical rank \\(${lex}\\). ${add ? `Dense rank \\(${vec}\\) adds \\(\\frac{1}{${60 + vec}}\\), bringing the fused score to \\(${score.toFixed(4)}\\).` : alt ? 'A missing dense match adds \\(0\\).' : 'With dense search off, lexical order is preserved.'}`,
        code: `score = 1 / (60 + ${lex})` + (add ? ` + 1 / (60 + ${vec})` : '')
      };
    })
  }),

  'flash-attn': alt => {
    let m = -Infinity, z = 0, weighted = 0;
    return {
      title: 'Watch online softmax rescale history',
      intro: 'One query visits three single-key tiles with scalar values \\(2\\), \\(5\\), and \\(10\\), storing only running statistics \\((m_i, \\ell_i, \\tilde{O}_i)\\).',
      choices: ['Last logit 0', 'Last logit ln 4'],
      columns: ['Tile', 'Old scale', 'New mass', 'Output so far'],
      rows: [[1, 2], [2, 5], [alt ? 4 : 1, 10]].map(([expScore, value], i) => {
        const score = Math.log(expScore), next = Math.max(m, score);
        const scale = +Math.exp(m - next).toFixed(4), weight = +Math.exp(score - next).toFixed(4);
        const prev = +z.toFixed(4), oldWeighted = +weighted.toFixed(4);
        z = +(scale * z + weight).toFixed(4);
        weighted = +(scale * weighted + weight * value).toFixed(4);
        m = next;
        return {
          cells: ['Tile ' + (i + 1), '× ' + scale, z.toFixed(2), (weighted / z).toFixed(3)],
          why: `Logit \\(s_${i + 1} = ${expScore === 1 ? '0' : '\\ln ' + expScore}\\) rescales old mass \\(\\ell = ${prev}\\) by \\(\\alpha = ${scale}\\) and adds \\(e^{s_${i + 1} - m'} = ${weight}\\). Rescaling the value numerator gives \\(${weighted} / ${z} \\approx ${(weighted / z).toFixed(3)}\\).`,
          code: `out = (${oldWeighted} * ${scale} + ${weight} * ${value}) / ${z}`
        };
      })
    };
  },

  lora: alt => {
    const rank = alt ? 8 : 2;
    return {
      title: 'Count trainable adapter weights',
      intro: 'Freeze each bias-free projection \\(W_0 \\in \\mathbb{R}^{d_{\\text{out}} \\times d_{\\text{in}}}\\) and train two low-rank factors \\(\\Delta W = B A\\) across a rank-\\(r\\) bottleneck.',
      choices: ['Rank 2', 'Rank 8'],
      columns: ['Projection', 'Input × output', 'Adapter weights', 'Share of dense'],
      rows: [['Query', 96, 48], ['Output', 128, 128], ['Down', 192, 64]].map(([name, x, y]) => {
        const n = rank * (x + y);
        return {
          cells: [name, x + ' × ' + y, String(n), (100 * n / (x * y)).toFixed(2) + '%'],
          why: `Factors \\(A\\) and \\(B\\) hold \\(${rank * x}\\) and \\(${rank * y}\\) weights. Together they train \\(r(d_{\\text{in}} + d_{\\text{out}}) = ${n}\\) parameters while all \\(${x * y}\\) base weights remain frozen.`,
          code: `trainable = ${rank} * (${x} + ${y})`
        };
      })
    };
  },

  'spec-decode': alt => ({
    title: 'Where does rejected probability go?',
    intro: 'One speculative step targets \\(p = (40\\%, 35\\%, 25\\%)\\) for tokens \\(A, B, C\\), conditioned on the same prefix.',
    choices: ['Skewed draft', 'Closer draft'],
    columns: ['Token', 'Draft → target', 'Accept if drawn', 'Residual draw'],
    rows: [40, 35, 25].map((p, i) => {
      const q = (alt ? [40, 40, 20] : [70, 20, 10])[i];
      const accepted = Math.min(p, q), deficit = p - accepted, missing = alt ? 5 : 30;
      const residual = 100 * deficit / missing;
      return {
        cells: ['Token ' + 'ABC'[i], q + '% → ' + p + '%', (100 * accepted / q).toFixed(1) + '%', residual + '%'],
        why: `Direct acceptance supplies \\(\\min(p, q) = ${accepted}\\%\\) of the target’s \\(${p}\\%\\). After any rejection (probability \\(${missing}\\%\\)), this token receives \\(p' = \\frac{${deficit}}{${missing}} = ${residual}\\%\\) of the residual distribution.`,
        code: `accept, refill = min(1, ${p}/${q}), max(0, ${p}-${q})/${missing}`
      };
    })
  }),

  'llm-serving': alt => ({
    title: 'Refill an idle decode slot',
    intro: 'Three ready requests queue together for two slots, with one token per occupied slot each tick and no prefill or switching cost.',
    choices: ['Static batches', 'Continuous batching'],
    columns: ['Request', 'Tokens left', 'First tick', 'Finish tick'],
    rows: [1, 4, 2].map((count, i) => {
      const first = i === 2 ? (alt ? 2 : 5) : 1;
      return {
        cells: ['Request ' + 'ABC'[i], String(count), String(first), String(first + count - 1)],
        why: [
          'A emits its only token on tick 1. Its slot becomes physically free before B finishes.',
          'B needs all four ticks from 1 through 4. Holding the other slot idle cannot accelerate B in this model.',
          alt ? 'C takes A’s slot on tick 2 and ends on tick 3. The whole queue clears by tick 4.' : 'C waits for B to finish tick 4, then runs on ticks 5 and 6. Three available slot-ticks went unused while C waited.'
        ][i],
        code: `finish = ${first} + ${count} - 1`
      };
    })
  }),

  'agent-eval': alt => {
    const k = alt ? 2 : 1;
    return {
      title: 'How much do retries buy?',
      intro: 'Each task has \\(n = 5\\) recorded attempts; sample \\(k\\) without replacement using the unbiased estimator \\(\\widehat{\\text{pass@}k} = 1 - \\binom{n-c}{k}/\\binom{n}{k}\\).',
      choices: ['pass@1', 'pass@2'],
      columns: ['Task', 'Passing runs', 'All-fail subsets', 'Success'],
      rows: [0, 1, 3].map((c, i) => {
        const n = alt ? 10 : 5, fail = alt ? (5 - c) * (4 - c) / 2 : 5 - c;
        return {
          cells: [['Search', 'Edit', 'Summarize'][i], c + ' of 5', fail + ' of ' + n, Math.round(100 * (1 - fail / n)) + '%'],
          why: `With \\(n - c = ${5 - c}\\) failed runs, \\(\\binom{${5 - c}}{${k}} = ${fail}\\) of \\(\\binom{5}{${k}} = ${n}\\) ${alt ? 'pairs' : 'single draws'} contain only failures. The remaining \\(${n - fail}\\) include at least one pass.`,
          code: `pass_at_k = 1 - comb(${5 - c}, ${k}) / comb(5, ${k})`
        };
      })
    };
  },

  'debug-transformer': alt => ({
    title: 'Find the cached mask offset',
    intro: 'Three cached keys (\\(P = 3\\)) precede two new tokens, with equal attention logits and key-aligned values \\(10, 20, 30, 40, 50\\).',
    choices: ['Local mask', 'Cache-aware mask'],
    columns: ['Query', 'Last key index', 'Visible values', 'Mean output'],
    rows: [0, 1].map(i => {
      const end = i + (alt ? 3 : 0), avg = 10 + 5 * end;
      return {
        cells: ['Query ' + (3 + i), String(end), Array.from({length:end + 1}, (_, j) => 10 * (j + 1)).join(', '), String(avg)],
        why: `Local row \\(i = ${i}\\) sits at global position \\(P + i = ${3 + i}\\). ${alt ? `Adding the cache offset (\`P = 3\`) exposes all \\(${end + 1}\\) legal keys (\\(j \\le ${end}\\))` : `Ignoring \`kv_cache\` length hides three legal keys (\\(j \\le ${end}\\))`}, so uniform attention averages to \\(${avg}\\).`,
        code: `out = mean(values[:${i} + ${alt ? 3 : 0} + 1])`
      };
    })
  }),

  'debug-rmsnorm': alt => ({
    title: 'Catch overflow before the mean',
    intro: 'Use unit gains (\\(\\gamma = 1\\)) and \\(\\varepsilon = 0\\) on nonzero activation pairs, averaging in `FP32` after squaring in the chosen precision.',
    choices: ['FP16 square', 'FP32 square'],
    columns: ['Vector', 'Activations', 'Mean square', 'Normalized pair'],
    rows: [[10, 10], [200, 300], [400, 400]].map(([x, y], i) => {
      const overflow = !alt && y * y > 65504, ms = overflow ? Infinity : (x*x + y*y) / 2;
      const values = [x, y].map(v => (v / Math.sqrt(ms)).toFixed(2)).join(', ');
      return {
        cells: ['Vector ' + 'ABC'[i], x + ', ' + y, overflow ? '∞' : String(ms), values],
        why: overflow
          ? `\\(${y}^2 = ${y*y}\\) exceeds the \`FP16\` finite maximum (\\(65{,}504\\)). Casting to \`FP32\` only at the mean comes too late, and dividing by \\(\\infty\\) returns zeros.`
          : `The largest square is \\(${y}^2 = ${y*y}\\), finite in \`${alt ? 'FP32' : 'FP16'}\`. Dividing by \\(\\sqrt{${ms}}\\) gives the pair unit RMS.`,
        code: `out = x.float() / sqrt(mean(${alt ? 'x.float()' : 'x.half()'}.square().float()))`
      };
    })
  }),

  workers: alt => {
    const deadline = alt ? 150 : 80;
    let total = 0, kept = 0;
    return {
      title: 'Which judges beat the deadline?',
      intro: 'Three optional judges start together and the service computes \\(\\frac{\\sum w_j s_j}{\\sum w_j}\\) over results received before a shared deadline.',
      choices: ['80 ms limit', '150 ms limit'],
      columns: ['Judge', 'Arrival', 'Weight × score', 'Running mean'],
      rows: [['Style', 30, 0.25, 1], ['Accuracy', 70, 0.5, 0.4], ['Coverage', 130, 0.25, 0.2]].map(([judge, ms, w, score]) => {
        const ok = ms <= deadline;
        if (ok) { total += w * score; kept += w; }
        return {
          cells: [judge, ms + ' ms', ok ? w + ' × ' + score : 'Expired', (total / kept).toFixed(2)],
          why: ok
            ? `${judge} adds \\(${w} \\times ${score} = ${(w * score).toFixed(2)}\\) by \\(${ms}\\text{ ms}\\). The running weighted mean is \\(${total.toFixed(2)} / ${kept.toFixed(2)} = ${(total / kept).toFixed(2)}\\).`
            : 'At \\(130\\text{ ms}\\) the \\(80\\text{ ms}\\) deadline has passed. The two retained judges give \\(0.45 / 0.75 = 0.60\\), with the low coverage score missing.',
          code: `if ${ms} <= ${deadline}: add_result(weight=${w}, score=${score})`
        };
      })
    };
  }
};
