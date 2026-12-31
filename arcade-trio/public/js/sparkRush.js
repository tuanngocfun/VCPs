import { createSlot } from "./persist.js";

const RECORD = createSlot("arcade-trio:spark-rush:v1", (raw) => ({
  best: Number.isSafeInteger(raw?.best) && raw.best > 0 ? raw.best : 0
}));
const DURATION = 20;
const RADIUS = 0.6;

// All positions are inside the walkable aisle, even at its narrow end.
// Keep successive trips similar in length so a streak takes skill and speed.
const SPOTS = [-2.4, -1.2, 0, 1.2, 2.4].flatMap((x) =>
  [-1.8, -0.75, 0.3, 1.35, 2.4].map((z) => ({ x, z }))
);

function nextSpark(walker) {
  const options = SPOTS.filter(({ x, z }) => {
    const distance = Math.hypot(walker.x - x, walker.z - z);
    return distance >= 2.4 && distance <= 3.6;
  });
  return { ...options[Math.floor(Math.random() * options.length)] };
}

export function createRush() {
  return { active: false, score: 0, best: RECORD.read().best, remaining: 0, spark: null };
}

export function startRush(rush, walker) {
  rush.active = true;
  rush.score = 0;
  rush.remaining = DURATION;
  rush.spark = nextSpark(walker);
  rush.lastX = walker.x;
  rush.lastZ = walker.z;
}

export function stopRush(rush) {
  rush.active = false;
  rush.remaining = rush.score = 0;
  rush.spark = null;
}

export function stepRush(rush, walker, dt) {
  if (!rush.active || !Number.isFinite(dt) || dt <= 0) return;

  // Sweep this step up to the buzzer. A sprint on a slow frame can pass
  // through the edge of the pickup circle between two rendered positions.
  const dx = walker.x - rush.lastX;
  const dz = walker.z - rush.lastZ;
  const sx = rush.spark.x - rush.lastX;
  const sz = rush.spark.z - rush.lastZ;
  const length2 = dx * dx + dz * dz;
  const along = length2 ? (dx * sx + dz * sz) / length2 : 0;
  const t = Math.max(0, Math.min(1, rush.remaining / dt, along));
  const collected = Math.hypot(sx - t * dx, sz - t * dz) <= RADIUS;
  if (collected) rush.score++;
  rush.lastX = walker.x;
  rush.lastZ = walker.z;
  rush.remaining -= dt;
  if (rush.remaining < 1e-8) {
    rush.remaining = 0;
    rush.active = false;
    rush.spark = null;
    rush.best = Math.max(rush.best, RECORD.read().best);
    if (rush.score > rush.best) {
      rush.best = rush.score;
      RECORD.write({ best: rush.best });
    }
  } else if (collected) {
    rush.spark = nextSpark(walker);
  }
}
