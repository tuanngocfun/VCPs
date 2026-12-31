import { createSlot } from "./persist.js";

export const PACES = ["Drift", "Voyage", "Tempest"];
// Each route tells a short story on its own. The final signal brings the ferry home.
export const ROUTES = {
  tetris: [
    ["Dry dock", "A storm has filled the slipway with crates. The yellow ones still bear your father's customs stamp.", "Clear 2 lines", "Drop the square straight into the middle.", "The stamp is dated tomorrow."],
    ["Twin locks", "Two more locks bar the slipway. The wheelhouse radio crackles each time one opens.", "Make two double clears", "Slide the squares left twice, then right twice.", "A voice counts the clicks with you."],
    ["Deep channel", "A long silver keel lies under the last stack. There is just room for a vertical beam.", "Clear 6 lines including a four", "Drop the square, then turn the long piece clockwise and slide four right.", "The keel rises. Someone has painted your name along it."]
  ],
  "alien-shooter": [
    ["False stars", "The lights above the ferry are moving against the wind. A distress call hides in the static.", "Clear wave 1", "Hold Space and sweep under the scouts.", "You catch the first word. Home."],
    ["Needle rain", "The intruders fly in pairs. The pilot on the other end hums the tune your father taught you.", "Clear waves 4 and 5", "Dodge sideways as the targeting line locks. Save Nova for a tight spot.", "The static clears for a second. He is still singing."],
    ["Red moon", "A carrier eclipses the moon. One signal is strong enough to cut through its hull.", "Defeat the wave 6 carrier", "Stay below the carrier. Fire a charged Nova into a fan of bullets.", "The moon comes back. A tiny boat blinks twice in reply."]
  ],
  chess: [
    ["The lookout", "Your father used to leave a chess position instead of a note. The first is scratched into the pier.", "White to mate in one", "Your king protects the square beside theirs.", "Under the queen is a folded chart."],
    ["The toll", "The chart ends at a bridge. The toll keeper wants the most valuable piece on the board.", "White to mate in two", "Offer the queen on the back rank. The rook follows.", "A red line appears where the bridge used to be."],
    ["The cabin key", "You find a locked cabin on the chart. The smallest piece can fit through the vent.", "White to mate in three", "Start with a double check. Draw the rook to g8, then smother the king.", "Inside is your old travel chess set. Black never made the last move."]
  ],
  tidewall: [
    ["Salt steps", "The lamp keeper has gone. Follow the glass floats to her cottage at the first bend.", "Run 110 m", "Jump the crates, duck the net, then take the bend.", "The kettle is still warm."],
    ["Glass mail", "Each float holds a letter from someone waiting on shore. Bring three to the postbox.", "Run 180 m with 3 floats", "Start in the middle. Jump the gap and follow the strings of glass.", "All three letters are addressed to the same ship."],
    ["Breakwater", "The sea has taken the road. Three white arrows mark what is left of it.", "Run 260 m through 3 turns", "Jump the broken spans. Turn right, left, then right.", "The lighthouse door swings open before you knock."]
  ],
  "glide-hockey": [
    ["Ice house", "The ice house still runs on a coin table. Win a short match to turn its first generator.", "Beat Pip to 2", "Defend the middle, then drive the puck along a rail.", "A string of bulbs lights up along the pier."],
    ["Blue current", "The second generator has a moving contact. Aim through the blue gate to send a shot flying.", "Beat Kit to 3 in Overdrive", "Watch the cyan gate before serving.", "The generator wakes. So does the ticket printer."],
    ["Match point", "The harbour champion offers a final wager. Her two goals against your last ticket.", "Beat Sol to 4 from 0–2", "Deflect angled shots off the walls. Eight returns make goals worth two.", "The printer spits out a return ticket for two."]
  ],
  signwright: [
    ["No entry", "A sign has declared the quay impassable. In this workshop, the words are always right.", "Reach the bulb", "Push BLOCKS away from WALL to walk through.", "There is a paw print in the wet paint."],
    ["Ship's cat", "A cat has made a bed in the cable box. Its twin is asleep on the far side of the wall.", "Trade places and reach the bulb", "Step onto the cat. Break WALL BLOCKS along the bottom, then guide the far walker up.", "Both cats answer to the name Captain."],
    ["Fuse box", "A flooded fuse box feeds the ferry sign. A lump of brass could bridge the circuit.", "Wire the fuse and cross the water", "Push FUSE right to pair it with ROLLS. Keep them paired as you move the fuse to the puddle.", "The sign flickers back to its old destination. Home."]
  ],
  "quarter-turn": [
    ["Moon pier", "In the reflection of the tide, the pier has two ends. The keeper left a lantern at each.", "Light 2 lamps and exit", "Cross the roof, then rotate twice to join the distant walkway.", "A beam sweeps the empty bay."],
    ["Bell lift", "A brass lift carries the bell rope. The bell is too high to hear from below.", "Ride the lift and light 2 lamps", "Light the low lamp before boarding the lift.", "A ship's bell answers from out at sea."],
    ["Four winds", "Four rooftop lamps remember the way back. One of them hides behind a wall.", "Light 4 lamps and exit", "Visit the near end of the starting roof before leaving it.", "All four beams meet on a little white hull."]
  ]
};

