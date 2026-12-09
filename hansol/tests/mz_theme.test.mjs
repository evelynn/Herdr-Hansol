// MOSSES colour themes (mosses-model.js THEMES, toneOf): node --test hansol/tests/mz_theme.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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

test("every added theme keeps the states apart (approval, working, report, shell); the default neon is the original design, kept", () => {
  const hue = (hex) => { const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(...n), d = mx - Math.min(...n);
    const h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; return (h * 60 + 360) % 360; };
  const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const states = { approval: hue("#F28C28"), report: hue("#27AE60"), shell: hue("#c4a8ff") };
  for (const t of THEMES.filter((t) => t.tone)) for (const [what, c] of [["work", t.work], ["neon", t.neon]]) for (const [s, h] of Object.entries(states))
    assert.ok(gap(hue(c), h) >= 30, `${t.key} ${what} ${c} too close to ${s}`);
});
test("the added themes' accents stay apart from each other and from the default", () => {
  const hue = (hex) => { const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(...n), d = mx - Math.min(...n);
    const h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; return (h * 60 + 360) % 360; };
  for (const a of THEMES) for (const b of THEMES) if (a !== b) { const g = Math.abs(hue(a.neon) - hue(b.neon)); assert.ok(Math.min(g, 360 - g) >= 30, `${a.key} / ${b.key}`); }
});
