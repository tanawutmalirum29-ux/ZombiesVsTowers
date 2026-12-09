// node devtools/campaign_trials.js > campaign.csv
// Sequential campaigns, one basic spending policy. All acquisitions and prices use the local API.
import { api } from "../scr/systems/api.js";
import { state } from "../scr/core/state.js";
import { ACHIEVEMENTS } from "../scr/data/achievements.js";
import { TOWER_TYPES } from "../scr/data/towerTypes.js";
import { MODULES, MODULE_COST, moduleFits } from "../scr/data/modules.js";
import { EVOLVE_TREE } from "../scr/data/evolveTree.js";
import { upgradePrice } from "../scr/data/towerUpgrades.js";
import { setVFXEnabled } from "../scr/systems/vfxSystem.js";
import { resetState, simulateField } from "./balance_sim.js";

const storage = new Map();
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
}});
storage.set("tvz_ach_notified", JSON.stringify(ACHIEVEMENTS.map(a => a.id)));
const { applyFullGameData } = await import("../scr/systems/saveSystem.js");
const { moveTower } = await import("../scr/systems/towerSystem.js");
const { resetWave } = await import("../scr/systems/waveController.js");
setVFXEnabled(false);

// Keep two air specialists and one healer at most. Fill remaining slots by role.
const order = ["pomegranate_storm", "sharpshooter2_evo1", "diamond_cannon_evo1", "prism_cannon", "breacher",
  "storm", "executioner", "vanguard", "crusher", "healer", "sharpshooter2", "diamond_cannon", "artillery",
  "seismic", "flak", "lightning", "sharpshooter1", "gunner", "cryo", "coil", "sentinel", "soldier", "rapid", "normal"];
function rosterScore(type) {
  const exact = order.indexOf(type);
  if (exact >= 0) return order.length - exact;
  return rosterScore(type.replace(/_evo1$/, "")) + 1.5;
}

