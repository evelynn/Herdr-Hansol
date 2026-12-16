import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMosses } from "./mosses-load.mjs";

// 2026-12-15 the order scene (mz-fire.js) as the floor's views draw it: while it lasts and no longer, the carrier's sending look with it, then the mission's faint lines.
const unit = (i, status) => ({ id: "u" + i, status, title: "t", tab: i + 1, space: "One", island_title: "One", source: "app", address: "a" + i, labels: {} });
async function scene(status, inside = false) {
  const L = await loadMosses("MzMoons", "MzOrbit", "MzMain", "SCENE", "MAIN", "mzFire", "mzBeam", "mainKey"), { MossesPart, SCENE, MAIN, SHARED, div, LOG } = L, part = Object.create(MossesPart.prototype); part.mz = { log: [], plates: new Map(), booted: true };
  const units = [unit(0, status), unit(1, "working"), unit(2, "idle"), unit(3, "idle")], s = { key: "app:One", title: "One", units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) };
  SHARED.set("hansol.mzFlag", { "app:One": "u0" }); part.mz.sorties = new Map([["app:One", { key: "app:One", flag: "u0", ids: [], crew: ["u1"], flow: [], backAt: null }]]);
  const real = Date.now, paint0 = globalThis.window.paint_path; let clock = 1800000000000, seen = []; Date.now = () => clock;
  globalThis.window.paint_path = (p, c) => { for (const pts of p.polys ?? []) seen.push({ c, w: p.w, pts }); return paint0(p, c); };
  part.mzScene(div(), 20, 78, 1000, 900, [s], null, inside ? s : null); SCENE.carrier = inside ? [940, -30] : part.mz.cl.hub; Object.assign(MAIN, { look: "idle", k: inside ? 0.6 : 1.3, ready: true, at: 1 }); SCENE.fxUntil = 0; clock += 60000;
  const views = { orbit: new L.MzOrbit(), moons: new L.MzMoons(), main: new L.MzMain() }, look = (v) => { seen = []; LOG.on = []; views[v].draw(); const els = LOG.on; LOG.on = null; return { els, seen }; };
  return { ...L, look, wait: (ms) => { clock += ms; }, now: () => clock, end: () => { Date.now = real; globalThis.window.paint_path = paint0; } };
}
const glows = (l) => l.els.filter((e) => /glow-white/.test(e.src ?? "")).length, tip = (l) => l.seen.filter((p) => p.c === "#ffffffff" && p.pts.length === 10).length; // (mz-fire.js: a light's white tip)

