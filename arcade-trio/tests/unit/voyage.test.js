import test from "node:test";
import assert from "node:assert/strict";
import {
  IDS, PACES, PAR, STAGES, TACTICS, TOTAL, journey, puzzleCap, puzzleLevel,
  puzzleProgress, rules, setupDock, setupWall, setupPatrol, patrolWon, setupMatch
} from "../../public/js/voyage.js";
import { ChessEngine } from "../../public/games/chess/chessEngine.js";
import { AlienEngine } from "../../public/games/alien-shooter/alienEngine.js";
import { HockeyEngine, WIN_SCORE, TABLE } from "../../public/games/glide-hockey/hockeyEngine.js";
import { steerShip } from "../../public/js/bots.js";
import { TetrisEngine } from "../../public/games/tetris/tetrisEngine.js";
import { TidewallEngine, runWall } from "../../public/games/tidewall/tidewallEngine.js";
import { SignwrightEngine, solve as solveSigns } from "../../public/games/signwright/signwrightEngine.js";
import { LEVELS as SIGNS } from "../../public/games/signwright/signwrightLevels.js";
import { QuarterEngine, solve as solveTower } from "../../public/games/quarter-turn/quarterEngine.js";
import { LEVELS as TOWERS } from "../../public/games/quarter-turn/quarterLevels.js";

function saveFile(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value)
  };
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  return storage;
}

test("Last Ferry has three distinct missions per cabinet with rules for every pace", () => {
  assert.equal(IDS.length, 7);
  assert.equal(TOTAL, 21);
  assert.equal(STAGES.length, TOTAL);
  assert.equal(new Set(STAGES.map(stage => stage.key)).size, TOTAL);
  assert.equal(PACES.length, 3);
  for (const id of IDS) {
    assert.deepEqual(STAGES.filter(stage => stage.id === id).map(stage => stage.index), [0, 1, 2]);
  }
  for (const stage of STAGES) {
    for (const field of ["title", "story", "goal", "hint", "ending"]) {
      assert.ok(stage[field].trim(), stage.key + " " + field);
    }
    const descriptions = PACES.map((_, pace) => rules(stage, pace));
    assert.ok(descriptions.every(Boolean), stage.key);
    assert.equal(new Set(descriptions).size, PACES.length, stage.key);
  }
});

test("journey persists the chosen pace and highest stamp, including Drift and out-of-order clears", t => {
  saveFile(t);
  const log = journey();
  assert.equal(log.count, 0);
  assert.equal(log.state.pace, 1);
  log.choose(0);
  const [first, second, third] = STAGES;
  log.stamp(second.key, 0);
  assert.equal(log.next(first.id).key, first.key);
  log.stamp(first.key, 2);
  log.stamp(first.key, 1);
  const loaded = journey();
  assert.equal(loaded.count, 2);
  assert.deepEqual(loaded.state.marks, { [first.key]: 2, [second.key]: 0 });
  assert.equal(loaded.state.pace, 0);
  assert.equal(loaded.next(first.id).key, third.key);
  for (const stage of STAGES) loaded.stamp(stage.key, 1);
  const completed = journey();
  assert.equal(completed.count, TOTAL);
  assert.equal(completed.state.marks[first.key], 2);
  assert.equal(completed.state.marks[second.key], 1);
  for (const id of IDS) assert.equal(completed.next(id).index, 0, "finished routes allow replay");
});

test("stale tabs cannot erase a stamp, downgrade it or lose a different stage", t => {
  const storage = saveFile(t);
  const a = journey(), b = journey();
  a.stamp("tetris/0", 2);
  b.choose(0);
  assert.deepEqual(journey().state.marks, { "tetris/0": 2 });
  b.stamp("tetris/0", 0);
  assert.equal(journey().state.marks["tetris/0"], 2);
  a.stamp("chess/0", 1);
  b.stamp("tetris/1", 0);
  assert.equal(a.next("tetris").index, 2);
  const expected = { "tetris/0": 2, "chess/0": 1, "tetris/1": 0 };
  assert.deepEqual(journey().state, { marks: expected, pace: 0 });
  // Simulate a delayed snapshot overwriting a newer one after both writers exit.
  storage.setItem("arcade-trio:last-ferry:v1", JSON.stringify({ marks: { "tetris/0": 0 } }));
  assert.deepEqual(journey().state.marks, expected);
});

