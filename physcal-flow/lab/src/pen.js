import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createElement, Play, Pause, RotateCcw } from 'lucide'

// DATA_SPEC §3. Millimetres, right-handed layout, +Y up and +Z towards
// the writer (the recording spec uses Z up and Y away from the writer).
const rad = Math.PI/180
const cameraOffset = -500 * Math.cos(35*rad) / Math.SQRT2
export const CAMERA_A = [cameraOffset, 500 * Math.sin(35*rad), cameraOffset]
export const MARKS = [75, 102, 128]
const CARD_DISTANCE = 90, CARD_WIDTH = 180, CARD_HEIGHT = 100
const END = 6, WRITER = [-38, 300, 390]
const axisY = new T.Vector3(0, 1, 0)

export function pose(seconds) {
  const t = T.MathUtils.clamp(seconds, 0, END)
  // Two connected-loop strokes, a 500 ms pen lift and a final lift.
  const second = t >= 3.1
  const u = Math.min(1, (second ? t-3.1 : t)/2.6)
  const phase = u*8*Math.PI
  const x = (second ? 3 : -35) + u*32 + 2.8*Math.sin(phase)
  const z = 9 - 6*(1-Math.cos(phase))
  const lift = second ? Math.max(0, (t-5.7)/.3) : Math.max(0, (t-2.6)/.5)
  const raised = second ? 8*lift : 6*Math.sin(Math.PI*lift)
  const tilt = (51 + 4*Math.sin(2*t))*rad
  const az = (.82 + .09*Math.cos(4*t))
  return {
    tip: new T.Vector3(x + (second ? 0 : lift*6), raised, z),
    axis: new T.Vector3(Math.cos(tilt)*Math.cos(az), Math.sin(tilt), Math.cos(tilt)*Math.sin(az)),
    contact: t <= 2.6 || (second && t <= 5.7),
  }
}

// Intersect an eye-to-point segment with the finite card. This only tests
// occlusion by the card. A hand and the optical behaviour of a phone are absent.
export function blocked(eye, point) {
  const normal = v => (v.x + v.z)/Math.SQRT2 + CARD_DISTANCE
  const a = normal(eye), b = normal(point)
  if (a*b >= 0) return false
  const p = eye.clone().lerp(point, a/(a-b))
  return p.y >= 0 && p.y <= CARD_HEIGHT && Math.abs(p.x-p.z)/Math.SQRT2 <= CARD_WIDTH/2
}

function add(parent, geom, color, x=0, y=0, z=0) {
  const material = color.isMaterial ? color : new T.MeshPhongMaterial({color, shininess: 45})
  const mesh = new T.Mesh(geom, material)
  mesh.position.set(x,y,z)
  parent.add(mesh)
  return mesh
}

function printed(width, height, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = width*5
  canvas.height = height*5
  const ctx = canvas.getContext('2d')
  ctx.scale(5,5)
  paint(ctx)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return new T.MeshBasicMaterial({map,side:T.DoubleSide})
}

