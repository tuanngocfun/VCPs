
// C2–C4 retain the original C4 scope and relationships. Each operation is
// an example inside a node. Only explicit edges carry packets across nodes.
function mountParts(host,study,initial,path,openFlow){
  const scopes=study.levels;
  const startNodes={music:3,grpo:1,eta:2,rag:1,'llm-serving':1,'agent-eval':3,compress:2,'self-improve':3};
  const valid=(v,n,alt=0)=>Number.isInteger(+v)&&+v>=0&&+v<n?+v:alt;
  let d=initial,i=valid(path[0],5,d===2?startNodes[study.id]:0),k=valid(path[1],3);
  let failed=path[2]==='fault',running=0,explain=false;
  const $=s=>host.querySelector(s), all=s=>[...host.querySelectorAll(s)];
  const item=()=>scopes[d].nodes[i];
  const edge=()=>[d,Math.max(0,scopes[d].edges.findIndex(([a,b])=>a===i||b===i))];
  const label=x=>String(x+1).padStart(2,'0');
  const scopedName=(depth,node)=>esc(scopes[depth].nodes[node].name);
  const remember=()=>history.replaceState(null,'',`#design/${study.id}/${d}/${edge()[1]}/parts/${i}/${k}${failed?'/fault':''}`);
  const paths=scopes.slice(1).flatMap((v,n)=>v.nodes.map((node,m)=>({depth:n+1,node:m,...node})));
  host.innerHTML=`<div class="pm-head">
      <nav class="pm-scopes" aria-label="Explore inside a system, container or component">${scopes.slice(1).map((v,j)=>`<button data-scope="${j+1}"><span>C${j+2} · ${['Containers','Components','Code'][j]}</span><b>${esc(v.scope)}</b></button>${j<2?icon('chevron',15):''}`).join('')}</nav>
      <div class="pm-find">${icon('search',17)}<input type="search" placeholder="Find an operation or ID" aria-label="Search parts, operations, IDs and failures"><div class="pm-results" hidden></div></div>
    </div>
    <div class="pm-surface">
      <div class="pm-groups"></div>
      <div class="pm-edges"></div>
    </div>
    <div class="pm-inside">
      <div class="pm-top"><h3></h3><div>
        <button data-pm-back aria-label="Previous operation">${icon('back',15)}</button>
        <button data-pm-play></button>
        <button data-pm-next aria-label="Next operation">${icon('arrow',15)}</button></div>
      </div>
      <div class="pm-pipeline"></div>
      <div class="pm-response" role="status"></div>
    </div>
    <div class="pm-foot"></div>
    <div class="pm-links"></div>`;
  const search=$('input'),results=$('.pm-results');
  function searchParts(){
    const q=search.value.toLowerCase().trim();
    const hits=[];
    if(q)for(const {depth,node,name,parts} of paths){
      const matches=t=>t.toLowerCase().includes(q);
      const hit=parts.steps.findIndex(s=>s.some(matches));
      const fault=parts.fault.slice(1).some(matches)&&hit<0;
      if(hit<0&&!fault&&!matches(name)&&!matches(parts.input))continue;
      const j=fault?parts.fault[0]:Math.max(0,hit);
      hits.push(`<button data-find="${depth},${node},${j},${+fault}"><b>C${depth+1} · ${esc(name)}</b><span>${esc(fault?parts.fault[1]:parts.steps[j][0])}</span></button>`);
    }
    results.innerHTML=hits.join('')||'<p>No matches in this case.</p>';
    results.hidden=!q;
  }
  search.onfocus=search.oninput=searchParts;
  host.addEventListener('focusout',e=>{if(!$('.pm-find').contains(e.relatedTarget))results.hidden=true});
  host.addEventListener('keydown',e=>{
    if(e.key==='Escape'){search.value='';results.hidden=true}
    if(e.target===search && e.key==='Enter' && !results.hidden)results.querySelector('button')?.click();
  });
  function pause(){
    clearInterval(running);running=0;
    $('[data-pm-play]').innerHTML=icon('play',15)+'Play steps';
  }
  function overview(){
    const view=scopes[d];
    all('[data-scope]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.scope===d)));
    $('.pm-groups').innerHTML=view.nodes.map(({name,parts},m)=>`
      <section class="pm-unit" style="--lane:var(--p${m})">
        <button data-pick="${m}" class="pm-name"><span>${label(m)}</span>${esc(name)}</button>
        <div>${parts.steps.map(([op],n)=>`<button data-pick="${m}" data-op="${n}"><i></i>${esc(op)}</button>`).join('')}</div>
      </section>`).join('');
    // Adjacent edges cross the gap. Long routes use separate tracks below
    // the nodes, including return and fan-in relationships.
    let track=0;
    const routes=view.edges.map(([a,b,action],j)=>{
      const desc=`${view.nodes[a].name} → ${view.nodes[b].name} · ${action}`;
      const forward=b>a;
      const direct=Math.abs(a-b)===1 && !view.edges.slice(0,j).some(e=>e[0]===b&&e[1]===a);
      const x=10+20*Math.min(a,b),w=20*Math.abs(b-a);
      return `<button data-packet="${j}" data-route="${a},${b}" class="${direct?'pm-direct':'pm-elbow'} ${forward?'pm-right':'pm-left'}" style="left:${direct?x+10:x}%;${direct?'':`width:${w}%;height:${24+22*track++}px`}" title="${esc(desc)}" aria-label="${esc(desc)}"><i></i></button>`;
    });
    $('.pm-edges').style.height=track?28+22*track+'px':'0';
    $('.pm-edges').innerHTML=routes.join('');
  }
  function update(){
    const node=item(), data=node.parts,[at,problem,actual,response]=data.fault;
    const view=scopes[d],step=data.steps[k];
    all('.pm-unit').forEach((el,m)=>el.classList.toggle('pm-active',m===i));
    all('[data-pick]').forEach(b=>{
      const active=+b.dataset.pick===i && (b.dataset.op===undefined || +b.dataset.op===k);
      b.setAttribute('aria-pressed',String(active));
      b.classList.toggle('pm-error',active&&failed);
    });
    all('[data-route]').forEach(b=>b.classList.toggle('pm-related',b.dataset.route.split(',').includes(String(i))));
    $('.pm-top h3').innerHTML=`<span>${label(i)}</span> ${esc(node.name)} <small>· ${k+1} / 3</small>`;
    $('[data-pm-back]').disabled=k===0||failed;
    $('[data-pm-next]').disabled=k===2||failed;
    const values=[['Input',data.input],...data.steps];
    $('.pm-pipeline').innerHTML=values.map(([title,val],j)=>{
      const active=j===k+1,skipped=failed && j>k+1;
      const body=`<span>${j?label(j-1)+' · ':''}${esc(title)}</span><code>${esc(skipped?'Skipped':active&&failed?actual:val)}</code>`;
      return j===0?`<div>${body}</div>`:`<button data-inspect="${j-1}" ${failed?'disabled':''} aria-pressed="${active}" class="${skipped?'pm-skipped':''} ${active&&failed?'pm-error':''}">${body}</button>`;
    }).join('');
    $('.pm-response').innerHTML=failed
      ? `<div><b>${esc(problem)}</b> ${explain?richText(response):'What should the system do now? What would you check?'} <button data-diagnose>${explain?'Hide response':'Reveal response'}</button></div>`
      : `<div><b>${esc(step[0])}</b> ${richText(step[2])}</div>`;
    const child=d<3&&node.name===scopes[d+1].scope;
    $('.pm-foot').innerHTML=`<button data-fault aria-pressed="${failed}">${icon(failed?'refresh':'target',17)} ${failed?'Restore normal path':'Try failure · '+esc(problem)}</button>
      ${child?`<button data-scope="${d+1}">Inside ${esc(node.name)} ${icon('arrow',15)}</button>`:''}
      ${d===2&&study.id==='grpo'?`<button data-cips>Explore prefix credit ${icon('arrow',15)}</button>`:''}`;
    $('.pm-links').innerHTML=`<div><strong>Connected messages</strong><small>Open in C4 flow</small></div>`+view.edges.map(([a,b,title],j)=>
      a!==i&&b!==i?'':`<button data-packet="${j}"><span>${scopedName(d,a)} ${icon('arrow',14)} ${scopedName(d,b)}</span><code>${esc(view.examples[j])}</code></button>`
    ).join('');
    if(!quiet())$('.pm-pipeline [aria-pressed=true]').animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:260});
  }
  function choose(depth,node,op=0,fault=false){
    pause();
    const redraw=depth!==d;
    d=depth;i=node;k=op;failed=fault;explain=false;
    if(redraw)overview();
    update();remember();
  }
  function play(){
    if(running)return pause();
    choose(d,i,0);
    $('[data-pm-play]').innerHTML=icon('pause',15)+'Pause';
    running=setInterval(()=>{
      if(!host.isConnected||host.hidden||document.hidden)return pause();
      k++;
      if(k>=2)pause();
      update();remember();
    },2600);
  }
  function showTrace(){
    const el=$('.pm-inside'),box=el.getBoundingClientRect();
    if(box.top<65||box.bottom>innerHeight)el.scrollIntoView({block:'nearest'});
  }
  host.addEventListener('click',event=>{
    const b=event.target.closest('button');
    if(!b||b.disabled)return;
    event.stopPropagation();
    const obj=b.dataset;
    if('pmPlay' in obj)return play();
    pause();
    if('cips' in obj)return go('round/cips');
    if('packet' in obj)return openFlow(d,+obj.packet);
    if('find' in obj){
      const [depth,node,operation,issue]=obj.find.split(',').map(Number);
      search.value='';results.hidden=true;
      choose(depth,node,operation,!!issue);
      $('.pm-active [data-op][aria-pressed=true]').focus({preventScroll:true});
      showTrace();
    }else if('pick' in obj){
      choose(d,+obj.pick,+obj.op||0);
      showTrace();
    }else if('scope' in obj){
      const next=+obj.scope;
      const idx=next<d?scopes[next].nodes.findIndex(v=>v.name===scopes[next+1].scope):0;
      choose(next,Math.max(0,idx));
      $(`.pm-scopes [data-scope="${d}"]`).focus({preventScroll:true});
    }else if('inspect' in obj){
      choose(d,i,+obj.inspect);
      $(`[data-inspect="${k}"]`).focus({preventScroll:true});
    }else if('fault' in obj){
      choose(d,i,item().parts.fault[0],!failed);
      $('[data-fault]').focus({preventScroll:true});showTrace();
    }else if('diagnose' in obj){
      explain=!explain;update();
      $('[data-diagnose]').focus({preventScroll:true});
    }else if('pmBack' in obj||'pmNext' in obj)choose(d,i,k+('pmNext' in obj?1:-1));
  });
  if(failed)k=item().parts.fault[0];
  overview();update();pause();
  return {pause,choose,edge,remember};
}
