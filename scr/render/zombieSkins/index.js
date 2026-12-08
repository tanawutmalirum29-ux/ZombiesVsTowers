// src/render/zombieSkins/index.js
import { playerData } from "../../systems/playerData.js";
import { drawOutpostZombie } from "../outpostSprites.js";
import * as base from "./base.js";
import * as songkran from "./songkran.js";

function zombieKey(z) {
  if (z.isBoss) return z.moveType === "ground" ? "boss_ground_melee" : "boss_air_melee";
  return `${z.moveType}_${z.attackMode}`;
}

const fallbackBodies = {
  ground_melee: base.drawGroundMelee,
  ground_ranged: base.drawGroundRanged,
  ground_lightning: base.drawGroundLightning,
  air_melee: base.drawAirMelee,
  air_ranged: base.drawAirRanged,
  air_lightning: base.drawAirLightning,
  boss_ground_melee: base.drawBossGroundMelee,
  boss_air_melee: base.drawBossAirMelee,
};

const DEFAULT_RENDERERS = Object.fromEntries(
  Object.entries(fallbackBodies).map(([key, fallback]) => {
    const family = key.startsWith("boss_") ? key.replace("_melee", "") : key;
    return [key, (ctx, z) => {
      if (!drawOutpostZombie(ctx, z, family)) fallback(ctx, z);
    }];
  })
);

const SKIN_RENDERERS = {
  default: DEFAULT_RENDERERS,
  Songkran: {
    ground_melee: songkran.drawGroundMeleeSongkran,
    ground_ranged: songkran.drawGroundRangedSongkran,
    air_melee: songkran.drawAirMeleeSongkran,
    // ground_lightning / air_ranged / air_lightning: ยังไม่มีลายจริง -> fallback ไป default
  },
};

export const ZOMBIE_SKIN_AVAILABILITY = Object.fromEntries(
  Object.entries(SKIN_RENDERERS).map(([skin, renderers]) => [skin, Object.keys(renderers)])
);
export const ZOMBIE_TYPES = ZOMBIE_SKIN_AVAILABILITY.default;

export function zombieSkinsFor(type) {
  return Object.keys(ZOMBIE_SKIN_AVAILABILITY).filter(skin => ZOMBIE_SKIN_AVAILABILITY[skin].includes(type));
}

// เปิดให้หน้า UI (เช่นหน้าพรีวิวสกินซอมบี้) ดึงลายจริงไปวาดพรีวิวได้ตรงกับในเกม 100%
export { DEFAULT_RENDERERS, SKIN_RENDERERS };

export function getZombieSkinDrawFn(skinName, type) {
  const skinSet = SKIN_RENDERERS[skinName] || DEFAULT_RENDERERS;
  return skinSet[type] || DEFAULT_RENDERERS[type] || null;
}

export function renderZombie(ctx, z) {
  const type = zombieKey(z);
  const equippedSkin = playerData?.zombieSkin?.equipped?.[type] || "default";
  const drawFn = getZombieSkinDrawFn(equippedSkin, type);
  if (drawFn) drawFn(ctx, z);
}
