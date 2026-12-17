import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-17 (기함 지령 #106): done, in progress and "needs you" in the MAIN window are what is really so. The cases of that day, their numbers kept: #92 #93, #102 #103, #104, the flagship t8m.
const D = "C:/w/.mosses/reports/", P = (n) => `${D}통합-${n}.md`, T = (...nos) => "# [통합 보고] 제목\n\n## 지령별 결과\n\n| 지령 | 담당 위성 | 결과 | 상태 |\n|---|---|---|---|\n" + nos.map((n) => (Array.isArray(n) ? `| #${n[0]} | t1 | 됨 | ${n[1]} |` : `| #${n} | t1 | 됨 | 완료 |`)).join("\n"), KEY = "app:Alpha", F = "app:Alpha1";
/** Alpha1 the flagship, its orders nos given now and arrived. files: the names in its reports folder. */
async function fleet(nos, more = {}) {
  const w = await world(), part = w.part, files = []; let looks = 0, broken = false; w.SHARED.set("hansol.mzFlag", { [KEY]: F }); w.SHARED.set("hansol.mzScreen", "carrier"); w.SHARED.set("hansol.mzCarrier", { sys: KEY });
  part.mzListReports = async () => (looks++, broken ? null : [...files]);
  const give = (ns, f = {}) => w.SHARED.set("hansol.mzOrders", { [KEY]: [...(w.SHARED.get("hansol.mzOrders")?.[KEY] ?? []), ...ns.map((n, i) => ({ at: Date.now() - 9 + i, n, text: "일 " + n, flag: "f", to: F, dir: "C:/w", base: [...files], reps: [], sent: { st: "ok", id: F }, ...f }))] });
  give(nos, more); const orders = () => w.SHARED.get("hansol.mzOrders")[KEY], open = () => orders().filter((o) => !o.endAt).map((o) => o.n);
  const write = (n, ...ns) => { files.push(`통합-${n}.md`); w.FILES.set(P(n), T(...ns)); };
  const draw = async () => { w.LOG.on = []; await w.run(0.5); const els = w.LOG.on; w.LOG.on = null; return { els, text: els.flatMap((e) => e.text), tag: (id) => els[els.findIndex((e) => e.id === id) + 3].text, get: (id) => els.find((e) => e.id === id) }; };
  const turn = (status, a = w.list[0]) => Object.assign(a, { status, since: Date.now() });
  return Object.assign(w, { files, give, orders, open, write, draw, turn, looks: () => looks, broken: (v) => { broken = v; }, ship: () => w.SCENE.flagSpots[0]?.st });
}
const on = (nos, f, more) => async () => { const w = await fleet(nos, more); try { await f(w); assert.deepEqual(w.BAD, []); } finally { w.end(); } };

test("#92 #93: a report of #88 and #94 ends those two alone; their own report ends them, and each leads to its own", on([88, 92, 93, 94], async (w) => {
  w.turn("working"); await w.run(4); w.write("233401", 88, 94); w.turn("done"); await w.run(4); assert.deepEqual(w.open(), [92, 93]); w.turn("working"); await w.run(600); assert.deepEqual(w.open(), [92, 93]);
  w.part.mz.past = KEY; let s = await w.draw(); assert.ok(s.text.some((t, i) => t === "진행 중" && s.text[i + 1] === "02") && s.text.includes("진행 2"), "the counts");
  w.write("011842", 92, 93); w.turn("done"); await w.run(4); assert.deepEqual(w.open(), []);
  s = await w.draw(); const ev = { stop_propagation() {}, notify() {}, timer: { after: (_m, f) => f(ev) } }; for (const [i, n] of [[0, "233401"], [1, "011842"], [2, "011842"], [3, "233401"]]) { s.get("mz-cv-orep-" + i).click({}, ev); assert.equal(w.SHARED.get("hansol.mzCarrier").rep, P(n), "row " + i); }
}));

test("#102 #103: given while the report of the orders before them is written: still in progress", on([91, 95, 97, 99, 100], async (w) => {
  w.turn("working"); await w.run(4); w.give([102, 103]); w.write("004500", 91, 95, 97, 99, 100); w.turn("done"); await w.run(2); w.turn("working"); await w.run(540); assert.deepEqual(w.open(), [102, 103]);
}));

test("#104: stopped by the person after 9 s, nothing said of it: never done by itself, 멈춤 after 2 minutes, on its line, the badge, the ship and the middle picture; by hand it is done, 보고서 없음", on([104], async (w) => {
  w.turn("working"); await w.run(9); w.turn("idle"); await w.run(60); let s = await w.draw(); assert.ok(!s.text.some((t) => /멈춤/.test(t))); assert.equal(w.ship(), "working"); assert.ok(s.text.includes("● 기함 작업 중"));
  await w.run(70); s = await w.draw(); assert.deepEqual(w.open(), [104]); assert.ok(s.text.includes("#104 멈춤")); assert.deepEqual(s.tag("mz-cv-ask-0"), ["멈춤 · 확인"]); assert.equal(w.ship(), "blocked"); assert.equal(w.MAIN.look, "decision");
  w.turn("working"); s = await w.draw(); assert.equal(w.ship(), "working"); assert.notEqual(w.MAIN.look, "decision"); w.turn("idle"); await w.run(130);
  const ev = { stop_propagation() {}, notify() {} }; (await w.draw()).get("mz-cv-done-0").click({}, ev); w.part.mz.past = KEY; await w.run(2); s = await w.draw(); assert.ok(s.text.includes("보고서 없음") && s.text.includes("기함 대기 중")); assert.equal(w.ship(), "idle");
}));

test("t8m: its turn is over, the two it gave #106 to work: at work, not done; both done too: 멈춤; a question in its dialog comes first", on([106], async (w) => {
  w.turn("done"); w.turn("working", w.list[1]); w.turn("working", w.list[2]); await w.run(300); let s = await w.draw(); assert.ok(s.text.includes("● 기함 작업 중") && !s.text.includes("기함 작업 보고")); assert.equal(w.ship(), "working"); assert.deepEqual(w.open(), [106]);
  w.turn("idle", w.list[1]); w.turn("done", w.list[2]); await w.run(130); s = await w.draw(); assert.deepEqual(s.tag("mz-cv-ask-0"), ["멈춤 · 확인"]); w.turn("blocked"); s = await w.draw(); assert.deepEqual(s.tag("mz-cv-ask-0"), ["결정 필요"]); w.list[0].labels = { "mz.done.106": "1" }; w.turn("done"); await w.run(4); s = await w.draw(); assert.ok(s.text.includes("기함 작업 보고")); assert.equal(w.ship(), "done");
}, { plan: "self,Alpha2,Alpha3" }));

test("orders ended before this stay ended; an old report's numbers are read once and end what was left", on([], async (w) => {
  w.give([20, 36], { endAt: 5 }); w.give([40]); w.files.push("통합-1.md", "통합-0.md"); w.FILES.set(P(1), T(36, 40)); w.FILES.set(P(0), "옛 보고"); const rec = { sys: KEY, space: "Alpha", at: 5, title: "옛" }; w.SHARED.set("hansol.mzReports", { [P(1)]: rec, [P(0)]: rec, "C:/w/.mosses/reports/중간.md": rec });
  await w.run(30); assert.deepEqual(w.orders().map((o) => o.endAt === 5), [true, true, false]); assert.deepEqual(w.open(), []); const R = w.SHARED.get("hansol.mzReports"); assert.deepEqual([R[P(1)].nos, R[P(0)].nos], [[36, 40], []]); assert.equal(w.READS.filter((p) => p === P(1)).length <= 3, true); assert.equal(w.TOASTS.length, 0, "no notice for old ones");
}));

test("with nothing drawn (BOARD, a small window): labels, reports and approvals go on; a look that failed and a report written late are made good", on([1, 2], async (w) => {
  const keep = async (sec) => { for (let i = 0; i < sec / 2; i++) { w.tick(2000); w.part.mzKeep(w.cx); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); } };
  w.turn("working"); await keep(4); w.part.mossesFloor = () => assert.fail("drawn"); w.list[0].labels = { "mz.done.1": "1", "mz.plan.2": "Alpha2" }; await keep(2); assert.deepEqual(w.open(), [2]); assert.equal(w.orders()[1].plan, "Alpha2");
  w.write("1", 1); await keep(32); assert.ok(w.SHARED.get("hansol.mzReports")[P(1)], "written after its label, the flagship still at work"); const n = w.looks(); await keep(240); assert.ok(w.looks() - n <= 1, "no more looks once it is there");
  w.broken(true); w.write("2", 2); w.turn("done"); await keep(4); assert.deepEqual(w.open(), [2]); w.broken(false); await keep(32); assert.deepEqual(w.open(), []);
  w.turn("blocked", w.list[3]); await keep(2); assert.equal(w.TOASTS.filter((t) => t.title === "승인 요청").length, 1);
}));

