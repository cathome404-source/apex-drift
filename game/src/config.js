// config.js — Apex Drift: track control points, car tuning, colours, constants.
// Written fresh from SPEC.md. Plain ES module, no dependencies.

export const GAME = {
  title: 'Apex Drift',
  laps: 3,
  rivals: 3,
  worldWidth: 3600,
  worldHeight: 2400,
  viewWidth: 1280,
  viewHeight: 720,
};

// Closed-loop track through 10 control points (world px, y grows downwards).
// Shape: long main straight (bottom), fast right kink, tight hairpin (turn 3),
// S-curve pair (turns 5-6), sweeping left (turn 7), chicane (turns 8-9),
// final corner back onto the straight.
export const TRACK_POINTS = [
  { x: 500, y: 1850 }, // 0 start/finish, main straight
  { x: 2100, y: 1850 }, // 1 end of main straight
  { x: 2800, y: 1700 }, // 2 fast right kink
  { x: 3150, y: 1150 }, // 3 hairpin entry
  { x: 2850, y: 600 }, // 4 hairpin apex (tight turn-back)
  { x: 2200, y: 700 }, // 5 hairpin exit / S entry
  { x: 1750, y: 1150 }, // 6 S-curve left
  { x: 1200, y: 750 }, // 7 S-curve right / sweeping-left entry
  { x: 550, y: 900 }, // 8 sweeping left
  { x: 300, y: 1400 }, // 9 chicane / final corner
];

export const TRACK = {
  width: 90, // asphalt width in px
  halfWidth: 45,
  runoff: 55, // grass runoff beyond the asphalt before the wall
  centreDash: 14,
  gateFractions: [0, 0.25, 0.5, 0.75], // finish + 3 checkpoints + finish
  samplesPerSegment: 48,
};

// Car tuning. Speeds in px/s; 620 px/s == 240 km/h on the straight.
export const CAR = {
  topSpeed: 620, // ~240 km/h
  kmhAtTopSpeed: 240,
  accel: 420, // px/s^2
  brake: 760,
  reverseTopSpeed: 170,
  reverseAccel: 260,
  drag: 0.35, // per-second velocity decay factor at speed
  rollingDrag: 22,
  steerRate: 2.6, // rad/s at full lock, scaled by speed
  steerLowSpeedFactor: 0.55, // steering authority at very low speed
  grip: 8.0, // velocity realignment rate (1/s) on asphalt
  driftGrip: 2.4, // realignment rate while handbraking / sliding
  driftSteerBoost: 1.35,
  grassTopSpeed: 185, // grass caps speed hard
  grassDrag: 1.6,
  wallBounce: 0.55, // speed kept after a wall hit
  stackBounce: 0.6,
  carLength: 46,
  carWidth: 24,
  skidSlipThreshold: 95, // lateral slip px/s that counts as a skid
  collisionCooldown: 0.45, // seconds between wall-hit speed penalties
};

export const kmhOf = (speedPxPerSec) =>
  Math.round((Math.abs(speedPxPerSec) / CAR.topSpeed) * CAR.kmhAtTopSpeed);

export const COLOURS = {
  grass: '#4d8a4a',
  grassDark: '#43803f',
  asphalt: '#3a3d42',
  asphaltEdge: '#e8e8e8',
  centreLine: '#f5d76e',
  curbRed: '#d43a2f',
  curbWhite: '#f2f2f2',
  gantry: '#22252a',
  player: '#e33333',
  rivals: ['#2f6fe0', '#f2c230', '#8b46d8'],
  playerName: 'YOU',
  rivalNames: ['VEX', 'NOVA', 'ORIN'],
};

// Per-rival skill variance (top-speed factor, corner caution, wobble).
export const RIVAL_SKILL = [
  { topSpeed: 0.985, cornerCaution: 0.94, wobble: 0.10 },
  { topSpeed: 0.955, cornerCaution: 0.88, wobble: 0.16 },
  { topSpeed: 0.925, cornerCaution: 0.82, wobble: 0.22 },
];

export const AUDIO = {
  engineBaseHz: 55,
  engineTopHz: 190,
  skidHz: 1150,
};

export const TIMING = {
  countdownSeconds: 3,
  skidFadeSeconds: 8,
  wrongWaySeconds: 1.2,
  flashSeconds: 1.6,
};
