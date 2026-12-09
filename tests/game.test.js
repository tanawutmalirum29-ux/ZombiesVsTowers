import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { api } from "../scr/systems/api.js";
import { state, buildSlotLayout } from "../scr/core/state.js";
import { challengeLevelFor, getChallengeDefinition, generateChallengeWave } from "../scr/data/challenges.js";
import { GACHA_POOLS } from "../scr/data/gachaPools.js";
import { TOWER_TYPES } from "../scr/data/towerTypes.js";
import { ENEMY_BASE } from "../scr/data/waveConfig.js";
import { getPlayerRank, getPlayerRankCatalog } from "../scr/data/playerRanks.js";
import { Bullet, LightningBullet } from "../scr/entities/Bullet.js";

const saved = new Map();
Object.defineProperty(globalThis, "localStorage", { value: {
  getItem: key => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, String(value)),
  removeItem: key => saved.delete(key),
}});
const { applyFullGameData } = await import("../scr/systems/saveSystem.js");
const { flushPlayTime, recordPlayTime } = await import("../scr/core/playTime.js");

beforeEach(() => {
  flushPlayTime();
  saved.clear();
  state.towers = [];
  state.zombies = [];
  state.selectedTower = null;
  state.buildSlots = buildSlotLayout();
});

test("placing and upgrading a second tower preserves the first tower's live state", async () => {
  applyFullGameData((await api.placeTower("normal", 0)).state);
  const first = state.towers[0];
  first.hp = 17;
  first.cooldown = 0.4;
  first.targetMode = "nearest";
  applyFullGameData((await api.placeTower("normal", 1)).state);
  applyFullGameData((await api.upgradeTower(1)).state);
  assert.equal(state.towers[0], first);
  assert.equal(first.hp, 17);
  assert.equal(first.cooldown, 0.4);
  assert.equal(first.targetMode, "nearest");
  assert.equal(state.towers[1].level, 2);
  await assert.rejects(api.placeTower("normal", 1));
  await assert.rejects(api.placeTower("normal", 10));
  assert.equal((await api.getState()).towerInventory.normal, 1);
});

test("gacha debits once and rejects an unaffordable ten-roll without changing the save", async () => {
  const draw = await api.rollGacha("money_basic", 1);
  assert.equal(draw.results.length, 1);
  assert.equal(draw.state.money, 100 - GACHA_POOLS.money_basic.cost);
  assert.equal(Object.values(draw.state.towerInventory).reduce((a,b) => a+b), 4);
  const before = saved.get("tvz_local_player");
  await assert.rejects(api.rollGacha("money_basic", 10));
  assert.equal(saved.get("tvz_local_player"), before);
});

test("a new player can equip every catalog cosmetic before playing a wave", async () => {
  const { playerData, money, diamonds } = await api.getState();
  assert.ok(playerData.skins.unlocked.normal.includes("obsidian"));
  for (const type of Object.keys(TOWER_TYPES)) assert.ok(playerData.skins.unlocked[type].includes("Songkran"), type);
  for (const type of Object.keys(ENEMY_BASE)) assert.ok(playerData.zombieSkin.owned[type].includes("Songkran"), type);
  assert.deepEqual(playerData.mapTheme.owned, ["default", "Songkran", "lava", "forest"]);
  for (const [type, skins] of Object.entries(playerData.skins.unlocked)) {
    for (const skin of skins) await api.equipTowerSkin(type, skin);
  }
  for (const [type, skins] of Object.entries(playerData.zombieSkin.owned)) {
    for (const skin of skins) await api.equipZombieSkin(type, skin);
  }
  for (const theme of playerData.mapTheme.owned) await api.equipMapTheme(theme);

  await assert.rejects(api.equipZombieSkin("air_lightning", "missing"));
  await assert.rejects(api.equipTowerSkin("rapid", "obsidian"));
  await assert.rejects(api.equipMapTheme("missing"));
  const reloaded = await api.getState();
  assert.equal(reloaded.playerData.skins.equipped.normal, "obsidian");
  assert.equal(reloaded.playerData.zombieSkin.equipped.ground_melee, "Songkran");
  assert.equal(reloaded.playerData.mapTheme.equipped, "forest");
  assert.equal(reloaded.money, money);
  assert.equal(reloaded.diamonds, diamonds);
});

