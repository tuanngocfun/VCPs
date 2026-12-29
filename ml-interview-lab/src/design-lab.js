// Each miniature holds all but one input fixed. All limits are interview assumptions.
// The last coordinate points to a C4 relationship that owns the decision.
const designExperiments={
  music:{
    title:'Can we score every track at login?',format:'Capacity estimate',owner:[2,1],
    control:['Peak requests per second',250,12500,250,5000],
    premise:'Each track has a 128-value FP16 vector. Give one replica 800 GB/s for table reads. Compare separate scans with an ideal batch of 32 that reads each vector once for the whole batch.',
    plans:['One scan per request','One scan per 32 requests'],unit:'GB/s',limit:800,
    value:(x,i)=>x*1e7*128*2/1e9/(i?32:1),
    equation:String.raw`B=q\,k\,d\,b / n`,hint:'Count bytes in one vector. Multiply by tracks touched per request, then requests per second.',
    work:x=>`Each vector costs 256 bytes. At ${fmtDesign(x)} requests/s the full scan needs ${fmtDesign(x*2.56)} GB/s. With full batches the oldest request waits about ${fmtDesign(31000/x)} ms to collect another 31 arrivals at a steady rate.`,
    answer:'Batching saves table reads but adds queueing. At low traffic, cap the wait. At high traffic, use approximate retrieval plus reranking. Check shortlist recall against exact search, then measure end-to-end p95.'
  },
  grpo:{
    title:'Spend the budget on prompts or samples?',format:'Research planning',owner:[2,0],
    control:['Samples per prompt',1,12,1,6],
    premise:'Keep all 128 prompts. Compare maximum completion lengths before retries and padding. Reserve 262,144 generated tokens for the batch.',
    plans:['512 tokens per answer','256 tokens per answer'],unit:'tokens',limit:262144,
    value:(x,i)=>128*x*(i?256:512),
    equation:String.raw`N_{\max}=P\,G\,L`,hint:'Work in generated tokens. Which factor doubles if you draw twice as many answers to each prompt?',
    work:x=>`There are ${128*x} attempts. The longer cap fits at most four draws per prompt, the shorter one eight. ${x===1?'With a single sample the group has no reward variation.':'Count groups with varied rewards as well as generated tokens.'}`,
    answer:'A shorter cap can truncate the reasoning that would earn a reward. Compare mixed-reward groups per million tokens and held-out single-attempt accuracy at equal training cost. Include resampling if you discard constant-reward groups.'
  },
  eta:{
    title:'Can dispatch refresh every route in time?',format:'Incident response',owner:[2,1],
    control:['Active routes',2000,20000,1000,12000],
    premise:'An update wave covers 70 stops per route. The worker pool scores 10,000 stops/s. Compare a full refresh with an incident that affects the last 20 stops on each route.',
    plans:['Recompute all 70 stops','Refresh the affected 20'],unit:'s',limit:60,
    value:(x,i)=>x*(i?20:70)/1e4,
    equation:String.raw`t_{\rm score}=\frac{R\,S}{\mu}`,hint:'Convert routes into stops. Use aggregate throughput and keep network delay separate.',
    work:x=>`${fmtDesign(x*70)} full-route predictions versus ${fmtDesign(x*20)} affected stops. At the stated rate the pool can finish 600,000 predictions per minute before queueing or delivery.`,
    answer:'Reuse upstream predictions only if their inputs are unchanged. Invalidate the whole route on a reorder. Reserve time for ingest and notification, then check update freshness and interval coverage separately.'
  },
  rag:{
    title:'How many sources will the answer actually see?',format:'Design critique',owner:[2,1],
    control:['Retrieved passages',1,16,1,8],
    premise:'The model has a 4,096-token window. Reserve 512 for instructions and the question, plus 768 for the answer. Each packed passage includes its citation metadata.',
    plans:['Full passage · 512 tokens','Extract · 256 tokens'],unit:'tokens',limit:4096,
    value:(x,i)=>1280+x*(i?256:512),
    equation:String.raw`N=512+k\,p+768`,hint:'Reserve output space first. Divide the remaining budget by the packed passage size and round down.',
    work:x=>`The evidence budget is 2,816 tokens. It holds five full passages or eleven extracts. ${x>11?'Both proposals need pruning.':x>5?'Only the extract plan fits.':'Both plans fit this window.'}`,
    answer:'Retrieve broadly, then pack around the claims that require support. Keep the paper ID and enough text to distinguish train and evaluation splits. Check evidence recall and citation correctness before shortening every passage.'
  },
  'llm-serving':{
    title:'When will the decode pool run out of KV space?',format:'Hardware sizing',owner:[2,0],
    control:['Concurrent sequences',16,192,8,96],
    premise:'Each sequence has 4,096 tokens. Across four GPUs reserve 100 GiB for cache after weights and workspace. Compare independent histories with one shared, identical 2,048-token prefix.',
    plans:['Private KV per request','Shared prefix + private tails'],unit:'GiB',limit:100,
    value:(x,i)=>1.25*(i?(x+1)/2:x),
    equation:String.raw`b_{\rm token}=2 L\,h_{\rm KV}\,d_h\,b`,hint:'Use 80 layers, eight KV heads, width 128 and two bytes per element. Count keys and values. Store the common prefix once.',
    work:x=>`One token needs 320 KiB across all shards. Each private history needs 1.25 GiB. With sharing, count one common half and ${x} private halves of 0.625 GiB each.`,
    answer:'Share only exact, compatible and authorized prefixes. Keep shared pages immutable and reserve room for new tokens. A fit here says nothing about first-token delay, inter-token latency or communication between shards.'
  },
  'agent-eval':{
    title:'Can the review queue absorb a policy change?',format:'Operations review',owner:[2,2],
    control:['Runs requiring review (%)',1,12,1,6],
    premise:'50,000 runs/day, one decision per flagged run and 160 reviewer-hours/day. Compare raw traces with a summary that links back to every original event.',
    plans:['Raw trace · 5 min','Indexed trace · 2 min'],unit:'hours',limit:160,
    value:(x,i)=>50000*x/100*(i?2:5)/60,
    equation:String.raw`H=50{,}000\,f\,m/60`,hint:'Convert the percentage to a fraction of daily runs. Count reviewer minutes before converting to hours.',
    work:x=>`${fmtDesign(500*x)} decisions per day. The available 9,600 reviewer-minutes cover 1,920 raw reviews or 4,800 indexed reviews at the assumed service times.`,
    answer:'Keep the approval gate closed on timeout. Prioritize high-impact actions and check missed hazards against blinded full reviews. Spare average capacity cannot guarantee acceptable queues during a burst.'
  },
  compress:{
    title:'Which student fits without an INT4 kernel?',format:'Hardware sizing',owner:[2,1],
    control:['Total tokens',256,2048,256,2048],
    premise:'Compare two INT8 students with the same cache geometry. Include a two-byte scale per 64 weights, 16 KiB of KV per token and 96 MiB of workspace.',
    plans:['512M weights · INT8','256M weights · INT8'],unit:'MiB',limit:512,
    value:(x,i)=>edgePlan(8,x,i?256e6:512e6).total,
    equation:String.raw`M=W(1+2/64)+16{,}384\,N+96\cdot 2^{20}`,hint:'Weights and scales are in bytes. Convert them to MiB before adding the cache and workspace.',
    work:x=>`Both students spend ${x/64} MiB on KV. Packed weights and scales need 528 MB or 264 MB in decimal units. Divide by 1,048,576 bytes per MiB.`,
    answer:'Benchmark the smaller distilled student on the supported INT8 path. Check language slices, unit errors and sustained speed. On a device with native INT4, also test the 512M student at four bits.'
  },
  'self-improve':{
    title:'Would you sign off on a second training cycle?',format:'Research defense',owner:[2,0],
    control:['Overlapping wins found',0,40,1,20],
    premise:'Of 500 paired families, 40 switch to correct and 10 regress. Audit only the wins for overlap in this sensitivity exercise. The dashed line marks a proposed 3-point gain.',
    plans:['Reported gain','After removing overlaps'],unit:'pp',limit:3,target:true,
    value:(x,i)=>tutorPairs(i?x:0).delta,
    equation:String.raw`\Delta=100\,\frac{(40-x)-10}{500-x}`,hint:'Remove each exposed family from the gain count and the denominator. Losses remain unchanged.',
    work:x=>`That leaves ${40-x} gains and 10 losses in ${500-x} pairs. A percentage point (pp) is the difference between two percentages.`,
    answer:x=>x?'Withhold release even if the bar clears the line. Dropping exposed wins after seeing outcomes does not create an independent test. Freeze a fresh set and compare to a fixed teacher at equal cost.':'Check the paired interval, important regressions and a fixed-teacher control at equal cost. Passing a point threshold alone cannot establish that feedback caused the improvement.'
  }
};

