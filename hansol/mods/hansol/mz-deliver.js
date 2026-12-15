// hansol MOSSES (2026-12-16): the orders to a flagship, sent, and did each reach it; if not, once more. Each keeps that in its record (shared "hansol.mzOrders", o.sent; an older one has none and is never touched):
//  st    launch (an argument of its flagship's start) | queued (that start is going on) | wait (never sent yet: in its turn, and once no approval is waited for) | sending
//        | retry (a send failed: looked at, then sent again) | unsure (can't tell: looked at, never sent) | failed (given up) | ok
//  n     resends so far; hold: an approval is waited for; miss: when it was first seen not to have arrived; t, next: its last send, its next look
//  to, id, sid: the flagship's address, id, Claude session at its first send; fresh: given after a /clear of its own; body: what is sent (dropped once it arrived); why, unsure: of a failure
// Here alone they are sent, one at a time and by their numbers: a send is taken by writing "sending" first, so two floors, or one loaded again, never send the same one.
// A failed send may have arrived (2026-12-16 measured), and two of an order are worse than none: only one seen not to be in its own session (py/order_check.py) twice, MISS_MS apart, goes again.
// Never in a draw. Test: tests/mz_deliver.test.mjs. Design: docs/mosses-theme.md "전달 확인".
import { agents, exec, notify, setShared, shared } from "herdr";
import { oneLine, sendFailed } from "./mz-command.js";
import { RESENDS } from "./mz-report.js";

const ORDERS = "hansol.mzOrders", WAIT = [20000, 60000, 120000], LOOK_MS = 30000, MISS_MS = 15000, HOLD_MS = 10000, GIVE_UP_MS = 30 * 60000, LAUNCH_MS = 120000, NEW_MS = 5000;
const SEND_MAX = 11 * 60000, LOOK_MAX = 2 * 60000; // (the App ends a send at 10 min, a look at 90 s: one that says nothing by then never will)
const BUSY = new Map(); // order number -> { until }: what this copy sends or looks at now; a "sending" that is not here lost its answer to a reload
const busy = (n, ms) => { const b = { until: Date.now() + ms }; BUSY.set(n, b); return () => { if (BUSY.get(n) === b) BUSY.delete(n); }; };

const listOf = (key) => shared(ORDERS)?.[key] ?? [], orderOf = (key, n) => listOf(key).find((o) => o.n === n), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ended = (o) => o.endAt != null || o.mark === "done" || o.mark === "keep";
const patch = (key, nos, f) => { const all = shared(ORDERS) ?? {}; setShared(ORDERS, { ...all, [key]: (all[key] ?? []).map((o) => (o.sent && nos.includes(o.n) ? { ...o, sent: { ...o.sent, ...f } } : o)) }); };
const OK = { st: "ok", body: null, why: null, hold: false };
const reason = (why) => { let t = String(why); try { t = JSON.parse(t).error.message ?? t; } catch {} return /^\d+$/.test(t) ? `전송이 끊김(종료 코드 ${t})` : t.slice(0, 80); };

function fail(v, key, nos, why, unsure) {
  patch(key, nos, { st: "failed", why, unsure: !!unsure, body: null, hold: false });
  const o = orderOf(key, nos[0]), all = nos.map((n) => "#" + n).join(" "); v.mzLost(key, o.sent.id, `지령 ${all} 전달 실패 · ${why}`);
  try { notify({ title: `지령 전달 실패${unsure ? "(확인 필요)" : ""}`, body: `${all} ${String(o.text).split("\n")[0].slice(0, 80)} · ${why}`, level: "error" }); } catch {}
}

/** One hc send of the order o as it was read, unless another copy took it since; then what became of it. v: the view (mz, mzSendText, mzLog, mzLost). */
async function sendOne(v, key, o, more) {
  if (!same(orderOf(key, o.n)?.sent, o.sent)) return;
  const t = Date.now(), s = o.sent, first = s.st === "wait", free = busy(o.n, SEND_MAX); patch(key, [o.n], { ...more, st: "sending", hold: false, miss: null, next: null, t, n: first ? 0 : s.n + 1 });
  v.mz.sending = (v.mz.sending ?? 0) + 1;
  let why, held = false; try { const r = await v.mzSendText(s.to, s.body, o.dir); why = sendFailed(r); held = !!r?.code && /"kind": ?"blocked"/.test(why); } catch (e) { why = String(e?.message ?? e); }
  free(); v.mz.sending = Math.max(0, v.mz.sending - 1);
  const cur = orderOf(key, o.n)?.sent; if (cur?.st !== "sending" || cur.t !== t) return; // (its answer came too late: it was looked at meanwhile)
  const now = Date.now(); if (why) v.mzLog(`기함 지령 전송 실패 · ${reason(why)}`, "#f0788a");
  patch(key, [o.n], !why ? OK : held ? { st: s.st, n: s.n, hold: true, next: now + HOLD_MS, why: "승인 대기" } // (refused: nothing was typed, it counts for nothing)
    : { st: "retry", next: now + WAIT[Math.min(cur.n, WAIT.length - 1)], why: reason(why) });
  return deliverTick(v); // (the next one's turn)
}