test("cosmetics equipped during a challenge persist on returning to base", async () => {
  await api.equipTowerSkin("soldier_evo1", "Songkran");
  const { state: challenge } = await api.startChallenge("one_tower");
  try {
    assert.equal(challenge.playerData.skins.equipped.soldier_evo1, "Songkran");
    await api.equipMapTheme("Songkran");
    await api.equipTowerSkin("lightning_evo1", "Songkran");
    const { state: updated } = await api.equipZombieSkin("boss_air", "Songkran");
    assert.equal(updated.playerData.challengeSession.id, challenge.playerData.challengeSession.id);
    assert.equal(updated.money, challenge.money);
  } finally {
    await api.exitChallenge();
  }
  const { playerData, money } = await api.getState();
  assert.equal(playerData.mapTheme.equipped, "Songkran");
  assert.equal(playerData.skins.equipped.lightning_evo1, "Songkran");
  assert.equal(playerData.zombieSkin.equipped.boss_air, "Songkran");
  assert.equal(money, 100);
});

test("older saves get free cosmetics and keep their equipped choices", async () => {
  saved.set("tvz_local_player", JSON.stringify({
    skins: { unlocked: { normal: ["default", "Songkran"] }, equipped: { normal: "Songkran" } },
    map_theme: { owned: ["default", "Songkran"], equipped: "Songkran" },
    zombie_skin: { owned: { air_melee: ["default", "Songkran"] }, equipped: { air_melee: "Songkran" } },
    money: 37, diamonds: 2,
  }));
  const { playerData } = await api.getState({ restartWave: true });
  assert.equal(playerData.skins.equipped.normal, "Songkran");
  assert.equal(playerData.mapTheme.equipped, "Songkran");
  assert.equal(playerData.zombieSkin.equipped.air_melee, "Songkran");
  assert.equal(playerData.zombieSkin.equipped.air_swarm, "Songkran");
  await api.equipZombieSkin("air_swarm", "default");
  const changed = await api.getState();
  assert.equal(changed.playerData.zombieSkin.equipped.air_swarm, "default");
  assert.equal(changed.playerData.zombieSkin.equipped.air_melee, "Songkran");
  assert.ok(playerData.skins.unlocked.normal.includes("obsidian"));
  assert.ok(playerData.mapTheme.owned.includes("lava"));
  assert.ok(playerData.zombieSkin.owned.ground_ranged.includes("Songkran"));
});

test("daily rewards, commander names and play time survive reloading", async () => {
  const reward = await api.claimDailyLogin();
  assert.ok(reward.rewardMoney > 0);
  await assert.rejects(api.claimDailyLogin());
  await api.renamePlayer("  ยามดึก  ");
  recordPlayTime(3.25);
  flushPlayTime();
  flushPlayTime();
  const row = await api.getState();
  assert.equal(row.money, reward.state.money);
  assert.equal(row.playerData.name, "ยามดึก");
  assert.equal(row.totalPlayTime, 3.25);
});

test("restarting an interrupted wave keeps credited kills and clears unfinished spawns", async () => {
  await api.startWave();
  const kill = await api.killZombie(0);
  const resume = await api.getState({ restartWave: true });
  assert.equal(resume.wave, 1);
  assert.equal(resume.money, kill.state.money);
  assert.equal(resume.totalZombiesKilled, 1);
  assert.equal(JSON.parse(saved.get("tvz_local_player")).active_wave, null);
});

test("projectile travel and lightning lifetime follow simulation time", () => {
  const target = { x: 900, y: 0, hp: 100 };
  state.zombies = [target];
  const atRate = hz => {
    const bullet = new Bullet(0, 0, target, 7, "#fff");
    for (let frame = 0; frame < hz; frame++) bullet.update(1 / hz);
    return bullet.x;
  };
  assert.ok(Math.abs(atRate(30) - atRate(120)) < 0.001);
  const bolt = Object.create(LightningBullet.prototype);
  Object.assign(bolt, { life: 0.15, hit: false });
  bolt.update(0.1);
  assert.equal(bolt.hit, false);
  bolt.update(0.1);
  assert.equal(bolt.hit, true);
});

function seedRow(fields) {
  saved.set("tvz_local_player", JSON.stringify(fields));
}

