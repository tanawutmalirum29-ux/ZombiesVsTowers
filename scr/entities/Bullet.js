// src/entities/Bullet.js
import { state } from "../core/state.js";
import { spawnDamage } from "../systems/damageSystem.js";
import { spawnBlood } from "../systems/bloodSystem.js";
import { applyElectricEffect } from "./Zombie.js";
import { playSFX } from "../systems/soundSystem.js";
import { spawnImpact, spawnDeathBurst, addScreenShake } from "../systems/vfxSystem.js";

export class Bullet {
  constructor(x, y, target, damage, color, radius = 2.5, critChance = 0, critDamage = 2, executeBonus = 0, slowFactor = 0, armorPierce = false) {
    this.x = x; this.y = y;
    this.target = target;
    this.baseDamage = damage;
    this.damage = damage;
    this.speed = 420; // world units per second
    this.hit = false;
    this.color = color || "yellow";
    this.radius = radius;
    this.critChance = critChance;
    this.critDamage = critDamage;
    this.executeBonus = executeBonus; // ป้อม executioner: โบนัสดาเมจใส่ศัตรูเลือดต่ำ (ดูด้านล่าง)
    // ROADMAP.md หัวข้อ 7 เฟซ 1 — ป้อม cryo/prism_cannon: ดูการใช้ทั้งสองตัวนี้ใน update() ด้านล่าง
    this.slowFactor = slowFactor; // 0 = ไม่มีผล
    this.armorPierce = armorPierce;
    // Count only guaranteed damage while this homing shot is in flight.
    this.incomingDamage = this.afterArmor(damage);
    target.incomingDamage = (target.incomingDamage || 0) + this.incomingDamage;
  }

  afterArmor(damage) {
    return this.target.armor > 0 && !this.armorPierce ? Math.max(1, damage - this.target.armor) : damage;
  }

  finish() {
    this.target.incomingDamage = Math.max(0, this.target.incomingDamage - this.incomingDamage);
    this.hit = true;
  }

  update(dt) {
    if (this.hit) return;
    if (!state.zombies.includes(this.target)) { this.finish(); return; }

    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const dist = Math.hypot(dx, dy);
    const travel = this.speed * dt;
    if (dist > travel + 8) {
      this.x += (dx / dist) * travel;
      this.y += (dy / dist) * travel;
    } else {
      let finalDamage = this.damage;
      let isCrit = false;
      if (Math.random() < this.critChance) { finalDamage *= this.critDamage; isCrit = true; }

      // execute bonus: คิดก่อนหักเกราะ (โบนัส %เลือดต่ำ ควรช่วยเจาะเกราะได้ด้วยถึงจะใช้ปิดจ๊อบบอสได้จริง)
      if (this.executeBonus > 0 && this.target.hp / this.target.maxHp <= 0.2) {
        finalDamage *= (1 + this.executeBonus);
      }

      // armor: ลดดาเมจแบบ flat หลัง crit/execute (ให้คริทเป็นตัวเจาะเกราะจริงจัง สมกับ hardcore)
      // พื้นดาเมจขั้นต่ำ 1 กันป้อมอ่อนแอโดนเกราะบล็อกจนทำอะไรไม่ได้เลย
      // armorPierce (ป้อม prism_cannon): ข้ามการหักเกราะทั้งหมด
      finalDamage = this.afterArmor(finalDamage);

      this.target.hp -= finalDamage;
      playSFX(this.target.hp <= 0 ? "death" : "hit");
      spawnImpact(this.target.x, this.target.y, { color: isCrit ? "#ff00ff" : this.color, count: isCrit ? 10 : 5, speed: isCrit ? 58 : 38 });
      if (isCrit) addScreenShake(0.35);
      if (this.target.hp <= 0) spawnDeathBurst(this.target.x, this.target.y, this.color, !!this.target.isBoss);
      if (this.target.hp <= 0 && state.focusedZombie === this.target) state.focusedZombie = null;
      if (this.target.hp < 0) this.target.hp = 0;

      if (this.target.hp > 0) {
        spawnDamage(this.target.x, this.target.y, Math.floor(finalDamage), isCrit ? "crit" : "zombie");
        // ป้อม cryo: ทำให้ช้าลงชั่วคราว ใช้ speedMult/recoverSpeed เดิมที่ Zombie.js มีอยู่แล้ว (สำหรับช่วง
        // wander/กลับความเร็วปกติ) recoverSpeed=true จะให้ Zombie.update() ไล่ speedMult กลับไป 1 เองทีละนิด
        // ถ้าโดนย้ำอีกนัดก่อนฟื้นเต็ม จะใช้ Math.min กันไม่ให้ค่าที่ต่ำกว่าถูกดันขึ้นสูงกว่าโดยไม่ตั้งใจ
        if (this.slowFactor > 0) {
          this.target.speedMult = Math.min(this.target.speedMult, this.slowFactor);
          this.target.recoverSpeed = true;
        }
      }

      spawnBlood(this.target.x, this.target.y);
      this.finish();
    }
  }

  draw(ctx) {
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

export class LightningBullet {
  constructor(x, y, target, damage, cfg, color) {
    this.x = x; this.y = y;
    this.target = target;
    this.damage = damage;
    this.color = color || "#88f";
    this.life = 0.15;
    this.chainLeft = cfg.chainCount;
    this.chainRange = cfg.chainRange;
    this.chainDecay = cfg.chainDecay;
    this.chainType = target.type;
    this.hitTargets = [];
    this.hit = false;
    this.strikes = [];
    this.applyChain(target);
  }

  applyChain(target) {
    if (!target || this.chainLeft < 0) return;

    // chain lightning หักเกราะแค่ครึ่งเดียว (ไม่งั้นซอมบี้เกราะหนากลายเป็นด่านที่ป้อมสายชนโดนบล็อกสนิท
    // ทั้งที่จุดเด่นของสายชนคือกวาดหลายตัว ไม่ใช่เจาะเกราะ — งั้นก็ให้พอไหวแต่ไม่คุ้มสุด)
    let dmg = this.damage;
    if (target.armor > 0) dmg = Math.max(1, dmg - target.armor * 0.5);

    target.hp -= dmg;
    if (target.hp <= 0 && state.focusedZombie === target) state.focusedZombie = null;
    if (target.hp < 0) target.hp = 0;

    if (target.hp > 0) {
      spawnDamage(target.x, target.y, Math.floor(dmg), "zombie");
    }
    applyElectricEffect(target, this.color);
    if (target.hp < 0) target.hp = 0;

    this.hitTargets.push(target);
    this.strikes.push({ x1: this.x, y1: this.y, x2: target.x, y2: target.y });

    this.chainLeft--;
    this.damage *= this.chainDecay;

    let next = null;
    let minDist = Infinity;
    for (const z of state.zombies) {
      if (this.hitTargets.includes(z)) continue;
      if (z.hp <= 0) continue;
      if (z.type !== this.chainType) continue;
      const d = Math.hypot(z.x - target.x, z.y - target.y);
      if (d <= this.chainRange && d < minDist) { minDist = d; next = z; }
    }

    if (next) {
      this.x = target.x; this.y = target.y;
      this.applyChain(next);
    }
  }

  update(dt) {
    this.life -= dt;
    if (this.life <= 0) this.hit = true;
  }

  draw(ctx) {
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 3;
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 12;
    for (const s of this.strikes) {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      const steps = 6;
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const x = s.x1 + (s.x2 - s.x1) * t + (Math.random() - 0.5) * 10;
        const y = s.y1 + (s.y2 - s.y1) * t + (Math.random() - 0.5) * 10;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
}
