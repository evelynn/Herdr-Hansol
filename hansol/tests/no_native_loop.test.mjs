import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const MOD = new URL("../mods/hansol/", import.meta.url);
const MOSSES_DIR = new URL("../mods/hansol/mosses/", import.meta.url);
const TURN_DIR = new URL("../mods/hansol/mosses/turn/", import.meta.url);

const TURN_TARGETS = [
  "carrier-comet",
  "carrier-needles",
  "carrier-moons",
  "carrier-north",
  "carrier-south",
  "ring-seg",
  "arc-work",
  "arc-shell",
];

test("mosses.js and mz-carrier-art.js contain no native .loop( or .spin( calls", () => {
  for (const file of ["mosses.js", "mz-carrier-art.js"]) {
    const text = readFileSync(new URL(file, MOD), "utf8");
    assert.equal(text.includes(".loop("), false, `${file} must not call .loop(`);
    assert.equal(text.includes(".spin("), false, `${file} must not call .spin(`);
  }
});

test("main.js band() contains no native .loop( or .spin( calls", () => {
  const text = readFileSync(new URL("main.js", MOD), "utf8");
  const start = text.indexOf("  band(list) {");
  const end = text.indexOf("  pressChip(", start);
  assert.ok(start > 0 && end > start, "located band(list) in main.js");
  const bandBody = text.slice(start, end);
  assert.equal(bandBody.includes(".loop("), false, "main.js band() must not call .loop(");
  assert.equal(bandBody.includes(".spin("), false, "main.js band() must not call .spin(");
});

test("mosses/turn contains 72 x 8 = 576 rotated SVGs wrapping each original SVG body", () => {
  const files = readdirSync(TURN_DIR).filter((f) => f.endsWith(".svg"));
  assert.equal(files.length, 72 * TURN_TARGETS.length, `expected 576 files, got ${files.length}`);

  for (const name of TURN_TARGETS) {
    const orig = readFileSync(new URL(`${name}.svg`, MOSSES_DIR), "utf8").replace(/\r\n/g, "\n");
    const openMatch = orig.match(/<svg\b[^>]*>/);
    const closeIdx = orig.lastIndexOf("</svg>");
    assert.ok(openMatch && closeIdx > 0, `valid original SVG: ${name}.svg`);
    const inner = orig.slice(openMatch.index + openMatch[0].length, closeIdx);
    const vbMatch = openMatch[0].match(/viewBox="([^"]+)"/);
    const [vx, vy, vw, vh] = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    const fmt = (v) => (Number.isInteger(v) ? String(v) : String(v));
    const cx = fmt(vx + vw / 2), cy = fmt(vy + vh / 2);

    for (let i = 0; i < 72; i++) {
      const fname = `${name}-${String(i).padStart(2, "0")}.svg`;
      const rot = readFileSync(new URL(fname, TURN_DIR), "utf8").replace(/\r\n/g, "\n");
      const expectedG = `<g transform="rotate(${i * 5} ${cx} ${cy})">`;
      assert.ok(rot.includes(expectedG), `${fname} has ${expectedG}`);
      assert.ok(rot.includes(inner), `${fname} preserves original SVG body`);
    }
  }
});