test("scout waves, the first boss and long queues use the live wave settings", async t => {
  const { generateWave, buildSpawnSchedule, LAST_SPAWN_TIME } = await import("../scr/systems/waveGenerator.js");
  const { advanceSpawns, spawnWave, resetWave } = await import("../scr/systems/waveController.js");
  t.mock.method(Math, "random", () => 0.999);
  for (const [wave, type] of [[5, "swarm_fast"], [8, "armored_ground"]]) {
    const groups = generateWave(wave).enemies;
    assert.equal(groups.find(group => group.key === type).count, 1);
    assert.equal(groups.reduce((sum, group) => sum + group.count, 0), 3);
  }
  const first = generateWave(10).enemies.find(group => group.isBoss);
  assert.deepEqual([first.hp, first.armor, first.damage], [1000, 4, 22]);
  assert.ok(generateWave(20).enemies.find(group => group.isBoss).hp > first.hp);
  for (const wave of [1, 30, 100, 150, 180, 300]) {
    const enemies = generateWave(wave).enemies;
    const schedule = buildSpawnSchedule(wave, enemies);
    assert.equal(schedule[0].at, 0);
    assert.ok(schedule.at(-1).at <= LAST_SPAWN_TIME);
    assert.ok(schedule.every((entry, i) => !i || schedule[i - 1].at < entry.at));
    for (const [groupIndex, enemy] of enemies.entries()) {
      assert.equal(schedule.filter(entry => entry.groupIndex === groupIndex).length, enemy.count);
    }
  }
  for (const step of [1 / 60, 0.2]) {
    seedRow({ wave: 180 });
    resetWave();
    await spawnWave();
    for (let i = 0; i < Math.round(LAST_SPAWN_TIME / step); i++) advanceSpawns(step);
    assert.equal(state.zombiesPendingSpawn, 0);
    assert.equal(state.zombies.length, state.zombiesTotalThisWave);
  }
});

test("enemy stats grow across the Prestige curve and match endless scaling from 150", async () => {
  const { ENEMY_BASE } = await import("../scr/data/waveConfig.js");
  const { getEnemyStats } = await import("../scr/systems/waveScaling.js");
  for (const [key, cfg] of Object.entries(ENEMY_BASE)) {
    let previous = getEnemyStats(key, 40);
    for (let wave = 41; wave <= 151; wave++) {
      const stats = getEnemyStats(key, wave);
      assert.ok(stats.hp > previous.hp, key + " HP at " + wave);
      assert.ok(stats.damage > previous.damage, key + " damage at " + wave);
      if (wave >= 150) assert.equal(stats.hp, cfg.baseHp * cfg.hpGrowth ** wave);
      previous = stats;
    }
  }
});

test("boss rewards and the wave recap survive partial credits and pay the bonus once", async t => {
  t.mock.method(Math, "random", () => 0.5);
  seedRow({ wave: 10, best_wave: 10, diamonds: 0 });
  const { enemies } = await api.startWave();
  const firstKill = await api.killZombie(0);
  const result = await api.completeWave();
  assert.equal(result.firstClearDiamonds, 5);
  assert.equal(result.state.diamonds, result.waveLoot.diamonds + 5);
  assert.equal(result.state.money - 100, result.waveLoot.money);
  assert.equal(firstKill.rewardExp + result.rewardExp, result.waveLoot.exp);
  assert.equal(result.state.totalZombiesKilled, enemies.reduce((sum, group) => sum + group.count, 0));
  await assert.rejects(api.completeWave());
  for (let wave = 11; wave < 15; wave++) {
    await api.startWave();
    await api.completeWave();
  }
  assert.equal((await api.failWave()).state.wave, 10);
  assert.equal((await api.startWave()).wave, 10);
  assert.equal((await api.completeWave()).firstClearDiamonds, 0);
});

test("a defeat retreats five waves with a floor of one and retains credited loot", async () => {
  for (const [wave, destination] of [[1, 1], [4, 1], [6, 1], [17, 12]]) {
    seedRow({ wave, best_wave: 30, challenge_session: { id: "one_tower", wavesCompleted: 1 } });
    await api.startWave();
    const kill = await api.killZombie(0);
    const defeat = await api.failWave();
    assert.equal(defeat.state.wave, destination);
    assert.equal(defeat.state.money, kill.state.money);
    assert.equal(defeat.state.playerData.bestWave, 30);
    assert.equal(defeat.state.playerData.challengeSession, null);
    assert.equal((await api.getState()).wave, destination);
    await assert.rejects(api.completeWave());
  }
});

