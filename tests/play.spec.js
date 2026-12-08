import { test, expect } from "@playwright/test";
import { selectFirstSlot, selectSlot } from "./slotPicker.js";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => { throw error; });
  await page.goto("/");
  await expect(page.locator("#deployBtn")).toBeEnabled();
});

test("prepare, place, upgrade, start, pause, resume and reload", async ({ page }) => {
  await page.locator("#deployBtn").click();
  await expect(page.locator("#startWaveBtn")).toBeDisabled();
  await expect(page.locator("#slotPicker")).toHaveJSProperty("open", false);
  await expect(page.locator("#waveThreat")).toBeHidden();
  await expect(page.locator("#waveClock")).toBeHidden();
  await page.locator("#quickBuildBtn").click();
  await page.locator("#towerPopupCloseBtn").click();
  await expect(page.locator("#towerPopup")).toBeHidden();
  // Exercise the actual canvas hit test at each viewport's displayed scale.
  const board = page.locator("#game");
  const bounds = await board.boundingBox();
  await board.click({position: { x: bounds.width*60/400, y: bounds.height*640/775 }});
  await page.locator("#towerList button").first().click();
  const firstSlot = page.locator("#slotButtons button").first();
  await expect(firstSlot).toHaveAttribute("data-occupied", "");
  await selectFirstSlot(page);
  await page.locator("#popupUpgradeBtn").click();
  await expect(page.locator("#inspectTitle")).toContainText("Lv.2");
  await page.keyboard.press("Escape");
  await expect(page.locator("#towerInspectPopup")).toBeHidden();
  await page.locator("#startWaveBtn").click();
  await expect(page.locator("#fieldStatus")).toHaveText("กำลังป้องกันฐาน");
  await expect(page.locator("#slotPicker")).toHaveJSProperty("open", false);
  await expect(page.locator("#waveThreat")).toBeVisible();
  await expect(page.locator("#startWaveBtn")).toBeHidden();
  await expect(page.locator("#time")).not.toHaveText("60");
  const snapshot = () => page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    return [state.waveTimeLeft, state.zombies.length, state.zombies[0]?.y];
  });
  const fieldProfile = page.locator("#battleView [data-action=profile]");
  await fieldProfile.click();
  await expect(page.getByRole("dialog", { name: "โปรไฟล์", exact: true })).toBeVisible();
  const inProfile = await snapshot();
  await page.locator("#editNameBtn").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#editNameBtn")).toBeFocused();
  expect(await snapshot()).toEqual(inProfile);
  await page.keyboard.press("Escape");
  await expect(fieldProfile).toBeFocused();
  await page.locator(".field-top [data-action=base]").click();
  const paused = await snapshot();
  await page.locator("#helpBtn").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1100);
  expect(await snapshot()).toEqual(paused);
  await page.locator("#deployBtn").click();
  await expect.poll(async () => (await snapshot())[0]).toBeLessThan(paused[0]);
  await page.reload();
  await page.locator("#deployBtn").click();
  await selectFirstSlot(page);
  await expect(page.locator("#inspectTitle")).toContainText("Lv.2");
});

test("the lobby profile is a page and its child dialogs return to it after rotation", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const opener = page.locator(".base-footer [data-action=profile]");
  await opener.click();
  const profile = page.locator("#profilePage");
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(profile).toHaveRole("main");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#baseView")).toBeHidden();
  await expect(page.locator("#profileProgress")).toHaveJSProperty("max", 35);
  await expect(page.locator("#profileExp")).toHaveText("0 / 35");
  const sizes = isMobile ? [[320, 568], [568, 320]] : [[768, 1024], [1920, 1080]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect(profile).toBeInViewport({ ratio: 0.99 });
    expect(await profile.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.locator("#openMapThemeBtn").click();
    await expect(page.locator("#mapThemePage")).toHaveCount(1);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#openMapThemeBtn")).toBeFocused();
  }
  await page.locator("#closeProfileBtn").click();
  await expect(page.locator("#baseView")).toBeVisible();
  await expect(opener).toBeFocused();
});

