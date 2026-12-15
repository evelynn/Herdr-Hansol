import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";
import { bandFit, bandNeed } from "../mods/hansol/mosses-model.js";

// 2026-12-15 (user): the reports have their own tab (REPORT, beside MAIN) and their own window (the agents' windows' frame); MAIN is a drawer a click outside closes.
const D = "C:/r/.mosses/reports/", R = (at, title, sys = "app:Alpha") => ({ sys, space: sys.slice(4), flag: "기함", at, title: "[통합 보고] " + title });
const REPS = { [D + "통합-1.md"]: R(1, "첫째"), [D + "통합-2.md"]: R(2, "둘째", "app:Beta"), [D + "통합-3.md"]: R(3, "셋째"), [D + "20261212-중간보고.md"]: R(9, "중간") };
async function app(reports = REPS, read = {}) {
  const w = await world(); w.SHARED.set("hansol.mzReports", reports); w.SHARED.set("hansol.mzReportRead", read);
  const x = { members: () => [], states: [], caret: () => "", sw: null, win: null }, later = [], ev = { stop_propagation() {}, notify() {}, timer: { after: (_ms, f) => later.push(f) } }, flush = () => { for (const f of later.splice(0)) f(ev); };
  const reader = Object.create(w.MossesPart.prototype), jobs = [], cx = { timer: { after: (_ms, f) => jobs.push(f) }, notify() {}, spawn: (f) => f(cx) };
  const made = (draw) => { w.LOG.on = []; draw(); const e = w.LOG.on; w.LOG.on = null; return e; };
  const win = () => w.OVER.find((o) => o.spec.layout?.children[0].content.props.address === w.REPORT) ?? null, part = (o, i) => { const c = o.spec.layout.children[i]; return i === 1 ? c.children[1].content.props : c.content.props; };
  const seen = async () => { await w.run(1); const floor = made(() => w.part.mossesFloor(w.div(), w.list.map((a) => ({ ...a })), null, { width: 1500, height: 1000 }, false, w.cx)), band = made(() => w.part.mzBand(w.list, x)), o = win(); let mid = [], frame = [];
    if (o) { w.PROPS.now = part(o, 1); made(() => reader.mzReportView(cx)); for (const f of jobs.splice(0)) f(cx); await new Promise((r) => setImmediate(r)); mid = made(() => reader.mzReportView(cx)); w.PROPS.now = { ...part(o, 0), overlay: o.id }; frame = made(() => w.terminalWindowHead()); w.PROPS.now = { ...part(o, 2), overlay: o.id }; frame.push(...made(() => w.terminalWindowGrip())); w.PROPS.now = {}; }
    const all = [...floor, ...band, ...mid, ...frame], texts = (l) => l.flatMap((e) => e.text), get = (id) => all.find((e) => e.id === id);
    return { floor, mid, get, has: (id) => !!get(id), press: (id, n = 1) => { get(id).click({ click_count: n }, ev); flush(); }, main: !!get("mz-cv"), status: !!get("mz-status-col"), report: !!o, win: o, texts: texts(mid), titles: texts(mid).filter((t) => ["첫째", "둘째", "셋째", "중간"].includes(t)),
      click: (id, { to = [0, 0], button = "left", first = "click" } = {}) => { const cv = get("mz-cv"), at = { x: 100, y: 100 }, up = () => cv?.on.up?.({ button, position: { x: at.x + to[0], y: at.y + to[1] } }, ev), hit = () => { if (id && button === "left") get(id).click({ click_count: 1 }, ev); }; cv?.on.out?.({ button, position: at }, ev); if (button === "left") { if (first === "click") { hit(); up(); } else { up(); hit(); } } flush(); }, // (the App's order of the two is not known: both are tried)
      num: (() => { const i = band.findIndex((e) => e.id === "mz-crumb-report"); return texts(band.slice(i)).find((t) => /^\d+$/.test(t)) ?? null; })(), badge: texts(floor).find((t) => /^REPORT \d/.test(t)) ?? null }; };
  return { ...w, ev, seen, reader, rep: () => w.SHARED.get("hansol.mzCarrier")?.rep, screen: () => w.SHARED.get("hansol.mzScreen") ?? null, sys: () => w.SHARED.get("hansol.mzCarrier")?.sys, done: () => Object.keys(w.SHARED.get("hansol.mzReportRead") ?? {}).sort(), cmd: async (c) => { w.SHARED.set("hansol.mosses", { cmd: c, at: Date.now() }); await w.run(1); return seen(); } };
}

