import { createProgressSlot } from "./persist.js";

const STORAGE_KEY = "arcade-trio:stats:v1";
const SKYLINE_KEY = "arcade-trio:skyline:stats:v1";

function defaultStats() {
  return {
    tetris: { highScore: 0, bestLines: 0 },
    alien: { highScore: 0, bestWave: 0 },
    chess: { wins: 0, draws: 0, losses: 0 },
    tidewall: { bestDistance: 0, bestFloats: 0 },
    hockey: { wins: 0, losses: 0 },
    signwright: {},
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
    ...(raw.skyline ? { skyline: normalizeSkyline(raw.skyline) } : {}),
    signwright: solvedLevels(raw.signwright),
    quarterTurn: solvedLevels(raw.quarterTurn)
  };
}

function combineStats(saved, delta, totals = false) {
  const result = normalizeStats(saved);
  for (const [game, record] of Object.entries(delta)) {
    result[game] ??= {};
    for (const [field, value] of Object.entries(record)) {
      const current = result[game][field] ?? 0;
      if (!totals && (game === "chess" || game === "hockey")) {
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

function normalizeSkyline(raw) {
  return { highScore: toNonNegInt(raw?.highScore), bestHeight: toNonNegInt(raw?.bestHeight) };
}

function combineSkyline(a, b) {
  return { highScore: Math.max(a.highScore, b.highScore), bestHeight: Math.max(a.bestHeight, b.bestHeight) };
}

export function createStorage({ onPending } = {}) {
  // Two snapshots overlap. Take the larger cumulative outcome counts,
  // adding only individual receipts absent from both snapshots.
  const mergeSnapshots = (saved, checkpoint) => combineStats(saved, checkpoint, true);
  const shared = createProgressSlot(STORAGE_KEY, normalizeStats, combineStats, onPending, mergeSnapshots);
  const skyline = createProgressSlot(SKYLINE_KEY, normalizeSkyline, combineSkyline, onPending);

  // Seven-cabinet clients rewrite the shared key without any unknown fields.
  // Copy preview records on first sight, then write new scores only in isolation.
  function withSkyline(stats, best) {
    const preview = stats.skyline;
    if (preview && (preview.highScore > best.highScore || preview.bestHeight > best.bestHeight)) {
      best = skyline.update(preview);
    }
    return { ...stats, skyline: best };
  }

  function update(change) {
    skyline.retry();
    return withSkyline(shared.update(change), skyline.read());
  }

  return {
    getStats: () => withSkyline(shared.read(), skyline.read()),
    retry() {
      const saved = shared.retry();
      return skyline.retry() && saved;
    },
    updateTetris(highScore, bestLines) {
      return update({ tetris: { highScore, bestLines } });
    },
    recordSprint(bestSprintMs) {
      return update({ tetris: { bestSprintMs } });
    },
    updateAlien(highScore, bestWave) {
      return update({ alien: { highScore, bestWave } });
    },
    recordChess(result) {
      return update({ chess: {
        wins: Number(result === "win"), draws: Number(result === "draw"), losses: Number(result === "loss")
      } });
    },
    recordTidewall(bestDistance, bestFloats) {
      return update({ tidewall: { bestDistance, bestFloats } });
    },
    recordSkyline(highScore, bestHeight) {
      shared.retry();
      return withSkyline(shared.read(), skyline.update({ highScore, bestHeight }));
    },
    recordHockey(won) {
      return update({ hockey: { [won ? "wins" : "losses"]: 1 } });
    },
    recordLevel(game, levelId, moves) {
      return update({ [game]: { [levelId]: moves } });
    }
  };
}
