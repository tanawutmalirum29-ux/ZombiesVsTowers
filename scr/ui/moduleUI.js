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
    const offer = offers[0];
    list.innerHTML = `
      ${offer ? `<section class="module-offer"><h3>รางวัลบอสเวฟ ${offer.wave} · เลือก 1 ชิ้น</h3>
        ${offer.choices.map(id => `<button class="ghost-action" data-claim="${id}" data-wave="${offer.wave}">
          ${MODULES[id].name} · ${MODULES[id].effect}</button>`).join("")}
        ${offers.length > 1 ? `<p>ยังมีรางวัลรอเลือกอีก ${offers.length - 1} เวฟ</p>` : ""}</section>` : ""}
      <h3>${icon("gear")} ชิ้นส่วนที่มี ${parts}</h3>
      <p>ติดตั้งที่หน้าป้อมช่วงพัก · ผ่านบอสครั้งแรกเลือกโมดูลได้ 1 ชิ้นพร้อม ${MODULE_COST.firstBoss} ชิ้นส่วน ฝึกบอสเดิมได้ ${MODULE_COST.repeatBoss} ชิ้นส่วน</p>
      ${Object.entries(MODULES).map(([id, mod]) => `<article class="module-row">
        <div><strong>${mod.name}</strong> · ${slotNames[mod.slot]}<p>${mod.effect} · ในคลัง ${stock[id] || 0}</p></div>
        <div><button class="ghost-action" data-craft="${id}" ${parts < MODULE_COST.craft ? "disabled" : ""}>สร้าง · ${MODULE_COST.craft} ชิ้นส่วน</button>
        ${hasSpareModule(stock, state.towers, id) ? `<button class="ghost-action" data-salvage="${id}">ย่อยของซ้ำ +${MODULE_COST.salvage} ชิ้นส่วน</button>` : ""}</div>
      </article>`).join("")}`;
  }
  render();
  document.body.append(overlay);
  const close = () => { overlay.remove(); onClose?.(); };
  overlay.querySelector("#closeModuleWorkshop").onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };
  list.onclick = async event => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    button.disabled = true;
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
  };
}
