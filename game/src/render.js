// render.js — draws everything in Apex Drift: warm daylight top-down world
// (grass, asphalt circuit, curbs, gantry, grandstands, trees, tyre stacks),
// cars, particles, HUD, minimap, title / countdown / pause / results screens.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { GAME, TRACK, CAR, COLOURS } from './config.js';
import { createRng } from './random.js';
import { gatePosition, tyreStacks, grandstands, nearestOnTrack } from './world.js';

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
    for (const p of grassPatches) {
      if (p.x + p.rx < x0 || p.x - p.rx > x1 || p.y + p.ry < y0 || p.y - p.ry > y1) continue;
      ctx.fillStyle = p.dark ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.045)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, TAU);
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
        ctx.fillRect(-9, -5, 18, 10);
        ctx.restore();
        n++;
      }
    }
  }

  function drawFinishLine() {
    const g = gatePosition(0);
    const sq = 11;
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle + Math.PI / 2);
    for (let row = -1; row <= 0; row++) {
      for (let col = -4; col <= 3; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#f5f5f5';
        ctx.fillRect(col * sq, row * sq, sq, sq);
      }
    }
    ctx.restore();
  }

  function drawGantry() {
    const g = gatePosition(0);
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle + Math.PI / 2);
    // Posts.
    ctx.fillStyle = COLOURS.gantry;
    ctx.fillRect(-58, -8, 10, 16);
    ctx.fillRect(48, -8, 10, 16);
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

  function drawGrandstands() {
    stands.forEach((st, si) => {
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.rotate(st.angle);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(-st.w / 2 + 6, -st.h / 2 + 10, st.w, st.h);
      ctx.fillStyle = '#5a5f6a';
      ctx.fillRect(-st.w / 2, -st.h / 2, st.w, st.h);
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
        ctx.arc(d.dx, d.dy, 2.6, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  function drawTrees() {
    for (const t of trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(t.x + 12, t.y + 15, t.r * 0.95, t.r * 0.7, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#6b4a2b';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = t.shade < 0.5 ? '#2f7a33' : '#3a9440';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.55, 0, TAU);
      ctx.fill();
    }
  }

  function drawCloudShadows(time) {
    ctx.fillStyle = 'rgba(20,40,20,0.10)';
    for (const c of clouds) {
      const cx = ((c.x + time * c.speed) % (GAME.worldWidth + 900)) - 450;
      ctx.beginPath();
      ctx.ellipse(cx, c.y, c.rx, c.ry, 0, 0, TAU);
      ctx.fill();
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
      ctx.strokeStyle = `rgba(15,15,15,${(0.5 * a).toFixed(3)})`;
      ctx.lineWidth = 4.5;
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
      ctx.fillStyle = `rgba(214,196,150,${(0.42 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, TAU);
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
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(9, 12, len * 0.55, wid * 0.62, car.angle, 0, TAU);
    ctx.fill();
    ctx.rotate(car.angle);
    // Body.
    ctx.fillStyle = car.color;
    roundRect(ctx, -len / 2, -wid / 2, len, wid, 7);
    ctx.fill();
    ctx.strokeStyle = car.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.35)';
    ctx.lineWidth = car.isPlayer ? 2 : 1;
    ctx.stroke();
    // Racing stripe down the middle.
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(-len / 2 + 4, -2.5, len - 8, 5);
    // Windshield (front) + rear window.
    ctx.fillStyle = '#18202e';
    ctx.fillRect(len / 2 - 13, -wid / 2 + 3, 7, wid - 6);
    ctx.fillRect(-len / 2 + 5, -wid / 2 + 3, 5, wid - 6);
    // Roof + racing number.
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    roundRect(ctx, -6, -wid / 2 + 4, 15, wid - 8, 3);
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
    ctx.fillStyle = '#fff8c0';
    ctx.fillRect(len / 2 - 2, -wid / 2 + 3, 3, 4);
    ctx.fillRect(len / 2 - 2, wid / 2 - 7, 3, 4);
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
    drawGantry();
    drawStacks();
    drawGrandstands();
    drawTrees();
    drawCloudShadows(time);
    drawParticles(particles);
    // Rivals first, player on top.
    for (const car of race.cars) if (!car.isPlayer) drawCar(car);
    drawCar(race.cars[0]);
    ctx.restore();
    // Screen-space sun glow.
    const glow = ctx.createRadialGradient(90, 60, 10, 90, 60, 380);
    glow.addColorStop(0, 'rgba(255,242,190,0.20)');
    glow.addColorStop(1, 'rgba(255,242,190,0)');
    ctx.fillStyle = glow;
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