test("air supply checks both rosters, migrates once and can replace one full-board slot", async () => {
  const board = Array.from({ length: 10 }, (_, slotIndex) => ({ slotIndex, type: "normal", level: 3, totalInvest: 20 }));
  seedRow({ wave: 11, placed_towers: board, tower_inventory: {}, money: 25 });
  await api.startWave();
  const result = await api.completeWave();
  assert.equal(result.airSupplyGranted, true);
  assert.equal((await api.getState()).towerInventory.rapid, 1);
  const swapped = (await api.deployAirSupply(4)).state;
  assert.deepEqual(swapped.placedTowers[4], { slotIndex: 4, type: "rapid", level: 1, totalInvest: 0 });
  assert.equal(swapped.placedTowers.length, 10);
  assert.equal(swapped.money, result.state.money + 20);
  assert.equal(swapped.towerInventory.normal, 1);
  assert.equal(swapped.towerInventory.rapid, 0);
  await assert.rejects(api.deployAirSupply(2));
  assert.equal((await api.getState()).towerInventory.rapid, 0);
  for (const fields of [{ tower_inventory: { flak: 1 } }, { placed_towers: [{ type: "coil", slotIndex: 3, level: 1 }] }]) {
    seedRow({ wave: 12, ...fields });
    assert.equal((await api.getState()).towerInventory.rapid, undefined);
  }
  seedRow({ wave: 12, tower_inventory: { healer: 1 } });
  assert.equal((await api.getState()).towerInventory.rapid, 1);
  assert.equal((await api.placeTower("rapid", 0)).state.playerData.airSupplySwap, false);
});

test("frontier odds, optional first diamond exchange and banner points agree with actual draws", async t => {
  const { poolChance } = await import("../scr/data/gachaPools.js");
  const rng = t.mock.method(Math, "random", () => 0.5);
  const pool = GACHA_POOLS.frontier;
  const heavy = ["artillery", "seismic", "breacher"].reduce((sum, type) => sum + poolChance(pool, type), 0);
  assert.ok(heavy > 42 && heavy < 43);
  seedRow({ diamonds: 2000, money: 5200 });
  const draw = await api.rollGacha("diamond", 10, { swapFirstHealer: true });
  assert.deepEqual(draw.results, ["diamond_cannon", ...Array(9).fill("healer")]);
  assert.deepEqual(draw.state.playerData.supplyPoints, { diamond: 10 });
  const again = await api.rollGacha("diamond", 1, { swapFirstHealer: true });
  assert.deepEqual(again.results, ["healer"]);
  for (let i = 0; i < 3; i++) await api.rollGacha("diamond", 10);
  await api.rollGacha("money_high", 1);
  await assert.rejects(api.exchangeTower("money_high", "vanguard"));
  await assert.rejects(api.exchangeTower("diamond", "vanguard"));
  const claimed = (await api.exchangeTower("diamond", "pomegranate_storm")).state;
  assert.equal(claimed.towerInventory.pomegranate_storm, 1);
  assert.deepEqual(claimed.playerData.supplyPoints, { diamond: 1, money_high: 1 });
  await assert.rejects(api.exchangeTower("diamond", "pomegranate_storm"));
  seedRow({ diamonds: 40 });
  assert.deepEqual((await api.rollGacha("diamond", 1)).results, ["healer"]);
  seedRow({ diamonds: 40, tower_inventory: { diamond_cannon_evo1: 1 } });
  assert.deepEqual((await api.rollGacha("diamond", 1, { swapFirstHealer: true })).results, ["healer"]);
  rng.mock.mockImplementation(() => 0.6);
  seedRow({ money: 2000 });
  assert.deepEqual((await api.rollGacha("frontier", 1)).results, ["artillery"]);
});

test("field evolution preserves paid levels, live targets, damage and respawn state", async () => {
  const placed = { slotIndex: 2, type: "normal", level: 4, totalInvest: 31 };
  seedRow({ tower_inventory: { normal: 2 }, placed_towers: [placed] });
  applyFullGameData(await api.getState());
  const tower = state.towers[0];
  tower.hp = tower.maxHp / 4;
  tower.cooldown = 0.65;
  tower.respawnProgress = 0.25;
  tower.dead = true;
  await assert.rejects(api.evolve("normal", 7));
  const result = (await api.evolve("normal", 2)).state;
  applyFullGameData(result);
  assert.equal(state.towers[0], tower);
  assert.equal(tower.level, 4);
  assert.equal(tower.totalInvest, 31);
  assert.equal(tower.cooldown, 0.65);
  assert.equal(tower.dead, true);
  assert.equal(tower.respawnProgress, 0.25);
  assert.equal(tower.hp / tower.maxHp, 0.25);
  assert.equal(result.towerInventory.normal, 0);
  assert.equal(result.placedTowers[0].type, "normal_evo1");
  assert.equal(tower.getMaxLevel(), 30);
  const liveDamage = tower.damage;
  state.towers.length = 0;
  applyFullGameData(await api.getState());
  assert.ok(Math.abs(liveDamage - state.towers[0].damage) < 1e-10);
  await assert.rejects(api.evolve("normal", 2));
  seedRow({ tower_inventory: { diamond_cannon: 2 } });
  assert.equal((await api.evolve("diamond_cannon")).state.towerInventory.diamond_cannon_evo1, 1);
});

