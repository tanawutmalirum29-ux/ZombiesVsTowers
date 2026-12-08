// One clock for visible inventory canvases. Closed panels and offscreen cards use no frames.
const draws = new WeakMap();
const visible = new Set();
let observer;
let scheduled = false;
let lastFrame = 0;

function frame(time) {
  scheduled = false;
  if (time - lastFrame >= 40) {
    lastFrame = time;
    for (const canvas of visible) {
      if (canvas.isConnected) draws.get(canvas)?.();
      else {
        visible.delete(canvas);
        observer.unobserve(canvas);
      }
    }
  }
  if (visible.size) schedule();
}
function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(frame);
}
export function animateVisible(canvas, draw, artReady) {
  draws.set(canvas, draw);
  draw();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    artReady.then(() => {
      if (canvas.isConnected && draws.get(canvas) === draw) draw();
    });
    return;
  }
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
      if (!entry.target.isConnected) observer.unobserve(entry.target);
    }
    if (visible.size) schedule();
  });
  observer.observe(canvas);
}
