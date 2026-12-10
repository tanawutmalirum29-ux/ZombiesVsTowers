import { cp, mkdir, rm, readdir, readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const output = new URL("dist/", root);

// Fail closed if an old developer module or its bypass is accidentally
// restored. The normal simulation/asset tools under tests/ and devtools/
// remain available to maintainers but never ship with the static game.
const retiredFile = /^(?:devState|devTools|debugConsole)\.js$/;
const retiredCode = /\b(?:DEV_MODE|DEV_PAUSE|DEV_TOWER_IMMORTAL|GAME_SPEED|clearWaveInstantFull|creditDevOnlyKill|initDevTools|initDebugConsole)\b|(?:devState|devTools|debugConsole)\.js/;
async function auditRuntime(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), folder);
    if (entry.isDirectory()) await auditRuntime(url);
    else if (entry.isFile()) {
      if (retiredFile.test(entry.name)) throw Error("Retired developer module: " + url.pathname);
      if (entry.name.endsWith(".js") && retiredCode.test(await readFile(url, "utf8"))) {
        throw Error("Retired developer control in runtime: " + url.pathname);
      }
    }
  }
}
await auditRuntime(new URL("scr/", root));
if (retiredCode.test(await readFile(new URL("index.html", root), "utf8"))) {
  throw Error("Retired developer control in game entry point");
}
await rm(output, { recursive: true, force: true });
await mkdir(output);
for (const entry of ["index.html", "assets", "scr", "_headers", "404.html"]) {
  await cp(new URL(entry, root), new URL(entry, output), { recursive: true });
}
console.log("Built static game in dist/");