test("roll, inspect odds, collect the daily reward and open auxiliary screens", async ({ page }) => {
  const money = page.locator("#money");
  await page.locator("#gachaBtn").click();
  await page.locator(".gacha-info-btn").click();
  await expect(page.locator(".gacha-info-grid")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-pool=money_basic][data-amount="1"]').click();
  await expect(page.locator(".gacha-result-card")).toHaveCount(1);
  await page.locator("#gachaResultCloseBtn").click();
  await page.locator("#closeGachaBtn").click();
  await expect(money).toHaveText("75");
  await page.locator("#dailyGift").click();
  await page.locator("#dailyRewardClaimBtn").click();
  await expect(page.locator("#dailyRewardClaimBtn")).toBeDisabled();
  await page.locator("#dailyRewardCloseBtn").click();
  await expect(money).not.toHaveText("75");
  await page.locator("[data-action=quests]").click();
  await expect(page.locator("#dailyQuestList")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#evolveBtn").click();
  const cards = page.locator(".evolve-card");
  await expect(cards.first()).toBeVisible();
  await cards.last().scrollIntoViewIfNeeded();
  await expect(page.locator("#evolveCloseBtn")).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press("Escape");
  await page.locator(".base-footer [data-action=profile]").click();
  await page.locator("#openMapThemeBtn").click();
  await expect(page.locator("#mapThemeList")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#editNameBtn").click();
  await page.locator("#playerNameInput").fill("Night Watch");
  await page.locator("#saveProfileBtn").click();
  await page.reload();
  await page.locator(".base-footer [data-action=profile]").click();
  await expect(page.locator("#profileNameDisplay")).toHaveText("Night Watch");
});

test("boot completes with late modules and damaged legacy preferences", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("tvz_player", "{"));
  let releaseModule;
  const gate = new Promise(resolve => { releaseModule = resolve; });
  await page.route("**/scr/main.js", async route => { await gate; await route.continue(); });
  await page.reload({ waitUntil: "domcontentloaded" });
  releaseModule();
  await expect(page.locator("#deployBtn")).toBeEnabled();
  await page.locator("#setBtn").click();
  await page.locator("#settingSound").uncheck();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator("#setBtn").click();
  await expect(page.locator("#settingSound")).not.toBeChecked();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
});

test("base and battlefield fit after rotation and only the dialog scrolls", async ({ page, isMobile }) => {
  const sizes = isMobile ? [[320, 568], [568, 320]] : [[1366, 768], [768, 1024]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    for (const view of ["base", "battle"]) {
      const main = page.locator(view === "base" ? "#baseView" : "#battleView");
      const controls = main.locator("button:visible, #game:visible");
      for (const control of await controls.all()) {
        await expect(control).toBeInViewport({ ratio: 0.99 });
      }
      const canvas = page.locator("#game");
      if (view === "battle") {
        const bounds = await canvas.boundingBox();
        expect(bounds.width / bounds.height).toBeCloseTo(400 / 775, 2);
      }
      await expect.poll(() => page.evaluate(() => {
        const root = document.scrollingElement;
        return [root.scrollWidth, root.scrollHeight];
      })).toEqual([width, height]);
      await main.locator(view === "base" ? "#deployBtn" : "[data-action=base]").click();
    }
  }

  await page.setViewportSize({ width: 568, height: 320 });
  await page.locator("#setBtn").click();
  const panel = page.locator("#settingsPage .panel");
  await panel.hover();
  await page.mouse.wheel(0, 450);
  await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("#setBtn")).toBeFocused();
});

test("a returning full board can deploy air support and evolve a chosen field tower", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("tvz_local_player", JSON.stringify({
    wave: 12, best_wave: 12, money: 100, tower_inventory: { normal: 1 },
    placed_towers: Array.from({ length: 10 }, (_, slotIndex) => ({ slotIndex, type: "normal", level: 3, totalInvest: 20 })),
  })));
  await page.reload();
  await page.locator("#deployBtn").click();
  await expect(page.locator("#battleAdvisorText")).toContainText("สลับเสบียง");
  await selectSlot(page, 4);
  await page.locator("#deployAirSupply").click();
  await expect(page.locator("#fieldMoney")).toHaveText("120");
  await expect(page.locator("#slotButtons button").nth(4)).toHaveAccessibleName(/ป้อมยิงเร็ว/);
  await expect(page.locator("#battleAdvisorText")).toBeHidden();
  await page.locator(".field-top [data-action=base]").click();
  await page.locator("#evolveBtn").click();
  const recipe = page.locator(".evolve-card").first();
  await recipe.locator("select").selectOption("3");
  await expect(recipe.locator(".evolve-progress-text")).toContainText("เลเวล 3");
  await recipe.getByRole("button", { name: "อีโวป้อมหลัก" }).click();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.locator("#deployBtn").click();
  await selectSlot(page, 3);
  await expect(page.locator("#inspectTitle")).toContainText("Evo 1");
  await expect(page.locator("#inspectTitle")).toContainText("Lv.3");
  await page.locator("#popupSellBtn").click();
  await expect(page.locator("#sellConfirmPopup")).toContainText("เลเวล 1");
  await expect(page.locator("#sellConfirmPopup")).toContainText("20 เหรียญ จะไม่คืน");
});

