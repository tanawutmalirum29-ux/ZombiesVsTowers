// Each tower occupies a 128 px tile with its swivel joint at the center.
// Zombies use centered 96 px tiles. The last entry in each row is their visible half-height.
const towerFrames = new Map([
  "normal", "rapid", "soldier", "gunner", "sharpshooter1", "sharpshooter2", "crusher", "vanguard",
  "lightning", "storm", "healer", "diamond_cannon", "executioner", "sentinel", "artillery", "flak",
  "breacher", "coil", "cryo", "seismic", "prism_cannon", "pomegranate_storm", "normal_evo1", "rapid_evo1",
  "soldier_evo1", "gunner_evo1", "sharpshooter1_evo1", "sharpshooter2_evo1", "lightning_evo1", "diamond_cannon_evo1",
].map((type, index) => [type, index]));

const zombieFrames = new Map([
  ["ground_melee", 40, .46], ["swarm_fast", 32, .47], ["armored_ground", 44, .47], ["brute_ground", 51, .46],
  ["ground_ranged", 41, .47], ["siege_ground", 48, .47], ["ground_lightning", 43, .47], ["boss_ground", 60, .46],
  ["air_melee", 46, .28], ["air_swarm", 36, .31], ["air_ranged", 49, .45], ["air_gunship", 54, .35],
  ["air_lightning", 49, .34], ["boss_air", 65, .41],
].map(([type, size, halfHeight], frame) => [type, { frame, size, halfHeight }]));

const towerSheets = { default: { file: "outpost-towers.webp" }, Songkran: { file: "songkran-towers.webp" } };
const zombieSheets = { default: { file: "outpost-zombies.webp" }, Songkran: { file: "songkran-zombies.webp" } };

async function loadAtlas(filename) {
  const image = new Image();
  image.src = new URL(`../../assets/art/${filename}`, import.meta.url).href;
  try {
    await image.decode();
    return image;
  } catch {
    // The procedural renderers still let the player build and fight if an image fails to load.
    return null;
  }
}

function spriteSheet(sheets, skin) {
  const sheet = skin === "Songkran" ? sheets.Songkran : sheets.default;
  sheet.ready ??= loadAtlas(sheet.file).then(image => { sheet.image = image; });
  return sheet;
}

export function loadTowerSprites(skin) {
  return spriteSheet(towerSheets, skin).ready;
}

export function loadZombieSprites(skin) {
  return spriteSheet(zombieSheets, skin).ready;
}

function drawTile(ctx, atlas, frame, columns, tile, x, y, width, height) {
  ctx.drawImage(atlas, (frame % columns) * tile, Math.floor(frame / columns) * tile,
    tile, tile, x, y, width, height);
}

export function drawOutpostTower(ctx, tower, skin) {
  const frame = towerFrames.get(tower.type);
  const atlas = spriteSheet(towerSheets, skin).image;
  if (!atlas || frame === undefined) return false;
  const recoil = Math.min(1, Math.max(0, tower.fireAnim || 0) / .08) * 2;
  drawTile(ctx, atlas, frame, 8, 128, -32 - recoil, -32, 64, 64);
  return true;
}

export function drawEmplacement(ctx, tower, skin) {
  // A stationary steel collar with four bolted feet keeps the rotation readable.
  const festival = skin === "Songkran";
  ctx.fillStyle = "#172018";
  ctx.fillRect(-14, -13, 28, 30);
  ctx.fillRect(-16, -8, 32, 19);
  ctx.fillStyle = festival ? "#387d80" : "#515e44";
  ctx.fillRect(-13, -12, 26, 25);
  ctx.fillStyle = festival ? "#1c535a" : "#303e30";
  ctx.fillRect(-14, -8, 28, 17);
  ctx.fillStyle = festival ? "#e4ba68" : "#91977a";
  ctx.fillRect(-10, -13, 20, 2);
  for (const x of [-14, 9]) {
    for (const y of [-12, 8]) {
      ctx.fillStyle = "#19231c";
      ctx.fillRect(x, y, 6, 6);
      ctx.fillStyle = festival ? "#e4ba68" : "#819074";
      ctx.fillRect(x + 1, y + 1, 3, 2);
    }
  }
  if (tower.dead) {
    ctx.fillStyle = "#171c18";
    ctx.fillRect(-8, -7, 16, 14);
    ctx.fillStyle = "#ce8751";
    ctx.fillRect(-5, -1, 10, 2);
  }
}

export function drawOutpostZombie(ctx, z, family, skin) {
  const art = zombieFrames.get(z.subtype) ?? zombieFrames.get(family);
  const atlas = spriteSheet(zombieSheets, skin).image;
  if (!atlas || !art) return false;

  const preview = z.preview === true;
  const air = z.moveType === "air";
  const size = preview ? Math.min(ctx.canvas.width, ctx.canvas.height) * .92 : art.size;
  const stride = Math.sin(z.animTime || 0);
  const angle = z.aimAngle || 0;
  const step = Math.abs(stride);
  const moving = preview || Math.abs(z.vx) + Math.abs(z.vy) > 4;
  const lift = air ? -3 + stride * 1.8 : moving ? -step * 1.5 : -step * .5;
  const strike = !preview && z.attackTimer > z.attackCooldown - .14
    ? Math.max(0, (z.attackTimer - z.attackCooldown + .14) / .14) : 0;
  const reach = z.attackMode === "melee" ? 2.5 : -1.5;
  const halfHeight = size * art.halfHeight;

  ctx.save();
  ctx.translate(preview ? ctx.canvas.width / 2 : z.x, preview ? ctx.canvas.height / 2 : z.y);
  if (!preview) {
    ctx.fillStyle = air ? "#0d191961" : "#111b18a8";
    ctx.beginPath();
    ctx.ellipse(0, halfHeight + (air ? 3 : -1), size * (air ? .18 : .27), air ? 2 : 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.translate(Math.cos(angle) * strike * reach, lift + Math.sin(angle) * strike * reach);
  const facing = !preview && Math.cos(angle) < -.18 ? -1 : 1;
  ctx.scale(facing * (air ? 1 + stride * .025 : 1), air ? 1 - stride * .04 : 1);
  if (!air && moving) ctx.rotate(stride * .024);
  drawTile(ctx, atlas, art.frame, 4, 96, -size / 2, -size / 2, size, size);
  ctx.restore();

  if (!preview) {
    const width = z.isBoss ? 40 : 23;
    const x = -Math.floor(width / 2);
    const y = Math.round(-halfHeight - (air ? 11 : 7));
    ctx.fillStyle = "#161c17";
    ctx.fillRect(x - 1, y - 1, width + 2, 5);
    ctx.fillStyle = "#523d2f";
    ctx.fillRect(x, y, width, 3);
    ctx.fillStyle = z.bossPhase >= 2 ? "#ff7358" : "#e6a059";
    ctx.fillRect(x, y, Math.round(width * Math.max(0, Math.min(1, z.hp / z.maxHp))), 3);
    if (z.isBoss) {
      ctx.fillStyle = "#30271c";
      for (const threshold of [.2, .5]) ctx.fillRect(x + Math.round(width * threshold), y, 1, 3);
    }
    if (z.regenPercent > 0 && z.hp < z.maxHp) {
      ctx.fillStyle = "#b0e778";
      ctx.fillRect(x + width + 3, y + 1, 5, 1);
      ctx.fillRect(x + width + 5, y - 1, 1, 5);
    }
  }
  ctx.restore();
  return true;
}
