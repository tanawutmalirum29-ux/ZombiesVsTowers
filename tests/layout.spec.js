import { test, expect } from "@playwright/test";
import { selectSlot } from "./slotPicker.js";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", error => { throw error; });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("#deployBtn")).toBeEnabled();
  await page.evaluate(() => {
    localStorage.setItem("tvz_mechanic_tip_air", "1");
    localStorage.setItem("tvz_mechanic_tip_armor", "1");
    localStorage.setItem("tvz_local_player", JSON.stringify({
      balance_version: 2, wave: 95, best_wave: 95, money: 97733, diamonds: 1461,
      tower_inventory: {},
      placed_towers: Array.from({ length: 10 }, (_, slotIndex) => ({
        slotIndex, type: slotIndex === 9 ? "rapid" : "normal",
        level: slotIndex === 9 ? 7 : 1, totalInvest: 0,
      })),
    }));
  });
  await page.reload();
  await expect(page.locator("#deployBtn")).toBeEnabled();
});

async function expectPageFits(page, size) {
  await expect.poll(() => page.evaluate(() => {
    const root = document.scrollingElement;
    return [root.scrollWidth, root.scrollHeight, scrollX, scrollY];
  })).toEqual([size.width, size.height, 0, 0]);
}

async function expectBoardFits(page) {
  const board = page.locator("#game");
  await expect(board).toBeInViewport({ ratio: 0.99 });
  const bounds = await board.boundingBox();
  expect(bounds.width).toBeGreaterThan(20);
  expect(bounds.width / bounds.height).toBeCloseTo(400 / 775, 3);
  return bounds;
}

async function enterPlanningField(page) {
  await page.locator("#deployBtn").click();
  // The click starts asset decoding. The roster is attached when field entry finishes.
  const preview = page.locator("#wavePreviewList canvas").first();
  await expect(preview).toBeVisible();
  return preview;
}

test("a full wave-95 board stays bounded when buttons, balances and orientation change", async ({ page }) => {
  // This journey includes setup, viewport rotations, canvas hit testing and a dialog.
  // Preserve the normal assertion timeouts; give the complete WebKit journey time to finish.
  test.slow();
  // 1180×682 is the supplied iPad screenshot's CSS viewport below browser chrome.
  await page.setViewportSize({ width: 1180, height: 682 });
  await enterPlanningField(page);
  await page.evaluate(async () => {
    const { showWaveDefeat } = await import("/scr/ui/wavePreviewUI.js");
    showWaveDefeat({ wave: 95, deaths: 13, rangedLeft: 2 });
  });
  const initial = await expectBoardFits(page);
  const practice = page.locator("#practiceWaveBtn");
  await expect(practice).toHaveText("ฝึกเวฟ 90");
  await expect(practice).toHaveAccessibleName("ฝึกเวฟ 90 เพื่อเก็บเสบียง");
  for (const selector of ["#practiceWaveBtn", ".field-actions [data-action=gacha]"]) {
    const box = await page.locator(selector).boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeLessThanOrEqual(52);
  }
  await selectSlot(page, 9);
  await expect(page.locator("#inspectTitle")).toContainText("Lv.7");
  await page.locator("#popupCloseBtn").click();
  expect((await expectBoardFits(page)).height).toBeCloseTo(initial.height, 1);
  await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    const { updateUI } = await import("/scr/ui/hud.js");
    const { showWaveDefeat } = await import("/scr/ui/wavePreviewUI.js");
    state.money = state.diamonds = Number.MAX_SAFE_INTEGER;
    state.wave = 1234;
    updateUI();
    showWaveDefeat({ wave: state.wave, deaths: 13, rangedLeft: 2, boss: { hp: 999999999, maxHp: 1000000000 } });
  });
  await expect(page.locator("#fieldMoney")).toHaveAttribute("title", "9,007,199,254,740,991");
  expect((await expectBoardFits(page)).height).toBeCloseTo(initial.height, 1);

  for (const [width, height] of [[820, 1024], [390, 844], [320, 568], [280, 320], [844, 390], [1180, 682]]) {
    await page.setViewportSize({ width, height });
    const wave = page.locator("#wave");
    await expect(wave).toHaveText("1234");
    await expect(wave).toBeInViewport({ ratio: .99 });
    expect(await wave.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await expectBoardFits(page);
    await expectPageFits(page, { width, height });
    // A short screen may scroll its controls, but every action remains reachable.
    const evolve = page.locator(".field-actions [data-action=evolve]");
    await evolve.scrollIntoViewIfNeeded();
    await expect(evolve).toBeInViewport({ ratio: 0.99 });
    await expectBoardFits(page);
    await expectPageFits(page, { width, height });
  }
  const target = await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    const { x, y } = state.buildSlots[9];
    return { x, y };
  });
  const bounds = await expectBoardFits(page);
  await page.locator("#game").click({ position: {
    x: bounds.width * target.x / 400, y: bounds.height * target.y / 775,
  } });
  await expect(page.locator("#inspectTitle")).toContainText("Lv.7");
  await expect(page.locator("#popupCloseBtn")).toBeInViewport({ ratio: 0.99 });
});

