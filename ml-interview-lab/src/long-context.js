// Long-context memory: what each attention design keeps, and what one decode step reads.
// Every design changes the same 8B-shaped model, so only the design differs.
const contextModel=(()=>{
  const LAYERS=32,KV=4096,WINDOW=4096,TOP=2048,INDEX=132,WEIGHTS=16.06e9,FREE=64e9,BW=3.35e12;
  const STATE=32*128*128*2;                       // one layer: 32 heads, 128 x 128, BF16
  const plans={
    full:{name:'Full attention',note:'Every layer keeps and reads every token.',far:32},
    window:{name:'Sliding window',note:'24 layers keep their last 4,096 tokens. 8 layers keep everything.',far:8},
    sparse:{name:'Sparse, top 2,048',note:'Every token stays in memory. A small index picks 2,048 tokens to read.',far:32},
    latent:{name:'Latent (MLA)',note:'Every token stays, as 576 numbers per layer instead of 2,048.',far:32},
    state:{name:'Fixed state hybrid',note:'24 layers keep one state that never grows. 8 layers keep everything.',far:8}
  };
  function cost(id,S){
    const n=Math.min(S,WINDOW);
    let stored,read;
    if(id==='full')stored=read=LAYERS*KV*S;
    if(id==='window')stored=read=KV*(8*S+24*n);
    if(id==='sparse'){stored=LAYERS*(KV+INDEX)*S;read=LAYERS*(INDEX*S+KV*Math.min(S,TOP))}
    if(id==='latent')stored=read=LAYERS*1152*S;
    if(id==='state')stored=read=8*KV*S+24*STATE;
    return {stored,read,fits:Math.floor(FREE/stored),ms:1e3*(WEIGHTS+read)/BW};
  }
  // DeepSeek-V4-Flash to V4.1-Flash, from the published configs.
  function deepseek({share,light,fp4}){
    const main=fp4?288:584,index=68;
    const entries=share?(light?2.5:1):21/4;
    return entries*(main+index)+(share?0:20/128*main);
  }
  // Write n random facts into one 64 x 64 state, then read each one back.
  function recall(n,rule,d=64,seed=7){
    const u=V.random(seed),S=new Float64Array(d*d),K=[],W=[];
    for(let i=0;i<n;i++){
      const k=Array.from({length:d},()=>V.normal(u)),v=Array.from({length:d},()=>V.normal(u));
      const m=Math.hypot(...k);k.forEach((x,j)=>k[j]=x/m);K.push(k);W.push(v);
      for(let a=0;a<d;a++){
        let old=0;
        if(rule==='delta')for(let b=0;b<d;b++)old+=S[a*d+b]*k[b];
        for(let b=0;b<d;b++)S[a*d+b]+=(v[a]-old)*k[b];
      }
    }
    return K.map((k,i)=>{
      let e=0,z=0;
      for(let a=0;a<d;a++){let y=0;for(let b=0;b<d;b++)y+=S[a*d+b]*k[b];e+=(y-W[i][a])**2;z+=W[i][a]**2}
      return Math.sqrt(e/z);
    });
  }
  return {plans,cost,deepseek,recall,FREE,KV};
})();
const ctxName=S=>S>=2**20?S/2**20+'M':S/1024+'K';
const gbText=b=>b>=1e10?(b/1e9).toFixed(1)+' GB':b>=1e9?(b/1e9).toFixed(2)+' GB':(b/1e6).toFixed(0)+' MB';

