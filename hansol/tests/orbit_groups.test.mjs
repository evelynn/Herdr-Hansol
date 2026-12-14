import { test } from "node:test";
import assert from "node:assert/strict";
import { orbitGroups } from "../mods/hansol/mosses-model.js";

test("satellites share orbits: 2, 3, 4, then 4 each, in order", () => {
  const sizes = (n) => orbitGroups(Array.from({ length: n }, (_, i) => i)).map((g) => g.length);
  assert.deepEqual(sizes(0), []);
  assert.deepEqual(sizes(1), [1]);
  assert.deepEqual(sizes(4), [2, 2]);
  assert.deepEqual(sizes(5), [2, 3]);
  assert.deepEqual(sizes(9), [2, 3, 4]);
  assert.deepEqual(sizes(14), [2, 3, 4, 4, 1]);
  assert.deepEqual(orbitGroups(["a", "b", "c"]).flat(), ["a", "b", "c"]);
});
