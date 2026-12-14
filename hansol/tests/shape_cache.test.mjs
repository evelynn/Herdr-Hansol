import { test } from "node:test";
import assert from "node:assert/strict";
import { cacheGet } from "../mods/hansol/mosses-model.js";

// The draw that was "interrupted" (2026-12-12): while a planet is dragged, every frame keys new orbit lines; the shape cache filled up and was
// cleared whole, so the carrier's ~45 paths were all rebuilt in one draw. Now only the least used entries go.
test("a drag's passing keys do not push out the shapes drawn every frame", () => {
  const map = new Map(), builds = new Map(), make = (k) => () => { builds.set(k, (builds.get(k) ?? 0) + 1); return k; };
  const hot = Array.from({ length: 45 }, (_, i) => `star-${i}|1.06`);
  for (let frame = 0; frame < 2000; frame++) {
    for (const k of hot) assert.equal(cacheGet(map, k, make(k), 600), k);
    for (let s = 0; s < 3; s++) cacheGet(map, `orbit-near|${s}|${frame}`, make("o"), 600); // a planet at a new place each frame
  }
  for (const k of hot) assert.equal(builds.get(k), 1, k + " rebuilt");
  assert.ok(map.size <= 600);
});
test("a full cache drops its oldest entry, not all of them", () => {
  const map = new Map();
  for (let i = 0; i < 5; i++) cacheGet(map, i, () => i, 3);
  assert.deepEqual([...map.keys()], [2, 3, 4]);
  cacheGet(map, 2, () => -1, 3); cacheGet(map, 9, () => 9, 3);
  assert.deepEqual([...map.keys()], [4, 2, 9]);
});