function setupDesk(scene) {
  const grid = new T.GridHelper(2200,110,0x23425f,0x182e46)
  grid.position.y = -8
  scene.add(grid)
  add(scene, new RoundedBoxGeometry(262, 6, 184, 5, 3), 0x1c2a3e, 0,-4)
  add(scene, new RoundedBoxGeometry(255, 1, 177, 2, .45), 0x303e53, 0,-.84)
  const paper = printed(210,148,ctx => {
    ctx.fillStyle = '#f5eedf'
    ctx.fillRect(0,0,210,148)
    ctx.translate(105,74)
    ctx.fillStyle = '#c9d0cd'
    for (let y=-34; y<=38; y+=8) {
      ctx.fillRect(-41,y,39,.36)
      ctx.fillRect(3,y,39,.36)
    }
    ctx.strokeStyle = '#abb9bd'
    ctx.lineWidth = .35
    ctx.strokeRect(-45,-40,90,80)
    ctx.fillStyle = '#447a9c'
    for (const y of [-38,-13,13,38]) for (let x=-44; x<=44; x+=22) {
      ctx.fillRect(x-2,y-.24,4,.48)
      ctx.fillRect(x-.24,y-2,.48,4)
    }
    ctx.fillStyle = '#4a5765'
    ctx.font = 'bold 3px monospace'
    ctx.fillText('100 mm',-6,60)
    ctx.fillRect(-50,53,100,.35)
    for(let x=-50;x<=50;x+=5) ctx.fillRect(x,53,.35,x%10 ? 1.5 : 3)
    ctx.fillStyle = '#cf542b'
    ctx.beginPath()
    ctx.arc(-55,0,2,0,Math.PI*2)
    ctx.fill()
  })
  add(scene, new T.PlaneGeometry(210,148),paper).rotation.x = -Math.PI/2
  const card = new T.Group()
  const corner = -CARD_DISTANCE/Math.SQRT2
  card.position.set(corner,0,corner)
  card.rotation.y = Math.PI/4
  scene.add(card)
  const pattern = printed(CARD_WIDTH,CARD_HEIGHT,ctx => {
    const grad = ctx.createLinearGradient(0,0,0,100)
    grad.addColorStop(0,'#2e536d')
    grad.addColorStop(1,'#172940')
    ctx.fillStyle = grad
    ctx.fillRect(0,0,180,100)
    ctx.fillStyle = '#79f2dd'
    ctx.fillRect(0,0,180,1)
    for (let y=0; y<=100; y+=2) {
      const w = y%10 ? 3 : 7
      ctx.fillRect(0,y,w,.44)
      ctx.fillRect(180-w,y,w,.44)
    }
    ctx.fillStyle='#57829d'
    for(let x=15;x<=165;x+=10) for(let y=10;y<100;y+=10) ctx.fillRect(x,y,.55,.55)
    ctx.fillStyle='#76b4ce'
    ctx.fillRect(86,50,8,.45)
    ctx.fillRect(90,46,.45,8)
  })
  add(card, new T.PlaneGeometry(CARD_WIDTH,CARD_HEIGHT),pattern,0,CARD_HEIGHT/2)
  for (const x of [-81,81]) add(card,new RoundedBoxGeometry(13,5,12,2,1),0x16263d,x,2.5)
  return card
}

function stylus(scene) {
  const pen = new T.Group()
  scene.add(pen)
  function section(start, stop, bottom, top, color) {
    add(pen,new T.CylinderGeometry(top,bottom,stop-start,48),color,0,(start+stop)/2)
  }
  section(0,3,.45,1,0x232934)
  section(3,15,1,4.45,0xb2c1cc)
  section(15,50,4.45,4.45,0xee6520)
  section(50,132,4.45,4.45,0xffefcc)
  for (let i=18; i<=30; i+=2.5) section(i,i+.55,4.52,4.52,0xb8471c)
  section(48,51,4.56,4.56,0x596376)
  section(131,133,4.49,4.42,0xff8e4c)
  for (const mm of MARKS) section(mm-1.5,mm+1.5,4.53,4.53,0x101722)
  return pen
}

