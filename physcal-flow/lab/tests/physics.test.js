import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vec3 } from 'cannon-es'
import { simulate, topFace, SIZE, RADIUS, HEIGHT, FPS, DURATION, HZ } from '../src/physics.js'

test('quaternion face labels agree with the mesh, with no result near an edge', () => {
  const s = Math.SQRT1_2
  const rotations = [
    [0,0,0,1], [0,0,s,s], [-s,0,0,s], [s,0,0,s], [0,0,-s,s], [1,0,0,0],
  ]
  for (const [i,q] of rotations.entries()) {
    assert.equal(topFace(q), i+1)
    assert.equal(topFace(q.map(x => -x)), i+1)
  }
  assert.equal(topFace([Math.sin(Math.PI/8), 0, 0, Math.cos(Math.PI/8)]), null)
})

test('reference and ensemble share a cup path, with deterministic small perturbations', () => {
  const options = {seed: 1739}
  const ref = simulate(options)
  const alt = simulate({...options, trial: 1})
  assert.deepEqual(ref, simulate(options))
  assert.deepEqual(alt, simulate({...options, trial: 1}))
  assert.deepEqual(ref.frames.map(f => f.cup), alt.frames.map(f => f.cup))
  assert.notDeepEqual(ref.frames[0].p, alt.frames[0].p)
  assert.notDeepEqual(ref.frames[0].q, alt.frames[0].q)
  assert.equal(topFace(ref.frames[0].q), topFace(alt.frames[0].q))
  for (const k of [0, 2]) {
    assert.ok(Math.abs(ref.frames[0].p[k] - alt.frames[0].p[k]) <= 0.0005)
  }
  assert.notDeepEqual(ref.hits, alt.hits)
})

test('input validation rejects invalid configurations', () => {
  for (const options of [{seed: NaN}, {trial: -1}, {trial: 1.5}, {preset: 'constructor'}]) {
    assert.throws(() => simulate(options), RangeError)
  }
})

const corners = Array.from({length: 8}, (_, i) =>
  new Vec3(...[1,2,4].map(mask => (i & mask ? 1 : -1) * SIZE / 2))
)

for (const preset of ['swirl', 'linear', 'gentle']) {
  test(preset + ' simulates stable rolls with contacts confined to the cup', () => {
    const outcomes = new Set()
    for (let trial = 0; trial < 8; trial++) {
      const {frames, hits, face} = simulate({seed: 7, trial, preset})
      assert.equal(frames.length, FPS * DURATION + 1)
      assert.ok(hits.length > 0)
      let last = -1
      for (const {t, strength} of hits) {
        assert.ok(t > 0 && t < DURATION)
        assert.ok(Math.abs(t * HZ - Math.round(t * HZ)) < 1e-8)
        assert.ok(t - last >= 1/FPS - 1e-10)
        assert.ok(strength > 0 && strength <= 1)
        last = t
      }
      for (const {p,q,cup,speed} of frames) {
        assert.ok([...p,...q,...cup,speed].every(Number.isFinite))
        assert.ok(Math.abs(Math.hypot(...q)-1) < 1e-8)
        assert.ok(speed >= 0 && speed < 5)
        const rotation = new Quaternion(...q)
        const center = new Vec3(...p).vsub(new Vec3(...cup))
        assert.ok(Math.hypot(center.x, center.z) <= RADIUS - SIZE/2 + 0.002)
        // Solver penetration is nonzero. Check every vertex, including at
        // impact, for escapes or large overlaps (>2 mm) at playback cadence.
        for (const corner of corners) {
          const pt = rotation.vmult(corner).vadd(center)
          assert.ok(Math.hypot(pt.x,pt.z) <= RADIUS + 0.002)
          assert.ok(pt.y >= -0.002 && pt.y <= HEIGHT + 0.002)
        }
      }
      const end = frames.at(-1)
      assert.deepEqual(end.cup, [0,0,0])
      assert.ok(end.speed < 0.01)
      assert.ok(Math.abs(end.p[1]-SIZE/2) < 0.0005)
      assert.ok(face >= 1 && face <= 6)
      assert.equal(face, topFace(end.q))
      outcomes.add(face)
    }
    assert.ok(outcomes.size > 1, 'Small perturbations should be able to change the outcome')
  })
}
