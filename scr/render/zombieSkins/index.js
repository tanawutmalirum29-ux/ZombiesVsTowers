// src/render/zombieSkins/index.js
import { ENEMY_BASE } from "../../data/waveConfig.js";
import { playerData } from "../../systems/playerData.js";
import { drawOutpostZombie } from "../outpostSprites.js";
import * as base from "./base.js";
import * as songkran from "./songkran.js";

export const ZOMBIE_TYPES = Object.keys(ENEMY_BASE);

function legacyGroup(key) {
  if (key.startsWith("boss_")) return key + "_melee";
  const { type, attackMode } = ENEMY_BASE[key];
  return `${type}_${attackMode}`;
}

export function zombieTypeOf(z) {
  if (z.subtype && Object.hasOwn(ENEMY_BASE, z.subtype)) return z.subtype;
  return z.isBoss ? `boss_${z.moveType}` : `${z.moveType}_${z.attackMode}`;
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

const songkranBodies = {
  ground_melee: songkran.drawGroundMeleeSongkran,
  ground_ranged: songkran.drawGroundRangedSongkran,
  air_melee: songkran.drawAirMeleeSongkran,
};

export const DEFAULT_RENDERERS = Object.fromEntries(ZOMBIE_TYPES.map(key => [key, (ctx, z) => {
  if (!drawOutpostZombie(ctx, z, key)) fallbackBodies[legacyGroup(key)](ctx, z);
}]));
export const SKIN_RENDERERS = {
  default: DEFAULT_RENDERERS,
  Songkran: Object.fromEntries(ZOMBIE_TYPES.filter(key => songkranBodies[legacyGroup(key)])
    .map(key => [key, songkranBodies[legacyGroup(key)]])),
};

export const ZOMBIE_SKIN_AVAILABILITY = Object.fromEntries(
  Object.entries(SKIN_RENDERERS).map(([skin, renderers]) => [skin, Object.keys(renderers)])
);

export function zombieSkinsFor(type) {
  return Object.keys(SKIN_RENDERERS).filter(skin => Object.hasOwn(SKIN_RENDERERS[skin], type));
}

// Old saves equipped a whole movement/attack group. Give each variant its own copy once.
export function zombieLoadout(equipped = {}) {
  return Object.fromEntries(ZOMBIE_TYPES.map(type => {
    const skin = equipped[type] ?? equipped[legacyGroup(type)];
    return [type, zombieSkinsFor(type).includes(skin) ? skin : "default"];
  }));
}

export function getZombieSkinDrawFn(skinName, type) {
  return SKIN_RENDERERS[skinName]?.[type] || DEFAULT_RENDERERS[type] || null;
}

export function renderZombie(ctx, z) {
  const type = zombieTypeOf(z);
  const skin = playerData.zombieSkin.equipped[type] || "default";
  getZombieSkinDrawFn(skin, type)?.(ctx, z);
}
