import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";
import { sentMark, orderDone } from "../mods/hansol/mz-report.js";

// 2026-12-16 (user): "전달실패 표시 가능 다시보내기는 자동". Two of an order are worse than none: sent again only when it is seen not to have arrived.
const KEY = "app:Alpha", ID = "app:Alpha1", GONE = { code: 1, stderr: "stopped" }, BLOCKED = { code: 2, stderr: '{"error":{"kind":"blocked","message":"Alpha1 is blocked"}}' };
/** The flagship Alpha1 on duty (it and Alpha2 have been flagships before: told their crew). see: what order_check.py answers (its usual one: not there), send: what hc send answers. */
async function fleet({ send = () => null, see = {} } = {}) {
  const w = await world(); for (const a of w.list) a.session_id = "S1"; w.setFlag(w.system("Alpha"), ID); w.SHARED.set("hansol.mzTold", { [ID]: [], "app:Alpha2": [] }); const part = w.part, st = { see, send, looks: [] };
  part.feed = { config: { python: "py", collector: "/x/py/hansol-collector.py" } }; part.items = () => w.list.map((a) => ({ ...a }));
  w.HC.on = (a) => (a[0] === "send" ? st.send(a) : null);
  w.HC.look = async (a) => { st.looks.push(a); if (st.see instanceof Error) throw st.see; return { code: 0, stdout: JSON.stringify({ found: false, cleared: false, sending: false, box: false, gone: false, state: "idle", known: true, sid: "S1", ...st.see }) }; };
  const later = async (sec) => { for (let i = 0; i < sec / 5; i++) { await w.run(5); w.deliverTick(part); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); } };
  return Object.assign(w, { st, later, order: (t) => part.mzOrderFleet(w.system("Alpha"), w.cx, null, t), rec: (n = 1) => w.SHARED.get("hansol.mzOrders")[KEY].find((o) => o.n === n), put: (f) => w.SHARED.set("hansol.mzOrders", { [KEY]: w.SHARED.get("hansol.mzOrders")[KEY].map((o) => ({ ...o, ...f(o) })) }), fails: () => w.TOASTS.filter((t) => t.title.startsWith("지령 전달 실패")) });
}
const launchOf = (w) => w.RUNS.filter(([c]) => c === "tab.new").at(-1)[1].name, show = (w, status) => { const name = launchOf(w), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status }; w.list.push(a); return a; };
/** No flagship on duty: the first order launches one, the rest wait for it. */
const launching = async (w, ...texts) => { w.setFlag(w.system("Alpha"), null); for (const t of texts) { w.order(t); await w.run(1); } }, heads = (w) => w.SENDS.map((s) => [...s[1].matchAll(/\[기함 지령 #(\d+)\]/g)].map((m) => Number(m[1])));
const on = async (o, f) => { const w = await fleet(o); try { await f(w); } finally { w.end(); } };

test("one that goes well is noted, never looked at; its body is dropped", () => on({}, async (w) => {
  w.order("일"); assert.equal(sentMark(w.rec()).text, "보내는 중"); await w.later(120); assert.equal(w.rec().sent.st, "ok"); assert.equal(w.rec().sent.body, null); assert.equal(sentMark(w.rec()), null); assert.deepEqual([w.SENDS.length, w.st.looks.length], [1, 0]);
}));

test("a failed send not there at two looks goes again, the same text, once", () => on({ send: () => GONE }, async (w) => {
  w.order("일"); await w.later(5); assert.equal(sentMark(w.rec()).text, "전달 실패 · 다시 보내는 중 (1/3)"); assert.equal(w.SENDS.length, 1, "not at once"); w.st.send = () => null;
  await w.later(120); assert.equal(w.SENDS.length, 2); assert.equal(w.SENDS[1][1], w.SENDS[0][1]); assert.equal(w.st.looks.length, 2); assert.equal(w.rec().sent.st, "ok"); assert.equal(w.fails().length, 0);
  const a = w.st.looks[0]; assert.deepEqual([a[0], a[1], a[2], a[3]], ["/x/py/order_check.py", "Alpha1", "1", String(w.rec().at)]);
}));

test("an answer of started:false and a thrown error are failures too", async () => {
  for (const send of [() => ({ code: 0, stdout: '{"started":false}' }), () => { throw new Error("hc took longer than 600 s and was stopped"); }]) await on({ send }, async (w) => { w.order("일 blocked"); await w.later(5); assert.equal(w.rec().sent.st, "retry"); assert.equal(w.rec().sent.hold, false); });
});

test("it did arrive, at the first look or late between the two: not sent again", async () => {
  await on({ send: () => GONE, see: { found: true } }, async (w) => { w.order("일"); await w.later(200); assert.equal(w.SENDS.length, 1); assert.equal(w.rec().sent.st, "ok"); });
  await on({ send: () => GONE }, async (w) => { w.order("일"); await w.later(25); assert.equal(w.st.looks.length, 1); w.st.see = { found: true }; await w.later(200); assert.equal(w.SENDS.length, 1); assert.equal(w.rec().sent.st, "ok"); });
});

test("can't tell (no transcript, the text still on the screen, no answer): never sent, 확인 필요; found later, it is fine", async () => {
  for (const see of [{ known: false }, { box: true }, new Error("no python")]) await on({ send: () => GONE, see }, async (w) => {
    w.order("일"); await w.later(60); assert.equal(sentMark(w.rec()).text, "전달 실패(확인 필요)"); assert.equal(w.fails().length, 0, "still looking"); await w.later(31 * 60);
    assert.equal(w.SENDS.length, 1); assert.equal(w.rec().sent.st, "failed"); assert.equal(sentMark(w.rec()).text, "전달 실패(확인 필요)"); assert.equal(w.fails().length, 1); });
  await on({ send: () => GONE, see: { box: true } }, async (w) => { w.order("일"); await w.later(60); w.st.see = { found: true }; await w.later(60); assert.equal(sentMark(w.rec()), null); assert.equal(w.SENDS.length, 1); });
});

test("refused for an approval: sent when that is over, not counted as a resend; one given while it waits too", async () => {
  await on({ send: () => BLOCKED, see: { state: "blocked" } }, async (w) => { w.order("일"); await w.later(120); assert.equal(w.SENDS.length, 1); assert.equal(sentMark(w.rec()).text, "승인 대기가 끝나면 보냄");
    w.st.see = {}; w.st.send = () => null; await w.later(20); assert.equal(w.SENDS.length, 2); assert.deepEqual([w.rec().sent.st, w.rec().sent.n], ["ok", 0]); });
  await on({ see: { state: "blocked" } }, async (w) => { w.list[0].status = "blocked"; w.order("일"); await w.later(60); assert.equal(w.SENDS.length, 0); assert.equal(sentMark(w.rec()).text, "승인 대기가 끝나면 보냄");
    w.list[0].status = "idle"; w.st.see = {}; await w.later(20); assert.equal(w.SENDS.length, 1); assert.ok(w.SENDS[0][1].startsWith("[기함 지령 #1] 일")); assert.equal(w.rec().sent.st, "ok"); });
});

test("three resends at most, further and further apart; then 전달 실패, one notice, nothing awaited", () => on({ send: () => GONE }, async (w) => {
  w.order("일"); const at = []; let n = 0; for (let i = 0; i < 200; i++) { await w.later(5); if (w.SENDS.length !== n) { n = w.SENDS.length; at.push(i * 5); } }
  assert.equal(w.SENDS.length, 4); assert.ok(at[2] - at[1] > at[1] - at[0] && at[3] - at[2] > at[2] - at[1], at.join()); assert.equal(sentMark(w.rec()).text, "전달 실패"); assert.equal(w.fails().length, 1); assert.ok(!w.part.mz.ordered.has(ID));
  await w.later(300); assert.equal(w.SENDS.length, 4); assert.equal(w.fails().length, 1);
}));

test("not after 30 minutes: an approval that long", () => on({ send: () => BLOCKED, see: { state: "blocked" } }, async (w) => { w.order("일"); await w.later(31 * 60); w.st.see = {}; await w.later(60); assert.equal(w.SENDS.length, 1); assert.equal(sentMark(w.rec()).text, "전달 실패"); assert.equal(w.fails().length, 1); }));

test("never again: ended or put away by the person, labelled done, another flagship, a /clear, another session, a closed terminal", async () => {
  const mark = (m) => (w) => w.put(() => ({ mark: m })), cases = [[mark("done"), 0], [mark("keep"), 0], [(w) => { w.list[0].labels = { "mz.done.1": "1" }; }, 0, "ok"], [(w) => w.setFlag(w.system("Alpha"), "app:Alpha2"), 1], [(w) => { w.st.see = { cleared: true }; }, 1], [(w) => { w.put((o) => ({ sent: { ...o.sent, sid: "a" } })); w.st.see = { sid: "b" }; }, 1], [(w) => { w.st.see = { gone: true, known: false }; }, 1]];
  for (const [change, notices, st = "failed"] of cases) await on({ send: () => GONE }, async (w) => { w.order("일"); await w.later(5); change(w); await w.later(300); assert.equal(w.SENDS.length, 1, String(change)); assert.equal(w.rec().sent.st, st, String(change)); assert.equal(w.fails().length, notices, String(change)); });
});

test("an order from before this has no state: never looked at, sent or changed", () => on({}, async (w) => {
  const old = { at: Date.now(), n: 7, text: "옛 지령", flag: "f", to: ID, dir: null, base: [], reps: [] }; w.SHARED.set("hansol.mzOrders", { [KEY]: [old] }); await w.later(100);
  const { endAt, ...now } = w.rec(7); assert.deepEqual(now, old); assert.deepEqual([w.SENDS.length, w.st.looks.length, w.TOASTS.length], [0, 0, 0]); assert.equal(sentMark(old), null);
}));

test("a reload while it was being sent: its hc send still waiting is left alone; gone and not there, it goes again; there, it is fine", async () => {
  const lost = (w) => w.SHARED.set("hansol.mzOrders", { [KEY]: [{ at: Date.now(), n: 5, text: "일", flag: "f", to: ID, dir: null, base: [], reps: [], sent: { st: "sending", n: 0, t: Date.now(), to: "Alpha1", id: ID, sid: "S1", body: "[기함 지령 #5] 일" } }] });
  await on({ see: { sending: true } }, async (w) => { lost(w); await w.later(300); assert.equal(w.SENDS.length, 0); assert.equal(sentMark(w.rec(5)).text, "보내는 중"); w.st.see = {}; await w.later(100); assert.deepEqual(w.SENDS, [["Alpha1", "[기함 지령 #5] 일"]]); assert.equal(w.rec(5).sent.st, "ok"); });
  await on({ see: { found: true } }, async (w) => { lost(w); await w.later(100); assert.equal(w.SENDS.length, 0); assert.equal(w.rec(5).sent.st, "ok"); });
});

test("a launch: its first order is fine once the flagship is there, the ones given meanwhile each on their own; none there: 전달 실패, no second launch", async () => {
  await on({ send: () => GONE }, async (w) => { w.setFlag(w.system("Alpha"), null); w.order("첫째"); await w.run(1); w.order("둘째"); const { name } = w.RUNS.find(([c]) => c === "tab.new")[1];
    w.list.push({ ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }); await w.later(10); assert.deepEqual([w.rec(1).sent.st, w.rec(2).sent.st], ["ok", "retry"]);
    w.st.send = () => null; await w.later(120); assert.deepEqual(w.SENDS.map((s) => s[1]), ["[기함 지령 #2] 둘째", "[기함 지령 #2] 둘째"]); assert.equal(w.rec(2).sent.st, "ok"); });
  await on({}, async (w) => { w.setFlag(w.system("Alpha"), null); w.order("첫째"); await w.later(300); assert.equal(sentMark(w.rec()).text, "전달 실패"); assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 1); assert.equal(w.fails().length, 1); });
});

test("the line in the MAIN window says it, and the counts leave it out", () => on({ send: () => GONE }, async (w) => {
  w.SHARED.set("hansol.mzCarrier", { sys: KEY }); w.SHARED.set("hansol.mzScreen", "carrier"); w.order("일"); await w.later(5); w.LOG.on = []; await w.run(0.5); const text = w.LOG.on.flatMap((e) => e.text); w.LOG.on = null;
  assert.ok(text.some((t, i) => t === "진행 중" && text[i + 1] === "00"));
  for (const t of ["전달 실패 · 다시 보내는 중 (1/3)", "전달 실패 1", "진행 0"]) assert.ok(text.includes(t), t + " in " + text.slice(0, 80).join("|"));
}));

// 2026-12-16 the independent review's nine counterexamples (기함 검수 반려), by their numbers.
test("review 1: orders given while the flagship starts go one by one, each with its own number, also the long ones", async () => {
  await on({}, async (w) => { await launching(w, "첫째 " + "가".repeat(9000), "둘째 배포"); show(w, "idle"); await w.later(30); assert.deepEqual(heads(w), [[1], [2]]); assert.deepEqual([w.rec(1).sent.st, w.rec(2).sent.st], ["ok", "ok"]); });
  await on({}, async (w) => { await launching(w, "첫째", "둘째 " + "나".repeat(5000), "셋째 " + "다".repeat(5000)); show(w, "working"); await w.later(30); assert.deepEqual(heads(w), [[2], [3]]); });
});

test("review 2: one ended or put away before the flagship joins is not sent, the others are", async () => {
  for (const mark of ["done", "keep"]) for (const wait of [0, 5]) await on({}, async (w) => { await launching(w, "첫째", "둘째 취소할 것", "셋째"); w.put((o) => (o.n === 2 ? { mark } : {})); await w.later(wait); show(w, "working"); await w.later(30); assert.deepEqual(heads(w), [[3]]); assert.equal(w.rec(2).sent.st, "failed"); });
});

test("review 3: a reload right after the join, and two floors at once, send nothing twice", async () => {
  await on({}, async (w) => { await launching(w, "첫째", "둘째"); const kept = structuredClone(w.SHARED.get("hansol.mzSorties")); show(w, "working"); await w.later(15); assert.deepEqual(heads(w), [[2]]); w.SHARED.set("hansol.mzSorties", kept); w.part.mz.sorties = undefined; await w.later(30); assert.deepEqual(heads(w), [[2]]); });
  await on({}, async (w) => { await launching(w, "첫째", "둘째"); w.SHARED.set("hansol.mzSorties", structuredClone(w.SHARED.get("hansol.mzSorties")));
    const two = Object.assign(Object.create(w.MossesPart.prototype), { ph() {}, floorTail: () => null, fitMargin: () => 0, feed: w.part.feed, items: w.part.items }), jobs = [], cx = { timer: { after: (_m, f) => jobs.push(f) }, notify() {}, spawn: (f) => f(cx) };
    const draw = async () => { two.mossesFloor(w.div(), w.list.map((a) => ({ ...a })), null, { width: 1500, height: 1000 }, false, cx); for (const f of jobs.splice(0)) f(cx); w.deliverTick(two); await new Promise((r) => setImmediate(r)); };
    await draw(); show(w, "working"); for (let i = 0; i < 6; i++) { await w.run(1); await draw(); } await w.later(30); assert.deepEqual(heads(w), [[2]]); });
});

test("review 4: an order waiting for the start, and one after a /clear, know their session; another one, or none known, is not sent to again", async () => {
  await on({ send: () => GONE }, async (w) => { await launching(w, "첫째", "둘째"); show(w, "working"); await w.later(15); assert.equal(w.rec(2).sent.sid, "S1"); w.st.see = { sid: "another" }; w.st.send = () => null; await w.later(200); assert.deepEqual(heads(w), [[2]]); assert.equal(w.rec(2).sent.st, "failed"); });
  await on({ send: () => GONE }, async (w) => { w.part.mzOrder(w.system("Alpha"), new Set(), w.system("Alpha").units.find((a) => a.id === ID), w.cx, null, "초기화 뒤", { fresh: true }); await w.later(10); assert.equal(w.rec().sent.sid, "S1", "the session after the /clear, not the list's older one"); assert.equal(w.st.looks.length, 1); });
  await on({ send: () => GONE, see: { sid: null, known: false } }, async (w) => { w.list[0].session_id = null; w.order("일"); await w.later(10); assert.equal(w.SENDS.length, 1, "its first send goes"); w.st.see = {}; w.st.send = () => null; await w.later(300); assert.equal(w.SENDS.length, 1); assert.equal(sentMark(w.rec()).text, "전달 실패(확인 필요)"); });
});

test("review 8: a send or a look that never ends does not hold its order for ever", async () => {
  await on({ send: () => new Promise(() => {}) }, async (w) => { w.order("일"); await w.later(45 * 60); assert.equal(w.rec().sent.st, "failed"); assert.equal(w.fails().length, 1); });
  await on({ send: () => GONE }, async (w) => { w.order("일"); await w.later(5); const look = w.HC.look; let n = 0; w.HC.look = (a) => (n++ ? look(a) : new Promise(() => {})); w.st.send = () => null; await w.later(6 * 60); assert.equal(w.SENDS.length, 2); assert.equal(w.rec().sent.st, "ok"); });
  let end; await on({ send: () => new Promise((r) => { end = r; }) }, async (w) => { w.order("일"); await w.later(5); const late = end; w.put((o) => ({ sent: { ...o.sent, st: "failed" } })); late({ code: 0 }); await w.later(5); assert.equal(w.rec().sent.st, "failed", "an answer too late changes nothing"); });
});

test("review 9: a long first order not sent yet when the flagship is put down was not delivered", () => on({}, async (w) => {
  await launching(w, "첫째 " + "가".repeat(9000)); show(w, "working"); await w.later(5); w.setFlag(w.system("Alpha"), null); await w.later(200); assert.equal(w.SENDS.length, 0); assert.equal(sentMark(w.rec()).text, "전달 실패");
}));

test("review 10: a first send that had to wait looks at the session first; one given just now does not", async () => {
  let end; await on({ send: () => new Promise((r) => { end = r; }) }, async (w) => { w.order("첫째"); w.order("둘째"); await w.later(20); w.st.see = { sid: "S2", cleared: true }; w.st.send = () => null; end({ code: 0 }); await w.later(20);
    assert.deepEqual(heads(w), [[1]], "cleared while the second waited its turn"); assert.equal(w.rec(2).sent.st, "failed"); assert.equal(sentMark(w.rec(2)).text, "전달 실패"); });
  const closed = (sid) => ({ [KEY]: [{ at: Date.now() - 20 * 60000, n: 5, text: "일", flag: "f", to: ID, dir: null, base: [], reps: [], sent: { n: 0, t: Date.now() - 20 * 60000, st: "wait", hold: false, to: "Alpha1", id: ID, sid, body: "[기함 지령 #5] 일" } }] });
  for (const [sid, sends] of [["OLD", 0], ["S1", 1]]) await on({}, async (w) => { w.SHARED.set("hansol.mzOrders", closed(sid)); await w.later(10); assert.deepEqual([w.SENDS.length, w.st.looks.length], [sends, 1], "the app was closed meanwhile"); });
  await on({}, async (w) => { w.order("첫째"); w.order("둘째"); await w.later(10); assert.deepEqual([w.SENDS.length, w.st.looks.length], [2, 0]); });
});

test("review 11: the /clear before an order sent after it is its own, also written late; another session later is not", async () => {
  const fresh = (w) => w.part.mzOrder(w.system("Alpha"), new Set(), w.system("Alpha").units.find((a) => a.id === ID), w.cx, null, "초기화 뒤", { fresh: true });
  await on({ see: { cleared: true, sid: "S2" } }, async (w) => { fresh(w); await w.later(10); assert.equal(w.SENDS.length, 1); assert.equal(w.rec().sent.st, "ok"); });
  await on({ send: () => GONE, see: { cleared: true, sid: "S2" } }, async (w) => { fresh(w); await w.later(5); w.st.send = () => null; await w.later(100); assert.equal(w.SENDS.length, 2, "lost: once more"); assert.equal(w.rec().sent.st, "ok"); });
  await on({ send: () => GONE, see: { cleared: true, sid: "S2" } }, async (w) => { fresh(w); await w.later(5); w.st.see = { cleared: true, sid: "S3" }; w.st.send = () => null; await w.later(100); assert.equal(w.SENDS.length, 1); assert.equal(w.rec().sent.st, "failed"); });
});

// 2026-12-16 (기함 지령 #54, user): "기함 초기화시 초기화 전달후 오케스트레이션 다시 전달해야함".
const ROLE = "/app/mods/hansol/flagship-role.md", withRole = (w) => { w.FILES.set(ROLE, "# 기함 역할\n나눠 맡김\n"); }, session = (w, id, sid) => { w.list.find((a) => a.id === id).session_id = sid; }, texts = (w) => w.SENDS.map((s) => s[1]);
const ANEW = (n, t) => new RegExp(`^\\[기함 지령 #${n}\\] ${t} ⏎ 행성계: Alpha ⏎ 증원.* ⏎ 승무원 \\(.*Alpha2 · Alpha 2.*Alpha3 · Alpha 3.* ⏎ # 기함 역할 ⏎ 나눠 맡김$`);

/** A terminal as it was measured (2026-12-16, #58): what is sent is taken by the session it is in by then (at); the list (its session_id) says so only later. */
function claudeIn(w) {
  withRole(w); const t = { at: "S1", taken: { S1: [] }, clearAt: null, held: [], lose: false };
  const take = (text) => (t.taken[t.at] ??= []).push(text);
  w.st.send = (a) => { if (t.lose) return GONE; if (t.hold) t.held.push(a[2]); else take(a[2]); return null; };
  Object.defineProperty(w.st, "see", { set() {}, get() { const a = w.st.looks.at(-1), head = `[기함 지령 #${a[2]}]`, old = a.includes("--was") ? a[a.indexOf("--was") + 1] : null, has = (s, x) => (t.taken[s] ?? []).some((y) => y.includes(x));
    return { sid: t.at, found: has(t.at, head), was: !!old && has(old, head), role: has(t.at, "# 기함 역할"), clear_at: t.clearAt, cleared: t.clearAt != null && t.clearAt >= Number(a[3]) }; } });
  return Object.assign(t, { clear(sid) { t.at = sid; t.clearAt = Date.now() - 1; }, restart(sid) { t.at = sid; t.clearAt = null; }, list: (sid) => session(w, ID, sid ?? t.at), release() { t.hold = false; for (const x of t.held.splice(0)) take(x); },
    roles: (s) => (t.taken[s] ?? []).filter((x) => x.includes("# 기함 역할")).length, orders: (s) => (t.taken[s] ?? []).flatMap((x) => [...x.matchAll(/^\[기함 지령 #(\d+)\]/g)].map((m) => Number(m[1]))) });
}
const AGAIN = (n) => new RegExp(`^\\[기함 역할 #${n}\\] .* ⏎ 행성계: Alpha ⏎ 증원.* ⏎ 승무원 \\(.*Alpha2 · Alpha 2.*Alpha3 · Alpha 3.* ⏎ # 기함 역할 ⏎ 나눠 맡김$`);

test("#58: an order right after the person's /clear (its session is still the old one, it arrives in the new): its text at once and alone, then the crew and the role, once", () => on({}, async (w) => {
  const t = claudeIn(w); w.order("하나"); await w.later(10); t.clear("S2"); w.order("둘"); await w.later(5); assert.deepEqual(texts(w), ["[기함 지령 #1] 하나 ⏎ 승무원 추가: Alpha2 · Alpha 2 / Alpha3 · Alpha 3", "[기함 지령 #2] 둘"]); assert.equal(w.st.looks.length, 0, "no look before it");
  t.list(); await w.later(30); assert.equal(w.SENDS.length, 3); assert.match(texts(w)[2], AGAIN(2)); assert.equal(w.rec(2).sent.sid, "S2"); w.order("셋"); await w.later(120); assert.equal(texts(w)[3], "[기함 지령 #3] 셋"); assert.equal(w.SENDS.length, 4); assert.deepEqual([t.roles("S2"), t.orders("S2")], [1, [2, 3]]); assert.equal(w.fails().length, 0);
}));

test("#58: it waits in the queue while the /clear runs (in neither session yet): the role only once it is in", () => on({}, async (w) => {
  const t = claudeIn(w); w.order("하나"); await w.later(10); t.clear("S2"); t.hold = true; w.order("둘"); t.list(); await w.later(25); assert.equal(w.SENDS.length, 2); t.release(); await w.later(40); assert.equal(w.SENDS.length, 3); assert.match(texts(w)[2], AGAIN(2));
}));

test("#58: two orders right after a /clear, also with the second waiting its turn: each once, the role once", async () => {
  for (const gap of [0, 5]) await on({}, async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(10); t.clear("S2"); w.order("둘"); if (gap) { t.list(); await w.later(gap); } w.order("셋"); await w.later(5); t.list(); await w.later(90); assert.deepEqual([t.roles("S2"), t.orders("S2")], [1, [2, 3]], `gap ${gap}`); assert.equal(w.SENDS.length, 4); });
  let end; await on({}, async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(10); t.clear("S2"); const usual = w.st.send; w.st.send = (a) => new Promise((r) => { end = () => { usual(a); r({ code: 0 }); }; }); await w.run(1); w.order("둘"); w.order("셋"); await w.later(15); w.st.send = usual; end(); t.list(); await w.later(90);
    assert.deepEqual([t.roles("S2"), t.orders("S2")], [1, [2, 3]], "the second looked: the /clear was before it was given"); assert.equal(w.fails().length, 0); });
});

test("#58: a while after the /clear, or after claude was started again: the order carries the crew and the role itself, no second text", async () => {
  for (const how of ["clear", "restart"]) await on({}, async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(10); t[how]("S2"); t.list(); await w.later(30); assert.equal(w.SENDS.length, 1, "nothing sent by the /clear alone"); assert.equal(w.st.looks.length, 1, "looked at once");
    w.order("둘"); await w.later(5); assert.match(texts(w)[1], ANEW(2, "둘")); w.order("셋"); await w.later(90); assert.equal(texts(w)[2], "[기함 지령 #3] 셋"); assert.deepEqual([w.SENDS.length, t.roles("S2"), t.orders("S2")], [3, 1, [2, 3]], how); });
  await on({}, async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(10); t.restart("S2"); w.order("둘"); t.list(); await w.later(40); assert.deepEqual([t.roles("S2"), t.orders("S2")], [1, [2]], "at once after the start"); });
  await on({}, async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(31 * 60); t.clear("S2"); t.list(); await w.later(30); assert.equal(w.st.looks.length, 0, "an old order: not looked for"); w.order("둘"); await w.later(60); assert.match(texts(w)[1], ANEW(2, "둘")); assert.equal(w.SENDS.length, 2); });
});

test("#58: 초기화 후 보내기, then another order at once, also when its session was still read as the old one: the role once", async () => {
  for (const late of [false, true]) await on({}, async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(10); if (!late) t.clear("S2"); w.part.mzOrder(w.system("Alpha"), new Set(["app:Alpha2", "app:Alpha3"]), w.system("Alpha").units.find((a) => a.id === ID), w.cx, null, "둘", { fresh: true, role: "# 기함 역할\n나눠 맡김\n" });
    if (late) { const usual = w.st.send; w.st.send = (a) => { t.clear("S2"); w.st.send = usual; return usual(a); }; } await w.later(5); t.list(); w.order("셋"); await w.later(90); assert.deepEqual([w.SENDS.length, t.roles("S2"), t.orders("S2")], [3, 1, [2, 3]], String(late)); });
});

/** #58 on a clock of 1 s: a /clear, its first order at once, the second gap s later. A look answers with what the transcript had when it began, look s before; a send takes 2 s; the new session takes what it is
 *  sent from ready s after the /clear and is in the list after 5 s; the timer comes every 5 s, at phase. again: "window" (two copies of the module tick) or the second when the mod is loaded anew (what it waited for is lost). */
let hour = 0; // (each run an hour later: what the module keeps of the one before is over)
async function twoOrders(w, { gap, look, phase = 0, again = null, ready: opens = 10 }) {
  const real = Date.now; let now = real() + ++hour * 3600000; Date.now = () => now;
  try {
    for (const k of ["hansol.mzOrders", "hansol.mzTold"]) w.SHARED.set(k, {}); w.SENDS.length = 0; withRole(w); session(w, ID, "S1");
    let due = [], at = "S1", ready = now; const after = (sec, v, f) => new Promise((r) => due.push({ at: now + sec * 1000, f, r: () => r(v) })), flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
    const taken = { S1: [], S2: [] }, has = (s, x) => (taken[s] ?? []).some((t) => t.at <= now && t.text.includes(x));
    w.st.send = (a) => { taken[at].push({ at: Math.max(now + 1000, ready), text: a[2] }); return after(2, { code: 0 }); };
    w.HC.look = (a) => { const head = `[기함 지령 #${a[2]}]`, old = a.includes("--was") ? a[a.indexOf("--was") + 1] : null; return after(look, { code: 0, stdout: JSON.stringify({ sid: at, found: has(at, head), was: !!old && has(old, head), role: has(at, "# 기함 역할"), clear_at: at === "S2" ? t0 : null, cleared: at === "S2" && t0 >= Number(a[3]), sending: false, box: false, gone: false, state: "idle", known: true }) }); };
    let tick = [w.deliverTick], t0 = 0; const step = async (n, see = () => {}) => { for (let i = 0; i < n; i++) { now += 1000; const go = due.filter((d) => d.at <= now); due = due.filter((d) => d.at > now); for (const d of go) d.r(); await flush(); see(); if (Math.round(now / 1000) % 5 === phase) for (const f of tick) f(w.part); await flush(); } };
    w.order("하나"); await step(12); t0 = now - 100; at = "S2"; ready = now + opens * 1000; if (again === "window") tick = [w.deliverTick, w.deliverAgain];
    w.order("둘"); let s = 0, given = false; const see = () => { if (++s === 5) session(w, ID, "S2"); if (s === again) { due = []; tick = [w.deliverAgain]; } }; if (gap === 0) { w.order("셋"); given = true; }
    for (let i = 0; i < 150; i++) { await step(1, see); if (!given && s === gap) { w.order("셋"); given = true; } }
    const all = taken.S2.map((t) => t.text); return { roles: all.filter((t) => t.includes("# 기함 역할")).length, orders: all.flatMap((t) => [...t.matchAll(/^\[기함 지령 #(\d+)\]/g)].map((m) => Number(m[1]))).join() };
  } finally { Date.now = real; }
}

test("#58: a second order 0 to 15 s after the first, at any moment of the looks: the role once, each order once", async () => {
  await on({}, async (w) => { const bad = []; for (let gap = 0; gap <= 15; gap++) for (const look of [2, 5, 8]) for (const ready of [4, 10]) for (let phase = 0; phase < 5; phase++) { const r = await twoOrders(w, { gap, look, phase, ready }); if (r.roles !== 1 || r.orders !== "2,3") bad.push(JSON.stringify({ gap, look, ready, phase, ...r })); } assert.deepEqual(bad, []); });
});

test("#58: the same with two windows, and with the mod loaded again at any moment", async () => {
  await on({}, async (w) => { const bad = []; for (const gap of [0, 2, 5, 8, 12]) for (const again of ["window", ...Array.from({ length: 20 }, (_, i) => 2 * i + 1)]) for (const look of [5, 8]) for (const phase of [0, 3]) { const r = await twoOrders(w, { gap, look, phase, again, ready: 4 }); if (r.roles !== 1 || r.orders !== "2,3") bad.push(JSON.stringify({ gap, again, look, phase, ...r })); } assert.deepEqual(bad, []); });
});

test("#58: no /clear, or a /compact (the same session): the order alone, nothing looked at", () => on({}, async (w) => {
  const t = claudeIn(w); for (const x of ["하나", "둘", "셋"]) { w.order(x); await w.later(60); } assert.deepEqual([w.SENDS.length, w.st.looks.length, t.roles("S1")], [3, 0, 0]);
}));

test("#58: the role's own send fails, or its answer is lost to a reload: again only when the session does not have it", async () => {
  const start = async (w) => { const t = claudeIn(w); w.order("하나"); await w.later(10); t.clear("S2"); w.order("둘"); await w.later(5); t.list(); return t; };
  await on({}, async (w) => { const t = await start(w); t.lose = true; await w.later(15); assert.equal(w.SENDS.length, 3); t.lose = false; await w.later(60); assert.deepEqual([w.SENDS.length, t.roles("S2")], [4, 1]); w.order("셋"); await w.later(60); assert.equal(w.SENDS.length, 5); assert.equal(t.roles("S2"), 1); });
  await on({}, async (w) => { const t = await start(w), usual = w.st.send; w.st.send = (a) => { usual(a); return GONE; }; await w.later(15); w.st.send = usual; w.order("셋"); await w.later(120); assert.deepEqual([w.SENDS.length, t.roles("S2"), t.orders("S2")], [4, 1, [2, 3]], "it did arrive"); });
  await on({}, async (w) => { const t = await start(w); t.lose = true; await w.later(25 * 60); assert.ok(w.SENDS.length <= 8, String(w.SENDS.length)); assert.notEqual(w.rec(2).sent.role, "sending"); assert.ok(w.log().some((x) => x.startsWith("역할 전달 확인 못함"))); t.lose = false; w.order("셋"); await w.later(60); assert.equal(t.roles("S2"), 1, "given up: the next order carries it"); });
});

test("#54: the person's own /clear (another session than the last order's): the next order has the crew and the role again, the one after it neither", () => on({}, async (w) => {
  withRole(w); w.order("하나"); await w.later(10); w.order("둘"); await w.later(10); assert.equal(texts(w)[1], "[기함 지령 #2] 둘", "an ordinary later order: the text alone");
  session(w, ID, "S2"); w.st.see = { sid: "S2", was: true }; await w.later(10); w.order("셋"); await w.later(10); assert.match(texts(w)[2], ANEW(3, "셋")); w.order("넷"); await w.later(10); assert.equal(texts(w)[3], "[기함 지령 #4] 넷"); assert.equal(w.SENDS.length, 4);
}));

test("#54: no session known now, none known before, or another flagship's: the order alone", async () => {
  for (const change of [(w) => session(w, ID, null), (w) => { w.put((o) => ({ sent: { ...o.sent, sid: null } })); session(w, ID, "S2"); }, (w) => { session(w, "app:Alpha2", "S2"); w.setFlag(w.system("Alpha"), "app:Alpha2"); }]) await on({}, async (w) => {
    withRole(w); w.order("하나"); await w.later(10); change(w); w.st.see = { sid: w.list[0].session_id }; w.order("둘"); await w.later(10); assert.equal(w.SENDS.length, 2); assert.ok(texts(w)[1].startsWith("[기함 지령 #2] 둘")); assert.ok(!/기함 역할|행성계/.test(texts(w)[1]), String(change)); });
});

test("#54: a flagship whose only order came with its launch is known by the session it joined with", () => on({}, async (w) => {
  withRole(w); await launching(w, "첫째"); const a = show(w, "working"); a.session_id = "L1"; await w.later(10); assert.equal(w.rec(1).sent.sid, "L1"); a.session_id = "L2"; w.st.see = { sid: "L2", was: true }; await w.later(10); w.order("둘째"); await w.later(10); assert.ok(texts(w)[0].endsWith(" ⏎ # 기함 역할 ⏎ 나눠 맡김"));
}));

test("#54: its session is not in the list yet when it joins (2026-12-16 real run): kept as soon as it is, not from an old order", async () => {
  await on({}, async (w) => { withRole(w); await launching(w, "첫째"); const a = show(w, "working"); await w.later(10); assert.equal(w.rec(1).sent.st, "ok"); a.session_id = "L1"; await w.later(10); assert.equal(w.rec(1).sent.sid, "L1"); a.session_id = "L2"; w.st.see = { sid: "L2", was: true }; await w.later(10); w.order("둘째"); await w.later(10); assert.match(texts(w)[0], / ⏎ # 기함 역할 ⏎ 나눠 맡김$/); });
  await on({}, async (w) => { withRole(w); w.order("하나"); await w.later(10); w.put((o) => ({ at: o.at - 3600000, sent: { ...o.sent, sid: null } })); await w.later(20); assert.equal(w.rec(1).sent.sid, null); });
});

test("#54: sent again, or only after an approval, it is the same text with the role", async () => {
  await on({}, async (w) => { withRole(w); w.order("하나"); await w.later(10); session(w, ID, "S2"); w.st.see = { sid: "S2", was: true }; await w.later(10); w.st.see = { sid: "S2" }; w.st.send = () => GONE; w.order("둘"); await w.later(5); w.st.send = () => null; await w.later(100); assert.equal(w.SENDS.length, 3); assert.match(texts(w)[1], ANEW(2, "둘")); assert.equal(texts(w)[2], texts(w)[1]); });
  await on({}, async (w) => { withRole(w); w.order("하나"); await w.later(10); session(w, ID, "S2"); w.st.see = { sid: "S2", was: true }; await w.later(10); w.st.see = { sid: "S2", state: "blocked" }; w.list[0].status = "blocked"; w.order("둘"); await w.later(20); assert.equal(w.SENDS.length, 1); w.list[0].status = "idle"; w.st.see = { sid: "S2" }; await w.later(30); assert.equal(w.SENDS.length, 2); assert.match(texts(w)[1], ANEW(2, "둘")); });
});

test("#54: the role file not read: the order goes all the same, the log says so", () => on({}, async (w) => {
  w.order("하나"); await w.later(10); session(w, ID, "S2"); w.st.see = { sid: "S2", was: true }; await w.later(10); w.order("둘"); await w.later(10); assert.match(texts(w)[1], /^\[기함 지령 #2\] 둘 ⏎ 행성계: Alpha/); assert.ok(!texts(w)[1].includes("기함 역할")); assert.ok(w.log().some((t) => t.startsWith("역할 파일을 읽지 못함")));
}));

// 2026-12-16 (user: "오케스트레이션 지시가 자동으로 전달되지않음"): a satellite made the flagship by hand was never given the role.
const picked = async (f, o = {}) => on(o, async (w) => { withRole(w); w.SHARED.set("hansol.mzTold", {}); w.setFlag(w.system("Alpha"), null); w.setFlag(w.system("Alpha"), ID); await f(w); }), roles = (w) => w.SENDS.filter((s) => s[1].includes("# 기함 역할")).length;

test("a satellite made the flagship by hand: its first order has the crew and the role, the next ones neither", () => picked(async (w) => {
  w.order("하나"); await w.later(10); assert.match(texts(w)[0], ANEW(1, "하나")); assert.equal(w.rec().sent.role, true); w.order("둘"); await w.later(120); assert.equal(texts(w)[1], "[기함 지령 #2] 둘"); assert.deepEqual([w.SENDS.length, w.st.looks.length], [2, 0]);
}));

test("made the flagship by hand: the role once also for two orders at once, and when it has crew of its own already", async () => {
  await picked(async (w) => { w.order("하나"); w.order("둘"); await w.later(30); assert.deepEqual(heads(w), [[1], [2]]); assert.match(texts(w)[0], ANEW(1, "하나")); assert.equal(roles(w), 1); });
  await picked(async (w) => { w.list[1].parent_id = ID; await w.run(5); w.order("하나"); await w.later(10); assert.match(texts(w)[0], ANEW(1, "하나")); assert.equal(roles(w), 1); });
});

test("made the flagship by hand: not delivered, the next order has the role; not known whether, it has not", async () => {
  await picked(async (w) => { w.order("하나"); await w.later(40 * 60); assert.equal(w.rec(1).sent.st, "failed"); w.st.send = () => null; const n = w.SENDS.length; w.order("둘"); await w.later(10); assert.equal(w.SENDS.length, n + 1); assert.match(texts(w).at(-1), ANEW(2, "둘")); }, { send: () => GONE });
  await picked(async (w) => { w.order("하나"); await w.later(40 * 60); assert.equal(w.rec(1).sent.unsure, true); w.st.send = () => null; w.order("둘"); await w.later(10); assert.equal(texts(w).at(-1), "[기함 지령 #2] 둘"); }, { send: () => GONE, see: { known: false } });
});

test("a flagship already on duty that was told its crew (from before this): the order alone; put down and made the flagship again, too", () => on({}, async (w) => {
  withRole(w); w.order("하나"); await w.later(10); w.setFlag(w.system("Alpha"), null); w.setFlag(w.system("Alpha"), ID); w.order("둘"); await w.later(10); assert.equal(roles(w), 0); assert.equal(texts(w)[1], "[기함 지령 #2] 둘");
}));

test("the MAIN window says who does an order: the flagship itself, its crew by address, or not settled yet", () => on({}, async (w) => {
  const drawn = async () => { w.LOG.on = []; await w.run(0.5); const t = w.LOG.on.flatMap((e) => e.text); w.LOG.on = null; return t.filter((x) => String(x).startsWith("담당")); };
  w.SHARED.set("hansol.mzCarrier", { sys: KEY }); w.SHARED.set("hansol.mzScreen", "carrier"); w.order("일"); await w.later(5); assert.deepEqual([...new Set(await drawn())], ["담당 · 미정"]);
  for (const [v, t] of [["self", "담당 · 기함 직접"], ["Alpha2,Alpha3", "담당 · Alpha2, Alpha3"], ["self,tGone", "담당 · 기함 직접, tGone"]]) { w.list[0].labels = { "mz.plan.1": v }; await w.run(2); assert.deepEqual([...new Set(await drawn())], [t]); assert.equal(w.rec().plan, v); }
  w.list[0].labels = {}; await w.run(2); assert.equal(w.rec().plan, "self,tGone", "kept when the label is gone");
}));
