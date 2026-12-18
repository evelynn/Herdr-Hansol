import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { loadMosses } from "./mosses-load.mjs";

// 2026-12-15 (user): a flagship at work carries a blue neon light running round its outline (mosses-ships.js, by tools/mosses-assets.py), not faster engines.
const { SHIP_LINES } = await import("../mods/hansol/mosses-ships.js");
/** The alpha of an RGBA picture: (x, y) -> 0..255 (0 outside it). */
function alphaOf(file) {
  const b = readFileSync(new URL("../mods/hansol/mosses/" + file, import.meta.url)), w = b.readUInt32BE(16), h = b.readUInt32BE(20), parts = []; assert.deepEqual([b[24], b[25], b[28]], [8, 6, 0], file + ": RGBA, 8 bits, not interlaced");
  for (let p = 8; p < b.length; p += 12 + b.readUInt32BE(p)) if (b.toString("latin1", p + 4, p + 8) === "IDAT") parts.push(b.subarray(p + 8, p + 8 + b.readUInt32BE(p)));
  const raw = inflateSync(Buffer.concat(parts)), L = w * 4, px = Buffer.alloc(L * h);
  for (let y = 0; y < h; y++) for (let x = 0, f = raw[y * (L + 1)]; x < L; x++) { const A = x > 3 ? px[y * L + x - 4] : 0, B = y ? px[(y - 1) * L + x] : 0, C = x > 3 && y ? px[(y - 1) * L + x - 4] : 0, P = A + B - C, [pa, pb, pc] = [Math.abs(P - A), Math.abs(P - B), Math.abs(P - C)];
    px[y * L + x] = raw[y * (L + 1) + 1 + x] + [0, A, B, (A + B) >> 1, pa <= pb && pa <= pc ? A : pb <= pc ? B : C][f]; }
  return { w, h, at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : px[(Math.floor(y) * w + Math.floor(x)) * 4 + 3]) };
}
const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

test("each ship's outline: finite, outside its silhouette, inside the margin, evenly spaced, closed", async () => {
  const { SHIP_HS, SHIP_W, SHIP_PAD } = await loadMosses("SHIP_HS", "SHIP_W", "SHIP_PAD"); assert.equal(SHIP_LINES.length, 7);
  for (const [n, line] of SHIP_LINES.entries()) { const pic = alphaOf(`ship-${n + 1}-0.png`), tag = "ship " + (n + 1); assert.deepEqual([pic.w, pic.h], [SHIP_W, SHIP_HS[n]]);
    const steps = line.map((p, i) => gap(p, line[(i + 1) % line.length])), mean = steps.reduce((a, b) => a + b) / steps.length;
    for (const [i, p] of line.entries()) { assert.ok(p.every(Number.isFinite), tag); assert.ok(steps[i] > mean * 0.6 && steps[i] < mean * 1.2, `${tag}: no jump at ${i}`); // (the last one: the seam)
      for (let k = 0; k < 4; k++) { const q = line[(i + 1) % line.length], x = p[0] + ((q[0] - p[0]) * k) / 4, y = p[1] + ((q[1] - p[1]) * k) / 4; assert.ok(pic.at(x, y) <= 110, `${tag}: on the ship at ${x}, ${y}`); }
      assert.ok(p[0] > -SHIP_PAD + 4 && p[1] > -SHIP_PAD + 4 && p[0] < pic.w + SHIP_PAD - 4 && p[1] < pic.h + SHIP_PAD - 4, tag + ": inside the margin"); } }
});

test("a part of the lap: on the outline, the same a lap later, whole over the seam", async () => {
  const { lapPart } = await loadMosses("lapPart");
  for (const line of SHIP_LINES) { const p = lapPart(line, 0.2, 0.3), q = lapPart(line, 1.2, 1.3); assert.equal(p.length, q.length); p.forEach((v, i) => assert.ok(gap(v, q[i]) < 1e-6, "a lap later")); const mean = line.reduce((t, p, i) => t + gap(p, line[(i + 1) % line.length]), 0) / line.length;
    for (const a of [-0.3, 0.95, 0.5]) { const r = lapPart(line, a, a + 0.1); for (let i = 1; i < r.length; i++) assert.ok(gap(r[i], r[i - 1]) < mean * 1.2, "no jump"); const s = lapPart(line, a + 0.1, a + 0.2); assert.ok(gap(r.at(-1), s[0]) < 1e-6, "the next part begins where this ends"); } }
});

