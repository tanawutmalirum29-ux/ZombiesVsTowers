// scr/core/state.js
// รวม state ทั้งหมดของเกมไว้ที่เดียว แทนตัวแปร global ที่กระจายอยู่ใน <script> ของ index.html เดิม
// เดิม: money, diamonds, wave, towers, zombies ฯลฯ ประกาศลอยๆ ทุกไฟล์แก้ตรงได้หมด
// ใหม่: import { state } from "./state.js" แล้วแก้ผ่าน object เดียว ลด bug จากชนกันของชื่อตัวแปร

import { getTowerLimit } from "../data/challenges.js";

export const WAVE_TIME_LIMIT = 60;
export const OVERTIME_SECONDS = 5;

export function canEnterOvertime(pending, enemies) {
  if (pending > 0) return false;
  const alive = enemies.filter(z => !z.dead && z.hp > 0).length;
  return alive > 0 && alive <= 2;
}

// v3 หมายเหตุ: ของเดิมพอเวฟจบ (server ยืนยันแล้ว) จะเรียก spawnWave() เวฟถัดไปทันที ไม่มีช่วงพักเลย
// แปลว่าเงิน/เพชรที่เพิ่งได้จากเวฟก่อนหน้า ผู้เล่นต้องรีบตัดสินใจอัพเกรด/สุ่ม gacha "ระหว่าง" ที่ซอมบี้เวฟใหม่
// กำลังเดินเข้ามาแล้ว (เกมไม่ได้ pause ตอนเปิดเมนูใดๆ) — เพิ่มช่วงพักสั้นๆ ระหว่างเวฟ ให้มีเวลาหายใจ/จัดป้อม
// ก่อนเวฟถัดไปเริ่ม ปรับความยาวได้ตรงนี้ (0 = กลับไปพฤติกรรมเดิม ต่อเนื่องไม่มีพัก)
export const WAVE_PREP_TIME = 3;

// หมายเหตุ: ของเดิม money/diamonds เริ่มต้นที่ 9999999999999999999 (เกิน Number.MAX_SAFE_INTEGER
// ของ JS ทำให้เลขคลาดเคลื่อนได้ทันที) ซึ่งดูเหมือนค่าทดสอบที่ลืมเอาออก — ดู AUDIT.md ข้อ 2
// ปรับกลับเป็นค่าเริ่มต้นปกติตามที่ UI เดิมตั้งใจไว้ (100 เงิน / 0 เพชร)
// ถ้าต้องการค่าเดิมไว้ทดสอบ เปลี่ยนสองบรรทัดนี้ได้เลย หรือใช้ dev tool "เพิ่มเงิน/เพชร" แทน
function createField() {
  return {
    inBattle: false,
    battleLoading: false,
    planning: true,
    modalOpen: false,
    isGameOver: false,
    lastTime: 0,
    focusedZombie: null,
    uxRecommendedTower: null,

    money: 100,
    diamonds: 0,

    // ยอดเงิน/เพชร "ที่ยืนยันจริงจาก server" ล่าสุด — อัปเดตทุกครั้งที่ server ยืนยันเงินกลับมา
    // ไม่ว่าจะจากการฆ่าซอมบี้แต่ละตัว (/wave/kill), จบเวฟ, หรือ applyFullGameData เต็มรูปแบบ
    // ต่างจาก state.money/state.diamonds ตรงที่ตัวนี้จะ "ตามหลังนิดเดียว" ระหว่างรอ response จาก
    // /wave/kill กลับมา (เสี้ยววินาที) ใช้ confirmedMoney/confirmedDiamonds เวลาต้อง "เช็คว่าจ่ายได้ไหม"
    // (เช่นกาชา/อัปเกรดป้อม) กันเคสที่ state.money ขึ้นเร็วกว่าที่ server ยืนยันจริงชั่วขณะ
    confirmedMoney: 100,
    confirmedDiamonds: 0,

    towerInventory: {},
    totalPlayTime: 0,
    unrecordedPlayTime: 0,
    totalZombiesKilled: 0,

    wave: 1,
    waveStarting: false,
    waveCompleting: false,
    wavePrepping: false,
    spawnTimer: null,
    spawnQueue: [],
    spawnElapsed: 0,
    lastWaveRewards: null,
    lastWaveDefeat: null,

    // ROADMAP.md หัวข้อ 1 เฟซ 2 — เก็บ preview เวฟถัดไปที่ได้จาก /wave/complete (field `nextWavePreview`,
    // ทำไว้แล้วในเฟซ 1) ไว้แสดงตอน wavePrepping เป็น true เป็นแค่ข้อมูลชั่วคราวสำหรับ UI เท่านั้น
    // ไม่ต้อง sync/persist ที่ไหน (ได้ค่าใหม่ทุกครั้งที่จบเวฟอยู่แล้ว)
    nextWavePreview: [],
    challengeSession: null,
    waveBoss: null,
    waveTowerDeaths: 0,
    zombiesTotalThisWave: 0,
    zombiesPendingSpawn: 0,
    waveTimeLeft: WAVE_TIME_LIMIT,
    overtime: false,

    selectingTower: false,
    selectedTowerType: "normal",
    selectedTower: null,
    pendingSlot: null,
    sellConfirmMode: false,

    towers: [],
    zombies: [],
    bullets: [],
    zombieProjectiles: [],

    buildSlots: buildSlotLayout(),
    get towerLimit() { return getTowerLimit(this.challengeSession, this.buildSlots.length); },
    effects: { particles: [], rings: [], shake: 0, blood: [], stains: [], damage: [] },
  };
}

const campaignField = createField();
export let state = campaignField;

export function useChallengeField(active) {
  const modalOpen = state.modalOpen;
  state = active ? createField() : campaignField;
  state.modalOpen = modalOpen;
  state.lastTime = performance.now();
}

// ===== MAP / AREA CONFIG (ค่าคงที่ ขึ้นกับขนาด canvas) =====
export function makeMapConfig(canvas) {
  return {
    WANDER_MIN_X: 40,
    WANDER_MAX_X: canvas.width - 40,
    WANDER_MIN_Y: 320,
    WANDER_MAX_Y: canvas.height - 40,
  };
}

export function buildSlotLayout() {
  const slots = [];
  const startX = 60;
  const gapX = 70;
  const rowY = [640, 720];
  let index = 0;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      slots.push({ index, x: startX + c * gapX, y: rowY[r], occupied: false, towerRef: null });
      index++;
    }
  }
  return slots;
}
