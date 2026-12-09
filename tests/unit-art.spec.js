import { test, expect } from "@playwright/test";
import { selectFirstSlot, selectSlot } from "./slotPicker.js";

test("both skins draw distinct art for every tower, evolution and enemy in the field and previews", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#deployBtn")).toBeEnabled();
  const result = await page.evaluate(async () => {
    const { TOWER_TYPES } = await import("/scr/data/towerTypes.js");
    const { ENEMY_BASE } = await import("/scr/data/waveConfig.js");
    const { generateWave } = await import("/scr/systems/waveGenerator.js");
    const { loadTowerSprites, loadZombieSprites, drawOutpostTower, drawOutpostZombie } = await import("/scr/render/outpostSprites.js");
    const { playerData } = await import("/scr/systems/playerData.js");
    const { TOWER_DRAW_REGISTRY } = await import("/scr/render/towerSkins/index.js");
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
    const waves = [generateWave(100), generateWave(110)];
    const groups = new Map(waves.flatMap(wave => wave.enemies).map(group => [group.key, group]));
    const towers = [], enemies = [];
    for (const skin of ["default", "Songkran"]) {
      await Promise.all([loadTowerSprites(skin), loadZombieSprites(skin)]);
      for (const type of Object.keys(TOWER_TYPES)) {
        const tower = { type, fireAnim: 0 };
        const towerSample = draw => sample(type, () => {
          ctx.translate(23, 26);
          ctx.scale(.8, .8);
          return draw();
        });
        const expected = towerSample(() => drawOutpostTower(ctx, tower, skin));
        playerData.skins.equipped[type] = skin;
        const actual = towerSample(() => { TOWER_DRAW_REGISTRY[type](ctx, tower); return true; });
        if (actual !== expected) missing.push(`${type}/${skin}`);
        towers.push(expected);
      }
      for (const group of groups.values()) {
        playerData.zombieSkin.equipped[group.key] = skin;
        const expected = sample(group.key, () => drawOutpostZombie(ctx, {
          preview: true, subtype: group.key, moveType: group.type, attackMode: group.attackMode,
          aimAngle: Math.PI, animTime: Math.PI / 2,
        }, group.key, skin));
        renderWavePreview([group]);
        const actual = document.querySelector("#wavePreviewList canvas").toDataURL();
        if (actual !== expected) missing.push(`${group.key}/${skin}`);
        enemies.push(expected);
      }
    }
    return { missing, towerCount: Object.keys(TOWER_TYPES).length, uniqueTowers: new Set(towers).size,
      enemyCount: Object.keys(ENEMY_BASE).length, uniqueEnemies: new Set(enemies).size };
  });
  expect(result.missing).toEqual([]);
  expect(result.uniqueTowers).toBe(2 * result.towerCount);
  expect(result.uniqueEnemies).toBe(2 * result.enemyCount);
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
  await expect(page.locator(".upgrade-price")).toHaveText(/ค่าอัป\s*\d+\s*เหรียญ/);
  const walletGold = await page.locator("#money").evaluate(b => getComputedStyle(b).color);
  await expect(page.locator(".upgrade-price .currency-value")).toHaveCSS("color", walletGold);
  const commands = page.locator(".tower-inspect-footer button");
  await expect(commands).toHaveCount(3);
  const row = await commands.evaluateAll(buttons => buttons.map(b => [b.offsetTop, b.offsetHeight, b.offsetWidth]));
  expect(row.every(([top, height, width]) => top === row[0][0] && height === row[0][1] && Math.abs(width - row[0][2]) <= 1)).toBe(true);
  for (const button of await commands.all()) {
    await expect(button).toBeInViewport({ ratio: .99 });
    const image = button.locator(":scope > .ico");
    await expect(image).toHaveCSS("background-image", /field-icons\.png/);
    expect((await image.boundingBox()).width).toBeGreaterThanOrEqual(24);
  }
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
  await expect(page.locator("#zombieTabs .enemy-traits > i")).toHaveCount(2 * roster.roster.length);
  const styles = await page.locator("#zombieTabs .enemy-traits").evaluateAll(pairs => pairs.map(pair => {
    const [movement, attack] = pair.children;
    return [getComputedStyle(movement).backgroundPositionX, getComputedStyle(attack).backgroundColor];
  }));
  expect(new Set(styles.map(([movement]) => movement)).size).toBe(6);
  expect(new Set(styles.map(([, attack]) => attack)).size).toBe(3);
  await expect(page.locator("#zombieTabs [data-type=armored_ground]")).toHaveAccessibleName(/เดินช้า · ประชิด ดาเมจแรง/);
  await expect(page.locator("#zombieTabs [data-type=air_gunship]")).toHaveAccessibleName(/บินช้า · ระยะไกล ดาเมจปานกลาง/);
  await page.locator(".trait-guide summary").click();
  await expect(page.locator(".trait-guide")).toContainText("ระยะไกล");
  await page.locator(".trait-guide summary").click();
  await page.locator("#zombieTabs [data-type=air_swarm]").click();
  const portrait = page.locator("#zombieTabs [data-type=air_swarm] canvas");
  const initial = await portrait.evaluate(canvas => canvas.toDataURL());
  await expect(page.locator("#zombieTypeName .i-air")).toBeVisible();
  await expect(page.locator("#zombieTypeName .enemy-traits")).toHaveAccessibleName("บินเร็ว · ประชิด ดาเมจเบา");
  await expect(page.locator("#zombieTypeName .i-damage")).toBeVisible();
  await page.locator('.zombie-equip-btn[data-name="Songkran"]').click();
  await expect(page.locator('.zombie-card.equipped')).toHaveAttribute("data-name", "Songkran");
  await expect.poll(() => portrait.evaluate(canvas => canvas.toDataURL())).not.toBe(initial);
  await page.locator("#zombieTabs [data-type=air_melee]").click();
  await expect(page.locator('.zombie-card.equipped')).toHaveAttribute("data-name", "default");
  await page.locator("#zombieTabs [data-type=siege_ground]").click();
  await expect(page.locator("#zombieTypeName .i-ground")).toBeVisible();
  await expect(page.locator("#zombieTypeName .i-ranged")).toBeVisible();
});

