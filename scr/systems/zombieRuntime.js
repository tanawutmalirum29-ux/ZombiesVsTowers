// src/systems/zombieRuntime.js
import { state } from "../core/state.js";
import { canvasRef } from "../core/canvasRef.js";
import { playerData, savePlayerData } from "./playerData.js";
import { updateUI } from "../ui/hud.js";
import { spawnDamage, addExp } from "./damageSystem.js";
import { calcExpFromReward } from "./waveScaling.js";
import { showFieldLoot } from "../ui/fieldLoot.js";
import { api } from "./api.js";
import { playSFX } from "./soundSystem.js";
import { spawnDeathBurst } from "./vfxSystem.js";
import { addZombieDeath, drawZombieDeaths } from "../render/zombieDeaths.js";
import { equippedZombieSkin, zombieTypeOf } from "../render/zombieSkins/index.js";

// ซอมบี้ที่มาจากเวฟจริงมี groupIndex ผูกกับ active_wave ฝั่ง server — ยิง /wave/kill ไปขอเครดิต
// เงิน/เพชร/exp จริงทันที (server เป็นคนสุ่ม/คำนวณให้ ไม่ใช่ client เดาเอง) แล้วค่อยโชว์ popup
// ตามตัวเลขจริงที่ server ยืนยันกลับมา ไม่ใช่ preview ที่อาจไม่ตรงกับที่ได้จริงอีกต่อไป
async function creditRealKill(z) {
  const field = state;
  const run = field.waveRunId;
  let result;
  try {
    result = await api.killZombie(z.groupIndex);
  } catch (err) {
    console.error("[kill] ขอเครดิตเงินไม่สำเร็จ:", err.message);
    // ไม่ต้องกังวลว่าเงินจะหาย — /wave/complete จะเก็บตกให้ตอนจบเวฟ (ดูหมายเหตุใน backend/routes/wave.js)
    return;
  }

  if (state !== field || field.waveRunId !== run || ["all_down", "retreated", "timeout"].includes(field.waveOutcome)) return;
  state.money = result.state.money;
  state.confirmedMoney = result.state.money;
  state.diamonds = result.state.diamonds;
  state.confirmedDiamonds = result.state.diamonds;
  if (!state.challengeSession) {
    playerData.level = result.state.playerData.level;
    playerData.exp = result.state.playerData.exp;
    playerData.totalMoneyEarned = result.state.playerData.totalMoneyEarned;
    savePlayerData();
  }

  showFieldLoot(z.x, z.y, result.rewardMoney, result.rewardDiamonds);
  if (result.rewardExp) spawnDamage(z.x, z.y - (result.rewardDiamonds ? 43 : 22), `+${result.rewardExp} EXP`, "exp");

  updateUI();
}

// ซอมบี้ที่มาจาก dev tool (ไม่มี groupIndex เพราะไม่ได้ผูกกับ active_wave จริงบน server)
// ให้คงพฤติกรรมเดิมไว้ (คำนวณ/โชว์เฉพาะฝั่ง client) เพราะเป็นแค่เครื่องมือทดสอบ ไม่ใช่เศรษฐกิจจริง
function creditDevOnlyKill(z) {
  state.money += z.reward;
  state.confirmedMoney = state.money;
  playerData.totalMoneyEarned += z.reward;

  const expGain = calcExpFromReward(z.reward, z.isBoss);
  addExp(expGain);
  showFieldLoot(z.x, z.y, z.reward, 0);
  spawnDamage(z.x, z.y - 22, `+${expGain} EXP`, "exp");
}

export function drawZombiesLayer() {
  const { ctx } = canvasRef;
  const living = state.zombies.filter(z => !z.dead && z.hp > 0).sort((a, b) => a.y - b.y);
  for (const layer of ["ground", "air"]) {
    drawZombieDeaths(ctx, state.effects.zombieDeaths, layer === "air");
    for (const z of living) if (z.moveType === layer) z.draw(ctx);
  }
}

export function resolveZombieDeaths() {
  let changed = false;
  for (let i = state.zombies.length - 1; i >= 0; i--) {
    const z = state.zombies[i];
    if (!z.dead && z.hp > 0) continue;
    state.zombies.splice(i, 1);
    changed = true;
    if (z.dead) continue;
    z.dead = true;
    const type = zombieTypeOf(z);
    addZombieDeath(state.effects.zombieDeaths, z, type, equippedZombieSkin(type));
    playSFX(z.isBoss ? "boss" : "death");
    spawnDeathBurst(z.x, z.y, z.defeatColor ?? (z.isBoss ? "#ffb000" : "#d84a4a"), !!z.isBoss);
    state.totalZombiesKilled++;
    if (z.groupIndex !== null && z.groupIndex !== undefined) creditRealKill(z);
    else creditDevOnlyKill(z);
  }
  if (changed) updateUI();
}
