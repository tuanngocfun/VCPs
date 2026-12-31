// SI units, Y up. Both cameras read the same sampled rigid-body poses.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { SIZE, RADIUS as R, HEIGHT as H } from './physics.js'

const TAU = Math.PI * 2
const mix = T.MathUtils.lerp

function texture(size, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.scale(size, size)
  paint(ctx)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function mesh(parent, geometry, material, y = 0) {
  const obj = new T.Mesh(geometry, material)
  parent.add(obj)
  obj.position.y = y
  return obj
}

function face(n) {
  const map = texture(256, ctx => {
    ctx.fillStyle = '#fff6e4'
    ctx.fillRect(0, 0, 1, 1)
    function dot(x, y) {
      const radius = n === 1 ? .145 : .093
      const g = ctx.createRadialGradient(x, y + radius * .25, 0, x, y, radius)
      g.addColorStop(0, n === 1 ? '#fb4224' : '#293242')
      g.addColorStop(.88, n === 1 ? '#a60e04' : '#05080e')
      g.addColorStop(.95, '#81756a')
      g.addColorStop(1, '#fffaf1')
      ctx.fillStyle = g
      ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
    }
    if (n % 2) dot(.5, .5)
    if (n >= 2) { dot(.265, .265); dot(.735, .735) }
    if (n >= 4) { dot(.265, .735); dot(.735, .265) }
    if (n === 6) { dot(.265, .5); dot(.735, .5) }
  })
  return new T.MeshPhongMaterial({ map, shininess: 60, specular: 0x353431 })
}

function ring(parent, radius, height, thickness, material) {
  const part = mesh(parent, new T.TorusGeometry(radius, thickness, 8, 96), material, height)
  part.rotation.x = -Math.PI / 2
}

// The lathed shell is open below and has the same interior dimensions as
// the physics chamber. All trim sits on the outside.
function enamel(cup) {
  const paint = new T.MeshPhongMaterial({
    color: 0xe7611f, specular: 0x816451, shininess: 52, side: T.DoubleSide,
  })
  const accent = new T.MeshPhongMaterial({ color: 0x8e310f, shininess: 25 })
  const trim = new T.MeshPhongMaterial({ color: 0xffcc87, shininess: 65 })
  const profile = [
    [0, H], [R, H], [R, .001], [R+.001, .0001], [R+.003, .0001],
    [R+.004, .001], [R+.004, .004], [R+.002, .006], [R+.002, H-.021],
    [R+.003, H-.019], [R+.003, H-.014], [R+.002, H-.013],
    [R+.002, H-.005], [R+.001, H-.001], [R-.001, H+.0015],
    [R-.004, H+.003], [R-.007, H+.003], [R-.009, H+.002], [0, H+.002],
  ]
  mesh(cup, new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), 96), paint)
  for (const h of [.01, .013, .016]) ring(cup, R+.0018, h, .0008, accent)
  ring(cup, R+.002, H-.0135, .00065, accent)
  ring(cup, R+.003, H-.0165, .00065, trim)
  ring(cup, R+.002, H-.0195, .00045, accent)
  ring(cup, R+.004, .002, .0006, trim)
  ring(cup, R-.009, H+.002, .00055, accent)
  // A machined radial scale on the recessed lid.
  const scale = texture(512, ctx => {
    ctx.translate(.5, .5)
    ctx.strokeStyle = '#ffd797'
    for (let i = 0; i < 60; i++) {
      ctx.lineWidth = i % 5 ? .004 : .011
      ctx.beginPath()
      ctx.moveTo(0, .486)
      ctx.lineTo(0, i % 5 ? .453 : .419)
      ctx.stroke()
      ctx.rotate(TAU / 60)
    }
    ctx.lineWidth = .009
    ctx.beginPath()
    ctx.moveTo(-.064, 0)
    ctx.lineTo(.064, 0)
    ctx.moveTo(0, -.064)
    ctx.lineTo(0, .064)
    ctx.stroke()
  })
  const dial = mesh(cup, new T.PlaneGeometry(.069, .069),
    new T.MeshBasicMaterial({ map: scale, transparent: true, depthWrite: false }), H+.0021)
  dial.rotation.x = -Math.PI / 2
}

