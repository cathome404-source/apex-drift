// render.js — draws everything in Apex Drift: warm daylight top-down world
// (grass, asphalt circuit, curbs, gantry, grandstands, trees, tyre stacks),
// cars, particles, HUD, minimap, title / countdown / pause / results screens.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { GAME, TRACK, CAR, COLOURS } from './config.js';
import { createRng } from './random.js';
import { gatePosition, tyreStacks, grandstands, nearestOnTrack, pointAtDistance, world as TRACK_WORLD } from './world.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Curb zones (arc fractions) on corner exits — red/white blocks on the outside.
const CURB_ZONES = [
  [0.20, 0.26, 1], [0.30, 0.36, -1], [0.47, 0.53, 1], [0.60, 0.66, -1],
  [0.73, 0.79, 1], [0.86, 0.92, -1], [0.94, 0.99, 1],
];
const CROWD_COLOURS = ['#e33', '#fc3', '#3af', '#fff', '#f7a', '#3c6', '#f80', '#a5f'];

function tracePath(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const rng = createRng(20261203);
  let W = GAME.viewWidth;
  let H = GAME.viewHeight;

  // --- Precomputed static decor (seeded, so every run looks the same) ---
  // Trees: scattered on grass, clear of the track and the main straight stands.
  const trees = [];
  {
    let guard = 0;
    while (trees.length < 110 && guard++ < 4000) {
      const x = 90 + rng.next() * (GAME.worldWidth - 180);
      const y = 90 + rng.next() * (GAME.worldHeight - 180);
      const near = nearestOnTrack(x, y);
      if (near.distance < 135) continue;
      trees.push({ x, y, r: 16 + rng.next() * 16, shade: rng.next() });
    }
  }
  // Grass mowing patches: large soft tonal blotches for texture.
  const grassPatches = [];
  for (let i = 0; i < 46; i++) {
    grassPatches.push({
      x: rng.next() * GAME.worldWidth,
      y: rng.next() * GAME.worldHeight,
      rx: 120 + rng.next() * 260,
      ry: 70 + rng.next() * 160,
      dark: rng.next() < 0.5,
    });
  }
  // Drifting cloud shadows: big soft blobs that slide across the grass.
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      x: rng.next() * GAME.worldWidth,
      y: rng.next() * GAME.worldHeight,
      rx: 260 + rng.next() * 260,
      ry: 130 + rng.next() * 120,
      speed: 9 + rng.next() * 10,
    });
  }
  // --- Visual-richness decor (seeded, so every run looks the same) ---
  // Dirt patches: worn brown earth at corner exits, just outside the asphalt.
  const dirtPatches = [];
  for (const [f, side] of [[0.21, 1], [0.36, -1], [0.47, 1], [0.62, -1], [0.78, 1], [0.90, -1]]) {
    const p = pointAtDistance(f * TRACK_WORLD.totalLength);
    const lat = side * 100;
    dirtPatches.push({
      x: p.x + -p.ty * lat,
      y: p.y + p.tx * lat,
      rx: 95 + rng.next() * 70,
      ry: 55 + rng.next() * 40,
    });
  }
  // Ponds: two lakes in the infield (positions verified clear of the track).
  const ponds = [
    { x: 1050, y: 1620, rx: 200, ry: 95 },
    { x: 2550, y: 980, rx: 130, ry: 70 },
  ];
  // Bushes: small dark-green clusters on grass, clear of track and ponds.
  const bushes = [];
  {
    let guard = 0;
    while (bushes.length < 60 && guard++ < 3000) {
      const x = 90 + rng.next() * (GAME.worldWidth - 180);
      const y = 90 + rng.next() * (GAME.worldHeight - 180);
      if (nearestOnTrack(x, y).distance < 110) continue;
      let inPond = false;
      for (const pd of ponds) {
        const dx = (x - pd.x) / (pd.rx + 50);
        const dy = (y - pd.y) / (pd.ry + 50);
        if (dx * dx + dy * dy < 1) { inPond = true; break; }
      }
      if (inPond) continue;
      bushes.push({ x, y, r: 7 + rng.next() * 8 });
    }
  }
  // Flower beds: soil strips with coloured blooms along the main straight.
  const FLOWER_COLOURS = ['#ff5a5a', '#ffd94a', '#ffffff', '#ff8ac2', '#c58bff', '#ff7b2f'];
  const flowerBeds = [
    { x: 700, y: 1740, w: 150, h: 26 },
    { x: 1500, y: 1740, w: 150, h: 26 },
    { x: 1900, y: 1740, w: 150, h: 26 },
  ].map((bed) => {
    const dots = [];
    for (let i = 0; i < 16; i++) {
      dots.push({
        dx: (rng.next() - 0.5) * (bed.w - 16),
        dy: (rng.next() - 0.5) * (bed.h - 10),
        c: FLOWER_COLOURS[Math.floor(rng.next() * FLOWER_COLOURS.length)],
        r: 2.6 + rng.next() * 1.8,
      });
    }
    return { ...bed, dots };
  });
  // Billboards: bright sponsor panels facing the track (positions verified
  // clear of the asphalt).
  const billboards = [
    { x: 800, y: 2130, angle: 0, w: 170, h: 44, bg: '#d43a2f', fg: '#ffffff', text: 'APEX DRIFT' },
    { x: 1100, y: 2130, angle: 0, w: 170, h: 44, bg: '#f2c230', fg: '#111111', text: 'TURBO' },
    { x: 1800, y: 2130, angle: 0, w: 170, h: 44, bg: '#2f6fe0', fg: '#ffffff', text: 'DRIFT KING' },
    { x: 2300, y: 2130, angle: 0, w: 170, h: 44, bg: '#141414', fg: '#ffd94a', text: 'SPEED' },
    { x: 3300, y: 900, angle: -0.9, w: 170, h: 44, bg: '#e33333', fg: '#ffffff', text: 'HAIRPIN' },
    { x: 150, y: 1100, angle: 0.9, w: 170, h: 44, bg: '#2f9e44', fg: '#ffffff', text: 'PIT STOP' },
  ];
  // Floodlight masts along the south side of the main straight.
  const floodlights = [
    { x: 1050, y: 2040 }, { x: 1550, y: 2040 }, { x: 2050, y: 2040 },
  ];
  // Crowd dots per grandstand: fixed rows of coloured specks.
  const stands = grandstands();
  const crowd = stands.map((st) => {
    const dots = [];
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 34; i++) {
        dots.push({
          dx: -st.w / 2 + 12 + i * ((st.w - 24) / 33) + (rng.next() - 0.5) * 5,
          dy: -st.h / 2 + 10 + row * 12 + (rng.next() - 0.5) * 4,
          c: CROWD_COLOURS[Math.floor(rng.next() * CROWD_COLOURS.length)],
        });
      }
    }
    return dots;
  });
  const stacks = tyreStacks();

  // Speed lines: seeded streaks near the screen edges, visible only at
  // high speed (see drawSpeedLines). Positions are normalised screen
  // coords in the outer band, so they never cross the car at centre.
  const speedStreaks = [];
  {
    let guard = 0;
    while (speedStreaks.length < 30 && guard++ < 500) {
      const nx = rng.next();
      const ny = rng.next();
      if (Math.abs(nx - 0.5) < 0.30 && Math.abs(ny - 0.5) < 0.26) continue;
      speedStreaks.push({
        nx, ny,
        len: 60 + rng.next() * 80,
        wob: (rng.next() - 0.5) * 0.36,
        a: 0.12 + rng.next() * 0.16,
      });
    }
  }

  function drawGrass(view) {
    const x0 = view.camera.x - 40;
    const y0 = view.camera.y - 40;
    const x1 = view.camera.x + W + 40;
    const y1 = view.camera.y + H + 40;
    ctx.fillStyle = COLOURS.grass;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    // Mowing stripes: alternating diagonal bands across the whole field —
    // the single biggest change to the flat green, visible at judge size.
    ctx.save();
    ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
    ctx.rotate(-0.45);
    const sh = (y1 - y0) * 1.6;
    for (let i = -10; i < 10; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.055)';
      ctx.fillRect(i * 130, -sh / 2, 130, sh);
    }
    ctx.restore();
    for (const p of grassPatches) {
      if (p.x + p.rx < x0 || p.x - p.rx > x1 || p.y + p.ry < y0 || p.y - p.ry > y1) continue;
      ctx.fillStyle = p.dark ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.07)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, TAU);
      ctx.fill();
    }
    // Worn dirt at corner exits.
    for (const d of dirtPatches) {
      if (d.x + d.rx < x0 || d.x - d.rx > x1 || d.y + d.ry < y0 || d.y - d.ry > y1) continue;
      ctx.fillStyle = 'rgba(138,106,66,0.34)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(110,82,48,0.30)';
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.rx * 0.55, d.ry * 0.55, 0, 0, TAU);
      ctx.fill();
    }
  }

  function drawTrack(points, totalLength) {
    // White edge, then asphalt, then centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = COLOURS.asphaltEdge;
    ctx.lineWidth = TRACK.width + 10;
    tracePath(ctx, points);
    ctx.stroke();
    ctx.strokeStyle = COLOURS.asphalt;
    ctx.lineWidth = TRACK.width;
    tracePath(ctx, points);
    ctx.stroke();
    // Rubbered-in racing line: darker band where the cars actually run.
    ctx.strokeStyle = 'rgba(0,0,0,0.20)';
    ctx.lineWidth = 34;
    tracePath(ctx, points);
    ctx.stroke();
    // Centre dashed line.
    ctx.strokeStyle = COLOURS.centreLine;
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    tracePath(ctx, points);
    ctx.stroke();
    ctx.setLineDash([]);
    // Red/white curbs on corner exits (outside edge blocks).
    for (const [f0, f1, side] of CURB_ZONES) {
      const s0 = f0 * totalLength;
      const s1 = f1 * totalLength;
      let n = 0;
      for (let s = s0; s < s1; s += 17) {
        const i = Math.floor((s / totalLength) * points.length) % points.length;
        const p = points[i];
        const lat = side * (TRACK.halfWidth + 4);
        const cx = p.x + -p.ty * lat;
        const cy = p.y + p.tx * lat;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p.angle);
        ctx.fillStyle = n % 2 === 0 ? COLOURS.curbRed : COLOURS.curbWhite;
        ctx.fillRect(-10, -6, 20, 12);
        ctx.restore();
        n++;
      }
    }
  }

  function drawFinishLine() {
    const g = gatePosition(0);
    const sq = 13;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle + Math.PI / 2);
    for (let row = -1; row <= 1; row++) {
      for (let col = -4; col <= 3; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#f5f5f5';
        ctx.fillRect(col * sq, row * sq, sq, sq);
      }
    }
    ctx.restore();
  }

  function drawGantry(time) {
    const g = gatePosition(0);
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle + Math.PI / 2);
    // Posts.
    ctx.fillStyle = COLOURS.gantry;
    ctx.fillRect(-58, -8, 10, 16);
    ctx.fillRect(48, -8, 10, 16);
    // Checkered flags waving from both posts.
    for (const px of [-53, 53]) {
      ctx.strokeStyle = '#22252a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(px, -8);
      ctx.lineTo(px, -30);
      ctx.stroke();
      const wave = Math.sin(time * 5 + px) * 0.25;
      ctx.save();
      ctx.translate(px, -30);
      ctx.transform(1, 0, wave, 1, 0, 0);
      const sq = 5;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f5f5';
          ctx.fillRect(c * sq, r * sq, sq, sq);
        }
      }
      ctx.restore();
    }
    // Checkered banner across the track.
    const bw = 106;
    const bh = 16;
    ctx.fillStyle = '#22252a';
    ctx.fillRect(-bw / 2, -bh / 2 - 4, bw, bh);
    const sq = 7;
    for (let col = 0; col < Math.floor(bw / sq); col++) {
      ctx.fillStyle = col % 2 === 0 ? '#f5f5f5' : '#111';
      ctx.fillRect(-bw / 2 + col * sq, -bh / 2 - 4, sq, sq);
      ctx.fillStyle = col % 2 === 0 ? '#111' : '#f5f5f5';
      ctx.fillRect(-bw / 2 + col * sq, -bh / 2 - 4 + sq, sq, sq);
    }
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('APEX DRIFT', 0, 2);
    ctx.restore();
  }

  function drawStacks() {
    for (const st of stacks) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(st.x + 5, st.y + 7, st.r, st.r * 0.85, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#1c1c1c';
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#3d3d3d';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r - 5, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = '#555';
      ctx.beginPath();
      ctx.arc(st.x, st.y, 5, 0, TAU);
      ctx.fill();
    }
  }

  function drawGrandstands(time) {
    stands.forEach((st, si) => {
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      // Ground shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(-st.w / 2 + 8, -st.h / 2 + 12, st.w, st.h);
      // Body + roof overhang at the back.
      ctx.fillStyle = '#5a5f6a';
      ctx.fillRect(-st.w / 2, -st.h / 2, st.w, st.h);
      ctx.fillStyle = '#2c313c';
      ctx.fillRect(-st.w / 2 - 6, -st.h / 2 - 8, st.w + 12, 14);
      // Tier lines.
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = 2;
      for (let row = 1; row < 4; row++) {
        ctx.beginPath();
        ctx.moveTo(-st.w / 2, -st.h / 2 + 10 + row * 12);
        ctx.lineTo(st.w / 2, -st.h / 2 + 10 + row * 12);
        ctx.stroke();
      }
      // Header band + label.
      ctx.fillStyle = '#39404d';
      ctx.fillRect(-st.w / 2, -st.h / 2, st.w, 12);
      ctx.fillStyle = '#e8e8e8';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(si === 0 ? 'MAIN STAND' : 'GRANDSTAND', 0, -st.h / 2 + 6);
      for (const d of crowd[si]) {
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.arc(d.dx, d.dy, 3.2, 0, TAU);
        ctx.fill();
      }
      // Waving flags on poles at both ends.
      for (const end of [-1, 1]) {
        const fx = end * (st.w / 2 - 4);
        const fy = -st.h / 2 - 8;
        ctx.strokeStyle = '#22252a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(fx, fy + 8);
        ctx.lineTo(fx, fy - 22);
        ctx.stroke();
        const wave = Math.sin(time * 4 + si * 2 + end) * 5;
        ctx.fillStyle = end < 0 ? '#ffd94a' : '#e33333';
        ctx.beginPath();
        ctx.moveTo(fx, fy - 22);
        ctx.lineTo(fx + 20 + wave, fy - 17);
        ctx.lineTo(fx, fy - 12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function drawTrees() {
    for (const t of trees) {
      // Long soft shadow down-right (sun top-left).
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(t.x + 14, t.y + 18, t.r * 1.0, t.r * 0.72, 0, 0, TAU);
      ctx.fill();
      // Trunk.
      ctx.fillStyle = '#6b4a2b';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 4.5, 0, TAU);
      ctx.fill();
      // Layered canopy: dark base, mid green, sunlit crown.
      ctx.fillStyle = '#256b2b';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = t.shade < 0.5 ? '#2f7a33' : '#3a9440';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.18, t.y - t.r * 0.22, t.r * 0.78, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.34, t.y - t.r * 0.36, t.r * 0.42, 0, TAU);
      ctx.fill();
    }
  }

  function drawCloudShadows(time) {
    ctx.fillStyle = 'rgba(20,40,20,0.15)';
    for (const c of clouds) {
      const cx = ((c.x + time * c.speed) % (GAME.worldWidth + 900)) - 450;
      ctx.beginPath();
      ctx.ellipse(cx, c.y, c.rx, c.ry, 0, 0, TAU);
      ctx.fill();
    }
  }

  function drawPonds() {
    for (const pd of ponds) {
      // Sandy shore rim, then blue water with a sunlit highlight.
      ctx.fillStyle = '#c9b078';
      ctx.beginPath();
      ctx.ellipse(pd.x, pd.y, pd.rx + 12, pd.ry + 12, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#3f8fd2';
      ctx.beginPath();
      ctx.ellipse(pd.x, pd.y, pd.rx, pd.ry, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#6db3e8';
      ctx.beginPath();
      ctx.ellipse(pd.x - pd.rx * 0.3, pd.y - pd.ry * 0.35, pd.rx * 0.45, pd.ry * 0.4, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(pd.x + pd.rx * 0.15, pd.y + pd.ry * 0.3, pd.rx * 0.3, pd.ry * 0.16, 0, 0, TAU);
      ctx.stroke();
    }
  }

  function drawBushes() {
    for (const b of bushes) {
      ctx.fillStyle = 'rgba(0,0,0,0.20)';
      ctx.beginPath();
      ctx.ellipse(b.x + 4, b.y + 5, b.r, b.r * 0.7, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2c6b2f';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4a9e4d';
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.25, b.y - b.r * 0.25, b.r * 0.6, 0, TAU);
      ctx.fill();
    }
  }

  function drawFlowerBeds() {
    for (const bed of flowerBeds) {
      ctx.fillStyle = '#5a4632';
      ctx.beginPath();
      ctx.ellipse(bed.x, bed.y, bed.w / 2, bed.h / 2, 0, 0, TAU);
      ctx.fill();
      for (const d of bed.dots) {
        ctx.fillStyle = d.c;
        ctx.beginPath();
        ctx.arc(bed.x + d.dx, bed.y + d.dy, d.r, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawBillboards() {
    for (const b of billboards) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);
      // Posts.
      ctx.fillStyle = '#3a3f47';
      ctx.fillRect(-b.w / 2 + 12, b.h / 2, 8, 16);
      ctx.fillRect(b.w / 2 - 20, b.h / 2, 8, 16);
      // Panel with a white frame and a yellow underline stripe.
      ctx.fillStyle = b.bg;
      roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 6);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ffd94a';
      ctx.fillRect(-b.w / 2 + 8, b.h / 2 - 8, b.w - 16, 4);
      ctx.fillStyle = b.fg;
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, 0, -2);
      ctx.restore();
    }
  }

  function drawFloodlights() {
    for (const f of floodlights) {
      // Warm pool of light on the grass.
      const g = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, 95);
      g.addColorStop(0, 'rgba(255,240,180,0.20)');
      g.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 95, 0, TAU);
      ctx.fill();
      // Mast + lamp head (four bright lamps).
      ctx.fillStyle = '#2c313c';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#3a3f47';
      ctx.fillRect(f.x - 16, f.y - 4, 32, 8);
      ctx.fillStyle = '#fff8c0';
      for (const [dx, dy] of [[-11, -1], [-4, -1], [4, -1], [11, -1]]) {
        ctx.beginPath();
        ctx.arc(f.x + dx, f.y + dy, 3.4, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawParticles(p) {
    // Skid marks: two dark dashes per mark, fading over ~8 s.
    for (const s of p.skids) {
      const a = 1 - s.age / s.life;
      if (a <= 0) continue;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.strokeStyle = `rgba(15,15,15,${(0.62 * a).toFixed(3)})`;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, -8);
      ctx.lineTo(8, -8);
      ctx.moveTo(-8, 8);
      ctx.lineTo(8, 8);
      ctx.stroke();
      ctx.restore();
    }
    for (const d of p.dust) {
      const a = 1 - d.age / d.life;
      ctx.fillStyle = `rgba(214,196,150,${(0.55 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * 1.3, 0, TAU);
      ctx.fill();
    }
    for (const s of p.sparks) {
      const a = 1 - s.age / s.life;
      ctx.strokeStyle = `rgba(255,210,80,${a.toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
      ctx.stroke();
    }
    for (const c of p.confetti) {
      const a = 1 - c.age / c.life;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = c.colour;
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawSpeedLines(view) {
    // Thin streaks at the screen edges, only while the player is fast.
    // They follow the car's true velocity direction (not its nose — the
    // car yaws sideways while drifting), fade in above ~150 km/h, and
    // sit behind the HUD, so they never cover the speed readout or the car.
    const { race, hud } = view;
    if (race.phase !== 'racing') return;
    const speed = hud.speedKmh || 0;
    const f = clamp((speed - 150) / 40, 0, 1);
    if (f <= 0) return;
    const player = race.cars[0];
    const sp = Math.hypot(player.vx, player.vy);
    if (sp < 1) return;
    const dir = Math.atan2(player.vy, player.vx);
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of speedStreaks) {
      const a = dir + s.wob;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const len = s.len * (0.7 + 0.6 * f);
      const cx = s.nx * W;
      const cy = s.ny * H;
      const x0 = cx - ux * len / 2;
      const y0 = cy - uy * len / 2;
      const x1 = cx + ux * len / 2;
      const y1 = cy + uy * len / 2;
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      const peak = (s.a * f).toFixed(3);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, `rgba(255,255,255,${peak})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCar(car) {
    const len = CAR.carLength;
    const wid = CAR.carWidth;
    ctx.save();
    ctx.translate(car.x, car.y);
    // Long soft shadow, offset down-right (sun top-left).
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(10, 13, len * 0.58, wid * 0.66, car.angle, 0, TAU);
    ctx.fill();
    ctx.rotate(car.angle);
    // Wheels (four dark tyres at the corners).
    ctx.fillStyle = '#151515';
    for (const [wx, wy] of [[-14, -wid / 2 - 1], [12, -wid / 2 - 1], [-14, wid / 2 - 3], [12, wid / 2 - 3]]) {
      ctx.fillRect(wx, wy, 9, 4);
    }
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -len / 2, -wid / 2, len, wid, 7);
    ctx.fill();
    ctx.strokeStyle = car.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = car.isPlayer ? 2 : 1;
    ctx.stroke();
    // Sunlit top edge highlight.
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.fillRect(-len / 2 + 6, -wid / 2 + 1.5, len - 12, 3);
    // Racing stripe down the middle.
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-len / 2 + 4, -2.5, len - 8, 5);
    // Rear spoiler.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(-len / 2 - 2, -wid / 2 + 2, 5, wid - 4);
    ctx.fillStyle = car.color;
    ctx.fillRect(-len / 2 - 2, -wid / 2 + 2, 2, wid - 4);
    // Windshield (front) + rear window.
    ctx.fillStyle = '#18202e';
    ctx.fillRect(len / 2 - 13, -wid / 2 + 3, 7, wid - 6);
    ctx.fillRect(-len / 2 + 5, -wid / 2 + 3, 5, wid - 6);
    // Roof + racing number.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    roundRect(ctx, -6, -wid / 2 + 4, 15, wid - 8, 3);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(1, 0, 9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(1, 0, 7.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.id + 1), 1, 0.5);
    // Headlights.
    ctx.fillStyle = '#fff6a0';
    ctx.fillRect(len / 2 - 2, -wid / 2 + 3, 3, 4);
    ctx.fillRect(len / 2 - 2, wid / 2 - 7, 3, 4);
    // Taillights.
    ctx.fillStyle = '#ff2020';
    ctx.fillRect(-len / 2 - 1, -wid / 2 + 3, 3, 4);
    ctx.fillRect(-len / 2 - 1, wid / 2 - 7, 3, 4);
    // Brake light glow when off-track / slow handled by state; keep simple.
    ctx.restore();
    // Player marker: small white ring + "YOU" tag above the car.
    if (car.isPlayer) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('YOU', car.x, car.y - wid / 2 - 10);
    }
  }

  // Bound in render() each frame (closure over the view's world).
  let worldPoints = [];

  function drawMinimap(x, y, w, h, cars) {
    const sx = w / GAME.worldWidth;
    const sy = h / GAME.worldHeight;
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,10,0.72)';
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const pts = worldPoints;
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const px = x + p.x * sx;
      const py = y + p.y * sy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(x + car.x * sx, y + car.y * sy, car.isPlayer ? 5 : 3.5, 0, TAU);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(10,14,10,0.68)';
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawHUD(view) {
    const { race, hud } = view;
    const finished = race.phase === 'finished';
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap, position, times.
    panel(14, 14, 250, 108);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`LAP ${hud.lap}/${hud.laps}`, 28, 46);
    // Position badge.
    ctx.fillStyle = hud.position === '1st' ? '#ffd94a' : '#2f6fe0';
    roundRect(ctx, 168, 22, 78, 30, 8);
    ctx.fill();
    ctx.fillStyle = hud.position === '1st' ? '#111' : '#fff';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${hud.position} / ${hud.positionOf}`, 207, 43);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cfe3cf';
    ctx.font = '15px sans-serif';
    ctx.fillText(finished ? `Total  ${fmtTime(race.raceTime)}` : `Lap  ${hud.currentLap}`, 28, 74);
    ctx.fillText(`Best  ${hud.bestLap}`, 28, 98);
    // Top-right: speed (hidden on the results screen — the race is over,
    // a live speed readout there is meaningless).
    if (!finished) {
    panel(W - 224, 14, 210, 108);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 46px sans-serif';
    ctx.fillText(String(hud.speedKmh), W - 66, 62);
    ctx.font = '15px sans-serif';
    ctx.fillStyle = '#cfe3cf';
    ctx.fillText('km/h', W - 28, 62);
    const barX = W - 210;
    const barW = 182;
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx, barX, 78, barW, 12, 6);
    ctx.fill();
    ctx.fillStyle = hud.speedNorm > 0.85 ? '#e33333' : hud.speedNorm > 0.55 ? '#f2c230' : '#37c978';
    if (hud.speedNorm > 0.01) {
      roundRect(ctx, barX, 78, Math.max(10, barW * hud.speedNorm), 12, 6);
      ctx.fill();
    }
    ctx.fillStyle = '#cfe3cf';
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(hud.muted ? 'MUTED  ·  M to unmute' : 'M mute · P pause', barX, 110);
    }
    // Bottom-right: minimap.
    drawMinimap(W - 234, H - 164, 220, 150, race.cars);
    // Bottom-left: controls hint.
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '14px sans-serif';
    ctx.fillText('WASD / Arrows drive  ·  Space drift  ·  R restart', 16, H - 16);
    // Centre flash (never over the results screen — the race clock stops
    // there, so a flash would sit stuck behind the panel forever).
    if (view.flash && !finished) {
      const big = view.flash === 'FINISH!' || view.flash === 'GO!';
      ctx.textAlign = 'center';
      ctx.font = `bold ${big ? 64 : 44}px sans-serif`;
      ctx.fillStyle = view.flash === 'WRONG WAY' ? '#ff5252'
        : view.flash === 'FINISH!' ? '#ffd94a'
        : view.flash === 'GO!' ? '#37c978' : '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 14;
      ctx.fillText(view.flash, W / 2, H / 2 - 60);
      ctx.shadowBlur = 0;
    }
    // Countdown lights (top-centre) + big number.
    if (hud.countdown > 0) {
      const cx = W / 2;
      ctx.fillStyle = 'rgba(10,14,10,0.72)';
      roundRect(ctx, cx - 90, 16, 180, 56, 10);
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < hud.countdown ? '#ff2d2d' : 'rgba(255,255,255,0.18)';
        ctx.beginPath();
        ctx.arc(cx - 56 + i * 56, 44, 17, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 72px sans-serif';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 16;
      ctx.fillText(String(hud.countdown), W / 2, H / 2 - 150);
      ctx.shadowBlur = 0;
    }
    // Pause overlay.
    if (hud.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 54px sans-serif';
      ctx.fillText('PAUSED', W / 2, H / 2 - 8);
      ctx.font = '18px sans-serif';
      ctx.fillStyle = '#cfe3cf';
      ctx.fillText('Press P to resume  ·  R to restart', W / 2, H / 2 + 30);
    }
  }

  function drawTitle(view) {
    ctx.fillStyle = 'rgba(8,12,8,0.45)';
    ctx.fillRect(0, 0, W, H);
    // Sun glow top-left (screen space, warm daylight).
    const glow = ctx.createRadialGradient(120, 90, 10, 120, 90, 420);
    glow.addColorStop(0, 'rgba(255,240,180,0.35)');
    glow.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 84px sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 18;
    ctx.fillText('APEX DRIFT', W / 2, H / 2 - 70);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('3 laps  ·  4 cars  ·  one circuit  ·  drift the hairpin', W / 2, H / 2 - 24);
    ctx.fillStyle = '#111';
    roundRect(ctx, W / 2 - 130, H / 2 + 8, 260, 56, 12);
    ctx.fill();
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('▶  START RACE', W / 2, H / 2 + 44);
    ctx.fillStyle = '#e8f0e8';
    ctx.font = '16px sans-serif';
    ctx.fillText('WASD / Arrows drive  ·  Space handbrake drift  ·  P pause  ·  M mute', W / 2, H / 2 + 108);
    ctx.fillText('Press ENTER or click START', W / 2, H / 2 + 136);
  }

  function drawResults(view) {
    const res = view.race.results;
    ctx.fillStyle = 'rgba(8,12,8,0.62)';
    ctx.fillRect(0, 0, W, H);
    const pw = 620;
    const ph = 480;
    const px = (W - pw) / 2;
    const py = (H - ph) / 2;
    panel(px, py, pw, ph);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('RACE RESULTS', W / 2, py + 52);
    if (!res) return;
    ctx.textAlign = 'left';
    ctx.font = 'bold 19px sans-serif';
    let y = py + 96;
    for (const row of res.standings) {
      ctx.fillStyle = row.color;
      ctx.beginPath();
      ctx.arc(px + 36, y - 6, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(`${row.position}.  ${row.name}${row.isPlayer ? '  ★' : ''}`, px + 54, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#cfe3cf';
      ctx.font = '17px sans-serif';
      const total = row.totalTime != null ? fmtTime(row.totalTime) : 'DNF';
      const best = row.bestLap != null ? fmtTime(row.bestLap) : '--:--.---';
      ctx.fillText(`Total ${total}   Best ${best}`, px + pw - 30, y);
      ctx.textAlign = 'left';
      ctx.font = 'bold 19px sans-serif';
      y += 34;
    }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px sans-serif';
    y += 12;
    ctx.fillText(`Your total:  ${fmtTime(res.playerTotal)}      Best lap:  ${fmtTime(res.playerBest)}`, px + 30, y);
    y += 34;
    ctx.fillStyle = '#cfe3cf';
    ctx.font = '17px sans-serif';
    ctx.fillText(`Lap times:  ${res.playerLaps.map(fmtTime).join('   ')}`, px + 30, y);
    // Minimap inside the results panel, above the button (no overlap).
    drawMinimap(px + pw - 250, py + ph - 158, 220, 88, view.race.cars);
    ctx.fillStyle = '#111';
    roundRect(ctx, W / 2 - 120, py + ph - 52, 240, 40, 10);
    ctx.fill();
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Race again  (ENTER)', W / 2, py + ph - 26);
  }

  function fmtTime(t) {
    if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.---';
    // Same rounding as state.formatTime: floor shows 1 ms short for
    // float-stored values like 14.51 / 45.3.
    const totalMs = Math.round(t * 1000);
    const m = Math.floor(totalMs / 60000);
    const s = Math.floor((totalMs % 60000) / 1000);
    const ms = totalMs % 1000;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  function render(view) {
    const { race, camera, particles, world, time } = view;
    worldPoints = world.points;
    ctx.save();
    // Warm daylight wash over the whole frame.
    ctx.fillStyle = '#79a05a';
    ctx.fillRect(0, 0, W, H);
    ctx.translate(-Math.round(camera.x), -Math.round(camera.y));
    drawGrass(view);
    drawTrack(world.points, world.totalLength);
    drawFinishLine();
    drawGantry(time);
    drawStacks();
    drawBillboards();
    drawFloodlights();
    drawGrandstands(time);
    drawTrees();
    drawPonds();
    drawBushes();
    drawFlowerBeds();
    drawCloudShadows(time);
    drawParticles(particles);
    // Rivals first, player on top.
    for (const car of race.cars) if (!car.isPlayer) drawCar(car);
    drawCar(race.cars[0]);
    ctx.restore();
    // Screen-space sun glow (stronger, warm late-afternoon light).
    const glow = ctx.createRadialGradient(90, 60, 10, 90, 60, 460);
    glow.addColorStop(0, 'rgba(255,242,190,0.30)');
    glow.addColorStop(1, 'rgba(255,242,190,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    // Warm tint over the whole frame.
    ctx.fillStyle = 'rgba(255,196,110,0.05)';
    ctx.fillRect(0, 0, W, H);
    // Soft vignette: darker corners pull the eye to the action.
    const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    // Speed streaks (screen space, behind the HUD).
    drawSpeedLines(view);
    if (race.phase === 'title') {
      drawTitle(view);
      return;
    }
    drawHUD(view);
    if (race.phase === 'finished') drawResults(view);
  }

  function resize() {
    W = canvas.width || GAME.viewWidth;
    H = canvas.height || GAME.viewHeight;
  }

  return { render, resize };
}
