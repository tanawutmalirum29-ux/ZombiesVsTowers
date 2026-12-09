import { ENEMY_BASE } from "./waveConfig.js";
import { getEnemyStats } from "../systems/waveScaling.js";

// Each row is one arena wave. The third column is the mission's specialist enemy.
const formations = [
  [3, 0, 0], [3, 1, 0], [2, 2, 1], [3, 2, 1], [3, 3, 1],
  [4, 2, 2], [3, 4, 2], [4, 3, 2], [4, 4, 3], [3, 3, 2], [4, 3, 3], [4, 4, 3],
];

// Only cleared arena waves advance this track. A new level takes effect on the next attempt.
const levelThresholds = [0, 10, 24, 42, 64];

export function challengeLevelFor(wavesCleared) {
  return levelThresholds.filter(threshold => wavesCleared >= threshold).length;
}

export const CHALLENGES = {
  one_tower: {
    name: "One Tower", description: "ป้อมแรกที่วางจะกำหนดชนิดป้อมที่ใช้ได้ตลอดรอบ",
    inventory: { normal: 8, rapid: 8, soldier: 8 }, specialist: "ground_melee",
    rewardMultiplier: 1.75, rewardMoney: 1000, rewardDiamonds: 5, scoreBase: 12000,
  },
  no_upgrade: {
    name: "No Upgrade", description: "จัดแนวรับด้วยป้อมเลเวล 1 ตลอดทั้งภารกิจ",
    inventory: { soldier: 4, rapid: 4, artillery: 2 }, specialist: "air_melee",
    rewardMultiplier: 1.75, rewardMoney: 1200, rewardDiamonds: 5, scoreBase: 13000,
  },
  speedrun: {
    name: "Speedrun",
    inventory: { rapid: 4, artillery: 3, coil: 3 }, specialist: "swarm_fast",
    timeLimitSeconds: 180, rewardMultiplier: 2, rewardMoney: 1800, rewardDiamonds: 10, scoreBase: 15000,
  },
};

export function getChallengeDefinition(id, level = 1) {
  if (!Object.hasOwn(CHALLENGES, id) || !Number.isInteger(level) || level < 1 || level > levelThresholds.length) return null;
  const mission = CHALLENGES[id];
  const steps = level - 1;
  const waves = 10 + Math.floor(steps / 2);
  const timeLimitSeconds = mission.timeLimitSeconds ? mission.timeLimitSeconds + (waves - 10) * 15 : null;
  const payout = 1 + steps * 0.125;
  return {
    ...mission, id, level, waves, timeLimitSeconds,
    description: timeLimitSeconds ? `ผ่าน ${waves} เวฟภายในเวลาเล่น ${timeLimitSeconds} วินาที` : mission.description,
    nextLevelAt: levelThresholds[level] ?? null,
    hpScale: 0.8 * (1 + steps * 0.08), damageScale: 0.85 * (1 + steps * 0.04),
    rewardMoney: Math.round(mission.rewardMoney * payout),
    rewardDiamonds: Math.round(mission.rewardDiamonds * payout),
    scoreBase: Math.round(mission.scoreBase * payout),
  };
}

export function generateChallengeWave(session, wave) {
  const mission = getChallengeDefinition(session.id, session.level);
  const [walkers, runners, specialists] = formations[wave - 1];
  const counts = { ground_melee: walkers, swarm_fast: runners };
  counts[mission.specialist] = (counts[mission.specialist] || 0) + specialists;
  if (wave === mission.waves) counts.boss_ground = 1;
  return Object.entries(counts).filter(([, count]) => count > 0).map(([key, count]) => {
    const { type, attackMode } = ENEMY_BASE[key];
    const isBoss = key === "boss_ground";
    const stats = getEnemyStats(key, isBoss ? ENEMY_BASE.boss_ground.unlockWave : wave);
    return {
      ...stats, key, type, attackMode, count, isBoss, rewardWave: wave, rewardIsBoss: isBoss,
      hp: Math.round(stats.hp * mission.hpScale), damage: Math.round(stats.damage * mission.damageScale),
    };
  });
}
