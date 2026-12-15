// What went wrong while drawing, for every view of the mod: <app home>/hansol-office/ui-errors.jsonl. One line for the same fault of one day: its count, first and last time.
// The App stops a draw that takes over about 50 ms (2026-12-16, herdr-app check: 40 ms passes, 60 ms is stopped) and shows "This view could not be re-rendered
// (interrupted)" over the view till its next draw. No catch or finally runs then: the mark a draw leaves on its view is found by that view's next draw.
import { appHome, checking, readTextFile, writeTextFile } from "herdr";

const KEEP = 60, TEXT_MAX = 700, PENDING = new Map(); // PENDING: the faults since the last write
let writingAt = 0;
const two = (n) => String(n).padStart(2, "0");
const stamp = (t) => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; }; // (local time, as on the person's clock)
const keyOf = (r) => [r.last.slice(0, 10), r.kind, r.view, r.where, r.kind === "error" ? r.text.split("\n").slice(0, 2).join("|") : ""].join("|"); // (an error: its message and the place it came from)
const joined = (a, b) => ({ ...b, n: a.n + b.n, first: a.first, notice_max_ms: Math.max(a.notice_max_ms ?? 0, b.notice_max_ms ?? 0) || undefined });

/** An error's message and stack (the App's script engine leaves the message out of the stack). */
export function errorText(e) {
  if (e === null || typeof e !== "object") return e === null ? "null thrown" : String(e);
  const said = e.message ? String(e.message) : "", stack = String(e.stack ?? "");
  return (said || stack ? (stack.includes(said) ? stack : `${said}\n${stack}`) : JSON.stringify(e)).replace(/\?v=\d+/g, "").trim();
}
/** One fault, counted in memory only (flushUi writes it): kind "cut" (a draw the App stopped; notice: ms till the view drew again) or "error". */
export function uiNote(kind, view, where, text, at = Date.now(), notice) {
  const when = stamp(at), r = { kind, view, where: where ?? "", n: 1, first: when, last: when, notice_max_ms: notice, text: (text ?? "").slice(0, TEXT_MAX) }, key = keyOf(r), old = PENDING.get(key);
  if (old || PENDING.size < KEEP) PENDING.set(key, old ? joined(old, r) : r);
}
/** A view's draw: one stopped before it, or an error in it, is noted. (view._cur, view._ph: the floor's phases, office.js ph) */
export function watchDraw(view, name, draw) {
  const now = Date.now(), cut = view._drawAt;
  if (cut) uiNote("cut", name, view._cur?.name, (view._cur ? view._ph ?? [] : []).map(([k, ms]) => `${k}:${ms}ms`).join(" "), cut, now - cut);
  view._drawAt = now;
  try { return draw(); } catch (e) { uiNote("error", name, "render", errorText(e)); throw e; } finally { view._drawAt = null; }
}
/** Writes what came since the last time (main.js, every 5 s, never in a draw): added to the lines there, the newest KEEP kept. */
export async function flushUi() {
  if (!PENDING.size || checking() || Date.now() - writingAt < 30000) return; // (30 s: a write whose copy of the mod was closed never ends)
  const took = [...PENDING], path = `${appHome()}/hansol-office/ui-errors.jsonl`; PENDING.clear(); writingAt = Date.now();
  try {
    const prev = await readTextFile(path), all = new Map();
    for (const line of (prev ?? "").split("\n")) { try { const r = JSON.parse(line); all.set(keyOf(r), r); } catch {} }
    for (const [k, r] of took) all.set(k, all.has(k) ? joined(all.get(k), r) : r);
    await writeTextFile(path, [...all.values()].sort((a, b) => (a.last < b.last ? -1 : a.last > b.last ? 1 : 0)).slice(-KEEP).map((r) => JSON.stringify(r)).join("\n") + "\n", prev);
  } catch { for (const [k, r] of took) PENDING.set(k, PENDING.has(k) ? joined(r, PENDING.get(k)) : r); } // (the file changed meanwhile: with the next write)
  writingAt = 0;
}