test("retry after blocked storage combines pending stamps with another tab's progress", t => {
  const storage = saveFile(t);
  const a = journey(), b = journey();
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("quota"); };
  a.stamp("chess/1", 2);
  a.choose(0);
  storage.setItem = write;
  b.stamp("tetris/2", 1);
  a.stamp("tetris/2", 0);
  assert.deepEqual(journey().state, { pace: 0, marks: { "chess/1": 2, "tetris/2": 1 } });
});

test("journey ignores invalid saved stamps and retains progress across a blocked write", t => {
  const storage = saveFile(t);
  const [a, b, c] = STAGES;
  storage.setItem("arcade-trio:last-ferry:v1", JSON.stringify({
    pace: -1, marks: { [a.key]: 0, [b.key]: "1", [c.key]: 3, unknown: 2 }
  }));
  const log = journey();
  assert.deepEqual(log.state, { marks: { [a.key]: 0 }, pace: 1 });
  const write = storage.setItem;
  storage.setItem = () => { throw new Error("storage unavailable"); };
  log.stamp(b.key, 2);
  assert.equal(log.count, 2);
  assert.equal(log.next(a.id).key, c.key);
  storage.setItem = write;
  log.choose(2);
  assert.deepEqual(journey().state, { marks: { [a.key]: 0, [b.key]: 2 }, pace: 2 });
});

test("the three chess lines force legal replies and checkmate on the advertised move", () => {
  assert.equal(TACTICS.length, 3);
  for (const [index, [fen, line]] of TACTICS.entries()) {
    const game = new ChessEngine(fen);
    const moves = line.split(" ");
    assert.equal(moves.length, 2 * index + 1);
    assert.equal(game.isInCheck("b"), false);
    for (const [ply, move] of moves.entries()) {
      assert.equal(game.getStatus().isGameOver, false);
      assert.equal(game.getStatus().turn, ply % 2 === 0 ? "w" : "b");
      if (ply % 2) {
        assert.deepEqual(game.getAllLegalMoves().map(m => m.from + m.to), [move], "Black must have no escape");
      }
      assert.ok(game.makeMove(move.slice(0, 2), move.slice(2)), move);
    }
    assert.equal(game.getStatus().isCheckmate, true);
    assert.equal(game.getStatus().winner, "w");
  }
});

test("the dock clues work on the actual board within the four-piece limit", () => {
  for (const [index, expected] of [[2], [2, 2], [2, 4]].entries()) {
    const game = new TetrisEngine();
    setupDock(game, index);
    assert.equal(game.current.type, "O");
    if (index === 1) for (let i = 0; i < 2; i++) assert.ok(game.moveLeft());
    const clears = [game.hardDrop().cleared];
    if (index > 0) {
      assert.equal(game.current.type, index === 2 ? "I" : "O");
      if (index === 2) assert.ok(game.rotate(1));
      for (let i = 0; i < index * 2; i++) assert.ok(game.moveRight());
      clears.push(game.hardDrop().cleared);
    }
    assert.deepEqual(clears, expected);
    assert.equal(game.lines, 2 * (index + 1));
    assert.ok(game.board.every(row => row.every(cell => cell === null)));
    assert.equal(game.gameOver, false);
  }
});

test("patrol objectives can be won in flight, including the one-ship carrier fight", () => {
  for (const index of [0, 1, 2]) {
    for (const pace of PACES.keys()) {
      let seed = 3;
      const engine = new AlienEngine({ rng: () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) });
      setupPatrol(engine, { index, pace });
      assert.equal(engine.lives, [5, 3, 1][pace]);
      assert.equal(engine.wave, [1, 4, 6][index]);
      assert.equal(engine.autoFire, pace === 0);
      let finish;
      for (let frame = 0; frame < 7200 && !finish && engine.status === "playing"; frame++) {
        steerShip(engine);
        if (engine.novaCharge >= 1 && engine.enemyBullets.length > 4) engine.fireNova();
        engine.update([0.7, 1, 1.2][pace] / 60);
        finish = engine.drainEvents().find(ev => patrolWon(index, ev));
      }
      assert.ok(finish, `patrol ${index} at pace ${pace}`);
      assert.equal(index === 2 ? finish.wave : finish.clearedWave, [1, 5, 6][index]);
    }
  }
});

