import { TOWER_TYPES } from "./towerTypes.js";

// src/data/gachaPools.js
// ปรับราคาให้ตามทันสเกลป้อม/เศรษฐกิจใหม่ (ดู src/data/towerTypes.js, waveConfig.js)
export const GACHA_POOLS = {
  money_basic: {
    currency: "money",
    cost: 25,
    recruits: ["soldier", "rapid"],
    towers: ["normal", "rapid", "soldier"],
  },
  money_mid: {
    currency: "money",
    cost: 300,
    recruits: ["sharpshooter1", "gunner", "lightning", "sharpshooter2"],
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
    recruits: ["artillery", "crusher", "breacher", "executioner"],
    exchangeCost: 40,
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
    exchangeCost: 5,
    towers: ["diamond_cannon", "healer", "prism_cannon", "pomegranate_storm"],
    unlockAfter: { diamond_cannon: 20, healer: 20, prism_cannon: 40, pomegranate_storm: 60 },
    weights: { diamond_cannon: 35, healer: 30, prism_cannon: 20, pomegranate_storm: 15 },
  },
  // ROADMAP.md หัวข้อ 7 — ตู้ใหม่ (นอกเหนือจากเติมป้อมใหม่ในตู้เก่าด้านบนแล้ว) รวมป้อมใหม่ที่เป็นสายเงินไว้ในที่
  // เดียว ให้สุ่มเจาะจงได้ (การันตีว่าได้ป้อมจากรุ่นใหม่แน่ๆ 1 ตัว ถ่วงน้ำหนักด้วย rarity ของแต่ละตัวเอง)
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

// bestWave is the highest wave reached. Unlocks use the last wave actually cleared.
export function availablePool(key, bestWave) {
  if (!Object.hasOwn(GACHA_POOLS, key)) return null;
  const pool = GACHA_POOLS[key];
  if (!pool.unlockAfter) return pool;
  return { ...pool, towers: pool.towers.filter(type => bestWave - 1 >= pool.unlockAfter[type]) };
}

export function poolWeight(pool, type) {
  return pool.weights?.[type] ?? TOWER_TYPES[type].rarity;
}

export function poolChance(pool, type) {
  const total = pool.towers.reduce((sum, candidate) => sum + poolWeight(pool, candidate), 0);
  return pool.towers.includes(type) ? 100 * poolWeight(pool, type) / total : 0;
}