test("its flagship closed: said on the order's line after 10 s; the work space stays in the MAIN window though no agent is left; its reports are still found", on([7], async (w) => {
  await w.run(4); w.list.splice(0, 1); await w.run(6); let s = await w.draw(); assert.ok(!s.text.includes("기함 종료됨")); await w.run(8); s = await w.draw(); assert.equal(s.text.filter((t) => t === "기함 종료됨").length, 2, "the badge and the line");
  w.list.splice(0, 2); await w.run(12); s = await w.draw(); assert.ok(s.text.includes("Alpha") && s.text.filter((t) => t === "기함 종료됨").length === 2 && s.get("mz-cv-done-0")); w.write("9", 7); await w.run(302); assert.deepEqual(w.open(), []);
}));

test("a direct order not sent (an approval waits, or the send failed): its text and those satellites stay, to press again", on([], async (w) => {
  const box = { v: "직접 일", value() { return this.v; }, set_value(t) { this.v = t; } }, go = async (...ids) => { w.part.mzOrder(w.system("Alpha"), new Set(ids), null, w.cx, box); await w.run(1); }, picks = () => [...(w.part.mzPicks?.get(KEY) ?? [])], A = (n) => "app:Alpha" + n;
  w.list[1].status = "blocked"; await go(A(2), A(3)); assert.deepEqual([w.SENDS.map((s) => s[0]), box.v, picks()], [["Alpha3"], "직접 일", [A(2)]]); assert.ok(w.log().some((t) => t.startsWith("지령 보내지 않음 · 승인 대기")));
  w.list[1].status = "idle"; await go(A(2)); assert.deepEqual([w.SENDS.length, box.v], [2, ""]);
  w.HC.on = (a) => (a[0] === "send" ? { code: 0, stdout: '{"started":false}' } : null); box.v = "또"; await go(A(3)); assert.deepEqual([box.v, picks()], ["또", [A(3)]]); assert.ok(w.log().some((t) => t.startsWith("지령 실패")));
}));

