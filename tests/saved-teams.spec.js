import { test, expect } from "@playwright/test";

const rowKey = "tvz_local_player";
async function seed(page) {
  await page.addInitScript(key => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({
    balance_version: 3, diamonds: 140, money: 2000, tower_inventory: { healer: 1, rapid: 1 },
    modules: {stock: {optics: 1}}, placed_towers: [{type:"soldier",level:3,slotIndex:1,totalInvest:40}],
    }));
  }, rowKey);
  await page.goto("/");
  await expect(page.locator("#deployBtn")).toBeEnabled();
}

test("team editor reserves, upgrades, equips, moves and reloads an inactive team", async ({ page }) => {
  await seed(page);
  const open = page.locator("#baseView [data-action=teams]");
  await open.click();
  const editor = page.locator("#savedTeams");
  const tab = id => editor.locator(`[data-team="${id}"]`);
  const tile = i => editor.locator(`[data-slot="${i}"]`);
  await expect(tab(1)).toHaveAttribute("data-active","");
  await expect(tab(4)).toContainText("40");
  await expect(tab(5)).toContainText("100");
  await tab(2).click();
  await tile(6).click();
  await editor.locator("[data-place=rapid]").click();
  await tile(6).click();
  await editor.locator("[data-action=upgrade]").click();
  await expect(tile(6)).toContainText("Lv.2");
  await editor.locator("#utility summary").click();
  await editor.getByText("กล้องเล็ง", {exact:true}).last().click();
  await expect(tile(6).locator(".module-art")).toBeVisible();
  await editor.locator("[data-action=move]").click();
  await tile(3).click();
  await expect(tile(3)).toContainText("Lv.2");
  await page.reload();
  await open.click();
  await expect(tab(1)).toHaveAttribute("data-active","");
  await tab(2).click();
  await expect(tile(3)).toContainText("Lv.2");
  await expect(tile(3).locator(".module-art")).toBeVisible();
});

test("renamed teams activate, survive reload, and preview the removal refund", async ({ page }, info) => {
  await seed(page);
  await page.evaluate(async () => {
    const { api } = await import("/scr/systems/api.js");
    await api.placeTower("rapid",3,{team:2});
    await api.upgradeTower(3,{team:2});
    await api.equipModule(3,"utility","optics",{team:2});
  });
  const open = page.locator("#baseView [data-action=teams]");
  const editor = page.locator("#savedTeams");
  const tab = id => editor.locator(`[data-team="${id}"]`);
  const tile = i => editor.locator(`[data-slot="${i}"]`);
  await open.click();
  await tab(2).click();
  await editor.locator("[data-action=name]").click();
  await editor.getByRole("textbox").fill("แนวหน้า");
  await editor.getByRole("button",{name:"บันทึกชื่อ"}).click();
  await expect(editor.locator("h3")).toHaveText("แนวหน้า");
  await expect(tab(1)).toHaveAttribute("data-active","");
  await editor.locator("[data-action=activate]").click();
  await expect(tab(2)).toHaveAttribute("data-active","");
  await tile(9).click();
  await editor.locator("[data-place=healer]").click();
  await tab(2).click();
  await expect(editor.locator(".formation-slot")).toHaveCount(10);
  const box = await editor.locator(".formation-grid").boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
  await info.attach("saved-teams-" + info.project.name, {body: await page.screenshot(), contentType:"image/png"});
  await page.reload();
  await open.click();
  await expect(editor.locator("h3")).toHaveText("แนวหน้า");
  await expect(tile(3).locator(".module-art")).toBeVisible();
  await tile(3).click();
  await editor.locator("[data-action=remove]").click();
  await expect(page.locator("#gameActionDescription")).toContainText("กล้องเล็ง");
  await page.locator("#gameActionAccept").click();
  await expect(tile(3)).toHaveAttribute("aria-label", /ว่าง/);
  await expect(editor.locator(".team-summary")).toContainText("พร้อมจัดทีม 1");
});

test("two tabs share a single wallet and cannot reserve the last copy twice", async ({page,context}) => {
  await seed(page);
  const second = await context.newPage();
  await second.goto("/");
  await expect(second.locator("#deployBtn")).toBeEnabled();
  const buy = (tab,id) => tab.evaluate(async team => (await import("/scr/systems/api.js")).api.unlockTeam(team),id);
  for (const id of [4,5]) await Promise.all([buy(page,id),buy(second,id)]);
  const place = (tab,team) => tab.evaluate(async id => (await import("/scr/systems/api.js")).api.placeTower("healer",0,{team:id}), team);
  const results = await Promise.allSettled([place(page,4),place(second,5)]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  await page.close();
  await second.close();
  const reopened = await context.newPage();
  await reopened.goto("/");
  await expect(reopened.locator("#deployBtn")).toBeEnabled();
  const row = await reopened.evaluate(key => JSON.parse(localStorage.getItem(key)),rowKey);
  expect(row.diamonds).toBe(0);
  expect(row.tower_inventory.healer).toBe(0);
  expect(row.saved_teams.teams.flatMap(t => t.towers || []).filter(t => t.type === "healer")).toHaveLength(1);
});

test("closing the browser preserves the saved campaign team", async ({ browserName, playwright, baseURL }, info) => {
  const profile = info.outputPath("profile");
  const launch = () => playwright[browserName].launchPersistentContext(profile, {
    ...info.project.use.launchOptions, baseURL, viewport:info.project.use.viewport,
  });
  let context = await launch();
  try {
    const page = await context.newPage();
    await seed(page);
    await page.evaluate(async () => {
      const { api } = await import("/scr/systems/api.js");
      await api.unlockTeam(4);
      await api.renameTeam(4, "ประจำฐาน");
      await api.placeTower("rapid", 4, {team:4});
      await api.equipModule(4, "utility", "optics", {team:4});
      await api.setTowerTarget(4, "targetMode", "bossFirst", {team:4});
      await api.activateTeam(4);
    });
    const read = page => page.evaluate(async () => {
      const { api } = await import("/scr/systems/api.js");
      const {savedTeams, placedTowers, diamonds, towerInventory, playerData} = await api.getState();
      return {savedTeams, placedTowers, diamonds, towerInventory, modules:playerData.modules};
    });
    const before = await read(page);
    await context.close();
    context = await launch();
    const reopened = await context.newPage();
    await reopened.goto("/");
    await expect(reopened.locator("#deployBtn")).toBeEnabled();
    expect(await read(reopened)).toEqual(before);
  } finally { await context.close(); }
});
