import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { api } from "../scr/systems/api.js";
import { state, buildSlotLayout } from "../scr/core/state.js";
import { challengeLevelFor, getChallengeDefinition, generateChallengeWave } from "../scr/data/challenges.js";
import { GACHA_POOLS, poolRollCost } from "../scr/data/gachaPools.js";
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

beforeEach(async () => {
  flushPlayTime();
  await api.exitChallenge();
  saved.clear();
  state.towers = [];
  state.zombies = [];
  state.selectedTower = null;
  state.waveOutcome = null;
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

test("every coin ten-pull costs exactly nine singles; diamond ten-pulls stay full price", async t => {
  const rng = t.mock.method(Math, "random", () => 0.5);
  const prices = { money_basic: 225, money_mid: 2700, money_high: 23400, frontier: 18000, diamond: 400 };
  for (const [key, cost] of Object.entries(prices)) {
    const pool = GACHA_POOLS[key];
    const wallet = pool.currency === "money" ? "money" : "diamonds";
    assert.equal(poolRollCost(pool, 1), pool.cost);
    assert.equal(poolRollCost(pool, 10), cost);
    seedRow({ balance_version: 2, gacha_rules_version: 1, best_wave: 61, money: 100000, diamonds: 100000, [wallet]: cost - 1 });
    const before = new Map(saved);
    const calls = rng.mock.callCount();
    await assert.rejects(api.rollGacha(key, 10), /ไม่พอ/);
    assert.deepEqual(saved, before);
    assert.equal(rng.mock.callCount(), calls);
    seedRow({ balance_version: 2, gacha_rules_version: 1, best_wave: 61, money: 100000, diamonds: 100000, [wallet]: cost });
    const batch = await api.rollGacha(key, 10);
    assert.equal(batch.results.length, 10);
    assert.equal(batch.state[wallet], 0);
    assert.equal(rng.mock.callCount(), calls + 10);
    assert.equal(batch.state[wallet === "money" ? "diamonds" : "money"], 100000);
    seedRow({ balance_version: 2, gacha_rules_version: 1, best_wave: 61, money: 100000, diamonds: 100000 });
    const singles = [];
    let last;
    for (let i = 0; i < 10; i++) {
      last = await api.rollGacha(key, 1);
      singles.push(...last.results);
    }
    assert.deepEqual(singles, batch.results);
    assert.equal(last.state[wallet], 100000 - pool.cost * 10);
  }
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
  await api.placeTower("normal", 0);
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

async function deployStarter() {
  await api.placeTower("normal", 0);
}

function withSpawnTestDOM(t) {
  const previousDocument = globalThis.document;
  if (!previousDocument) {
    const toast = { style: { setProperty() {} }, classList: { add() {}, remove() {} },
      textContent: "", insertAdjacentHTML() {} };
    globalThis.document = { getElementById: () => toast };
    t.after(() => { delete globalThis.document; });
  }
  t.mock.method(globalThis, "setTimeout", callback => { callback(); return 0; });
}

test("scout waves, the first boss and long queues use the live wave settings", async t => {
  withSpawnTestDOM(t);
  const { generateWave, buildSpawnSchedule, LAST_SPAWN_TIME } = await import("../scr/systems/waveGenerator.js");
  const { advanceSpawns, spawnWave, resetWave } = await import("../scr/systems/waveController.js");
  t.mock.method(Math, "random", () => 0.999);
  for (const [wave, type] of [[5, "swarm_fast"], [8, "armored_ground"]]) {
    const groups = generateWave(wave).enemies;
    assert.equal(groups.find(group => group.key === type).count, 1);
    assert.equal(groups.reduce((sum, group) => sum + group.count, 0), 3);
  }
  const first = generateWave(10).enemies.find(group => group.isBoss);
  assert.deepEqual([first.hp, first.armor, first.damage], [900, 3, 20]);
  assert.ok(generateWave(20).enemies.find(group => group.isBoss).hp > first.hp);
  for (const wave of [1, 30, 100, 150, 180, 300]) {
    const enemies = generateWave(wave).enemies;
    const schedule = buildSpawnSchedule(wave, enemies);
    assert.equal(schedule[0].at, 0);
    if (wave >= 100) assert.equal(schedule.find(entry => entry.enemy.isBoss).at, 10);
    assert.ok(schedule.at(-1).at <= LAST_SPAWN_TIME);
    assert.ok(schedule.every((entry, i) => !i || schedule[i - 1].at <= entry.at));
    const releases = new Map();
    for (const entry of schedule) {
      const batch = releases.get(entry.at) || [];
      batch.push(entry);
      releases.set(entry.at, batch);
    }
    for (const batch of releases.values()) {
      if (["swarm_fast", "air_swarm"].includes(batch[0].enemy.key)) {
        assert.ok(batch.every(e => e.enemy.key === batch[0].enemy.key));
        assert.equal(batch.length, enemies.filter(e => e.key === batch[0].enemy.key).reduce((n, e) => n + e.count, 0));
      } else assert.ok(batch.length >= 1 && batch.length <= 5);
    }
    for (const [groupIndex, enemy] of enemies.entries()) {
      assert.equal(schedule.filter(entry => entry.groupIndex === groupIndex).length, enemy.count);
    }
  }
  for (const step of [1 / 60, 0.2]) {
    seedRow({ wave: 180, placed_towers: [{ type: "normal", slotIndex: 0, level: 1 }] });
    applyFullGameData(await api.getState());
    resetWave();
    await spawnWave();
    assert.equal(state.waveOutcome, "active");
    assert.ok(state.zombiesTotalThisWave > 0);
    for (let i = 0; i < Math.round(LAST_SPAWN_TIME / step); i++) advanceSpawns(step);
    assert.equal(state.zombiesPendingSpawn, 0);
    assert.equal(state.zombies.length, state.zombiesTotalThisWave);
  }
});

test("random normal batches and whole swarms preserve exact issued counts, fixed boss ticks and deadlines in every mode", async t => {
  const { generateWave, buildSpawnSchedule, LAST_SPAWN_TIME, MAX_SPAWN_BATCH, isSwarmEnemy } =
    await import("../scr/systems/waveGenerator.js");
  const { SIMULATION_STEP } = await import("../scr/core/state.js");
  let random = () => .999999;
  t.mock.method(Math, "random", () => random());
  const sawSizes = new Set(), swarmTimes = new Map();
  function check(wave, enemies, limit = LAST_SPAWN_TIME) {
    const snapshot = JSON.stringify(enemies);
    const queue = buildSpawnSchedule(wave, enemies, limit);
    assert.equal(queue.length, enemies.reduce((n, e) => n + e.count, 0));
    const counts = Array(enemies.length).fill(0), releases = new Map();
    for (let i = 0; i < queue.length; i++) {
      const { enemy, groupIndex, at } = queue[i];
      assert.equal(enemy, enemies[groupIndex], "keep original reward group and stats");
      counts[groupIndex]++;
      assert.ok(Number.isFinite(at) && at >= 0 && at <= limit + 1e-9);
      assert.ok(i === 0 || queue[i - 1].at <= at, "sorted queue");
      const tick = Math.round(at / SIMULATION_STEP);
      assert.ok(Math.abs(at - tick * SIMULATION_STEP) < 1e-9);
      const batch = releases.get(tick) || [];
      batch.push(enemy);
      releases.set(tick, batch);
      if (enemy.spawnAt != null) assert.equal(at, enemy.spawnAt);
    }
    assert.deepEqual(counts, enemies.map(e => e.count));
    for (const [tick, batch] of releases) {
      const pack = batch.find(isSwarmEnemy);
      if (pack) {
        assert.ok(batch.every(e => isSwarmEnemy(e) && e.key === pack.key), "a swarm has its own release");
        assert.equal(batch.length, enemies.filter(e => e.key === pack.key).reduce((n, e) => n + e.count, 0),
          "every member of this swarm arrives on exactly the same tick");
        const key = wave + "/" + pack.key;
        const times = swarmTimes.get(key) || new Set();
        times.add(tick);
        swarmTimes.set(key, times);
      } else {
        assert.ok(batch.length >= 1 && batch.length <= MAX_SPAWN_BATCH, "ordinary releases never exceed five");
        sawSizes.add(batch.length);
      }
    }
    assert.equal(JSON.stringify(enemies), snapshot, "no mutation of issued roster");
    return queue;
  }
  const tiny = [{ key: "ground_melee", count: 7 }];
  assert.deepEqual(check(1, []), []);
  assert.equal(check(1, tiny).filter(e => e.at === 0).length, 5);
  assert.equal(check(1, [{ ...tiny[0], count: 2 }]).filter(e => e.at === 0).length, 2);
  const onlySwarm = [{ key: "swarm_fast", count: 16 }];
  assert.equal(check(100, onlySwarm).filter(e => e.at === 0).length, 16);
  const mixed = [...tiny, ...onlySwarm, { key: "air_swarm", count: 14 }];
  assert.equal(new Set(check(100, mixed).filter(e => e.enemy.key === "air_swarm").map(e => e.at)).size, 1);
  check(100, [{ key: "swarm_fast", count: 5 }, { key: "swarm_fast", count: 8 }, ...tiny]);
  random = () => 0;
  assert.equal(check(1, tiny).filter(e => e.at === 0).length, 1);
  check(100, mixed);
  for (let seed = 1; seed <= 40; seed++) {
    let n = seed;
    random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (const wave of [1,5,8,10,29,30,99,100,139,140,180,300,1000000]) {
      check(wave, generateWave(wave).enemies);
      for (const id of ["one_tower", "no_upgrade", "speedrun"]) {
        const mission = getChallengeDefinition(id, wave);
        check(wave, generateChallengeWave(mission, wave), mission.timeLimitSeconds == null
          ? LAST_SPAWN_TIME : mission.timeLimitSeconds - 10);
      }
    }
  }
  assert.deepEqual([...sawSizes].sort(), [1,2,3,4,5]);
  assert.ok(swarmTimes.get("100/swarm_fast").size > 1, "ground swarm timing is randomized");
  assert.ok(swarmTimes.get("100/air_swarm").size > 1, "air swarm timing is randomized");
  assert.throws(() => buildSpawnSchedule(1, [{ count: -1 }]), RangeError);
  assert.throws(() => buildSpawnSchedule(1, [{ count: 1.5 }]), RangeError);
});

test("live grouped spawn cursor never repeats enemies after pending-count drift, reset or a large tick", async t => {
  withSpawnTestDOM(t);
  const { advanceSpawns, spawnWave, resetWave, cancelWaveSpawns } =
    await import("../scr/systems/waveController.js");
  const { SIMULATION_STEP } = await import("../scr/core/state.js");
  t.mock.method(Math, "random", () => .999);
  seedRow({ wave: 100, placed_towers: [{ type: "normal", slotIndex: 0, level: 1 }] });
  applyFullGameData(await api.getState());
  resetWave();
  await spawnWave();
  assert.equal(state.waveOutcome, "active");
  const queue = state.spawnQueue.slice();
  const total = queue.length;
  const expected = queue.map(e => [e.groupIndex, e.enemy.key]);
  assert.ok(total > 5);
  assert.equal(total, state.zombiesTotalThisWave);
  advanceSpawns(SIMULATION_STEP);
  const first = state.zombies.length;
  assert.ok(first >= 1 && first <= 5);
  // Stale UI counters must never rewind the independently consumed queue.
  state.zombiesPendingSpawn = total;
  advanceSpawns(SIMULATION_STEP);
  assert.equal(state.zombies.length, first);
  assert.equal(state.zombiesPendingSpawn, total - first);
  advanceSpawns(NaN);
  advanceSpawns(-1);
  assert.equal(state.zombies.length, first);
  advanceSpawns(60);
  assert.equal(state.spawnCursor, total);
  assert.equal(state.zombiesPendingSpawn, 0);
  assert.equal(state.spawnQueue.length, 0);
  assert.deepEqual(state.zombies.map(z => [z.groupIndex, z.subtype]), expected);
  assert.equal(new Set(state.zombies).size, total);
  advanceSpawns(60);
  assert.equal(state.zombies.length, total);
  await api.failWave();
  resetWave();
  await spawnWave();
  assert.equal(state.spawnCursor, 0);
  advanceSpawns(SIMULATION_STEP);
  const released = state.zombies.length;
  cancelWaveSpawns();
  advanceSpawns(60);
  assert.equal(state.zombies.length, released);
  assert.equal(state.zombiesPendingSpawn, 0);
  await api.failWave();
  resetWave();
  await spawnWave();
  advanceSpawns(60);
  assert.equal(state.zombies.length, total);
  assert.equal(state.zombies.filter(z => z.isBoss).length, 1);
  await api.failWave();
  resetWave();
});

test("the live spawn cursor releases each full swarm on one fixed tick, without extra enemies", async t => {
  withSpawnTestDOM(t);
  const { advanceSpawns, spawnWave, resetWave } = await import("../scr/systems/waveController.js");
  const { SIMULATION_STEP } = await import("../scr/core/state.js");
  const { isSwarmEnemy, LAST_SPAWN_TIME } = await import("../scr/systems/waveGenerator.js");
  t.mock.method(Math, "random", () => .999);
  seedRow({ wave: 140, placed_towers: [{ type: "normal", slotIndex: 0, level: 1 }] });
  applyFullGameData(await api.getState());
  resetWave();
  await spawnWave();
  assert.equal(state.waveOutcome, "active");
  const queue = state.spawnQueue.slice(), seen = new Map();
  const total = queue.length;
  for (let tick = 0; tick <= Math.round(LAST_SPAWN_TIME / SIMULATION_STEP); tick++) {
    const before = state.zombies.length;
    advanceSpawns(SIMULATION_STEP);
    const added = state.zombies.slice(before);
    for (const key of ["swarm_fast", "air_swarm"]) {
      const size = added.filter(z => z.subtype === key).length;
      if (size) {
        assert.equal(added.length, size, "swarm release contains no unrelated enemy");
        assert.equal(seen.has(key), false, "never split or replay the swarm");
        assert.equal(size, queue.filter(e => e.enemy.key === key).length);
        seen.set(key, size);
      }
    }
    if (!added.some(z => isSwarmEnemy({ key: z.subtype, isBoss: z.isBoss }))) assert.ok(added.length <= 5);
  }
  assert.equal(seen.size, 2);
  assert.ok([...seen.values()].every(n => n > 5));
  assert.equal(state.zombies.length, total);
  assert.equal(state.zombiesPendingSpawn, 0);
  assert.equal(state.spawnCursor, total);
  advanceSpawns(60);
  assert.equal(state.zombies.length, total);
  await api.failWave();
  resetWave();
});

test("enemy HP grows smoothly and late damage rises without restoring the old relief cliff", async () => {
  const { ENEMY_BASE } = await import("../scr/data/waveConfig.js");
  const { getEnemyStats } = await import("../scr/systems/waveScaling.js");
  for (const [key, cfg] of Object.entries(ENEMY_BASE)) {
    let previous = getEnemyStats(key, 40);
    for (let wave = 41; wave <= 151; wave++) {
      const stats = getEnemyStats(key, wave);
      assert.ok(stats.hp > previous.hp, key + " HP at " + wave);
      assert.ok(Number.isFinite(stats.damage) && stats.damage > 0, key + " damage at " + wave);
      if (wave > 100) {
        assert.ok(stats.hp / previous.hp <= 1.02 + 1e-12, key + " late HP cap");
        assert.ok(stats.damage > previous.damage, key + " late damage at " + wave);
      }
      previous = stats;
    }
  }
});

test("boss rewards and the wave recap survive partial credits and pay the bonus once", async t => {
  t.mock.method(Math, "random", () => 0.5);
  seedRow({ wave: 10, best_wave: 10, diamonds: 0 });
  await deployStarter();
  const { enemies } = await api.startWave();
  const firstKill = await api.killZombie(0);
  const result = await api.completeWave();
  assert.equal(result.firstClearDiamonds, 20);
  assert.equal(result.waveLoot.diamonds, 0);
  assert.equal(firstKill.rewardDiamonds, 0);
  assert.equal(result.state.diamonds, 20);
  assert.equal(result.firstClearGold, 300);
  assert.equal(result.state.money - 100, result.waveLoot.money + 300);
  assert.equal(firstKill.rewardExp + result.rewardExp, result.waveLoot.exp);
  assert.equal(result.state.totalZombiesKilled, enemies.reduce((sum, group) => sum + group.count, 0));
  await assert.rejects(api.completeWave());
  for (let wave = 11; wave < 15; wave++) {
    await api.startWave();
    await api.completeWave();
  }
  await api.startWave();
  assert.equal((await api.failWave()).state.wave, 15);
  assert.equal((await api.startWave({ practice: true })).wave, 10);
  const replay = await api.completeWave();
  assert.equal(replay.firstClearDiamonds, 0);
  assert.equal(replay.state.wave, 15);
  await api.startWave();
  assert.equal((await api.completeWave()).firstClearDiamonds, 4);
});

test("a defeat retries the same wave and retains credited loot", async () => {
  for (const wave of [1, 4, 6, 17]) {
    seedRow({ wave, best_wave: 30, challenge_session: { id: "one_tower", wavesCompleted: 1 } });
    await deployStarter();
    await api.startWave();
    const kill = await api.killZombie(0);
    const defeat = await api.failWave();
    assert.equal(defeat.state.wave, wave);
    assert.equal(defeat.state.money, kill.state.money);
    assert.equal(defeat.state.playerData.bestWave, 30);
    assert.equal(defeat.state.playerData.challengeSession, null);
    assert.equal((await api.getState()).wave, wave);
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

test("first and tenth gacha draws are independent, including stale first-result options", async t => {
  const { poolChance } = await import("../scr/data/gachaPools.js");
  const rng = t.mock.method(Math, "random", () => 0.35);
  const pool = GACHA_POOLS.frontier;
  const heavy = ["artillery", "seismic", "breacher"].reduce((sum, type) => sum + poolChance(pool, type), 0);
  assert.ok(heavy > 42 && heavy < 43);
  seedRow({ best_wave: 61, diamonds: 2000, money: 5200,
    first_diamond_used: false, supply_points: { diamond: 999, money_high: 999 } });
  const draw = await api.rollGacha("diamond", 10, { swapFirstHealer: true });
  assert.deepEqual(draw.results, Array(10).fill("healer"));
  assert.equal(draw.state.diamonds, 1600);
  assert.deepEqual(draw.state.playerData.supplyPoints, {});
  assert.deepEqual(draw.state.playerData.retiredGacha, {
    supplyPoints: { diamond: 999, money_high: 999 }, firstDiamondUsed: false,
  });
  const again = await api.rollGacha("diamond", 1, { swapFirstHealer: true });
  assert.deepEqual(again.results, ["healer"]);
  assert.deepEqual(again.state.playerData.retiredGacha, draw.state.playerData.retiredGacha);
  assert.deepEqual((await api.rollGacha("money_high", 1)).state.playerData.supplyPoints, {});
  for (const firstUsed of [false, true]) {
    seedRow({ best_wave: 61, diamonds: 40, first_diamond_used: firstUsed,
      tower_inventory: { diamond_cannon_evo1: 1 } });
    assert.deepEqual((await api.rollGacha("diamond", 1, { swapFirstHealer: true })).results, ["healer"]);
  }
  rng.mock.mockImplementation(() => 0.6);
  seedRow({ money: 2000 });
  assert.deepEqual((await api.rollGacha("frontier", 1)).results, ["artillery"]);
});

test("displayed pool probabilities select the same weighted intervals regardless of history", async t => {
  const { availablePool, poolChance, poolWeight } = await import("../scr/data/gachaPools.js");
  const rng = t.mock.method(Math, "random", () => 0);
  for (const [key, bestWave] of [
    ["money_basic", 1], ["money_mid", 1], ["money_high", 1], ["frontier", 1],
    ["diamond", 21], ["diamond", 41], ["diamond", 61],
  ]) {
    const pool = availablePool(key, bestWave);
    const total = pool.towers.reduce((sum, type) => sum + poolWeight(pool, type), 0);
    assert.equal(Object.hasOwn(pool, "exchangeCost"), false);
    let lower = 0;
    for (const type of pool.towers) {
      const weight = poolWeight(pool, type);
      assert.ok(Math.abs(poolChance(pool, type) - 100 * weight / total) < 1e-12);
      rng.mock.mockImplementation(() => (lower + weight / 2) / total);
      for (const history of [{}, { supply_points: { [key]: 10000 }, first_diamond_used: true }]) {
        seedRow({ best_wave: bestWave, money: 100000, diamonds: 100000, ...history });
        const draw = await api.rollGacha(key, 10, { swapFirstHealer: true });
        assert.deepEqual(draw.results, Array(10).fill(type), `${key}/${type}`);
      }
      lower += weight;
    }
  }
});

test("invalid gacha weights reject before random consumption, payment or inventory changes", async t => {
  const { poolChance } = await import("../scr/data/gachaPools.js");
  const original = GACHA_POOLS.diamond;
  t.after(() => { GACHA_POOLS.diamond = original; });
  const rng = t.mock.method(Math, "random", () => 0.25);
  const invalidPools = [
    { weights: Object.fromEntries(original.towers.map(type => [type, 0])) },
    { weights: { ...original.weights, healer: -1 } },
    { weights: { ...original.weights, healer: NaN } },
    { weights: { ...original.weights, healer: Infinity } },
    { weights: { ...original.weights, healer: Number.MAX_VALUE, diamond_cannon: Number.MAX_VALUE } },
    { towers: [...original.towers, "unknown_tower"] },
    { towers: [...original.towers, "healer"] },
    { towers: [] },
  ];
  for (const invalid of invalidPools) {
    GACHA_POOLS.diamond = { ...original, ...invalid };
    seedRow({ balance_version: 2, gacha_rules_version: 1, best_wave: 61,
      money: 97733, diamonds: 1461, tower_inventory: { normal: 3, diamond_cannon: 2 } });
    const before = new Map(saved);
    assert.throws(() => poolChance(GACHA_POOLS.diamond, "diamond_cannon"), /ข้อมูลอัตราสุ่ม/);
    for (const amount of [1, 10]) {
      await assert.rejects(api.rollGacha("diamond", amount), /ข้อมูลอัตราสุ่ม/);
      assert.deepEqual(saved, before);
      assert.equal(rng.mock.callCount(), 0);
    }
  }
});

test("valid zero gacha weights remain zero and never receive a random result", async t => {
  const { availablePool, poolChance } = await import("../scr/data/gachaPools.js");
  const original = GACHA_POOLS.diamond;
  t.after(() => { GACHA_POOLS.diamond = original; });
  GACHA_POOLS.diamond = { ...original,
    weights: Object.fromEntries(original.towers.map(type => [type, type === "healer" ? 5 : 0])) };
  const pool = availablePool("diamond", 61);
  assert.equal(poolChance(pool, "healer"), 100);
  for (const type of pool.towers.filter(type => type !== "healer")) assert.equal(poolChance(pool, type), 0);
  const rng = t.mock.method(Math, "random", () => 0);
  for (const ticket of [0, Number.EPSILON, 0.5, 1 - Number.EPSILON]) {
    rng.mock.mockImplementation(() => ticket);
    seedRow({ balance_version: 2, gacha_rules_version: 1, best_wave: 61, diamonds: 400 });
    const draw = await api.rollGacha("diamond", 10);
    assert.deepEqual(draw.results, Array(10).fill("healer"));
    assert.equal(draw.state.diamonds, 0);
  }
});

test("ten rolls consume the same random sequence and budget as ten separate rolls", async t => {
  const tickets = [0.1, 0.5, 0.7, 0.9, 0.3, 0.64, 0.8, 0.99, 0.35, 0.5];
  let index = 0;
  t.mock.method(Math, "random", () => tickets[index++]);
  const seed = { balance_version: 2, best_wave: 61, money: 321, diamonds: 800,
    tower_inventory: { normal: 3 }, supply_points: { diamond: 8 }, first_diamond_used: false };
  seedRow(seed);
  const batch = await api.rollGacha("diamond", 10, { swapFirstHealer: true });
  assert.equal(index, 10);
  index = 0;
  seedRow(seed);
  const results = [];
  let last;
  for (let i = 0; i < 10; i++) {
    last = await api.rollGacha("diamond", 1, { swapFirstHealer: true });
    results.push(...last.results);
  }
  assert.equal(index, 10);
  assert.deepEqual(results, batch.results);
  assert.deepEqual(last.state.towerInventory, batch.state.towerInventory);
  assert.equal(last.state.diamonds, batch.state.diamonds);
  assert.equal(last.state.money, 321);
  assert.deepEqual(last.state.playerData.retiredGacha, batch.state.playerData.retiredGacha);
});

test("retired exchanges reject without reading or mutating a legacy save", async () => {
  seedRow({ diamonds: 1461, money: 97733, supply_points: { diamond: 8, money_high: 40 },
    first_diamond_used: true, tower_inventory: { diamond_cannon: 3 } });
  const before = new Map(saved);
  for (const [pool, type] of [["diamond", "healer"], ["diamond", "pomegranate_storm"], ["money_high", "vanguard"], ["missing", "missing"]]) {
    await assert.rejects(api.exchangeTower(pool, type), /ยกเลิกการแลกแต้มกาชา/);
    assert.deepEqual(saved, before);
  }
});

test("legacy gacha history is archived once and survives primary and mirror recovery", async () => {
  const { GACHA_BACKUP_KEY } = await import("../scr/systems/gachaSave.js");
  const { saveGame } = await import("../scr/systems/saveSystem.js");
  const { setPlayerData } = await import("../scr/systems/playerData.js");
  const placed = [{ type: "diamond_cannon", slotIndex: 0, level: 4, totalInvest: 4000 }];
  const inventory = { healer: 2, diamond_cannon: 3, normal: 1 };
  seedRow({ balance_version: 2, money: 97733, diamonds: 1461, best_wave: 95, wave: 95,
    armor_supply_checked: true, air_supply_checked: true, healer_supply_claims: { first: true, second: true },
    supply_points: { diamond: 8, money_high: 40 }, first_diamond_used: true,
    placed_towers: placed, tower_inventory: inventory });
  const original = saved.get("tvz_local_player");
  const first = await api.getState();
  const archived = { supplyPoints: { diamond: 8, money_high: 40 }, firstDiamondUsed: true };
  assert.deepEqual(first.playerData.retiredGacha, archived);
  assert.deepEqual(first.playerData.supplyPoints, {});
  assert.equal(Object.hasOwn(first.playerData, "firstDiamondUsed"), false);
  assert.equal(first.playerData.gachaRulesVersion, 1);
  assert.deepEqual([first.money, first.diamonds, first.placedTowers, first.towerInventory], [97733, 1461, placed, inventory]);
  assert.equal(saved.get(GACHA_BACKUP_KEY), original);
  const persisted = saved.get("tvz_local_player");
  assert.equal(Object.hasOwn(JSON.parse(persisted), "supply_points"), false);
  assert.equal(Object.hasOwn(JSON.parse(persisted), "first_diamond_used"), false);
  await api.getState();
  assert.equal(saved.get("tvz_local_player"), persisted);

  // Serialize the actual full-save shape without invoking unrelated HUD/toast UI.
  setPlayerData(first.playerData);
  Object.assign(state, { money: first.money, diamonds: first.diamonds, wave: first.wave,
    towerInventory: first.towerInventory, totalPlayTime: first.totalPlayTime,
    totalZombiesKilled: first.totalZombiesKilled, challengeSession: null,
    towers: first.placedTowers.map(tower => ({ ...tower, slot: { index: tower.slotIndex } })) });
  saveGame();
  saved.delete("tvz_local_player");
  const recovered = await api.getState({ restartWave: true });
  assert.deepEqual(recovered.playerData.retiredGacha, archived);
  assert.deepEqual([recovered.money, recovered.diamonds, recovered.placedTowers, recovered.towerInventory],
    [first.money, first.diamonds, first.placedTowers, first.towerInventory]);
  assert.equal(saved.get(GACHA_BACKUP_KEY), original);

  const stale = JSON.parse(saved.get("tvz_local_player"));
  seedRow({ ...stale, supply_points: { diamond: 8, money_high: 40 }, first_diamond_used: true });
  assert.deepEqual((await api.getState()).playerData.retiredGacha, archived);
  assert.equal(saved.get(GACHA_BACKUP_KEY), original);
});

test("field evolution preserves paid levels, live targets, damage and respawn state", async () => {
  const placed = { slotIndex: 2, type: "normal", level: 4, totalInvest: 31 };
  seedRow({ tower_inventory: { normal: 2 }, placed_towers: [placed] });
  applyFullGameData(await api.getState());
  const tower = state.towers[0];
  tower.hp = tower.maxHp / 4;
  tower.cooldown = 0.65;
  tower.respawnProgress = 0.25;
  tower.rebuildAssistUsed = 0.31;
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
  assert.equal(tower.rebuildAssistUsed, 0.31);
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
  assert.deepEqual(row.playerData.supplyPoints, {});
  assert.equal(row.playerData.retiredGacha.supplyPoints.diamond, 7);
  await assert.rejects(api.prestige());
  seedRow({ prestige_level: 1, wave: 2, best_wave: 120 });
  assert.equal((await api.getPrestige()).canPrestige, false);
  seedRow({ prestige_level: 1, wave: 99, run_best_wave: 99, best_wave: 120 });
  await deployStarter();
  await api.startWave();
  await api.completeWave();
  assert.equal((await api.getPrestige()).canPrestige, true);
});

test("first Prestige unlocks exactly 1x and 2x in campaign and challenge, with legacy saves and reloads", async t => {
  // Applying a high-wave save legitimately notifies achievements in the real
  // client. Provide the same minimal toast DOM used by controller tests.
  const previousDocument = globalThis.document;
  if (!previousDocument) {
    const toast = { style: { setProperty() {} }, classList: { add() {}, remove() {} },
      textContent: "", insertAdjacentHTML() {} };
    globalThis.document = { getElementById: () => toast };
    t.after(() => { delete globalThis.document; });
  }
  t.mock.method(globalThis, "setTimeout", callback => { callback(); return 0; });
  const profile = await import("../scr/systems/playerData.js");
  const { maxBattleSpeed, getBattleSpeed, setBattleSpeed, loadPlayerData } = profile;
  seedRow({ wave: 99, run_best_wave: 99, best_wave: 99 });
  applyFullGameData(await api.getState());
  profile.playerData.settings.gameSpeed = 2;
  profile.playerData.prestigeLevel = 99;
  assert.equal(maxBattleSpeed(), 1);
  assert.equal(getBattleSpeed(), 1);
  profile.playerData.settings.gameSpeed = 1;
  assert.equal(setBattleSpeed(2), false);
  assert.equal((await api.getPrestige()).canPrestige, false);
  await assert.rejects(api.prestige());
  await deployStarter();
  await api.startWave();
  assert.equal((await api.getPrestige()).canPrestige, false);
  await api.completeWave();
  assert.equal((await api.getPrestige()).canPrestige, true);
  await api.startWave();
  assert.equal((await api.getPrestige()).canPrestige, false);
  await assert.rejects(api.prestige(), /เวฟ/);
  await api.failWave();
  const first = await api.prestige();
  applyFullGameData(first.state);
  assert.equal(first.state.wave, 1);
  assert.equal(first.state.playerData.prestigeLevel, 1);
  assert.equal(maxBattleSpeed(), 2);
  assert.equal(getBattleSpeed(), 1);
  assert.equal(setBattleSpeed(2), true);
  assert.equal(setBattleSpeed(3), false);
  assert.equal(getBattleSpeed(), 2);
  for (const invalid of [0, -1, 1.5, 3, Infinity, NaN, "2"]) {
    assert.equal(setBattleSpeed(invalid), false);
    profile.playerData.settings.gameSpeed = invalid;
    assert.equal(getBattleSpeed(), 1);
  }
  assert.equal(setBattleSpeed(2), true);
  applyFullGameData(await api.getState());
  assert.equal(getBattleSpeed(), 2);
  loadPlayerData();
  assert.equal(getBattleSpeed(), 2);
  applyFullGameData((await api.startChallenge("speedrun")).state);
  assert.equal(maxBattleSpeed(), 2);
  assert.equal(getBattleSpeed(), 2);
  assert.equal((await api.getPrestige()).canPrestige, false);
  await assert.rejects(api.prestige());
  assert.equal(setBattleSpeed(1), true);
  assert.equal(setBattleSpeed(2), true);
  applyFullGameData((await api.exitChallenge()).state);
  assert.equal(getBattleSpeed(), 2);
  seedRow({ wave: 1, best_wave: 120, prestige_level: 5, run_best_wave: 1 });
  applyFullGameData(await api.getState());
  assert.equal(maxBattleSpeed(), 2);
  assert.equal(setBattleSpeed(4), false);
  // Mirror recovery keeps current-run eligibility independent of lifetime best.
  seedRow({ wave: 100, best_wave: 120, prestige_level: 1, run_best_wave: 100 });
  const snapshot = await api.getState();
  saved.set("tvz_fullsave", JSON.stringify(snapshot));
  saved.delete("tvz_local_player");
  assert.equal((await api.getPrestige()).canPrestige, true);
  seedRow({ wave: 1, best_wave: 120, prestige_level: 0, run_best_wave: 1 });
  applyFullGameData(await api.getState());
  assert.equal(getBattleSpeed(), 1, "restoring an unprestiged save cannot keep 2x");
  assert.equal(profile.playerData.settings.gameSpeed, 1);
  for (const malformed of [-1, 1.5, "Infinity"]) {
    seedRow({ wave: 1, prestige_level: malformed });
    applyFullGameData(await api.getState());
    assert.equal(maxBattleSpeed(), 1);
  }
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
    await deployStarter();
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
    } else await deployStarter();
    await api.startWave();
    assert.equal((await api.killZombie(0)).rewardMoney, gold);
    const result = await api.completeWave();
    assert.equal(result.rewardMoney, gold * 2);
    assert.equal(result.state.money - 100, gold * 3);
    if (mode) await api.exitChallenge();
  }
});

test("the arena requires a settled campaign and borrows owned forms at level one", async () => {
  seedRow({
    wave: 65, best_wave: 99, prestige_level: 2, money: 4500, diamonds: 70,
    total_play_time: 630, tower_inventory: { storm: 3, rapid_evo1: 1 },
    placed_towers: [{ slotIndex: 0, type: "rapid_evo1", level: 4, totalInvest: 90 }, { slotIndex: 1, type: "normal", level: 7 }],
    challenge_session: { id: "speedrun" }, challenge_best: { speedrun: { score: 1234, elapsedSeconds: 112 } },
  });
  await api.getState({ restartWave: true });
  await api.startWave();
  await assert.rejects(api.startChallenge("one_tower"), /ถอนกำลัง/);
  await api.failWave();
  const stored = saved.get("tvz_local_player");
  assert.equal(JSON.parse(stored).active_wave, null);
  const one = (await api.startChallenge("one_tower")).state;
  assert.equal(one.wave, 1);
  assert.equal(one.totalPlayTime, 0);
  assert.equal(one.money, 100);
  assert.deepEqual(one.placedTowers, []);
  assert.deepEqual(one.towerInventory, { storm: 3, rapid_evo1: 2, normal: 1, healer: 2 });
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
  await assert.rejects(api.killZombie(0), /ไม่มีเวฟ/);
  assert.equal((await api.getState()).wave, 65);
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
  assert.equal(summary.reason, "จบการท้าทายด้วยตนเอง");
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

test("wave unlocks retain advertised odds and six independent rolls from first-clear gems", async t => {
  t.mock.method(Math, "random", () => 0);
  const { availablePool, poolChance } = await import("../scr/data/gachaPools.js");
  seedRow({ wave: 20, best_wave: 20, diamonds: 40, supply_points: { diamond: 5 } });
  await assert.rejects(api.rollGacha("diamond", 1));
  await assert.rejects(api.exchangeTower("diamond", "diamond_cannon"));
  const early = { diamond_cannon: 25, healer: 20 };
  const mid = { ...early, prism_cannon: 18, pulse_relay: 15 };
  const full = { ...mid, pomegranate_storm: 12, barrier_relay: 10 };
  for (const [wave, weights] of [[21, early], [40, early], [41, mid], [60, mid], [61, full]]) {
    const pool = availablePool("diamond", wave);
    assert.deepEqual(pool.towers, Object.keys(weights));
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    for (const type of pool.towers) assert.ok(Math.abs(poolChance(pool, type) - 100 * weights[type] / total) < 1e-12);
  }
  seedRow({ wave: 1, best_wave: 21, supply_points: { diamond: 5 } });
  await assert.rejects(api.exchangeTower("diamond", "prism_cannon"));
  await assert.rejects(api.exchangeTower("diamond", "healer"), /ยกเลิกการแลกแต้มกาชา/);
  saved.clear();
  await deployStarter();
  const drawAt = [];
  for (let wave = 1; wave <= 100; wave++) {
    await api.startWave();
    const result = await api.completeWave();
    if (result.state.diamonds >= 40) {
      drawAt.push(wave);
      await api.rollGacha("diamond", 1);
    }
  }
  assert.deepEqual(drawAt, [20, 40, 50, 70, 90, 100]);
  const afterDraws = await api.getState();
  assert.equal(afterDraws.towerInventory.diamond_cannon, 6);
  assert.equal(afterDraws.towerInventory.pomegranate_storm, undefined);
  assert.deepEqual(afterDraws.playerData.supplyPoints, {});
  await api.prestige();
  await deployStarter();
  for (let wave = 1; wave <= 20; wave++) {
    await api.startWave();
    const result = await api.completeWave();
    assert.equal(result.firstClearDiamonds, 0);
    assert.equal(result.state.diamonds, 0);
  }
});

test("old diamond levels transfer as upgrade credit and gold refunds retain their source", async () => {
  const { investmentAtLevel, upgradePrice } = await import("../scr/data/towerUpgrades.js");
  seedRow({ money: 37, diamonds: 9, tower_inventory: { normal: 1 },
    placed_towers: [{ type: "diamond_cannon", slotIndex: 2, level: 5, totalInvest: 150 }] });
  const original = saved.get("tvz_local_player");
  const row = await api.getState();
  assert.equal(api.getBalanceBackup(), original);
  assert.equal(investmentAtLevel("diamond_cannon", 5), 8000);
  assert.equal(investmentAtLevel("diamond_cannon_evo1", 5), 8000);
  assert.equal(investmentAtLevel("diamond_cannon_evo1", 10), 16000);
  for (const [type, level, budget] of [["healer",5,6000], ["sentinel",15,6000], ["prism_cannon",6,14000], ["pomegranate_storm",10,18000]]) {
    assert.equal(investmentAtLevel(type, level), budget);
  }
  assert.equal(row.placedTowers[0].level, 5);
  await api.startWave();
  await assert.rejects(api.sellTower(2));
  await api.failWave();
  const stored = (await api.sellTower(2)).state;
  assert.deepEqual([stored.money, stored.diamonds, stored.playerData.upgradeCredit], [37, 9, 8000]);
  await api.placeTower("normal", 2);
  let upgraded = (await api.upgradeTower(2)).state;
  assert.equal(upgraded.playerData.upgradeCredit, 8000 - upgradePrice("normal",1));
  assert.equal(upgraded.money, 37);
  assert.equal((await api.sellTower(2)).state.playerData.upgradeCredit, 8000);
  await api.placeTower("diamond_cannon", 2);
  for (let level = 1; level < 5; level++) upgraded = (await api.upgradeTower(2)).state;
  assert.deepEqual([upgraded.money, upgraded.diamonds, upgraded.playerData.upgradeCredit], [37, 9, 0]);
  assert.equal(api.getBalanceBackup(), original);
  api.restoreBalanceBackup();
  assert.equal(saved.get("tvz_local_player"), original);
  assert.equal((await api.getState()).placedTowers[0].creditInvest, 8000);
});

test("boss-first and highest-HP select independently and a manual focus still wins", async () => {
  const { getTowerTarget, Tower } = await import("../scr/entities/Tower.js");
  const tower = new Tower(0, 0, "normal");
  const minion = { x: 10, y: 0, moveType: "ground", hp: 120, maxHp: 150 };
  const boss = { ...minion, isBoss: true, maxHp: 1000 };
  state.zombies = [minion, boss];
  for (const mode of ["maxHpHigh", "bossFirst"]) {
    tower.targetMode = mode;
    assert.equal(getTowerTarget(tower), boss);
  }
  boss.maxHp = 125;
  assert.equal(getTowerTarget(tower), boss);
  tower.targetMode = "maxHpHigh";
  assert.equal(getTowerTarget(tower), minion);
  tower.targetMode = "bossFirst";
  state.focusedZombie = minion;
  assert.equal(getTowerTarget(tower), minion);
  state.focusedZombie = null;
  boss.moveType = "air";
  assert.equal(getTowerTarget(tower), minion);
});

test("retired direct recruits reject without charging; daily diamonds and arena bosses keep their rewards", async () => {
  const { selectDailyQuests } = await import("../scr/data/dailyQuests.js");
  const { DAILY_LOGIN_REWARDS } = await import("../scr/data/dailyRewards.js");
  for (const day of DAILY_LOGIN_REWARDS) {
    const quests = selectDailyQuests(1, "2026-12-0" + day.day);
    assert.equal(day.diamonds + quests.reduce((n, quest) => n + quest.reward.diamonds, 0), 2);
  }
  for (const level of [1, 10, 20, 300]) assert.equal(getChallengeDefinition("speedrun", level).rewardDiamonds, level % 10 ? 0 : 2);
  seedRow({ money: 100000, diamonds: 1000, tower_inventory: { normal: 3 } });
  const before = new Map(saved);
  for (const [key, type] of [["money_basic", "soldier"], ["money_mid", "gunner"], ["money_high", "artillery"], ["diamond", "pomegranate_storm"]]) {
    await assert.rejects(api.recruitTower(key, type), /ยกเลิกการซื้อป้อมโดยตรง/);
    assert.deepEqual(saved, before);
    assert.equal(Object.hasOwn(GACHA_POOLS[key], "recruits"), false);
  }
});

test("boss module choices persist; revisits and Prestige pay parts without duplicating offers", async () => {
  seedRow({ wave: 100, best_wave: 100, money: 20, diamonds: 5 });
  await deployStarter();
  await api.startWave();
  const clear = await api.completeWave();
  const [offer] = clear.state.playerData.modules.offers;
  assert.equal(offer.wave, 100);
  assert.equal(new Set(offer.choices).size, 3);
  assert.equal(clear.moduleParts, 3);
  assert.deepEqual((await api.getState()).playerData.modules.offers, [offer]);
  await api.startWave({ practice: true });
  await api.failWave();
  assert.equal((await api.getState()).playerData.modules.parts, 3);
  await api.startWave({ practice: true });
  const practice = await api.completeWave();
  assert.deepEqual([practice.firstClearDiamonds, practice.moduleParts, practice.state.wave], [0, 2, 101]);
  const [id] = offer.choices;
  await api.claimBossModule(100, id);
  await assert.rejects(api.claimBossModule(100, id));
  const before = (await api.getState()).playerData.modules;
  assert.deepEqual((await api.prestige()).state.playerData.modules, before);
});

test("module stocks, two-slot effects, costs and health survive upgrades, unequipping, storage and reload", async () => {
  const { upgradePrice } = await import("../scr/data/towerUpgrades.js");
  seedRow({ balance_version: 1, money: 20000, diamonds: 17,
    modules: { stock: { payload: 2, plating: 1 }, parts: 10, offers: [] },
    placed_towers: [{ type: "diamond_cannon", slotIndex: 0, level: 1, totalInvest: 0 }] });
  applyFullGameData(await api.getState());
  const tower = state.towers[0];
  tower.hp = tower.maxHp / 4;
  tower.cooldown = .85;
  applyFullGameData((await api.equipModule(0, "attack", "payload")).state);
  applyFullGameData((await api.equipModule(0, "utility", "plating")).state);
  assert.equal(tower.damage, TOWER_TYPES.diamond_cannon.damage * 1.12);
  assert.equal(tower.hp / tower.maxHp, .25);
  assert.equal(tower.maxHp, TOWER_TYPES.diamond_cannon.hp * 1.2);
  await assert.rejects(api.equipModule(0, "attack", "plating"));
  assert.equal((await api.salvageModule("payload")).state.playerData.modules.parts, 12);
  await assert.rejects(api.salvageModule("payload"));
  const craft = (await api.craftModule("hunter")).state;
  assert.deepEqual([craft.playerData.modules.parts, craft.diamonds], [2, 17]);
  await assert.rejects(api.craftModule("loader"));
  await api.startWave();
  await assert.rejects(api.equipModule(0, "attack", "hunter"));
  await assert.rejects(api.upgradeTower(0), /เตรียม|จบเวฟ|ต่อสู้|ระหว่าง/);
  await api.failWave();
  const upgraded = (await api.upgradeTower(0)).state;
  assert.deepEqual([upgraded.money, upgraded.diamonds], [20000 - upgradePrice("diamond_cannon", 1), 17]);
  applyFullGameData(upgraded);
  assert.equal(tower.hp / tower.maxHp, .25);
  assert.equal(tower.cooldown, .85);
  const swapped = (await api.equipModule(0, "attack", "hunter")).state;
  applyFullGameData(swapped);
  assert.deepEqual(swapped.playerData.modules.stock, { payload: 1, plating: 0, hunter: 0 });
  assert.equal(tower.modules.utility, "plating");
  const damage = tower.damage;
  assert.equal(tower.bossDamageFactor, 1.2 / .95);
  state.towers.length = 0;
  applyFullGameData(await api.getState());
  assert.equal(state.towers[0].damage, damage);
  const returned = (await api.sellTower(0)).state;
  assert.deepEqual(returned.playerData.modules.stock, { payload: 1, plating: 1, hunter: 1 });
  assert.equal(returned.money, 20000);
  await api.startChallenge("one_tower");
  try {
    await api.placeTower("diamond_cannon", 0);
    await assert.rejects(api.equipModule(0, "attack", "hunter"));
    await assert.rejects(api.craftModule("hunter"));
  } finally { await api.exitChallenge(); }
});

test("a hunter chain adjusts damage per target without compounding the boss bonus or striking twice", () => {
  const make = (x, isBoss) => ({ x, y: 0, type: "ground", hp: 1000, armor: 0, isBoss });
  const targets = [make(10, true), make(20, false), make(30, true), make(40, false), make(50, false)];
  state.zombies = targets;
  const bolt = new LightningBullet(0, 0, targets[0], 95, TOWER_TYPES.pomegranate_storm, "#fff", null, 1.2 / .95);
  assert.equal(bolt.hitTargets.length, 4);
  assert.deepEqual(targets.map(t => 1000 - t.hp), [120, 95 * .75, 120 * .75 ** 2, 95 * .75 ** 3, 0]);
});

test("repositioning two deployed copies transfers their level, aim, modules and live state together", async () => {
  const { moveTower } = await import("../scr/systems/towerSystem.js");
  seedRow({ balance_version: 1, placed_towers: [
    { type: "soldier", slotIndex: 1, level: 5, totalInvest: 280, modules: { utility: "plating" }, targetMode: "bossFirst" },
    { type: "soldier", slotIndex: 5, level: 2, totalInvest: 45 },
  ] });
  applyFullGameData(await api.getState());
  const first = state.buildSlots[1].towerRef;
  const second = state.buildSlots[5].towerRef;
  first.hp = 51; first.cooldown = .42;
  await moveTower(1, 5);
  assert.equal(state.buildSlots[5].towerRef, first);
  assert.equal(state.buildSlots[1].towerRef, second);
  assert.deepEqual([first.hp, first.cooldown, first.level, first.modules.utility], [51, .42, 5, "plating"]);
  await moveTower(5, 0);
  assert.equal(state.buildSlots[0].towerRef, first);
  assert.equal(state.buildSlots[5].occupied, false);
  await api.startWave();
  await assert.rejects(api.moveTower(0, 5));
  const persisted = (await api.getState({ restartWave: true })).placedTowers.find(t => t.slotIndex === 0);
  assert.deepEqual([persisted.level, persisted.targetMode, persisted.modules.utility], [5, "bossFirst", "plating"]);
});

test("a legacy client snapshot can recover the roster when the primary slot is missing", async () => {
  const mirror = JSON.stringify({ money: 271, diamonds: 18, wave: 32, totalZombiesKilled: 200,
    towerInventory: { healer: 1 }, placedTowers: [{ slotIndex: 2, type: "prism_cannon", level: 4, totalInvest: 400 }],
    playerData: { name: "เดิม", bestWave: 51, supplyPoints: { diamond: 3 } } });
  saved.set("tvz_fullsave", mirror);
  const row = await api.getState({ restartWave: true });
  assert.deepEqual([row.money, row.diamonds, row.wave, row.playerData.bestWave], [271, 18, 32, 51]);
  assert.equal(row.placedTowers[0].level, 4);
  assert.ok(row.placedTowers[0].creditInvest > 400);
  assert.deepEqual(row.playerData.supplyPoints, {});
  assert.deepEqual(row.playerData.retiredGacha.supplyPoints, { diamond: 3 });
  assert.equal(api.getBalanceBackup(), mirror);
  api.restoreBalanceBackup();
  assert.deepEqual(await api.getState(), row);
});

// The former 90-second DPS upper-bound test belonged to the retired timed
// candidate. Survival's sampled W300 gates now live in survival_regression.mjs.
test("campaign combat remains active beyond 60 seconds without a challenge deadline", async () => {
  await deployStarter();
  const started = await api.startWave();
  assert.equal(started.challengeSession, null);
  await api.heartbeat(61);
  assert.ok(JSON.parse(saved.get("tvz_local_player")).active_wave);
  assert.ok((await api.killZombie(0)).rewardMoney > 0);
});

test("an empty campaign cannot start and active combat cannot replace or upgrade deployed towers", async () => {
  await assert.rejects(api.startWave(), /วางป้อม/);
  seedRow({ balance_version: 2, money: 10000, tower_inventory: { normal: 3, rapid: 2 },
    placed_towers: [{ type: "normal", slotIndex: 0, level: 1, totalInvest: 0 }] });
  await api.startWave();
  const before = saved.get("tvz_local_player");
  await assert.rejects(api.placeTower("rapid", 1), /เตรียมเวฟ/);
  await assert.rejects(api.upgradeTower(0), /เตรียมเวฟ/);
  await assert.rejects(api.evolve("normal", 0), /เตรียมเวฟ/);
  assert.equal(saved.get("tvz_local_player"), before);
  await api.failWave();
  assert.equal((await api.upgradeTower(0)).state.placedTowers[0].level, 2);
  assert.equal((await api.placeTower("rapid", 1)).state.placedTowers.length, 2);
});

test("wave 15 and 35 healer supplies are one-time grants through retries, practice, Prestige and mirror recovery", async () => {
  await deployStarter();
  let row;
  for (let wave = 1; wave <= 35; wave++) {
    if (wave === 15) {
      await api.startWave();
      row = (await api.failWave()).state;
      assert.equal(row.towerInventory.healer || 0, 0);
    }
    await api.startWave();
    const result = await api.completeWave(); row = result.state;
    assert.equal(result.healerSupplyGranted, [15, 35].includes(wave) ? 1 : 0, `wave ${wave}`);
    assert.equal(row.towerInventory.healer || 0, wave < 15 ? 0 : wave < 35 ? 1 : 2);
  }
  assert.deepEqual(row.playerData.healerSupplyClaims, { first: true, second: true });
  await api.startWave({ practice: true });
  assert.equal((await api.completeWave()).healerSupplyGranted, 0);
  assert.equal((await api.getState()).towerInventory.healer, 2);
  const savedRow = JSON.parse(saved.get("tvz_local_player"));
  savedRow.best_wave = 101; savedRow.run_best_wave = 101; savedRow.wave = 101;
  seedRow(savedRow);
  row = (await api.prestige()).state;
  assert.deepEqual(row.playerData.healerSupplyClaims, { first: true, second: true });
  assert.equal(row.towerInventory.healer, 2);
  saved.set("tvz_fullsave", JSON.stringify(row)); saved.delete("tvz_local_player");
  const recovered = await api.getState();
  assert.equal(recovered.towerInventory.healer, 2);
  assert.deepEqual(recovered.playerData.healerSupplyClaims, { first: true, second: true });
});

test("legacy accounts receive missing healer milestones once and keep their first-clear watermark", async () => {
  seedRow({ balance_version: 1, best_wave: 100, wave: 15, tower_inventory: { normal: 1 } });
  let row = await api.getState();
  assert.equal(row.towerInventory.healer, 2);
  assert.equal(row.playerData.firstClearLegacyThrough, 99);
  assert.equal((await api.getState()).towerInventory.healer, 2);
  await deployStarter(); await api.startWave();
  const result = await api.completeWave();
  assert.equal(result.firstClearDiamonds, 0);
  assert.equal(result.firstClearGold, 0);
  assert.equal(result.healerSupplyGranted, 0);
});

test("first-clear ledgers prevent duplicate bonuses even if a later client lowers lifetime best", async () => {
  seedRow({ balance_version: 2, wave: 10, best_wave: 10,
    placed_towers: [{ type: "normal", slotIndex: 0, level: 1 }] });
  await api.startWave();
  const first = await api.completeWave();
  assert.equal(first.firstClearDiamonds, 20);
  assert.equal(first.state.playerData.claimedFirstClears[10], true);
  const row = JSON.parse(saved.get("tvz_local_player")); row.wave = 10; row.best_wave = 1; seedRow(row);
  await api.startWave();
  const replay = await api.completeWave();
  assert.equal(replay.firstClearDiamonds, 0);
  assert.equal(replay.firstClearGold, 0);
  assert.equal(replay.state.playerData.modules.offers.length, first.state.playerData.modules.offers.length);
});

test("S2 migration preserves paid gold and refunds retired repair modules exactly once", async () => {
  const { MODULES, moduleBonuses } = await import("../scr/data/modules.js");
  seedRow({ balance_version: 1, money: 37, diamonds: 9, upgrade_credit: 0,
    modules: { stock: { repair: 2, payload: 1 }, parts: 7, offers: [{ wave: 100, choices: ["repair", "payload", "plating"] }] },
    placed_towers: [{ type: "diamond_cannon", slotIndex: 0, level: 5, totalInvest: 8000, creditInvest: 0, modules: { utility: "repair" } }] });
  const original = saved.get("tvz_local_player");
  const row = await api.getState();
  assert.equal(row.placedTowers[0].totalInvest, 8000);
  assert.equal(row.placedTowers[0].creditInvest, 0);
  assert.equal(row.playerData.upgradeCredit, 0);
  assert.equal(row.playerData.modules.parts, 37);
  assert.equal(row.playerData.modules.stock.repair, undefined);
  assert.equal(row.placedTowers[0].modules.utility, undefined);
  assert.ok(row.playerData.modules.offers[0].choices.every(id => MODULES[id]));
  assert.equal(new Set(row.playerData.modules.offers[0].choices).size, 3);
  assert.equal((await api.getState()).playerData.modules.parts, 37);
  assert.equal(saved.get("tvz_before_survival_s2"), original);
  assert.equal(moduleBonuses({ utility: "repair" }).rebuild, 1);
});

test("the complete achievement catalog pays at most 20 gems and its claims survive Prestige and mirror recovery", async () => {
  const { ACHIEVEMENTS } = await import("../scr/data/achievements.js");
  assert.equal(ACHIEVEMENTS.reduce((sum, def) => sum + def.reward.diamonds, 0), 20);
  assert.equal(ACHIEVEMENTS.reduce((sum, def) => sum + def.reward.money, 0), 53650);
  assert.deepEqual(ACHIEVEMENTS.filter(def => def.reward.diamonds).map(def => [def.id, def.reward.diamonds]),
    [["wave_10", 1], ["wave_30", 2], ["wave_60", 3], ["wave_100", 6], ["wave_150", 8]]);
  seedRow({ balance_version: 2, best_wave: 150, run_best_wave: 150, wave: 150,
    level: 100, total_zombies_killed: 100000, total_money_earned: 1000000, diamonds: 7 });
  for (const def of ACHIEVEMENTS) {
    await api.claimAchievement(def.id);
    await assert.rejects(api.claimAchievement(def.id), /รับรางวัล.*แล้ว/);
  }
  assert.equal((await api.getState()).diamonds, 27);
  const afterPrestige = (await api.prestige()).state;
  assert.equal(afterPrestige.diamonds, 27);
  saved.set("tvz_fullsave", JSON.stringify(afterPrestige)); saved.delete("tvz_local_player");
  assert.equal((await api.getState()).diamonds, 27);
  assert.ok((await api.getAchievements()).achievements.every(def => def.claimed));
  await assert.rejects(api.claimAchievement("wave_150"), /รับรางวัล.*แล้ว/);
});

test("reducing future achievement rewards never claws back legacy wallets or reopens claimed rewards", async () => {
  const { ACHIEVEMENTS } = await import("../scr/data/achievements.js");
  seedRow({ balance_version: 1, diamonds: 458, best_wave: 150, wave: 150,
    achievements: Object.fromEntries(ACHIEVEMENTS.map(def => [def.id, true])) });
  assert.equal((await api.getState()).diamonds, 458);
  assert.ok((await api.getAchievements()).achievements.every(def => def.claimed));
  assert.equal((await api.prestige()).state.diamonds, 458);
  await assert.rejects(api.claimAchievement("wave_100"), /รับรางวัล.*แล้ว/);
});



test("Prestige and client mirror recovery preserve daily quest claims and one-time supply checks", async () => {
  const { saveGame } = await import("../scr/systems/saveSystem.js");
  const { selectDailyQuests } = await import("../scr/data/dailyQuests.js");
  const today = new Date().toISOString().slice(0, 10);
  const counts = { kill: 100, wave: 10, gacha: 10, money: 3000, boss: 2 };
  const firstQuest = selectDailyQuests(1, today)[0];
  seedRow({ balance_version: 2, gacha_rules_version: 1,
    wave: 100, best_wave: 100, run_best_wave: 100, diamonds: 17,
    tower_inventory: { normal: 1 }, armor_supply_checked: true, air_supply_checked: true,
    air_supply_swap: false, healer_supply_claims: { first: true, second: true },
    claimed_first_clears: { 5: true, 10: true },
    daily_quest_date: today, daily_quest_progress: { counts, claimed: [] } });
  await api.claimDailyQuest(firstQuest.id);
  const after = (await api.prestige()).state;
  assert.equal(after.wave, 1);
  assert.equal(after.money, 100);
  assert.equal(after.diamonds, 18);
  assert.equal(after.playerData.bestWave, 100);
  assert.equal(after.playerData.armorSupplyChecked, true);
  assert.equal(after.playerData.airSupplyChecked, true);
  assert.equal(after.playerData.dailyQuestDate, today);
  assert.deepEqual(after.playerData.dailyQuestProgress, { counts, claimed: [firstQuest.id] });
  await assert.rejects(api.claimDailyQuest(firstQuest.id), /รับรางวัลเควสนี้ไปแล้ว/);

  // Use the real UI save path, not an independently fabricated recovery record.
  applyFullGameData(after);
  saveGame();
  const mirror = saved.get("tvz_fullsave");
  for (const primary of [null, "{invalid json"]) {
    saved.set("tvz_fullsave", mirror);
    if (primary === null) saved.delete("tvz_local_player");
    else saved.set("tvz_local_player", primary);
    const recovered = await api.getState({ restartWave: true });
    assert.equal(recovered.playerData.armorSupplyChecked, true);
    assert.equal(recovered.playerData.airSupplyChecked, true);
    assert.equal(recovered.playerData.airSupplySwap, false);
    assert.equal(recovered.playerData.dailyQuestDate, today);
    assert.deepEqual(recovered.playerData.dailyQuestProgress, after.playerData.dailyQuestProgress);
    assert.equal(recovered.diamonds, 18);
    assert.ok((await api.getDailyQuests()).quests.find(q => q.id === firstQuest.id).claimed);
    await assert.rejects(api.claimDailyQuest(firstQuest.id), /รับรางวัลเควสนี้ไปแล้ว/);
    await deployStarter();
    for (let wave = 1; wave <= 12; wave++) {
      await api.startWave();
      const result = await api.completeWave();
      assert.equal(result.armorSupplyGranted, false);
      assert.equal(result.airSupplyGranted, false);
      assert.equal(result.firstClearDiamonds, 0);
      assert.equal(result.firstClearGold, 0);
      assert.equal(result.state.towerInventory.soldier || 0, 0);
      assert.equal(result.state.towerInventory.rapid || 0, 0);
    }
    await assert.rejects(api.claimDailyQuest(firstQuest.id), /รับรางวัลเควสนี้ไปแล้ว/);
    assert.equal((await api.getState()).diamonds, 18);
  }

  // Recovery must not turn a daily claim into a permanent lock on later days.
  const yesterday = JSON.parse(mirror);
  yesterday.playerData.dailyQuestDate = "2000-01-01";
  saved.set("tvz_fullsave", JSON.stringify(yesterday));
  saved.delete("tvz_local_player");
  const quests = await api.getDailyQuests();
  assert.ok(quests.quests.every(q => !q.claimed && q.progress === 0));
});

test("legacy mirrors infer past supply checks, while new mirrors retain explicit unchecked gates", async () => {
  const { saveGame } = await import("../scr/systems/saveSystem.js");
  const old = { balanceVersion: 2, wave: 1, money: 100, diamonds: 0,
    towerInventory: { normal: 1 }, placedTowers: [],
    playerData: { bestWave: 100, runBestWave: 1, prestigeLevel: 1 } };
  saved.set("tvz_fullsave", JSON.stringify(old));
  let row = await api.getState();
  assert.equal(row.playerData.armorSupplyChecked, true);
  assert.equal(row.playerData.airSupplyChecked, true);
  assert.equal(row.towerInventory.soldier || 0, 0);
  assert.equal(row.towerInventory.rapid || 0, 0);

  saved.clear();
  seedRow({ balance_version: 2, gacha_rules_version: 1, wave: 7,
    tower_inventory: { normal: 1 }, armor_supply_checked: false, air_supply_checked: false });
  row = await api.getState();
  assert.equal(row.playerData.armorSupplyChecked, false);
  assert.equal(row.playerData.airSupplyChecked, false);
  applyFullGameData(row);
  saveGame();
  saved.delete("tvz_local_player");
  row = await api.getState();
  assert.equal(row.playerData.armorSupplyChecked, false);
  assert.equal(row.playerData.airSupplyChecked, false);
  await deployStarter();
  for (let wave = 7; wave <= 12; wave++) {
    await api.startWave();
    const result = await api.completeWave();
    assert.equal(result.armorSupplyGranted, wave === 7);
    // The soldier from the armor gate does not shoot air.
    assert.equal(result.airSupplyGranted, wave === 11);
  }
  row = await api.getState();
  assert.equal(row.towerInventory.soldier, 1);
  assert.equal(row.towerInventory.rapid, 1);
});

test("preparation preview matches actual issued roster without starting a battle or spending rewards", async () => {
  const { waveRoster, previewRoster } = await import("../scr/systems/waveGenerator.js");
  for (const wave of [1, 5, 8, 10, 64, 74, 100, 300, 1000]) {
    seedRow({ wave, best_wave: wave, placed_towers: [{ type: "normal", slotIndex: 0, level: 1 }] });
    const loaded = await api.getState({ restartWave: true });
    const before = saved.get("tvz_local_player");
    const preview = previewRoster(waveRoster(loaded.wave, loaded.playerData.challengeSession));
    assert.ok(preview.length);
    assert.equal(saved.get("tvz_local_player"), before);
    assert.equal(JSON.parse(before).active_wave, null);
    const issued = (await api.startWave()).enemies;
    assert.deepEqual(preview, previewRoster(issued));
    for (const [i, group] of preview.entries()) {
      const enemy = issued[i];
      assert.deepEqual([group.hp, group.damage, group.speed, group.armor, group.regenPercent],
        [enemy.hp, enemy.damage, enemy.speed, enemy.armor || 0, enemy.regenPercent || 0]);
      assert.ok(group.hp > 0 && group.damage > 0 && group.speed > 0);
    }
    if (wave === 8) {
      const scout = preview.find(e => e.key === "armored_ground");
      assert.deepEqual([scout.hp, scout.damage, scout.armor], [68, 7, 2]);
    }
    if (wave === 10) {
      const boss = preview.find(e => e.isBoss);
      assert.deepEqual([boss.hp, boss.damage, boss.armor], [900, 20, 3]);
    }
    await api.failWave();
  }
  for (const id of ["one_tower", "no_upgrade", "speedrun"]) {
    const { state: loaded } = await api.startChallenge(id);
    await api.placeTower("normal", 0);
    const preview = previewRoster(waveRoster(loaded.wave, loaded.playerData.challengeSession));
    const issued = (await api.startWave()).enemies;
    assert.deepEqual(preview, previewRoster(issued));
    for (const [i, group] of preview.entries()) {
      assert.deepEqual([group.hp, group.damage, group.speed, group.armor, group.regenPercent],
        [issued[i].hp, issued[i].damage, issued[i].speed, issued[i].armor || 0, issued[i].regenPercent || 0]);
    }
    const result = await api.exitChallenge();
    assert.equal(result.summary.reason, "จบการท้าทายด้วยตนเอง");
    assert.deepEqual(result.summary.rewards, { money: 0, diamonds: 0 });
    assert.equal(JSON.parse(saved.get("tvz_local_player")).active_wave, null);
  }
});
