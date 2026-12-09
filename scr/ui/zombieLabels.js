import { icon } from "./gameIcons.js";

export const ATTACK_SYMBOL = { melee: "damage", ranged: "ranged", lightning: "bolt" };
export const attackLabel = { melee: "ประชิด", ranged: "ระยะไกล", lightning: "สายฟ้า" };
export const movementLabel = { ground: "พื้นดิน", air: "อากาศ" };

export function zombieTraits(type, mode) {
  return `<span class="enemy-traits" role="img" aria-label="${movementLabel[type]} · ${attackLabel[mode]}" title="${movementLabel[type]} · ${attackLabel[mode]}">${icon(type)}${icon(ATTACK_SYMBOL[mode])}</span>`;
}
