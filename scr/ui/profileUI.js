import { expToNextLevel } from "../systems/waveScaling.js";
// scr/ui/profileUI.js
import { resetWave } from "../systems/waveController.js";
import { state } from "../core/state.js";
import { playerData, savePlayerData } from "../systems/playerData.js";
import { openMapThemePage } from "./mapThemeUI.js";
import { openZombieSkinPage } from "./zombieSkinUI.js";
import { openAchievementPage } from "./achievementUI.js";
import { openLeaderboardPage } from "./leaderboardUI.js";
import { openDailyQuestPage } from "./dailyQuestUI.js";
import { api } from "../systems/api.js";
import { applyFullGameData, saveGame } from "../systems/saveSystem.js";
import { createChallengePage, openChallengePage } from "./challengeUI.js";

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  return `${h}ชม ${m}นาที ${s}วิ`;
}

export function createProfilePage() {
  if (document.getElementById("profilePage")) return;

  const overlay = document.createElement("div");
  overlay.id = "profilePage";
  overlay.className = "overlay";
  overlay.innerHTML = `
    <div class="panel profile-panel profile-screen-v2">
      <div class="screen-header">
        <div>
          <div class="screen-kicker">COMMANDER</div>
          <h2>โปรไฟล์</h2>
          <span class="screen-subtitle">ข้อมูลผู้เล่นและความคืบหน้า</span>
        </div>
        <button class="screen-close" id="closeProfileBtn" aria-label="ปิด">×</button>
      </div>

      <section class="profile-identity-card">
        <div class="profile-avatar">👤</div>
        <div class="profile-identity-main">
          <div class="profile-name-row">
            <span class="profile-name-text" id="profileNameDisplay">Player</span>
            <button class="icon-edit-btn" id="editNameBtn" title="แก้ไขชื่อ" aria-label="แก้ไขชื่อ">✏️</button>
          </div>
          <div class="profile-level-line"><span>LEVEL</span><strong id="profileLevel">-</strong><span>EXP</span><strong id="profileExp">-</strong></div>
        </div>
      </section>

      <section class="profile-section">
        <div class="profile-section-head"><strong>ภาพรวม</strong><span>ความคืบหน้าหลัก</span></div>
        <div class="profile-stats-grid profile-stats-compact">
          <div class="stat-card"><div class="stat-card-icon">🏆</div><div class="stat-card-label">ด่านสูงสุด</div><div class="stat-card-value" id="profileBestWave">-</div></div>
          <div class="stat-card"><div class="stat-card-icon">🧟</div><div class="stat-card-label">กำจัดแล้ว</div><div class="stat-card-value" id="profileKill">-</div></div>
          <div class="stat-card"><div class="stat-card-icon">⏱️</div><div class="stat-card-label">เวลาเล่น</div><div class="stat-card-value stat-card-value--small" id="profilePlayTime">-</div></div>
          <div class="stat-card"><div class="stat-card-icon">♻️</div><div class="stat-card-label">Prestige</div><div class="stat-card-value" id="profilePrestige">0</div></div>
        </div>
      </section>

      <section class="profile-section">
        <div class="profile-section-head"><strong>ปลดล็อก & สะสม</strong><span>ของสะสมและรางวัล</span></div>
        <div class="profile-action-grid">
          <button class="profile-action" id="openMapThemeBtn"><b>🗺️</b><span>ธีมแมพ</span><small>เปลี่ยนบรรยากาศสนาม</small></button>
          <button class="profile-action" id="openZombieSkinBtn"><b>🧟</b><span>สกินซอมบี้</span><small>จัดการสกินศัตรู</small></button>
          <button class="profile-action" id="openAchievementBtn"><b>🏆</b><span>ความสำเร็จ</span><small>เป้าหมายที่ปลดล็อก</small></button>
          <button class="profile-action" id="openDailyQuestBtn"><b>📋</b><span>เควสประจำวัน</span><small>ภารกิจและรางวัลวันนี้</small></button>
        </div>
      </section>

      <section class="profile-section">
        <div class="profile-section-head"><strong>ชุมชน & โหมดพิเศษ</strong><span>กิจกรรมระยะยาว</span></div>
        <div class="profile-action-list">
          <button class="profile-row-action" id="openLeaderboardBtn"><span>🏅</span><div><b>กระดานผู้นำ</b><small>เปรียบเทียบผลงาน</small></div><i>›</i></button>
          <button class="profile-row-action" id="openChallengeBtn"><span>⚔️</span><div><b>Challenge Mode</b><small>กติกาพิเศษและความท้าทาย</small></div><i>›</i></button>
          <button class="profile-row-action profile-row-danger" id="openPrestigeBtn"><span>♻️</span><div><b>Prestige</b><small>เริ่มรอบใหม่เพื่อโบนัสถาวร</small></div><i>›</i></button>
        </div>
      </section>

      <section class="profile-lifetime">
        <span>เงินที่ได้รับทั้งหมด</span><strong id="profileTotalMoney">-</strong>
      </section>
    </div>
  `;  document.body.appendChild(overlay);

  const editOverlay = document.createElement("div");
  editOverlay.id = "editNamePage";
  editOverlay.className = "overlay";
  editOverlay.innerHTML = `
    <div class="panel edit-name-panel">
      <h2>แก้ไขชื่อ</h2>
      <input type="text" id="playerNameInput" maxlength="16" placeholder="ใส่ชื่อของคุณ">
      <div class="button-group">
        <button class="btn-primary" id="saveProfileBtn">บันทึก</button>
        <button class="btn-secondary" id="cancelEditNameBtn">ยกเลิก</button>
      </div>
    </div>
  `;
  document.body.appendChild(editOverlay);

  document.getElementById("editNameBtn").addEventListener("click", openEditNamePopup);
  document.getElementById("saveProfileBtn").addEventListener("click", saveProfileName);
  document.getElementById("cancelEditNameBtn").addEventListener("click", closeEditNamePopup);
  document.getElementById("closeProfileBtn").addEventListener("click", closeProfilePage);
  document.getElementById("openMapThemeBtn").addEventListener("click", openMapThemePage);
  document.getElementById("openZombieSkinBtn").addEventListener("click", openZombieSkinPage);
  document.getElementById("openAchievementBtn").addEventListener("click", openAchievementPage);
  document.getElementById("openDailyQuestBtn").addEventListener("click", openDailyQuestPage);
  document.getElementById("openLeaderboardBtn").addEventListener("click", openLeaderboardPage);
  document.getElementById("openPrestigeBtn").addEventListener("click", openPrestigePopup);
  document.getElementById("openChallengeBtn").addEventListener("click", openChallengePage);
  createChallengePage();
}

