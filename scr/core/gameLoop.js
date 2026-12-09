import { state, WAVE_PREP_TIME, WAVE_TIME_LIMIT, OVERTIME_SECONDS, canEnterOvertime } from "./state.js";
import { canAttackAir } from "../data/towerTypes.js";
import { ENEMY_BASE } from "../data/waveConfig.js";
import { canvasRef } from "./canvasRef.js";
import { recordPlayTime } from "./playTime.js";
import { devState } from "../systems/devState.js";
import { destroyTower } from "../entities/Tower.js";
import { updateZombies, updateProjectiles } from "../systems/combatStep.js";
export { updateProjectiles };
import { resolveZombieDeaths, drawZombiesLayer } from "../systems/zombieRuntime.js";
import { updateBlood } from "../systems/bloodSystem.js";
import { updateDamagePopups, drawDamagePopups } from "../systems/damageSystem.js";
import { drawMapTheme } from "../render/mapThemes.js";
import { spawnWave, advanceSpawns, failWave, completeWaveOnServer } from "../systems/waveController.js";
import { updateUI } from "../ui/hud.js";
import { hideWavePreview, showWavePreview } from "../ui/wavePreviewUI.js";
import { refreshMechanicTips } from "../ui/mechanicTipUI.js";
import { updateVFX, drawVFX, getScreenShake } from "../systems/vfxSystem.js";

let nextHudUpdate = 0;

export function startGameLoop() {
  state.lastTime = performance.now();
  requestAnimationFrame(frame);
}

function drawSlots(ctx) {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 11px monospace";
  const full = state.towers.length >= state.towerLimit;
  for (const slot of state.buildSlots) {
    if (full && !slot.occupied) continue;
    const { x, y } = slot;
    ctx.fillStyle = slot.occupied ? "#232d22cb" : "#1d2a20eb";
    ctx.fillRect(x - 21, y - 21, 42, 42);
    ctx.strokeStyle = slot.occupied ? "#71835d" : "#95b26c";
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 21, y - 21, 42, 42);
    if (!slot.occupied) {
      ctx.fillStyle = "#bbd288";
      ctx.fillRect(x - 6, y - 2, 12, 3);
      ctx.fillRect(x - 1, y - 7, 3, 13);
      ctx.fillStyle = "#dce7d3";
      ctx.fillText(String(slot.index + 1).padStart(2, "0"), x, y + 30);
    }
  }
  ctx.restore();
}

// Synchronous initial paint: no wave timers, spawns, or simulation updates.
export function drawInitialBattlefield() {
  const { canvas, ctx } = canvasRef;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  try {
    drawMapTheme();
    drawSlots(ctx);
    for (const tower of state.towers) tower.draw(ctx);
    if (!state.planning) {
      drawZombiesLayer();
      for (const projectile of [...state.bullets, ...state.zombieProjectiles]) projectile.draw(ctx);
    }
  } finally {
    ctx.restore();
  }
}

function frame(time) {
  requestAnimationFrame(frame);
  const elapsed = Math.max(0, (time - state.lastTime) / 1000);
  state.lastTime = time;
  if (!state.inBattle || document.hidden || state.modalOpen || devState.DEV_PAUSE || state.isGameOver) return;
  const { canvas, ctx } = canvasRef;
  const dt = Math.min(elapsed, 0.1) * devState.GAME_SPEED;
  if (!state.planning) {
    recordPlayTime(Math.min(elapsed, 0.1));
    const deadline = state.challengeSession?.waveDeadline;
    if (deadline != null && state.totalPlayTime >= deadline && !state.waveCompleting) {
      failWave();
      return;
    }
    if (!state.waveStarting) state.waveTimeLeft -= state.wavePrepping ? elapsed : dt;
    if (state.wavePrepping && state.waveTimeLeft <= 0) {
      const needsAir = !state.challengeSession && state.wave === ENEMY_BASE.air_melee.unlockWave && !state.towers.some(t => canAttackAir(t.type));
      if (needsAir || !state.towers.length) {
        hideWavePreview(true);
        state.wavePrepping = false;
        state.planning = true;
        state.waveTimeLeft = WAVE_TIME_LIMIT;
        updateUI();
      } else {
        spawnWave();
      }
    } else if (state.waveTimeLeft <= 0 && !state.waveCompleting) {
      if (!state.challengeSession && !state.overtime && canEnterOvertime(state.zombiesPendingSpawn, state.zombies)) {
        state.overtime = true;
        state.waveTimeLeft += OVERTIME_SECONDS;
      } else {
        failWave();
        return;
      }
    }
    advanceSpawns(dt);
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  const shake = getScreenShake();
  if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  drawMapTheme();
  drawSlots(ctx);
  for (const tower of state.towers) {
    if (!state.planning) tower.update(dt);
    tower.draw(ctx);
    if (tower.hp <= 0 && !tower.destroying && !tower.dead) destroyTower(tower);
  }
  if (!state.planning) {
    updateVFX(dt);
    updateBlood(dt, ctx);
    updateZombies(dt);
    updateProjectiles(dt);
    resolveZombieDeaths();
    drawZombiesLayer();
    updateDamagePopups(dt);
    drawDamagePopups(ctx);
    for (const group of [state.zombieProjectiles, state.bullets]) {
      for (const projectile of group) projectile.draw(ctx);
    }
    drawVFX(ctx);
    if (!state.waveStarting && !state.wavePrepping && !state.waveCompleting &&
        state.zombiesTotalThisWave > 0 && state.zombiesPendingSpawn === 0 && state.zombies.length === 0) {
      state.waveCompleting = true;
      completeWaveOnServer(result => {
        state.waveCompleting = false;
        state.overtime = false;
        const awaitOrders = result.practice || (!state.challengeSession && result.completedWave % 10 === 0);
        state.planning = awaitOrders;
        state.wavePrepping = !awaitOrders;
        state.waveTimeLeft = awaitOrders ? WAVE_TIME_LIMIT : WAVE_PREP_TIME;
        showWavePreview();
        updateUI();
      });
    }
  }
  ctx.restore();
  if (time >= nextHudUpdate) {
    nextHudUpdate = time + 120;
    updateUI();
    if (!state.planning && !state.challengeSession) refreshMechanicTips();
  }
}