test("coin and gem drops use the wallet art, and target choices have distinct symbols", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("tvz_local_player", JSON.stringify({
    diamonds: 100, placed_towers: [{ slotIndex: 0, type: "diamond_cannon", level: 1 }],
  })));
  await page.reload();
  const colors = await page.locator(".topbar .wallet b").evaluateAll(values => values.map(el => getComputedStyle(el).color));
  expect(new Set(colors).size).toBe(2);
  await page.locator("#deployBtn").click();
  await selectFirstSlot(page);
  await expect(page.locator("#popupUpgradeBtn .i-gem")).toBeVisible();
  await expect(page.locator(".upgrade-price .currency-value")).toHaveCSS("color", colors[1]);
  await expect(page.locator(".tower-readings dt .ico")).toHaveCount(4);
  const choices = page.locator(".tower-modes button");
  const symbols = await choices.evaluateAll(buttons => buttons.map(b => b.querySelector("i")?.className));
  expect(new Set(symbols).size).toBe(6);
  const art = await page.locator(".tower-modes .ico, .tower-readings dt .ico").evaluateAll(icons =>
    icons.map(icon => [getComputedStyle(icon).backgroundImage, getComputedStyle(icon).backgroundPositionX, icon.offsetWidth]));
  expect(art.every(([image, , width]) => image.includes("field-icons.png") && width >= 24), JSON.stringify(art)).toBe(true);
  expect(new Set(art.map(([, frame]) => frame)).size).toBe(10);
  await page.locator('[data-priority="ground"]').click();
  await page.locator('[data-mode="maxHpHigh"]').click();
  await expect(page.locator('[data-priority="ground"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-mode="maxHpHigh"]')).toHaveAttribute("aria-pressed", "true");
  await page.locator("#popupCloseBtn").click();
  await page.locator("#startWaveBtn").click();
  // Resolve a real scheduled enemy with a deterministic gem roll. Read the same
  // kill's wallet delta and the UI before a second kill can change either.
  const drop = await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    const { advanceSpawns } = await import("/scr/systems/waveController.js");
    const { resolveZombieDeaths } = await import("/scr/systems/zombieRuntime.js");
    advanceSpawns(2);
    const enemy = state.zombies[0];
    enemy.hp = 0;
    const before = [state.money, state.diamonds];
    const random = Math.random;
    try { Math.random = () => .96; resolveZombieDeaths(); }
    finally { Math.random = random; }
    await Promise.resolve();
    const popup = document.querySelector(".field-pickup-values");
    const [coins, gems] = [...popup.children].map(el => el.getBoundingClientRect());
    const appearance = i => [getComputedStyle(i).backgroundImage, getComputedStyle(i).backgroundPositionX];
    return {
      credited: [state.money - before[0], state.diamonds - before[1]],
      amounts: [...popup.querySelectorAll(".currency-value")].map(v => Number(v.textContent.replaceAll(",", ""))),
      colors: [...popup.querySelectorAll(".currency-value")].map(v => getComputedStyle(v).color),
      sprites: [...popup.querySelectorAll(".ico")].map(appearance),
      sizes: [...popup.querySelectorAll(".ico")].map(i => i.getBoundingClientRect().width),
      background: getComputedStyle(popup).backgroundColor,
      separateRows: coins.bottom <= gems.top,
      wallet: [...document.querySelectorAll(".topbar .wallet .ico")].map(appearance),
      aligned: ["left", "top", "width", "height"].every(key => Math.abs(
        document.querySelector("#fieldLoot").getBoundingClientRect()[key] - document.querySelector("#game").getBoundingClientRect()[key]) < 1),
    };
  });
  expect(drop.amounts).toEqual(drop.credited);
  expect(drop.credited.every(n => n > 0)).toBe(true);
  expect(drop.colors).toEqual(colors);
  expect(drop.sprites).toEqual(drop.wallet);
  expect(drop.sizes).toEqual([12, 12]);
  expect(drop.background).toBe("rgba(0, 0, 0, 0)");
  expect(drop.separateRows).toBe(true);
  expect(drop.aligned).toBe(true);
});

