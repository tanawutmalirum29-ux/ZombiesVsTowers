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
  await expect(page.locator("#popupUpgradeBtn .i-coin")).toBeVisible();
  const commands = page.locator(".tower-inspect-footer button");
  await expect(commands).toHaveCount(3);
  const row = await commands.evaluateAll(buttons => buttons.map(b => [b.offsetTop, b.offsetHeight, b.offsetWidth]));
  expect(row.every(([top, height, width]) => top === row[0][0] && height === row[0][1] && Math.abs(width - row[0][2]) <= 1)).toBe(true);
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


test("the wardrobe lists every field portrait and equips a single zombie variant", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator(".base-footer [data-action=profile]").click();
  await page.locator("#openZombieSkinBtn").click();
  const roster = await page.evaluate(async () => {
    const { ENEMY_BASE } = await import("/scr/data/waveConfig.js");
    const { loadZombieSprites } = await import("/scr/render/outpostSprites.js");
    await loadZombieSprites();
    const tabs = [...document.querySelectorAll("#zombieTabs button")];
    return { types: tabs.map(tab => tab.dataset.type), roster: Object.keys(ENEMY_BASE),
      pictures: new Set(tabs.map(tab => tab.querySelector("canvas").toDataURL())).size };
  });
  expect(roster.types).toEqual(roster.roster);
  expect(roster.pictures).toBe(roster.roster.length);
  await page.locator("#zombieTabs [data-type=air_swarm]").click();
  await expect(page.locator("#zombieTypeName .i-air")).toBeVisible();
  await expect(page.locator("#zombieTypeName .i-damage")).toBeVisible();
  await page.locator('.zombie-equip-btn[data-name="Songkran"]').click();
  await expect(page.locator('.zombie-card.equipped')).toHaveAttribute("data-name", "Songkran");
  await page.locator("#zombieTabs [data-type=air_melee]").click();
  await expect(page.locator('.zombie-card.equipped')).toHaveAttribute("data-name", "default");
  await page.locator("#zombieTabs [data-type=siege_ground]").click();
  await expect(page.locator("#zombieTypeName .i-ground")).toBeVisible();
  await expect(page.locator("#zombieTypeName .i-ranged")).toBeVisible();
});

test("coin and gem drops use the wallet art, and target choices have distinct symbols", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("tvz_local_player", JSON.stringify({
    diamonds: 100, placed_towers: [{ slotIndex: 0, type: "diamond_cannon", level: 1 }],
  })));
  await page.reload();
  const colors = await page.locator(".topbar .wallet b").evaluateAll(values => values.map(el => getComputedStyle(el).color));
  expect(new Set(colors).size).toBe(2);
  const currencies = await page.evaluate(async () => {
    const { MoneyPopup, DiamondPopup } = await import("/scr/systems/dropSystem.js");
    const { loadResourceSprites } = await import("/scr/render/outpostSprites.js");
    await loadResourceSprites();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const calls = [];
    const draw = ctx.drawImage.bind(ctx);
    ctx.drawImage = (image, ...args) => {
      calls.push([new URL(image.src).pathname, args[0]]);
      draw(image, ...args);
    };
    new MoneyPopup(80, 50, 12).draw(ctx);
    new DiamondPopup(80, 28, 2).draw(ctx);
    return { map: calls, wallet: getComputedStyle(document.querySelector(".wallet .i-coin")).backgroundImage };
  });
  expect(currencies.map).toEqual([["/assets/art/resources.png", 0], ["/assets/art/resources.png", 16]]);
  expect(currencies.wallet).toContain("/assets/art/resources.png");
  await page.locator("#deployBtn").click();
  await selectFirstSlot(page);
  await expect(page.locator("#popupUpgradeBtn .i-gem")).toBeVisible();
  await expect(page.locator(".tower-readings dt .ico")).toHaveCount(4);
  const choices = page.locator(".tower-modes button");
  const symbols = await choices.evaluateAll(buttons => buttons.map(b => b.querySelector("i")?.className));
  expect(new Set(symbols).size).toBe(6);
  await page.locator('[data-priority="ground"]').click();
  await page.locator('[data-mode="maxHpHigh"]').click();
  await expect(page.locator('[data-priority="ground"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-mode="maxHpHigh"]')).toHaveAttribute("aria-pressed", "true");
});
