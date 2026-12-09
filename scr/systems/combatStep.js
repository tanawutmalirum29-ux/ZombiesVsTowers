import { state } from "../core/state.js";

export function updateZombies(dt) {
  for (const z of state.zombies) {
    if (z.dead || z.hp <= 0) continue;
    if (z.isBoss) {
      if (z.bossPhase === 1 && z.hp <= z.maxHp * 0.5) {
        z.bossPhase = 2;
        z.speedMult = 1.25;
        z.updateSpeed();
      } else if (z.bossPhase === 2 && z.hp <= z.maxHp * 0.2) {
        z.bossPhase = 3;
        z.speedMult = 1.5;
        z.updateSpeed();
        z.attackDamage *= 1.3;
      }
    }

    z.update(dt);
  }
}

export function updateProjectiles(dt) {
  for (const group of [state.zombieProjectiles, state.bullets]) {
    for (let i = group.length - 1; i >= 0; i--) {
      const projectile = group[i];
      // An attack event may occur partway through this simulation step. Its new
      // projectile has only existed for the remaining time, not the entire dt.
      const step = projectile.spawnRemainder ?? dt;
      delete projectile.spawnRemainder;
      projectile.update(step);
      if (projectile.hit) group.splice(i, 1);
    }
  }
}
