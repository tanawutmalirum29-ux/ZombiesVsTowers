// Lightweight Canvas VFX: pooled-style short-lived particles and impact rings.
// No external assets/dependencies; intentionally capped for low-end/mobile devices.
import { state } from "../core/state.js";
let enabled = true;

const MAX_PARTICLES = 220;
const MAX_RINGS = 36;

export function setVFXEnabled(value) { enabled = value !== false; }
export function getVFXEnabled() { return enabled; }

export function addScreenShake(amount = 1) {
  if (!enabled) return;
  state.effects.shake = Math.min(8, state.effects.shake + amount);
}

export function spawnImpact(x, y, opts = {}) {
  const { particles } = state.effects;
  if (!enabled) return;
  const count = Math.min(opts.count ?? 7, 18);
  const color = opts.color || "#fff";
  const speed = opts.speed ?? 42;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.45 + Math.random() * 0.9);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.18 + Math.random() * 0.25, max: 0.43, size: 1.2 + Math.random() * 2.2, color, gravity: opts.gravity ?? 20 });
  }
  if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
}

export function spawnDeathBurst(x, y, color = "#d44", boss = false) {
  spawnImpact(x, y, { count: boss ? 18 : 10, speed: boss ? 70 : 48, color, gravity: 26 });
  spawnRing(x, y, boss ? 28 : 16, boss ? 0.42 : 0.28, color);
  if (boss) addScreenShake(2.2);
}

export function spawnMuzzleFlash(x, y, angle = 0, color = "#fff") {
  const { particles } = state.effects;
  if (!enabled) return;
  particles.push({ x, y, vx: Math.cos(angle) * 12, vy: Math.sin(angle) * 12, life: 0.07, max: 0.07, size: 5, color, gravity: 0, flash: true });
  if (particles.length > MAX_PARTICLES) particles.shift();
}

export function spawnRing(x, y, radius = 12, duration = 0.25, color = "#fff") {
  const { rings } = state.effects;
  if (!enabled) return;
  rings.push({ x, y, radius, start: radius * 0.35, life: duration, max: duration, color });
  if (rings.length > MAX_RINGS) rings.shift();
}

export function updateVFX(dt) {
  const { particles, rings } = state.effects;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.vx *= Math.pow(0.08, dt);
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    rings[i].life -= dt;
    if (rings[i].life <= 0) rings.splice(i, 1);
  }
  state.effects.shake = Math.max(0, state.effects.shake - dt * 12);
}

export function drawVFX(ctx) {
  const { particles, rings } = state.effects;
  if (!enabled) return;
  for (const r of rings) {
    const t = 1 - r.life / r.max;
    ctx.save();
    ctx.globalAlpha = Math.max(0, r.life / r.max) * 0.75;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 2;
    ctx.shadowColor = r.color;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(r.x, r.y, r.start + (r.radius - r.start) * t, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  for (const p of particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    if (p.flash) ctx.shadowBlur = 12;
    ctx.shadowColor = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (p.flash ? a : 1), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function getScreenShake() { return state.effects.shake; }
