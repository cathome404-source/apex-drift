// main.js — game loop, screens (title -> countdown -> racing -> results),
// camera, flashes, pause/mute/restart. Ties config/state/world/input/audio
// together. Rendering goes through render.js (Executor B) and particles.js
// (Executor B); the exact interfaces main.js needs are documented below.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { GAME, CAR, TIMING } from './config.js';
import { world } from './world.js';
import {
  PHASES,
  createRace,
  resetRace,
  stepRace,
  setFlash,
  flashText,
  formatTime,
  currentLapTime,
  bestLapOf,
  ordinal,
} from './state.js';
import {
  createInput,
  attachInput,
  getDriveInput,
  wasPressed,
  consumeClick,
  endFrame,
} from './input.js';
import {
  createAudio,
  ensureAudio,
  updateEngine,
  playChime,
  playFanfare,
  playClick,
  playCountdownBeep,
  setMuted,
  stopEngine,
} from './audio.js';
// --- Executor B interfaces (do NOT change these call sites without telling B) ---
// render.js must export:
//   createRenderer(canvas) -> renderer
//   renderer.render(view)  where view = { race, camera, particles, time }
//   renderer.resize()      (re-reads canvas size / devicePixelRatio)
// particles.js must export:
//   createParticles() -> particles
//   particles.addSkid(x, y, angle)   fresh skid-mark segment
//   particles.addDust(x, y)          grass dust puff
//   particles.addSparks(x, y)        wall-contact sparks
//   particles.burstConfetti(x, y)    finish confetti burst
//   particles.update(dt)             age/fade everything
import { createRenderer } from './render.js';
import { createParticles } from './particles.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createGame(canvas) {
  const race = createRace();
  const input = createInput();
  attachInput(input, window);
  const audio = createAudio();
  const renderer = createRenderer(canvas);
  const particles = createParticles();
  const game = {
    race,
    input,
    audio,
    renderer,
    particles,
    world,
    camera: { x: race.cars[0].x, y: race.cars[0].y },
    time: 0,
    lastTimestamp: 0,
    countdownBeeped: 0,
  };
  // Staging hook for shots.js (Executor B/C): read-only live state.
  if (typeof window !== 'undefined') window.__game = game;
  return game;
}

function updateCamera(game, dt) {
  const player = game.race.cars[0];
  const look = 90;
  const tx = player.x + Math.cos(player.angle) * look - GAME.viewWidth / 2;
  const ty = player.y + Math.sin(player.angle) * look - GAME.viewHeight / 2;
  const k = Math.min(1, dt * 5);
  game.camera.x += (tx - game.camera.x) * k;
  game.camera.y += (ty - game.camera.y) * k;
}

function handleRaceEvents(game, events) {
  const race = game.race;
  const player = race.cars[0];
  for (const e of events) {
    if (e.type === 'skid') game.particles.addSkid(e.x, e.y, e.angle);
    else if (e.type === 'dust') game.particles.addDust(e.x, e.y);
    else if (e.type === 'wall' || e.type === 'stack') game.particles.addSparks(e.x, e.y);
    else if (e.type === 'gate' && e.car.isPlayer) {
      playChime(game.audio);
      setFlash(race, `CHECKPOINT ${e.car.nextGate === 0 ? 3 : e.car.nextGate - 1}/3`, 0.9);
    } else if (e.type === 'lap' && e.car.isPlayer) {
      playChime(game.audio);
      setFlash(race, e.car.lap === GAME.laps ? 'FINAL LAP' : `LAP ${e.car.lap}`, 1.6);
    } else if (e.type === 'finish') {
      if (e.car.isPlayer) {
        playFanfare(game.audio);
        setFlash(race, 'FINISH!', 2.5);
        game.particles.burstConfetti(player.x, player.y);
        stopEngine(game.audio);
      }
    }
  }
}

function startCountdown(game) {
  game.race.phase = PHASES.COUNTDOWN;
  game.race.countdown = TIMING.countdownSeconds;
  game.race.countdownShown = 3;
  game.countdownBeeped = 0;
  playCountdownBeep(game.audio, false);
}

function startRace(game) {
  resetRace(game.race);
  startCountdown(game);
}

