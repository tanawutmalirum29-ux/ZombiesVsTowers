// scr/render/towerSkins/index.js
import { playerData } from "../../systems/playerData.js";
import { drawEmplacement, drawOutpostTower } from "../outpostSprites.js";
import * as base from "./base.js";
import * as evo1 from "./evo1.js";
import * as songkran from "./songkran.js";
import * as newRoster from "./newRoster.js";

function equippedSkin(type) {
  return playerData?.skins?.equipped?.[type] || "default";
}

const alternateHeads = {
  normal: { Songkran: songkran.drawNormalSongkran, obsidian: base.drawNormalTower },
  rapid: { Songkran: songkran.drawRapidSongkran },
  diamond_cannon: { Songkran: songkran.drawDiamondCannonSongkran },
  pomegranate_storm: { Songkran: songkran.drawPomegranateStormSongkran },
};

const fallbackHeads = {
  normal: base.drawNormalTower,
  normal_evo1: evo1.drawNormalEvo1,
  rapid: base.drawRapidTower,
  rapid_evo1: evo1.drawRapidEvo1,
  diamond_cannon: base.drawDiamondCannon,
  diamond_cannon_evo1: evo1.drawDiamondCannonEvo1,
  soldier: base.drawSoldierTower,
  soldier_evo1: evo1.drawSoldierEvo1,
  sharpshooter1: base.drawSharpshooter1Tower,
  sharpshooter1_evo1: evo1.drawSharpshooter1Evo1,
  gunner: base.drawGunnerTower,
  gunner_evo1: evo1.drawGunnerEvo1,
  lightning: base.drawLightningTower,
  lightning_evo1: evo1.drawLightningEvo1,
  healer: base.drawHealerTower,
  sharpshooter2: base.drawSharpshooter2Tower,
  sharpshooter2_evo1: evo1.drawSharpshooter2Evo1,
  crusher: base.drawCrusherTower,
  storm: base.drawStormTower,
  executioner: base.drawExecutionerTower,
  vanguard: base.drawVanguardTower,
  pomegranate_storm: base.drawPomegranateStorm,
  // ROADMAP.md หัวข้อ 7 เฟซ 1 — ป้อมใหม่ 8 ตัว ไม่มีระบบสกิน (เหมือน soldier/gunner/lightning ฯลฯ)
  sentinel: newRoster.drawSentinelTower,
  coil: newRoster.drawCoilTower,
  flak: newRoster.drawFlakTower,
  cryo: newRoster.drawCryoTower,
  artillery: newRoster.drawArtilleryTower,
  seismic: newRoster.drawSeismicTower,
  breacher: newRoster.drawBreacherTower,
  prism_cannon: newRoster.drawPrismCannonTower,
};

export const TOWER_DRAW_REGISTRY = Object.fromEntries(
  Object.entries(fallbackHeads).map(([type, fallback]) => [type, (ctx, tower, skin = equippedSkin(type)) => {
    const alternate = alternateHeads[type]?.[skin];
    if (alternate) alternate(ctx, tower);
    else if (!drawOutpostTower(ctx, tower)) fallback(ctx, tower);
  }])
);

export function drawTowerUnit(ctx, tower, angle, skin) {
  ctx.save();
  drawEmplacement(ctx, tower);
  if (!tower.dead) {
    if (tower.healFx > 0) {
      ctx.strokeStyle = `rgba(156, 244, 181, ${tower.healFx / .4})`;
      ctx.lineWidth = 2;
      for (const { dx, dy } of tower.healFxTargets) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(dx, dy);
        ctx.stroke();
      }
    }
    ctx.rotate(angle);
    TOWER_DRAW_REGISTRY[tower.type]?.(ctx, tower, skin);
  }
  ctx.restore();
}

export const defaultTowerSkin = { id: "default", name: "ฐานป่าสน" };

export const SKIN_DATABASE = {
  normal: [
    defaultTowerSkin,
    { id: "Songkran", name: "Songkran" },
    { id: "obsidian", name: "Obsidian", unlock: { bestWave: 10 } },
  ],
  rapid: [
    defaultTowerSkin,
    { id: "Songkran", name: "Songkran", unlock: { totalZombiesKilled: 1 } },
  ],
  diamond_cannon: [
    defaultTowerSkin,
    { id: "Songkran", name: "Songkran", unlock: { level: 1 } },
  ],
  pomegranate_storm: [
    defaultTowerSkin,
    { id: "Songkran", name: "Songkran", unlock: { level: 1 } },
  ],
};
