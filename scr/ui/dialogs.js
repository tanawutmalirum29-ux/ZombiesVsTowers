import { flushPlayTime } from "../core/playTime.js";
import { state } from "../core/state.js";

const dialogSelector = ".overlay, .gacha-overlay, .gacha-result-popup, .gacha-info-popup, .evolve-overlay, .help-overlay, .confirm-overlay, .tower-skin-overlay, .zombie-overlay, #towerInspectPopup, #towerPopup";
const focusable = "button:not(:disabled), a[href], summary, input:not(:disabled), select:not(:disabled), [tabindex='0']";
const dismiss = "[data-dismiss], [aria-label='ปิด'], [id*='close' i], [id*='cancel' i], .tower-skin-close, .gacha-close-btn";

// Titles and IDs are fixed strings supplied by the menu templates.
export function dialogHeader(title, closeId) {
  return `<header class="menu-header">
    <h2>${title}</h2>
    <button type="button" class="menu-close" id="${closeId}" aria-label="ปิด"><i class="ico i-close" aria-hidden="true"></i></button>
  </header>`;
}

// Options come from the game's tower catalog and numbered slots.
export function fieldSelect(label, name, options) {
  const choices = options.map(({ value, text }, index) =>
    `<label><input type="radio" name="${name}" value="${value}" ${index === 0 ? "checked" : ""}>${text}</label>`
  ).join("");
  return `<details class="field-select" id="${name}">
    <summary><span>${label}</span><b>${options[0].text}</b></summary>
    <div class="field-options" role="radiogroup" aria-label="${label}">${choices}</div>
  </details>`;
}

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
      if (!element.hasAttribute("aria-label") && !element.hasAttribute("aria-labelledby")) {
        const heading = element.querySelector("h1,h2,h3");
        if (heading?.id) element.setAttribute("aria-labelledby", heading.id);
        else element.setAttribute("aria-label", heading?.textContent || "รายละเอียด");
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
    if (visible) {
      (element.querySelector("input[type=text]") || element).focus({ preventScroll: true });
    } else if ((top ? top.contains(returnTo) : shell.contains(returnTo)) &&
               returnTo.getClientRects().length && !returnTo.closest("[inert]")) {
      returnTo.focus({ preventScroll: true });
    } else if (top) {
      top.focus({ preventScroll: true });
    }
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
  document.addEventListener("change", event => {
    const picker = event.target.closest(".field-select");
    if (!picker) return;
    picker.querySelector("summary b").textContent = event.target.parentElement.textContent;
  });
  document.addEventListener("click", event => {
    const picker = event.target.closest(".field-select");
    if (!picker || !event.target.matches("input[type=radio]")) return;
    picker.open = false;
    picker.querySelector("summary").focus({ preventScroll: true });
  });
  document.addEventListener("keydown", event => {
    const top = stack.at(-1)?.element;
    if (!top) return;
    if (event.key === "Escape") {
      event.preventDefault();
      const picker = event.target.closest(".field-select[open]");
      if (picker) {
        picker.open = false;
        picker.querySelector("summary").focus();
        return;
      }
      top.querySelector(dismiss)?.click();
    } else if (event.key === "Tab") {
      const controls = [...top.querySelectorAll(focusable)].filter(el => el.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (!first) {
        event.preventDefault();
        top.focus({ preventScroll: true });
      } else if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement))) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && (!top.contains(document.activeElement) || document.activeElement === last)) {
        event.preventDefault(); first?.focus();
      }
    }
  });
}
