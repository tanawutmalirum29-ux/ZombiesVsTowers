import { state, useChallengeField } from "./core/state.js";
import { setCanvas } from "./core/canvasRef.js";
import { setZombieMapConfig } from "./entities/Zombie.js";
import { loadTowerSprites, loadZombieSprites } from "./render/outpostSprites.js";
import { loadZombieAttackManifest, loadZombieAttackSprites } from "./render/zombieAttacks.js";
import { drawInitialBattlefield, startGameLoop } from "./core/gameLoop.js";
import { getMapTheme, loadBattlefield } from "./render/mapThemes.js";
import { flushPlayTime } from "./core/playTime.js";
import { initInputHandler } from "./ui/inputHandler.js";
import { initHud, setFieldWalletMode, updateUI } from "./ui/hud.js";
import { initWavePreviewUI, hideWavePreview, showWavePreview, showWaveRewards, showWaveDefeat } from "./ui/wavePreviewUI.js";
import { ensurePlayerDataShape, loadPlayerData, playerData, getBattleSpeed, setBattleSpeed } from "./systems/playerData.js";
import { createSettingsPage, openSettings } from "./ui/settingsUI.js";
import { initSoundSystem, syncVolumes } from "./systems/soundSystem.js";
import { applyFullGameData, saveGame } from "./systems/saveSystem.js";
import { api } from "./systems/api.js";
import { openModuleWorkshop } from "./ui/moduleUI.js";
import { initGachaUI, openGachaPage } from "./ui/gachaUI.js";
import { closeProfilePage, createProfilePage, openProfilePage, refreshProfileUI } from "./ui/profileUI.js";
import { openEvolvePage } from "./ui/evolveUI.js";
import { openDailyRewardPage } from "./ui/dailyRewardUI.js";
import { openDailyQuestPage } from "./ui/dailyQuestUI.js";
import { openChallengePage } from "./ui/challengeUI.js";
import { openTowerInspect, openTowerPopup, closeTowerPopup } from "./ui/towerPopupUI.js";
import { initWaveController, spawnWave, startAutoPlay, cancelAutoPlay, failWave, retryWaveResult } from "./systems/waveController.js";
import { initDialogs } from "./ui/dialogs.js";
import { showToast } from "./ui/toast.js";

export async function init({ signal } = {}) {
  signal?.throwIfAborted();
  if (new URLSearchParams(location.search).has("debug")) {
    const { initDebugConsole } = await import("./systems/debugConsole.js");
    signal?.throwIfAborted();
    initDebugConsole();
  }
  // Resolve required metadata before reading or changing the player's saved state.
  await loadZombieAttackManifest({ signal });
  signal?.throwIfAborted();
  const canvas = document.getElementById("game");
  setCanvas(canvas);
  setZombieMapConfig(canvas);

  loadPlayerData();
  ensurePlayerDataShape();
  let data = await api.getState({ restartWave: true });
  signal?.throwIfAborted();
  if (data.playerData.name === "Player" && playerData.name && playerData.name !== "Player") {
    data = await api.renamePlayer(playerData.name);
    signal?.throwIfAborted();
  }
  applyFullGameData(data);
  for (const skin of new Set(["default", ...Object.values(playerData.skins.equipped)])) loadTowerSprites(skin);
  for (const skin of equippedZombieSkins()) {
    loadZombieSprites(skin);
    loadZombieAttackSprites(skin);
  }
  saveGame();
  initSoundSystem();
  syncVolumes();
  createProfilePage();
  createSettingsPage();
  initGachaUI();
  initHud();
  initWavePreviewUI();
  initInputHandler(canvas);
  initControls();
  initWaveController(() => switchView(false));
  initDialogs(() => {
    updateUI();
    refreshProfileUI();
  });
  document.addEventListener("visibilitychange", () => {
    state.lastTime = performance.now();
    if (document.hidden) flushPlayTime();
  });
  window.addEventListener("pagehide", flushPlayTime);
  updateUI();
  document.getElementById("deployBtn").disabled = false;
  document.getElementById("appShell").inert = false;
  startGameLoop();
}

