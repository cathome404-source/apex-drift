// state.js — race state, car physics, lap/checkpoint logic, positions, timing.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { CAR, GAME, COLOURS, RIVAL_SKILL, TIMING } from './config.js';
import {
  world,
  nearestOnTrack,
  gateDistances,
  racingLinePoint,
  aiTargetSpeed,
  gridSlots,
  tyreStacks,
} from './world.js';

export const PHASES = {
  TITLE: 'title',
  COUNTDOWN: 'countdown',
  RACING: 'racing',
  FINISHED: 'finished',
};

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrapAngle = (a) => {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
};

const STACKS = tyreStacks();
const GATES = gateDistances();
const TOTAL = world.totalLength;

export function createCar(id, name, color, isPlayer, skillIndex) {
  return {
    id,
    name,
    color,
    isPlayer,
    skillIndex: skillIndex ?? -1,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    speed: 0, // signed speed along heading
    steer: 0,
    throttle: 0,
    drifting: false,
    skidding: false,
    offTrack: false,
    // Lap bookkeeping.
    s: 0, // arc distance along the track (wrapped)
    totalS: 0, // unwrapped distance driven along the track
    prevS: 0,
    lap: 1,
    lapsDone: 0,
    nextGate: 1, // next checkpoint index to pass (1..3); 0 = finish
    lapTimes: [],
    lapStart: 0,
    wrongWay: false,
    wrongWayTime: 0,
    position: id + 1,
    finished: false,
    finishTime: 0,
    collisionCooldown: 0,
    // AI state.
    aiTargetSpeed: 0,
    aiWobblePhase: Math.random() * TAU,
  };
}

export function createRace() {
  const race = {
    phase: PHASES.TITLE,
    countdown: TIMING.countdownSeconds,
    countdownShown: 3,
    raceTime: 0,
    cars: [],
    flash: null, // { text, until }
    muted: false,
    paused: false,
    winner: null,
    results: null,
  };
  const slots = gridSlots();
  const player = createCar(0, COLOURS.playerName, COLOURS.player, true, -1);
  race.cars.push(player);
  for (let i = 0; i < GAME.rivals; i++) {
    race.cars.push(
      createCar(i + 1, COLOURS.rivalNames[i], COLOURS.rivals[i], false, i),
    );
  }
  race.cars.forEach((car, i) => {
    const slot = slots[i];
    car.x = slot.x;
    car.y = slot.y;
    car.angle = slot.angle;
    car.s = slot.s;
    car.prevS = slot.s;
  });
  return race;
}

export function resetRace(race) {
  const fresh = createRace();
  fresh.muted = race.muted;
  Object.assign(race, fresh);
  return race;
}

// ---- physics ---------------------------------------------------------------

