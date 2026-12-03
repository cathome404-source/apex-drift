// shots.js — deterministic staging for the 4 Apex Drift screenshots.
// Sets up the live game state (positions, lap, speed, particles) so each shot
// shows a different system, then exposes window.__shotReady when settled.
// Activated only via a URL param: ?shot=cover|corner|finish|results&seed=1
// (import this module from game/index.html; it never runs without the param).
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { GAME, CAR } from './config.js';
import { PHASES, resetRace, buildResults, setFlash } from './state.js';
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

function lapTimesFor(car, times) {
  car.lapTimes = [...times];
  car.lapStart = 0;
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

  if (name === 'cover') {
    // Grid at the gantry, countdown lights red, LAP 1/3, speed 0.
    race.phase = PHASES.COUNTDOWN;
    race.countdown = 3;
    race.countdownShown = 3;
    race.raceTime = 0;
    for (const car of cars) {
      car.vx = 0;
      car.vy = 0;
      car.speed = 0;
      car.lap = 1;
      car.lapsDone = 0;
      car.nextGate = 1;
    }
    game.camera.x = player.x + Math.cos(player.angle) * 90 - GAME.viewWidth / 2;
    game.camera.y = player.y + Math.sin(player.angle) * 90 - GAME.viewHeight / 2;
  } else if (name === 'corner') {
    // Hairpin (apex ~0.487 of the lap): player drifting, rival just ahead.
    race.phase = PHASES.RACING;
    race.raceTime = 96.4;
    player.lapsDone = 1;
    player.lap = 2;
    player.nextGate = 2;
    lapTimesFor(player, [78.42]);
    placeCar(player, world, 0.468, 205); // staged hot so ~180 km/h survives the settle coast
    player.angle += 0.22; // slid sideways into the drift — small enough that the
    // short settle carries the car across the asphalt, not off it onto the
    // grass (grass caps speed hard and the shot would read ~50 km/h).
    // Start the player toward the inside of the hairpin so the drift slide
    // carries it across the track (nose in, tail out) instead of straight
    // off the outside edge: the centre of the turn is on the side the
    // tangent rotates toward, sampled a little further along the lap.
    const pp = pointAtDistance(0.468 * world.totalLength);
    const ahead = pointAtDistance((0.468 + 0.012) * world.totalLength);
    let dA = ahead.angle - pp.angle;
    while (dA > Math.PI) dA -= 2 * Math.PI;
    while (dA < -Math.PI) dA += 2 * Math.PI;
    const inside = pp.angle + (dA > 0 ? Math.PI / 2 : -Math.PI / 2);
    player.x += Math.cos(inside) * 35;
    player.y += Math.sin(inside) * 35;
    player.drifting = true;
    player.skidding = true;
    // Fresh skid marks trailing back along the racing line.
    for (let i = 1; i <= 26; i++) {
      const q = pointAtDistance((0.468 - i * 0.0016) * world.totalLength);
      game.particles.addSkid(q.x, q.y, q.angle + 0.3);
    }
    // Rival just ahead, on the racing line out of the hairpin.
    placeCar(cars[1], world, 0.502, 165);
    cars[1].lapsDone = 1;
    cars[1].lap = 2;
    cars[1].nextGate = 2;
    lapTimesFor(cars[1], [79.1]);
    placeCar(cars[2], world, 0.44, 150);
    cars[2].lapsDone = 1;
    cars[2].lap = 2;
    placeCar(cars[3], world, 0.415, 148);
    cars[3].lapsDone = 1;
    cars[3].lap = 2;
    // Dust at the grass edge where the player ran wide.
    for (let i = 0; i < 5; i++) game.particles.addDust(player.x + 30 + i * 8, player.y + 46);
    game.camera.x = player.x + Math.cos(player.angle) * 90 - GAME.viewWidth / 2;
    game.camera.y = player.y + Math.sin(player.angle) * 90 - GAME.viewHeight / 2;
  } else if (name === 'finish') {
    // Player just past the checkered line on the final lap, FINISH! + confetti.
    race.phase = PHASES.RACING;
    race.raceTime = 232.8;
    player.lapsDone = 2;
    player.lap = 3;
    player.nextGate = 0;
    lapTimesFor(player, [76.9, 75.4]);
    placeCar(player, world, 0.012, 200); // staged hot so the crossing still reads fast at capture
    game.particles.burstConfetti(player.x, player.y - 20);
    game.particles.burstConfetti(player.x + 40, player.y + 10);
    setFlash(race, 'FINISH!', 999);
    race.flash.until = race.raceTime + 999;
    placeCar(cars[1], world, 0.985, 140);
    cars[1].lapsDone = 2;
    cars[1].lap = 3;
    placeCar(cars[2], world, 0.96, 135);
    cars[2].lapsDone = 2;
    cars[2].lap = 3;
    placeCar(cars[3], world, 0.94, 130);
    cars[3].lapsDone = 2;
    cars[3].lap = 3;
    game.camera.x = player.x + Math.cos(player.angle) * 90 - GAME.viewWidth / 2;
    game.camera.y = player.y + Math.sin(player.angle) * 90 - GAME.viewHeight / 2;
  } else if (name === 'results') {
    // Finished race, player 1st: standings, total, best lap, per-lap times.
    race.phase = PHASES.FINISHED;
    race.raceTime = 228.6;
    const finals = [
      { car: cars[0], total: 228.6, laps: [76.9, 75.4, 76.3] },
      { car: cars[1], total: 231.2, laps: [77.5, 76.1, 77.6] },
      { car: cars[2], total: 234.8, laps: [78.2, 77.9, 78.7] },
      { car: cars[3], total: 238.4, laps: [79.0, 79.1, 80.3] },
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