test("drawn by a view of its own for a flagship at work only, round each ship, in the cluster and in a system; a lap brings it back", async () => {
  const { MossesPart, MzNeon, MzMoons, SCENE, SHARED, BAD, div, shipBox, SHIP_W, SHIP_PAD, NEON_LAP, SORTIE_MS } = await loadMosses("MzNeon", "MzMoons", "SCENE", "shipBox", "SHIP_W", "SHIP_PAD", "NEON_LAP", "SORTIE_MS");
  const unit = (key, i, status) => ({ id: `${key}-${i}`, status, title: "task", tab: i + 1, space: key, island_title: key, source: "app", address: `${key}-t${i}`, labels: {} });
  const sys = (key, st) => { const units = [unit(key, 0, st), unit(key, 1, "idle")]; return { key: "app:" + key, title: key, units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) }; };
  const systems = [sys("One", "working"), sys("Two", "idle"), sys("Three", "done"), sys("Four", "blocked"), sys("Five", "working")]; SHARED.set("hansol.mzFlag", Object.fromEntries(systems.map((s) => [s.key, s.units[0].id])));
  const part = Object.create(MossesPart.prototype); part.mz = { log: [], plates: new Map(), booted: true };
  const real = Date.now, paint0 = globalThis.window.paint_path, neon = new MzNeon(), moons = new MzMoons(); let clock = 1800000000000, seen = [];
  Date.now = () => clock; globalThis.window.paint_path = (path, colour) => { if (path.w != null) seen.push(...path.polys.map((pts) => ({ w: path.w, colour, pts }))); return paint0(path, colour); };
  const draw = (v = neon) => { seen = []; v.draw(); return seen.filter((s) => s.w > 2); }; // (the running light: the only strokes over 2 px there)
  try { for (const cur of [null, systems[0], systems[1]]) { part.mz.plates = new Map(); part.mzScene(div(), 20, 78, 1000, 900, systems, null, cur); if (!cur) assert.equal(draw().length, 0, "not while it flies in"); clock += SORTIE_MS + 50;
      const at = SCENE.flagSpots.filter((f) => f.st === "working"), a = draw(); assert.equal(at.length, cur === null ? 2 : cur === systems[0] ? 1 : 0); assert.equal(a.length > 0, at.length > 0, cur?.title ?? "cluster");
      const box = at.map((f) => { const [w, h] = shipBox(f.ship, f.k), p = (SHIP_PAD * w) / SHIP_W; return [f.x - w / 2 - p, f.y - h / 2 - p, f.x + w / 2 + p, f.y + h / 2 + p]; });
      for (const s of a) for (const [x, y] of s.pts) assert.ok(box.some(([x0, y0, x1, y1]) => x >= x0 && y >= y0 && x <= x1 && y <= y1), "round a ship at work only");
      assert.equal(draw(moons).length, 0, "not in the moons' view");
      if (at.length) { clock += 700; const b = draw(); assert.notDeepEqual(b[0].pts, a[0].pts, "it runs"); clock += NEON_LAP - 700; assert.deepEqual(draw(), a, "a lap later: the same place"); } }
    SCENE.bodies = []; SCENE.flagSpots = [{ id: "f", ship: 0, x: 200, y: 200, k: 0.96, st: "working", at: 0 }]; assert.ok(draw().length > 0, "a flagship without any moon too");
    assert.deepEqual(BAD, []);
  } finally { Date.now = real; globalThis.window.paint_path = paint0; }
});

