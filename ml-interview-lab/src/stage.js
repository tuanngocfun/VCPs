// Core-idea stage: two methods receive the same input and run on one clock.
// A scene is {title, idea, sides:[a,b], beats:[[label,caption]], draw(T,side,cam), read(T,side)}.
// T runs from 0 to beats.length. Every value on screen is a pure function of T,
// so stepping, replaying and testing always show the same picture.
const V=(()=>{
  const ink={text:'#f1f3ff',mute:'#a4adcf',dim:'#59628a',line:'#3a4263',cell:'#252c48',amber:'#ffcf81',purple:'#b9a7ff',blue:'#8fc6fd',mint:'#63dfc4',rose:'#ff8fa3',bg:'#181e33'};
  const n=v=>+Number(v).toFixed(2);
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const ease=t=>t*t*(3-2*t);
  const seg=(T,a,b)=>ease(clamp((T-a)/(b-a)));
  const lerp=(a,b,t)=>a+(b-a)*t;
  // ~x~ writes a subscript.
  const label=s=>esc(s).replace(/~([^~]+)~/g,'<tspan dy="4" font-size="74%">$1</tspan><tspan dy="-4">\u200b</tspan>');
  const t=(x,y,s,o={})=>`<text x="${n(x)}" y="${n(y)}" fill="${o.c||ink.text}" font-size="${o.z||15}" font-weight="${o.w||550}" text-anchor="${o.a||'start'}"${o.o!==undefined?` opacity="${n(o.o)}"`:''}${o.m?' class="cs-mono"':''}>${label(s)}</text>`;
  const r=(x,y,w,h,fill,o={})=>`<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0,w))}" height="${n(Math.max(0,h))}" rx="${o.r??4}" fill="${fill||'none'}"${o.s?` stroke="${o.s}" stroke-width="${o.sw||1.5}"`:''}${o.d?` stroke-dasharray="${o.d}"`:''}${o.o!==undefined?` opacity="${n(o.o)}"`:''}/>`;
  const c=(x,y,q,fill,o={})=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(Math.max(0,q))}" fill="${fill||'none'}"${o.s?` stroke="${o.s}" stroke-width="${o.sw||1.5}"`:''}${o.o!==undefined?` opacity="${n(o.o)}"`:''}/>`;
  const l=(x1,y1,x2,y2,s,o={})=>`<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" fill="none" stroke="${s||ink.line}" stroke-width="${o.w||1.5}" stroke-linecap="round"${o.d?` stroke-dasharray="${o.d}"`:''}${o.o!==undefined?` opacity="${n(o.o)}"`:''}/>`;
  const p=(points,s,o={})=>points.length?`<path d="M${points.map(q=>n(q[0])+' '+n(q[1])).join('L')}${o.close?'Z':''}" fill="${o.f||'none'}" stroke="${s||'none'}" stroke-width="${o.w||2}" stroke-linejoin="round" stroke-linecap="round"${o.d?` stroke-dasharray="${o.d}"`:''}${o.o!==undefined?` opacity="${n(o.o)}"`:''}/>`:'';
  const g=(body,o=1,dx=0,dy=0)=>o<=.01?'':`<g opacity="${n(o)}"${dx||dy?` transform="translate(${n(dx)} ${n(dy)})"`:''}>${body}</g>`;
  // The arrow grows from its tail, so direction is visible while it moves.
  const arrow=(x1,y1,x2,y2,s,o={})=>{
    const k=o.k??1;if(k<=.02)return '';
    const ex=lerp(x1,x2,k),ey=lerp(y1,y2,k),a=Math.atan2(y2-y1,x2-x1),h=Math.min(o.h||8,Math.hypot(ex-x1,ey-y1)*.7);
    return l(x1,y1,ex,ey,s,{w:o.w||2,d:o.d,o:o.o})+p([[ex,ey],[ex-h*Math.cos(a-.45),ey-h*Math.sin(a-.45)],[ex-h*Math.cos(a+.45),ey-h*Math.sin(a+.45)]],s,{f:s,close:1,w:1,o:o.o});
  };
  const box=(x,y,w,h,s,o={})=>r(x,y,w,h,o.f||ink.cell,{s:o.s||ink.line,r:o.r??7,o:o.o,sw:o.sw})+t(x+w/2,y+h/2+(o.z||14)*.36,s,{a:'middle',c:o.c,z:o.z||14,o:o.o,m:o.m,w:o.w});
  // Orthographic camera with +y up. Returns [x, y, depth].
  const camera=(yaw,pitch,scale,cx,cy)=>([x,y,z])=>{
    const X=x*Math.cos(yaw)-z*Math.sin(yaw),Z=x*Math.sin(yaw)+z*Math.cos(yaw);
    return [cx+X*scale,cy-(y*Math.cos(pitch)-Z*Math.sin(pitch))*scale,y*Math.sin(pitch)+Z*Math.cos(pitch)];
  };
  const random=seed=>()=>{seed=(seed+0x6D2B79F5)|0;let q=Math.imul(seed^seed>>>15,1|seed);q=q+Math.imul(q^q>>>7,61|q)^q;return((q^q>>>14)>>>0)/4294967296};
  const normal=u=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
  const once=fn=>{let v;return ()=>v??=fn()};
  const range=k=>Array.from({length:k},(_,i)=>i);
  return {ink,n,clamp,ease,seg,lerp,t,r,c,l,p,g,arrow,box,camera,random,normal,once,range};
})();
const scenes={};