export function openProfilePage() {
  createProfilePage();
  document.getElementById("profilePage").style.display = "block";
  refreshProfileUI();
}

export function closeProfilePage() {
  const el = document.getElementById("profilePage");
  if (el) el.style.display = "none";
}

export function openEditNamePopup() {
  document.getElementById("playerNameInput").value = playerData.name;
  document.getElementById("editNamePage").style.display = "block";
  document.getElementById("playerNameInput").focus();
}

export function closeEditNamePopup() {
  const el = document.getElementById("editNamePage");
  if (el) el.style.display = "none";
}

export function refreshProfileUI() {
  const page = document.getElementById("profilePage");
  if (!page || page.style.display !== "block") return;

  document.getElementById("profileNameDisplay").textContent = playerData.name;
  document.getElementById("profileLevel").textContent = playerData.level;
  document.getElementById("profileExp").textContent = `${playerData.exp} / ${expToNextLevel(playerData.level)}`;
  document.getElementById("profileTotalMoney").textContent = playerData.totalMoneyEarned;
  document.getElementById("profileBestWave").textContent = playerData.bestWave;
  document.getElementById("profilePrestige").textContent = playerData.prestigeLevel || 0;
  document.getElementById("profilePlayTime").textContent = formatTime(state.totalPlayTime);
  document.getElementById("profileKill").textContent = state.totalZombiesKilled;
}

async function saveProfileName() {
  const name = document.getElementById("playerNameInput").value.trim();
  if (name.length > 0) {
    applyFullGameData(await api.renamePlayer(name));
    savePlayerData();
    refreshProfileUI();
  }
  closeEditNamePopup();
}


async function openPrestigePopup() {
  let info;
  try {
    info = await api.getPrestige();
  } catch (err) {
    alert(err.message);
    return;
  }

  const old = document.getElementById("prestigeConfirmPage");
  if (old) old.remove();

  const overlay = document.createElement("div");
  overlay.id = "prestigeConfirmPage";
  overlay.className = "overlay";
  const pct = Math.round((info.moneyMultiplier - 1) * 100);
  overlay.innerHTML = `
    <div class="panel prestige-panel">
      <h2>♻️ Prestige</h2>
      <p>เกิดใหม่เพื่อเริ่มรอบการเล่นใหม่ พร้อมโบนัสถาวร</p>
      <div class="prestige-summary">
        <div>Prestige ปัจจุบัน <strong>${info.prestigeLevel}</strong></div>
        <div>โบนัสเงิน <strong>+${pct}%</strong></div>
        <div>เวฟสูงสุดรอบนี้ <strong>${info.runBestWave} / ${info.requiredBestWave}</strong></div>
      </div>
      <div class="prestige-warning">
        เริ่มที่เวฟ 1 ด้วยเงิน 100 และจบ Challenge ที่กำลังเล่น<br>
        ป้อมบนสนามกลับเข้าคลังที่เลเวล 1 เก็บเพชร แต้มตู้ สกิน และสถิติสูงสุดตลอดชีพ
      </div>
      <div class="button-group">
        <button class="btn-primary" id="confirmPrestigeBtn" ${info.canPrestige ? "" : "disabled"}>
          ${info.canPrestige ? "ยืนยันเกิดใหม่" : `ปลดล็อกเมื่อรอบนี้ถึงเวฟ ${info.requiredBestWave}`}
        </button>
        <button class="btn-secondary" id="cancelPrestigeBtn">ยกเลิก</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  document.getElementById("cancelPrestigeBtn").addEventListener("click", () => overlay.remove());
  const confirm = document.getElementById("confirmPrestigeBtn");
  if (info.canPrestige) {
    confirm.addEventListener("click", async () => {
      confirm.disabled = true;
      try {
        const result = await api.prestige();
        applyFullGameData(result.state);
        resetWave();
        saveGame();
        overlay.remove();
        closeProfilePage();
        alert(`Prestige ${result.prestigeLevel} สำเร็จ — โบนัสเงิน +${Math.round((result.moneyMultiplier - 1) * 100)}%`);
      } catch (err) {
        confirm.disabled = false;
        alert(err.message);
      }
    });
  }
}