// the counterexamples of the independent review (2026-12-17)
test("a report read before it is whole, or finished later in the same file, still ends its orders", on([1, 2, 3], async (w) => {
  w.turn("working"); await w.run(4); w.files.push("통합-1.md", "통합-2.md"); w.FILES.set(P(2), "# [통합 보고] 제목\n\n## 지령별 결과\n"); w.write("3", [3, "진행 중"]); w.turn("done"); await w.run(4); assert.deepEqual(w.open(), [1, 2, 3]);
  w.write("1", 1); w.files.pop(); w.FILES.set(P(2), T(2)); w.FILES.set(P(3), T(3)); await w.run(320); assert.deepEqual(w.open(), []); assert.equal(w.TOASTS.filter((t) => /보고서 도착/.test(t.title)).length, 2, "one notice for each look that found some");
}));

test("two work spaces on one folder: a report ends and is filed under the orders it names, whichever looks first", on([8], async (w) => {
  const B = "app:Beta"; w.SHARED.set("hansol.mzFlag", { [KEY]: F, [B]: "app:Beta1" }); w.SHARED.set("hansol.mzOrders", { ...w.SHARED.get("hansol.mzOrders"), [B]: [{ at: Date.now(), n: 7, text: "일", flag: "b", to: "app:Beta1", dir: "C:/w", base: [], reps: [], sent: { st: "ok", id: "app:Beta1" } }] });
  w.turn("working"); w.turn("working", w.list[3]); await w.run(4); w.write("7", 7); w.turn("done"); await w.run(4); assert.ok(w.SHARED.get("hansol.mzOrders")[B][0].endAt); assert.deepEqual(w.open(), [8]); assert.deepEqual([w.SHARED.get("hansol.mzReports")[P(7)].sys, w.SHARED.get("hansol.mzReports")[P(7)].flag], [B, "b"]);
  w.SHARED.set("hansol.mzOrders", { ...w.SHARED.get("hansol.mzOrders"), [B]: [{ at: Date.now(), n: 23, text: "일", flag: "b", to: "app:Beta1", dir: "C:/other", base: [], reps: [], sent: { st: "ok", id: "app:Beta1" } }] }); const n = w.TOASTS.length;
  w.write("8", 23); w.list[3].cwd = "C:\\w\\"; await w.part.mzReportScan({ key: KEY, title: "Alpha" }, "C:/w", "f", null); await w.part.mzReportScan({ key: "app:Z", title: "Z" }, "C:\\w", "z", null); assert.equal(w.SHARED.get("hansol.mzOrders")[B][0].endAt, undefined, "another folder's order, only mentioned"); assert.equal(w.TOASTS.length, n + 1, "one folder spelt two ways: told once");
}));