test("prestige requires a new run, returns deployed copies and retains other progression", async () => {
  seedRow({ best_wave: 100, wave: 97, diamonds: 42, tower_inventory: { normal: 1 }, supply_points: { diamond: 7 },
    placed_towers: [{ type: "normal", slotIndex: 0, level: 5 }, { type: "rapid", slotIndex: 1, level: 1 }] });
  assert.equal((await api.getPrestige()).canPrestige, true);
  const { state: row } = await api.prestige();
  assert.deepEqual(row.towerInventory, { normal: 2, rapid: 1 });
  assert.equal(row.placedTowers.length, 0);
  assert.equal(row.wave, 1);
  assert.equal(row.playerData.bestWave, 100);
  assert.equal(row.diamonds, 42);
  assert.equal(row.playerData.supplyPoints.diamond, 7);
  await assert.rejects(api.prestige());
  seedRow({ prestige_level: 1, wave: 2, best_wave: 120 });
  assert.equal((await api.getPrestige()).canPrestige, false);
  seedRow({ prestige_level: 1, wave: 99, run_best_wave: 99, best_wave: 120 });
  await api.startWave();
  await api.completeWave();
  assert.equal((await api.getPrestige()).canPrestige, true);
});

// Encode total EXP in the same level + remainder format used by released saves.
function legacyExp(total) {
  let level = 1;
  let cost = 35;
  while (total >= cost) {
    total -= cost;
    cost = ++level * 100;
  }
  return { level, exp: total };
}

test("all 71 star thresholds promote and demote exactly at their EXP boundary", () => {
  const stages = getPlayerRankCatalog({});
  const names = [...new Set(stages.map(stage => stage.name))];
  assert.deepEqual(names, [
    "พลทหาร", "สิบตรี", "สิบโท", "สิบเอก", "จ่าสิบเอก", "ร้อยตรี", "ร้อยโท", "ร้อยเอก",
    "พันตรี", "พันโท", "พันเอก", "ผู้บัญชาการฐาน", "พลตรี", "พลโท", "พลเอก", "จอมพล",
  ]);
  assert.equal(new Set(stages.map(stage => stage.insignia)).size, names.length + 3);
  assert.equal(stages.length, 71);
  assert.equal(stages[0].requiredExp, 0);
  assert.equal(stages.at(-1).requiredExp, 1942220);
  names.forEach((name, index) => {
    const group = stages.filter(stage => stage.name === name && stage.tier === "gold");
    const count = index < 11 ? 3 : 5;
    assert.deepEqual(group.map(stage => stage.stars), Array.from({ length: count }, (_, i) => i + 1));
    assert.equal(new Set(group.map(stage => stage.insignia)).size, 1);
  });
  for (const [tier, count] of [["blue", 5], ["purple", 5], ["rainbow", 3]]) {
    const group = stages.filter(stage => stage.tier === tier);
    assert.ok(group.every(stage => stage.name === "จอมพล"));
    assert.deepEqual(group.map(stage => stage.stars), Array.from({ length: count }, (_, i) => i + 1));
  }
  for (const [i, stage] of stages.entries()) {
    for (const delta of [0, 1, -1]) {
      const total = Math.max(0, stage.requiredExp + delta);
      const row = legacyExp(total);
      const rank = getPlayerRank(row);
      const catalog = getPlayerRankCatalog(row);
      const expected = stages[delta < 0 && i > 0 ? i - 1 : i];
      assert.equal(rank.label, expected.label);
      assert.equal(rank.totalExp, total);
      assert.equal(catalog.find(entry => entry.status === "current").label, rank.label);
      assert.equal(catalog.find(entry => entry.next)?.label, rank.nextName);
      assert.equal(rank.progress, rank.nextName ? (total - expected.requiredExp) /
        (catalog.find(entry => entry.next).requiredExp - expected.requiredExp) : 1);
    }
    if (i >= 2) {
      const previous = stages[i - 1].requiredExp;
      assert.ok(stage.requiredExp - previous > previous - stages[i - 2].requiredExp);
    }
  }
  assert.equal(getPlayerRank({ level: 200, exp: 457 }).totalExp, 1990392);
});

