import { test } from "node:test";
import assert from "node:assert/strict";
import { drawFire, drawHop, shipEnd, moonEnd, FIRE_MS, HOP_MS } from "../mods/hansol/mz-fire.js";
import { SHIP_LINES } from "../mods/hansol/mosses-ships.js";

// 2026-12-15 an order going out (drawFire), as the paths it lays.
const R = 78, c0 = [500, 450], NEON = "#00dc82", WORK = "#7dd3fc", FLAG = "#ff7ad9";
const ship = (x = 850, y = 200) => shipEnd(x, y, 120, 53, SHIP_LINES[0], 162, 72), moons = [moonEnd(900, 330, 12), moonEnd(780, 340, 12)];
let lights = []; // the soft white lights of the last draw: [x, y, r, opacity]
const draw = (t, o = {}) => { const out = []; lights = []; drawFire((colour, width, polys, closed) => out.push({ c: colour.slice(0, 7), a: parseInt(colour.slice(7), 16) / 255, width, polys, closed }), (...l) => lights.push(l), t, { c0, R, to: [ship()], crew: moons, neon: NEON, work: WORK, flag: FLAG, ...o }); return out; };
const pts = (list) => list.flatMap((p) => p.polys.flat()), from = ([x, y], [a, b] = c0) => Math.hypot(x - a, y - b);
const reach = (list, at = c0) => Math.max(0, ...pts(list).map((p) => from(p, at)));

test("every path is finite, its colour whole, and few of them a frame, however many ships", () => {
  const many = Array.from({ length: 14 }, (_, i) => moonEnd(600 + i * 25, 700, 10));
  for (const o of [{}, { crew: [] }, { to: moons, crew: [] }, { to: [] }, { busy: true }, { crew: many }, { to: [shipEnd(...c0, 120, 53, SHIP_LINES[3], 162, 97)], crew: [moonEnd(...c0, 10)] }])
    for (let t = 0; t < FIRE_MS; t += 16) { const l = draw(t, o); assert.ok(l.length <= 35, `${l.length} paths at ${t}`);
      for (const v of lights) assert.ok(v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 && v[3] <= 1);
      for (const p of l) { assert.match(p.c, /^#[0-9a-f]{6}$/); assert.ok(p.a > 0 && p.a <= 1 && p.width >= 0 && p.polys.length); for (const q of p.polys) assert.ok(q.length >= 2 && q.flat().every(Number.isFinite)); } }
  for (const t of [700, 1600, 1900, 2400]) assert.equal(draw(t, { crew: many }).length, draw(t, { crew: many.slice(0, 2) }).length, "one path a step for all");
});

test("nothing before it begins or after it ends, and it ends faint", () => {
  for (const t of [-1, FIRE_MS, FIRE_MS + 500, NaN]) assert.equal(draw(t).length, 0);
  assert.ok(draw(FIRE_MS - 1).every((p) => p.a < 0.1));
});

test("gathering: round the carrier only, coming in, the middle whiter and whiter", () => {
  const white = (t) => { draw(t); return lights.reduce((n, l) => n + l[3], 0); };
  for (let t = 0; t < 500; t += 20) assert.ok(reach(draw(t)) <= R * 3, "by the carrier");
  assert.ok(white(100) < white(300) && white(300) < white(480)); assert.ok(reach(draw(480)) < reach(draw(150)));
});

test("leaving: a white flash, two waves to about twice the picture's radius", () => {
  draw(510, { to: [] }); assert.ok(lights.reduce((n, l) => n * (1 - l[3]), 1) < 0.06 && lights.every((l) => l[0] === c0[0] && l[1] === c0[1]), "the middle is white");
  const radii = (t) => [...new Set(draw(t, { to: [] }).filter((p) => p.width && p.closed).map((p) => Math.round(from(p.polys[0][0]))))]; assert.equal(radii(800).length, 2);
  let far = 0; for (let t = 500; t < 1400; t += 10) far = Math.max(far, ...radii(t)); assert.ok(far > R * 1.8 && far < R * 2.2, String(far / R));
});

test("the beam: a white core about 3 px in a theme glow of 10, up to the flagship's edge; three packets land one after another", () => {
  const beam = draw(1000).filter((p) => p.width && !p.closed), end = ship(); assert.ok(beam.some((p) => p.c === "#ffffff" && p.width === 3) && beam.some((p) => p.c === NEON && p.width === 10));
  for (const p of pts(beam)) assert.ok(!(Math.abs(p[0] - end.x) < end.w / 2 - 1 && Math.abs(p[1] - end.y) < end.h / 2 - 1), "stops at the ship");
  const n = (t) => Math.max(0, ...draw(t).filter((p) => !p.width && p.c === NEON).map((p) => p.polys.length)); assert.deepEqual([550, 700, 900, 1050, 1200, 1400, 1520].map(n), [0, 1, 2, 3, 2, 1, 0]);
});

test("landing: the whole outline white at once, then the blue light where the neon is on its lap; none of the scene's own when the ship is at work", () => {
  const whole = (t) => draw(t).find((p) => p.c === "#ffffff" && p.closed && p.width > 2 && p.polys[0].length === SHIP_LINES[0].length)?.a ?? 0; assert.equal(whole(1480), 0); assert.ok(whole(1550) === 1 && whole(2000) < 0.6 && whole(2300) === 0);
  const blue = (t, o) => draw(t, o).filter((p) => p.c === WORK); assert.equal(blue(1600).length, 0); assert.ok(blue(2300).length > 0); assert.equal(blue(2300, { busy: true }).length, 0);
  const N = SHIP_LINES[0].length, first = blue(2300, { head: 0.5 }).find((p) => !p.closed).polys[0][0]; assert.deepEqual(first, ship().line[N / 2]);
});

test("the crew: after the flagship, smaller, in the flagship's colour; satellites ordered directly: straight from the carrier", () => {
  for (let t = 0; t < 1550; t += 25) assert.ok(draw(t).every((p) => p.c !== FLAG)); const own = draw(2000).filter((p) => p.c === FLAG); assert.ok(own.length && own.every((p) => p.width <= 10)); assert.ok(draw(2300).some((p) => p.c === FLAG));
  for (let t = 0; t < FIRE_MS; t += 25) assert.ok(draw(t, { to: moons, crew: [] }).every((p) => p.c === NEON || p.c === "#ffffff"), "no flagship, none of its colours");
  assert.ok(draw(900, { to: moons, crew: [] }).some((p) => !p.closed && p.polys.length === 2));
});

test("a flagship's own order to its crew later: the same small one, over by HOP_MS", () => {
  const look = (t) => { const out = []; drawHop((colour, width, polys) => out.push({ c: colour.slice(0, 7), width, polys }), () => {}, t, ship(), moons, FLAG); return out; };
  for (const t of [100, 400, 700, 1100]) { const l = look(t), same = draw(1550 + t, { busy: true }).slice(-l.length); assert.ok(l.length > 0); assert.deepEqual(l.map((p) => p.polys), same.map((p) => p.polys)); }
  assert.equal(look(HOP_MS).length + look(-1).length, 0); assert.equal(FIRE_MS, 2800);
});