for (const inside of [false, true]) test(`an order to the flagship, ${inside ? "in a system" : "in the cluster"}: drawn often for 5.6 s, then still again; nothing slid by the App`, async () => {
  const w = await scene("idle", inside); try {
    w.look("orbit"); assert.ok(w.SCENE.fxUntil <= w.now()); w.mzFire("u0", ["u0"], ["u1", "u2"]); let most = 0, lit = 0, sprites = 0;
    for (let t = 0; t < 5600; t += 40) { const l = w.look("orbit"); assert.ok(w.SCENE.fxUntil > w.now(), "often at " + t); assert.deepEqual(l.els.filter((e) => e.slide.length), []); most = Math.max(most, l.els.length); lit += tip(l) > 0; sprites += glows(l); w.wait(40); }
    assert.ok(lit > 60, "the light runs"); assert.equal(sprites, 0, "no sprites (2026-12-15 user)"); assert.ok(most < 60, most + " elements"); w.look("orbit"); w.wait(60); assert.equal(tip(w.look("orbit")), 0); assert.equal(w.SCENE.fires.length, 0, "nothing left of it"); assert.ok(w.SCENE.fxUntil <= w.now()); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("the carrier sends till the scene is through, though hc send is done; a decision waiting comes first", async () => {
  const w = await scene("idle"); try { const send = () => w.mainKey(w.now()).startsWith("sending"); assert.ok(!send()); w.mzFire("u0", ["u0"]); assert.ok(send()); w.wait(5500); assert.ok(send()); w.MAIN.look = "decision"; assert.ok(!send()); w.MAIN.look = "waiting"; assert.ok(send()); w.wait(200); assert.ok(!send());
    w.mzFire("u0", ["u0"], [], 5); w.wait(27000); assert.ok(send(), "as slow as the review asks"); w.wait(2000); assert.ok(!send()); w.look("main"); assert.deepEqual(w.BAD, []); } finally { w.end(); }
});

test("two orders one after the other, the second to a flagship already at work: both scenes whole, then still again", async () => {
  const w = await scene("working"); try { const n = () => { const l = w.look("orbit"); return { all: l.seen.length, glow: glows(l), white: tip(l), line: l.seen.filter((p) => p.pts.length === 128 && p.w > 2 && p.c.startsWith("#ffffff")).length }; }; w.look("orbit");
    w.mzFire("u0", ["u0"]); w.wait(2000); const one = n(); assert.equal(one.white, 1, "the beam to a flagship at work too"); w.mzFire("u0", ["u0"]); w.wait(600); assert.ok(n().all > 0); w.wait(600); const two = n(); assert.ok(two.line >= 1, "the first landed"); assert.equal(two.glow, 0); w.wait(800); assert.equal(n().white, 1, "the second's light"); assert.equal(w.SCENE.fires.length, 2);
    w.wait(1800); n(); assert.equal(w.SCENE.fires.length, 1); assert.ok(w.mainKey(w.now()).startsWith("sending")); w.wait(2200); n(); assert.equal(w.SCENE.fires.length, 0); w.wait(60); assert.ok(w.SCENE.fxUntil <= w.now()); assert.ok(!w.mainKey(w.now()).startsWith("sending")); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("a mission's lines: faint and thin, the same idle, at work and with an order on its way; the carrier's path is kept; a satellite just ordered has its line at once", async () => {
  const lines = (w) => w.look("orbit").seen.filter((p) => p.w === 1 && p.pts.length === 2 && p.c.length === 9), sig = (l) => l.map((p) => p.c + p.w).sort();
  for (const status of ["idle", "working"]) { const w = await scene(status); try { const a = lines(w); assert.equal(a.length, 2, "to the flagship, to its satellite at work"); for (const p of a) { const o = parseInt(p.c.slice(7), 16) / 255; assert.ok(o >= 0.12 && o <= 0.18); }
    const kept = w.SCENE.ways.path; w.SCENE.hot = "u0"; w.wait(240); assert.deepEqual(sig(lines(w)), sig(a)); assert.equal(w.SCENE.ways.path, kept, "not built again"); w.SCENE.hot = null;
    w.mzFire("u0", ["u0"]); for (const t of [1400, 1800, 2600]) { w.wait(t); assert.deepEqual(sig(lines(w)), sig(a), "the same under the scene and after it"); } w.SCENE.carrier = [400, 450]; lines(w); assert.notEqual(w.SCENE.ways.path, kept, "moved");
    const so = w.SCENE.sorties[0]; so.crew.push("u2"); assert.equal(lines(w).length, 2, "an idle one has none"); so.flow.push({ from: "u0", to: "u2", at: w.now() }); assert.equal(lines(w).length, 3); w.wait(11000); assert.equal(lines(w).length, 2); so.backAt = 1; assert.equal(lines(w).length, 0); assert.deepEqual(w.BAD, []);
  } finally { w.end(); } }
});

test("the flagship's order to its crew is the small scene, a reply to it the thin beam", async () => {
  const w = await scene("working"); try { for (const id of ["u1", "u2"]) w.mzBeam("u0", id, "#ffffff", w.now()); w.wait(300); const l = w.look("orbit"); assert.ok(l.seen.filter((p) => p.c.startsWith("#ff7ad9")).length >= 4); assert.equal(tip(l), 2, "one light to each"); w.wait(400); assert.equal(glows(w.look("orbit")), 0);
    w.wait(2000); w.look("orbit"); w.mzBeam("u1", "u0", "#ffffff", w.now()); w.wait(300); assert.equal(glows(w.look("orbit")), 0); assert.deepEqual(w.BAD, []); } finally { w.end(); }
});