function step(game, dt) {
  const race = game.race;
  const input = game.input;

  // Global keys: M mute (any phase), R restart (racing/finished).
  if (wasPressed(input, 'KeyM')) {
    setMuted(game.audio, !game.audio.muted);
    race.muted = game.audio.muted;
  }
  if (wasPressed(input, 'KeyR') && (race.phase === PHASES.RACING || race.phase === PHASES.FINISHED)) {
    startRace(game);
    return;
  }

  if (race.phase === PHASES.TITLE) {
    if (wasPressed(input, 'Enter', 'NumpadEnter', 'Space')) {
      ensureAudio(game.audio);
      playClick(game.audio);
      startRace(game);
    } else {
      const click = consumeClick(input);
      if (click) {
        ensureAudio(game.audio);
        playClick(game.audio);
        startRace(game);
      }
    }
    updateCamera(game, dt);
    return;
  }

  if (race.phase === PHASES.COUNTDOWN) {
    race.countdown -= dt;
    const shown = Math.ceil(race.countdown);
    if (shown < race.countdownShown && shown > 0) {
      race.countdownShown = shown;
      playCountdownBeep(game.audio, false);
    }
    if (race.countdown <= 0) {
      race.phase = PHASES.RACING;
      race.raceTime = 0;
      for (const car of race.cars) car.lapStart = 0;
      playCountdownBeep(game.audio, true);
      setFlash(race, 'GO!', 1.0);
    }
    updateCamera(game, dt);
    return;
  }

  if (race.phase === PHASES.RACING) {
    if (wasPressed(input, 'KeyP', 'Escape')) {
      race.paused = !race.paused;
      if (race.paused) stopEngine(game.audio);
    }
    if (race.paused) return;
    // Staged screenshots (shots.js) freeze the live sim so the staged state
    // (times, speed, drift yaw, skid marks) is exactly what the capture
    // sees instead of coasting away during the settle. Normal play never
    // sets race.frozen.
    if (race.frozen) return;
    const drive = getDriveInput(input);
    const events = stepRace(race, drive, dt);
    handleRaceEvents(game, events);
    const player = race.cars[0];
    updateEngine(game.audio, Math.abs(player.speed) / CAR.topSpeed, player.drifting);
    if (player.wrongWay) setFlash(race, 'WRONG WAY', 0.5);
    game.particles.update(dt);
    updateCamera(game, dt);
    return;
  }

  if (race.phase === PHASES.FINISHED) {
    game.particles.update(dt);
    updateCamera(game, dt);
    if (wasPressed(input, 'Enter', 'NumpadEnter', 'Space')) {
      playClick(game.audio);
      startRace(game);
    } else {
      const click = consumeClick(input);
      if (click) {
        playClick(game.audio);
        startRace(game);
      }
    }
  }
}

function frame(game, timestamp) {
  const dt = clamp((timestamp - game.lastTimestamp) / 1000 || 0.016, 0.001, 0.05);
  game.lastTimestamp = timestamp;
  game.time += dt;
  // Audio is created only after a user gesture (see step(): title/results
  // key/click handlers call ensureAudio). Never create it from the loop.
  step(game, dt);
  game.renderer.render({
    race: game.race,
    camera: game.camera,
    particles: game.particles,
    world: game.world,
    time: game.time,
    flash: flashText(game.race),
    hud: {
      lap: game.race.cars[0].lap,
      laps: GAME.laps,
      position: ordinal(game.race.cars[0].position),
      positionOf: 4,
      currentLap: formatTime(currentLapTime(game.race.cars[0], game.race.raceTime)),
      bestLap: formatTime(bestLapOf(game.race.cars[0])),
      speedKmh: Math.round(
        (Math.abs(game.race.cars[0].speed) / CAR.topSpeed) * 240,
      ),
      speedNorm: Math.abs(game.race.cars[0].speed) / CAR.topSpeed,
      countdown: game.race.phase === PHASES.COUNTDOWN ? Math.ceil(game.race.countdown) : 0,
      paused: game.race.paused,
      muted: game.audio.muted,
    },
  });
  endFrame(game.input);
  requestAnimationFrame((t) => frame(game, t));
}

// Boot: canvas#game in index.html. Exported for shots.js staging.
export function boot() {
  const canvas = document.getElementById('game');
  if (!canvas) throw new Error('Apex Drift: no <canvas id="game"> found');
  const game = createGame(canvas);
  const resize = () => {
    canvas.width = GAME.viewWidth;
    canvas.height = GAME.viewHeight;
    game.renderer.resize();
  };
  window.addEventListener('resize', resize);
  resize();
  requestAnimationFrame((t) => {
    game.lastTimestamp = t;
    frame(game, t);
  });
  return game;
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    try {
      boot();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(err);
    }
  });
}
