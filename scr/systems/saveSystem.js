import { state } from "../core/state.js";
import { pendingPlayTime } from "../core/playTime.js";
import { playerData, setPlayerData, ensurePlayerDataShape } from "./playerData.js";
import { Tower } from "../entities/Tower.js";
import { TOWER_TYPES, MAX_TOWER_LEVEL } from "../data/towerTypes.js";
import { EVOLVE_TREE } from "../data/evolveTree.js";
import { applyTowerUpgrade } from "./towerSystem.js";
import { checkNewlyUnlockedAchievements } from "./achievementSystem.js";
import { updateUI } from "../ui/hud.js";

export function getFullGameData() {
  return {
    playerData, money: state.money, diamonds: state.diamonds, wave: state.wave,
    towerInventory: state.towerInventory, totalPlayTime: state.totalPlayTime,
    totalZombiesKilled: state.totalZombiesKilled,
    placedTowers: state.towers.map(tower => ({
      slotIndex: tower.slot.index, type: tower.type, level: tower.level, totalInvest: tower.totalInvest,
    })),
  };
}

function reconcileTowers(savedTowers) {
  const previous = new Map(state.towers.map(t => [t.slot.index, t]));
  const selected = state.selectedTower;
  state.towers.length = 0;
  for (const slot of state.buildSlots) {
    slot.occupied = false;
    slot.towerRef = null;
  }
  for (const saved of savedTowers) {
    const slot = state.buildSlots[saved?.slotIndex];
    const config = TOWER_TYPES[saved?.type];
    if (!slot || slot.occupied || !config) continue;
    const level = Math.min(config.maxLevel || MAX_TOWER_LEVEL, Math.max(1, Number(saved.level) || 1));
    let tower = previous.get(slot.index);
    if (tower && EVOLVE_TREE[tower.type]?.next === saved.type && tower.level === level) {
      // Retain the instance targeted by live zombies and projectiles, including its respawn timer.
      const previousConfig = TOWER_TYPES[tower.type];
      tower.damage *= config.damage / previousConfig.damage;
      const hpRatio = config.hp / previousConfig.hp;
      tower.hp *= hpRatio;
      tower.maxHp *= hpRatio;
      tower.type = saved.type;
    }
    if (!tower || tower.type !== saved.type || tower.level > level) {
      tower = new Tower(slot.x, slot.y, saved.type);
    }
    // Keep live HP, targets and cooldowns when a purchase only changes the wallet.
    while (tower.level < level) applyTowerUpgrade(tower);
    tower.totalInvest = saved.totalInvest || 0;
    tower.slot = slot;
    slot.occupied = true;
    slot.towerRef = tower;
    state.towers.push(tower);
  }
  if (selected) state.selectedTower = selected.slot?.towerRef || null;
}

export function applyFullGameData(data, onApplied) {
  if (!data) return;
  state.challengeSession = data.playerData?.challengeSession || null;
  if (!state.challengeSession && data.playerData) setPlayerData(data.playerData);
  ensurePlayerDataShape();
  if (Number.isFinite(data.money)) state.money = state.confirmedMoney = data.money;
  if (Number.isFinite(data.diamonds)) state.diamonds = state.confirmedDiamonds = data.diamonds;
  if (Number.isFinite(data.wave)) state.wave = data.wave;
  state.totalPlayTime = (data.totalPlayTime || 0) + pendingPlayTime();
  state.totalZombiesKilled = data.totalZombiesKilled || 0;
  if (data.towerInventory) state.towerInventory = { ...data.towerInventory };
  if (Array.isArray(data.placedTowers)) reconcileTowers(data.placedTowers);
  if (!state.challengeSession) checkNewlyUnlockedAchievements();
  updateUI();
  onApplied?.();
}
export function saveGame() {
  if (state.challengeSession) return;
  localStorage.setItem("tvz_fullsave", JSON.stringify(getFullGameData()));
}
export function loadGame(onApplied) {
  const raw = localStorage.getItem("tvz_fullsave");
  if (raw) applyFullGameData(JSON.parse(raw), onApplied);
}
