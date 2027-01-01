import { test } from "node:test";
import assert from "node:assert/strict";
import { createTokens } from "../../public/js/tokens.js";
import { createStorage } from "../../public/js/storage.js";
import { createSound } from "../../public/js/sound.js";

function withMockLocalStorage(t, mock) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: mock
  });
}

test("Skyline records upgrade old saves and retain independent score and height maxima", (t) => {
  const saved = new Map([["arcade-trio:stats:v1", JSON.stringify({ chess: { wins: 3 } })]]);
  withMockLocalStorage(t, {
    getItem(key) { return saved.get(key) ?? null; },
    setItem(key, value) { saved.set(key, value); }
  });
  const storage = createStorage();
  assert.deepEqual(storage.getStats().skyline, { highScore: 0, bestHeight: 0 });
  storage.recordSkyline(800, 4);
  storage.recordSkyline(610, 6);
  storage.recordSkyline(NaN, -3);
  const stats = createStorage().getStats();
  assert.deepEqual(stats.skyline, { highScore: 800, bestHeight: 6 });
  assert.equal(stats.chess.wins, 3);
});

test("failed storage writes cannot replace current stats with a stale persisted record", (t) => {
  let persisted = JSON.stringify({ tetris: { highScore: 10, bestLines: 2 } });
  let writable = false;
  withMockLocalStorage(t, {
    getItem() { return persisted; },
    setItem(_key, value) {
      if (!writable) throw new Error("QuotaExceededError");
      persisted = value;
    }
  });
  const storage = createStorage();
  assert.equal(storage.getStats().tetris.highScore, 10);
  storage.updateTetris(99, 5);
  assert.deepEqual(storage.getStats().tetris, { highScore: 99, bestLines: 5 });
  storage.recordChess("win");
  storage.recordChess("win");
  storage.recordChess("draw");
  storage.recordChess("loss");
  storage.recordChess("invalid");
  assert.deepEqual(storage.getStats().chess, { wins: 2, draws: 1, losses: 1 });
  assert.equal(JSON.parse(persisted).tetris.highScore, 10);

  // Once storage becomes writable again, the next update persists all pending
  // in-memory changes, and ordinary cross-instance reads resume.
  writable = true;
  storage.updateAlien(50, 2);
  assert.deepEqual(createStorage().getStats(), storage.getStats());
  assert.deepEqual(JSON.parse(persisted).chess, { wins: 2, draws: 1, losses: 1 });
  assert.deepEqual(JSON.parse(persisted).tetris, { highScore: 99, bestLines: 5 });
});

test("storage safely handles throwing getItem and recovers in memory", (t) => {
  withMockLocalStorage(t, {
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("SecurityError"); }
  });

  const storage = createStorage();
  assert.deepEqual(storage.getStats(), {
    tetris: { highScore: 0, bestLines: 0 },
    alien: { highScore: 0, bestWave: 0 },
    chess: { wins: 0, draws: 0, losses: 0 },
    tidewall: { bestDistance: 0, bestFloats: 0 },
    hockey: { wins: 0, losses: 0 },
    signwright: {},
    skyline: { highScore: 0, bestHeight: 0 },
    quarterTurn: {}
  });
  storage.recordChess("draw");
  storage.recordChess("loss");
  assert.deepEqual(storage.getStats().chess, { wins: 0, draws: 1, losses: 1 });
});

test("sound safely handles failing localStorage and keeps mute state in memory", (t) => {
  withMockLocalStorage(t, {
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("QuotaExceededError"); }
  });

  const sound = createSound();
  assert.equal(sound.isMuted(), false);
  assert.equal(sound.toggleMute(), true);
  assert.equal(sound.isMuted(), true);
  assert.equal(sound.setMuted(false), false);
  assert.equal(sound.isMuted(), false);

  // Even when getItem keeps returning a stale value after failed setItem,
  // in-memory mute state must remain authoritative.
  let stale = "0";
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() { return stale; },
      setItem() { throw new Error("QuotaExceededError"); }
    }
  });
  const soundStale = createSound();
  assert.equal(soundStale.isMuted(), false);
  assert.equal(soundStale.toggleMute(), true);
  assert.equal(soundStale.isMuted(), true);
  stale = "1";
  assert.equal(soundStale.setMuted(false), false);
  assert.equal(soundStale.isMuted(), false);
});

test("sprint record keeps the fastest finish and survives unrelated updates", (t) => {
  let persisted = null;
  withMockLocalStorage(t, {
    getItem() { return persisted; },
    setItem(_key, value) { persisted = value; }
  });
  const storage = createStorage();
  assert.equal("bestSprintMs" in storage.getStats().tetris, false);
  storage.recordSprint(90_000);
  storage.recordSprint(120_000);
  storage.recordSprint(0);
  assert.equal(storage.getStats().tetris.bestSprintMs, 90_000);
  storage.recordSprint(75_500.9);
  storage.updateTetris(500, 12);
  assert.deepEqual(createStorage().getStats().tetris, { highScore: 500, bestLines: 12, bestSprintMs: 75_500 });
});

