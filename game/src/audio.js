// audio.js — WebAudio sounds, no audio files: engine hum whose pitch follows
// speed, skid squeal while drifting, checkpoint chime, finish fanfare,
// menu click. Starts only after the first user gesture. M toggles mute.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
import { AUDIO } from './config.js';

export function createAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    skidOsc: null,
    skidGain: null,
    muted: false,
    started: false,
  };
}

// Call from a user gesture (keydown / click). Safe to call repeatedly.
export function ensureAudio(audio) {
  if (audio.started) {
    if (audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume();
    return true;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = new AC();
    audio.ctx = ctx;
    audio.master = ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(ctx.destination);

    // Engine: two detuned sawtooths through a lowpass, gain follows speed.
    audio.engineOsc = ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = AUDIO.engineBaseHz;
    audio.engineOsc2 = ctx.createOscillator();
    audio.engineOsc2.type = 'square';
    audio.engineOsc2.frequency.value = AUDIO.engineBaseHz * 0.5;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    audio.engineGain = ctx.createGain();
    audio.engineGain.gain.value = 0;
    const engineGain2 = ctx.createGain();
    engineGain2.gain.value = 0.4;
    audio.engineOsc.connect(engineFilter);
    audio.engineOsc2.connect(engineGain2);
    engineGain2.connect(engineFilter);
    engineFilter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();
    audio.engineOsc2.start();

    // Skid: band-passed noise-ish squeal (high sine + vibrato).
    audio.skidOsc = ctx.createOscillator();
    audio.skidOsc.type = 'sine';
    audio.skidOsc.frequency.value = AUDIO.skidHz;
    audio.skidGain = ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skidOsc.connect(audio.skidGain);
    audio.skidGain.connect(audio.master);
    audio.skidOsc.start();

    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

// Per-frame: speedNorm 0..1, drifting bool.
export function updateEngine(audio, speedNorm, drifting) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const freq = AUDIO.engineBaseHz + (AUDIO.engineTopHz - AUDIO.engineBaseHz) * speedNorm;
  audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  audio.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.06);
  audio.engineGain.gain.setTargetAtTime(0.05 + speedNorm * 0.09, t, 0.1);
  audio.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.05);
  if (drifting) {
    audio.skidOsc.frequency.setTargetAtTime(
      AUDIO.skidHz + Math.sin(t * 31) * 90,
      t,
      0.03,
    );
  }
}

function blip(audio, freq, dur, type, vol, when = 0) {
  if (!audio.started || !audio.ctx) return;
  const t0 = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function playChime(audio) {
  blip(audio, 880, 0.18, 'sine', 0.22);
  blip(audio, 1318, 0.28, 'sine', 0.18, 0.09);
}

export function playFanfare(audio) {
  const notes = [523, 659, 784, 1046, 784, 1046];
  notes.forEach((f, i) => blip(audio, f, 0.32, 'triangle', 0.22, i * 0.13));
}

export function playClick(audio) {
  blip(audio, 1200, 0.06, 'square', 0.08);
}

export function playCountdownBeep(audio, go) {
  blip(audio, go ? 1046 : 440, go ? 0.4 : 0.16, 'square', 0.14);
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.ctx) {
    audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.05);
  }
}

export function stopEngine(audio) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  audio.engineGain.gain.setTargetAtTime(0, t, 0.08);
  audio.skidGain.gain.setTargetAtTime(0, t, 0.05);
}
