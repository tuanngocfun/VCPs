import test from "node:test";
import assert from "node:assert/strict";
import { createStorage } from "../../public/js/storage.js";
import { createTokens } from "../../public/js/tokens.js";

const statsKey = "arcade-trio:stats:v1";

// Separate the tab's synchronous write from the Web Lock callback so we
// can interleave another writer or interrupt cleanup at an exact point.
function setup(t, { locks = true } = {}) {
  const data = new Map();
  const jobs = [];
  const storage = {
    get length() { return data.size; },
    key(i) { return [...data.keys()][i] ?? null; },
    getItem(key) { return data.get(key) ?? null; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); }
  };
  const manager = {
    request(key, fn) {
      return new Promise((resolve, reject) => {
        jobs.push(async () => {
          try { resolve(fn()); } catch (error) { reject(error); }
          await Promise.resolve();
          await Promise.resolve();
        });
      });
    }
  };
  for (const [key, value] of Object.entries({ localStorage: storage, navigator: { locks: locks ? manager : undefined } })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    });
  }
  return {
    storage, data,
    async drain() {
      while (jobs.length) await jobs.shift()();
    }
  };
}

test("a second writer between read and write cannot replace an outcome or token", async t => {
  const { storage, data, drain } = setup(t);
  const a = createStorage(), b = createStorage();
  const first = createTokens(), second = createTokens();
  const write = storage.setItem;
  function interleave(action) {
    storage.setItem = (key, value) => {
      storage.setItem = write;
      action();
      write(key, value);
    };
  }
  interleave(() => b.recordChess("win"));
  a.recordChess("win");
  interleave(() => second.award("chess-win"));
  first.award("alien-boss");
  assert.equal(createStorage().getStats().chess.wins, 2);
  assert.equal(createTokens().count(), 2);
  await drain();
  assert.equal(JSON.parse(data.get(statsKey)).chess.wins, 2);
  assert.equal(createTokens().count(), 2);
  assert.equal(data.size, 2, "one snapshot per slot after compaction");
});

test("a reload after snapshot commit but before cleanup cannot replay applied receipts", async t => {
  const { storage, data, drain } = setup(t);
  const remove = storage.removeItem;
  storage.removeItem = () => { throw new Error("interrupted"); };
  const a = createStorage();
  a.recordChess("win");
  a.recordChess("win");
  await drain();
  assert.equal(JSON.parse(data.get(statsKey)).chess.wins, 2);
  assert.equal([...data.keys()].filter(name => name.startsWith(statsKey + ":delta:")).length, 2);
  storage.removeItem = remove;
  const b = createStorage();
  assert.equal(b.getStats().chess.wins, 2);
  b.recordChess("win");
  await drain();
  assert.equal(createStorage().getStats().chess.wins, 3);
  assert.equal(data.size, 1);
});

test("a failed snapshot write leaves receipts durable for the next tab", async t => {
  const { storage, data, drain } = setup(t);
  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (key === statsKey) throw new Error("QuotaExceededError");
    write(key, value);
  };
  createStorage().recordHockey(true);
  await drain();
  assert.equal(data.has(statsKey), false);
  storage.setItem = write;
  assert.equal(createStorage().getStats().hockey.wins, 1);
  await drain();
  assert.equal(JSON.parse(data.get(statsKey)).hockey.wins, 1);
  assert.equal(data.size, 1);
});

test("without Web Locks tabs still read durable deltas and retries are idempotent", t => {
  const { storage } = setup(t, { locks: false });
  const a = createStorage(), b = createStorage();
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("QuotaExceededError"); };
  for (let i = 0; i < 100; i++) {
    a.recordChess("win");
    b.recordChess("win");
  }
  storage.setItem = write;
  for (let i = 0; i < 5; i++) {
    assert.ok(a.retry());
    assert.ok(b.retry());
  }
  assert.equal(createStorage().getStats().chess.wins, 200);
});

test("a legacy save between checkpoint and publication keeps each win and each game's best record", async t => {
  const { storage, data, drain } = setup(t);
  const write = storage.setItem;
  data.set(statsKey, JSON.stringify({ chess: { wins: 4 }, tetris: { bestSprintMs: 90000 } }));
  storage.setItem = (key, value) => {
    if (key === statsKey) throw new Error("interrupted before publishing stats");
    write(key, value);
  };
  const current = createStorage();
  current.recordChess("win");
  current.recordHockey(true);
  current.recordSprint(75000);
  await drain();
  const legacy = JSON.parse(data.get(statsKey));
  assert.equal(legacy.chess.wins, 4);
  legacy.tetris.highScore = 321;
  legacy.chess.draws = 1;
  write(statsKey, JSON.stringify(legacy));
  storage.setItem = write;
  for (let i = 0; i < 2; i++) {
    const stats = createStorage().getStats();
    assert.deepEqual(stats.chess, { wins: 5, draws: 1, losses: 0 });
    assert.equal(stats.hockey.wins, 1);
    assert.equal(stats.tetris.highScore, 321);
    assert.equal(stats.tetris.bestSprintMs, 75000);
    await drain();
  }
  assert.deepEqual([...data.keys()], [statsKey]);
});
