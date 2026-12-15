import { test } from "node:test";
import assert from "node:assert/strict";
import { drawFire, drawHop, shipEnd, moonEnd, FIRE_MS, HOP_MS } from "../mods/hansol/mz-fire.js";
import { SHIP_LINES } from "../mods/hansol/mosses-ships.js";

// 2026-12-15 an order going out (drawFire), as the paths it lays. Later the same day (user): one small twinkling light, no sprites, a short flash of the outline where it lands.
const R = 78, c0 = [500, 450], NEON = "#00dc82", WORK = "#7dd3fc", FLAG = "#ff7ad9";
const ship = (x = 850, y = 200) => shipEnd(x, y, 120, 53, SHIP_LINES[0], 162, 72), moons = [moonEnd(900, 330, 12), moonEnd(780, 340, 12)];
const draw = (t, o = {}) => { const out = []; drawFire((colour, width, polys, closed) => out.push({ c: colour.slice(0, 7), a: parseInt(colour.slice(7), 16) / 255, width, polys, closed }), t, { c0, R, to: [ship()], crew: moons, neon: NEON, work: WORK, flag: FLAG, ...o }); return out; };
const pts = (list) => list.flatMap((p) => p.polys.flat()), from = ([x, y], [a, b] = c0) => Math.hypot(x - a, y - b);
const tips = (l, c = "#ffffff") => l.filter((p) => !p.width && p.c === c); // the white tip of each light (filled)

test("every path is finite, its colour whole, and a few a frame however many ends: 5 a light, 2 an outline, 5 the blue light", () => {
  const many = Array.from({ length: 14 }, (_, i) => moonEnd(600 + i * 25, 700, 10));
  for (const o of [{}, { crew: [] }, { to: moons, crew: [] }, { to: [] }, { busy: true }, { crew: many }, { to: [shipEnd(...c0, 120, 53, SHIP_LINES[3], 162, 97)], crew: [moonEnd(...c0, 10)] }])
    for (let t = 0; t < FIRE_MS; t += 16) { const l = draw(t, o); assert.ok(l.length <= 12, `${l.length} paths at ${t}`);
      for (const p of l) { assert.match(p.c, /^#[0-9a-f]{6}$/); assert.ok(p.a > 0 && p.a <= 1 && p.width >= 0 && p.polys.length); for (const q of p.polys) assert.ok(q.length >= 2 && q.flat().every(Number.isFinite)); } }
  for (const t of [1400, 3200, 3800, 4800]) assert.equal(draw(t, { crew: many }).length, draw(t, { crew: many.slice(0, 2) }).length, "one path a step for all");
});

test("nothing before it leaves (the carrier's own sending look), nothing after it ends, and it ends faint", () => {
  for (const t of [-1, 0, 500, 999, FIRE_MS, FIRE_MS + 500, NaN]) assert.equal(draw(t).length, 0, String(t));
  assert.ok(draw(FIRE_MS - 1).every((p) => p.a < 0.1));
});

test("one light, a short tail behind it, from the picture's rim out to the flagship's edge; it twinkles", () => {
  const at = (t) => { const p = tips(draw(t)); assert.equal(p.length, 1); assert.equal(p[0].polys.length, 1, "one light"); const q = p[0].polys[0], x = q.reduce((n, v) => n + v[0], 0) / q.length, y = q.reduce((n, v) => n + v[1], 0) / q.length; return [x, y]; };
  const d = [1040, 1400, 2000, 2600, 2980].map((t) => from(at(t))); for (let i = 1; i < d.length; i++) assert.ok(d[i] > d[i - 1], "it goes out " + d); assert.ok(d[0] >= R * 0.8 - 1, "from the rim");
  const end = ship(), [x, y] = at(2999); assert.ok(!(Math.abs(x - end.x) < end.w / 2 - 1 && Math.abs(y - end.y) < end.h / 2 - 1), "stops at the ship's edge"); assert.ok(Math.hypot(x - end.x, y - end.y) < 70);
  const tail = draw(2000).filter((p) => p.width && !p.closed); assert.equal(tail.length, 3); for (const p of tail) assert.ok(Math.hypot(p.polys[0][1][0] - p.polys[0][0][0], p.polys[0][1][1] - p.polys[0][0][1]) <= 36.5, "short");
  const halo = (t) => draw(t).find((p) => !p.width && p.c === NEON).a; assert.notEqual(halo(2000), halo(2040));
});

test("landing: the outline lit once and briefly, then the blue light where the neon is on its lap; none of the scene's own when the ship is at work", () => {
  const whole = (t) => draw(t).find((p) => p.c === "#ffffff" && p.closed && p.width > 2 && p.polys[0].length === SHIP_LINES[0].length)?.a ?? 0;
  assert.equal(whole(2980), 0); assert.ok(whole(3090) > 0.8); assert.ok(whole(3300) < whole(3090)); assert.equal(whole(3460), 0); assert.equal(whole(3800), 0);
  const blue = (t, o) => draw(t, o).filter((p) => p.c === WORK); assert.equal(blue(3200).length, 0); assert.ok(blue(4600).length > 0); assert.equal(blue(4600, { busy: true }).length, 0);
  const N = SHIP_LINES[0].length, first = blue(4600, { head: 0.5 }).find((p) => !p.closed).polys[0][0]; assert.deepEqual(first, ship().line[N / 2]);
});

test("the crew: after the flagship, one smaller light to each, in the flagship's colour; satellites ordered directly: one light to each, straight from the carrier", () => {
  for (let t = 0; t < 3100; t += 25) assert.ok(draw(t).every((p) => p.c !== FLAG)); const own = draw(3600).filter((p) => p.c === FLAG); assert.ok(own.length && own.every((p) => p.width <= 4));
  assert.equal(tips(draw(3600)).find((p) => p.polys.length === moons.length)?.polys.length, 2, "one each");
  for (let t = 0; t < FIRE_MS; t += 25) assert.ok(draw(t, { to: moons, crew: [] }).every((p) => p.c === NEON || p.c === "#ffffff"), "no flagship, none of its colours");
  assert.equal(tips(draw(1800, { to: moons, crew: [] }))[0].polys.length, 2);
});

test("a flagship's own order to its crew later: the same small one, over by HOP_MS", () => {
  const look = (t) => { const out = []; drawHop((colour, width, polys) => out.push({ c: colour.slice(0, 7), width, polys }), t, ship(), moons, FLAG); return out; };
  for (const t of [200, 600, 1000, 1200, 1450]) { const l = look(t), same = draw(3100 + t, { busy: true }).slice(-l.length); assert.ok(l.length > 0); assert.deepEqual(l.map((p) => p.polys), same.map((p) => p.polys)); }
  for (let t = 0; t < 1100; t += 25) assert.equal(look(t).filter((p) => !p.width && p.c === "#ffffff")[0].polys.length, moons.length, "one light to each");
  assert.equal(look(HOP_MS).length + look(-1).length, 0); assert.equal(FIRE_MS, 5600); assert.equal(HOP_MS, 2500);
});
