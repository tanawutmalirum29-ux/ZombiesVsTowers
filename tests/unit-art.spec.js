import { test, expect } from "@playwright/test";
import { selectFirstSlot } from "./slotPicker.js";

test("the default art covers every tower and enemy, including individual wave variants", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#deployBtn")).toBeEnabled();
  const result = await page.evaluate(async () => {
    const { TOWER_TYPES } = await import("/scr/data/towerTypes.js");
    const { ENEMY_BASE } = await import("/scr/data/waveConfig.js");
    const { generateWave } = await import("/scr/systems/waveGenerator.js");
    const { loadTowerSprites, loadZombieSprites, drawOutpostTower, drawOutpostZombie } = await import("/scr/render/outpostSprites.js");
    await Promise.all([loadTowerSprites(), loadZombieSprites()]);
    const { renderWavePreview } = await import("/scr/ui/wavePreviewUI.js");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 52;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const missing = [];
    function sample(type, draw) {
      ctx.clearRect(0, 0, 52, 52);
      ctx.save();
      const drawn = draw();
      ctx.restore();
      const pixels = ctx.getImageData(0, 0, 52, 52).data;
      if (!drawn || !pixels.some((byte, i) => i % 4 === 3 && byte > 128)) missing.push(type);
      return canvas.toDataURL();
    }
    const towers = Object.keys(TOWER_TYPES).map(type => sample(type, () => {
      ctx.translate(23, 26);
      ctx.scale(.8, .8);
      return drawOutpostTower(ctx, { type, fireAnim: 0 });
    }));
    const waves = [generateWave(100), generateWave(110)];
    const groups = new Map(waves.flatMap(wave => wave.enemies).map(group => [group.key, group]));
    const enemies = [];
    for (const group of groups.values()) {
      const expected = sample(group.key, () => drawOutpostZombie(ctx, {
        preview: true, subtype: group.key, moveType: group.type, attackMode: group.attackMode,
        aimAngle: Math.PI, animTime: Math.PI / 2,
      }));
      renderWavePreview([group]);
      const actual = document.querySelector("#wavePreviewList canvas").toDataURL();
      if (actual !== expected) missing.push(group.key);
      enemies.push(expected);
    }
    return { missing, towerCount: Object.keys(TOWER_TYPES).length, uniqueTowers: new Set(towers).size,
      enemyCount: Object.keys(ENEMY_BASE).length, uniqueEnemies: new Set(enemies).size };
  });
  expect(result.missing).toEqual([]);
  expect(result.uniqueTowers).toBe(result.towerCount);
  expect(result.uniqueEnemies).toBe(result.enemyCount);
});

test("a new player can preview and equip skins from a placed starter tower", async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 360, height: 780 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#deployBtn").click();
  await page.locator("#quickBuildBtn").click();
  await expect(page.locator("#towerList canvas").first()).toBeVisible();
  await page.locator("#towerList button").first().click();
  await selectFirstSlot(page);
  await page.locator("#popupSkinBtn").click();
  const preview = page.locator(".tower-skin-preview");
  await expect(preview.first()).toBeVisible();
  const images = await preview.evaluateAll(canvases => canvases.map(canvas => canvas.toDataURL()));
  expect(images.length).toBeGreaterThan(1);
  expect(images[0]).not.toBe(images[1]);
  await page.locator('.tower-skin-btn[data-skin="obsidian"]').click();
  await expect(page.locator("#inspectSprite")).toBeVisible();
  await page.locator("#popupSkinBtn").click();
  await expect(page.locator('.tower-skin-btn[data-skin="obsidian"]')).toBeDisabled();
  await expect(page.locator('.tower-skin-btn[data-skin="default"]')).toBeEnabled();
});

test("the starter tower is still visible when the art download fails", async ({ page }) => {
  await page.route("**/outpost-towers.webp", route => route.abort());
  await page.goto("/");
  await page.locator("#deployBtn").click();
  await page.locator("#quickBuildBtn").click();
  const fallback = page.locator("#towerList canvas").first();
  await expect(fallback).toBeVisible();
  const ink = await fallback.evaluate(canvas => {
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((byte, i) => i % 4 === 3 && byte > 128);
  });
  expect(ink).toBe(true);
});


test("late art updates a reduced-motion card while the game remains playable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route("**/outpost-towers.webp", async route => {
    await pending;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.locator("#deployBtn").click();
  await page.locator("#quickBuildBtn").click();
  const card = page.locator("#towerList canvas").first();
  const image = () => card.evaluate(canvas => canvas.toDataURL());
  const beforeDownload = await image();
  release();
  await expect.poll(image).not.toBe(beforeDownload);
});
