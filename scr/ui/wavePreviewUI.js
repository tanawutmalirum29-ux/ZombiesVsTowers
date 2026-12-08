// scr/ui/wavePreviewUI.js
// ROADMAP.md หัวข้อ 1 เฟซ 2 — แสดง preview เวฟถัดไประหว่างช่วงพัก (state.wavePrepping)
// ข้อมูลมาจาก state.nextWavePreview ที่ scr/systems/waveController.js เก็บไว้ตอน /wave/complete
// สำเร็จ (เฟซ 1 backend ทำไว้แล้ว) — แต่ละกลุ่มมี { type, attackMode, count, isBoss, armored }
//
// ใช้ sprite จริงของซอมบี้ (scr/render/zombieSkins/) วาดลงมินิแคนวาสต่อกลุ่ม ไม่วาดไอคอนใหม่เอง
// เพื่อให้ผู้เล่นจำได้ตรงกับตัวจริงที่กำลังจะเจอ ยึดแพทเทิร์นเดียวกับ scr/ui/zombiePreview.js
import { state } from "../core/state.js";
import { playerData } from "../systems/playerData.js";
import { loadZombieSprites } from "../render/outpostSprites.js";
import { getZombieSkinDrawFn } from "../render/zombieSkins/index.js";

const ICON_SIZE = 52; // ใหญ่พอให้บอส (size 40 ในฟังก์ชันวาด) ไม่โดนตัดขอบ

let panelEl = null;
let listEl = null;
let rewardsEl = null;

export function initWavePreviewUI() {
  panelEl = document.getElementById("wavePreviewPanel");
  listEl = document.getElementById("wavePreviewList");
  rewardsEl = document.getElementById("waveRewards");
}

// คีย์เดียวกับที่ scr/render/zombieSkins/index.js ใช้ (zombieKey) และ playerData.zombieSkin.equipped
function skinKeyOf(group) {
  if (group.isBoss) return group.type === "ground" ? "boss_ground_melee" : "boss_air_melee";
  return `${group.type}_${group.attackMode}`;
}

const ATTACK_ICON = { melee: "⚔️", ranged: "🏹", lightning: "⚡" };

function drawGroupIcon(canvas, group) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const key = skinKeyOf(group);
  const equippedSkin = playerData?.zombieSkin?.equipped?.[key] || "default";
  const drawFn = getZombieSkinDrawFn(equippedSkin, key);
  if (!drawFn) return;

  // อ็อบเจ็กต์ซอมบี้จำลองเบาๆ พอให้ฟังก์ชันวาดใช้ได้ (แพทเทิร์นเดียวกับ zombiePreview.js)
  const fakeZombie = {
    preview: true,
    subtype: group.key,
    x: canvas.width / 2,
    y: canvas.height / 2 + (group.isBoss ? 8 : 4),
    hp: 1,
    maxHp: 1,
    isBoss: !!group.isBoss,
    moveType: group.type,
    attackMode: group.attackMode,
    electricTime: 0,
    aimAngle: Math.PI,
    animTime: Math.PI / 2, // เฟรมนิ่งท่ากลางๆ พอให้ดูออกว่าเป็นตัวอะไร ไม่ต้องรันลูปเปลืองเฟรม
  };

  ctx.save();
  drawFn(ctx, fakeZombie);
  ctx.restore();
}

function buildItem(group) {
  const item = document.createElement("div");
  item.className = "wave-preview-item" + (group.isBoss ? " wave-preview-item--boss" : "");

  const iconWrap = document.createElement("div");
  iconWrap.className = "wave-preview-icon";

  const canvas = document.createElement("canvas");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  drawGroupIcon(canvas, group);
  loadZombieSprites().then(() => {
    if (canvas.isConnected) drawGroupIcon(canvas, group);
  });
  iconWrap.appendChild(canvas);

  // เตือนพิเศษ: เกราะ / อากาศ ให้ตัดสินใจสลับป้อมได้ทันที (ตรงตามที่ ROADMAP.md ระบุ)
  if (group.armored) {
    const badge = document.createElement("span");
    badge.className = "wave-preview-badge wave-preview-badge--armor";
    badge.textContent = "🛡";
    badge.title = "มีเกราะ — ต้องมีป้อมเจาะเกราะ";
    iconWrap.appendChild(badge);
  }
  if (group.type === "air") {
    const badge = document.createElement("span");
    badge.className = "wave-preview-badge wave-preview-badge--air";
    badge.textContent = "🪽";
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
  meta.textContent = group.isBoss ? `👑 ${ATTACK_ICON[group.attackMode] || ""}` : ATTACK_ICON[group.attackMode] || "";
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

export function showWaveRewards(wave, loot, bonus) {
  if (!rewardsEl) return;
  rewardsEl.textContent = `เวฟ ${wave} · ฆ่าศัตรูได้ ${loot.money} เงิน · ${loot.diamonds} เพชร · ${loot.exp} EXP`;
  if (bonus) rewardsEl.textContent += ` · โบนัสบอสครั้งแรก +${bonus} เพชร`;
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

export function hideWavePreview() {
  if (!panelEl) return;
  panelEl.style.display = "none";
}
