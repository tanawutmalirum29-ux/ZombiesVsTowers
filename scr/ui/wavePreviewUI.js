import { icon, currencyAmount } from "./gameIcons.js";
// scr/ui/wavePreviewUI.js
// ROADMAP.md หัวข้อ 1 เฟซ 2 — แสดง preview เวฟถัดไประหว่างช่วงพัก (state.wavePrepping)
// ข้อมูลมาจาก state.nextWavePreview ที่ scr/systems/waveController.js เก็บไว้ตอน /wave/complete
// สำเร็จ (เฟซ 1 backend ทำไว้แล้ว) — แต่ละกลุ่มมี { type, attackMode, count, isBoss, armored }
//
// ใช้ sprite จริงของซอมบี้ (scr/render/zombieSkins/) วาดลงมินิแคนวาสต่อกลุ่ม ไม่วาดไอคอนใหม่เอง
// เพื่อให้ผู้เล่นจำได้ตรงกับตัวจริงที่กำลังจะเจอ ยึดแพทเทิร์นเดียวกับ scr/ui/zombiePreview.js
import { state } from "../core/state.js";
import { playerData } from "../systems/playerData.js";
import { ENEMY_BASE } from "../data/waveConfig.js";
import { drawZombiePortrait } from "./zombiePreview.js";
import { ATTACK_SYMBOL, attackLabel, movementLabel } from "./zombieLabels.js";

const ICON_SIZE = 52; // ใหญ่พอให้บอส (size 40 ในฟังก์ชันวาด) ไม่โดนตัดขอบ

let panelEl = null;
let listEl = null;
let rewardsEl = null;

export function initWavePreviewUI() {
  panelEl = document.getElementById("wavePreviewPanel");
  listEl = document.getElementById("wavePreviewList");
  rewardsEl = document.getElementById("waveRewards");
}

function buildItem(group) {
  const item = document.createElement("div");
  item.className = "wave-preview-item" + (group.isBoss ? " wave-preview-item--boss" : "");

  const iconWrap = document.createElement("div");
  iconWrap.className = "wave-preview-icon";

  const canvas = document.createElement("canvas");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const key = group.key;
  canvas.setAttribute("aria-hidden", "true");
  item.setAttribute("role", "img");
  item.setAttribute("aria-label", `${ENEMY_BASE[key].name} ${group.count} ตัว · ${movementLabel[group.type]} · ${attackLabel[group.attackMode]}`);
  item.title = item.getAttribute("aria-label");
  drawZombiePortrait(canvas, key, playerData.zombieSkin.equipped[key]);
  iconWrap.appendChild(canvas);

  // เตือนพิเศษ: เกราะ / อากาศ ให้ตัดสินใจสลับป้อมได้ทันที (ตรงตามที่ ROADMAP.md ระบุ)
  if (group.armored) {
    const badge = document.createElement("span");
    badge.className = "wave-preview-badge wave-preview-badge--armor";
    badge.innerHTML = icon("shield");
    badge.title = "มีเกราะ — ต้องมีป้อมเจาะเกราะ";
    iconWrap.appendChild(badge);
  }
  if (group.type === "air") {
    const badge = document.createElement("span");
    badge.className = "wave-preview-badge wave-preview-badge--air";
    badge.innerHTML = icon("air");
    badge.title = "ศัตรูอากาศ — ต้องมีป้อมยิงอากาศ";
    iconWrap.appendChild(badge);
  }

  const count = document.createElement("span");
  count.className = "wave-preview-count";
  count.textContent = `×${group.count}`;
  iconWrap.appendChild(count);

  item.appendChild(iconWrap);

  const meta = document.createElement("div");
  meta.className = "wave-preview-meta";
  meta.innerHTML = (group.isBoss ? icon("rank") : "") + icon(ATTACK_SYMBOL[group.attackMode]);
  item.appendChild(meta);

  return item;
}

export function renderWavePreview(preview) {
  if (!listEl) return;
  listEl.innerHTML = "";
  for (const group of preview || []) {
    listEl.appendChild(buildItem(group));
  }
}

export function showWaveRewards(wave, loot, bonus, challengeClear = null) {
  state.lastWaveRewards = { wave, loot, bonus, challengeClear };
  if (!rewardsEl) return;
  rewardsEl.hidden = false;
  rewardsEl.innerHTML = `${challengeClear ? "เลเวล" : "เวฟ"} ${Number(wave)} · ฆ่าศัตรูได้ ${currencyAmount("money", loot.money)} · ${currencyAmount("diamond", loot.diamonds)}${loot.exp ? ` · ${Number(loot.exp)} EXP` : ""}`;
  if (bonus) rewardsEl.insertAdjacentHTML("beforeend", ` · โบนัสบอสครั้งแรก +${currencyAmount("diamond", bonus)}`);
  if (challengeClear) rewardsEl.insertAdjacentHTML("beforeend", ` · ส่งกลับฐาน ${currencyAmount("money", challengeClear.rewardMoney)} · ${currencyAmount("diamond", challengeClear.rewardDiamonds)}`);
}

export function showWavePreview() {
  if (!panelEl) return;
  renderWavePreview(state.nextWavePreview);
  // ไม่มีอะไรให้โชว์ (เช่น preview ว่างเพราะ error) ก็ไม่ต้องเปิดแผงเปล่าๆ
  if (!state.nextWavePreview || state.nextWavePreview.length === 0) {
    panelEl.style.display = "none";
    return;
  }
  panelEl.style.display = "flex";
}

export function hideWavePreview(keepRewards = false) {
  if (!keepRewards) state.lastWaveRewards = null;
  if (rewardsEl && !keepRewards) rewardsEl.hidden = true;
  if (!panelEl) return;
  panelEl.style.display = "none";
}
