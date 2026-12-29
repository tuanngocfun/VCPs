// Two small forward passes share their inputs with the worked examples below.
{
  const {ink:C, t, r, c, l, g, arrow, box, seg, lerp}=V;
  const mid=(x,y,str,color=C.text,z=15,w=650)=>t(x,y,str,{a:'middle',c:color,z,w});
  const number=(x,d=3)=>Number(x.toFixed(d)).toString().replace('-','−');
  const move=(x,a,b,k,color)=>k>0&&k<1?c(x,lerp(a,b,k),4.5,color):'';

  // Query 0 in flashLab. One scalar per tile, so the 1/sqrt(d) factor is 1.
  // The materialized row uses a full-row maximum. The streaming path only
  // observes the prefix. Keep both calculations separate until the comparison.
  const Q=1, keys=[0,1,-1,2], values=[2,5,10,4], scores=keys.map(k=>Q*k);
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const weights=scores.map(s=>Math.exp(s-Math.max(...scores)));
  const probs=weights.map(w=>w/sum(weights)), dense=sum(probs.map((p,j)=>p*values[j]));
  const states=[{m:-Infinity,den:0,acc:0,terms:[]}];
  scores.forEach((s,j)=>{
    const prev=states[j],m=Math.max(prev.m,s),alpha=Math.exp(prev.m-m),w=Math.exp(s-m);
    const terms=[...prev.terms.map(z=>alpha*z),w*values[j]];
    states.push({m,alpha,w,den:alpha*prev.den+w,acc:alpha*prev.acc+w*values[j],terms});
  });

  scenes['flash-attn']={
    title:'Same answer, fewer trips to memory',
    idea:'One query attends to four scalar values. Standard attention stores the scores and probabilities in GPU memory (HBM). FlashAttention streams each pair through on-chip memory and keeps just three running quantities.',
    sides:['Materialize two rows in HBM','Stream one pair at a time'],
    h:342,
    beats:[
      ['First pair','With \\(Q_0=1\\) and \\(d=1\\), each score equals its key. The first score is 0. On the right, the first weight is \\(e^{0-0}=1\\), so the running mass is 1 and the weighted sum is 2.'],
      ['New maximum','A score of 1 raises the running maximum. Multiply both old sums by \\(\\alpha=e^{0-1}\\approx0.368\\), then add weight 1 and value 5. The amber segment shrinks.'],
      ['Smaller score','The score of \\(-1\\) leaves the maximum at 1. The new weight is \\(e^{-2}\\approx0.135\\). Even a value of 10 adds only about 1.353 to the weighted sum.'],
      ['Last pair','The maximum rises to 2. The right side rescales all previous contributions together. The left side can now normalize its four stored scores and write four probabilities.'],
      ['Normalize','Multiply the four probabilities by their values and sum, or divide the online weighted sum by its mass. Both give \\(O_0\\approx4.255\\). The write counts exclude inputs and the final output.']
    ],
    draw(T,stream){
      const q=(a,b)=>seg(T,a,b),col=[C.amber,C.blue,C.purple,C.mint],X=j=>132+81*j;
      const j=Math.max(0,Math.min(3,Math.ceil(T)-1)),prev=states[j],now=states[j+1];
      const incoming=q(j+.06,j+.37),reduce=q(j+.35,j+.57),add=q(j+.58,j+.84),final=q(4,4.86);
      const finished=T>=4,mat=q(3.52,3.96);
      let out=box(15,16,73,62,'Q~0~ = 1',{z:16,s:C.purple,f:'#34305b',w:700});
      scores.forEach((s,k)=>{
        const x=X(k),on=k===j&&!finished;
        const picked=on?col[k]:C.line;
        out+=box(x-35,16,70,28,`K~${k}~ = ${number(s)}`,{s:picked,c:on?picked:C.text,z:14})
            +box(x-35,50,70,28,`V~${k}~ = ${values[k]}`,{s:picked,c:col[k],z:14});
        if(on)out+=arrow(x,80,x,104,picked,{h:6,k:incoming})+move(x,80,103,incoming,picked);
      });
      const accent=stream?C.mint:C.rose;
      out+=r(14,108,412,116,stream?'#153236':'#342536',{s:stream?'#286960':'#7a4055',r:10});
      if(!stream){
        const stored=scores.filter((_,k)=>T>=k+.37).length+(mat===1?4:0);
        out+=t(27,130,'HBM',{w:750,c:accent})+t(412,130,`${stored} intermediate writes`,{a:'end',z:14,c:accent,w:650});
        out+=t(27,164,'Score',{z:14,c:C.mute})+t(27,203,'Prob.',{z:14,c:C.mute});
        scores.forEach((s,k)=>{
          const x=X(k),show=q(k+.24,k+.44);
          out+=box(x-35,143,70,30,show?number(s):'·',{c:show?col[k]:C.dim,s:show?col[k]:C.line,z:16});
          out+=box(x-35,182,70,30,mat?number(probs[k]):'·',{c:mat?col[k]:C.dim,s:mat?col[k]:C.line,z:15});
          if(show&&show<1)out+=move(x,107,145,show,col[k]);
          if(mat&&mat<1)out+=move(x,163,195,mat,col[k]);
        });
      }else{
        const seen=incoming===1,prior=states[j],m=seen?now.m:prior.m;
        out+=t(27,130,'On chip',{w:750,c:accent})+t(412,130,'0 intermediate writes',{a:'end',z:14,c:accent,w:650});
        const fields=[['Max m',m===-Infinity?'−∞':number(m)],['Rescale α',seen?number(now.alpha):'·'],['Weight w',seen?number(now.w):'·']];
        fields.forEach(([name,v],k)=>{const x=84+136*k;
          out+=mid(x,154,name,C.mute,14)+mid(x,178,v,k===1?C.amber:C.text,19,750);
        });
        const mass=prev.den*lerp(1,now.alpha,reduce)+now.w*add;
        const acc=prev.acc*lerp(1,now.alpha,reduce)+now.w*values[j]*add;
        out+=l(28,187,412,187,'#286960')+mid(114,210,`Mass ℓ = ${number(mass)}`,C.mint,15)+mid(315,210,`Sum U = ${number(acc)}`,C.mint,15);
      }
      // Each segment is the contribution of a particular value to the running
      // numerator. During normalization each segment shrinks by the same factor.
      const terms=stream?[...prev.terms.map(z=>z*lerp(1,now.alpha,reduce)),now.w*values[j]*add]
          .map(z=>z*lerp(1,1/now.den,final)):probs.map((v,k)=>v*values[k]*final);
      const x0=20,scale=44;
      out+=t(x0,247,stream&&!final?'Unnormalized contributions':'Output contributions',{z:14,c:C.mute});
      let x=x0;
      out+=r(x0,256,400,19,'#101529',{r:5});
      terms.forEach((v,k)=>{
        out+=r(x,256,v*scale,19,col[k],{r:3});
        x+=v*scale;
      });
      if(!stream&&T<4)out+=mid(220,270,'Waiting for the complete row',C.mute,13);
      const explain=stream?`O~0~ = ${number(now.acc)} / ${number(now.den)} ≈ ${number(now.acc/now.den)}`:`O~0~ = sum of weighted values ≈ ${number(dense)}`;
      if(T<=4)out+=mid(220,311,stream?`Pair ${j+1} of 4   ·   rescale, then add`:(finished?'Four probabilities ready':'Save the score for softmax'),C.text,16);
      else out+=g(mid(220,311,explain,C.mint,17,750),q(4,4.55));
      return out;
    },
    read(T,s){
      if(T>4)return [s?'\\(U/\\ell\\approx 4.255\\) · no score row':'\\(PV\\approx 4.255\\) · two stored rows','good'];
      if(!s)return T>=4?['8 temporary scalars written','bad']:['Keep the score row in global memory'];
      return ['Carry \\(m,\\ell,U\\) across tiles','good'];
    }
  };

  // Per-response reward surrogate, excluding a KL penalty and any outer group
  // average. Derivatives are w.r.t. selected-token log probabilities, not logits.
  const tokens=['Think','→','9'],old=[.25,.4,.1],current=[.4,.25,.1];
  const ratios=current.map((value,i)=>value/old[i]),logs=ratios.map(Math.log);
  const L=ratios.length,sequence=Math.exp(sum(logs)/L),upper=1.2;
  const gain=ratio=>Math.min(upper,ratio);
  const derivative=ratio=>ratio>upper?0:ratio/L;
  const grpoGain=sum(ratios.map(gain))/L;
  scenes['grpo-variants']={
    title:'What gets clipped when one token spikes?',
    idea:'The same three-token answer has advantage \\(A=+1\\). Use the same illustrative clip band \\([0.8,1.2]\\) on both sides to isolate the unit of clipping. We maximize one response’s reward term and omit the KL penalty.',
    sides:['GRPO · one gate per token','GSPO · one gate per response'],
    neutral:true,h:350,
    beats:[
      ['Score tokens','Both policies score each chosen token after the same prefix. The first probability rises from 0.25 to 0.40. The second falls from 0.40 to 0.25.'],
      ['Form ratios','Divide new probability by old. The first two ratios are reciprocals. Their log changes cancel, so the geometric mean is \\((1.6\\times0.625\\times1)^{1/3}=1\\).'],
      ['Clip gains','For positive advantage, only the upper cap can limit the gain. GRPO caps the first term at 1.2 and keeps 0.625. GSPO tests the single ratio 1 and passes the whole answer.'],
      ['Backpropagate','Bars show \\(\\partial J/\\partial\\log\\pi_t\\), the local signal before shared parameters. GRPO gives an active token \\(r_t/3\\) and the capped token zero. GSPO gives each token \\(s/3\\) here. If the sequence exceeded the cap, all three signals would vanish.']
    ],
    draw(T,seq){
      const q=(a,b)=>seg(T,a,b),X=i=>78+142*i,accent=seq?C.mint:C.purple;
      const ratioPhase=q(1,1.45),gatePhase=q(1.4,1.98),clipping=q(2,2.68),back=q(3,3.73);
      let out=mid(220,20,'Chosen token · old → new probability',C.mute,14);
      tokens.forEach((token,i)=>{
        const x=X(i),enter=q(.07+i*.17,.52+i*.17);
        out+=box(x-61,31,122,32,token,{s:accent,f:seq?'#173d3c':'#373061',z:17,w:750});
        out+=g(mid(x,84,`${old[i].toFixed(2)} → ${current[i].toFixed(2)}`,C.text,15),enter);
        const sign=logs[i]>0?'+':'';
        out+=g(mid(x,110,`r~${i+1}~ = ${number(ratios[i])}`,C.blue,17,750)
          +mid(x,130,`Δ log π   ${sign}${number(logs[i])}`,C.mute,13.5),ratioPhase);
        const target=seq?220:x;
        out+=arrow(x,139,target,164,accent,{w:2,k:gatePhase,h:7});
        if(gatePhase>0&&gatePhase<1)out+=c(lerp(x,target,gatePhase),lerp(139,164,gatePhase),4,accent);
      });
      if(seq){
        const msg=clipping>.5?'s = 1.000   ·   gate open':'Geometric mean   s = 1.000';
        out+=g(box(36,167,368,35,msg,{z:17,w:750,c:accent,f:'#173d3c',s:accent}),gatePhase);
      }else{
        ratios.forEach((value,i)=>{
          const capped=clipping>.5&&value>upper;
          const msg=clipping>.5?(capped?'1.2 · capped':`${number(value)} · open`):`r~${i+1}~`;
          out+=g(box(X(i)-61,167,122,35,msg,{z:15,w:750,c:capped?C.rose:accent,s:capped?C.rose:accent,f:capped?'#4a2433':'#373061'}),gatePhase);
        });
      }
      const msg=seq?`Sequence gain   J = ${gain(sequence).toFixed(3)}`:`Mean gain   J ≈ ${number(grpoGain)}`;
      out+=g(mid(220,225,msg,accent,16,750),clipping);
      const intro=q(3,3.2);
      out+=g(mid(220,253,'Gradient per token log probability',C.mute,14),intro);
      ratios.forEach((value,i)=>{
        const x=X(i),grad=derivative(seq?sequence:value),height=grad*128*back,color=grad?accent:C.rose;
        out+=g(l(x-53,312,x+53,312,C.dim)+r(x-36,312-height,72,Math.max(2,height),color,{r:4})
          +mid(x,335,`${tokens[i]}   ${grad.toFixed(3)}`,color,15,750),intro);
        if(back>0&&back<1)out+=move(x,205,139,back,color);
      });
      if(T<1)out+=mid(220,222,'Same completion · same advantage',C.mute,16);
      return out;
    },
    read(T,s){
      if(T<=1)return ['One completion · \\(A=+1\\)'];
      if(T<=2)return [s?'One geometric mean':'Three probability ratios'];
      if(T<=3)return [s?'The two log changes cancel':'Only the first gain saturates'];
      return [s?'All three receive \\(1/3\\)':'First token receives zero',s?'good':'bad'];
    }
  };
}
