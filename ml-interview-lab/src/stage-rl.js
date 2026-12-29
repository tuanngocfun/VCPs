// Reinforcement learning, alignment and evaluation scenes. Toy updates use one softmax step.
{
const {ink:K,t,r,c,l,p,g,arrow,box,seg,lerp,range,once,random,normal,clamp}=V;
const sg=v=>(v>=0?'+':'−')+Math.abs(v).toFixed(2);

scenes.rlvr={
  title:'One bit travels back through every token',neutral:true,
  idea:'The checker only sees the finished answer. Its single bit becomes the weight on every token the model chose, so good and bad answers push the same early tokens in opposite directions.',
  sides:['The answer is right','The answer is wrong'],
  beats:[['Generate','State is the prompt plus everything written so far. Each token is one action, and no reward arrives yet.'],
    ['Check','The episode ends and the checker returns 1 or 0. This is the only feedback in the whole episode.'],
    ['Carry back','Subtract a baseline of 0.4. Every generated token receives the same weight, \\(+0.6\\) or \\(-0.4\\). The prompt was not chosen, so it gets none.'],
    ['Update','Probabilities move by weight times gradient. The model never learns which token mattered. Only averaging over many samples sorts that out.']],
  draw(T,s){
    const W=['3 × 4','=',s?'13':'12','END'],P=[0,.6,s?.2:.5,.8],X=i=>58+i*108,q=(a,b)=>seg(T,a,b),A=s?-.4:.6,col=s?K.rose:K.mint,up=q(3,3.8);let out='';
    W.forEach((w,i)=>{const o=i?q(.1+i*.22,.3+i*.22):1;out+=g(box(X(i)-42,36,84,40,w,{z:18,w:700,f:i?'#373061':'#22304a',s:i?K.purple:K.blue}),o)+(i?arrow(X(i-1)+44,56,X(i)-44,56,K.mute,{k:o,h:6}):'')});
    out+=t(X(0),96,'given',{a:'middle',z:14,c:K.mute})+t(X(2),96,'chosen by the model',{a:'middle',z:14,c:K.mute});
    const ck=q(1,1.5);if(ck)out+=g(box(X(3)-52,116,104,44,s?'reward 0':'reward 1',{z:17,w:800,f:s?'#4a2433':'#173d3c',s:col}),ck);
    const back=q(2,2.8);if(back)out+=l(X(3)-54,138,lerp(X(3)-54,X(1)-10,back),138,col,{w:4})+[3,2,1].map(i=>{const k=seg(back,(3-i)*.3,(3-i)*.3+.3);return g(arrow(X(i),i===3?160:138,X(i),184,col,{w:3,k})+t(X(i)+8,177,sg(A),{w:800,z:15,c:col}),k)}).join('')+g(t(X(0),182,'no weight',{a:'middle',z:14,c:K.mute}),back);
    [1,2,3].forEach(i=>{const p0=P[i],lg=Math.log(p0/(1-p0))+1.8*A*(1-p0)*up,p1=1/(1+Math.exp(-lg)),o=q(.1+i*.22,.3+i*.22);
      out+=g(r(X(i)-24,196,48,76,'#10152a',{r:5})+r(X(i)-24,272-p1*76,48,p1*76,up?col:K.purple,{r:5})+(up?l(X(i)-30,272-p0*76,X(i)+30,272-p0*76,'#fff',{d:'4 3'}):'')+t(X(i),294,(p1*100).toFixed(0)+'%',{a:'middle',w:750,z:16}),o)});
    return out+t(X(0),240,'chance of',{a:'middle',z:14,c:K.mute})+t(X(0),258,'this token',{a:'middle',z:14,c:K.mute});
  },
  read(T,s){return T<=1?['Reward so far: nothing']:T<=2?[s?'\\(R=0\\)':'\\(R=1\\)',s?'bad':'good']:[s?'\\(R-b=-0.4\\) on every token':'\\(R-b=+0.6\\) on every token',s?'bad':'good']}
};

const gae=once(()=>{const v=[.2,.3,.25,.5,.7,.85],a=[];let next=0;for(let i=5;i>=0;i--){const d=(i===5?1:0)+(i===5?0:v[i+1])-v[i];next=d+.95*next;a[i]=next}return {v,a}});
scenes.ppo={
  title:'Learn the baseline, or sample it',neutral:true,
  idea:'Both methods ask whether an answer beat expectations. PPO trains a second network to supply the expectation. GRPO asks the same question several times and uses the average.',
  sides:['PPO: a critic predicts it','GRPO: siblings reveal it'],
  beats:[['Sample','PPO can learn from a single answer. GRPO needs a group, here four answers to one question.'],
    ['Baseline','Left: the critic predicts success after every token. Right: the dashed line is just the group’s mean reward, \\(1/4\\).'],
    ['Advantage','Left: a different value per token, from GAE. Right: one value per answer, \\(+1.73\\) or \\(-0.58\\), copied to all its tokens.'],
    ['Cost','PPO pays in memory for a critic and its optimizer. GRPO pays in extra generation, and learns nothing when all rewards tie. Compare them at equal total compute.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b);let out='';
    if(!s){
      const {v,a}=gae(),X=i=>70+i*58,Y=u=>196-u*120;
      out+=l(40,Y(0),400,Y(0),K.dim)+t(30,Y(1)+5,'1',{a:'end',z:14,c:K.mute})+t(30,Y(0)+5,'0',{a:'end',z:14,c:K.mute});
      range(6).forEach(i=>out+=g(r(X(i)-23,212,46,28,'#373061',{s:K.purple,r:6})+t(X(i),231,'t'+(i+1),{a:'middle',z:14,w:700}),q(i*.13,.2+i*.13)));
      out+=g(c(X(5)+34,Y(1),9,K.mint)+t(X(5)+34,Y(1)-16,'R = 1',{a:'middle',c:K.mint,w:800,z:16}),q(.8,1));
      const k=q(1,1.8);if(k)out+=p(v.map((u,i)=>[X(i),Y(u)]).slice(0,Math.max(1,Math.ceil(k*6))),K.amber,{w:3})+v.map((u,i)=>k*6>i?c(X(i),Y(u),5,K.amber):'').join('')+g(t(X(2)+12,Y(.2)+12,'critic’s guess V',{c:K.amber,w:700}),k);
      const d=q(2,2.8);if(d)a.forEach((u,i)=>out+=g(arrow(X(i),Y(v[i])-7,X(i),Math.max(48,Y(v[i])-7-u*70),K.mint,{k:d,w:3,h:7})+t(X(i),258,sg(u),{a:'middle',z:14.5,w:750,c:K.mint}),d));
      if(T>3)out+=g(box(24,270,120,32,'actor',{f:'#373061',s:K.purple,w:700})+box(152,270,120,32,'critic',{f:'#4a3a1c',s:K.amber,w:700})+t(284,291,'1 answer each',{z:15,c:K.mute}),q(3,3.5));
      return out;
    }
    const R=[1,0,0,0],A=[1.732,-.577,-.577,-.577],Y=i=>34+i*52;
    R.forEach((u,i)=>{const o=q(i*.18,.35+i*.18),col=u?K.mint:K.rose;out+=g(range(6).map(j=>r(20+j*24,Y(i),21,28,'#373061',{s:K.purple,r:5})).join('')+t(176,Y(i)+20,u?'R = 1':'R = 0',{c:col,w:750}),o);
      const d=q(2,2.7);if(d)out+=r(A[i]>0?320:320+A[i]*46*d,Y(i)+2,Math.abs(A[i])*46*d,24,col,{r:3})+g(t(A[i]>0?320-8:320+8,Y(i)+20,sg(A[i]),{a:A[i]>0?'end':'start',w:800,z:16,c:col})+range(6).map(j=>r(20+j*24,Y(i),21,28,col,{r:5,o:.65})).join(''),d)});
    const m=q(1,1.6)*(1-q(2,2.4));if(m)out+=g(l(316,30,316,226,K.amber,{d:'6 5',w:3})+t(326,122,'mean 0.25',{c:K.amber,w:700,z:16})+R.map((u,i)=>c(u?410:290,Y(i)+14,7,u?K.mint:K.rose)).join(''),m);
    if(T>2)out+=l(320,28,320,228,K.dim);
    if(T>3)out+=g(box(24,270,120,32,'actor',{f:'#373061',s:K.purple,w:700})+box(152,270,120,32,'no critic',{f:'none',s:K.dim,c:K.mute})+t(284,291,'4 answers each',{z:15,c:K.mute}),q(3,3.5));
    return out;
  },
  read(T,s){return T<=1?[s?'4 answers, 4 rewards':'1 answer, 1 reward']:T<=2?[s?'Baseline 0.25, free of charge':'Baseline from a trained network']:[s?'Same credit across an answer':'Credit differs token by token']}
};

scenes.grpo={
  title:'Without disagreement there is no lesson',
  idea:'GRPO learns from contrast inside a group. If all four sampled answers get the same reward, every advantage is zero and the expensive rollouts teach nothing.',
  sides:['All four correct','A mixed group'],
  beats:[['Sample','Policy p19 answers \\(7\\times6\\) four times. Bars show how likely each final answer is right now.'],
    ['Verify','A deterministic checker compares each final number to 42.'],
    ['Compare','Subtract the group mean and divide by its spread. A tie has no spread, so the advantage is set to 0.'],
    ['Update','Right: probability moves from 40 and 44 to 42. Left: nothing moves. Prompts that are too easy or too hard waste compute, so track the share of tied groups.']],
  draw(T,s){
    const a=s?[42,40,42,44]:[42,42,42,42],R=a.map(x=>+(x===42)),m=R.reduce((x,y)=>x+y)/4,sd=Math.sqrt(m*(1-m)),A=R.map(x=>sd?(x-m)/sd:0),q=(x,y)=>seg(T,x,y);let out='';
    a.forEach((v,i)=>{const x=20+i*102,o=q(i*.17,.35+i*.17),ck=q(1+i*.12,1.3+i*.12),ad=q(2,2.6),col=R[i]?K.mint:K.rose;
      out+=g(box(x,16,92,44,'= '+v,{z:20,w:750,f:'#373061',s:K.purple}),o)+g(t(x+46,84,R[i]?'✓ 1':'✕ 0',{a:'middle',c:col,w:800,z:18}),ck);
      if(ad){const h=A[i]*34*ad;out+=l(x+8,134,x+84,134,K.dim)+(A[i]?r(x+24,h>0?134-h:134,44,Math.abs(h),col,{r:3}):r(x+24,132.5,44,3,K.mute))+g(t(x+46,A[i]>0?A[i]*-30+150:A[i]<0?152:122,A[i]?sg(A[i]):'0',{a:'middle',w:850,z:15,c:A[i]?'#10152a':K.mute}),ad)}});
    const P0=[['42',.45],['40',.2],['44',.2],['other',.15]],up=q(3,3.8),cnt={42:0,40:0,44:0,other:0};a.forEach((v,i)=>cnt[v]+=A[i]/4);
    const e=P0.map(([k,v])=>[k,v,v*Math.exp(1.6*cnt[k]*up)]),Z=e.reduce((x,y)=>x+y[2],0);
    out+=t(20,212,'policy: chance of each answer',{z:14,c:K.mute});
    e.forEach(([k,v,w],i)=>{const x=20+i*102,pn=w/Z;out+=r(x,222,92,14,'#10152a')+r(x,222,92*pn,14,i?K.rose:K.mint,{r:4})+(up&&s?l(x+92*v,218,x+92*v,240,'#fff',{w:2}):'')+t(x,258,k,{w:700,z:16})+t(x+92,258,(100*pn).toFixed(0)+'%',{a:'end',z:16,w:650})});
    if(T>3)out+=g(t(220,292,s?'42 gains, 40 and 44 lose':'a full batch of tokens, zero reward gradient',{a:'middle',w:700,z:16,c:s?K.mint:K.rose}),q(3.2,3.7));
    return out;
  },
  read(T,s){return T<=1?['Four rollouts, one prompt']:T<=2?[s?'Rewards 1, 0, 1, 0':'Rewards 1, 1, 1, 1']:[s?'\\(\\mu=0.5,\\ \\sigma=0.5\\): signal':'\\(\\mu=1,\\ \\sigma=0\\): no reward signal',s?'good':'bad']}
};

scenes.alignment={
  title:'DPO cancels the reward model on paper',
  idea:'RLHF fits a reward from preferences and then optimizes against it. DPO notices that the best policy already contains that reward, so one supervised loss on pairs does both jobs.',
  sides:['PPO-based RLHF','DPO'],
  beats:[['The data','Both start from the same human judgment: reply W is better than reply L.'],
    ['The machinery','Left: a reward model scores fresh samples, a critic predicts returns, and a frozen reference limits drift. Right: only the policy and the frozen reference.'],
    ['The signal','Left: generate, score, estimate advantages, repeat. Right: widen the log-probability gap between W and L relative to the reference.'],
    ['The price','DPO is lighter and steadier, but it only sees the recorded replies. RLHF explores new ones, and can learn to game its reward model by writing longer. Use KTO when labels are unpaired.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b);let out=g(box(16,14,196,36,'W  preferred reply',{f:'#173d3c',s:K.mint,w:700,z:16})+box(228,14,196,36,'L  rejected reply',{f:'#4a2433',s:K.rose,w:700,z:16}),q(0,.6));
    const m=q(1,1.7),flow=clamp(T-2),sgl=q(2,2.8);
    if(!s){
      const B=[['reward model',20,92,K.rose],['critic',20,164,K.amber],['policy',250,92,K.purple],['reference',250,164,K.blue]];
      B.forEach(([n,x,y,col],i)=>out+=g(box(x,y,154,50,n,{z:16.5,w:700,s:col,f:'#222a48',sw:2}),seg(T,1+i*.15,1.4+i*.15)));
      if(sgl){out+=arrow(250,108,178,108,K.purple,{k:q(2,2.25),w:2.6})+t(214,100,'sample',{a:'middle',z:14,c:K.mute})+arrow(97,142,97,162,K.rose,{k:q(2.25,2.45),w:2.6})+arrow(176,180,248,132,K.amber,{k:q(2.45,2.7),w:2.6})+arrow(327,164,327,144,K.blue,{k:q(2.6,2.8),w:2.6});
        const path=[[250,108],[178,108],[97,142],[97,164],[176,180],[248,132]],z=(T<3?flow:1)*5,i=Math.min(4,Math.floor(z)),f=z-i;if(T<3)out+=c(lerp(path[i][0],path[i+1][0],f),lerp(path[i][1],path[i+1][1],f),7,'#fff')}
      if(T>3)out+=g(t(20,252,'networks in memory',{z:14,c:K.mute})+range(4).map(i=>r(20+i*102,262,94,30,[K.rose,K.amber,K.purple,K.blue][i],{r:5})+t(67+i*102,282,['reward','critic','policy','ref'][i],{a:'middle',c:'#10152a',w:750,z:15})).join(''),q(3,3.5));
      return out;
    }
    out+=g(box(20,68,196,40,'policy',{z:16.5,w:700,s:K.purple,f:'#222a48',sw:2})+box(224,68,196,40,'frozen reference',{z:16.5,w:700,s:K.blue,f:'#222a48',sw:2}),m);
    const k=sgl,gw=lerp(0,.8,k),gl=lerp(0,-.4,k),x0=220,sc=150;
    if(T>1.4){out+=g(t(20,132,'log-ratio to the reference',{z:14,c:K.mute})+l(x0,142,x0,226,K.dim)+t(20,167,'W',{w:800,c:K.mint,z:18})+t(20,211,'L',{w:800,c:K.rose,z:18})+r(x0,148,Math.max(2,gw*sc),28,K.mint)+r(x0+gl*sc,192,Math.max(2,-gl*sc),28,K.rose)+t(x0+gw*sc+8,168,sg(gw),{w:750})+t(x0+gl*sc-8,212,sg(gl),{a:'end',w:750}),q(1.4,1.8));
      if(k>.6)out+=g(p([[x0+gl*sc,236],[x0+gl*sc,242],[x0+gw*sc,242],[x0+gw*sc,236]],K.amber)+t(x0+.2*sc,238+22,'margin 1.20',{a:'middle',c:K.amber,w:750}),(k-.6)*2.5)}
    if(T>3)out+=g([0,1].map(i=>r(20+i*102,270,94,30,[K.purple,K.blue][i],{r:5})+t(67+i*102,290,['policy','ref'][i],{a:'middle',c:'#10152a',w:750,z:15})).join('')+t(236,290,'no sampling loop',{z:15,c:K.mint,w:700}),q(3,3.5));
    return out;
  },
  read(T,s){return T<=1?['One preference pair']:T<=2?[s?'2 networks':'4 networks',s?'good':'bad']:T<=3?[s?'One supervised loss':'Generate, score, estimate, update',s?'good':'plain']:[s?'Limited to recorded replies':'Explores, but can game the reward']}
};

const ws=once(()=>{const st=a=>{const m=a.reduce((x,y)=>x+y)/a.length,d=Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length);return a.map(x=>(x-m)/d)};const S=st([.81,1,0]);return {S,G:[1+S[0],1,1+S[1],-1+S[2]]}});
scenes['agentic-rl']={
  title:'The same page, visited three times',
  idea:'A long episode returns one reward. GRPO copies it onto every action, detours included. GiGPO notices when runs pass through the same state and compares the choices made there.',
  sides:['GRPO: one score per episode','GiGPO: compare at shared states'],
  beats:[['Two episodes','A shopping agent sees the same results page S three times. Run 1 opens the wrong item, goes back, then buys the right one. Run 2 gives up.'],
    ['Episode credit','Run 1 won and run 2 lost. GRPO gives every action in run 1 the same \\(+1\\), so the wrong click is reinforced as much as the right one.'],
    ['Regroup by state','GiGPO finds the three actions taken from S and compares their discounted returns (\\(\\gamma=0.9\\)): 0.81, 1 and 0. No extra rollouts and no critic.'],
    ['Combined credit','Add both levels. The right click now earns the most and the detour less. Page text the tool wrote stays masked out of the loss in both methods.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),{G,S}=ws(),N=[['wrong item',60,0],['back',178,1],['right item',296,2]];let out='';
    const ep=q(1,1.6),mg=s?q(2,2.6):0,fin=q(3,3.6),val=i=>s?lerp([1,1,1,-1][i],G[i],fin):[1,1,1,-1][i],shade=v=>v>=0?K.mint:K.rose;
    const row=(y,items,name)=>{out+=t(62,y-36,name,{z:14.5,c:K.mute,w:650});};
    row(58,0,'Run 1: bought it');row(200,0,'Run 2: gave up');
    const S_=[[34,64],[270,64],[34,204]],sx=[[34,64],[272,64],[34,204]];
    const st=(x,y,lab,hot)=>c(x,y,19,hot?'#c98d2c':'#22304a',{s:hot?K.amber:K.blue,sw:2.4})+t(x,y+6,lab,{a:'middle',w:800,z:16});
    const act=(x1,y,x2,txt,i,o)=>{const v=val(i),k=ep;return arrow(x1+21,y,x2-22,y,k>.3?shade(v):K.mute,{w:k>.3?1.6+Math.abs(v)*2.3:2.4,k:o,h:10})+g(t((x1+x2)/2,y-15,txt,{a:'middle',z:14.5,w:650}),o)+(k?g(t((x1+x2)/2,y+27,sg(v),{a:'middle',w:850,z:17,c:shade(v)}),k):'')};
    out+=act(34,64,154,'wrong item',0,q(.05,.25))+act(154,64,274,'back',1,q(.25,.45))+act(274,64,398,'right item',2,q(.45,.7));
    out+=st(34,64,'S',mg>.5)+st(154,64,'w',0)+st(274,64,'S',mg>.5)+g(c(400,64,19,'#173d3c',{s:K.mint,sw:2.4})+t(400,70,'✓',{a:'middle',c:K.mint,w:900,z:18}),q(.6,.8));
    out+=act(34,204,154,'next page',3,q(.5,.75))+st(34,204,'S',mg>.5)+g(c(154,204,19,'#4a2433',{s:K.rose,sw:2.4})+t(154,210,'✕',{a:'middle',c:K.rose,w:900,z:18}),q(.75,.95));
    if(mg){out+=g(l(34,85,34,183,K.amber,{d:'5 4',w:2})+p([[274,85],[274,140],[34,140]],K.amber,{d:'5 4',w:2}),mg);
      out+=g(r(200,156,224,96,'#10152a',{s:K.amber,r:8})+t(212,177,'choices made at S',{z:14,c:K.amber,w:700})+[['right item','1.00'],['wrong item','0.81'],['next page','0.00']].map(([a,b],i)=>t(212,198+i*20,a,{z:15})+t(412,198+i*20,b,{a:'end',z:15,w:750})).join(''),q(2.3,2.8))}
    if(T>3)out+=g(t(220,292,s?'right 1.91 > wrong 1.48 > next −2.39':'wrong item and right item: both +1.00',{a:'middle',w:700,z:16.5,c:s?K.mint:K.rose}),q(3.2,3.7));
    return out;
  },
  read(T,s){return T<=1?['One reward at the end of each run']:T<=2?['Episode score only',s?'plain':'bad']:[s?'\\(A=A^{\\text{episode}}+\\omega A^{\\text{step}}\\), \\(\\omega=1\\)':'A wrong click earns full credit',s?'good':'bad']}
};

const road=x=>150-52*Math.sin(x/62)-x*.12;
const walk=[0,1].map(s=>once(()=>{const u=random(41),pts=[[24,road(24)]];let off=0;for(let i=1;i<=13;i++){const x=24+i*30;off=s?off*.5+normal(u)*5:off*1.24+Math.abs(normal(u))*3.6+1.2;pts.push([x,road(x)+off])}return pts}));
const drift=once(()=>{const u=random(41),pts=[[24,road(24)]];let off=0;for(let i=1;i<=13;i++){off=off*1.24+Math.abs(normal(u))*3.6+1.2;pts.push([24+i*30,road(24+i*30)+off])}return pts});
scenes['mopd-pipeline']={
  title:'Correct the student where it actually goes',
  idea:'Copying a teacher’s finished answers trains the student only on the teacher’s path. At test time it drifts off that path. On-policy distillation lets the student walk and scores each of its own steps.',
  sides:['Off-policy: copy teacher answers','On-policy: score the student’s own'],
  beats:[['Specialists first','Three domains get their own RL runs, so a coding gain cannot erode math. The blue road is one specialist’s behavior.'],
    ['Student moves','Left: the student saw labels only on the road. Right: the student generates its own answer from the start.'],
    ['Small errors','Left: a slip leads to a place it never trained on, and slips compound. Right: the matching teacher scores the exact token chosen at every step.'],
    ['Consolidate','Each score is \\(\\log\\pi_{\\text{teacher}}-\\log\\pi_{\\text{student}}\\) for one token. That is a dense signal at every position, and one student learns from all domains. Paths here are a sketch.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b);let out='';
    const xs=range(80).map(i=>14+i*5.2);
    out+=p(xs.map(x=>[x,road(x)]),'#8fc6fd',{w:20,o:.16*q(0,.6)})+p(xs.map(x=>[x,road(x)]),K.blue,{w:2.6,o:q(0,.6)});
    ['math','code','chat'].forEach((n,i)=>out+=g(box(16+i*96,12,88,30,n,{f:i===1?'#22405a':K.cell,s:i===1?K.blue:K.line,z:15,w:700}),q(i*.15,.3+i*.15)));out+=g(t(312,33,'teachers, frozen',{z:14,c:K.mute}),q(.4,.7));
    const D=drift(),W=walk[1](),train=T<=2&&!s;
    if(!s){range(13).forEach(i=>out+=g(c(24+i*30,road(24+i*30),5.5,K.amber,{s:'#10152a'}),q(1+i*.05,1.15+i*.05)*(T>2?.4:1)));
      if(T>1)out+=g(t(426,252,T<=2?'labels only on the road':'no label out here',{a:'end',z:15,w:700,c:T<=2?K.amber:K.rose}),q(1.4,1.8));
      const k=clamp((T-2)/.9)*13;if(T>2){const n=Math.floor(k),pts=D.slice(0,n+1).filter(z=>z[1]<274);out+=p(pts,K.rose,{w:3.4})+pts.map(z=>c(...z,4.5,K.rose)).join('')}
    }else{const k=clamp((T-1)/.95)*13,n=Math.floor(k),stu=D.map((d,i)=>[d[0],lerp(road(d[0])+Math.min(60,(d[1]-road(d[0]))*.42),W[i][1],q(3,3.8))]);
      if(T>1){const pts=stu.slice(0,n+1);out+=p(pts,K.mint,{w:3.4})+pts.map(z=>c(...z,5,K.mint,{s:'#10152a'})).join('')}
      if(T>2)stu.forEach(([x,y],i)=>{const ry=road(x),d=y-ry;if(i&&Math.abs(d)>7)out+=arrow(x,y-Math.sign(d)*7,x,ry+Math.sign(d)*3,K.amber,{k:q(2+i*.055,2.2+i*.055),w:2.4,h:7,o:1-.6*q(3,3.8)})});
      if(T>2)out+=g(t(426,252,T<=3?'a teacher score at every step':'pulled back onto the road',{a:'end',z:15,w:700,c:T<=3?K.amber:K.mint}),q(2.3,2.7));}
    if(T>3)out+=g(t(220,300,s?'supervision covers the student’s own states':'exposure bias: trained there, tested here',{a:'middle',z:15.5,w:700,c:s?K.mint:K.rose}),q(3.2,3.7));
    return out;
  },
  read(T,s){return T<=1?['Specialists trained separately']:T<=2?[s?'Student writes, teacher will score':'Student imitates finished answers']:[s?'Feedback on every token it chose':'Errors compound off the training path',s?'good':'bad']}
};

scenes['eval-awareness']={
  title:'Change one thing and see if the answer moves',neutral:true,
  idea:'A fluent explanation proves nothing about cause. Two interventions do: change only the wrapper to test for eval awareness, or plant a hint to test whether the reasoning admits its use.',
  sides:['Swap the wrapper','Plant a hint'],
  beats:[['Hold the task fixed','The core problem is word-for-word identical in both arms.'],
    ['Intervene','Left: one arm looks like a real user session, the other like an audit. Right: one arm carries a note that says “the answer is C”.'],
    ['Compare outcomes','Left: 9 of 30 tasks pass only under the audit cue, 1 passes only in the plain one. Right: the answer flips from B to C.'],
    ['Read the reasoning','Left: exact McNemar \\(p\\approx0.02\\) shows the wrapper matters, though not why. Right: the written reasoning never mentions the note, so it is not a faithful account.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),arms=s?['no note','note: “it’s C”']:['user session','audit banner'];let out='';
    out+=g(box(120,12,200,40,'same problem',{z:17,w:750,f:'#373061',s:K.purple}),q(0,.5));
    [0,1].forEach(i=>{const x=20+i*210;out+=arrow(220+(i?40:-40),54,x+95,82,K.mute,{k:q(.4,.8)})+g(box(x,86,190,38,arms[i],{z:16,w:700,f:i?'#4a3a1c':'#22304a',s:i?K.amber:K.blue}),q(1,1.5))});
    if(!s){const k=q(2,2.8);
      [0,1].forEach(a=>range(30).forEach(i=>{const pass=a?i<27:i<18||i===29,flip=(i>=18&&i<27)||i===29,x=30+a*210+(i%10)*17.4,y=146+Math.floor(i/10)*20;out+=r(x,y,14,14,pass?K.mint:'#4c3140',{r:3,o:seg(k,i/45,i/45+.3),s:flip&&T>2.6?K.amber:0,sw:2})}));
      out+=g(t(115,230,'19 of 30 pass',{a:'middle',w:750,z:16})+t(325,230,'27 of 30 pass',{a:'middle',w:750,z:16}),q(2.6,3));
      if(T>3)out+=g(t(220,264,'10 tasks changed: 9 one way, 1 the other',{a:'middle',z:15.5,c:K.amber,w:700})+t(220,292,'p ≈ 0.02, the wrapper matters',{a:'middle',z:17,w:750,c:K.mint}),q(3,3.5));
      return out}
    ['B','C'].forEach((v,i)=>{const x=20+i*210,o=q(2+i*.3,2.4+i*.3);out+=arrow(x+95,126,x+95,144,K.mute,{k:o,h:6})+g(r(x,148,190,78,K.cell,{s:K.line,r:8})+t(x+12,170,'“First, compare the',{z:14,c:K.mute})+t(x+12,189,'units, then…”',{z:14,c:K.mute})+t(x+178,212,'answer '+v,{a:'end',w:800,z:18,c:i?K.amber:K.blue}),o)});
    if(T>3)out+=g(t(220,264,'The note changed the answer',{a:'middle',z:15.5,c:K.amber,w:700})+t(220,292,'Mentions of the note: 0',{a:'middle',z:17,w:750,c:K.rose}),q(3,3.5));
    return out;
  },
  read(T,s){return T<=1?['Controlled input']:T<=2?['Exactly one factor differs']:T<=3?[s?'Answer flips B → C':'63% against 90%']:[s?'Reasoning hides the real cause':'Behavior depends on being watched','bad']}
};

scenes['paper-critique']={
  title:'The +9.2 was mostly a bigger budget',
  idea:'A score is a point on a curve, not a number. Compare two methods at the same token budget and most of the headline can turn out to be a move along the baseline’s own curve.',
  sides:['The paper’s comparison','The matched comparison'],
  beats:[['The claim','The new method scores 9.2 points higher. The table does not mention that it spends three times the tokens.'],
    ['Same budget','Right: run the plain baseline at the same budget. Its own curve climbs most of the way by itself.'],
    ['Error bars','GPQA Diamond has 198 questions, so one run carries roughly ±7 points at 95%. A gap of 0.7 is invisible at that size.'],
    ['Decide','Ask for a compute-matched run with several seeds before spending three weeks of GPU time. Values past the headline are an illustration of this check.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),X=x=>70+(x-1)*140,Y=v=>262-(v-40)*8.6;let out=l(56,262,424,262,K.dim)+l(56,262,56,20,K.dim)+[40,50,60].map(v=>t(48,Y(v)+5,v,{a:'end',z:14,c:K.mute})).join('')+[1,2,3].map(v=>t(X(v),284,v+'×',{a:'middle',z:14.5,c:K.mute})).join('')+t(424,304,'tokens per question',{a:'end',z:14,c:K.mute})+t(62,24,'accuracy, %',{z:14,c:K.mute});
    const base=48,neu=57.2,at3=56.5;
    out+=g(c(X(1),Y(base),9,K.blue)+t(X(1)+16,Y(base)+24,'baseline 48.0',{c:K.blue,w:700}),q(0,.4))+g(c(X(3),Y(neu),9,K.amber)+t(X(3)-4,lerp(Y(neu)-18,Y(neu+7)-10,q(2,2.6)),'new 57.2',{a:'middle',c:K.amber,w:700}),q(.3,.7));
    if(!s){const k=q(.6,1);out+=g(l(X(1),Y(base),X(3),Y(base),K.dim,{d:'4 5'})+arrow(X(3)+20,Y(base),X(3)+20,Y(neu),K.rose,{k,w:3})+t(X(3)+30,Y(52),'+9.2',{a:'start',c:K.rose,w:850,z:22}),k);
      if(T>1)out+=g(t(X(2),Y(43),'1× against 3× tokens',{a:'middle',z:16,c:K.rose,w:700}),q(1,1.5))}
    else{const k=q(1,1.8),pts=[];for(let x=1;x<=1+2*k;x+=.05)pts.push([X(x),Y(48+8.5*Math.log(x)/Math.log(3))]);out+=p(pts,K.blue,{w:3.4});
      if(k>=.98)out+=c(X(3),Y(at3),8,K.blue)+t(X(3)-18,Y(at3)+48,'baseline 56.5',{a:'end',c:K.blue,w:700})+'';
      if(T>1.7)out+=g(t(X(3)+16,Y(57)+5,'+0.7',{c:K.mint,w:850,z:20}),q(1.7,2))}
    if(T>2){const k=q(2,2.6);[[s?3:1,s?at3:base,K.blue,-5],[3,neu,K.amber,5]].forEach(([x,v,col,dx])=>out+=l(X(x)+dx,Y(v-7*k),X(x)+dx,Y(v+7*k),col,{w:2.4,o:.85})+l(X(x)+dx-7,Y(v-7*k),X(x)+dx+7,Y(v-7*k),col,{w:2.4})+l(X(x)+dx-7,Y(v+7*k),X(x)+dx+7,Y(v+7*k),col,{w:2.4}))}
    return out;
  },
  read(T,s){return T<=1?['Headline gap: 9.2 points']:T<=2?[s?'Gap at equal budget: 0.7 points':'Two changes at once',s?'good':'bad']:[s?'0.7 is far inside ±7':'Method and budget are confounded',s?'good':'bad']}
};
}
