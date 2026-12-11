import { state } from "../core/state.js";
import { api } from "../systems/api.js";
import { applyFullGameData, saveGame } from "../systems/saveSystem.js";
import { TEAM_PRICES, captureConditions } from "../systems/savedTeams.js";
import { MODULES, moduleFits } from "../data/modules.js";
import { TOWER_TYPES } from "../data/towerTypes.js";
import { upgradePrice } from "../data/towerUpgrades.js";
import { openMenuDialog, confirmGameAction, fieldSelect } from "./dialogs.js";
import { animateTowerPreview } from "./towerPreview.js";
import { currencyAmount, icon } from "./gameIcons.js";
import { moduleArt } from "./moduleArt.js";
import { towerName } from "./towerLabels.js";
import { showToast } from "./toast.js";

const modes = { hpPercentLow: "HP เหลือน้อย", nearest: "ใกล้ที่สุด", maxHpLow: "HP สูงสุดน้อย", maxHpHigh: "HP สูงสุดมาก", bossFirst: "บอสก่อน" };
const priorities = { air: "อากาศ", ground: "พื้นดิน" };
const choices = values => Object.entries(values).map(([value, text]) => ({ value, text }));

export async function openSavedTeams() {
  if (state.challengeSession) return;
  const dialog = openMenuDialog("savedTeams", "จัดทีมป้อม", "teams-panel");
  if (!dialog) return;
  const { body } = dialog;
  let data;
  try { data = await api.getState(); }
  catch (error) { dialog.close(); showToast(error.message); return; }
  if (!body.isConnected) return;
  applyFullGameData(data);
  let viewing = data.savedTeams.active, slot = null, moving = false;
  const members = team => team.id === data.savedTeams.active ? data.placedTowers : team.towers;
  body.innerHTML = `<div class="team-tabs" role="group" aria-label="เลือกดูทีม"></div>
    <div class="team-summary"></div>
    <section class="team-roster">
      <div class="team-heading"><h3></h3><button data-action="name" class="ghost-action">ตั้งชื่อ</button></div>
      <div class="formation-grid" aria-label="ตำแหน่งป้อมสองแถว"></div>
    </section><div class="team-command"></div><section class="team-detail"></section>`;
  const tabs = body.querySelector(".team-tabs"), grid = body.querySelector(".formation-grid");
  const detail = body.querySelector(".team-detail"), command = body.querySelector(".team-command");
  for (const team of data.savedTeams.teams) {
    const tab = document.createElement("button");
    tab.dataset.team = team.id;
    tabs.append(tab);
  }
  for (let i = 0; i < 10; i++) {
    const tile = document.createElement("button");
    tile.className = "formation-slot";
    tile.dataset.slot = i;
    grid.append(tile);
  }
  function render() {
    const book = data.savedTeams, team = book.teams[viewing-1], active = book.active === viewing;
    const board = members(team);
    const ready = !data.waveActive && !state.waveStarting && !state.waveCompleting && !state.settlementError;
    const free = Object.values(data.towerInventory).reduce((sum, n) => sum + n, 0);
    const total = free + book.teams.reduce((sum, entry) => sum + members(entry).length, 0);
    body.querySelector(".team-summary").textContent = `ป้อมทั้งหมด ${total} · พร้อมจัดทีม ${free} · ใช้งานทีม ${book.active}`;
    for (const tab of tabs.children) {
      const entry = book.teams[Number(tab.dataset.team)-1];
      const label = entry.unlocked ? `${members(entry).length}/10` : currencyAmount("diamond", TEAM_PRICES[entry.id-1]);
      tab.innerHTML = `<b>ทีม ${entry.id}</b><small>${label}</small>`;
      tab.setAttribute("aria-pressed", String(entry.id === viewing));
      tab.toggleAttribute("data-active", entry.id === book.active);
      tab.title = entry.name;
    }
    body.querySelector(".team-roster").hidden = !team.unlocked;
    body.querySelector(".team-heading h3").textContent = team.name;
    body.querySelector("[data-action=name]").disabled = !ready;
    for (const tile of grid.children) {
      const index = Number(tile.dataset.slot), tower = board.find(t => t.slotIndex === index);
      tile.setAttribute("aria-pressed", String(index === slot));
      tile.setAttribute("aria-label", `ช่อง ${index+1} · ${tower ? towerName(tower.type) : "ว่าง"}`);
      const signature = JSON.stringify([tower?.type, tower?.level, tower?.modules]);
      if (tile.dataset.signature === signature) continue;
      tile.dataset.signature = signature;
      tile.innerHTML = `<small>${String(index+1).padStart(2,"0")}</small>${tower
        ? `<canvas width="72" height="72"></canvas><b>Lv.${tower.level}</b><span>${Object.values(tower.modules || {}).filter(id => Object.hasOwn(MODULES,id)).map(moduleArt).join("")}</span>`
        : icon("plus")}`;
      if (tower) animateTowerPreview(tile.querySelector("canvas"), tower.type);
    }
    command.innerHTML = team.unlocked ? (active ? `<strong>${icon("check")} ทีมที่ใช้งาน</strong>`
      : `<button class="primary-action" data-action="activate" ${ready ? "" : "disabled"}>ใช้งานทีมนี้</button>`)
      : `<button class="primary-action" data-action="unlock" ${ready && book.teams[viewing-2].unlocked && data.diamonds >= TEAM_PRICES[viewing-1] ? "" : "disabled"}>
        ปลดล็อกทีม ${viewing} ${currencyAmount("diamond", TEAM_PRICES[viewing-1])}</button>
        <small>มี ${data.diamonds} เพชร${book.teams[viewing-2].unlocked ? "" : " · ปลดล็อกทีมก่อนหน้าก่อน"}</small>`;
    detail.replaceChildren();
    if (slot === null || !team.unlocked) return;
    if (moving) { detail.textContent = "เลือกช่องปลายทาง"; return; }
    const tower = board.find(t => t.slotIndex === slot);
    if (!tower) {
      const stock = Object.entries(data.towerInventory).filter(([type,n]) => Object.hasOwn(TOWER_TYPES,type) && n > 0);
      detail.innerHTML = `<h4>เลือกป้อม · ช่อง ${slot+1}</h4><div class="team-options">${stock.map(([type,n]) =>
        `<button data-place="${type}" ${ready ? "" : "disabled"}>${towerName(type)} ×${n}</button>`).join("") || "คลังป้อมว่าง"}</div>`;
      return;
    }
    const cost = upgradePrice(tower.type, tower.level);
    const equipped = tower.modules || {};
    detail.innerHTML = `<h4>${towerName(tower.type)} · Lv.${tower.level}</h4>
      <p>ลงทุน ${currencyAmount("money", (tower.totalInvest || 0) - (tower.creditInvest || 0))} · เครดิต ${tower.creditInvest || 0}</p>
      <div class="team-options"><button data-action="upgrade" ${ready && cost && data.money+data.playerData.upgradeCredit >= cost ? "" : "disabled"}>อัปเกรด ${currencyAmount("money", cost)}</button>
      <button data-action="move" ${ready ? "" : "disabled"}>ย้ายตำแหน่ง</button><button data-action="remove" ${ready ? "" : "disabled"}>ถอดป้อม</button></div>
      ${["attack","utility"].map(key => fieldSelect(key === "attack" ? "โมดูลโจมตี" : "โมดูลเสริม", key, [{ value: "", text: "ว่าง" },
        ...Object.entries(MODULES).filter(([id]) => moduleFits(tower.type,key,id) && (equipped[key] === id || data.playerData.modules.stock[id] > 0))
          .map(([id,m]) => ({ value: id, text: m.name }))], {value: equipped[key] || "", disabled: !ready})).join("")}
      ${fieldSelect("โหมดเล็ง", "targetMode", choices(modes), { value: tower.targetMode || "hpPercentLow", disabled: !ready })}
      ${fieldSelect("ลำดับเป้าหมาย", "targetPriority", choices(priorities), { value: tower.targetPriority || "air", disabled: !ready })}`;
  }
  function context() {
    const tower = members(data.savedTeams.teams[viewing - 1]).find(t => t.slotIndex === slot);
    return { team: viewing, expected: tower?.id ?? null, memberVersion: JSON.stringify(tower) };
  }
  async function commit(operation) {
    if (body.inert) return;
    body.inert = true;
    try {
      data = (await operation()).state;
      applyFullGameData(data);
      saveGame();
    } catch (error) {
      showToast(error.message);
      data = await api.getState();
      applyFullGameData(data);
    } finally { body.inert = false; moving = false; render(); }
  }
  body.onchange = event => {
    const input = event.target;
    if (input.type !== "radio") return;
    const {name, value} = input;
    if (name === "attack" || name === "utility") return commit(() => api.equipModule(slot,name,value || null,context()));
    return commit(() => api.setTowerTarget(slot,name,value,context()));
  };
  body.onclick = async event => {
    const btn = event.target.closest("button");
    if (!btn || btn.disabled || body.inert) return;
    if (btn.dataset.team) { viewing = Number(btn.dataset.team); slot = null; moving = false; render(); return; }
    if (btn.dataset.slot !== undefined) {
      const dest = Number(btn.dataset.slot);
      if (moving && slot !== dest) return commit(() => api.moveTower(slot,dest,context()));
      slot = dest; moving = false; render(); return;
    }
    if (btn.dataset.place) return commit(() => api.placeTower(btn.dataset.place,slot,context()));
    const team = data.savedTeams.teams[viewing-1];
    switch (btn.dataset.action) {
      case "activate": return commit(() => api.activateTeam(viewing,data.savedTeams.generation,captureConditions(state.towers)));
      case "unlock": return commit(() => api.unlockTeam(viewing));
      case "upgrade": return commit(() => api.upgradeTower(slot,context()));
      case "move": moving = true; render(); break;
      case "name":
        detail.innerHTML = '<form class="team-options"><input aria-label="ชื่อทีม" maxlength="24" required><button class="primary-action">บันทึกชื่อ</button></form>';
        detail.querySelector("input").value = team.name;
        detail.querySelector("input").focus();
        detail.querySelector("form").onsubmit = e => { e.preventDefault(); return commit(() => api.renameTeam(viewing,detail.querySelector("input").value)); };
        break;
      case "remove": {
        const tower = members(team).find(t => t.slotIndex === slot);
        const modules = Object.values(tower.modules || {}).map(id => MODULES[id].name);
        const credit = tower.creditInvest || 0;
        if ((tower.level > 1 || modules.length) && !await confirmGameAction({title: "ถอดป้อมออกจากทีม?",
          description: `คืน ${towerName(tower.type)} 1 ตัว เมื่อวางใหม่จะเป็นเลเวล 1 · คืน ${(tower.totalInvest || 0)-credit} เหรียญ และ ${credit} เครดิต ${modules.join(" · ")}`,
          confirmLabel: "ถอดป้อม"})) return;
        return commit(() => api.sellTower(slot,context()));
      }
    }
  };
  render();
}