test("the REPORT tab: a window of its own, the newest unread first, the numbers count what can be read; MAIN and AGENT STATUS stay", async () => {
  const w = await app(REPS, { [D + "통합-3.md"]: 5 }); try {
    let s = await w.seen(); assert.deepEqual([s.main, s.report, s.num, s.badge], [false, false, "2", "REPORT 02"], "the interim report is in neither");
    s.press("mz-crumb-report"); s = await w.seen(); assert.deepEqual([s.main, s.report, s.status, s.titles], [false, true, true, ["셋째", "둘째", "첫째"]]); assert.equal(w.rep(), D + "통합-2.md"); assert.ok(s.has("mz-cv-body")); s = await w.seen(); assert.deepEqual([s.num, s.badge], ["1", "REPORT 01"], "read now");
    s.press("mz-crumb-carrier"); s = await w.seen(); assert.deepEqual([s.main, s.report], [true, true], "both open"); assert.ok(!s.floor.some((e) => e.id === "mz-cv-reps"), "orders only in MAIN");
    s.press("mz-crumb-report"); s = await w.seen(); assert.deepEqual([s.main, s.report], [true, false], "the tab again: closed"); s.press("mz-crumb-report"); s = await w.seen(); s.press("terminal-close"); s = await w.seen(); assert.equal(s.report, false);
    assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("the list: a press reads that one, going back shows it again; 모두 읽음; wide: the list at the left, the text larger", async () => {
  const w = await app(); try { let s = await w.seen(); s.press("mz-crumb-report"); s = await w.seen(); const id = s.win.id; assert.equal(w.rep(), D + "통합-3.md");
    s.press("mz-cv-r-1"); s = await w.seen(); assert.equal(w.rep(), D + "통합-2.md"); s.press("mz-cv-r-0"); s = await w.seen(); assert.equal(w.reader.mzRep.path, D + "통합-3.md"); assert.ok(!s.texts.includes("불러오는 중"), "not stuck"); assert.equal(s.win.id, id, "the window is not opened again");
    s.press("mz-cv-allread"); s = await w.seen(); assert.ok(!s.has("mz-cv-allread")); assert.deepEqual(w.done(), [1, 2, 3].map((n) => D + `통합-${n}.md`));
  } finally { w.end(); }
});

test("its size: the terminals' default, squared; dragged by the corner and kept, no smaller than 420 x 360; a double press on the head: the default again", async () => {
  const w = await app(), vp = { width: 1900, height: 1200 }; globalThis.window.viewport_size = () => vp; try { w.SHARED.set("hansol.terminalDefaultSize", { width: 924, height: 957 }); const size = (s) => [s.win.spec.width, s.win.spec.height];
    let s = await w.seen(); s.press("mz-crumb-report"); s = await w.seen(); assert.deepEqual(size(s), [924, 924]); const key = s.win.spec.key; assert.ok(!("at" in s.win.spec), "the App keeps the place by the key");
    const drag = async (dx, dy) => { s.get("terminal-resize").on.down({ position: { x: 900, y: 900 } }, w.ev); const o = w.OVER.at(-1); assert.equal(o.spec.props.role, "terminal-resize-surface"); w.PROPS.now = { ...o.spec.props, overlay: o.id }; w.LOG.on = []; w.terminalResizeSurface({}); const e = w.LOG.on.find((x) => x.id === "terminal-resize-surface"); w.LOG.on = null; e.on.up({ position: { x: 900 + dx, y: 900 + dy } }, w.ev); w.PROPS.now = {}; s = await w.seen(); };
    await drag(200, -100); assert.deepEqual(size(s), [1124, 824]); assert.equal(s.win.spec.key, key); assert.equal(w.OVER.length, 1); s.press("mz-crumb-report"); s = await w.seen(); s.press("mz-crumb-report"); s = await w.seen(); assert.deepEqual([size(s), s.win.spec.key], [[1124, 824], key], "kept");
    const wide = s.mid.find((e) => e.id === "mz-cv-reps"); assert.ok(wide); await drag(-2000, -2000); assert.deepEqual(size(s), [420, 360]); s.press("terminal-window-head", 2); s = await w.seen(); assert.deepEqual(size(s), [924, 924]); assert.notEqual(s.win.spec.key, key, "a new key: its place forgotten too");
    vp.width = 1000; vp.height = 700; s.press("mz-crumb-report"); s = await w.seen(); s.press("mz-crumb-report"); s = await w.seen(); assert.deepEqual(size(s), [668, 668], "inside a small screen");
  } finally { delete globalThis.window.viewport_size; w.end(); }
});

test("no report: said so; a state saved by the old drawer changes nothing; the badge, the log and the review commands open the window", async () => {
  const e = await app({ [D + "20261212-중간보고.md"]: R(9, "중간") }); try { let s = await e.seen(); assert.deepEqual([s.num, s.badge], [null, null]); s.press("mz-crumb-report"); s = await e.seen(); assert.ok(s.texts.includes("보고서 없음")); } finally { e.end(); }
  const w = await app(); try { w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha", view: "rep", rep: "C:/gone.md" }); w.SHARED.set("hansol.mzScreen", "report"); let s = await w.seen(); assert.deepEqual([s.main, s.report], [false, false]); s.press("mz-crumb-report"); s = await w.seen(); assert.equal(w.rep(), D + "통합-3.md"); s.press("mz-crumb-report"); s = await w.seen();
    s.press("mz-rep-badge"); s = await w.seen(); assert.ok(s.report); s = await w.cmd("screen:carrier"); assert.ok(s.main && s.report); s = await w.cmd("screen:off"); assert.ok(!s.main && !s.report); s = await w.cmd("screen:report"); assert.ok(s.report && !s.main);
    for (const what of ["reportopen", "replist"]) { await w.cmd("screen:off"); s = await w.cmd(what + ":Beta"); assert.ok(s.report, what); assert.equal(w.rep(), D + "통합-2.md"); }
    await w.cmd("screen:off"); w.part.mzLog("보고 도착", "#fff", D + "통합-1.md"); s = await w.seen(); s.press(s.floor.find((x) => /^mz-log-/.test(x.id ?? "") && x.click).id); s = await w.seen(); assert.equal(w.rep(), D + "통합-1.md"); assert.ok(s.report);
  } finally { w.end(); }
});

test("a click outside MAIN closes it and does its own thing too; a drag, the right button and what opens or changes MAIN do not close it", async () => {
  for (const first of ["click", "up"]) { const w = await app(), open = async (sys = "app:Beta") => { w.SHARED.set("hansol.mzCarrier", { sys }); w.SHARED.set("hansol.mzScreen", "carrier"); const s = await w.seen(); assert.ok(s.main); return s; }, after = async () => { const s = await w.seen(); return s.main; }; try {
    let s = await open(); s.click(null, { first }); assert.equal(await after(), false, "the empty sky"); assert.equal(w.sys(), "app:Beta");
    s = await w.seen(); s.press("mz-crumb-carrier"); assert.equal(await after(), true); assert.equal(w.sys(), "app:Beta", "the work space chosen is kept");
    s = await open(); s.click(null, { first, to: [8, 0] }); assert.equal(await after(), true, "a drag"); s = await open(); s.click(null, { button: "right" }); assert.equal(await after(), true, "the right button"); s.get("mz-cv").on.up({ button: "left", position: { x: 100, y: 100 } }, w.ev); assert.equal(await after(), true, "a release after a press inside");
    s = await open(); w.part.justDragged = () => true; s.click(null, { first }); assert.equal(await after(), true, "a planet dragged and let go where it was"); delete w.part.justDragged; // (office.js)
    s = await open(); s.click("mz-crumb-carrier", { first }); assert.equal(await after(), false, "its tab: closed, once"); s = await open(); s.click("mz-carrier", { first }); assert.equal(await after(), false, "the picture too");
    s = await open(); s.click("mz-crumb-report", { first }); s = await w.seen(); assert.deepEqual([s.main, s.report], [true, true], "REPORT opened beside it"); s.click("mz-cv-r-1", { first }); s = await w.seen(); assert.deepEqual([s.main, s.report, w.rep()], [false, true, D + "통합-2.md"], "a press in the REPORT window is outside MAIN, and does its own");
    await open(); w.SHARED.set("hansol.mzCarrier", { sys: "app:Beta" }); { const s2 = await w.seen(), cv = s2.get("mz-cv"), q = { button: "left", position: { x: 5, y: 5 } }, late = [], ev = { ...w.ev, timer: { after: (_m, f) => late.push(f) } }, menu = () => w.part.mzCmdShow("app:Alpha", ev); cv.on.out(q, ev); if (first === "click") { menu(); cv.on.up(q, ev); } else { cv.on.up(q, ev); menu(); } for (const f of late) f(ev); assert.equal(await after(), true, "기함 지령 of another planet: it changes to that one"); assert.equal(w.sys(), "app:Alpha"); }
    s = await w.seen(); assert.ok(s.report && !s.get("mz-rep").on.out, "REPORT is not closed by a press outside");
  } finally { w.end(); } }
});

test("the band: the state counts never run into what is right of them, also with a long name, a hundred unread and the window's buttons; everything is there when it is wide", () => {
  const chips = (car) => [["APPROVAL", "02", car], ["WORKING", "12", car], ["DONE", "00", car], ["IDLE", "10", car], ["SHELL", "01", car]]; let last = -1;
  for (const win of [false, true]) for (const system of [null, "Herdr-Hansol", "아주 긴 작업 공간 이름이 들어온 경우"]) for (const nRep of [0, 7, 100]) for (const car of ["", "▾"]) { const o = { system, nRep, chips: chips(car), linked: "25", sw: true, win };
    for (let w = win ? 1400 : 1260; w <= 2600; w += 10) { const f = bandFit(w, o); assert.ok(bandNeed(f, o) <= w, `${w} ${system} ${nRep} ${car} ${win}: ${bandNeed(f, o)}`); } assert.equal(bandFit(2600, o).words, true); assert.equal(bandFit(1700, o), bandFit(1700, { ...o }), "the same object: no redraw for nothing"); last = Math.max(last, bandNeed(bandFit(1, o), o)); }
  const o = { system: null, nRep: 2, chips: chips("▾"), linked: "25", sw: true, win: true }; assert.ok(bandNeed(bandFit(1, o), o) < 1285, "no wider at its narrowest than with three tabs"); assert.ok(last < 1400);
});

test("the band (2026-12-15 user): no slogan, no SYSTEM tab; a rule after CLUSTER; MAIN and REPORT framed as buttons when closed too, the neon when open; it fits 1250, 1500, 1920", async () => {
  const w = await app(); try { await w.run(1); const x = { members: () => [], states: [], caret: () => "", sw: null, win: null }, band = () => { w.LOG.on = []; w.part.mzBand(w.list, x); const e = w.LOG.on; w.LOG.on = null; return e; };
    const frame = (e, id) => { const i = e.findIndex((r) => r.id === id); return e.slice(i + 1).find((r) => r.size[1] === 28).did.border_color[0]; };
    let e = band(), texts = e.flatMap((r) => r.text); assert.ok(!texts.some((t) => /Spatial|SYSTEM/.test(t)), texts.join(" ")); assert.ok(!e.some((r) => r.id === "mz-crumb-system"));
    assert.equal(e.filter((r) => r.size[0] === 1 && r.size[1] === 20).length, 2, "CLUSTER | MAIN REPORT | the counts"); assert.ok(e.findIndex((r) => r.size[0] === 1) < e.findIndex((r) => r.id === "mz-crumb-carrier"));
    for (const id of ["mz-crumb-carrier", "mz-crumb-report"]) { assert.match(frame(e, id), /^#[0-9a-f]{6}4d$/, id + " closed: a faint line"); assert.ok(e.find((r) => r.id === id).click, id + " pressed"); }
    e.find((r) => r.id === "mz-crumb-report").click({ click_count: 1 }, w.ev); await w.run(1); e = band(); assert.doesNotMatch(frame(e, "mz-crumb-report"), /4d$/, "open: the neon"); assert.match(frame(e, "mz-crumb-carrier"), /4d$/);
  } finally { w.end(); }
  const chips = [["APPROVAL", "02", "▾"], ["WORKING", "12", "▾"], ["DONE", "00", ""], ["IDLE", "10", "▾"], ["SHELL", "01", ""]];
  for (const width of [1250, 1500, 1920]) for (const nRep of [0, 100]) for (const win of [false, true]) { const o = { nRep, chips, linked: "25", sw: true, win }; if (win && width < 1400) continue; assert.ok(bandNeed(bandFit(width, o), o) <= width, width + " " + nRep + " " + win); }
});
