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
import { animateZombiePreview } from "./zombiePreview.js";
import { zombieTraits } from "./zombieLabels.js";
import { openMenuDialog } from "./dialogs.js";
import { zombieAttackProfile } from "../data/zombieCombat.js";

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
  dialog.body.innerHTML = `
    <div class="wave-enemy-identity">
      <canvas width="112" height="112" aria-hidden="true"></canvas>
      <div><strong class="wave-enemy-level">${challenge ? "เลเวล" : "ด่าน"} ${statNumber(wave)}</strong>
        <span>${movement} · ${mode}${group.isBoss ? " · บอส" : ""}</span>
        ${group.armored ? `<span class="wave-enemy-armor">${icon("armor")} มีเกราะ</span>` : ""}
      </div>
    </div>
    <dl class="wave-enemy-stats">${stats.map(([key, label, value, unit]) => `
      <div><dt>${label}</dt><dd data-enemy-stat="${key}">${statNumber(value)}${Number.isFinite(value) ? unit : ""}</dd></div>`).join("")}</dl>
    <small class="wave-enemy-note">ค่าต่อศัตรู 1 ตัวในด่านนี้ ก่อนคริติคอลและผลของป้อม · คูลดาวน์เป็นค่าที่ตั้งไว้ ระยะเวลาท่าโจมตีอาจนานกว่า</small>`;
  animateZombiePreview(dialog.body.querySelector("canvas"), playerData.zombieSkin.equipped[group.key], group.key);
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
  animateZombiePreview(canvas, playerData.zombieSkin.equipped[key], key);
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
  iconWrap.appendChild(count);

  item.appendChild(iconWrap);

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

export function showWaveRewards(summary) {
  const { wave, loot, bonus, challengeClear, moduleParts, firstClearGold } = summary;
  state.lastWaveRewards = summary;
  if (!rewardsEl) return;
  rewardsEl.hidden = false;
  rewardsEl.classList.add("wave-reward-gains");
  rewardsEl.dataset.rewardWave = String(wave);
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
  if (challenge) gains.push(rewardAmounts(challengeClear.rewardMoney, challengeClear.rewardDiamonds));
  if (moduleParts) {
    const partsArt = new URL("../../assets/art/modules/parts.webp", import.meta.url);
    gains.push(`<span class="wave-parts" aria-label="ชิ้นส่วน +${Number(moduleParts)}"><img src="${partsArt}" alt="" width="20" height="20">+${Number(moduleParts).toLocaleString("en-US")}</span>`);
  }
  rewardsEl.innerHTML = gains.join("");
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
  rewardsEl.textContent = `${outcome} ${wave} · ป้อมพัง ${deaths} ครั้ง${bossHealth} · ${tip}`;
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
