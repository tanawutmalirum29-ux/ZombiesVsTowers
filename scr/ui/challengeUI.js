import { rewardAmounts } from "./gameIcons.js";
function escapeHtml(value) { const d = document.createElement("div"); d.textContent = String(value ?? ""); return d.innerHTML; }

import { dialogHeader } from "./dialogs.js";
import { api } from "../systems/api.js";
import { showToast } from "./toast.js";
import { applyFullGameData, saveGame } from "../systems/saveSystem.js";

function createChallengePage() {
  if (document.getElementById("challengePage")) return;
  const overlay = document.createElement("div");
  overlay.id = "challengePage";
  overlay.className = "overlay";
  overlay.style.display = "none";
  overlay.innerHTML = `
    <div class="panel challenge-panel menu-panel">
      ${dialogHeader("โหมดท้าทาย", "closeChallengeBtn")}
      <p id="challengeStatus">กำลังโหลด...</p>
      <div id="challengeList"></div><div id="challengeLeaderboard"></div>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById("closeChallengeBtn").addEventListener("click", () => overlay.style.display = "none");
}

export async function openChallengePage(enterBattle) {
  createChallengePage();
  const overlay = document.getElementById("challengePage");
  overlay.style.display = "block";
  const play = () => {
    overlay.style.display = "none";
    enterBattle();
  };
  const list = document.getElementById("challengeList");
  const status = document.getElementById("challengeStatus");
  status.textContent = "กำลังโหลด Challenge...";
  list.innerHTML = "";
  try {
    const data = await api.getChallenges();
    if (data.active) {
      const d = data.active.definition;
      status.innerHTML = `กำลังเล่น <strong>${d.name}</strong> — ${data.active.wavesCompleted}/${d.waves} เวฟ`;
      const resume = document.createElement("button");
      resume.className = "btn-primary";
      resume.textContent = "เล่นโหมดท้าทายต่อ";
      resume.onclick = play;
      list.append(resume);
      const abandon = document.createElement("button");
      abandon.className = "btn-secondary";
      abandon.textContent = "ยกเลิก Challenge";
      abandon.onclick = async () => {
        abandon.disabled = true;
        try {
          const result = await api.abandonChallenge();
          applyFullGameData(result.state);
          saveGame();
          openChallengePage(enterBattle);
        } catch (e) { showToast(e.message, "#ffc575"); abandon.disabled = false; }
      };
      list.appendChild(abandon);
    } else {
      status.textContent = "เลือกโหมดท้าทายเพื่อเข้าสนามรบ";
    }

    for (const c of data.challenges) {
      const card = document.createElement("div");
      card.className = "challenge-card";
      const reward = c.rewardMultiplier > 1 ? `รางวัลเงินระหว่างเล่น ×${c.rewardMultiplier}` : "";
      card.innerHTML = `<strong>${c.name}</strong><div>${c.description}</div><small>${c.waves} เวฟ • ${rewardAmounts(c.rewardMoney, c.rewardDiamonds)} • คะแนนพื้นฐาน ${c.scoreBase} ${reward}</small>`;
      const btn = document.createElement("button");
      btn.className = "btn-primary";
      btn.textContent = data.active?.id === c.id ? "กำลังเล่น" : "เริ่ม Challenge";
      btn.disabled = !!data.active;
      btn.onclick = async () => {
        btn.disabled = true;
        try {
          const result = await api.startChallenge(c.id);
          applyFullGameData(result.state);
          saveGame();
          showToast(`เริ่ม ${c.name} แล้ว`);
          play();
        } catch (e) { showToast(e.message, "#ffc575"); btn.disabled = false; }
      };
      card.appendChild(btn);
      list.appendChild(card);
    }

    const board = document.getElementById("challengeLeaderboard");
    board.innerHTML = `<h3 style="margin-top:16px;">🏆 Challenge Leaderboard</h3>`;
    for (const c of data.challenges) {
      const section = document.createElement("div");
      section.className = "challenge-card";
      section.innerHTML = `<strong>${c.name}</strong><div class="challenge-board-loading">กำลังโหลดอันดับ...</div>`;
      board.appendChild(section);
      try {
        const [top, me] = await Promise.all([api.getChallengeLeaderboard(c.id, 10), api.getMyChallengeLeaderboard(c.id)]);
        const rows = top.leaderboard.length
          ? top.leaderboard.map(r => `<div class="leaderboard-row"><span class="leaderboard-rank">#${r.rank}</span><span class="leaderboard-name">${escapeHtml(r.name)}</span><span class="leaderboard-wave">${r.score}</span><span class="leaderboard-level">${r.elapsedSeconds.toFixed(1)}s</span></div>`).join("")
          : `<div class="leaderboard-empty">ยังไม่มีผู้ผ่าน Challenge นี้</div>`;
        const mine = me.rank ? `<div class="leaderboard-me-label">อันดับของคุณ #${me.rank} • คะแนน ${me.best.score} • ${Number(me.best.elapsedSeconds).toFixed(1)}s</div>` : `<div class="leaderboard-me-label">คุณยังไม่มีสถิติ</div>`;
        section.innerHTML = `<strong>${c.name}</strong><div class="leaderboard-list">${rows}</div><div class="leaderboard-me">${mine}</div>`;
      } catch (e) {
        section.innerHTML = `<strong>${c.name}</strong><div class="leaderboard-empty">โหลดอันดับไม่สำเร็จ</div>`;
      }
    }
  } catch (e) {
    status.textContent = e.message;
  }
}
