// Behavioral rounds. Each scene shows the decision that makes the story worth telling.
{
const {ink:K,t,r,c,l,p,g,arrow,box,seg,lerp,range,once,random,clamp}=V;

const tick=once(()=>{const u=random(7),o=[];range(8).forEach(k=>range(5).forEach(()=>o.push({k,rand:u()<.35})));return o});
scenes.disagreement={
  title:'Argue about the test, not the opinion',
  idea:'The disagreement ended when both people agreed on what a fair test looks like. The same tickets give a different answer once whole customers stay on one side of the split.',
  sides:['My split: shuffle the tickets','Our split: separate the customers'],
  beats:[['The dispute','40 tickets from 8 customers, one color each. I wanted to launch. My teammate worried about repeat customers.'],
    ['Split','Left: random tickets go to the test set. Right: two whole customers do.'],
    ['Check overlap','Ringed tickets come from customers the model has already seen. On the left, that is every ticket in the test set.'],
    ['Say it plainly','“My teammate was right. The gain disappeared on new customers, so I withdrew the recommendation.” The interviewer wants to hear what changed your mind.']],
  draw(T,s){
    const col=[K.amber,K.purple,K.blue,K.mint,K.rose,'#d9e27f','#f0a6e8','#e8e9f5'],q=(a,b)=>seg(T,a,b),D=tick(),mv=q(1,1.8),chk=q(2,2.6);let out='',a=0,b=0;
    const test=o=>s?o.k>=6:o.rand,seen=new Set(D.filter(o=>!test(o)).map(o=>o.k));
    out+=g(r(14,30,258,214,'#10152a',{s:K.line,r:10})+r(284,30,142,214,'#10152a',{s:K.line,r:10})+t(26,52,'train',{c:K.mute})+t(296,52,'test',{c:K.mute}),q(1,1.3));
    D.forEach((o,i)=>{const te=test(o),n=te?b++:a++,x0=50+(i%8)*48,y0=70+Math.floor(i/8)*36,x1=te?308+(n%4)*32:36+(n%7)*35.5,y1=te?78+Math.floor(n/4)*34:78+Math.floor(n/7)*34,x=lerp(x0,x1,mv),y=lerp(y0,y1,mv);
      out+=c(x,y,10,col[o.k],{o:q(i/60,.3+i/60)});if(te&&seen.has(o.k)&&chk)out+=c(x,y,14,'none',{s:'#fff',sw:2.4,o:chk})});
    const nt=D.filter(test).length,le=D.filter(o=>test(o)&&seen.has(o.k)).length;
    if(chk)out+=g(t(220,276,`${le} of ${nt} test tickets come from known customers`,{a:'middle',z:16,w:700,c:s?K.mint:K.rose}),chk);
    if(T>3)out+=g(t(220,300,s?'measures new customers':'measures memory',{a:'middle',z:15,c:K.mute}),q(3,3.4));
    return out;
  },
  read(T,s){return T<=2?['Same 40 tickets']:[s?'The gain disappears':'The new model looks better',s?'good':'bad']}
};

scenes['experiment-setback']={
  title:'Replace the slide before the talk',
  idea:'The credible move is to say exactly which claim died, and show the check that killed it. Rerunning both systems on unseen writers takes a four-point win down to noise.',
  sides:['The slide as written','The slide you can defend'],
  beats:[['The headline','Character error drops from 10% to 6% on random pages. The talk promises that gain for new writers.'],
    ['The discovery','The same writer IDs appear in training and test. The model had already seen this handwriting.'],
    ['Freeze and rescore','Lock both models and settings. Score them on the same unseen writers: 12.0% against 11.8%.'],
    ['Own it','“I owned the split. We cannot claim this gain for new writers.” Then describe the safeguard you added. The interval sketched here includes zero, as in the sample answer.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),Y=v=>232-v*13;let out=r(20,12,400,286,'#10152a',{s:K.line,r:10})+l(60,232,380,232,K.dim);
    const v=s?[lerp(10,12,q(2,2.8)),lerp(6,11.8,q(2,2.8))]:[10,6],k=q(0,.7),faded=s&&T>1&&T<=2.2;
    out+=t(40,40,s&&T>2?'Error on unseen writers':'Error on random pages',{z:17,w:700});
    [['baseline',110,K.blue],['ours',250,K.mint]].forEach(([n,x,col],i)=>out+=r(x,232-(232-Y(v[i]))*k,80,(232-Y(v[i]))*k,col,{r:5,o:faded?.45:1})+g(t(x+40,Y(v[i])-10,v[i].toFixed(1)+'%',{a:'middle',w:800,z:20}),k)+t(x+40,254,n,{a:'middle',c:K.mute}));
    if(!s){out+=g(t(220,284,'“40% fewer errors for new writers”',{a:'middle',z:17,w:750}),q(.5,1));if(T>1)out+=g(l(70,279,370,279,K.rose,{w:3.4}),q(1,1.5))+g(t(350,64,'unsupported',{a:'middle',w:800,z:16,c:K.rose}),q(1.4,1.8))}
    else{if(T>1&&T<=2.3)out+=g(t(220,284,'14 writer IDs on both sides'.replace('14 w','W'),{a:'middle',z:17,w:750,c:K.amber}),q(1,1.5)*(1-q(2,2.3)));
      if(T>2.4)out+=g(t(220,284,'difference 0.2 points, interval includes 0',{a:'middle',z:16,w:750,c:K.mint}),q(2.4,2.9))}
    return out;
  },
  read(T,s){return T<=1?['Claimed gain: 4 points']:T<=2?[s?'Overlap found, claim paused':'Claim still on the slide',s?'good':'bad']:[s?'Honest gain: 0.2 points':'A promise the data cannot keep',s?'good':'bad']}
};

scenes['coach-debug']={
  title:'Two errors expected, four computed',
  idea:'The lesson sticks when the learner predicts the answer first and then meets the surprise. Here two predictions silently turned into a two-by-two grid.',
  sides:['What the helper computed','What the learner predicted'],
  beats:[['Predict by hand','Predictions 3 and 5, targets 3 and 5. The learner says: “two errors, both zero.”'],
    ['Print the shape','Left: shapes `[2,1]` and `[2]` broadcast into a `[2,2]` grid. Right: two matching shapes pair up one to one.'],
    ['Meet the gap','The mean over the grid is 2, not 0. No exception was raised, which is why training only looked slow.'],
    ['Hand over','The learner aligns the shapes and writes the test. Proof of learning is that next week they find a new case without you.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),P=[3,5],Y=[3,5],go=q(1,1.8),res=q(2,2.6);let out='';
    const cell=(x,y,v,col,o=1)=>g(r(x,y,60,48,K.cell,{s:col,r:8,sw:2})+t(x+30,y+31,v,{a:'middle',w:800,z:21}),o);
    if(s){
      out+=t(70,42,'pred [2]',{a:'middle',z:15,c:K.purple,w:700})+t(190,42,'target [2]',{a:'middle',z:15,c:K.amber,w:700});
      [0,1].forEach(i=>{const y=60+i*72;out+=cell(40,y,P[i],K.purple,q(0,.4))+cell(160,y,Y[i],K.amber,q(.2,.6))+l(102,y+24,158,y+24,K.mint,{w:3,o:go})+arrow(224,y+24,286,y+24,K.mint,{k:go,w:3})+cell(292,y,0,K.mint,go)});
    }else{
      out+=t(70,42,'pred [2,1]',{a:'middle',z:15,c:K.purple,w:700})+t(262,42,'target [2]',{a:'middle',z:15,c:K.amber,w:700});
      [0,1].forEach(i=>out+=cell(40,122+i*62,P[i],K.purple,q(0,.4))+cell(196+i*72,52,Y[i],K.amber,q(.2,.6)));
      [0,1].forEach(i=>[0,1].forEach(j=>{const e=(P[i]-Y[j])**2,k=seg(T,1+(i*2+j)*.18,1.35+(i*2+j)*.18),bad=i!==j;out+=l(j?257:102,146+i*62,194+j*72,146+i*62,bad?K.rose:K.mint,{w:1.6,o:.5*k})+g(r(196+j*72,122+i*62,60,48,bad?'#4a2433':'#173d3c',{s:bad?K.rose:K.mint,r:8,sw:2})+t(226+j*72,153+i*62,e,{a:'middle',w:800,z:21}),k)}));
    }
    if(res)out+=g(t(220,268,s?'mean = (0 + 0) / 2 = 0':'mean = (0 + 4 + 4 + 0) / 4 = 2',{a:'middle',w:750,z:18,c:s?K.mint:K.rose}),res);
    if(T>3)out+=g(t(220,297,s?'assert pred.shape == target.shape':'nothing crashed, so nobody looked',{a:'middle',z:15,m:s,c:s?K.amber:K.mute}),q(3,3.5));
    return out;
  },
  read(T,s){return T<=1?['Perfect predictions, by eye']:T<=2?[s?'2 paired errors':'4 crossed errors',s?'good':'bad']:[s?'Loss 0, as predicted':'Loss 2 on a perfect model',s?'good':'bad']}
};

scenes['unclear-brief']={
  title:'A deadline that moves is never missed',
  idea:'“Late” has to mean something before anyone models it. If the deadline follows the latest estimate, the worst parcels quietly become on time.',
  sides:['Late compared with the latest ETA','Late compared with the checkout promise'],
  beats:[['Checkout','The customer is promised delivery by 15:00. The flag marks the deadline each definition uses.'],
    ['Delay','The van falls behind and the system revises its estimate to 17:00. On the left the flag moves with it.'],
    ['Delivery','The parcel arrives at 16:00. The customer waited an hour past the promise.'],
    ['The question to ask','“Which decision will this change this week?” Here dispatch can reroute 20 parcels each morning, so freeze the promise and rank by the risk of missing it.']],
  draw(T,s){
    const X=h=>36+(h-12)*62,q=(a,b)=>seg(T,a,b),y=176,flag=s?15:lerp(15,17,q(1,1.8)),van=T<=1?lerp(12,13,q(0,1)):T<=2?lerp(13,14,q(1,2)):lerp(14,16,q(2,2.8));let out=l(24,y,420,y,K.dim,{w:4})+[12,13,14,15,16,17,18].map(h=>l(X(h),y-5,X(h),y+5,K.mute)+t(X(h),y+28,h+':00',{a:'middle',z:14,c:K.mute})).join('');
    out+=l(X(12),y,X(van),y,K.blue,{w:5});
    const late=van>15;if(late)out+=l(X(15),y,X(Math.min(van,s?van:15)),y,K.rose,{w:7});
    out+=l(X(flag),y,X(flag),68,s?K.mint:K.amber,{w:3})+p([[X(flag),68],[X(flag)+58,84],[X(flag),100]],s?K.mint:K.amber,{f:s?K.mint:K.amber,close:1})+t(X(flag)-8,62,s?'promise':'latest ETA',{a:'end',w:700,c:s?K.mint:K.amber,z:16});
    if(!s&&T>1)out+=g(l(X(15),y,X(15),88,K.dim,{d:'5 5',w:2}),q(1,1.4));
    out+=g(r(X(van)-26,y-40,38,28,K.blue,{r:5})+r(X(van)+13,y-32,15,20,K.blue,{r:4})+c(X(van)-14,y-9,6.5,'#10152a',{s:'#fff',sw:2})+c(X(van)+13,y-9,6.5,'#10152a',{s:'#fff',sw:2}),1);
    if(T>2.6)out+=g(box(90,232,260,46,s?'LATE by 1 hour':'ON TIME, 1 hour early',{f:s?'#4a2433':'#173d3c',s:s?K.rose:K.mint,z:19,w:800}),q(2.6,3));
    return out;
  },
  read(T,s){return T<=1?['Promised by 15:00']:T<=2?[s?'Promise stays at 15:00':'Deadline slides to 17:00',s?'good':'bad']:[s?'The label matches the customer’s day':'The late parcel disappears from the data',s?'good':'bad']}
};

scenes['release-guard']={
  title:'The average went down, one group went up',
  idea:'A headline metric is a weighted average, so a large group’s small win can hide a small group’s large loss. Width shows how many clips each group contributes.',
  sides:['The dashboard number','The same number, opened up'],
  beats:[['Good news','Overall word error falls from 12% to 10%. The launch announcement is scheduled.'],
    ['Open it','Split the clips by language variety. Width is share of clips (10% for this variety, assumed here) and height is error.'],
    ['New model','The wide bar drops by about 3 points. The narrow one rises from 14% to 22%.'],
    ['Decide','Hold the launch, since the group cannot be routed around at serving time. Say what would change your mind: more than 12 speakers and a rule agreed in advance.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),Y=v=>244-v*9,open=s?q(1,1.7):0,sw=s?q(2,2.8):q(.4,1);let out=l(30,244,416,244,K.dim)+[0,10,20].map(v=>t(26,Y(v)+5,v,{a:'end',z:14,c:K.mute})+l(32,Y(v),416,Y(v),K.line,{w:1})).join('');
    const maj=lerp(12,lerp(11.78,8.67,sw),open),min=lerp(12,lerp(14,22,sw),open),all=lerp(12,10,sw);
    if(!s||open<.02){const h=s?12:all;out+=r(44,Y(h),364,244-Y(h),K.blue,{r:4})+t(226,Y(h)+44,h.toFixed(1)+'%',{a:'middle',w:850,z:28,c:'#10152a'})+t(226,268,'all clips',{a:'middle',c:K.mute})}
    else{const g0=open*10;out+=r(44,Y(maj),326,244-Y(maj),K.mint,{r:4})+r(370+g0,Y(min),36,244-Y(min),K.rose,{r:4})+t(207,Y(maj)+40,maj.toFixed(1)+'%',{a:'middle',w:850,z:26,o:open,c:'#10152a'})+t(388+g0,Y(min)-10,min.toFixed(0)+'%',{a:'middle',w:800,z:20,o:open,c:K.rose})+t(207,268,'everyone else',{a:'middle',c:K.mute})+t(416,268,'this variety',{a:'end',c:K.rose,z:15});
      if(sw>.02)out+=l(44,Y(11.78),370,Y(11.78),'#fff',{d:'4 4',o:.7})+l(370+g0,Y(14),406+g0,Y(14),'#fff',{d:'4 4',o:.9})}
    if(T>3)out+=g(t(220,298,s?'+8 points for one group: hold':'−2 points overall: ship?',{a:'middle',w:750,z:17,c:s?K.mint:K.rose}),q(3,3.4));
    else if(!s)out+=l(44,Y(12),408,Y(12),'#fff',{d:'4 4',o:.7});
    return out;
  },
  read(T,s){return T<=1?[s?'Overall 12%, before':'12% → 10% overall']:T<=2?[s?'Two groups, two error rates':'One number, no groups',s?'good':'bad']:[s?'0.9 × 8.67 + 0.1 × 22 = 10.0':'The harm is invisible here',s?'good':'bad']}
};

scenes['exec-brief']={
  title:'Ask in the first ten seconds',
  idea:'You have one minute and the listener needs a decision. Put the ask first, so that if the meeting cuts you off, the important sentence has already been heard.',
  sides:['Explain, then ask','Ask, then support'],
  beats:[['Start the clock','Each block is part of a 60-second answer. Left opens with architecture. Right opens with the request.'],
    ['Cut off at 0:25','The finance lead has to leave. Left: the request never came. Right: the amount, the cap and the reason are already out.'],
    ['Size the ask','Areas are dollars per month. A full launch costs about $60,000. A 5% pilot costs about $3,000, capped at $4,000.'],
    ['Say what you do not know','“Offline ranking improved. We do not yet know if people finish more searches. The pilot will tell us by the next budget review.”']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b),B=s?[['ask',10,K.mint],['cost',12,K.blue],['why',13,K.purple],['unknowns',13,K.amber],['next',12,K.dim]]:[['model',16,K.purple],['metric',16,K.purple],['cost',12,K.blue],['risk',8,K.amber],['ask',8,K.mint]],X=v=>20+v*6.66,now=T<=1?25*clamp(T):25,cut=q(1,1.4);let out=t(20,30,'60-second answer',{z:14,c:K.mute}),a=0;
    B.forEach(([n,d,col])=>{const heard=now>=a+d-.01,part=clamp((now-a)/d);out+=r(X(a)+1,42,d*6.66-2,48,'#232b48',{r:5})+r(X(a)+1,42,Math.max(0,(d*6.66-2)*part),48,col,{r:5})+t(X(a+d/2),72,n,{a:'middle',z:14,w:750,c:part>.45?(col===K.dim?K.text:'#10152a'):K.mute});a+=d});
    if(cut)out+=g(l(X(25),32,X(25),104,K.rose,{w:3})+t(X(25)+8,114,'0:25, meeting ends',{z:14.5,c:K.rose,w:700}),cut);else out+=l(X(now),36,X(now),98,'#fff',{w:2});
    if(cut)out+=g(t(20,140,s?'Heard: a $4,000 trial, and why':'Heard: how a reranker works',{w:750,z:17,c:s?K.mint:K.rose}),cut);
    const m=q(2,2.8);if(m){const S=126,sm=S*Math.sqrt(3/60);
      if(!s)out+=g(r(40,160,S*m,S*m,K.rose,{r:5})+(m>.8?t(40+S/2,220,'$60,000',{a:'middle',w:850,z:21,c:'#10152a'})+t(40+S/2,240,'per month',{a:'middle',z:14,c:'#10152a'}):'')+t(190,216,'full launch,',{z:16})+t(190,238,'benefit unproven',{z:16,c:K.mute}),m);
      else out+=g(r(40,160,S,S,'none',{s:K.dim,d:'5 5'})+r(40,160+S-sm,sm*m,sm,K.mint,{r:3})+t(190,204,'$3,000 pilot',{w:800,z:19,c:K.mint})+t(190,228,'5% of searches',{z:16})+t(190,250,'hard cap $4,000',{z:16,c:K.mute}),m)}
    return out;
  },
  read(T,s){return T<=1?['The first 25 seconds']:T<=2?[s?'Decision possible at 0:25':'No request made yet',s?'good':'bad']:[s?'20× cheaper way to learn':'A big bet on an offline score',s?'good':'bad']}
};
}
