// world.js — track geometry: closed-loop sampling, gates, off-track test,
// racing line for AI, tyre-stack and grandstand placement.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { TRACK_POINTS, TRACK, CAR } from './config.js';

const TAU = Math.PI * 2;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function buildLoop() {
  const n = TRACK_POINTS.length;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    for (let k = 0; k < TRACK.samplesPerSegment; k++) {
      raw.push(catmullRom(p0, p1, p2, p3, k / TRACK.samplesPerSegment));
    }
  }
  // Cumulative arc length + per-sample tangent.
  const points = [];
  let total = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    points.push({ x: a.x, y: a.y, s: total, seg });
    total += seg;
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    a.tx = dx / len;
    a.ty = dy / len;
    a.angle = Math.atan2(dy, dx);
  }
  return { points, totalLength: total };
}

const LOOP = buildLoop();

export const world = {
  points: LOOP.points,
  totalLength: LOOP.totalLength,
  controlPoints: TRACK_POINTS,
  width: TRACK.width,
  halfWidth: TRACK.halfWidth,
};

function wrapS(s) {
  const L = LOOP.totalLength;
  let v = s % L;
  if (v < 0) v += L;
  return v;
}

// Binary search for the sample whose arc position brackets distance d.
function sampleAt(d) {
  const s = wrapS(d);
  const pts = LOOP.points;
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= s) lo = mid;
    else hi = mid - 1;
  }
  const a = pts[lo];
  const b = pts[(lo + 1) % pts.length];
  const segLen = a.seg || 1;
  const t = Math.min(1, Math.max(0, (s - a.s) / segLen));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    tx: a.tx,
    ty: a.ty,
    angle: a.angle,
    s,
  };
}

export function pointAtDistance(d) {
  return sampleAt(d);
}

export function tangentAtDistance(d) {
  const p = sampleAt(d);
  return { tx: p.tx, ty: p.ty, angle: p.angle };
}

// Curvature (rad per px) estimated from tangent change over a window.
export function curvatureAt(d) {
  const a = sampleAt(d - 40);
  const b = sampleAt(d + 40);
  let diff = b.angle - a.angle;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  return diff / 80;
}

// Nearest point on the centreline to (x, y). Returns arc distance, signed
// lateral offset (+ = left of travel direction), and on-track flag.
export function nearestOnTrack(x, y) {
  const pts = LOOP.points;
  let best = null;
  let bestD2 = Infinity;
  // Coarse pass over every 4th sample, then refine around the winner.
  for (let i = 0; i < pts.length; i += 4) {
    const dx = x - pts[i].x;
    const dy = y - pts[i].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  for (let k = -4; k <= 4; k++) {
    const i = (best + k + pts.length) % pts.length;
    const dx = x - pts[i].x;
    const dy = y - pts[i].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const p = pts[best];
  const dx = x - p.x;
  const dy = y - p.y;
  // Left normal of the tangent is (-ty, tx); lateral + means left.
  const lateral = dx * -p.ty + dy * p.tx;
  const along = dx * p.tx + dy * p.ty;
  return {
    s: wrapS(p.s + along),
    lateral,
    distance: Math.sqrt(bestD2),
    onTrack: Math.abs(lateral) <= TRACK.halfWidth,
    angle: p.angle,
  };
}

export function isOffTrack(x, y) {
  return !nearestOnTrack(x, y).onTrack;
}

// The 4 gates: finish (fraction 0) + 3 checkpoints, in driving order.
export function gateDistances() {
  return TRACK.gateFractions.map((f) => f * LOOP.totalLength);
}

export function gatePosition(index) {
  const d = TRACK.gateFractions[index % TRACK.gateFractions.length] * LOOP.totalLength;
  const p = sampleAt(d);
  return { x: p.x, y: p.y, angle: p.angle, s: d };
}

// Racing line: centreline eased toward the inside of corners. Returns a
// point slightly inside the corner (up to 22 px) at distance d.
export function racingLinePoint(d) {
  const p = sampleAt(d);
  const ahead = sampleAt(d + 90);
  const curv = curvatureAt(d + 60);
  // Inside of a left turn (curv > 0) is the left normal (-ty, tx).
  const inside = curv >= 0 ? 1 : -1;
  const shift = Math.min(22, Math.abs(curv) * 26000) * inside;
  return {
    x: p.x + -p.ty * shift,
    y: p.y + p.tx * shift,
    angle: p.angle,
    aheadX: ahead.x,
    aheadY: ahead.y,
    curvature: curv,
  };
}

// Target speed (px/s) for an AI car at distance d, given its top speed.
export function aiTargetSpeed(d, topSpeed, caution) {
  const curv = Math.abs(curvatureAt(d + 110));
  if (curv < 0.00035) return topSpeed;
  // Tighter corner -> slower. Hairpin curvature ~0.0025 -> ~55% of top.
  const cornerSpeed = topSpeed * Math.max(0.42, 1 - curv * 260 * (2 - caution));
  return Math.min(topSpeed, cornerSpeed);
}

// Grid slots: 2x2 behind the finish line, player at the back-left.
export function gridSlots() {
  const start = sampleAt(0);
  const back = 70;
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const along = -back - row * 62;
    const lat = col === 0 ? -26 : 26;
    slots.push({
      x: start.x + start.tx * along + -start.ty * lat,
      y: start.y + start.ty * along + start.tx * lat,
      angle: start.angle,
      s: wrapS(along),
    });
  }
  return slots;
}

// Tyre stacks at corner entries (world px + radius). Render + collision use these.
export function tyreStacks() {
  const picks = [
    { d: 0.16, lat: 78 },
    { d: 0.21, lat: -78 },
    { d: 0.36, lat: 78 },
    { d: 0.47, lat: -78 },
    { d: 0.62, lat: 78 },
    { d: 0.78, lat: -78 },
    { d: 0.9, lat: 78 },
  ];
  return picks.map((p) => {
    const c = sampleAt(p.d * LOOP.totalLength);
    return {
      x: c.x + -c.ty * p.lat,
      y: c.y + c.tx * p.lat,
      r: 20,
    };
  });
}

// Grandstands along the main straight (two rows, north side of the straight).
export function grandstands() {
  const a = sampleAt(0.03 * LOOP.totalLength);
  const b = sampleAt(0.1 * LOOP.totalLength);
  return [
    { x: a.x - a.ty * 150, y: a.y + a.tx * 150, angle: a.angle, w: 260, h: 60 },
    { x: b.x - b.ty * 150, y: b.y + b.tx * 150, angle: b.angle, w: 260, h: 60 },
  ];
}

export { CAR };
