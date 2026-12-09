import { loadTowerSprites } from "../render/outpostSprites.js";
import { animateVisible } from "./previewAnimation.js";
import { Tower } from "../entities/Tower.js";
import { drawTowerUnit, equippedTowerSkin } from "../render/towerSkins/index.js";

export function animateTowerPreview(canvas, type, skin) {
  const ctx = canvas.getContext("2d");
  const tower = new Tower(0, 0, type);
  const scale = Math.min(canvas.width, canvas.height) / 58;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  animateVisible(canvas, () => {
    if (!canvas.isConnected) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width * .46, canvas.height * .52);
    ctx.scale(scale, scale);
    tower.angle = -.32 + (still ? 0 : Math.sin(performance.now() * .0008) * .32);
    drawTowerUnit(ctx, tower, tower.angle, skin);
    ctx.restore();
  }, loadTowerSprites(skin ?? equippedTowerSkin(type)));
}
