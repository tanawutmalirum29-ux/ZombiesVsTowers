import { blueprintDrops, blueprintArt } from "../data/blueprints.js";
import { blueprintPickup } from "./blueprintPickup.js";
import { towerName } from "./towerLabels.js";
import { coinReward } from "../systems/lootEconomy.js";
import { waveRoster, previewRoster } from "../systems/waveGenerator.js";
import { practiceWave } from "../data/waveConfig.js";
import { CHALLENGES } from "../data/challenges.js";
import { icon, currencyAmount, rewardAmounts } from "./gameIcons.js";
// scr/ui/wavePreviewUI.js
// Preparation intel uses the issued roster generator on first entry, reload,
// and every settlement. The automatic three-second briefing reuses the same panel.
//
// ใช้ sprite จริงของซอมบี้ (scr/render/zombieSkins/) วาดลงมินิแคนวาสต่อกลุ่ม ไม่วาดไอคอนใหม่เอง
// เพื่อให้ผู้เล่นจำได้ตรงกับตัวจริงที่กำลังจะเจอ ยึดแพทเทิร์นเดียวกับ scr/ui/zombiePreview.js
import { state } from "../core/state.js";
import { playerData } from "../systems/playerData.js";
import { ENEMY_BASE } from "../data/waveConfig.js";
import { drawZombiePortrait } from "./zombiePreview.js";
import { zombieTraits } from "./zombieLabels.js";
import { openMenuDialog } from "./dialogs.js";
import { BOSS_ROAR, BRUTE_POISON, zombieAttackProfile } from "../data/zombieCombat.js";

const ICON_SIZE = 52; // ใหญ่พอให้บอส (size 40 ในฟังก์ชันวาด) ไม่โดนตัดขอบ

let panelEl = null;
let listEl = null;
let rewardsEl = null;
let labelEl = null;
let renderedRoster = null;

export function initWavePreviewUI() {
  panelEl = document.getElementById("wavePreviewPanel");
  listEl = document.getElementById("wavePreviewList");
  rewardsEl = document.getElementById("waveRewards");
  labelEl = document.getElementById("wavePreviewLabel");
  renderedRoster = null;
}

const statNumber = value => Number.isFinite(value)
  ? value.toLocaleString("en-US", { maximumFractionDigits: 2 })
  : "—";

