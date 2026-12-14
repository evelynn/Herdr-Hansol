import { test } from "node:test";
import assert from "node:assert/strict";
import { world, loadMosses } from "./mosses-load.mjs";

// 2026-12-15 (user): a planet folds in the cluster (a small planet, its name, the flagship, one summary box), apart from AGENT STATUS's fold; the middle picture's size is the person's.
const store = new Map(); Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) } });
const c2 = { stop_propagation() {}, notify() { c2.n++; }, n: 0 };
async function floor(source) {
  const w = await world(source), look = async () => { w.LOG.on = []; const r = await w.run(0.5), els = w.LOG.on; w.LOG.on = null; const ids = els.map((e) => String(e.id ?? ""));
    return { ...r, els, texts: els.flatMap((e) => e.text), has: (id) => ids.includes(id), el: (id) => els.find((e) => e.id === id), plates: ids.filter((x) => x.startsWith("mz-l-")).map((x) => x.slice(5)) }; };
  const cmd = async (c) => { w.SHARED.set("hansol.mosses", { cmd: c, at: Date.now() }); await w.run(1); };
  const orbit = (i) => w.SCENE.orbits.find((o) => o.i === i), sign = (l, i) => { const k = l.els.indexOf(l.el("mz-fold-" + i)); return l.els.slice(k).find((e) => /^[▾▸]$/.test(e.text[0] ?? "")).text[0]; }; // (the system as the floor numbers it: SCENE.orbits is far to near)
  return { ...w, look, cmd, orbit, sign };
}