function glass(cup) {
  const edge = new T.MeshBasicMaterial({ color: 0x72edff, transparent: true, opacity: .88 })
  const body = new T.MeshBasicMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, color: 0x4ee8ff, opacity: .043,
  })
  mesh(cup, new T.CylinderGeometry(R, R, H, 96, 1, true), body, H/2)
  for (const h of [.0005, H]) ring(cup, R, h, .00038, edge)
  const lines = []
  for (let i = 0; i < 24; i++) {
    const x = Math.cos(TAU * i/24) * R
    const z = Math.sin(TAU * i/24) * R
    lines.push(x, 0, z, x, i%3 ? .003 : H, z)
  }
  for (const h of [.005, H*.25, H*.5, H*.75, H-.006]) {
    for (let i = 0; i < 96; i++) {
      for (const a of [i, i + (h === .005 || h === H-.006 ? 1 : .48)]) {
        lines.push(Math.cos(TAU*a/96)*R, h, Math.sin(TAU*a/96)*R)
      }
    }
  }
  const wire = new T.BufferGeometry()
  wire.setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  cup.add(new T.LineSegments(wire, new T.LineBasicMaterial({
    color: 0x82e7ff, transparent: true, opacity: .43, depthWrite: false,
  })))
}

function surface(scene) {
  // A 10 mm grid and engraved dots every 50 mm. Fades towards the edges.
  const map = texture(2048, ctx => {
    const light = ctx.createRadialGradient(.5, .5, .01, .5, .5, .44)
    light.addColorStop(0, '#1c3650')
    light.addColorStop(.57, '#102339')
    light.addColorStop(1, '#071322')
    ctx.fillStyle = light
    ctx.fillRect(0, 0, 1, 1)
    ctx.scale(1/60, 1/60)
    for (let i = 1; i < 60; i++) {
      ctx.fillStyle = i % 5 ? '#79b9d91a' : '#79b9d933'
      ctx.fillRect(0, i-.015, 60, .03)
      ctx.fillRect(i-.015, 0, .03, 60)
      if (i % 5 === 0) {
        ctx.fillStyle = '#93c7db7d'
        for (let j = 5; j < 60; j += 5) ctx.fillRect(i-.06, j-.06, .12, .12)
      }
    }
  })
  mesh(scene, new T.PlaneGeometry(.6, .6), new T.MeshBasicMaterial({map})).rotation.x = -Math.PI/2
}

function shadow(scene, width, depth) {
  const map = texture(128, ctx => {
    const g = ctx.createRadialGradient(.5, .5, 0, .5, .5, .5)
    g.addColorStop(0, '#00040aff')
    g.addColorStop(.65, '#00040adc')
    g.addColorStop(1, '#00040a00')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 1, 1)
  })
  const blob = mesh(scene, new T.PlaneGeometry(width, depth),
    new T.MeshBasicMaterial({map, transparent: true, depthWrite: false}), .00004)
  blob.renderOrder = -2
  blob.rotation.x = -Math.PI/2
  return blob
}

// A camera-facing strip following the actual positions, with a fading tail.
function pathRibbon(scene) {
  const limit = 320
  const geo = new T.PlaneGeometry(1, 1, 1, limit-1)
  const map = texture(256, ctx => {
    const glow = ctx.createLinearGradient(0, 0, 1, 0)
    for (const [u, color] of [[0,'#ff601000'],[.34,'#ff6c0070'],[.41,'#ff9415'],
      [.5,'#fff1c2'],[.59,'#ff9415'],[.66,'#ff6c0070'],[1,'#ff601000']]) {
      glow.addColorStop(u, color)
    }
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 1, 1)
    ctx.globalCompositeOperation = 'destination-in'
    const fade = ctx.createLinearGradient(0, 0, 0, 1)
    fade.addColorStop(0, '#0000')
    fade.addColorStop(1, '#000')
    ctx.fillStyle = fade
    ctx.fillRect(0, 0, 1, 1)
  })
  const mat = new T.MeshBasicMaterial({ map, transparent: true, side: T.DoubleSide, depthWrite: false })
  const strip = mesh(scene, geo, mat)
  strip.frustumCulled = false
  strip.renderOrder = 1
  const normal = new T.Vector3(), before = new T.Vector3(), view = new T.Vector3()
  return (trail, camera, reveal) => {
    const length = Math.min(limit, trail.length)
    strip.visible = length > 1 && reveal < 1
    if (!strip.visible) return
    const { position, uv } = geo.attributes
    mat.opacity = 1 - reveal
    camera.getWorldDirection(view)
    for (let i = 0; i < length; i++) {
      const k = trail.length-length+i
      const [x,y,z] = trail[k]
      before.fromArray(trail[Math.max(0,k-1)])
      normal.fromArray(trail[Math.min(trail.length-1,k+1)]).sub(before)
        .cross(view).normalize().multiplyScalar(.003)
      for (let j = 0; j < 2; j++) {
        const s = j === 0 ? -1 : 1
        position.setXYZ(2*i+j, x+s*normal.x, y+s*normal.y, z+s*normal.z)
        uv.setXY(2*i+j, j, 1-i/(length-1))
      }
    }
    position.needsUpdate = uv.needsUpdate = true
    geo.setDrawRange(0, 6*(length-1))
  }
}

