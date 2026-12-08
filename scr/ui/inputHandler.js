// scr/ui/inputHandler.js
import { state } from "../core/state.js";
import { openTowerInspect } from "./towerPopupUI.js";
import { openTowerPopup } from "./towerPopupUI.js";

const CLICK_RADIUS = 28;
const TOWER_HIT_RADIUS = 22;

export function initInputHandler(canvas) {
  canvas.addEventListener("click", e => {
    const rect = canvas.getBoundingClientRect();
    // canvas อาจถูกย่อ/ขยายด้วย CSS ให้พอดีจอ (responsive) ทำให้ขนาดที่แสดงผล (rect)
    // ไม่เท่ากับความละเอียดจริงของ canvas (canvas.width/height) จึงต้องแปลงสัดส่วนกลับ
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;

    const candidates = state.zombies.filter(z => {
      if (z.hp <= 0 || z.dead) return false;
      return Math.hypot(mx - z.x, my - z.y) <= CLICK_RADIUS;
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.y - a.y);
      if (!state.focusedZombie || !candidates.includes(state.focusedZombie)) {
        state.focusedZombie = candidates[0];
      } else {
        const idx = candidates.indexOf(state.focusedZombie);
        state.focusedZombie = candidates[(idx + 1) % candidates.length];
      }
      return;
    }

    for (const t of state.towers) {
      if (!t.dead && Math.hypot(mx - t.x, my - t.y) <= TOWER_HIT_RADIUS) {
        state.focusedZombie = null;
        openTowerInspect(t);
        return;
      }
    }

    for (const slot of state.buildSlots) {
      if (!slot.occupied && Math.hypot(mx - slot.x, my - slot.y) <= 24) {
        state.pendingSlot = slot;
        state.focusedZombie = null;
        openTowerPopup();
        return;
      }
    }

    // แตะพื้นที่ว่างเพื่อยกเลิกการเลือกเป้าหมาย ทำให้ผู้เล่นไม่ต้องเปิดเมนูอื่นเพื่อ reset
    if (state.focusedZombie) {
      state.focusedZombie = null;
      return;
    }
  });
}
