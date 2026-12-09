// devtools/balance_sim.js
// เครื่องมือทดสอบบาลานซ์แบบ headless (ไม่ shipped กับตัวเกม/ไม่ import โดยโค้ดเกมจริงที่ไหนเลย)
// ใช้วิธีเดียวกับที่ v2/v3 ใช้ตอนแก้บาลานซ์ (ดู GAME_DESIGN.md): import class จริงของเกม (Tower/Zombie/
// Bullet/ZombieProjectiles) มา "เล่นจริง" ในลูป headless แทนการคำนวณ HP/DPS รวมเฉยๆ ซึ่งพลาดปัจจัยสำคัญ
// อย่าง targeting/armor/chain-decay/ระยะยิง/เวลาเดินทางของศัตรู/จังหวะ spawn
//
// รัน: node devtools/balance_sim.js
//
import { readFile } from "node:fs/promises";
import { loadZombieAttackManifest } from "../scr/render/zombieAttacks.js";
import { updateProjectiles, updateZombies } from "../scr/systems/combatStep.js";
import { state, buildSlotLayout, WAVE_TIME_LIMIT, OVERTIME_SECONDS, canEnterOvertime } from "../scr/core/state.js";
import { Tower, destroyTower } from "../scr/entities/Tower.js";
import { Zombie, setZombieMapConfig } from "../scr/entities/Zombie.js";
import { applyTowerUpgrade } from "../scr/data/towerUpgrades.js";
import { ENEMY_BASE } from "../scr/data/waveConfig.js";
import { generateWave, buildSpawnSchedule } from "../scr/systems/waveGenerator.js";
import { getEnemyStats } from "../scr/systems/waveScaling.js";

const DT = 1 / 60;

// Enemy hits are timed by the same animation manifest used by the browser.
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async url => new Response(await readFile(url));
  await loadZombieAttackManifest();
} finally {
  globalThis.fetch = originalFetch;
}

function maxOutTower(tower) {
  const maxLevel = tower.getMaxLevel();
  let guard = 0;
  while (tower.level < maxLevel && guard++ < 200) applyTowerUpgrade(tower);
}

// canvas ปลอมสำหรับ setZombieMapConfig (แค่ใช้ .width/.height เท่านั้น ดู Zombie.js)
setZombieMapConfig({ width: 400, height: 775 });

function resetState() {
  state.zombies.length = 0;
  state.towers.length = 0;
  state.bullets.length = 0;
  state.zombieProjectiles.length = 0;
  state.focusedZombie = null;
  state.effects.damage.length = 0;
}

function placeTowers(typesList, { maxLevel = true } = {}) {
  const slots = buildSlotLayout();
  const towers = [];
  typesList.forEach((type, i) => {
    const slot = slots[i % slots.length];
    const t = new Tower(slot.x, slot.y, type);
    if (maxLevel) maxOutTower(t);
    // slot ปลอม (ของจริง Tower.js เช็คแค่ slot && !slot.respawning) — ไม่ต้องมี x/y/occupied ครบตาม
    // buildSlotLayout() จริงเพราะ sim นี้ไม่ได้ render/วางป้อมใหม่ทับ slot เดิม
    t.slot = { index: slot.index, respawning: false };
    towers.push(t);
    state.towers.push(t);
  });
  return towers;
}

function enemySchedule(wave, only) {
  let groups;
  if (only) {
    // only: [{key, count}] — บังคับใช้ศัตรูกลุ่มที่กำหนดเองสำหรับเทสจับคู่เฉพาะทาง (ข้าม generateWave()
    // เต็มรูปแบบ) ใช้ ENEMY_BASE + getEnemyStats() ตัวจริงเพื่อความถูกต้องของตัวเลข
    groups = only.map(o => {
      const stats = getEnemyStats(o.key, wave);
      const moveType = (o.key.startsWith("air") || o.key === "boss_air") ? "air" : "ground";
      return {
        key: o.key, type: moveType,
        attackMode: o.attackMode,
        count: o.count,
        hp: stats.hp, speed: stats.speed, damage: stats.damage, armor: stats.armor,
        regenPercent: stats.regenPercent,
        isBoss: false,
      };
    });
  } else {
    groups = generateWave(wave).enemies;
  }

  return buildSpawnSchedule(wave, groups);
}

function buildEnemyQueue(wave, only) {
  return enemySchedule(wave, only).map(entry => entry.enemy);
}

// จำลอง 1 คลื่นศัตรู ให้ tower loadout ที่กำหนด แล้วดูว่า "เคลียร์ทันเวลา 60 วิ เหมือนเกมจริงไหม"
// (เกมจริงแพ้ตอน waveTimeLeft<=0 ไม่ใช่ตอนป้อมตายหมด — ป้อมตายแล้วฟื้นเองได้ใน ~10.6 วิ ดู Tower.js
function runSimulation(towerTypesList, wave, options = {}) {
  resetState();
  placeTowers(towerTypesList, options);
  return simulateField(wave, options);
}

// Keep existing towers, health, rebuilds and cooldowns for continuous campaign runs.
export function simulateField(wave, { only = null, maxTime = null, spawnInterval = null } = {}) {
  let deadline = maxTime ?? WAVE_TIME_LIMIT;
  const queue = enemySchedule(wave, only);
  if (spawnInterval != null) queue.forEach((entry, index) => { entry.at = index * spawnInterval; });
  const total = queue.length;
  let spawned = 0;
  let atDeadline = null;
  state.waveTowerDeaths = 0;
  const kills = new Map();
  for (let frame = 1; frame <= Math.round(deadline / DT); frame++) {
    const time = frame * DT;
    while (spawned < total && queue[spawned].at <= time + 1e-9) {
      const { enemy: g, groupIndex } = queue[spawned++];
      state.zombies.push(new Zombie(g.type, g.hp, g.speed, g.damage, 0, Boolean(g.isBoss),
        g.attackMode, g.armor, groupIndex, g.regenPercent || 0, g.key));
    }
    for (const t of state.towers) {
      t.update(DT);
      if (t.hp <= 0 && !t.destroying && !t.dead) destroyTower(t);
    }
    updateZombies(DT);
    updateProjectiles(DT);
    for (let i = state.zombies.length - 1; i >= 0; i--) {
      const z = state.zombies[i];
      if (z.hp > 0 && !z.dead) continue;
      kills.set(z.groupIndex, (kills.get(z.groupIndex) || 0) + 1);
      state.zombies.splice(i, 1);
    }
    state.effects.damage.length = 0;
    state.effects.blood.length = 0;
    state.effects.stains.length = 0;
    if (spawned === total && !state.zombies.length) {
      return { cleared: true, clearTime: time, towerDeaths: state.waveTowerDeaths, timedOut: false, atDeadline, kills };
    }
    if (frame === Math.round(WAVE_TIME_LIMIT / DT)) {
      if (maxTime == null && canEnterOvertime(total - spawned, state.zombies)) deadline += OVERTIME_SECONDS;
      const boss = state.zombies.find(z => z.isBoss);
      atDeadline = { enemies: state.zombies.length, bossFraction: boss ? boss.hp / boss.maxHp : null, towerDeaths: state.waveTowerDeaths };
    }
  }
  return { cleared: false, clearTime: null, towerDeaths: state.waveTowerDeaths, timedOut: true,
    remaining: state.zombies.length, spawned, total, atDeadline, kills };
}

export { applyTowerUpgrade, maxOutTower, placeTowers, resetState, runSimulation, buildEnemyQueue, WAVE_TIME_LIMIT };
