import { state } from "../core/state.js";
import { playerData } from "../systems/playerData.js";
import { CHALLENGES } from "../data/challenges.js";
import { canAttackAir } from "../data/towerTypes.js";
import { ENEMY_BASE, practiceWave } from "../data/waveConfig.js";
import { towerName } from "./towerLabels.js";
import { zombieTraits } from "./zombieLabels.js";
import { zombieTypeOf } from "../render/zombieSkins/index.js";
import { shouldShowDailyRewardPopup } from "./dailyRewardUI.js";
import { getCurrency } from "./gameIcons.js";
import { getMapTheme, loadBattlefield } from "../render/mapThemes.js";

let ui;
let coverMap;
export function initHud() {
  const ids = ["baseHero","mapLocation","money","diamond","bestWave","statZombiesKilled","statTowersPlaced","giftLabel","deployLabel",
    "fieldMoney","fieldDiamonds","fieldStatus","wave","time","timeLabel","waveClock","waveThreat","zombieLeft","hudThreatProgress","mode",
    "startWaveBtn","practiceWaveBtn","quickBuildBtn","buildLabel","slotCount","battleAdvisorText",
    "slotButtons","targetQuickCard","targetQuickName","targetQuickTraits","targetQuickMeta","targetQuickHp"];
  ui = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));
  ui.operationImages = document.querySelectorAll("#baseView [data-operation-art]");
}
export function setFieldWalletMode(challenge) {
  for (const [amount, type] of [[ui.fieldMoney, "money"], [ui.fieldDiamonds, "diamond"]]) {
    const { className, iconName, unit } = getCurrency(type, challenge);
    const badge = amount.parentElement;
    badge.className = className;
    badge.title = unit;
    badge.setAttribute("aria-label", unit);
    badge.querySelector(".ico").className = `ico i-${iconName}`;
  }
}
function write(element, value) {
  const text = String(value);
  if (element.textContent !== text) element.textContent = text;
}
export function updateZombieUI() {
  if (!ui) return;
  const total = state.zombiesTotalThisWave;
  const alive = state.zombies.reduce((n, z) => n + Number(!z.dead && z.hp > 0), 0);
  const left = state.zombiesPendingSpawn + alive;
  write(ui.zombieLeft, left);
  ui.hudThreatProgress.style.width = (total ? 100 * left / total : 0) + "%";
}
export function updateUI() {
  if (!ui) return;
  const map = getMapTheme();
  if (coverMap !== map) {
    coverMap = map;
    ui.baseHero.dataset.theme = playerData.mapTheme.equipped;
    ui.baseHero.style.backgroundImage = `url("${map.cover}")`;
    write(ui.mapLocation, map.name);
    for (const img of ui.operationImages) img.src = map.operations[img.dataset.operationArt];
    loadBattlefield(map);
  }
  write(ui.money, state.money.toLocaleString("en-US"));
  write(ui.diamond, state.diamonds.toLocaleString("en-US"));
  write(ui.bestWave, String(playerData.bestWave || 1).padStart(2, "0"));
  write(ui.statZombiesKilled, state.totalZombiesKilled.toLocaleString("en-US"));
  write(ui.statTowersPlaced, state.towers.length);
  write(ui.giftLabel, shouldShowDailyRewardPopup() ? "รับเสบียงรายวัน" : "ดูเสบียงรายวัน");
  write(ui.deployLabel, state.battleLoading ? "กำลังโหลดสนามรบ..." : state.planning ? "เข้าสนามรบ" : "กลับสู่สนามรบ");
  if (!state.inBattle) return;
  write(ui.fieldMoney, ui.money.textContent);
  write(ui.fieldDiamonds, ui.diamond.textContent);
  write(ui.wave, String(state.wave).padStart(2, "0"));
  const session = state.challengeSession;
  const planningLimit = state.planning && session?.timeLimitSeconds;
  ui.waveClock.hidden = state.planning && !planningLimit;
  ui.waveThreat.hidden = state.planning || state.wavePrepping || state.waveStarting;
  write(ui.timeLabel, planningLimit ? "เวลาต่อเวฟ" : state.wavePrepping ? "เวฟถัดไปใน" : state.overtime ? "เวลาต่อพิเศษ" : "เวลาที่เหลือ");
  const deadline = session?.waveDeadline;
  const waveRemaining = deadline != null && !state.wavePrepping ? Math.min(state.waveTimeLeft, deadline - state.totalPlayTime) : state.waveTimeLeft;
  write(ui.time, Math.ceil(Math.max(0, planningLimit || waveRemaining)));
  write(ui.fieldStatus, state.planning ? "เตรียมการ" : state.wavePrepping ? "พักระหว่างเวฟ" : state.overtime ? "เก็บศัตรูชุดสุดท้าย" : "กำลังป้องกันฐาน");
  const challenge = CHALLENGES[session?.id];
  write(ui.mode, challenge ? `#${session.wavesCompleted}` : "");
  const stackLabel = challenge ? `${challenge.name} · ผ่านรอบนี้ ${session.wavesCompleted} เลเวล` : "";
  if (ui.mode.title !== stackLabel) {
    ui.mode.title = stackLabel;
    ui.mode.setAttribute("aria-label", stackLabel);
  }
  const full = state.towers.length >= state.towerLimit;
  const lockedType = session?.allowedTowerType;
  ui.quickBuildBtn.hidden = full || Boolean(lockedType && !state.towerInventory[lockedType]);
  write(ui.buildLabel, state.towers.length ? "วางป้อม" : "วางป้อมแรก");
  write(ui.slotCount, state.towers.length + " / " + state.towerLimit);
  const prepareAir = !challenge && state.planning && state.wave >= ENEMY_BASE.air_melee.unlockWave && !state.towers.some(t => canAttackAir(t.type));
  ui.battleAdvisorText.hidden = !prepareAir;
  write(ui.battleAdvisorText, prepareAir
    ? (playerData.airSupplySwap ? "เลือกช่องว่างเพื่อวางป้อมยิงเร็ว หรือแตะป้อมเดิมเพื่อสลับเสบียง" : "เวฟนี้มีศัตรูบิน วางป้อมที่ยิงอากาศได้ก่อนเริ่ม")
    : "");
  const practice = practiceWave(state.wave);
  ui.practiceWaveBtn.hidden = !state.planning || Boolean(session) || !practice;
  ui.practiceWaveBtn.disabled = !state.towers.length;
  write(ui.practiceWaveBtn, `ฝึกเวฟ ${practice} เพื่อเก็บเสบียง`);
  ui.startWaveBtn.hidden = !state.planning;
  ui.startWaveBtn.disabled = !state.towers.length;
  for (const slot of state.buildSlots) {
    const button = ui.slotButtons.children[slot.index];
    if (!button) continue;
    button.toggleAttribute("data-occupied", slot.occupied);
    button.disabled = full && !slot.occupied;
    const label = "ช่อง " + (slot.index + 1) + (slot.towerRef ? " " + towerName(slot.towerRef.type) : " วางป้อม");
    if (button.getAttribute("aria-label") !== label) {
      button.setAttribute("aria-label", label);
      button.title = label;
    }
  }
  updateZombieUI();
  const target = state.focusedZombie;
  ui.targetQuickCard.hidden = !target || target.dead || target.hp <= 0;
  if (!ui.targetQuickCard.hidden) {
    const type = zombieTypeOf(target);
    if (ui.targetQuickTraits.dataset.type !== type) {
      ui.targetQuickTraits.dataset.type = type;
      ui.targetQuickTraits.innerHTML = zombieTraits(ENEMY_BASE[type]).html;
      write(ui.targetQuickName, ENEMY_BASE[type].name);
    }
    write(ui.targetQuickMeta, "HP " + Math.ceil(target.hp) + " / " + Math.ceil(target.maxHp));
    ui.targetQuickHp.style.width = Math.max(0, 100 * target.hp / target.maxHp) + "%";
  }
}
