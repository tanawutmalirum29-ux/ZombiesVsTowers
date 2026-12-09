import { ZOMBIE_ART } from "../render/zombieMotion.js";
import { ENEMY_BASE } from "../data/waveConfig.js";
import { loadZombieSprites } from "../render/outpostSprites.js";
import { getZombieSkinDrawFn } from "../render/zombieSkins/index.js";
import { animateVisible } from "./previewAnimation.js";

const portraits = new WeakMap();

function previewRenderer(canvas, type, skin) {
  const ctx = canvas.getContext("2d");
  const cfg = ENEMY_BASE[type];
  const draw = getZombieSkinDrawFn(skin, type);
  const isBoss = type.startsWith("boss_");
  const zombie = {
    preview: true, subtype: type, isBoss,
    x: canvas.width / 2, y: canvas.height / 2 + (isBoss ? 8 : 4),
    moveType: cfg.type, attackMode: cfg.attackMode, hp: 1, maxHp: 1,
    electricTime: 0, aimAngle: Math.PI, animTime: Math.PI / 2,
  };
  return (step = 0) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    zombie.animTime += step;
    ctx.save();
    draw(ctx, zombie);
    ctx.restore();
  };
}

export function drawZombiePortrait(canvas, type, skin = "default") {
  const draw = previewRenderer(canvas, type, skin);
  portraits.set(canvas, draw);
  draw();
  loadZombieSprites(skin).then(() => {
    if (canvas.isConnected && portraits.get(canvas) === draw) draw();
  });
}

export function animateZombiePreview(canvas, skin, type) {
  const draw = previewRenderer(canvas, type, skin);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let last = performance.now();
  animateVisible(canvas, () => {
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, .1);
    last = now;
    draw(still ? 0 : dt * 2 * Math.PI / ZOMBIE_ART[type].period);
  }, loadZombieSprites(skin));
}
