// CSS and viewport metadata cover ordinary native gestures. Cancel browser
// defaults at the document boundary as a fallback for touch browsers, trackpads
// and keyboard shortcuts. Do not intercept single-finger panning or normal taps.
let installed = false;

const cancelDefault = event => {
  if (event.cancelable) event.preventDefault();
};

export function installGameInteractionPolicy() {
  if (installed) return;
  installed = true;

  const capture = { capture: true, passive: false };
  for (const type of ["contextmenu", "selectstart", "copy", "cut", "dragstart", "dblclick",
    "gesturestart", "gesturechange", "gestureend"]) {
    window.addEventListener(type, cancelDefault, capture);
  }

  const cancelMultiTouch = event => {
    if (event.touches.length > 1) cancelDefault(event);
  };
  window.addEventListener("touchstart", cancelMultiTouch, capture);
  window.addEventListener("touchmove", cancelMultiTouch, capture);

  window.addEventListener("wheel", event => {
    // Chromium and Safari expose trackpad pinch as a modified wheel event.
    if (event.ctrlKey || event.metaKey) cancelDefault(event);
  }, capture);

  window.addEventListener("keydown", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    const key = event.key.toLowerCase();
    if (["+", "=", "-", "0", "add", "subtract", "c", "x", "a"].includes(key) ||
        ["NumpadAdd", "NumpadSubtract", "Numpad0"].includes(event.code)) {
      cancelDefault(event);
    }
  }, capture);
}
