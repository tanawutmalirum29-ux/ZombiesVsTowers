// src/systems/playerData.js
export let playerData = {
  name: "Player",
  level: 1,
  exp: 0,
  totalMoneyEarned: 0,
  bestWave: 1,

  skins: {
    unlocked: {
      normal: ["default"],
      rapid: ["default"],
      diamond_cannon: ["default"],
    },
    equipped: {
      normal: "default",
      rapid: "default",
      diamond_cannon: "default",
    },
  },
  mapTheme: {
    owned: ["default"],
    equipped: "default",
  },
  zombieSkin: {
    owned: {
      ground_melee: ["default"], ground_ranged: ["default"], ground_lightning: ["default"],
      air_melee: ["default"], air_ranged: ["default"], air_lightning: ["default"],
      boss_ground_melee: ["default"], boss_air_melee: ["default"],
    },
    equipped: {
      ground_melee: "default", ground_ranged: "default", ground_lightning: "default",
      air_melee: "default", air_ranged: "default", air_lightning: "default",
      boss_ground_melee: "default", boss_air_melee: "default",
    },
  },

  settings: {
    sound: true,
    music: true,
    masterVolume: 0.8,
    sfxVolume: 0.65,
    musicVolume: 0.22,
    gameSpeed: 1,
  },
};

// บั๊กเดิม: ฟังก์ชันนี้เคยเขียน `playerData = data;` ตรงๆ ซึ่งแทนที่ playerData ทั้งก้อน — แต่ `data`
// ที่ส่งมาจาก applyFullGameData() มาจาก api.js (toClientState) ซึ่ง "ไม่เคย" เก็บ settings จริงไว้เลย
// (ตอบกลับมาแค่ค่า hardcode ตายตัว) ทำให้ทุกครั้งที่ applyFullGameData ทำงาน (วางป้อม/อัปเกรด/ขายป้อม/
// สุ่มกาชา/อีโว/เปลี่ยนสกิน/จบเวฟ ฯลฯ — เกิดขึ้นแทบตลอดเวลา) settings เสียง/เพลง/ระดับเสียงที่ผู้เล่น
// เพิ่งปรับจะถูกเขียนทับกลับเป็นค่า default ทันที เพราะ settings เป็นเรื่องของฝั่ง client ล้วนๆ (ไม่มี
// "ของจริง" ฝั่ง server ให้ sync กลับมา) จึงต้องคง settings ปัจจุบันไว้เสมอ ไม่ใช่รับค่าที่ส่งมาตรงๆ
export function setPlayerData(data) {
  const prevSettings = playerData.settings;
  playerData = { ...data, settings: prevSettings || data.settings };
}

export function savePlayerData() {
  localStorage.setItem("tvz_player", JSON.stringify(playerData));
}

export function loadPlayerData(applySettings) {
  const data = localStorage.getItem("tvz_player");
  if (data) {
    let saved;
    try { saved = JSON.parse(data); } catch { return; }
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
    playerData = { ...playerData, ...saved };
    if (applySettings) applySettings();
  }
}

export function ensurePlayerDataShape() {
  if (!playerData.settings || typeof playerData.settings !== "object") playerData.settings = {};
  if (typeof playerData.settings.sound !== "boolean") playerData.settings.sound = true;
  if (typeof playerData.settings.music !== "boolean") playerData.settings.music = true;
  if (!Number.isFinite(playerData.settings.masterVolume)) playerData.settings.masterVolume = 0.8;
  if (!Number.isFinite(playerData.settings.sfxVolume)) playerData.settings.sfxVolume = 0.65;
  if (!Number.isFinite(playerData.settings.musicVolume)) playerData.settings.musicVolume = 0.22;
  if (!playerData.mapTheme) {
    playerData.mapTheme = { owned: ["default"], equipped: "default" };
  }
  if (!playerData.zombieSkin || Array.isArray(playerData.zombieSkin.owned)) {
    playerData.zombieSkin = {
      owned: {
        ground_melee: ["default"], ground_ranged: ["default"], ground_lightning: ["default"],
        air_melee: ["default"], air_ranged: ["default"], air_lightning: ["default"],
        boss_ground_melee: ["default"], boss_air_melee: ["default"],
      },
      equipped: {
        ground_melee: "default", ground_ranged: "default", ground_lightning: "default",
        air_melee: "default", air_ranged: "default", air_lightning: "default",
        boss_ground_melee: "default", boss_air_melee: "default",
      },
    };
  }
}
