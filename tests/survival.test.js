import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, before, beforeEach, describe, test } from "node:test";
import "../devtools/headless_env.js";
import { state, buildSlotLayout } from "../scr/core/state.js";
import { Tower, destroyTower, resolveHealerPulses } from "../scr/entities/Tower.js";
import { Zombie, setZombieMapConfig } from "../scr/entities/Zombie.js";
import { ZombieBullet } from "../scr/entities/ZombieProjectiles.js";
import { setTowerStats } from "../scr/data/towerUpgrades.js";
import { TOWER_TYPES } from "../scr/data/towerTypes.js";
import { generateWave } from "../scr/systems/waveGenerator.js";
import { advanceCombatStep } from "../scr/systems/combatStep.js";
import { advanceBattleSimulation } from "../scr/core/gameLoop.js";
import { isOperational, allTowersDown, clearHealerPulses, queueHealerPulse, rebuildPulseForLevel } from "../scr/systems/survival.js";
import { loadZombieAttackManifest } from "../scr/render/zombieAttacks.js";
import { setVFXEnabled } from "../scr/systems/vfxSystem.js";
import { devState } from "../scr/systems/devState.js";
import { playerData } from "../scr/systems/playerData.js";

const fixture = JSON.parse(await readFile(new URL("./fixtures/s2-approved-balance.json", import.meta.url)));
const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= 1e-8 * Math.max(1, Math.abs(expected)), `${message}: ${actual} != ${expected}`);

function place(type = "normal", x = 100, level) {
  const tower = new Tower(x, 640, type);
  setTowerStats(tower, level ?? tower.getMaxLevel());
  state.towers.push(tower);
  return tower;
}
function fallen(tower, progress = .5) {
  Object.assign(tower, { dead: true, destroying: false, waitingRespawn: false, respawnProgress: progress,
    hp: tower.maxHp * progress, rebuildAssistUsed: 0 });
  return tower;
}
function resetField() {
  Object.assign(state, { towers: [], zombies: [], bullets: [], zombieProjectiles: [], buildSlots: buildSlotLayout(),
    focusedZombie: null, waveOutcome: "active", planning: false, waveStarting: false, wavePrepping: false,
    waveCompleting: false, isGameOver: false, challengeSession: null, waveTimeLeft: null,
    waveElapsed: 0, simulationAccumulator: 0, spawnQueue: [], spawnElapsed: 0,
    zombiesTotalThisWave: 1, zombiesPendingSpawn: 1, totalZombiesKilled: 0, waveTowerDeaths: 0, totalPlayTime: 0,
  });
  for (const key of ["damage", "particles", "rings", "blood", "stains"]) state.effects[key] = [];
  clearHealerPulses(); devState.GAME_SPEED = 1; devState.DEV_TOWER_IMMORTAL = false;
  playerData.zombieSkin.equipped = {};
}

