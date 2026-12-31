// SI units, +Y up, quaternions in Three.js [x, y, z, w] order.
// This cup experiment is separate from the Python free-flight benchmarks.
import { Body, Box, Plane, Quaternion, Vec3, World } from 'cannon-es'

export const SIZE = 0.016, RADIUS = 0.045, HEIGHT = 0.082
export const FPS = 60, DURATION = 5, HZ = 240
const MASS = 0.005
const TAU = Math.PI * 2
const HALF = SIZE / 2
const BOUND = Math.sqrt(3) * HALF
const PRESETS = {
  swirl:  { x: 0.050, z: 0.040, hz: 3.2, ratio: 1 },
  linear: { x: 0.056, z: 0.009, hz: 3.6, ratio: 0.76 },
  gentle: { x: 0.036, z: 0.025, hz: 2.4, ratio: 1.2 },
}

function random(seed) {
  // Mulberry32. No shared RNG, so a batch is independent of worker scheduling.
  return () => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Smooth horizontal motion, with zero velocity at the endpoints. The operator
// drives the cup, so its pose is prescribed and impacts never push it back.
function path(t, preset, phase) {
  if (t >= 3.45) return [0, 0, 0]
  const u = Math.min(1, t / 0.35, (3.45 - t) / 0.6)
  const envelope = u * u * (3 - 2 * u)
  const a = TAU * preset.hz * t + phase + 0.4 * Math.sin(9.5*t)
  return [preset.x * envelope * Math.sin(a), 0,
          preset.z * envelope * Math.cos(preset.ratio * a)]
}

// Die face numbers of the six local normals in descending opposing pairs.
const NORMALS = [[0,1,0], [1,0,0], [0,0,1], [0,0,-1], [-1,0,0], [0,-1,0]]
  .map(v => new Vec3(...v))

export function topFace(q) {
  const rot = new Quaternion(...q)
  const index = NORMALS.findIndex(n => rot.vmult(n).y > 0.99)
  return index < 0 ? null : index + 1
}

function experiment(seed, trial) {
  const params = random(seed)
  const error = random(seed ^ Math.imul(trial, 0x9e3779b9))
  const jitter = () => trial === 0 ? 0 : 2 * error() - 1
  const phase = params() * TAU
  const world = new World({gravity: new Vec3(0, -9.81, 0)})
  world.defaultContactMaterial.friction = 0.34
  world.defaultContactMaterial.restitution = 0.36
  world.solver.iterations = 16
  world.solver.tolerance = 1e-8

  const table = new Body({shape: new Plane(), collisionFilterGroup: 2, collisionFilterMask: 1})
  table.quaternion.setFromAxisAngle(Vec3.UNIT_X, -Math.PI/2)
  world.addBody(table)
  const cup = new Body({type: Body.KINEMATIC, collisionFilterGroup: 2, collisionFilterMask: 1})
  cup.addShape(new Plane(), new Vec3(0,HEIGHT,0),
               new Quaternion().setFromAxisAngle(Vec3.UNIT_X, Math.PI/2))
  // Inward half-spaces form a closed, circumscribed 24-gon. The largest
  // radial difference between the polygon and the drawn cylinder is 0.39 mm.
  const walls = []
  for (let i=0; i<24; i++) {
    const a = TAU * i / 24
    const x = Math.sin(a), z = Math.cos(a)
    const plane = new Plane()
    cup.addShape(plane, new Vec3(RADIUS*x, 0, RADIUS*z),
                 new Quaternion().setFromAxisAngle(Vec3.UNIT_Y, a + Math.PI))
    walls.push({plane, x, z})
  }
  world.addBody(cup)
  // All trials share a resting orientation and path. Only x/z (±0.5 mm)
  // and yaw (±2 degrees) differ from trial zero.
  const up = NORMALS[Math.floor(params()*6)]
  const yaw = TAU * params() + Math.PI / 90 * jitter()
  const die = new Body({
    mass: MASS, shape: new Box(new Vec3(HALF, HALF, HALF)),
    position: new Vec3(0.012*(params()-0.5) + 0.0005*jitter(), HALF,
                       0.012*(params()-0.5) + 0.0005*jitter()),
    quaternion: new Quaternion().setFromAxisAngle(Vec3.UNIT_Y, yaw)
      .mult(new Quaternion().setFromVectors(up, Vec3.UNIT_Y)),
    linearDamping: 0.08, angularDamping: 0.15,
  })
  world.addBody(die)
  return {world, cup, die, walls, phase}
}

export function simulate({seed=1, preset='swirl', trial=0}={}) {
  if (!Object.hasOwn(PRESETS, preset) || !Number.isSafeInteger(seed) ||
      !Number.isSafeInteger(trial) || trial < 0) {
    throw new RangeError('Expected an integer seed, known preset and nonnegative integer trial')
  }
  const {world, cup, die, walls, phase} = experiment(seed, trial)
  const frames = [], hits = []
  let settled = 0
  for (let k=0; k<=HZ*DURATION; k++) {
    if (k % (HZ/FPS) === 0) {
      frames.push({p:die.position.toArray(), q:die.quaternion.toArray(),
                   cup:cup.position.toArray(), speed:die.velocity.length()})
    }
    if (k === HZ*DURATION) break
    const [x,,z] = path((k+1)/HZ, PRESETS[preset], phase)
    cup.velocity.set((x - cup.position.x)*HZ, 0, (z - cup.position.z)*HZ)
    // Subdivide fast approaches. Without this, a corner can move half a
    // die width into the wall between consecutive 240 Hz drive samples.
    // Sum normal impulses, discarding low support forces. The event timestamp
    // is the end of a drive tick. Suppress repeats within one displayed frame.
    // Strength is a normalized peak impulse, not a measured sound amplitude.
    let impulse = 0, remaining = 1 / HZ
    for (let i = 0; remaining > 0; i++) {
      const rx = die.position.x - cup.position.x, rz = die.position.z - cup.position.z
      const spin = die.angularVelocity.length() * BOUND
      const horizontal = Math.hypot(die.velocity.x-cup.velocity.x, die.velocity.z-cup.velocity.z) + spin
      const vertical = Math.abs(die.velocity.y) + spin + 9.81 * remaining
      const nearEnd = Math.min(die.position.y, HEIGHT - die.position.y) < BOUND + vertical*remaining
      const nearWall = Math.hypot(rx, rz) > RADIUS - BOUND - horizontal*remaining
      // Floor friction can slow a die travelling with the cup abruptly.
      // Bound both world and cup-relative motion near its moving side.
      const wallSpeed = nearWall ? Math.max(horizontal, die.velocity.length()) : 0
      const approach = Math.max(nearEnd ? vertical : 0, wallSpeed)
      const steps = Math.max(1, Math.min(24-i, Math.ceil(approach * remaining / 0.00075)))
      const dt = remaining / steps
      remaining -= dt
      for (const wall of walls) {
        // Planes outside the die's bounding sphere cannot generate contacts.
        wall.plane.collisionFilterMask = rx*wall.x + rz*wall.z >= RADIUS-BOUND ? 1 : 0
      }
      world.step(dt)
      for (const contact of world.contacts) impulse += contact.multiplier * dt
    }
    cup.position.set(x, 0, z) // Avoid substep roundoff in the common input.
    if (impulse > MASS * 0.12) {
      const t = (k+1)/HZ
      const strength = Math.min(1, impulse / (MASS*1.4))
      const previous = hits.at(-1)
      if (previous && t-previous.t < 1/FPS - 1e-10) {
        previous.strength = Math.max(previous.strength, strength)
      } else {
        hits.push({t, strength})
      }
    }
    settled = die.velocity.length() < 0.01 && die.angularVelocity.length() < 0.5 &&
      Math.abs(die.position.y - HALF) < 0.0005 ? settled + 1 : 0
  }
  return {frames, hits, face:settled >= HZ/5 ? topFace(frames.at(-1).q) : null}
}
