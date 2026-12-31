export const SIZE = { w: 480, h: 600 };
export const FLOOR = 58;
export const WIDTH = 128;
const RELEASE = 152; // Bottom of the suspended module, in screen coordinates.
const GRAVITY = 2600;
export const PERFECT = 13;
export const SETTLE = 0.46;
const DISTRICTS = ["Old Port", "High Line", "Cloudbank", "Star Pier"];

// All horizontal positions are measured from the centre of the lot.
// A brake slows the trolley for this load only. The hoist damps most,
// but not all, of its sideways speed on release.
export class SkylineEngine {
  constructor() {
    this.phase = "aim";
    this.angle = -Math.PI / 2;
    this.height = 0;
    this.floors = [];
    this.score = 0;
    this.lives = 3;
    this.combo = 0;
    this.brakes = 2;
    this.braking = false;
    this.elapsed = 0;
    this.feedback = null;
    this.flight = null;
  }

  get zone() {
    return this.height >= 20 ? 3 : this.height >= 12 ? 2 : this.height >= 5 ? 1 : 0;
  }

  get district() { return DISTRICTS[this.zone]; }
  get top() { return this.floors.at(-1)?.x ?? 0; }
  get roof() { return 526 - Math.min(4, this.height) * FLOOR; }
  get tolerance() { return 60 - this.zone * 8; }
  get speed() { return (1.42 + Math.min(1.65, this.height * 0.075)) * (this.braking ? 0.42 : 1); }

  get nextAngle() {
    return this.top > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  get craneX() {
    const start = 156 * Math.sin(this.angle);
    if (this.phase !== "settle" || !this.lives) return start;
    const t = this.elapsed / SETTLE;
    return start + (156 * Math.sin(this.nextAngle) - start) * t * t * (3 - 2 * t);
  }

  get load() {
    if (this.flight) {
      const { x, vx } = this.flight;
      return { x: x + vx * this.elapsed, y: RELEASE + GRAVITY * this.elapsed ** 2 / 2 };
    }
    const x = this.craneX;
    const vx = 156 * Math.cos(this.angle) * this.speed * 0.13;
    const time = Math.sqrt(2 * (this.roof - RELEASE) / GRAVITY);
    return { x, y: RELEASE, vx, time, landing: x + vx * time };
  }

  brake() {
    if (this.phase !== "aim" || this.braking || !this.brakes) return false;
    this.braking = true;
    this.brakes--;
    return true;
  }

  drop() {
    if (this.phase !== "aim") return false;
    this.flight = this.load;
    this.phase = "fall";
    this.elapsed = 0;
    return true;
  }

  land() {
    const { landing } = this.flight;
    const offset = Math.abs(landing - this.top);
    this.elapsed = 0;
    this.flight = null;
    this.phase = "settle";
    this.braking = false;
    if (offset > this.tolerance) {
      this.lives--;
      this.combo = 0;
      return { type: "miss", x: landing, direction: Math.sign(landing - this.top) };
    }

    const perfect = offset <= PERFECT;
    const x = perfect ? this.top : landing;
    this.combo = perfect ? this.combo + 1 : 0;
    if (perfect) this.brakes = Math.min(2, this.brakes + 1);
    const points = 100 + Math.min(5, this.combo) * 50;
    this.score += points;
    this.height++;
    this.floors.push({ x, perfect, number: this.height });
    // Only the top few floors can ever scroll back into view.
    if (this.floors.length > 7) this.floors.shift();
    return { type: perfect ? "perfect" : "built", x, points };
  }

  // Consume time up to each state boundary. Even a long frame resolves
  // contact at the precise roof crossing and never issues a second drop.
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0 || this.phase === "over") return;
    let event;
    if (this.phase === "fall") {
      const left = this.flight.time - this.elapsed;
      if (dt < left) {
        this.elapsed += dt;
        return;
      }
      dt -= left;
      event = this.feedback = this.land();
    }
    if (this.phase === "settle") {
      const left = SETTLE - this.elapsed;
      if (dt < left) {
        this.elapsed += dt;
        return event;
      }
      dt -= left;
      this.phase = this.lives ? "aim" : "over";
      this.elapsed = 0;
      if (this.lives) this.angle = this.nextAngle;
    }
    if (this.phase === "aim") {
      this.angle = (this.angle + dt * this.speed) % (2 * Math.PI);
      this.elapsed += dt;
      if (this.elapsed > 0.55) this.feedback = null;
    }
    return event;
  }
}
