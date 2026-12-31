import assert from "node:assert/strict";
import test from "node:test";
import { camera, screenTransform } from "../../public/js/roomCamera.js";
import { CABINETS } from "../../public/js/roomMotion.js";

const VIEWPORTS = [[280, 653], [390, 844], [768, 1024], [852, 852], [844, 390], [1280, 800], [2560, 1080]];

test("floor taps invert the player's projection across the aisle and portrait row boundaries", () => {
  for (const [width, height] of VIEWPORTS) {
    const { project, ground } = camera(width, height);
    for (const x of [-2, 0, 2]) {
      let previousY = 0;
      for (const z of [-2.65, -2.36, -2.35, -2.34, 0, 0.64, 0.65, 0.66, 2.45, 3.05]) {
        const [px, py] = project(x, 0, z);
        assert.ok(px > 0 && px < width && py > previousY && py < height);
        previousY = py;
        const foot = ground(px, py);
        assert.ok(Math.hypot(foot.x - x, foot.z - z) < 0.0001, `missed ${x},${z} at ${width}×${height}`);
      }
    }
  }
});

test("every live canvas maps its four corners to the cabinet glass inside the viewport", () => {
  const source = [[0, 0], [320, 0], [320, 240], [0, 240]];
  for (const [width, height] of VIEWPORTS) {
    const view = camera(width, height);
    for (const machine of CABINETS) {
      const p = view.cabinet(machine);
      const glass = [
        p(-0.688, 2.585, 0.35), p(0.688, 2.585, 0.35),
        p(0.688, 1.565, 0.55), p(-0.688, 1.565, 0.55)
      ];
      const css = screenTransform(glass, 320, 240);
      assert.match(css, /^matrix3d\(.+\)$/);
      const m = css.slice(9, -1).split(",").map(Number);
      assert.equal(m.length, 16);
      for (const [i, [u, v]] of source.entries()) {
        // CSS uses column-major order. Apply its perspective division independently.
        const w = u * m[3] + v * m[7] + m[15];
        const x = (u * m[0] + v * m[4] + m[12]) / w;
        const y = (u * m[1] + v * m[5] + m[13]) / w;
        const where = `${machine.id} corner ${i} at ${width}×${height}`;
        assert.ok(w > 0 && x > 0 && x < width && y > 0 && y < height, `clipped ${where}`);
        assert.ok(Math.hypot(x - glass[i][0], y - glass[i][1]) < 1e-6, `misaligned ${where}`);
      }
    }
  }
});
