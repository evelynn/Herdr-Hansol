import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-16 (#47) shared() unpacks its whole value at each call: the orders, read 8 times in one draw of the floor, took over 10 ms of the App's 50, and draws were stopped ("interrupted").
test("a draw of the floor reads no orders, mzKeep once, however many systems and flagships", async () => {
  const w = await world(); try {
    for (const s of ["Alpha", "Beta"]) w.setFlag(w.system(s), `app:${s}1`);
    w.SHARED.set("hansol.mzOrders", Object.fromEntries(["Alpha", "Beta"].map((s) => [w.system(s).key, [{ at: 1, n: 1, text: "t", flag: "f", to: `app:${s}1`, dir: null, base: [], reps: [] }]]))); await w.run(5);
    const get = w.SHARED.get; let n = 0; w.SHARED.get = function (k) { if (k === "hansol.mzOrders") n++; return get.call(this, k); };
    w.part.mossesFloor(w.div(), w.list.map((a) => ({ ...a })), null, { width: 1500, height: 1000 }, false, { timer: { after() {} }, notify() {}, spawn() {} });
    assert.equal(n, 0); w.part.mzKeep(w.cx); delete w.SHARED.get; assert.equal(n, 1);
  } finally { w.end(); }
});
