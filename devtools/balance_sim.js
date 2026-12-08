// devtools/balance_sim.js
// เครื่องมือทดสอบบาลานซ์แบบ headless (ไม่ shipped กับตัวเกม/ไม่ import โดยโค้ดเกมจริงที่ไหนเลย)
// ใช้วิธีเดียวกับที่ v2/v3 ใช้ตอนแก้บาลานซ์ (ดู GAME_DESIGN.md): import class จริงของเกม (Tower/Zombie/
// Bullet/ZombieProjectiles) มา "เล่นจริง" ในลูป headless แทนการคำนวณ HP/DPS รวมเฉยๆ ซึ่งพลาดปัจจัยสำคัญ
// อย่าง targeting/armor/chain-decay/ระยะยิง/เวลาเดินทางของศัตรู/จังหวะ spawn
//
// รัน: node devtools/balance_sim.js
//
// ทำไมไม่ import scr/systems/towerSystem.js ตรงๆ (applyTowerUpgrade จริง)?
// เพราะไฟล์นั้นลาก api.js (fetch เครือข่ายจริง) และ saveSystem.js มาด้วย ซึ่งไม่มี server ให้คุยด้วยใน
// สคริปต์นี้ สคริปต์นี้คัดลอกสูตร upgrade มาแค่ในไฟล์นี้ (คอมเมนต์กำกับตำแหน่งต้นฉบับไว้ให้เทียบได้)
// ส่วน entity ทั้งหมด (Tower/Zombie/Bullet/ZombieProjectiles) import ของจริงจาก scr/ ตรงๆ ไม่มีการเขียนซ้ำ

import { state, buildSlotLayout } from "../scr/core/state.js";
import { Tower, destroyTower } from "../scr/entities/Tower.js";
import { Zombie, setZombieMapConfig } from "../scr/entities/Zombie.js";
import { TOWER_TYPES, MAX_TOWER_LEVEL } from "../scr/data/towerTypes.js";
import { ENEMY_BASE } from "../scr/data/waveConfig.js";
import { generateWave, shuffleArray } from "../scr/systems/waveGenerator.js";
import { getEnemyStats } from "../scr/systems/waveScaling.js";

const DT = 1 / 60;
const WAVE_TIME_LIMIT = 60; // scr/core/state.js

// ===== คัดลอกจาก scr/systems/towerSystem.js::applyTowerUpgrade (ดูเหตุผลที่ไม่ import ตรงๆ ด้านบน) =====
function applyTowerUpgrade(tower) {
  const cfg = TOWER_TYPES[tower.type];
  const maxLevel = cfg.maxLevel || MAX_TOWER_LEVEL;
  if (tower.level >= maxLevel) return;

  if (tower.isHealer) {
    tower.level++;
    tower.healPercent += 0.0125;
    tower.cooldownMax = Math.max(1.5, tower.cooldownMax - 0.15);
    return;
  }

  tower.level++;
  const lvl = tower.level;
  const isDiamondTower = !!cfg.diamondCost;

  if (isDiamondTower) {
    tower.damage *= (lvl <= 5 ? 1.204 : 1.1075);
    tower.range += (lvl <= 5 ? 5.5 : 4.7);
    tower.aimRange = tower.range * 1.25;
    tower.maxHp *= (lvl <= 5 ? 1.158 : 1.1075);
    tower.hp = tower.maxHp;
    tower.cooldownMax *= (lvl <= 5 ? 0.968 : 0.975);
  } else {
    tower.damage *= (lvl <= 15 ? 1.0295 : 1.0471);
    tower.range += (lvl <= 15 ? 1.45 : 1.3);
    tower.aimRange = tower.range * 1.25;
    tower.maxHp *= (lvl <= 15 ? 1.029 : 1.035);
    tower.hp = tower.maxHp;
    tower.cooldownMax *= (lvl <= 15 ? 0.9925 : 0.9925);
  }
}

function maxOutTower(tower) {
  const maxLevel = tower.getMaxLevel();
  let guard = 0;
  while (tower.level < maxLevel && guard++ < 200) applyTowerUpgrade(tower);
}

// canvas ปลอมสำหรับ setZombieMapConfig (แค่ใช้ .width/.height เท่านั้น ดู Zombie.js)
setZombieMapConfig({ width: 1000, height: 800 });