function mountStage(q,host){
  const scene=scenes[q.id];
  if(!scene){host.hidden=true;return ()=>{}}
  const count=scene.beats.length,MOVE=scene.pace||2300,HOLD=1700,W=440,H=scene.h||310;
  let T=quiet()?1:0,raf=0,until=0,last=0,hold=0,yaw=0,pitch=0,drag=null,touched=false;
  host.className='stage-core panel';
  host.innerHTML=`
    <div class="cs-head"><div><div class="eyebrow">${q.category==='Behavioral'?'The turning point':'The core idea'}</div><h2>${esc(scene.title)}</h2></div>
      <button class="btn small cs-full" type="button" aria-pressed="false">${icon('grid',16)} <span>Enlarge</span></button></div>
    <p class="cs-idea">${richText(scene.idea)}</p>
    <div class="cs-screen">
      <div class="cs-bar">
        <button class="cs-play" type="button"></button>
        <ol class="cs-beats">${scene.beats.map(([name],i)=>`<li><button type="button" data-beat="${i}"><i></i><span>${i+1}</span><b>${esc(name)}</b></button></li>`).join('')}</ol>
      </div>
      <div class="cs-panels">${scene.sides.map((name,i)=>`
        <figure class="cs-panel cs-side${i}${scene.neutral?" cs-neutral":""}">
          <figcaption>${esc(name)}</figcaption>
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(name)}" data-side="${i}"${scene.spin?' class="cs-spin"':''}></svg>
          <div class="cs-read"></div>
        </figure>`).join('')}</div>
      <div class="cs-caption" aria-live="polite"><span></span><p></p></div>
    </div>`;
  const sel=s=>host.querySelector(s);
  const svgs=[...host.querySelectorAll('svg[data-side]')],reads=[...host.querySelectorAll('.cs-read')],beats=[...host.querySelectorAll('[data-beat]')];
  const play=sel('.cs-play');
  let shown=-1;
  function draw(){
    const k=Math.min(count-1,Math.max(0,Math.ceil(T-.001)-1));
    svgs.forEach((svg,i)=>{
      svg.innerHTML=scene.draw(T,i,{yaw,pitch});
      const [value,tone]=scene.read(T,i);
      const html=`<strong class="is-${tone||'plain'}">${richText(value)}</strong>`;
      if(reads[i].dataset.v!==html){reads[i].dataset.v=html;reads[i].innerHTML=html}
    });
    beats.forEach((b,i)=>b.style.setProperty('--fill',V.clamp(T-i)));
    if(k!==shown){
      shown=k;
      beats.forEach((b,i)=>b.setAttribute('aria-current',i===k?'step':'false'));
      sel('.cs-caption>span').textContent=`${k+1} / ${count}`;
      sel('.cs-caption p').innerHTML=richText(scene.beats[k][1]);
    }
  }
  function buttonState(){
    play.innerHTML=raf?`${icon('pause',15)} Pause`:T>=count?`${icon('refresh',15)} Replay`:`${icon('play',15)} Play`;
    play.setAttribute('aria-label',raf?'Pause animation':T>=count?'Replay animation':'Play animation');
  }
  function stop(){cancelAnimationFrame(raf);raf=0;buttonState()}
  function tick(now){
    if(!host.isConnected)return stop();
    // The first frame timestamp can predate the click that started this beat.
    const dt=V.clamp(now-last,0,50);last=now;
    if(hold>0)hold-=dt;
    else{
      const next=Math.min(until,Math.floor(T)+1);
      T=Math.min(next,T+dt/MOVE);
      if(next-T<1e-6) T=next;
      draw();
      if(T>=next){T=next;if(T>=until)return stop();hold=HOLD}
    }
    raf=requestAnimationFrame(tick);
  }
  function run(from,to){
    stop();until=to;hold=0;T=from;
    if(quiet()){T=to;draw();buttonState();return}
    draw();last=performance.now();raf=requestAnimationFrame(tick);buttonState();
  }
  play.onclick=()=>{touched=true;raf?stop():run(T>=count?0:T,count)};
  beats.forEach((b,i)=>b.onclick=()=>{touched=true;run(i,i+1)});
  if(scene.spin)svgs.forEach(svg=>{
    svg.onpointerdown=e=>{touched=true;svg.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch]};
    svg.onpointermove=e=>{if(drag){yaw=drag[2]+(e.clientX-drag[0])*.01;pitch=V.clamp(drag[3]+(e.clientY-drag[1])*.006,-.5,.6);draw()}};
    svg.onlostpointercapture=()=>{drag=null};
    svg.tabIndex=0;
    svg.onkeydown=e=>{const m={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,-.08],ArrowDown:[0,.08]}[e.key];if(m){e.preventDefault();yaw+=m[0];pitch=V.clamp(pitch+m[1],-.5,.6);draw()}};
  });
  // Enlarging uses a fixed layer, which works from file:// and on phones.
  const full=sel('.cs-full');
  function enlarge(on){
    host.classList.toggle('cs-large',on);document.documentElement.classList.toggle('cs-lock',on);
    full.setAttribute('aria-pressed',on);full.querySelector('span').textContent=on?'Close':'Enlarge';
  }
  full.onclick=()=>enlarge(!host.classList.contains('cs-large'));
  const onKey=e=>{if(e.key==='Escape'&&host.classList.contains('cs-large')){enlarge(false);full.focus()}};
  document.addEventListener('keydown',onKey);
  // Play once when the stage scrolls into view, then rest on the result.
  const seen=new IntersectionObserver(([e])=>{
    if(e.isIntersecting&&!touched&&!raf&&T<count&&!quiet()){touched=true;run(0,count)}
    else if(!e.isIntersecting&&raf)stop();
  },{threshold:.35});
  seen.observe(sel('.cs-panels'));
  const onHidden=()=>{if(document.hidden)stop()};
  document.addEventListener('visibilitychange',onHidden);
  cleanups.push(()=>{stop();seen.disconnect();enlarge(false);document.removeEventListener('visibilitychange',onHidden);document.removeEventListener('keydown',onKey)});
  host.seek=v=>{touched=true;stop();T=v;draw();buttonState()};
  draw();buttonState();
  return ()=>{stop();enlarge(false)};
}
