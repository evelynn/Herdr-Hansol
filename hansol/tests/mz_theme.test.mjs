// MOSSES colour themes (mosses-model.js THEMES, toneOf): node --test hansol/tests/mz_theme.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { THEMES, themeFor, toneOf } from "../mods/hansol/mosses-model.js";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex) => rgb(hex).reduce((sum, value, i) => {
  const channel = value / 255;
  return sum + [0.2126, 0.7152, 0.0722][i] * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
}, 0);

test("Nuxt is the default for new and retired theme preferences", () => {
  const layout = JSON.parse(readFileSync(new URL("../layouts/hansol.json", import.meta.url), "utf8"));
  for (const key of [undefined, "neon", "cyber", "synth", "toxic", "blue"]) assert.equal(themeFor(key).key, "nuxt");
  assert.equal(layout.theme, themeFor().term);
  assert.equal(layout.background, toneOf("#050914", themeFor()));
  assert.equal(layout.colors.accent, themeFor().neon);
});
test("surface overrides preserve alpha and monochrome accents stay neutral", () => {
  assert.equal(toneOf("#0a1323d9", themeFor("sentry")), "#1f1633d9");
  const [r, g, b] = rgb(toneOf("#7ff0ff", themeFor("raycast")));
  assert.equal(r, g);
  assert.equal(r, b);
});
test("cyan highlights take the accent's hue; state colours stay", () => {
  const storybook = themeFor("storybook");
  const [r, g, b] = rgb(toneOf("#7ff0ff", storybook));
  assert.ok(r > b && b > g, "pink highlight");
  for (const t of THEMES) for (const c of ["#F28C28", "#27AE60", "#c4a8ff", "#f0788a"]) assert.equal(toneOf(c, t), c);
});
test("only the six selectable themes ship with matching backdrops and terminal palettes", () => {
  const dir = new URL("../mods/hansol/mosses/", import.meta.url), themes = new URL("../themes/", import.meta.url);
  assert.deepEqual(THEMES.map((t) => t.key), ["nuxt", "linear", "langchain", "sentry", "storybook", "raycast"]);
  assert.deepEqual(readdirSync(themes).filter((name) => /^mosses.*\.json$/.test(name)).sort(), THEMES.map((t) => `${t.term}.json`).sort());
  assert.deepEqual(readdirSync(dir).filter((name) => /^bg-.*\.jpg$/.test(name)).sort(), THEMES.map((t) => t.bg).sort());
  for (const t of THEMES) {
    assert.match(t.neon, /^#[0-9a-f]{6}$/i); assert.match(t.work, /^#[0-9a-f]{6}$/i);
    assert.ok(existsSync(new URL(t.bg, dir)), t.bg);
    const terminal = JSON.parse(readFileSync(new URL(`${t.term}.json`, themes), "utf8"));
    assert.equal(terminal.cursor, t.neon);
    assert.equal(terminal.colors.working, t.work);
    assert.equal(terminal.background, toneOf("#0b1628", t));
    assert.ok((luminance(t.neon) + 0.05) / (luminance(terminal.background) + 0.05) >= 4.5, t.key);
  }
});

test("working stays distinct from approval, report and shell in every theme", () => {
  const hue = (hex) => { const n = rgb(hex), mx = Math.max(...n), d = mx - Math.min(...n);
    const h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; return (h * 60 + 360) % 360; };
  const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const states = { approval: hue("#F28C28"), report: hue("#27AE60"), shell: hue("#c4a8ff") };
  for (const t of THEMES) for (const [s, h] of Object.entries(states)) assert.ok(gap(hue(t.work), h) >= 30, `${t.key} working colour too close to ${s}`);
});

test("Nuxt carries its neutral palette through to the terminal and keeps report green", () => {
  const nuxt = themeFor("nuxt");
  const terminal = JSON.parse(readFileSync(new URL("../themes/mosses-nuxt.json", import.meta.url), "utf8"));
  assert.equal(toneOf("#0A1323d9", nuxt), "#111111d9");
  assert.equal(toneOf("#22364f", nuxt), "#262626");
  assert.equal(toneOf("#27AE60", nuxt), "#27AE60");
  assert.equal(terminal.background, "#111111");
  assert.equal(terminal.foreground, "#e5e5e5");
  assert.equal(terminal.colors.canvas, "#0a0a0a");
  assert.equal(terminal.cursor, nuxt.neon);
  assert.equal(nuxt.neon, "#00dc82");
  assert.ok((luminance(nuxt.neon) + 0.05) / (luminance("#27ae60") + 0.05) >= 1.5);
});
test("swatch colours are distinct even when a palette is monochrome", () => {
  for (const [i, a] of THEMES.entries()) for (const b of THEMES.slice(i + 1)) {
    const channels = rgb(b.neon);
    assert.ok(rgb(a.neon).some((value, index) => Math.abs(value - channels[index]) >= 50), `${a.key} / ${b.key}`);
  }
});