test("supply details scroll inside the dialog while the close button stays reachable after rotation", async ({ page }) => {
  // Five rotations and nested dialogs need the full slow-test budget on WebKit.
  test.slow();
  await page.locator("#gachaBtn").click();
  for (const [width, height] of [[1180, 682], [820, 1024], [390, 844], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await page.locator("[data-select-pool=money_mid]").click();
    await expect(page.locator(".depot-recruits, .depot-rules, [data-recruit]")).toHaveCount(0);
    const head = page.locator(".depot-head");
    const headBefore = await head.boundingBox();
    const body = page.locator(".depot-body");
    await expect(body).toHaveCSS("overflow-y", /auto|scroll/);
    const lastRoll = page.locator('[data-pool=money_mid][data-amount="10"]');
    await lastRoll.scrollIntoViewIfNeeded();
    await expect(lastRoll).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("#closeGachaBtn")).toBeInViewport({ ratio: 0.99 });
    expect((await head.boundingBox()).y).toBeCloseTo(headBefore.y, 1);
    expect(await page.locator("#gachaContainer").evaluate(el => el.scrollTop)).toBe(0);
    const scrolling = await body.evaluate(el => ({
      horizontal: el.scrollWidth - el.clientWidth,
      maximum: el.scrollHeight - el.clientHeight, current: el.scrollTop,
    }));
    expect(scrolling.horizontal).toBeLessThanOrEqual(1);
    if (scrolling.maximum > 5) expect(scrolling.current).toBeGreaterThan(0);
    await expectPageFits(page, { width, height });

    await page.locator("[data-select-pool=diamond]").click();
    await page.locator(".gacha-info-btn").click();
    await page.locator(".gacha-info-card").last().scrollIntoViewIfNeeded();
    await expect(page.locator("#gachaInfoCloseBtn")).toBeInViewport({ ratio: 0.99 });
    await page.keyboard.press("Escape");
    await expect(page.locator("#closeGachaBtn")).toBeInViewport({ ratio: 0.99 });
    await expectPageFits(page, { width, height });
  }
  await page.locator("#closeGachaBtn").click();
  await expect(page.locator("#gachaPage")).toBeHidden();
});


