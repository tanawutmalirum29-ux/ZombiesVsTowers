import { state, WAVE_TIME_LIMIT } from "../core/state.js";
import { flushPlayTime } from "../core/playTime.js";
import { api } from "./api.js";
import { applyFullGameData, saveGame } from "./saveSystem.js";
import { buildSpawnSchedule, LAST_SPAWN_TIME } from "./waveGenerator.js";
import { calcRewardByWave } from "./waveScaling.js";
import { Zombie } from "../entities/Zombie.js";
import { updateUI } from "../ui/hud.js";
import { hideWavePreview, showWaveRewards, showWaveDefeat } from "../ui/wavePreviewUI.js";
import { playSFX } from "./soundSystem.js";
import { showToast } from "../ui/toast.js";

let onChallengeEnd;
export function initWaveController(handleChallengeEnd) {
  onChallengeEnd = handleChallengeEnd;
}
let runId = 0;

export async function failWave(onDone) {
  if (state.isGameOver) return;
  const field = state;
  state.isGameOver = true;
  const boss = state.waveBoss;
  const rangedLeft = state.zombies.some(z => z.hp > 0 && z.attackMode === "ranged");
  const deaths = state.waveTowerDeaths;
  const failedWave = state.wave;
  playSFX("fail");
  flushPlayTime();
  try {
    const result = await api.failWave();
    if (state !== field) return;
    if (result.challengeFailed) {
      await onChallengeEnd(result.challengeFailed);
      return;
    }
    applyFullGameData(result.state);
    saveGame();
  } finally {
    if (state === field) {
      resetWave();
      if (!field.challengeSession) showWaveDefeat({ wave: failedWave, deaths, boss: boss && { hp: boss.hp, maxHp: boss.maxHp }, rangedLeft });
      onDone?.();
    }
  }
}

export function cancelWaveSpawns() {
  runId++;
  state.spawnQueue = [];
  clearTimeout(state.spawnTimer);
  state.spawnTimer = null;
  state.waveStarting = false;
  state.zombiesPendingSpawn = 0;
}

export function resetWave() {
  hideWavePreview();
  cancelWaveSpawns();
  state.nextWavePreview = [];
  state.wavePrepping = false;
  state.waveCompleting = false;
  state.bullets.length = 0;
  state.zombieProjectiles.length = 0;
  state.zombies.length = 0;
  state.focusedZombie = null;
  state.zombiesTotalThisWave = 0;
  for (const tower of state.towers) {
    tower.dead = false;
    tower.destroying = false;
    tower.destroyAnim = 0;
    tower.shake = 0;
    tower.respawnDelay = 0;
    tower.waitingRespawn = false;
    tower.respawnProgress = 1;
    tower.spawnAnim = 1;
    tower.fireAnim = 0;
    tower.healFx = 0;
    tower.shotIndex = -1;
    tower.hp = tower.maxHp;
    tower.cooldown = 0;
    tower.angle = tower.spawnAngle;
  }
  state.overtime = false;
  state.waveTimeLeft = WAVE_TIME_LIMIT;
  state.isGameOver = false;
  state.planning = true;
  state.lastTime = performance.now();
  updateUI();
}

export async function spawnWave({ practice = false } = {}) {
  if ((!state.planning && !state.wavePrepping) || state.waveStarting) return;
  cancelWaveSpawns();
  state.waveBoss = null;
  state.waveTowerDeaths = 0;
  const currentRun = runId;
  const field = state;
  state.zombiesTotalThisWave = 0;
  hideWavePreview();
  state.planning = false;
  state.wavePrepping = false;
  state.waveStarting = true;
  state.overtime = false;
  state.waveTimeLeft = WAVE_TIME_LIMIT;
  try {
    flushPlayTime();
    const data = await api.startWave({ practice });
    if (field !== state || currentRun !== runId) return;
    state.wave = data.wave;
    state.challengeSession = data.challengeSession || null;
    const deadline = state.challengeSession?.timeLimitSeconds;
    const lastSpawn = deadline ? Math.min(LAST_SPAWN_TIME, deadline - 10) : LAST_SPAWN_TIME;
    state.spawnQueue = buildSpawnSchedule(data.wave, data.enemies, lastSpawn);
    state.spawnElapsed = 0;
    state.zombiesTotalThisWave = state.spawnQueue.length;
    state.zombiesPendingSpawn = state.spawnQueue.length;
    state.waveStarting = false;
    playSFX("button");
    updateUI();
  } catch (error) {
    if (field !== state || currentRun !== runId) return;
    resetWave();
    showToast(error.message);
  }
}

// Spawning uses simulation time, just like movement and the wave deadline.
export function advanceSpawns(dt) {
  const queue = state.spawnQueue;
  if (!queue.length) return;
  state.spawnElapsed += dt;
  let nextSpawn = queue.length - state.zombiesPendingSpawn;
  while (nextSpawn < queue.length && queue[nextSpawn].at <= state.spawnElapsed + 1e-9) {
    const { enemy, groupIndex } = queue[nextSpawn++];
    if (enemy.isBoss) playSFX("boss");
    const reward = calcRewardByWave(enemy.rewardWave ?? state.wave, enemy.rewardIsBoss ?? false);
    const zombie = new Zombie(enemy.type, enemy.hp, enemy.speed, enemy.damage, reward, !!enemy.isBoss,
      enemy.attackMode || "melee", enemy.armor || 0, groupIndex, enemy.regenPercent || 0, enemy.key || null);
    if (enemy.isBoss) state.waveBoss = zombie;
    state.zombies.push(zombie);
  }
  state.zombiesPendingSpawn = queue.length - nextSpawn;
  if (!state.zombiesPendingSpawn) state.spawnQueue = [];
}

export async function completeWaveOnServer(onDone) {
  const field = state;
  try {
    flushPlayTime();
    const result = await api.completeWave();
    if (state !== field) return;
    if (result.challengeCompleted) {
      await onChallengeEnd(result.challengeCompleted);
      return;
    }
    applyFullGameData(result.state);
    state.nextWavePreview = result.nextWavePreview || [];
    saveGame();
    showWaveRewards({
      wave: result.completedWave, loot: result.waveLoot, bonus: result.firstClearDiamonds,
      challengeClear: result.challengeCleared, moduleParts: result.moduleParts, firstClearGold: result.firstClearGold,
    });
    if (result.armorSupplyGranted) showToast("ได้รับป้อมทหาร 1 ตัว วางรับมือซอมบี้เกราะในเวฟ 8");
    if (result.airSupplyGranted) showToast("ได้รับป้อมยิงเร็ว 1 ตัว จัดป้อมยิงอากาศก่อนเริ่มเวฟ 12");
    await onDone?.(result);
    updateUI();
  } catch (error) {
    if (state !== field) return;
    resetWave();
    showToast(error.message);
  }
}

export async function clearWaveInstantFull() {
  if (state.isGameOver || state.waveCompleting) return;
  state.waveCompleting = true;
  await completeWaveOnServer(async () => { resetWave(); await spawnWave(); });
}
