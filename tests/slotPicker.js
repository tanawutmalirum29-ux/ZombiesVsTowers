// Use the same scaled canvas hit test as a real tap. Do not call the
// tower popup functions or click a duplicate slot menu from the test.
export async function selectSlot(page, index = 0) {
  const point = await page.evaluate(async index => {
    const { state } = await import("/scr/core/state.js");
    const slot = state.buildSlots[index], canvas = document.getElementById("game");
    const rect = canvas.getBoundingClientRect();
    return { x: slot.x * rect.width / canvas.width, y: slot.y * rect.height / canvas.height };
  }, index);
  await page.locator("#game").click({ position: point });
}
export const selectFirstSlot = page => selectSlot(page);