test("the neon's paths: all built in the first lap at the clock's ticks, none after it, till a ship moves", async () => {
  const { MzNeon, SCENE, beat, neonPaths, NEON_LAP, NEON_MS } = await loadMosses("MzNeon", "SCENE", "beat", "neonPaths", "NEON_LAP", "NEON_MS"), real = Date.now, v = new MzNeon(); let clock = 1800000000000, tick, draws = 0; Date.now = () => clock;
  try { Object.assign(SCENE, { on: true, w: 1000, h: 900, fxUntil: 0, bodies: [], flagSpots: [{ id: "f", ship: 0, x: 200, y: 200, k: 0.96, st: "working", at: 0 }] });
    beat(v, { timer: { every: (_ms, f) => { tick = f; } } }, () => NEON_MS); const go = (ms, late) => { for (const end = clock + ms; clock < end; clock += 16 + late(clock)) tick({ notify: () => { draws++; v.draw(); } }); };
    go(NEON_LAP + 200, () => 0); const at = () => [...neonPaths.values()].at(-1), first = [...at()]; assert.equal(first.length, NEON_LAP / NEON_MS); assert.ok(first.every(Boolean), "every step"); draws = 0; go(NEON_LAP * 20, (t) => t % 7); // (a timer a little late each time)
    assert.ok(draws > 210, draws + " draws"); assert.equal(at().length, first.length); first.forEach((p, i) => assert.equal(at()[i], p, "the same paths"));
    const one = SCENE.flagSpots[0]; SCENE.flagSpots = [one, { ...one, id: "g", ship: 1, x: 500 }]; v.draw(); assert.equal(at().filter(Boolean).length, 1, "another at work: its own"); assert.ok(first.every((p, i) => [...neonPaths.values()][0][i] === p), "the first ship's are kept");
    SCENE.flagSpots = [{ ...one, x: 260 }]; v.draw(); assert.equal(at().filter(Boolean).length, 1, "moved: from the beginning"); for (let x = 300; x < 330; x++) { SCENE.flagSpots = [{ ...one, x }]; v.draw(); } assert.equal(neonPaths.size, 8, "not more and more");
  } finally { Date.now = real; }
});

test("each state's outline: amber and quick for a decision, green and calm for a report, none of these at work (its neon: above) or idle", async () => {
  const { flagSprite, LOG } = await loadMosses("flagSprite"), sample = (st, t) => { LOG.on = []; flagSprite(0, 0.96, st, false, t); const on = LOG.on.filter((e) => /ship-\d-[56]\.png$/.test(e.src ?? "")); LOG.on = null; return on[0]; };
  for (const st of ["blocked", "done", "working", "idle"]) for (let n = 0; n < 7; n++) for (const hot of [false, true]) { LOG.on = []; flagSprite(n, 0.96, st, hot, 0); const on = LOG.on.filter((e) => /ship-\d-[56]\.png$/.test(e.src ?? "")); LOG.on = null;
    assert.equal(on.length, st === "blocked" || st === "done" ? 1 : 0, st); if (on[0]) { assert.ok(on[0].src.includes(`ship-${n + 1}-${st === "done" ? 6 : 5}.png`)); assert.equal(on[0].loop, null, "no native loop"); } }
  const ops = (st) => Array.from({ length: 13 }, (_, i) => sample(st, i * 200).did.opacity[0]);
  const blk = ops("blocked"), dn = ops("done");
  assert.ok(Math.min(...dn) >= 0.6 && Math.max(...dn) > 0.99 && Math.min(...blk) < 0.5 && Math.max(...blk) > 0.9, "calm and never dim, against blinking");
  assert.ok(blk[2] > dn[2] && blk[5] < blk[2], "blocked blinks faster than done");
  for (let n = 1; n <= 7; n++) { const [a, b] = [alphaOf(`ship-${n}-5.png`), alphaOf(`ship-${n}-6.png`)]; assert.deepEqual([a.w, a.h], [b.w, b.h]); for (let y = 0; y < a.h; y += 3) for (let x = 0; x < a.w; x += 3) assert.equal(a.at(x, y), b.at(x, y), "the same shape"); }
});

