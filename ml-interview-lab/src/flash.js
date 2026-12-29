// A scalar, unmasked instance of the query-outer forward pass in FlashAttention-2.
function flashLab(host) {
  const Q=[1,0,-1,2], K=[0,1,-1,2], V=[2,5,10,4];
  const T=K.length, end=Q.length*T-1;
  const math=(parts,...args)=>tex(String.raw(parts,...args));
  const num=n=>n===-Infinity?'-\\infty':Number(n.toFixed(3)).toString();
  const steps=[];
  for(const [i,q] of Q.entries()){
    let m=-Infinity, l=0, u=0;
    for(const [j,k] of K.entries()){
      const score=q*k, next=Math.max(m,score), alpha=Math.exp(m-next), w=Math.exp(score-next);
      const den=alpha*l+w, acc=alpha*u+w*V[j];
      steps.push({i,j,score,m,l,u,next,alpha,w,den,acc,out:acc/den});
      m=next; l=den; u=acc;
    }
  }
  let step=0, timer=0;
  const sel=s=>host.querySelector(s);
  host.hidden=false;
  host.innerHTML=`<section class="fa-lab panel" aria-label="Interactive FlashAttention lab">
    <div class="eyebrow">Hardware lab · FlashAttention-2</div>
    <h3>Stream the keys, keep the running sum</h3>
    <p>Follow one query through four key–value pairs. Each tile here is one scalar, so ${math`d=1`}. Select a query or a pair to jump to its step. Values are rounded for display.</p>
    <div class="fa-transport">
      <button type="button" id="fa-play" class="btn small primary">Play</button>
      <button type="button" id="fa-prev" class="btn small" aria-label="Previous tile">${icon('back',16)}</button>
      <label for="fa-step" id="fa-step-val"></label>
      <input type="range" id="fa-step" min="0" max="${end}" value="0" aria-label="Tiling step">
      <button type="button" id="fa-next" class="btn small">Next tile ${icon('arrow',16)}</button>
      <button type="button" id="fa-reset" class="btn small">Reset</button>
    </div>
    <div class="fa-machine">
      <section class="fa-bank">
        <h4>Global memory <small>HBM</small></h4>
        <div class="fa-registers">
          <span>Query</span><span>Key + value</span><span>Output</span>
          ${Q.map((q,t)=>`<button type="button" data-fq="${t}" aria-label="Query ${t}, value ${q}">${math`Q_{${t}}=${q}`}</button>
            <button type="button" data-fkv="${t}" aria-label="Pair ${t}, key ${K[t]}, value ${V[t]}">${math`K_{${t}}=${K[t]}`}<br>${math`V_{${t}}=${V[t]}`}</button>
            <span data-fo="${t}"></span>`).join('')}
        </div>
      </section>
      <div class="fa-link" aria-hidden="true">${icon('arrow',24)}</div>
      <section class="fa-tile">
        <h4>Score tile <small>On chip</small></h4>
        <div>${math`s_{ij}=\frac{Q_i K_j^{\mathsf T}}{\sqrt d}`}</div>
        <div data-score></div>
        <hr>
        <div>${math`w=e^{s_{ij}-m'}`}</div>
        <div data-weight></div>
        <small>Unnormalized weight</small>
      </section>
      <div class="fa-link" aria-hidden="true">${icon('arrow',24)}</div>
      <section class="fa-state">
        <h4>Online softmax <small>On chip</small></h4>
        <div class="fa-vars">${math`m'=\max(m,s_{ij})`} ${math`\alpha=e^{m-m'}`}</div>
        <div class="fa-vars">${math`\ell'=\alpha\ell+w`} ${math`U'=\alpha U+wV_j`}</div>
        <div id="fa-kpis"></div>
      </section>
    </div>
    <div class="fa-caption" id="fa-note" role="status"></div>
    <section class="fa-traffic" aria-label="Modeled memory traffic">
      <div class="fa-traffic-head">
        <h4>Estimated HBM traffic <small>Per head · forward pass</small></h4>
        <div id="fa-n-seg" role="group" aria-label="Sequence length in tokens">
          ${[2048,4096,8192,16384].map(n=>`<button type="button" data-n="${n}" aria-label="${n} tokens">${n/1024}k</button>`).join('')}
        </div>
      </div>
      <div class="fa-model">
        <label>Query rows per block
          <select id="fa-block">${[32,64,128].map(v=>`<option ${v===128?'selected':''}>${v}</option>`).join('')}</select>
        </label>
        <label>Assumed HBM bandwidth
          <select id="fa-bandwidth">${[1,2,3].map(v=>`<option value="${v}" ${v===2?'selected':''}>${v} TB/s</option>`).join('')}</select>
        </label>
      </div>
      <div id="fa-bars" aria-live="polite"></div>
      <div id="fa-cost"></div>
      <details><summary>How these estimates work</summary>
        <p>This separate full-attention model uses ${math`d=128`}, the selected ${math`B_r`} query rows per block and two bytes per element. It counts reads and writes, ignoring cache reuse, mask traffic and saved row statistics. Transfer time uses ${math`T_{\text{IO}}=\text{bytes}/\text{bandwidth}`} assuming one head gets the full stated bandwidth. This idealized estimate excludes compute, stalls and overlap. Cache hits can reduce actual HBM traffic.</p>
        <div class="fa-estimate"><b>Materialized</b>${math`4Nd+4N^2`} elements</div>
        <p>Read ${math`Q,K,V`} once and write ${math`O`} once. Write and reread both the full score matrix and the probability matrix.</p>
        <div class="fa-estimate"><b>Tiled</b>${math`2Nd\bigl(1+\lceil N/B_r\rceil\bigr)`} elements</div>
        <p>Read ${math`Q`} and write ${math`O`} once. Stream ${math`K,V`} for every query block. For an on-chip budget of ${math`M`} elements, the original paper gives ${math`\Theta(N^2d^2/M)`} HBM accesses when ${math`d\le M\le Nd`}.</p>
      </details>
    </section>
    <div class="fa-sources">${link('https://arxiv.org/pdf/2307.08691#page=6','FlashAttention-2 · Algorithm 1')}${link('https://arxiv.org/pdf/2205.14135#page=6','FlashAttention · Theorem 2')}</div>
  </section>`;

  function frame(n){
    step=n;
    const {i,j,score,m,l,u,next,alpha,w,den,acc,out}=steps[step];
    const complete=j===T-1;
    sel('#fa-step').value=String(step);
    sel('#fa-step-val').textContent=`Tile ${step+1} / ${end+1}`;
    sel('#fa-prev').disabled=step===0;
    sel('#fa-next').disabled=step===end;
    Q.forEach((_,t)=>{
      sel(`[data-fq="${t}"]`).setAttribute('aria-pressed',String(t===i));
      sel(`[data-fkv="${t}"]`).setAttribute('aria-pressed',String(t===j));
      const result=sel(`[data-fo="${t}"]`);
      const written=t<i||(t===i&&complete);
      result.classList.toggle('fa-written',written);
      result.innerHTML=written?math`O_{${t}}`+'<br>'+math`${num(steps[(t+1)*T-1].out)}`:math`O_{${t}}`;
    });
    sel('[data-score]').innerHTML=math`s_{${i},${j}}=(${Q[i]})(${K[j]})=${score}`;
    sel('[data-weight]').innerHTML=math`e^{${score}-(${next})}${score===next?'=':'\\approx'}${num(w)}`;
    sel('#fa-kpis').innerHTML=[['m',m,next],['\\ell',l,den],['U',u,acc]].map(([label,before,after])=>
      `<span>${tex(label)}<b>${math`${num(before)}\to ${num(after)}`}</b></span>`).join('');
    const context=j===0?'Initialize the row. The previous mass and weighted sum are both zero.':
      next>m?`A higher score rescales both earlier sums by ${math`\alpha\approx ${num(alpha)}`}.`:
      `The maximum stays at ${math`${next}`}, so ${math`\alpha=1`} leaves the earlier sums unchanged.`;
    sel('#fa-note').innerHTML=`<div>${context}</div>
      <div>${math`\ell'${j?'\\approx':'='}${num(alpha)}\cdot ${num(l)}+${num(w)}`}</div>
      <div>${math`U'${j?'\\approx':'='}${num(alpha)}\cdot ${num(u)}+${num(w)}\cdot ${V[j]}`}</div>
      <div>${complete?`Write ${math`O_{${i}}=U'/\ell'\approx ${num(out)}`} to HBM.`:`Keep both sums on chip for ${math`K_{${j+1}},V_{${j+1}}`}.`}</div>`;
    sel('.fa-caption').classList.toggle('fa-done',complete);
    if(!quiet())sel('.fa-tile').animate([{boxShadow:'0 0 0 3px #e5ab43'},{boxShadow:'0 0 0 0 transparent'}],{duration:430});
  }
  let length=4096;
  function traffic(n){
    length=n;
    const d=128, block=+sel('#fa-block').value, rate=+sel('#fa-bandwidth').value;
    const time=size=>(size*2**20/(rate*1e6)).toFixed(1);
    const baseline=2*(4*n*d+4*n*n)/2**20;
    const tiled=2*(2*n*d*(1+Math.ceil(n/block)))/2**20;
    host.querySelectorAll('[data-n]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.n===n)));
    const axis=Math.max(baseline,tiled);
    sel('#fa-bars').innerHTML=[['Materialized',baseline],['Tiled',tiled]].map(([name,size])=>`<div class="fa-bar"><span>${name}</span><div><i style="width:${100*size/axis}%"></i></div><b>${size.toLocaleString('en-US')} MiB</b></div>`).join('')+
      `<small>At ${n.toLocaleString('en-US')} tokens, the tiled kernel streams the keys and values ${Math.ceil(n/block)} times per head. It moves ${Math.abs((1-tiled/baseline)*100).toFixed(1)}% ${tiled>baseline?'more':'fewer'} bytes in this model.${tiled>baseline?' With small blocks, repeated reads cost more than the intermediate writes saved.':''}</small>`;
    sel('#fa-cost').innerHTML=`<div><span>Ideal transfer · materialized</span><b>${time(baseline)} µs</b></div>
      <div><span>Ideal transfer · tiled</span><b>${time(tiled)} µs</b></div>
      <div><span>Query tile · ${block} × ${d}</span><b>${block*d*2/1024} KiB</b></div>
      <p>Larger query blocks reuse each key and value across more rows. They also need more on-chip space for queries and accumulators. The tile size shown counts only the queries. Check register pressure and occupancy before predicting a speedup.</p>`;
  }
  const play=sel('#fa-play');
  function pause(){clearInterval(timer);timer=0;play.textContent='Play'}
  function jump(n){pause();frame(n)}
  play.onclick=()=>{
    if(timer)return pause();
    if(step===end)frame(0);
    play.textContent='Pause';
    timer=setInterval(()=>{
      if(!host.isConnected||document.hidden)return pause();
      frame(step+1);
      if(step===end)pause();
    },1900);
  };
  sel('#fa-prev').onclick=()=>jump(Math.max(0,step-1));
  sel('#fa-next').onclick=()=>jump(Math.min(end,step+1));
  sel('#fa-reset').onclick=()=>jump(0);
  sel('#fa-step').oninput=e=>jump(+e.target.value);
  host.querySelectorAll('[data-fq]').forEach(b=>b.onclick=()=>jump(+b.dataset.fq*T+step%T));
  host.querySelectorAll('[data-fkv]').forEach(b=>b.onclick=()=>jump(Math.floor(step/T)*T + +b.dataset.fkv));
  host.querySelectorAll('[data-n]').forEach(b=>b.onclick=()=>traffic(+b.dataset.n));
  cleanups.push(pause);
  sel('#fa-block').onchange=sel('#fa-bandwidth').onchange=()=>traffic(length);
  frame(0);traffic(length);
}