export const IDS = Object.keys(ROUTES);
export const TOTAL = IDS.length * 3;
export const STAGES = IDS.flatMap(id => ROUTES[id].map(([title, story, goal, hint, ending], index) =>
  ({ id, index, key: id + "/" + index, title, story, goal, hint, ending })));

export const JOURNEY_KEY = "arcade-trio:last-ferry:v1";
const receipt = (key, pace) => `${JOURNEY_KEY}:${key}:${pace}`;
const validPace = pace => Number.isInteger(pace) && Boolean(PACES[pace]);

function normalize(raw) {
  const marks = {};
  for (const { key } of STAGES) {
    const pace = raw?.marks?.[key];
    if (validPace(pace)) marks[key] = pace;
  }
  return { marks, pace: validPace(raw?.pace) ? raw.pace : 1 };
}

export function journey() {
  // Keep the v1 snapshot for existing saves. Separate, write-once receipts
  // survive even two tabs racing to replace that snapshot on the same stage.
  const snapshot = createSlot(JOURNEY_KEY, normalize);
  const state = snapshot.read();
  let pendingPace = false;

  function refresh() {
    // Read independently of any failed write buffered by createSlot.
    const saved = createSlot(JOURNEY_KEY, normalize).read();
    let changed = false;
    for (const { key } of STAGES) {
      let best = Math.max(state.marks[key] ?? -1, saved.marks[key] ?? -1);
      try {
        for (let i = PACES.length - 1; i > best; i--) {
          if (globalThis.localStorage?.getItem(receipt(key, i)) === "1") best = i;
        }
      } catch { /* Keep the in-memory progress when storage is unavailable. */ }
      if (best > (state.marks[key] ?? -1)) {
        state.marks[key] = best;
        changed = true;
      }
    }
    return { changed, pace: saved.pace };
  }

  function save() {
    const saved = refresh();
    try {
      for (const [key, pace] of Object.entries(state.marks)) {
        const name = receipt(key, pace);
        if (globalThis.localStorage?.getItem(name) !== "1") globalThis.localStorage?.setItem(name, "1");
      }
    } catch { /* Retry all unsaved receipts on the next change. */ }
    // Finishing a run should not change the difficulty selected by another tab.
    const pace = pendingPace ? state.pace : saved.pace;
    snapshot.write({ marks: state.marks, pace });
    if (pendingPace && createSlot(JOURNEY_KEY, normalize).read().pace === pace) pendingPace = false;
  }
  refresh();
  return {
    refresh: () => refresh().changed,
    get state() { return state; },
    get count() { return Object.keys(state.marks).length; },
    choose(pace) {
      if (!validPace(pace)) return;
      state.pace = pace;
      pendingPace = true;
      save();
    },
    stamp(key, pace) {
      if (!validPace(pace) || !STAGES.some(s => s.key === key)) return;
      state.marks[key] = Math.max(state.marks[key] ?? 0, pace);
      save();
    },
    next(id) {
      refresh();
      const list = STAGES.filter(stage => stage.id === id);
      return list.find(stage => !(stage.key in state.marks)) ?? list[0];
    }
  };
}

export const TACTICS = [
  ["7k/8/5K2/8/8/8/8/6Q1 w - - 0 1", "g1g7"],
  ["1r4k1/5ppp/8/8/8/8/4Q3/4R2K w - - 0 1", "e2e8 b8e8 e1e8"],
  ["5rk1/5Npp/8/8/2Q5/8/8/7K w - - 0 1", "f7h6 g8h8 c4g8 f8g8 h6f7"]
];

export const PAR = { signwright: [9, 15, 20], "quarter-turn": [2, 4, 10] };

const SIGNS = [
  ["T1..w..b.", "....w....", "..t.w....", ".W3.w....", "....wwwww", "......B4."],
  ["T1.w..B4.", "...w...b.", ".t.w.....", "...wwwwww", "..k....k.", ".........", "K6.W3...."],
  ["T1..w..B4", "....w....", ".t..p..b.", "....w....", "..f.w....", ".F.2w....", "W3..w..P5"]
];
// Revisit the towers from the opposite direction, with new lanterns to find.
const TOWERS = [
  [1, 3, [[0,4,1], [5,5,3]]],
  [4, 2, [[2,3,2], [4,0,4]]],
  [7, 3, [[2,5,0], [5,2,2], [2,1,3], [0,4,4]]]
];

