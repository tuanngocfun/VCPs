// Build the little arcade robot from beveled boxes in its own local frame.
// Each leg swings opposite its arm. The planted foot stays low through a step.
const SHELL = ["#ffffff", "#dce4ff", "#817add"];
const SUIT = ["#6062a0", "#36356c", "#22214f"];
const VISOR = ["#383660", "#0a102d", "#130f32"];
const CORAL = ["#ffb571", "#ff5056", "#a92761"];
const GLOW = ["#e9ffff", "#55fafa", "#1daed5"];

export function drawPilot(g, walker, time, pickupAge = Infinity) {
  const stride = walker.moving ? Math.sin(walker.distance * 4.8) : 0;
  const lift = Math.abs(stride) * 0.067 + 0.014 * Math.sin(time * 3.5);
  const yaw = walker.yaw + (walker.distance === 0 ? Math.sin(time * 1.7) * 0.12 : 0);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const depth = (x, z) => z * c - x * s;
  const project = (x, y, z) => [x * c + z * s, -y + depth(x, z) * 0.32];
  g.clearRect(0, 0, 440, 480);
  g.save();
  g.setTransform(200, 0, 0, 200, 220, 408);
  g.lineJoin = "round";

  g.beginPath();
  g.ellipse(0,0,0.61,0.2,0,0,Math.PI*2);
  g.fillStyle = "#050824af";
  g.fill();
  g.shadowColor = "#06defb";
  g.shadowBlur = 14;
  g.lineWidth = 0.018;
  g.strokeStyle = "#52f4ff";
  g.stroke();
  g.shadowBlur = 0;

  if (time && walker.running) {
    // Two little jets trail the boots. Emit by distance so they stay spaced
    // the same way through a fast turn or a slow render frame.
    for (let i = 0; i < 10; i++) {
      const t = (walker.distance + i * 0.1) % 1;
      const [x, y] = project((i%2 ? 1 : -1) * (0.16 + t * 0.15), 0.1 + t * 0.16, -0.22 - t * 0.72);
      g.fillStyle = i%2 ? "#fc80d6" : "#68fcff";
      g.globalAlpha = 1 - t;
      const size = 0.07 * (1 - t * 0.6);
      g.fillRect(x, y, size, size);
    }
    g.globalAlpha = 1;
  }
  if (pickupAge < 0.35) {
    const t = pickupAge / 0.35;
    g.globalAlpha = 1 - t;
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const radius = 0.42 + 0.58 * t;
      g.fillStyle = i%2 ? "#ffd34f" : "#fff7ba";
      g.fillRect(Math.cos(angle) * radius, -0.68 + Math.sin(angle) * radius * 0.76 - t * 0.33, 0.065, 0.065);
    }
    g.globalAlpha = 1;
  }

  function face(points, color, stroke = "#181439", width = 0.014) {
    g.beginPath();
    for (const [x,y] of points) g.lineTo(x,y);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  }

  function box(x,y,z,w,h,d,material, bevel = 0.025) {
    const a = w/2, b = d/2, cut = Math.min(a,b,bevel);
    const corners = [[-a+cut,b],[a-cut,b],[a,b-cut],[a,-b+cut],[a-cut,-b],[-a+cut,-b],[-a,-b+cut],[-a,b-cut]];
    const top = corners.map(([u,v]) => project(x+u,y+h,z+v));
    const bottom = corners.map(([u,v]) => project(x+u,y,z+v));
    for (let i = 0; i < 8; i++) {
      const j = (i+1)%8;
      const dx = top[j][0] - top[i][0];
      if (dx <= 0) continue;
      const light = dx > Math.abs(top[j][1]-top[i][1])*2.5;
      const color = material[light ? 1 : 2];
      face([top[i],top[j],bottom[j],bottom[i]], color, color, 0.008);
    }
    face(top,material[0],material[2],0.008);
  }

  const sides = s > 0 ? [1,-1] : [-1,1];
  for (const side of sides) {
    const x = side*0.157;
    const swing = side*stride;
    const y = Math.max(0,swing)*0.15;
    const z = swing*(walker.running ? 0.26 : 0.185);
    box(x,y+0.1,z*0.5,0.2,0.34,0.19,SUIT);
    box(x,y,z,0.257,0.09,0.36,VISOR);
    box(x,y+0.06,z,0.257,0.142,0.36,SHELL,0.047);
    box(x,y+0.165,z,0.237,0.054,0.26,CORAL);
  }
  function arm(side) {
    const z = -side*stride*0.24;
    const x = side*0.37;
    const y = 0.4+lift+Math.abs(stride)*0.07;
    box(x,y,z,0.18,0.23,0.21,SUIT);
    box(x,y+0.12,z*0.5,0.196,0.2,0.24,SHELL);
    box(x,y+0.072,z,0.188,0.063,0.223,CORAL);
  }
  arm(sides[0]);
  box(0,0.34+lift,0,0.47,0.18,0.36,SUIT);
  box(0,0.43+lift,0,0.56,0.36,0.43,SHELL,0.055);
  if (c < 0) {
    box(0,0.42+lift,-0.25,0.4,0.35,0.21,SUIT);
    box(0,0.56+lift,-0.356,0.21,0.06,0.02,GLOW);
  } else {
    box(0,0.53+lift,0.219,0.23,0.15,0.02,VISOR);
    box(0,0.59+lift,0.24,0.124,0.037,0.02,GLOW);
  }
  arm(sides[1]);
  box(0,0.737+lift,0,0.62,0.133,0.5,CORAL,0.064);

  function ear(side) {
    const x = side*0.418;
    box(x,0.973+lift,0,0.15,0.32,0.33,SUIT,0.05);
    box(x*1.13,1+lift,0,0.105,0.256,0.29,CORAL,0.036);
    box(x*1.24,1.06+lift,0,0.036,0.132,0.152,GLOW);
  }
  ear(sides[0]);
  box(0,0.827+lift,0,0.854,0.568,0.675,SHELL,0.122);
  if (c>0.04) {
    box(0,0.895+lift,0.3,0.756,0.4,0.183,VISOR,0.083);
    const blink = time % 4.3 > 4.16;
    g.shadowColor = "#15efff";
    g.shadowBlur = 12;
    for (const side of sides) {
      const x = side * 0.16;
      box(x,1.04+lift,0.397,0.081,blink ? 0.024 : 0.145,0.024,GLOW);
    }
    g.shadowBlur = 0;
  } else {
    for (let i=-1;i<=1;i++) box(i*0.086,0.99+lift,-0.341,0.035,0.14,0.014,SUIT);
  }
  ear(sides[1]);
  box(0,1.405+lift,-0.02,0.114,0.045,0.114,SUIT);
  box(0,1.45+lift,-0.02,0.034,0.144,0.034,SUIT);
  g.shadowBlur = 18;
  g.shadowColor = "#ff2575";
  box(0,1.57+lift,-0.02,0.115,0.105,0.115,CORAL);
  g.restore();
}
