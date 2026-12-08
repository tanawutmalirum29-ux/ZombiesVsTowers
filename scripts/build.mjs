import { cp, mkdir, rm } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const output = new URL("dist/", root);
await rm(output, { recursive: true, force: true });
await mkdir(output);
for (const entry of ["index.html", "assets", "scr", "_headers", "404.html"]) {
  await cp(new URL(entry, root), new URL(entry, output), { recursive: true });
}
console.log("Built static game in dist/");