test("phone board and loot layer never move when tapping map towers or cycling planning, combat and reward briefings", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 740 });
  await enterPlanningField(page);
  // Freeze only the live RAF in this fixture so we can inspect each genuine
  // controller transition without racing the automatic three-second timer.
  await page.evaluate(() => Object.defineProperty(document, "hidden", {
    configurable: true, get: () => true,
  }));
  const snapshot = async () => {
    const result = {};
    for (const id of ["#gameStage", "#game", "#fieldLoot", "#fieldSlotKeys", "#fieldHud"]) {
      result[id] = await page.locator(id).boundingBox();
      expect(result[id]).not.toBeNull();
    }
    return result;
  };
  for (const [width, height] of [[390, 740], [320, 568], [280, 320], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator("#wavePreviewPanel")).toBeVisible();
    await expectBoardFits(page);
    const baseline = await snapshot();
    const fixed = async () => {
      await expectBoardFits(page);
      const current = await snapshot();
      for (const id of Object.keys(baseline)) {
        for (const key of ["x", "y", "width", "height"]) {
          expect(current[id][key], id + " " + key + " at " + width + "x" + height).toBeCloseTo(baseline[id][key], 1);
        }
      }
      await expectPageFits(page, { width, height });
    };

    await expect(page.locator("#slotPicker, #slotButtons, #quickBuildBtn")).toHaveCount(0);
    await expect(page.locator("#fieldSlotKeys button")).toHaveCount(10);
    for (const slot of await page.locator("#fieldSlotKeys button").all()) {
      await expect(slot).toBeInViewport({ ratio: .99 });
    }
    await selectSlot(page, 9);
    await expect(page.locator("#inspectTitle")).toContainText("Lv.7");
    await fixed();
    await page.locator("#popupCloseBtn").click();
    await fixed();

    await page.locator("#startWaveBtn").click();
    await expect(page.locator("#waveThreat")).toBeVisible();
    await expect(page.locator("#fieldStatus")).toBeHidden();
    await expect(page.locator("#towerSurvival")).toHaveCount(0);
    const enemy = await page.locator("#waveThreat").boundingBox();
    const board = await page.locator("#game").boundingBox();
    expect(enemy.x + enemy.width).toBeCloseTo(board.x + board.width - 7, 0);
    expect(enemy.y).toBeCloseTo(board.y + 7, 0);
    await expect(page.locator("#wavePreviewPanel")).toBeHidden();
    await fixed();
    await selectSlot(page, 9);
    await expect(page.locator("#towerInspectPopup")).toBeVisible();
    await fixed();
    await page.locator("#popupCloseBtn").click();
    await fixed();

    await page.evaluate(async () => {
      const { state } = await import("/scr/core/state.js");
      const { completeWaveOnServer } = await import("/scr/systems/waveController.js");
      // Exercise the real settlement and issued next-wave roster.
      state.waveOutcome = "clear";
      await completeWaveOnServer();
    });
    await expect(page.locator("#autoPlayCountdown")).toBeVisible();
    await expect(page.locator("#waveRewards")).toBeInViewport({ ratio: .99 });
    await expect(page.locator("#autoPlayBtn")).toBeInViewport({ ratio: .99 });
    await fixed();
    await page.locator("#autoPlayBtn").click();
    await expect(page.locator("#startWaveBtn")).toBeVisible();
    await expect(page.locator("#wavePreviewPanel")).toBeVisible();
    await fixed();

    // Exercise actual defeat summary, including a long boss-health/advice
    // string, without allocating even one extra pixel of canvas space.
    await page.locator("#startWaveBtn").click();
    await expect(page.locator("#waveThreat")).toBeVisible();
    await page.locator("#autoPlayBtn").click();
    await page.evaluate(async () => {
      const { failWave } = await import("/scr/systems/waveController.js");
      await failWave(undefined, { reason: "retreated" });
      const { state } = await import("/scr/core/state.js");
      const { showWaveDefeat } = await import("/scr/ui/wavePreviewUI.js");
      showWaveDefeat({ wave: state.wave, deaths: 13, rangedLeft: 2,
        boss: { hp: 999999999, maxHp: 1000000000 } });
    });
    await expect(page.locator("#waveRewards")).toContainText("บอสเหลือ");
    await expect(page.locator("#wavePreviewPanel")).toBeVisible();
    await fixed();
  }
});