test("legacy saves keep their true EXP across repeated loads and earn stars through kills", async () => {
  seedRow({ level: 125, exp: 0, rank: "จอมพล", stars: 5 });
  for (let load = 0; load < 2; load++) {
    const { playerData } = await api.getState({ restartWave: true });
    assert.equal(getPlayerRank(playerData).label, "พลเอก 4 ดาวทอง");
    assert.equal(getPlayerRank(playerData).totalExp, 774935);
    const row = JSON.parse(saved.get("tvz_local_player"));
    assert.deepEqual([row.level, row.exp], [125, 0]);
  }
  for (const stage of getPlayerRankCatalog({}).slice(1)) {
    seedRow(legacyExp(stage.requiredExp - 1));
    await api.startWave();
    const result = await api.killZombie(0);
    const rank = getPlayerRank((await api.getState()).playerData);
    assert.equal(rank.label, stage.label);
    assert.equal(rank.totalExp, stage.requiredExp - 1 + result.rewardExp);
  }
});

test("challenge multipliers cover immediate and outstanding kills and level one migrates", async t => {
  t.mock.method(Math, "random", () => 0.5);
  for (const [mode, gold] of [[null, 7], ["one_tower", 12], ["speedrun", 14]]) {
    seedRow({ level: 1, exp: 37 });
    const start = await api.getState();
    assert.deepEqual([start.playerData.level, start.playerData.exp], [2, 2]);
    if (mode) {
      await api.startChallenge(mode);
      await api.placeTower("normal", 0);
    }
    await api.startWave();
    assert.equal((await api.killZombie(0)).rewardMoney, gold);
    const result = await api.completeWave();
    assert.equal(result.rewardMoney, gold * 2);
    assert.equal(result.state.money - 100, gold * 3);
    if (mode) await api.exitChallenge();
  }
});

test("the arena borrows owned forms at level one and keeps the paused campaign intact", async () => {
  seedRow({
    wave: 65, best_wave: 99, prestige_level: 2, money: 4500, diamonds: 70,
    total_play_time: 630, tower_inventory: { storm: 3, rapid_evo1: 1 },
    placed_towers: [{ slotIndex: 0, type: "rapid_evo1", level: 4, totalInvest: 90 }, { slotIndex: 1, type: "normal", level: 7 }],
    challenge_session: { id: "speedrun" }, challenge_best: { speedrun: { score: 1234, elapsedSeconds: 112 } },
  });
  await api.getState({ restartWave: true });
  await api.startWave();
  const stored = saved.get("tvz_local_player");
  const one = (await api.startChallenge("one_tower")).state;
  assert.equal(one.wave, 1);
  assert.equal(one.totalPlayTime, 0);
  assert.equal(one.money, 100);
  assert.deepEqual(one.placedTowers, []);
  assert.deepEqual(one.towerInventory, { storm: 3, rapid_evo1: 2, normal: 1 });
  await assert.rejects(api.startWave(), /วางป้อม/);
  await assert.rejects(api.placeTower("rapid", 1), /ไม่มีป้อม/);
  const first = await api.placeTower("rapid_evo1", 1);
  assert.deepEqual(first.state.placedTowers, [{ slotIndex: 1, type: "rapid_evo1", level: 1, totalInvest: 0 }]);
  await assert.rejects(api.placeTower("rapid_evo1", 2), /1 ป้อม/);
  await api.sellTower(1);
  await assert.rejects(api.placeTower("normal", 2), /ชนิดเดียว/);
  await api.placeTower("rapid_evo1", 3);
  await api.upgradeTower(3);
  await api.startWave();
  await api.killZombie(0);
  await api.heartbeat(8);
  assert.equal((await api.completeWave()).state.wave, 2);
  await assert.rejects(api.placeTower("rapid_evo1", 0), /1 ป้อม/);
  await api.exitChallenge();
  const progressOnly = JSON.parse(stored);
  progressOnly.challenge_progress.one_tower = 1;
  progressOnly.money += getChallengeDefinition("one_tower", 1).rewardMoney;
  progressOnly.total_money_earned += getChallengeDefinition("one_tower", 1).rewardMoney;
  progressOnly.challenge_best["one_tower/wave/1"] = JSON.parse(saved.get("tvz_local_player")).challenge_best["one_tower/wave/1"];
  assert.ok(progressOnly.challenge_best["one_tower/wave/1"].score > 0);
  assert.deepEqual(JSON.parse(saved.get("tvz_local_player")), progressOnly);

  await api.startChallenge("no_upgrade");
  await api.placeTower("rapid_evo1", 0);
  await api.placeTower("normal", 1);
  await assert.rejects(api.upgradeTower(0), /ห้ามอัปเกรด/);
  await assert.rejects(api.evolve("normal", 1));
  await api.startWave();
  assert.equal((await api.failWave()).challengeFailed.success, false);
  await api.exitChallenge();
  assert.deepEqual(JSON.parse(saved.get("tvz_local_player")), progressOnly);
  assert.equal((await api.killZombie(0)).state.wave, 65);
  const catalog = await api.getChallenges();
  assert.equal(catalog.challenges.find(c => c.id === "speedrun").legacyBest.score, 1234);
});

