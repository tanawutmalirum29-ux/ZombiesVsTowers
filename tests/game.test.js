import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { api } from "../scr/systems/api.js";
import { state, buildSlotLayout } from "../scr/core/state.js";
import { GACHA_POOLS } from "../scr/data/gachaPools.js";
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
  assert.ok(playerData.skins.unlocked.rapid.includes("Songkran"));
  assert.ok(playerData.zombieSkin.owned.ground_melee.includes("Songkran"));
  assert.deepEqual(playerData.mapTheme.owned, ["default", "Songkran", "lava", "forest"]);
  for (const [type, skins] of Object.entries(playerData.skins.unlocked)) {
    for (const skin of skins) await api.equipTowerSkin(type, skin);
  }
  for (const [type, skins] of Object.entries(playerData.zombieSkin.owned)) {
    for (const skin of skins) await api.equipZombieSkin(type, skin);
  }
  for (const theme of playerData.mapTheme.owned) await api.equipMapTheme(theme);

  await assert.rejects(api.equipZombieSkin("air_lightning", "Songkran"));
  await assert.rejects(api.equipTowerSkin("rapid", "obsidian"));
  await assert.rejects(api.equipMapTheme("missing"));
  const reloaded = await api.getState();
  assert.equal(reloaded.playerData.skins.equipped.normal, "obsidian");
  assert.equal(reloaded.playerData.zombieSkin.equipped.ground_melee, "Songkran");
  assert.equal(reloaded.playerData.mapTheme.equipped, "forest");
  assert.equal(reloaded.money, money);
  assert.equal(reloaded.diamonds, diamonds);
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
