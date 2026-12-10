import { MODULES, MODULE_COST, hasSpareModule, moduleFits } from "../data/modules.js";
import { state } from "../core/state.js";
import { api } from "../systems/api.js";
import { playerData } from "../systems/playerData.js";
import { applyFullGameData, saveGame } from "../systems/saveSystem.js";
import { dialogHeader, fieldSelect } from "./dialogs.js";
import { icon } from "./gameIcons.js";
import { showToast } from "./toast.js";

const slotNames = { attack: "โจมตี", utility: "ป้องกัน / ใช้งาน" };

export function towerModuleControls(tower) {
  const stock = playerData.modules?.stock || {};
  const ready = state.planning || state.wavePrepping;
  const count = Object.keys(tower.modules).length;
  return `<details class="tower-modules"><summary>โมดูลประจำป้อม · ${count}/2</summary>
    ${Object.entries(slotNames).map(([slot, label]) => fieldSelect(label, "module-slot-" + slot, [
      { value: "", text: "ช่องว่าง" },
      ...Object.entries(MODULES).filter(([id]) => moduleFits(tower.type, slot, id) && (stock[id] > 0 || tower.modules[slot] === id))
        .map(([id, mod]) => ({ value: id, text: mod.name + " · " + mod.effect })),
    ], { value: tower.modules[slot] || "", disabled: !ready })).join("")}
    ${ready ? "" : "<small>เปลี่ยนโมดูลได้ระหว่างเตรียมเวฟ</small>"}
    <button type="button" class="ghost-action" data-module-workshop>เปิดคลังโมดูล</button></details>`;
}

export function bindTowerModules(panel, tower, refresh) {
  function reopen() {
    refresh();
    const controls = panel.querySelector(".tower-modules");
    if (controls) controls.open = true;
  }
  for (const slot of Object.keys(slotNames)) {
    const picker = panel.querySelector("#module-slot-" + slot);
    if (!picker || picker.hasAttribute("aria-disabled")) continue;
    picker.onchange = async event => {
      if (!event.target.matches("input[type=radio]") || picker.inert) return;
      picker.inert = true;
      try {
        const result = await api.equipModule(tower.slot.index, slot, event.target.value || null);
        applyFullGameData(result.state);
        saveGame();
      } catch (error) {
        showToast(error.message);
      }
      reopen();
    };
  }
  const button = panel.querySelector("[data-module-workshop]");
  if (button) button.onclick = () => openModuleWorkshop(reopen);
}

function moduleArt(id) {
  const src = new URL(`../../assets/art/modules/${id}.webp`, import.meta.url);
  return `<img class="module-art" src="${src}" width="128" height="128" alt="">`;
}

function bossReward(offers) {
  const offer = offers[0];
  if (!offer) return "";
  const wave = Number(offer.wave);
  return `<section class="module-offer" aria-labelledby="moduleOfferTitle">
    <h3 id="moduleOfferTitle">${icon("boss")} รางวัลบอสเวฟ ${wave} <small>เลือก 1 ชิ้น</small></h3>
    <div class="module-choices">${offer.choices.map(id => `
      <button type="button" class="module-choice" data-claim="${id}" data-wave="${wave}">
        ${moduleArt(id)}<span><strong>${MODULES[id].name}</strong><small>${MODULES[id].effect}</small></span>
      </button>`).join("")}</div>
    ${offers.length > 1 ? `<p>ยังมีรางวัลรอเลือกอีก ${offers.length - 1} เวฟ</p>` : ""}
  </section>`;
}

