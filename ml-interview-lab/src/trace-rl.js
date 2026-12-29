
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
      intro:'Policy `p19` samples four answers to \\(7 \\times 6\\) for prompt `q37`. The verifier grades the final number, normalized within the group using population SD \\(\\sigma\\).',
      columns:['Rollout ID','Final text','Verifier','Advantage'],
      rows:answers.map((a,i)=>{
        const r=rewards[i],adv=sd?(r-mean)/sd:0;
        return sample([`q37 / s${i+1}`,`“= ${a}”`,`R = ${r}`,`A = ${signed(adv)}`],
          'A = (R - μ) / σ if σ > 0 else 0',
          sd?`The verifier ${r?'accepts':'rejects'} \\(${a}\\). Every generated token in this completion inherits \\(A_i = ${signed(adv)}\\) before clipping; prompt tokens only provide context.`:
             'All four rewards equal \\(1\\) (\\(\\sigma = 0\\)). With no within-group contrast, the reward advantage is \\(A_i = 0\\); only a separate KL reference penalty could still contribute.',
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
        intro:'A toy decoder emits three tokens and a terminal checker accepts \\(12\\). Use an undiscounted return, baseline \\(b = 0.4\\), and an assistant-only loss mask (`mask=1` on generated tokens).',
        columns:['Text','Toy token ID','Loss mask','PG weight'],
        rows:seq.map(([text,id,m],i)=>sample([text,i?`ID ${id}`:'IDs 6, 8, 7',m?'1 · generated':'0 · given',signed(m*adv)],
          'weight[t] = mask[t] * (R - baseline)',
          i?`At step \\(t = ${i}\\), the prefix ends with \`${seq[i-1][0]}\` and the policy emits \`${text}\`. The checker returns \\(R = ${reward}\\), so this token gets coefficient \\(R - b = ${signed(adv)}\\) on \\(\\nabla_\\theta\\log\\pi_\\theta\\).`:
            'The prompt conditions the prediction but is not a sampled action. Setting `mask=0` removes its own log-probability term while gradients still flow through its representation.',
          `${m} × (${reward} − 0.4) = ${signed(m*adv)}`,
          seq.map(([tok,,mask],j)=>[tok,mask?signed(adv):'context',j===i])))
      }
    },
    ppo:alt=>{
      const A=alt?-1:1;
      return {title:'Where does clipping stop the gradient?',choices:['A = +1','A = −1'],
        intro:'Three sampled actions had rollout probability \\(\\pi_{\\text{old}} = 0.20\\). Compare their new probabilities with clip width \\(\\varepsilon = 0.20\\) (band \\([0.8, 1.2]\\)) when maximizing the surrogate.',
        columns:['Token · new π','Ratio ρ','Clipped ρ × A','Minimum'],
        rows:[.12,.22,.28].map((p,i)=>{
          const r=p/.2,c=Math.min(1.2,Math.max(.8,r)),z=Math.min(r*A,c*A);
          return sample([`#${[14,33,52][i]} · ${p}`,r.toFixed(2),signed(c*A),signed(z)],
            'gain = min(r * A, clip(r, 0.8, 1.2) * A)',
            `Ratio \\(\\rho_t = ${p} / 0.20 = ${r.toFixed(2)}\\). `+(c*A<r*A?'The clipped branch wins, so the gradient with respect to \\(\\rho_t\\) is zero — pushing farther in this direction yields no extra gain.':'The unclipped branch wins or ties inside \\([0.8, 1.2]\\). Its gradient remains active, even if \\(\\rho_t\\) moved too far in the unfavorable direction.'),
            `min(${signed(r*A)}, ${signed(c*A)}) = ${signed(z)}`)
        })}
    },
    alignment:alt=>{
      const beta=alt?1:.25;
      const chosen=-1.2-(-2),rejected=-3-(-2.6),margin=chosen-rejected;
      const z=beta*margin,loss=Math.log1p(Math.exp(-z));
      return {title:'Turn two preferences into a loss',choices:['β = 0.25','β = 1'],
        intro:'A human prefers \\(y_w\\) (`W`) over \\(y_l\\) (`L`) for the same prompt. Both models score both recorded replies; values are sums of response-token log-probabilities in nats.',
        columns:['Pair P4','Policy log p','Ref log p','Log ratio'],
        rows:[['W · preferred',-1.2,-2],['L · rejected',-3,-2.6]].map(([name,p,b],i)=>sample(
          [name,p.toFixed(1),b.toFixed(1),signed(p-b)],'gap = logp_policy[y] - logp_ref[y]',
          `${i?'Subtract this rejected reply’s log-ratio from the preferred one.':'This preferred reply gained likelihood relative to the frozen reference \\(\\pi_{\\text{ref}}\\).'} The margin is \\(0.80 - (-0.40) = 1.20\\); changing \\(\\beta\\) rescales the logit \\(\\beta\\Delta\\) while the recorded scores stay fixed.`,
          `−log σ(${beta} × 1.20) = ${loss.toFixed(3)}`)),
        summary:`Pair \`P4\` → margin \\(1.20\\) → logit \\(\\beta\\Delta = ${z.toFixed(2)}\\) → \\(\\mathcal{L}_{\\text{DPO}} = ${loss.toFixed(3)}\\)`
      }
    },
    'grpo-variants':alt=>{
      const ratios=[1.6,.625,1],geom=Math.exp(ratios.reduce((s,x)=>s+Math.log(x),0)/ratios.length);
      return {title:'One spike, two clipping decisions',choices:['Token ratio','Sequence ratio'],
        intro:'One three-token completion has \\(A = +1\\). Hold the clip band fixed at \\([0.8, 1.2]\\) to isolate the GSPO sequence geometric mean \\(s_i(\\theta) = (\\prod_t r_t)^{1/L}\\).',
        columns:['Token','New π / old π','Ratio used','Clipped gain'],
        rows:ratios.map((r,i)=>{
          const use=alt?geom:r;
          return sample([`t${i+1} · ${['Think','→','9'][i]}`,String(r),use.toFixed(3),Math.min(use,1.2).toFixed(3)],
            alt?'s = exp(mean(log(ratios)))':'gain[t] = min(r[t], 1.2)  # A = 1',
            alt?'The opposing token spikes (\\(1.6 \\times 0.625 = 1\\)) cancel in log space, giving \\(s_i(\\theta) = 1.000\\). All three rows share one unclipped sequence objective term.':'Each token clips its own ratio \\(r_t\\). For \\(A = +1\\), only an upward move past \\(1 + \\varepsilon_{\\text{high}} = 1.2\\) saturates; averaging three separate token terms yields \\(0.942\\).',
            alt?'(1.6 × 0.625 × 1)⅓ = 1':'(1.2 + 0.625 + 1) / 3 ≈ 0.942')
        })}
    },
    'agentic-rl':alt=>{
      const turns=[['search(5)','agent',.1],['“Higher”','tool',null],['guess(8)','agent',.6],['“Found”','tool',null]];
      return {title:'Follow credit across a tool call',choices:['Episode credit','Action-only GAE'],
        intro:'A two-action game pays \\(R = 1\\) on success. Compare shared episode credit (\\(A = +1\\)) against action-only GAE (SAO) with \\(\\gamma = 1,\\ \\lambda = 0.5\\), and terminal value \\(0\\).',
        columns:['Event','Source','Value before','Loss weight'],
        rows:turns.map(([text,role,v],i)=>{
          const first=i===0, w=v===null?0:alt ? (first ? 0.7 : 0.4) : 1;
          return sample([text,role,v===null?'Skip':v.toFixed(1),signed(w)],
            v===null?'mask[t] = 0':alt?'A[k] = r[k] + V_next - V[k] + 0.5 * A_next':'weight[t] = action_mask[t] * episode_adv',
            v===null?'The environment wrote this observation. It conditions later actions, but gets `mask=0` (no policy token loss) and consumes no step in the action-only GAE recurrence.':
            alt?(first?'The next decision follows the tool response with \\(\\hat{A}_1 = 0.4\\). Residual \\(\\delta_0 = 0 + 0.6 - 0.1 = 0.5\\) plus \\(\\gamma\\lambda\\hat{A}_1 = 0.2\\) gives \\(\\hat{A}_0 = 0.7\\).':'The terminal action earns \\(r_1 = 1\\). Subtracting its baseline \\(V(a_1) = 0.6\\) leaves \\(\\delta_1 = \\hat{A}_1 = 0.4\\), which also bootstraps the preceding action.'):'Group normalization gives this winning trajectory \\(A = +1\\). Every policy action receives that same weight, even where a critic distinguishes an early probe from the final guess.',
            v===null?'mask = 0 → weight = 0':alt?(first?'0 + 0.6 − 0.1 + 0.5 × 0.4 = 0.7':'1 + 0 − 0.6 = 0.4'):'mask × A = 1 × 1 = 1',
            turns.map(([t,r],j)=>[t,r==='agent'?'train':'context',j===i]))
        })}
    },
    'mopd-pipeline':alt=>{
      const seq=[['return',71,.4,.8],['x',18,.5,.2],['+',4,.6,.6],['1',8,.2,.5]];
      return {title:'Score the student’s own continuation',choices:['Code teacher','General teacher'],
        intro:'After SFT and specialist RL, the student samples `return x + 1` on-policy. A domain teacher scores the exact same tokens at the same prefixes to form \\(\\hat{A}_t = \\operatorname{sg}[\\ln(\\pi_{\\text{teacher}} / \\pi_{\\text{student}})]\\).',
        columns:['Token · ID','Student p','Teacher p','Detached A'],
        rows:seq.map(([text,id,s,t],i)=>{
          const p=alt?[.45,.4,.55,.18][i]:t;
          const a=Math.log(p/s);
          return sample([`${text} · ${id}`,s.toFixed(2),p.toFixed(2),signed(a)],
            'A[t] = stop_grad(log(p_teacher) - log(p_student))',
            `After ${i?'`'+seq.slice(0,i).map(x=>x[0]).join(' ')+'`':'the prompt'}, both models score token ID \\(${id}\\). `+(a===0?'They agree (\\(\\hat{A}_t = 0\\)), so this token adds no direct gradient.':`The teacher makes it ${a>0?'more':'less'} likely (\\(\\hat{A}_t = ${signed(a)}\\)). The detached weight favors ${a>0?'raising':'lowering'} \\(\\log\\pi_{\\text{student}}\\) in the unclipped update.`),
            `ln(${p} / ${s}) = ${signed(a)}`,
            seq.map(([tok,key],j)=>[tok,`#${key}`,i===j]))
        })}
    }
  };
})();
