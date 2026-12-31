// Block-scaled 4-bit floats. E2M1 has eight magnitudes, so the shared scale decides everything.
const fp4Model=(()=>{
  const CODES=[0,.5,1,1.5,2,3,4,6];
  function scaleOf(xs,fitted){
    const m=Math.max(...xs.map(Math.abs))/6;
    if(!m)return 1;
    if(!fitted)return 2**Math.ceil(Math.log2(m));              // power of two, never clips
    const e=Math.max(-6,Math.floor(Math.log2(m))),step=2**(e-3); // E4M3 keeps three fraction bits
    return Math.ceil(m/step-1e-9)*step;
  }
  function quantize(xs,block,fitted=false){
    const out=[];
    for(let i=0;i<xs.length;i+=block){
      const part=xs.slice(i,i+block),s=scaleOf(part,fitted);
      part.forEach(x=>{
        const u=Math.abs(x)/s,code=CODES.reduce((a,b)=>Math.abs(b-u)<Math.abs(a-u)?b:a);
        out.push({x,s,code,y:Math.sign(x)*code*s});
      });
    }
    return out;
  }
  const bits=block=>4+8/block;
  const rng=V.random(11),values=Array.from({length:32},()=>+V.normal(rng).toFixed(2));
  const small=[1.2,-.7,.4,2.1,-1.5,.9,-.3,24];
  function summary(q,skip){
    const rest=q.filter((_,i)=>i!==skip);
    return {lost:rest.filter(v=>v.code===0).length,n:rest.length,rmse:Math.sqrt(rest.reduce((a,v)=>a+(v.y-v.x)**2,0)/rest.length)};
  }
  return {CODES,quantize,bits,values,small,summary};
})();

{
  const {ink:C,seg,lerp,t,r,box,g,range}=V,M=fp4Model;
  const plan=[M.quantize(M.small,8),M.quantize(M.small,4)];
  const f=v=>String(+v.toFixed(2)).replace('-','−');
  scenes['fp4-outlier']={
    title:'One loud value silences its neighbours',
    idea:'Eight weights go into 4 bits. Each block shares one scale, and the largest value in the block sets it.',
    sides:['One scale for 8 values','One scale for every 4 values'],
    h:322,
    beats:[
      ['Values','Seven ordinary values and one outlier, 24. Both sides start from the same numbers.'],
      ['Set the scale','The largest code is 6, so the scale must stretch until 6 × scale covers the largest value. The outlier forces a scale of 4.'],
      ['Round','Divide by the scale and take the nearest of 0, 0.5, 1, 1.5, 2, 3, 4 and 6. With a scale of 4, anything below 1 rounds to zero.'],
      ['Read back','One big block loses 4 of its 7 ordinary values. With two blocks, the first four survive, and the damage stays beside the outlier.']
    ],
    draw(T,side){
      const q=plan[side],blocks=side?2:1,W=49;
      let s='';
      for(const b of range(blocks)){
        const x=16+b*206,w=side?202:408,sc=q[b*4*(side?1:0)].s,hot=sc>=4;
        s+=r(x,30,w,268,'#1d2440',{s:T>1?(hot?C.rose:C.mint):C.line,r:10});
        s+=t(x+w/2,22,T>1?'scale '+f(lerp(0,sc,seg(T,1,1.6))):'block '+(b+1),{a:'middle',z:16,w:700,c:T>1?(hot?C.rose:C.mint):C.mute});
      }
      q.forEach((v,i)=>{
        const x=side?20+i*49.6+(i>3?7.6:0):21+i*50,cx=x+W/2-1,mid=122,H=68;
        const scale=u=>Math.max(-H,Math.min(H,u*26)),big=Math.abs(v.x)>5;
        const k=seg(T,2+i*.04,2.5+i*.04),y=lerp(v.x,v.y,k),lost=T>2.4&&v.code===0;
        s+=t(cx,50,f(v.x),{a:'middle',z:14.5,w:650,c:big?C.amber:C.text});
        const h=scale(v.x),hh=scale(y);
        s+=r(cx-13,mid-Math.max(0,h),26,Math.abs(h),'none',{s:big?C.amber:C.dim,d:'3 3',r:3,o:seg(T,0,.7)});
        s+=r(cx-13,mid-Math.max(0,hh),26,Math.max(Math.abs(hh),lost?2:0),lost?C.rose:big?C.amber:C.purple,{r:3,o:.85*seg(T,0,.7)});
        if(big)s+=t(cx,mid+18,'too tall',{a:'middle',z:11.5,c:C.amber});
        s+=g(t(cx,214,'÷'+f(v.s),{a:'middle',z:12.5,c:C.mute})+t(cx,232,f(v.x/v.s),{a:'middle',z:13.5,c:C.text}),seg(T,1.6,2));
        s+=g(box(cx-20,243,40,24,f(v.code),{z:14.5,w:750,c:v.code?C.text:C.rose,s:v.code?C.line:C.rose}),seg(T,2.1,2.6));
        s+=g(t(cx,288,f(v.y),{a:'middle',z:14.5,w:750,c:v.code?C.mint:C.rose}),seg(T,3,3.6));
      });
      return s;
    },
    read(T,side){
      const z=M.summary(plan[side],7),bits=M.bits(side?4:8);
      if(T<=1)return ['Same eight values','plain'];
      if(T<=2)return [side?'Scales 0.5 and 4':'Scale 4 for everyone','plain'];
      return [`${z.lost} of 7 ordinary values became zero · ${bits} bits each with the scale`,side?'good':'bad'];
    }
  };
}

