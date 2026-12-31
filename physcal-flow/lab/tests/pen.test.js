import test from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { blocked, CAMERA_A, MARKS, pose } from '../src/pen.js'

test('Camera A is 500 mm from the paper at 35 degrees on the 225 degree diagonal', () => {
  const camera = new Vector3(...CAMERA_A)
  assert.ok(Math.abs(camera.length()-500) < 1e-9)
  assert.ok(Math.abs(Math.asin(camera.y/500)*180/Math.PI - 35) < 1e-9)
  assert.ok(camera.x < 0 && camera.x === camera.z)
})

test('Card alone blocks every sampled tip, leaving all three marks visible', () => {
  const camera = new Vector3(...CAMERA_A)
  assert.deepEqual(MARKS, [75, 102, 128])
  for (let i = 0; i <= 720; i++) {
    const { tip, axis, contact } = pose(i/120)
    assert.equal(blocked(camera, tip), true)
    assert.equal(blocked(new Vector3(0, 300, 365), tip), false)
    assert.ok(Math.abs(tip.x) < 45 && Math.abs(tip.z) < 40)
    assert.equal(tip.y === 0, contact)
    for (const mm of MARKS) {
      const band = tip.clone().addScaledVector(axis,mm)
      assert.ok(Math.abs(band.distanceTo(tip)-mm) < 1e-9)
      assert.equal(blocked(camera, band), false)
    }
  }
})

test('Finite card edges and height limit occlusion', () => {
  const origin = new Vector3()
  const eye = new Vector3(-180,60,-180)
  assert.equal(blocked(eye,origin),true)
  assert.equal(blocked(eye,new Vector3(-170,5,-170)),false)
  assert.equal(blocked(new Vector3(-180,380,-180),origin),false)
  assert.equal(blocked(new Vector3(240,30,-520),origin),false)
})

test('Two distinct strokes leave no ink on the transfer or final lift', () => {
  assert.equal(pose(0).contact,true)
  assert.equal(pose(2.6).contact,true)
  assert.equal(pose(2.85).contact,false)
  assert.equal(pose(3.1).contact,true)
  assert.equal(pose(5.7).contact,true)
  assert.equal(pose(6).contact,false)
  assert.ok(Math.abs(pose(2.85).tip.y-6) < 1e-9)
  for (const t of [2.6,3.1,5.7]) {
    assert.ok(pose(t-1e-6).tip.distanceTo(pose(t+1e-6).tip) < .001)
  }
})
