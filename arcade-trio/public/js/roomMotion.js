/** Ground plane in world units. +X is right, +Z is toward the camera. */
export const CABINETS = [
  { id: "signwright", x: -5.25, z: 0.65, yaw: 0.86 },
  { id: "tidewall", x: -4.42, z: -2.35, yaw: 0.53 },
  { id: "tetris", x: -2.85, z: -4, yaw: 0.12 },
  { id: "skyline-shift", x: -0.95, z: -4, yaw: 0 },
  { id: "alien-shooter", x: 0.95, z: -4, yaw: 0 },
  { id: "chess", x: 2.85, z: -4, yaw: -0.12 },
  { id: "glide-hockey", x: 4.42, z: -2.35, yaw: -0.53 },
  { id: "quarter-turn", x: 5.25, z: 0.65, yaw: -0.86 }
];

const WALK = 4.4;
const RUN = 7;
const REACH = 2.5;
const STANDOFF = 1.6;

export function createWalker() {
  return { x: 0, z: 2.45, yaw: -0.34, moving: false, running: false, distance: 0, target: null };
}

export function stopWalker(walker) {
  walker.target = null;
  walker.moving = walker.running = false;
}

// The aisle follows the inside corners of the two rows, allowing clearance
// for the avatar. Project onto the sloping edge before clamping to the ends
// so a diagonal step slides along a cabinet instead of sticking to it.
// The floor is convex: every pair of projected points has a clear path.
function onFloor(x, z) {
  const halfWidth = 3.38;
  const slope = 0.42;
  const outside = Math.max(0, Math.abs(x) - halfWidth - slope * z);
  z = Math.min(3.05, Math.max(-2.65, z + outside * slope / (1 + slope * slope)));
  const edge = halfWidth + slope * z;
  return { x: Math.min(edge, Math.max(-edge, x)), z };
}

export function nearby(walker) {
  let nearest = null;
  let best = REACH;
  for (const cabinet of CABINETS) {
    const distance = Math.hypot(walker.x - cabinet.x, walker.z - cabinet.z);
    if (distance <= best) {
      best = distance;
      nearest = cabinet;
    }
  }
  return nearest;
}

export function walkTo(walker, x, z) {
  if (Number.isFinite(x) && Number.isFinite(z)) walker.target = onFloor(x, z);
}

export function approach(walker, id) {
  const cabinet = CABINETS.find((item) => item.id === id);
  if (!cabinet) return;
  const x = cabinet.x + Math.sin(cabinet.yaw) * STANDOFF;
  const z = cabinet.z + Math.cos(cabinet.yaw) * STANDOFF;
  walker.target = { ...onFloor(x, z), id };
}

export function stepWalker(walker, input, dt) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  dt = Math.min(dt, 0.15);
  let { x = 0, z = 0 } = input;
  if (x || z) walker.target = null;
  const target = walker.target;
  if (target) {
    x = target.x - walker.x;
    z = target.z - walker.z;
  }
  const length = Math.hypot(x, z);
  if ((!target && !length) || !Number.isFinite(length)) {
    stopWalker(walker);
    return;
  }

  const running = !!input.run;
  const stride = (running ? RUN : WALK) * dt;
  // Cap diagonal speed but preserve the lighter touch of a partial stick tilt.
  const scale = stride / Math.max(target ? stride : 1, length);
  const next = onFloor(walker.x + x * scale, walker.z + z * scale);
  const dx = next.x - walker.x;
  const dz = next.z - walker.z;
  const moved = Math.hypot(dx, dz);
  walker.x = next.x;
  walker.z = next.z;
  walker.distance += moved;
  walker.moving = moved > 1e-7;
  walker.running = walker.moving && running;

  // Start turning toward the screen just before reaching the controls.
  const cabinet = target?.id && length < 0.8 && CABINETS.find((item) => item.id === target.id);
  const facing = cabinet ? Math.atan2(cabinet.x - walker.x, cabinet.z - walker.z) : Math.atan2(dx, dz);
  if (walker.moving) {
    // Take the shortest turn, including across the -π/π seam.
    const delta = facing - walker.yaw;
    walker.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-20 * dt));
  }
  if (target && length <= stride) {
    if (cabinet) walker.yaw = facing;
    stopWalker(walker);
  }
}