function resetState() {
  state.zombies.length = 0;
  state.towers.length = 0;
  state.bullets.length = 0;
  state.zombieProjectiles.length = 0;
  state.focusedZombie = null;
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

// ระยะห่างเฉลี่ยของการ spawn ของจริง: setTimeout(spawnNext, getSpawnDelay()*300) หน่วยมิลลิวินาที
// getSpawnDelay() เดิม (waveController.js) คืนค่าเฉลี่ยประมาณ 0.75-1.5 * (0.4-1.2 สุ่ม) วินาทีเทียบเท่า
// ปัดเป็นค่าคงที่ประมาณกลางๆ ใช้แทนของจริงที่สุ่ม (พอสำหรับเทสบาลานซ์ ไม่ใช่เทสจังหวะ spawn โดยเฉพาะ)
const DEFAULT_SPAWN_INTERVAL = 0.35;

function buildEnemyQueue(wave, only) {
  let groups;
  if (only) {
    // only: [{key, count}] — บังคับใช้ศัตรูกลุ่มที่กำหนดเองสำหรับเทสจับคู่เฉพาะทาง (ข้าม generateWave()
    // เต็มรูปแบบ) ใช้ ENEMY_BASE + getEnemyStats() ตัวจริงเพื่อความถูกต้องของตัวเลข
    groups = only.map(o => {
      const stats = getEnemyStats(o.key, wave);
      const moveType = (o.key.startsWith("air") || o.key === "boss_air") ? "air" : "ground";
      return {
        type: moveType,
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

  const queue = [];
  groups.forEach(g => { for (let i = 0; i < g.count; i++) queue.push(g); });
  shuffleArray(queue);
  return queue;
}

// จำลอง 1 คลื่นศัตรู ให้ tower loadout ที่กำหนด แล้วดูว่า "เคลียร์ทันเวลา 60 วิ เหมือนเกมจริงไหม"
// (เกมจริงแพ้ตอน waveTimeLeft<=0 ไม่ใช่ตอนป้อมตายหมด — ป้อมตายแล้วฟื้นเองได้ใน ~10.6 วิ ดู Tower.js
function runSimulation(towerTypesList, wave, { only = null, maxTime = 90, maxLevel = true, spawnInterval = DEFAULT_SPAWN_INTERVAL } = {}) {
  resetState();
  placeTowers(towerTypesList, { maxLevel });

  const queue = buildEnemyQueue(wave, only);
  const total = queue.length;
  let spawned = 0;
  let spawnTimer = spawnInterval; // ตัวแรก spawn ทันทีเหมือนของจริง (spawnNext() เรียกทันทีตอนเริ่มเวฟ)

  let time = 0;
  let towerDeaths = 0;
  const wasDead = new Set();

  while (time < maxTime) {
    time += DT;
    spawnTimer += DT;

    while (spawnTimer >= spawnInterval && spawned < total) {
      const g = queue[spawned];
      const z = new Zombie(g.type, g.hp, g.speed, g.damage, 0, g.isBoss || false, g.attackMode || "melee", g.armor || 0, null, g.regenPercent || 0);
      state.zombies.push(z);
      spawned++;
      spawnTimer -= spawnInterval;
    }

    // ===== ป้อม (เหมือน gameLoop.js: update() แล้วเช็ค hp<=0 -> destroyTower ทันทีในลูปเดียวกัน) =====
    for (const t of state.towers) {
      t.update(DT);
      if (t.hp <= 0 && !t.destroying && !t.dead) destroyTower(t);
      if (t.dead && !wasDead.has(t)) { wasDead.add(t); towerDeaths++; }
      if (!t.dead && wasDead.has(t)) wasDead.delete(t);
    }

    // ===== ซอมบี้ (เหมือน zombieRuntime.updateZombies แต่ตัดเครดิตเงิน/exp/UI ที่ไม่กระทบผลทดสอบออก) =====
    for (let i = state.zombies.length - 1; i >= 0; i--) {
      const z = state.zombies[i];
      if (z.isBoss && !z.dead) {
        if (z.bossPhase === 1 && z.hp <= z.maxHp * 0.5) { z.bossPhase = 2; z.speedMult = 1.25; z.updateSpeed(); }
        else if (z.bossPhase === 2 && z.hp <= z.maxHp * 0.2) { z.bossPhase = 3; z.speedMult = 1.5; z.updateSpeed(); z.attackDamage *= 1.3; }
      }
      if (z.dead) { state.zombies.splice(i, 1); continue; }
      z.update(DT);
      if (z.hp <= 0 && !z.dead) z.dead = true;
    }

    for (let i = state.zombieProjectiles.length - 1; i >= 0; i--) {
      const p = state.zombieProjectiles[i];
      p.update(DT);
      if (p.hit) state.zombieProjectiles.splice(i, 1);
    }

    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      b.update(DT);
      if (b.hit) state.bullets.splice(i, 1);
    }

    if (spawned >= total && state.zombies.length === 0) {
      return { cleared: true, clearTime: time, towerDeaths, timedOut: false };
    }
  }

  return { cleared: false, clearTime: null, towerDeaths, timedOut: true, remaining: state.zombies.length, spawned, total };
}

export { applyTowerUpgrade, maxOutTower, placeTowers, resetState, runSimulation, buildEnemyQueue, WAVE_TIME_LIMIT };
