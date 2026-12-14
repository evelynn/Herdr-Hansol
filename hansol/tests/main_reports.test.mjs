import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-15 (user): a flagship's finished report shows at the foot of the MAIN drawer, of the work space chosen there.
const D = "C:/r/.mosses/reports/", P = (n) => D + `통합-${n}.md`, R = (at, title, sys = "app:Alpha") => ({ sys, space: sys.slice(4), flag: "기함", at, title: "[통합 보고] " + title }), LONG = "| 지령 | 결과 |\n|---|---|\n" + "| #1 | 됨 |\n".repeat(40);
async function main(reports = {}, read = {}) {
  const w = await world(), later = [], ev = { stop_propagation() {}, notify() {}, timer: { after: (_m, f) => later.push(f) } }; w.SHARED.set("hansol.mzReports", reports); w.SHARED.set("hansol.mzReportRead", read); w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha" }); w.SHARED.set("hansol.mzScreen", "carrier");
  const draw = async () => { await w.run(0.5); w.LOG.on = []; await w.run(0.5); const els = w.LOG.on; w.LOG.on = null; const get = (id) => els.find((e) => e.id === id), md = els.find((e) => String(e.id ?? "").startsWith("mz-cv-rmd-")), i = els.indexOf(get("mz-cv"));
    return { els, get, has: (id) => !!get(id), md, body: md?.text[0] ?? null, open: md ? md.id.slice(10) : null, rows: els.filter((e) => /^mz-cv-rp-/.test(e.id ?? "")).length, texts: els.slice(i).flatMap((e) => e.text), press: (id) => { get(id).click({}, ev); for (const f of later.splice(0)) f(ev); } }; };
  const add = (n, r) => w.SHARED.set("hansol.mzReports", { ...w.SHARED.get("hansol.mzReports"), [P(n)]: r });
  return { ...w, draw, add, read: () => Object.keys(w.SHARED.get("hansol.mzReportRead") ?? {}) };
}