test("the real field keeps its geometry through menus, long HUD values and touch or pointer navigation", async ({ page, isMobile }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 740 });
  const preview = await enterPlanningField(page);
  await expect(page.locator("#battleView")).toHaveCSS("transform", "none");
  const bounds = () => page.locator("#game").boundingBox();
  const stable = async baseline => {
    const current = await bounds();
    for (const key of ["x","y","width","height"]) {
      expect(current[key], "field " + key).toBeCloseTo(baseline[key], 1);
    }
    await expectBoardFits(page);
    const loot = await page.locator("#fieldLoot").boundingBox();
    const keys = await page.locator("#fieldSlotKeys").boundingBox();
    for (const layer of [loot, keys]) {
      for (const key of ["x","y","width","height"]) expect(layer[key]).toBeCloseTo(current[key], 1);
    }
  };
  for (const [width, height] of [[390,740], [820,1024], [844,390], [1366,850]]) {
    await page.setViewportSize({ width, height });
    const initial = await expectBoardFits(page);
    for (const action of ["guide","settings","profile"]) {
      await page.locator('.field-tools [data-action="' + action + '"]').click();
      await expect(page.getByRole("dialog").last()).toBeVisible();
      await stable(initial);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await stable(initial);
    }
    const reusedCanvas = await preview.evaluate(async canvas => {
      const { state } = await import("/scr/core/state.js");
      const { updateUI } = await import("/scr/ui/hud.js");
      const { showWaveDefeat, showWavePreview } = await import("/scr/ui/wavePreviewUI.js");
      state.money = state.diamonds = Number.MAX_SAFE_INTEGER;
      updateUI();
      showWaveDefeat({ wave: state.wave, deaths: 9999, rangedLeft: 7,
        boss: { hp: 999999999, maxHp: 1000000000 } });
      showWavePreview();
      return canvas === document.querySelector("#wavePreviewList canvas");
    });
    expect(reusedCanvas, "Unchanged roster should retain its canvas").toBe(true);
    await stable(initial);
    await expectPageFits(page, { width, height });
    await selectSlot(page, 9);
    await expect(page.locator("#inspectTitle")).toContainText("Lv.7");
    await stable(initial);
    await page.locator("#popupCloseBtn").click();
    await stable(initial);
  }
  await page.setViewportSize({ width: 390, height: 740 });
  const board = await expectBoardFits(page);
  const x = board.x + board.width * 340 / 400, y = board.y + board.height * 720 / 775;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 36, y - 30, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator("#towerInspectPopup")).toBeHidden();
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(page.locator("#inspectTitle")).toContainText("Lv.7");
  await page.locator("#popupCloseBtn").click();
  await stable(board);
});

test("obscured animated previews stop painting and resume after the actual dialog closes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 844 });
  const preview = await enterPlanningField(page);
  await preview.evaluate(async canvas => {
    // A decoded sheet also requests a one-off redraw. Measure only animation frames.
    const { loadZombieSprites } = await import("/scr/render/outpostSprites.js");
    await loadZombieSprites("default");
    const context = canvas.getContext("2d");
    const clear = context.clearRect.bind(context);
    canvas.rosterDraws = 0;
    context.clearRect = (...args) => { canvas.rosterDraws++; clear(...args); };
  });
  const drawCount = () => preview.evaluate(canvas => canvas.rosterDraws);
  await expect.poll(drawCount).toBeGreaterThan(1);
  await page.locator('.field-tools [data-action="settings"]').click();
  await expect(page.locator("#appShell")).toHaveJSProperty("inert", true);
  const stopped = await drawCount();
  // Observe several 25 fps tick opportunities while the dialog is open.
  await page.evaluate(async () => {
    const end = performance.now() + 160;
    while (performance.now() < end) await new Promise(requestAnimationFrame);
  });
  expect(await drawCount()).toBe(stopped);
  await page.locator("#closeSettingsBtn").click();
  await expect.poll(drawCount).toBeGreaterThan(stopped);
});
