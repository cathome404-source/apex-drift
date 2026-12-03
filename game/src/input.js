// input.js — keyboard (WASD/arrows, Space handbrake, P pause, M mute,
// R restart) + mouse (position, clicks, buttons for title/results screens).
// Written fresh from SPEC.md. Plain ES module, no dependencies.

export function createInput() {
  return {
    keys: new Set(), // currently held, by e.code
    pressed: new Set(), // edge-triggered: pressed since last consume()
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0, down: false },
    _detach: null,
  };
}

const DRIVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];

export function attachInput(input, element) {
  const el = element || (typeof window !== 'undefined' ? window : null);
  if (!el || !el.addEventListener) return () => {};

  const onKeyDown = (e) => {
    if (DRIVE_KEYS.includes(e.code)) e.preventDefault();
    if (!e.repeat) input.pressed.add(e.code);
    input.keys.add(e.code);
  };
  const onKeyUp = (e) => {
    input.keys.delete(e.code);
  };
  const onBlur = () => {
    input.keys.clear();
  };
  const onMouseMove = (e) => {
    input.mouse.x = e.clientX;
    input.mouse.y = e.clientY;
  };
  const onMouseDown = (e) => {
    input.mouse.down = true;
    input.mouse.x = e.clientX;
    input.mouse.y = e.clientY;
    input.mouse.clicked = true;
    input.mouse.clickX = e.clientX;
    input.mouse.clickY = e.clientY;
  };
  const onMouseUp = () => {
    input.mouse.down = false;
  };

  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('keyup', onKeyUp);
  el.addEventListener('blur', onBlur);
  el.addEventListener('mousemove', onMouseMove);
  el.addEventListener('mousedown', onMouseDown);
  el.addEventListener('mouseup', onMouseUp);
  input._detach = () => {
    el.removeEventListener('keydown', onKeyDown);
    el.removeEventListener('keyup', onKeyUp);
    el.removeEventListener('blur', onBlur);
    el.removeEventListener('mousemove', onMouseMove);
    el.removeEventListener('mousedown', onMouseDown);
    el.removeEventListener('mouseup', onMouseUp);
  };
  return input._detach;
}

export function detachInput(input) {
  if (input._detach) input._detach();
  input._detach = null;
}

export function isDown(input, ...codes) {
  return codes.some((c) => input.keys.has(c));
}

// Edge-triggered: true once per physical press; consumed on read.
export function wasPressed(input, ...codes) {
  for (const c of codes) {
    if (input.pressed.has(c)) {
      input.pressed.delete(c);
      return true;
    }
  }
  return false;
}

// Drive input for one frame: throttle -1..1, steer -1..1, handbrake bool.
export function getDriveInput(input) {
  const up = isDown(input, 'KeyW', 'ArrowUp');
  const down = isDown(input, 'KeyS', 'ArrowDown');
  const left = isDown(input, 'KeyA', 'ArrowLeft');
  const right = isDown(input, 'KeyD', 'ArrowRight');
  return {
    throttle: up ? 1 : down ? -1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    handbrake: isDown(input, 'Space'),
  };
}

// Mouse click edge: returns the click position once, then clears it.
// Coordinates are client (CSS) pixels; the caller maps them to canvas space.
export function consumeClick(input) {
  if (!input.mouse.clicked) return null;
  input.mouse.clicked = false;
  return { x: input.mouse.clickX, y: input.mouse.clickY };
}

export function endFrame(input) {
  // Clear stale edge presses at the end of a frame so a press is only ever
  // seen once. (wasPressed already consumes the ones it reads.)
  input.pressed.clear();
  input.mouse.clicked = false;
}
