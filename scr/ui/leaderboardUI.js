// scr/ui/leaderboardUI.js
// ROADMAP.md หัวข้อ 3 เฟซ 2 — หน้าจอกระดานผู้นำ (เข้าถึงจากปุ่มในหน้าโปรไฟล์ ไม่เพิ่มปุ่ม dock ใหม่)
// แพทเทิร์นเดียวกับ scr/ui/achievementUI.js (.overlay/.panel + ลิสต์ธรรมดา) เพราะข้อมูลเป็น read-only ล้วน
// ไม่มีปุ่มเคลม/แอ็กชันอะไรในหน้านี้เลย
import { icon } from "./gameIcons.js";
import { dialogHeader } from "./dialogs.js";
import { api } from "../systems/api.js";
import { playerData } from "../systems/playerData.js";

let cachedRows = [];
let cachedMe = null;

export function createLeaderboardPage() {
  if (document.getElementById("leaderboardPage")) return;

  const overlay = document.createElement("div");
  overlay.id = "leaderboardPage";
  overlay.className = "overlay";
  overlay.innerHTML = `
    <div class="panel leaderboard-panel menu-panel">
      ${dialogHeader("กระดานผู้นำ", "closeLeaderboardBtn")}
      <div class="leaderboard-list" id="leaderboardList">
        <div class="leaderboard-empty">กำลังโหลด...</div>
      </div>
      <div class="leaderboard-me" id="leaderboardMe" style="display:none;"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeLeaderboardPage();
  });
  document.getElementById("closeLeaderboardBtn").addEventListener("click", closeLeaderboardPage);
}

export async function openLeaderboardPage() {
  createLeaderboardPage();
  document.getElementById("leaderboardPage").style.display = "block";

  const listEl = document.getElementById("leaderboardList");
  const meEl = document.getElementById("leaderboardMe");
  listEl.innerHTML = `<div class="leaderboard-empty">กำลังโหลด...</div>`;
  meEl.style.display = "none";

  try {
    // ยิงสองคำขอพร้อมกัน — ไม่ผูกกัน (top list กับอันดับตัวเองคนละ endpoint ตามที่ backend แยกไว้)
    const [listResult, meResult] = await Promise.all([
      api.getLeaderboard(50),
      api.getMyRank().catch((err) => {
        // ไม่ให้หน้าล่มถ้า /leaderboard/me พังเฉยๆ (เช่น player row หาย) — top list ยังโชว์ได้ตามปกติ
        console.error("[leaderboard] โหลดอันดับตัวเองไม่สำเร็จ:", err.message);
        return null;
      }),
    ]);

    cachedRows = listResult.leaderboard || [];
    cachedMe = meResult;
    renderLeaderboard();
  } catch (err) {
    console.error("[leaderboard] โหลดกระดานผู้นำไม่สำเร็จ:", err.message);
    listEl.innerHTML = `<div class="leaderboard-empty">โหลดไม่สำเร็จ ลองเปิดใหม่อีกครั้ง</div>`;
  }
}

export function closeLeaderboardPage() {
  const el = document.getElementById("leaderboardPage");
  if (el) el.style.display = "none";
}

function medalIcon(rank) {
  if (rank <= 3) return `<span class="rank-medal medal-${rank}" aria-label="อันดับ ${rank}">${rank}</span>`;
  return rank;
}

function renderLeaderboard() {
  const listEl = document.getElementById("leaderboardList");
  const meEl = document.getElementById("leaderboardMe");
  if (!listEl) return;

  if (cachedRows.length === 0) {
    listEl.innerHTML = `<div class="leaderboard-empty">ยังไม่มีผู้เล่นในกระดานผู้นำ</div>`;
  } else {
    // ไฮไลต์แถวของตัวเองด้วยชื่อ+bestWave ตรงกัน (server ไม่ได้แนบ playerId มาต่อแถว แต่ในลิสต์นี้ name
    // ไม่ซ้ำกันอยู่แล้วเพราะ register กันชื่อซ้ำ — ใช้ name เทียบพอ)
    listEl.innerHTML = cachedRows.map((row) => {
      const isMe = row.name === playerData.name;
      return `
        <div class="leaderboard-row${isMe ? " leaderboard-row--me" : ""}">
          <div class="leaderboard-rank">${medalIcon(row.rank)}</div>
          <div class="leaderboard-name">${row.name}</div>
          <div class="leaderboard-level">Lv.${row.level}</div>
          <div class="leaderboard-wave">${icon("trophy")} ${row.bestWave}</div>
        </div>
      `;
    }).join("");
  }

  // ถ้าติด top 50 อยู่แล้วในลิสต์ด้านบน ไม่ต้องโชว์แถวแยกซ้ำอีก — โชว์แยกเฉพาะตอนไม่ติด top 50 เท่านั้น
  const alreadyShown = cachedMe && cachedRows.some((row) => row.rank === cachedMe.rank && row.name === cachedMe.name);
  if (cachedMe && !alreadyShown) {
    meEl.style.display = "block";
    meEl.innerHTML = `
      <div class="leaderboard-me-label">อันดับของคุณ</div>
      <div class="leaderboard-row leaderboard-row--me">
        <div class="leaderboard-rank">#${cachedMe.rank}</div>
        <div class="leaderboard-name">${cachedMe.name}</div>
        <div class="leaderboard-level">Lv.${cachedMe.level}</div>
        <div class="leaderboard-wave">${icon("trophy")} ${cachedMe.bestWave}</div>
      </div>
    `;
  } else {
    meEl.style.display = "none";
  }
}
