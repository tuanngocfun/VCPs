// Project the tensor from a movable camera above its three positive faces.
// Each cell on the detached plane represents one head at one layer.
function cacheVolume(host) {
  host.innerHTML = `<section class="kvol">
    <div class="kvol-bar"><strong>Inside the KV cache</strong><button data-build>▷ Build</button></div>
    <div class="kvol-body">
      <div class="kvol-story">
        <div class="kvol-steps">${['Key + value','One token','Full chat'].map((name,i)=>
          `<button data-stage="${i}"><span>0${i+1} · ${name}<b></b></span><code></code></button>`).join('')}</div>
        <p aria-live="polite"></p>
      </div>
      <div class="kvol-space">
        <canvas tabindex="0" aria-label="KV cache volume. Drag or press arrow keys to rotate."></canvas>
        <div><span>Drag or use arrow keys to rotate</span><button data-reset>Reset view</button></div>
      </div>
    </div>
  </section>`;
  const $ = selector => host.querySelector(selector);
  const canvas = $('canvas'), ctx = canvas.getContext('2d');
  const steps = [...host.querySelectorAll('[data-stage]')];
  let yaw = .68, pitch = .41, stage = 1, gap = .85, frame, timer, drag;
  let heads = 8, tokens = 128, chat = 'A';
  const mint = '#60e3bf', blue = '#90bcff', amber = '#ffd375', purple = '#bbadff';
  const clamp = (v,a,b) => Math.max(a, Math.min(v,b));
  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width*dpr) || canvas.height !== Math.round(height*dpr)) {
      canvas.width = Math.round(width*dpr);
      canvas.height = Math.round(height*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,width,height);
    const X = tokens / 448, Y = 2, Z = heads / 4, end = X - 1/448;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    function project([x,y,z]) {
      x -= X/2; y -= Y/2; z -= Z/2;
      const depth = x*sy + z*cy;
      const f = 12 / (12 - depth*cp - y*sp);
      return [f*(x*cy - z*sy), f*(depth*sp - y*cp)];
    }
    // Keep the fitting box fixed while the one-token slab slides in.
    const corners = [0,X+.85].flatMap(x=>[0,Y].flatMap(y=>[0,Z].map(z=>project([x,y,z]))));
    const xs = corners.map(p=>p[0]), ys = corners.map(p=>p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    const w = Math.max(...xs)-x0, h = Math.max(...ys)-y0;
    const scale = Math.min((width-52)/w,(height-88)/h);
    const point = p => {
      const [u,v] = project(p);
      return [width/2 + 9 + (u-x0-w/2)*scale, height/2 - 3 + (v-y0-h/2)*scale];
    };
    function shape(points, fill, stroke, thick=1) {
      ctx.beginPath();
      points.forEach(([x,y],i)=> i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
      if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill();}
      ctx.strokeStyle=stroke;ctx.lineWidth=thick;ctx.stroke();
    }
    function face(origin, u, v, cols, rows, fill, grid, highlight=false) {
      const at = (a,b) => point(origin.map((n,i)=>n + (u===along && i===0 && a<cols ? a*64/448 : a*u[i]/cols) + b*v[i]/rows));
      shape([at(0,0),at(cols,0),at(cols,rows),at(0,rows)],fill,grid);
      for(let i=1;i<cols;i++) shape([at(i,0),at(i,rows)],null,grid,.75);
      for(let i=1;i<rows;i++) shape([at(0,i),at(cols,i)],null,grid,.75);
      if(highlight) shape([at(0,15),at(1,15),at(1,16),at(0,16)],amber,'#fff7db',1.5);
    }
    const blocks = tokens/64, all = stage===2;
    const along=[end,0,0], up=[0,Y,0], back=[0,0,Z];
    face([0,Y,0],along,back,blocks,heads,all?'#366f83':'#26475d','#60e3bf80');
    face([0,0,Z],along,up,blocks,16,all?'#334e8b':'#24345b','#90bcff70');
    face([end,0,0],back,up,heads,16,'#343562','#bbadff70');
    if (gap > .01) {
      ctx.setLineDash([3,4]);
      for(const y of [0,Y]) for(const z of [0,Z]) shape([point([end,y,z]),point([end+gap,y,z])],null,'#cdd9ff66');
      ctx.setLineDash([]);
    }
    const last = X+gap;
    face([last,0,0],back,up,heads,16,stage===1?'#87572a':'#49417b',stage===1?amber:'#bbadffaf',stage===0);
    function label(text,x,y,color) {
      ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold '+(width<350?11:12)+'px system-ui';ctx.fillText(text,x,y);
    }
    function callout(p,x,y,text,color,dir) {
      const [a,b] = point(p);
      shape([[a,b],[x,y+dir*11]],null,color,1);
      ctx.beginPath();ctx.arc(a,b,2.5,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      label(text,x,y,color);
    }
    callout([end/2,0,Z],width*.31,height-17,tokens+' tokens',blue,-1);
    callout([last,0,Z/2],width*.78,height-17,heads+' KV heads',purple,-1);
    const [ax,ay] = point([0,Y/2,Z]);
    shape([[ax,ay],[26,ay]],null,mint);
    ctx.save();ctx.translate(15,ay);ctx.rotate(-Math.PI/2);label('16 layers',0,0,mint);ctx.restore();
    callout([last,Y,0],width-72,17,['1 cell · 256 B','1 token · '+heads*4+' KiB','Chat '+chat+' · '+tokens*heads/256+' MiB'][stage],amber,1);
  }
  function choose(n,animate=true) {
    stage=n;
    const kib=4*heads, mib=tokens*kib/1024;
    const values=['256 B',kib+' KiB',mib+' MiB'];
    const code=['cell = 2 × 64 × 2',`token = 256 × ${heads} × 16`,`MiB = ${kib} × ${tokens} / 1024`];
    steps.forEach((button,i)=>{
      button.setAttribute('aria-pressed',String(n===i));
      button.querySelector('b').textContent=values[i];
      button.querySelector('code').textContent=code[i];
    });
    $('p').textContent=[
      'Each cell stores a key and a value. Both hold 64 BF16 numbers at 2 bytes each.',
      `The gold slice holds ${heads*16} cells for one position. It is the last token of Chat ${chat}, pulled out for inspection.`,
      `Chat ${chat} holds ${tokens} slices. The long axis groups them in bands of 64. This counts KV data only.`
    ][n];
    canvas.setAttribute('aria-label',`Chat ${chat}, ${tokens} tokens × ${heads} KV heads × 16 layers, ${mib} MiB. Drag or press arrow keys to rotate.`);
    cancelAnimationFrame(frame);
    const from=gap, target=n===2?0:.85, start=performance.now();
    if(!animate || quiet() || from===target){gap=target;draw();return;}
    function tween(time){
      const t=clamp((time-start)/550,0,1);
      gap=from+(target-from)*t*t*(3-2*t);
      draw();
      if(t<1)frame=requestAnimationFrame(tween);
    }
    frame=requestAnimationFrame(tween);
  }
  const build=$('[data-build]');
  function stop(){clearInterval(timer);timer=null;build.textContent='↻ Replay';}
  build.onclick=()=>{
    if(timer){stop();return;}
    choose(0);build.textContent='■ Stop';
    timer=setInterval(()=>{
      if(!host.isConnected){stop();return;}
      choose(stage+1);if(stage===2)stop();
    },2200);
  };
  steps.forEach((button,i)=>button.onclick=()=>{stop();choose(i);});
  function rotate(x,y){yaw=clamp(x,.42,1.21);pitch=clamp(y,.15,.77);draw();}
  $('[data-reset]').onclick=()=>rotate(.68,.41);
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch];};
  canvas.onpointermove=e=>{if(drag)rotate(drag[2]+(e.clientX-drag[0])*.008,drag[3]+(e.clientY-drag[1])*.006);};
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onkeydown=e=>{
    const move={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,.08],ArrowDown:[0,-.08]}[e.key];
    if(move){e.preventDefault();rotate(yaw+move[0],pitch+move[1]);}
  };
  const observer=new ResizeObserver(draw);
  observer.observe(canvas);
  cleanups.push(()=>{stop();cancelAnimationFrame(frame);observer.disconnect();});
  return (alt,rowIndex)=>{
    heads=alt?2:8;tokens=[128,512,2048][rowIndex];chat='ABC'[rowIndex];
    choose(stage,false);
  };
}
