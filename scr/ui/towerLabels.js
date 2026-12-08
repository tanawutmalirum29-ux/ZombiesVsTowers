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