async function plan(row) {
  const wave = row.wave;
  while (row.diamonds >= 40 && row.playerData.bestWave > 20) row = (await api.rollGacha("diamond", 1, { swapFirstHealer: true })).state;
  if (row.playerData.supplyPoints.diamond >= 5) row = (await api.exchangeTower("diamond", "pomegranate_storm")).state;
  // Choose a ground damage dealer and an air counter with gold before chasing upgrades.
  const wants = [[7, "money_basic", "soldier", 2], [12, "money_mid", "sharpshooter1", 1],
    [16, "money_mid", "gunner", 2], [23, "money_mid", "lightning", 1], [30, "money_mid", "sharpshooter2", 1], [34, "money_high", "artillery", 1], [36, "money_high", "crusher", 1],
    [45, "money_high", "breacher", 1], [55, "money_high", "executioner", 1]];
  let saving = false;
  for (const [after, banner, type, count] of wants) {
    const owned = (row.towerInventory[type] || 0) + (row.towerInventory[type + "_evo1"] || 0) + row.placedTowers.filter(t => t.type.replace(/_evo1$/, "") === type).length;
    if (wave < after || owned >= count) continue;
    if (row.money >= TOWER_TYPES[type].cost) row = (await api.recruitTower(banner, type)).state;
    else saving = true;
    break;
  }
  const pool = wave < 10 ? "money_basic" : wave < 36 ? "money_mid" : "money_high";
  const draws = wave === 1 ? 4 : 1;
  const price = { money_basic: 25, money_mid: 300, money_high: 2600 }[pool];
  for (let n = 0; !saving && n < draws && row.money >= price; n++) row = (await api.rollGacha(pool, 1)).state;
  for (const t of row.placedTowers) {
    if (row.towerInventory[t.type] >= EVOLVE_TREE[t.type]?.need - 1) row = (await api.evolve(t.type, t.slotIndex)).state;
  }
  const slots = [2, 1, 3, 6, 8, 0, 4, 7, 5, 9];
  for (const type of Object.keys(row.towerInventory).sort((a,b) => rosterScore(b) - rosterScore(a))) {
    while (row.towerInventory[type] > 0) {
      const count = row.placedTowers.filter(t => t.type === type).length;
      const role = TOWER_TYPES[type].target;
      if (count >= (role === "tower" ? 1 : 4)) break;
      const air = row.placedTowers.filter(t => TOWER_TYPES[t.type].target === "air");
      const replacingAir = role === "air" && air.length >= 2;
      let slot = slots.find(index => row.placedTowers.every(t => t.slotIndex !== index));
      if (slot == null || replacingAir) {
        const available = replacingAir ? air : row.placedTowers;
        const weakest = [...available].sort((a,b) => rosterScore(a.type) - rosterScore(b.type))[0];
        if (rosterScore(type) <= rosterScore(weakest.type)) break;
        slot = weakest.slotIndex;
        row = (await api.sellTower(slot)).state;
      }
      row = (await api.placeTower(type, slot)).state;
    }
  }
  // Keep a reserve for the next banner. Give affordable upgrades to the strongest roles first.
  const reserve = saving ? row.money : wave < 9 || wave >= 70 ? 0 : price;
  for (const t of [...row.placedTowers].sort((a,b) => rosterScore(b.type) - rosterScore(a.type))) {
    const max = TOWER_TYPES[t.type].maxLevel || 15;
    for (let level = t.level; level < max && row.money - reserve >= upgradePrice(t.type, level); level++) {
      row = (await api.upgradeTower(t.slotIndex)).state;
    }
    if (["crusher", "prism_cannon"].includes(t.type)) await api.setTowerTarget(t.slotIndex, "targetMode", "maxHpHigh");
    if (TOWER_TYPES[t.type].executeBonus) await api.setTowerTarget(t.slotIndex, "targetMode", "bossFirst");
  }
  const preferred = ["plating", "payload", "loader", "hunter", "optics", "repair"];
  for (const offer of row.playerData.modules.offers) {
    const id = preferred.find(id => offer.choices.includes(id));
    row = (await api.claimBossModule(offer.wave, id)).state;
  }
  while (row.playerData.modules.parts >= MODULE_COST.craft) {
    const id = row.placedTowers.some(t => !t.modules?.attack) ? "payload" : "plating";
    row = (await api.craftModule(id)).state;
  }
  for (const tower of [...row.placedTowers].sort((a,b) => rosterScore(b.type) - rosterScore(a.type))) {
    for (const slot of ["attack", "utility"]) {
      if (tower.modules?.[slot]) continue;
      const id = preferred.find(id => row.playerData.modules.stock[id] && moduleFits(tower.type, slot, id));
      if (id) row = (await api.equipModule(tower.slotIndex, MODULES[id].slot, id)).state;
    }
  }
  applyFullGameData(await api.getState());
  // Ranged enemies stop short of the front line. Put ground-capable guns where they can reach.
  if (wave >= 30) {
    const front = state.towers.filter(t => t.targetType === "both" || t.targetType === "ground")
      .sort((a,b) => (b.damage / b.cooldownMax * b.range) - (a.damage / a.cooldownMax * a.range)).slice(0, 3);
    for (const [i, slot] of [2, 1, 3].entries()) {
      if (front[i] && front[i].slot.index !== slot) await moveTower(front[i].slot.index, slot);
    }
  }
}

console.log("seed,wave,attempt,cleared,seconds,tower_deaths,gold,diamonds,banked_points,placed,boss_fraction_at_60,roster");
const firstSeed = Number(process.argv[2] || 1);
const seedCount = Number(process.argv[3] || 8);
for (let seed = firstSeed; seed < firstSeed + seedCount; seed++) {
  let n = seed;
  Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  storage.clear();
  resetState();
  let row = await api.getState();
  if (row.wave !== 1 || row.money !== 100) throw new Error("Trial did not start on a fresh account");
  let attempt = 1;
  while (row.wave <= 150 && attempt <= 3) {
    await plan(row);
    const wave = row.wave;
    await api.startWave();
    const result = simulateField(wave);
    if (result.cleared) {
      row = (await api.completeWave()).state;
    } else {
      for (const [group, kills] of result.kills) {
        for (let i = 0; i < kills; i++) await api.killZombie(group);
      }
      row = (await api.failWave()).state;
      resetWave();
    }
    console.log([seed, wave, attempt, Number(result.cleared), result.clearTime?.toFixed(2), result.towerDeaths,
      row.money, row.diamonds, row.playerData.supplyPoints.diamond || 0, row.placedTowers.length, result.atDeadline?.bossFraction?.toFixed(3),
      row.placedTowers.map(t => t.type + ":" + t.level).join(" ")].join(","));
    attempt = result.cleared ? 1 : attempt + 1;
    // In the normal three-second preparation break the client advances tower rebuilds.
    if (result.cleared && wave % 10 !== 0) {
      for (let step = 0; step < 180; step++) for (const tower of state.towers) tower.update(1 / 60);
    }
  }
}
