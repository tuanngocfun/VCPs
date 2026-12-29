const mathTraces = {
  nucleus: alt => {
    const p = alt ? 90 : 60;
    const weights = [45, 30, 18, 7];
    const mass = alt ? 93 : 75;
    return {
      title: 'Catch the crossing token',
      intro: 'A decoder ranks four tokens by probability and keeps the smallest prefix reaching p.',
      choices: ['p = 0.60', 'p = 0.90'],
      columns: ['Token', 'Mass before', 'Mass through', 'New probability'],
      rows: weights.map((w, i) => {
        const before = weights.slice(0, i).reduce((a, b) => a+b, 0);
        const keep = before < p;
        return {
          cells: [`${'ABCD'[i]} · ${w}%`, `${before}%`, `${before+w}%`, keep ? `${(100*w/mass).toFixed(1)}%` : 'Dropped'],
          why: keep ? `The previous ${before}% leaves room before the ${p}% cutoff. Keep all ${w} points and divide by the retained mass of ${mass}.`
                    : `The prefix already has ${before}% before this token, so the ${w}% token lies beyond the smallest qualifying prefix.`,
          code: `prob = ${w} / ${mass} if ${before} < ${p} else 0`
        };
      })
    };
  },
  kmeans: alt => {
    const b = alt ? 6 : 10;
    return {
      title: 'Move one depot',
      intro: 'Assign three stops along a road to the closest depot, keeping A fixed at kilometer 0.',
      choices: ['B at 10 km', 'B at 6 km'],
      columns: ['Stop', 'Squared gap A', 'Squared gap B', 'Assignment'],
      rows: [1, 4, 8].map((x, i) => {
        const a2 = x*x, b2 = (x-b)**2;
        return {
          cells: [`${'PQR'[i]} · km ${x}`, `${x}² = ${a2}`, `(${x} − ${b})² = ${b2}`, a2 < b2 ? 'Depot A' : 'Depot B'],
          why: `At kilometer ${x}, the smaller squared distance is ${Math.min(a2,b2)}. ${i === 1 ? 'The midpoint controls which depot wins this stop.' : 'The next centroid update uses the stops assigned to each depot.'}`,
          code: `cluster = argmin([${x}**2, (${x} - ${b})**2])`
        };
      })
    };
  },
  uniform: alt => {
    const b = alt ? 4 : 2;
    return {
      title: 'Slide a convolution window',
      intro: `Trace the summed delay for independent uniform waits on [0, 2] and [0, ${b}] seconds.`,
      choices: ['Both 2 s', 'Second 4 s'],
      columns: ['Sum z', 'Possible first', 'Overlap', 'Density per s'],
      rows: [1, 2, 3].map(z => {
        const lo = Math.max(0,z-b), hi = Math.min(2,z);
        return {
          cells: [`z = ${z} s`, `[${lo}, ${hi}]`, `${hi} − ${lo} = ${hi-lo}`, `${hi-lo}/${2*b} = ${(hi-lo)/(2*b)}`],
          why: `At z = ${z} s, the possible first waits span ${hi-lo} s. Multiply that length by joint density 1/${2*b} to get the density at that point.`,
          code: `density = (${hi} - ${lo}) / (2 * ${b})`
        };
      })
    };
  },
  rope: alt => {
    const step = alt ? 60 : 30;
    return {
      title: 'Watch the angle rotate',
      intro: 'Start with aligned unit vectors and rotate one query–key pair in a single RoPE plane.',
      choices: ['30° per step', '60° per step'],
      columns: ['Positions q, k', 'Rotations', 'Key minus query', 'Dot product'],
      rows: [[2,1],[5,4],[5,2]].map(([q,k]) => {
        const delta = (k-q)*step;
        const dot = Number(Math.cos(delta*Math.PI/180).toFixed(3));
        return {
          cells: [`${q}, ${k}`, `${q*step}°, ${k*step}°`, `${delta}°`, `${dot}`],
          why: `The key trails by ${q-k} token${q-k===1?'':'s'}, leaving an angle of ${delta}°. ${q-k===1?'Both one-token offsets give the same dot product.':'The wider separation changes the alignment.'}`,
          code: `score = cos(radians((${k} - ${q}) * ${step}))`
        };
      })
    };
  },
  batchnorm: alt => {
    const b = alt ? 7 : 3, mean = (1+b)/2, drift = (mean-1)**2;
    return {
      title: 'Separate two device means',
      intro: 'Two devices each hold two readings from the same channel, and both use population variance.',
      choices: ['Nearby means', 'Distant means'],
      columns: ['Readings', 'Mean', 'Variance terms', 'Variance'],
      rows: [
        {cells:['A · 0, 2','1','Within A','1'],why:'The two values lie one unit either side of 1. Their squared deviations both equal 1.',code:'var_A = (1**2 + 1**2) / 2'},
        {cells:[`B · ${b-1}, ${b+1}`,`${b}`,'Within B','1'],why:`Shifting both readings changes B’s mean to ${b} while preserving the one-unit deviations.`,code:`var_B = var([${b-1}, ${b+1}], ddof=0)`},
        {cells:['All four',`${mean}`,`1 + ${drift}`,`${1+drift}`],why:`Each device mean is ${mean-1} units from the global mean. Its squared distance adds ${drift} to the within-device variance.`,code:`pooled = 1 + (${b} - ${mean})**2`}
      ]
    };
  },
  regularization: alt => {
    const rate = alt ? 0.5 : 0;
    return {
      title: 'Isolate weight decay',
      intro: 'Apply three AdamW steps to one parameter with learning rate 0.2, explicit zero gradients and zero moment estimates.',
      choices: ['No decay', 'Decay λ = 0.5'],
      columns: ['Step', 'Weight in', 'Multiplier', 'Weight out'],
      rows: [1,2,3].map(i => {
        const factor = 1-.2*rate;
        const w = +(2*factor**(i-1)).toFixed(3), next = +(w*factor).toFixed(3);
        return {
          cells: [`Step ${i}`,`${w}`,`${factor}`,`${next}`],
          why: `The adaptive update is zero. Multiplying ${w} by ${factor} ${rate?'shrinks the parameter by 10% of its current value.':'leaves the parameter unchanged.'}`,
          code: `w = ${w} * (1 - 0.2 * ${rate})`
        };
      })
    };
  },
  nan: alt => ({
    title: 'Catch a softmax overflow',
    intro: 'Trace logits 100 and 99 with float32 exponentials and a direct or shifted softmax.',
    choices: ['Direct', 'Subtract max'],
    columns: ['Operation','Input','Intermediate','Output'],
    rows: [
      {cells:['Top logit','100',alt?'100 − 100':'100',alt?'exp(0) = 1':'exp(100) = ∞'],why:alt?'Subtracting 100 puts the largest exponential at 1 without changing relative scores.':'The exponential of 100 exceeds the largest finite float32 value, about 3.4 × 10³⁸.',code:`a = exp(float32(100 - ${alt?100:0}))`},
      {cells:['Other logit','99',alt?'99 − 100':'99',alt?'exp(−1) ≈ 0.368':'exp(99) = ∞'],why:alt?'The second exponential is about 0.368. Keeping the one-unit gap preserves the probability ratio.':'Even the smaller logit 99 exceeds the safe exponent range for float32.',code:`b = exp(float32(99 - ${alt?100:0}))`},
      {cells:['Top share','a / (a + b)',alt?'1 / 1.368':'∞ / ∞',alt?'≈ 0.731':'NaN'],why:alt?'The normalized share is about 73.1%. A common shift cancels from the ratio.':'Both terms overflowed before division. Infinity divided by infinity has no defined numerical value.',code:'p_top = a / (a + b)'}
    ]
  }),
  leakage: alt => ({
    title: 'Change the unseen suffix',
    intro: 'A toy attention head averages scalar values with equal logits as the last value changes from 3 to 9.',
    choices: ['Full attention', 'Causal mask'],
    columns: ['Query', 'Visible keys', 'Before → after', 'Change'],
    rows: [0,1,2].map(i => {
      const n = alt ? i+1 : 3;
      const first = (n+1)/2, diff = n===3?2:0;
      return {
        cells: [`Index ${i}`, ['0','0, 1','0, 1, 2'][n-1],`${first} → ${first+diff}`,diff?'+2':'0'],
        why: i===2?'Index 2 can see its own value under either mask. A six-unit increase contributes 6/3 to its average.':alt?`Only ${n} earlier or current value${n===1?' is':'s are'} visible. Updating index 2 leaves this row unchanged.`:'The future value adds 6/3 to this earlier output. A causal model must prevent that dependency.',
        code: `delta = mean([1,2,9][:${n}]) - mean([1,2,3][:${n}])`
      };
    })
  }),
  contrastive: alt => {
    const tau = alt ? .25 : 1;
    return {
      title: 'Sharpen a caption match',
      intro: 'One image has three candidate captions with cosine similarities 0.75, 0.5 and 0, and only A is labeled correct.',
      choices: ['τ = 1', 'τ = 0.25'],
      columns: ['Caption', 'Similarity', 'Scaled logit', 'Softmax'],
      rows: [.75,.5,0].map((x,i,all)=>{
        const z = all.map(s=>s/tau);
        const p = Math.exp(z[i])/z.reduce((s,l)=>s+Math.exp(l),0);
        return {
          cells: [`${'ABC'[i]}${i===0?' · match':''}`,`${x}`,`${z[i]}`,`${(p*100).toFixed(1)}%`],
          why: i===0?`A receives ${(p*100).toFixed(1)}% of the probability, giving this image a loss of ${(-Math.log(p)).toFixed(3)} nats.`:`The logit gap to A is ${z[0]-z[i]}. Increasing that gap reduces the relative weight of this competing caption.`,
          code: `p = softmax([${z.join(', ')}])[${i}]`
        };
      })
    };
  },
  packing: alt => {
    const lengths = [3,3,5,5], order = alt ? [2,3,0,1] : [0,1,2,3], free=[];
    return {
      title: 'Find the first free row',
      intro: 'Place four unsplittable sequences into rows of eight tokens, scanning existing rows in order each time.',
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
          why: `${fresh?'Open':'Reuse'} row ${j+1} for ${n} tokens. ${free[j]===0?'This placement fills the row exactly.':`${free[j]} slots remain in this row for later examples.`}`,
          code: `row = first_fit_or_open(free, ${n}, capacity=8)`
        };
      })
    };
  },
  threshold: alt => {
    const cost = alt ? 6 : 2;
    return {
      title: 'Price a manual review',
      intro: 'A review prevents 40 units of loss whenever an address error is real, and the team has spare capacity.',
      choices: ['Cost 2', 'Cost 6'],
      columns: ['Shipment','Error chance','Net benefit','Decision'],
      rows: [.03,.10,.20].map((p,i)=>{
        const saved = p*40, net = +(saved-cost).toFixed(1);
        return {
          cells: [`Parcel ${'XYZ'[i]}`,`${100*p}%`,`${saved} − ${cost} = ${net}`,net>0?'Review':'Skip'],
          why: `Expected avoided loss is ${saved} units against a cost of ${cost}. This parcel falls ${net>0?'above':'below'} the ${(cost/40)*100}% break-even risk.`,
          code: `review = 40 * ${p} > ${cost}`
        };
      })
    };
  },
  ddp: alt => ({
    title: 'Inspect uneven token weights',
    intro: 'Two workers average gradients while worker A has one valid token and worker B has four.',
    choices: ['Local means', 'Token weighting'],
    columns: ['Worker','Loss sum','Local loss','After averaging'],
    rows: [
      {cells:['A · 1 token','5',alt?'2 × 5 / 5 = 2':'5 / 1 = 5',alt?'1':'2.5'],why:alt?'The average halves the scaled contribution to 1, giving A one fifth of the total token weight.':'A single token receives half the total weight because each worker contributes one local mean.',code:`loss_A = ${alt?'2 * 5 / 5':'5 / 1'}`},
      {cells:['B · 4 tokens','10',alt?'2 × 10 / 5 = 4':'10 / 4 = 2.5',alt?'2':'1.25'],why:alt?'The four B tokens contribute a total of 10/5 after the worker average.':'Each B token gets weight 1/8, one quarter of the weight of A’s token.',code:`loss_B = ${alt?'2 * 10 / 5':'10 / 4'}`},
      {cells:['Combined','15',alt?'(2 + 4) / 2':'(5 + 2.5) / 2',alt?'3':'3.75'],why:`The effective objective is ${alt?'3, matching 15 divided by five valid tokens.':'3.75, although the true token mean is 15/5 = 3.'} The same weighting carries through to gradients.`,code:'objective = (loss_A + loss_B) / 2'}
    ]
  })
};
