// src/data/towerTypes.js
// รื้อค่าป้อมใหม่ทั้งหมดสำหรับบาลานซ์แบบ hardcore (ดู GAME_DESIGN.md)
//
// เดิม: ราคาป้อมกระโดดจาก 25 ไปถึง 350,000,000,000 (เกิน Number.MAX_SAFE_INTEGER ของ JS ด้วยซ้ำ)
// ไม่ match กับตารางรางวัลที่ให้หลักสิบ-หลักพันต่อเวฟเลย ทำให้ป้อมท้ายๆ แทบเป็นไปไม่ได้จะซื้อจริง
// ใหม่: สเกล 20-9,500 เงิน / 25-450 เพชร ตามทันเงินที่หาได้จริงต่อเวฟ (ดู waveConfig.REWARD_CONFIG)
// และให้แต่ละป้อมมี "งาน" ของตัวเองชัดเจน ไม่มีตัวเทพตัวเดียวที่คุ้มกว่าทุกตัวในทุกสถานการณ์:
//   normal/soldier    generalist ราคาถูก ใช้ตั้งฐานช่วงแรก
//   rapid/vanguard    ยิงไวมาก ดาเมจ/นัดต่ำ — งานคือฆ่า swarm_fast ที่วิ่งเร็ว เลือดบาง
//   soldier/crusher   ดาเมจ/นัดสูง — งานคือเจาะเกราะ armored_ground (ดูกลไก armor ใน Bullet.js)
//   sharpshooter1/2   ยิงอากาศเท่านั้น ดาเมจสูง ระยะไกล
//   lightning/storm   สายฟ้าลูกโซ่ — กวาดหลายตัวพร้อมกัน แต่เจาะเกราะได้แค่ครึ่งเดียว
//   executioner       โบนัสดาเมจ 2 เท่าใส่ศัตรู HP เหลือ ≤20% — เก่งปิดจ๊อบบอส
//   healer            ซัพพอร์ตล้วน ไม่มีดาเมจ
//   diamond_cannon/pomegranate_storm  เพชรล้วน ของแรงปลายเกม

export const MAX_TOWER_LEVEL = 15;

