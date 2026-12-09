import { icon, currencyAmount } from "./gameIcons.js";
// Gacha UI v10 — focused mobile flow: choose a banner -> understand value -> roll -> review result.
import { dialogHeader, fieldSelect } from "./dialogs.js";
import { playerData } from "../systems/playerData.js";
import { towerName, targetCoverage, roleInfo } from "./towerLabels.js";
import { state } from "../core/state.js";
import { GACHA_POOLS, availablePool, poolWeight, poolChance } from "../data/gachaPools.js";
import { TOWER_TYPES } from "../data/towerTypes.js";
import { getBestTowerInPool, rollGacha, exchangeTower, recruitTower } from "../systems/gachaSystem.js";
import { animateTowerPreview } from "./towerPreview.js";
import { getRarityTier, rarityStars } from "./rarityUtils.js";
import { showToast } from "./toast.js";
import { playSFX } from "../systems/soundSystem.js";
import { getMapTheme } from "../render/mapThemes.js";

const POOL_META = {
  money_basic: { title: "ตู้เริ่มต้น", subtitle: "ป้อมพื้นฐาน · เหมาะสำหรับเริ่มทีม" },
  money_mid: { title: "ตู้กำลังเสริม", subtitle: "ป้อมกลางเกม · มีสายเฉพาะทาง" },
  money_high: { title: "ตู้กองกำลังหนัก", subtitle: "ป้อมระดับสูง · สำหรับทีมที่พร้อม" },
  diamond: { title: "ตู้เพชร", subtitle: "ป้อมพิเศษ · ใช้เพชร" },
  frontier: { title: "ตู้หน่วยรบใหม่", subtitle: "รวมป้อมรุ่นใหม่ไว้ในตู้เดียว" },
};

let activePoolKey = "money_basic";
let rolling = false;


function canAfford(pool, amount) {
  const cost = pool.cost * amount;
  return pool.currency === "diamond" ? state.confirmedDiamonds >= cost : state.confirmedMoney >= cost;
}
function statLine(t) {
  const isHealer = typeof t.healPercent === "number";
  const attack = isHealer ? `${icon("heal")} ฮีล ${(t.healPercent * 100).toFixed(1)}% · ${t.healCount} ป้อม` : `${icon("damage")} ${t.damage} ดาเมจ`;
  return `${attack} · ${icon("timer")} ${t.cooldown} วิ · ${icon("range")} ระยะ ${t.range}`;
}

function buildPoolTabs() {
  return Object.entries(POOL_META).map(([key, meta]) => {
    const active = key === activePoolKey;
    const pool = GACHA_POOLS[key];
    return `<button class="depot-tab" data-select-pool="${key}" aria-pressed="${active}">
      <b>${meta.title.replace("ตู้", "")}</b>
      <small>${currencyAmount(pool.currency, pool.cost)}</small>
    </button>`;
  }).join("");
}

function renderActivePool() {
  const pool = availablePool(activePoolKey, playerData.bestWave);
  const meta = POOL_META[activePoolKey];
  const unlocks = pool.unlockAfter
    ? Object.entries(pool.unlockAfter).filter(([type]) => !pool.towers.includes(type))
        .map(([type, wave]) => `${towerName(type)} · ผ่านเวฟ ${wave}`).join(" / ")
    : "";
  if (!pool.towers.length) return `<section class="depot-pool"><h2>${meta.title}</h2>
    <p>เปิดตู้ได้เมื่อผ่านเวฟ 20</p><p>${unlocks}</p></section>`;
  const type = getBestTowerInPool(pool);
  const tower = TOWER_TYPES[type];
  const tier = getRarityTier(tower.rarity);
  const chance = poolChance(pool, type).toFixed(2);
  const funds = pool.currency === "diamond" ? state.confirmedDiamonds : state.confirmedMoney;
  const firstDiamond = activePoolKey === "diamond" && !playerData.firstDiamondUsed;
  const points = playerData.supplyPoints?.[activePoolKey] || 0;
  return `<section class="depot-pool">
    <h2>${meta.title}</h2><p>${meta.subtitle}</p>
    <div class="depot-feature">
      <div class="depot-preview"><canvas data-type="${type}" width="72" height="72"></canvas></div>
      <div><small>ป้อมเด่นในตู้นี้</small><h3>${towerName(type)}</h3>
        <strong style="color:${tier.color}">${icon("star")} ${tier.label}</strong>
        <p>${icon("target")} ${targetCoverage(tower.target)} · ${roleInfo(type)[1]}</p><p>${statLine(tower)}</p><span>โอกาสสุ่มได้ ${chance}%</span></div>
    </div>
    <div class="depot-odds"><span>ป้อมในตู้ ${pool.towers.length} ชนิด</span>
      <button class="gacha-info-btn" data-info="${activePoolKey}">ดูอัตราสุ่ม <i class="ico i-arrow"></i></button></div>
    ${unlocks ? `<p>${unlocks}</p>` : ""}
    ${firstDiamond ? `<label class="first-diamond-choice"><input type="checkbox" id="swapFirstHealer">
      ถ้าผลแรกเป็นผู้เยียวยา รับปืนใหญ่เพชรแทน (เฉพาะตัวแรก)</label>` : ""}
    <div class="depot-rolls">${[1,10].map(amount => `<button class="${amount === 1 ? "primary-action" : "ghost-action"}" data-pool="${activePoolKey}" data-amount="${amount}" ${canAfford(pool, amount) ? "" : "disabled"}>
      <b>สุ่ม ${amount} ครั้ง</b>${currencyAmount(pool.currency, pool.cost * amount)}</button>`).join("")}</div>
    ${!canAfford(pool,1) ? `<p class="depot-shortfall">ต้องการอีก ${currencyAmount(pool.currency, pool.cost - funds, true)} เพื่อสุ่ม 1 ครั้ง</p>` : ""}
    ${pool.recruits ? `<details class="depot-recruits"><summary>เลือกซื้อป้อมด้วยเหรียญ</summary>
      ${pool.recruits.map(type => `<button type="button" class="ghost-action" data-recruit="${type}" ${funds < TOWER_TYPES[type].cost ? "disabled" : ""}>
        ${towerName(type)} · ${roleInfo(type)[1]} · ${currencyAmount("money", TOWER_TYPES[type].cost)}</button>`).join("")}</details>` : ""}
      ${pool.exchangeCost ? `<div class="depot-exchange">
      <span>แต้มตู้นี้ ${points} · เปิด 1 ครั้งได้ 1 แต้ม · แลกป้อมที่เลือกได้ทุก ${pool.exchangeCost} แต้ม</span>
      ${points >= pool.exchangeCost ? `${fieldSelect("ป้อมที่จะแลก", "exchangeTarget", pool.towers.map(type => ({ value: type, text: towerName(type) })))}
        <button class="ghost-action" data-exchange="${activePoolKey}">แลก ${pool.exchangeCost} แต้ม</button>` : ""}
    </div>` : ""}
  </section>`;
}

