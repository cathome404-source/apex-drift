// shots.js — deterministic staging for the 4 Apex Drift screenshots.
// Sets up the live game state (positions, lap, speed, particles) so each shot
// shows a different system, then exposes window.__shotReady when settled.
// Activated only via a URL param: ?shot=cover|corner|finish|results&seed=1
// (import this module from game/index.html; it never runs without the param).
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { GAME, CAR } from './config.js';
import { PHASES, resetRace, buildResults, setFlash, computePositions } from './state.js';
import { pointAtDistance, gatePosition } from './world.js';

const LAPS = GAME.laps;

function placeCar(car, world, frac, speedKmh) {
  const p = pointAtDistance(frac * world.totalLength);
  const sp = (speedKmh / CAR.kmhAtTopSpeed) * CAR.topSpeed;
  car.x = p.x;
  car.y = p.y;
  car.angle = p.angle;
  car.vx = Math.cos(p.angle) * sp;
  car.vy = Math.sin(p.angle) * sp;
  car.speed = sp;
  car.s = p.s;
  car.prevS = p.s;
  car.drifting = false;
  car.skidding = false;
  car.offTrack = false;
  car.wrongWay = false;
  return p;
}

function lapTimesFor(car, times, lapStart) {
  car.lapTimes = [...times];
  car.lapStart = lapStart;
}