test("new games keep their best results and ignore damaged progress", (t) => {
  let persisted = JSON.stringify({ tetris: { highScore: 7 }, signwright: { "open-late": 9, "bad id!": 3, zero: 0 }, quarterTurn: "no" });
  withMockLocalStorage(t, { getItem: () => persisted, setItem: (_, value) => { persisted = value; } });
  const storage = createStorage();
  assert.deepEqual(storage.getStats().signwright, { "open-late": 9 });
  assert.deepEqual(storage.getStats().quarterTurn, {});
  storage.recordLevel("signwright", "open-late", 12);
  storage.recordLevel("quarterTurn", "first-lamp", 4);
  storage.recordTidewall(320.9, 11);
  storage.recordTidewall(120, 30);
  storage.recordHockey(true);
  storage.recordHockey(false);
  const stats = createStorage().getStats();
  assert.equal(stats.signwright["open-late"], 9, "a longer solution must not replace a shorter one");
  assert.deepEqual(stats.quarterTurn, { "first-lamp": 4 });
  assert.deepEqual(stats.tidewall, { bestDistance: 320, bestFloats: 30 });
  assert.deepEqual(stats.hockey, { wins: 1, losses: 1 });
  assert.equal(stats.tetris.highScore, 7, "older records must survive");
});

for (const fault of ["getItem", "setItem"]) {
  test("pending progress merges other tabs exactly once after failed " + fault, t => {
    const data = new Map();
    let blocked = false;
    withMockLocalStorage(t, {
      getItem(key) {
        if (blocked && fault === "getItem") throw new Error("SecurityError");
        return data.get(key) ?? null;
      },
      setItem(key, value) {
        if (blocked && fault === "setItem") throw new Error("QuotaExceededError");
        data.set(key, value);
      }
    });
    const pending = new Set();
    function onPending(key, failed) {
      if (failed) pending.add(key);
      else pending.delete(key);
    }
    const a = createStorage({ onPending }), b = createStorage();
    const ta = createTokens({ onPending }), tb = createTokens();
    a.recordSkyline(1000, 5);
    a.recordChess("win");
    a.recordHockey(true);
    a.recordSprint(99000);
    ta.award("tetris-four");
    const before = [...data];
    blocked = true;
    a.recordSkyline(2000, 9);
    a.recordChess("win");
    a.recordHockey(false);
    a.recordSprint(70000);
    a.recordLevel("signwright", "map", 8);
    a.recordLevel("quarterTurn", "tower", 4);
    ta.award("sky-port");
    ta.award("chess-win");
    assert.equal(a.retry(), false);
    assert.equal(ta.retry(), false);
    assert.ok(pending.size > 0);
    assert.deepEqual([...data], before);
    assert.equal(a.getStats().chess.wins, 2);
    assert.equal(ta.count(), 3);

    blocked = false;
    b.recordSkyline(3000, 15);
    b.recordChess("win");
    b.recordChess("win");
    b.recordHockey(true);
    b.recordSprint(80000);
    b.recordLevel("signwright", "map", 5);
    b.recordLevel("quarterTurn", "tower", 6);
    tb.award("sky-pier");
    tb.award("alien-boss");

    assert.equal(a.getStats().chess.wins, 4);
    assert.equal(a.getStats().chess.wins, 4);
    assert.equal(ta.count(), 5);
    a.recordSkyline(2100, 10);
    a.recordChess("win");
    ta.award("sky-chain");
    for (let i = 0; i < 3; i++) {
      assert.ok(a.retry());
      assert.ok(ta.retry());
    }
    assert.equal(pending.size, 0);
    const restored = createStorage().getStats();
    assert.deepEqual(restored.skyline, { highScore: 3000, bestHeight: 15 });
    assert.deepEqual(restored.chess, { wins: 5, draws: 0, losses: 0 });
    assert.deepEqual(restored.hockey, { wins: 2, losses: 1 });
    assert.equal(restored.tetris.bestSprintMs, 70000);
    assert.equal(restored.signwright.map, 5);
    assert.equal(restored.quarterTurn.tower, 4);
    assert.equal(createTokens().count(), 6);
    assert.equal(tb.award("sky-port"), false);
  });
}

test("preview Skyline saves migrate before a seven-cabinet client rewrites both shared keys", t => {
  const stats = "arcade-trio:stats:v1", tokens = "arcade-trio:tokens:v1";
  const data = new Map([
    [stats, JSON.stringify({ skyline: { highScore: 2100, bestHeight: 15 } })],
    [tokens, JSON.stringify({ earned: { "sky-pier": 123, "sky-chain": 321 } })],
    ["arcade-trio:skyline:stats:v1", JSON.stringify({ highScore: 3000, bestHeight: 11 })],
    ["arcade-trio:skyline:tokens:v1", JSON.stringify({ earned: { "sky-port": 100, "sky-chain": 120 } })]
  ]);
  withMockLocalStorage(t, {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value)
  });
  const awards = [];
  const tray = createTokens({ onAward: token => awards.push(token.id) });
  assert.deepEqual(createStorage().getStats().skyline, { highScore: 3000, bestHeight: 15 });
  assert.equal(tray.count(), 3);
  assert.deepEqual(awards, []);
  data.set(stats, JSON.stringify({ tetris: { highScore: 10 } }));
  data.set(tokens, JSON.stringify({ earned: { "tetris-four": 5 } }));
  assert.deepEqual(createStorage().getStats().skyline, { highScore: 3000, bestHeight: 15 });
  assert.equal(createTokens().count(), 4);
  assert.equal(tray.award("sky-pier"), false);
  assert.deepEqual(JSON.parse(data.get("arcade-trio:skyline:tokens:v1")).earned,
    { "sky-port": 100, "sky-chain": 120, "sky-pier": 123 });
});
