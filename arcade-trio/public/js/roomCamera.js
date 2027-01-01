// Fixed off-axis camera. World Y is up, with the player on the XZ plane.
// On tall screens bring the side walls inward and stagger the machines down
// the aisles. The same lens maps footsteps, floor clicks and cabinet hit areas.
export function camera(width, height) {
  const mid = width / 2;
  const span = Math.min(width, height * 1.88);
  const tall = Math.min(1, Math.max(0, (1.5 - width / height) / 0.76));
  const zoom = 0.772 * span;
  const horizon = 0.084 * height;
  const eye = (0.835 * height - horizon) * 9 / zoom;
  const mix = (a, b) => a + (b - a) * tall;

  function scale(z) {
    return zoom / (11.45 - z);
  }
  function floor(z) {
    // Space the three rows evenly in portrait while leaving space for controls.
    const column = z < -2.35 ? 0.56 + (z + 2.35) * 0.103
      : z < 0.65 ? 0.56 + (z + 2.35) * 0.062 : 0.746 + (z - 0.65) * 0.047;
    return mix(horizon + eye * scale(z), column * height);
  }
  function lateral(z) {
    const offset = Math.max(0, Math.min(1, (-z - 2.35) / 1.65));
    return mix(scale(z), width * (0.066 + 0.01 * Math.max(0, -z / 2.35) + 0.039 * offset));
  }
  function project(x, y, z) {
    return [mid + x * lateral(z), floor(z) - y * mix(scale(z), Math.min(0.13 * width, 0.06 * height))];
  }
  function ground(px, py) {
    let lo = -2.65;
    let hi = 3.05;
    for (let i = 0; i < 18; i++) {
      const z = (lo + hi) / 2;
      if (floor(z) > py) hi = z;
      else lo = z;
    }
    return { x: (px - mid) / lateral(lo), z: lo };
  }
  function cabinet({ x, z, yaw }) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const k = Math.min(width * 0.128, height * 0.054);
    const [cx, cy] = project(x, 0, z);
    return (u, y, v) => {
      const dx = u * cos + v * sin;
      const dz = v * cos - u * sin;
      const s = scale(z + dz);
      return [
        mix(mid + (x + dx) * s, cx + (dx + dz * x * 0.045) * k),
        mix(horizon + (eye - y) * s, cy + (dz * 0.31 - y) * k)
      ];
    };
  }
  return { width, height, mid, span, tall, project, ground, cabinet };
}

// CSS homogeneous transform from a source rectangle to a projected quad.
// The cabinet's real demo canvas stays interactive with IntersectionObserver.
export function screenTransform([a, b, c, d], w, h) {
  const dx = a[0] - b[0] + c[0] - d[0];
  const dy = a[1] - b[1] + c[1] - d[1];
  const ux = b[0] - c[0], uy = b[1] - c[1];
  const vx = d[0] - c[0], vy = d[1] - c[1];
  const det = ux * vy - vx * uy;
  const g = (dx * vy - vx * dy) / det;
  const f = (ux * dy - dx * uy) / det;
  return 'matrix3d(' + [
    (b[0] * (1 + g) - a[0]) / w, (b[1] * (1 + g) - a[1]) / w, 0, g / w,
    (d[0] * (1 + f) - a[0]) / h, (d[1] * (1 + f) - a[1]) / h, 0, f / h,
    0, 0, 1, 0, a[0], a[1], 0, 1
  ].join(',') + ')';
}
