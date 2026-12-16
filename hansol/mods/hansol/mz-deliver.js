// hansol MOSSES (2026-12-16): the orders to a flagship, sent, and did each reach it; if not, once more. Each keeps that in its record (shared "hansol.mzOrders", o.sent; an older one has none and is never touched):
//  st    launch (an argument of its flagship's start) | queued (that start is going on) | wait (never sent yet: in its turn, and once no approval is waited for) | sending
//        | retry (a send failed: looked at, then sent again) | unsure (can't tell: looked at, never sent) | failed (given up) | ok
//  n     resends so far; hold: an approval is waited for; miss: when it was first seen not to have arrived; t, next: its last send, its next look
//  to, id, sid: the flagship's address, id, Claude session at its first send; fresh: given after a /clear of its own; body: what is sent (dropped once it arrived); why, unsure: of a failure
//  role  the crew and the role went with it (or it was the launch's, whose role is a system prompt); "sending": they follow it now (remind). past: the newer session it is known not to have gone to; look, looks: remind's
// Here alone they are sent, one at a time and by their numbers: a send is taken by writing "sending" first, so two floors, or one loaded again, never send the same one.
// A failed send may have arrived (2026-12-16 measured), and two of an order are worse than none: only one seen not to be in its own session (py/order_check.py) twice, MISS_MS apart, goes again.
// Never in a draw. Test: tests/mz_deliver.test.mjs. Design: docs/mosses-theme.md "전달 확인".
import { agents, exec, notify, setShared, shared } from "herdr";
import { oneLine, sendFailed } from "./mz-command.js";
import { RESENDS } from "./mz-report.js";

const ORDERS = "hansol.mzOrders", WAIT = [20000, 60000, 120000], LOOK_MS = 30000, MISS_MS = 15000, HOLD_MS = 10000, GIVE_UP_MS = 30 * 60000, LOOKS = 6, LAUNCH_MS = 120000, NEW_MS = 5000;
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
  patch(key, mine("launch"), { ...OK, id: a.id, sid: a.session_id ?? null, role: true }); patch(key, mine("queued"), { st: "wait", to: a.address, id: a.id });
}
/** The flagship a's last order, when a is in another session than the one known to have the role (a /clear by the person, claude started again); null when it is not, or not known. A /compact keeps the session.
 *  That one: of the last order the role went with, else of the first order it got, else (records from before #58) of the last. */
function unsettled(key, a) {
  const ok = listOf(key).filter((o) => o.sent?.st === "ok" && o.sent.id === a.id), known = ok.filter((o) => o.sent.sid), base = known.filter((o) => o.sent.role === true).at(-1) ?? known.find((o) => o.sent.role !== undefined) ?? known.at(-1);
  return base && a.session_id && a.session_id !== base.sent.sid ? { o: ok.at(-1), sid: base.sent.sid } : null;
}
/** The role is on its way to the flagship id: with an order not there yet, or after one. */
const carried = (key, id) => listOf(key).some((o) => o.sent?.id === id && (o.sent.role === "sending" || (o.sent.role === true && !["ok", "failed"].includes(o.sent.st))));
/** Does the next order to a carry the crew and the role? When it never had them: made the flagship by hand (2026-12-16: not told its crew, mosses.js TOLD), or the order with them was lost. Else only when
 *  its last order is known to have gone to the session before this one (or is old); else that one may be in this session without them: remind's. */
export const roleDue = (key, a) => {
  if (carried(key, a.id)) return false;
  const had = listOf(key).filter((o) => o.sent?.id === a.id && o.sent.role === true), u = unsettled(key, a);
  if (had.length ? had.every((o) => o.sent.st === "failed" && !o.sent.unsure) : !shared("hansol.mzTold")?.[a.id]) return true;
  return !!u && (u.o.sent.past === a.session_id || Date.now() - u.o.at > GIVE_UP_MS);
};
/** The flagship launched at `since` never showed: its orders are lost. there: its terminal is, so it may have its first order (that one unsure). */
export function launchLost(v, key, since, there) {
  const lost = listOf(key).filter((o) => ["queued", "launch"].includes(o.sent?.st) && o.at >= since && !ended(o)), unsure = (o) => !!there && o.sent.st === "launch";
  for (const u of [false, true]) { const nos = lost.filter((o) => unsure(o) === u).map((o) => o.n); if (nos.length) fail(v, key, nos, "기함 출격 실패", u); }
}

/** What to do with a pending order o after a look r (order_check.py's answer; null: none), its flagship still on duty or not. -> { send } | { fail, unsure } | { set } */
export function decide(o, r, onDuty, now) {
  const s = o.sent, first = s.st === "wait", sure = !!r?.known && !r.box && !!s.sid && r.sid === s.sid; // (sure: what is not found is not there)
  if (r?.found) return { set: { ...OK, sid: r.sid ?? s.sid } };
  if (r?.sending) return { set: { next: now + LOOK_MS } }; // its hc send still waits: it will type it
  const end = (why) => ({ fail: why, unsure: !first && !sure });
  if (r?.gone) return end("기함이 종료됨");
  if (!onDuty) return end("기함이 바뀜");
  const moved = !!s.sid && !!r?.sid && r.sid !== s.sid, own = first && moved && !r.cleared && r.clear_at != null && r.clear_at <= o.at; // (own: given after that /clear, its session was not known yet)
  if (own && !r.known && now - o.at <= GIVE_UP_MS) return { set: { next: now + HOLD_MS } };
  if ((r?.cleared && !s.fresh) || (moved && !own)) return end("기함이 초기화됨");
  if (now - o.at > GIVE_UP_MS) return end(s.why ?? "30분이 지남");
  if (r?.state === "blocked") return { set: { st: first ? "wait" : "retry", hold: true, next: now + HOLD_MS } };
  if (first) return { send: { sid: (own ? r.sid : s.sid ?? r?.sid) ?? null } };
  if (!sure) return { set: { st: "unsure", unsure: true, hold: false, miss: null, next: now + LOOK_MS } };
  if (!s.miss) return { set: { st: "retry", hold: false, miss: now, next: now + MISS_MS } }; // one typed a moment ago may not be in the transcript yet
  return s.n >= RESENDS ? end(s.why ?? "보낸 뒤 확인되지 않음") : { send: {} };
}