test("unaffordable upgrades and rewards retain the currency colours shown in the wallet", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("tvz_local_player", JSON.stringify({
    money: 0, diamonds: 0, placed_towers: [
      { slotIndex: 0, type: "normal", level: 1 }, { slotIndex: 1, type: "diamond_cannon", level: 1 },
      { slotIndex: 2, type: "normal", level: 50 },
    ],
  })));
  await page.reload();
  const colours = await page.locator(".topbar .wallet b").evaluateAll(values => values.map(el => getComputedStyle(el).color));
  async function verifyAmounts(root, type, expected) {
    const values = root.locator(`.currency-amount.${type} .currency-value`);
    await expect(values.first()).toBeVisible();
    expect(await values.evaluateAll(nodes => [...new Set(nodes.map(n => getComputedStyle(n).color))])).toEqual([expected]);
  }
  await page.locator("#deployBtn").click();
  for (const [slot, type] of ["credit", "crystals"].entries()) {
    await selectSlot(page, slot);
    await expect(page.locator("#popupUpgradeBtn")).toBeDisabled();
    for (const section of [".upgrade-price", "#popupUpgradeBtn", "#popupShortfall"]) {
      await verifyAmounts(page.locator(section), type, colours[slot]);
    }
    await page.locator("#popupCloseBtn").click();
  }
  await selectSlot(page, 2);
  await expect(page.locator("#popupUpgradeBtn")).toHaveText("เลเวลสูงสุด");
  await expect(page.locator("#popupUpgradeBtn .currency-amount")).toHaveCount(0);
  await page.locator("#popupCloseBtn").click();
  await page.locator("#battleView [data-action=base]").click();
  await page.locator("#gachaBtn").click();
  await page.locator('[data-select-pool="diamond"]').click();
  for (const [index, type] of ["credit", "crystals"].entries()) {
    await verifyAmounts(page.locator("#gachaContainer"), type, colours[index]);
  }
  await page.locator("#closeGachaBtn").click();
  await page.locator("#baseView [data-action=daily]").click();
  for (const [index, type] of ["credit", "crystals"].entries()) {
    await verifyAmounts(page.locator("#dailyRewardGrid"), type, colours[index]);
  }
});
