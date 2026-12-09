// src/systems/waveGenerator.js
import { ENEMY_BASE, SCOUT_WAVES, TUTORIAL_BOSSES, CAMPAIGN_BOSS } from "../data/waveConfig.js";
import { countByWave, getEnemyStats } from "./waveScaling.js";

export function generateWave(wave) {
  const enemies = [];
  const lateBoss = wave >= CAMPAIGN_BOSS.formationFromWave && wave % 10 === 0;
  const baseDelay = Math.max(0.75, 1.5 - Math.sqrt(wave) * 0.07);

  const scout = SCOUT_WAVES[wave];
  for (const key in ENEMY_BASE) {
    if (key === "boss_ground" || key === "boss_air") continue; // บอสจัดการแยกด้านล่าง (มาทุก 10 เวฟเท่านั้น)

    const cfg = ENEMY_BASE[key];
    let count = countByWave(wave, cfg);
    if (scout && key === "ground_melee") count--;
    if (key === scout?.key) count = 1;
    if (count <= 0) continue;
    if (lateBoss) count = Math.max(1, Math.floor(count * CAMPAIGN_BOSS.minionCount));

    const stats = getEnemyStats(key, wave);
    if (key === scout?.key) Object.assign(stats, scout.stats);
    enemies.push({
      key, // ART_PLAN.md ข้อ 3 — ส่ง "ชนิดย่อย" จริงติดไปด้วย ให้ฝั่งวาดแยกภาพ variant ได้ (เดิมมีแค่ type/attackMode
           // ซึ่งซอมบี้กลุ่มเดียวกันหลายชนิดใช้ค่าเดียวกันหมด แยกไม่ออกว่าเป็นตัวไหน)
      type: cfg.type,
      attackMode: cfg.attackMode,
      count,
      hp: stats.hp,
      speed: stats.speed,
      damage: stats.damage,
      armor: stats.armor,
      regenPercent: stats.regenPercent,
      rewardWave: wave,
      rewardIsBoss: false,
    });
  }

  if (wave % 10 === 0) {
    let bossKey = "boss_ground";
    if (wave >= ENEMY_BASE.boss_air.unlockWave) {
      const cycle = Math.floor((wave - ENEMY_BASE.boss_air.unlockWave) / 10);
      bossKey = cycle % 2 === 0 ? "boss_air" : "boss_ground";
    }
    const stats = { ...getEnemyStats(bossKey, wave), ...TUTORIAL_BOSSES[wave] };
    enemies.push({
      key: bossKey,
      type: ENEMY_BASE[bossKey].type,
      attackMode: ENEMY_BASE[bossKey].attackMode,
      isBoss: true,
      count: 1,
      ...(lateBoss ? { spawnAt: CAMPAIGN_BOSS.spawnAt } : {}),
      hp: stats.hp * (wave >= CAMPAIGN_BOSS.statsFromWave ? CAMPAIGN_BOSS.hp : 1),
      speed: stats.speed,
      damage: stats.damage * (wave >= CAMPAIGN_BOSS.statsFromWave ? CAMPAIGN_BOSS.damage : 1),
      armor: stats.armor,
      rewardWave: wave,
      rewardIsBoss: true,
    });
  }

  return {
    enemies,
    getSpawnDelay() {
      return baseDelay * (0.4 + Math.random() * 0.8);
    },
  };
}

export function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export const LAST_SPAWN_TIME = 48;

export function buildSpawnSchedule(wave, enemies, lastSpawnTime = LAST_SPAWN_TIME) {
  const queue = [];
  const timed = [];
  for (const [groupIndex, enemy] of enemies.entries()) {
    const entries = enemy.spawnAt == null ? queue : timed;
    for (let i = 0; i < enemy.count; i++) entries.push({ enemy, groupIndex, at: enemy.spawnAt ?? 0 });
  }
  shuffleArray(queue);
  // Late bosses need time to reach the board. Keep variety within the middle third.
  if (wave >= 30 && wave % 10 === 0) {
    const boss = queue.findIndex(entry => entry.enemy.isBoss);
    if (boss >= 0) {
      const middle = Math.floor(queue.length * (1 + Math.random()) / 3);
      [queue[boss], queue[middle]] = [queue[middle], queue[boss]];
    }
  }
  const spacing = Math.max(0.9, 1.6 - Math.sqrt(wave) * 0.08) * 0.9;
  let elapsed = 0;
  for (let i = 1; i < queue.length; i++) {
    elapsed += spacing * (0.4 + Math.random() * 0.8);
    queue[i].at = elapsed;
  }
  if (elapsed > lastSpawnTime) {
    for (const entry of queue) entry.at = entry.at / elapsed * lastSpawnTime;
  }
  return timed.length ? [...queue, ...timed].sort((a, b) => a.at - b.at) : queue;
}
