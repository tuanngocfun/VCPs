import test from "node:test";
import assert from "node:assert/strict";
import { createWalker, stepWalker, walkTo } from "../../public/js/roomMotion.js";
import { createRush, startRush, stepRush, stopRush } from "../../public/js/sparkRush.js";

function record(t, initial = 0) {
  let saved = JSON.stringify({ best: initial });
  const prior = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const storage = {
    getItem: () => saved,
    setItem: (key, value) => { saved = value; }
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, "localStorage", prior);
    else delete globalThis.localStorage;
  });
  return storage;
}

test("sparks are in the aisle at a fair distance, including from every edge", (t) => {
  record(t);
  const rush = createRush();
  const walker = createWalker();
  for (const rng of [0, 0.5, 0.99999]) {
    t.mock.method(Math, "random", () => rng);
    for (let i = -10; i <= 10; i++) {
      for (let j = -10; j <= 10; j++) {
        walkTo(walker, i / 2, j / 3);
        const origin = walker.target;
        startRush(rush, origin);
        const { x, z } = rush.spark;
        assert.ok(Math.abs(x) <= 2.7 && z >= -1.9 && z <= 2.55);
        const distance = Math.hypot(x - origin.x, z - origin.z);
        assert.ok(distance >= 2.4 && distance <= 3.6);
        walkTo(walker, x, z);
        assert.deepEqual(walker.target, rush.spark, "no clamping needed to reach the spark");
      }
    }
    t.mock.restoreAll();
  }
});

test("play all 20 seconds by clicking each spark, collect immediately, and bank the score once", (t) => {
  const storage = record(t, "invalid");
  const rush = createRush();
  const walker = createWalker();
  assert.equal(rush.best, 0);
  startRush(rush, walker);
  assert.equal(rush.remaining, 20);
  for (let frame = 0; frame < 1200; frame++) {
    assert.equal(rush.active, true);
    const { spark, score } = rush;
    walkTo(walker, spark.x, spark.z);
    stepWalker(walker, {}, 1 / 60);
    stepRush(rush, walker, 1 / 60);
    if (rush.score !== score) {
      assert.equal(rush.score, score + 1);
      assert.notEqual(rush.spark, spark);
    }
    if (rush.active) assert.equal(rush.best, 0, "no early high score");
  }
  assert.ok(rush.score >= 28);
  assert.ok(!rush.active && !rush.spark && rush.remaining === 0);
  assert.equal(rush.best, rush.score);
  assert.equal(createRush().best, rush.score);
  const saved = storage.getItem();
  const prior = { ...rush };
  stepRush(rush, walker, 1);
  assert.deepEqual(rush, prior);
  startRush(rush, walker);
  stepRush(rush, walker, 20);
  assert.equal(rush.score, 0);
  assert.equal(storage.getItem(), saved, "lower score cannot overwrite a record");
});

test("sprinting sweeps short contacts and clips the last step at the deadline", (t) => {
  record(t);
  const rush = createRush();
  const walker = { x: -0.5, z: 0.5 };
  startRush(rush, walker);
  rush.spark = { x: 0, z: 0 };
  stepRush(rush, { x: 0.5, z: 0.5 }, 0.15);
  assert.equal(rush.score, 1, "both endpoints missed, but the step crossed the spark");
  startRush(rush, walker);
  rush.spark = { x: 0, z: 0 };
  rush.remaining = 0.01;
  stepRush(rush, { x: 0.5, z: 0.5 }, 0.15);
  assert.equal(rush.active, false);
  assert.equal(rush.score, 0, "late pickup does not count");
});

test("cancel a run without saving, ignore invalid times, and survive a failed storage write", (t) => {
  const storage = record(t);
  storage.setItem = () => { throw new Error("quota exceeded"); };
  const rush = createRush();
  const walker = createWalker();
  startRush(rush, walker);
  for (const dt of [0, NaN, -1, Infinity]) stepRush(rush, rush.spark, dt);
  assert.equal(rush.remaining, 20);
  assert.equal(rush.score, 0);
  stepRush(rush, rush.spark, 1);
  assert.equal(rush.score, 1);
  stopRush(rush);
  assert.ok(!rush.active && !rush.spark && !rush.score && !rush.remaining);
  assert.equal(createRush().best, 0);
  startRush(rush, walker);
  stepRush(rush, rush.spark, 20);
  assert.equal(rush.best, 1);
  assert.equal(createRush().best, 1, "record still held in memory");
});
