import { test, expect } from "@playwright/test";

test("the base profile fits the tablet browser while its toolbars resize and the device rotates", async ({ page, browserName, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 740 });
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("tvz_local_player", JSON.stringify({
    name: "Player", level: 6, exp: 41, money: 3858, diamonds: 180,
    best_wave: 31, total_zombies_killed: 298, total_play_time: 758, total_money_earned: 5070,
  })));
  await page.reload();
  await page.locator(".topnav [data-action=profile]").click();
  const profile = page.locator("#profilePage");
  await expect(profile.locator("#profileKill")).toHaveText("298");
  await expect(profile.getByRole("button", { name: "โหมดท้าทาย" })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);

  for (const [width, height] of [[1280, 740], [1280, 610], [1194, 689], [1024, 590], [834, 1050], [390, 640], [568, 320], [280, 320]]) {
    await page.setViewportSize({ width, height });
    if (browserName === "chromium" && isMobile) {
      const input = await page.context().newCDPSession(page);
      const x = Math.floor(width / 2);
      await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: height - 36 }] });
      await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: 82 }] });
      await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await input.detach();
    } else if (!isMobile) {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, 700);
    }
    const result = await profile.evaluate(async el => {
      el.scrollTop = 1000;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const bounds = el.getBoundingClientRect();
      const cut = [...el.querySelectorAll("button, dt, dd, progress")].filter(control => {
        const box = control.getBoundingClientRect();
        return !box.width || box.left < bounds.left - 1 || box.right > bounds.right + 1 ||
          box.top < bounds.top - 1 || box.bottom > Math.min(bounds.bottom, visualViewport.height) + 1;
      }).map(control => control.id || control.tagName);
      return { cut, scroll: [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight, el.scrollTop, scrollY] };
    });
    expect(result, `${width}×${height}`).toEqual({ cut: [], scroll: [0, 0, 0, 0] });
  }
});

test("a challenge starts at the base and can resume from the same button after reloading", async ({ page }) => {
  await page.goto("/");
  const start = page.locator("#baseView").getByRole("button", { name: "โหมดท้าทาย", exact: true });
  await expect(start).toBeInViewport({ ratio: 0.99 });
  await start.click();
  const chooser = page.getByRole("dialog", { name: "โหมดท้าทาย" });
  await expect(chooser).toBeVisible();
  await chooser.getByRole("button", { name: "ปิด" }).click();
  await expect(page.locator("#baseView")).toBeVisible();
  await start.click();
  await chooser.locator("#challengeList .challenge-card").filter({ hasText: "One Tower" }).getByRole("button").click();
  await expect(chooser).toBeHidden();
  await expect(page.locator("#battleView")).toBeVisible();
  await expect(page.locator("#mode")).toContainText("One Tower");
  await page.reload();
  await start.click();
  await expect(chooser.locator("#challengeStatus")).toContainText("One Tower");
  await chooser.getByRole("button", { name: "เล่นโหมดท้าทายต่อ" }).click();
  await expect(page.locator("#battleView")).toBeVisible();
  await expect(page.locator("#mode")).toContainText("One Tower");
});


test("deploy waits for the decoded battlefield and reveals a painted first frame", async ({ page }) => {
  let releaseArtwork;
  const artworkGate = new Promise(resolve => { releaseArtwork = resolve; });
  let artworkRequested;
  const requested = new Promise(resolve => { artworkRequested = resolve; });
  await page.route("**/assets/art/battlefield.webp", async route => {
    artworkRequested();
    await artworkGate;
    await route.continue();
  });

  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const deploy = page.locator("#deployBtn");
    await expect(deploy).toBeEnabled();
    // The request must start from the lobby, before the player clicks.
    await requested;
    await page.evaluate(() => {
      const battle = document.getElementById("battleView");
      const canvas = document.getElementById("game");
      const observer = new MutationObserver(() => {
        if (battle.hidden) return;
        observer.disconnect();
        window.firstBattlePixels = Array.from(canvas.getContext("2d").getImageData(0, 0, 400, 320).data);
      });
      observer.observe(battle, { attributes: true, attributeFilter: ["hidden"] });
    });
    await deploy.click();
    await expect(deploy).toHaveAttribute("aria-busy", "true");
    await expect(deploy).toContainText("กำลังโหลดสนามรบ");
    await expect(page.locator("#baseView")).toBeVisible();
    await expect(page.locator("#battleView")).toBeHidden();
    releaseArtwork();
    await expect(page.locator("#battleView")).toBeVisible();
    const matches = await page.evaluate(async () => {
      const image = new Image();
      image.src = new URL("assets/art/battlefield.webp", document.baseURI).href;
      await image.decode();
      const reference = document.createElement("canvas");
      reference.width = 400;
      reference.height = 775;
      const ctx = reference.getContext("2d");
      ctx.drawImage(image, 0, 0, 400, 775);
      const expected = ctx.getImageData(0, 0, 400, 320).data;
      return expected.every((value, i) => value === window.firstBattlePixels?.[i]);
    });
    expect(matches).toBe(true);
    await expect(page.locator("#game")).toBeVisible();
    await expect(page.locator("#startWaveBtn")).toBeDisabled();
  } finally {
    releaseArtwork();
  }
});

test("failed battlefield artwork still allows a playable fallback map", async ({ page }) => {
  await page.route("**/assets/art/battlefield.webp", route => route.abort());
  await page.goto("/");
  await page.locator("#deployBtn").click();
  await expect(page.locator("#battleView")).toBeVisible();
  const hasLane = await page.locator("#game").evaluate(canvas => {
    const ctx = canvas.getContext("2d");
    const edge = ctx.getImageData(10, 100, 1, 1).data;
    const lane = ctx.getImageData(150, 100, 1, 1).data;
    return edge[3] === 255 && lane[3] === 255 && edge[0] !== lane[0];
  });
  expect(hasLane).toBe(true);
  await expect(page.locator("#quickBuildBtn")).toBeEnabled();
});
