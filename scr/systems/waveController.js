import { state, WAVE_TIME_LIMIT } from "../core/state.js";
import { flushPlayTime } from "../core/playTime.js";
import { api } from "./api.js";
import { applyFullGameData, saveGame } from "./saveSystem.js";
import { buildSpawnSchedule } from "./waveGenerator.js";
import { calcRewardByWave } from "./waveScaling.js";
import { Zombie } from "../entities/Zombie.js";
import { updateUI } from "../ui/hud.js";
import { hideWavePreview, showWaveRewards } from "../ui/wavePreviewUI.js";
import { playSFX } from "./soundSystem.js";
import { showToast } from "../ui/toast.js";

let queue = [];
let spawnElapsed = 0;
let nextSpawn = 0;

export async function failWave(onDone) {
  if (state.isGameOver) return;
  state.isGameOver = true;
  playSFX("fail");
  try {
    const result = await api.failWave();
    applyFullGameData(result.state);
    saveGame();
    showToast(result.challengeFailed ? "ภารกิจท้าทายล้มเหลว" : "หมดเวลา จัดป้อมแล้วเริ่มเวฟอีกครั้ง", "#ffc575");
  } finally {
    resetWave();
    onDone?.();
  }
}

export function resetWave() {
  hideWavePreview();
  queue = [];
  state.waveSpawning = false;
  state.wavePrepping = false;
  state.waveCompleting = false;
  state.bullets.length = 0;
  state.zombieProjectiles.length = 0;
  state.zombies.length = 0;
  state.focusedZombie = null;
  state.zombiesTotalThisWave = 0;
  state.zombiesKilledThisWave = 0;
  for (const tower of state.towers) {
    tower.dead = false;
    tower.destroying = false;
    tower.destroyAnim = 0;
    tower.shake = 0;
    tower.respawnDelay = 0;
    tower.waitingRespawn = false;
    tower.respawnProgress = 1;
    tower.spawnAnim = 1;
    tower.hp = tower.maxHp;
    tower.cooldown = 0;
    tower.angle = tower.spawnAngle;
  }
  state.waveTimeLeft = WAVE_TIME_LIMIT;
  state.isGameOver = false;
  state.planning = true;
  state.lastTime = performance.now();
  updateUI();
}

export async function spawnWave() {
  hideWavePreview();
  state.planning = false;
  state.wavePrepping = false;
  state.waveSpawning = true;
  state.waveTimeLeft = WAVE_TIME_LIMIT;
  try {
    const data = await api.startWave();
    queue = buildSpawnSchedule(data.wave, data.enemies);
    spawnElapsed = 0;
    nextSpawn = 0;
    state.zombiesTotalThisWave = queue.length;
    state.zombiesKilledThisWave = 0;
    playSFX("button");
    updateUI();
  } catch (error) {
    resetWave();
    showToast(error.message);
  }
}

// Spawning uses simulation time, just like movement and the wave deadline.
export function advanceSpawns(dt) {
  if (!state.waveSpawning || !queue.length) return;
  spawnElapsed += dt;
  while (nextSpawn < queue.length && queue[nextSpawn].at <= spawnElapsed + 1e-9) {
    const { enemy, groupIndex } = queue[nextSpawn++];
    if (enemy.isBoss) playSFX("boss");
    const reward = calcRewardByWave(enemy.rewardWave ?? state.wave, enemy.rewardIsBoss ?? false);
    state.zombies.push(new Zombie(enemy.type, enemy.hp, enemy.speed, enemy.damage, reward, !!enemy.isBoss,
      enemy.attackMode || "melee", enemy.armor || 0, groupIndex, enemy.regenPercent || 0, enemy.key || null));
  }
  state.waveSpawning = nextSpawn < queue.length;
}

export async function completeWaveOnServer(onDone) {
  try {
    flushPlayTime();
    const result = await api.completeWave();
    applyFullGameData(result.state);
    state.nextWavePreview = result.nextWavePreview || [];
    saveGame();
    showWaveRewards(result.state.wave - 1, result.waveLoot, result.firstClearDiamonds);
    if (result.airSupplyGranted) showToast("ได้รับป้อมยิงเร็ว 1 ตัว จัดป้อมยิงอากาศก่อนเริ่มเวฟ 12");
    if (result.challengeCompleted) {
      showToast(result.challengeCompleted.success ? "ผ่านภารกิจท้าทายแล้ว" : result.challengeCompleted.reason);
    }
    onDone?.();
    updateUI();
  } catch (error) {
    resetWave();
    showToast(error.message);
  }
}

export async function clearWaveInstantFull() {
  if (state.isGameOver || state.waveCompleting) return;
  state.waveCompleting = true;
  await completeWaveOnServer(() => { resetWave(); spawnWave(); });
}
