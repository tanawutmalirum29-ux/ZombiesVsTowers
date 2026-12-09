import { TOWER_TYPES, MAX_TOWER_LEVEL } from "../data/towerTypes.js";
import { investmentAtLevel } from "../data/towerUpgrades.js";

export const ROW_KEY = "tvz_local_player";
export const BACKUP_KEY = "tvz_before_econ_b";
export const BALANCE_VERSION = 1;

function parseObject(raw) {
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function rowFromMirror(data) {
  const p = data.playerData || {};
  const fields = {
    balance_version: data.balanceVersion, name: p.name, money: data.money, diamonds: data.diamonds,
    wave: data.wave, best_wave: p.bestWave, level: p.level, exp: p.exp, total_money_earned: p.totalMoneyEarned,
    tower_inventory: data.towerInventory, placed_towers: data.placedTowers,
    total_play_time: data.totalPlayTime, total_zombies_killed: data.totalZombiesKilled,
    prestige_level: p.prestigeLevel, prestige_bonus: p.prestigeBonus, supply_points: p.supplyPoints,
    first_diamond_used: p.firstDiamondUsed, air_supply_swap: p.airSupplySwap,
    challenge_best: p.challengeBest, challenge_progress: p.challengeProgress,
    skins: p.skins, zombie_skin: p.zombieSkin, map_theme: p.mapTheme,
    login_streak: p.loginStreak, last_login_date: p.lastLoginDate,
    upgrade_credit: p.upgradeCredit, modules: p.modules,
  };
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value != null));
}

export function readSavedRow() {
  const primary = localStorage.getItem(ROW_KEY);
  if (primary !== null) {
    const row = parseObject(primary);
    if (row) return { raw: primary, saved: Array.isArray(row.placedTowers) ? rowFromMirror(row) : row };
    // Preserve unreadable bytes before recovering from the last readable client snapshot.
    if (localStorage.getItem("tvz_unreadable_player") === null) localStorage.setItem("tvz_unreadable_player", primary);
  }
  const raw = localStorage.getItem("tvz_fullsave");
  const mirror = parseObject(raw);
  return Array.isArray(mirror?.placedTowers) ? { raw, saved: rowFromMirror(mirror) } : null;
}

export function migrateBalance(row, raw) {
  if (localStorage.getItem(BACKUP_KEY) === null) localStorage.setItem(BACKUP_KEY, raw);
  for (const tower of row.placed_towers) {
    const cfg = TOWER_TYPES[tower?.type];
    if (!cfg) continue;
    tower.level = Math.max(1, Math.min(cfg.maxLevel || MAX_TOWER_LEVEL, Math.trunc(tower.level) || 1));
    if (cfg.growth === "diamond") {
      // Retain the level. Its gold-equivalent value can only fund future upgrades.
      tower.creditInvest = investmentAtLevel(tower.type, tower.level);
      tower.totalInvest = tower.creditInvest;
    } else if (tower.totalInvest == null) {
      // Early clients sometimes saved the level without the amount paid in the original gold curve.
      tower.totalInvest = 0;
      for (let level = 1; level < tower.level; level++) tower.totalInvest += Math.floor(cfg.cost / 2 * level ** .1);
    } else {
      tower.totalInvest = Number(tower.totalInvest) || 0;
    }
  }
  row.balance_version = BALANCE_VERSION;
}