function openWaveEnemyDetails(group, wave, challenge) {
  const cfg = ENEMY_BASE[group.key];
  const dialog = openMenuDialog("waveEnemyDetails", cfg.name, "wave-enemy-details");
  if (!dialog) return;
  const mode = { melee: "ประชิด", ranged: "ยิงไกล", lightning: "สายฟ้า" }[group.attackMode];
  const movement = group.type === "air" ? "อากาศ" : "พื้นดิน";
  const attack = zombieAttackProfile(group.attackMode);
  const stats = [
    ["hp", "HP ต่อตัว", group.hp, ""],
    ["damage", "ดาเมจต่อครั้ง", group.damage, ""],
    ["speed", "ความเร็วเคลื่อนที่", group.speed, " หน่วย/วิ"],
    ["armor", "เกราะ", group.armor, ""],
    ["regen", "ฟื้น HP / วิ", Number.isFinite(group.regenPercent) ? group.regenPercent * 100 : NaN, "%"],
    ["range", "ระยะโจมตี", attack.range, " หน่วย"],
    ["cooldown", "คูลดาวน์โจมตี", attack.cooldown, " วิ"],
    ["count", "จำนวนในด่าน", group.count, " ตัว"],
  ];
  const multiplier = challenge ? CHALLENGES[challenge].rewardMultiplier : (playerData.prestigeBonus?.moneyMultiplier || 1);
  const range = [0,1].map(ticket => coinReward(group, wave, multiplier, ticket, Boolean(challenge)));
  const drops = challenge ? [] : blueprintDrops(group.key, wave);
  dialog.body.innerHTML = `
    <section class="wave-enemy-overview" aria-label="ข้อมูลซอมบี้">
      <div class="wave-enemy-identity">
        <canvas width="112" height="112" aria-hidden="true"></canvas>
        <div><strong class="wave-enemy-level">${challenge ? "เลเวล" : "ด่าน"} ${statNumber(wave)}</strong>
          <span>${movement} · ${mode}${group.isBoss ? " · บอส" : ""}${group.armored ? ` · <span class="wave-enemy-armor">${icon("armor")} มีเกราะ</span>` : ""}</span>
        </div>
      </div>
      <dl class="wave-enemy-stats">${stats.map(([key, label, value, unit]) => `
        <div><dt>${label}</dt><dd data-enemy-stat="${key}">${statNumber(value)}${Number.isFinite(value) ? unit : ""}</dd></div>`).join("")}</dl>
    </section>
    <section class="wave-enemy-rewards" aria-label="รางวัลต่อตัว">
      <div class="wave-enemy-reward-head"><h3>รางวัลต่อตัว</h3><span class="wave-enemy-coins">${icon("coin")} ${range.join("–")} ${challenge ? "เหรียญท้าทาย" : "เหรียญ"}</span></div>
      ${drops.length ? `<ul class="print-sources wave-enemy-drops" aria-label="พิมพ์เขียวและโอกาสดรอป">${drops.map(d=>`<li data-blueprint-drop="${d.type}"><span><img src="${blueprintArt(d.type)}" alt="" width="26" height="26"><span>${towerName(d.type)}</span></span><b>${d.percent}%</b></li>`).join("")}</ul><small class="wave-enemy-drop-note">ดรอปสูงสุด 1 แผ่นต่อตัว</small>` : ""}
    </section>
    <small class="wave-enemy-note">${group.isBoss
      ? `<b>คำราม</b> · หลังสูดลม บอสโจมตีป้อมในรัศมี ${BOSS_ROAR.radius} หน่วย ${BOSS_ROAR.pulses} ครั้ง ห่างกัน ${BOSS_ROAR.interval} วิ`
      : group.key === "brute_ground"
        ? `<b>ระเบิดพิษ</b> · เมื่อตายจะระเบิดในรัศมี ${BRUTE_POISON.radius} หน่วย ทิ้งบ่อพิษ ${BRUTE_POISON.poolSeconds} วิ ป้อมในบ่อเสีย HP ทุกวินาที`
        : "ค่าก่อนคริติคอลและผลของป้อม · ท่าโจมตีอาจนานกว่าคูลดาวน์"}</small>`;
  drawZombiePortrait(dialog.body.querySelector("canvas"), group.key, playerData.zombieSkin.equipped[group.key]);
}

function buildItem(group, wave, challenge) {
  const item = document.createElement("button");
  item.type = "button";
  item.className = "wave-preview-item" + (group.isBoss ? " wave-preview-item--boss" : "");
  item.dataset.enemy = group.key;

  const iconWrap = document.createElement("span");
  iconWrap.className = "wave-preview-icon";

  const canvas = document.createElement("canvas");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const key = group.key;
  const cfg = ENEMY_BASE[key];
  const traits = zombieTraits(cfg);
  const labels = [cfg.type === "air" ? "อากาศ" : "พื้นดิน",
    ({ melee: "ประชิด", ranged: "ยิงไกล", lightning: "สายฟ้า" })[cfg.attackMode]];
  if (group.isBoss) labels.unshift("บอส");
  if (group.armored) labels.push("เกราะ");
  canvas.setAttribute("aria-hidden", "true");
  item.setAttribute("aria-haspopup", "dialog");
  item.setAttribute("aria-label", `ดูรายละเอียด ${cfg.name} ${group.count} ตัว · ${labels.join(" · ")} · ${traits.label}`);
  item.title = item.getAttribute("aria-label");
  item.addEventListener("click", () => {
    // Safari touch/click does not always focus buttons. Preserve the opener
    // so the existing dialog stack restores focus after closing.
    item.focus({ preventScroll: true });
    openWaveEnemyDetails(group, wave, challenge);
  });
  drawZombiePortrait(canvas, key, playerData.zombieSkin.equipped[key]);
  iconWrap.appendChild(canvas);

  // เตือนพิเศษ: เกราะ / อากาศ ให้ตัดสินใจสลับป้อมได้ทันที (ตรงตามที่ ROADMAP.md ระบุ)
  if (group.armored) {
    const badge = document.createElement("span");
    badge.className = "wave-preview-badge wave-preview-badge--armor";
    badge.innerHTML = icon("armor");
    badge.title = "มีเกราะ — ต้องมีป้อมเจาะเกราะ";
    iconWrap.appendChild(badge);
  }

  const count = document.createElement("span");
  count.className = "wave-preview-count";
  count.textContent = `×${group.count}`;
  // Keep the quantity outside the portrait so it never covers the art.
  item.append(iconWrap, count);

  const name = document.createElement("span");
  name.className = "wave-preview-name";
  name.textContent = cfg.name;
  item.appendChild(name);

  const meta = document.createElement("span");
  meta.className = "wave-preview-meta";
  meta.innerHTML = (group.isBoss ? icon("boss") : "") + traits.html;
  const tags = document.createElement("span");
  tags.className = "wave-preview-tags";
  // Boss names and the gold card already identify the boss; avoid repeating that
  // word so its movement, attack and armor remain readable on narrow screens.
  tags.textContent = labels.filter(label => label !== "บอส").join(" · ");
  meta.appendChild(tags);
  item.appendChild(meta);

  return item;
}