test("first diamond choice and a 40-point exchange work through the supply screen", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("tvz_local_player", JSON.stringify({
    diamonds: 40, first_diamond_used: false, supply_points: { diamond: 39 },
  })));
  await page.reload();
  await page.locator("#gachaBtn").click();
  await page.locator("[data-select-pool=diamond]").click();
  await page.locator("#swapFirstHealer").check();
  await page.locator(".gacha-info-btn").click();
  await expect(page.locator(".gacha-info-box")).toContainText("หากเลือกสลับผู้เยียวยา");
  await expect(page.locator(".gacha-info-box")).toContainText("ผู้เยียวยา 0%");
  await page.keyboard.press("Escape");
  await page.evaluate(() => { Math.random = () => 0.5; });
  await page.locator('[data-pool=diamond][data-amount="1"]').click();
  await expect(page.locator(".gacha-result-name")).toHaveText("ปืนใหญ่เพชร");
  await page.locator("#gachaResultCloseBtn").click();
  await page.locator("#exchangeTarget").selectOption("pomegranate_storm");
  await page.locator("[data-exchange=diamond]").click();
  await expect(page.locator(".depot-exchange")).toContainText("แต้มตู้นี้ 0");
  await page.reload();
  const row = await page.evaluate(() => JSON.parse(localStorage.getItem("tvz_local_player")));
  expect(row.diamonds).toBe(0);
  expect(row.tower_inventory.pomegranate_storm).toBe(1);
  expect(row.tower_inventory.diamond_cannon).toBe(1);
});

test("wave rewards and the anti-air preparation fit the responsive battlefield", async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1366, height: 768 });
  await page.evaluate(() => {
    localStorage.setItem("tvz_local_player", JSON.stringify({
      wave: 10, best_wave: 10,
      placed_towers: [{ slotIndex: 0, type: "normal", level: 3, totalInvest: 20 }],
    }));
    // A returning wave-10 player has already acknowledged the wave-8 armor tip.
    localStorage.setItem("tvz_mechanic_tip_armor", "1");
  });
  await page.reload();
  await page.locator("#deployBtn").click();

  // Set up the terminal state of each wave, then let the real game loop
  // complete it, pay its rewards and open the next-wave preparation UI.
  for (const wave of [10, 11]) {
    await page.evaluate(async () => {
      const { api } = await import("/scr/systems/api.js");
      const { state } = await import("/scr/core/state.js");
      await api.startWave();
      Object.assign(state, { planning: false, wavePrepping: false, waveSpawning: false, waveTimeLeft: 60 });
    });
    await expect(page.locator("#wave")).toHaveText(String(wave + 1));
    await expect(page.locator("#waveRewards")).toContainText(`เวฟ ${wave} · ฆ่าศัตรูได้`);
    if (wave === 10) await expect(page.locator("#waveRewards")).toContainText("โบนัสบอสครั้งแรก +5 เพชร");
    await expect(page.locator("#waveRewards")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("#game")).toBeInViewport({ ratio: 0.99 });
  }

  await expect(page.locator("#mechanicTipTitle")).toHaveText("ศัตรูอากาศมาแล้ว!");
  await page.locator("#mechanicTipCloseBtn").click();
  await expect(page.locator("#mechanicTipOverlay")).toBeHidden();
  await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    state.waveTimeLeft = 0;
  });
  await expect(page.locator("#battleAdvisorText")).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator("#startWaveBtn")).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator("#waveRewards")).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(isMobile ? 320 : 1366);
});
