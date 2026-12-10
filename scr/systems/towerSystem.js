// src/systems/towerSystem.js
import { state } from "../core/state.js";
import { api } from "./api.js";
import { applyFullGameData, saveGame } from "./saveSystem.js";
import { playSFX } from "./soundSystem.js";
import { showToast } from "../ui/toast.js";

// สำคัญ: ทุกฟังก์ชันด้านล่างนี้ "รอ server อนุมัติก่อน" ถึงจะมีผลจริงกับ inventory/เงิน/เพชร
// (เดิมแก้ state ฝั่ง client ตรงๆ ทันที ซึ่งเป็นช่องโกงหลัก — ตอนนี้ client แค่ "ขอ" เท่านั้น)

export async function placeTower(type, slot, onError = showToast) {
  try {
    const result = await api.placeTower(type, slot.index);
    applyFullGameData(result.state);
    saveGame();
    playSFX("place");
    return true;
  } catch (err) {
    onError(err.message);
    return false;
  }
}

export async function upgradeTower(onUpdate, onError = showToast) {
  const tower = state.selectedTower;
  if (!tower || tower.slot == null) return;

  try {
    const result = await api.upgradeTower(tower.slot.index);
    applyFullGameData(result.state);
    saveGame();
    playSFX("upgrade");
    // Reconciliation preserves the current selection, not the selection when
    // the request began. A queued save can finish after closing the inspector
    // or selecting a different tower; never restore the previous popup.
    if (state.selectedTower && onUpdate) onUpdate();
  } catch (err) {
    onError(err.message);
  }
}

export async function moveTower(from, to) {
  const result = await api.moveTower(from, to);
  const origin = state.buildSlots[from];
  const destination = state.buildSlots[to];
  // Move the live instances before reconciliation so health, cooldown and rebuild time travel with them.
  for (const [tower, slot] of [[origin.towerRef, destination], [destination.towerRef, origin]]) {
    if (tower) Object.assign(tower, { slot, x: slot.x, y: slot.y });
  }
  applyFullGameData(result.state);
  saveGame();
}

export async function sellTower(fromButton, onConfirmNeeded, onSold, onError = showToast) {
  const tower = state.selectedTower;
  if (!tower || tower.slot == null) return;

  if (fromButton && !state.sellConfirmMode) {
    state.sellConfirmMode = true;
    if (onConfirmNeeded) onConfirmNeeded();
    return;
  }

  try {
    const result = await api.sellTower(tower.slot.index);
    applyFullGameData(result.state);
    saveGame();
    state.sellConfirmMode = false;
    state.selectedTower = null;
    if (onSold) onSold();
  } catch (err) {
    onError(err.message);
  }
}
