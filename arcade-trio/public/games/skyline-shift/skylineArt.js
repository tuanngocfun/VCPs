import { FLOOR, PERFECT, WIDTH } from "./skylineEngine.js";

const skies = [
  ["#192354", "#b25488", "#ff995d", "#ffdd87"],
  ["#121b4b", "#663d99", "#ea6b81", "#ffc894"],
  ["#0c1943", "#265e99", "#97c5df", "#fff5cb"],
  ["#0c0d35", "#223279", "#20a6a2", "#c0ffe4"]
];
const paint = ["#53decb", "#ff8361", "#f7bf48", "#a897ff"];
const ink = "#102042";

function box(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function disc(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function line(g, x, y, endX, endY, color, width = 2) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(endX, endY);
  g.stroke();
}

// Paint the skyline once per district. The wider margins fill the 4:3 CRT.
function backdrop(zone) {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 1200;
  const g = canvas.getContext("2d");
  g.scale(2, 2);
  g.translate(400, 0);
  const [night, haze, horizon, light] = skies[zone];
  const sky = g.createLinearGradient(0, 0, 0, 510);
  sky.addColorStop(0, night);
  sky.addColorStop(0.52, haze);
  sky.addColorStop(0.85, horizon);
  sky.addColorStop(1, light);
  box(g, -400, 0, 800, 600, sky);
  for (let i = 1; i < 100; i++) {
    const x = i * 337 % 800 - 400, y = i * i * 13 % 285;
    box(g, x, y, 2, 2, "#fff8df8a");
    if (i % 9 === 0) {
      box(g, x - 3, y, 8, 1, light);
      box(g, x, y - 3, 1, 8, light);
    }
  }
  const y = 359 - zone * 44;
  const glow = g.createRadialGradient(125, y, 33, 125, y, 144);
  glow.addColorStop(0, light + "90");
  glow.addColorStop(1, light + "00");
  disc(g, 125, y, 144, glow);
  disc(g, 125, y, 51, light);
  for (let i = 0; i < 6; i++) box(g, 70, y + 4 + i * 9, 110, 1 + i, horizon + "bb");
  for (let i = 0; i < 24; i++) {
    const x = (i * 129 % 670) - 350;
    const h = 178 + (i * 81 % 240);
    box(g, x, h, i * 17 % 88 + 30, 2, light + "38");
    box(g, x + 20, h - 4, i * 13 % 50, 4, light + "22");
  }

  for (let layer = 0; layer < 3; layer++) {
    const color = [night + "42", night + "aa", "#172546"][layer];
    const w = 14 + layer * 12;
    for (let i = 0, x = -410; x < 400; i++, x += w + 3) {
      const h = 22 + (i * i * 19 + 37 * i + 21 * layer) % 103 + Math.abs(x) * 0.2;
      const t = Math.floor(484 - h + layer * 20 + zone * 7);
      box(g, x, t, w, 510 - t, color);
      box(g, x + 5, t - 7, w - 10, 7, color);
      if (i % 4 === 1) {
        box(g, x + 6, t - 35, 2, 29, color);
        disc(g, x + 7, t - 35, 2, "#ff866b");
      }
      if (!layer) continue;
      for (let j = 0; j < w - 6; j += 8) {
        for (let k = t + 8; k < 504; k += 10) {
          if ((i * 13 + j * k + k) % 17 < 6) box(g, x + j + 4, k, 4, 4, (i + j + k) % 3 ? "#ffcf8477" : "#90edff88");
        }
      }
    }
  }
  box(g, -400, 505, 800, 95, "#182c56");
  for (let i = 0; i < 180; i++) {
    const x = i * 251 % 800 - 400;
    box(g, x, 508 + (i * 29 % 98), i % 21 + 3, 2, Math.abs(x - 125) < 47 ? light + "ba" : "#6ecfe751");
  }
  for (const x of [-165, 165]) {
    box(g, x - 5, 415, 10, 111, ink);
    box(g, x - 4, 413, 8, 4, "#ff904f");
    for (let i = -140; i <= 140; i += 10) {
      const top = 470 - 49 * (1 - Math.abs(i) / 150) ** 2;
      line(g, x + i, top, x + i, 474, ink, 1.2);
      disc(g, x + i, top, 1.8, light);
    }
  }
  box(g, -400, 473, 800, 8, ink);
  return canvas;
}

function apartment(g, x, bottom, number, perfect) {
  const trim = paint[(number - 1) % paint.length];
  g.save();
  g.translate(x - WIDTH / 2, bottom - FLOOR);
  box(g, 0, 0, WIDTH, FLOOR, ink);
  box(g, 3, 4, 122, 46, trim);
  box(g, 3, 5, 122, 5, "#ffffff85");
  box(g, 3, 40, 122, 10, "#12183744");
  for (const u of [10, 52, 94]) {
    box(g, u - 2, 13, 28, 27, ink);
    box(g, u, 15, 24, 22, perfect || (number + u) % 5 ? "#ffdf8a" : "#4180a3");
    box(g, u, 15, 24, 5, "#ffffff77");
    box(g, u + 11, 15, 2, 23, ink);
    box(g, u - 3, 39, 30, 3, "#fff1c5");
  }
  const pot = number % 2 ? 38 : 80;
  disc(g, pot + 2, 29, 4, "#196568");
  disc(g, pot, 33, 5, "#219068");
  box(g, pot - 4, 35, 9, 6, "#fff0ca");
  for (let u = 44; u < 86; u += 5) box(g, u, 32, 2, 14, ink);
  box(g, 42, 30, 44, 3, ink);
  box(g, 40, 44, 48, 4, "#293858");
  box(g, 5, 52, 118, 2, perfect ? "#76fff1" : "#576082");
  g.restore();
}

function crane(g, x, attached, braking) {
  const metal = braking ? "#56e4e2" : "#ffb645";
  for (let i = -400; i < 400; i += 36) {
    line(g, i, 35, i + 18, 12, metal, 4);
    line(g, i + 18, 12, i + 36, 35, "#cb653b", 4);
  }
  for (const h of [8, 35]) {
    box(g, -400, h, 800, 7, metal);
    box(g, -400, h + 6, 800, 3, "#8b4140");
  }
  for (const side of [-1, 1]) {
    line(g, x + side * 9, 45, x + side * 9, 70, ink, 4);
    if (attached) line(g, x + side * 8, 72, x + side * 49, 96, "#fff2c7", 3);
    disc(g, x + side * 21, 30, 9, ink);
    disc(g, x + side * 21, 30, 4, "#a9b7c6");
  }
  box(g, x - 34, 34, 68, 19, ink);
  for (let i = -23; i <= 23; i += 12) line(g, x + i, 38, x + i - 6, 49, metal, 6);
  box(g, x - 14, 65, 28, 13, metal);
  disc(g, x, 72, 4, ink);
}

// The first four landings move the roof up one floor on their own.
// After that the camera follows, so ease only the newly scrolled distance.
export function renderRoof(game, calm) {
  const scroll = game.phase === "settle" && game.feedback?.type !== "miss" && game.height > 4;
  const remaining = scroll && !calm ? Math.max(0, 1 - game.elapsed / 0.32) : 0;
  return game.roof - FLOOR * remaining ** 2;
}

export function createSkylineArt() {
  let cachedZone, sky;
  return function draw(g, game, calm = false) {
    if (cachedZone !== game.zone) {
      cachedZone = game.zone;
      sky = backdrop(cachedZone);
    }
    g.save();
    g.drawImage(sky, -160, 0, 800, 600);
    g.translate(240, 0);
    const { phase, elapsed, feedback, roof, top, height } = game;
    const aiming = phase === "aim";
    const settling = phase === "settle";
    const missed = feedback?.type === "miss";
    const y = renderRoof(game, calm);
    const base = y + height * FLOOR;
    if (base < 600) {
      box(g, -84, base, 168, 100, ink);
      box(g, -72, base + 9, 144, 86, "#344868");
      for (let i = -60; i <= 60; i += 20) box(g, i - 5, base + 18, 10, 58, "#162441");
      box(g, -88, base, 176, 6, "#fff0c6");
    }
    for (const floor of game.floors) {
      apartment(g, floor.x, y + (height - floor.number + 1) * FLOOR, floor.number, floor.perfect);
    }
    const load = game.load;
    crane(g, game.craneX, aiming, game.braking);
    if (aiming) {
      const { landing } = load;
      const safe = Math.abs(landing - top) <= game.tolerance;
      const color = safe ? "#7bfff0" : "#fff4cf";
      box(g, top - game.tolerance, y - 6, game.tolerance * 2, 6, "#6dffe7");
      box(g, top - PERFECT, y - 10, PERFECT * 2, 10, "#fff1ac");
      g.setLineDash([5, 7]);
      line(g, load.x, load.y, landing, y - 24, color);
      g.setLineDash([]);
      for (const side of [-1, 1]) {
        line(g, landing, y - 14, landing + side * 10, y - 25, ink, 8);
        line(g, landing, y - 14, landing + side * 10, y - 25, color, 4);
      }
    }
    if (aiming || phase === "fall") apartment(g, load.x, load.y, height + 1, false);
    if (settling && missed && !calm) {
      g.save();
      g.translate(feedback.x + feedback.direction * elapsed * 220, roof + 1800 * elapsed ** 2);
      g.rotate(feedback.direction * elapsed * 3);
      apartment(g, 0, 0, height + 1, false);
      g.restore();
    }
    if (settling && !missed && !calm) {
      for (let i = 0; i < 16; i++) {
        const dx = (i % 2 ? -1 : 1) * (42 + elapsed * (140 + i * 6));
        const dy = elapsed * (elapsed * 520 - i * 19);
        box(g, feedback.x + dx, y + FLOOR + dy, 5, 5, i % 3 ? "#ffda74" : "#96fff5");
      }
    }
    g.textAlign = "center";
    g.font = "bold 19px monospace";
    const message = settling || (aiming && feedback)
      ? missed ? "Miss!   −1 life" : (game.combo ? "Perfect ×" + game.combo : "Landed") + "   +" + feedback.points
      : aiming && !height ? "Tap or Space to drop" : "";
    if (message) {
      box(g, -131, 190, 262, 38, "#101837ed");
      g.fillStyle = missed ? "#ff9f82" : "#fff2bc";
      g.fillText(message, 0, 215);
    }
    g.restore();
  };
}
