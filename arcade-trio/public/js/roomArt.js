import { CABINETS } from "./roomMotion.js";
import { screenTransform } from "./roomCamera.js";

// Cabinet paint, light tube, dark laminate and a seven-pixel coin door stencil.
const PAINT = {
  signwright:     ["#ff43a9", "#ffacd7", "#591b59", [28, 34, 65, 73, 42, 20, 20, 28, 8]],
  tidewall:       ["#20e3c5", "#adffed", "#094254", [0, 14, 31, 59, 112, 118, 127, 0]],
  tetris:         ["#45bfff", "#befaff", "#172f75", [0, 54, 54, 0, 126, 126, 24, 24]],
  "alien-shooter":["#a6ee47", "#e5ff9c", "#193f38", [34, 20, 62, 107, 127, 85, 34]],
  chess:          ["#ffae32", "#fff1ac", "#642f38", [8, 28, 8, 62, 28, 28, 62, 127]],
  "glide-hockey": ["#fe5562", "#ffd2ad", "#6b173d", [0, 28, 62, 127, 127, 65, 62, 0]],
  "skyline-shift": ["#ff883d", "#ffdb88", "#712d27", [8, 62, 42, 62, 42, 62, 42, 127]],
  "quarter-turn": ["#b67cff", "#eed4ff", "#3e2372", [30, 19, 3, 23, 31, 16, 24, 15]]
};

function polygon(g, points, color) {
  g.fillStyle = color;
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
  g.fill();
}

function line(g, points, color, size = 1) {
  g.strokeStyle = color;
  g.lineWidth = size;
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.stroke();
}