{
  const {ink:C,seg,lerp,t,r,box,g,range}=V;
  const words=['order','id','is','7319','ship','to','Hue','by','rail','and','call','Lan','on','the','4th','?'];
  const picks=[[0,1,3],[10,11,14]];              // facts needed by the two questions
  scenes['long-context']={
    title:'Reading less is not storing less',
    idea:'Sixteen old tokens and two questions. Both designs skip work. Only one of them frees memory.',
    sides:['Sparse attention · picks what to read','Token merging · shrinks what is kept'],
    neutral:true,h:318,
    beats:[
      ['Keep','Sparse attention stores all 16 tokens. Merging folds every 4 neighbours into one entry, so 12 slots become free.'],
      ['First question','“What is the order id?” The index picks 3 tokens to read. The merged design reads its 4 entries.'],
      ['Second question','“Who should I call?” The index now picks different tokens. Nobody knew in advance which ones, so nothing could be deleted.'],
      ['Count','Left: 3 reads but 16 stored. Right: 4 stored, but fine detail inside each entry is blended. DeepSeek-V4 merges first, then picks.']
    ],
    draw(T,side){
      const q=T<=1?-1:T<=2?0:1,k=seg(T,q<0?0:q+1,q<0?1:q+1.7),W=48,H=30;
      let s=t(18,22,T<=1?'The conversation so far':q?'Who should I call?':'What is the order id?',{z:16,w:700,c:q<0?C.text:C.amber});
      const at=i=>[18+(i%8)*51,38+Math.floor(i/8)*36];
      const m=side?seg(T,.3,.9):0;
      for(const i of range(16)){
        const grp=Math.floor(i/4),[x0,y]=at(i),x=lerp(x0,at(grp*4)[0]+76.5,m);
        const on=!side&&q>=0&&picks[q].includes(i);
        const o=side?1-seg(m,.55,1):1;
        if(side)s+=g(r(x0,y,W,H,'none',{s:C.line,d:'4 4',r:6}),m*.7);
        s+=r(x,y,W,H,on?C.amber:C.cell,{s:on?C.amber:side?[C.purple,C.blue,C.mint,C.rose][grp]:C.line,o,r:6});
        s+=t(x+W/2,y+20,words[i],{a:'middle',z:13.5,c:on?'#1b2038':C.text,o,w:on?750:550});
      }
      if(side){
        for(const e of range(4)){
          const [x,y]=at(e*4),col=[C.purple,C.blue,C.mint,C.rose][e],lit=q>=0&&k>.5;
          s+=g(r(x+43,y,115,H,'#1d2440',{r:6})+r(x+43,y,115,H,col,{s:col,r:6,o:q<0?.22:lerp(.22,.92,k)})+t(x+100.5,y+20,'tokens '+(e*4+1)+'–'+(e*4+4),{a:'middle',z:14,w:700,c:lit?'#141a2e':C.text}),seg(m,.6,1));
        }
        s+=g(box(18,124,402,38,q<0?'12 of 16 slots are free again':'reads every merged entry',{c:q<0?C.mint:C.amber,s:q<0?C.mint:C.amber,z:15}),seg(T,.8,1));
      }else{
        s+=g(box(18,124,402,38,q<0?'index: one small key per token':'index picks '+picks[q].map(i=>words[i]).join(', '),{c:q<0?C.mute:C.amber,s:q<0?C.line:C.amber,z:15}),seg(T,.2,.8));
      }
      const store=side?4:16,read=side?4:3,u=402/16;
      s+=t(18,192,'Stored',{z:14,c:C.mute})+t(420,192,store+' entries',{a:'end',z:15,w:700,c:side?C.mint:C.rose});
      s+=r(18,200,402,22,C.cell,{r:4})+r(18,200,u*store*seg(T,0,1),22,side?C.mint:C.rose,{r:4});
      s+=t(18,248,'Read for this answer',{z:14,c:C.mute})+t(420,248,q<0?'—':read+' entries',{a:'end',z:15,w:700,c:C.amber});
      s+=r(18,256,402,22,C.cell,{r:4})+r(18,256,q<0?0:u*read*k,22,C.amber,{r:4});
      return s+t(18,304,T>3?(side?'Room for 4x more conversations':'Faster answers, same memory limit'):'',{z:15.5,w:700,c:side?C.mint:C.rose});
    },
    read(T,side){
      if(T<=1)return [side?'16 tokens become 4 entries':'All 16 tokens stay','plain'];
      if(T<=3)return [side?'Reads 4 of 4 entries':'Reads 3 of 16 tokens','plain'];
      return side?['Capacity problem: helps','good']:['Capacity problem: unchanged','bad'];
    }
  };
}