// One physics step for a car driven by `drive`:
// { throttle: -1..1 (1 = accelerate, -1 = brake/reverse), steer: -1..1,
//   handbrake: bool }. `events` collects { type, x, y } for particles/audio.
export function stepCar(car, drive, dt, events) {
  const topSpeed = car.isPlayer
    ? CAR.topSpeed
    : CAR.topSpeed * RIVAL_SKILL[car.skillIndex].topSpeed;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);

  // Steering scales with speed: little authority when parked, full at speed.
  const speedAbs = Math.abs(car.speed);
  const speedFactor = clamp(speedAbs / 240, CAR.steerLowSpeedFactor, 1);
  const steerRate = CAR.steerRate * speedFactor * (drive.handbrake ? CAR.driftSteerBoost : 1);
  const dir = car.speed >= 0 ? 1 : -1;
  car.steer += (drive.steer - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * steerRate * dir * dt;

  // Engine / brake / reverse along the (new) heading.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  if (drive.throttle > 0) {
    car.vx += nfx * CAR.accel * drive.throttle * dt;
    car.vy += nfy * CAR.accel * drive.throttle * dt;
  } else if (drive.throttle < 0) {
    const forwardSpeed = car.vx * nfx + car.vy * nfy;
    if (forwardSpeed > 12) {
      // Braking while moving forward.
      car.vx += nfx * CAR.brake * drive.throttle * dt;
      car.vy += nfy * CAR.brake * drive.throttle * dt;
    } else {
      // Reverse.
      car.vx += nfx * CAR.reverseAccel * drive.throttle * dt;
      car.vy += nfy * CAR.reverseAccel * drive.throttle * dt;
    }
  }

  // Grip: realign velocity toward the heading. Low grip while drifting lets
  // the rear slide out (skid). Handbrake cuts grip and kills forward speed.
  const sliding = drive.handbrake && speedAbs > 120;
  const grip = sliding ? CAR.driftGrip : CAR.grip;
  const align = Math.min(1, grip * dt);
  const fwdSpeed = car.vx * nfx + car.vy * nfy;
  const latSpeed = car.vx * -nfy + car.vy * nfx;
  const targetVx = nfx * fwdSpeed;
  const targetVy = nfy * fwdSpeed;
  car.vx += (targetVx - car.vx) * align;
  car.vy += (targetVy - car.vy) * align;
  if (sliding) {
    car.vx *= 1 - 0.55 * dt;
    car.vy *= 1 - 0.55 * dt;
  }

  // Drag.
  const dragK = 1 - Math.min(0.9, (CAR.drag * speedAbs) / CAR.topSpeed * dt + (CAR.rollingDrag / Math.max(1, speedAbs)) * dt * 0.2);
  car.vx *= dragK;
  car.vy *= dragK;

  // Integrate.
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = car.vx * nfx + car.vy * nfy;

  // Track position, grass cap, wall, tyre stacks.
  const near = nearestOnTrack(car.x, car.y);
  car.offTrack = !near.onTrack;
  const wallLimit = TRACK_HALF_PLUS_RUNOFF();
  if (Math.abs(near.lateral) > wallLimit) {
    // Wall at the edge of the runoff: push back, kill outward velocity,
    // slow the car. No pass-through.
    const over = Math.abs(near.lateral) - wallLimit;
    const side = near.lateral > 0 ? 1 : -1;
    const tx = Math.cos(near.angle);
    const ty = Math.sin(near.angle);
    // Left normal (-ty, tx); move back inside by `over` along it.
    car.x += -ty * -side * over;
    car.y += tx * -side * over;
    const outVx = car.vx * -ty + car.vy * tx;
    if (outVx * side > 0) {
      car.vx -= -ty * outVx * side;
      car.vy -= tx * outVx * side;
    }
    if (car.collisionCooldown <= 0) {
      car.vx *= CAR.wallBounce;
      car.vy *= CAR.wallBounce;
      car.speed *= CAR.wallBounce;
      car.collisionCooldown = CAR.collisionCooldown;
      if (events) events.push({ type: 'wall', x: car.x, y: car.y });
    }
  }
  if (car.collisionCooldown > 0) car.collisionCooldown -= dt;

  // Tyre stacks: solid circles, bounce the car off and slow it.
  for (const st of STACKS) {
    const dx = car.x - st.x;
    const dy = car.y - st.y;
    const d = Math.hypot(dx, dy);
    const minD = st.r + CAR.carWidth * 0.55;
    if (d < minD && d > 0.01) {
      const push = minD - d;
      car.x += (dx / d) * push;
      car.y += (dy / d) * push;
      const vn = (car.vx * dx + car.vy * dy) / d;
      if (vn < 0) {
        car.vx -= (dx / d) * vn * 1.4;
        car.vy -= (dy / d) * vn * 1.4;
      }
      if (car.collisionCooldown <= 0) {
        car.vx *= CAR.stackBounce;
        car.vy *= CAR.stackBounce;
        car.speed *= CAR.stackBounce;
        car.collisionCooldown = CAR.collisionCooldown;
        if (events) events.push({ type: 'stack', x: car.x, y: car.y });
      }
    }
  }

  // Grass caps speed hard.
  if (car.offTrack) {
    const sp = Math.hypot(car.vx, car.vy);
    if (sp > CAR.grassTopSpeed) {
      const k = CAR.grassTopSpeed / sp;
      car.vx *= k;
      car.vy *= k;
      car.speed = car.vx * nfx + car.vy * nfy;
    }
    car.vx *= 1 - CAR.grassDrag * dt * 0.4;
    car.vy *= 1 - CAR.grassDrag * dt * 0.4;
    if (events && Math.hypot(car.vx, car.vy) > 60) events.push({ type: 'dust', x: car.x, y: car.y });
  } else if (Math.abs(car.speed) > topSpeed) {
    // Asphalt top speed.
    const k = topSpeed / Math.abs(car.speed);
    car.vx *= k;
    car.vy *= k;
    car.speed = car.vx * nfx + car.vy * nfy;
  }

  // Skid state: lateral slip + steering at speed, or handbrake slide.
  const newLatSpeed = car.vx * -nfy + car.vy * nfx;
  car.skidding =
    (Math.abs(newLatSpeed) > CAR.skidSlipThreshold && speedAbs > 140) || sliding;
  car.drifting = sliding || (car.skidding && Math.abs(car.steer) > 0.55);
  if (car.skidding && events) {
    events.push({ type: 'skid', x: car.x, y: car.y, angle: car.angle });
  }
  void latSpeed;
  return near;
}

