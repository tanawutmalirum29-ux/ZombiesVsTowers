import { ZOMBIE_ART, SOURCE_TILE } from "./zombieMotion.js";
import { drawZombieRestPose, loadAtlas } from "./outpostSprites.js";

export const DEATH_FRAMES = 20;
export const DEATH_TILE = 176;
export const DEATH_COLUMNS = 5;
const fadeSeconds = .22;

// The contact frame also moves a falling flyer behind the living ground units.
export const DEATH_CLIPS = Object.fromEntries([
  ["ground_melee", 24, 11], ["swarm_fast", 30, 8], ["armored_ground", 23, 12],
  ["brute_ground", 21, 13], ["ground_ranged", 25, 10], ["siege_ground", 22, 12],
  ["ground_lightning", 24, 11], ["boss_ground", 20, 13], ["air_melee", 25, 12],
  ["air_swarm", 30, 9], ["air_ranged", 24, 11], ["air_gunship", 22, 12],
  ["air_lightning", 24, 11], ["boss_air", 20, 13],
].map(([type, fps, contact]) => [type, { fps, contact }]));

const sheets = new Map();

export function zombieDeathSheet(type, skin) {
  const key = (skin === "Songkran" ? "Songkran" : "default") + "/" + type;
  let sheet = sheets.get(key);
  if (!sheet) {
    sheet = { image: null };
    sheets.set(key, sheet);
    sheet.ready = loadAtlas("zombie-deaths/" + key + ".webp").then(image => { sheet.image = image; });
  }
  return sheet;
}

export function addZombieDeath(list, zombie, type, skin) {
  if (!DEATH_CLIPS[type]) return;
  const facing = zombie.attackAnimation?.facing ?? (Math.cos(zombie.aimAngle || 0) < -.18 ? -1 : 1);
  list.push({ type, skin, facing, x: zombie.x, y: zombie.y, air: zombie.moveType === "air", age: 0 });
}

export function advanceZombieDeaths(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const death = list[i];
    death.age += dt;
    if (death.age >= DEATH_FRAMES / DEATH_CLIPS[death.type].fps + fadeSeconds) list.splice(i, 1);
  }
}

export function drawZombieDeaths(ctx, list, airborne) {
  for (const death of list) {
    const { type, skin, facing, age } = death;
    const { fps, contact } = DEATH_CLIPS[type];
    const frame = Math.min(DEATH_FRAMES - 1, Math.floor(age * fps));
    if ((death.air && frame < contact) !== airborne) continue;
    const art = ZOMBIE_ART[type];
    const sheet = zombieDeathSheet(type, skin);
    const scale = art.size / SOURCE_TILE;
    ctx.save();
    ctx.translate(death.x, death.y);
    ctx.scale(facing * scale, scale);
    ctx.globalAlpha *= Math.max(0, 1 - Math.max(0, age - DEATH_FRAMES / fps) / fadeSeconds);
    if (sheet.image) {
      ctx.drawImage(sheet.image, frame % DEATH_COLUMNS * DEATH_TILE, Math.floor(frame / DEATH_COLUMNS) * DEATH_TILE,
        DEATH_TILE, DEATH_TILE, -DEATH_TILE / 2, -DEATH_TILE / 2, DEATH_TILE, DEATH_TILE);
    } else {
      // Keep the painted costume visible while a slow or missing sheet falls back.
      const t = Math.min(1, frame / contact);
      ctx.translate(7 * t, art.halfHeight * SOURCE_TILE * t * .68);
      ctx.scale(1, 1 - .48 * t);
      ctx.rotate(1.3 * t);
      drawZombieRestPose(ctx, type, skin);
    }
    ctx.restore();
  }
}