function moduleCard(id, mod, stock, parts) {
  const canSalvage = hasSpareModule(stock, state.towers, id);
  return `<article class="module-card" data-module-id="${id}" aria-labelledby="mod-${id}">
    ${moduleArt(id)}
    <div class="module-info">
      <h4 id="mod-${id}" tabindex="-1">${mod.name}</h4>
      <p>${mod.effect}</p>
      <span>ในคลัง <b>${Number(stock[id] || 0).toLocaleString("th-TH")}</b></span>
    </div>
    <div class="module-actions">
      <button type="button" data-craft="${id}" aria-label="สร้าง${mod.name} ใช้ ${MODULE_COST.craft} ชิ้นส่วน"
        ${parts < MODULE_COST.craft ? "disabled" : ""}>สร้าง · ${MODULE_COST.craft} ชิ้นส่วน</button>
      ${canSalvage ? `<button type="button" data-salvage="${id}" aria-label="ย่อย${mod.name}ที่ซ้ำ รับ ${MODULE_COST.salvage} ชิ้นส่วน">ย่อยของซ้ำ +${MODULE_COST.salvage} ชิ้นส่วน</button>` : ""}
    </div>
  </article>`;
}

export function openModuleWorkshop(onClose) {
  if (state.challengeSession || document.getElementById("moduleWorkshop")) return;
  const overlay = document.createElement("div");
  overlay.id = "moduleWorkshop";
  overlay.className = "overlay";
  overlay.style.display = "grid";
  overlay.innerHTML = `<div class="panel menu-panel module-workshop">
    ${dialogHeader("คลังโมดูล", "closeModuleWorkshop")}<div class="module-stock"></div></div>`;
  const list = overlay.querySelector(".module-stock");
  function render() {
    const { parts, offers, stock } = playerData.modules;
    list.innerHTML = `
      <div class="module-summary">
        <div class="module-balance">${moduleArt("parts")}
          <div><span>ชิ้นส่วนที่มี</span> <strong>${Number(parts).toLocaleString("th-TH")}</strong></div>
        </div>
        <p><strong>ติดตั้งโมดูลที่หน้าป้อมระหว่างเตรียมเวฟ</strong><br>
          ผ่านบอสครั้งแรกเลือกโมดูลได้ 1 ชิ้น พร้อม ${MODULE_COST.firstBoss} ชิ้นส่วน · ฝึกบอสเดิมได้ ${MODULE_COST.repeatBoss} ชิ้นส่วน</p>
      </div>
      ${bossReward(offers)}
      ${Object.entries(slotNames).map(([slot, label]) => `
        <section class="module-group" aria-labelledby="module-heading-${slot}">
          <h3 id="module-heading-${slot}">${icon(slot === "attack" ? "target" : "shield")} ${label}</h3>
          <div class="module-grid">${Object.entries(MODULES)
            .filter(([, mod]) => mod.slot === slot)
            .map(([id, mod]) => moduleCard(id, mod, stock, parts)).join("")}</div>
        </section>`).join("")}`;
  }
  render();
  document.body.append(overlay);
  const close = () => { overlay.remove(); onClose?.(); };
  overlay.querySelector("#closeModuleWorkshop").onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };
  list.onclick = async event => {
    const button = event.target.closest("button");
    if (!button || button.disabled || list.inert) return;
    const hadFocus = document.activeElement === button;
    list.inert = true;
    const { claim, wave, craft, salvage } = button.dataset;
    try {
      let result;
      if (claim) result = await api.claimBossModule(Number(wave), claim);
      else if (craft) result = await api.craftModule(craft);
      else result = await api.salvageModule(salvage);
      applyFullGameData(result.state);
      saveGame();
      showToast(claim || craft ? `รับ${MODULES[claim || craft].name}เข้าคลังแล้ว` : `ได้รับ ${MODULE_COST.salvage} ชิ้นส่วน`);
    } catch (error) {
      showToast(error.message);
    }
    render();
    list.inert = false;
    if (hadFocus && overlay.isConnected) {
      const card = list.querySelector(`[data-module-id="${claim || craft || salvage}"]`);
      const next = claim ? list.querySelector("[data-claim]")
        : card.querySelector(craft ? "[data-craft]:enabled" : "[data-salvage]");
      (next || card.querySelector("h4")).focus();
    }
  };
}