test("folded: the orbits, moons and name plates go, the planet is half as big on the same spot, the others stay; unfolded as before", async () => {
  const w = await floor(); try {
    w.SHARED.set("hansol.mzFold", { Beta: true }); w.SHARED.set("hansol.mzFlag", { "app:Alpha": "app:Alpha1" }); await w.run(3); const a = await w.look(), src = (l, i) => l.els.find((e) => e.src === w.orbit(i).src), p0 = src(a, 0), b0 = src(a, 1); assert.equal(a.moons.length, 4);
    const spots = a.orbits; a.el("mz-fold-0").click({}, c2); const b = await w.look(), p1 = src(b, 0), b1 = src(b, 1);
    assert.deepEqual(b.moons, ["app:Beta1", "app:Beta2"]); assert.deepEqual(b.plates, ["app:Beta1", "app:Beta2"]); assert.equal(b.orbits, spots, "no planet moved"); assert.deepEqual([b1.at, b1.size], [b0.at, b0.size]);
    assert.equal(p1.size[0], p0.size[0] / 2); for (const i of [0, 1]) assert.ok(Math.abs(p1.at[i] + p1.size[i] / 2 - p0.at[i] - p0.size[i] / 2) < 1e-9, "its middle");
    assert.ok(b.has("mzs-sum-sys-0") && !b.has("mzs-sum-sys-1")); assert.deepEqual([w.sign(b, 0), w.sign(b, 1)], ["▸", "▾"]); assert.equal(b.ships.length, 1, "its flagship stays"); assert.ok(b.texts.includes("모두 대기 중"));
    assert.deepEqual(w.SHARED.get("hansol.mzSysFold"), { "app:Alpha": true }); assert.deepEqual(w.SHARED.get("hansol.mzFold"), { Beta: true }, "AGENT STATUS's own is left alone"); w.SHARED.set("hansol.mzFold", {}); assert.ok((await w.look()).has("mzs-sum-sys-0"));
    (await w.look()).el("mz-fold-0").click({}, c2); const c = await w.look(); assert.deepEqual(c.moons, a.moons); assert.deepEqual(c.ships, a.ships); assert.deepEqual(w.SHARED.get("hansol.mzSysFold"), {}); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("folded: all in the planet's own box, the ship clear of the name and the summary; entered, the whole system shows; the review command folds too", async () => {
  const w = await floor(); try {
    w.SHARED.set("hansol.mzFlag", { "app:Alpha": "app:Alpha1" }); await w.run(3); await w.cmd("sysfold:Nobody"); assert.equal(w.SHARED.get("hansol.mzSysFold") ?? null, null); await w.cmd("sysfold:Alpha"); const l = await w.look(), { cx, cy } = w.orbit(0), f = l.ships[0], name = l.el("mz-sys-0"), box = w.part.mz.plates.get("fold|app:Alpha"), [fw, fh] = [l.el("mz-fh-app:Alpha1").size[0], l.el("mz-fh-app:Alpha1").size[1]];
    assert.ok(name.at[0] > cx && box.lx === name.at[0] && box.ly === cy); assert.ok(f.x - fw / 2 > name.at[0] + 18 + 40 && f.x + fw / 2 <= box.lx + box.lw, "right of the name"); assert.ok(f.y + fh / 2 <= box.ly, "over the summary"); assert.ok(name.at[1] >= cy - 130 && box.lx + box.lw <= cx + 440 + 12);
    w.SHARED.set("hansol.mzView", { key: "app:Alpha" }); await w.run(2); assert.deepEqual((await w.look()).moons, ["app:Alpha2", "app:Alpha3"], "inside: not folded"); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("folded, a decision waiting is amber and opens its agent; the other states are counted", async () => {
  const w = await floor(); try { w.SHARED.set("hansol.mzSysFold", { "app:Alpha": true }); w.list[1].status = "blocked"; w.list[2].status = "working"; const l = await w.look(); // (folded from the start: kept over a restart)
    assert.ok(l.texts.includes("승인 대기 1") && l.texts.includes("작업 중 1") && l.texts.includes("대기 1"), l.texts.join("|")); assert.equal(l.el("mzs-sum-sys-0").did.bg[0], "#2a1c0ccc"); let opened = null; w.part.mzOpen = (a) => { opened = a.id; }; l.el("mzs-top-sys-0").click({}, c2); assert.equal(opened, "app:Alpha2"); } finally { w.end(); }
});

test("folded: an order's scene, its beams, an agent coming and one gone draw without an error; what goes to its satellites lands on the planet, once", async () => {
  const w = await floor(), paint0 = globalThis.window.paint_path; let seen = []; globalThis.window.paint_path = (p, c) => { for (const pts of p.polys ?? []) seen.push(pts); return paint0(p, c); };
  try { for (const flag of [null, "app:Alpha1"]) { w.SHARED.set("hansol.mzFlag", { "app:Alpha": flag }); w.SHARED.set("hansol.mzSysFold", { "app:Alpha": true }); await w.run(4); const before = w.SCENE.bodies.length; assert.equal(before, 2);
      await w.cmd("fire:1"); assert.equal(w.SCENE.fires.length, 1); assert.ok((flag ? w.SCENE.fires[0].crew : w.SCENE.fires[0].direct).length >= 2); const { cx, cy } = w.orbit(0); seen = []; await w.run(1); assert.ok(seen.length > 0 && seen.flat().every((p) => p.length === 2 && p.every(Number.isFinite))); await w.run(3); assert.equal(w.SCENE.fires.length, 0);
      const at = Date.now(), beam = (from, to) => ({ from, to, colour: "#ffffff", at }); w.SCENE.beams = [beam("app:Alpha2", "carrier"), beam("app:Alpha2", "app:Alpha3"), beam("app:Beta1", "app:Alpha2"), ...(flag ? [beam(flag, "app:Alpha2"), beam(flag, "app:Alpha3")] : [])]; seen = []; await w.run(0.5);
      assert.equal(seen.filter((p) => p.length === 2 && p[0][0] === cx && p[0][1] === cy).length, 1, "the report leaves from the planet; nothing runs inside it"); await w.run(3);
      w.list.push(w.agent("Alpha", 9)); await w.run(8); assert.equal(w.SCENE.bodies.length, before); w.list.pop(); await w.run(0.5); assert.deepEqual(w.SCENE.ghosts, []); await w.run(2); } assert.deepEqual(w.BAD, []);
  } finally { w.end(); globalThis.window.paint_path = paint0; }
});

test("a folded planet is dragged like any other", async () => {
  const w = await floor(); try { w.SHARED.set("hansol.mzSysFold", { "app:Alpha": true }); const l = await w.look(), hit = l.el("mz-enter-0"), { cx, cy } = w.orbit(0), r = hit.size[0] / 2; hit.on.down({ local_position: { x: r, y: r } }, c2);
    w.part.mzDragMove({ local_position: { x: 22 + cx + 60, y: 78 + cy + 30 }, pressed_button: "left" }, c2); const m = await w.look(); assert.equal(w.SCENE.carry.size, m.els.find((e) => e.src === w.orbit(0).src).size[0]); w.part.mzDragEnd(c2); assert.ok(Array.isArray(w.part.mz.place["app:Alpha"])); await w.look(); assert.notDeepEqual([w.orbit(0).cx, w.orbit(0).cy], [cx, cy]); assert.deepEqual(w.BAD, []); } finally { w.end(); store.clear(); }
});

test("the middle picture's size, set in the settings menu: at once, to its ends, kept; nothing on the picture; the planets never move for it, the orders leave from its middle", async () => {
  store.clear(); const w = await floor(); try { const box = (l) => l.el("mz-carrier"), mid = (l) => [0, 1].map((i) => box(l).at[i] + box(l).size[i] / 2), menu = () => { w.LOG.on = []; w.part.mzMainSizeRow(46, 13); const els = w.LOG.on; w.LOG.on = null; return { text: els.flatMap((e) => e.text).find((t) => t.endsWith("%")), el: (id) => els.find((e) => e.id === "main-size-" + id) }; };
    let l = await w.look(); const planets = l.orbits, c = mid(l), centre = [...w.SCENE.carrier]; assert.equal(box(l).size[0], 156); c2.n = 0; box(l).did.on_hover[0](true, c2); assert.equal(c2.n, 0); l = await w.look(); assert.equal(w.SCENE.hot, "carrier"); assert.ok(!l.els.some((e) => /^mz-main-/.test(e.id ?? "")) && !box(l).did.on_scroll_wheel && !l.texts.includes("−"), "no button, no wheel on it");
    for (const size of [1.25, 1.5, 2]) { c2.n = 0; menu().el("plus").click({}, c2); assert.equal(c2.n, 1); assert.equal(menu().text, size * 100 + "%", "the menu shows it at once"); l = await w.look(); assert.equal(box(l).size[0], Math.round(156 * size)); assert.equal(l.orbits, planets); for (const i of [0, 1]) assert.ok(Math.abs(mid(l)[i] - c[i]) < 1e-9); assert.deepEqual(w.SCENE.carrier, centre); assert.equal(w.MAIN.k, 1.3 * size); }
    assert.deepEqual([menu().el("plus").click, menu().el("plus").did.opacity?.[0], menu().el("minus").did.opacity], [null, 0.35, undefined], "the biggest"); assert.equal(w.SHARED.get("hansol.mzMainSize"), 2); for (const size of [1.5, 1.25, 1, 0.85, 0.7]) { menu().el("minus").click({}, c2); assert.equal(w.part.mzMainSize(), size); } assert.equal(menu().el("minus").click, null, "the smallest"); assert.equal((await w.look()).orbits, planets);
    await w.cmd("mainsize:3"); assert.equal(w.part.mzMainSize(), 0.7); await w.cmd("mainsize:1.5"); assert.equal(w.part.mzMainSize(), 1.5); w.SHARED.set("hansol.mzView", { key: "app:Alpha" }); await w.run(2); assert.equal(box(await w.look()).size[0], 72, "in a system: as high as the title row"); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
  for (const [old, now, side] of [["1.5", null, 234], ["1.5", 0.7, 109], ["9", null, 156], ["{", null, 156]]) { store.set("hansol.mzMainSize", old); const v = await floor(); try { if (now) v.SHARED.set("hansol.mzMainSize", now); assert.equal((await v.look()).el("mz-carrier").size[0], side, `kept before as ${old}, since then ${now}`); } finally { v.end(); store.clear(); } }
});

test("the settings menu has the size's line, and the room for it, in the MOSSES layout only", async () => {
  const { Hud, SHARED } = await loadMosses(); const look = (mosses) => { let rows = 0, h = 0; const hud = Object.assign(Object.create(Hud.prototype), { isMosses: () => mosses, layoutName: () => "", mzMainSizeRow: () => { rows++; return null; }, popOpen: (_k, _i, spec) => { h = spec.height; } }); hud.settingsMenuView(); hud.openSettingsMenu(); return [rows, h]; };
  assert.deepEqual([look(true), look(false)], [[1, 240], [0, 192]]);
});