traces['fp4-outlier']=alt=>{
  const xs=[1.2,-.7,.4,alt?24:2.1],q=fp4Model.quantize(xs,4),s=q[0].s,f=v=>String(+v.toFixed(3)).replace('-','−');
  return {
    title:'Follow four values into 4 bits',
    intro:'One block of four values. Change only the last value, then watch what happens to the other three.',
    choices:['Largest is 2.1','Largest is 24'],
    columns:['Value','÷ scale '+s,'Nearest code','Read back'],
    rows:q.map((v,i)=>({cells:[f(v.x),f(Math.abs(v.x)/s),f(v.code),f(v.y)],
      code:i===3?`scale = 2 ** ceil(log2(${v.x} / 6))  # ${s}`:`code = nearest(${Math.abs(v.x)} / ${s})  # ${v.code}`,
      why:i===3?(alt?'The outlier itself survives almost perfectly. Its neighbours pay for it.':'The largest value sets the scale for the whole block.'):
        v.code===0?'The scaled value is closer to 0 than to 0.5, so it is gone. No later step can bring it back.':
        `The value moves by ${Math.abs(v.y-v.x).toFixed(2)}. ${alt?'It was tiny next to the scale, so it was rounded up to the smallest step.':'That is ordinary rounding error.'}`}))
  };
};