// ===== BASE DEFINITIONS =====
const BASE_TOWERS = {
  normal: {
    cost: 20, range: 140, cooldown: 0.9, damage: 7, hp: 90,
    color: "#DFF3FF", target: "ground", rarity: 100,
  },
  rapid: {
    cost: 55, range: 115, cooldown: 0.22, damage: 3.5, hp: 70,
    critChance: 0.12, critDamage: 1.8, color: "lime", target: "both", rarity: 40,
  },
  diamond_cannon: {
    cost: 0, diamondCost: 35, range: 160, cooldown: 2.0, damage: 190, hp: 700,
    color: "#4D9BFF", target: "both", maxLevel: 5, rarity: 30,
  },
  soldier: {
    cost: 90, range: 105, cooldown: 1.7, damage: 20, hp: 220,
    color: "#A50303", target: "ground", rarity: 25,
  },
  // v3 หมายเหตุ (ใช้กับป้อม "เฉพาะทาง" เจาะจงเป้าหมายทุกตัวด้านล่าง: sharpshooter1/2, executioner, storm):
  // จำลองการต่อสู้จริงพบ pattern ที่ลึกกว่าที่คิด — ป้อมที่ตีได้แค่ประเภทเดียว (air-only เช่น sharpshooter/
  // executioner) จะ "คุ้มค่าน้อยกว่า" ป้อม target:"both" เสมอ ถ้า DPS รวมยังน้อยกว่าหรือเท่ากับป้อม both
  // ตัวนั้น เพราะป้อม both ใช้ประโยชน์ได้เต็มทุกช่วงเวลา ในขณะที่ป้อม air-only ไม่ทำอะไรเลยตอนไม่มีศัตรูอากาศ
  // ในระยะ — ทดสอบแล้วแม้แต่ตอนเวฟหนักอากาศล้วนๆ ป้อม air-only ที่ DPS ต่ำกว่า vanguard(ป้อม both DPS
  // สูงสุด) ก็ยังแพ้ vanguard-stack ล้วนๆ อยู่ดี เพราะเลขคณิตง่ายๆ: สลับช่องจากป้อม DPS สูงกว่าไปป้อม DPS
  // ต่ำกว่าคือขาดทุนเสมอไม่ว่าเป้าหมายจะตรงสเปคแค่ไหน ป้อมเฉพาะทางกลุ่มนี้เลยต้องมี DPS "สูงกว่า" ป้อม both
  // ตัวแรงสุดจริงๆ (ไม่ใช่แค่ใกล้เคียง) ถึงจะคุ้มที่จะเสียความยืดหยุ่นไป — ปรับ dmg/cd ของทั้ง 4 ตัวขึ้นให้ maxDPS
  // อยู่แถว 100-230 (จากเดิม 40-99) แต่ยังต่ำกว่า vanguard(275) เล็กน้อยเพื่อรักษาสถานะ "ป้อม all-around
  // แรงสุด" ของ vanguard ไว้ — นี่คือจุดที่ปรับได้ "ระดับหนึ่ง" ด้วยตัวเลขเฉยๆ ถ้าอยากให้ป้อมเฉพาะทางกลุ่มนี้ชนะ
  // vanguard-stack ได้จริงในทุกฉาก (ไม่ใช่แค่ดีขึ้น) จะต้องดัน DPS ให้เกิน vanguard ไปเลย หรือลด target ของ
  // vanguard จาก "both" เป็น "ground" (เปลี่ยนบทบาทป้อมตัวนี้ทั้งยวง) — เป็นการตัดสินใจเชิงดีไซน์ที่ใหญ่กว่าการจูน
  // เลข บอกได้ถ้าอยากให้ดันไปทางนั้นต่อ
  sharpshooter1: {
    cost: 220, range: 230, cooldown: 0.85, damage: 50, hp: 110,
    color: "orange", target: "air", rarity: 30,
  },
  gunner: {
    cost: 380, range: 135, cooldown: 0.6, damage: 24, hp: 260,
    color: "#4fd1c5", target: "ground", rarity: 25,
  },
  lightning: {
    cost: 650, range: 160, cooldown: 1.1, damage: 16, hp: 300,
    color: "#88f", target: "both", chainCount: 3, chainRange: 150, chainDecay: 0.75, rarity: 15,
  },
  healer: {
    cost: 0, diamondCost: 25, range: 220, cooldown: 2.2, damage: 0, hp: 500,
    color: "#3cff9e", target: "tower", healPercent: 0.045, healCount: 2, maxLevel: 5, rarity: 40,
  },
  sharpshooter2: {
    cost: 1400, range: 250, cooldown: 0.72, damage: 88, hp: 300,
    color: "orange", target: "air", rarity: 10,
  },
  // v3 หมายเหตุ: จำลองการต่อสู้จริง (ไม่ใช่แค่คำนวณ HP รวม) พบว่า crusher เดิม (dmg130/cd1.9/range95)
  // ทำ DPS รวมได้แค่ ~120 เทียบ vanguard maxed ~275 — ต่ำกว่ามากจนถึงขั้นว่า "สลับ vanguard 2 ช่องเป็น
  // crusher" ทำให้ผลลัพธ์ "แย่ลง" ในทุกกรณีที่เทส แม้แต่เวฟที่มี armored_ground เต็มๆ ก็ตาม (เพราะ DPS รวมที่เสียไป
  // จากการถอด vanguard ออก 2 ตัว มากกว่าที่ crusher ได้เปรียบเรื่องเจาะเกราะ) แปลว่า crusher เป็น "กับดัก" ที่เลือก
  // แล้วแย่กว่าเดิมเสมอ ไม่ใช่ตัวเลือกที่คุ้มค่าจริงตอนเจอเกราะแบบที่ตั้งใจ ปรับ dmg/cd/range ขึ้นให้ DPS รวม
  // ขยับเป็น ~226 (ยังต่ำกว่า vanguard อยู่ เพื่อให้ vanguard ยังเป็นป้อม all-around แรงสุดเหมือนเดิม) แต่ตอนนี้
  // ทดสอบแล้วสลับ 2 ช่องเป็น crusher ตอนเจอเวฟเกราะหนักๆ ช่วยจริง (ชนะเพิ่มขึ้นแทนที่จะแย่ลง)
  crusher: {
    cost: 2200, range: 120, cooldown: 1.2, damage: 155, hp: 500,
    color: "#ff6b6b", target: "ground", rarity: 12,
  },
  storm: {
    cost: 5200, range: 210, cooldown: 0.8, damage: 70, hp: 900,
    color: "#667cff", target: "both", chainCount: 4, chainRange: 200, chainDecay: 0.7, rarity: 6,
  },
  executioner: {
    cost: 7800, range: 270, cooldown: 0.8, damage: 105, hp: 700,
    color: "#ff9f43", target: "air", executeBonus: 1.0, rarity: 5,
  },
  vanguard: {
    cost: 9500, range: 165, cooldown: 0.14, damage: 22, hp: 1000,
    color: "#e84393", target: "both", rarity: 4,
  },
  // v2 หมายเหตุ: damage เดิม 2600 ทำให้ DPS ตอนแม็กซ์เลเวล (single-target ~6,178 / full-chain ~15,542)
  // แรงกว่า diamond_cannon แม็กซ์เลเวล (~238.7 DPS) ถึง 26-65 เท่า ทั้งที่แพงกว่ากันแค่ ~22 เท่า (คิดจาก
  // เพชรรวมที่ต้องใช้ทั้งสุ่ม+อัพเกรดจนแม็กซ์) ต่างจากป้อมคู่ diamond ตัวอื่นในเกมเยอะเกินไป
  // ลดเหลือ 1300 (ครึ่งเดียว) ให้ยังเป็นป้อมแรงที่สุดในเกมชัดเจน (~12x/~33x diamond_cannon แม็กซ์เลเวล)
  // สมกับหายากที่สุด (rarity 3/73 ในพูลเพชร) แต่ไม่หลุดสเกลจนป้อมเพชรตัวอื่นดูไร้ค่าไปเลย
  pomegranate_storm: {
    cost: 0, diamondCost: 450, range: 230, cooldown: 2.0, damage: 1300, hp: 4000,
    color: "#FF0606", target: "both", maxLevel: 10,
    chainCount: 5, chainRange: 240, chainDecay: 0.65, rarity: 3,
  },

  // ===== ROADMAP.md หัวข้อ 7 — ป้อมใหม่ 8 ตัว (เฟซ 1) =====
  // แต่ละตัวออกแบบให้มี "งาน" ที่ป้อมเดิม 22 ตัวยังไม่มีคนทำ ไม่ใช่แค่เวอร์ชัน "แรงกว่า" ของของเดิม
  // (ผลจำลองการต่อสู้จริง + เหตุผลเจาะจงแต่ละตัว ดู GAME_DESIGN.md หัวข้อ v4)
  //   sentinel       "both" ราคาถูกสุดรองจาก rapid — เลือด/ราคาสูงกว่าป้อมทุกตัวมาก ดาเมจต่ำมากตั้งใจ
  //                  ผลทดสอบจริง (devtools/topic7_validation.js): ใช้แทน rapid ได้ตั้งแต่ ~เวฟ20 ป้อมตาย
  //                  น้อยกว่าเพราะ HP สูงกว่ามาก (แลกดาเมจดิบที่ต่ำกว่า) แต่ถ้าเอาไปแทนป้อม DPS สูงในทีมที่
  //                  แข็งอยู่แล้ว (เช่นแทน vanguard บางช่อง) กลับช้าลง/ป้อมตายมากขึ้น เพราะดาเมจรวมทีมหายไป
  //                  เยอะเกินกว่าที่ความอึดจะชดเชยทัน — เป็นตัวเลือกต้น-กลางเกม ไม่ใช่ของเสริมทีม endgame
  //   coil            สายฟ้าลูกโซ่ราคาประหยัด — เติมช่องว่างก่อน lightning(650) จะซื้อไหวไซร์
  //   flak            ยิงอากาศไวมาก ดาเมจ/นัดสูงกว่า sharpshooter1 (แพงกว่าควรแรงกว่าจริง) เติมช่องว่างราคา
  //                  ระหว่าง sharpshooter1(220)-sharpshooter2(1400) โดนเกราะหนักเข้าก็ยังแย่กว่าสายดาเมจ/นัด
  //                  สูงเหมือนกันหมด (ดู air_gunship ด้านล่าง) เป็นเรื่องปกติของป้อมดาเมจ/นัดต่ำทุกตัว ไม่ใช่จุดอ่อนเฉพาะ
  //   cryo           ดาเมจต่ำ แต่ทุกนัดที่โดนทำให้ช้าลงชั่วคราว (ใช้ speedMult/recoverSpeed เดิมของ Zombie.js
  //                  ไม่ใช่กลไกใหม่ — สโลว์จะฟื้นเองถ้าไม่โดนซ้ำ)
  //   artillery      ระยะไกล+ดาเมจ/นัดสูง เฉพาะพื้นดิน — ป้อมเดียวที่ระยะยิงถึง siege_ground ที่หยุดยิงไกลเกิน
  //                  ระยะป้อมเจาะเกราะตัวอื่น (soldier/crusher)
  //   seismic        นัดเดียวดาเมจมหาศาล คูลดาวน์ยาวมาก — จัดการ brute_ground (ฟื้นเลือด) ได้ในไม่กี่นัดก่อน
  //                  ฟื้นทัน ตรงข้ามกับป้อมยิงไวที่โดนฟื้นตามทันเรื่อยๆ
  //   breacher       เวอร์ชันพื้นดินของ executioner (executeBonus ใส่ศัตรู HP ≤20%) — executioner เดิมยิงได้
  //                  แต่อากาศ ไม่เคยมีป้อมช่วยปิดจ๊อบ boss_ground มาก่อน
  //   prism_cannon   เพชรล้วน ดาเมจ/นัดสูงมาก เจาะเกราะเต็ม (armorPierce) — เติมช่องว่างราคาเพชร 35→450 เดิม
  //                  ที่ห่างมาก งานคือกลุ่มป้อมเกราะหนา (siege_ground/gunship_air)
  sentinel: {
    cost: 150, range: 110, cooldown: 1.1, damage: 9, hp: 650,
    color: "#5b7fa6", target: "both", rarity: 36,
  },
  coil: {
    cost: 300, range: 130, cooldown: 1.3, damage: 13, hp: 240,
    color: "#7fd4ff", target: "both", chainCount: 2, chainRange: 110, chainDecay: 0.75, rarity: 22,
  },
  flak: {
    cost: 500, range: 175, cooldown: 0.24, damage: 16, hp: 200,
    color: "#ffcc66", target: "air", rarity: 19,
  },
  cryo: {
    cost: 750, range: 150, cooldown: 1.0, damage: 9, hp: 320,
    color: "#8fe9ff", target: "both", slowFactor: 0.4, rarity: 16,
  },
  artillery: {
    cost: 1800, range: 200, cooldown: 1.6, damage: 130, hp: 380,
    color: "#8a9a5b", target: "ground", rarity: 11,
  },
  seismic: {
    cost: 3800, range: 150, cooldown: 3.2, damage: 420, hp: 550,
    color: "#c47a3d", target: "both", rarity: 8,
  },
  breacher: {
    cost: 6800, range: 260, cooldown: 0.9, damage: 100, hp: 650,
    color: "#d94040", target: "ground", executeBonus: 1.0, rarity: 6,
  },
  prism_cannon: {
    cost: 0, diamondCost: 120, range: 190, cooldown: 1.8, damage: 480, hp: 900,
    color: "#c9a6ff", target: "both", maxLevel: 6, armorPierce: true, rarity: 8,
  },
};