test("the neon's pace: about 5 a second while one is at work, none at all without, once more when the last one stops; a ship put elsewhere is followed at once", async () => {
  const { MzNeon, SCENE } = await loadMosses("MzNeon", "SCENE"), real = Date.now, v = new MzNeon(); let clock = 1800000000000, tick, draws = 0; Date.now = () => clock;
  const ship = { id: "f", ship: 0, x: 200, y: 200, k: 0.96, st: "working", at: 0 }, go = (ms) => { draws = 0; for (const end = clock + ms; clock < end; clock += 16) tick({ notify: () => { draws++; v.render(); } }); return draws; };
  try { Object.assign(SCENE, { on: true, w: 1000, h: 900, fxUntil: 0, bodies: [], flagSpots: [{ ...ship, st: "idle" }] }); v.init(null, { timer: { every: (_ms, f) => { tick = f; } } });
    assert.equal(go(6000), 0, "nobody at work"); SCENE.flagSpots = [ship]; const n = go(6000); assert.ok(n >= 28 && n <= 32, n + " in 6 s"); SCENE.fxUntil = clock + 6000; assert.ok(go(6000) <= 32, "not faster while something else moves");
    SCENE.flagSpots = [{ ...ship, x: 240 }]; assert.ok(go(48) >= 1, "moved: at once"); SCENE.flagSpots = [{ ...ship, st: "done" }]; assert.equal(go(6000), 1, "stopped: its light is taken away, then still");
  } finally { Date.now = real; }
});

test("the neon and the moons are redrawn together: no more redraws of the window than when they were one view, whatever the moons' step", async () => {
  const { MzNeon, MzMoons, SCENE } = await loadMosses("MzNeon", "MzMoons", "SCENE"), real = Date.now; let clock = 1800000000000; Date.now = () => clock;
  try { for (const [step, most] of [[200, 5], [400, 5], [600, 5]]) { const ticks = [], at = new Set(), views = [new MzMoons(), new MzNeon()]; views[0].moons = () => ({ list: [], acts: [], step });
      Object.assign(SCENE, { on: true, w: 1000, h: 900, fxUntil: 0, step: undefined, bodies: [{}], flagSpots: [{ id: "f", ship: 0, x: 200, y: 200, k: 0.96, st: "working", at: 0 }] });
      for (const v of views) v.init(null, { timer: { every: (_ms, f) => ticks.push(() => f({ notify: () => { at.add(clock); v.render(); } })) } });
      const run = (ms) => { for (const end = clock + ms; clock < end; clock += 4) if (clock % 16 === 0) for (const f of ticks) f(); }; run(1000); at.clear(); run(12000); assert.ok(at.size / 12 <= most + 0.5, `${step} ms: ${at.size / 12} a second`); }
  } finally { Date.now = real; }
});

test("the moons keep their own pace while a flagship works: worked out again about every step, at once when the floor or the pointed one changed", async () => {
  const { MzMoons, MossesPart, SCENE, SHARED, div } = await loadMosses("MzMoons", "SCENE"), part = Object.create(MossesPart.prototype); part.mz = { log: [], plates: new Map(), booted: true };
  const units = ["working", "idle", "idle"].map((status, i) => ({ id: "u" + i, status, title: "t", tab: i + 1, space: "One", island_title: "One", source: "app", address: "a" + i, labels: {} })), s = { key: "app:One", title: "One", units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) };
  const real = Date.now; let clock = 1800000000000; Date.now = () => clock; try { SHARED.set("hansol.mzFlag", { "app:One": "u0" }); part.mzScene(div(), 20, 78, 1000, 900, [s], null, null); SCENE.fxUntil = 0; clock += 60000;
    const v = new MzMoons(); let n = 0; const m0 = v.moons; v.moons = (t) => { n++; return m0.call(v, t); };
    for (let i = 0; i < 40; i++) { v.draw(); clock += 100; } assert.equal(SCENE.step, 200, "with a working flagship's neon: NEON_MS"); const want = 4000 / v.kept.step; assert.ok(Math.abs(n - want) <= 1, `${n} of 40 draws, a step of ${v.kept.step}`);
    v.draw(); n = 0; v.draw(); assert.equal(n, 0); SCENE.hot = "u1"; v.draw(); assert.equal(n, 1); SCENE.bodies = [...SCENE.bodies]; v.draw(); assert.equal(n, 2); SCENE.hot = null;
  } finally { Date.now = real; }
});