let displayedMap = null;

function equippedZombieSkins() {
  return new Set(["default", ...Object.values(playerData.zombieSkin.equipped)]);
}

function enterChallenge(id) {
  return switchView(true, id);
}

async function leaveChallenge() {
  flushPlayTime();
  const result = await api.exitChallenge();
  cancelAutoPlay();
  useChallengeField(false);
  applyFullGameData(result.state);
  saveGame();
  displayedMap = null;
  return result.summary;
}

async function switchView(battle, mission = null) {
  closeProfilePage();
  if (state.inBattle === battle || state.battleLoading) return;
  if (mission && (state.waveStarting || state.waveCompleting || state.isGameOver || state.settlementError)) {
    showToast(state.settlementError ? "กลับสนามเพื่อบันทึกผลเวฟให้สำเร็จก่อนเข้าสนามท้าทาย" : "รอจัดการผลเวฟก่อนเข้าสนามท้าทาย");
    return false;
  }
  const wasChallenge = Boolean(state.challengeSession);
  let summary;
  if (battle) {
    const loadingField = state;
    const deploy = document.getElementById("deployBtn");
    const challenge = document.getElementById("openChallengeBtn");
    state.battleLoading = true;
    deploy.disabled = true;
    challenge.disabled = true;
    deploy.setAttribute("aria-busy", "true");
    updateUI();
    try {
      const map = getMapTheme();
      await Promise.all([
        loadBattlefield(map),
        // Re-read the loadout here: skins may have changed while the lobby was open.
        ...[...equippedZombieSkins()].map(skin => loadZombieAttackSprites(skin)),
      ]);
      if (mission) {
        flushPlayTime();
        const result = await api.startChallenge(mission);
        cancelAutoPlay();
        useChallengeField(true);
        applyFullGameData(result.state);
      }
      const rewards = state.lastWaveRewards;
      const defeat = state.lastWaveDefeat;
      hideWavePreview();
      if (rewards) showWaveRewards(rewards);
      if (defeat) showWaveDefeat(defeat);
      if (state.wavePrepping || (state.planning && state.nextWavePreview.length)) showWavePreview();
      // Paint before removing hidden. This also works when the RAF is paused by a dialog.
      // Retain the last complete frame when resuming a live battle.
      if (displayedMap !== map || state.planning) drawInitialBattlefield();
      displayedMap = map;
    } catch (error) {
      if (mission && state !== loadingField) await leaveChallenge();
      console.error("Battlefield rendering failed", error);
      showToast("เปิดสนามรบไม่สำเร็จ ลองอีกครั้ง", "#ffc575");
      return;
    } finally {
      loadingField.battleLoading = false;
      deploy.disabled = false;
      challenge.disabled = false;
      deploy.removeAttribute("aria-busy");
      updateUI();
    }
  } else if (wasChallenge) {
    summary = await leaveChallenge();
  } else {
    flushPlayTime();
  }
  if (!battle) document.getElementById("fieldLoot").replaceChildren();
  state.inBattle = battle;
  state.lastTime = performance.now();
  document.body.dataset.mode = state.challengeSession ? "challenge" : "campaign";
  setFieldWalletMode(Boolean(state.challengeSession));
  const fieldReturn = document.getElementById("fieldReturn");
  fieldReturn.title = state.challengeSession ? "ออกจากชาเลนจ์" : "กลับฐาน";
  fieldReturn.setAttribute("aria-label", fieldReturn.title);
  document.getElementById("slotPicker").open = false;
  document.getElementById("appShell").dataset.navigated = "";
  document.body.dataset.view = battle ? "battle" : "base";
  document.getElementById("baseView").hidden = battle;
  document.getElementById("battleView").hidden = !battle;
  const nav = document.getElementById("baseNav");
  if (battle) nav.removeAttribute("aria-current");
  else nav.setAttribute("aria-current", "page");
  window.scrollTo(0, 0);
  updateUI();
  const focusTarget = battle
    ? document.querySelector("#quickBuildBtn:not([hidden])") || document.querySelector("#slotPicker summary")
    : document.getElementById(wasChallenge ? "openChallengeBtn" : "deployBtn");
  focusTarget.focus({ preventScroll: true });
  if (summary) await openChallengePage(enterChallenge, summary);
  return true;
}