function TRACK_HALF_PLUS_RUNOFF() {
  return 45 + 55; // TRACK.halfWidth + runoff (kept literal, no import cycle)
}

// ---- lap / checkpoint logic ------------------------------------------------

// Advance lap bookkeeping from the car's movement this step. `near` is the
// nearestOnTrack result for the car's new position. Returns an event string:
// 'gate' | 'lap' | 'finish' | null.
export function updateLap(car, near, raceTime, dt) {
  car.prevS = car.s;
  car.s = near.s;
  let ds = car.s - car.prevS;
  if (ds > TOTAL / 2) ds -= TOTAL;
  if (ds < -TOTAL / 2) ds += TOTAL;
  car.totalS += ds;

  // Wrong-way: sustained movement against the track direction.
  if (ds < -0.5 && Math.abs(car.speed) > 40) {
    car.wrongWayTime += dt;
  } else if (ds > 0.5) {
    car.wrongWayTime = 0;
  }
  car.wrongWay = car.wrongWayTime > TIMING.wrongWaySeconds;

  // Gate crossing: check each gate crossed between prevS and s (forward only).
  let event = null;
  if (ds > 0) {
    for (let g = 0; g < GATES.length; g++) {
      const gateS = GATES[g];
      const crossed =
        (car.prevS < gateS && car.s >= gateS) ||
        (car.prevS > car.s && (gateS > car.prevS || gateS <= car.s));
      if (!crossed) continue;
      if (g === 0) {
        // Finish line: counts only if all 3 checkpoints were passed in order.
        if (car.nextGate === 0) {
          car.lapsDone += 1;
          const lapTime = raceTime - car.lapStart;
          car.lapTimes.push(lapTime);
          car.lapStart = raceTime;
          car.nextGate = 1;
          event = car.lapsDone >= GAME.laps ? 'finish' : 'lap';
        }
        // Otherwise: crossed the line without the checkpoints — no lap.
      } else if (g === car.nextGate) {
        car.nextGate = g === 3 ? 0 : g + 1;
        event = 'gate';
      }
      // A gate out of order is ignored (no lap credit, no penalty).
    }
  }
  car.lap = Math.min(GAME.laps, car.lapsDone + 1);
  return event;
}

// ---- AI --------------------------------------------------------------------

export function aiDrive(car, raceTime, dt) {
  // Player has no skill row (skillIndex -1): drive at full pace, no wobble.
  // Used by the smoke test and by shots.js staging, never by real AI rivals.
  const skill = car.isPlayer
    ? { topSpeed: 1, cornerCaution: 0.94, wobble: 0 }
    : RIVAL_SKILL[car.skillIndex];
  const lookahead = 110 + Math.abs(car.speed) * 0.32;
  const line = racingLinePoint(car.s + lookahead);
  // Small steering wobble, per-car phase.
  const wobble = Math.sin(raceTime * 1.7 + car.aiWobblePhase) * skill.wobble * 0.12;
  const targetAngle = Math.atan2(line.y - car.y, line.x - car.x) + wobble;
  const diff = wrapAngle(targetAngle - car.angle);
  const steer = clamp(diff * 2.2, -1, 1);
  const topSpeed = CAR.topSpeed * skill.topSpeed;
  const targetSpeed = aiTargetSpeed(car.s, topSpeed, skill.cornerCaution);
  const throttle = Math.abs(car.speed) < targetSpeed ? 1 : 0.25;
  return { throttle, steer, handbrake: false };
}

