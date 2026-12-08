export async function selectFirstSlot(page) {
  const slot = page.locator("#slotButtons button").first();
  if (!await slot.isVisible()) await page.locator("#slotPicker > summary").click();
  await slot.click();
}
