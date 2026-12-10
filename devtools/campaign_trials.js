// node devtools/campaign_trials.js [firstSeed=1] [seedCount=8] [lastWave=35] [maxAttempts=3]
//   [--diamond-healer-only] [--output=devtools/coin_bundle_relay_campaign_results.json]
// Sequential S2 accounts, one documented spending policy. Every acquisition,
// upgrade, reward and retry uses the local API; no grants or max-level shortcuts.
import fs from "node:fs";
import { parseArgs } from "node:util";
import "./headless_env.js";
import { api } from "../scr/systems/api.js";
import { state } from "../scr/core/state.js";
import { ACHIEVEMENTS } from "../scr/data/achievements.js";
import { TOWER_TYPES } from "../scr/data/towerTypes.js";
import { GACHA_POOLS, poolRollCost, availablePool, poolDistribution } from "../scr/data/gachaPools.js";
import { MODULES, MODULE_COST, moduleFits } from "../scr/data/modules.js";
import { EVOLVE_TREE } from "../scr/data/evolveTree.js";
import { upgradePrice } from "../scr/data/towerUpgrades.js";
import { setVFXEnabled } from "../scr/systems/vfxSystem.js";

const storage = new Map();
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
}});
storage.set("tvz_ach_notified", JSON.stringify(ACHIEVEMENTS.map(a => a.id)));
// Load the combat/runtime graph after the isolated store and notification baseline.
const { resetState, simulateField } = await import("./balance_sim.js");
const { applyFullGameData } = await import("../scr/systems/saveSystem.js");
const { moveTower } = await import("../scr/systems/towerSystem.js");
const { resetWave } = await import("../scr/systems/waveController.js");
setVFXEnabled(false);

// Keep two air specialists and at most two healers. Fill remaining slots by role.
const order = ["pomegranate_storm", "sharpshooter2_evo1", "diamond_cannon_evo1", "prism_cannon", "breacher",
  "storm", "executioner", "vanguard", "crusher", "healer", "sharpshooter2", "diamond_cannon", "barrier_relay", "pulse_relay", "artillery",
  "seismic", "flak", "lightning", "sharpshooter1", "gunner", "cryo", "coil", "sentinel", "soldier", "rapid", "normal"];
function rosterScore(type) {
  const exact = order.indexOf(type);
  if (exact >= 0) return order.length - exact;
  return rosterScore(type.replace(/_evo1$/, "")) + 1.5;
}

async function rollForTrial(poolKey, bestWave, amount = 1) {
  const seededRandom = Math.random;
  const override = diamondHealerOnly && poolKey === "diamond";
  try {
    // Consume the original ticket so all other RNG advances normally. This
    // stress case changes only diamond outcomes, never combat or gold rolls.
    if (override) {
      const { entries, total } = poolDistribution(availablePool(poolKey, bestWave));
      const i = entries.findIndex(entry => entry.type === "healer");
      if (i < 0 || entries[i].weight <= 0) throw new Error("Healer is not an eligible diamond outcome");
      const lower = entries.slice(0, i).reduce((sum, entry) => sum + entry.weight, 0);
      const ticket = (lower + entries[i].weight / 2) / total;
      Math.random = () => { seededRandom(); return ticket; };
    }
    const result = await api.rollGacha(poolKey, amount);
    if (override && result.results.some(type => type !== "healer")) {
      throw new Error("The diamond-only stress ticket no longer selects Healer");
    }
    return result;
  } finally { Math.random = seededRandom; }
}