export function renderWavePreview(preview) {
  if (!listEl) return;
  const roster = preview || [];
  const wave = state.wave;
  const challenge = state.challengeSession?.id || null;
  // Include the actual stat payload and mode. Equal counts/skins in later
  // waves must not retain a click handler with the previous wave's numbers.
  const key = JSON.stringify([wave, challenge, roster.map(group => [
    group, playerData.zombieSkin.equipped[group.key],
  ])]);
  if (key === renderedRoster) return;
  renderedRoster = key;
  listEl.replaceChildren(...roster.map(group => buildItem(group, wave, challenge)));
}

function waveGainMarkup(summary) {
  const { loot, bonus, challengeClear, moduleParts, firstClearGold } = summary;
  const challenge = Boolean(challengeClear);
  // First-clear rewards share campaign currency with combat loot. Preserve
  // distinct challenge and campaign currencies when a reward is banked at base.
  const money = Number(loot.money || 0) + (challenge ? 0 : Number(firstClearGold || 0));
  const exp = Number(loot.exp || 0);
  const diamonds = Number(loot.diamonds || 0) + (challenge ? 0 : Number(bonus || 0));
  const gains = [];
  if (money > 0) gains.push(currencyAmount("money", money, false, challenge));
  if (exp > 0) gains.push(`<span class="wave-exp">+${exp.toLocaleString("en-US")} EXP</span>`);
  if (diamonds > 0) gains.push(currencyAmount("diamond", diamonds, false, challenge));
  for (const [type, count] of Object.entries(loot.blueprints || {})) gains.push(blueprintPickup(type, count));
  for (const type of summary.supplies || []) gains.push(`<span>${icon("turret")} ${towerName(type)} +1</span>`);
  if (challenge) gains.push(rewardAmounts(challengeClear.rewardMoney, challengeClear.rewardDiamonds));
  if (moduleParts) {
    const partsArt = new URL("../../assets/art/modules/parts.webp", import.meta.url);
    gains.push(`<span class="wave-parts" aria-label="ชิ้นส่วน +${Number(moduleParts)}"><img src="${partsArt}" alt="" width="20" height="20">+${Number(moduleParts).toLocaleString("en-US")}</span>`);
  }
  return gains.join("");
}

export function showWaveRewards(summary) {
  state.lastWaveRewards = summary;
  if (!rewardsEl) return;
  rewardsEl.hidden = false;
  rewardsEl.classList.add("wave-reward-gains");
  rewardsEl.dataset.rewardWave = String(summary.wave);
  rewardsEl.innerHTML = waveGainMarkup(summary);
}

export function showWaveDefeat(summary) {
  const { wave, reason = "all_down", deaths, boss, rangedLeft } = summary;
  state.lastWaveDefeat = summary;
  if (!rewardsEl) return;
  rewardsEl.hidden = false;
  rewardsEl.classList.remove("wave-reward-gains");
  delete rewardsEl.dataset.rewardWave;
  const bossHealth = boss == null ? "" : ` · บอสเหลือ ${Math.max(0, Math.ceil(boss.hp)).toLocaleString("en-US")} HP (${Math.max(0, Math.ceil(100 * boss.hp / boss.maxHp))}%)`;
  const tip = rangedLeft ? "ลองใช้ป้อมถึกรับหน้าและฮีลช่วยฟื้น" : "จัดทีมแล้วลองเวฟเดิมอีกครั้ง";
  const outcome = reason === "retreated" ? "ถอนกำลังจากเวฟ" : reason === "timeout" ? "หมดเวลาภารกิจ" : "ป้อมแตกครบ · แพ้เวฟ";
  const saved = summary.loot ? waveGainMarkup(summary) : "";
  rewardsEl.textContent = `${outcome} ${wave} · ป้อมพัง ${deaths} ครั้ง${bossHealth} · ${tip}`;
  if (saved) rewardsEl.insertAdjacentHTML("beforeend", `<span class="banked-loot">เก็บได้ ${saved}</span>`);
}