function renderGachaContent() {
  const container = document.getElementById("gachaContainer");
  container.innerHTML = `
    <header class="depot-head"><img src="${getMapTheme().operations["supply-crate"]}" alt="" width="50" height="44">
      <h2>คลังเสบียง</h2>
      <button class="menu-close" id="closeGachaBtn" aria-label="ปิดคลังเสบียง">${icon("close")}</button></header>
    <div class="depot-wallet"><span>ทรัพยากรที่มี</span><strong class="credit" aria-label="เหรียญ"><i class="ico i-coin"></i><b id="gachaMoney">${state.confirmedMoney}</b></strong><strong class="crystals" aria-label="เพชร"><i class="ico i-gem"></i><b id="gachaDiamond">${state.confirmedDiamonds}</b></strong></div>
    <nav class="depot-tabs" aria-label="เลือกตู้เสบียง">${buildPoolTabs()}</nav>
    ${renderActivePool()}
  `;
  container.querySelectorAll("canvas[data-type]").forEach(c => animateTowerPreview(c, c.dataset.type));
  document.getElementById("closeGachaBtn").addEventListener("click", closeGachaPage);
}

export function initGachaUI() {
  const container = document.getElementById("gachaContainer");
  container.addEventListener("click", async e => {
    const tab = e.target.closest("[data-select-pool]");
    if (tab && !rolling) {
      activePoolKey = tab.dataset.selectPool;
      renderGachaContent();
      container.querySelector('[aria-pressed="true"]').focus();
      return;
    }

    const infoBtn = e.target.closest("[data-info]") || e.target.closest(".gacha-inline-info");
    if (infoBtn && !rolling) { openGachaInfo(infoBtn.dataset.info); return; }

    const recruit = e.target.closest("[data-recruit]");
    if (recruit && !rolling) {
      rolling = true;
      recruit.disabled = true;
      try {
        await recruitTower(activePoolKey, recruit.dataset.recruit);
        showToast(`รับ ${towerName(recruit.dataset.recruit)} เข้าคลังแล้ว`);
      } catch (error) {
        showToast(error.message);
      } finally {
        rolling = false;
        renderGachaContent();
        container.querySelector(".depot-recruits").open = true;
      }
      return;
    }

    const exchange = e.target.closest("[data-exchange]");
    if (exchange && !rolling) {
      rolling = true;
      exchange.disabled = true;
      const type = container.querySelector("#exchangeTarget input:checked").value;
      try {
        await exchangeTower(exchange.dataset.exchange, type);
        showToast(`แลก ${towerName(type)} เข้าคลังแล้ว`);
      } catch (error) {
        showToast(error.message);
      } finally {
        rolling = false;
        renderGachaContent();
      }
      return;
    }

    const rollBtn = e.target.closest("[data-pool]");
    if (!rollBtn || rolling || rollBtn.disabled) return;
    rolling = true;
    container.querySelectorAll("button").forEach(b => b.disabled = true);
    rollBtn.innerHTML = `<span class="gacha-roll-loading">กำลังเปิดตู้<span>•••</span></span>`;
    const result = await rollGacha(rollBtn.dataset.pool, Number(rollBtn.dataset.amount), {
      swapFirstHealer: Boolean(container.querySelector("#swapFirstHealer")?.checked),
    });
    rolling = false;
    if (!result.ok) { playSFX("fail"); showToast(result.message, "#ff3b45"); renderGachaContent(); return; }
    playSFX("gacha");
    renderGachaContent();
    showGachaResultModal(result.results.map(r => r.toLowerCase()));
  });
}

