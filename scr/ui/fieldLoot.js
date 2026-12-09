import { rewardAmounts } from "./gameIcons.js";
import { canvasRef } from "../core/canvasRef.js";

// Anchor pickups in map coordinates while keeping their art and numbers in screen pixels.
export function showFieldLoot(x, y, money, diamonds) {
  if (!money && !diamonds) return;
  const layer = document.getElementById("fieldLoot");
  const { canvas } = canvasRef;
  const marker = document.createElement("div");
  marker.className = "field-pickup";
  marker.style.setProperty("--map-x", Math.max(0, Math.min(1, x / canvas.width)));
  marker.style.top = `clamp(3.5rem, ${100 * y / canvas.height}%, 100%)`;
  marker.innerHTML = `<span class="field-pickup-values">${rewardAmounts(money, diamonds)}</span>`;
  layer.append(marker);

  const rise = matchMedia("(prefers-reduced-motion: reduce)").matches ? "none" : "translateY(-10px)";
  const animation = marker.firstElementChild.animate([
    { opacity: 1, transform: "none" },
    { opacity: 1, transform: rise, offset: .75 },
    { opacity: 0, transform: rise },
  ], { duration: 1250, fill: "forwards" });
  animation.onfinish = () => marker.remove();
}
