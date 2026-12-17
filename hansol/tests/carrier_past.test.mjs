import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-15 (user): an order that is done does not stay on the CARRIER drawer; "지난 지령" beside "진행 중 n" shows the done ones while it is pressed open.
async function drawer(orders, sys = "Alpha") {
  const w = await world(); w.SHARED.set("hansol.mzOrders", orders); w.SHARED.set("hansol.mzCarrier", { sys: "app:" + sys }); w.SHARED.set("hansol.mzScreen", "carrier");
  const draw = async () => { w.LOG.on = []; await w.run(0.5); const els = w.LOG.on; w.LOG.on = null; const texts = els.flatMap((e) => e.text), ids = els.map((e) => String(e.id ?? ""));
    return { els, texts, dots: (i) => ids.filter((x) => x.startsWith(`mz-cv-d-${i}-`)).length, rows: ids.filter((x) => /^mz-cv-o-[od]\d+$/.test(x)), has: (id) => ids.includes(id), press: (id) => els.find((e) => e.id === id).click({}, { stop_propagation() {}, notify() {} }), about: (t) => texts.filter((x) => x.includes(t)) }; };
  return { ...w, draw };
}
const order = (at, text, mark) => ({ at, text, ...(mark ? { mark } : {}) }), done = (at, text) => order(at, text, "done");

test("only done orders: nothing of them, no dots; 지난 지령 shows them, again folds them", async () => {
  const w = await drawer({ "app:Alpha": [done(1, "첫 일"), done(2, "둘째 일")] }); try {
    let d = await w.draw(); assert.equal(d.dots(0), 0); assert.deepEqual(d.rows, []); assert.deepEqual(d.about("끝"), []); assert.deepEqual(d.about("지령 없음"), []); assert.ok(d.texts.includes("진행 0") && d.texts.includes("진행 중 0")); assert.deepEqual(d.about("첫 일"), []);
    assert.deepEqual(d.about("지난 지령"), ["지난 지령"], "one small button"); d.press("mz-cv-past"); d = await w.draw();
    assert.deepEqual(d.rows, ["mz-cv-o-d0", "mz-cv-o-d1"]); assert.ok(d.texts.includes("첫 일") && d.texts.includes("모두 보관") && !d.texts.includes("다시 진행"), "#141: quiet till one is pressed"); d.press("mz-cv-ot-d0"); d = await w.draw(); assert.ok(d.has("mz-cv-reopen-0") && d.has("mz-cv-keep-d0") && !d.has("mz-cv-reopen-1")); d.press("mz-cv-ot-d0"); d = await w.draw(); assert.ok(!d.has("mz-cv-reopen-0")); assert.equal(d.dots(0), 0, "the row above stays as it was");
    d.press("mz-cv-past"); d = await w.draw(); assert.deepEqual(d.rows, []);
  } finally { w.end(); }
});

test("open and done orders together: the open ones' dots and count only", async () => {
  const w = await drawer({ "app:Alpha": [done(1, "끝낸 일"), order(2, "하는 일"), order(3, "또 하는 일")], "app:Beta": [done(4, "베타 일")] }); try {
    let d = await w.draw(); assert.deepEqual([d.dots(0), d.dots(1)], [2, 0]); assert.ok(d.texts.includes("진행 2") && d.texts.includes("진행 0") && d.texts.includes("진행 중 2")); assert.deepEqual(d.rows, ["mz-cv-o-o0", "mz-cv-o-o1"]); assert.deepEqual(d.about("끝낸 일"), []);
    d.press("mz-cv-done-0"); d = await w.draw(); assert.equal(d.dots(0), 1, "marked done: gone at once"); assert.deepEqual(d.rows, ["mz-cv-o-o0"]);
  } finally { w.end(); }
  const n = await drawer({ "app:Alpha": [order(2, "하는 일")] }); try { assert.equal((await n.draw()).has("mz-cv-past"), false, "nothing done: no button"); } finally { n.end(); }
});

test("지난 지령 unfolded: folded again when the drawer is opened anew, another work space is chosen, or none is left", async () => {
  const past = { "app:Alpha": [done(1, "첫 일"), done(2, "둘째 일")], "app:Beta": [done(3, "베타 일")] }, w = await drawer(past); try {
    const open = async () => { (await w.draw()).press("mz-cv-past"); const d = await w.draw(); assert.ok(d.rows.length > 0); return d; };
    await open(); w.SHARED.set("hansol.mzScreen", null); await w.draw(); w.SHARED.set("hansol.mzScreen", "carrier"); assert.deepEqual((await w.draw()).rows, [], "opened anew");
    (await open()).press("mz-cv-p-1"); assert.deepEqual((await w.draw()).rows, [], "another work space"); (await w.draw()).press("mz-cv-p-0"); assert.deepEqual((await w.draw()).rows, []);
    (await open()).press("mz-cv-dkeep"); let d = await w.draw(); assert.deepEqual([d.rows, d.has("mz-cv-past")], [[], false]); assert.deepEqual(w.SHARED.get("hansol.mzOrders")["app:Alpha"].map((o) => o.mark), ["keep", "keep"], "the record stays");
    w.SHARED.set("hansol.mzOrders", { ...past, "app:Alpha": [...w.SHARED.get("hansol.mzOrders")["app:Alpha"], done(9, "새로 끝난 일")] }); assert.deepEqual((await w.draw()).rows, [], "one done later does not come up by itself");
    d = await open(); d.press("mz-cv-ot-d0"); d = await w.draw(); d.press("mz-cv-reopen-0"); d = await w.draw(); assert.deepEqual(d.rows, ["mz-cv-o-o0"], "back in progress");
  } finally { w.end(); }
});

test("the drawer is as tall as what it holds, up to the floor's bottom; only its lower part gives way and scrolls", async () => {
  const w = await drawer({ "app:Alpha": [order(1, "하는 일")] }); try {
    for (const [at, y, most] of [[null, 16, 972], [{ x: 100, y: 300 }, 300, 688]]) { w.SHARED.set("hansol.mzDrawerAt", at);
      const { els } = await w.draw(), el = (id) => els.find((e) => e.id === id).did, box = el("mz-cv"), low = el("mz-cv-unfold");
      assert.deepEqual([box.top, box.max_h, box.h], [[y], [most], undefined], at ? "dragged" : "docked");
      assert.ok(low.flex_initial && low.overflow_y_scroll && !low.flex_1); assert.deepEqual(low.min_h, [0]);
      for (const id of ["mz-cv-head", "mz-cv-p-0", "mz-cv-p-1"]) assert.ok(el(id).flex_none, id + " is never cut"); }
  } finally { w.end(); }
});
