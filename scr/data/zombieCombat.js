// Shared by the combat entity and preparation intelligence. These are
// configured attack parameters, not an estimate of effective DPS.
export function zombieAttackProfile(attackMode) {
  return {
    range: attackMode === "melee" ? 40 : attackMode === "ranged" ? 160 : 170,
    cooldown: attackMode === "lightning" ? 2.1 : attackMode === "ranged" ? 1.5 : 0.5,
  };
}
