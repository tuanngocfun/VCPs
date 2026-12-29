{
  const {ink:C,seg,t,r,l,box,arrow,g}=V;
  const label=(x,y,s,color=C.text,z=14)=>t(x,y,s,{c:color,z,w:650});
  const mid=(x,y,s,color=C.text,z=14)=>t(x,y,s,{c:color,z,a:'middle',w:650});
  const memory=(T,side)=>{
    const bits=side?4:8;
    const {packed,scales,kv,workspace}=edgePlan(bits);
    const parts=[packed,scales,kv,workspace].map((x,i)=>x*seg(T,i,i+1));
    return {bits,parts,total:parts.reduce((a,b)=>a+b,0)};
  };
  scenes.compress={
    title:'Half the bits. Half the memory?',
    idea:'A field tablet has 512 MiB for inference. Pack the same 512 million weights two ways, then allocate the buffers that both designs need.',
    sides:['8 bits per weight','4 bits per weight'],
    beats:[
      ['Pack','Each square holds one byte. In the right panel, two weights share a byte. Both students have the same architecture.'],
      ['Scale','One 16-bit scale per group of 64 weights adds 16 million bytes to each plan. This example assumes symmetric quantization without padding.'],
      ['Cache','Each new token adds 16 KiB of BF16 keys and values. Both students keep 2,048 tokens, so both need another 32 MiB.'],
      ['Run','Reserve 96 MiB for temporary work. Distillation could shrink the student itself. To choose a plan, also test quality, kernel support and sustained device speed.']
    ],
    draw(T,side){
      const {bits,parts,total}=memory(T,side),colors=[C.purple,C.amber,C.blue,C.mint];
      let s=label(18,24,'16 weights',C.text,16)+t(420,24,2*bits+' bytes',{a:'end',c:C.purple,z:16});
      for(let i=0;i<16;i++){
        const x=20+25*i;
        s+=r(x,38,22,24,C.cell,{s:C.line});
        if(i<bits*2) for(let j=0;j<8/bits;j++){
          const k=seg(T,.63*i/(2*bits),.34+.63*i/(2*bits));
          s+=r(x+2+j*10,40,bits===4?8:18,20,j?C.blue:C.purple,{r:2,o:k});
        }
      }
      const scale=400/664;
      s+=label(18,96,'Resident MiB',C.text,15)+mid(20+scale*512,96,'512 MiB cap',C.amber,14)+r(20,111,400,36,C.cell);
      let x=20;
      parts.forEach((p,i)=>{s+=r(x,111,p*scale,36,colors[i],{r:1});x+=p*scale});
      s+=l(20+512*scale,102,20+512*scale,156,C.amber,{w:2,d:'4 3'});
      ['Weights','Scales','KV cache','Workspace'].forEach((name,i)=>{
        const x=20+(i%2)*209,y=186+Math.floor(i/2)*34;
        s+=r(x,y-11,10,10,colors[i],{r:2})+label(x+16,y,name,C.mute,14)+t(x+184,y,T<=i?'—':parts[i].toFixed(1),{c:colors[i],a:'end',z:16,m:true});
      });
      const color=total>512?C.rose:C.mint;
      return s+l(20,239,420,239,C.line)+label(20,274,total.toFixed(2)+' MiB',color,19)+t(420,274,Math.abs(total-512).toFixed(2)+(total>512?' over':' free'),{a:'end',z:16,c:color});
    },
    read(T,side){
      const {total}=memory(T,side);
      return [T===0?'512M weights to place':total.toFixed(2)+' MiB · '+(total>512?'over budget':T>=4?'fits the estimate':'allocated so far'),total>512?'bad':'good'];
    }
  };

  scenes['self-improve']={
    title:'What survives a blind review?',
    idea:'The tutor solves 30 more questions on its second revision. Compare a clean evaluation with an audit that uncovers 20 familiar templates among the wins.',
    sides:['Training overlap discovered','Independent test families'],
    beats:[
      ['Generate','For training question q17, draw four attempts at \\(6\\times 7\\). Verify the steps as well as the answer and keep at most one valid trace.'],
      ['Refit','Train each student from the same base. The first student generates the second pool. A fixed teacher with the same sampling budget is the control.'],
      ['Pair','Freeze the final candidate. Compare it with the base once per test family. Count gains and losses separately. The 300 shared successes and 150 shared failures cancel in the numerator.'],
      ['Audit','Left, removing 20 exposed wins changes both numerator and denominator. The remainder is diagnostic only. Right, a clean paired gain still needs uncertainty and control checks.']
    ],
    draw(T,side){
      const a=seg(T,0,1),b=seg(T,1,2),d=seg(T,2,3),e=seg(T,3,4);
      const leak=side?0:Math.round(20*e),p=tutorPairs(leak);
      let s=box(14,12,110,34,'q17 · 6 × 7',{c:C.amber})+arrow(126,29,150,29,C.mute,{k:a});
      [42,40,42,44].forEach((v,i)=>{
        const x=156+i*69,col=[C.mint,C.rose,C.mute,C.rose][i];
        s+=box(x,12,59,34,String(v),{s:col,c:col,o:.24+.76*a})+mid(x+29,65,['keep','miss','repeat','miss'][i],col,12);
      });
      s+=l(16,81,423,81,C.line);
      ['Base','Pool 1','Tutor 1','Pool 2','Tutor 2'].forEach((v,i)=>{
        const x=13+i*85;
        if(i)s+=arrow(x-15,114,x-3,114,C.mute,{k:seg(b,(i-1)/4,i/4),h:5});
        s+=box(x,97,70,34,v,{z:13,c:i%2?C.amber:C.purple,o:i ? .28+.72*seg(b,(i-1)/4,i/4) : 1});
      });
      s+=label(16,166,'Paired outcomes',C.mute)+t(424,166,p.n+' families',{a:'end',z:14,c:C.mute});
      const bins=[300,p.gains,p.losses,150],colors=[C.blue,C.mint,C.rose,C.dim];
      s+=r(16,179,408,24,C.cell);
      let x=16;
      bins.forEach((v,i)=>{s+=r(x,179,v*.816*d,24,colors[i],{r:1});x+=v*.816*d});
      if(leak)s+=r(x,179,408-(x-16),24,C.cell,{s:C.amber,d:'2 2',r:0});
      s+=g(label(16,226,p.gains+' gains',C.mint)+label(116,226,'10 losses',C.rose)+label(214,226,'450 unchanged',C.blue),d);
      return s+g(box(16,249,408,42,side?'Clean split · compare with the control':leak+' overlaps · hold release',{c:side?C.mint:C.amber,s:side?C.mint:C.amber}),e);
    },
    read(T,side){
      if(T<2)return [T<1?'Training · one question':'Two rounds of verified self-training','plain'];
      if(T<3)return ['Evaluation · one draw per model','plain'];
      const p=tutorPairs(side?0:Math.round(20*seg(T,3,4)));
      return [`${p.gains-p.losses} / ${p.n} = +${p.delta.toFixed(2)} percentage points`,side?'good':'bad'];
    }
  };
}