test("more reports in a folder than are kept: none comes back as new", on([900], async (w) => {
  for (let i = 100; i < 205; i++) w.write(String(i), i); w.turn("working"); await w.run(4); const n = w.TOASTS.length; await w.run(900); assert.equal(w.TOASTS.length, n); assert.equal(Object.keys(w.SHARED.get("hansol.mzReports")).length, 100);
}));

test("set back to in progress by hand: the old report does not end it again, a new one does; a report older than an order never ends it", on([7], async (w) => {
  w.turn("working"); await w.run(4); w.write("1", 7); w.turn("done"); await w.run(4); assert.deepEqual(w.open(), []); const back = () => w.orders()[0].mark; w.SHARED.set("hansol.mzOrders", { [KEY]: w.orders().map((o) => ({ ...o, mark: "open" })) });
  await w.run(320); assert.equal(back(), "open"); w.write("2", 7); await w.run(302); assert.equal(back(), undefined); assert.ok(w.orders()[0].endAt);
  w.give([1]); w.FILES.set(P(5), T(1)); w.files.push("통합-5.md"); w.SHARED.set("hansol.mzOrders", { [KEY]: w.orders().map((o) => (o.n === 1 ? { ...o, base: [...w.files] } : o)) }); await w.run(302); assert.deepEqual(w.open(), [1]);
}));

test("every agent closed: the last flagship's end is said, a launch whose terminal is gone fails", on([7], async (w) => {
  await w.run(4); w.list.splice(0); await w.run(14); assert.equal(w.part.mzStand([], KEY, F), "gone");
}));

