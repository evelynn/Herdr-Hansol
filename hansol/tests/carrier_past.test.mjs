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

test("#142 MAIN uses four matching sections, three type sizes and cut buttons", async () => {
  const w = await drawer({ "app:Alpha": [{ ...order(1, "하는 일"), n: 1 }, done(2, "지난 일")] }); try {
    w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha", crew: true }); w.list[0].status = "blocked";
    for (const width of [600, 420, 360]) {
      const paths = new Map(), paint = globalThis.window.paint_path; globalThis.window.paint_path = (p, c) => { paths.set(w.LOG.on.length, p); return paint(p, c); };
      w.LOG.on = []; try { w.part.mzCarrierView(0, 0, width, 720, ["Alpha", "Beta"].map(w.system), w.cx); } finally { globalThis.window.paint_path = paint; }
      const els = w.LOG.on, el = (id) => els.find((e) => e.id === id).did; w.LOG.on = null;
      assert.deepEqual(els.filter((e) => e.did.text_size?.[0] === 15).flatMap((e) => e.text), ["MAIN", "작업공간", "지령 → Alpha", "진행 중", "완료 보고서"]);
      assert.deepEqual(new Set(els.filter((e) => e.text.length).map((e) => e.did.text_size?.[0])), new Set([15, 14, 12.5]));
      const heads = els.filter((e) => e.did.h?.[0] === 36 && e.did.border_b);
      assert.equal(heads.length, 4); for (const e of heads) assert.deepEqual([e.did.gap, e.did.border_color], [[8], heads[0].did.border_color]);
      for (const id of ["mic", "close", "send", "past", "done-0", "direct"]) {
        const b = el("mz-cv-" + id), w = b.w[0], c = id === "send" ? 10 : 9;
        assert.deepEqual([b.h, b.rounded, el("mz-cv-" + id + "-in").text_size], [[30], undefined, [12.5]], id);
        const cut = paths.get(els.findIndex((e) => e.id === "mz-cv-" + id) + 2); assert.equal(cut.w, 1);
        assert.deepEqual(cut?.polys[0], [[c, .5], [w - .5, .5], [w - .5, 30 - c], [w - c, 29.5], [.5, 29.5], [.5, c]], id);
      }
      assert.deepEqual(el("mz-cv-ask-0").h, [24]); assert.deepEqual(el("mz-cv-st-0").h, [24]);
      assert.deepEqual(el("mz-cv-d-0-o0").text_size, [12.5]); assert.ok(els.every((e) => !e.loop && !e.spin));
      assert.ok(els.some((e) => e.text.includes("Alpha 기함 출격 · Enter")));
      assert.deepEqual(w.BAD, []);
    }
  } finally { w.end(); }
});

test("#142 MAIN draws its measured outline once per opening without hiding input", async () => {
  const w = await drawer({}); try {
    w.SHARED.set("hansol.mzFlag", { "app:Alpha": w.list[0].id }); w.list[0].name = "기함 22:45";
    const render = (name = "Alpha") => {
      w.LOG.on = []; w.part.mzCarrierView(0, 0, 600, 800, [{ ...w.system("Alpha"), title: name }], w.cx);
      const els = w.LOG.on; w.LOG.on = null; return (id) => els.find((e) => e.id === id);
    };
    const measure = (get) => get("mz-cv").did.on_size_change[0]({ height: 530 }, w.cx);
    let get = render(); assert.deepEqual(get("mz-cv-send-in").text, ["Alpha 기함에 지령 · Enter"]); measure(get);
    get = render(); assert.ok(get("mz-cv-in") && !get("mz-cv-ap-in")); assert.deepEqual(get("mz-cv-ap").size, [600, 530]);
    assert.deepEqual(get("mz-cv-ap-neon").did.opacity, [0]); w.tick(32); assert.deepEqual(render()("mz-cv-ap-neon").did.opacity, [1]);
    w.tick(1100); get = render("긴이름".repeat(40)); assert.ok(!get("mz-cv-ap") && get("mz-cv-send").size[0] <= 556); assert.match(get("mz-cv-send-in").text[0], /… 기함에 지령 · Enter$/);
    measure(get); assert.ok(!render()("mz-cv-ap")); w.SHARED.set("hansol.mzScreen", null); await w.run(0.5); measure(render()); assert.ok(render()("mz-cv-ap"));
    assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("only done orders: nothing of them, no dots; 지난 지령 shows them, again folds them", async () => {
  const w = await drawer({ "app:Alpha": [done(1, "첫 일"), done(2, "둘째 일")] }); try {
    let d = await w.draw(); assert.equal(d.dots(0), 0); assert.deepEqual(d.rows, []); assert.deepEqual(d.about("끝"), []); assert.deepEqual(d.about("지령 없음"), []); assert.ok(d.texts.includes("진행 0") && d.texts.some((t, i) => t === "진행 중" && d.texts[i + 1] === "00")); assert.deepEqual(d.about("첫 일"), []);
    assert.deepEqual(d.about("지난 지령"), ["지난 지령"], "one small button"); d.press("mz-cv-past"); d = await w.draw();
    assert.deepEqual(d.rows, ["mz-cv-o-d0", "mz-cv-o-d1"]); assert.ok(d.texts.includes("첫 일") && d.texts.includes("모두 보관") && !d.texts.includes("다시 진행"), "#141: quiet till one is pressed"); d.press("mz-cv-ot-d0"); d = await w.draw(); assert.ok(d.has("mz-cv-reopen-0") && d.has("mz-cv-keep-d0") && !d.has("mz-cv-reopen-1")); d.press("mz-cv-ot-d0"); d = await w.draw(); assert.ok(!d.has("mz-cv-reopen-0")); assert.equal(d.dots(0), 0, "the row above stays as it was");
    d.press("mz-cv-past"); d = await w.draw(); assert.deepEqual(d.rows, []);
  } finally { w.end(); }
});

test("open and done orders together: the open ones' dots and count only", async () => {
  const w = await drawer({ "app:Alpha": [done(1, "끝낸 일"), order(2, "하는 일"), order(3, "또 하는 일")], "app:Beta": [done(4, "베타 일")] }); try {
    let d = await w.draw(); assert.deepEqual([d.dots(0), d.dots(1)], [2, 0]); assert.ok(d.texts.includes("진행 2") && d.texts.includes("진행 0") && d.texts.some((t, i) => t === "진행 중" && d.texts[i + 1] === "02")); assert.deepEqual(d.rows, ["mz-cv-o-o0", "mz-cv-o-o1"]); assert.deepEqual(d.about("끝낸 일"), []);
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
