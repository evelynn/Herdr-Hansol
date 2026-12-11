// MOSSES colour themes (mosses-model.js THEMES, toneOf): node --test hansol/tests/mz_theme.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { THEMES, toneOf } from "../mods/hansol/mosses-model.js";

test("the default theme changes no colour", () => {
  for (const c of ["#0a1323", "#8fb4d84d", "#56d3ea", "#F28C28"]) assert.equal(toneOf(c, THEMES[0]), c);
});
test("navy plates move to the theme's hue, alpha kept", () => {
  const synth = THEMES.find((t) => t.key === "synth"), out = toneOf("#0a1323d9", synth);
  assert.match(out, /^#[0-9a-f]{6}d9$/);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(out.slice(i, i + 2), 16));
  assert.ok(r > g && b > g, `violet-ish: ${out}`);
});
test("cyan highlights take the accent's hue; state colours stay", () => {
  const cyber = THEMES.find((t) => t.key === "cyber");
  const [r, , b] = [1, 3, 5].map((i) => parseInt(toneOf("#7ff0ff", cyber).slice(i, i + 2), 16));
  assert.ok(r > 200, "pink-ish");
  for (const c of ["#F28C28", "#27AE60", "#c4a8ff", "#f0788a"]) assert.equal(toneOf(c, cyber), c);
});
test("every theme has its pictures and terminal colours", () => {
  const dir = new URL("../mods/hansol/mosses/", import.meta.url), themes = new URL("../themes/", import.meta.url);
  const keys = new Set();
  for (const t of THEMES) {
    assert.ok(!keys.has(t.key)); keys.add(t.key);
    assert.match(t.neon, /^#[0-9a-f]{6}$/i); assert.match(t.work, /^#[0-9a-f]{6}$/i);
    assert.ok(existsSync(new URL(t.bg, dir)), t.bg);
    assert.ok(existsSync(new URL(`${t.term}.json`, themes)), t.term);
  }
});

test("working stays distinct from approval, report and shell in every added theme", () => {
  const hue = (hex) => { const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(...n), d = mx - Math.min(...n);
    const h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; return (h * 60 + 360) % 360; };
  const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const states = { approval: hue("#F28C28"), report: hue("#27AE60"), shell: hue("#c4a8ff") };
  for (const t of THEMES.filter((t) => t.tone)) for (const [what, c] of [["work", t.work], ["neon", t.neon]]) for (const [s, h] of Object.entries(states)) {
    if (t.key === "nuxt" && what === "neon" && s === "report") continue; // the Nuxt mint and report green are checked by luminance below
    assert.ok(gap(hue(c), h) >= 30, `${t.key} ${what} ${c} too close to ${s}`);
  }
});

test("Nuxt carries its neutral palette through to the terminal and keeps report green", () => {
  const nuxt = THEMES.find((t) => t.key === "nuxt");
  const terminal = JSON.parse(readFileSync(new URL("../themes/mosses-nuxt.json", import.meta.url), "utf8"));
  assert.equal(toneOf("#0A1323d9", nuxt), "#111111d9");
  assert.equal(toneOf("#22364f", nuxt), "#262626");
  assert.equal(toneOf("#27AE60", nuxt), "#27AE60");
  assert.equal(terminal.background, "#111111");
  assert.equal(terminal.foreground, "#e5e5e5");
  assert.equal(terminal.colors.canvas, "#0a0a0a");
  assert.equal(terminal.cursor, nuxt.neon);
  assert.equal(nuxt.neon, "#00dc82");
  const luminance = (hex) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const channel = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
  assert.ok((luminance(nuxt.neon) + 0.05) / (luminance("#27ae60") + 0.05) >= 1.5);
});
test("the added themes' accents stay apart from each other and from the default", () => {
  const hue = (hex) => { const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(...n), d = mx - Math.min(...n);
    const h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; return (h * 60 + 360) % 360; };
  for (const a of THEMES) for (const b of THEMES) if (a !== b) { const g = Math.abs(hue(a.neon) - hue(b.neon)); assert.ok(Math.min(g, 360 - g) >= 30, `${a.key} / ${b.key}`); }
});