function bloom(g, x, y, w, h, color) {
  g.save();
  g.translate(x, y);
  g.scale(w, h);
  const tint = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  tint.addColorStop(0, color);
  tint.addColorStop(1, color.slice(0, 7) + "00");
  g.fillStyle = tint;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

function tube(g, path, color, size) {
  line(g, path, color + "2a", size * 4);
  g.save();
  g.shadowColor = color;
  g.shadowBlur = size * 4;
  line(g, path, color, size);
  g.restore();
  line(g, path, "#ffffff95", size * 0.36);
}

function gradient(g, top, bottom, ...colors) {
  const fill = g.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function stencil(g, cx, cy, cell, rows, color) {
  g.fillStyle = color;
  rows.forEach((row, j) => {
    for (let i = 0; i < 7; i++) {
      if (row & (64 >> i)) g.fillRect(cx + (i - 3.5) * cell, cy + (j - rows.length / 2) * cell, cell + 0.2, cell + 0.2);
    }
  });
}

function marquee(g, camera, top) {
  const { mid, width, height, tall } = camera;
  const narrow = tall >= 0.55;
  const k = narrow ? Math.min(width / 705, (top - 62) / 147)
    : Math.min(width / 1550, top / 210, height / 670);
  g.save();
  g.translate(mid, narrow ? (top + 63) / 2 : top * 0.54);
  g.scale(k, k);
  bloom(g, 0, -4, 440, 190, "#eb159151");
  bloom(g, 0, 51, 270, 68, "#1adfff38");
  // Twin angled wings flank the smaller, widely tracked line.
  for (const sign of [-1, 1]) {
    g.save();
    g.scale(sign, 1);
    for (let row = 0; row < 3; row++) {
      const y = 25 + row * 12;
      tube(g, [[143, y], [225 - row * 24, y]], "#21dafb", 4);
    }
    const lightning = [[267, -58], [301, -58], [272, -23], [294, -23], [241, 29], [260, -9], [241, -9]];
    g.shadowColor = "#ff2080";
    g.shadowBlur = 17;
    polygon(g, lightning, "#ff4689");
    line(g, lightning, "#ffc2bf", 2);
    for (const [x, y, size] of [[314,-22,7],[293,15,4],[256,45,6]]) {
      polygon(g, [[x,y-size*1.7],[x+1,y-1],[x+size,y],[x+1,y+1],
        [x,y+size*1.7],[x-1,y+1],[x-size,y],[x-1,y-1]], "#fff5e9");
    }
    g.restore();
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.save();
  g.transform(1, -0.025, -0.2, 1, 0, -21);
  g.font = "76px Bungee, sans-serif";
  const word = "AFTER HOURS";
  g.scale(456 / g.measureText(word).width, 1);
  g.lineWidth = 9;
  g.strokeStyle = "#360b42";
  g.strokeText(word, 0, 8);
  g.shadowBlur = 26;
  g.shadowColor = "#ff1c99";
  g.strokeStyle = "#e52080";
  g.strokeText(word, 0, 4);
  g.shadowBlur = 0;
  g.strokeStyle = "#751353";
  g.lineWidth = 5;
  g.strokeText(word, 0, 3);
  g.strokeStyle = "#ffccf6";
  g.lineWidth = 2;
  g.strokeText(word, 0, 0);
  g.fillStyle = gradient(g, -30, 24, "#fff8fc", "#ff9ada", "#ff3699");
  g.fillText(word, 0, 0);
  g.restore();
  g.font = "39px Bungee, sans-serif";
  g.shadowBlur = 20;
  g.shadowColor = "#00eaff";
  g.fillStyle = "#99fcff";
  [..."ARCADE"].forEach((char, i) => g.fillText(char, (i - 2.5) * 43, 37));
  g.restore();
}

function walls(g, camera, yBase, top) {
  const { width, height, mid, span, tall } = camera;
  const unit = span / 1440;
  g.fillStyle = gradient(g, 0, yBase, "#0c0922", "#241445", "#120c2a");
  g.fillRect(0, 0, width, height);
  // The lit brick wall behind the sign meets two angled side walls.
  const step = Math.max(9, unit * 21);
  for (let row = 0; row * step < yBase; row++) {
    const y = row * step;
    line(g, [[0, y], [width, y]], "#08081d8c", 2 * unit);
    line(g, [[0, y + unit], [width, y + unit]], "#7543aa25", unit);
    for (let x = (row % 2) * 1.1 * step; x < width; x += 2.2 * step) {
      line(g, [[x, y], [x, y + step]], "#09062078", unit * 2);
    }
  }

  for (const side of [-1, 1]) {
    g.save();
    g.translate(mid, 0);
    g.scale(side, 1);
    const color = side > 0 ? "#ec36ff" : "#2479ff";
    const corner = span * 0.335;
    const depth = span * 0.19;
    polygon(g, [[corner, yBase], [corner, 0], [mid, 0], [mid, yBase + depth]], "#100b29");
    for (let i = 0; i < 14; i++) {
      const y = i * yBase / 14;
      line(g, [[corner, y], [mid, y + depth * (i - 5) / 9]], "#372455", 2 * unit);
    }
    bloom(g, corner, yBase * 0.43, span * 0.28, yBase * 0.75, color + "51");
    bloom(g, span * 0.47, yBase, span * 0.17, yBase * 0.81, color + "65");
    for (const i of [0, 1, 2]) {
      const x = corner + i * span * 0.112;
      const y = yBase + i * depth * 0.58;
      g.fillStyle = "#100d2a";
      g.fillRect(x - 22 * unit, 0, 44 * unit, y);
      g.fillStyle = "#433767";
      g.fillRect(x - 23 * unit, 0, 3 * unit, y);
      tube(g, [[x - unit * 10, 0], [x - unit * 10, y]], color, 5 * unit);
      tube(g, [[x + unit * 4, 0], [x + unit * 4, y]], color, 2 * unit);
      for (let j = 0; j < 4; j++) {
        const band = (0.11 + j * 0.25) * y;
        g.fillStyle = "#171335";
        g.fillRect(x - 21 * unit, band, unit * 42, unit * 13);
        g.fillStyle = "#534980";
        g.fillRect(x - 21 * unit, band, unit * 42, unit * 3);
      }
    }
    for (const y of [0.24, 0.27, 0.60]) {
      tube(g, [[corner + 26 * unit, yBase * y], [mid, yBase * y - (0.38 - y) * height * 0.8]], color, 3 * unit);
    }
    // Lightboxes over the aisles.
    if (tall < 0.55) {
      const x = 0.254 * span, y = top * 0.68;
      const ink = side < 0 ? "#46eaff" : "#fc66d4";
      g.save();
      g.translate(x, y);
      g.scale(unit, unit);
      g.rotate(0.08);
      g.fillStyle = "#100d2a";
      g.fillRect(-61, -49, 122, 98);
      const edge = [[-53,-43], [53,-43], [53,43], [-53,43], [-53,-43]];
      line(g, edge, ink + "75", 2);
      g.shadowColor = ink;
      g.shadowBlur = 12;
      stencil(g, 0, 0, 8, side < 0 ? PAINT["alien-shooter"][3] : [54,127,127,127,62,28,8], ink);
      g.restore();
      for (let i = 0; i < 3; i++) {
        const x = span * (0.389 + 0.0165 * i), y = top * 0.81;
        tube(g, [[x + 11 * unit, y - 23 * unit], [x - 6 * unit, y], [x + 11 * unit, y + 23 * unit]], ink, 5 * unit);
      }
    }
    g.restore();
  }
  marquee(g, camera, top);
}

function floor(g, camera, base) {
  const { width, height, mid, span, project, tall } = camera;
  const color = gradient(g, base, height, "#35205c", "#20174b", "#120d31", "#0a0920");
  g.fillStyle = color;
  g.fillRect(0, base, width, height - base);
  bloom(g, mid, base, span * 0.43, height * 0.56, "#6f35ad49");
  const tile = Math.max(span / 14, 45);
  const start = base - height * 0.38;
  for (let i = -22; i < 23; i++) {
    const x = (y) => mid + i * tile * (y - start) / (height - start);
    line(g, [[x(base), base], [x(height), height]], "#060722b0", 3);
    line(g, [[x(base) + 2, base], [x(height) + 2, height]], "#6b70e347", 1.3);
  }
  for (let y = base; y < height; y += Math.max(20, (y - start) ** 2 / height * 0.19)) {
    line(g, [[0, y], [width, y]], "#090623c7", 3);
    line(g, [[0, y + 2], [width, y + 2]], "#7e82fe4f", 1.4);
  }
  for (const s of [-1, 1]) {
    const color = s === -1 ? "#207fff" : "#ba29ff";
    bloom(g, mid + s * span * 0.45, height * 0.76, span * 0.29, 0.36 * height, color + "55");
    // Double lanes lead from the entrance to the machines.
    if (tall < 0.7) {
      for (const w of [3.25, 3.45]) {
        const points = [project(s * w, 0, 1.45), project(s * w, 0, 2.55), project(s * (w + 1.7), 0, 4.45)];
        tube(g, points, color, w === 3.25 ? 3 : 1.25);
      }
    }
  }
  for (const cab of CABINETS) {
    const [x, y] = project(cab.x, 0, cab.z);
    const r = y - project(cab.x, 1, cab.z)[1];
    const [paint] = PAINT[cab.id];
    bloom(g, x, y + r * 0.4, 2.45 * r, 1.55 * r, paint + "60");
    bloom(g, x, y + r * 0.25, 1.4 * r, 0.62 * r, "#04061ae0");
    const p = camera.cabinet(cab);
    // Reflected strips fade into the grout.
    for (const side of [-1, 1]) {
      const [u, v] = p(0.79 * side, 0, 0.56);
      bloom(g, u, v, r * 0.17, r * 1.4, paint + "7f");
    }
    const a = p(-0.88, 0, 0.86), b = p(0.88, 0, 0.86);
    tube(g, [a, b], paint, 2);
  }
}

// Monotone chain around the two projected side profiles. The surrounding
// rectangle includes empty corners that can lie over a neighbour's screen.
function silhouette(vertices) {
  const points = [...vertices].sort(([x, y], [u, v]) => x - u || y - v);
  function half(list) {
    const hull = [];
    for (const [x, y] of list) {
      while (hull.length >= 2) {
        const [a, b] = hull.at(-2), [u, v] = hull.at(-1);
        if ((u - a) * (y - b) > (v - b) * (x - a)) break;
        hull.pop();
      }
      hull.push([x, y]);
    }
    hull.pop();
    return hull;
  }
  return [...half(points), ...half(points.reverse())];
}

function machine(g, camera, cab, title, button) {
  const p = camera.cabinet(cab);
  const [paint, light, dark, icon] = PAINT[cab.id];
  const r = p(0, 0, 0)[1] - p(0, 1, 0)[1];
  const face = (x1, x2, y1, y2, z1, z2 = z1) =>
    [p(x1,y1,z1), p(x2,y1,z1), p(x2,y2,z2), p(x1,y2,z2)];
  const panel = (color, ...args) => polygon(g, face(...args), color);
  const profile = [[0,-0.69],[3.13,-0.69],[3.13,0.65],[2.67,0.65],[2.56,0.32],
    [1.56,0.51],[1.4,0.84],[1.19,0.84],[1.07,0.53],[0,0.53]];
  const side = Math.sign(cab.x) || 1;
  const edge = (u) => profile.map(([y,z]) => p(u,y,z));
  // The profile is concave at the CRT and at the knee recess.
  polygon(g, edge(side * 0.9), dark);
  line(g, edge(side * 0.9), paint, r * 0.038);
  const sidePoint = (y, z) => p(side * 0.9, y, z);
  if (Math.abs(cab.yaw) > 0.3) {
    for (let j = 0; j < 3; j++) {
      const y = 1.1 + j * 0.22;
      polygon(g, [sidePoint(y,-0.68),sidePoint(y+0.51,0.43),sidePoint(y+0.64,0.43),sidePoint(y+0.13,-0.68)], paint + "85");
    }
    for (let j = 0; j < 5; j++) {
      const y = 0.28 + j * 0.079;
      line(g, [sidePoint(y,-0.49),sidePoint(y,0.08)], "#110c2f", r*0.043);
    }
  }
  panel("#0e0b27", -0.9,0.9,3.13,3.13,-0.69,0.65);
  panel(dark, -0.85,0.85,3.14,3.14,-0.63,0.58);
  for (let i = 0; i < 4; i++) {
    const z = i * 0.11 - 0.4;
    panel("#0b0a22", -0.51,0.51,3.15,3.15,z,z+0.048);
  }
  panel("#100d22", -0.88,0.88,3.13,0,0.24);
  panel(dark, -0.87,0.87,1.23,0.07,0.54);
  panel("#15122d", -0.73,0.73,1.1,0.08,0.55);
  panel("#07071b", -0.48,0.48,1.04,0.21,0.56);
  panel("#27213e", -0.44,0.44,1,0.25,0.57);
  panel("#141025", -0.35,0.35,0.95,0.5,0.58);
  for (const s of [-1, 1]) {
    const x = s * 0.16;
    panel("#e84449", x-0.094,x+0.094,0.87,0.64,0.6);
    panel("#ffb04c", x-0.06,x+0.06,0.84,0.78,0.61);
    panel("#210d24", x-0.025,x+0.025,0.77,0.66,0.61);
    for (let j=0; j<3; j++) {
      const y=0.92-j*0.21;
      polygon(g, [p(s*0.85,y,0.57),p(s*0.52,y-0.2,0.57),p(s*0.52,y-0.3,0.57),p(s*0.85,y-0.1,0.57)], paint);
    }
    tube(g, [p(s*0.86,1.13,0.55),p(s*0.86,0.04,0.55)],paint,r*0.028);
  }
  panel("#080719", -0.89,0.89,0.16,0,0.56);
  tube(g, [p(-0.74,0.1,0.58),p(0.74,0.1,0.58)],paint,r*0.033);

  // Bevels, glass and a recessed animated display.
  panel("#08071e", -0.88,0.88,2.72,1.49,0.3,0.54);
  panel(dark,-0.81,0.81,2.65,1.51,0.32,0.56);
  panel("#09091b",-0.77,0.77,2.63,1.52,0.33,0.57);
  const display = face(-0.688,0.688,2.585,1.565,0.35,0.55);
  const canvas = button.querySelector("canvas");
  canvas.style.transform = screenTransform(display, 320, 240);

  // Joystick, button caps and front lip.
  panel("#110f27",-0.89,0.89,1.53,1.38,0.5,0.86);
  panel(dark,-0.85,0.85,1.54,1.405,0.5,0.86);
  panel("#100b22",-0.9,0.9,1.4,1.19,0.86);
  tube(g, [p(-0.83,1.35,0.88),p(0.83,1.35,0.88)],paint,r*0.026);
  for (const s of [-1, 1]) {
    line(g,edge(s * 0.865).slice(2,9),paint,0.053*r);
    line(g,edge(s * 0.865).slice(2,9),light,0.016*r);
  }
  function dot(x,y,z,size,color,aspect) {
    const [u,v] = p(x,y,z);
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(u,v,size*r,size*r*aspect,0,0,Math.PI*2);
    g.fill();
  }
  for (let i=0;i<3;i++) {
    const x = 0.17 + i * 0.18, z = 0.73 - i*0.04;
    dot(x,1.44,z,0.084,"#070622",0.7);
    dot(x,1.48,z,0.075,["#fd416d","#ffc938",paint][i],0.64);
    dot(x,1.5,z,0.032,"#ffffffb2",0.48);
  }
  dot(-0.45,1.46,0.72,0.14,"#09091d",0.55);
  line(g, [p(-0.45,1.48,0.72),p(-0.45,1.68,0.72)], "#a4a2c9", r*0.04);

  // Backlit game title in its own angled housing.
  panel("#171029",-0.91,0.91,3.14,2.66,0.66);
  panel(paint,-0.87,0.87,3.1,2.71,0.67);
  panel(dark,-0.82,0.82,3.06,2.75,0.68);
  tube(g, [p(-0.85,3.105,0.7),p(0.85,3.105,0.7)],paint,r*0.048);
  const [x,y]=p(0,2.91,0.69);
  const [ax,ay]=p(-0.78,2.91,0.69), [bx,by]=p(0.78,2.91,0.69);
  g.save();
  g.translate(x,y);
  g.rotate(Math.atan2(by-ay,bx-ax));
  g.font = (r*0.29) + "px Bungee, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = light;
  g.shadowColor = paint;
  g.shadowBlur = 7;
  g.fillText(title.toUpperCase(),0,0,Math.hypot(bx-ax,by-ay));
  g.restore();
  const [ix,iy]=p(0,0.375,0.6);
  stencil(g,ix,iy,r*0.025,icon,paint);
  // The coin door remembers the best crossing for each of the three stages.
  for (const [i, mark] of Array.from(button.dataset.stamps || "").entries()) {
    const colour = ["#64edff", "#dfff78", "#ff9074"][mark];
    if (!colour) continue;
    const x = (i - 1) * 0.2;
    dot(x,0.55,0.62,0.093,colour + "55",1);
    dot(x,0.55,0.62,0.058,colour,1);
    dot(x,0.55,0.62,0.025,"#ffffff",1);
  }

  const vertices = [...edge(-0.9), ...edge(0.9)];
  const xs = vertices.map(([u])=>u), ys = vertices.map(([,v])=>v);
  const left = Math.min(...xs), top = Math.min(...ys);
  Object.assign(button.style, {
    left: left + "px", top: top + "px", width: Math.max(...xs)-left + "px", height: Math.max(...ys)-top + "px"
  });
  const outline = silhouette(vertices).map(([x, y]) => (x - left) + "px " + (y - top) + "px");
  button.querySelector(".room-hit").style.clipPath = "polygon(" + outline.join(", ") + ")";
  button.style.setProperty("--light", paint);
  // Stick handles project in front of the glass, on top of the live canvas.
  const [jx, jy] = p(-0.45,1.68,0.72);
  button.style.setProperty("--stick-x", jx - left + "px");
  button.style.setProperty("--stick-y", jy - top + "px");
  button.style.setProperty("--stick-size", r * 0.185 + "px");
  canvas.style.left = -left + "px";
  canvas.style.top = -top + "px";
}

// Scenery only changes on resize. The displays and avatar are live layers.
export function drawRoom(canvas, camera, games, buttons) {
  const g = canvas.getContext("2d");
  g.lineJoin = "round";
  const back = camera.cabinet(CABINETS[3]);
  const base = back(0, 0, -1.05)[1];
  walls(g,camera,base,back(0, 3.13, -0.69)[1]);
  floor(g,camera,base);
  for (const cab of [...CABINETS].sort((a,b)=>a.z-b.z)) {
    machine(g,camera,cab,games.get(cab.id).title,buttons.get(cab.id));
  }
}
