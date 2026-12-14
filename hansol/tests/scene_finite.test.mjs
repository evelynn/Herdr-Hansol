import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMosses } from "./mosses-load.mjs";

// The MOSSES floor and the moons' view drawn in node (2026-12-12: inside a system the flagship's place was NaN and the App stopped the draw,
// "line_to coordinate must be a finite pixel number"). The App's modules are stubbed; every path point and every place must be a finite number.

test("a system and the cluster are drawn with finite places only (flagships, satellites shared on orbits)", async () => {
  const { MossesPart, MzOrbit, SCENE, BAD, SHARED, div } = await loadMosses("MzOrbit", "SCENE");
  const sys = (key, n) => { const units = Array.from({ length: n }, (_, i) => ({ id: `${key}-${i}`, status: ["working", "idle", "done", "blocked"][i % 4], title: "task", tab: i + 1, space: key, island_title: key, source: "app", address: `${key}-t${i}`, labels: {} }));
    return { key: "app:" + key, title: key, units, rings: units.map((a) => [a]), tabs: units.map((a) => ({ ids: [a.id] })) }; };
  const systems = [sys("MX-MES", 7), sys("Herdr-Hansol", 5), sys("Bridge-X-V2", 2), sys("Ten", 10), sys("Fourteen", 14)]; // (2026-12-12 many: every agent a moon, plates one line when short)
  SHARED.set("hansol.mzFlag", { "app:MX-MES": "MX-MES-3", "app:Herdr-Hansol": "Herdr-Hansol-4" }); // two of them with a flagship (MX-MES-3: blocked, its outline is drawn)
  const part = Object.create(MossesPart.prototype); part.mz = { log: [], plates: new Map(), booted: true };
  const orbit = new MzOrbit();
  const flags = { "app:MX-MES": 1, "app:Herdr-Hansol": 1 }, moons = (s) => s.units.length - (flags[s.key] ?? 0);
  for (const cur of [null, ...systems]) { part.mz.plates = new Map(); part.mzScene(div(), 20, 78, 1000, 900, systems, null, cur); orbit.draw();
    const tag = cur?.title ?? "cluster", P = [...part.mz.plates.values()];
    assert.deepEqual(BAD, [], tag);
    if (!cur) assert.equal(P.length, 6 + 4 + 2 + 8 + 8, "cluster: all plates that fit (two-line up to 4 a system, one-line 8 past that)");
    assert.equal(SCENE.bodies.length, cur ? moons(cur) : systems.reduce((n, s) => n + moons(s), 0), tag + ": every agent is a moon");
    for (const [i, p] of P.entries()) { assert.ok(p.ly >= 0 && p.ly + p.lh <= 900 + 1, tag + " plate inside the scene");
      for (const q of P.slice(i + 1)) assert.ok(p.lx + p.lw <= q.lx || q.lx + q.lw <= p.lx || p.ly + p.lh - 4 <= q.ly || q.ly + q.lh - 4 <= p.ly, tag + " plates apart"); }
    for (const f of SCENE.flagSpots) assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y), "flagship place " + (cur?.title ?? "cluster")); }
});