function showGachaResultModal(results) {
  const counts = {};
  results.forEach(t => counts[t] = (counts[t] || 0) + 1);
  let bestTier = { stars: 0, key: "common" };
  results.forEach(t => { const tier=getRarityTier(TOWER_TYPES[t]?.rarity||1); if(tier.stars>bestTier.stars) bestTier=tier; });
  const cardsHtml = Object.entries(counts).map(([type,count]) => {
    const t=TOWER_TYPES[type]; if(!t) return ""; const tier=getRarityTier(t.rarity);
    return `<div class="gacha-result-card tier-${tier.key}" style="--tier-color:${tier.color};--tier-glow:${tier.glow}">
      ${count>1?`<div class="gacha-result-count">×${count}</div>`:""}<canvas class="gacha-result-preview" data-type="${type}" width="86" height="86"></canvas>
      <div class="gacha-result-name">${towerName(type)}</div><div class="gacha-result-stars" style="color:${tier.color}">${rarityStars(tier.stars)} ${tier.label}</div></div>`;
  }).join("");
  const overlay=document.createElement("div"); overlay.className="gacha-result-popup";
  overlay.innerHTML=`<div class="gacha-result-box tier-${bestTier.key}">
    <div class="gacha-result-top"><h2>${results.length===10?"ผลการสุ่ม 10 ครั้ง":"ผลการสุ่ม"}</h2></div>
    <div class="gacha-result-grid">${cardsHtml}</div>
    <button class="gacha-close-btn" id="gachaResultCloseBtn">เรียบร้อย</button>
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelectorAll(".gacha-result-preview").forEach(c=>animateTowerPreview(c,c.dataset.type));
  overlay.querySelector("#gachaResultCloseBtn").onclick=()=>overlay.remove();
  overlay.onclick=e=>{if(e.target===overlay)overlay.remove();};
}

export function openGachaInfo(poolKey) {
  const pool=availablePool(poolKey, playerData.bestWave); if(!pool?.towers.length) return;
  const sorted=[...pool.towers].sort((a,b)=>poolWeight(pool,b)-poolWeight(pool,a));
  const meta=POOL_META[poolKey];
  const overlay=document.createElement("div"); overlay.className="gacha-info-popup";
  overlay.innerHTML=`<div class="gacha-info-box">
    ${dialogHeader(`อัตราสุ่ม · ${meta.title}`, "gachaInfoCloseBtn")}
    <p>อัตราพื้นฐานต่อครั้ง${poolKey === "diamond" && !playerData.firstDiamondUsed ? ` · หากเลือกสลับผู้เยียวยา ผลแรกจะเป็นปืนใหญ่เพชร ${(poolChance(pool, "healer") + poolChance(pool, "diamond_cannon")).toFixed(2)}% และผู้เยียวยา 0%` : ""}</p>
    <div class="gacha-info-grid">${sorted.map(type=>{const t=TOWER_TYPES[type],tier=getRarityTier(t.rarity),chance=poolChance(pool,type).toFixed(2);return `<div class="gacha-info-card tier-${tier.key}" style="--tier-color:${tier.color}"><canvas class="gacha-preview" data-type="${type}" width="72" height="72"></canvas><div class="gacha-info-left"><b>${towerName(type)}</b><div class="gacha-info-tier" style="color:${tier.color}">${rarityStars(tier.stars)} ${tier.label}</div><div class="gacha-info-chance">โอกาส ${chance}%</div><div class="gacha-info-stats">${icon("target")} ${targetCoverage(t.target)} · ${roleInfo(type)[1]}<br>${statLine(t)} · ${icon("heart")} HP ${t.hp}</div></div></div>`;}).join("")}</div>
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelectorAll(".gacha-preview").forEach(c=>animateTowerPreview(c,c.dataset.type));
  const close=()=>overlay.remove(); overlay.querySelector("#gachaInfoCloseBtn").onclick=close; overlay.onclick=e=>{if(e.target===overlay)close();};
}

export function openGachaPage() { renderGachaContent(); document.getElementById("gachaPage").style.display="flex"; }
export function closeGachaPage() { document.getElementById("gachaPage").style.display="none"; }
export function updateGachaMoney() { const m=document.getElementById("gachaMoney"),d=document.getElementById("gachaDiamond"); if(m)m.textContent=state.confirmedMoney; if(d)d.textContent=state.confirmedDiamonds; }
