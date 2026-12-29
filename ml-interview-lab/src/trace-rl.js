
// Probabilities and IDs below describe a tiny illustrative vocabulary.
// Keep full precision until display. These are objective terms, not model benchmarks.
const rlTraces = (() => {
  const signed = n => Math.abs(n)<1e-8 ? '0' : (n>0?'+':'−') + Math.abs(n).toFixed(2);
  const sample = (cells,code,why,equation,tokens)=>({cells,code,why,equation,tokens});
  function group(alt){
    const answers=alt?[42,42,42,42]:[42,40,42,44];
    const rewards=answers.map(a=>Number(a===42));
    const mean=rewards.reduce((a,b)=>a+b)/answers.length;
    const sd=Math.sqrt(rewards.reduce((s,r)=>s+(r-mean)**2,0)/answers.length);
    return {
      title:'One prompt, four training signals',
      choices:['Mixed rewards','All correct'],
      intro:'Policy p19 samples four answers to 7 × 6 for prompt q37. The verifier grades the final number. Normalize within this group using population SD.',
      columns:['Rollout ID','Final text','Verifier','Advantage'],
      rows:answers.map((a,i)=>{
        const r=rewards[i],adv=sd?(r-mean)/sd:0;
        return sample([`q37 / s${i+1}`,`“= ${a}”`,`R = ${r}`,`A = ${signed(adv)}`],
          'A = (R - μ) / σ if σ > 0 else 0',
          sd?`The verifier ${r?'accepts':'rejects'} ${a}. Every generated token in this completion inherits ${signed(adv)} before clipping. The prompt only provides context.`:
             'All four rewards are 1. With no within-group contrast, this update gets zero reward signal. A separate reference penalty could still contribute.',
          sd?`(${r} − ${mean}) / ${sd} = ${signed(adv)}`:'μ = 1 · σ = 0 → A = 0',
          [['7 × 6','prompt'],['=',signed(adv)],[String(a),signed(adv)],['EOS',signed(adv)]])
      })
    }
  }
  return {
    grpo:group,
    rlvr:alt=>{
      const answer=alt?'13':'12', reward=alt?0:1,adv=reward-.4;
      const seq=[['3 × 4','context',0],['=',9,1],[answer,alt?31:30,1],['EOS',2,1]];
      return {title:'Which tokens learn from one bit?',choices:['Correct answer','Wrong answer'],
        intro:'A toy decoder emits three tokens. A terminal checker accepts 12. Use an undiscounted return, a constant baseline of 0.4 and an assistant-only loss.',
        columns:['Text','Toy token ID','Loss mask','PG weight'],
        rows:seq.map(([text,id,m],i)=>sample([text,i?`ID ${id}`:'IDs 6, 8, 7',m?'1 · generated':'0 · given',signed(m*adv)],
          'weight[t] = mask[t] * (R - baseline)',
          i?`At step ${i}, the prefix ends with ${seq[i-1][0]}. The policy chose ${text}. The checker returns ${reward} for the full answer, so even this token gets ${signed(adv)} as its log-probability coefficient.`:
            'The given question changes the prediction but is not a sampled action. Masking removes its own log-probability term. Gradients can still flow through its representation.',
          `${m} × (${reward} − 0.4) = ${signed(m*adv)}`,
          seq.map(([tok,,mask],j)=>[tok,mask?signed(adv):'context',j===i])))
      }
    },
    ppo:alt=>{
      const A=alt?-1:1;
      return {title:'Where does clipping stop the gradient?',choices:['A = +1','A = −1'],
        intro:'Three sampled actions had probability 0.20 under the rollout policy. Compare their new probabilities with a clip width of 0.20. Maximize the surrogate.',
        columns:['Token · new π','Ratio ρ','Clipped ρ × A','Minimum'],
        rows:[.12,.22,.28].map((p,i)=>{
          const r=p/.2,c=Math.min(1.2,Math.max(.8,r)),z=Math.min(r*A,c*A);
          return sample([`#${[14,33,52][i]} · ${p}`,r.toFixed(2),signed(c*A),signed(z)],
            'gain = min(r * A, clip(r, 0.8, 1.2) * A)',
            `Divide ${p} by 0.20. `+(c*A<r*A?'The clipped branch wins. Pushing farther in this direction gives no more gain from this term.':'The raw branch wins or ties inside the band. Its gradient is still active, even if the ratio moved too far in the unfavorable direction.'),
            `min(${signed(r*A)}, ${signed(c*A)}) = ${signed(z)}`)
        })}
    },
    alignment:alt=>{
      const beta=alt?1:.25;
      const chosen=-1.2-(-2),rejected=-3-(-2.6),margin=chosen-rejected;
      const z=beta*margin,loss=Math.log1p(Math.exp(-z));
      return {title:'Turn two preferences into a loss',choices:['β = 0.25','β = 1'],
        intro:'A human prefers W over L for the same prompt. Both models score both recorded replies. Values are sums of response-token log probabilities in nats.',
        columns:['Pair P4','Policy log p','Ref log p','Log ratio'],
        rows:[['W · preferred',-1.2,-2],['L · rejected',-3,-2.6]].map(([name,p,b],i)=>sample(
          [name,p.toFixed(1),b.toFixed(1),signed(p-b)],'gap = logp_policy[y] - logp_ref[y]',
          `${i?'Subtract this rejected reply’s gap from the preferred gap.':'This preferred reply gained likelihood relative to the frozen reference.'} The margin is 0.80 − (−0.40) = 1.20. Changing β rescales the pair logit while the recorded scores stay fixed.`,
          `−log σ(${beta} × 1.20) = ${loss.toFixed(3)}`)),
        summary:`P4   →   margin 1.20   →   logit ${z.toFixed(2)}   →   DPO loss ${loss.toFixed(3)}`
      }
    },
    'grpo-variants':alt=>{
      const ratios=[1.6,.625,1],geom=Math.exp(ratios.reduce((s,x)=>s+Math.log(x),0)/ratios.length);
      return {title:'One spike, two clipping decisions',choices:['Token ratio','Sequence ratio'],
        intro:'One three-token completion has A = +1. Hold the clip band fixed at [0.8, 1.2] to isolate the effect of the GSPO geometric mean.',
        columns:['Token','New π / old π','Ratio used','Clipped gain'],
        rows:ratios.map((r,i)=>{
          const use=alt?geom:r;
          return sample([`t${i+1} · ${['Think','→','9'][i]}`,String(r),use.toFixed(3),Math.min(use,1.2).toFixed(3)],
            alt?'s = exp(mean(log(ratios)))':'gain[t] = min(r[t], 1.2)  # A = 1',
            alt?'The first two ratios cancel in log space. The entire response has one unclipped score, so the three rows refer to one sequence term.':'Each token uses its own ratio. For a positive advantage only an upward move beyond 1.2 saturates. The mean gain combines three separate terms.',
            alt?'(1.6 × 0.625 × 1)⅓ = 1':'(1.2 + 0.625 + 1) / 3 ≈ 0.942')
        })}
    },
    'agentic-rl':alt=>{
      const turns=[['search(5)','agent',.1],['“Higher”','tool',null],['guess(8)','agent',.6],['“Found”','tool',null]];
      return {title:'Follow credit across a tool call',choices:['Episode credit','Action-only GAE'],
        intro:'A two-action game pays 1 at success. Compare a shared episode weight of +1 with a critic using γ = 1, λ = 0.5 and terminal value 0.',
        columns:['Event','Source','Value before','Loss weight'],
        rows:turns.map(([text,role,v],i)=>{
          const first=i===0, w=v===null?0:alt ? (first ? 0.7 : 0.4) : 1;
          return sample([text,role,v===null?'Skip':v.toFixed(1),signed(w)],
            v===null?'mask[t] = 0':alt?'A[k] = r[k] + V_next - V[k] + 0.5 * A_next':'weight[t] = action_mask[t] * episode_adv',
            v===null?'The environment wrote this observation. It can condition a later action, but it contributes no policy token loss and consumes no action step in this recurrence.':
            alt?(first?'The next decision follows the tool response. Its 0.4 advantage carries back with weight 0.5.':'The terminal action earns 1. Subtract its predicted value of 0.6. This residual is also used by the preceding action.'):'Assume group normalization gave this successful trajectory +1. Every policy action receives that same weight, even when the critic would have predicted different outcomes.',
            v===null?'mask = 0 → weight = 0':alt?(first?'0 + 0.6 − 0.1 + 0.5 × 0.4 = 0.7':'1 + 0 − 0.6 = 0.4'):'mask × A = 1 × 1 = 1',
            turns.map(([t,r],j)=>[t,r==='agent'?'train':'context',j===i]))
        })}
    },
    'mopd-pipeline':alt=>{
      const seq=[['return',71,.4,.8],['x',18,.5,.2],['+',4,.6,.6],['1',8,.2,.5]];
      return {title:'Score the student’s own continuation',choices:['Code teacher','General teacher'],
        intro:'After supervised training and specialist RL, the student samples “return x + 1”. A teacher scores the same tokens at exactly the same prefixes. Compare two illustrative teachers.',
        columns:['Token · ID','Student p','Teacher p','Detached A'],
        rows:seq.map(([text,id,s,t],i)=>{
          const p=alt?[.45,.4,.55,.18][i]:t;
          const a=Math.log(p/s);
          return sample([`${text} · ${id}`,s.toFixed(2),p.toFixed(2),signed(a)],
            'A[t] = stop_grad(log(p_teacher) - log(p_student))',
            `After ${i?'“'+seq.slice(0,i).map(x=>x[0]).join(' ')+'”':'the prompt'}, both models score ID ${id}. `+(a===0?'They agree, so this token adds no direct signal.':`The teacher makes it ${a>0?'more':'less'} likely. The detached weight favors ${a>0?'raising':'lowering'} its log probability in the unclipped update.`),
            `ln(${p} / ${s}) = ${signed(a)}`,
            seq.map(([tok,key],j)=>[tok,`#${key}`,i===j]))
        })}
    }
  };
})();
