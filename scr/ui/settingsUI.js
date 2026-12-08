// scr/ui/settingsUI.js
import { playerData, savePlayerData } from "../systems/playerData.js";
import { resetMechanicTipFlags } from "./mechanicTipUI.js";
import { syncVolumes, startMusic, stopMusic, playSFX } from "../systems/soundSystem.js";

export function createSettingsPage() {
  if (document.getElementById("settingsPage")) return;

  const overlay = document.createElement("div");
  overlay.id = "settingsPage";
  overlay.className = "overlay";
  overlay.innerHTML = `
    <div class="panel settings-screen-v2">
      <div class="screen-header">
        <div><div class="screen-kicker">SYSTEM</div><h2>เมนู</h2><span class="screen-subtitle">ตั้งค่าและความช่วยเหลือ</span></div>
        <button class="screen-close" id="closeSettingsBtn" aria-label="ปิด">×</button>
      </div>

      <section class="settings-section">
        <div class="profile-section-head"><strong>เสียง</strong><span>ปรับประสบการณ์ระหว่างเล่น</span></div>
        <label class="setting-toggle"><span><b>เอฟเฟกต์</b><small>เสียงยิง ปุ่ม และเหตุการณ์</small></span><input type="checkbox" id="settingSound"></label>
        <label class="setting-toggle"><span><b>เพลงประกอบ</b><small>เพลงพื้นหลังระหว่างเล่น</small></span><input type="checkbox" id="settingMusic"></label>
        <label class="setting-range"><span>เสียงรวม</span><input type="range" id="settingMasterVolume" min="0" max="1" step="0.01"></label>
        <label class="setting-range"><span>เอฟเฟกต์</span><input type="range" id="settingSfxVolume" min="0" max="1" step="0.01"></label>
        <label class="setting-range"><span>เพลง</span><input type="range" id="settingMusicVolume" min="0" max="1" step="0.01"></label>
      </section>

      <section class="settings-section">
        <div class="profile-section-head"><strong>ช่วยเหลือ</strong><span>กลับไปเรียนรู้ระบบ</span></div>
        <button class="settings-action" id="replayTutorialBtn"><span>📖</span><div><b>ดูบทเรียนอีกครั้ง</b><small>เปิดคู่มือการป้องกันฐาน</small></div><i>›</i></button>
      </section>
    </div>
  `;  document.body.appendChild(overlay);

  document.getElementById("closeSettingsBtn").onclick = closeSettings;
  document.getElementById("replayTutorialBtn").onclick = () => {
    resetMechanicTipFlags();
    closeSettings();
    document.getElementById("helpOverlay").style.display = "flex";
  };
  document.getElementById("settingSound").onchange = e => {
    playerData.settings.sound = e.target.checked;
    savePlayerData(); syncVolumes(); playSFX("button");
  };
  document.getElementById("settingMusic").onchange = e => {
    playerData.settings.music = e.target.checked;
    savePlayerData(); syncVolumes();
    if (e.target.checked) startMusic(); else stopMusic();
    playSFX("button");
  };
  for (const [id, key] of [["settingMasterVolume","masterVolume"],["settingSfxVolume","sfxVolume"],["settingMusicVolume","musicVolume"]]) {
    document.getElementById(id).oninput = e => {
      playerData.settings[key] = Number(e.target.value);
      savePlayerData(); syncVolumes();
    };
  }
}

// เดิมมีฟังก์ชันชื่อนี้ถูกประกาศซ้ำ 2 รอบในไฟล์เดียวกัน (ตัวหลังทับตัวแรกเงียบๆ) — AUDIT.md
// เวอร์ชันนี้มีแค่ชุดเดียว ชัดเจน แก้ไขที่เดียวจบ
export function openSettings() {
  createSettingsPage();
  document.getElementById("settingSound").checked = playerData.settings.sound;
  document.getElementById("settingMusic").checked = playerData.settings.music !== false;
  document.getElementById("settingMasterVolume").value = playerData.settings.masterVolume ?? 0.8;
  document.getElementById("settingSfxVolume").value = playerData.settings.sfxVolume ?? 0.65;
  document.getElementById("settingMusicVolume").value = playerData.settings.musicVolume ?? 0.22;
  document.getElementById("settingsPage").style.display = "block";
}

export function closeSettings() {
  const el = document.getElementById("settingsPage");
  if (el) el.style.display = "none";
}

export function applySettingsFromPlayerData() {
  const el = document.getElementById("settingSound");
  if (el) el.checked = playerData.settings.sound;
  const music = document.getElementById("settingMusic");
  if (music) music.checked = playerData.settings.music !== false;
  for (const [id, key, fallback] of [["settingMasterVolume","masterVolume",0.8],["settingSfxVolume","sfxVolume",0.65],["settingMusicVolume","musicVolume",0.22]]) {
    const range = document.getElementById(id); if (range) range.value = playerData.settings[key] ?? fallback;
  }
}
