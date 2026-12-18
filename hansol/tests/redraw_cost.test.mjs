import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMosses } from "./mosses-load.mjs";

// 2026-12-15 (user: less load, the same look): a redraw of any view redraws the App's whole window, and a slide (transition) without an end does so 60 times a second.
const unit = (i, status, x = {}) => ({ id: "u" + i, status, title: "t", tab: i + 1, space: "One", island_title: "One", source: "app", address: "a" + i, labels: {}, ...x });
async function scene(units) {
  const L = await loadMosses("MzMoons", "MzOrbit", "SCENE", "beat"), { MossesPart, SCENE, div, LOG } = L, part = Object.create(MossesPart.prototype); part.mz = { log: [], plates: new Map(), booted: true };
  const s = { key: "app:One", title: "One", units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) }, real = Date.now; let clock = 1800000000000; Date.now = () => clock;
  part.mzScene(div(), 20, 78, 1000, 900, [s], null, null); SCENE.fxUntil = 0; clock += 60000; const moons = new L.MzMoons(), orbit = new L.MzOrbit();
  const look = (v) => { LOG.on = []; v.draw(); const e = LOG.on; LOG.on = null; return e; };
  return { ...L, look, moons, orbit, wait: (ms) => { clock += ms; }, now: () => clock, end: () => { Date.now = real; } };
}

test("nothing is slid by the App while the satellites only go round; the arcs and marks go with their moon, about a dot a step", async () => {
  const w = await scene([unit(0, "working", { helpers: 2, shells: 1 }), unit(1, "working"), unit(2, "idle"), unit(3, "idle", { shells: 2 })]); try {
    for (let i = 0; i < 30; i++) { for (const v of [w.moons, w.orbit]) assert.deepEqual(w.look(v).filter((e) => e.slide.length).map((e) => e.id), []); w.wait(300); }
    const marks = () => w.look(w.moons).filter((e) => !e.id && e.at.length === 2 && e.at.every((v) => v !== 0)).map((e) => e.at), arcs = () => w.look(w.moons).filter((e) => /^mz-a-/.test(e.id ?? "")).map((e) => e.id + e.at.map(Math.round));
    const a = marks(); assert.ok(a.length >= 4, "marks drawn"); assert.ok(w.SCENE.step <= 100); w.wait(100); const b = marks(); if (a.length === b.length) a.forEach((p, i) => assert.ok(Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) < 3, "a small step")); assert.ok(arcs().length >= 1);
    assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("a link between satellites: one thin faint line, still; it asks for no steps of its own", async () => {
  const w = await scene([unit(0, "working"), unit(1, "working"), unit(2, "idle")]); const paint0 = globalThis.window.paint_path; let seen = []; globalThis.window.paint_path = (p, c) => { seen.push({ c, w: p.w, polys: p.polys ?? [] }); return paint0(p, c); };
  const look = (v) => { seen = []; assert.deepEqual(w.look(v).filter((e) => e.slide.length), []); return seen; }, thin = (l) => l.filter((p) => p.w === 1 && p.polys.length && p.polys.every((q) => q.length === 2));
  try { look(w.moons); const step = w.SCENE.step, n = look(w.moons).length, none = thin(look(w.orbit)).length; w.SCENE.links = [["u0", "u1"], ["u0", "u2"]];
    for (const hot of [null, "u0", "u1"]) { w.SCENE.hot = hot; const l = thin(look(w.orbit)); assert.equal(l.length, none + 1); const [p] = l.filter((x) => x.c.length === 9); assert.equal(p.polys.length, 1, "the idle receiver has none"); const a = parseInt(p.c.slice(7), 16) / 255; assert.ok(a >= 0.12 && a <= 0.18, "faint, pointed at or not"); }
    w.SCENE.hot = null; w.wait(1000); assert.equal(look(w.moons).length, n, "nothing on the line"); assert.equal(w.SCENE.step, step, "the satellites' own pace"); assert.deepEqual(w.BAD, []);
  } finally { globalThis.window.paint_path = paint0; w.end(); }
});

test("satellites kept for the next work (mz.keep): the disc's own colours, one path a colour however many, no pin, no other difference", async () => {
  const keep = { labels: { "mz.keep": "1" } }, paint0 = globalThis.window.paint_path, look = async (marks) => { const w = await scene(marks.map((k, i) => unit(i, "idle", k ? keep : {}))); let seen = []; globalThis.window.paint_path = (p, c) => { seen.push({ c, n: p.polys.length }); return paint0(p, c); };
    try { w.look(w.moons); assert.deepEqual(w.BAD, []); return { seen, step: w.SCENE.step }; } finally { globalThis.window.paint_path = paint0; w.end(); } };
  const none = await look([0, 0, 0, 0]), two = await look([1, 0, 1, 0]), all = await look([1, 1, 1, 1]), total = (l) => l.seen.reduce((t, p) => t + p.n, 0), gold = (l) => l.seen.filter((p) => /^#(4a3c24|ecdcb4|a8915f)/.test(p.c));
  assert.equal(gold(none).length, 0); assert.ok(gold(two).length >= 1 && gold(two).length <= 4); assert.equal(gold(all).length, all.seen.length, "all of them kept: no other disc"); assert.equal(new Set(two.seen.map((p) => p.c)).size, two.seen.length, "one path a colour");
  assert.deepEqual([total(two), total(all)], [total(none), total(none)], "the same shapes"); assert.deepEqual([two.step, all.step], [none.step, none.step]);
});

test("the views' beats come on the same ticks: 100, 200 and 300 ms", async () => {
  const w = await scene([unit(0, "idle")]); try { w.SCENE.on = true; const at = {}, ticks = []; for (const ms of [100, 200, 300]) { at[ms] = []; w.beat({}, { timer: { every: (_n, f) => ticks.push(() => f({ notify: () => at[ms].push(w.now()) })) } }, () => ms); }
    for (let t = 0; t < 12000; t += 16) { for (const f of ticks) f(); w.wait(16); }
    assert.ok(at[100].length > 115 && at[100].length < 122, at[100].length + " in 12 s"); for (const ms of [200, 300]) for (const t of at[ms].slice(1)) assert.ok(at[100].includes(t), ms + " ms falls on a 100 ms tick"); assert.ok(Math.abs(at[300].length - 40) <= 1);
  } finally { w.end(); }
});
