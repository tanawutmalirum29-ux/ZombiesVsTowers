// src/systems/unlockSystem.js
//
// หมายเหตุ (cleanup): ไฟล์นี้เคยมีฟังก์ชันปลดล็อกสกิน/ธีมฝั่ง client อีกชุด (unlockSkin, checkSkinUnlocks,
// ensureDefaultSkins, syncSkinWithDatabase, unlockMapTheme, checkMapUnlock, unlockZombieSkin,
// checkZombieSkinUnlock) ที่ไม่มีจุดไหนในโปรเจกต์เรียกใช้เลยจริงๆ (ระบบปลดล็อกจริงย้ายไปทำที่
// server-authoritative ใน api.js -> refreshAndPersistUnlocks() หมดแล้ว) ตัดออกเพราะเป็นโค้ดตายที่มี
// บั๊กซ่อนอยู่ด้วย: unlockZombieSkin() เดิมปลดล็อกสกินให้ซอมบี้ทุกประเภทโดยไม่เช็ค
// ZOMBIE_SKIN_AVAILABILITY เลย ซึ่งเป็นบั๊ก "ซอมบี้ล่องหน" ตัวเดียวกับที่เคยแก้ไปแล้วฝั่ง server
// (AUDIT.md ข้อ 9) — ถ้าเผลอเอากลับมาเรียกใช้ในอนาคตจะพังซ้ำทันทีโดยไม่รู้ตัว จึงตัดทิ้งทั้งชุด
// เหลือไว้แค่ equipMapTheme/equipZombieSkin (ที่เรียก api.* ให้ server เป็นคนตัดสินใจจริง) กับ
// ค่าคงที่ ZOMBIE_TYPES/ZOMBIE_SKIN_AVAILABILITY ที่ไฟล์อื่น (UI, api.js) ยัง import ใช้งานจริงอยู่
import { playerData, savePlayerData } from "./playerData.js";
import { saveGame, applyFullGameData } from "./saveSystem.js";
import { api } from "./api.js";

// สำคัญ: เกมนี้เป็น server-authoritative แล้ว ทุกครั้งที่เปิดเกมใหม่ค่า playerData
// ทั้งก้อนจะถูกเขียนทับด้วยข้อมูลจาก /api/state เสมอ (ดู main.js -> applyFullGameData(serverState))
// ถ้าอัปเดตแค่ playerData ในเครื่อง (savePlayerData/saveGame ที่เซฟลง localStorage อย่างเดียว)
// โดยไม่ยิง API ไปเก็บที่ฝั่ง server ด้วย พอโหลดหน้าใหม่ค่าที่เพิ่งเลือกจะหายและถูกรีเซ็ตกลับเป็น
// default ทุกครั้ง (นี่คือสาเหตุของบั๊ก "เลือกสกินแล้วออกเข้าใหม่มันรีเซ็ต")
// จึงต้องยิง api.equipMapTheme() ไปบันทึกที่ฝั่ง server ทุกครั้งที่ผู้เล่นเปลี่ยนธีมแมพ
export async function equipMapTheme(themeName) {
  if (!playerData.mapTheme.owned.includes(themeName)) return;

  const prevEquipped = playerData.mapTheme.equipped;
  playerData.mapTheme.equipped = themeName; // อัปเดตทันทีให้ UI ตอบสนองไว (optimistic)
  savePlayerData();

  try {
    const res = await api.equipMapTheme(themeName);
    applyFullGameData(res.state); // sync ให้ตรงกับของจริงบน server เสมอ
    saveGame();
  } catch (err) {
    playerData.mapTheme.equipped = prevEquipped; // ยิงไม่สำเร็จ ย้อนกลับค่าเดิม
    savePlayerData();
    console.error("[equipMapTheme] บันทึกธีมแมพไม่สำเร็จ:", err);
  }
}

// ประเภทซอมบี้ที่มีอยู่จริง (ตรงกับ zombieSkins/index.js)
export const ZOMBIE_TYPES = [
  "ground_melee", "ground_ranged", "ground_lightning",
  "air_melee", "air_ranged", "air_lightning",
  "boss_ground_melee", "boss_air_melee",
];

// ลายจริงที่มีให้แต่ละสกิน (ต้องตรงกับ SKIN_RENDERERS ใน render/zombieSkins/index.js เป๊ะๆ)
export const ZOMBIE_SKIN_AVAILABILITY = {
  default: ZOMBIE_TYPES,
  Songkran: ["ground_melee", "ground_ranged", "air_melee"],
  // หมายเหตุ: เดิมมีเงื่อนไขปลดล็อกสกิน "toxic" ที่ 300 kill แต่ไม่มีลายจริงรองรับเลย (AUDIT.md ข้อ 10)
  // ตัดออกเพื่อไม่ให้ผู้เล่นปลดล็อกของที่ใช้ไม่ได้
};

export async function equipZombieSkin(type, name) {
  if (!playerData.zombieSkin.owned[type]?.includes(name)) return;

  const prevEquipped = playerData.zombieSkin.equipped[type];
  playerData.zombieSkin.equipped[type] = name; // optimistic update
  saveGame();

  try {
    const res = await api.equipZombieSkin(type, name);
    applyFullGameData(res.state); // sync ให้ตรงกับของจริงบน server เสมอ
    saveGame();
  } catch (err) {
    playerData.zombieSkin.equipped[type] = prevEquipped;
    saveGame();
    console.error("[equipZombieSkin] บันทึกสกินซอมบี้ไม่สำเร็จ:", err);
  }
}