// ===== EVOLVE OVERRIDES =====
// key = base type, value = { rarity, ...override } สำหรับตัว _evo1
// ค่าที่ไม่ระบุ = สืบทอดจาก base ทั้งหมด (evolve ไม่ต้องพิมพ์ stat ซ้ำ)
const EVOLVE_OVERRIDES = {
  normal: { rarity: 25, maxLevel: 30 },
  rapid: { rarity: 20, maxLevel: 30 },
  diamond_cannon: { maxLevel: 10 },
  soldier: { rarity: 15, maxLevel: 30 },
  sharpshooter1: { rarity: 20, maxLevel: 30 },
  gunner: { rarity: 18, maxLevel: 30 },
  lightning: { rarity: 10, maxLevel: 30 },
  sharpshooter2: { rarity: 8, maxLevel: 30 },
};

function buildTowerTypes() {
  const result = {};
  for (const [key, cfg] of Object.entries(BASE_TOWERS)) {
    result[key] = { ...cfg };
    const evo = EVOLVE_OVERRIDES[key];
    if (evo) {
      result[`${key}_evo1`] = {
        ...cfg, ...evo,
        damage: Math.round(cfg.damage * 1.15 * 100) / 100,
        hp: Math.round(cfg.hp * 1.15 * 100) / 100,
      };
    }
  }
  return result;
}

