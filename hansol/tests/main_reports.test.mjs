import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";
import { reportGist } from "../mods/hansol/mz-report.js";

// 2026-12-15 (user): a flagship's finished report shows at the foot of the MAIN drawer, of the work space chosen there; later the same day (user): its gist only, the text in the REPORT window.
const D = "C:/r/.mosses/reports/", P = (n) => D + `통합-${n}.md`, R = (at, title, sys = "app:Alpha") => ({ sys, space: sys.slice(4), flag: "기함", at, title: "[통합 보고] " + title }), LONG = "| 지령 | 결과 |\n|---|---|\n" + "| #1 | 됨 |\n".repeat(40);
async function main(reports = {}, read = {}) {
  const w = await world(), later = [], ev = { stop_propagation() {}, notify() {}, timer: { after: (_m, f) => later.push(f) } }; w.SHARED.set("hansol.mzReports", reports); w.SHARED.set("hansol.mzReportRead", read); w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha" }); w.SHARED.set("hansol.mzScreen", "carrier");
  const draw = async () => { await w.run(0.5); w.LOG.on = []; await w.run(0.5); const els = w.LOG.on; w.LOG.on = null; const get = (id) => els.find((e) => e.id === id), i = els.indexOf(get("mz-cv")), row = (k) => { const a = els.findIndex((e) => e.id === `mz-cv-rp-${k}`), b = els.findIndex((e, j) => j > a && /^mz-cv-rp-/.test(e.id ?? "")); if (a < 0) return null; const t = els.slice(a, b < 0 ? undefined : b).flatMap((e) => e.text), z = t.indexOf("크게 보기"); return z < 0 ? t.slice(0, 2) : t.slice(0, z + 1); }; // (the last row: up to its buttons; a read one: its title and time)
    return { els, get, has: (id) => !!get(id), row, md: els.some((e) => /^mz-cv-(rmd-|rb$)/.test(e.id ?? "")), rows: els.filter((e) => /^mz-cv-rp-/.test(e.id ?? "")).length, texts: els.slice(i).flatMap((e) => e.text), press: (id) => { get(id).click({}, ev); for (const f of later.splice(0)) f(ev); } }; };
  const add = (n, r) => w.SHARED.set("hansol.mzReports", { ...w.SHARED.get("hansol.mzReports"), [P(n)]: r });
  return { ...w, draw, add, read: () => Object.keys(w.SHARED.get("hansol.mzReportRead") ?? {}) };
}

const T5 = "# 제목\n\n## 지령별 결과\n\n| 지령 | 담당 위성 | 결과 | 상태 |\n|---|---|---|---|\n" + [1, 2, 3, 4, 5].map((n) => `| #${n} 일 ${n} | t68 | 결과 ${n} (\`abc${n}\`) | 완료 |`).join("\n") + "\n\n## 남은 위험\n- 없음";

test("the gist: the results table's rows as '#n 결과 · 상태', three at most and how many more; else the first paragraph; nothing: none", () => {
  const gist = (t) => { const { lines, more } = reportGist(t); return { lines, more }; };
  assert.deepEqual(gist(T5), { lines: ["#1 결과 1 (abc1) · 완료", "#2 결과 2 (abc2) · 완료", "#3 결과 3 (abc3) · 완료"], more: 2 });
  assert.deepEqual(reportGist(T5, 9).lines.length, 5);
  assert.deepEqual(gist("## 지령별 결과\n| 지령 | 결과 | 상태 |\n| --- | --- | --- |\n| 1. 그림 | 7장 a\\|b | **확인 완료** |"), { lines: ["7장 a|b · 확인 완료"], more: 0 }, "no number, a | in a cell");
  assert.deepEqual(gist("# 제목\n\n- 첫 문단 `코드`\n이어서\n\n둘째 문단"), { lines: ["첫 문단 코드 이어서"], more: 0 });
  assert.deepEqual(gist("# 제목\n\n## 지령별 결과\n\n없음\n"), { lines: ["없음"], more: 0 }, "a heading with no table: its words");
  assert.deepEqual([gist(""), gist(null), gist("# 제목만")], [{ lines: [], more: 0 }, { lines: [], more: 0 }, { lines: [], more: 0 }]);
  assert.deepEqual(reportGist(T5, 1).by, Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, `결과 ${n} (abc${n}) · 완료`])), "by: each order's own, past the first lines too"); assert.deepEqual(reportGist("## 지령별 결과\n| 지령 | 결과 | 상태 |\n|---|---|---|\n| #1·#2 | 고침 | 완료 |\n| #2 | 시험 | 완료 |").by, { 1: "고침 · 완료", 2: "고침 · 완료 / 시험 · 완료" });
});