test("endless challenges resume the next checkpoint, bank each level once and reset Speedrun timing", async () => {
  seedRow({ wave: 50, best_wave: 51, total_play_time: 99, money: 500, diamonds: 2, tower_inventory: { rapid: 1 },
    challenge_progress: { speedrun: 9, one_tower: 64 }, challenge_best: { "one_tower/5": { score: 123, elapsedSeconds: 90 } } });
  const campaign = await api.getState();
  const start = (await api.startChallenge("speedrun")).state;
  assert.equal(start.wave, 10);
  await api.placeTower("rapid", 0);
  await api.startWave();
  await api.heartbeat(30);
  await api.heartbeat(25);
  const expired = await api.completeWave();
  assert.equal(expired.challengeCompleted.reason, "หมดเวลาภารกิจ");
  assert.equal(expired.challengeCompleted.wavesCompleted, 0);
  assert.deepEqual((await api.exitChallenge()).state, campaign);

  const mission = (await api.getChallenges()).challenges.find(c => c.id === "speedrun");
  assert.deepEqual([mission.level, mission.wavesCleared], [10, 9]);
  await api.startChallenge("speedrun");
  await api.placeTower("rapid", 0);
  let cleared, bankMoney = 0, bankDiamonds = 0;
  for (let n = 10; n <= 25; n++) {
    const definition = getChallengeDefinition("speedrun", n);
    const next = await api.startWave();
    assert.equal(next.wave, n);
    if (cleared) assert.deepEqual(next.enemies.map(e => e.count), cleared.nextWavePreview.map(e => e.count));
    await api.heartbeat(5);
    cleared = await api.completeWave();
    assert.equal(cleared.challengeCompleted, null);
    assert.equal(cleared.challengeCleared.level, n);
    assert.equal(cleared.challengeCleared.elapsedSeconds, 5);
    assert.equal(cleared.state.wave, n + 1);
    assert.equal(cleared.state.playerData.challengeSession.level, n + 1);
    assert.equal(cleared.state.playerData.challengeSession.waveDeadline, null);
    assert.equal(JSON.parse(saved.get("tvz_local_player")).challenge_progress.speedrun, n);
    bankMoney += definition.rewardMoney;
    bankDiamonds += definition.rewardDiamonds;
    await assert.rejects(api.completeWave());
  }
  await api.startWave();
  await api.killZombie(0);
  const { state: restored, summary } = await api.exitChallenge();
  assert.equal(summary.wavesCompleted, 16);
  assert.deepEqual(summary.rewards, { money: bankMoney, diamonds: bankDiamonds });
  assert.equal((await api.exitChallenge()).summary, null);
  assert.equal(restored.money, campaign.money + bankMoney);
  assert.equal(restored.diamonds, campaign.diamonds + bankDiamonds);
  assert.equal(restored.wave, campaign.wave);
  assert.equal(restored.totalPlayTime, campaign.totalPlayTime);
  assert.equal(restored.totalZombiesKilled, campaign.totalZombiesKilled);
  assert.deepEqual(restored.towerInventory, campaign.towerInventory);
  assert.equal((await api.getMyChallengeLeaderboard("speedrun", 25)).best.score, cleared.challengeCleared.score);
  assert.equal((await api.getMyChallengeLeaderboard("speedrun", 26)).best, null);
  const all = (await api.getChallenges()).challenges;
  assert.deepEqual(all.map(c => [c.level, c.wavesCleared]), [[65, 64], [1, 0], [26, 25]]);
  assert.equal(all[0].legacyBest.score, 123);
  assert.equal((await api.startChallenge("speedrun")).state.wave, 26);
  await api.placeTower("rapid", 0);
  await api.startWave();
  await api.failWave();
  const failed = (await api.exitChallenge()).summary;
  assert.deepEqual(failed.rewards, { money: 0, diamonds: 0 });
  assert.equal(failed.wavesCompleted, 0);
  assert.equal((await api.startChallenge("speedrun")).state.wave, 26);
  await api.exitChallenge();
});