/** The flagship a launched at `since` is here: its first order came as an argument; the ones waiting for it (a first one too long for that, those given since) are sent in their turn. */
export function joined(key, a, since) {
  const mine = (st) => listOf(key).filter((o) => o.sent?.st === st && o.at >= since && !ended(o)).map((o) => o.n);
  patch(key, mine("launch"), { ...OK, id: a.id, sid: a.session_id ?? null }); patch(key, mine("queued"), { st: "wait", to: a.address, id: a.id });
}
/** Is the flagship a in another session than that of the last order that reached it (a /clear by the person, claude started again)? Not known: no. A /compact keeps the session. */
export const otherSession = (key, a) => { const last = listOf(key).filter((o) => o.sent?.st === "ok" && o.sent.id === a.id && o.sent.sid).at(-1); return !!last && !!a.session_id && a.session_id !== last.sent.sid; };
/** The flagship launched at `since` never showed: its orders are lost. */
export function launchLost(v, key, since) {
  const nos = listOf(key).filter((o) => ["queued", "launch"].includes(o.sent?.st) && o.at >= since && !ended(o)).map((o) => o.n);
  if (nos.length) fail(v, key, nos, "기함 출격 실패", false);
}

/** What to do with a pending order o after a look r (order_check.py's answer; null: none), its flagship still on duty or not. -> { send } | { fail, unsure } | { set } */
export function decide(o, r, onDuty, now) {
  const s = o.sent, first = s.st === "wait", sure = !!r?.known && !r.box && !!s.sid && r.sid === s.sid; // (sure: what is not found is not there)
  if (r?.found) return { set: OK };
  if (r?.sending) return { set: { next: now + LOOK_MS } }; // its hc send still waits: it will type it
  const end = (why) => ({ fail: why, unsure: !first && !sure });
  if (r?.gone) return end("기함이 종료됨");
  if (!onDuty) return end("기함이 바뀜");
  if ((r?.cleared && !s.fresh) || (s.sid && r?.sid && r.sid !== s.sid)) return end("기함이 초기화됨");
  if (now - o.at > GIVE_UP_MS) return end(s.why ?? "30분이 지남");
  if (r?.state === "blocked") return { set: { st: first ? "wait" : "retry", hold: true, next: now + HOLD_MS } };
  if (first) return { send: { sid: s.sid ?? r?.sid ?? null } };
  if (!sure) return { set: { st: "unsure", unsure: true, hold: false, miss: null, next: now + LOOK_MS } };
  if (!s.miss) return { set: { st: "retry", hold: false, miss: now, next: now + MISS_MS } }; // one typed a moment ago may not be in the transcript yet
  return s.n >= RESENDS ? end(s.why ?? "보낸 뒤 확인되지 않음") : { send: {} };
}

async function look(v, o) {
  const c = v.feed?.config; if (!c?.python || !c.collector) return null;
  const r = await exec(c.python, [c.collector.replace(/[^\\/]*$/, "order_check.py"), o.sent.to, String(o.n), String(o.at), "--tail", oneLine(o.sent.body).slice(-30)], { timeout: 90000 });
  return r.code ? null : JSON.parse(r.stdout);
}

async function step(v, key, o) {
  const s = o.sent, now = Date.now(), first = s.st === "wait";
  if (o.endAt != null) return patch(key, [o.n], OK); // (its flagship labelled it done)
  if (ended(o)) return patch(key, [o.n], { st: "failed", why: "사용자가 끝냄", body: null });
  if (s.st === "launch" || s.st === "queued") { // mosses.js mzFlagJoin's; no launch going on any more: put off by the person, or lost to a reload
    if (v.mzPends().some((so) => so.key === key && o.at >= so.at)) return;
    if (s.st === "launch" && v.items().some((a) => a.name === o.flag || a.tab === o.flag)) return patch(key, [o.n], OK);
    if (now - o.at > LAUNCH_MS) fail(v, key, [o.n], "기함이 합류하지 않음", s.st === "launch"); return; }
  if (first && listOf(key).some((x) => x.n < o.n && ["wait", "sending"].includes(x.sent?.st) && x.sent.id === s.id && !ended(x))) return; // in its turn
  if (now < (s.next ?? (first ? 0 : s.t + WAIT[0]))) return;
  if (s.hold && now - o.at <= GIVE_UP_MS && agents().find((a) => a.address === s.to)?.status === "blocked") return;
  let r = null; if (!first || s.hold || !s.sid || now - o.at > NEW_MS) { const free = busy(o.n, LOOK_MAX); try { r = await look(v, o); } catch {} free(); } // (one given just now goes at once; one that waited may meet another session)
  const cur = orderOf(key, o.n); if (!cur || ended(cur) || !same(cur.sent, s)) return; // (changed meanwhile: the next time)
  const d = decide(cur, r, shared("hansol.mzFlag")?.[key] === s.id, Date.now());
  if (d.set) return patch(key, [o.n], d.set);
  if (d.fail) return fail(v, key, [o.n], d.fail, d.unsure);
  return sendOne(v, key, cur, d.send);
}

/** The session of an order that arrived before it was known (a launched flagship joins a moment before its session is listed): what otherSession compares with. Only a new order's: an old one may have met another. */
function learnSession(v) {
  for (const [key, list] of Object.entries(shared(ORDERS) ?? {})) for (const o of list ?? []) if (o.sent?.st === "ok" && o.sent.id && !o.sent.sid && Date.now() - o.at < 2 * LAUNCH_MS) {
    const sid = v.items().find((a) => a.id === o.sent.id)?.session_id; if (sid) patch(key, [o.n], { sid }); }
}

/** The pending orders, each when its time has come. */
export const deliverTick = (v) => (learnSession(v), Promise.all(Object.entries(shared(ORDERS) ?? {}).flatMap(([key, list]) => (list ?? []).filter((o) => o.sent && !["ok", "failed"].includes(o.sent.st) && !(BUSY.get(o.n)?.until > Date.now())).map((o) => step(v, key, o)))));