test("none: nothing there; one comes: its title and gist, never its text; still unread; its file read once however often it is drawn", async () => {
  const w = await main(); try { let s = await w.draw(); assert.ok(s.has("mz-cv-rhead") && s.texts.some((t, i) => t === "완료 보고서" && s.texts[i + 1] === "00") && s.rows === 0); w.FILES.set(P(1), T5); const rep0 = w.SHARED.get("hansol.mzCarrier"); w.add(1, R(1, "첫째")); s = await w.draw();
    assert.deepEqual(s.row(0), ["첫째", s.row(0)[1], "#1 결과 1 (abc1) · 완료", "#2 결과 2 (abc2) · 완료", "#3 결과 3 (abc3) · 완료", "외 2건", "확인", "크게 보기"]); assert.ok(!s.md, "no text, no box");
    assert.ok(s.texts.some((t, i) => t === "완료 보고서" && s.texts[i + 1] === "01") && s.texts.includes("안 읽음 1") && s.texts.includes("보고서 1")); assert.deepEqual(w.read(), [], "seen by nobody yet"); assert.deepEqual(w.SHARED.get("hansol.mzCarrier"), rep0, "the REPORT window's choice is left alone"); assert.ok(!s.has("mz-cv-rall"));
    for (let i = 0; i < 5; i++) await w.draw(); assert.deepEqual(w.READS, [P(1)]); const line = s.els.find((e) => e.text[0] === "#1 결과 1 (abc1) · 완료"); assert.ok(line.did.truncate && line.did.min_w, "cut to the width with …"); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("확인: read; with none unread the latest's title alone, nothing to press, its file not read; a newer one shows its gist", async () => {
  const w = await main({ [P(1)]: R(1, "첫째"), [P(2)]: R(2, "둘째") }, { [P(1)]: 5 }); for (const n of [1, 2, 3]) w.FILES.set(P(n), "본문" + n); try { let s = await w.draw(); assert.deepEqual([s.rows, s.row(0).slice(2)], [1, ["본문2", "확인", "크게 보기"]], "the read one is not listed");
    s.press("mz-cv-rok-0"); s = await w.draw(); assert.deepEqual(w.read().sort(), [P(1), P(2)]); assert.deepEqual([s.rows, s.row(0).length, s.has("mz-cv-rok-0"), s.has("mz-cv-rt-0")], [1, 2, false, false]); assert.ok(s.texts.some((t, i) => t === "완료 보고서" && s.texts[i + 1] === "02") && s.texts.includes("둘째"));
    assert.ok(s.has("mz-cv-rall") && !s.has("mz-cv-rmore")); s.press("mz-cv-rall"); assert.ok(w.OVER.some((o) => o.spec.layout?.children[0].content.props.address === w.REPORT));
    w.add(3, R(3, "셋째")); s = await w.draw(); assert.deepEqual(s.row(0).slice(2), ["본문3", "확인", "크게 보기"]); assert.deepEqual(w.READS.sort(), [P(2), P(3)]);
  } finally { w.end(); }
});

test("several unread: the newest two with their gist and buttons, the rest a count that opens the REPORT window (2026-12-17 #106 B3); 확인 marks that one only", async () => {
  const w = await main({ [P(1)]: R(1, "첫째"), [P(2)]: R(2, "둘째"), [P(3)]: R(3, "셋째") }); for (const n of [1, 2, 3]) w.FILES.set(P(n), "본문" + n); try { let s = await w.draw(); assert.deepEqual([s.rows, s.row(0)[2], s.row(1)[2]], [2, "본문3", "본문2"]); assert.equal(w.READS.length, 2); assert.ok(s.texts.includes("외 1장") && s.texts.some((t, i) => t === "완료 보고서" && s.texts[i + 1] === "03") && s.texts.includes("안 읽음 3")); assert.ok(s.has("mz-cv-rmore") && !s.has("mz-cv-rall"));
    s.press("mz-cv-rok-0"); s = await w.draw(); assert.deepEqual([w.read(), s.rows, s.row(0)[2], s.row(1)[2], s.has("mz-cv-rmore")], [[P(3)], 2, "본문2", "본문1", false]); s.press("mz-cv-rok-0"); s = await w.draw(); assert.deepEqual([s.rows, s.row(0)[2]], [1, "본문1"]); } finally { w.end(); }
});

test("크게 보기 opens the REPORT window on that report", async () => {
  const w = await main({ [P(1)]: R(1, "첫째"), [P(2)]: R(2, "둘째") }); w.FILES.set(P(1), "본문1"); try { let s = await w.draw(); s.press("mz-cv-rbig-1"); assert.equal(w.SHARED.get("hansol.mzCarrier").rep, P(1)); assert.ok(w.OVER.some((o) => o.spec.layout?.children[0].content.props.address === w.REPORT)); s = await w.draw(); assert.ok(s.has("mz-cv"), "MAIN stays"); } finally { w.end(); }
});

test("another work space's report: only its count on its line, its gist once it is chosen; interim reports never", async () => {
  const w = await main({ [P(7)]: R(7, "베타 보고", "app:Beta"), [D + "20261212-중간보고.md"]: R(9, "중간") }); w.FILES.set(P(7), "베타 본문"); try { let s = await w.draw(); assert.deepEqual([s.rows, s.has("mz-cv-rhead"), s.texts.includes("베타 보고"), s.texts.filter((t) => /^보고서 \d/.test(t))], [0, true, false, ["보고서 1"]]); assert.deepEqual(w.READS, []); s.press("mz-cv-p-1"); s = await w.draw(); assert.equal(s.row(0)[2], "베타 본문"); } finally { w.end(); }
});

test("one that cannot be read says so; a path outside .mosses/reports is never read", async () => {
  const w = await main({ [P(3)]: R(3, "셋째") }); try { let s = await w.draw(); assert.ok(s.row(0)[2].startsWith("읽지 못함")); s = await w.draw(); assert.equal(w.READS.length, 1, "not again and again"); assert.deepEqual(w.BAD, []);
    w.SHARED.set("hansol.mzReports", { "C:/r/other/통합-9.md": R(9, "밖") }); s = await w.draw(); assert.equal(w.READS.length, 1, "never read");
  } finally { w.end(); }
});

test("moved low with a report: it stays where it was put, nothing pushes it up; dragged by its head and kept, a press alone keeps nothing", async () => {
  const w = await main({ [P(1)]: R(1, "첫째") }), ev = { stop_propagation() {}, notify() {} }, at = { x: 100, y: 568 }, kept = () => w.SHARED.get("hansol.mzDrawerAt"); w.FILES.set(P(1), T5); w.SHARED.set("hansol.mzDrawerAt", at);
  try { let s = await w.draw(); const cv = () => s.get("mz-cv").did; assert.deepEqual([cv().top, cv().max_h, !!cv().absolute], [[568], [420], true]);
    const down = () => s.get("mz-cv-head").on.down({ click_count: 1, position: { x: 200, y: 100 } }, ev), move = (x, y) => cv().on_window_mouse_move[0]({ position: { x, y } }, ev), up = (x, y) => s.get("mz-cv").on.up({ button: "left", position: { x, y } }, ev);
    down(); move(202, 101); up(202, 101); assert.deepEqual(kept(), at, "a press"); s = await w.draw(); down(); move(210, 80); up(210, 80); assert.deepEqual(kept(), { x: 110, y: 548 }); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});