async function plan(row) {
  const wave = row.wave;
  const preparationDraws = [];
  const draw = async (poolKey, amount = 1) => {
    const result = await rollForTrial(poolKey, row.playerData.bestWave, amount);
    preparationDraws.push({ pool: poolKey, results: result.results });
    return result.state;
  };
  while (row.diamonds >= 40 && row.playerData.bestWave > 20) row = await draw("diamond");
  // Choose a banner containing a missing role; acquisition remains independent random draws.
  const wants = [[7, "money_basic", "soldier", 2], [12, "money_mid", "sharpshooter1", 1],
    [16, "money_mid", "gunner", 2], [23, "money_mid", "lightning", 1], [30, "money_mid", "sharpshooter2", 1], [34, "money_high", "artillery", 1], [36, "money_high", "crusher", 1],
    [45, "money_high", "breacher", 1], [55, "money_high", "executioner", 1]];
  let pool = wave < 10 ? "money_basic" : wave < 36 ? "money_mid" : "money_high";
  for (const [after, banner, type, count] of wants) {
    const owned = (row.towerInventory[type] || 0) + (row.towerInventory[type + "_evo1"] || 0) + row.placedTowers.filter(t => t.type.replace(/_evo1$/, "") === type).length;
    if (wave < after || owned >= count) continue;
    if (GACHA_POOLS[banner].towers.includes(type)) pool = banner;
    break;
  }
  const price = GACHA_POOLS[pool].cost;
  const bundleCost = poolRollCost(GACHA_POOLS[pool], 10);
  const draws = wave === 1 ? 4 : 1;
  // Use a bundle only after the board is filled and sufficient upgrade funds remain.
  if (row.placedTowers.length === 10 && row.money >= bundleCost + price * 2 && wave >= 10) {
    row = await draw(pool, 10);
  } else {
    for (let n = 0; n < draws && row.money >= price; n++) row = await draw(pool);
  }
  for (const t of row.placedTowers) {
    if (row.towerInventory[t.type] >= EVOLVE_TREE[t.type]?.need - 1) row = (await api.evolve(t.type, t.slotIndex)).state;
  }
  const slots = [2, 1, 3, 6, 8, 0, 4, 7, 5, 9];
  for (const type of Object.keys(row.towerInventory).sort((a,b) => rosterScore(b) - rosterScore(a))) {
    while (row.towerInventory[type] > 0) {
      const count = row.placedTowers.filter(t => t.type === type).length;
      const role = TOWER_TYPES[type].target;
      if (count >= (role === "tower" ? 2 : 4)) break;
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
  const reserve = wave < 9 || wave >= 70 ? 0 : price;
  for (const t of [...row.placedTowers].sort((a,b) => rosterScore(b.type) - rosterScore(a.type))) {
    const max = TOWER_TYPES[t.type].maxLevel || 15;
    for (let level = t.level; level < max && row.money - reserve >= upgradePrice(t.type, level); level++) {
      row = (await api.upgradeTower(t.slotIndex)).state;
    }
    if (["crusher", "prism_cannon"].includes(t.type)) await api.setTowerTarget(t.slotIndex, "targetMode", "maxHpHigh");
    if (TOWER_TYPES[t.type].executeBonus) await api.setTowerTarget(t.slotIndex, "targetMode", "bossFirst");
  }
  const preferred = ["plating", "payload", "loader", "hunter", "optics"];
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
  // Put recovery support behind the central firing positions. These are normal
  // between-wave moves, preserving paid levels rather than creating new copies.
  const healers = state.towers.filter(t => t.isHealer);
  for (const [i, slot] of [6, 8].entries()) {
    if (healers[i] && healers[i].slot.index !== slot) await moveTower(healers[i].slot.index, slot);
  }
  return preparationDraws;
}

console.log("seed,wave,attempt,status,seconds,tower_deaths,gold,diamonds,placed,healer_grants,roster");
const { positionals, values } = parseArgs({ allowPositionals: true, options: {
  "diamond-healer-only": { type: "boolean", default: false },
  output: { type: "string" },
} });
if (positionals.length > 4) throw new Error("Expected at most four positional arguments");
const [firstSeed, seedCount, lastWave, maxAttempts] = [1, 8, 35, 3].map((fallback, index) => Number(positionals[index] ?? fallback));
if (![firstSeed, seedCount, lastWave, maxAttempts].every(value => Number.isSafeInteger(value) && value > 0)) {
  throw new Error("Seed, count, wave and attempt arguments must be positive integers");
}
const diamondHealerOnly = values["diamond-healer-only"];
const outputPath = values.output || new URL(diamondHealerOnly
  ? "./coin_bundle_relay_healer_stress_results.json"
  : "./coin_bundle_relay_campaign_results.json", import.meta.url);
const originalRandom = Math.random;
const report = {
  kind: "continuous_fresh_account_S2_campaign", firstSeed, seedCount, lastWave, maxAttempts,
  gachaRulesVersion: 1,
  diamondScenario: diamondHealerOnly ? "healer_only_stress" : "seeded_independent_draws",
  diamondOverride: diamondHealerOnly ? "Each diamond ticket uses the midpoint of Healer's currently unlocked interval after consuming the seeded ticket. Gold and combat use the original generator." : null,
  simulationStepSeconds: 1/60, observationCutoffSeconds: 300,
  rules: "Actual production S2, all-down loss, fixed-step combat; 300s is censored. Full repair in preparation after each outcome, as in the client.",
  economy: "Fresh 3 Normal copies and 100 gold; actual API random draws/evolutions/upgrades/modules, finite first-clear gems, free Healers after15/35. Every gacha draw is independent, with no exchanges, direct recruits or first-result swaps. No achievements, daily rewards, external gifts, unowned towers or free levels.",
  policy: "Four basic draws on wave1, then choose banners by missing roles; buy ten coin draws when a full board and reserve allow, otherwise one; no direct recruits; keep at most2 air specialists and2 healers; spend available surplus on stronger owned roles; retain kill gold on a real defeat and retry the same wave up to the configured count.",
  accounts: [], rows: [],
};
try {
for (let seed = firstSeed; seed < firstSeed + seedCount; seed++) {
  let n = seed;
  Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  storage.clear();
  storage.set("tvz_ach_notified", JSON.stringify(ACHIEVEMENTS.map(a => a.id)));
  resetState();
  let row = await api.getState();
  if (row.wave !== 1 || row.money !== 100) throw new Error("Trial did not start on a fresh account");
  let attempt = 1;
  let elapsedCombatSeconds = 0;
  let endStatus = "target_cleared";
  while (row.wave <= lastWave && attempt <= maxAttempts) {
    applyFullGameData(row);
    resetWave();
    const beforePlan = { gold: row.money, diamonds: row.diamonds };
    const gachaDraws = await plan(row);
    const planned = await api.getState();
    const wave = row.wave;
    await api.startWave();
    const result = simulateField(wave, { maxTime: 300 });
    let healerGrants = 0;
    if (result.cleared) {
      const completed = await api.completeWave();
      healerGrants = completed.healerSupplyGranted || 0;
      row = completed.state;
    } else {
      for (const [group, kills] of result.kills) {
        for (let i = 0; i < kills; i++) await api.killZombie(group);
      }
      // A measurement cutoff cannot invent an in-game defeat or pay clear rewards.
      if (result.status === "censored") {
        row = await api.getState();
        endStatus = "censored";
      } else row = (await api.failWave()).state;
    }
    const duration = result.elapsedSeconds ?? result.elapsed ?? result.time ?? result.clearTime ?? 300;
    elapsedCombatSeconds += duration;
    const record = { seed, wave, attempt, status: result.status, duration, elapsedCombatSeconds,
      towerDeaths: result.towerDeaths, healerGrants,
      gachaDraws,
      beforePlan, afterPlan: { gold: planned.money, diamonds: planned.diamonds },
      afterFight: { gold: row.money, diamonds: row.diamonds },
      netPrepGoldSpent: beforePlan.gold - planned.money,
      roster: planned.placedTowers, inventory: planned.towerInventory,
      healerSupplyClaims: row.playerData.healerSupplyClaims,
      bossAt60: result.atDeadline?.bossFraction ?? null,
    };
    report.rows.push(record);
    console.log([seed, wave, attempt, result.status, duration.toFixed(2), result.towerDeaths,
      row.money, row.diamonds, row.placedTowers.length, healerGrants,
      row.placedTowers.map(t => t.type + ":" + t.level).join(" ")].join(","));
    if (result.status === "censored") break;
    attempt = result.cleared ? 1 : attempt + 1;
  }
  if (attempt > maxAttempts) endStatus = "attempt_budget_exhausted";
  report.accounts.push({ seed, endStatus, nextWave: row.wave, clearedThrough: row.playerData.bestWave - 1,
    elapsedCombatSeconds, gold: row.money, diamonds: row.diamonds,
    healerSupplyClaims: row.playerData.healerSupplyClaims, roster: row.placedTowers,
  });
}
} finally { Math.random = originalRandom; }
fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));