function openSlot(slot) {
  if (slot.occupied && slot.towerRef) return openTowerInspect(slot.towerRef);
  state.pendingSlot = slot;
  state.focusedZombie = null;
  openTowerPopup();
}

function initControls() {
  const actions = {
    base: () => switchView(false),
    battle: () => switchView(true),
    challenge: () => openChallengePage(enterChallenge),
    guide: () => { document.getElementById("helpOverlay").style.display = "flex"; },
    profile: openProfilePage,
    settings: openSettings,
    gacha: openGachaPage,
    quests: openDailyQuestPage,
    evolve: openEvolvePage,
    modules: () => openModuleWorkshop(),
    daily: openDailyRewardPage,
  };
  for (const button of document.querySelectorAll("[data-action]")) {
    button.addEventListener("click", actions[button.dataset.action]);
  }
  const help = document.getElementById("helpOverlay");
  document.getElementById("helpCloseBtn").onclick = () => { help.style.display = "none"; };
  help.onclick = e => { if (e.target === help) help.style.display = "none"; };
  document.getElementById("towerPopupCloseBtn").onclick = closeTowerPopup;
  document.getElementById("targetQuickClear").onclick = () => { state.focusedZombie = null; updateUI(); };
  const slots = document.getElementById("slotButtons");
  for (const slot of state.buildSlots) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = String(slot.index + 1).padStart(2, "0");
    button.onclick = () => openSlot(state.buildSlots[slot.index]);
    slots.append(button);
  }
  document.getElementById("quickBuildBtn").onclick = () => {
    const free = state.buildSlots.find(slot => !slot.occupied);
    if (free) openSlot(free);
    else showToast("สนามเต็มแล้ว เลือกป้อมที่ต้องการอัปเกรด");
  };
  document.getElementById("practiceWaveBtn").onclick = () => {
    if (state.planning && state.towers.length) spawnWave({ practice: true });
  };
  document.getElementById("retreatWaveBtn").onclick = () => {
    if (state.waveOutcome === "active") failWave(undefined, { reason: "retreated" });
  };
  document.getElementById("retryResultBtn").onclick = retryWaveResult;
  document.getElementById("battleSpeedBtn").onclick = () => {
    if (!state.inBattle || state.modalOpen) return;
    try {
      if (setBattleSpeed(getBattleSpeed() === 2 ? 1 : 2)) updateUI();
    } catch (error) { showToast(error.message); }
  };
  document.getElementById("autoPlayBtn").onclick = () => {
    if (state.autoPlay) cancelAutoPlay();
    else startAutoPlay();
  };
  document.getElementById("starterSquadBtn").onclick = async event => {
    if (!state.planning || state.challengeSession || state.wave !== 1) return;
    event.currentTarget.disabled = true;
    try {
      // Keep any chosen placement; fill the front line from the starting inventory.
      for (const index of [1, 2, 3, 0, 4]) {
        if (!state.planning || state.towers.length >= 3 || !state.towerInventory.normal) break;
        if (state.buildSlots[index].occupied) continue;
        const result = await api.placeTower("normal", index);
        applyFullGameData(result.state);
      }
      saveGame();
    } catch (error) {
      showToast(error.message);
    } finally {
      document.getElementById("starterSquadBtn").disabled = false;
      updateUI();
    }
  };
  document.getElementById("startWaveBtn").onclick = () => {
    if (!state.planning || !state.towers.length) return;
    document.getElementById("slotPicker").open = false;
    state.lastTime = performance.now();
    startAutoPlay();
    updateUI();
  };
}
