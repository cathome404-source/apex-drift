// particles.js — skid marks, dust, sparks, confetti for Apex Drift.
// Written fresh from SPEC.md. Plain ES module, no dependencies.
// The renderer reads the arrays directly (skids / dust / sparks / confetti).
import { TIMING } from './config.js';

const CONFETTI_COLOURS = ['#e33333', '#f2c230', '#2f6fe0', '#37c978', '#ff7ad9', '#ffffff'];

export function createParticles() {
  const particles = {
    skids: [], // { x, y, angle, age, life } — a short dark dash per wheel pass
    dust: [], // { x, y, vx, vy, r, age, life }
    sparks: [], // { x, y, vx, vy, age, life }
    confetti: [], // { x, y, vx, vy, angle, spin, colour, age, life, size }

    addSkid(x, y, angle) {
      particles.skids.push({ x, y, angle, age: 0, life: TIMING.skidFadeSeconds });
      if (particles.skids.length > 700) particles.skids.splice(0, particles.skids.length - 700);
    },

    addDust(x, y) {
      if (particles.dust.length > 90) return;
      const a = Math.random() * Math.PI * 2;
      const sp = 12 + Math.random() * 26;
      particles.dust.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 8,
        r: 5 + Math.random() * 7,
        age: 0,
        life: 0.8 + Math.random() * 0.4,
      });
    },

    addSparks(x, y) {
      for (let i = 0; i < 7; i++) {
        if (particles.sparks.length > 120) return;
        const a = Math.random() * Math.PI * 2;
        const sp = 90 + Math.random() * 220;
        particles.sparks.push({
          x, y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          age: 0,
          life: 0.25 + Math.random() * 0.3,
        });
      }
    },

    burstConfetti(x, y) {
      for (let i = 0; i < 130; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 60 + Math.random() * 320;
        particles.confetti.push({
          x: x + (Math.random() - 0.5) * 30,
          y: y + (Math.random() - 0.5) * 30,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 60,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 12,
          colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
          age: 0,
          life: 2.2 + Math.random() * 1.6,
          size: 4 + Math.random() * 5,
        });
      }
    },

    update(dt) {
      const ageList = (list) => {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.age += dt;
          if (p.age >= p.life) list.splice(i, 1);
        }
      };
      ageList(particles.skids);
      for (const p of particles.dust) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 2.2 * dt;
        p.vy *= 1 - 2.2 * dt;
        p.r += 26 * dt;
      }
      ageList(particles.dust);
      for (const p of particles.sparks) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 3.5 * dt;
        p.vy *= 1 - 3.5 * dt;
      }
      ageList(particles.sparks);
      for (const p of particles.confetti) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 1 - 1.6 * dt;
        p.vy = p.vy * (1 - 1.2 * dt) + 46 * dt; // flutter down, world-space
        p.angle += p.spin * dt;
      }
      ageList(particles.confetti);
    },
  };
  return particles;
}