export function createScene(canvas, mode) {
  const renderer = new T.WebGLRenderer({canvas, antialias: true, alpha: false})
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  const scene = new T.Scene()
  scene.background = new T.Color(0x071322)
  const camera = new T.OrthographicCamera(-1,1,1,-1,.005,1)
  const xray = mode === 'xray'
  const cup = new T.Group()
  scene.add(cup)
  if (xray) glass(cup)
  else enamel(cup)
  const ribbon = xray ? pathRibbon(scene) : null
  surface(scene)
  const cupShadow = shadow(scene, .145, .145)
  const dieShadow = shadow(scene, .03, .027)
  // Three.js box material order is +X, -X, +Y, -Y, +Z, -Z.
  const die = mesh(scene, new RoundedBoxGeometry(SIZE,SIZE,SIZE,5,.0023),
    [2,5,1,6,3,4].map(face))
  scene.add(new T.HemisphereLight(0xfffbf5, 0x869bc6, 1.48))
  for (const [color, intensity, x, y, z] of [
    [0xffead4, 2.1, -3, 5, 2], [0xfff6ea, 1, 2, 2, 4], [0xc1e8ff, 1.95, 1, 2, -4],
    [0xffead3, .68, -2, -1.4, 1],
  ]) {
    const light = new T.DirectionalLight(color, intensity)
    light.position.set(x,y,z)
    scene.add(light)
  }
  camera.position.set(.158, .213, .28)
  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.minZoom = .65
  controls.maxZoom = 2.5
  controls.minPolarAngle = .19
  controls.maxPolarAngle = Math.PI*.41
  controls.saveState()
  let current, history, zoom = 0, width, height
  function render() {
    if (!current || !width || !height) return
    const aspect = width/height
    const half = mix(Math.max(.079, .074/aspect), Math.max(.031, .031/aspect), zoom)
    const center = cup.position.clone().multiplyScalar(.65)
    center.y = H*.5
    center.lerp(die.position, zoom)
    camera.position.sub(controls.target).add(center)
    controls.target.copy(center)
    camera.left = -(camera.right = half*aspect)
    camera.bottom = -(camera.top = half)
    camera.updateProjectionMatrix()
    ribbon?.(history, camera, zoom)
    renderer.render(scene, camera)
  }
  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (width && height) renderer.setSize(width, height, false)
    render()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  controls.addEventListener('change', render)
  function reset() {
    controls.reset()
    render()
  }
  canvas.addEventListener('dblclick', reset)
  resize()
  return {
    draw(frame, trail = []) {
      current = frame
      history = trail
      die.position.fromArray(frame.p)
      die.quaternion.fromArray(frame.q).normalize()
      cup.position.fromArray(frame.cup)
      // Keep an opaque cup above the die until the reveal.
      zoom = T.MathUtils.smoothstep(cup.position.y, .065, .168)
      // Looking straight down could otherwise leave the raised lid over the die.
      cup.visible = zoom < 1
      cupShadow.position.set(cup.position.x+.004, .00004, cup.position.z-.001)
      cupShadow.material.opacity = (xray ? .19 : .78) * Math.max(0, 1-cup.position.y/H)
      dieShadow.position.set(die.position.x+.002, .00007, die.position.z)
      dieShadow.material.opacity = .70 * (1 - T.MathUtils.smoothstep(die.position.y,.008,H))
      render()
    },
    reset,
    dispose() {
      observer.disconnect()
      canvas.removeEventListener('dblclick', reset)
      controls.dispose()
      scene.traverse(obj => {
        obj.geometry?.dispose()
        for (const mat of [obj.material].flat()) {
          mat?.map?.dispose()
          mat?.dispose()
        }
      })
      renderer.dispose()
    },
  }
}
