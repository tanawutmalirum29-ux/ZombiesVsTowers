// scr/ui/settingsUI.js
import { api } from "../systems/api.js";
import { dialogHeader, confirmGameAction } from "./dialogs.js";
import { showToast } from "./toast.js";
import { playerData, savePlayerData } from "../systems/playerData.js";
import { resetMechanicTipFlags } from "./mechanicTipUI.js";
import { syncVolumes, startMusic, stopMusic, playSFX } from "../systems/soundSystem.js";

export function createSettingsPage() {
  if (document.getElementById("settingsPage")) return;

  const overlay = document.createElement("div");
  overlay.id = "settingsPage";
  overlay.className = "overlay";
  overlay.innerHTML = `
    <div class="panel settings-screen-v2 menu-panel">
      ${dialogHeader("ตั้งค่า", "closeSettingsBtn")}
      <section class="settings-section">
        <h3>เสียงระหว่างเล่น</h3>
        <label class="setting-toggle"><span><b>เอฟเฟกต์</b><small>เสียงยิง ปุ่ม และเหตุการณ์</small></span><input type="checkbox" id="settingSound"></label>
        <label class="setting-toggle"><span><b>เพลงประกอบ</b><small>เพลงพื้นหลังระหว่างเล่น</small></span><input type="checkbox" id="settingMusic"></label>
      </section>
      <section class="settings-section">
        <h3>ระดับเสียง</h3>
        <label class="setting-range"><span>เสียงรวม</span><input type="range" id="settingMasterVolume" min="0" max="1" step="0.01"></label>
        <label class="setting-range"><span>เอฟเฟกต์</span><input type="range" id="settingSfxVolume" min="0" max="1" step="0.01"></label>
        <label class="setting-range"><span>เพลง</span><input type="range" id="settingMusicVolume" min="0" max="1" step="0.01"></label>
      </section>

      ${api.getBlueprintBackup() ? `<section class="settings-section">
        <h3>เซฟก่อนระบบพิมพ์เขียว</h3>
        <button class="settings-action" id="exportBlueprintBackup">ดาวน์โหลดสำเนาก่อนย้ายระบบ</button>
      </section>` : ""}
      ${api.getBalanceBackup() ? `<section class="settings-section">
        <h3>เซฟก่อนปรับบาลานซ์</h3>
        <p>ป้อมเดิมคงเลเวลไว้ คืนป้อมช่วงพักเพื่อย้ายค่าอัปได้ เครดิตจากเพชรเดิมใช้กับการอัปป้อมทุกชนิด</p>
        <button class="settings-action" id="exportBalanceBackup">ดาวน์โหลดสำเนาเซฟเดิม</button>
        <button class="settings-action" id="restoreBalanceBackup">กลับไปเล่นจากสำเนานี้</button>
      </section>` : ""}
      ${api.getSurvivalBackup() ? `<section class="settings-section">
        <h3>เซฟก่อนกติกาเอาชีวิตรอด</h3>
        <p>สำเนาก่อนปรับ S2 เก็บเลเวล คลังป้อม และความคืบหน้าเดิมไว้</p>
        <button class="settings-action" id="exportSurvivalBackup">ดาวน์โหลดสำเนาก่อน S2</button>
        <button class="settings-action" id="restoreSurvivalBackup">เริ่มจากสำเนาก่อน S2</button>
      </section>` : ""}
      <button class="settings-action" id="replayTutorialBtn"><i class="ico i-book"></i><b>ดูบทเรียนอีกครั้ง</b><i class="ico i-arrow"></i></button>
    </div>
  `;
  document.body.appendChild(overlay);

  document.getElementById("exportBlueprintBackup")?.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([api.getBlueprintBackup()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ZombiesVsTowers-before-blueprints.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById("exportBalanceBackup")?.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([api.getBalanceBackup()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ZombiesVsTowers-before-ECON-B.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById("restoreBalanceBackup")?.addEventListener("click", async () => {
    if (!await confirmGameAction({
      title: "กู้คืนสำเนาเซฟ?", description: "แทนที่ความคืบหน้าปัจจุบันด้วยสำเนาก่อนปรับบาลานซ์ แล้วเล่นต่อด้วยกติกาปัจจุบัน",
      confirmLabel: "ยืนยันกู้คืนเซฟ",
    })) return;
    try {
      await api.restoreBalanceBackup();
      window.location.reload();
    } catch (error) { showToast(error.message); }
  });
  document.getElementById("exportSurvivalBackup")?.addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([api.getSurvivalBackup()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "ZombiesVsTowers-before-S2.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.getElementById("restoreSurvivalBackup")?.addEventListener("click", async () => {
    if (!await confirmGameAction({
      title: "กู้คืนสำเนาเซฟ?", description: "แทนที่ความคืบหน้าปัจจุบันด้วยสำเนาก่อน S2 แล้วเล่นต่อด้วยกติกาปัจจุบัน",
      confirmLabel: "ยืนยันกู้คืนเซฟ",
    })) return;
    try {
      await api.restoreSurvivalBackup();
      window.location.reload();
    } catch (error) { showToast(error.message); }
  });
  document.getElementById("closeSettingsBtn").onclick = closeSettings;
  document.getElementById("replayTutorialBtn").onclick = () => {
    resetMechanicTipFlags();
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
