import { expToNextLevel } from "../systems/waveScaling.js";

const ranks = [
  { level: 1, name: "พลทหาร", insignia: "private" },
  { level: 2, name: "สิบตรี", insignia: "lance-corporal" },
  { level: 6, name: "สิบโท", insignia: "corporal" },
  { level: 10, name: "สิบเอก", insignia: "sergeant" },
  { level: 16, name: "จ่าสิบเอก", insignia: "sergeant-major" },
  { level: 25, name: "ร้อยเอก", insignia: "captain" },
  { level: 35, name: "พันเอก", insignia: "colonel" },
  { level: 50, name: "ผู้บัญชาการฐาน", insignia: "commander" },
];

// Existing saves hold only their level and the EXP earned within it.
const capLevel = ranks[ranks.length - 1].level;
const expAtLevel = [0, 0];
for (let level = 1; level < capLevel; level++) {
  expAtLevel.push(expAtLevel[level] + expToNextLevel(level));
}

export function getPlayerRank({ level = 1, exp = 0 } = {}) {
  const savedLevel = Math.max(1, Math.min(capLevel, Math.trunc(level) || 1));
  const total = expAtLevel[savedLevel] + Math.max(0, Number(exp) || 0);
  const index = ranks.findLastIndex(rank => total >= expAtLevel[rank.level]);
  const rank = ranks[index];
  const next = ranks[index + 1];
  return {
    name: rank.name,
    insignia: rank.insignia,
    nextName: next?.name,
    progress: next ? (total - expAtLevel[rank.level]) / (expAtLevel[next.level] - expAtLevel[rank.level]) : 1,
  };
}
