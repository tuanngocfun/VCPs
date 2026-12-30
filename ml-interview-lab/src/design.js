// C4 workshop. The route remembers the case, scope and highlighted relationship.
function design(id = 'music', level, step = '0', mode = level == null ? 'parts' : 'flow', ...partPath) {
  const study = systems.find(s => s.id === id) || systems[0];
  level ??= '2';
  const depth = Number.isInteger(+level) && study.levels[+level] ? +level : 0;
  const view = study.levels[depth];
  const {nodes, edges} = view;
  const labels = ['Context', 'Containers', 'Components', 'Code'];
  let index = Number.isInteger(+step) && edges[+step] ? +step : 0;
  let selected = -1;
  let timer = 0;
  const glyphs = {
    compress:'<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4M8 7l4 4 4-4m-8 5 4 3 4-3"/>',
    'self-improve':'<path d="M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6M9 12l2 2 4-4"/>',
    music: '<path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="17" rx="3" ry="2.6"/><ellipse cx="17" cy="15" rx="3" ry="2.6"/>',
    grpo: '<rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
    eta: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 20V12L3 7m9 5 9-5m-4.5 2.5-9-5"/>',
    rag: '<path d="M4 3h11l4 4v4M4 3v18h7M8 8h5m-5 4h2"/><circle cx="16" cy="16" r="4"/><path d="m19 19 3 3"/>',
    'llm-serving': '<rect x="3" y="3" width="18" height="6" rx="2"/><rect x="3" y="15" width="18" height="6" rx="2"/><path d="M7 6h.1M7 18h.1M15 6h2M15 18h2M9 9v6m6-6v6"/>',
    'agent-eval': '<path d="M12 3 4 6v6c0 5 3.4 8.2 8 9.5 4.6-1.3 8-4.5 8-9.5V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>',
    person:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a7 6 0 0 1 7-5h2a7 6 0 0 1 7 5v2"/>',
    server:'<rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 7h.1M7 17h.1"/>',
    source:'<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
    data:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>',
    reset:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/>'
  };
  const symbol = (key, size=19) => glyphs[key]
    ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[key]}</svg>`
    : icon(key, size);
  const nodeIcon = node => node.type === 'Person' ? 'person' : depth === 3 ? 'source'
    : /store|index|registry|catalog|bank|log$|stream/i.test(node.name) ? 'data'
    : depth === 2 ? 'eta' : node.type === 'External system' ? 'server' : 'layers';
  const zoomTarget = study.levels[depth+1]?.scope;
  const position = n => String(n + 1).padStart(2, '0');
  const inspect = (name, text) => `<details><summary>${name}${icon('chevron',16)}</summary><p>${richText(text)}</p></details>`;
  app.innerHTML = `<section class="c4">
    <div class="c4-heading">
      <div><span class="eyebrow">System design</span><h1>${esc(study.title)}</h1></div>
      <div class="pm-actions"><button class="btn" data-choose aria-expanded="false" aria-controls="design-cases">${icon('grid',16)} Switch case ${icon('down',15)}</button>
      <button class="btn primary" data-practice>Practice this case ${icon('arrow')}</button></div>
    </div>
    <nav class="c4-cases" id="design-cases" hidden aria-label="Choose a design case">
      ${systems.map(s=>`<button data-case="${s.id}" aria-pressed="${s===study}">${symbol(s.id,21)}<span>${esc(s.title)}</span></button>`).join('')}
    </nav>
    <div style="margin:12px 2px 18px">
      <p style="font-size:clamp(15px,2.5vw,16px);color:#373a56;max-width:1000px">${richText(study.brief)}</p>
      <div class="c4-brief" style="margin:0">
        <div><strong>Assumptions</strong>${study.constraints.map(c=>`<span>${esc(c)}</span>`).join('')}</div>
      </div>
    </div>
    <div class="dx-nav">
      <div role="group" aria-label="Design activity">
        <button data-view="parts">${icon('network',18)}Parts map</button>
        <button data-view="flow">${symbol('layers',17)}C4 flow</button>
        <button data-view="test"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 5h5m4 0h7M2 15h9m4 0h3"/><circle cx="9" cy="5" r="2"/><circle cx="13" cy="15" r="2"/></svg>Stress test</button>
      </div>
      <button class="dx-scenario" data-view="test">${esc(designExperiments[study.id].title)} ${icon('arrow',16)}</button>
    </div>
    <section class="pm panel" aria-label="Implementation and failure paths" hidden></section>
    <section class="dx-lab panel" hidden aria-label="Stress test"></section>
    <div class="c4-workshop panel">
      <nav class="c4-depths" aria-label="C4 diagram level">
        ${labels.map((l,i)=>`<button data-depth="${i}" aria-pressed="${depth===i}"><span>C${i+1}</span>${l}</button>`).join('')}
      </nav>
      <div class="c4-board">
        <section class="c4-scope" aria-label="Interactive architecture diagram">
          <div class="c4-caption"><div class="dx-focus"><h2>${esc(view.scope)}</h2>${depth<3?`<button data-depth="${depth+1}">Inside ${esc(zoomTarget)} ${icon('arrow',15)}</button>`:''}</div><p>${richText(view.summary)}</p></div>
          <div class="c4-scene">
            <svg class="c4-wires" aria-hidden="true"></svg>
            ${nodes.map((n,i)=>`<button class="c4-node" data-node="${i}" aria-label="Inspect ${esc(n.name)}, ${esc(n.type)}" aria-pressed="false">
              <span>${symbol(nodeIcon(n))}</span><strong>${esc(n.name)}</strong><small>${esc(n.type)}</small>
            </button>`).join('')}
            ${edges.map(([a,b,label],i)=>`<button class="c4-number" data-step="${i}" aria-label="Step ${i+1}. ${esc(nodes[a].name)} to ${esc(nodes[b].name)}. ${esc(label)}">${i+1}</button>`).join('')}
          </div>
          <div class="c4-transport">
            <button data-play class="c4-play"></button>
            <div class="c4-meter" aria-hidden="true">${edges.map(()=>'<i></i>').join('')}</div>
            <span class="c4-count"></span>
            <button data-previous aria-label="Previous step">${icon('back',17)}</button>
            <button data-next></button>
          </div>
        </section>
        <aside class="c4-aside" aria-label="Flow inspector">
          <div class="c4-inspect" aria-live="polite" aria-atomic="true"></div>
          <div class="c4-sequence">
            ${edges.map(([a,b,label],i)=>`<button data-step="${i}"><span>${i+1}</span>${esc(label)}</button>`).join('')}
          </div>
          <p class="c4-tip">Select a node to inspect it or a numbered link to trace the flow.</p>
        </aside>
      </div>
    </div>
    <div class="c4-drills">
      <section class="panel">
        <div class="eyebrow">C${depth+1} · Interview follow-up</div>
        <h3>${richText(view.quiz)}</h3>
        ${inspect('Compare your answer',view.answer)}
        ${depth<3 ? `<button class="btn small" data-depth="${depth+1}">Explore ${esc(zoomTarget)} ${icon('arrow',16)}</button>` : `<button class="btn small" data-practice>Try the practice round ${icon('arrow',16)}</button>`}
      </section>
      <section class="panel">
        <div class="eyebrow">Case discussion</div>
        ${inspect('What to ask before drawing',study.interview)}
        ${inspect('Model size, quality and cost',study.tradeoff)}
        <details><summary>Production incident ${icon('chevron',16)}</summary><h3>${richText(study.incident)}</h3>${inspect('Walk through the response',study.mitigation)}</details>
      </section>
    </div>
    <div class="c4-references"><h3>Further reading</h3>
      <p>These are original interview scenarios. Scale and latency figures are practice assumptions.</p>
      <div>${study.refs.map(r=>link(r.url,r.name)).join('')}</div>
    </div>
  </section>`;
  const root = app.querySelector('.c4');
  const $ = sel => root.querySelector(sel);
  const $$ = sel => [...root.querySelectorAll(sel)];
  const scene = $('.c4-scene');
  const cards = $$('.c4-node');
  const numbers = $$('.c4-number');

  // Five-node layouts keep edges clear of the cards. Transpose to two columns
  // on narrow screens, then clip each ray against the actual card boundaries.
  const layouts = {
    compress0: [[0,0],[.5,0],[1,0],[.5,1],[1,1]],
    compress2: [[0,0],[.5,0],[1,0],[1,1],[.5,1]],
    compress3: [[0,0],[.5,0],[1,0],[.25,1],[.75,1]],
    'self-improve0': [[0,0],[.5,0],[1,0],[.5,1],[0,1]],
    music0: [[0,0],[.5,0],[.5,1],[0,1],[1,.5]],
    music1: [[0,0],[.5,0],[1,.5],[.5,1],[0,1]],
    grpo0: [[0,0],[.5,0],[1,.5],[.5,1],[0,1]],
    grpo3: [[0,0],[.5,0],[1,0],[.25,1],[.75,1]],
    eta1: [[0,0],[0,1],[.5,1],[.5,0],[1,.5]],
    rag0: [[0,0],[.5,0],[1,0],[.5,1],[1,1]],
    rag1: [[0,1],[0,0],[.5,0],[1,0],[.5,1]],
    rag3: [[0,0],[0,1],[.5,0],[.5,1],[1,.5]],
    'llm-serving0': [[0,0],[.5,0],[1,.5],[0,1],[.5,1]],
    'llm-serving1': [[0,0],[.5,0],[1,.5],[.5,1],[0,1]],
    'agent-eval0': [[0,0],[.5,0],[1,.5],[.5,1],[0,1]],
    'agent-eval1': [[0,0],[0,1],[.5,0],[1,.5],[.5,1]],
    'agent-eval3': [[0,0],[.5,0],[0,1],[.5,1],[1,.5]]
  };
  const layout = layouts[study.id+depth] || [[0,0],[.5,0],[1,0],[.75,1],[.25,1]];
  function draw() {
    const width = scene.clientWidth;
    if (!width) return;
    const narrow = width < 595;
    scene.classList.toggle('c4-narrow', narrow);
    const height = scene.clientHeight;
    const padding = narrow ? 8 : 22;
    const boxWidth = Math.floor(Math.min(narrow ? 185 : 196, (width - padding*2 - (narrow ? 51 : 122)) / (narrow ? 2 : 3)));
    const boxHeight = cards[0].offsetHeight;
    const points = layout.map((p,i) => {
      const [u,v] = narrow ? [p[1],p[0]] : p;
      const x = padding + boxWidth/2 + u*(width - 2*padding - boxWidth);
      const y = 24 + boxHeight/2 + v*(height - 48 - boxHeight);
      cards[i].style.cssText = `width:${boxWidth}px;left:${x}px;top:${y}px`;
      return {x,y};
    });
    const svg = $('.c4-wires');
    const wires = edges.map(([a,b],i) => {
      const from = points[a], to = points[b];
      const dx = to.x-from.x, dy = to.y-from.y;
      const distance = Math.hypot(dx,dy);
      const f = Math.min(boxWidth/Math.abs(dx), boxHeight/Math.abs(dy)) / 2;
      const start = f + 1/distance, end = 1 - f - 3/distance;
      // Separate the request and return lanes when both directions are present.
      const offset=edges.some(([u,v])=>u===b && v===a)?21/distance:0;
      const ox=-dy*offset,oy=dx*offset;
      numbers[i].style.cssText = `left:${(from.x+to.x)/2+ox}px;top:${(from.y+to.y)/2+oy}px`;
      const path = `M ${from.x+start*dx+ox} ${from.y+start*dy+oy} L ${from.x+end*dx+ox} ${from.y+end*dy+oy}`;
      return `<g data-wire="${i}"><path d="${path}"/><path class="c4-signal" d="${path}" pathLength="100"/></g>`;
    });
    const markers = ['#a7abc9','#6745ed','#168878'].map((c,i)=>`<marker id="c4-end-${i}" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="10" refX="8.5" refY="5" orient="auto"><path fill="${c}" d="M0 0L9 5L0 10L2 5Z"/></marker>`).join('');
    svg.innerHTML = `<defs>${markers}</defs>${wires.join('')}`;
    colorFlow();
  }
  function colorFlow() {
    const [a,b] = edges[index];
    cards.forEach((card,i)=>{
      card.classList.toggle('c4-origin', selected<0 && i===a);
      card.classList.toggle('c4-dest', selected<0 && i===b);
      card.setAttribute('aria-pressed',String(selected===i));
    });
    $$('[data-wire]').forEach((line,i)=>{
      const touching = edges[i].slice(0,2).includes(selected);
      const active = selected<0 ? index===i : touching;
      const color = active ? selected<0 ? 1 : 2 : 0;
      line.setAttribute('class', 'c4-lane-'+color);
      line.firstElementChild.setAttribute('marker-end',`url(#c4-end-${color})`);
    });
    $$('[data-step]').forEach(btn=>{
      const i = +btn.dataset.step;
      btn.setAttribute('aria-pressed',String(selected<0 && i===index));
      btn.classList.toggle('c4-touching', edges[i].slice(0,2).includes(selected));
    });
  }
  function renderInspect() {
    colorFlow();
    if (selected<0) {
      const [a,b,action,detail] = edges[index];
      $('.c4-inspect').innerHTML = `
        <div class="eyebrow">Step ${position(index)} / ${edges.length}</div>
        <h3>${esc(action)}</h3>
        <div class="c4-route"><strong>${esc(nodes[a].name)}</strong>${icon('arrow',15)}<strong>${esc(nodes[b].name)}</strong></div>
        <div class="c4-packet">Example payload<code>${esc(view.examples[index])}</code></div>
        <p>${richText(detail)}</p>
        ${depth ? `<button class="btn small" data-inside="${b}">Inside ${esc(nodes[b].name)} ${icon('arrow',15)}</button>` : ''}`;
    } else {
      const node = nodes[selected];
      $('.c4-inspect').innerHTML = `
        <div class="eyebrow">${esc(node.type)}</div><h3>${esc(node.name)}</h3>
        <p>${richText(node.detail)}</p>
        ${depth ? `<button class="btn small primary" data-inside="${selected}">Trace 3 operations ${icon('arrow',15)}</button>` : ''}
        ${node.name===zoomTarget ? `<button class="btn small primary" data-depth="${depth+1}">Zoom into C${depth+2} ${icon('arrow',15)}</button>` : ''}
        <button class="btn small" data-return>Back to flow</button>`;
    }
    $('.c4-count').textContent = `${index+1} / ${edges.length}`;
    $$('.c4-meter i').forEach((track,i)=>track.classList.toggle('c4-filled',i<=index));
    $('[data-previous]').disabled = index === 0;
    const last = index === edges.length-1;
    $('[data-next]').innerHTML = last ? symbol('reset',17) : icon('arrow',17);
    $('[data-next]').setAttribute('aria-label',last?'Restart flow':'Next step');
    updatePlayback();
  }
  function updatePlayback() {
    const play = $('[data-play]');
    play.innerHTML = timer ? icon('pause',16)+'Pause' : icon('play',16)+'Play flow';
    play.setAttribute('aria-pressed',String(Boolean(timer)));
    scene.classList.toggle('c4-playing',Boolean(timer));
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
  }
  function remember(d,i) {
    const hash = '#design/'+study.id+'/'+d+'/'+i;
    if (location.hash !== hash) history.replaceState(null,'',hash);
  }
  function show(i) {
    index = (i+edges.length) % edges.length;
    selected = -1;
    remember(depth,index);
    if (index===edges.length-1) stop();
    renderInspect();
  }
  function playback() {
    if (timer) { stop(); updatePlayback(); return; }
    show(index===edges.length-1 ? 0 : index);
    timer = setInterval(()=>{
      if (!root.isConnected) return stop();
      if (!document.hidden) show(index+1);
    },5200);
    updatePlayback();
  }
  const lab=$('.dx-lab');
  const parts=$('.pm');
  let map;
  function openFlow(level,edge) {
    remember(level,edge);
    design(study.id,level,edge,'flow');
    const link=app.querySelector('.c4-sequence [aria-pressed=true]');
    link.focus({preventScroll:true});
    app.querySelector('.c4-workshop').scrollIntoView({block:'nearest'});
  }
  function switchMode(next,updateHash,focusNode){
    if (mode==='parts' && next==='flow' && map) return openFlow(...map.edge());
    mode=['parts','test'].includes(next)?next:'flow';
    const exploring=mode==='parts';
    parts.hidden=!exploring;
    map?.pause();
    if(exploring && !map) map=mountParts(parts,study,depth||2,partPath,openFlow);
    if(exploring && focusNode!=null) map.choose(depth,focusNode);
    if(exploring && updateHash) map.remember();
    const testing=mode==='test';
    if(testing && !lab.childElementCount)mountExperiment(lab,study);
    $('.c4-workshop').hidden=testing||exploring;
    $('.dx-scenario').hidden=testing||exploring;
    $('.c4-drills').hidden=testing||exploring;
    lab.hidden=!testing;
    $$('.dx-nav div button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===mode)));
    if(updateHash){
      if(!exploring) history.replaceState(null,'',`#design/${study.id}/${depth}/${index}${testing?'/test':''}`);
      $('.dx-nav [aria-pressed=true]').focus({preventScroll:true});
    }
    if(mode==='flow')draw();
    updatePlayback();
  }
  root.addEventListener('click', evt=>{
    const b = evt.target.closest('button');
    if (!b || b.disabled) return;
    const d = b.dataset;
    if ('play' in d) return playback();
    stop();
    if ('choose' in d) {
      const cases=$('.c4-cases');
      cases.hidden=!cases.hidden;
      b.setAttribute('aria-expanded',String(!cases.hidden));
      return updatePlayback();
    }
    if ('inside' in d) {
      switchMode('parts',true,+d.inside);
      parts.scrollIntoView({block:'nearest'});
      return;
    }
    if ('view' in d) return switchMode(d.view,true);
    if ('inspectPlan' in d) {
      return openFlow(...designExperiments[study.id].owner);
    }
    if ('practice' in d) return go('round/'+study.id);
    if ('case' in d) return go('design/'+d.case+(mode==='parts'?'':'/0/0'+(mode==='test'?'/test':'')));
    if ('depth' in d) {
      remember(+d.depth,0);
      design(study.id,d.depth,'0');
      const target = app.querySelector('.c4-depths [aria-pressed="true"]');
      target.focus({preventScroll:true});
      if (target.getBoundingClientRect().top < 75) target.scrollIntoView({block:'start'});
      return;
    }
    if ('node' in d) {
      selected = selected===+d.node ? -1 : +d.node;
      renderInspect();
      if (selected>=0 && $('.c4-inspect').getBoundingClientRect().bottom > window.innerHeight) {
        $('.c4-inspect').scrollIntoView({block:'nearest'});
      }
      return;
    }
    if ('step' in d) show(+d.step);
    else if ('previous' in d) show(index-1);
    else if ('next' in d) show(index+1);
    else if ('return' in d) { const n=selected; show(index); cards[n].focus(); }
  });
  const resize = new ResizeObserver(draw);
  resize.observe(scene);
  const cleanup = new MutationObserver(()=>{
    if (root.isConnected) return;
    stop();
    map?.pause();
    resize.disconnect();
    cleanup.disconnect();
  });
  cleanup.observe(app,{childList:true});
  switchMode(mode,false);
  renderInspect();
}