export function showWavePreview() {
  if (!panelEl) return;
  const level = state.challengeSession ? "เลเวล" : "เวฟ";
  if (labelEl) labelEl.textContent = state.lastWaveDefeat
    ? `ลอง${level} ${state.wave} อีกครั้ง`
    : `ศัตรู${level} ${state.wave}${state.wavePrepping ? " ถัดไป" : ""}`;
  renderWavePreview(state.nextWavePreview);
  // ไม่มีอะไรให้โชว์ (เช่น preview ว่างเพราะ error) ก็ไม่ต้องเปิดแผงเปล่าๆ
  if (!state.nextWavePreview || state.nextWavePreview.length === 0) {
    panelEl.style.display = "none";
    return;
  }
  panelEl.style.display = "flex";
}

export function hideWavePreview(keepRewards = false) {
  if (!keepRewards) {
    state.lastWaveRewards = null;
    state.lastWaveDefeat = null;
  }
  if (rewardsEl && !keepRewards) {
    rewardsEl.hidden = true;
    delete rewardsEl.dataset.rewardWave;
  }
  if (!panelEl) return;
  panelEl.style.display = "none";
  panelEl.dataset.autoplay = "false";
  panelEl.closest("#battleView")?.classList.remove("auto-preparing");
}

export function openPracticePicker(start) {
  const max = playerData.bestWave - 1;
  if (max < 1 || state.challengeSession) return;
  const dialog = openMenuDialog("practicePicker", "เลือกด่านฟาร์ม", "practice-picker");
  if (!dialog) return;
  dialog.body.innerHTML = `<div class="stage-controls"><label for="practiceStage">ด่านที่ผ่านแล้ว</label>
    <button class="stage-step" data-step="-1" aria-label="ด่านก่อนหน้า">−</button><input id="practiceStage" type="number" inputmode="numeric" min="1" max="${max}" value="${practiceWave(playerData.bestWave)}">
    <button class="stage-step" data-step="1" aria-label="ด่านถัดไป">+</button><small>/ ${max}</small></div>
    <div class="practice-intel"></div><button class="primary-action" id="startPractice">เริ่มด่านฟาร์ม</button>`;
  const input = dialog.body.querySelector("input"), intel = dialog.body.querySelector(".practice-intel"), go = dialog.body.querySelector("#startPractice");
  let groups;
  function preview() {
    const wave = input.valueAsNumber;
    go.disabled = !Number.isSafeInteger(wave) || wave < 1 || wave > max;
    groups = go.disabled ? [] : previewRoster(waveRoster(wave));
    if (go.disabled) { intel.textContent = `เลือกด่าน 1–${max}`; return; }
    const types = new Set(groups.flatMap(g => blueprintDrops(g.key, wave).map(d => d.type)));
    intel.innerHTML = `<h3>ศัตรูในด่าน ${wave}</h3><div class="preview-types">${groups.map((g,i)=>`<button data-enemy-index="${i}">${ENEMY_BASE[g.key].name} ×${g.count}</button>`).join("")}</div>
      <h3>พิมพ์เขียวที่พบ</h3><div class="practice-prints">${[...types].map(t=>`<span><img width="26" height="26" src="${blueprintArt(t)}" alt=""> ${towerName(t)}</span>`).join("")}</div>
      ${wave % 10 === 0 ? "<small>ผ่านบอสซ้ำได้รับ 2 เพชร และชิ้นส่วนโมดูล 2 ชิ้น</small>" : ""}`;
  }
  input.oninput = preview;
  dialog.body.onclick = e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    if (btn.dataset.step) { input.value = Math.max(1, Math.min(max, (input.valueAsNumber || 1) + Number(btn.dataset.step))); preview(); }
    if (btn.dataset.enemyIndex != null) openWaveEnemyDetails(groups[Number(btn.dataset.enemyIndex)], input.valueAsNumber, null);
    if (btn === go && !go.disabled) { const wave = input.valueAsNumber; dialog.close(); start(wave); }
  };
  preview();
}
