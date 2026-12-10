import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { api } from "../scr/systems/api.js";
import { state, buildSlotLayout } from "../scr/core/state.js";

// Reuse the shared in-memory storage when the full Node suite runs without test
// isolation. This file can also run independently.
if (!globalThis.localStorage) {
  const saved = new Map();
  globalThis.localStorage = {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, String(value)),
    removeItem: key => saved.delete(key),
  };
}
const { applyFullGameData } = await import("../scr/systems/saveSystem.js");
const { advanceCombatStep } = await import("../scr/systems/combatStep.js");
const { spawnWave, resetWave, completeWaveOnServer, failWave, retryWaveResult } =
  await import("../scr/systems/waveController.js");

describe("terminal settlement retries", () => {
beforeEach(async t => {
  // No browser is needed for the toast emitted by a failed persistence attempt.
  const toast = {
    style: { setProperty() {} }, classList: { add() {}, remove() {} },
    textContent: "", insertAdjacentHTML() {},
  };
  const previousDocument = globalThis.document;
  if (!previousDocument) globalThis.document = { getElementById: () => toast };
  t.after(() => { if (!previousDocument) delete globalThis.document; });
  t.mock.method(globalThis, "setTimeout", callback => { callback(); return 0; });

  localStorage.removeItem("tvz_local_player");
  localStorage.removeItem("tvz_fullsave");
  Object.assign(state, {
    towers: [], zombies: [], bullets: [], zombieProjectiles: [],
    buildSlots: buildSlotLayout(), selectedTower: null, unrecordedPlayTime: 0,
    inBattle: true, modalOpen: false,
  });
  applyFullGameData(await api.getState({ restartWave: true }));
  resetWave();
  for (const slot of [0, 1]) applyFullGameData((await api.placeTower("normal", slot)).state);
  await spawnWave();
  assert.equal(state.waveOutcome, "active");
});

function savedRow() {
  return JSON.parse(localStorage.getItem("tvz_local_player"));
}

function freezeAtTerminal(outcome) {
  state.waveOutcome = outcome;
  Object.assign(state.towers[0], {
    hp: 37, dead: false, destroying: false, respawnProgress: 1, cooldown: .7,
    barrier: { capacity: 10, remaining: 3, timeLeft: .6 },
  });
  Object.assign(state.towers[1], {
    hp: 89.1, maxHp: 90, dead: true, destroying: false,
    waitingRespawn: false, respawnProgress: .99, rebuildAssistUsed: .48,
  });
  if (outcome === "all_down") Object.assign(state.towers[0], { hp: 0, destroying: true });
}

function assertFrozen(outcome) {
  assert.equal(state.waveOutcome, outcome);
  assert.equal(state.planning, false, "a failed save must not expose a fresh planning phase");
  assert.ok(state.settlementError, "the failed result remains visibly retryable");
  const tower = state.towers[1];
  const snapshot = [tower.hp, tower.dead, tower.respawnProgress, tower.rebuildAssistUsed];
  assert.equal(advanceCombatStep(10).status, outcome);
  assert.deepEqual([tower.hp, tower.dead, tower.respawnProgress, tower.rebuildAssistUsed], snapshot,
    "pending terminal results cannot advance recovery or healing");
}

function assertPrepared() {
  assert.equal(state.planning, true);
  assert.equal(state.waveOutcome, null);
  assert.equal(state.settlementError, null);
  assert.equal(state.pendingSettlement, null);
  assert.equal(savedRow().active_wave, null);
  for (const tower of state.towers) {
    assert.equal(tower.hp, tower.maxHp);
    assert.equal(tower.barrier, null);
    assert.equal(tower.dead, false);
    assert.equal(tower.destroying, false);
    assert.equal(tower.respawnProgress, 1);
    assert.equal(tower.rebuildAssistUsed, 0);
  }
}

for (const [kind, outcome, method] of [
  ["clear", "clear", "completeWave"],
  ["fail", "all_down", "failWave"],
]) {
  test(`${kind}: a rejected result stays frozen and retries without stranding an active saved wave`, async t => {
    freezeAtTerminal(outcome);
    const original = api[method];
    let attempts = 0;
    t.mock.method(api, method, async (...args) => {
      if (++attempts === 1) throw new Error(`Temporary ${kind} persistence failure`);
      return original(...args);
    });
    if (kind === "clear") await completeWaveOnServer();
    else await failWave();
    assertFrozen(outcome);
    assert.ok(savedRow().active_wave, "the rejected API did not write a terminal result");

    await retryWaveResult();
    assertPrepared();
    assert.equal(attempts, 2);
    assert.equal(savedRow().wave, kind === "clear" ? 2 : 1);
    const settled = localStorage.getItem("tvz_local_player");
    await retryWaveResult();
    assert.equal(attempts, 2, "retry cannot commit the same terminal result twice");
    assert.equal(localStorage.getItem("tvz_local_player"), settled);
  });

  test(`${kind}: a primary commit followed by a failed mirror save reuses the cached result`, async t => {
    freezeAtTerminal(outcome);
    const original = api[method];
    let attempts = 0;
    t.mock.method(api, method, async (...args) => {
      attempts++;
      return original(...args);
    });
    const write = localStorage.setItem.bind(localStorage);
    let mirrorAttempts = 0;
    t.mock.method(localStorage, "setItem", (key, value) => {
      if (key === "tvz_fullsave" && ++mirrorAttempts === 1) {
        throw new Error(`Temporary ${kind} mirror failure`);
      }
      return write(key, value);
    });

    if (kind === "clear") await completeWaveOnServer();
    else await failWave();
    assertFrozen(outcome);
    assert.equal(savedRow().active_wave, null, "the primary API transaction already committed");
    assert.equal(state.pendingSettlement?.kind, kind);
    assert.ok(state.pendingSettlement?.result);
    const committed = localStorage.getItem("tvz_local_player");

    await retryWaveResult();
    assertPrepared();
    assert.equal(attempts, 1, "mirror retry must not repeat the completed API transaction");
    assert.equal(mirrorAttempts, 2);
    assert.equal(localStorage.getItem("tvz_local_player"), committed,
      "retry must preserve the already-bankable rewards and wave exactly");
    assert.equal(savedRow().wave, kind === "clear" ? 2 : 1);
  });

  test(`${kind}: cached retry keeps inventory and upgrades purchased after the primary commit`, async t => {
    freezeAtTerminal(outcome);
    const original = api[method];
    let attempts = 0;
    t.mock.method(api, method, async (...args) => {
      attempts++;
      return original(...args);
    });
    const write = localStorage.setItem.bind(localStorage);
    let failedMirror = false;
    t.mock.method(localStorage, "setItem", (key, value) => {
      if (key === "tvz_fullsave" && !failedMirror) {
        failedMirror = true;
        throw new Error(`Temporary ${kind} mirror failure before shopping`);
      }
      return write(key, value);
    });
    if (kind === "clear") await completeWaveOnServer();
    else await failWave();
    assertFrozen(outcome);

    // Inventory actions remain available outside the frozen field. The primary
    // wave already ended, so the local API also permits its next preparation's
    // upgrades. Retrying must not reapply the older cached wallet/roster snapshot.
    applyFullGameData((await api.rollGacha("money_basic", 1)).state);
    const changed = (await api.upgradeTower(0)).state;
    applyFullGameData(changed);
    const money = changed.money;
    const inventory = { ...changed.towerInventory };
    const level = changed.placedTowers.find(tower => tower.slotIndex === 0).level;

    await retryWaveResult();
    assertPrepared();
    assert.equal(attempts, 1, "reconciliation does not repeat the terminal API transaction");
    assert.equal(state.money, money);
    assert.deepEqual(state.towerInventory, inventory);
    assert.equal(state.towers.find(tower => tower.slot.index === 0).level, level);
    assert.equal(savedRow().money, money);
    assert.deepEqual(savedRow().tower_inventory, inventory);
    const mirror = JSON.parse(localStorage.getItem("tvz_fullsave"));
    assert.equal(mirror.money, money);
    assert.deepEqual(mirror.towerInventory, inventory);
  });
}
});
