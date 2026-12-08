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
    towers: [
      "diamond_cannon", "healer", "pomegranate_storm",
      // ROADMAP.md หัวข้อ 7 — เติมช่องว่างราคาเพชร 35→450 เดิม
      "prism_cannon",
    ],
  },
  // ROADMAP.md หัวข้อ 7 — ตู้ใหม่ (นอกเหนือจากเติมป้อมใหม่ในตู้เก่าด้านบนแล้ว) รวมป้อมใหม่ที่เป็นสายเงินไว้ในที่
  // เดียว ให้สุ่มเจาะจงได้ (การันตีว่าได้ป้อมจากรุ่นใหม่แน่ๆ 1 ตัว ถ่วงน้ำหนักด้วย rarity ของแต่ละตัวเอง)
  // ราคาตั้งอิงพูล money_high (2600) ลดลงมาเพราะพื้นของพูลนี้ (sentinel) อ่อนกว่าพื้นของ money_high มาก
  //
  // บั๊กเดิม: เคยใส่ prism_cannon (ป้อมเพชรล้วน diamondCost:120 อยู่ในพูล diamond อยู่แล้ว) ปนไว้ในพูลนี้
  // ทำให้สุ่มได้ป้อมเพชรระดับสูงด้วยเงินธรรมดาราคาถูกกว่ามาก ขัดกับที่ตั้งใจให้เป็นของสายเพชรโดยเฉพาะ
  // (ดูคอมเมนต์ในพูล diamond ด้านบน "เติมช่องว่างราคาเพชร 35→450") ตัดออกให้เหลือแต่ป้อมสายเงินล้วน
  frontier: {
    currency: "money",
    cost: 2000,
    towers: [
      "sentinel", "coil", "flak", "cryo",
      "artillery", "seismic", "breacher",
    ],
  },
};