// ---- positions & timing ----------------------------------------------------

export function computePositions(cars) {
  const ranked = [...cars].sort((a, b) => {
    const pa = a.lapsDone * TOTAL + (a.finished ? TOTAL : a.s) + a.nextGate * 0.001;
    const pb = b.lapsDone * TOTAL + (b.finished ? TOTAL : b.s) + b.nextGate * 0.001;
    // Finished cars rank by finish time; unfinished by progress.
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return pb - pa;
  });
  ranked.forEach((car, i) => {
    car.position = i + 1;
  });
  return ranked;
}

export function bestLapOf(car) {
  if (car.lapTimes.length === 0) return null;
  return Math.min(...car.lapTimes);
}

export function currentLapTime(car, raceTime) {
  return raceTime - car.lapStart;
}

export function formatTime(t) {
  if (t === null || t === undefined || !Number.isFinite(t)) return '--:--.---';
  // Round the total milliseconds first: flooring the fractional part
  // shows 1 ms short for values like 14.51 / 45.3 (binary float stores
  // them as ...509999), e.g. "00:14.509" for a 14.510 lap.
  const totalMs = Math.round(t * 1000);
  const m = Math.floor(totalMs / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

// One race step while racing: physics + laps + AI + positions + timing.
// Returns events: [{ car, type: 'gate'|'lap'|'finish'|'wall'|'stack', ... }]
export function stepRace(race, driveInput, dt) {
  const events = [];
  race.raceTime += dt;
  for (const car of race.cars) {
    const drive = car.isPlayer ? driveInput : aiDrive(car, race.raceTime, dt);
    const carEvents = [];
    const near = stepCar(car, drive, dt, carEvents);
    for (const e of carEvents) events.push({ car, ...e });
    const lapEvent = updateLap(car, near, race.raceTime, dt);
    if (lapEvent === 'gate') events.push({ car, type: 'gate' });
    if (lapEvent === 'lap') events.push({ car, type: 'lap' });
    if (lapEvent === 'finish' && !car.finished) {
      car.finished = true;
      car.finishTime = race.raceTime;
      events.push({ car, type: 'finish' });
      if (car.isPlayer) {
        race.phase = PHASES.FINISHED;
        race.winner = computePositions(race.cars)[0];
        race.results = buildResults(race);
      }
    }
  }
  // Car-vs-car: soft push-apart so cars cannot overlap.
  for (let i = 0; i < race.cars.length; i++) {
    for (let j = i + 1; j < race.cars.length; j++) {
      const a = race.cars[i];
      const b = race.cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = CAR.carLength * 0.8;
      if (d < minD && d > 0.01) {
        const push = (minD - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
  computePositions(race.cars);
  return events;
}

export function buildResults(race) {
  const ranked = computePositions(race.cars);
  return {
    standings: ranked.map((car) => ({
      name: car.name,
      color: car.color,
      isPlayer: car.isPlayer,
      position: car.position,
      totalTime: car.finished ? car.finishTime : null,
      bestLap: bestLapOf(car),
      lapTimes: [...car.lapTimes],
    })),
    playerPosition: race.cars[0].position,
    playerTotal: race.cars[0].finishTime || race.raceTime,
    playerBest: bestLapOf(race.cars[0]),
    playerLaps: [...race.cars[0].lapTimes],
  };
}

export function setFlash(race, text, seconds = TIMING.flashSeconds) {
  race.flash = { text, until: race.raceTime + seconds };
}

export function flashText(race) {
  if (!race.flash) return null;
  if (race.raceTime > race.flash.until) {
    race.flash = null;
    return null;
  }
  return race.flash.text;
}