export function stageShot(name, game) {
  const race = game.race;
  // resetRace REPLACES race.cars with fresh car objects — capture the cars
  // only after the reset, or every placement below would hit discarded cars.
  resetRace(race);
  const cars = race.cars;
  const player = cars[0];
  const world = game.world;
  race.muted = true; // screenshots must not need audio
  race.paused = false;
  race.flash = null;
  race.frozen = false; // staging sets it true only for frozen shots

  if (name === 'cover') {
    // Race IN MOTION on the main straight, 3.2 s into lap 1: the player
    // (168 km/h, inside line, overtaking) chases the blue rival ahead,
    // launch wheelspin marks trailing back to the line, the gantry and
    // the main stand in frame. Frozen so the staged state survives the
    // settle exactly. LAP 1/3, 2nd/4, speed lines live at 168 km/h.
    race.phase = PHASES.RACING;
    race.frozen = true;
    race.raceTime = 3.2;
    player.lapsDone = 0;
    player.lap = 1;
    player.nextGate = 1;
    lapTimesFor(player, [], 0);
    placeCar(player, world, 0.03, 168);
    // Inside (infield) line: offset toward the north side of the straight.
    player.x += Math.sin(player.angle) * 18;
    player.y += -Math.cos(player.angle) * 18;
    // Launch wheelspin trail: skid marks from the player's rear axle back
    // along the straight to just past the start line.
    const pp = pointAtDistance(0.03 * world.totalLength);
    const rx = player.x - Math.cos(player.angle) * 23;
    const ry = player.y - Math.sin(player.angle) * 23;
    for (let i = 0; i <= 24; i++) {
      const q = pointAtDistance((0.03 - i * 0.0011) * world.totalLength);
      const w = Math.min(1, i / 6);
      const mx = rx + (q.x - rx) * w;
      const my = ry + (q.y - ry) * w;
      const ma = pp.angle + (q.angle - pp.angle) * w;
      game.particles.addSkid(mx - Math.sin(ma) * 3, my + Math.cos(ma) * 3, ma);
      game.particles.addSkid(mx + Math.sin(ma) * 3, my - Math.cos(ma) * 3, ma);
    }
    // Blue rival ahead on the racing line; yellow closing from behind;
    // purple further back.
    placeCar(cars[1], world, 0.042, 155);
    cars[1].lapsDone = 0;
    cars[1].lap = 1;
    lapTimesFor(cars[1], [], 0);
    placeCar(cars[2], world, 0.016, 172);
    cars[2].lapsDone = 0;
    cars[2].lap = 1;
    lapTimesFor(cars[2], [], 0);
    placeCar(cars[3], world, 0.008, 160);
    cars[3].lapsDone = 0;
    cars[3].lap = 1;
    lapTimesFor(cars[3], [], 0);
    computePositions(race.cars); // player 2nd: blue ahead, two behind
    game.camera.x = player.x + Math.cos(player.angle) * 90 - GAME.viewWidth / 2;
    game.camera.y = player.y + Math.sin(player.angle) * 90 - GAME.viewHeight / 2;
  } else if (name === 'corner') {
    // Hairpin (apex ~0.487 of the lap): player mid-drift, frozen so the
    // staged yaw, speed and times survive the settle exactly.
    // Coherent times: lap 1 14.320, now 7.500 into lap 2 (best 14.320).
    race.phase = PHASES.RACING;
    race.frozen = true;
    race.raceTime = 14.32 + 7.5;
    player.lapsDone = 1;
    player.lap = 2;
    player.nextGate = 2;
    lapTimesFor(player, [14.32], 14.32);
    const pp = pointAtDistance(0.468 * world.totalLength);
    const ahead = pointAtDistance((0.468 + 0.012) * world.totalLength);
    let dA = ahead.angle - pp.angle;
    while (dA > Math.PI) dA -= 2 * Math.PI;
    while (dA < -Math.PI) dA += 2 * Math.PI;
    const turnDir = dA > 0 ? 1 : -1;
    placeCar(player, world, 0.468, 180); // exact 180 km/h, frozen
    // Hard drift yaw: nose rotated toward the inside of the turn while the
    // velocity still runs along the track tangent, so the car sits visibly
    // sideways to its direction of travel.
    player.angle += turnDir * 0.55;
    // Start the player just inside the hairpin so the yawed car stays
    // clearly on the asphalt, not beached against the inside tyre stack.
    const inside = pp.angle + turnDir * Math.PI / 2;
    player.x += Math.cos(inside) * 12;
    player.y += Math.sin(inside) * 12;
    player.drifting = true;
    player.skidding = true;
    // Fresh skid trail from the PLAYER's own rear wheels: starts at the
    // rear axle and curves back onto the racing line behind the car, so
    // the marks read as the player's drift, not a rival's.
    const rx = player.x - Math.cos(player.angle) * 23;
    const ry = player.y - Math.sin(player.angle) * 23;
    for (let i = 0; i <= 30; i++) {
      const q = pointAtDistance((0.468 - i * 0.0016) * world.totalLength);
      const w = Math.min(1, i / 6);
      const mx = rx + (q.x - rx) * w;
      const my = ry + (q.y - ry) * w;
      const ma = pp.angle + (q.angle - pp.angle) * w;
      // Two passes, slightly offset across the mark, so the trail reads
      // as dark tyre lines at judge size.
      game.particles.addSkid(mx - Math.sin(ma) * 3, my + Math.cos(ma) * 3, ma);
      game.particles.addSkid(mx + Math.sin(ma) * 3, my - Math.cos(ma) * 3, ma);
    }
    // Rival just ahead, on the racing line out of the hairpin.
    placeCar(cars[1], world, 0.502, 165);
    cars[1].lapsDone = 1;
    cars[1].lap = 2;
    cars[1].nextGate = 2;
    lapTimesFor(cars[1], [14.61], 14.61);
    // Rivals behind, shifted off the centre line so the player's skid
    // trail passes beside them instead of under them.
    placeCar(cars[2], world, 0.43, 150);
    cars[2].lapsDone = 1;
    cars[2].lap = 2;
    lapTimesFor(cars[2], [14.85], 14.85);
    cars[2].x += -Math.sin(cars[2].angle) * 22;
    cars[2].y += Math.cos(cars[2].angle) * 22;
    placeCar(cars[3], world, 0.405, 148);
    cars[3].lapsDone = 1;
    cars[3].lap = 2;
    lapTimesFor(cars[3], [15.02], 15.02);
    cars[3].x += Math.sin(cars[3].angle) * 22;
    cars[3].y += -Math.cos(cars[3].angle) * 22;
    computePositions(race.cars); // player 2nd, rival ahead 1st
    game.camera.x = player.x + Math.cos(player.angle) * 90 - GAME.viewWidth / 2;
    game.camera.y = player.y + Math.sin(player.angle) * 90 - GAME.viewHeight / 2;
  } else if (name === 'finish') {
    // Player crossing the checkered line on the final lap, FINISH! + confetti.
    // Coherent times: laps 14.320 / 13.980 banked, now 13.400 into lap 3
    // (best 13.980); player 1st at the line.
    race.phase = PHASES.RACING;
    race.frozen = true;
    race.raceTime = 14.32 + 13.98 + 13.4;
    player.lapsDone = 2;
    player.lap = 3;
    player.nextGate = 0;
    lapTimesFor(player, [14.32, 13.98], 28.3);
    placeCar(player, world, 0.998, 181); // nose on the line, exact 181 km/h
    game.particles.burstConfetti(player.x, player.y - 20);
    game.particles.burstConfetti(player.x + 40, player.y + 10);
    setFlash(race, 'FINISH!', 999);
    race.flash.until = race.raceTime + 999;
    // Rivals behind the player on lap 3, approaching the line.
    placeCar(cars[1], world, 0.972, 165);
    cars[1].lapsDone = 2;
    cars[1].lap = 3;
    lapTimesFor(cars[1], [14.61, 14.23], 28.84);
    placeCar(cars[2], world, 0.95, 160);
    cars[2].lapsDone = 2;
    cars[2].lap = 3;
    lapTimesFor(cars[2], [14.85, 14.51], 29.36);
    placeCar(cars[3], world, 0.928, 155);
    cars[3].lapsDone = 2;
    cars[3].lap = 3;
    lapTimesFor(cars[3], [15.02, 14.98], 30.0);
    computePositions(race.cars); // player 1st: furthest along lap 3
    game.camera.x = player.x + Math.cos(player.angle) * 90 - GAME.viewWidth / 2;
    game.camera.y = player.y + Math.sin(player.angle) * 90 - GAME.viewHeight / 2;
  } else if (name === 'results') {
    // Finished race, player 1st: standings, total, best lap, per-lap times.
    // Coherent times: laps 14.320 / 13.980 / 13.580, total 41.880, best
    // 13.580. Every rival's laps sum to its total, all totals above the
    // player's, so the standings and the per-lap rows agree.
    race.phase = PHASES.FINISHED;
    race.raceTime = 41.88;
    const finals = [
      { car: cars[0], total: 41.88, laps: [14.32, 13.98, 13.58] },
      { car: cars[1], total: 43.2, laps: [14.61, 14.23, 14.36] },
      { car: cars[2], total: 44.1, laps: [14.85, 14.51, 14.74] },
      { car: cars[3], total: 45.3, laps: [15.02, 14.98, 15.3] },
    ];
    for (const f of finals) {
      f.car.finished = true;
      f.car.finishTime = f.total;
      f.car.lapsDone = LAPS;
      f.car.lap = LAPS;
      f.car.lapTimes = [...f.laps];
      f.car.nextGate = 1;
    }
    // Park the cars past the line for the minimap dots.
    placeCar(cars[0], world, 0.03, 0);
    placeCar(cars[1], world, 0.022, 0);
    placeCar(cars[2], world, 0.014, 0);
    placeCar(cars[3], world, 0.006, 0);
    race.results = buildResults(race);
    race.winner = cars[0];
    game.particles.burstConfetti(cars[0].x, cars[0].y - 30);
    const g = gatePosition(0);
    game.camera.x = g.x - GAME.viewWidth / 2;
    game.camera.y = g.y - GAME.viewHeight / 2;
  } else {
    return false;
  }
  return true;
}

// Auto-run from the URL param. Polls for window.__game (created by main.js
// boot on DOMContentLoaded), stages the shot, then flags __shotReady after
// a short settle so the renderer has drawn a few frames.
function autoStage() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return;
  let tries = 0;
  const tick = () => {
    const game = window.__game;
    if (game && stageShot(shot, game)) {
      setTimeout(() => {
        window.__shotReady = true;
      }, 250); // settle: a few frames is enough; longer lets the live sim
      // coast staged cars off the track before the capture lands.
      return;
    }
    if (++tries < 100) setTimeout(tick, 50);
  };
  tick();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoStage);
  } else {
    autoStage();
  }
  window.__stageShot = (name) => {
    if (!window.__game) return false;
    const ok = stageShot(name, window.__game);
    if (ok) window.__shotReady = true;
    return ok;
  };
}
