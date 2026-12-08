import { state } from "../core/state.js";
import { playerData } from "../systems/playerData.js";
import { canAttackAir } from "../data/towerTypes.js";
import { ENEMY_BASE } from "../data/waveConfig.js";
import { towerName } from "./towerLabels.js";
import { shouldShowDailyRewardPopup } from "./dailyRewardUI.js";

let ui;
export function initHud() {
  const ids = ["money","diamond","bestWave","statZombiesKilled","statTowersPlaced","giftLabel","deployLabel",
    "fieldMoney","fieldDiamonds","fieldStatus","wave","time","zombieLeft","hudThreatProgress","mode","battleAdvisorText","startWaveBtn",
    "slotButtons","targetQuickCard","targetQuickName","targetQuickMeta","targetQuickHp"];
  ui = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
}
function write(element, value) {
  const text = String(value);
  if (element.textContent !== text) element.textContent = text;
}
export function updateZombieUI() {
  if (!ui) return;
  const total = state.zombiesTotalThisWave;
  const left = Math.max(0, total - state.zombiesKilledThisWave);
  write(ui.zombieLeft, left + " / " + total);
  ui.hudThreatProgress.style.width = (total ? 100 * left / total : 0) + "%";
}
export function updateUI() {
  if (!ui) return;
  write(ui.money, state.money.toLocaleString("en-US"));
  write(ui.diamond, state.diamonds.toLocaleString("en-US"));
  write(ui.bestWave, String(playerData.bestWave || 1).padStart(2, "0"));
  write(ui.statZombiesKilled, state.totalZombiesKilled.toLocaleString("en-US"));
  write(ui.statTowersPlaced, state.towers.length);
  write(ui.giftLabel, shouldShowDailyRewardPopup() ? "รับเสบียงรายวัน" : "ดูเสบียงรายวัน");
  write(ui.deployLabel, state.planning ? "เข้าสนามรบ" : "กลับสู่สนามรบ");
  if (!state.inBattle) return;
  write(ui.fieldMoney, ui.money.textContent);
  write(ui.fieldDiamonds, ui.diamond.textContent);
  write(ui.wave, String(state.wave).padStart(2, "0"));
  write(ui.time, Math.ceil(Math.max(0, state.waveTimeLeft)));
  write(ui.fieldStatus, state.planning ? "เตรียมการ" : state.wavePrepping ? "พักระหว่างเวฟ" : "กำลังป้องกันฐาน");
  write(ui.mode, state.challengeSession?.id || "");
  const prepareAir = state.planning && state.wave >= ENEMY_BASE.air_melee.unlockWave && !state.towers.some(t => canAttackAir(t.type));
  write(ui.battleAdvisorText, prepareAir
    ? (playerData.airSupplySwap ? "เลือกช่องว่างเพื่อวางป้อมยิงเร็ว หรือแตะป้อมเดิมเพื่อสลับเสบียง" : "เวฟนี้มีศัตรูบิน วางป้อมที่ยิงอากาศได้ก่อนเริ่ม")
    : state.planning
    ? (state.towers.length ? "จัดแนวป้อมแล้ว กดเริ่มเวฟเมื่อพร้อม" : "เลือกช่องว่างแล้ววางป้อมแรกจากคลัง")
    : (state.wavePrepping ? "เวฟถัดไปกำลังมา ใช้ช่วงพักอัปเกรดป้อม" : "แตะซอมบี้เพื่อโฟกัส หรือเลือกป้อมเพื่ออัปเกรด"));
  ui.startWaveBtn.hidden = !state.planning;
  ui.startWaveBtn.disabled = !state.towers.length;
  for (const slot of state.buildSlots) {
    const button = ui.slotButtons.children[slot.index];
    if (!button) continue;
    button.toggleAttribute("data-occupied", slot.occupied);
    const label = "ช่อง " + (slot.index + 1) + (slot.towerRef ? " " + towerName(slot.towerRef.type) : " วางป้อม");
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
  }
  updateZombieUI();
  const target = state.focusedZombie;
  ui.targetQuickCard.hidden = !target || target.dead || target.hp <= 0;
  if (!ui.targetQuickCard.hidden) {
    write(ui.targetQuickName, target.isBoss ? "บอส" : target.moveType === "air" ? "ซอมบี้บิน" : "ซอมบี้พื้นดิน");
    write(ui.targetQuickMeta, "HP " + Math.ceil(target.hp) + " / " + Math.ceil(target.maxHp));
    ui.targetQuickHp.style.width = Math.max(0, 100 * target.hp / target.maxHp) + "%";
  }
}
