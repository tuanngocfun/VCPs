
// An illustrative trace, not a model evaluation. Each pair is already a
// bank log-mean-exp. Intermediate s0 and s4 are illustrative interpolations.
const prefixExample=[
  ['Prompt','3x + 5 = 20',-10.8,-10.8,'The starting scores match. The reference answer is 5. Failed peers proposed 6.66 and 15.'],
  ['Understand','Solve for x',-10.5,-10.5,'Restating the task makes both answer banks a little more likely. Their difference stays at zero.'],
  ['Plan format','Box the result',-7.5,-7.5,'The format cue boosts both banks by 3. The correct score alone would suggest progress. The gap stays flat.'],
  ['Error','20 ÷ 3 → 6.66…',-8.2,-5.1,'The draft divides too early. The wrong bank overtakes the correct bank. The next segment can still fix the mistake.'],
  ['Backtrack','Subtract 5 first',-8.4,-10.4,'The correct score barely moves, but the wrong answers lose support. This change flips the sign of the gap.'],
  ['Verify','3x = 20 − 5 = 15',-7.1,-10.7,'The isolated product is 15. One more division is needed before that number is an answer for x.'],
  ['Solve','x = 15 ÷ 3 = 5',-5.6,-11.5,'Substituting 5 gives 20. The last point describes the completed answer. No tokens remain to receive a new advantage.']
].map(([name,text,yes,no,why])=>({name,text,yes,no,why,gap:+(yes-no).toFixed(1)}));
const signedCredit=(v,places=1)=>(v>0?'+':'')+v.toFixed(places).replace('-','−');

// The two depths represent the scoring banks. Heights use a common score axis
// on the left, where the surface between the banks is the gap. The right panel
// draws that gap from zero and hands its weight to the segment that follows.
{
  const {ink:C,clamp,seg,lerp,t,c,l,p,box,camera,range}=V;
  const mid=(x,y,s,color=C.text,z=15)=>t(x,y,s,{a:'middle',c:color,z,w:660});
  const rows=prefixExample;
  const axes=(T,cam)=>{
    const angle=.29+clamp(cam.yaw||0,-.94,.56)+.08*Math.sin(T*1.05);
    const tilt=.29+clamp(cam.pitch||0,-.16,.2);
    const project=camera(angle,tilt,1,220,cam.cy);
    return (i,y,z)=>project([(i-3)*52,y,z]).slice(0,2);
  };
  function bar(point,i,h,col){
    const v=(dx,y,z)=>point(i+dx,y,z);
    const a=v(-.31,0,27),b=v(.31,0,27),e=v(.31,0,-27),d=v(-.31,0,-27);
    const A=v(-.31,h,27),B=v(.31,h,27),E=v(.31,h,-27),D=v(-.31,h,-27);
    const face=(points,o)=>p(points,col,{close:1,f:col,w:1,o});
    return (h<0?face([A,B,E,D],.48):'')+face([a,b,B,A],.82)+
      (a[0]<d[0]?face([b,e,E,B],.46):face([a,d,D,A],.46))+(h>0?face([A,B,E,D],.98):'');
  }
  scenes.cips={
    title:'Did the reasoning improve, or just the formatting?',
    idea:'Solve \\(3x+5=20\\). At each prefix a frozen scorer asks how likely the right answer is, and how likely the usual wrong ones are. Only the gap between them counts as progress. Drag to rotate.',
    sides:['Bank scores · height is log score','CIPS · gap sets the next weight (R = 1)'],
    neutral:true,spin:true,h:340,pace:1850,
    beats:rows.slice(1).map(q=>[q.name,q.why]),
    draw(T,side,cam){
      const S=18, F=side?0:-64;
      const g=axes(T,{...cam,cy:side?172:158});
      const n=Math.min(6,Math.ceil(T)),q=rows[n],D=62;
      let svg=side?mid(220,26,`Gap  ${signedCredit(q.yes)} − (${signedCredit(q.no)}) = ${signedCredit(q.gap)}`,q.gap<0?C.rose:q.gap?C.blue:C.mute,17):
        mid(114,26,'Correct   '+signedCredit(q.yes),C.mint,17)+mid(313,26,'Incorrect   '+signedCredit(q.no),C.rose,17);
      svg+=p([g(-.45,F,-D),g(6.45,F,-D),g(6.45,F,D),g(-.45,F,D)],C.dim,{f:'#242e4d',close:1,w:1});
      const lit=clamp((T-n+1-.55)/.45);
      if(side&&n<6)svg+=p([g(n+.55,0,-D),g(n+1.45,0,-D),g(n+1.45,0,D),g(n+.55,0,D)],C.amber,{f:C.amber,close:1,w:1.5,o:.34*lit});
      for(const i of range(7))svg+=l(...g(i,F,-D),...g(i,F,D),i===n?C.amber:C.line,{d:'3 3'});
      for(const z of [-D/2,0,D/2])svg+=l(...g(-.45,F,z),...g(6.45,F,z),z===0?C.dim:C.line);
      if(side){
        for(const i of range(n+1)){
          const h=rows[i].gap*S*(i?seg(T,i-1,i):1);
          svg+=h?bar(g,i,h,h<0?C.rose:C.blue):c(...g(i,0,0),5,C.mute);
        }
      }else{
        const Z={no:-44,yes:44},at=(key,i)=>{
          const a=rows[Math.max(i-1,0)][key],u=i?seg(T,i-1,i):1;
          return [i-1+u,S*(lerp(a,rows[i][key],u)+8)];
        };
        const top=(key,i)=>{const [x,y]=at(key,i);return g(x,y,Z[key])};
        // Spread the gap over depth. Flat means equal banks. A tilt shows who leads.
        for(let i=1;i<=n;i++){
          const lead=rows[i].gap;
          svg+=p([top('yes',i-1),top('yes',i),top('no',i),top('no',i-1)],'none',{f:lead<0?C.rose:lead?C.mint:C.mute,close:1,o:i===n?.34:.2});
        }
        for(const [key,col] of [['no',C.rose],['yes',C.mint]]){
          const coords=range(n+1).map(i=>top(key,i));
          coords.forEach((pt,i)=>svg+=l(...g(at(key,i)[0],F,Z[key]),...pt,col,{o:.45,d:'3 3'}));
          svg+=p(coords,col,{w:3.4})+coords.map((pt,i)=>c(...pt,i===n?6.5:4.2,col,{s:C.bg})).join('');
        }
      }
      for(const i of range(7)){
        const [x]=g(i,0,0);
        svg+=mid(x,277,'s'+i,i===n?C.amber:C.mute,13);
      }
      const next=n<6?`Tokens after s${n} get 1 − 0.1(${signedCredit(q.gap)}) = ${(1-.1*q.gap).toFixed(2)}`:'Finished. No later tokens to weight';
      return svg+box(16,290,408,39,side?next:`s${n} · ${q.text}`,{z:side?15.5:16,c:C.amber});
    },
    read(T,side){
      const q=rows[Math.ceil(T)];
      return side?[q.gap===0?'Both banks move together':q.gap<0?'Wrong bank leads':'Correct bank leads',q.gap===0?'plain':q.gap<0?'bad':'good']:['Green = correct   /   Pink = incorrect','plain'];
    }
  };
}