function fp4Lab(host){
  const M=fp4Model,$=s=>host.querySelector(s),all=s=>[...host.querySelectorAll(s)];
  let loud=24,at=5,block=32,fitted=false;
  host.hidden=false;
  host.innerHTML=`<section class="panel mm-lab" aria-label="4-bit block lab">
    <div class="eyebrow">Precision lab · 32 values in 4 bits</div>
    <h2>Turn up one value and watch the rest</h2>
    <p class="mm-sub">Hollow bars are the original values. Solid bars are what 4 bits give back. A red mark is a value that became zero. Click any bar to make it the outlier.</p>
    <div class="mm-controls">
      <label>Size of the outlier <output data-out="loud"></output><input type="range" min="0" max="7" step=".1" data-loud aria-label="Size of the outlier"></label>
      <div role="group" aria-label="Values that share one scale"><b>Values per scale</b><div class="mm-chips">${[32,16,8].map(b=>`<button type="button" data-block="${b}">${b}</button>`).join('')}</div></div>
      <div role="group" aria-label="Type of scale"><b>Scale</b><div class="mm-chips"><button type="button" data-fit="0">Power of two</button><button type="button" data-fit="1">8-bit float</button></div></div>
    </div>
    <div class="mm-tape"><svg data-plot role="img" aria-label="Original and quantized values by block"></svg></div>
    <div class="mm-stats" data-stats aria-live="polite"></div>
    <p class="mm-say" data-say aria-live="polite"></p>
    <div class="mm-two">
      <div class="mm-card"><h3>Damage as the outlier grows</h3><svg data-curve role="img" aria-label="Values lost against outlier size for three block sizes"></svg></div>
      <div class="mm-card"><h3>Where do outliers come from?</h3>
        <p>Attention must hand out 100% of its weight. A head with nothing to say often dumps it on the first token, and that token's activations grow very large.</p>
        <p>A gate lets the head output almost nothing instead. In one study it cut the first token's share from 46.7% to 4.8%, and the largest activation from 1,053 to 94. So a change to attention can make quantization easier.</p>
        <small>${link('https://arxiv.org/abs/2505.06708','Gated Attention')} · ${link('https://arxiv.org/abs/2310.10537','Microscaling formats')}</small>
        <p><button type="button" class="textbtn" data-go="round/long-context">Where 4-bit caches are used ${icon('arrow',15)}</button></p>
      </div>
    </div>
  </section>`;
  const txt=(x,y,s,o={})=>`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.z||13}" font-weight="${o.w||650}" fill="${o.c||'#3a4060'}" text-anchor="${o.a||'start'}">${esc(s)}</text>`;
  const width=svg=>Math.max(260,Math.round(svg.parentNode.clientWidth-(svg.closest('.mm-card')?34:0)));
  const xs=v=>M.values.map((x,i)=>i===at?v:x),num=v=>v<10?+v.toFixed(2):Math.round(v);
  function plot(q){
    const svg=$('[data-plot]'),w=width(svg),h=270,cw=(w-8)/32,mid=150,u=36;
    const cut=v=>Math.max(-2.9,Math.min(2.9,v))*u;
    let s='';
    for(let b=0;b<32;b+=block){
      const hot=at>=b&&at<b+block,x=4+b*cw;
      s+=`<rect x="${(x+1).toFixed(1)}" y="28" width="${(cw*block-2).toFixed(1)}" height="${h-34}" rx="9" fill="${hot&&loud>3?'#fff3f6':'#f5f7ff'}" stroke="${hot&&loud>3?'#efb0c4':'#d9def1'}"/>`;
      s+=txt(x+cw*block/2,19,`${w<520&&block<32?'':'scale '}${num(q[b].s)}`,{a:'middle',c:hot&&loud>3?'#b32556':'#4d5575',w:750});
    }
    s+=`<path d="M4 ${mid}H${w-4}" stroke="#c4cae0"/>`;
    q.forEach((v,i)=>{
      const x=4+i*cw+cw*.16,bw=cw*.68,a=cut(v.x),b=cut(v.y),me=i===at,gone=v.code===0;
      s+=`<g data-at="${i}" style="cursor:pointer"><rect x="${(4+i*cw).toFixed(1)}" y="28" width="${cw.toFixed(1)}" height="${h-34}" fill="#fff" fill-opacity="0"/>`;
      s+=`<rect x="${x.toFixed(1)}" y="${(mid-Math.max(0,b)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(b).toFixed(1)}" rx="2" fill="${me?'#e59419':'#6944eb'}" opacity=".85"/>`;
      s+=`<rect x="${x.toFixed(1)}" y="${(mid-Math.max(0,a)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(a).toFixed(1)}" rx="2" fill="none" stroke="${me?'#a86407':gone?'#d43f70':'#7d86a8'}" stroke-width="1.4"/>`;
      if(gone)s+=`<circle data-lost cx="${(x+bw/2).toFixed(1)}" cy="${mid}" r="${Math.min(4.2,cw*.3).toFixed(1)}" fill="#d43f70"/>`;
      if(me&&Math.abs(v.x)>2.9)s+=`<path d="M${(x+bw/2-5).toFixed(1)} ${mid-2.9*u-3}l5 -7 5 7z" fill="#a86407"/>`;
      s+='</g>';
    });
    svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.innerHTML=s;
  }
  function curve(){
    const svg=$('[data-curve]'),w=width(svg),h=230,L=36,B=36,X=e=>L+e/7*(w-L-14),Y=n=>h-B-n/31*(h-B-24);
    let s='';
    for(const n of [0,10,20,31])s+=`<path d="M${L} ${Y(n)}H${w-14}" stroke="#e6e9f5"/>`+txt(L-7,Y(n)+4,String(n),{a:'end',z:12,c:'#666d8b'});
    for(const e of [0,2,4,6])s+=txt(X(e),h-17,String(2**e),{a:'middle',z:12,c:'#666d8b'});
    s+=txt(L,13,'ordinary values lost, of 31',{z:12,c:'#666d8b'})+txt(w-14,h-2,'size of the outlier',{a:'end',z:12,c:'#666d8b'});
    const cols={32:'#c22f62',16:'#6944eb',8:'#0f8a77'};
    for(const b of [32,16,8]){
      const pts=Array.from({length:71},(_,i)=>i/10).map(e=>[X(e),Y(M.summary(M.quantize(xs(2**e),b,fitted),at).lost)]);
      s+=`<path d="M${pts.map(p=>p.map(v=>v.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="${cols[b]}" stroke-width="${b===block?3.6:1.8}" opacity="${b===block?1:.55}"/>`;
      s+=txt(w-16,pts[70][1]+(b===32?17:-7),b+' per scale',{a:'end',z:12.5,c:cols[b],w:750});
    }
    const e=Math.log2(loud);
    s+=`<path d="M${X(e).toFixed(1)} ${Y(31)}V${h-B}" stroke="#a86407" stroke-dasharray="4 3"/>`;
    svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.innerHTML=s;
  }
  function paint(){
    const q=M.quantize(xs(loud),block,fitted),z=M.summary(q,at),calm=M.summary(M.quantize(xs(1),block,fitted),at);
    $('[data-out=loud]').textContent=num(loud);$('[data-loud]').value=Math.log2(loud);
    all('[data-block]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.block===block)));
    all('[data-fit]').forEach(b=>b.setAttribute('aria-pressed',String(!!+b.dataset.fit===fitted)));
    plot(q);curve();
    $('[data-stats]').innerHTML=[[z.lost+' of 31','ordinary values lost'],[z.rmse.toFixed(2),'typical error on them'],[calm.rmse.toFixed(2),'same, without an outlier'],[M.bits(block).toFixed(2),'bits per value, with the scale']].map(([a,b])=>`<div><strong>${a}</strong><span>${b}</span></div>`).join('');
    const near=q.filter((v,i)=>i!==at&&Math.floor(i/block)===Math.floor(at/block)&&v.code===0).length;
    $('[data-say]').innerHTML=loud<=3?'<b>No outlier.</b> The scale fits the ordinary values, and the error is small.':
      block===32?`<b>Every value shares one scale of ${num(q[at].s)}.</b> The smallest step is ${num(q[at].s/2)}, so anything under ${num(q[at].s/4)} vanishes.`:
      `<b>The damage stays in one block.</b> ${near} of its ${block-1} ordinary values are lost. The price is ${(M.bits(block)-4).toFixed(2)} extra bits per value for the scales.`;
    all('[data-at]').forEach(b=>b.onclick=()=>{at=+b.dataset.at;paint()});
  }
  $('[data-loud]').oninput=e=>{loud=2**+e.target.value;paint()};
  all('[data-block]').forEach(b=>b.onclick=()=>{block=+b.dataset.block;paint()});
  all('[data-fit]').forEach(b=>b.onclick=()=>{fitted=!!+b.dataset.fit;paint()});
  all('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
  let last=0;
  const watch=new ResizeObserver(([e])=>{const w=Math.round(e.contentRect.width);if(w!==last){last=w;paint()}});
  watch.observe(host);cleanups.push(()=>watch.disconnect());
  paint();
}
