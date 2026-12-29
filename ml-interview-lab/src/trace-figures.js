
// Insets encode spatial relationships that individual rows cannot show.
function traceFigure(id,ex,alt,i){
  const ids='ABCD', rows=ex.rows;
  const head=(left,right)=>`<div class="tx-legend"><span>${richText(left)}</span><b>${richText(right)}</b></div>`;
  const band=(values,active,labels,mark=-1)=>`<div class="tx-band">
    ${values.map((v,k)=>v>0?`<span style="--v:${v}%;--t:${k*65}ms" data-tint="${k}" class="${(Array.isArray(active)?active.includes(k):active===k)?'hit':''}">${esc(labels[k])}</span>`:'').join('')}
    ${mark>=0?`<i style="left:${mark}%" title="Cutoff ${mark}%"></i>`:''}
  </div>`;
  const slots=(label,values,hit)=>`<div class="tx-grid"><strong>${esc(label)}</strong>${values.map((v,k)=>`<span data-tint="${v ? ids.indexOf(v) : -1}" style="--t:${k*60}ms" class="${v===hit?'hit':''}">${esc(v||'·')}</span>`).join('')}</div>`;

  if(id==='rope'){
    const [q,k]=rows[i].cells[0].split(', ').map(Number);
    const step=alt?60:30;
    const ray=(pos,ink)=>`<g style="--angle:${-pos*step}deg" class="tx-ray" stroke="${ink}"><path d="M70 65 H122" stroke-width="2.6"/><circle cx="122" cy="65" r="3" fill="${ink}"/></g>`;
    return `<svg class="tx-sketch" viewBox="0 0 316 130" role="img" aria-label="Rotation of query and key on the unit circle">
      <circle cx="70" cy="65" r="52"/><path d="M10 65H130M70 5V125" stroke-dasharray="3 3"/>
      ${ray(q,'#ffcf81')}${ray(k,'#81ddff')}
      <text x="147" y="31" fill="#ffcf81">Q<tspan dy="3" font-size="9">${q}</tspan><tspan dy="-3"> ↺ ${q*step}°</tspan></text>
      <text x="147" y="55" fill="#81ddff">K<tspan dy="3" font-size="9">${k}</tspan><tspan dy="-3"> ↺ ${k*step}°</tspan></text>
      <text x="147" y="84" fill="#e0dcfb">Δ = ${rows[i].cells[2]}</text>
      <text x="147" y="107" fill="#85ebc8">cos Δ = ${rows[i].cells[3]}</text>
    </svg>`;
  }
  if(id==='uniform'){
    const b=alt?4:2,z=i+1,lo=Math.max(0,z-b),hi=Math.min(z,2);
    const x=v=>14+45*v,y=v=>107-23*v;
    return `<svg class="tx-sketch" viewBox="0 0 316 130" role="img" aria-label="All pairs of waits that sum to ${z} seconds and their projection onto the first wait">
      <rect x="${x(0)}" y="${y(b)}" width="90" height="${b*23}" fill="#27314c"/>
      <path d="M${x(lo)} 107V${y(z-lo)} L${x(hi)} ${y(z-hi)} V107Z" fill="#5cead825" stroke-dasharray="3 3"/>
      <path class="tx-stroke" pathLength="1" d="M${x(lo)} ${y(z-lo)} L${x(hi)} ${y(z-hi)}" stroke="#ffcf81" stroke-width="3"/>
      <path d="M${x(lo)} 107 H${x(hi)}" stroke="#72e9cb" stroke-width="4"/>
      <text x="10" y="125">0</text><text x="100" y="125">2</text><text x="4" y="${y(b)-2}">${b}</text>
      <text x="132" y="38" fill="#ffcf81">x + y = ${z}</text>
      <text x="132" y="65" fill="#72e9cb">x ∈ [${lo}, ${hi}]</text>
      <text x="132" y="92">Width ${hi-lo} / area ${2*b}</text>
    </svg>`;
  }
  if(id==='kmeans'){
    const center=alt?6:10, distance=[1,4,8][i], target=distance*2<center?0:center;
    return head('Nearest depot',`Boundary ${center/2} km`)+`<svg class="tx-sketch" viewBox="0 0 316 84" role="img" aria-label="Location of each stop and midpoint between depots">
      <path d="M18 40H298" stroke-width="2"/><path d="M${18+14*center} 12V72" stroke="#ad94ff" stroke-dasharray="3 3"/>
      <path class="tx-stroke" pathLength="1" d="M${18+28*distance} 40H${18+target*28}" stroke-width="4" stroke="#98e0ce"/>
      ${[0,center].map((x,j)=>`<rect x="${12+28*x}" y="34" width="12" height="12" fill="#81bbff"/><text x="${18+28*x}" y="65" text-anchor="middle">${j?'B':'A'}</text>`).join('')}
      ${[1,4,8].map((x,j)=>`<circle cx="${18+28*x}" cy="40" r="${j===i?6:4}" fill="${j===i?'#ffcf81':'#aaabd9'}"/><text x="${18+28*x}" y="26" text-anchor="middle">${'PQR'[j]}</text>`).join('')}
    </svg>`;
  }
  if(id==='lora'){
    const [x,y]=rows[i].cells[1].split(' × ').map(Number),r=alt?8:2;
    return head('Trainable factors','Grid area \\(\\propto\\) weights')+`<svg class="tx-sketch" viewBox="0 0 320 124" role="img" aria-label="Shapes of frozen matrix and bottleneck adapter">
      <rect x="5" y="24" width="${x*.64}" height="${y*.64}" fill="#313450"/>
      <rect x="171" y="24" width="${x*.64}" height="${r*.64}" fill="#ffc67c" stroke="#ffc67c"/>
      <rect x="151" y="24" width="${r*.64}" height="${y*.64}" fill="#85e9c7" stroke="#85e9c7"/>
      <text x="5" y="15">W<tspan dy="3" font-size="9">0</tspan><tspan dy="-3">  ${y}×${x}</tspan></text><text x="145" y="15" fill="#85e9c7">B</text>
      <text x="171" y="15" fill="#ffc67c">A  ${r}×${x}</text><text x="169" y="60" fill="#85e9c7">B  ${y}×${r}</text>
      <text x="169" y="87">ΔW = B · A</text><text x="5" y="121">Frozen</text><text x="146" y="121">Train ${r*(x+y)} weights</text></svg>`;
  }

  switch(id){
    case 'nucleus':{
      const mass=rows.map(r=>parseFloat(r.cells[2])-parseFloat(r.cells[1]));
      const kept=mass.map((n,j)=>rows[j].cells[3]==='Dropped'?0:n);
      const z=kept.reduce((a,b)=>a+b);
      return head('Ranked token mass',`Cut at \\(p = ${alt?'0.90':'0.60'}\\)`)+band(mass,i,ids,alt?90:60)
        +head(`Renormalize \\(${z}\\%\\) to \\(100\\%\\)`,`${kept.filter(Boolean).length} survive`)+band(kept.map(n=>100*n/z),i,ids);
    }
    case 'contrastive':{
      const weights=rows.map(r=>parseFloat(r.cells[3]));
      return head('Softmax probability',`Match A · ${weights[0]}%`)+band(weights.map(x=>x*100/weights.reduce((a,b)=>a+b)),i,ids);
    }
    case 'packing':{
      const grid=[];
      for(const r of rows.slice(0,i+1)){
        const j=Number(r.cells[2].slice(-1))-1;
        grid[j]??=[];
        grid[j].push(...Array(Number(r.cells[0].split(' ')[2])).fill(r.cells[0][0]));
      }
      const used=grid.flat().length,cap=grid.length*8;
      return head('Placed so far',`${used} / ${cap} slots`)+grid.map((s,j)=>slots(`Row ${j+1}`,s.concat(Array(8-s.length).fill('')),rows[i].cells[0][0])).join('');
    }
    case 'llm-serving':{
      const free=alt?['A','C','C','','','']:['A','','','','C','C'];
      return head('One letter per token',`Finish at tick ${alt?4:6}`)+slots('Tick',[1,2,3,4,5,6])+slots('Slot 1',free,ids[i])+slots('Slot 2',['B','B','B','B','',''],ids[i]);
    }
    case 'debug-transformer':
    case 'leakage':{
      const offset=id==='leakage'?0:3, keys=offset+rows.length;
      const mask=rows.map((row,j)=>Array.from({length:keys},(_,k)=>{
        const last=offset?(alt?j+offset:j):(alt?j:keys-1);
        return k<=last?(offset?(k+1)*10:k+1):'×';
      }));
      return head('Values seen by each query','\\(\\times\\) masked')+mask.map((vs,j)=>`<div class="tx-grid ${j===i?'tx-current':''}"><strong>Q<sub>${j+offset}</sub></strong>${vs.map((v,k)=>`<span style="--t:${k*70}ms" data-tint="${v==='×'?-1:k>j+offset?0:3}">${v}</span>`).join('')}</div>`).join('');
    }
    case 'ddp':
      return head('Weight per token','A = 1 token · B = 4')+band(alt?[20,20,20,20,20]:[50,12.5,12.5,12.5,12.5],i===0?0:i===1?[1,2,3,4]:[0,1,2,3,4],['A','B','B','B','B']);
    case 'grpo':{
      const n=rows.filter(r=>r.cells[2]==='R = 1').length;
      return head('Pool all four rewards',`\\(\\mu = ${n/4},\\ \\sigma = ${Math.sqrt(n/4*(1-n/4))}\\)`)+
      `<div class="tx-pool">${rows.map((r,k)=>`<span class="${i===k?'tx-focus':''}">s<sub>${k+1}</sub> · ${esc(r.cells[2].slice(-1))}</span>`).join('')}<b>→</b><strong>${n}/4</strong></div>`;
    }
    case 'alignment':
    case 'ppo':
    case 'grpo-variants':
    case 'mopd-pipeline':{
      const nums=rows.map(r=>parseFloat(r.cells[3].replace('−','-'))),max=Math.max(...nums.map(Math.abs),1);
      return head(ex.columns[3],'−   /   0   /   +')+rows.map(({cells},j)=>{
        const x=nums[j];
        return `<div class="tx-delta ${j===i?'tx-current':''}"><span>${esc(cells[0])}</span><div><i style="--v:${Math.abs(x)/max*50}%;${x<0?'right:50%;background:#ffa3ad':'left:50%'}"></i></div><b>${esc(cells[3])}</b></div>`;
      }).join('');
    }
    default:return '';
  }
}