const fmtDesign=x=>x.toLocaleString('en-US',{maximumFractionDigits:2});

function mountExperiment(host,study){
  const model=designExperiments[study.id];
  const {control:[name,min,max,step,start],unit,limit,target,owner:[depth,index]}=model;
  const from=study.levels[depth].nodes[study.levels[depth].edges[index][1]].name;
  const floor=target?-3:0;
  // A constant domain keeps bar lengths comparable while the slider moves.
  const ceil=Math.max(limit,...[min,max].flatMap(x=>[model.value(x,0),model.value(x,1)]))*1.06;
  const at=v=>100*(v-floor)/(ceil-floor);
  const units=v=>`${fmtDesign(v)} ${unit}`;
  host.innerHTML=`<header><div><div class="eyebrow">${esc(model.format)} · What if?</div><h2>${esc(model.title)}</h2></div>
    <button class="btn small" data-inspect-plan>Trace ${esc(from)} ${icon('arrow',15)}</button></header>
    <div class="dx-wrap">
      <div class="dx-board">
        <label for="dx-load">${esc(name)}<output for="dx-load"></output></label>
        <input id="dx-load" type="range" min="${min}" max="${max}" step="${step}" value="${start}">
        <div class="dx-axis"><span>${fmtDesign(min)}</span><button type="button" data-restore>Reset</button><span>${fmtDesign(max)}</span></div>
        <div class="dx-plot" role="group" aria-label="Plan comparison">
          <div class="dx-cap">${target?'Target':'Budget'} <b>${units(limit)}</b></div>
          ${model.plans.map(s=>`<div class="dx-row"><div><strong>${esc(s)}</strong><b></b></div>
            <div class="dx-track" aria-hidden="true"><i></i><em style="left:${at(0)}%"></em><span style="left:${at(limit)}%"></span></div>
            <small></small></div>`).join('')}
        </div>
        <div class="dx-zero" role="status"></div>
      </div>
      <aside>
        <div class="eyebrow">Interviewer assumptions</div>
        <p>${esc(model.premise)}</p>
        <h3>${target?'Would you promote the tutor? What evidence would change your mind?':'Choose a plan and explain what could break it.'}</h3>
        <textarea class="round-textarea" aria-label="Your design decision" placeholder="My choice, the limiting resource and a test I would run…" rows="3"></textarea>
        <div class="dx-help" aria-live="polite"></div>
        <button type="button" class="btn small" data-reveal></button>
      </aside>
    </div>`;
  const find=s=>host.querySelector(s),slider=find('input'),reveal=find('[data-reveal]');
  const draft=find('textarea');
  draft.value=state.designNotes?.[study.id]||'';
  draft.oninput=()=>{
    state.designNotes??={};
    state.designNotes[study.id]=draft.value;
    save();
  };
  let depthHint=0;
  function update(){
    const x=+slider.value;
    find('output').textContent=fmtDesign(x);
    const vals=[model.value(x,0),model.value(x,1)];
    host.querySelectorAll('.dx-row').forEach((row,i)=>{
      const v=vals[i],gap=v-limit,ok=target?gap>=0:gap<=0;
      row.querySelector('b').textContent=units(v);
      row.querySelector('small').textContent=Math.abs(gap)<1e-7?'Right at the line':units(Math.abs(gap))+(target?gap>0?' above target':' below target':gap>0?' over budget':' left');
      row.classList.toggle('dx-over',!ok);
      const bar=row.querySelector('i');
      bar.style.left=Math.min(at(v),at(0))+'%';
      bar.style.width=Math.abs(at(v)-at(0))+'%';
    });
    find('.dx-zero').textContent=target?`Change after audit  ${units(vals[1]-vals[0])}`:`Difference  ${units(vals[0]-vals[1])}`;
    const content=depthHint===0?[]:[
      `<p>${esc(model.hint)}</p>`,
      `<div class="dx-calc">${tex(model.equation,true)}<p>${esc(model.work(x))}</p></div>`,
      `<p>${esc(typeof model.answer==='function'?model.answer(x):model.answer)}</p>`
    ];
    find('.dx-help').innerHTML=content.slice(0,depthHint).join('');
    reveal.textContent=['Get a hint','Show the calculation','Compare trade-offs','Hide guidance'][depthHint];
  }
  slider.oninput=update;
  reveal.onclick=()=>{depthHint=(depthHint+1)%4;update()};
  find('[data-restore]').onclick=()=>{slider.value=start;depthHint=0;update();slider.focus()};
  update();
}