describe("S2 survival combat", () => {
  before(async () => {
    const manifest = await readFile(new URL("../assets/art/zombie-attacks/manifest.json", import.meta.url));
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(manifest);
    try { await loadZombieAttackManifest(); } finally { globalThis.fetch = fetch; }
    setZombieMapConfig({ width: 400, height: 775 });
  });
  beforeEach(t => { resetField(); setVFXEnabled(false); t.mock.method(Math, "random", () => .99); });
  afterEach(() => { clearHealerPulses(); devState.GAME_SPEED = 1; setVFXEnabled(true); });

  test("live generated late waves match the approved S2 stat/count fixtures", () => {
    for (const [wave, expected] of Object.entries(fixture.waves)) {
      const actual = generateWave(Number(wave)).enemies;
      assert.deepEqual(actual.map(g => g.key), expected.map(g => g.key), `wave ${wave} roster`);
      actual.forEach((g, i) => {
        for (const key of ["count", "hp", "damage", "speed", "armor", "regenPercent"]) close(g[key] || 0, expected[i][key] || 0, `wave ${wave} ${g.key} ${key}`);
        assert.equal(Boolean(g.isBoss), expected[i].isBoss);
      });
    }
  });

  test("every max-level tower matches approved combat stats without granting max HP at level one", () => {
    for (const [type, expected] of Object.entries(fixture.maxTowers)) {
      assert.ok(TOWER_TYPES[type], type);
      const tower = place(type);
      for (const [actualKey, fixtureKey] of [["damage", "damage"], ["maxHp", "hp"], ["cooldownMax", "cd"], ["healPercent", "healPercent"], ["healCount", "healCount"]]) close(tower[actualKey], expected[fixtureKey], `${type} ${actualKey}`);
      close(tower.isHealer ? tower.range : tower.aimRange, expected.range, `${type} range`);
    }
    assert.equal(new Tower(0, 0, "healer").maxHp, 500);
    assert.equal(new Tower(0, 0, "sentinel").maxHp, 650);
  });

  test("all-down counts a living healer and excludes recovery HP, collapse and empty planning", () => {
    const healer = place("healer"), gun = fallen(place());
    assert.equal(allTowersDown([]), false);
    assert.equal(allTowersDown([healer, gun]), false);
    healer.hp = 0; healer.destroying = true;
    assert.equal(allTowersDown([healer, gun]), true);
    assert.equal(isOperational(gun), false);
  });

  test("a total collapse at nearly full bars is terminal before any recovery", () => {
    const towers = [fallen(place("healer"), .999), fallen(place(), .999)];
    assert.equal(advanceCombatStep(1 / 60).status, "all_down");
    assert.equal(state.waveOutcome, "all_down");
    for (let tick = 0; tick < 120; tick++) advanceCombatStep(1 / 60);
    assert.ok(towers.every(t => t.respawnProgress === .999 && t.dead));
  });

  test("healing and rebuilding share two targets and protect an ally below 60% first", () => {
    const healer = place("healer"), critical = place("normal", 110), dead = fallen(place("normal", 120)), healthy = place("normal", 130);
    critical.hp = critical.maxHp * .5; healthy.hp = healthy.maxHp * .75;
    queueHealerPulse(healer);
    const effects = resolveHealerPulses();
    assert.deepEqual(effects.map(e => [e.target, e.kind]), [[critical, "heal"], [dead, "rebuild"]]);
    close(critical.hp / critical.maxHp, .595, "critical heal");
    close(dead.respawnProgress, .62, "bar increment");
    close(healthy.hp / healthy.maxHp, .75, "shared budget excludes third target");
    dead.update(1 / 60);
    assert.ok(dead.respawnProgress > .62);
    close(dead.hp, dead.maxHp * dead.respawnProgress, "next tick preserves assisted bar");
  });

  test("staggered healers share a lifetime 50% bar budget, including fallen healers", () => {
    const a = place("healer"), b = place("healer", 110), dead = fallen(place("healer", 120), 0);
    for (let pulse = 0; pulse < 12; pulse++) { queueHealerPulse(pulse % 2 ? a : b); resolveHealerPulses(); }
    close(dead.respawnProgress, .5, "maximum healer contribution");
    close(dead.rebuildAssistUsed, .5, "shared used budget");
    assert.equal(dead.dead, true);
    for (let level = 1; level <= 5; level++) close(rebuildPulseForLevel(level), .02 + .02 * level, `level ${level} pulse`);
  });

  test("a fresh collapse resets assistance once, while duplicate lethal normalization does not", () => {
    const tower = place(); tower.rebuildAssistUsed = .5;
    destroyTower(tower); destroyTower(tower);
    assert.equal(state.waveTowerDeaths, 1);
    assert.equal(tower.rebuildAssistUsed, 0);
    tower.rebuildAssistUsed = .2; destroyTower(tower);
    assert.equal(tower.rebuildAssistUsed, .2);
  });

  test("a revived healer cannot pulse until the following tower phase", () => {
    const healer = place("healer"), revived = fallen(place("healer", 110), .95), injured = place("normal", 120);
    injured.hp = injured.maxHp * .3;
    for (const tower of state.towers) tower.update(1 / 60);
    const effects = resolveHealerPulses();
    assert.ok(effects.every(e => e.healer === healer));
    assert.equal(isOperational(revived), true);
    close(injured.hp / injured.maxHp, .395, "only the original healer acted");
  });

  test("legacy rebuild modifiers cannot bypass the five-second natural half of a bar", () => {
    const target = place(); target.rebuildTimeFactor = .01; destroyTower(target);
    for (let i = 0; i < 4; i++) place("healer", 110 + i * 10);
    let elapsed = 0;
    while (!isOperational(target) && elapsed < 12) { advanceCombatStep(1 / 60); elapsed += 1 / 60; }
    assert.ok(elapsed >= 5.7 - 1e-8 && elapsed < 6.1, `recovery ${elapsed}s`);
    close(target.rebuildAssistUsed, .5, "assistance reached its budget");
  });

  test("zero-HP towers cannot emit a ghost shot and projectile lethals normalize immediately", () => {
    const gun = place(), healer = place("healer", 150);
    const zombie = new Zombie("ground", 1e9, 0, 0, 0, false, "melee", 0, 0, 0, "ground_melee");
    zombie.x = gun.x; zombie.y = gun.y - 40; state.zombies = [zombie];
    gun.hp = 0;
    const shots = gun.shotIndex;
    advanceCombatStep(1 / 60);
    assert.equal(gun.shotIndex, shots); assert.equal(gun.destroying, true);
    const next = place("normal", 170); next.hp = 1;
    state.zombieProjectiles.push(new ZombieBullet(next.x, next.y, next, 20, 0, "default"));
    advanceCombatStep(1 / 60);
    assert.equal(next.hp, 0); assert.equal(next.destroying, true);
    assert.equal(isOperational(healer), true);
  });

  test("last enemy plus last tower in one damage phase loses before kill credit or victory", () => {
    const tower = place("healer");
    const zombie = { hp: 1, maxHp: 1, dead: false, update() {} };
    state.zombies = [zombie]; state.zombiesPendingSpawn = 0;
    let laterProjectile = 0;
    state.bullets.push({ update() { laterProjectile++; }, hit: false });
    state.zombieProjectiles.push({ update() { tower.hp = 0; zombie.hp = 0; this.hit = true; }, hit: false });
    assert.equal(advanceCombatStep(1 / 60).status, "all_down");
    assert.equal(laterProjectile, 0);
    assert.equal(state.totalZombiesKilled, 0);
    assert.equal(state.zombies.length, 1);
  });

  test("campaign combat can continue after 60 seconds and diagnostic stalling never defeats it", () => {
    place("healer"); state.zombies = [{ hp: 100, maxHp: 100, dead: false, update() {} }];
    state.zombiesPendingSpawn = 0;
    for (let frame = 0; frame < 61 * 60; frame++) advanceBattleSimulation(1 / 60);
    assert.equal(state.waveOutcome, "active");
    assert.equal(state.waveTimeLeft, null);
    assert.ok(state.waveElapsed > 60);
    assert.equal(state.battleStalled, true);
  });

  test("1x and 2x real game-loop accumulators execute identical fixed combat ticks", () => {
    function run(speed, frames) {
      resetField(); setVFXEnabled(false); devState.GAME_SPEED = speed;
      const gun = place(), healer = place("healer", 140);
      const zombie = new Zombie("ground", 1e9, 0, 1, 0, false, "melee", 0, 0, 0, "ground_melee");
      zombie.x = gun.x; zombie.y = gun.y - 30; state.zombies = [zombie];
      for (let frame = 0; frame < frames; frame++) advanceBattleSimulation(1 / 60);
      return { elapsed: state.waveElapsed, hp: gun.hp, healerHp: healer.hp, shots: gun.shotIndex,
        enemyHp: zombie.hp, attackTimer: zombie.attackTimer, bullets: state.bullets.length };
    }
    assert.deepEqual(run(1, 120), run(2, 60));
  });
});
