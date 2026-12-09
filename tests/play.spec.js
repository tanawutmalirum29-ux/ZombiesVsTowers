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

test("navigation animates into the profile and battlefield and back to base", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    window.arrivals = [];
    document.addEventListener("animationstart", event => {
      if (event.animationName === "enterGameView") window.arrivals.push(event.target.id);
    });
  });
  for (const [i, [button, view]] of [
    [".base-footer [data-action=profile]", "profilePage"], ["#closeProfileBtn", "baseView"],
    ["#deployBtn", "battleView"], [".field-top [data-action=base]", "baseView"],
  ].entries()) {
    await page.locator(button).click();
    await expect.poll(() => page.evaluate(i => window.arrivals[i], i)).toBe(view);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("#deployBtn").click();
  await expect(page.locator("#battleView")).toHaveCSS("animation-name", "none");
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
  await expect(profile.locator("#openRankInsigniaBtn")).toHaveAccessibleName("ดูยศทั้งหมด · พลทหาร 1 ดาวทอง → พลทหาร 2 ดาวทอง");
  await expect(profile.getByRole("progressbar", { name: "ความก้าวหน้าสู่พลทหาร 2 ดาวทอง" })).toHaveJSProperty("value", 0);
  const sizes = isMobile
    ? [[280, 653], [320, 480], [320, 568], [360, 640], [390, 844], [480, 320], [568, 320], [844, 390]]
    : [[520, 540], [740, 360], [768, 600], [768, 1024], [1024, 768], [1280, 720], [1920, 1080]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const fit = await profile.evaluate(el => {
      el.scrollTop = 100;
      const bounds = el.getBoundingClientRect();
      return [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight, el.scrollTop, scrollY,
        ...[...el.querySelectorAll("button, dt, dd, progress")].filter(control => {
          const box = control.getBoundingClientRect();
          return !box.width || box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
            box.top < bounds.top - 1 || box.bottom > bounds.bottom + 1;
        }).map(control => control.id || control.tagName)];
    });
    expect(fit, `${width}×${height}`).toEqual([0, 0, 0, 0]);
  }
  for (const [width, height] of sizes.slice(-2)) {
    await page.setViewportSize({ width, height });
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
  await recipe.locator("summary").click();
  await recipe.getByRole("radio", { name: "ช่อง 4 · Lv.3" }).check();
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
  await page.locator("#exchangeTarget summary").click();
  await page.getByRole("radio", { name: "พายุทับทิม" }).check();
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

  // Hold the second start open across several animation frames. The old queue has
  // drained, but these frames must neither finish the new wave nor grant its loot.
  await page.evaluate(async () => {
    const { api } = await import("/scr/systems/api.js");
    const { state } = await import("/scr/core/state.js");
    const start = api.startWave;
    api.startWave = async () => {
      const result = await start();
      if (result.wave === 11) await new Promise(resolve => { window.resumeWaveStart = resolve; });
      return result;
    };
    window.briefings = [];
    window.previewDurations = [];
    let openedAt;
    const panel = document.getElementById("wavePreviewPanel");
    new MutationObserver(() => {
      if (panel.style.display === "flex") {
        window.briefings.push([state.wave, state.waveTimeLeft]);
        openedAt = performance.now();
      } else if (openedAt !== undefined) {
        window.previewDurations.push(performance.now() - openedAt);
        openedAt = undefined;
      }
    }).observe(panel, { attributes: true, attributeFilter: ["style"] });
  });
  await page.locator("#startWaveBtn").click();
  async function eliminateWave(keepLast = false) {
    await page.evaluate(async keepLast => {
      const { advanceSpawns } = await import("/scr/systems/waveController.js");
      const { state } = await import("/scr/core/state.js");
      advanceSpawns(60);
      state.towers.forEach(tower => { tower.cooldown = 60; });
      state.zombies.forEach((z, i) => { if (!keepLast || i < state.zombies.length - 1) z.hp = 0; });
    }, keepLast);
  }
  await eliminateWave();
  const panel = page.locator("#wavePreviewPanel");
  const recap = page.locator("#waveRewards");
  await expect(panel).toBeVisible();
  await expect(recap).toContainText("เวฟ 10 · ฆ่าศัตรูได้");
  await expect(recap).toContainText("โบนัสบอสครั้งแรก +5 เพชร");
  const expectedTotal = await panel.locator(".wave-preview-count").evaluateAll(counts =>
    counts.reduce((sum, el) => sum + Number(el.textContent.slice(1)), 0));
  await expect(recap).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator("#game")).toBeInViewport({ ratio: 0.99 });
  await page.waitForFunction(() => window.resumeWaveStart !== undefined);
  await expect(panel).toBeHidden();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator("#wave")).toHaveText("11");
  expect(await page.evaluate(() => window.briefings)).toEqual([[11, 3]]);
  const [duration] = await page.evaluate(() => window.previewDurations);
  expect(duration).toBeGreaterThan(2800);
  expect(duration).toBeLessThan(3700);
  await page.evaluate(() => window.resumeWaveStart());
  await expect(page.locator("#zombieLeft")).toHaveText(String(expectedTotal));
  await eliminateWave(true);
  await expect(page.locator("#zombieLeft")).toHaveText("1");
  await expect(panel).toBeHidden();
  await eliminateWave();
  await expect(page.locator("#wave")).toHaveText("12");
  await expect(recap).toContainText("เวฟ 11 · ฆ่าศัตรูได้");
  expect(await page.evaluate(() => window.briefings)).toEqual([[11, 3], [12, 3]]);

  await expect(page.locator("#mechanicTipTitle")).toHaveText("ศัตรูอากาศมาแล้ว!");
  await page.locator("#mechanicTipCloseBtn").click();
  await expect(page.locator("#mechanicTipOverlay")).toBeHidden();
  await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    state.waveTimeLeft = 0;
  });
  await expect(panel).toBeHidden();
  await expect(page.locator("#battleAdvisorText")).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator("#startWaveBtn")).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator("#waveRewards")).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(isMobile ? 320 : 1366);

  await page.locator("#startWaveBtn").click();
  await expect(page.locator("#waveThreat")).toBeVisible();
  await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    state.waveTimeLeft = 0;
  });
  await expect(page.locator("#wave")).toHaveText("07");
  await expect(page.locator("#startWaveBtn")).toBeVisible();
  await expect(panel).toBeHidden();
  await expect(recap).toBeHidden();
});
