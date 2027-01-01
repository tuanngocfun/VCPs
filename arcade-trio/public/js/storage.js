import { createProgressSlot } from "./persist.js";

const STORAGE_KEY = "arcade-trio:stats:v1";

function defaultStats() {
  return {
    tetris: { highScore: 0, bestLines: 0 },
    alien: { highScore: 0, bestWave: 0 },
    chess: { wins: 0, draws: 0, losses: 0 },
    tidewall: { bestDistance: 0, bestFloats: 0 },
    hockey: { wins: 0, losses: 0 },
    signwright: {},
    skyline: { highScore: 0, bestHeight: 0 },
    quarterTurn: {}
  };
}

/** Puzzle progress: level id -> fewest moves. */
function solvedLevels(raw) {
  const solved = {};
  if (raw && typeof raw === "object") {
    for (const [id, moves] of Object.entries(raw)) {
      if (/^[a-z0-9-]{1,32}$/.test(id) && toNonNegInt(moves) > 0) solved[id] = toNonNegInt(moves);
    }
  }
  return solved;
}

function toNonNegInt(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.floor(num);
}

/** Sprint time is optional: the key is absent until a first finish. */
function sprintRecord(raw) {
  const ms = toNonNegInt(raw?.bestSprintMs);
  return ms > 0 ? { bestSprintMs: ms } : {};
}

function normalizeStats(raw) {
  const base = defaultStats();
  if (!raw || typeof raw !== "object") return base;
  return {
    tetris: {
      highScore: toNonNegInt(raw.tetris?.highScore),
      bestLines: toNonNegInt(raw.tetris?.bestLines),
      ...sprintRecord(raw.tetris)
    },
    alien: {
      highScore: toNonNegInt(raw.alien?.highScore),
      bestWave: toNonNegInt(raw.alien?.bestWave)
    },
    chess: {
      wins: toNonNegInt(raw.chess?.wins),
      draws: toNonNegInt(raw.chess?.draws),
      losses: toNonNegInt(raw.chess?.losses)
    },
    tidewall: {
      bestDistance: toNonNegInt(raw.tidewall?.bestDistance),
      bestFloats: toNonNegInt(raw.tidewall?.bestFloats)
    },
    hockey: {
      wins: toNonNegInt(raw.hockey?.wins),
      losses: toNonNegInt(raw.hockey?.losses)
    },
    skyline: {
      highScore: toNonNegInt(raw.skyline?.highScore),
      bestHeight: toNonNegInt(raw.skyline?.bestHeight)
    },
    signwright: solvedLevels(raw.signwright),
    quarterTurn: solvedLevels(raw.quarterTurn)
  };
}

function combineStats(saved, delta) {
  const result = normalizeStats(saved);
  for (const [game, record] of Object.entries(delta)) {
    for (const [field, value] of Object.entries(record)) {
      const current = result[game][field] ?? 0;
      if (game === "chess" || game === "hockey") {
        result[game][field] = current + value;
      } else if (game === "signwright" || game === "quarterTurn" || field === "bestSprintMs") {
        result[game][field] = current ? Math.min(current, value) : value;
      } else {
        result[game][field] = Math.max(current, value);
      }
    }
  }
  return result;
}

export function createStorage({ onPending } = {}) {
  const slot = createProgressSlot(STORAGE_KEY, normalizeStats, combineStats, onPending);
  return {
    getStats: slot.read,
    retry: slot.retry,
    updateTetris(highScore, bestLines) {
      return slot.update({ tetris: { highScore, bestLines } });
    },
    recordSprint(bestSprintMs) {
      return slot.update({ tetris: { bestSprintMs } });
    },
    updateAlien(highScore, bestWave) {
      return slot.update({ alien: { highScore, bestWave } });
    },
    recordChess(result) {
      return slot.update({ chess: {
        wins: Number(result === "win"), draws: Number(result === "draw"), losses: Number(result === "loss")
      } });
    },
    recordTidewall(bestDistance, bestFloats) {
      return slot.update({ tidewall: { bestDistance, bestFloats } });
    },
    recordSkyline(highScore, bestHeight) {
      return slot.update({ skyline: { highScore, bestHeight } });
    },
    recordHockey(won) {
      return slot.update({ hockey: { [won ? "wins" : "losses"]: 1 } });
    },
    recordLevel(game, levelId, moves) {
      return slot.update({ [game]: { [levelId]: moves } });
    }
  };
}
