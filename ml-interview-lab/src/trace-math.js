const mathTraces = {
  nucleus: alt => {
    const p = alt ? 90 : 60;
    const weights = [45, 30, 18, 7];
    const mass = alt ? 93 : 75;
    return {
      title: 'Catch the crossing token',
      intro: 'A decoder ranks four tokens by probability and keeps the smallest prefix whose cumulative mass reaches \\(p\\).',
      choices: ['p = 0.60', 'p = 0.90'],
      columns: ['Token', 'Mass before', 'Mass through', 'New probability'],
      rows: weights.map((w, i) => {
        const before = weights.slice(0, i).reduce((a, b) => a+b, 0);
        const keep = before < p;
        return {
          cells: [`${'ABCD'[i]} · ${w}%`, `${before}%`, `${before+w}%`, keep ? `${(100*w/mass).toFixed(1)}%` : 'Dropped'],
          why: keep ? `The previous \\(${before}\\%\\) leaves room below the \\(p = ${(p/100).toFixed(2)}\\) cutoff. Keep all \\(${w}\\%\\) and divide by retained mass \\(${mass}\\%\\).`
                    : `The prefix already holds \\(${before}\\% \\ge ${p}\\%\\) before this token, so the \\(${w}\\%\\) token lies beyond the smallest qualifying prefix.`,
          code: `prob = ${w} / ${mass} if ${before} < ${p} else 0`
        };
      })
    };
  },
  kmeans: alt => {
    const b = alt ? 6 : 10;
    return {
      title: 'Move one depot',
      intro: 'Assign three stops along a road to the closest depot, keeping depot \\(A\\) fixed at \\(x = 0\\text{ km}\\).',
      choices: ['B at 10 km', 'B at 6 km'],
      columns: ['Stop', 'Squared gap A', 'Squared gap B', 'Assignment'],
      rows: [1, 4, 8].map((x, i) => {
        const a2 = x*x, b2 = (x-b)**2;
        return {
          cells: [`${'PQR'[i]} · km ${x}`, `${x}² = ${a2}`, `(${x} − ${b})² = ${b2}`, a2 < b2 ? 'Depot A' : 'Depot B'],
          why: `At \\(x = ${x}\\text{ km}\\), the smaller squared distance is \\(${Math.min(a2,b2)}\\). ${i === 1 ? `The midpoint \\(x = ${b/2}\\text{ km}\\) controls which depot wins this stop.` : 'The next centroid update averages the stops assigned to each depot.'}`,
          code: `cluster = argmin([${x}**2, (${x} - ${b})**2])`
        };
      })
    };
  },
  uniform: alt => {
    const b = alt ? 4 : 2;
    return {
      title: 'Slide a convolution window',
      intro: `Trace the summed delay \\(Z = X + Y\\) for independent uniform waits on \\([0, 2]\\) and \\([0, ${b}]\\) seconds.`,
      choices: ['Both 2 s', 'Second 4 s'],
      columns: ['Sum z', 'Possible first', 'Overlap', 'Density per s'],
      rows: [1, 2, 3].map(z => {
        const lo = Math.max(0,z-b), hi = Math.min(2,z);
        return {
          cells: [`z = ${z} s`, `[${lo}, ${hi}]`, `${hi} − ${lo} = ${hi-lo}`, `${hi-lo}/${2*b} = ${(hi-lo)/(2*b)}`],
          why: `At \\(z = ${z}\\text{ s}\\), valid first waits span \\(x \\in [${lo}, ${hi}]\\) (width \\(${hi-lo}\\text{ s}\\)). Multiply by the joint density \\(\\frac{1}{${2*b}}\\) to get \\(f_Z(${z}) = ${(hi-lo)/(2*b)}\\).`,
          code: `density = (${hi} - ${lo}) / (2 * ${b})`
        };
      })
    };
  },
  rope: alt => {
    const step = alt ? 60 : 30;
    return {
      title: 'Watch the angle rotate',
      intro: 'Start with aligned unit vectors and rotate one query–key pair in a single RoPE 2D plane: \\((R_{q\\theta}u)^\\top(R_{k\\theta}u) = \\cos((k - q)\\theta)\\).',
      choices: ['30° per step', '60° per step'],
      columns: ['Positions q, k', 'Rotations', 'Key minus query', 'Dot product'],
      rows: [[2,1],[5,4],[5,2]].map(([q,k]) => {
        const delta = (k-q)*step;
        const dot = Number(Math.cos(delta*Math.PI/180).toFixed(3));
        return {
          cells: [`${q}, ${k}`, `${q*step}°, ${k*step}°`, `${delta}°`, `${dot}`],
          why: `The key trails by \\(${q-k}\\) token${q-k===1?'':'s'}, leaving relative angle \\(\\Delta = ${delta}^\\circ\\) and dot product \\(\\cos(${delta}^\\circ) = ${dot}\\). ${q-k===1?'Both one-token offsets yield the exact same score.':'The wider relative separation changes the alignment.'}`,
          code: `score = cos(radians((${k} - ${q}) * ${step}))`
        };
      })
    };
  },
  batchnorm: alt => {
    const b = alt ? 7 : 3, mean = (1+b)/2, drift = (mean-1)**2;
    return {
      title: 'Separate two device means',
      intro: 'Two devices each hold two readings from the same channel, using population variance (`ddof=0`).',
      choices: ['Nearby means', 'Distant means'],
      columns: ['Readings', 'Mean', 'Variance terms', 'Variance'],
      rows: [
        {cells:['A · 0, 2','1','Within A','1'],why:'The two values lie one unit either side of \\(\\mu_A = 1\\). Their squared deviations both equal \\(1\\), so \\(v_A = 1\\).',code:'var_A = (1**2 + 1**2) / 2'},
        {cells:[`B · ${b-1}, ${b+1}`,`${b}`,'Within B','1'],why:`Shifting both readings moves \\(\\mu_B\\) to \\(${b}\\) while preserving the within-device variance \\(v_B = 1\\).`,code:`var_B = var([${b-1}, ${b+1}], ddof=0)`},
        {cells:['All four',`${mean}`,`1 + ${drift}`,`${1+drift}`],why:`Each device mean sits \\(${mean-1}\\) unit${mean-1===1?'':'s'} from global mean \\(\\mu = ${mean}\\). The between-device term \\((\\mu_j - \\mu)^2 = ${drift}\\) adds to the within-device variance \\(1\\).`,code:`pooled = 1 + (${b} - ${mean})**2`}
      ]
    };
  },
  regularization: alt => {
    const rate = alt ? 0.5 : 0;
    return {
      title: 'Isolate weight decay',
      intro: 'Apply three AdamW steps \\(w_{t+1} = (1 - \\eta\\lambda)w_t - \\eta u_t\\) with \\(\\eta = 0.2\\), zero gradients, and zero moment estimates.',
      choices: ['No decay', 'Decay λ = 0.5'],
      columns: ['Step', 'Weight in', 'Multiplier', 'Weight out'],
      rows: [1,2,3].map(i => {
        const factor = 1-.2*rate;
        const w = +(2*factor**(i-1)).toFixed(3), next = +(w*factor).toFixed(3);
        return {
          cells: [`Step ${i}`,`${w}`,`${factor}`,`${next}`],
          why: `The adaptive step is \\(u_t = 0\\). Multiplying \\(w = ${w}\\) by \\(1 - \\eta\\lambda = ${factor}\\) ${rate?'shrinks the parameter by \\(10\\%\\) of its current value.':'leaves the parameter unchanged.'}`,
          code: `w = ${w} * (1 - 0.2 * ${rate})`
        };
      })
    };
  },
  nan: alt => ({
    title: 'Catch a softmax overflow',
    intro: 'Trace logits \\(100\\) and \\(99\\) with `float32` exponentials under a direct or max-shifted softmax.',
    choices: ['Direct', 'Subtract max'],
    columns: ['Operation','Input','Intermediate','Output'],
    rows: [
      {cells:['Top logit','100',alt?'100 − 100':'100',alt?'exp(0) = 1':'exp(100) = ∞'],why:alt?'Subtracting \\(m = 100\\) puts the largest exponential at \\(e^0 = 1\\) without changing relative scores.':'Computing \\(e^{100}\\) exceeds the largest finite `float32` value (\\(\\approx 3.4 \\times 10^{38}\\), overflow above \\(\\approx 88.7\\)).',code:`a = exp(float32(100 - ${alt?100:0}))`},
      {cells:['Other logit','99',alt?'99 − 100':'99',alt?'exp(−1) ≈ 0.368':'exp(99) = ∞'],why:alt?'The shifted exponential is \\(e^{-1} \\approx 0.368\\). Keeping the one-unit gap preserves the probability ratio.':'Even the smaller logit \\(99\\) exceeds the safe `float32` exponent range and overflows to \\(\\infty\\).',code:`b = exp(float32(99 - ${alt?100:0}))`},
      {cells:['Top share','a / (a + b)',alt?'1 / 1.368':'∞ / ∞',alt?'≈ 0.731':'NaN'],why:alt?'The normalized share is \\(\\frac{1}{1 + e^{-1}} \\approx 73.1\\%\\). Any common shift cancels from the ratio.':'Both terms overflowed before division; \\(\\infty / \\infty\\) yields `NaN`.',code:'p_top = a / (a + b)'}
    ]
  }),
  leakage: alt => ({
    title: 'Change the unseen suffix',
    intro: 'A toy attention head averages scalar values with equal logits as the last value changes from \\(3\\) to \\(9\\).',
    choices: ['Full attention', 'Causal mask'],
    columns: ['Query', 'Visible keys', 'Before → after', 'Change'],
    rows: [0,1,2].map(i => {
      const n = alt ? i+1 : 3;
      const first = (n+1)/2, diff = n===3?2:0;
      return {
        cells: [`Index ${i}`, ['0','0, 1','0, 1, 2'][n-1],`${first} → ${first+diff}`,diff?'+2':'0'],
        why: i===2?'Index `2` can see its own value under either mask. A six-unit increase adds \\(6/3 = +2\\) to its average.':alt?`Only \\(${n}\\) earlier or current position${n===1?' is':'s are'} unmasked. Updating index \`2\` leaves this row unchanged (\\(\\Delta = 0\\)).`:'The future value leaks \\(6/3 = +2\\) into this earlier output. A causal mask (`j <= i`) prevents that dependency.',
        code: `delta = mean([1,2,9][:${n}]) - mean([1,2,3][:${n}])`
      };
    })
  }),
  contrastive: alt => {
    const tau = alt ? .25 : 1;
    return {
      title: 'Sharpen a caption match',
      intro: 'One image has three candidate captions with cosine similarities \\(0.75\\), \\(0.5\\), and \\(0\\); only caption \\(A\\) is the positive match.',
      choices: ['τ = 1', 'τ = 0.25'],
      columns: ['Caption', 'Similarity', 'Scaled logit', 'Softmax'],
      rows: [.75,.5,0].map((x,i,all)=>{
        const z = all.map(s=>s/tau);
        const p = Math.exp(z[i])/z.reduce((s,l)=>s+Math.exp(l),0);
        return {
          cells: [`${'ABC'[i]}${i===0?' · match':''}`,`${x}`,`${z[i]}`,`${(p*100).toFixed(1)}%`],
          why: i===0?`Caption \\(A\\) receives \\(${(p*100).toFixed(1)}\\%\\) of the mass, giving cross-entropy loss \\(-\\ln p_A = ${(-Math.log(p)).toFixed(3)}\\text{ nats}\\).`:`The scaled logit gap to \\(A\\) is \\(\\Delta z = ${z[0]-z[i]}\\). Lowering \\(\\tau\\) widens that gap and suppresses the competing caption.`,
          code: `p = softmax([${z.join(', ')}])[${i}]`
        };
      })
    };
  },
  packing: alt => {
    const lengths = [3,3,5,5], order = alt ? [2,3,0,1] : [0,1,2,3], free=[];
    return {
      title: 'Find the first free row',
      intro: 'Place four unsplittable sequences into rows of `max_seq_len = 8` tokens, scanning existing rows in order each time.',
      choices: ['Input order', 'Largest first'],
      columns: ['Sequence','Free before','Placed in','Free after'],
      rows: order.map(i=>{
        const n = lengths[i], before=free.join(', ')||'No rows';
        let j = free.findIndex(room=>room>=n);
        const fresh = j===-1;
        if(fresh){j=free.length;free.push(8);}
        free[j]-=n;
        return {
          cells: [`${'ABCD'[i]} · ${n} tokens`,before,`Row ${j+1}`,free.join(', ')],
          why: `${fresh?'Open':'Reuse'} row ${j+1} for \\(${n}\\) tokens. ${free[j]===0?'This placement packs the row to \\(100\\%\\) utilization (zero padding).':`\\(${free[j]}\\) free slot${free[j]===1?' remains':'s remain'} in this row for later examples.`}`,
          code: `row = first_fit_or_open(free, ${n}, capacity=8)`
        };
      })
    };
  },
  threshold: alt => {
    const cost = alt ? 6 : 2;
    return {
      title: 'Price a manual review',
      intro: 'A manual review prevents \\(L = 40\\) units of loss whenever an address error is real, and the team has spare capacity.',
      choices: ['Cost 2', 'Cost 6'],
      columns: ['Shipment','Error chance','Net benefit','Decision'],
      rows: [.03,.10,.20].map((p,i)=>{
        const saved = p*40, net = +(saved-cost).toFixed(1);
        return {
          cells: [`Parcel ${'XYZ'[i]}`,`${100*p}%`,`${saved} − ${cost} = ${net}`,net>0?'Review':'Skip'],
          why: `Expected avoided loss is \\(40 \\times ${p} = ${saved}\\) against review cost \\(c = ${cost}\\). This parcel lies ${net>0?'above':'below'} the break-even risk \\(p^* = ${cost}/40 = ${(cost/40)*100}\\%\\).`,
          code: `review = 40 * ${p} > ${cost}`
        };
      })
    };
  },
  ddp: alt => ({
    title: 'Inspect uneven token weights',
    intro: 'Two DDP workers (\\(W = 2\\)) average gradients via `all_reduce` while worker \\(A\\) has \\(1\\) valid token and worker \\(B\\) has \\(4\\).',
    choices: ['Local means', 'Token weighting'],
    columns: ['Worker','Loss sum','Local loss','After averaging'],
    rows: [
      {cells:['A · 1 token','5',alt?'2 × 5 / 5 = 2':'5 / 1 = 5',alt?'1':'2.5'],why:alt?'The worker average halves \\(\\frac{W S_A}{N} = 2\\) to \\(1\\), giving \\(A\\) exactly \\(1/5\\) of the total token weight.':'A single token receives \\(1/2\\) of the total weight because each worker contributes one unweighted local mean.',code:`loss_A = ${alt?'2 * 5 / 5':'5 / 1'}`},
      {cells:['B · 4 tokens','10',alt?'2 × 10 / 5 = 4':'10 / 4 = 2.5',alt?'2':'1.25'],why:alt?'The four \\(B\\) tokens contribute \\(10/5 = 2\\) after the worker average.':'Each \\(B\\) token gets weight \\(1/8\\), one quarter of the weight of \\(A\\)’s token.',code:`loss_B = ${alt?'2 * 10 / 5':'10 / 4'}`},
      {cells:['Combined','15',alt?'(2 + 4) / 2':'(5 + 2.5) / 2',alt?'3':'3.75'],why:`The effective objective is ${alt?'\\(3\\), matching the true global token mean \\(15/5 = 3\\).':'\\(3.75\\), whereas the true global token mean is \\(15/5 = 3\\).'} The same weighting carries through to gradients.`,code:'objective = (loss_A + loss_B) / 2'}
    ]
  })
};