test("endless arena generates finite growing stats and bosses at every tenth level", async () => {
  const { generateWave, buildSpawnSchedule } = await import("../scr/systems/waveGenerator.js");
  assert.deepEqual([0, 9, 10, 23, 24, 41, 42, 63, 64, 999].map(challengeLevelFor), [1,10,11,24,25,42,43,64,65,1000]);
  for (const id of ["one_tower", "no_upgrade", "speedrun"]) {
    let previousHp = 0, previousDamage = 0;
    for (const wave of [1, 2, 5, 9, 10, 11, 12, 13, 65, 100, 1000, 1000000]) {
      const mission = getChallengeDefinition(id, wave);
      const enemies = generateChallengeWave(mission, wave);
      assert.ok(enemies.length);
      assert.equal(enemies.some(e => e.isBoss), wave % 10 === 0);
      const walker = enemies.find(e => e.key === "ground_melee");
      assert.ok(walker.hp > previousHp && walker.damage > previousDamage);
      previousHp = walker.hp;
      previousDamage = walker.damage;
      assert.ok(enemies.every(e => Number.isFinite(e.hp) && Number.isFinite(e.damage) && e.count > 0));
      if (id === "speedrun") {
        assert.equal(mission.timeLimitSeconds, wave % 10 === 0 ? 55 : 45);
        assert.ok(buildSpawnSchedule(wave, enemies, mission.timeLimitSeconds - 10).at(-1).at <= mission.timeLimitSeconds - 10 + 1e-9);
      }
    }
  }
  for (const wave of [500, 501, 1000, 1000000]) {
    const enemies = generateWave(wave).enemies;
    assert.ok(enemies.every(e => Number.isFinite(e.hp) && Number.isFinite(e.damage)));
  }
});

test("auto aim shares targets based on guaranteed damage in flight and honors manual focus", async () => {
  const { getTowerTarget, Tower } = await import("../scr/entities/Tower.js");
  const tower = new Tower(0, 0, "normal");
  const near = { x: 10, y: 0, type: "ground", moveType: "ground", hp: 5, maxHp: 10, armor: 2 };
  const other = { ...near, x: 20, hp: 10 };
  state.focusedZombie = null;
  state.zombies = [near, other];
  assert.equal(getTowerTarget(tower), near);
  const bullet = new Bullet(10, 0, near, 7, "#fff");
  assert.equal(near.incomingDamage, 5);
  assert.equal(getTowerTarget(tower), other);
  state.focusedZombie = near;
  assert.equal(getTowerTarget(tower), near);
  state.focusedZombie = null;
  bullet.update(1 / 60);
  assert.equal(near.incomingDamage, 0);
  assert.equal(near.hp, 0);
});

test("walkers animate on entering and wandering, planted feet stop and flyers keep hovering", async () => {
  const { Zombie, setZombieMapConfig } = await import("../scr/entities/Zombie.js");
  setZombieMapConfig({ width: 400, height: 775 });
  const walker = new Zombie("ground", 50, 70, 3, 1, false, "melee", 0, null, 0, "ground_melee");
  walker.y = 0;
  const initial = walker.animTime;
  walker.update(.05);
  assert.ok(walker.animTime > initial && walker.moving);
  assert.equal(walker.vy, 0);
  walker.inWanderZone = true;
  const entered = walker.animTime;
  walker.update(.05);
  assert.ok(walker.animTime > entered);

  state.towers = [{ x: walker.x + 12, y: walker.y, hp: 100 }];
  walker.attackTimer = 1;
  const planted = walker.animTime;
  walker.update(.05);
  assert.equal(walker.animTime, planted);
  assert.equal(walker.moving, false);

  const flyer = new Zombie("air", 50, 85, 3, 1, false, "melee", 0, null, 0, "air_melee");
  flyer.x = walker.x;
  flyer.y = walker.y;
  flyer.attackTimer = 1;
  const hover = flyer.animTime;
  flyer.update(.05);
  assert.equal(flyer.moving, false);
  assert.ok(flyer.animTime > hover);
});