export const TOWER_TYPES = buildTowerTypes();

export const TOWER_MUZZLE = {
  normal: () => ({ x: 14, y: 0, r: 2.2 }),
  rapid: () => ({ x: 30, y: 0, r: 2.0 }),
  gunner: () => ({ x: 22, y: 0, r: 2.8 }),
  sharpshooter: () => ({ x: 26, y: 0, r: 1.6 }),
  crusher: () => ({ x: 20, y: 0, r: 2.0 }),
  diamond_cannon: () => ({ x: 22, y: 0, r: 3.2 }),
  soldier: () => ({ x: 0, y: 0, r: 2.5 }),
  lightning: () => ({ x: 0, y: 0, r: 3.0 }),
  storm: () => ({ x: 0, y: 0, r: 3.2 }),
  executioner: () => ({ x: 0, y: 0, r: 2.4 }),
  vanguard: () => ({ x: 0, y: 0, r: 1.8 }),
  pomegranate_storm: () => ({ x: 0, y: 0, r: 3.6 }),
  sentinel: () => ({ x: 12, y: 0, r: 2.0 }),
  coil: () => ({ x: 0, y: 0, r: 2.6 }),
  flak: () => ({ x: 24, y: 0, r: 2.0 }),
  cryo: () => ({ x: 18, y: 0, r: 2.8 }),
  artillery: () => ({ x: 26, y: 0, r: 2.4 }),
  seismic: () => ({ x: 0, y: 0, r: 3.4 }),
  breacher: () => ({ x: 28, y: 0, r: 2.2 }),
  prism_cannon: () => ({ x: 0, y: 0, r: 3.0 }),
};

export function canAttackAir(type) {
  const target = TOWER_TYPES[type]?.target;
  return target === "both" || target === "air";
}
