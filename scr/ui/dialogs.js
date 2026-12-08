import { flushPlayTime } from "../core/playTime.js";
import { state } from "../core/state.js";

const dialogSelector = ".overlay, .gacha-overlay, .gacha-result-popup, .gacha-info-popup, .evolve-overlay, .help-overlay, .confirm-overlay, .tower-skin-overlay, .zombie-overlay, #towerInspectPopup, #towerPopup";
const focusable = "button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex='0']";
const dismiss = "[data-dismiss], [aria-label='ปิด'], [id*='close' i], [id*='cancel' i], .tower-skin-close, .gacha-close-btn";

export function initDialogs(onChange) {
  const stack = [];
  const shell = document.getElementById("appShell");
  function sync(element) {
    const index = stack.findIndex(entry => entry.element === element);
    const visible = element.isConnected && getComputedStyle(element).display !== "none";
    if (visible === (index !== -1)) return;
    const returnTo = visible ? document.activeElement : stack[index].opener;
    if (visible) {
      stack.push({ element, opener: returnTo });
      element.setAttribute("role", "dialog");
      element.tabIndex = -1;
      if (!element.hasAttribute("aria-label")) {
        element.setAttribute("aria-label", element.querySelector("h1,h2,h3")?.textContent || "รายละเอียด");
      }
    } else {
      stack.splice(index, 1);
      element.removeAttribute("aria-modal");
      element.inert = false;
    }
    const top = stack.at(-1)?.element;
    stack.forEach(({ element: dialog }, depth) => {
      dialog.inert = dialog !== top;
      dialog.setAttribute("aria-modal", String(dialog === top));
      dialog.style.zIndex = String(220 + depth);
    });
    shell.inert = Boolean(top);
    if (top && !state.modalOpen) flushPlayTime();
    state.modalOpen = Boolean(top);
    state.lastTime = performance.now();
    if (visible) (element.querySelector("input[type=text]") || element).focus({ preventScroll: true });
    else if (returnTo?.isConnected && !returnTo.closest("[inert]")) returnTo.focus({ preventScroll: true });
    else top?.focus({ preventScroll: true });
    onChange();
  }
  const observed = new WeakMap();
  function watch(element) {
    if (!element.matches?.(dialogSelector)) return;
    const observer = new MutationObserver(() => sync(element));
    observer.observe(element, { attributes: true, attributeFilter: ["style", "hidden"] });
    observed.set(element, observer);
    sync(element);
  }
  for (const child of document.body.children) watch(child);
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (!observed.has(node)) continue;
        observed.get(node).disconnect();
        observed.delete(node);
        sync(node);
      }
      for (const node of record.addedNodes) watch(node);
    }
  }).observe(document.body, { childList: true });
  document.addEventListener("keydown", event => {
    const top = stack.at(-1)?.element;
    if (!top) return;
    if (event.key === "Escape") {
      event.preventDefault();
      top.querySelector(dismiss)?.click();
    } else if (event.key === "Tab") {
      const controls = [...top.querySelectorAll(focusable)].filter(el => el.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && [first, top].includes(document.activeElement)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && (!top.contains(document.activeElement) || document.activeElement === last)) {
        event.preventDefault(); first?.focus();
      }
    }
  });
}