traces.cips=alt=>({
  title:'Which segment gets the advantage?',
  intro:'Keep the prefix fixed and compare hypothetical terminal rewards. Use an illustrative lagged scale \\(c=0.1\\). Each row scores the state before the segment on its right.',
  choices:['Accepted · R = 1','Rejected · R = 0'],
  columns:['Prefix','CIPS','Baseline','Next segment'],
  rows:[2,3,4,5].map(i=>{
    const q=prefixExample[i],reward=alt?0:1,a=reward-.1*q.gap;
    return {cells:['s'+i,signedCredit(q.gap),signedCredit(.1*q.gap,2),'s'+(i+1)+' · '+signedCredit(a,2)],
      code:`A = ${reward} - 0.1 * (${q.gap.toFixed(1)})`,
      why:`Every token in segment ${i+1} receives this advantage. `+(i===3?'A negative baseline can make the weight positive even for a rejected trajectory. That weight belongs to the recovery attempt.':'The scorer only sees the prefix and answers from the reference and peer banks.')};
  })
});


function cipsLab(host){
  const rows=prefixExample;
  const $=s=>host.querySelector(s),all=s=>[...host.querySelectorAll(s)];
  let active=3,reward=1,timer=0,shift=0;
  host.hidden=false;
  host.innerHTML=`<section class="panel cp-lab">
    <div class="cp-heading"><div><div class="eyebrow">Step credit lab</div><h2>From a prefix to the next token</h2></div>
      <button type="button" class="btn small primary" data-cplay></button></div>
    <p>Solve ${tex('3x+5=20')}. Select a prefix, then change the verifier result. Follow the score at that boundary into the <b>next</b> segment.</p>
    <div class="cp-scene">
      <svg class="cp-wires" aria-hidden="true"></svg>
      <div class="cp-steps" role="group" aria-label="Select the last observed step">
        ${rows.map(({name,text},j)=>`<button data-prefix="${j}"><b>s<sub>${j}</sub></b><span><strong>${esc(name)}</strong><small>${esc(text)}</small></span></button>`).join('')}
      </div>
      <div class="cp-scores" aria-live="polite"></div>
      <div class="cp-graphs">
        <div class="cp-key"><b>Correct</b><b>Incorrect</b><b>Gap</b></div>
        <svg viewBox="0 0 396 314" role="img" aria-label="Prefix bank scores and their difference"></svg>
        <label>Shared score shift <output></output>
          <input type="range" aria-label="Shared log score shift" min="-2" max="2" step=".25" value="0">
        </label>
        <small>Add the same amount to both banks at this step. Does the gap move?</small>
      </div>
    </div>
    <div class="cp-summary"><div></div>
      <div class="cp-reward" role="group" aria-label="Hypothetical terminal reward"><button data-reward="1">Pass · 1</button><button data-reward="0">Fail · 0</button></div>
    </div>
    <details><summary>How the two bank scores are calculated</summary>
      <p>Exclude the target rollout. Use the dataset answer 5 as the positive bank and two failed peer answers, 6.66 and 15, as the negative bank. If another peer is correct, add that answer too. Keep repeated entries.</p>
      <p>A frozen scorer divides each answer’s log probability by its token count. Within each bank, average in likelihood space before taking the log.</p>
      ${tex(String.raw`\operatorname{LME}(z)=\log\left(\frac{1}{n}\sum_j e^{z_j}\right)`,true)}
      <p>At ${tex('s_3')}, one possible pair of wrong-answer log scores is ${tex(String.raw`-5.1+\log(1.5)`)} and ${tex(String.raw`-5.1+\log(0.5)`)}. Their log-mean-exp is ${tex('-5.1')} because the two multipliers average to one. If there are no failed peers, use the group-mean fallback for this target.</p>
      <p>The chart uses illustrative aggregate scores, including estimated starting and backtrack points. The shared shift is a sensitivity check on a single boundary. The coefficient is fixed at 0.1 here. In training it comes from previous groups.</p>
      <p>${link('https://arxiv.org/html/2612.36549v1#S3','CIPS · equations 3–7')} · ${link('https://aweers.de/blog/2026/cips/','Author walkthrough')}</p>
    </details>
  </section>`;
  const fmt=(x,p=2)=>(x>0?'+':'')+Number(x.toFixed(p)).toString().replace('-','−');
  function graph(){
    const {p,t,c,l,r}=V;
    const x=i=>39+i*55;
    const colors=['#008673','#c34735','#4e46c5'];
    let s=r(x(active)-17,22,34,264,'#ebeaff',{r:7});
    for(const [field,h,domain,y0,ticks] of [['yes',111,12,27,[-14,-10,-6,-2]],['gap',85,12,192,[-6,0,6]]]){
      const y=v=>y0+h*(1-(v-ticks[0])/domain);
      s+=t(12,y0-11,field==='yes'?'Bank log scores':'CIPS · difference',{z:13,c:'#444b69',w:680});
      for(const v of ticks)s+=l(34,y(v),383,y(v),v===0?'#8078c2':'#d7deef',{d:'4 4'})+t(26,y(v)+4,String(v),{c:'#596080',a:'end',z:11});
      for(const f of (field==='yes'?['yes','no']:['gap'])){
        const col=colors[['yes','no','gap'].indexOf(f)];
        const pts=rows.map((q,i)=>[x(i),y(q[f]+(i===active&&f!=='gap'?shift:0))]);
        s+=p(pts,col,{o:.22,w:2,d:'3 3'})+p(pts.slice(0,active+1),col,{w:2.8,d:f==='no'?'6 3':''});
        pts.forEach(([xx,yy],i)=>{
          const dot=f==='no'?3:4.2;
          s+=c(xx,yy,i===active?dot+2:dot,col,{s:'#fff',sw:1,o:i<=active?1:.34});
        });
      }
    }
    $('svg[viewBox="0 0 396 314"]').innerHTML=s+rows.map((q,i)=>t(x(i),304,'s'+i,{z:13,w:700,c:i===active?'#4935b0':'#57607c',a:'middle'})).join('');
    $('.cp-graphs output').textContent=fmt(shift);
    if(!quiet() && timer && active>0){
      all('.cp-graphs path:not([stroke-dasharray="3 3"])').filter(el=>el.getAttribute('stroke-width')==='2.8').forEach(el=>{
        const length=el.getTotalLength();
        el.animate([{strokeDasharray:length+' '+length,strokeDashoffset:Math.min(length,72)},{strokeDasharray:length+' '+length,strokeDashoffset:0}],{duration:510});
      });
    }
  }
  // The selected prefix feeds both banks. Route the two independent inputs
  // into the subtraction so a stronger wrong answer remains visible.
  function connect(){
    const svg=$('.cp-wires'),base=svg.getBoundingClientRect();
    if(!base.width)return;
    const port=(sel,side,dy=.5)=>{
      const b=$(sel).getBoundingClientRect();
      return [b[side]-base.x,b.y-base.y+b.height*dy];
    };
    const point=port('.cp-steps [aria-pressed=true]','right');
    const left=['.cp-positive','.cp-negative'].map(sel=>port(sel,'left'));
    if(point[0]>=left[0][0]){svg.innerHTML='';return}
    svg.innerHTML=left.map(([x,y],n)=>{
      const [x1,y1]=port(n?'.cp-negative':'.cp-positive','right');
      const [x2,y2]=port('.cp-gap','right',n ? .65 : .3);
      const color=n?'#c34735':'#008673';
      return `<g fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round">
        <path d="M${point} C${point[0]+18} ${point[1]} ${x-19} ${y} ${x} ${y}"/>
        <path d="M${x1} ${y1} C${x1+(n?9:22)} ${y1} ${x2+(n?9:22)} ${y2} ${x2} ${y2}"/>
        <circle cx="${x}" cy="${y}" r="2.2" fill="${color}"/><circle cx="${x2}" cy="${y2}" r="2.2" fill="${color}"/></g>`;
    }).join('');
    if(!quiet())all('.cp-wires path').forEach((el,j)=>{
      const length=el.getTotalLength();
      el.animate([{strokeDasharray:length+' '+length,strokeDashoffset:length},{strokeDasharray:length+' '+length,strokeDashoffset:0}],{duration:325,delay:j%2*325,fill:'backwards'});
    });
  }
  function paint(){
    const q=rows[active],a=reward-.1*q.gap,done=active===6;
    all('[data-prefix]').forEach((btn,j)=>btn.setAttribute('aria-pressed',String(active===j)));
    all('[data-reward]').forEach(btn=>{btn.setAttribute('aria-pressed',String(+btn.dataset.reward===reward));btn.disabled=done});
    $('.cp-scores').innerHTML=`
      <div class="cp-positive"><span>Correct bank · 5</span><strong>${fmt(q.yes+shift)}</strong></div>
      <div class="cp-negative"><span>Incorrect bank · 6.66, 15</span><strong>${fmt(q.no+shift)}</strong></div>
      <div class="cp-gap"><span>Subtract the scores</span>${tex(`${(q.yes+shift).toFixed(2)}-(${(q.no+shift).toFixed(2)})`)}<strong>${tex(`\\Phi_${active}=${q.gap.toFixed(1)}`)}</strong></div>
      <div class="cp-apply"><span>${done?'Terminal boundary':`Weight on segment ${active+1}`}</span>
        ${done?'<strong>Stop</strong>':`${tex(`${reward}-0.1(${q.gap.toFixed(1)})`)}<strong>${tex(`A=${a.toFixed(2)}`)}</strong>`}</div>`;
    $('.cp-summary>div').innerHTML=`<strong>s<sub>${active}</sub> · ${esc(q.name)}</strong> ${esc(q.why)} ${!done&&reward===0&&q.gap<0?'Even with zero final reward, subtracting a negative baseline gives positive weight to the next segment.':''}`;
    graph();connect();
    if(!quiet())all('.cp-scores>div').forEach((el,j)=>el.animate([{opacity:.5,transform:'translateY(-3px)'},{opacity:1,transform:'none'}],{duration:240,delay:70*j}));
  }
  function playLabel(){
    $('[data-cplay]').innerHTML=timer?icon('pause',16)+' Pause':icon('play',16)+' Play trace';
  }
  function stop(){clearInterval(timer);timer=0;playLabel()}
  function choose(idx){
    active=idx;shift=0;$('.cp-graphs input').value='0';paint();
  }
  all('[data-prefix]').forEach(btn=>btn.onclick=()=>{stop();choose(+btn.dataset.prefix)});
  all('[data-reward]').forEach(btn=>btn.onclick=()=>{stop();reward=+btn.dataset.reward;paint()});
  $('.cp-graphs input').oninput=e=>{stop();shift=+e.target.value;paint()};
  $('[data-cplay]').onclick=()=>{
    if(timer)return stop();
    choose(0);
    timer=setInterval(()=>{
      if(!host.isConnected||document.hidden||host.hidden)return stop();
      choose(active+1);
      if(active===6)stop();
    },2400);
    playLabel();
  };
  const observer=new ResizeObserver(connect);
  observer.observe($('.cp-scene'));
  cleanups.push(()=>{stop();observer.disconnect()});
  paint();playLabel();
}
