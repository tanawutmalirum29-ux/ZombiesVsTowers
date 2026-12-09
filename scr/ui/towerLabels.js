import { icon } from "./gameIcons.js";

const TOWER_NAME = {
  normal: "ป้อมพื้นฐาน", rapid: "ป้อมยิงเร็ว", soldier: "ทหาร", gunner: "มือปืน",
  sharpshooter1: "มือซุ่มยิง I", sharpshooter2: "มือซุ่มยิง II", lightning: "สายฟ้า", crusher: "ทำลายเกราะ",
  storm: "พายุ", executioner: "เพชฌฆาต", vanguard: "แนวหน้า", diamond_cannon: "ปืนใหญ่เพชร",
  healer: "ผู้เยียวยา", pomegranate_storm: "พายุทับทิม", sentinel: "Sentinel", coil: "Coil",
  flak: "Flak", cryo: "Cryo", artillery: "ปืนใหญ่", seismic: "Seismic", breacher: "Breacher",
  prism_cannon: "Prism Cannon",
};

export function towerName(type) {
  const [base, evolution] = type.split("_evo");
  const name = TOWER_NAME[base] || base.replaceAll("_", " ");
  return evolution ? name + " Evo " + evolution : name;
}

export const targetLabel = { ground: "พื้นดิน", air: "อากาศ", both: "พื้นดินและอากาศ", tower: "ป้อมร่วมทีม" };

export function targetCoverage(type) {
  const symbols = type === "both" ? ["ground", "air"] : [type === "tower" ? "heal" : type];
  return `<span class="target-coverage" role="img" aria-label="${targetLabel[type]}" title="${targetLabel[type]}">${symbols.map(icon).join("")}</span>`;
}

const TOWER_ROLE = {
  normal: ['ป้อมพื้นฐาน', 'ใช้งานได้ทั่วไป'], rapid: ['ยิงเร็ว', 'ฝูงตัวบาง / ศัตรูเคลื่อนที่เร็ว'],
  soldier: ['เจาะเกราะ', 'ศัตรูพื้นดินตัวถึก'], gunner: ['โจมตีหนัก', 'ศัตรูพื้นดิน'],
  sharpshooter1: ['ต่อต้านอากาศ', 'ศัตรูบิน'], sharpshooter2: ['ต่อต้านอากาศหนัก', 'ศัตรูบินตัวถึก'],
  lightning: ['สายฟ้าลูกโซ่', 'ศัตรูหลายตัว'], storm: ['กวาดฝูง', 'ศัตรูหลายตัวจำนวนมาก'],
  executioner: ['ปิดงาน', 'ศัตรูเลือดใกล้หมด'], vanguard: ['ยิงเร็วรอบด้าน', 'สถานการณ์ทั่วไป'],
  healer: ['ซัพพอร์ต', 'รักษา HP / ช่วยเติมหลอดฟื้น'], diamond_cannon: ['ปืนใหญ่เพชร', 'ยิงพื้นและอากาศ / ยืนแนวหน้า'],
  pomegranate_storm: ['กวาดฝูง', 'สายฟ้าต่อเนื่องสูงสุด 4 เป้า'], sentinel: ['แทงค์', 'รับความเสียหาย'],
  coil: ['สายฟ้าประหยัด', 'ศัตรูหลายตัวช่วงต้นเกม'], flak: ['ยิงอากาศเร็ว', 'ฝูงศัตรูบิน'],
  cryo: ['แช่แข็ง', 'ชะลอศัตรู'], artillery: ['ปืนใหญ่ระยะไกล', 'ศัตรูพื้นดินระยะไกล'],
  seismic: ['โจมตีหนักมาก', 'ศัตรูตัวถึก'], breacher: ['ปิดงานภาคพื้น', 'บอส / ศัตรูเลือดต่ำ'],
  prism_cannon: ['เจาะเกราะ', 'ศัตรูเกราะหนา']
};

export function roleInfo(type) {
  const base = type.replace(/_evo\d+$/, '');
  return TOWER_ROLE[base] || ['ป้อมเฉพาะทาง', 'ดูค่าสถานะก่อนวาง'];
}
