// MOSSES colour themes: themes/mosses-<key>.json from themes/mosses.json through toneOf (mods/hansol/mosses-model.js THEMES).
//   node hansol/tools/mosses-terminal-themes.mjs <mosses-model.js> <mosses.json> <out dir>
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [model, base, outDir] = process.argv.slice(2);
const { THEMES, toneOf } = await import(pathToFileURL(model).href);
const src = JSON.parse(readFileSync(base, "utf8"));
for (const t of THEMES) {
  if (!t.tone) continue;
  const tn = (c) => toneOf(c, t), o = structuredClone(src);
  o.background = tn(src.background); o.foreground = tn(src.foreground); o.selection = tn(src.selection); o.cursor = t.neon;
  o.ansi[0] = tn(src.ansi[0]); o.ansi[8] = tn(src.ansi[8]);
  for (const k of ["canvas", "chrome", "surface", "popover", "raised", "hover", "selected", "border", "input", "foreground", "muted", "dim", "solid", "solid_foreground", "accent_foreground"]) o.colors[k] = tn(src.colors[k]);
  o.colors.accent = t.neon; o.colors.working = t.work;
  writeFileSync(outDir + "/" + t.term + ".json", JSON.stringify(o, null, 2) + "\n");
  console.log(t.term, o.background, o.cursor);
}