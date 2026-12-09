import { getChallengeDefinition } from "../data/challenges.js";
import { api } from "../systems/api.js";
import { dialogHeader } from "./dialogs.js";
import { icon, rewardAmounts } from "./gameIcons.js";
import { towerName } from "./towerLabels.js";

function recordLine(best) {
  return `${Number(best.score).toLocaleString("th-TH")} คะแนน · ${Number(best.elapsedSeconds).toFixed(1)} วิ`;
}

function missionCard(mission) {
  const kit = Object.entries(mission.inventory).map(([type, count]) => `${towerName(type)} ×${count}`).join(" · ");
  return `<article class="challenge-card" data-mission="${mission.id}">
    <div class="mission-art" aria-hidden="true"><i class="mission-emblem"></i></div>
    <div class="mission-body">
      <div class="mission-heading"><h3 lang="en">${mission.name}</h3><span>ระดับ <b>${mission.level}</b></span></div>
      <p class="mission-rule">${mission.description}</p>
      <div class="mission-kit">${icon("store")}<span>${kit}</span></div>
      <div class="mission-track">
        ${mission.nextLevelAt ? `<label for="track-${mission.id}">เวฟสะสมสู่ระดับ ${mission.level + 1}<b>${mission.wavesCleared} / ${mission.nextLevelAt}</b></label>
          <progress id="track-${mission.id}" max="${mission.nextLevelAt}" value="${mission.wavesCleared}"></progress>`
          : `ระดับสูงสุด · ผ่านสะสม ${mission.wavesCleared} เวฟ`}
      </div>
      <details class="mission-notes"><summary>แผนสนาม · ${mission.waves} เวฟ</summary>
        <p>เหรียญจากศัตรู ×${mission.rewardMultiplier} ใช้เฉพาะในรอบนี้ · คะแนนตั้งต้น ${mission.scoreBase.toLocaleString("th-TH")} ลดลง 20 คะแนนต่อวินาทีที่เล่น</p>
      </details>
      <div class="mission-loot"><span>รางวัลจบรอบ</span>${rewardAmounts(mission.rewardMoney, mission.rewardDiamonds)}</div>
      <button type="button" class="mission-launch" data-play="${mission.id}" aria-label="เล่น ${mission.name} ระดับ ${mission.level}">${icon("play")} เข้าสนาม</button>
    </div>
  </article>`;
}

function resultBanner(result) {
  if (!result) return "";
  const mission = getChallengeDefinition(result.id, result.level);
  const detail = result.success ? `${recordLine(result)} · รับ ${rewardAmounts(result.rewardMoney, result.rewardDiamonds)}` : result.reason;
  return `<section class="mission-result" role="status">${icon(result.success ? "trophy" : "shield")}
    <div><strong>${result.success ? "ผ่านภารกิจ" : "จบรอบ"} · ${mission.name} · ระดับ ${mission.level}</strong>
    <p>${result.wavesCompleted}/${mission.waves} เวฟ · ${detail}</p></div></section>`;
}

export async function openChallengePage(enterBattle, result = null) {
  if (document.getElementById("challengePage")) return;
  const overlay = document.createElement("div");
  overlay.id = "challengePage";
  overlay.className = "overlay";
  overlay.style.display = "grid";
  overlay.innerHTML = `<div class="panel challenge-panel menu-panel">
    ${dialogHeader("โหมดท้าทาย", "closeChallengeBtn")}
    ${resultBanner(result)}
    <p id="challengeStatus" role="status">ทุกรอบเริ่มที่เวฟ 1 บนสนามว่าง เวฟที่ผ่านจะสะสมเพื่อเพิ่มระดับเฉพาะภารกิจนั้นในรอบถัดไป</p>
    <div id="challengeList"></div>
    <section class="mission-records"><h3>${icon("trophy")} สถิติระดับสูงสุดที่ผ่าน</h3><div id="challengeLeaderboard"></div></section>
  </div>`;
  document.body.append(overlay);
  let starting = false;
  const close = () => { if (!starting) overlay.remove(); };
  overlay.querySelector("#closeChallengeBtn").onclick = close;
  overlay.onclick = event => { if (event.target === overlay) close(); };
  const list = overlay.querySelector("#challengeList");
  const board = overlay.querySelector("#challengeLeaderboard");
  const status = overlay.querySelector("#challengeStatus");
  async function render() {
    try {
      const { challenges } = await api.getChallenges();
      if (!overlay.isConnected) return;
      list.innerHTML = challenges.map(missionCard).join("");
      const records = challenges.filter(mission => mission.best || mission.legacyBest);
      board.innerHTML = records.length ? records.map(mission => `<div class="mission-record">
        <b>${mission.name}</b><span>${mission.best ? `ระดับ ${mission.best.challengeLevel} · ${recordLine(mission.best)}` : ""}</span>
        ${mission.legacyBest ? `<small>ก่อนแยกระดับ · ${recordLine(mission.legacyBest)}</small>` : ""}
      </div>`).join("") : "<p>ผ่านภารกิจครบทุกเวฟเพื่อบันทึกคะแนนแรก</p>";
    } catch (error) {
      status.textContent = error.message;
    }
  }
  list.onclick = async event => {
    const button = event.target.closest("[data-play]");
    if (!button || starting) return;
    starting = true;
    const controls = overlay.querySelectorAll("button");
    controls.forEach(control => { control.disabled = true; });
    try {
      if (await enterBattle(button.dataset.play)) {
        overlay.remove();
        queueMicrotask(() => document.getElementById("quickBuildBtn").focus({ preventScroll: true }));
      } else {
        status.textContent = "เปิดสนามไม่สำเร็จ ลองเข้าสนามอีกครั้ง";
      }
    } finally {
      starting = false;
      controls.forEach(control => { control.disabled = false; });
    }
  };
  await render();
}