test("none: nothing there; one comes while the drawer is open: unfolded at once, still unread, its file read once however often it is drawn", async () => {
  const w = await main(); try { let s = await w.draw(); assert.ok(!s.has("mz-cv-rhead") && s.rows === 0); w.FILES.set(P(1), "# 첫째\n본문"); const rep0 = w.SHARED.get("hansol.mzCarrier"); w.add(1, R(1, "첫째")); s = await w.draw();
    assert.deepEqual([s.rows, s.open, s.body], [1, P(1), "본문"], "its first heading is the title over it"); assert.ok(s.texts.includes("완료 보고서 · 안 읽음 1") && s.texts.includes("첫째") && s.texts.includes("보고서 1")); assert.deepEqual(w.read(), [], "seen by nobody yet"); assert.deepEqual(w.SHARED.get("hansol.mzCarrier"), rep0, "the REPORT window's choice is left alone");
    for (let i = 0; i < 5; i++) await w.draw(); assert.deepEqual(w.READS, [P(1)]); assert.equal(s.get("mz-cv-rhead").did.flex_none.length, 0); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("확인: read and folded; with none unread the latest's title alone, a press unfolds it and folds it again; a newer one unfolds itself", async () => {
  const w = await main({ [P(1)]: R(1, "첫째"), [P(2)]: R(2, "둘째") }, { [P(1)]: 5 }); for (const n of [1, 2, 3]) w.FILES.set(P(n), "본문" + n); try { let s = await w.draw(); assert.deepEqual([s.rows, s.body], [1, "본문2"], "the read one is not listed"); s.press("mz-cv-rok"); s = await w.draw();
    assert.deepEqual(w.read().sort(), [P(1), P(2)]); assert.deepEqual([s.rows, s.open], [1, null]); assert.ok(s.texts.includes("완료 보고서") && s.texts.includes("둘째") && !s.texts.some((t) => /^보고서 \d/.test(t)));
    s.press("mz-cv-rt-0"); s = await w.draw(); assert.equal(s.body, "본문2"); s.press("mz-cv-rt-0"); s = await w.draw(); assert.equal(s.open, null); s.press("mz-cv-rt-0"); w.add(3, R(3, "셋째")); s = await w.draw(); assert.deepEqual([s.rows, s.body], [1, "본문3"]); assert.equal(w.READS.filter((p) => p === P(2)).length, 2, "once for each unfolding drawn (the third gave way to the newer one)");
    s.press("mz-cv-rt-0"); s = await w.draw(); assert.deepEqual([s.open, w.read().includes(P(3))], [null, false], "folded by its title: not read by that"); s = await w.draw(); assert.equal(s.open, null, "it stays folded");
  } finally { w.end(); }
});

test("several unread: the newest unfolded, the others by title, one open at a time; 확인 goes on to the next", async () => {
  const w = await main({ [P(1)]: R(1, "첫째"), [P(2)]: R(2, "둘째"), [P(3)]: R(3, "셋째") }); for (const n of [1, 2, 3]) w.FILES.set(P(n), "본문" + n); try { let s = await w.draw(); assert.deepEqual([s.rows, s.body], [3, "본문3"]); s.press("mz-cv-rt-2"); s = await w.draw(); assert.deepEqual([s.rows, s.body], [3, "본문1"]); assert.deepEqual(w.read(), []);
    s.press("mz-cv-rok"); s = await w.draw(); assert.deepEqual([w.read(), s.rows, s.body], [[P(1)], 2, "본문3"]); s.press("mz-cv-rok"); s = await w.draw(); assert.deepEqual([s.rows, s.body], [1, "본문2"]); } finally { w.end(); }
});

test("크게 보기 opens the REPORT window on that report", async () => {
  const w = await main({ [P(1)]: R(1, "첫째"), [P(2)]: R(2, "둘째") }); w.FILES.set(P(1), "본문1"); try { let s = await w.draw(); s.press("mz-cv-rt-1"); s = await w.draw(); assert.equal(s.body, "본문1"); s.press("mz-cv-rbig"); assert.equal(w.SHARED.get("hansol.mzCarrier").rep, P(1)); assert.ok(w.OVER.some((o) => o.spec.layout?.children[0].content.props.address === w.REPORT)); s = await w.draw(); assert.ok(s.has("mz-cv"), "MAIN stays"); } finally { w.end(); }
});

test("another work space's report: only its count on its line, its body once it is chosen; interim reports never", async () => {
  const w = await main({ [P(7)]: R(7, "베타 보고", "app:Beta"), [D + "20261212-중간보고.md"]: R(9, "중간") }); w.FILES.set(P(7), "베타 본문"); try { let s = await w.draw(); assert.deepEqual([s.rows, s.has("mz-cv-rhead"), s.texts.includes("베타 보고"), s.texts.filter((t) => /^보고서 \d/.test(t))], [0, false, false, ["보고서 1"]]); assert.deepEqual(w.READS, []); s.press("mz-cv-p-1"); s = await w.draw(); assert.equal(s.body, "베타 본문"); } finally { w.end(); }
});

test("a long one scrolls in a box of its own, a short one takes its own height; raw HTML as text, only web links open; one that cannot be read says so and is tried again by a press", async () => {
  const w = await main({ [P(1)]: R(1, "첫째") }); w.FILES.set(P(1), LONG); try { let s = await w.draw(), box = s.get("mz-cv-rb").did; assert.deepEqual([box.h, box.max_h, !!box.on_scroll_wheel, s.md.did.scrollable], [[320], undefined, true, [true]]); assert.deepEqual(s.md.did.raw_html, [false]); const urls = [], go = (u) => s.md.did.on_link_click[0](u, { open_url: (x) => urls.push(x) }); go("file:///c:/x.exe"); go("javascript:1"); go("https://a.b/"); assert.deepEqual(urls, ["https://a.b/"]);
    w.FILES.set(P(2), "짧음"); w.add(2, R(2, "둘째")); s = await w.draw(); box = s.get("mz-cv-rb").did; assert.deepEqual([box.h, box.max_h, !!box.on_scroll_wheel, s.md.did.scrollable], [undefined, [320], false, [false]]);
    w.add(3, R(3, "셋째")); s = await w.draw(); assert.ok(s.texts.some((t) => t.startsWith("읽지 못함"))); assert.equal(w.READS.length, 3); s = await w.draw(); assert.equal(w.READS.length, 3, "not again and again"); s.press("mz-cv-rt-0"); s = await w.draw(); w.FILES.set(P(3), "이제 있음"); s.press("mz-cv-rt-0"); s = await w.draw(); assert.equal(s.body, "이제 있음"); assert.deepEqual(w.BAD, []);
    w.SHARED.set("hansol.mzReports", { "C:/r/other/통합-9.md": R(9, "밖") }); s = await w.draw(); assert.equal(w.READS.length, 4, "a path outside .mosses/reports is never read");
  } finally { w.end(); }
});

test("moved low: with a report unfolded it stands as high as it needs, its place kept; folded: back there; 확인 and 크게 보기 over the text", async () => {
  const w = await main({ [P(1)]: R(1, "첫째") }); w.FILES.set(P(1), "# 첫째\n\n## 결과\n# 또\n" + LONG); const at = { x: 100, y: 900 }; w.SHARED.set("hansol.mzDrawerAt", at); try { let s = await w.draw(); const i = (id) => s.els.findIndex((e) => e.id === id), cv = () => s.get("mz-cv").did, low = () => s.els.find((e) => !e.id && e.at[0] === 100 && e.at[1] === 16 && e.size[1] === 972), room = () => s.els.find((e) => !e.id && e.did.flex_initial && e.size[1] === 552);
    assert.ok(s.body.startsWith("## 결과\n# 또"), "only the first heading goes"); assert.ok(i("mz-cv-rok") < i("mz-cv-rb") && i("mz-cv-rbig") < i("mz-cv-rb"));
    assert.ok(low() && room() && !cv().absolute && !cv().top); assert.deepEqual(room().did.min_h, [0], "the room over it gives way"); assert.ok(cv().flex_none); assert.deepEqual(cv().max_h, [972]);
    s.press("mz-cv-rt-0"); s = await w.draw(); assert.ok(!low()); assert.deepEqual([cv().top, cv().max_h], [[568], [420]]); assert.deepEqual(w.SHARED.get("hansol.mzDrawerAt"), at);
    w.SHARED.set("hansol.mzDrawerAt", null); s.press("mz-cv-rt-0"); s = await w.draw(); assert.deepEqual([cv().top, cv().max_h], [[16], [972]], "in its own place: the full height already"); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("dragged while it stands high: from where it is seen; a press alone moves and keeps nothing; a report coming during a drag moves it only after", async () => {
  const w = await main({ [P(1)]: R(1, "첫째") }), ev = { stop_propagation() {}, notify() {} }, at = { x: 100, y: 568 }, kept = () => w.SHARED.get("hansol.mzDrawerAt"); for (const n of [1, 2]) w.FILES.set(P(n), LONG); w.SHARED.set("hansol.mzDrawerAt", at);
  try { let s = await w.draw(); const down = (height) => { const e = { click_count: 1, position: { x: 200, y: 100 } }; s.get("mz-cv-head").on.down({ ...e, bounds: { height: 24 } }, ev); s.frameDown({ ...e, bounds: { height } }, ev); }, move = (x, y) => s.get("mz-cv").did.on_window_mouse_move[0]({ position: { x, y } }, ev), up = (x, y) => s.get("mz-cv").on.up({ button: "left", position: { x, y } }, ev);
    const grab = () => { s.frameDown = s.get("mz-cv").on.down; }; grab(); down(900); move(202, 101); up(202, 101); assert.deepEqual(kept(), at, "a press");
    s = await w.draw(); grab(); down(900); move(210, 80); s = await w.draw(); up(210, 80); assert.deepEqual(kept(), { x: 110, y: 68 }, "88 (seen there: 988 - 900) and 20 up");
    w.SHARED.set("hansol.mzDrawerAt", at); w.SHARED.set("hansol.mzReportRead", { [P(1)]: 5 }); s = await w.draw(); assert.deepEqual(s.get("mz-cv").did.top, [568]); grab(); down(420); move(200, 90); w.add(2, R(2, "둘째")); s = await w.draw(); assert.deepEqual([s.open, s.get("mz-cv").did.top], [P(2), [558]], "still under the pointer"); up(200, 90); s = await w.draw(); assert.ok(!s.get("mz-cv").did.top, "let go: up"); assert.deepEqual(kept(), { x: 100, y: 558 });
  } finally { w.end(); }
});