traces['long-context']=alt=>{
  const id=alt?'sparse':'full',M=contextModel;
  return {
    title:'What does a longer context cost?',
    intro:'One chat on an 8B-shaped model with 8 KV heads in BF16. Weights add \\(16.06\\text{ GB}\\) of reads to each step. The step floor is bytes read divided by \\(3.35\\text{ TB/s}\\).',
    choices:['Full attention','Sparse, top 2,048'],
    columns:['Context','Stored','Cache read','Step floor'],
    rows:[4096,32768,131072,1048576].map(S=>{
      const c=M.cost(id,S);
      return {cells:[ctxName(S),gbText(c.stored),gbText(c.read),c.ms.toFixed(1)+' ms'],
        code:alt?`read = 32*(132*${S} + 4096*${Math.min(S,2048)})`:`read = 32 * 4096 * ${S}`,
        why:alt?(S===4096?'At short context the index saves little, because half the tokens are picked anyway.':S===131072?'Reads fall about 20 times. Storage rises 3%, because the index is extra data kept for every token.':S===1048576?'The step stays fast, but one chat now needs more memory than the whole GPU has. Sparse reading cannot fix that.':'Only 2,048 tokens are read in full. The rest of the read is the scan over the index.'):
          (S===1048576?'One chat needs 137 GB. The GPU has 80 GB. This is a capacity failure, so a faster kernel will not help.':S===131072?'The cache is now larger than the weights and takes over the step time.':'The cache is small next to the weights, so the step time barely moves.')};
    })
  };
};