export function puzzleLevel({ id, key, index, title, goal, pace, hint }, levels) {
  const meta = { id: key, name: title, note: pace === 0 ? hint : goal, par: PAR[id][index] };
  if (id === "signwright") return { ...meta, rows: SIGNS[index], legend: levels[0].legend };
  const [base, turn, lamps] = TOWERS[index];
  const tower = levels[base];
  return { ...tower, ...meta, turn, lamps, start: tower.door, door: tower.start };
}

export function puzzleCap({ id, index, pace }) {
  return pace === 0 ? Infinity : PAR[id][index] + (pace === 1 ? 5 : 0);
}

export function puzzleProgress(mission, count, done = false) {
  const cap = puzzleCap(mission);
  const unit = mission.id === "signwright" ? "moves" : "turns";
  mission.progress(`${count}${cap === Infinity ? "" : " / " + cap} ${unit}${count > cap ? " · Undo to recover" : ""}`);
  if (done) mission.finish(count <= cap, `You found the way in ${count} ${unit}. Try for ${cap} or switch to Drift.`);
}

export function rules({ id, index }, pace) {
  const cap = PAR[id]?.[index];
  if (cap) return pace === 0 ? "Unlimited moves with a route clue" :
    `Finish within ${puzzleCap({ id, index, pace })} ${id === "signwright" ? "moves" : "turns"}`;
  if (id === "chess") return ["Suggested moves · unlimited tries", "Three guesses per position", "One try · no hints"][pace];
  if (id === "tetris") return ["Manual drop · no piece limit", "Normal gravity · 12 pieces", "Fast gravity · 4 pieces"][pace];
  if (id === "alien-shooter") return ["5 ships · spread fire · slow flight", "3 ships · normal flight",
    "1 ship · fast flight" + (index === 2 ? " · opening shield" : "")][pace];
  if (id === "glide-hockey") return ["Easy rival · slow puck", "Rival improves each round", "Hard rival · fast puck"][pace];
  return ["Slow tide · life buoy · automatic turns", "Normal pace · steer at bends", "Fast tide · no life buoy"][pace];
}

export function setupDock(engine, index) {
  const holes = [[4,4], [2,2,6,6], [4,4,9,9,9,9]][index];
  holes.forEach((gap, row) => {
    engine.board[engine.board.length - holes.length + row] =
      Array.from({ length: 10 }, (_, x) => x === gap || (gap !== 9 && x === gap + 1) ? null : ["J","L","S","T"][row % 4]);
  });
  engine.spawnPiece("O");
  engine.queue[0] = index === 2 ? "I" : "O";
}

export function setupPatrol(engine, { index, pace }) {
  engine.drainEvents();
  engine.spawnWave([1, 4, 6][index]);
  engine.maxLives = engine.lives = [5, 3, 1][pace];
  engine.autoFire = pace === 0;
  if (pace === 0) engine.powerups.spread = 60;
  if (index === 2) {
    engine.novaCharge = 1;
    if (pace === 2) engine.powerups.shield = 15;
  }
}

export function patrolWon(index, event) {
  return index === 2 ? event.type === "boss_defeated" :
    event.type === "wave_clear" && event.clearedWave === [1, 5][index];
}

export function setupMatch(engine, { index, pace }) {
  const level = ["easy", ["easy", "medium", "hard"][index], "hard"][pace];
  engine.restart({ mode: "solo", level, overdrive: index > 0 });
  engine.winScore = 2 + index;
  if (index === 2) engine.score[1] = 2;
  return level;
}

// Place each sequence before the first frame. No random row can enter the course.
export function setupWall(engine, index, pace) {
  engine.items = [];
  engine.nextRow = Infinity;
  engine.shield = pace === 0;
  engine.corners = [[78, 1], [148, -1], [225, 1]].slice(0, index + 1)
    .map(([s, dir]) => ({ s, dir, taken: false }));
  const rows = [[32,"crate"], [56,"net"], [102,"gap"], [125,"crate"], [169,"net"], [188,"gap"], [205,"net"], [247,"gap"]];
  if (index === 0) rows.length = 2;
  for (const [s, type] of rows) {
    if (s > [110,180,260][index]) break;
    for (const lane of [-1,0,1]) {
      if (type === "crate" && lane === -1) continue;
      engine.items.push({ s, type, lane });
    }
  }
  for (const s of [12, 39, 84, 111, 155, 196, 233]) {
    if (s < [110,180,260][index]) engine.addFloats(s, 0, 4, 0);
  }
}