test("a direct order during a mission: its flagship's crew still counts; one that fails late leaves what was typed and picked since", on([7], async (w) => {
  const box = { v: "첫 일", value() { return this.v; }, set_value(t) { this.v = t; } }, st = () => w.part.mzStand(w.part.mzSystems(w.part.items()).systems, KEY, F); let end;
  w.part.mzMissions().set(KEY, { key: KEY, title: "Alpha", at: Date.now(), text: "", ids: [], held: [], flag: F, pend: null, flow: [], crew: ["app:Alpha2"], backAt: null, st: null }); w.turn("done"); w.turn("working", w.list[1]); await w.run(150); assert.equal(st(), "working");
  w.HC.on = (a) => (a[0] === "send" ? new Promise((r) => (end = () => r({ code: 1, stderr: "x" }))) : null); w.part.mzOrder(w.system("Alpha"), new Set(["app:Alpha3"]), null, w.cx, box); await w.run(4); assert.equal(st(), "working");
  box.v = "둘째 일"; w.part.mzPicks = new Map([[KEY, new Set(["app:Alpha2"])]]); end(); await w.run(1); assert.deepEqual([box.v, [...w.part.mzPicks.get(KEY)]], ["둘째 일", ["app:Alpha2"]]); assert.ok(w.log().some((t) => t === "보내지 못한 글 · 첫 일"));
  assert.equal(w.part.mzMissions().get(KEY).flag, F); w.list[1].status = "blocked"; w.HC.on = (a) => (a[0] === "send" ? { code: 1, stderr: "x" } : null); box.v = "셋째 일"; w.part.mzOrder(w.system("Alpha"), new Set(["app:Alpha2", "app:Alpha3"]), null, w.cx, box); await w.run(1); assert.deepEqual([box.v, [...w.part.mzPicks.get(KEY)]], ["셋째 일", ["app:Alpha2", "app:Alpha3"]], "one held, one failed: both stay");
}));

// 2026-12-17 (#106) B1 to B4: who has an order, what waits for the person and what is finished, without opening anything
const EV = { stop_propagation() {}, notify() {}, timer: { after: (_m, f) => f(EV) } };
test("B2: under the planet's name its most urgent order, who does it, how many more; not assigned yet; a press opens MAIN there", on([106], async (w) => {
  w.SHARED.set("hansol.mzScreen", null); w.turn("working"); await w.run(3); const line = async () => (await w.draw()).get("mz-ol-0")?.text[0]; assert.equal(await line(), "#106 진행 · 담당 미정");
  w.list[0].labels = { "mz.plan.106": "self,Alpha2" }; await w.run(3); assert.equal(await line(), "#106 진행 · 기함 직접, Alpha2"); assert.ok(!(await w.draw()).text.includes("3 Agents"));
  w.give([107], { sent: { st: "failed", n: 3, id: F } }); await w.run(3); assert.equal(await line(), "#107 전달 실패 · 외 1건"); w.turn("blocked"); assert.equal(await line(), "#106 결정 필요 · 기함 직접, Alpha2 · 외 1건");
  (await w.draw()).get("mz-ol-0").click({}, EV); assert.equal(w.SHARED.get("hansol.mzScreen"), "carrier"); assert.equal(w.SHARED.get("hansol.mzCarrier").sys, KEY);
  w.SHARED.set("hansol.mzSysFold", { [KEY]: true }); assert.equal(await line(), "#106 결정 필요 · 기함 직접, Alpha2 · 외 1건", "folded too"); w.SHARED.set("hansol.mzView", { key: KEY }); await w.run(2); assert.equal(await line(), "#106 결정 필요 · 기함 직접, Alpha2 · 외 1건", "inside the system too");
}));

test("B2: an order of a flagship put down is told by that one, not by the one on duty", on([3, 4], async (w) => {
  w.SHARED.set("hansol.mzOrders", { [KEY]: w.orders().map((o) => (o.n === 3 ? { ...o, to: "app:Alpha3" } : o)) }); w.turn("blocked"); w.turn("working", w.list[2]); await w.run(3); const s = await w.draw(); assert.deepEqual([s.get("mz-cv-d-0-o0").text, s.get("mz-cv-d-0-o1").text], [["#4 결정 필요"], ["#3 진행"]]);
}));