async function look(v, o, was) {
  const c = v.feed?.config; if (!c?.python || !c.collector) return null;
  const r = await exec(c.python, [c.collector.replace(/[^\\/]*$/, "order_check.py"), o.sent.to, String(o.n), String(o.at), "--tail", oneLine(o.sent.body).slice(-30), ...(was ? ["--was", was] : [])], { timeout: 90000 });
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

/** 2026-12-16 (#58) The flagship id changed its session about when it got its last order. One given during a /clear waits in the old session's queue and is taken by the new one (measured: 8 s later),
 *  so no look before the send can tell: where it went is read afterwards (order_check.py --was), and only when the list says the session changed. In the new one without the role: the crew and the role follow
 *  it, once (the session's transcript says whether it has them). In the old one: the next order carries them (roleDue). */
async function remind(v, key, id) {
  const a = v.items().find((x) => x.id === id), u = a && unsettled(key, a), o = u && (listOf(key).find((x) => x.sent?.id === id && x.sent.role === "sending") ?? u.o); if (!o) return;
  const S = a.session_id, s = o.sent, part = s.role === "sending", set = (f) => patch(key, [o.n], f), now = Date.now(), left = { past: S, look: null, looks: 0, ...(part ? { role: false } : {}) }; // (left: to the next order)
  if (now - o.at > GIVE_UP_MS) { if (part && !(BUSY.get(o.n)?.until > now)) set(left); return; }
  if (s.past === S || BUSY.get(o.n)?.until > now || now < (s.look ?? 0) || a.status === "blocked" || (!part && carried(key, id))) return;
  const later = (ms) => ((s.looks ?? 0) + 1 >= LOOKS ? (v.mzLog(`역할 전달 확인 못함 · #${o.n} · 다음 지령에 붙임`, "#f0788a"), set(left)) : set({ look: Date.now() + ms, looks: (s.looks ?? 0) + 1 }));
  let r = null; { const free = busy(o.n, LOOK_MAX); try { r = await look(v, o, u.sid); } catch {} free(); }
  if (!same(orderOf(key, o.n)?.sent, s)) return; // (changed meanwhile: the next time)
  if (!r || r.sid !== S || r.sending || (r.found && r.role == null)) return later(LOOK_MS);
  if (r.found && (r.role || s.role === true)) return set({ role: true, sid: S, look: null, looks: 0 });
  if (!r.found) return r.was ? set(left) : later(HOLD_MS); // (in neither: still in the queue)
  const text = await v.mzRoleText(key, id, o.n); if (!text) return set(left);
  if (!same(orderOf(key, o.n)?.sent, s) || shared("hansol.mzFlag")?.[key] !== id || (!part && carried(key, id)) || !unsettled(key, a)) return; // (unsettled: an earlier order's look ran beside this one and its role has gone meanwhile)
  if ((s.looks ?? 0) + 1 >= LOOKS) return later(0);
  set({ role: "sending", look: Date.now() + WAIT[0], looks: (s.looks ?? 0) + 1 });
  const free = busy(o.n, SEND_MAX); let why; try { why = sendFailed(await v.mzSendText(a.address, text, o.dir)); } catch (e) { why = String(e?.message ?? e); } free();
  if (orderOf(key, o.n)?.sent.role !== "sending") return;
  if (why) { v.mzLog(`역할 다시 전달 실패 · ${reason(why)}`, "#f0788a"); return set({ look: Date.now() + WAIT[0] }); }
  v.mzLog(`역할 다시 전달 · #${o.n}`, "#ff7ad9"); set({ role: true, sid: S, look: null, looks: 0 });
}

/** The session of an order that arrived before it was known (a launched flagship joins a moment before its session is listed): what unsettled compares with. Only a new order's: an old one may have met another. */
function learnSession(v) {
  for (const [key, list] of Object.entries(shared(ORDERS) ?? {})) for (const o of list ?? []) if (o.sent?.st === "ok" && o.sent.id && !o.sent.sid && Date.now() - o.at < 2 * LAUNCH_MS) {
    const sid = v.items().find((a) => a.id === o.sent.id)?.session_id; if (sid) patch(key, [o.n], { sid }); }
}

/** The pending orders, each when its time has come. */
export const deliverTick = (v) => (learnSession(v), Promise.all([...Object.entries(shared(ORDERS) ?? {}).flatMap(([key, list]) => (list ?? []).filter((o) => o.sent && !["ok", "failed"].includes(o.sent.st) && !(BUSY.get(o.n)?.until > Date.now())).map((o) => step(v, key, o))), ...Object.entries(shared("hansol.mzFlag") ?? {}).map(([key, id]) => remind(v, key, id))]));