const layout = `
<style>
.pen-lab .viewport{height:clamp(390px,55vh,620px)}
.pen-lab .pen-data{padding:18px 20px;display:grid;gap:18px}
.pen-lab .pen-data div{display:flex;justify-content:space-between;font-size:13px;color:var(--muted)}
.pen-lab .pen-data output{font:var(--mono);color:var(--white)}
.pen-lab #penStatus,.pen-lab #penContact{color:var(--teal)}
.pen-lab .pen-data p{font-size:13px;margin:0;padding-top:16px;border-top:1px solid var(--line)}
.pen-lab .pen-control{display:flex;align-items:center;padding:14px;gap:15px;border-top:1px solid var(--line)}
.pen-lab #penPlay{width:96px}
.pen-lab #penSeek{flex:1;min-width:0;accent-color:var(--orange);cursor:ew-resize;padding:0}
.pen-lab #penTime{font:var(--mono);color:var(--muted)}
.pen-lab .chip{pointer-events:none}
.pen-lab .bar span.angles{display:flex;gap:4px}
@media(max-width:1050px){.pen-lab aside.panel{grid-row:auto}.pen-lab .viewport{height:clamp(315px,62vw,480px)}}
@media(max-width:530px){.pen-lab .bar button{font-size:11px;padding:0 6px}.pen-lab .pen-control{gap:6px;padding:10px}.pen-lab #penPlay{width:82px}}
</style>
<section class="intro">
  <div><h1>Pen visibility</h1><p>Switch to Camera A to see which parts of the stylus the card hides.</p></div>
  <button id="penScreen" aria-pressed="true">Remove card</button>
</section>
<div class="grid">
  <div class="panel">
    <div class="bar">
      <h2><span class="dot"></span>Writing rig</h2>
      <span class="angles"><button class="flat" id="penWriter" aria-pressed="true">Writer</button>
      <button class="flat" id="penCamera" aria-pressed="false">Camera A</button></span>
    </div>
    <div class="viewport">
      <canvas id="penCanvas" aria-label="3D desk with a marked stylus, paper and removable card"></canvas>
      <span class="tag">SYNTHETIC PATH</span><span class="chip">Drag to orbit</span>
    </div>
    <div class="pen-control">
      <button class="accent" id="penPlay"></button>
      <input id="penSeek" aria-label="Pen playback time in seconds" type="range" min="0" max="6" step=".01" value="3.8">
      <output id="penTime"></output>
    </div>
  </div>
  <aside class="panel">
    <div class="bar"><h2><span class="dot teal"></span>Line of sight</h2></div>
    <div class="pen-data">
      <div>Tip <output id="penStatus"></output></div>
      <div>Contact <output id="penContact"></output></div>
      <div>Visible bands <output id="penBands"></output></div>
      <div>Card height <output id="penHeight"></output></div>
      <div>Pen angle <output id="penAngle"></output></div>
      <p>Three bands sit 75, 102 and 128 mm from the tip. The 180 mm wide card stands 90 mm from the page centre.</p>
      <p>Visibility tests the card alone. The loops are generated in millimetres. No hand, recording or model prediction is involved.</p>
    </div>
  </aside>
</div>`

