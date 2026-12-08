// src/systems/api.js
//
// เกมนี้เปลี่ยนจาก server-authoritative (Express + Postgres) กลับมาเป็น local-only แล้ว
// (ดู README/AUDIT.md เดิมสำหรับที่มาของระบบ server — ตอนนี้ถูกถอดออกทั้งหมดเพื่อให้รันในเบราว์เซอร์/
// SPCK editor ได้ตรงๆ โดยไม่ต้องมี backend) ทุกฟังก์ชันในไฟล์นี้ยังคงชื่อ/รูปแบบ input-output เดิมทุก
// อย่าง (เพื่อไม่ต้องแก้โค้ดที่เรียกใช้ api.* ที่อื่นทั้งโปรเจกต์) แต่เปลี่ยนจาก "ยิง fetch ไป server" เป็น
// "คำนวณ+บันทึกลง localStorage ในเครื่องทันที" — ตรรกะแต่ละฟังก์ชันย้ายมาจาก backend/routes/*.js เดิม
// เกือบทั้งหมด (คงเงื่อนไข/สูตรคำนวณไว้เหมือนเดิมทุกจุด ตัดออกแค่ส่วนที่เกี่ยวกับ SQL/session/anti-cheat
// pacing check ที่ไม่มีความหมายอีกต่อไปเมื่อไม่มี network)
import { TOWER_TYPES, MAX_TOWER_LEVEL, canAttackAir } from "../data/towerTypes.js";
import { GACHA_POOLS, poolWeight } from "../data/gachaPools.js";
import { ENEMY_BASE, REWARD_CONFIG } from "../data/waveConfig.js";
import { EVOLVE_TREE } from "../data/evolveTree.js";
import { ACHIEVEMENTS, evaluateAchievement } from "../data/achievements.js";
import { DAILY_LOGIN_REWARDS, getDailyReward, getCycleDay } from "../data/dailyRewards.js";
import { selectDailyQuests, evaluateDailyQuest, emptyQuestProgress } from "../data/dailyQuests.js";
import { generateWave } from "./waveGenerator.js";
import { calcRewardByWave, calcExpFromReward, expToNextLevel } from "./waveScaling.js";
import { rollDiamondDrop } from "./dropSystem.js";
import { defaultTowerSkin, SKIN_DATABASE } from "../render/towerSkins/index.js";
import { ZOMBIE_TYPES, zombieSkinsFor, zombieLoadout } from "../render/zombieSkins/index.js";
import { MAP_THEMES } from "../render/mapThemes.js";

const ROW_KEY = "tvz_local_player";
const PLAYER_ID = 1; // ผู้เล่นในเครื่องคนเดียว ไม่มีระบบบัญชี/ล็อกอินอีกต่อไป

const defaultZombieLoadout = zombieLoadout();

function createDefaultRow() {
  return {
    id: PLAYER_ID,
    name: "Player",
    money: 100,
    diamonds: 0,
    wave: 1,
    best_wave: 1,
    run_best_wave: 1,
    air_supply_checked: false,
    air_supply_swap: false,
    supply_points: {},
    first_diamond_used: false,
    level: 1,
    exp: 0,
    total_money_earned: 0,
    total_zombies_killed: 0,
    total_play_time: 0,
    tower_inventory: { normal: 3 },
    placed_towers: [],
    skins: { unlocked: {}, equipped: {} },
    map_theme: { owned: ["default"], equipped: "default" },
    zombie_skin: { equipped: { ...defaultZombieLoadout } },
    active_wave: null,
    achievements: {},
    login_streak: 0,
    last_login_date: null,
    daily_quest_progress: emptyQuestProgress(),
    daily_quest_date: null,
    prestige_level: 0,
    prestige_bonus: { moneyMultiplier: 1 },
    challenge_session: null,
    challenge_best: {},
  };
}

function loadRow() {
  const raw = localStorage.getItem(ROW_KEY);
  if (!raw) {
    const row = createDefaultRow();
    saveRow(row);
    return row;
  }
  try {
    // merge กับ default กันเคสเซฟเก่าขาดฟิลด์ใหม่ที่เพิ่งเพิ่มทีหลัง
    const saved = JSON.parse(raw);
    const row = { ...createDefaultRow(), ...saved };
    row.tower_inventory ??= {};
    row.placed_towers ??= [];
    row.supply_points ??= {};
    if (ZOMBIE_TYPES.some(type => !row.zombie_skin?.equipped?.[type])) {
      row.zombie_skin = { equipped: zombieLoadout(row.zombie_skin?.equipped || {}) };
    }
    // Older saves only recorded the lifetime best. A previous Prestige starts a new run.
    row.run_best_wave = saved.run_best_wave ?? (row.prestige_level ? row.wave : Math.max(row.best_wave, row.wave));
    if (row.prestige_level && saved.prestige_bonus?.moneyMultiplier == null) {
      row.prestige_bonus = { moneyMultiplier: 1 + row.prestige_level * PRESTIGE_MONEY_BONUS_PER_LEVEL };
    }
    if (saved.first_diamond_used === undefined) {
      const diamondType = type => Boolean(TOWER_TYPES[type]?.diamondCost);
      row.first_diamond_used = Object.keys(row.tower_inventory).some(type => row.tower_inventory[type] > 0 && diamondType(type))
        || row.placed_towers.some(tower => diamondType(tower.type));
    }
    const session = row.challenge_session;
    if (session && !Number.isFinite(session.startedPlayTime)) {
      session.startedPlayTime = row.total_play_time - Math.max(0, (Date.now() - session.startedAt) / 1000 || 0);
    }
    return row;
  } catch {
    const row = createDefaultRow();
    saveRow(row);
    return row;
  }
}

