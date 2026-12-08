export async function selectSlot(page, index = 0) {
  const slot = page.locator("#slotButtons button").nth(index);
  if (!await slot.isVisible()) await page.locator("#slotPicker > summary").click();
  await slot.click();
}

export const selectFirstSlot = page => selectSlot(page);
