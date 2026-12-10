import { BRUTE_POISON } from "../data/zombieCombat.js";

const tau = 2 * Math.PI;
const burstSeconds = .52;

function blob(ctx, x, y, rx, ry, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, tau);
  ctx.fill();
}

// One hand-shaped puddle in unit coordinates, rotated per impact. Scalloped
// edges, pooled fluid and bursting surface bubbles keep it distinct from a range ring.
function puddleOutline(ctx) {
  ctx.beginPath();
  ctx.moveTo(-.96, -.14);
  ctx.bezierCurveTo(-1.06, -.45, -.69, -.46, -.65, -.65);
  ctx.bezierCurveTo(-.61, -.96, -.35, -.79, -.17, -.92);
  ctx.bezierCurveTo(.10, -1.08, .20, -.77, .44, -.82);
  ctx.bezierCurveTo(.76, -.91, .68, -.54, .86, -.43);
  ctx.bezierCurveTo(1.10, -.28, .85, -.07, .95, .15);
  ctx.bezierCurveTo(1.04, .42, .73, .41, .66, .63);
  ctx.bezierCurveTo(.53, .96, .28, .77, .08, .93);
  ctx.bezierCurveTo(-.16, 1.05, -.30, .79, -.54, .78);
  ctx.bezierCurveTo(-.84, .77, -.65, .49, -.87, .36);
  ctx.bezierCurveTo(-1.07, .22, -.85, .02, -.96, -.14);
  ctx.closePath();
}

export function drawPoisonPools(ctx, pools, lead = 0) {
  for (const pool of pools) {
    const age = pool.age + lead;
    if (age >= BRUTE_POISON.poolSeconds) continue;
    const seed = pool.x * .13 + pool.y * .07;
    const bloom = Math.min(1, .51 + age * 2.8);
    const r = BRUTE_POISON.radius * bloom;
    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.rotate(seed % tau);
    ctx.scale(r, r);
    ctx.globalAlpha *= Math.min(1, (BRUTE_POISON.poolSeconds - age) / .40);
    puddleOutline(ctx);
    const acid = ctx.createRadialGradient(-.13, -.16, .06, 0, 0, 1);
    acid.addColorStop(0, "#759435ac");
    acid.addColorStop(.68, "#4d802dbd");
    acid.addColorStop(.91, "#9bbd46d8");
    acid.addColorStop(1, "#2f4727ca");
    ctx.fillStyle = acid;
    ctx.fill();
    ctx.strokeStyle = "#263d20";
    ctx.lineWidth = .034;
    ctx.stroke();
    ctx.strokeStyle = "#c3d965b9";
    ctx.lineWidth = .013;
    ctx.stroke();

    // Thin films gather along the outer lobes, with dark vents in the middle.
    ctx.lineCap = "round";
    ctx.strokeStyle = "#d0e88b99"; ctx.lineWidth = .019;
    ctx.beginPath(); ctx.moveTo(-.85, -.17); ctx.bezierCurveTo(-.90, -.34, -.66, -.34, -.58, -.56);
    ctx.moveTo(.12, .79); ctx.quadraticCurveTo(.28, .65, .43, .71); ctx.stroke();
    ctx.strokeStyle = "#385927a0"; ctx.lineWidth = .033;
    ctx.beginPath(); ctx.moveTo(-.36, .19); ctx.bezierCurveTo(-.18, .03, .06, .29, .28, .05); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.41;
      const x = Math.cos(angle) * .92, y = Math.sin(angle) * .92;
      blob(ctx, x, y, .044, .033, "#405b2a");
      blob(ctx, x, y - .006, .035, .024, "#a1c255");
    }

    for (let i = 0; i < 9; i++) {
      const angle = i * 2.40;
      const dist = .23 + .50 * ((i * .41) % 1);
      const x = Math.cos(angle) * dist, y = Math.sin(angle) * dist;
      const t = (age * .9 + i * .31) % 1;
      const size = .028 + .038 * t;
      blob(ctx, x, y, size * 1.55, size * .76, "#385b26bb");
      if (t < .78) {
        blob(ctx, x, y - size * .48, size, size * .81, "#accd59");
        blob(ctx, x - size * .25, y - size * .72, size * .29, size * .18, "#edffab");
      } else {
        ctx.strokeStyle = "#c6e3849c"; ctx.lineWidth = .009;
        ctx.beginPath(); ctx.ellipse(x, y, size * 1.8, size * .84, 0, 0, tau); ctx.stroke();
      }
    }
    ctx.restore();
  }
}

