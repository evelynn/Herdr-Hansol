// 2026-12-16 (#47) the scene is its own view: what it draws is what the floor drew, and a press on it reaches the floor.
import test from "node:test"; import assert from "node:assert/strict"; import { loadMosses } from "./mosses-load.mjs";

const units = Array.from({ length: 6 }, (_, i) => ({ id: "u" + i, name: "agent " + i, status: ["working", "idle", "blocked", "done"][i % 4], tab: i, address: "t" + i, source: "app" }));
const world = async () => {
  const L = await loadMosses("MzScene", "SCENE", "TICK_MS", "beat"), { div, LOG, SCENE, SHARED } = L; SHARED.set("hansol.mzFlag", { "app:One": "u0" });
  const s = { key: "app:One", title: "One", units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) }, part = Object.create(L.MossesPart.prototype); part.mzInit();
  const at = (view, big) => { part.mzSceneV = view ? div() : null; const root = div(); LOG.on = []; part.mzScene(root, 20, 78, 1000, 900, [s], null, big ? s : null); const floor = LOG.on; LOG.on = null; return floor; };
  return { L, LOG, SCENE, part, at }; };
const look = (list) => list.map((e) => [e.src, e.id, e.text, e.loop, e.slide, e.at, e.size, e.tip, Object.keys(e.did).map((k) => k.replace("children", "child"))].map((v) => JSON.stringify(v) ?? "").join(" ")).filter((t) => t.length > 40).sort();

test("the scene's view draws what the floor drew, in the cluster and in a system", async () => {
  const real = Date.now; let clock = 1800000000000; Date.now = () => clock;
  try { for (const big of [false, true]) { const { L, LOG, SCENE, at } = await world(); at(false, big); clock += 60000;
    const one = look(at(false, big)), told = at(true, big), v = new L.MzScene(); LOG.on = []; v.render(); const drawn = LOG.on; LOG.on = null;
    const ids = (l) => l.filter((e) => e.id).map((e) => e.id); assert.ok(ids(drawn).length >= 6); assert.deepEqual(ids(told).filter((i) => ids(drawn).includes(i)), [], "the floor does not make them too");
    const two = look([...told, ...drawn]), lost = one.filter((t) => !two.includes(t)), more = two.filter((t) => !one.includes(t)); assert.deepEqual(lost, []); assert.ok(more.length <= 1, more.join("\n")); // (more: the view's own box)
    assert.equal(SCENE.asked, undefined); } } finally { Date.now = real; } });

test("a press on the scene has the floor drawn at its next tick, once", async () => {
  const { L, SCENE, part, at } = await world(), ticks = []; let floor = 0; at(true, false); const v = new L.MzScene(); v.render(); assert.ok(!SCENE.asked);
  v.render(); assert.equal(SCENE.asked, true); // (the press's notify: the same scene again)
  const cx = { new: () => null, timer: { every: (ms, f) => ticks.push([ms, f]), after() {} }, notify() { floor++; } }; part.isMosses = () => true; part.mzStartTimer(cx); part.mz.slowAt = Date.now(); part.mz.busyUntil = 0;
  const [, tick] = ticks.find(([ms]) => ms === L.TICK_MS); tick(cx); assert.equal(floor, 1); tick(cx); assert.equal(floor, 1);
  at(true, false); SCENE.asked = false; v.render(); assert.equal(SCENE.asked, false, "a new scene asks nothing"); });

test("a draw the App stopped is tried again at the next tick; stopped again within a second, after a wait", async () => {
  const { L, SCENE, part } = { ...(await world()) }, real = Date.now; let clock = 1800000000000, draws = 0, floor = 0, tick; Date.now = () => clock; SCENE.on = true;
  try { const v = { drawing: false }, B = L.beat; B(v, { timer: { every: (_ms, f) => { tick = f; } } }, () => Infinity); const go = (n) => { draws = 0; for (let i = 0; i < n; i++) { clock += 16; tick({ notify: () => { draws++; } }); } return draws; };
    assert.equal(go(5), 0); v.drawing = true; assert.equal(go(1), 1, "at once"); assert.ok(go(15) <= 3, "not at every tick"); v.drawing = false; assert.equal(go(5), 0);
    const ticks = []; part.isMosses = () => true; part.mzStartTimer({ new: () => null, timer: { every: (ms, f) => ticks.push([ms, f]), after() {} } }); part.mz.slowAt = Infinity; part.mz.busyUntil = 0; const f = ticks.find(([ms]) => ms === L.TICK_MS)[1], step = () => { clock += 40; f({ notify: () => { floor++; } }); };
    step(); assert.equal(floor, 0); globalThis.__hudPhase = { name: "mz-data", t: clock }; step(); assert.equal(floor, 1, "the floor too"); globalThis.__hudPhase.t = clock; step(); assert.equal(floor, 1); step(); step(); step(); assert.equal(floor, 2);
  } finally { Date.now = real; globalThis.__hudPhase = null; } });