test("hockey uses the correct head start and target, even on a double goal or a restart", () => {
  const engine = new HockeyEngine();
  for (const index of [0, 1, 2]) {
    for (const pace of PACES.keys()) {
      setupMatch(engine, { index, pace });
      assert.equal(engine.overdrive, index > 0);
      assert.deepEqual(engine.score, [0, index === 2 ? 2 : 0]);
      assert.equal(engine.level, ["easy", ["easy", "medium", "hard"][index], "hard"][pace]);
      for (let goal = 1; goal <= index + 2; goal++) {
        if (goal === index + 2) engine.rally = 8;
        Object.assign(engine.puck, { x: TABLE.w / 2, y: -TABLE.puck - 1 });
        assert.ok(engine.walls());
        assert.equal(engine.score[0], goal);
        assert.equal(engine.winner, goal === index + 2 ? 0 : null);
      }
    }
  }
  engine.restart();
  assert.equal(engine.winScore, WIN_SCORE);
  assert.deepEqual(engine.score, [0, 0]);
});

test("the Tidewall runner can finish all three courses without stumbles or a buoy rescue", () => {
  for (const [index, distance] of [110, 180, 260].entries()) {
    for (const pace of PACES.keys()) {
      const game = new TidewallEngine();
      setupWall(game, index, pace);
      game.rng = () => assert.fail("random obstacles leaked into the fixed course");
      assert.equal(game.shield, pace === 0);
      for (let frame = 0; frame < 1800 && game.s < distance && game.status === "running"; frame++) {
        runWall(game);
        game.update(1 / 60);
      }
      assert.equal(game.status, "running", game.cause);
      assert.ok(game.s >= distance);
      assert.equal(game.turned, index + 1);
      if (index === 1) assert.ok(game.floats >= 3);
      assert.deepEqual(game.drainEvents().filter(e => e.type === "saved" || e.type === "stumble"), []);
    }
  }
});

test("the Signwright solver reaches each ferry bulb in exactly the Tempest move budget", () => {
  for (const stage of STAGES.filter(stage => stage.id === "signwright")) {
    const level = puzzleLevel({ ...stage, pace: 0 }, SIGNS);
    const route = solveSigns(level, { limit: 80000 });
    assert.ok(route, stage.key);
    const game = new SignwrightEngine(level);
    for (const step of route) assert.equal(game.move(step).moved, true);
    assert.ok(game.won, stage.key);
    assert.equal(game.moves, PAR[stage.id][stage.index]);
  }
});

test("Bell lift accepts the six-turn walking route when the turn budget permits", () => {
  const stage = STAGES.find(s => s.key === "quarter-turn/1");
  assert.equal(stage.goal, "Light 2 lamps and exit");
  const route = "cw left left left up cw cw left down down up up right cw cw down right right right ccw down";
  for (const pace of PACES.keys()) {
    const game = new QuarterEngine(puzzleLevel({ ...stage, pace }, TOWERS));
    for (const action of route.split(" ")) assert.ok(game.act(action).moved);
    assert.equal(game.lit, 3);
    assert.equal(game.won, true);
    assert.equal(game.turns, 6);
    const outcomes = [];
    puzzleProgress({ ...stage, pace, progress() {}, finish: won => outcomes.push(won) }, game.turns, game.won);
    assert.deepEqual(outcomes, [pace !== 2]);
  }
});

test("each ferry tower can be finished at its exact minimum turn count", () => {
  for (const stage of STAGES.filter(stage => stage.id === "quarter-turn")) {
    const level = puzzleLevel({ ...stage, pace: 0 }, TOWERS);
    assert.equal(level.lamps.length, [2, 2, 4][stage.index]);
    const route = solveTower(level, { fewestTurns: true });
    assert.ok(route, stage.key);
    if (stage.index === 1) assert.ok(route.includes("ride"));
    const game = new QuarterEngine(level);
    for (const step of route) assert.equal(game.act(step).moved, true);
    assert.ok(game.won, stage.key);
    assert.equal(game.turns, PAR[stage.id][stage.index]);
  }
});

test("puzzle scoring allows exact par, five extra steps on Voyage and unlimited play on Drift", () => {
  for (const stage of STAGES.filter(stage => PAR[stage.id])) {
    const par = PAR[stage.id][stage.index];
    for (const [pace, cap] of [Infinity, par + 5, par].entries()) {
      const outcomes = [];
      const mission = { ...stage, pace, progress() {}, finish: won => outcomes.push(won) };
      assert.equal(puzzleCap(mission), cap);
      const count = Number.isFinite(cap) ? cap : 1000;
      puzzleProgress(mission, count + 1);
      assert.deepEqual(outcomes, [], "a player over budget still has the option to undo");
      puzzleProgress(mission, count, true);
      puzzleProgress(mission, count + 1, true);
      assert.deepEqual(outcomes, [true, pace === 0]);
    }
  }
});
