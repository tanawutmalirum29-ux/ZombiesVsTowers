import { SOURCE_TILE } from "./zombieMotion.js";
import { BOSS_ROAR } from "../data/zombieCombat.js";

export const ROAR_TILE = 144;
export const ROAR_FRAMES = 20;
const tau = 2 * Math.PI;
const { windup, interval, pulses, recovery, radius } = BOSS_ROAR;

// Match the simulation tolerance on frames that land exactly on a pulse.
const roarBeat = elapsed => (elapsed - windup + 1e-9) / interval;

function roarFrame(elapsed) {
  const beat = roarBeat(elapsed);
  if (beat < 0) return Math.floor(6 * elapsed / windup);
  if (beat < pulses) return 6 + Math.floor((beat % 1) * 8);
  const settle = (elapsed - windup - pulses * interval) / recovery;
  return Math.min(ROAR_FRAMES - 1, 14 + Math.floor(Math.max(0, settle) * 6));
}

// The sprite strips have a planted ground pose and a separate wing rig for each skin.
export function drawRoarPose(ctx, sheet, z, skin, size) {
  const air = z.moveType === "air";
  const row = (air ? 2 : 0) + Number(skin === "Songkran");
  const width = size * ROAR_TILE / SOURCE_TILE;
  ctx.save();
  if (Math.cos(z.aimAngle) < -.18) ctx.scale(-1, 1);
  ctx.translate(0, air ? -3 : 0);
  ctx.drawImage(sheet, roarFrame(z.roar.elapsed) * ROAR_TILE, row * ROAR_TILE, ROAR_TILE, ROAR_TILE,
    -width / 2, -width / 2, width, width);
  ctx.restore();
}

export function drawRoarRadius(ctx, z) {
  const elapsed = z.roar.elapsed;
  const beat = roarBeat(elapsed);
  const warning = beat < 0;
  const phase = beat % 1;
  ctx.save();
  ctx.translate(z.x, z.y);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, tau);
  ctx.fillStyle = warning ? "rgba(248,177,75,.08)" : "rgba(255,104,75,.10)";
  ctx.fill();
  ctx.strokeStyle = warning ? "#f4c878" : "#ff936b";
  ctx.lineWidth = warning ? 1.7 : 2;
  ctx.setLineDash(warning ? [7, 6] : []);
  ctx.stroke();
  ctx.setLineDash([]);

  if (warning) {
    // Four converging marks make the windup readable on any map colour.
    const tip = radius + 10 * (1 - elapsed / windup);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(tip + 5, -4); ctx.lineTo(tip, 0); ctx.lineTo(tip + 5, 4);
      ctx.stroke();
    }
  } else if (beat < pulses) {
    const front = 12 + (radius - 12) * (1 - (1 - phase) ** 2);
    ctx.globalAlpha *= 1 - phase;
    ctx.strokeStyle = "#ffe2ad";
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, front, 0, tau); ctx.stroke();
    ctx.strokeStyle = "#ff975d";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, front * .83, 0, tau); ctx.stroke();
  }
  ctx.restore();
}
