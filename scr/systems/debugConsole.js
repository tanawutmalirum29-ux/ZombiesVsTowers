// scr/systems/debugConsole.js
//
// มินิคอนโซลแสดงผลในเกมเอง (เหมือนแท็บ Console ใน devtools) เพราะเล่นบนเว็บมือถือ
// เปิด devtools จริงไม่ได้ ต้อง import ตัวนี้เป็นตัวแรกสุดใน main.js และเรียก
// initDebugConsole() ทันทีตอนโมดูลโหลด (ไม่ต้องรอ DOMContentLoaded) เพื่อดัก error
// ที่เกิดระหว่างโหลดโมดูลอื่นๆ ให้ได้มากที่สุด

import { icon } from "../ui/gameIcons.js";

const MAX_LOGS = 300;
const logs = [];
let panelEl, listEl, badgeEl, toggleBtn;
let unseenWarnings = 0;
let started = false;

const COLORS = { log: "#ccc", info: "#6fb3ff", warn: "#ffcc55", error: "#ff5d5d" };

function smallBtnCss() {
  return `
    background:#23262b; color:#ccc; border:1px solid #333; border-radius:6px;
    font-size:11px; font-family:inherit; padding:5px 9px; cursor:pointer;
  `;
}

function escapeHtml(s) {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

function ensureUI() {
  if (panelEl) return;

  toggleBtn = document.createElement("button");
  toggleBtn.id = "debugConsoleToggle";
  toggleBtn.innerHTML = icon("gear");
  toggleBtn.setAttribute("aria-label", "เปิดคอนโซลดีบัก");
  toggleBtn.style.cssText = `
    position: fixed; right: 10px; bottom: 10px; z-index: 99998;
    width: 40px; height: 40px; border-radius: 50%; border: none;
    background: #23262b; color: #fff; font-size: 18px;
    box-shadow: 0 2px 8px rgba(0,0,0,.4); cursor: pointer;
  `;
  badgeEl = document.createElement("span");
  badgeEl.style.cssText = `
    position: absolute; top: -4px; right: -4px;
    background: #e0403f; color: #fff; font-size: 11px; font-family: monospace;
    min-width: 16px; height: 16px; border-radius: 8px; display: none;
    align-items: center; justify-content: center; padding: 0 3px;
  `;
  toggleBtn.appendChild(badgeEl);

  panelEl = document.createElement("div");
  panelEl.id = "debugConsolePanel";
  panelEl.style.cssText = `
    position: fixed; left: 0; right: 0; bottom: 0; z-index: 99999;
    height: 45vh; max-height: 420px; background: #0d0f12; color: #ddd;
    font-family: 'JetBrains Mono', monospace; font-size: 11px;
    display: none; flex-direction: column; border-top: 2px solid #333;
  `;

  const header = document.createElement("div");
  header.style.cssText = `
    display:flex; align-items:center; justify-content:space-between;
    padding: 8px 10px; background:#17191d; border-bottom:1px solid #2a2d33;
  `;
  header.innerHTML = `<span style="color:#fff;font-weight:600;">Console</span>`;

  const btnWrap = document.createElement("div");
  btnWrap.style.cssText = "display:flex; gap:6px;";

  const copyBtn = document.createElement("button");
  copyBtn.textContent = "คัดลอก";
  copyBtn.style.cssText = smallBtnCss();
  copyBtn.onclick = () => {
    const text = logs.map((l) => `[${l.time}] ${l.level.toUpperCase()}: ${l.msg}`).join("\n");
    navigator.clipboard?.writeText(text).catch(() => {});
    copyBtn.textContent = "คัดลอกแล้ว";
    setTimeout(() => (copyBtn.textContent = "คัดลอก"), 1200);
  };

  const clearBtn = document.createElement("button");
  clearBtn.textContent = "ล้าง";
  clearBtn.style.cssText = smallBtnCss();
  clearBtn.onclick = () => {
    logs.length = 0;
    renderLogs();
  };

  const closeBtn = document.createElement("button");
  closeBtn.textContent = "ปิด";
  closeBtn.style.cssText = smallBtnCss();
  closeBtn.onclick = () => setOpen(false);

  btnWrap.append(copyBtn, clearBtn, closeBtn);
  header.appendChild(btnWrap);

  listEl = document.createElement("div");
  listEl.style.cssText = `
    flex: 1; overflow-y: auto; padding: 6px 10px; white-space: pre-wrap;
    word-break: break-word;
  `;

  panelEl.append(header, listEl);
  toggleBtn.addEventListener("click", () => setOpen(panelEl.style.display === "none"));

  // ปุ่ม/พาเนลนี้ต้องอยู่นอกโครงสร้าง UI เกม ต่อกับ body ตรงๆ กันโดน CSS ของหน้าอื่นบัง
  document.body.append(panelEl, toggleBtn);
}

function setOpen(open) {
  ensureUI();
  panelEl.style.display = open ? "flex" : "none";
  if (open) {
    unseenWarnings = 0;
    updateBadge();
    listEl.scrollTop = listEl.scrollHeight;
  }
}

function updateBadge() {
  if (!badgeEl) return;
  if (unseenWarnings > 0) {
    badgeEl.style.display = "flex";
    badgeEl.textContent = unseenWarnings > 99 ? "99+" : String(unseenWarnings);
  } else {
    badgeEl.style.display = "none";
  }
}

function renderLogs() {
  ensureUI();
  listEl.innerHTML = logs
    .map(
      (l) =>
        `<div style="color:${COLORS[l.level] || "#ccc"};margin-bottom:3px;">[${l.time}] ${escapeHtml(l.msg)}</div>`
    )
    .join("");
  listEl.scrollTop = listEl.scrollHeight;
}

function formatArg(a) {
  if (a instanceof Error) return a.stack || a.message;
  if (typeof a === "object" && a !== null) {
    try {
      return JSON.stringify(a);
    } catch {
      return String(a);
    }
  }
  return String(a);
}

function push(level, args) {
  ensureUI();
  const time = new Date().toLocaleTimeString("th-TH", { hour12: false });
  const msg = args.map(formatArg).join(" ");

  logs.push({ time, level, msg });
  if (logs.length > MAX_LOGS) logs.shift();
  renderLogs();

  if (level === "error") {
    // error เปิดพาเนลให้เห็นทันที เพราะน่าจะกระทบเกมและมือถือดู console จริงไม่ได้
    setOpen(true);
    toggleBtn.style.animation = "debugConsolePulse .5s ease 2";
    setTimeout(() => {
      if (toggleBtn) toggleBtn.style.animation = "";
    }, 1100);
  } else if (level === "warn" && panelEl.style.display === "none") {
    unseenWarnings++;
    updateBadge();
  }
}

export function initDebugConsole() {
  if (started) return;
  started = true;
  ensureUI();
  window.__debugConsoleReady = true;

  const style = document.createElement("style");
  style.textContent = `
    @keyframes debugConsolePulse {
      0%, 100% { transform: scale(1); }
      50% { transform: scale(1.25); }
    }
  `;
  document.head.appendChild(style);

  const original = {
    log: console.log.bind(console),
    info: console.info.bind(console),
    warn: console.warn.bind(console),
    error: console.error.bind(console),
  };

  console.log = (...a) => {
    original.log(...a);
    push("log", a);
  };
  console.info = (...a) => {
    original.info(...a);
    push("info", a);
  };
  console.warn = (...a) => {
    original.warn(...a);
    push("warn", a);
  };
  console.error = (...a) => {
    original.error(...a);
    push("error", a);
  };

  window.addEventListener("error", (e) => {
    push("error", [`[uncaught] ${(e.error && e.error.stack) || e.message}`]);
  });
  window.addEventListener("unhandledrejection", (e) => {
    const reason =
      e.reason instanceof Error ? e.reason.stack || e.reason.message : String(e.reason);
    push("error", [`[unhandled rejection] ${reason}`]);
  });
}