export function drawPoisonBursts(ctx, pools, lead = 0) {
  for (const pool of pools) {
    const t = (pool.age + lead) / burstSeconds;
    if (t >= 1) continue;
    const travel = 1 - (1 - t) ** 2;
    const phase = (pool.x + pool.y) % tau;
    ctx.save();
    ctx.translate(pool.x, pool.y);
    ctx.globalAlpha *= 1 - t * t;
    const front = 10 + (BRUTE_POISON.radius - 10) * travel;
    ctx.strokeStyle = "#dbff94";
    ctx.lineWidth = 3.2 * (1 - t) + .6;
    ctx.beginPath(); ctx.arc(0, 0, front, 0, tau); ctx.stroke();
    // A cloud rolls out beneath the flying droplets, thinning as the fluid lands.
    ctx.save();
    ctx.globalAlpha *= .8 * (1 - t);
    for (let i = 0; i < 7; i++) {
      const a = phase + i * tau / 7;
      const spread = 7 + 19 * travel;
      const x = Math.cos(a) * spread, y = Math.sin(a) * spread * .76 - 17 * travel;
      const puff = 6 + (i % 3) + 6 * Math.sin(Math.PI * t);
      blob(ctx, x, y, puff, puff * .9, "#52792e");
      blob(ctx, x - 1, y - 2, puff * .8, puff * .7, "#b1cf5c");
    }
    ctx.restore();
    // Heavy globs arc out of the bright core and break up around the shock front.
    for (let i = 0; i < 12; i++) {
      const angle = phase + i * tau / 12;
      const distance = (12 + travel * (39 + (i * 7) % 18));
      const x = Math.cos(angle) * distance;
      const y = Math.sin(angle) * distance - 18 * Math.sin(Math.PI * t);
      const size = (4 + i % 4) * (1 - .67 * t);
      blob(ctx, x, y, size, size * .82, "#2f4528");
      blob(ctx, x, y - 1, size * .78, size * .66, pool.skin === "Songkran" && i % 3 === 0 ? "#72d7a6" : "#bed85d");
      blob(ctx, x - size * .18, y - size * .35, size * .24, size * .16, "#effab2");
    }
    if (t < .63) {
      const core = (1 - t / .63) * (17 + 27 * travel);
      ctx.fillStyle = "#e7fa9c";
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const a = i * tau / 20 + phase;
        const ray = core * (i % 2 ? .47 : 1.18);
        const x = Math.cos(a) * ray, y = Math.sin(a) * ray;
        if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      blob(ctx, 0, -1, core * .44, core * .39, "#fff9dc");
    }
    ctx.restore();
  }
}

// Local to the emplacement, so the slime and warning glyph remain legible
// as the barrel rotates. The HP plate is drawn in front of this layer.
export function drawPoisonedTower(ctx, tower, time) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = "#25452d"; ctx.lineWidth = 4.5;
  ctx.beginPath(); ctx.moveTo(-14, 8); ctx.quadraticCurveTo(-6, 15, 10, 9); ctx.stroke();
  ctx.strokeStyle = "#b2e158"; ctx.lineWidth = 2.3;
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    const t = (time * .85 + i / 3 + Math.abs(tower.x) * .015) % 1;
    const x = -15 + i * 11 + 1.6 * Math.sin(t * tau);
    const y = 9 - 20 * t;
    blob(ctx, x, y, 2.1 - t, 2.4 - t, "#a7e863");
  }
  ctx.translate(15, -14);
  ctx.fillStyle = "#223527"; ctx.strokeStyle = "#d6f78b"; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, tau); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#c4ef6f";
  ctx.beginPath(); ctx.moveTo(0, -4.8); ctx.quadraticCurveTo(-5.9, 1.7, -1.7, 3.6);
  ctx.quadraticCurveTo(4, 5.1, 3.2, .4); ctx.closePath(); ctx.fill();
  ctx.restore();
}