test("B2: one waiting its turn while the crew does another is no 멈춤: the line, the rows and the ship say the same; a failed one is never what a stopped flagship is asked about", on([106, 107], async (w) => {
  w.SHARED.set("hansol.mzOrders", { [KEY]: w.orders().map((o) => ({ ...o, plan: o.n === 106 ? "Alpha2" : "self" })) }); w.turn("done"); w.turn("working", w.list[1]); w.turn("idle", w.list[2]); await w.run(200); let s = await w.draw(); assert.deepEqual([s.get("mz-cv-d-0-o0").text[0], s.get("mz-cv-d-0-o1").text[0], s.get("mz-ol-0").text[0], w.ship()], ["#107 진행", "#106 진행", "#107 진행 · 기함 직접 · 외 1건", "working"]);
  w.turn("idle", w.list[1]); w.give([108], { sent: { st: "failed", n: 3, id: F } }); await w.run(130); s = await w.draw(); assert.deepEqual([s.get("mz-cv-d-0-o0").text[0], s.get("mz-cv-d-0-o1").text[0], s.get("mz-cv-d-0-o2").text[0]], ["#108 전달 실패", "#107 멈춤", "#106 멈춤"]); assert.ok(s.text.includes("#107 멈춤 · 일 107"));
}));

test("B1: what waits for the person, with what it asks, by the middle picture and on top of MAIN: the flagship, its crew, a stopped one; a press opens that terminal", on([104], async (w) => {
  w.turn("working"); const c = w.list[1], b = w.list[4]; Object.assign(c, { status: "blocked", blocked_msg: "answer: 며칠 보관할까요?", since: Date.now() - 9 }); Object.assign(b, { status: "blocked", since: Date.now() }); await w.run(1); let s = await w.draw();
  assert.ok(s.text.includes("결정 필요 2")); assert.equal(w.MAIN.look, "decision"); assert.equal(w.ship(), "working", "the ship says its own"); assert.ok(s.get("mz-cv-q-0") && s.get("mz-cv-q-1") && !s.get("mz-cv-q-2")); assert.ok(s.text.includes("며칠 보관할까요?") && s.text.includes("Alpha · 며칠 보관할까요?") && s.text.includes("Beta · 승인 대기"));
  const opened = []; w.part.mzOpen = (a) => opened.push(a.id); for (const id of ["mz-ask-0", "mz-cv-q-0", "mz-cv-ask-0", "mz-cv-ask-1"]) s.get(id).click({}, EV); assert.deepEqual(opened, [c.id, c.id, c.id, b.id]);
  c.status = b.status = "idle"; w.turn("idle"); await w.run(130); s = await w.draw(); assert.ok(s.text.includes("결정 필요 1") && s.text.includes("#104 멈춤 · 일 104") && s.text.includes("Alpha · #104 멈춤 · 일 104"));
  for (const a of w.list) a.status = "blocked"; s = await w.draw(); assert.ok(s.text.includes("결정 필요 5") && s.text.includes("외 2건") && !s.get("mz-cv-q-3")); for (const a of w.list) a.status = "working"; s = await w.draw(); assert.ok(!s.get("mz-cv-q-0") && !s.get("mz-ask-0")); assert.notEqual(w.MAIN.look, "decision");
}));

test("B3: an ended order is gone from the list; its number is on its report, under the planet and in 지난 지령 with its own result", on([88, 89], async (w) => {
  w.turn("working"); await w.run(3); w.files.push("통합-1.md"); w.FILES.set(P("1"), "# [통합 보고] 제목\n\n## 지령별 결과\n\n| 지령 | 담당 위성 | 결과 | 상태 |\n|---|---|---|---|\n| #88 | t1 | 버튼 고침 | 완료 |\n| #89 | t2 | 문서 고침 | 완료 |"); w.turn("done"); await w.run(4); let s = await w.draw();
  assert.ok(!s.get("mz-cv-o-o0") && s.text.some((t, i) => t === "진행 중" && s.text[i + 1] === "00") && s.text.includes("#88·#89 제목")); assert.deepEqual(s.get("mz-or-0").text, ["#88·#89 끝남 · 보고서 1"]); s.get("mz-or-0").click({}, EV); assert.equal(w.SHARED.get("hansol.mzCarrier").rep, P("1")); w.SHARED.set("hansol.mzReportRead", { [P("1")]: 1 });
  (await w.draw()).get("mz-cv-past").click({}, EV); await w.draw(); s = await w.draw(); assert.deepEqual([s.get("mz-cv-res-0").text, s.get("mz-cv-res-1").text], [["문서 고침 · 완료"], ["버튼 고침 · 완료"]]); assert.ok(s.text.includes("#89 일 89") && s.get("mz-cv-orep-0")); assert.ok(!s.get("mz-or-0") && s.text.includes("3 Agents"), "read: as before");
}));