function longContextLab(host){
  const M=contextModel,$=s=>host.querySelector(s),all=s=>[...host.querySelectorAll(s)];
  const ids=Object.keys(M.plans),COL={full:'#c22f62',window:'#b26a06',sparse:'#6944eb',latent:'#2f6fd0',state:'#0f8a77'};
  let plan='sparse',exp=17,users=4,needle=0,facts=64,sw={share:false,light:false,fp4:false};
  host.hidden=false;
  host.innerHTML=`<section class="panel mm-lab" aria-label="Long-context memory lab">
    <div class="eyebrow">Memory lab · 8B-shaped model on one 80 GB H100</div>
    <h2>What stays in memory, and what gets read?</h2>
    <p class="mm-sub">Pick a design. Then drag the context length and move the fact you need. Red marks the limit you hit first.</p>
    <div class="mm-tabs" role="group" aria-label="Attention design">${ids.map(id=>`<button type="button" data-plan="${id}" style="--c:${COL[id]}">${esc(M.plans[id].name)}</button>`).join('')}</div>
    <div class="mm-controls">
      <label>Context <output data-out="ctx"></output><input type="range" min="12" max="20" step="1" data-in="ctx" aria-label="Context length"></label>
      <label>Chats at once <output data-out="users"></output><input type="range" min="1" max="32" step="1" data-in="users" aria-label="Chats at once"></label>
      <label>Where is the fact? <output data-out="needle"></output><input type="range" min="0" max="31" step="1" data-in="needle" aria-label="Position of the needed fact"></label>
    </div>
    <div class="mm-tape"><svg data-tape role="img" aria-label="Layers by tokens: kept, read or thrown away"></svg></div>
    <div class="mm-key"><span><i class="k-read"></i>kept and read</span><span><i class="k-kept"></i>kept, not read</span><span><i class="k-gone"></i>thrown away</span><span><i class="k-state"></i>blended into a fixed state</span></div>
    <p class="mm-say" data-say aria-live="polite"></p>
    <div class="mm-two">
      <div class="mm-card"><h3>Memory and speed</h3><div data-bars></div></div>
      <div class="mm-card"><h3>Cache of one chat as context grows</h3><svg data-lines role="img" aria-label="Cache size against context length for five designs"></svg></div>
    </div>

    <div class="mm-card mm-wide"><h3>Does a fixed state run out, or fade?</h3>
      <p>Your browser writes random facts into one \\(64\\times64\\) state, then reads each one back. Each square is a fact, oldest first. Dark means it came back intact. Pale means the answer is no better than guessing zero.</p>
      <div class="mm-controls"><label>Facts written <output data-out="facts"></output><input type="range" min="8" max="192" step="8" data-in="facts" aria-label="Facts written"></label></div>
      <div class="mm-two mm-recall"><figure><figcaption>Add only</figcaption><svg data-recall="add" role="img" aria-label="Recall error of additive memory"></svg><p data-rtext="add"></p></figure>
      <figure><figcaption>Delta rule: erase, then write</figcaption><svg data-recall="delta" role="img" aria-label="Recall error of the delta rule"></svg><p data-rtext="delta"></p></figure></div>
      <small>Random keys, full-strength writes and no learned gates. A trained model can choose what to overwrite.</small>
    </div>

    <div class="mm-two">
      <div class="mm-card"><h3>Rebuild a published number: 890 bytes</h3>
        <p>DeepSeek-V4-Flash keeps 3,514 bytes per token. V4.1-Flash keeps 890. Switch on its three changes.</p>
        <div class="mm-switches">
          <button type="button" data-sw="share">4 layers feed all the others</button>
          <button type="button" data-sw="light">Merge 2 or 1 tokens, not 4</button>
          <button type="button" data-sw="fp4">Store the cache in 4 bits</button>
        </div>
        <div data-ds aria-live="polite"></div>
        <small>${link('https://www.sglang.io/blog/deepseek-v4.1-flash-kernel-optimization','SGLang · byte layout')} · ${link('https://arxiv.org/abs/2609.19969','V4.1 report')}</small>
      </div>
      <div class="mm-card"><h3>Predict: which cut hurt least?</h3>
        <p>GLM-5's team gave half the layers of a 9B model a cheaper attention, then tested retrieval at 128K tokens. Pick before you look.</p>
        <div class="mm-guess" role="group" aria-label="Your prediction">
          <button type="button" data-guess="0">Windows on every other layer</button>
          <button type="button" data-guess="1">Windows on layers chosen by search</button>
          <button type="button" data-guess="2">Linear memory (Gated DeltaNet)</button>
        </div>
        <div data-glm aria-live="polite"></div>
        <small>${link('https://arxiv.org/abs/2602.15763','GLM-5 · Table 5, RULER')}</small>
      </div>
    </div>
    <p class="mm-foot">${link('https://arxiv.org/abs/2512.02556','Sparse attention')} · ${link('https://arxiv.org/abs/2405.04434','MLA')} · ${link('https://arxiv.org/abs/2510.26692','Kimi Linear')} <button type="button" class="textbtn" data-go="round/gpu-exec">See the same reads on the roofline ${icon('arrow',15)}</button> <button type="button" class="textbtn" data-go="round/fp4-outlier">What can go wrong at 4 bits ${icon('arrow',15)}</button></p>
  </section>`;
  $('.mm-wide>p').innerHTML=richText($('.mm-wide>p').textContent);
  const size=svg=>{const w=Math.max(260,Math.round(svg.parentNode.clientWidth-(svg.dataset.pad||0)));return w};
  const txt=(x,y,s,o={})=>`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.z||13}" font-weight="${o.w||600}" fill="${o.c||'#3a4060'}" text-anchor="${o.a||'start'}">${esc(s)}</text>`;
  const put=(svg,w,h,body)=>{svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.innerHTML=body};

  function tape(S){
    const svg=$('[data-tape]'),w=size(svg),left=w<520?62:92,cols=32,rows=8,cw=(w-left-8)/cols,ch=w<520?21:27,top=34;
    const recent=Math.max(1,Math.round(cols*Math.min(1,4096/S)));     // columns still inside the window
    const picked=new Set([needle,needle===31?30:31,6,13,20,27]);
    const share=Math.min(1,2048/S);
    let s=txt(left,16,'oldest token',{c:'#666d8b'})+txt(w-8,16,'newest',{a:'end',c:'#666d8b'});
    for(let y=0;y<rows;y++){
      const whole=y%4===3,Y=top+y*ch;
      s+=txt(left-8,Y+ch*.66,w<520?`${y*4+1}–${y*4+4}`:`layers ${y*4+1}–${y*4+4}`,{a:'end',z:12,c:'#666d8b'});
      if(plan==='state'&&!whole){
        s+=`<rect x="${left}" y="${Y+2}" width="${(cw*cols).toFixed(1)}" height="${ch-5}" rx="6" fill="none" stroke="#bfe3dc" stroke-dasharray="4 4"/><rect x="${left}" y="${Y+2}" width="${(cw*5).toFixed(1)}" height="${ch-5}" rx="6" fill="#0f8a77"/>`+txt(left+cw*2.5,Y+ch*.66,w<520?'state':'one state',{a:'middle',z:12,c:'#fff',w:700});
        continue;
      }
      for(let x=0;x<cols;x++){
        let kind='read';
        if(plan==='window'&&!whole&&x<cols-recent)kind='gone';
        if(plan==='sparse'&&share<1&&!picked.has(x))kind='kept';
        const f=kind==='read'?COL[plan]:kind==='kept'?'#d3d8ea':'none',h=plan==='latent'?(ch-5)*.5:ch-5;
        s+=`<rect data-k="${kind}" x="${(left+x*cw+1).toFixed(1)}" y="${(Y+2+(ch-5-h)/2).toFixed(1)}" width="${(cw-2).toFixed(1)}" height="${h.toFixed(1)}" rx="2.5" fill="${f}"${kind==='gone'?' stroke="#cfd4e6" stroke-dasharray="2 2"':''}/>`;
      }
    }
    const nx=left+(needle+.5)*cw,H=top+rows*ch+26;
    s+=`<rect x="${(nx-cw/2-1).toFixed(1)}" y="${top-3}" width="${(cw+2).toFixed(1)}" height="${rows*ch+3}" rx="4" fill="none" stroke="#e08a00" stroke-width="2.5"/>`;
    s+=txt(Math.max(left+36,Math.min(w-44,nx)),H-7,'your fact',{a:'middle',c:'#9a5a00',w:750});
    put(svg,w,H,s);
    return needle>=cols-recent;
  }
  function bars(S){
    const c=M.cost(plan,S),tot=c.stored*users,over=tot>M.FREE,ms=1e3*(16.06e9+c.read*users)/3.35e12;
    const row=(lab,val,p,bad,sub)=>`<div class="mm-bar${bad?' bad':''}"><div><b>${lab}</b><strong>${val}</strong></div><i><em style="width:${Math.max(1,Math.min(100,p)).toFixed(1)}%"></em></i><small>${sub}</small></div>`;
    $('[data-bars]').innerHTML=row(`Kept for ${users} chat${users>1?'s':''}`,gbText(tot),100*tot/M.FREE,over,over?`${(tot/M.FREE).toFixed(1)}x the 64 GB left beside the weights`:`of 64 GB left beside the weights`)+
      row('Cache read per step',gbText(c.read*users),100*c.read*users/M.FREE,false,'plus 16 GB of weights, shared by all chats')+
      row('Fastest possible step',over?'does not fit':ms.toFixed(1)+' ms',over?100:Math.min(100,ms*4),over,over?'Capacity stops you before speed matters':`at most ${(1000/ms).toFixed(0)} tokens per second for each chat`);
    return {c,over,ms};
  }
  function lines(S){
    const svg=$('[data-lines]'),w=size(svg),h=250,L=52,R=12,X=e=>L+(e-12)/8*(w-L-R),lo=7.7,hi=11.4;
    const Y=b=>h-34-(Math.log10(b)-lo)/(hi-lo)*(h-58);
    let s='';
    for(const [b,n] of [[1e8,'0.1 GB'],[1e9,'1 GB'],[1e10,'10 GB'],[1e11,'100 GB']])s+=`<path d="M${L} ${Y(b)}H${w-R}" stroke="#e6e9f5"/>`+txt(L-6,Y(b)+4,n,{a:'end',z:11.5,c:'#666d8b'});
    for(const e of [12,14,16,18,20])s+=txt(X(e),h-14,ctxName(2**e),{a:'middle',z:12,c:'#666d8b'});
    s+=`<path d="M${L} ${Y(M.FREE)}H${w-R}" stroke="#c22f62" stroke-dasharray="5 4" stroke-width="1.6"/>`+txt(L+6,Y(M.FREE)-6,'64 GB free',{z:12,c:'#b32556',w:700});
    for(const id of [...ids.filter(i=>i!==plan),plan]){
      const d=Array.from({length:33},(_,i)=>12+i/4).map(e=>X(e).toFixed(1)+' '+Y(M.cost(id,2**e).stored).toFixed(1)).join('L');
      s+=`<path d="M${d}" fill="none" stroke="${COL[id]}" stroke-width="${id===plan?4:1.8}" opacity="${id===plan?1:.4}" stroke-linejoin="round"/>`;
    }
    const y=Y(M.cost(plan,S).stored);
    s+=`<path d="M${X(exp).toFixed(1)} ${(h-34)}V${y.toFixed(1)}" stroke="${COL[plan]}" stroke-dasharray="3 3"/><circle cx="${X(exp).toFixed(1)}" cy="${y.toFixed(1)}" r="6.5" fill="${COL[plan]}" stroke="#fff" stroke-width="2"/>`;
    s+=txt(exp<16?X(exp)+10:X(exp)-10,exp<16?y+20:Math.max(14,y-12),gbText(M.cost(plan,S).stored),{a:exp<16?'start':'end',c:COL[plan],w:800,z:14});
    put(svg,w,h,s);
  }
  function paint(){
    const S=2**exp,p=M.plans[plan];
    all('[data-plan]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.plan===plan)));
    $('[data-out=ctx]').textContent=ctxName(S)+' tokens';$('[data-out=users]').textContent=users;
    $('[data-out=needle]').textContent=needle===0?'the very start':needle===31?'the latest tokens':Math.round(100*(31-needle)/31)+'% back';
    for(const [k,v] of [['ctx',exp],['users',users],['needle',needle]])$(`[data-in=${k}]`).value=v;
    const inside=tape(S),{over}=bars(S);
    lines(S);
    const reach=plan==='window'?(inside?'All 32 layers can read your fact.':'Only 8 of 32 layers can still read your fact.'):
      plan==='state'?'8 of 32 layers hold an exact copy of your fact. The other 24 hold a blend that fades.':
      plan==='sparse'?(S>2048?'Your fact is readable if the index picks it. Here we assume it does.':'All tokens are read.'):
      plan==='latent'?'All 32 layers can read your fact, rebuilt from a compressed copy.':'All 32 layers can read your fact.';
    $('[data-say]').innerHTML=`<b>${esc(p.note)}</b> ${esc(reach)} ${over?`<strong>${users} chat${users>1?'s need':' needs'} more memory than you have.</strong>`:''}`;
  }
  function recallView(){
    $('[data-out=facts]').textContent=facts;$('[data-in=facts]').value=facts;
    for(const rule of ['add','delta']){
      const e=M.recall(facts,rule),svg=$(`[data-recall=${rule}]`),w=size(svg),cols=24,c=w/cols,rows=Math.ceil(facts/cols);
      put(svg,w,rows*c,e.map((v,i)=>`<rect x="${((i%cols)*c+1).toFixed(1)}" y="${(Math.floor(i/cols)*c+1).toFixed(1)}" width="${(c-2).toFixed(1)}" height="${(c-2).toFixed(1)}" rx="3" fill="#0f6f60" fill-opacity="${Math.max(.07,1-v).toFixed(2)}" stroke="#a9cfc7" stroke-width=".8"/>`).join(''));
      const m=a=>a.reduce((x,y)=>x+y,0)/a.length;
      $(`[data-rtext=${rule}]`).innerHTML=`Error on the 8 newest: <b>${m(e.slice(-8)).toFixed(2)}</b> · 8 oldest: <b>${m(e.slice(0,8)).toFixed(2)}</b>`;
    }
  }
  function ds(){
    const b=M.deepseek(sw),main=sw.fp4?288:584;
    all('[data-sw]').forEach(x=>x.setAttribute('aria-pressed',String(sw[x.dataset.sw])));
    $('[data-sw=light]').disabled=!sw.share;
    const eq=sw.share?`${sw.light?'(3/2 + 1)':'4/4'} × (${main} + 68)`:`21/4 × (${main} + 68) + 20/128 × ${main}`;
    $('[data-ds]').innerHTML=`<div class="mm-big">${Math.floor(b).toLocaleString('en-US')} <span>bytes per token</span></div><i class="mm-line"><em style="width:${(100*b/3514.25).toFixed(1)}%"></em></i><code>${eq}</code><p>${b===890?'That is the published figure. Sharing did most of the work; 4-bit storage came second.':sw.share&&!sw.light?'Sharing is the largest cut: 5.4 times. The real model then gives some back to keep more detail.':sw.share?'Lighter merging costs 2.5 times more, but blends fewer tokens together.':sw.fp4?'On its own, 4-bit storage saves less than half.':'21 layers merge 4 tokens and keep an index. 20 layers merge 128.'}</p>`;
  }
  function glm(pick){
    all('[data-guess]').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===pick)));
    const v=[30.35,5.69,11.28],n=['Every other layer','Searched layers','Linear memory'];
    $('[data-glm]').innerHTML=v.map((x,i)=>`<div class="mm-bar${i===0?' bad':''}"><div><b>${n[i]}</b><strong>−${x} points</strong></div><i><em style="width:${(100*x/30.35).toFixed(0)}%"></em></i></div>`).join('')+`<p><b>${pick===1?'Right.':'Not this time.'}</b> The same window costs 30 points or 6, depending on where it goes. Two warnings. The search was scored on RULER itself. On a second test, RepoQA, the order flips: searched windows lost 14.66 and linear memory lost 9.66. All three were converted from a finished model, so this says little about hybrids trained from scratch.</p>`;
  }
  all('[data-plan]').forEach(b=>b.onclick=()=>{plan=b.dataset.plan;paint()});
  host.querySelectorAll('[data-in]').forEach(i=>i.oninput=()=>{const v=+i.value,k=i.dataset.in;
    if(k==='facts'){facts=v;return recallView()}
    if(k==='ctx')exp=v;if(k==='users')users=v;if(k==='needle')needle=v;paint()});
  all('[data-sw]').forEach(b=>b.onclick=()=>{const k=b.dataset.sw;sw[k]=!sw[k];if(!sw.share)sw.light=false;ds()});
  all('[data-guess]').forEach(b=>b.onclick=()=>glm(+b.dataset.guess));
  all('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));
  let last=0;
  const watch=new ResizeObserver(([e])=>{const w=Math.round(e.contentRect.width);if(w!==last){last=w;paint();recallView()}});
  watch.observe(host);cleanups.push(()=>watch.disconnect());
  paint();recallView();ds();
}