export function mountPen(container) {
  const root = document.createElement('section')
  root.className = 'pen-lab'
  root.innerHTML = layout
  container.replaceChildren(root)
  const $ = id => root.querySelector('#pen'+id)
  const canvas = $('Canvas')
  const renderer = new T.WebGLRenderer({canvas,antialias:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  const scene = new T.Scene()
  scene.background = new T.Color(0x0c1a2c)
  const camera = new T.PerspectiveCamera(30,1,1,2000)
  camera.position.fromArray(WRITER)
  const controls = new OrbitControls(camera,canvas)
  controls.target.set(0,36,0)
  controls.maxPolarAngle = Math.PI*.47
  controls.enablePan = controls.enableZoom = false
  controls.update()
  const card = setupDesk(scene), pen = stylus(scene)
  const shade = printed(72,16,ctx => {
    ctx.scale(36,8)
    const grad = ctx.createRadialGradient(1,1,0,1,1,1)
    grad.addColorStop(0,'#27313f70')
    grad.addColorStop(1,'#27313f00')
    ctx.fillStyle = grad
    ctx.fillRect(0,0,2,2)
  })
  shade.transparent = true
  shade.depthWrite = false
  const shadow = add(scene, new T.PlaneGeometry(72,16),shade)
  shadow.rotation.x = -Math.PI/2
  scene.add(new T.HemisphereLight(0xfff9ec,0x8795bb,1.55))
  const key = new T.DirectionalLight(0xfff0d8,2.2)
  key.position.set(-2,3,1)
  const rim = new T.DirectionalLight(0x8eddfc,1.3)
  rim.position.set(1,2,-2)
  scene.add(key,rim)
  // Store each stroke separately so an airborne traversal never leaves ink.
  const hz = 120
  const ink = [0,3.1].map(start => {
    const steps = 2.6*hz
    const points = Array.from({length:steps+1},(_,i)=>pose(start+i/hz).tip.setY(.16))
    // TubeGeometry defaults to equal arc lengths. Use the recorded time
    // parameter here so the ink tracks the moving tip at variable speed.
    const path = new T.CatmullRomCurve3(points)
    path.getPointAt = path.getPoint
    path.getTangentAt = path.getTangent
    const geo = new T.TubeGeometry(path,steps,.42,6,false)
    add(scene,geo,new T.MeshBasicMaterial({color:0x174989}))
    return {geo,start}
  })
  let time = 3.8, raf = 0, last = 0, playing = false
  function render() {
    const {tip,axis,contact} = pose(time)
    pen.position.copy(tip)
    shadow.position.set(tip.x+30,.065,tip.z)
    shade.opacity = 1-tip.y/9
    pen.quaternion.setFromUnitVectors(axisY,axis)
    const hidden = p => card.visible && blocked(camera.position,p)
    $('Status').textContent = hidden(tip) ? 'Hidden' : 'Visible'
    $('Contact').textContent = contact ? 'On paper' : 'Lifted'
    $('Height').textContent = card.visible ? CARD_HEIGHT+' mm' : 'Removed'
    $('Bands').textContent = MARKS.filter(mm=>!hidden(tip.clone().addScaledVector(axis,mm))).length+' / 3'
    $('Angle').textContent = (Math.asin(axis.y)/rad).toFixed(1)+'°'
    $('Time').textContent = time.toFixed(2)+' s'
    $('Seek').value = time
    for (const {geo,start} of ink) {
      geo.setDrawRange(0,36 * Math.floor(hz * T.MathUtils.clamp(time-start,0,2.6)))
    }
    renderer.render(scene,camera)
  }
  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    camera.aspect = canvas.clientWidth/canvas.clientHeight
    camera.fov = 2*Math.atan(Math.max(.272,.308/camera.aspect))/rad
    camera.updateProjectionMatrix()
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    render()
  }
  function tick(now) {
    time = Math.min(END,time+(now-last)/1000)
    last = now
    render()
    if(time >= END) play(false)
    else raf = requestAnimationFrame(tick)
  }
  function play(go) {
    playing = go
    cancelAnimationFrame(raf)
    if (go) {
      if (time >= END) time = 0
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
    const replay = time >= END
    $('Play').replaceChildren(createElement(go ? Pause : replay ? RotateCcw : Play),
      go ? 'Pause' : replay ? 'Replay' : 'Play')
  }
  function choose(view) {
    $('Camera').setAttribute('aria-pressed',view === CAMERA_A)
    $('Writer').setAttribute('aria-pressed',view === WRITER)
    if (view) {
      camera.position.fromArray(view)
      controls.update()
      render()
    }
  }
  $('Play').onclick = ()=> play(!playing)
  $('Writer').onclick = ()=> choose(WRITER)
  $('Camera').onclick = ()=> choose(CAMERA_A)
  $('Seek').oninput = () => {
    time = $('Seek').valueAsNumber
    play(false)
    render()
  }
  $('Screen').onclick = () => {
    card.visible = !card.visible
    $('Screen').setAttribute('aria-pressed',card.visible)
    $('Screen').textContent = card.visible ? 'Remove card' : 'Add card'
    render()
  }
  controls.addEventListener('change', render)
  controls.addEventListener('start', ()=> choose(null))
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  play(false)
  resize()
  return () => {
    cancelAnimationFrame(raf)
    observer.disconnect()
    controls.dispose()
    scene.traverse(obj => {
      obj.geometry?.dispose()
      obj.material?.map?.dispose()
      obj.material?.dispose()
    })
    renderer.dispose()
    root.remove()
  }
}
