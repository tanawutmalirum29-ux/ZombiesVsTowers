import { TOWER_TYPES } from "./towerTypes.js";

// src/data/gachaPools.js
// ปรับราคาให้ตามทันสเกลป้อม/เศรษฐกิจใหม่ (ดู src/data/towerTypes.js, waveConfig.js)
export const GACHA_POOLS = {
  money_basic: {
    currency: "money",
    cost: 25,
    towers: ["normal", "rapid", "soldier"],
  },
  money_mid: {
    currency: "money",
    cost: 300,
    towers: [
      "normal_evo1", "rapid_evo1", "soldier_evo1",
      "sharpshooter1", "gunner", "lightning", "sharpshooter2",
      // ROADMAP.md หัวข้อ 7 — ป้อมใหม่ราคา 150-750 อยู่ในช่วงพูลนี้ (220-1400)
      "sentinel", "coil", "flak", "cryo",
    ],
  },
  money_high: {
    currency: "money",
    cost: 2600,
    towers: [
      "sharpshooter1_evo1", "gunner_evo1", "lightning_evo1", "sharpshooter2_evo1",
      "crusher", "storm", "executioner", "vanguard",
      // ROADMAP.md หัวข้อ 7 — ป้อมใหม่ราคา 1800-6800 อยู่ในช่วงพูลนี้ (2200-9500)
      "artillery", "seismic", "breacher",
    ],
  },
  diamond: {
    currency: "diamond",
    cost: 40,
    towers: ["diamond_cannon", "healer", "prism_cannon", "pulse_relay", "pomegranate_storm", "barrier_relay"],
    unlockAfter: { diamond_cannon: 20, healer: 20, prism_cannon: 40, pulse_relay: 40, pomegranate_storm: 60, barrier_relay: 60 },
    weights: { diamond_cannon: 25, healer: 20, prism_cannon: 18, pulse_relay: 15, pomegranate_storm: 12, barrier_relay: 10 },
  },
  // ROADMAP.md หัวข้อ 7 — ตู้ใหม่ (นอกเหนือจากเติมป้อมใหม่ในตู้เก่าด้านบนแล้ว) รวมป้อมใหม่ที่เป็นสายเงินไว้ในที่
  // เดียว โดยสุ่มอิสระจากน้ำหนักของแต่ละตัว ไม่มีแต้มแลกหรือการเปลี่ยนผลตามประวัติการสุ่ม
  // ราคาตั้งอิงพูล money_high (2600) ลดลงมาเพราะพื้นของพูลนี้ (sentinel) อ่อนกว่าพื้นของ money_high มาก
  //
  frontier: {
    currency: "money",
    cost: 2000,
    weights: { artillery: 29, seismic: 22, breacher: 17 },
    towers: [
      "sentinel", "coil", "flak", "cryo",
      "artillery", "seismic", "breacher",
    ],
  },
};

// Shared by the purchase UI and local API. Ten coin draws cost nine singles.
export function poolRollCost(pool, amount) {
  return pool.cost * (pool.currency === "money" && amount === 10 ? 9 : amount);
}

// bestWave is the highest wave reached. Unlocks use the last wave actually cleared.
export function availablePool(key, bestWave) {
  if (!Object.hasOwn(GACHA_POOLS, key)) return null;
  const pool = GACHA_POOLS[key];
  // Validate the catalog before unlock filtering can hide a mistyped tower ID.
  poolDistribution(pool);
  if (!pool.unlockAfter) return pool;
  return { ...pool, towers: pool.towers.filter(type => bestWave - 1 >= pool.unlockAfter[type]) };
}

export function poolWeight(pool, type) {
  return pool.weights?.[type] ?? TOWER_TYPES[type].rarity;
}

// Both the odds display and paid draws must use a valid weighted distribution.
// A zero weight is allowed, but an empty/all-zero or malformed pool is closed.
export function poolDistribution(pool) {
  const invalid = () => new Error("ข้อมูลอัตราสุ่มของตู้นี้ไม่ถูกต้อง กรุณาลองใหม่หลังอัปเดตเกม");
  if (!Array.isArray(pool?.towers) || !pool.towers.length) throw invalid();
  const seen = new Set();
  const entries = pool.towers.map(type => {
    if (!Object.hasOwn(TOWER_TYPES, type) || seen.has(type)) throw invalid();
    seen.add(type);
    const weight = poolWeight(pool, type);
    if (!Number.isFinite(weight) || weight < 0) throw invalid();
    return { type, weight };
  });
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  if (!Number.isFinite(total) || total <= 0) throw invalid();
  return { entries, total };
}

export function poolChance(pool, type) {
  const { entries, total } = poolDistribution(pool);
  return (entries.find(entry => entry.type === type)?.weight ?? 0) / total * 100;
}
