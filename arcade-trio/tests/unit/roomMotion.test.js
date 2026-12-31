import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import {
  CABINETS, approach, createWalker, nearby, stepWalker, stopWalker, walkTo
} from "../../public/js/roomMotion.js";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

// Check against the actual 1.76 × 1.52 rotated boxes, independently of
// the aisle approximation used by the motion solver.
function checkClearance(walker) {
  assert.ok(walker.z >= -2.65 && walker.z <= 3.05 && Math.abs(walker.x) < 4.67);
  for (const { x, z, yaw, id } of CABINETS) {
    const dx = walker.x - x;
    const dz = walker.z - z;
    const side = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
    const front = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw));
    const gap = Math.hypot(Math.max(0, side - 0.88), Math.max(0, front - 0.76));
    assert.ok(gap >= 0.41, `avatar clipped ${id} at ${walker.x}, ${walker.z}`);
  }
}

function arrive(walker) {
  for (let i = 0; walker.target && i < 120; i++) {
    stepWalker(walker, {}, [1 / 120, 1 / 30, 1 / 60][i % 3]);
    checkClearance(walker);
  }
  assert.equal(walker.target, null, "stuck walking");
  assert.equal(walker.moving, false);
}

test("one machine per game, all reachable from spawn and from every other machine", () => {
  const games = readdirSync(new URL("../../public/games/", import.meta.url), { withFileTypes: true });
  assert.deepEqual(CABINETS.map((c) => c.id).sort(), games.filter((g) => g.isDirectory()).map((g) => g.name).sort());
  for (const start of [null, ...CABINETS]) {
    const from = createWalker();
    assert.equal(nearby(from), null);
    if (start) {
      approach(from, start.id);
      arrive(from);
    }
    for (const cabinet of CABINETS) {
      const walker = { ...from };
      approach(walker, cabinet.id);
      assert.equal(walker.target.id, cabinet.id);
      assert.equal(walker.distance, from.distance, "no teleport");
      arrive(walker);
      assert.equal(nearby(walker), cabinet);
      const facing = Math.atan2(cabinet.x - walker.x, cabinet.z - walker.z);
      close(Math.cos(walker.yaw - facing), 1);
      assert.ok(Math.cos(cabinet.yaw - facing) < -0.95, "standing in front of the screen");
    }
  }
});

test("diagonals are normalized, tilt controls pace, and sprint is faster", () => {
  function move(input, frames) {
    const walker = createWalker();
    for (let i = 0; i < frames; i++) stepWalker(walker, input, 0.5 / frames);
    return walker;
  }
  const straight = move({ z: -1 }, 60);
  close(straight.distance, move({ x: 1, z: -1 }, 15).distance);
  close(straight.distance / 2, move({ z: -0.5 }, 30).distance);
  const running = move({ z: -1, run: true }, 30);
  assert.ok(running.running && running.distance > straight.distance);
  stepWalker(running, {}, 1 / 60);
  assert.ok(!running.moving && !running.running);
});

test("keyboard can tour all eight by sliding along the row and never walks through it", () => {
  for (const x of [-1, 1]) {
    const walker = createWalker();
    const seen = new Set();
    for (const input of [{ z: -1 }, { x }]) {
      for (let i = 0; i < 240; i++) {
        stepWalker(walker, { ...input, run: true }, [0.05, 0.008, 0.1][i % 3]);
        checkClearance(walker);
        const cabinet = nearby(walker);
        if (cabinet) seen.add(cabinet.id);
      }
      assert.equal(walker.moving, false, "no running in place at the wall");
    }
    const row = x < 0 ? ["skyline-shift", "tetris", "tidewall", "signwright"] : ["chess", "glide-hockey", "quarter-turn"];
    assert.deepEqual([...seen], ["alien-shooter", ...row]);
    assert.equal(nearby(walker).id, row.at(-1));
  }
});

test("click targets clamp to the aisle and both manual motion and stop cancel auto-walk", () => {
  const walker = createWalker();
  walkTo(walker, 0.1, 0.7);
  arrive(walker);
  close(walker.x, 0.1);
  close(walker.z, 0.7);
  for (const x of [-100, 100]) {
    for (const z of [-100, 0, 100]) {
      walkTo(walker, x, z);
      arrive(walker);
    }
  }
  approach(walker, "alien-shooter");
  const oldX = walker.x;
  stepWalker(walker, { x: -1 }, 0.05);
  assert.ok(walker.x < oldX && !walker.target);
  approach(walker, "chess");
  stepWalker(walker, { run: true }, 0.1);
  stopWalker(walker);
  const stopped = { ...walker };
  stepWalker(walker, {}, 0.1);
  assert.deepEqual(walker, stopped);
  assert.ok(!walker.target && !walker.moving && !walker.running);
});

test("ignore invalid targets and time deltas, bound travel after a long frame", () => {
  const walker = createWalker();
  walkTo(walker, NaN, 1);
  approach(walker, "missing");
  for (const dt of [NaN, Infinity, -0.1, 0]) stepWalker(walker, { z: -1 }, dt);
  assert.deepEqual(walker, createWalker());
  stepWalker(walker, { z: -1, run: true }, 45);
  assert.ok(walker.distance > 0 && walker.distance < 1.1);
  assert.equal(nearby(walker), null);
});
