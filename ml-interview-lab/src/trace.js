
// One player drives the example, diagram, inspection panel and optional 3D scene.
const traces = {...mathTraces,...systemsTraces,...reasoningTraces,...rlTraces,...frontierTraces};
function mountTrace(q, host) {
  const variants = [false,true].map(alt=>traces[q.id](alt));
  const talking = q.category==='Behavioral';
  let alt=0, index=0, timer=0, period=4200;
  const first=variants[0];
  const sel=s=>host.querySelector(s);
  const darkCode=s=>`<code class="eq-code" style="display:inline;margin:0;padding:1px 4px;font-size:.9em;line-height:1.4;color:#ffdc94;background:#ffffff14;white-space:normal">${esc(s)}</code>`;
  host.className='trace panel';
  host.innerHTML=`
    <div class="tx-heading">
      <div><div class="eyebrow">${talking?'Interview rehearsal':'Worked example'}</div><h2>${esc(first.title)}</h2></div>
      <div class="tx-switch" role="group" aria-label="Compare settings">
        ${first.choices.map((s,i)=>`<button data-mode="${i}" aria-pressed="${!i}">${esc(s)}</button>`).join('')}
      </div>
    </div>
    <p class="tx-intro"></p>
    <div class="tx-screen">
      <div class="tx-controls">
        <button class="tx-play" aria-label="Play walkthrough"></button>
        <button data-move="-1" aria-label="Previous row">${icon('back',16)}</button>
        <span class="tx-page"></span>
        <button data-move="1" aria-label="Next row">${icon('arrow',16)}</button>
        <div class="tx-timeline" aria-label="Select row">${first.rows.map((_,i)=>`<button data-seek="${i}" aria-label="Go to row ${i+1}"></button>`).join('')}</div>
        <select aria-label="Playback speed"><option value="8400">0.5×</option><option selected value="4200">1×</option><option value="2800">1.5×</option><option value="2100">2×</option></select>
      </div>
      <div class="tx-stage">
        <div class="tx-map">
          <div class="tx-heads"></div>
          <div class="tx-rows">${first.rows.map((_,i)=>`<button class="tx-lane" data-row="${i}"></button>`).join('')}</div>
          <div class="tx-figure"></div>
          <div class="tx-summary" hidden></div>
          <div class="tx-tokens"></div>
        </div>
        <div class="tx-inspect" aria-live="polite" aria-atomic="true">
          <div class="tx-label"></div>
          <code class="tx-code"></code>
          <code class="tx-result"></code>
          <p class="tx-why"></p>
        </div>
      </div>
      ${q.id==='cache'?'<div class="tx-volume"></div>':''}
    </div>
    <div class="tx-bottom">
      ${['grpo-variants','agentic-rl'].includes(q.id)?'<button class="textbtn" onclick="go(\'round/cips\')">Compare prefix credit '+icon('arrow',16)+'</button>':''}
      ${['flash-attn','llm-serving'].includes(q.id)?'<button class="textbtn" onclick="go(\'round/gpu-exec\')">Open the GPU execution view '+icon('arrow',16)+'</button>':''}
      ${['cache','llm-serving'].includes(q.id)?'<button class="textbtn" onclick="go(\'round/long-context\')">What if the context grows to 128K? '+icon('arrow',16)+'</button>':''}
      <span>${icon('target',16)} <span class="tx-hint"></span></span>
      ${q.id==='grpo'?'<button class="textbtn" data-q37>Follow q37 into the learner '+icon('network',16)+'</button>':''}
      <button class="textbtn" data-practise>Go to exercise ${icon('down',16)}</button>
    </div>`;
  const updateVolume=q.id==='cache'?cacheVolume(sel('.tx-volume')):null;
  const play=sel('.tx-play');
  const speed=sel('select');
  const buttons=[...host.querySelectorAll('[data-row]')];
  const timeline=[...host.querySelectorAll('[data-seek]')];
  function updatePlay(){
    play.innerHTML=timer?`${icon('pause',15)} Pause`:`${icon('play',15)} Play`;
    play.setAttribute('aria-label',timer?'Pause walkthrough':'Play walkthrough');
    host.classList.toggle('tx-running',!!timer);
  }
  function stop(){
    clearInterval(timer);timer=0;updatePlay();
  }
  function frame(i){
    index=i;
    const ex=variants[alt], row=ex.rows[i];
    sel('.tx-page').textContent=`${i+1} / ${buttons.length}`;
    sel('[data-move="-1"]').disabled=i===0;
    sel('[data-move="1"]').disabled=i===buttons.length-1;
    buttons.forEach((b,j)=>{
      b.setAttribute('aria-pressed',j===i);
      timeline[j].setAttribute('aria-current',i===j?'step':'false');
      timeline[j].classList.toggle('past',j<i);
    });
    sel('.tx-label').textContent=`${talking?'Try saying':'Pseudocode'}  /  ${row.cells[0]}`;
    sel('.tx-code').textContent=row.code;
    sel('.tx-result').textContent=row.equation||`${ex.columns[3]} → ${row.cells[3]}`;
    sel('.tx-why').innerHTML=richText(row.why,esc,tex,darkCode);
    sel('.tx-tokens').innerHTML=row.tokens?row.tokens.map(([txt,weight,active])=>`<span class="${active?'tx-token-active':''}"><b>${esc(txt)}</b><small>${esc(weight)}</small></span>`).join(''):'';
    sel('.tx-figure').innerHTML=traceFigure(q.id,ex,alt,i);
    if(updateVolume)updateVolume(!!alt,i);
    if(!quiet()){
      const duration=Math.min(410,period/6);
      buttons[i].querySelectorAll('.tx-node').forEach((el,k)=>{
        el.getAnimations().forEach(a=>a.cancel());
        el.animate([{transform:'translateY(0)'},{transform:'translateY(-3px)',boxShadow:'0 0 14px var(--beam)'},{transform:'translateY(0)'}],
          {duration,delay:k*duration*.68,easing:'ease-out'});
      });
      sel('.tx-inspect').animate([{opacity:.65},{opacity:1}],{duration:240});
    }
  }
  function draw(){
    const ex=variants[alt];
    host.querySelectorAll('[data-mode]').forEach((b,i)=>b.setAttribute('aria-pressed',alt===i));
    sel('.tx-intro').innerHTML=richText(ex.intro);
    if(sel('[data-q37]'))sel('[data-q37]').hidden=!!alt;
    sel('.tx-heads').innerHTML=ex.columns.map(c=>`<span>${esc(c)}</span>`).join('');
    buttons.forEach((b,i)=>{
      const {cells}=ex.rows[i];
      b.setAttribute('aria-label',ex.columns.map((c,k)=>`${c} ${cells[k]}`).join(', '));
      b.innerHTML=cells.map((v,k)=>{
        const diff=alt&&v!==first.rows[i].cells[k];
        return `<span class="tx-node ${diff?'tx-diff':''}" ${diff?`title="Previously ${esc(first.rows[i].cells[k])}"`:''}>${esc(v)}</span>`;
      }).join('');
    });
    sel('.tx-summary').hidden=!ex.summary;
    sel('.tx-summary').innerHTML=ex.summary?richText(ex.summary,esc,tex,darkCode):'';
    sel('.tx-hint').textContent=alt?'Dots mark values that changed. Select a row to inspect it.':'Select a row to follow its values, or switch settings to compare.';
    frame(index);
  }
  function start(){
    frame(index===buttons.length-1?0:index);
    host.style.setProperty('--duration',period+'ms');
    timer=setInterval(()=>{
      if(!host.isConnected||index===buttons.length-1)return stop();
      frame(index+1);
    },period);
    updatePlay();
  }
  function onHidden(){if(document.hidden)stop()}
  document.addEventListener('visibilitychange',onHidden);
  cleanups.push(()=>{stop();document.removeEventListener('visibilitychange',onHidden)});
  speed.onchange=()=>{period=Number(speed.value);if(timer){stop();start()}};
  play.onclick=()=>timer?stop():start();
  host.addEventListener('click',event=>{
    const b=event.target.closest('[data-row],[data-mode],[data-move],[data-seek],[data-practise]');
    if(!b||!host.contains(b))return;
    stop();
    const d=b.dataset;
    if('mode' in d){alt=Number(d.mode);draw()}
    else if('practise' in d){
      const target=app.querySelector('.round-walkthrough');
      target.setAttribute('tabindex','-1');target.focus({preventScroll:true});
      target.scrollIntoView({block:'start',behavior:quiet()?'instant':'smooth'});
    }else frame('move' in d ? index+Number(d.move) : Number(d.row??d.seek));
  });
  const jump=sel('[data-q37]');
  if(jump)jump.onclick=()=>go('design/grpo/2/0');
  draw();updatePlay();
  return stop;
}
