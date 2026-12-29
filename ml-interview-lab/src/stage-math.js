// Foundations and coding scenes. Simulations run in the page with fixed seeds.
{
const {ink:K,t,r,c,l,p,g,arrow,box,camera,seg,lerp,range,once,random,normal,clamp}=V;

scenes.nucleus={
  title:'The cutoff follows the model’s confidence',neutral:true,
  idea:'Top-\\(p\\) fixes how much probability to keep. The number of tokens then adapts to each context, which a fixed top-\\(k\\) cannot do.',
  sides:['Confident: “The capital of France is…”','Uncertain: “She painted the door…”'],
  beats:[['Rank','Sort the vocabulary by probability. The same sampler has to handle a sharp distribution and a flat one.'],
    ['Pour','Add tokens from the largest down until the tank reaches \\(p=0.90\\). The token that crosses the line stays in.'],
    ['Cut','Drop everything after the crossing token and rescale the rest to 100%. One token survives on the left and five on the right.'],
    ['Versus top-k','A fixed \\(k=3\\) would let in two junk tokens on the left and throw away a third of the plausible mass on the right.']],
  D:[[.92,.04,.02,.01,.006,.004],[.26,.22,.18,.15,.11,.08]],
  W:[['Paris','the','a','Lyon','in','now'],['blue','quietly','red','green','again','shut']],
  draw(T,s){
    const D=this.D[s],grow=seg(T,0,.9),cut=seg(T,2,2.6),k3=seg(T,3,3.7);
    const before=D.map((_,i)=>D.slice(0,i).reduce((a,b)=>a+b,0)),keep=D.map((_,i)=>before[i]<.9),mass=D.reduce((a,v,i)=>a+(keep[i]?v:0),0);
    let out=l(16,246,326,246,K.line);
    D.forEach((v,i)=>{
      const x=20+i*52,on=keep[i],w=lerp(v,on?v/mass:v,cut),h=w*195*grow,col=on?(s?K.mint:K.amber):K.dim;
      out+=g(r(x,246-h,40,h,cut>0?col:[K.amber,K.purple,K.blue,K.mint,K.rose,K.dim][i]),on?1:1-.7*cut);
      out+=t(x+20,240-h,(100*w).toFixed(w<.0095?1:0)+'%',{a:'middle',z:14,o:grow*(on?1:1-.5*cut),c:K.text})+t(x+20,265,this.W[s][i],{a:'middle',z:14,c:on||!cut?K.text:K.mute});
    });
    out+=r(364,51,48,195,'#10152a',{s:K.line});
    D.forEach((v,i)=>{
      const a=1+i*.15,q=seg(T,a,a+.15);if(!q||(!keep[i]))return;
      out+=r(365,246-(before[i]+v*q)*195,46,v*195*q,[K.amber,K.purple,K.blue,K.mint,K.rose,K.dim][i],{r:1});
    });
    out+=l(352,246-.9*195,422,246-.9*195,'#fff',{d:'5 4',w:2,o:seg(T,.7,1)})+t(388,38,'p = 0.90',{a:'middle',z:14,o:seg(T,.7,1)});
    if(k3){const drop=D.slice(3).reduce((a,b)=>a+b,0);
      out+=g(p([[18,276],[18,284],[166,284],[166,276]],K.rose)+t(18,303,s?`top-3 discards ${(drop*100).toFixed(0)}% of the mass`:'top-3 keeps 2 tokens nobody needs',{c:K.rose,z:14.5}),k3);}
    return out;
  },
  read(T,s){return T<=1?['Six candidates, ranked']:T<=2?['Kept so far: '+(s?Math.min(5,Math.ceil((T-1)/.15)):1)+(s?' tokens':' token')]:[s?'Nucleus size 5':'Nucleus size 1','good']}
};

const blobs=once(()=>{const u=random(8),o=[];[[92,80],[112,226],[338,150]].forEach(([x,y],b)=>range(13).forEach(()=>o.push([x+normal(u)*21,y+normal(u)*21,b])));return o});
const lloyd=s=>{
  const P=blobs(),steps=[];let C=s?[[70,60],[128,250],[362,132]]:[[70,60],[322,118],[352,186]];
  const near=(q,C)=>C.reduce((b,z,i)=>{const d=(q[0]-z[0])**2+(q[1]-z[1])**2;return d<b[0]?[d,i]:b},[1e9,0]);
  for(let i=0;i<14;i++){
    const A=P.map(q=>near(q,C)[1]),cost=P.reduce((a,q,j)=>a+(q[0]-C[A[j]][0])**2+(q[1]-C[A[j]][1])**2,0);
    const N=C.map((z,k)=>{const M=P.filter((_,j)=>A[j]===k);return M.length?[M.reduce((a,q)=>a+q[0],0)/M.length,M.reduce((a,q)=>a+q[1],0)/M.length]:z});
    steps.push({C,A,cost,N});if(N.every((z,k)=>Math.hypot(z[0]-C[k][0],z[1]-C[k][1])<.01))break;C=N;
  }
  return steps;
};
const runs=[once(()=>lloyd(0)),once(()=>lloyd(1))];
scenes.kmeans={
  title:'The same algorithm, trapped by its first guess',
  idea:'Each step can only lower the total squared distance. Lloyd’s algorithm therefore always stops, though it may stop in the wrong place.',
  sides:['Two seeds land in one zone','k-means++ spreads the seeds'],
  beats:[['Seed','Same 39 pickup points, same three depots. Only the starting positions differ.'],
    ['Assign','Freeze the depots. Every point joins its nearest one, so no point can get more expensive.'],
    ['Move','Freeze the groups. Each depot slides to its group’s mean, the point that minimizes squared distance.'],
    ['Repeat','Alternate until nothing changes. On the left, two depots split one zone while the third covers two.'],
    ['Compare','Both runs have converged. The left one is a local optimum, so pick the seeds well and keep the cheapest of several restarts.']],
  draw(T,s){
    const S=runs[s](),P=blobs(),col=[K.amber,K.blue,K.purple],last=S.length-1;
    let k=0,move=0,assign=seg(T,1,1.7);
    if(T>2){k=0;move=seg(T,2,2.8)}
    if(T>3){const q=clamp((T-3)/.9)*last;k=Math.min(last,Math.floor(q));move=k===last?0:V.ease(q-k);if(k===0)move=1;}
    const st=S[k],C=st.C.map((z,i)=>[lerp(z[0],st.N[i][0],move),lerp(z[1],st.N[i][1],move)]);
    const A=T>3&&move>=.5&&k<last?S[k+1].A:st.A;
    let out='';
    if(assign)for(let x=0;x<44;x+=2)for(let y=0;y<31;y+=2){const X=x*10+10,Y=y*10+10;let b=0,d=1e9;C.forEach((z,i)=>{const e=(X-z[0])**2+(Y-z[1])**2;if(e<d){d=e;b=i}});out+=`<rect x="${x*10}" y="${y*10}" width="20" height="20" fill="${col[b]}" opacity="${(.1*assign).toFixed(3)}"/>`}
    P.forEach((q,i)=>{if(assign)out+=l(q[0],q[1],lerp(q[0],C[A[i]][0],assign),lerp(q[1],C[A[i]][1],assign),col[A[i]],{w:1.2,o:.5})});
    P.forEach((q,i)=>out+=c(q[0],q[1],4.6,assign>.5?col[A[i]]:'#c6cce8'));
    C.forEach((z,i)=>out+=g(r(z[0]-10,z[1]-10,20,20,col[i],{s:'#fff',sw:2.5,r:5}),seg(T,0,.6)));
    const v=seg(T,4,4.6);
    if(v)out+=s?g(t(220,292,'One depot per zone',{a:'middle',c:K.mint,w:700,z:16}),v):g(t(220,292,'Stuck: neither step can improve this',{a:'middle',c:K.rose,w:700,z:16}),v);
    return out;
  },
  read(T,s){const S=runs[s](),k=T<=3?(T>=3?1:0):Math.min(S.length-1,Math.round((T-3)/.9*(S.length-1)));return ['Total squared distance: '+Math.round(S[Math.min(k,S.length-1)].cost).toLocaleString('en-US'),T>=4?(s?'good':'bad'):'plain']}
};

scenes.uniform={
  title:'A tent is a square seen edge-on',neutral:true,spin:true,
  idea:'Every pair of waits is one point in a flat unit square. The density of \\(X+Y=s\\) is how much of the square’s diagonal slice survives, which explains why it rises and then falls.',
  sides:['All pairs of waits (drag to rotate)','What the slice traces out'],
  beats:[['Slice at 0.5','Every pair on the gold line sums to 0.5 s. The line spans \\(x\\in[0,0.5]\\), so the density is 0.5.'],
    ['Widest at 1','At \\(s=1\\) the slice runs corner to corner. This is the peak of the tent.'],
    ['Shrink again','Past 1 s the corners run out: \\(x\\) must be at least \\(s-1\\). The slice shortens as fast as it grew.'],
    ['Tail','\\(P(Z>1.5)\\) is an area, the leftover corner \\(0.5^2/2=0.125\\). The density at 1.5 is a height, 0.5. Mixing them up is the classic slip.']],
  at:T=>T<1?.5*V.ease(clamp(T)):T<2?lerp(.5,1,seg(T,1,2)):lerp(1,1.5,seg(T,2,3)),
  draw(T,s,v){
    const z=this.at(T),tail=seg(T,3,3.7);
    if(!s){
      const P=camera(-.72+v.yaw,.62+v.pitch,196,220,176),q=(x,y,h)=>P([x-.5,h,.5-y]).slice(0,2),H=.42;
      const poly=(pts,f,st,o)=>p(pts,st||'none',{f,close:1,w:1.4,o});
      let out=poly([q(0,0,0),q(1,0,0),q(1,1,0),q(0,1,0)],'#202744',K.line);
      const lo=Math.max(0,z-1),hi=Math.min(1,z);
      const low=z<=1?[[0,0],[z,0],[0,z]]:[[0,0],[1,0],[1,z-1],[z-1,1],[0,1]];
      out+=poly(low.map(([x,y])=>q(x,y,0)),K.purple,'none',.35);
      if(tail)out+=poly([[1,z-1],[1,1],[z-1,1]].map(([x,y])=>q(x,y,0)),K.rose,K.rose,.8*tail);
      out+=poly([q(lo,z-lo,0),q(hi,z-hi,0),q(hi,z-hi,H),q(lo,z-lo,H)],K.amber,K.amber,.55);
      out+=p([q(lo,z-lo,0),q(hi,z-hi,0)],K.amber,{w:5});
      const a=q(1.08,-.02,0),b=q(-.02,1.08,0),o=q(-.05,-.05,0);
      out+=arrow(...q(0,0,0),...q(1.14,0,0),K.blue,{w:1.5})+arrow(...q(0,0,0),...q(0,1.14,0),K.blue,{w:1.5});
      out+=t(...q(1.26,-.02,0),'x',{a:'middle',c:K.blue,w:700})+t(...q(-.02,1.26,0),'y',{a:'middle',c:K.blue,w:700});
      out+=t(14,26,`x + y = ${z.toFixed(2)}`,{c:K.amber,w:700,z:17})+t(14,300,`x from ${lo.toFixed(2)} to ${hi.toFixed(2)}`,{c:K.amber,z:15});
      return out;
    }
    const X=u=>40+u*180,Y=d=>246-d*180,f=u=>Math.min(u,2-u);
    let out=l(40,246,414,246,K.dim)+l(40,246,40,44,K.dim)+[0,.5,1,1.5,2].map(u=>t(X(u),266,u,{a:'middle',z:14,c:K.mute})).join('')+t(32,71,'1',{a:'end',z:14,c:K.mute})+t(424,290,'total wait s (seconds)',{a:'end',z:14,c:K.mute});
    out+=p([[X(0),Y(0)],[X(1),Y(1)],[X(2),Y(0)]],K.line,{d:'4 5'});
    const pts=[[X(0),Y(0)]];for(let u=.02;u<=z;u+=.02)pts.push([X(u),Y(f(u))]);pts.push([X(z),Y(f(z))]);
    out+=p([...pts,[X(z),Y(0)]],'none',{f:'#b9a7ff40',close:1})+p(pts,K.purple,{w:3.5});
    if(tail)out+=g(p([[X(1.5),Y(0)],[X(1.5),Y(.5)],[X(2),Y(0)]],K.rose,{f:'#ff8fa390',close:1})+t(X(1.56),Y(.62),'area = 0.125',{c:K.rose,w:700,z:15}),tail);
    out+=l(X(z),Y(0),X(z),Y(f(z)),K.amber,{w:5})+c(X(z),Y(f(z)),6,K.amber);
    out+=t(z>1.2&&!tail?X(z)+12:Math.max(56,X(z)-14),z>1.2&&!tail?Y(f(z)):Y(f(z))-14,`height ${f(z).toFixed(2)}`,{c:K.amber,w:700,a:z>1.2&&!tail?'start':z>.9?'middle':z>.4?'end':'start',o:tail?1-tail:1});
    return out;
  },
  read(T,s){const z=this.at(T),F=z<=1?z*z/2:1-(2-z)**2/2;return s?[T>3?'Tail probability 0.125, density 0.50':`Density \\(f_Z(${z.toFixed(2)})=${Math.min(z,2-z).toFixed(2)}\\)`]:[`Share already covered: ${(F*100).toFixed(1)}%`]}
};

scenes.rope={
  title:'Slide the pair along the document',spin:true,
  idea:'RoPE turns position into a rotation. When query and key move together, both rotate by the same angle, so the angle between them stays fixed and so does their score.',
  sides:['Add a position vector','Rotate by position (RoPE)'],
  beats:[['Start','A query at position 2 and a key at position 5. The gap is three tokens.'],
    ['Shift by 6','Move both six tokens deeper, keeping the gap. On the left the added position vectors create new cross terms. On the right both arrows turn together.'],
    ['Shift by 12','The left score keeps swinging even though the relationship is unchanged. The right score draws a flat line.'],
    ['Limit','The flat line is exact: position enters the score only through \\((k-q)\\theta\\). That does not by itself promise good accuracy at unseen distances, so still test long contexts.']],
  th:40*Math.PI/180,n:T=>T<1?0:T<2?6*seg(T,1,2):T<3?6+6*seg(T,2,3):12,
  vec(s,pos,phase){const a=pos*this.th;return s?[Math.cos(phase+a),Math.sin(phase+a)]:[Math.cos(phase)+.9*Math.cos(a),Math.sin(phase)+.9*Math.sin(a)]},
  score(s,n){const q=this.vec(s,2+n,.5),k=this.vec(s,5+n,-.9);return q[0]*k[0]+q[1]*k[1]},
  draw(T,s,v){
    const n=this.n(T),P=camera(.78+v.yaw,.3+v.pitch,23,214,102),R=2.5,u=s?1:.52,at=(pos,y,z)=>P([pos-9,y*R*u,z*R*u]).slice(0,2);
    let out=p([at(0,0,0),at(18.4,0,0)],K.dim,{w:1.5});
    range(19).forEach(i=>out+=c(...at(i,0,0),1.8,K.dim));
    if(s){const h=[];for(let i=0;i<=18;i+=.15)h.push(at(i,Math.sin(i*this.th),Math.cos(i*this.th)));out+=p(h,'#b9a7ff',{w:1.4,o:.45})}
    const ring=(pos,col)=>{const h=[];for(let i=0;i<=40;i++)h.push(at(pos,Math.sin(i*Math.PI/20),Math.cos(i*Math.PI/20)));return p(h,col,{w:1.3,o:.7})};
    [[2,.5,K.amber,'query'],[5,-.9,K.blue,'key']].forEach(([m,ph,col,name])=>{
      const w=this.vec(s,m+n,ph),o=at(m+n,0,0),e=at(m+n,w[1],w[0]);
      out+=ring(m+n,col)+arrow(...o,...e,col,{w:4,h:11})+c(...o,3.5,col);
      const b=at(m+n,(m===2?-1.2:1.2)/u,0);out+=t(b[0]+(m===2?-14:14),b[1]+(m===2?16:-6),`${name} @ ${(m+n).toFixed(0)}`,{a:m===2?'end':'start',c:col,z:14,w:700});
    });
    const X=i=>52+i*30,Y=z=>258-z*13;
    out+=r(40,212,384,88,'#121729',{r:8})+t(50,230,'score q·k',{z:14,c:K.mute})+l(X(0),Y(0),X(12),Y(0),K.line);
    const pts=[];for(let i=0;i<=n+.001;i+=.1)pts.push([X(i),Y(this.score(s,i))]);
    out+=p(pts,s?K.mint:K.rose,{w:3.2})+c(X(n),Y(this.score(s,n)),5.5,s?K.mint:K.rose)+t(416,230,`shift ${n.toFixed(0)}`,{a:'end',z:14,c:K.mute});
    return out;
  },
  read(T,s){const a=this.score(s,this.n(T));return [`Score ${a.toFixed(3)}`+(T<=1?'':s?', unchanged':`, started at ${this.score(0,0).toFixed(3)}`),T<=1?'plain':s?'good':'bad']}
};

scenes.batchnorm={
  title:'The missing variance lives between devices',
  idea:'Squared distance is a literal square, so variance is an average area. Two devices can each report zero area while the batch they share is widely spread.',
  sides:['Average the local variances','Synchronize count and sums'],
  beats:[['Split batch','Device A holds readings 0 and 0. Device B holds one bright reading, 6.'],
    ['Find the mean','On the left each device uses its own mean. On the right the devices add up counts and sums first: \\(6/3=2\\).'],
    ['Draw squares','Each square’s side is the distance to the mean. Local squares have no area at all. Against the shared mean the areas are 4, 4 and 16.'],
    ['Normalize','Variance is 0 on the left and \\((4+4+16)/3=8\\) on the right. With local statistics the bright camera’s signal is erased.']],
  draw(T,s){
    const X=v=>82+v*42,y=196,m=seg(T,1,1.8),sq=seg(T,2,2.8),out4=seg(T,3,3.7);
    let out=l(50,y,400,y,K.dim)+range(7).map(i=>l(X(i),y-4,X(i),y+4,K.dim)+(i===0||i===2||i===6?'':'' )).join('');
    if(sq&&s)[[0,-1,2],[0,1,2],[6,-1,4]].forEach(([v,dir,side],i)=>{const w=side*42*sq,x=v<2?X(v):X(v)-w,Y=dir<0?y-w:y;out+=r(x,Y,w,w,i===2?'#8fc6fd45':'#ffcf8145',{s:i===2?K.blue:K.amber,r:2})+(sq>.9?t(x+w/2,Y+w/2+6,side*side,{a:'middle',w:750,z:20}):'')});
    if(m){
      const M=s?[[2,K.mint,'shared mean 2']]:[[0,K.amber,'mean A = 0'],[6,K.blue,'mean B = 6']];
      M.forEach(([v,col,txt])=>{out+=g(l(X(v),y+(s?88:34),X(v),y-(s?90:62),col,{d:'5 4',w:2.4})+(s?t(X(v)+8,y+76,txt,{c:col,w:700}):t(X(v),y-74,txt,{a:'middle',c:col,w:700})),m)});
    }
    if(sq&&!s)out+=g(t(X(0),y-94,'area 0',{a:'middle',c:K.rose,z:17,w:700})+t(X(6),y-94,'area 0',{a:'middle',c:K.rose,z:17,w:700}),sq);
    const drop=1-seg(T,0,.7);
    [[0,-9,K.amber],[0,9,K.amber],[6,0,K.blue]].forEach(([v,d,col])=>out+=c(X(v),y+d-drop*70,8,col,{s:'#10152a',sw:2}));
    out+=t(X(0)-18,y+6,'A',{a:'end',c:K.amber,w:800,z:17})+t(X(6)+16,y+6,'B',{c:K.blue,w:800,z:17});
    if(out4)out+=g(t(220,302,s?'normalized: −0.71, −0.71, +1.41':'normalized: 0, 0, 0',{a:'middle',c:s?K.mint:K.rose,w:700,z:17}),out4);
    return out;
  },
  read(T,s){return T<=1?['Three readings on two devices']:T<=2?[s?'\\(\\mu=(0+0+6)/3=2\\)':'\\(\\mu_A=0,\\ \\mu_B=6\\)']:[s?'Variance 8, the true batch value':'Variance 0, the spread vanished',s?'good':'bad']}
};

const fitRuns=once(()=>{
  const u=random(9),J=14,phi=x=>range(J).map(j=>Math.cos(j*Math.PI*(x+1)/2)/(1+j)**1.2),truth=x=>.75*Math.sin(2.3*x)+.15;
  const X=range(14).map(i=>-1+2*(i+.5)/14+(u()-.5)*.07),Y=X.map(x=>truth(x)+normal(u)*.28),F=X.map(phi),G=range(41).map(i=>-1+i/20),FG=G.map(phi);
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  return [0,1].map(s=>{
    const w=Array(J).fill(0),snaps=[],lr=.5,decay=s?.01:0;
    for(let i=0;i<=8000;i++){
      if(i===0||snaps.length<70&&i>=Math.pow(8000,snaps.length/69)-1e-9)snaps.push({i,w:[...w],tr:F.reduce((a,f,k)=>a+(dot(f,w)-Y[k])**2,0)/X.length,va:FG.reduce((a,f,k)=>a+(dot(f,w)-truth(G[k]))**2,0)/G.length+.0784});
      const e=F.map((f,k)=>dot(f,w)-Y[k]);
      for(let j=0;j<J;j++)w[j]=w[j]*(1-lr*decay)-lr*F.reduce((a,f,k)=>a+f[j]*e[k],0)/X.length;
    }
    return {snaps,X,Y,truth,phi,dot};
  });
});
scenes.regularization={
  title:'Watch the model start memorizing noise',
  idea:'Training loss keeps improving in both runs. The validation curve is where you see the model stop learning the trend and start fitting individual noisy points.',
  sides:['No regularization','Weight decay on every step'],
  beats:[['Learn the trend','A real gradient-descent run on 14 noisy points. Early on, both fits follow the dashed true curve.'],
    ['Diverge','Left: the curve bends toward single points. Right: decay keeps shrinking the coefficients those bends need.'],
    ['Memorize','Left: training loss heads for zero while validation loss climbs. More epochs now make the model worse.'],
    ['Choose','Early stopping would keep the left model from its validation minimum. A gap that exists from epoch one suggests domain shift instead, and decay will not fix that.']],
  k:T=>Math.round(clamp(T<1?T*.52:T<2?.52+(T-1)*.24:.76+(T-2)*.24)*69),
  draw(T,s){
    const R=fitRuns()[s],S=R.snaps[Math.min(R.snaps.length-1,this.k(T))],X=x=>222+x*200,Y=y=>104-y*70;
    const grid=range(101).map(i=>-1+i/50);
    let out=p(grid.map(x=>[X(x),Y(R.truth(x))]),K.mute,{d:'3 6',w:2});
    out+=p(grid.map(x=>[X(x),clamp(Y(R.dot(R.phi(x),S.w)),8,196)]),s?K.mint:K.rose,{w:3.4});
    R.X.forEach((x,i)=>out+=c(X(x),Y(R.Y[i]),5,K.amber,{s:'#10152a'}));
    const x0=66,W=346,LX=i=>x0+W*i/(R.snaps.length-1),LY=v=>296-clamp(v/.42)*78;
    out+=r(16,206,408,98,'#121729',{r:8})+t(26,226,'loss',{z:14,c:K.mute});
    const sh=R.snaps.slice(0,this.k(T)+1);
    out+=p(sh.map((q,i)=>[LX(i),LY(q.tr)]),K.amber,{w:2.6})+p(sh.map((q,i)=>[LX(i),LY(q.va)]),K.blue,{w:2.6});
    const all=fitRuns()[s].snaps,best=all.reduce((b,q,i)=>q.va<all[b].va?i:b,0);
    if(T>3&&!s)out+=g(l(LX(best),214,LX(best),298,'#fff',{d:'4 4'})+t(LX(best)-8,226,'stop here',{a:'end',z:14,w:700}),seg(T,3,3.5));
    out+=t(414,226,'train',{a:'end',z:14,c:K.amber,w:700})+t(372,226,'validation',{a:'end',z:14,c:K.blue,w:700,o:T>3&&!s?1:1});
    return out;
  },
  read(T,s){const S=fitRuns()[s].snaps[this.k(T)]||fitRuns()[s].snaps.at(-1);return [`Train ${S.tr.toFixed(3)}, validation ${S.va.toFixed(3)}`,T>=2?(s?'good':'bad'):'plain']}
};

scenes.leakage={
  title:'If the answer is visible, nothing is learned',
  idea:'A causal mask cuts every wire that runs backward from the future. Without it, each position simply reads its own answer from the token on its right.',
  sides:['No causal mask','Causal mask'],
  beats:[['The task','Each position must predict the next token. The correct output is always the token one step to the right.'],
    ['Wire attention','Gray wires come from the past. Red wires come from the future, and one of them carries the answer itself.'],
    ['Perturb','Change only the last token. If an earlier output moves, information leaked backward. This is the test to put in CI.'],
    ['Generate','At generation time the future does not exist. The left model loses the wire it relied on and falls apart.']],
  draw(T,s){
    const W=['my','parcel','is','late'],X=i=>58+i*108,yb=232,ya=86,wire=seg(T,1,1.8),pt=seg(T,2,2.5),gen=seg(T,3,3.4);
    let out='';
    range(4).forEach(i=>range(4).forEach(j=>{
      const future=j>i;if(future&&(s||gen>.5))return;
      const answer=j===i+1,k=wire*(gen?(j<=i?1:1-gen*2):1);
      out+=g(p([[X(j),yb-18],[X(j),yb-46],[lerp(X(j),X(i),.94),ya+50],[X(i),ya+20]],future?K.rose:K.dim,{w:answer?4.5:future?2:1.8}),clamp(k)*(answer?1:future?.55:.7));
    }));
    W.forEach((w,i)=>{
      const changed=pt&&i===3&&!gen,label=changed&&pt>.4?'early':w,hit=pt>.5&&!gen&&(!s||i===3);
      out+=box(X(i)-46,yb-18,92,36,label,{z:16,w:650,s:changed?K.amber:K.line,c:changed?K.amber:K.text});
      const target=['parcel','is','late','.'][i];
      const o=seg(T,.15+i*.12,.5+i*.12);
      out+=g(box(X(i)-46,ya-18,92,36,gen>.5?(s?target:['is','late','my','late'][i]):target,{z:16,w:650,f:hit?'#5a2b3b':gen>.5?(s?'#173d3c':'#4a2433'):'#22304a',s:hit?K.rose:K.line}),o);
      if(hit)out+=t(X(i),ya-28,i===3?'may change':'moved',{a:'middle',z:14,c:i===3?K.mute:K.rose,w:700});
    });
    out+=t(14,40,'outputs',{z:14,c:K.mute})+t(14,276,'inputs',{z:14,c:K.mute});
    if(gen>.2)out+=g(t(426,298,s?'Same wires at test time':'The red wires are gone',{a:'end',z:16,w:700,c:s?K.mint:K.rose}),gen);
    else if(wire&&!pt)out+=g(t(426,298,s?'6 future wires removed':'6 wires from the future',{a:'end',z:16,w:700,c:s?K.mint:K.rose}),wire);
    else if(pt)out+=g(t(426,298,s?'Earlier outputs hold still':'3 earlier outputs moved',{a:'end',z:16,w:700,c:s?K.mint:K.rose}),pt);
    return out;
  },
  read(T,s){return T<=1?['Predict the next token']:T<=3?[s?'Only past tokens reach each output':'Near-zero loss by copying',s?'good':'bad']:[s?'Generation matches training':'Generation collapses',s?'good':'bad']}
};

const embed=once(()=>{const u=random(21),unit=v=>{const m=Math.hypot(...v);return v.map(x=>x/m)};
  const I=[[.9,.35,.5],[-.75,.6,.45],[.15,-.85,.5],[-.35,-.15,.95],[.55,.75,-.1]].map(unit);
  return {I,W:I.map(()=>unit([normal(u),normal(u),Math.abs(normal(u))*.6+.1])),unit}});
scenes.contrastive={
  title:'Pull pairs together, push the rest apart',neutral:true,spin:true,
  idea:'The loss sees only a table of similarities. Raising the diagonal of that table is the same event as sliding each caption toward its own image on a sphere.',
  sides:['On the embedding sphere (drag to rotate)','In the similarity table'],
  beats:[['Before training','Squares are images and circles are captions. Matching colors start far apart, so the table has no pattern.'],
    ['Train','Each caption slides toward its image. The diagonal brightens while every other cell in its row and column fades.'],
    ['Aligned','Softmax in both directions now puts most of its mass on the true pair. No label besides “these two came together” was needed.'],
    ['Duplicate caption','Give images 4 and 5 the same description. The table still calls cell (4,5) a negative, so the loss pushes away a correct match. Mark multiple positives.']],
  state(T){const {I,W,unit}=embed(),k=T<=1?0:clamp((T-1)/1)*.62+clamp(T-2)*.33,e=V.ease(clamp(k/.95))*.95,d=seg(T,3,3.8);
    const im=I.map((v,i)=>i===4?unit(v.map((x,j)=>lerp(x,I[3][j]+[.16,.1,0][j],d*.93))):v);
    return {im,tx:W.map((w,i)=>unit(w.map((x,j)=>lerp(x,im[i][j],e))))}},
  draw(T,s,v){
    const {im,tx}=this.state(T),col=[K.amber,K.purple,K.blue,K.mint,K.rose];
    if(!s){
      const P=camera(.35+v.yaw+T*.09,.32+v.pitch,124,220,153);let out=c(220,153,124,'#1f2644',{s:'#4a5380'});
      const curve=f=>{const a=[];for(let i=0;i<=48;i++)a.push(P(f(i*Math.PI/24)).slice(0,2));return p(a,'#414a72',{w:1})};
      [-.5,0,.5].forEach(y=>{const q=Math.sqrt(1-y*y);out+=curve(a=>[q*Math.cos(a),y,q*Math.sin(a)])});[0,1,2].forEach(k=>out+=curve(a=>[Math.cos(a)*Math.cos(k*1.05),Math.sin(a),Math.cos(a)*Math.sin(k*1.05)]));
      const items=[];
      im.forEach((a,i)=>{const b=tx[i],arc=[];for(let k=0;k<=12;k++){const m=a.map((x,j)=>lerp(x,b[j],k/12)),h=Math.hypot(...m)||1;arc.push(P(m.map(x=>x/h)).slice(0,2))}
        out+=p(arc,col[i],{w:2.6,d:'5 5',o:.85});const A=P(a),B=P(b);items.push([A[2],r(A[0]-9,A[1]-9,18,18,col[i],{s:'#10152a',sw:2,r:3,o:A[2]<0?.6:1})+t(A[0],A[1]+5,i+1,{a:'middle',z:14,c:'#10152a',w:850})],[B[2],c(B[0],B[1],7.5,col[i],{s:'#fff',sw:2,o:B[2]<0?.6:1})])});
      return out+items.sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join('')+r(16,284,13,13,K.mute,{r:3})+t(35,296,'image',{z:14,c:K.mute})+c(103,291,6.5,K.mute)+t(116,296,'caption',{z:14,c:K.mute});
    }
    let out='';const S=this.table(T),cell=46,x0=116,y0=44,d=seg(T,3,3.8);
    S.forEach((row,i)=>{out+=r(x0-34,y0+i*cell+13,18,18,col[i],{r:3})+t(x0-25,y0+i*cell+27,i+1,{a:'middle',z:14,c:'#10152a',w:850})+c(x0+i*cell+22,y0-16,7.5,col[i],{s:'#fff',sw:2});
      row.forEach((q,j)=>{const hot=i===j,fn=d>.3&&((i===3&&j===4)||(i===4&&j===3));out+=r(x0+j*cell,y0+i*cell,cell-4,cell-4,fn?K.rose:hot?K.mint:K.purple,{o:.1+.9*q,r:5})+(hot||fn?r(x0+j*cell,y0+i*cell,cell-4,cell-4,'none',{s:fn?K.rose:K.mint,sw:2,r:5}):'')+t(x0+j*cell+21,y0+i*cell+26,Math.round(q*100),{a:'middle',z:14.5,w:650,c:q>.55?'#10152a':K.text})})});
    out+=t(x0+cell*2.5-2,292,'softmax over each row, %',{a:'middle',z:14,c:K.mute});
    return out;
  },
  table(T){const {im,tx}=this.state(T);return im.map(a=>{const e=tx.map(b=>Math.exp(a.reduce((q,x,j)=>q+x*b[j],0)/.15)),z=e.reduce((x,y)=>x+y);return e.map(x=>x/z)})},
  read(T,s){const S=this.table(T),L=S.reduce((a,row,i)=>a-Math.log(row[i]),0)/5;return s?[`Image-to-text loss ${L.toFixed(2)}, chance is ${Math.log(5).toFixed(2)}`,T>3?'bad':T>=2?'good':'plain']:[T>3?'A true match gets pushed away':T>1?'Matching pairs meet':'Captions start at random',T>3?'bad':T>=2?'good':'plain']}
};

scenes.packing={
  title:'Fill the gaps, then wall off the neighbors',
  idea:'Packing saves compute only if each document still behaves as if it were alone. The space saving comes from the row layout, and correctness comes from the mask.',
  sides:['One document per row','Packed rows with segment masks'],
  beats:[['Lengths','Four documents of 6, 6, 4 and 4 tokens. A training row holds ten.'],
    ['Place','Left: one per row leaves gray padding. Right: each 4 drops into the gap left by a 6.'],
    ['Count','Both layouts carry the same 20 real tokens. The left one pays for 40 slots, the right one for 20.'],
    ['Mask the first row','A plain causal mask over a packed row (left) lets document C read document A. Block-diagonal masking (right) removes those red cells, and positions restart at 0.']],
  draw(T,s){
    const D=[[6,K.amber,'A'],[6,K.purple,'B'],[4,K.blue,'C'],[4,K.mint,'D']],u=31,mask=seg(T,3,3.6);let out='';
    if(T<3.2){
      let a='';const place=(i,q)=>s?(i<2?[0,i]:[6,i-2]):[0,i];
      const rows=s?2:4,y=i=>40+i*56,show=seg(T,1,1.3);
      range(rows).forEach(i=>a+=g(r(58,y(i),10*u,40,'#10152a',{s:K.line})+range(10).map(j=>l(58+j*u,y(i),58+j*u,y(i)+40,K.line,{w:1})).join('')+t(46,y(i)+26,i+1,{a:'end',c:K.mute}),show));
      D.forEach(([len,col,name],i)=>{const q=seg(T,1.15+i*.17,1.42+i*.17),[cx,row]=place(i),x=lerp(58,58+cx*u,q),yy=lerp(y(i),y(row),q);
        a+=range(len).map(j=>r(x+j*u+2,yy+3,u-4,34,col,{r:4})+t(x+j*u+u/2,yy+26,name,{a:'middle',c:'#10152a',w:800,z:14})).join('')});
      const pad=seg(T,1.8,2.2);if(!s&&pad)D.forEach(([len],i)=>a+=g(r(58+len*u+2,y(i)+3,(10-len)*u-4,34,'#4c3140',{r:4})+t(58+len*u+(10-len)*u/2,y(i)+26,'padding',{a:'middle',z:14,c:K.rose}),pad));
      if(T>2)a+=g(t(220,s?210:292,s?'20 of 20 slots do useful work':'20 of 40 slots do useful work',{a:'middle',w:700,z:18,c:s?K.mint:K.rose}),seg(T,2,2.5));
      out+=g(a,1-seg(T,3,3.2));
    }
    if(T>3.2){
      const z=23,x0=122,y0=36;let a='';
      range(10).forEach(i=>{const di=i<6?0:1,col=di?K.blue:K.amber;
        a+=t(x0-9,y0+i*z+16,s?(di?i-6:i):i,{a:'end',z:14,c:col})+t(x0+i*z+11,y0-9,di?'C':'A',{a:'middle',z:14,c:col,w:800});
        range(10).forEach(j=>{const same=(j<6)===(i<6),ok=j<=i&&same,leak=j<=i&&!same&&!s;a+=r(x0+j*z,y0+i*z,z-3,z-3,ok?col:leak?K.rose:'#232a45',{r:3,o:leak?.95:ok?.9:1})})});
      a+=t(x0-32,y0+100,'position',{a:'end',z:14,c:K.mute})+t(x0+115,294,s?'0 cells cross documents':'24 cells leak A into C',{a:'middle',w:700,z:17,c:s?K.mint:K.rose});
      out+=g(a,seg(T,3.2,3.5));
    }
    return out;
  },
  read(T,s){return T<=2?[T<=1?'20 real tokens':s?'2 rows':'4 rows']:T<=3?[s?'100% utilization':'50% utilization',s?'good':'bad']:[s?'Independent documents':'Packing with only a causal mask',s?'good':'bad']}
};

scenes.threshold={
  title:'99.5% accurate and worth nothing',
  idea:'With 50 errors in 10,000 shipments, doing nothing is right 99.5% of the time. Accuracy rewards that. The review budget only gains from what the queue catches.',
  sides:['Clear everything','Review the 100 riskiest'],
  beats:[['The day','Each square is 10 shipments. The five red ones hold all 50 address errors.'],
    ['Decide','Left: no reviews, all 50 errors ship. Right: the model ranks every shipment and the top 100 slide into the queue.'],
    ['Accuracy','Counting a flag as a predicted error, the useful policy makes 70 false alarms and misses 20. Its accuracy is lower, 99.1%.'],
    ['Money','Each catch avoids 20 units and each review costs 2. Right: \\(30\\times20-100\\times2=400\\). Rank by expected benefit \\(20p-2\\) and stop at capacity.']],
  draw(T,s){
    const E=[137,309,468,655,842],pick=[137,309,468,52,201,388,540,699,777,930],go=seg(T,1,1.9),acc=seg(T,2,2.6),val=seg(T,3,3.6);
    const X=i=>20+(i%50)*8,Y=i=>14+Math.floor(i/50)*8;let d='';
    for(let i=0;i<1000;i++)if(!E.includes(i)&&!(s&&pick.includes(i)))d+=`M${X(i)} ${Y(i)}h5.6v5.6h-5.6z`;
    let out=`<path d="${d}" fill="#475080"/>`;
    E.forEach(i=>{if(!(s&&pick.includes(i)))out+=r(X(i)-1.5,Y(i)-1.5,9,9,K.rose,{r:2})});
    if(s){out+=g(r(16,188,408,42,'#10152a',{s:K.mint,r:8}),go);
      pick.forEach((i,j)=>{const bad=E.includes(i),w=lerp(6,28,go);out+=r(lerp(X(i),28+j*39.5,go),lerp(Y(i),195,go),w,w,bad?K.rose:'#7480b5',{r:3})+(go>.9?t(28+j*39.5+14,214,bad?'✓':'',{a:'middle',c:'#10152a',w:900,z:17}):'')});}
    else if(go)out+=g(t(220,214,'Review queue is empty',{a:'middle',c:K.mute}),go);
    const bar=(y,name,frac,txt,col,o)=>g(t(16,y+15,name,{z:15,c:K.mute})+r(98,y,250,20,'#10152a',{r:5})+r(98,y,250*frac*o,20,col,{r:5})+t(358,y+15,txt,{z:16,w:750,c:col}),Math.min(1,o*2));
    if(acc)out+=bar(244,'Accuracy',s?.991:.995,s?'99.1%':'99.5%',K.amber,acc);
    if(val)out+=bar(276,'Value',s?1:.004,s?'+400':'0',s?K.mint:K.rose,val);
    return out;
  },
  read(T,s){return T<=1?['10,000 shipments, 50 errors']:T<=3?[s?'30 of 50 errors caught':'0 of 50 errors caught',s?'good':'bad']:[s?'Saves 400 units a day':'Saves nothing',s?'good':'bad']}
};

const peek=once(()=>{const u=random(14),looks=20;return range(40).map(()=>{let z=0;const path=[0];for(let i=1;i<=looks;i++){z+=normal(u);path.push(z/Math.sqrt(i))}const hit=path.findIndex((v,i)=>i&&Math.abs(v)>1.96);return {path,hit,end:Math.abs(path[looks])>1.96}})});
scenes.experiment={
  title:'Peek often enough and noise becomes a win',
  idea:'Here are 40 experiments where the new ranker does nothing at all. Stopping at the first significant dashboard turns a 5% false-alarm rate into 25%.',
  sides:['Stop at the first p < 0.05','Decide once at the planned size'],
  beats:[['No real effect','40 simulated A/A tests. Each line is one experiment’s \\(z\\)-score as users arrive. The band is \\(|z|<1.96\\).'],
    ['Keep looking','Left: the team checks 20 times and ships whenever a line leaves the band. Every red dot is a false launch. Repeated 200,000 times, this policy fires 25% of the time.'],
    ['Finish','Right: lines may wander outside the band and come back. Only the final position counts, and the long-run false-alarm rate is the promised 5%.'],
    ['Plan first','Fix the sample size up front, 25,088 users per arm for a 1-point lift in this round, or use a sequential test that budgets for each look.']],
  draw(T,s){
    const X=i=>40+i*18.6,Y=z=>150-z*33,R=peek(),now=20*(T<1?.18*V.ease(clamp(T)):T<2?.18+.52*(T-1):.7+.3*clamp(T-2));
    let out=r(40,Y(1.96),372,Y(-1.96)-Y(1.96),'#25304f',{r:0})+l(40,Y(1.96),412,Y(1.96),K.mute,{d:'5 5'})+l(40,Y(-1.96),412,Y(-1.96),K.mute,{d:'5 5'})+t(34,Y(1.96)+5,'+2',{a:'end',z:14,c:K.mute})+t(34,Y(-1.96)+5,'−2',{a:'end',z:14,c:K.mute});
    R.forEach(q=>{
      const stop=!s&&q.hit>0?q.hit:20,e=Math.min(now,stop),pts=[];for(let i=0;i<=Math.floor(e);i++)pts.push([X(i),clamp(Y(q.path[i]),14,284)]);
      const f=Math.floor(e);if(f<20&&e>f)pts.push([X(e),clamp(Y(lerp(q.path[f],q.path[f+1],e-f)),14,284)]);
      const bad=!s?q.hit>0&&now>=q.hit:q.end&&now>=19.99;
      out+=p(pts,bad?K.rose:'#8b96c9',{w:bad?2.2:1.2,o:bad?.95:.42})+(bad?c(...pts.at(-1),5,K.rose):'');
    });
    return out+t(412,304,'users enrolled →',{a:'end',z:14,c:K.mute});
  },
  count(T,s){const now=20*(T<1?.18*T:T<2?.18+.52*(T-1):.7+.3*clamp(T-2));return peek().filter(q=>s?q.end&&now>=19.99:q.hit>0&&now>=q.hit).length},
  read(T,s){const k=this.count(T,s);return s&&T<3?['No decision yet']:[`${k} of 40 false launches (${Math.round(k/.4)}%)`,s?'good':'bad']}
};

scenes.ddp={
  title:'Two tokens should not outvote six',
  idea:'Distributed training averages one number per worker. Unless each loss is scaled by the global token count, tokens on the short batch get three times the say.',
  sides:['Average the local means','Scale by the global count'],
  beats:[['Uneven batches','Worker A has 2 real tokens and worker B has 6. The loss sum is 6 on each.'],
    ['Local loss','Left: each worker divides by its own count. Right: the workers first agree on \\(N=8\\), then each sends \\(W\\cdot S_w/N\\).'],
    ['All-reduce','The framework averages the two numbers. Area now shows how much each token moves the model.'],
    ['Result','The true mean is \\(12/8=1.5\\). The left answer is 2.0 because each A token weighs \\(1/4\\) against \\(1/12\\) for each B token.']],
  draw(T,s){
    const w=s?[1/8,1/8]:[1/4,1/12],q=seg(T,2,2.8),loc=seg(T,1,1.6);let out='';
    out+=g(r(16,22,408,92,'#1e2542',{r:10})+r(16,128,408,92,'#1e2542',{r:10})+t(30,46,'Worker A',{c:K.amber,w:700})+t(30,152,'Worker B',{c:K.blue,w:700}),1-.45*q);
    [[0,2,K.amber],[1,6,K.blue]].forEach(([d,k,col])=>range(k).forEach(i=>{
      const side=lerp(34,Math.sqrt(w[d])*96,q),cx=140+i*(d?46:58),cy=d?174:68;
      out+=r(cx-side/2,cy-side/2,side,side,col,{r:5})+t(cx,cy+5,d?1:3,{a:'middle',c:'#10152a',w:800,z:side<30?14:16})}));
    if(loc)out+=g(t(30,72,s?'send 2·6/8':'send 6/2',{z:14,c:K.mute})+t(30,94,s?'= 1.5':'= 3',{w:750,z:17})+t(30,178,s?'send 2·6/8':'send 6/6',{z:14,c:K.mute})+t(30,200,s?'= 1.5':'= 1',{w:750,z:17}),loc);
    if(q)out+=g(t(220,248,s?'every token weighs 1/8':'A token 1/4, B token 1/12',{a:'middle',w:700,z:16,c:s?K.mint:K.rose}),q);
    if(T>3){const k=seg(T,3,3.7),X=v=>60+v*120,val=s?1.5:2;out+=g(l(60,284,370,284,K.dim)+[1,2].map(v=>l(X(v),279,X(v),289,K.dim)+t(X(v),304,v,{a:'middle',z:14,c:K.mute})).join('')+l(X(1.5),270,X(1.5),296,K.mint,{w:3})+(s?'':t(X(1.5)-8,274,'true',{a:'end',z:14,c:K.mint}))+c(X(lerp(1,val,k)),284,8,s?K.mint:K.rose),Math.min(1,k*3))}
    return out;
  },
  read(T,s){return T<=1?['12 loss units over 8 tokens']:T<=2?[s?'\\(\\ell_w=W S_w/N\\)':'\\(\\ell_w=S_w/n_w\\)']:[s?'Reported loss 1.5, the true mean':'Reported loss 2.0, should be 1.5',s?'good':'bad']}
};

scenes.pairs={
  title:'Fold the map along its diagonal',
  idea:'Swapping two items reflects a point across the diagonal. A pair model is consistent only if its decision map is a mirror image on both sides of that line.',
  sides:['Concatenate [a, b]','Combine a + b, |a − b|, a × b'],
  beats:[['Decision map','Horizontal is the load of the first item, vertical the second. Green pairs may ship together.'],
    ['Score a pair','Put a 2 kg and a 5 kg item in the tote, in that order. Both models accept or reject from this point.'],
    ['Swap them','The physical tote has not changed, but the point jumps across the diagonal.'],
    ['Verdict','Left: the same two items get opposite answers. Right: the map is its own mirror image, so a swap can never matter.']],
  draw(T,s){
    const f=(a,b)=>s?1.5*(a+b):2*a+b,lim=s?10.8:10,X=a=>112+a*38,Y=b=>262-b*38,N=24,w=228/N;let out='';
    range(N).forEach(i=>range(N).forEach(j=>{const a=(i+.5)*6/N,b=(j+.5)*6/N,on=f(a,b)<=lim;out+=`<rect x="${(112+i*w).toFixed(1)}" y="${(262-(j+1)*w).toFixed(1)}" width="${w-.8}" height="${w-.8}" fill="${on?'#2b8f7c':'#74384d'}" opacity="${seg(T,(i+j)/110,.35+(i+j)/110).toFixed(2)}"/>`}));
    out+=l(X(0),Y(0),X(6),Y(6),'#fff',{d:'6 5',w:2,o:.8})+[0,2,4,6].map(v=>t(X(v),280,v,{a:'middle',z:14,c:K.mute})+t(104,Y(v)+5,v,{a:'end',z:14,c:K.mute})).join('')+t(226,302,'first item, kg',{a:'middle',z:14,c:K.mute})+t(16,144,'second',{z:14,c:K.mute})+t(16,162,'item, kg',{z:14,c:K.mute});
    const a=seg(T,1,1.6),m=seg(T,2,2.9);
    if(a){const x=lerp(2,5,m),y=lerp(5,2,m);if(m)out+=c(X(2),Y(5),8,'none',{s:'#fff',sw:2})+l(X(2),Y(5),X(x),Y(y),'#fff',{d:'3 5',w:2});
      out+=g(c(X(x),Y(y),10,K.amber,{s:'#10152a',sw:3}),a)+g(t(X(x)+(m>.5?-16:16),Y(y)-(m>.5?-26:14)+(m>.5?0:0),f(x,y).toFixed(m>0&&m<1?1:s?1:0),{a:m>.5?'end':'start',w:800,z:17,c:'#fff'}),a);}
    if(T>3)out+=g(t(354,s?96:96,s?'same':'accept',{w:750,z:17,c:s?K.mint:K.mint})+t(354,120,s?'answer':'then',{z:15,c:s?K.mint:K.mute,w:s?750:500})+(s?'':t(354,144,'reject',{w:750,z:17,c:K.rose})),seg(T,3,3.5));
    return out;
  },
  read(T,s){return T<=2?[s?'(2, 5) scores 10.5, limit 10.8':'(2, 5) scores 9, limit 10']:[s?'(5, 2) scores 10.5: accepted again':'(5, 2) scores 12: now rejected',s?'good':'bad']}
};

scenes.clone={
  title:'A shared name erased half the graph',
  idea:'The visited map must answer “have I copied this object?” Two different boxes with the same label are two objects, and only identity can tell them apart.',
  sides:['Look up by label','Look up by object identity'],
  beats:[['Register the root','Copy R and record it before following any edge. That entry is what stops an endless loop later.'],
    ['Follow R’s edges','U and V are both named “box”. Left: V hits U’s entry, so no copy is made. Right: V is a new key and gets its own node.'],
    ['Close the cycle','U points back to R. R is already in the map, so the copy links to R′ and does not start over.'],
    ['Last edge','V points to U. Left: V was never queued, so its edge is lost. Right: the copy has the same three nodes and four edges.']],
  draw(T,s){
    const O={R:[108,68],U:[56,196],V:[162,196]},q=(a,b)=>seg(T,a,b),off=218;let out='';
    const edge=(a,b,dx,col,k,bend=0,o=1)=>{if(k<=.01)return '';const [x1,y1]=O[a],[x2,y2]=O[b],d=Math.hypot(x2-x1,y2-y1),ux=(x2-x1)/d,uy=(y2-y1)/d,nx=-uy*bend,ny=ux*bend;return arrow(x1+ux*24+nx+dx,y1+uy*24+ny,x2-ux*26+nx+dx,y2-uy*26+ny,col,{k,w:2.4,o})};
    const E=[['R','U',7],['R','V',0],['U','R',7],['V','U',0]],act=T<=1?-1:T<1.5?0:T<=2?1:T<=3?2:3;
    out+=t(108,26,'original',{a:'middle',z:15,c:K.mute})+t(108+off,26,'copy',{a:'middle',z:15,c:K.mute})+l(218,16,218,232,K.line);
    E.forEach(([a,b,n],i)=>out+=edge(a,b,0,i===act?K.amber:K.dim,1,n));
    Object.entries(O).forEach(([k,[x,y]])=>out+=c(x,y,22,'#2a3253',{s:act>=0&&E[act][1]===k?K.amber:K.dim,sw:2.5})+t(x,y+6,k,{a:'middle',w:800,z:17})+t(x,y+40,k==='R'?'':'“box”',{a:'middle',z:14,c:K.mute}));
    const col=[K.purple,K.blue,K.mint],node=(k,o,ck)=>{const [x,y]=O[k];return g(c(x+off,y,22,'#1b3a45',{s:ck,sw:2.5})+t(x+off,y+6,k+'′',{a:'middle',w:800,z:17}),o)};
    out+=edge('R','U',off,K.mint,q(1.15,1.45),7);
    if(s)out+=edge('R','V',off,K.mint,q(1.6,1.95));else out+=edge('R','U',off,K.rose,q(1.6,1.95),-7);
    out+=edge('U','R',off,K.mint,q(2.1,2.8),7+(s?0:14));
    if(s)out+=edge('V','U',off,K.mint,q(3.1,3.8));
    out+=node('R',q(0,.6),K.purple)+node('U',q(1,1.2),K.blue)+(s?node('V',q(1.5,1.65),K.mint):'');
    if(!s&&T>1.6){const [x,y]=O.V;out+=g(c(x+off,y,22,'none',{s:K.rose,sw:2})+l(x+off-10,y-10,x+off+10,y+10,K.rose,{w:3})+l(x+off+10,y-10,x+off-10,y+10,K.rose,{w:3}),q(1.6,1.9))}
    const rows=s?[['obj R','R′',.3],['obj U','U′',1.1],['obj V','V′',1.55]]:[['“start”','R′',.3],['“box”','U′',1.1]];
    out+=t(16,287,'map',{z:15,c:K.mute});rows.forEach(([a,b,k],i)=>out+=g(box(56+i*126,264,116,34,a+' → '+b,{z:15,w:650,s:col[i]}),seg(T,k,k+.3)));
    return out;
  },
  read(T,s){return T<=1?['1 node copied']:T<=3?[s?'3 nodes, all distinct':'V′ was never created',s?'good':'bad']:[s?'3 nodes, 4 edges: exact copy':'2 nodes, 3 edges: one branch lost',s?'good':'bad']}
};

scenes.nan={
  title:'One empty batch poisons every weight',
  idea:'NaN spreads through every later operation. The step where you notice it is rarely the step that made it, so the fix belongs at the first invalid operation.',
  sides:['Halve the learning rate','Guard the empty count'],
  beats:[['A rare batch','Every target in this batch is padding. The masked loss sum is 0, and so is the token count.'],
    ['Divide','Left computes \\(0/0\\), which is NaN at any precision. Right checks the global count first.'],
    ['Spread','Half of NaN is still NaN. One optimizer step writes it into every parameter the gradient touches.'],
    ['Aftermath','Left: the model is gone until you restore a checkpoint. Right: skip backward and the optimizer on all workers, then log the batch.']],
  draw(T,s){
    const q=(a,b)=>seg(T,a,b);let out='';
    const N=[['targets','PAD PAD PAD',0],['loss sum / count','0 / 0',.5],[s?'count > 0 ?':'mean loss',s?'no, skip':'NaN',1],[s?'backward':'gradient × lr/2',s?'not run':'NaN × ½ = NaN',2],[s?'optimizer step':'AdamW step',s?'not run':'w − NaN',2.35]];
    N.forEach(([a,b,k],i)=>{const o=q(k,k+.35),y=12+i*59,bad=!s&&i>=2,ok=s&&i===2,off=s&&i>2;
      out+=g(r(16,y,184,46,bad?'#4a2433':ok?'#173d3c':'#252c48',{s:bad?K.rose:ok?K.mint:K.line,r:8,d:off?'5 5':0})+t(28,y+18,a,{z:14,c:K.mute})+t(28,y+37,b,{z:15,w:700,c:bad?K.rose:ok?K.mint:off?K.dim:K.text,m:i<2}),Math.max(o,.12));
      if(i)out+=arrow(108,y-12,108,y-1,off?K.dim:bad?K.rose:K.mute,{k:o,h:6})});
    const spread=s?0:q(2.4,3);
    out+=t(326,30,'model weights',{a:'middle',z:15,c:K.mute});
    range(56).forEach(i=>{const x=i%8,y=Math.floor(i/8),d=(x+(6-y))/14,bad=spread>d+.02&&spread>0;out+=r(230+x*24,42+y*30,20,26,bad?'#ff8fa3':['#4d64a8','#5f79c4','#445793','#6c87d6'][(i*7)%4],{r:3})+(bad?t(240+x*24,59+y*30,'!',{a:'middle',z:14,c:'#4a1424',w:900}):'')});
    if(!s&&spread)out+=arrow(202,271,226,250,K.rose,{k:q(2.4,2.6)});
    if(T>3)out+=g(t(326,286,s?'All 56 intact':'56 of 56 are NaN',{a:'middle',w:750,z:17,c:s?K.mint:K.rose}),q(3,3.4));
    return out;
  },
  read(T,s){return T<=1?['Valid targets: 0']:T<=2?[s?'Caught at the source':'First NaN appears here',s?'good':'bad']:[s?'One batch skipped':'The whole model is lost',s?'good':'bad']}
};
}
