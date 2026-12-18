import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMosses } from "./mosses-load.mjs";

test("MOTION_MS is 100, NEON_MS matches it, and LINES_MS is a multiple of it", async () => {
  const { MOTION_MS, NEON_MS, NEON_STEP, NEON_LAP, LINES_MS } = await loadMosses("MOTION_MS", "NEON_MS", "NEON_STEP", "NEON_LAP", "LINES_MS");
  assert.equal(MOTION_MS, 100);
  assert.equal(NEON_MS, MOTION_MS);
  assert.equal(NEON_STEP, NEON_MS);
  assert.equal(NEON_LAP % NEON_MS, 0);
  assert.equal(LINES_MS, 3 * MOTION_MS);
  assert.equal(LINES_MS % MOTION_MS, 0);
});

test("moons() step picks 100, 200, or 300 ms by fastest moon speed", async () => {
  const { MzMoons, SCENE } = await loadMosses("MzMoons", "SCENE");
  const v = new MzMoons();
  const body = (period) => ({ si: 0, k: 0, cx: 500, cy: 450, R: 50, phase: 0, period, z: 16, born: 0, sel: false, a: { id: "u0", status: "idle", labels: {} } });
  Object.assign(SCENE, { on: true, w: 1000, h: 900, tilt: 0.42, yaw: 0, orbits: [], hot: null, fx: 0 });
  const stepFor = (period) => { SCENE.bodies = [body(period)]; return v.moons(1800000000000).step; };
  assert.equal(stepFor(400), 300, "slow moon -> 300 ms");
  assert.equal(stepFor(200), 200, "medium moon -> 200 ms");
  assert.equal(stepFor(60), 100, "fast moon -> 100 ms");
  for (const period of [10, 30, 80, 150, 220, 300, 500]) assert.ok([100, 200, 300].includes(stepFor(period)), `period ${period}`);
});

test("steady state with working flagship neon, moons, and orbit draws on at most 105 distinct timestamps in 10 s", async () => {
  const { MossesPart, MzMoons, MzNeon, MzOrbit, SCENE, SHARED, BAD, div } = await loadMosses("MzMoons", "MzNeon", "MzOrbit", "SCENE");
  const units = ["working", "working", "idle"].map((status, i) => ({ id: "u" + i, status, title: "t", tab: i + 1, space: "One", island_title: "One", source: "app", address: "a" + i, labels: {} }));
  const s = { key: "app:One", title: "One", units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) };
  const part = Object.create(MossesPart.prototype); part.mz = { log: [], plates: new Map(), booted: true };
  const real = Date.now; let clock = 1800000000000; Date.now = () => clock;
  try {
    SHARED.set("hansol.mzFlag", { "app:One": "u0" });
    part.mzScene(div(), 20, 78, 1000, 900, [s], null, null);
    SCENE.fxUntil = 0; clock += 60000;
    const views = [new MzMoons(), new MzNeon(), new MzOrbit()], ticks = [], at = new Set(), draws = [0, 0, 0];
    views.forEach((v, i) => v.init(null, { timer: { every: (_ms, f) => ticks.push(() => f({ notify: () => { at.add(clock); draws[i]++; v.render(); } })) } }));
    const run = (ms) => { for (const end = clock + ms; clock < end; clock += 16) for (const f of ticks) f(); };
    run(1000); at.clear(); draws.fill(0);
    run(10000);
    assert.ok(draws.every((n) => n > 0), `all three layers drew: ${draws}`);
    assert.ok(at.size <= 105, `${at.size} distinct draw timestamps in 10 s (expected <= 105)`);
    assert.ok(at.size >= 90, `${at.size} distinct draw timestamps in 10 s (still animating)`);
    assert.deepEqual(BAD, []);
  } finally { Date.now = real; }
});