function saveRow(row) {
  localStorage.setItem(ROW_KEY, JSON.stringify(row));
}

function apiError(message) {
  return new Error(message);
}

function getTodayDateStr() {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(fromStr, toStr) {
  const toUtcMs = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtcMs(toStr) - toUtcMs(fromStr)) / 86400000);
}

function normalizeDailyQuestProgress(row, todayStr) {
  if (row.daily_quest_date === todayStr && row.daily_quest_progress) {
    return row.daily_quest_progress;
  }
  return emptyQuestProgress();
}

function bumpQuestCount(progress, type, amount) {
  const counts = { ...(progress.counts || {}) };
  counts[type] = (counts[type] || 0) + amount;
  return { ...progress, counts };
}

const PRESTIGE_REQUIRED_WAVE = 100;
const PRESTIGE_MONEY_BONUS_PER_LEVEL = 0.05;
const PRESTIGE_START_MONEY = 100;

function getPrestigeMoneyMultiplier(row) {
  const stored = Number(row.prestige_bonus?.moneyMultiplier);
  if (Number.isFinite(stored) && stored >= 1) return stored;
  return 1 + (Number(row.prestige_level) || 0) * PRESTIGE_MONEY_BONUS_PER_LEVEL;
}

function addExpAndLevel(row, expGain) {
  let exp = Number(row.exp) + expGain;
  let level = row.level;
  while (exp >= expToNextLevel(level)) {
    exp -= expToNextLevel(level);
    level++;
  }
  row.exp = exp;
  row.level = level;
}

function towerSkinIds(type) {
  return (SKIN_DATABASE[type] || [defaultTowerSkin]).map(skin => skin.id);
}

// ----- สูตรป้อม (ย้ายมาจาก backend/data/towerFormulas.js) -----
function getMaxLevel(type) {
  const cfg = TOWER_TYPES[type];
  if (!cfg) return null;
  return cfg.maxLevel || MAX_TOWER_LEVEL;
}
function getUpgradeCost(type, level) {
  const cfg = TOWER_TYPES[type];
  if (!cfg) return null;
  if (cfg.diamondCost) {
    return { currency: "diamond", cost: Math.ceil(cfg.diamondCost * Math.pow(level, 1 / 10)) };
  }
  return { currency: "money", cost: Math.floor((cfg.cost / 2) * Math.pow(level, 1 / 10)) };
}

// ----- สูตรกาชา (ย้ายมาจาก backend/data/gachaFormulas.js) -----
function rollTower(pool) {
  const total = pool.towers.reduce((sum, type) => sum + poolWeight(pool, type), 0);
  let ticket = Math.random() * total;
  for (const type of pool.towers) {
    ticket -= poolWeight(pool, type);
    if (ticket < 0) return type;
  }
  return pool.towers.at(-1);
}

function issueAirSupply(row) {
  if (row.air_supply_checked || row.wave < ENEMY_BASE.air_melee.unlockWave) return false;
  row.air_supply_checked = true;
  const ownsAir = row.placed_towers.some(t => canAttackAir(t.type))
    || Object.entries(row.tower_inventory).some(([type, count]) => count > 0 && canAttackAir(type));
  if (ownsAir) return false;
  row.tower_inventory.rapid = (row.tower_inventory.rapid || 0) + 1;
  row.air_supply_swap = true;
  return true;
}

// ----- Challenge Mode (ย้ายมาจาก backend/routes/challenges.js) -----
const CHALLENGES = {
  one_tower: {
    id: "one_tower", name: "One Tower", description: "ใช้ป้อมได้เพียงชนิดเดียวตลอด Challenge",
    waves: 10, rewardMultiplier: 1.75, rewardMoney: 1000, rewardDiamonds: 5, scoreBase: 12000,
  },
  no_upgrade: {
    id: "no_upgrade", name: "No Upgrade", description: "ห้ามอัปเกรดป้อมระหว่าง Challenge",
    waves: 10, rewardMultiplier: 1.75, rewardMoney: 1200, rewardDiamonds: 5, scoreBase: 13000,
  },
  speedrun: {
    id: "speedrun", name: "Speedrun", description: "ผ่าน 10 เวฟภายใน 180 วินาที",
    waves: 10, rewardMultiplier: 2, rewardMoney: 1800, rewardDiamonds: 10, timeLimitSeconds: 180, scoreBase: 15000,
  },
};
function publicChallenge(c) {
  return {
    id: c.id, name: c.name, description: c.description, waves: c.waves,
    rewardMultiplier: c.rewardMultiplier, rewardMoney: c.rewardMoney, rewardDiamonds: c.rewardDiamonds,
    timeLimitSeconds: c.timeLimitSeconds || null, scoreBase: c.scoreBase,
  };
}
export function getChallengeDefinition(id) { return CHALLENGES[id] || null; }
function getActiveChallenge(row) {
  const s = row?.challenge_session;
  if (!s?.id) return null;
  return { definition: CHALLENGES[s.id] || null, session: s };
}

