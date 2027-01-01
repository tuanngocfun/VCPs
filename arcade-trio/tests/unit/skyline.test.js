import assert from "node:assert/strict";
import test from "node:test";
import { skylineDemo } from "../../public/js/attract.js";
import { renderRoof } from "../../public/games/skyline-shift/skylineArt.js";
import { FLOOR, SkylineEngine } from "../../public/games/skyline-shift/skylineEngine.js";

// Play through public controls. Aiming samples the same arrow the player sees.
function aim(game, offset = 0) {
  for (let i = 0; i < 5000; i++) {
    if (Math.abs(game.load.landing - game.top - offset) < 0.6) return;
    game.update(1 / 1000);
  }
  assert.fail("unreachable target");
}

function play(game, offset = 0) {
  aim(game, offset);
  assert.ok(game.drop());
  return game.update(1.01);
}

test("a released load conserves its sideways momentum and lands at the guide", () => {
  const game = new SkylineEngine();
  aim(game, 32);
  const { time, x, y, landing } = game.load;
  assert.ok(landing > x + 10);
  game.drop();
  game.update(time / 2);
  assert.ok(Math.abs(game.load.x - (landing + x) / 2) < 1e-6);
  assert.ok(Math.abs(game.load.y - (y + (game.roof - y) / 4)) < 1e-6);
  const oldRoof = game.roof;
  assert.deepEqual(game.update(time / 2), { type: "built", x: landing, points: 100 });
  assert.equal(game.top, landing);
  assert.equal(game.roof, oldRoof - FLOOR);
});

test("dropping twice or braking after release cannot change a flight or its score", () => {
  const game = new SkylineEngine();
  aim(game);
  assert.equal(game.drop(), true);
  assert.equal(game.drop(), false);
  assert.equal(game.brake(), false);
  assert.equal(game.update(0.6).type, "perfect");
  assert.equal(game.phase, "settle");
  assert.equal(game.drop(), false);
  assert.equal(game.brake(), false);
  assert.equal(game.update(2), undefined);
  assert.equal(game.height, 1);
  assert.equal(game.score, 150);
});

test("brakes slow exactly one load, cannot stack and refill only on gold", () => {
  const game = new SkylineEngine();
  const speed = game.speed;
  for (let i = 0; i < 2; i++) {
    assert.equal(game.brake(), true);
    assert.equal(game.brake(), false);
    assert.ok(game.speed < speed / 2);
    assert.equal(play(game, 22).type, "built");
    assert.ok(game.speed > speed);
    assert.equal(game.brakes, 1 - i);
  }
  assert.equal(game.brake(), false);
  for (let i = 1; i <= 3; i++) {
    assert.equal(play(game).type, "perfect");
    assert.equal(game.brakes, Math.min(i, 2));
  }
});

test("gold snaps to the current rooftop, caps the bonus and resets on a normal landing", () => {
  const game = new SkylineEngine();
  play(game, -30);
  const x = game.top;
  for (let i = 1; i <= 8; i++) {
    assert.equal(play(game, 9).points, 100 + Math.min(i, 5) * 50);
    assert.equal(game.top, x);
    assert.equal(game.combo, i);
  }
  assert.equal(play(game, 14).points, 100);
  assert.equal(game.combo, 0);
  assert.equal(play(game).points, 150);
});

test("a miss keeps the tower, costs one life and ends the run after three", () => {
  const game = new SkylineEngine();
  play(game);
  for (let i = 2; i >= 0; i--) {
    assert.equal(play(game, 62).type, "miss");
    assert.equal(game.combo, 0);
    assert.equal(game.height, 1);
    assert.equal(game.score, 150);
    assert.equal(game.lives, i);
    assert.equal(game.phase, i ? "aim" : "over");
  }
  const snapshot = JSON.stringify(game);
  assert.equal(game.drop(), false);
  assert.equal(game.brake(), false);
  game.update(20);
  assert.equal(JSON.stringify(game), snapshot);
});

test("four districts tighten the target, cap speed and keep a bounded tower in endless play", () => {
  const game = new SkylineEngine();
  const milestones = [];
  for (let i = 0; i <= 200; i++) {
    if ([0, 5, 12, 20].includes(i)) milestones.push([game.district, game.tolerance]);
    assert.equal(game.height, i);
    assert.ok(game.floors.length <= 7);
    assert.ok(game.speed <= 3.08 && game.roof >= 294);
    assert.equal(play(game).type, "perfect");
  }
  assert.deepEqual(milestones, [["Old Port", 60], ["High Line", 52], ["Cloudbank", 44], ["Star Pier", 36]]);
  assert.equal(play(game, 37).type, "miss");
  assert.equal(play(game, 35).type, "built");
});

test("the crane can recover from a tower leaning to either edge", () => {
  for (const side of [-1, 1]) {
    const game = new SkylineEngine();
    for (let i = 0; i < 3; i++) play(game, side * 50);
    assert.ok(side * game.top > 148);
    assert.equal(play(game).type, "perfect");
    for (let i = 0; i < 3; i++) play(game, -side * 45);
    assert.ok(Math.abs(game.top) < 18);
    assert.equal(game.lives, 3);
  }
});

test("slow frames and high refresh produce the same landings, pause and invalid deltas do nothing", () => {
  const results = [15, 30, 60, 120, 144].map(rate => {
    const game = new SkylineEngine();
    for (let i = 0; i < rate; i++) game.update(0.9 / rate);
    game.drop();
    const snapshot = JSON.stringify(game);
    for (const invalid of [0, -1, NaN, Infinity]) game.update(invalid);
    assert.equal(JSON.stringify(game), snapshot);
    const events = [];
    for (let i = 0; i < rate * 2; i++) {
      const event = game.update(1 / rate);
      if (event) events.push(event.type);
    }
    return [events, game.score, game.top.toFixed(5), game.load.x.toFixed(5)];
  });
  assert.equal(results[0][1], 100);
  for (const result of results) assert.deepEqual(result, results[0]);
});

test("the cabinet demo keeps stacking through 20 FPS losses and varied frame rates", t => {
  const tracker = t.mock.method(SkylineEngine.prototype, "update");
  for (const frames of [[0.05], [1 / 60, 0.05, 0.037, 1 / 30], [1 / 30]]) {
    const demo = skylineDemo();
    let runs = 0;
    let highest = 0;
    let last = 0;
    for (let i = 0; i < 20500; i++) {
      demo.update(frames[i % frames.length]);
      const { height } = tracker.mock.calls.at(-1).this;
      tracker.mock.resetCalls();
      if (height < last) runs++;
      highest = Math.max(highest, height);
      last = height;
    }
    assert.ok(runs > 8, "demo stopped restarting at " + frames);
    assert.ok(highest >= 12 && highest <= 24);
    if (frames[0] === 1 / 30) assert.equal(highest, 24);
  }
});

test("a new apartment starts at contact and scrolls only when the camera follows", () => {
  const game = new SkylineEngine();
  for (let n = 1; n <= 6; n++) {
    aim(game);
    const contact = game.roof;
    game.drop();
    game.update(game.flight.time);
    assert.equal(renderRoof(game, false) + FLOOR, contact);
    assert.equal(renderRoof(game, true), game.roof);
    game.update(0.16);
    assert.equal(renderRoof(game, false), game.roof - (n > 4 ? FLOOR / 4 : 0));
    assert.equal(renderRoof(game, true), game.roof);
    game.update(0.32);
    assert.equal(renderRoof(game, false), game.roof);
  }
  game.drop();
  assert.equal(game.update(game.flight.time).type, "miss");
  assert.equal(renderRoof(game, false), game.roof);
});