test("B3: a report that has no row of the order (kept under it by its time) shows no other order's result; one without a table, its first words", on([90, 91], async (w) => {
  w.SHARED.set("hansol.mzOrders", { [KEY]: w.orders().map((o) => ({ ...o, endAt: 5, reps: [P(o.n)] })) }); w.FILES.set(P(90), T([88, "진행 중"])); w.FILES.set(P(91), "# 제목\n\n다 고침"); w.files.push("통합-90.md", "통합-91.md"); w.SHARED.set("hansol.mzReports", Object.fromEntries([90, 91].map((n) => [P(n), { sys: KEY, space: "Alpha", at: n, title: "제목", nos: [] }])));
  (await w.draw()).get("mz-cv-past").click({}, EV); await w.draw(); const s = await w.draw(); assert.deepEqual([s.get("mz-cv-res-0").text, s.get("mz-cv-res-1")], [["다 고침"], undefined]);
}));

test("B1: a flagship put down with its order open and stopped is asked about too; an old order whose flagship is gone says so in every view", on([7], async (w) => {
  w.SHARED.set("hansol.mzFlag", { [KEY]: "app:Alpha2" }); w.turn("idle"); await w.run(130); let s = await w.draw(); assert.ok(s.text.includes("결정 필요 1") && s.text.includes("#7 멈춤 · 일 7")); assert.equal(w.MAIN.look, "decision"); assert.equal(s.get("mz-cv-d-0-o0").text[0], "#7 멈춤");
  w.SHARED.set("hansol.mzOrders", { [KEY]: [{ at: Date.now() - 300000, n: 8, text: "옛 지령" }] }); w.SHARED.set("hansol.mzFlag", { [KEY]: "app:gone" }); await w.run(90); s = await w.draw(); assert.deepEqual([s.get("mz-ol-0").text[0], s.get("mz-cv-d-0-o0").text[0], s.tag("mz-cv-st-0")[0]], ["#8 기함 종료됨", "#8 기함 종료됨", "기함 종료됨"]);
}));

test("B2: too long for its place, the order's words are cut, the reports and approvals after it are not", on([106], async (w) => {
  w.list[1].status = "blocked"; w.write(1, 1); w.turn("done"); await w.run(4); const s = await w.draw(), ol = s.get("mz-ol-0").did, or = s.get("mz-or-0"); assert.ok(ol.truncate && ol.min_w && !ol.flex_none); assert.ok(or.did.flex_none && or.text[0] === "보고서 1" && s.text.includes("승인 대기 1"));
  const at = () => [w.SCENE.flagSpots[0].x, w.SCENE.flagSpots[0].y], was = at(); w.SHARED.set("hansol.mzOrders", {}); w.list[1].status = "idle"; await w.run(2); await w.draw(); assert.deepEqual(at(), was, "the ship stays where it is whatever the line says");
}));

test("B4: MAIN's rows say number and state of each open order, six at most", on([1, 2, 3, 4, 5, 6, 7, 8], async (w) => {
  w.turn("working"); await w.run(2); w.give([9], { sent: { st: "send", n: 0, t: Date.now(), id: F } }); const s = await w.draw(); assert.equal(s.get("mz-cv-d-0-o1").text[0], "#8 진행"); assert.match(s.get("mz-cv-d-0-o0").text[0], /^#9 보내는 중$/); assert.ok(!s.get("mz-cv-d-0-o6") && s.text.includes("외 3건"));
}));