function killIncome(row, group, wave) {
  const boss = Boolean(group.rewardIsBoss);
  const base = calcRewardByWave(group.rewardWave ?? wave, boss);
  const challenge = getActiveChallenge(row)?.definition?.rewardMultiplier ?? 1;
  const money = Math.max(1, Math.floor(base * getPrestigeMoneyMultiplier(row) * challenge));
  return { money, diamonds: rollDiamondDrop(boss), exp: calcExpFromReward(money, boss) };
}

// ----- แปลง row เป็นรูปแบบที่ applyFullGameData() ฝั่ง client ใช้ (ย้ายมาจาก backend/playerState.js) -----
function toClientState(row) {
  return {
    money: Number(row.money),
    diamonds: Number(row.diamonds),
    wave: row.wave,
    totalPlayTime: row.total_play_time,
    totalZombiesKilled: Number(row.total_zombies_killed),
    towerInventory: row.tower_inventory,
    placedTowers: row.placed_towers,
    playerData: {
      name: row.name,
      level: row.level,
      exp: Number(row.exp),
      totalMoneyEarned: Number(row.total_money_earned),
      bestWave: row.best_wave,
      prestigeLevel: row.prestige_level || 0,
      prestigeBonus: row.prestige_bonus || { moneyMultiplier: 1 },
      challengeSession: row.challenge_session || null,
      challengeBest: row.challenge_best || {},
      airSupplySwap: row.air_supply_swap,
      supplyPoints: row.supply_points,
      firstDiamondUsed: row.first_diamond_used,
      // While cosmetics are free, availability comes from the catalog on every save version.
      skins: {
        unlocked: Object.fromEntries(Object.keys(TOWER_TYPES).map(type => [type, towerSkinIds(type)])),
        equipped: row.skins?.equipped || {},
      },
      mapTheme: { owned: [...MAP_THEMES], equipped: row.map_theme?.equipped || "default" },
      zombieSkin: {
        owned: Object.fromEntries(ZOMBIE_TYPES.map(type => [type, zombieSkinsFor(type)])),
        equipped: row.zombie_skin?.equipped || {},
      },
      settings: { sound: true, gameSpeed: 1 },
      loginStreak: row.login_streak,
      lastLoginDate: row.last_login_date || null,
    },
  };
}

