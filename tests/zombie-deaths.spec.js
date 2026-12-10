import { test, expect } from "@playwright/test";

test("every zombie and equipped skin draws 20 distinct death cels, mirrored and on the correct layer", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#deployBtn")).toBeEnabled();
  const issues = await page.evaluate(async () => {
    const { ENEMY_BASE } = await import("/scr/data/waveConfig.js");
    const { DEATH_CLIPS, DEATH_FRAMES, DEATH_TILE, DEATH_COLUMNS, addZombieDeath, drawZombieDeaths, zombieDeathSheet } =
      await import("/scr/render/zombieDeaths.js");
    const problems = [];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const ctx = canvas.getContext("2d");
    const draw = ctx.drawImage.bind(ctx);
    let crop, mirrored;
    ctx.drawImage = (image, sx, sy, ...rest) => {
      crop = sy / DEATH_TILE * DEATH_COLUMNS + sx / DEATH_TILE;
      mirrored = ctx.getTransform().a < 0;
      draw(image, sx, sy, ...rest);
    };
    for (const [type, enemy] of Object.entries(ENEMY_BASE)) for (const skin of ["default", "Songkran"]) {
      const clip = DEATH_CLIPS[type], sheet = zombieDeathSheet(type, skin);
      await sheet.ready;
      if (!clip || sheet.image?.width !== DEATH_COLUMNS * DEATH_TILE || sheet.image.height !== 4 * DEATH_TILE) {
        problems.push(type + "/" + skin); continue;
      }
      const list = [];
      addZombieDeath(list, { x: 47, y: 42, moveType: enemy.type, aimAngle: Math.PI }, type, skin);
      const pictures = new Set();
      for (let f = 0; f < DEATH_FRAMES; f++) {
        list[0].age = (f + .1) / clip.fps;
        const airborne = enemy.type === "air" && f < clip.contact;
        ctx.clearRect(0, 0, 96, 96);
        crop = -1;
        drawZombieDeaths(ctx, list, !airborne);
        if (crop !== -1) problems.push([type, skin, f, "wrong layer"]);
        drawZombieDeaths(ctx, list, airborne);
        if (crop !== f || !mirrored) problems.push([type, skin, f, "wrong cel or facing"]);
        pictures.add(canvas.toDataURL());
      }
      if (pictures.size !== 20) problems.push([type,skin,pictures.size]);
    }
    return problems;
  });
  expect(issues).toEqual([]);
});

test("the last kill earns credit once and finishes falling during the briefing", async ({ page }) => {
  await page.goto("/");
  await page.locator("#deployBtn").click();
  await page.evaluate(async () => {
    const { state } = await import("/scr/core/state.js");
    const { api } = await import("/scr/systems/api.js");
    const { applyFullGameData } = await import("/scr/systems/saveSystem.js");
    const { spawnWave } = await import("/scr/systems/waveController.js");
    const { Zombie } = await import("/scr/entities/Zombie.js");
    const { zombieDeathSheet } = await import("/scr/render/zombieDeaths.js");
    applyFullGameData((await api.placeTower("normal", 0)).state);
    applyFullGameData((await api.equipZombieSkin("ground_melee", "Songkran")).state);
    const sheet = zombieDeathSheet("ground_melee", "Songkran");
    await sheet.ready;
    await spawnWave();
    const z = new Zombie("ground", 12, 30, 5, 1, false, "melee", 0, 0, 0, "ground_melee");
    Object.assign(z, { x: 120, y: 260, hp: 0 });
    Object.assign(state, { spawnQueue: [], zombiesPendingSpawn: 0, zombiesTotalThisWave: 1, zombies: [z] });
    const report = window.deathReport = { credits: 0, duringBriefing: [], revived: false };
    const realKill = api.killZombie.bind(api);
    api.killZombie = (...args) => { report.credits++; return realKill(...args); };
    const ctx = document.querySelector("#game").getContext("2d"), draw = ctx.drawImage.bind(ctx);
    ctx.drawImage = (image, ...args) => {
      if (image === sheet.image && state.planning) {
        report.duringBriefing.push(state.effects.zombieDeaths[0]?.age ?? 0);
        report.revived ||= state.zombies.includes(z);
      }
      draw(image, ...args);
    };
  });
  await expect.poll(() => page.evaluate(() => Math.max(0, ...window.deathReport.duringBriefing))).toBeGreaterThan(.45);
  await expect.poll(() => page.evaluate(async () => (await import("/scr/core/state.js")).state.effects.zombieDeaths.length)).toBe(0);
  const { credits, revived } = await page.evaluate(() => window.deathReport);
  expect(credits).toBe(1);
  expect(revived).toBe(false);
});
