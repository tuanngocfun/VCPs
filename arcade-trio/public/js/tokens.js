import { createProgressSlot } from "./persist.js";

const TOKENS_KEY = "arcade-trio:tokens:v1";
const SKYLINE_KEY = "arcade-trio:skyline:tokens:v1";

/** Collectible arcade tokens. Earned by play only; `secret` hides the goal until found. */
export const TOKENS = Object.freeze([
  { id: "tetris-four", game: "tetris", stamp: "4", name: "Four at Once", goal: "Clear four lines with one piece" },
  { id: "tetris-b2b", game: "tetris", stamp: "B2B", name: "Back to Back", goal: "Score two Tetrises in a row" },
  { id: "tetris-fifty", game: "tetris", stamp: "50", name: "Fifty Down", goal: "Clear 50 lines in one Marathon" },
  { id: "tetris-sprint", game: "tetris", stamp: "40L", name: "Sprinter", goal: "Finish a 40-line Sprint" },
  { id: "alien-boss", game: "alien-shooter", stamp: "MK1", name: "Mothership Down", goal: "Destroy a Mothership" },
  { id: "alien-flawless", game: "alien-shooter", stamp: "0", name: "Untouched", goal: "Clear a wave without being hit" },
  { id: "alien-chain", game: "alien-shooter", stamp: "×20", name: "Chain of Twenty", goal: "Chain 20 kills" },
  { id: "alien-deep", game: "alien-shooter", stamp: "W10", name: "Deep Sector", goal: "Reach wave 10" },
  { id: "chess-win", game: "chess", stamp: "1–0", name: "First Win", goal: "Beat the AI" },
  { id: "chess-quick", game: "chess", stamp: "25", name: "Miniature", goal: "Beat the AI in 25 moves or fewer" },
  { id: "chess-expert", game: "chess", stamp: "EX", name: "Expert Slayer", goal: "Beat Expert without hints or undo" },
  { id: "chess-under", game: "chess", stamp: "=N", name: "Less Is More", goal: "Promote a pawn to something other than a queen", secret: true },
  { id: "tide-500", game: "tidewall", stamp: "500", name: "Half a Kilometre", goal: "Run 500 m along the Tidewall" },
  { id: "tide-floats", game: "tidewall", stamp: "×100", name: "Glass Collector", goal: "Gather 100 floats in one run" },
  { id: "tide-corners", game: "tidewall", stamp: "90°", name: "Ten Corners", goal: "Take 10 corners in one run" },
  { id: "hockey-win", game: "glide-hockey", stamp: "7", name: "First to Seven", goal: "Beat the AI at Glide Hockey" },
  { id: "hockey-hot", game: "glide-hockey", stamp: "HOT", name: "Hot Puck", goal: "Keep a rally going for eight hits" },
  { id: "hockey-hard", game: "glide-hockey", stamp: "H", name: "Cold Hands", goal: "Beat the AI on Hard" },
  { id: "sign-first", game: "signwright", stamp: "ON", name: "Apprentice", goal: "Light a bulb in Signwright" },
  { id: "sign-all", game: "signwright", stamp: "10", name: "Shift Over", goal: "Solve all ten Signwright levels" },
  { id: "sign-self", game: "signwright", stamp: "I", name: "Self Made", goal: "Become the bulb yourself", secret: true },
  { id: "quarter-first", game: "quarter-turn", stamp: "¼", name: "First Lamp", goal: "Finish a Quarter Turn building" },
  { id: "quarter-par", game: "quarter-turn", stamp: "PAR", name: "No Wasted Turns", goal: "Finish building 4 or later in the fewest turns" },
  { id: "quarter-all", game: "quarter-turn", stamp: "8", name: "City of Lamps", goal: "Finish all eight buildings" },
  { id: "sky-port", game: "skyline-shift", stamp: "5F", name: "Above the Docks", goal: "Build five floors in Skyline Shift" },
  { id: "sky-chain", game: "skyline-shift", stamp: "×3", name: "Plumb Line", goal: "Chain three perfect rooftop landings" },
  { id: "sky-pier", game: "skyline-shift", stamp: "20F", name: "Star Pier", goal: "Build twenty floors in Skyline Shift" }
].map(Object.freeze));

const TOKEN_IDS = new Set(TOKENS.map((token) => token.id));

const SKYLINE_IDS = new Set(TOKENS.filter(token => token.game === "skyline-shift").map(token => token.id));

function normalizeTokens(raw, allowed = TOKEN_IDS) {
  const earned = {};
  if (raw?.earned && typeof raw.earned === "object") {
    for (const [id, at] of Object.entries(raw.earned)) {
      if (allowed.has(id) && Number.isFinite(at)) earned[id] = at;
    }
  }
  return { schemaVersion: 1, earned };
}

function combineTokens(saved, delta) {
  return { schemaVersion: 1, earned: { ...delta.earned, ...saved.earned } };
}

export function createTokens({ onAward, onPending } = {}) {
  const shared = createProgressSlot(TOKENS_KEY, normalizeTokens, combineTokens, onPending);
  const skyline = createProgressSlot(SKYLINE_KEY, raw => normalizeTokens(raw, SKYLINE_IDS), combineTokens, onPending);

  function read() {
    const legacy = shared.read();
    const separate = skyline.read();
    // Preserve original award dates and never replay the toast during migration.
    for (const id of SKYLINE_IDS) {
      if (id in legacy.earned && !(id in separate.earned)) {
        skyline.update(legacy);
        break;
      }
    }
    return combineTokens(separate, legacy).earned;
  }

  function retry() {
    const saved = shared.retry();
    return skyline.retry() && saved;
  }

  return {
    retry,
    has(id) {
      return id in read();
    },
    count() {
      return Object.keys(read()).length;
    },
    award(id) {
      retry();
      if (!TOKEN_IDS.has(id) || id in read()) return false;
      const slot = SKYLINE_IDS.has(id) ? skyline : shared;
      slot.update({ earned: { [id]: Date.now() } });
      onAward?.(TOKENS.find((token) => token.id === id));
      return true;
    }
  };
}