export const api = {
  getState: async ({ restartWave = false } = {}) => {
    const row = loadRow();
    if (restartWave) row.active_wave = null;
    issueAirSupply(row);
    if (row.level === 1 && row.exp >= expToNextLevel(1)) addExpAndLevel(row, 0);
    saveRow(row);
    return toClientState(row);
  },

  renamePlayer: async name => {
    const trimmed = String(name).trim().slice(0, 16);
    if (!trimmed) throw apiError("กรุณาใส่ชื่อผู้เล่น");
    const row = loadRow();
    row.name = trimmed;
    saveRow(row);
    return toClientState(row);
  },

  heartbeat: async (deltaSeconds) => {
    const row = loadRow();
    const delta = Math.max(0, Math.min(30, Number(deltaSeconds) || 0));
    row.total_play_time = (row.total_play_time || 0) + delta;
    saveRow(row);
    return { ok: true };
  },

  startWave: async () => {
    const row = loadRow();
    const waveNumber = row.wave;
    const data = generateWave(waveNumber);
    row.active_wave = { wave: waveNumber, enemies: data.enemies, issuedAt: Date.now(), earned: { money: 0, diamonds: 0, exp: 0 } };
    saveRow(row);
    return { wave: waveNumber, enemies: data.enemies };
  },

  // เดิมไม่มีเมธอดนี้ใน api object เลย (บั๊กเดิม: scr/systems/zombieRuntime.js เรียก api.killZombie()
  // อยู่แล้วแต่ไฟล์นี้ไม่เคย export ให้) เพิ่มให้ตรงตามที่ backend/routes/wave.js (/wave/kill) เคยทำ
  killZombie: async (groupIndex) => {
    const row = loadRow();
    if (!row.active_wave) throw apiError("ไม่มีเวฟที่กำลังเล่นอยู่ กรุณาเริ่มเวฟใหม่");
    const activeWave = row.active_wave;
    const group = Number.isInteger(groupIndex) ? activeWave.enemies[groupIndex] : null;
    if (!group) throw apiError("groupIndex ไม่ถูกต้อง");
    if ((group.killed || 0) >= group.count) throw apiError("ซอมบี้กลุ่มนี้ถูกฆ่าครบจำนวนไปแล้ว");

    const { money: rewardMoney, diamonds: rewardDiamonds, exp: rewardExp } = killIncome(row, group, activeWave.wave);

    group.killed = (group.killed || 0) + 1;
    const earned = activeWave.earned ??= { money: 0, diamonds: 0, exp: 0 };
    earned.money += rewardMoney;
    earned.diamonds += rewardDiamonds;
    earned.exp += rewardExp;

    row.money = Number(row.money) + rewardMoney;
    row.diamonds = Number(row.diamonds) + rewardDiamonds;
    row.total_money_earned = Number(row.total_money_earned) + rewardMoney;
    row.total_zombies_killed = Number(row.total_zombies_killed) + 1;
    addExpAndLevel(row, rewardExp);

    const today = getTodayDateStr();
    let questProgress = normalizeDailyQuestProgress(row, today);
    questProgress = bumpQuestCount(questProgress, "kill", 1);
    questProgress = bumpQuestCount(questProgress, "money", rewardMoney);
    if (group.rewardIsBoss) questProgress = bumpQuestCount(questProgress, "boss", 1);
    row.daily_quest_progress = questProgress;
    row.daily_quest_date = today;

    saveRow(row);
    return { rewardMoney, rewardDiamonds, rewardExp, state: toClientState(row) };
  },

  completeWave: async () => {
    const row = loadRow();
    if (!row.active_wave) throw apiError("ไม่มีเวฟที่กำลังเล่นอยู่ กรุณาเริ่มเวฟใหม่");
    const activeWave = row.active_wave;

    let leftoverMoney = 0, leftoverDiamonds = 0, leftoverKilled = 0, leftoverExp = 0, leftoverBosses = 0;
    for (const e of activeWave.enemies) {
      const remaining = e.count - (e.killed || 0);
      for (let i = 0; i < remaining; i++) {
        const reward = killIncome(row, e, activeWave.wave);
        leftoverMoney += reward.money;
        leftoverDiamonds += reward.diamonds;
        leftoverExp += reward.exp;
        if (e.isBoss) leftoverBosses++;
        leftoverKilled++;
      }
      e.killed = e.count;
    }

    const newWave = activeWave.wave + 1;

    const waveLoot = {
      money: (activeWave.earned?.money || 0) + leftoverMoney,
      diamonds: (activeWave.earned?.diamonds || 0) + leftoverDiamonds,
      exp: (activeWave.earned?.exp || 0) + leftoverExp,
    };
    let firstClearDiamonds = 0;
    if (activeWave.wave >= row.best_wave && activeWave.enemies.some(enemy => enemy.isBoss)) {
      firstClearDiamonds = REWARD_CONFIG.firstBossDiamonds[activeWave.wave] ?? REWARD_CONFIG.laterBossDiamonds;
      leftoverDiamonds += firstClearDiamonds;
    }

    let challengeSession = row.challenge_session;
    let challengeCompleted = null;
    let challengeBest = row.challenge_best || {};
    if (challengeSession?.id) {
      const definition = getChallengeDefinition(challengeSession.id);
      if (definition) {
        const elapsedSeconds = Math.max(0, row.total_play_time - challengeSession.startedPlayTime);
        const nextCompleted = Number(challengeSession.wavesCompleted || 0) + 1;
        const expired = definition.timeLimitSeconds && elapsedSeconds > definition.timeLimitSeconds;
        if (expired) {
          challengeCompleted = { id: definition.id, success: false, reason: "หมดเวลา", wavesCompleted: nextCompleted, elapsedSeconds };
          challengeSession = null;
        } else if (nextCompleted >= definition.waves) {
          const score = Math.max(100, Math.round(definition.scoreBase - elapsedSeconds * 20));
          const previousBest = challengeBest[definition.id];
          const isNewBest = !previousBest
            || score > Number(previousBest.score)
            || (score === Number(previousBest.score) && elapsedSeconds < Number(previousBest.elapsedSeconds));
          if (isNewBest) {
            challengeBest = {
              ...challengeBest,
              [definition.id]: { score, elapsedSeconds: Number(elapsedSeconds.toFixed(2)), achievedAt: new Date().toISOString() },
            };
          }
          challengeCompleted = {
            id: definition.id, success: true, wavesCompleted: nextCompleted, elapsedSeconds, score, isNewBest,
            bestScore: isNewBest ? score : Number(previousBest.score),
            rewardMoney: definition.rewardMoney, rewardDiamonds: definition.rewardDiamonds,
          };
          challengeSession = null;
          leftoverMoney += definition.rewardMoney;
          leftoverDiamonds += definition.rewardDiamonds;
        } else {
          challengeSession = { ...challengeSession, wavesCompleted: nextCompleted };
        }
      } else {
        challengeSession = null;
      }
    }

    const nextWaveData = generateWave(newWave);
    const nextWavePreview = nextWaveData.enemies.map((e) => ({
      key: e.key, type: e.type, attackMode: e.attackMode, count: e.count, isBoss: e.isBoss, armored: e.armor > 0,
    }));

    row.money = Number(row.money) + leftoverMoney;
    row.diamonds = Number(row.diamonds) + leftoverDiamonds;
    row.total_money_earned = Number(row.total_money_earned) + leftoverMoney;
    row.total_zombies_killed = Number(row.total_zombies_killed) + leftoverKilled;
    row.wave = newWave;
    row.best_wave = Math.max(row.best_wave, newWave);
    row.run_best_wave = Math.max(row.run_best_wave, newWave);
    const airSupplyGranted = issueAirSupply(row);
    addExpAndLevel(row, leftoverExp);
    row.active_wave = null;
    row.challenge_session = challengeSession;
    row.challenge_best = challengeBest;

    const today = getTodayDateStr();
    let questProgress = normalizeDailyQuestProgress(row, today);
    questProgress = bumpQuestCount(questProgress, "wave", 1);
    if (leftoverKilled) questProgress = bumpQuestCount(questProgress, "kill", leftoverKilled);
    if (leftoverBosses) questProgress = bumpQuestCount(questProgress, "boss", leftoverBosses);
    if (leftoverMoney > 0) questProgress = bumpQuestCount(questProgress, "money", leftoverMoney);
    row.daily_quest_progress = questProgress;
    row.daily_quest_date = today;

    saveRow(row);

    return { rewardMoney: leftoverMoney, rewardDiamonds: leftoverDiamonds, rewardExp: leftoverExp, nextWavePreview, challengeCompleted, firstClearDiamonds, airSupplyGranted, waveLoot, state: toClientState(row) };
  },

  failWave: async () => {
    const row = loadRow();
    const newWave = Math.max(1, row.wave - 5);
    const challengeFailed = row.challenge_session ? { id: row.challenge_session.id, reason: "เวฟล้มเหลว" } : null;
    row.wave = newWave;
    row.active_wave = null;
    row.challenge_session = null;
    saveRow(row);
    return { state: toClientState(row), challengeFailed };
  },

  placeTower: async (type, slotIndex) => {
    const row = loadRow();
    if (!Object.hasOwn(TOWER_TYPES, type)) throw apiError("ไม่รู้จักป้อมชนิดนี้");
    if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= 10) throw apiError("ไม่พบช่องวางป้อม");
    const inventory = row.tower_inventory || {};
    const activeChallenge = getActiveChallenge(row);
    if (activeChallenge?.definition?.id === "one_tower") {
      const allowed = activeChallenge.session.allowedTowerType;
      if (allowed && allowed !== type) throw apiError("Challenge นี้ใช้ป้อมได้เพียงชนิดเดียว");
    }
    if (!(inventory[type] > 0)) throw apiError("ไม่มีป้อมชนิดนี้ในคลัง");
    const placedTowers = row.placed_towers || [];
    if (placedTowers.some(t => t.slotIndex === slotIndex)) throw apiError("ช่องนี้มีป้อมอยู่แล้ว");

    inventory[type] -= 1;
    if (canAttackAir(type)) row.air_supply_swap = false;
    placedTowers.push({ slotIndex, type, level: 1, totalInvest: 0 });

    if (row.challenge_session?.id === "one_tower" && !row.challenge_session.allowedTowerType) {
      row.challenge_session = { ...row.challenge_session, allowedTowerType: type };
    }
    row.tower_inventory = inventory;
    row.placed_towers = placedTowers;
    saveRow(row);
    return { state: toClientState(row) };
  },

  deployAirSupply: async (slotIndex) => {
    const row = loadRow();
    if (!row.air_supply_swap || !(row.tower_inventory.rapid > 0)) throw apiError("ใช้สิทธิ์วางป้อมเสบียงแล้ว");
    if (row.active_wave) throw apiError("สลับป้อมเสบียงได้ระหว่างเตรียมเวฟ");
    const tower = row.placed_towers.find(t => t.slotIndex === slotIndex);
    if (!tower || canAttackAir(tower.type)) throw apiError("เลือกช่องป้อมที่ยังยิงอากาศไม่ได้");
    const challenge = getActiveChallenge(row);
    if (challenge?.definition?.id === "one_tower" && challenge.session.allowedTowerType !== "rapid") {
      throw apiError("One Tower จำกัดชนิดป้อมที่ใช้");
    }
    // The one-time supply exchange returns both the tower and its original upgrade currency.
    row.tower_inventory[tower.type] = (row.tower_inventory[tower.type] || 0) + 1;
    const wallet = TOWER_TYPES[tower.type].diamondCost ? "diamonds" : "money";
    row[wallet] = Number(row[wallet]) + Number(tower.totalInvest || 0);
    row.tower_inventory.rapid--;
    Object.assign(tower, { type: "rapid", level: 1, totalInvest: 0 });
    row.air_supply_swap = false;
    saveRow(row);
    return { state: toClientState(row) };
  },

  upgradeTower: async (slotIndex) => {
    const row = loadRow();
    const activeChallenge = getActiveChallenge(row);
    if (activeChallenge?.definition?.id === "no_upgrade") throw apiError("Challenge No Upgrade ห้ามอัปเกรดป้อม");
    const placedTowers = row.placed_towers || [];
    const tower = placedTowers.find(t => t.slotIndex === slotIndex);
    if (!tower) throw apiError("ไม่พบป้อมในช่องนี้");
    const maxLevel = getMaxLevel(tower.type);
    if (tower.level >= maxLevel) throw apiError("เลเวลสูงสุดแล้ว");
    const costData = getUpgradeCost(tower.type, tower.level);
    if (costData.currency === "money" && row.money < costData.cost) throw apiError("เงินไม่พอ");
    if (costData.currency === "diamond" && row.diamonds < costData.cost) throw apiError("เพชรไม่พอ");

    tower.level += 1;
    tower.totalInvest += costData.cost;
    if (costData.currency === "money") row.money -= costData.cost; else row.diamonds -= costData.cost;
    row.placed_towers = placedTowers;
    saveRow(row);
    return { state: toClientState(row) };
  },

  sellTower: async (slotIndex) => {
    const row = loadRow();
    const placedTowers = row.placed_towers || [];
    const idx = placedTowers.findIndex(t => t.slotIndex === slotIndex);
    if (idx === -1) throw apiError("ไม่พบป้อมในช่องนี้");
    const [tower] = placedTowers.splice(idx, 1);
    const inventory = row.tower_inventory || {};
    inventory[tower.type] = (inventory[tower.type] || 0) + 1;
    row.tower_inventory = inventory;
    row.placed_towers = placedTowers;
    saveRow(row);
    return { state: toClientState(row) };
  },

  rollGacha: async (poolKey, amount, { swapFirstHealer = false } = {}) => {
    const row = loadRow();
    const pool_ = GACHA_POOLS[poolKey];
    if (!Object.hasOwn(GACHA_POOLS, poolKey)) throw apiError("ไม่พบตู้กาชานี้");
    const rollAmount = Number(amount);
    if (![1, 10].includes(rollAmount)) throw apiError("สุ่มได้แค่ 1 หรือ 10 ครั้งเท่านั้น");
    const totalCost = pool_.cost * rollAmount;
    if (pool_.currency === "money" && row.money < totalCost) throw apiError("เงินไม่พอ");
    if (pool_.currency === "diamond" && row.diamonds < totalCost) throw apiError("เพชรไม่พอ");

    const results = Array.from({ length: rollAmount }, () => rollTower(pool_));
    if (poolKey === "diamond" && !row.first_diamond_used) {
      if (swapFirstHealer && results[0] === "healer") results[0] = "diamond_cannon";
      row.first_diamond_used = true;
    }
    if (pool_.exchangeCost) {
      row.supply_points[poolKey] = (row.supply_points[poolKey] || 0) + rollAmount;
    }
    const inventory = row.tower_inventory || {};
    results.forEach(type => { inventory[type] = (inventory[type] || 0) + 1; });

    if (pool_.currency === "money") row.money -= totalCost; else row.diamonds -= totalCost;
    row.tower_inventory = inventory;

    const today = getTodayDateStr();
    let questProgress = normalizeDailyQuestProgress(row, today);
    questProgress = bumpQuestCount(questProgress, "gacha", rollAmount);
    row.daily_quest_progress = questProgress;
    row.daily_quest_date = today;

    saveRow(row);
    return { results, state: toClientState(row) };
  },

  exchangeTower: async (poolKey, type) => {
    const row = loadRow();
    const pool = GACHA_POOLS[poolKey];
    if (!pool?.exchangeCost || !pool.towers.includes(type)) throw apiError("ป้อมนี้แลกจากตู้นี้ไม่ได้");
    if (!(row.supply_points[poolKey] >= pool.exchangeCost)) throw apiError("แต้มสะสมของตู้นี้ไม่พอ");
    row.supply_points[poolKey] -= pool.exchangeCost;
    row.tower_inventory[type] = (row.tower_inventory[type] || 0) + 1;
    saveRow(row);
    return { state: toClientState(row) };
  },

  evolve: async (type, slotIndex = null) => {
    const row = loadRow();
    const data = EVOLVE_TREE[type];
    if (!Object.hasOwn(EVOLVE_TREE, type)) throw apiError("ป้อมนี้อีโวไม่ได้");
    const inventory = row.tower_inventory || {};
    const placed = slotIndex !== null;
    const need = placed ? data.need - 1 : data.need;
    if (!(inventory[type] >= need)) throw apiError(`ต้องมีป้อมชนิดนี้ในคลังอย่างน้อย ${need} ตัว`);
    if (placed) {
      const tower = row.placed_towers.find(t => t.slotIndex === slotIndex && t.type === type);
      if (!tower) throw apiError("ไม่พบป้อมหลักในช่องที่เลือก");
      const challengeId = getActiveChallenge(row)?.definition?.id;
      if (challengeId === "one_tower" || challengeId === "no_upgrade") {
        throw apiError("กติกา Challenge นี้จำกัดการอีโวป้อมบนสนาม");
      }
      tower.type = data.next;
    } else {
      inventory[data.next] = (inventory[data.next] || 0) + 1;
    }
    inventory[type] -= need;
    row.tower_inventory = inventory;
    saveRow(row);
    return { next: data.next, state: toClientState(row) };
  },

  equipTowerSkin: async (type, skinId) => {
    const row = loadRow();
    if (!Object.hasOwn(TOWER_TYPES, type)) throw apiError("ไม่รู้จักป้อมชนิดนี้");
    if (!towerSkinIds(type).includes(skinId)) throw apiError("ไม่มีสกินนี้สำหรับป้อมชนิดนี้");
    row.skins = { ...row.skins, equipped: { ...row.skins?.equipped, [type]: skinId } };
    saveRow(row);
    return { state: toClientState(row) };
  },

  equipMapTheme: async (theme) => {
    const row = loadRow();
    if (!MAP_THEMES.includes(theme)) throw apiError("ไม่รู้จักธีมนี้");
    row.map_theme = { ...row.map_theme, equipped: theme };
    saveRow(row);
    return { state: toClientState(row) };
  },

  equipZombieSkin: async (type, skinName) => {
    const row = loadRow();
    if (type === "boss_ground_melee" || type === "boss_air_melee") type = type.replace("_melee", "");
    if (!ZOMBIE_TYPES.includes(type)) throw apiError("ไม่รู้จักซอมบี้ชนิดนี้");
    if (!zombieSkinsFor(type).includes(skinName)) throw apiError("ไม่มีสกินนี้สำหรับซอมบี้ชนิดนี้");
    row.zombie_skin = { ...row.zombie_skin, equipped: { ...row.zombie_skin?.equipped, [type]: skinName } };
    saveRow(row);
    return { state: toClientState(row) };
  },

  getAchievements: async () => {
    const row = loadRow();
    const claimedMap = row.achievements || {};
    const achievements = ACHIEVEMENTS.map((def) => ({
      id: def.id, name: def.name, desc: def.desc, reward: def.reward,
      unlocked: evaluateAchievement(row, def), claimed: !!claimedMap[def.id],
    }));
    return { achievements };
  },

  claimAchievement: async (id) => {
    const row = loadRow();
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) throw apiError("ไม่รู้จักความสำเร็จนี้");
    const claimedMap = row.achievements || {};
    if (claimedMap[def.id]) throw apiError("รับรางวัลความสำเร็จนี้ไปแล้ว");
    if (!evaluateAchievement(row, def)) throw apiError("ยังไม่ปลดล็อกความสำเร็จนี้");
    const rewardMoney = def.reward.money || 0;
    const rewardDiamonds = def.reward.diamonds || 0;
    row.achievements = { ...claimedMap, [def.id]: true };
    row.money = Number(row.money) + rewardMoney;
    row.diamonds = Number(row.diamonds) + rewardDiamonds;
    row.total_money_earned = Number(row.total_money_earned) + rewardMoney;
    saveRow(row);
    return { rewardMoney, rewardDiamonds, state: toClientState(row) };
  },

  // ออฟไลน์: ไม่มีผู้เล่นคนอื่นให้เทียบอีกต่อไป โชว์แค่ตัวเองเป็นอันดับ 1 เสมอ
  // (ระบบ leaderboard ข้ามเครื่องต้องมี server ถึงจะทำได้จริง — รอไว้ค่อยทำตอนกลับมาทำออนไลน์)
  getLeaderboard: async (limit = 50) => {
    const row = loadRow();
    return { leaderboard: [{ rank: 1, name: row.name, bestWave: row.best_wave, level: row.level }] };
  },
  getMyRank: async () => {
    const row = loadRow();
    return { rank: 1, name: row.name, bestWave: row.best_wave, level: row.level };
  },

  claimDailyLogin: async () => {
    const row = loadRow();
    const today = getTodayDateStr();
    if (row.last_login_date === today) throw apiError("รับรางวัลล็อกอินวันนี้ไปแล้ว");
    const isConsecutive = !!row.last_login_date && daysBetween(row.last_login_date, today) === 1;
    const newStreak = isConsecutive ? row.login_streak + 1 : 1;
    const reward = getDailyReward(newStreak);
    const cycleDay = getCycleDay(newStreak);
    row.login_streak = newStreak;
    row.last_login_date = today;
    row.money = Number(row.money) + reward.money;
    row.diamonds = Number(row.diamonds) + reward.diamonds;
    row.total_money_earned = Number(row.total_money_earned) + reward.money;
    saveRow(row);
    return {
      rewardMoney: reward.money, rewardDiamonds: reward.diamonds,
      loginStreak: newStreak, cycleDay, cycleLength: DAILY_LOGIN_REWARDS.length,
      state: toClientState(row),
    };
  },

  getDailyQuests: async () => {
    const row = loadRow();
    const today = getTodayDateStr();
    const progress = normalizeDailyQuestProgress(row, today);
    const quests = selectDailyQuests(PLAYER_ID, today);
    return {
      date: today,
      quests: quests.map((def) => ({
        id: def.id, name: def.name, desc: def.desc, type: def.type, target: def.target, reward: def.reward,
        progress: Math.min(Number(progress.counts?.[def.type]) || 0, def.target),
        completed: evaluateDailyQuest(progress, def),
        claimed: !!progress.claimed?.includes(def.id),
      })),
    };
  },

  claimDailyQuest: async (id) => {
    const row = loadRow();
    const today = getTodayDateStr();
    const quests = selectDailyQuests(PLAYER_ID, today);
    const def = quests.find((q) => q.id === id);
    if (!def) throw apiError("ไม่พบเควสนี้ในชุดของวันนี้");
    const progress = normalizeDailyQuestProgress(row, today);
    if (progress.claimed?.includes(def.id)) throw apiError("รับรางวัลเควสนี้ไปแล้ว");
    if (!evaluateDailyQuest(progress, def)) throw apiError("ยังทำเควสนี้ไม่สำเร็จ");
    const rewardMoney = def.reward.money || 0;
    const rewardDiamonds = def.reward.diamonds || 0;
    row.daily_quest_progress = { ...progress, claimed: [...(progress.claimed || []), def.id] };
    row.daily_quest_date = today;
    row.money = Number(row.money) + rewardMoney;
    row.diamonds = Number(row.diamonds) + rewardDiamonds;
    row.total_money_earned = Number(row.total_money_earned) + rewardMoney;
    saveRow(row);
    return { rewardMoney, rewardDiamonds, state: toClientState(row) };
  },

  getPrestige: async () => {
    const row = loadRow();
    const level = Number(row.prestige_level) || 0;
    const moneyMultiplier = getPrestigeMoneyMultiplier(row);
    return { prestigeLevel: level, moneyMultiplier, runBestWave: row.run_best_wave, requiredBestWave: PRESTIGE_REQUIRED_WAVE, canPrestige: row.run_best_wave >= PRESTIGE_REQUIRED_WAVE };
  },

  prestige: async () => {
    const row = loadRow();
    if (row.active_wave) throw apiError("ต้องจบหรือแพ้เวฟที่กำลังเล่นอยู่ก่อนเกิดใหม่");
    if (row.run_best_wave < PRESTIGE_REQUIRED_WAVE) throw apiError(`รอบนี้ต้องไปถึงเวฟ ${PRESTIGE_REQUIRED_WAVE} ก่อนจึงจะเกิดใหม่ได้`);
    const nextLevel = (Number(row.prestige_level) || 0) + 1;
    const moneyMultiplier = 1 + nextLevel * PRESTIGE_MONEY_BONUS_PER_LEVEL;
    for (const tower of row.placed_towers) {
      row.tower_inventory[tower.type] = (row.tower_inventory[tower.type] || 0) + 1;
    }
    row.run_best_wave = 1;
    row.challenge_session = null;
    row.money = PRESTIGE_START_MONEY;
    row.wave = 1;
    row.placed_towers = [];
    row.active_wave = null;
    row.prestige_level = nextLevel;
    row.prestige_bonus = { moneyMultiplier };
    saveRow(row);
    return { prestigeLevel: nextLevel, moneyMultiplier, state: toClientState(row) };
  },

  getChallenges: async () => {
    const row = loadRow();
    const active = getActiveChallenge(row);
    return {
      challenges: Object.values(CHALLENGES).map(publicChallenge),
      active: active ? { ...active.session, definition: publicChallenge(active.definition) } : null,
    };
  },

  startChallenge: async (id) => {
    const row = loadRow();
    const definition = CHALLENGES[id];
    if (!definition) throw apiError("ไม่รู้จัก Challenge นี้");
    if (row.active_wave) throw apiError("ต้องอยู่ในช่วงพักก่อนเริ่ม Challenge");
    if (row.challenge_session) throw apiError("มี Challenge ที่กำลังเล่นอยู่แล้ว");
    const towers = Array.isArray(row.placed_towers) ? row.placed_towers : [];
    const types = [...new Set(towers.map(t => t.type))];
    if (id === "one_tower" && types.length > 1) throw apiError("One Tower ต้องมีป้อมอยู่เพียงชนิดเดียวก่อนเริ่ม");
    if (id === "no_upgrade" && towers.some(t => Number(t.level) > 1)) throw apiError("No Upgrade ต้องใช้ป้อมเลเวล 1 ก่อนเริ่ม");
    const session = { id, startedAt: Date.now(), startedPlayTime: row.total_play_time, wavesCompleted: 0, allowedTowerType: id === "one_tower" ? (types[0] || null) : null };
    row.challenge_session = session;
    saveRow(row);
    return { challenge: { ...session, definition: publicChallenge(definition) }, state: toClientState(row) };
  },

  abandonChallenge: async () => {
    const row = loadRow();
    if (!row.challenge_session) throw apiError("ไม่มี Challenge ที่กำลังเล่น");
    row.challenge_session = null;
    saveRow(row);
    return { state: toClientState(row) };
  },

  // ออฟไลน์: ไม่มีผู้เล่นคนอื่นให้เทียบอีกต่อไป โชว์เฉพาะสถิติตัวเองถ้ามี
  getChallengeLeaderboard: async (id, limit = 50) => {
    if (!CHALLENGES[id]) throw apiError("ไม่รู้จัก Challenge นี้");
    const row = loadRow();
    const best = row.challenge_best?.[id];
    const leaderboard = best
      ? [{ rank: 1, name: row.name, level: row.level, score: Number(best.score), elapsedSeconds: Number(best.elapsedSeconds), achievedAt: best.achievedAt || null }]
      : [];
    return { challengeId: id, leaderboard };
  },
  getMyChallengeLeaderboard: async (id) => {
    if (!CHALLENGES[id]) throw apiError("ไม่รู้จัก Challenge นี้");
    const row = loadRow();
    const best = row.challenge_best?.[id] || null;
    if (!best) return { challengeId: id, rank: null, best: null };
    return { challengeId: id, rank: 1, best };
  },
};
