// hansol MOSSES (2026-12-12): a flagship's reports. The flagship saves each mission's result as a markdown file in <its folder>/.mosses/reports
// (told once in its first briefing, mz-command.js); the carrier finds them when the flagship stops working and shows them (mosses.js mzReportView).
// Pure (no herdr calls). Test: tests/mz_report.test.mjs. Design: docs/mosses-theme.md "기함 보고서".

import { DONE_LABEL, PLAN_LABEL } from "./mz-command.js";

export const REPORT_DIR = ".mosses/reports";
export const SHOW_MAX = 200 * 1024; // the viewer renders this much of a report (readTextFile reads at most 1 MiB)
export const KEEP = 100; // reports remembered (shared "hansol.mzReports"), the newest

/** A report's file name: a plain markdown name in the folder itself (letters of any language, digits, _ - .; no folder parts, no "..", not hidden). */
export const reportName = (n) => typeof n === "string" && /^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*\.md$/iu.test(n) && !n.includes("..");

/** <folder>/.mosses/reports/<name>, or null when the name is not a report's: the only paths the carrier reads. */
export const reportPath = (folder, name) => (folder && reportName(name) ? `${String(folder).replace(/[\\/]+$/, "")}/${REPORT_DIR}/${name}` : null);

/** True for a path reportPath could have made (a kept record is checked again before it is read). */
export const isReportPath = (p) => { const m = /^(.+)[\\/]\.mosses[\\/]reports[\\/]([^\\/]+)$/.exec(String(p ?? "")); return !!m && reportName(m[2]); };

/** The title: the first "# " heading near the top, else the file name without its time and .md. */
export function reportTitle(text, name) {
  const h = /^#[ \t]+(.+)$/m.exec(String(text ?? "").split("\n").slice(0, 40).join("\n"));
  if (h) return h[1].trim();
  return String(name ?? "").replace(/\.md$/i, "").replace(/^\d{8}-\d{6}-?/, "") || String(name ?? "");
}

const linesOf = (text) => String(text ?? "").split(/\r?\n/), plain = (s) => s.replace(/\\\|/g, "|").replace(/`|\*\*/g, "").trim();
/** The rows of its "## 지령별 결과" table: [{ order, result, state }]. */
function resultRows(text) {
  const ls = linesOf(text), cells = (l) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map(plain);
  const h = ls.findIndex((l) => /^##\s+지령별 결과/.test(l.trim())), from = h < 0 ? -1 : ls.findIndex((l, i) => i > h && l.trim()), table = [];
  if (from >= 0) for (const l of ls.slice(from)) { if (!/^\s*\|/.test(l)) break; table.push(l); }
  const head = table.length ? cells(table[0]) : [], ri = head.indexOf("결과") >= 0 ? head.indexOf("결과") : head.length - 2, si = head.indexOf("상태") >= 0 ? head.indexOf("상태") : head.length - 1;
  return table.slice(1).filter((l) => !/^[\s|:-]+$/.test(l)).map(cells).map((c) => ({ order: c[0], result: c[ri], state: c[si] }));
}
/** The orders a row is about: the numbers its first cell begins with ("#12 …", "[기함 지령 #12]", "#12·#13", "#12~#15"; "#19 #18 보충" is #19's). */
function rowOrders(cell) {
  const m = /^[\s[(]*(?:기함\s*)?(?:지령\s*)?(#\d+(?:\s*(?:[·,/&~-]|와|및)\s*#\d+)*)/.exec(cell ?? ""), out = [];
  for (const [, to, d] of (m?.[1] ?? "").matchAll(/([~-])?\s*#(\d+)/g)) { const n = Number(d), from = out.at(-1); if (to && n > from && n - from < 50) for (let i = from + 1; i < n; i++) out.push(i); out.push(n); }
  return out;
}
const NOT_YET = /미완료|진행 ?중|대기|보류|(일부|부분) ?완료|(?<!\d)\d{1,2} ?% ?완료|완료 ?(예정|전(?!체)|못|안 ?[되됨됐]|되지|하지)/; // (said wrongly not done: its label still ends it, else it shows as 멈춤)
/** 2026-12-17 (#106) The orders a report ends: the ones every row of says 완료 ("시작 안 함", "대기", "진행 중", "일부 완료": not yet). [] : none, or a report from before the numbers. */
export function reportOrders(text) {
  const rows = resultRows(text).map((r) => ({ nos: rowOrders(r.order), done: /완료/.test(r.state ?? "") && !NOT_YET.test(r.state) })), open = new Set(rows.filter((r) => !r.done).flatMap((r) => r.nos));
  return [...new Set(rows.flatMap((r) => r.nos))].filter((n) => !open.has(n));
}
/** The combined report an order's result is in (reports: every system's, newest first): the one that has its number; one without numbers when it was filed under it. */
export const reportOf = (o, reports) => (reports ?? []).find((r) => o.n && r.nos?.includes(o.n)) ?? (reports ?? []).find((r) => !r.nos?.length && o.reps?.includes(r.path)) ?? null;

/** 2026-12-15 (user) a report's gist in the MAIN drawer: each row of its "## 지령별 결과" table as "#n 결과 · 상태", n rows at most (more: how many left out);
 *  without such a table, its first paragraph as one line. by: an order's number -> what the table says of that one (2026-12-17 #106, the 지난 지령 rows), null without a table. -> { lines, more, by } */
export function reportGist(text, n = 3) {
  const ls = linesOf(text), table = resultRows(text), by = {}, rows = table.map((r) => [/#\d+/.exec(r.order)?.[0], r.result].filter(Boolean).join(" ") + (r.state ? ` · ${r.state}` : ""));
  for (const r of table) for (const k of rowOrders(r.order)) by[k] = (by[k] ? by[k] + " / " : "") + [r.result, r.state].filter(Boolean).join(" · ");
  if (rows.length) return { lines: rows.slice(0, n), more: Math.max(0, rows.length - n), by };
  const i = ls.findIndex((l) => l.trim() && !/^\s*(#|\||---|```)/.test(l)), para = [];
  if (i >= 0) for (const l of ls.slice(i)) { if (!l.trim() || /^\s*(#|\|)/.test(l)) break; para.push(plain(l.replace(/^\s*[-*]\s+/, ""))); }
  return { lines: para.length ? [para.join(" ")] : [], more: 0, by: null };
}

/** What the viewer renders: at most SHOW_MAX characters, with a note when cut. */
export function reportShown(text) {
  const t = String(text ?? "");
  if (t.length <= SHOW_MAX) return { text: t, cut: false };
  return { text: `${t.slice(0, SHOW_MAX)}\n\n---\n*앞 ${SHOW_MAX / 1024} KB만 표시 · 전체 ${Math.ceil(t.length / 1024)} KB (파일에서 전체 확인)*`, cut: true };
}

/**
 * The command that lists a report folder's plain files (no links, no folders), one name a line; with make, it first makes the folder
 * and <folder>/.mosses/.gitignore ("*": the reports stay out of git). fs/promises may not read or write outside the home (Herdr), so a command does it.
 * windows: PowerShell (names in UTF-8), else sh (the paths as arguments). -> [command, args] for herdr exec.
 */
export function listCommand(folder, make, windows) {
  const f = String(folder).replace(/[\\/]+$/, ""), dir = `${f}/${REPORT_DIR}`, ign = `${f}/.mosses/.gitignore`;
  if (windows) { const q = (s) => `'${s.replace(/'/g, "''")}'`;
    return ["powershell", ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${make ? `New-Item -ItemType Directory -Force -Path ${q(dir)} | Out-Null; if (-not (Test-Path -LiteralPath ${q(ign)})) { Set-Content -LiteralPath ${q(ign)} -Value '*' -Encoding ascii }; ` : ""}Get-ChildItem -LiteralPath ${q(dir)} -File | Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) } | ForEach-Object { $_.Name }`]]; }
  return ["sh", ["-c", `${make ? 'mkdir -p "$1"; [ -e "$2" ] || echo "*" > "$2"; ' : ""}for f in "$1"/*; do [ -f "$f" ] && [ ! -L "$f" ] && basename "$f"; done; true`, "sh", dir, ign]];
}
/** listCommand's output as names. */
export const listed = (out) => String(out ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

/** The reports that arrived: names in the folder that are reports' and not known yet, oldest name first. */
export const arrivals = (names, known) => [...new Set(names ?? [])].filter((n) => reportName(n) && !known?.has(n)).sort();

export const ORDERS_KEEP = 30; // orders remembered per system (shared "hansol.mzOrders"), the newest

/**
 * The order a new report belongs to: the newest order whose folder list (base, taken when it was sent) lacks the name,
 * i.e. the file appeared in the flagship's folder after that order. -1: none (a base not taken yet is never matched; never by time alone).
 */
export function orderFor(orders, name) {
  let best = -1;
  (orders ?? []).forEach((o, i) => { if (Array.isArray(o?.base) && !o.base.includes(name) && (best < 0 || (o.at ?? 0) >= (orders[best].at ?? 0))) best = i; });
  return best;
}

/** A system's orders with one more, the newest ORDERS_KEEP kept. */
export const noteOrder = (orders, entry) => [...(orders ?? []), entry].slice(-ORDERS_KEEP);

/** The kept reports, newest first: [{ path, sys, space, flag, at, title, order, unread }]. read: { path: when read }. */
export const reportList = (records, read) =>
  Object.entries(records ?? {}).map(([path, r]) => ({ path, ...r, unread: !read?.[path] })).sort((a, b) => (b.at ?? 0) - (a.at ?? 0) || (a.path < b.path ? 1 : -1));

/** The records with the newest KEEP left, and the read marks of the ones still kept. */
export function trimReports(records, read) {
  const keep = reportList(records, read).slice(0, KEEP), paths = new Set(keep.map((r) => r.path));
  return { records: Object.fromEntries(Object.entries(records ?? {}).filter(([p]) => paths.has(p))), read: Object.fromEntries(Object.entries(read ?? {}).filter(([p]) => paths.has(p))) };
}

// ---- 2026-12-12 G: the 기함 지령 window's left list, a line a work space (only values the carrier already keeps: mzFlag, sorties, mzReports, the satellites' states)
export const SPACE_STATE = { none: "기함 없음", launch: "출격 중", mission: "임무 중", report: "보고 도착", idle: "대기" };

/**
 * A work space's line. flagId: its flagship (null: none); so: its mission (sorties, { pend, backAt, flag, flow }); unread: its unread reports;
 * asks: its satellites waiting for approval; crew: its other reachable agents; added: the crew its flagship added (mz-command.js crewOf).
 * -> { state, label, down: the flagship's orders, up: the crew's answers (a running mission's), unread, asks, crew, added, live }
 */
export function spaceLine({ flagId = null, so = null, unread = 0, asks = 0, crew = 0, added = 0 } = {}) {
  const live = so && !so.backAt ? so : null, by = (k) => (live?.flag ? (live.flow ?? []).filter((f) => f[k] === live.flag).length : 0);
  const state = live?.pend ? "launch" : !flagId ? "none" : live ? "mission" : unread > 0 ? "report" : "idle";
  return { state, label: SPACE_STATE[state], down: by("from"), up: by("to"), unread, asks, crew, added, live: !!live };
}

/** The 전체 line: flagships out on a mission (launching too), approvals waiting, unread reports, over every work space's line. */
export const fleetTotals = (lines) => ({
  missions: (lines ?? []).filter((l) => l.state === "mission" || l.state === "launch").length,
  asks: (lines ?? []).reduce((t, l) => t + (l.asks || 0), 0),
  unread: (lines ?? []).reduce((t, l) => t + (l.unread || 0), 0),
});

/** W1 (docs/mosses-fleet.md, agreed with W2): a flagship's combined report, written once all its orders are done, is named 통합-<YYYYMMDD-HHMMSS>-<title>.md. */
export const isUnified = (path) => /^통합-/.test(String(path ?? "").split(/[\\/]/).pop());
/** The reports the person reads (the REPORT drawer, its tab's and the badge's number): the combined ones, newest first. */
export const unifiedReports = (records, read) => reportList(records, read).filter((r) => isUnified(r.path));
/** Its title without the "[통합 보고]" its first line starts with. */
export const unifiedTitle = (title) => String(title ?? "").replace(/^\s*\[통합 보고\]\s*/, "") || "통합 보고서";

/** 2026-12-17 (#106) An order is done when it is said of that one: its flagship's label or a combined report with its number (o.endAt: ackOrders, mosses.js mzReportScan), or by hand (o.mark "done"). A quiet team or another
 *  order's report ends nothing (before, they did: #92 and #93 showed as done 104 minutes early). o.mark "open": back in progress by hand (over an end); "keep": put away, out of the list. */
export const orderDone = (o) => o?.mark !== "open" && (o?.mark === "done" || o?.endAt != null);
/** 2026-12-16 An order not known to have reached its flagship (mz-deliver.js o.sent). One from before that has no o.sent. */
export const undelivered = (o) => !!o?.sent && o.sent.st !== "ok";
export const RESENDS = 3;
/** What its line says of that, or null. bad: it failed (not in progress). */
export function sentMark(o) {
  if (!undelivered(o)) return null; const s = o.sent;
  if (s.st === "failed" || s.st === "unsure") return { bad: true, text: s.unsure ? "전달 실패(확인 필요)" : "전달 실패", why: s.why };
  if (s.hold && s.st === "wait") return { bad: false, text: "승인 대기가 끝나면 보냄", why: null };
  if (s.st === "retry" || s.n > 0) return { bad: true, text: `전달 실패 · 다시 보내는 중 (${Math.min(RESENDS, s.st === "retry" ? s.n + 1 : s.n)}/${RESENDS})`, why: s.why };
  return { bad: false, text: "보내는 중", why: null };
}
export const QUIET_MS = 120000; // a team quiet this long with an order open has stopped (a flagship idles between its turns and while its crew works)
/** team: the flagship and its mission's crew, each { state (a key of STATES), since (ms: the app's first look at that state) }. When all are done / idle,
 * the time the last of them got there, once that is QUIET_MS old; else null. */
export function teamCalm(team, now, quiet = QUIET_MS) {
  if (!team?.length || team.some((t) => !(t.state === "done" || t.state === "idle") || !t.since)) return null;
  const at = Math.max(...team.map((t) => t.since));
  return now - at >= quiet ? at : null;
}
/** 2026-12-17 (#106) How a flagship stands, it and whoever works for it taken together: "decision" (its dialog waits for the person) | "gone" (an order of it open, its terminal closed) | "working" | "stopped" (an order open and
 *  all of them quiet for QUIET_MS: it asked in words, was stopped, or forgot its label - the person looks) | with no order open its own state. flag: null when it is not there; openAt: when its newest open order was given, 0: none. */
export function standOf(flag, crew, openAt, now) {
  if (!flag) return openAt ? "gone" : null;
  if (flag.state === "blocked") return "decision";
  if (!openAt) return flag.state;
  return teamCalm([flag, ...crew], now) != null && now - openAt >= QUIET_MS ? "stopped" : "working";
}
export const STAND = { decision: "결정 필요", stopped: "멈춤 · 확인", gone: "기함 종료됨" }, asksPerson = (st) => st === "decision" || st === "stopped";
/** 2026-12-15 The orders a flagship says are done (the label mz.done.<n> on its terminal: units' labels) end now, each alone, whatever it still works on; 2026-12-16 who does each (mz.plan.<n>) is kept with it (o.plan).
 *  The new list, or null when none changes. */
export function ackOrders(orders, units, now) {
  let hit = false; const out = (orders ?? []).map((o) => { if (!o.n) return o;
    const plan = units.map((a) => a.labels?.[PLAN_LABEL + o.n]?.trim()).find(Boolean) ?? o.plan, ends = o.endAt == null && units.some((a) => a.labels?.[DONE_LABEL + o.n] === "1");
    return ends || plan !== o.plan ? ((hit = true), { ...o, plan, ...(ends ? { endAt: now } : {}) }) : o; });
  return hit ? out : null;
}
/** Who does it, as its line says: "기함 직접", the crew by name (names: address -> name; gone: its address), null: nothing said. */
export const planText = (plan, names) => String(plan ?? "").split(/[,\s]+/).filter(Boolean).map((p) => (p === "self" ? "기함 직접" : names?.(p) ?? p)).join(", ") || null;
/** 2026-12-17 (#106, B2 B4) An open order's state in a word, the same in every view. st: how it stands (standOf), once it has arrived. */
export function orderWord(o, st) { const s = sentMark(o); return s ? (s.bad ? "전달 실패" : o.sent.hold ? "보류" : "보내는 중") : st === "decision" ? "결정 필요" : st === "stopped" ? "멈춤" : st === "gone" ? STAND.gone : "진행"; }
const URGENT = ["결정 필요", "전달 실패", STAND.gone, "멈춤", "보류", "보내는 중"];
/** A work space's open orders (oldest first, each with its word) as one line: the most urgent one, the newest of those. -> { text, word }, null: none. */
export function orderLine(rows) {
  const rank = (o) => { const i = URGENT.indexOf(o.word); return i < 0 ? URGENT.length : i; }, top = [...(rows ?? [])].reverse().sort((a, b) => rank(a) - rank(b))[0]; if (!top) return null;
  const who = planText(top.plan) ?? (top.word === "진행" ? "담당 미정" : null);
  return { word: top.word, text: [[top.n && `#${top.n}`, top.word].filter(Boolean).join(" "), who, rows.length > 1 && `외 ${rows.length - 1}건`].filter(Boolean).join(" · ") };
}
/** The orders' numbers before a title: "#1", "#1·#2", "#1 외 3건"; "": none. */
export const nosText = (nos) => (!nos?.length ? "" : nos.length > 2 ? `#${nos[0]} 외 ${nos.length - 1}건` : nos.map((n) => `#${n}`).join("·"));
/** The next order's number: one count over every work space (a flagship moved to another one never ends an order of that one's). */
export const nextOrderNo = (all) => 1 + Math.max(0, ...Object.values(all ?? {}).flatMap((l) => (l ?? []).map((o) => o.n ?? 0)));
/** An order marked by hand (at: its time, the order's id in its system): "done" | "open" (in progress again) | "keep" | null (the mark off). */
export const markOrder = (orders, at, mark) => (orders ?? []).map((o) => (o.at === at ? { ...o, mark: mark ?? undefined } : o));
/** The list as shown: open (newest first), done (newest first: hidden behind "끝난 n건 보기"), the put-away count. */
export function orderView(orders) { const list = [...(orders ?? [])].reverse(), shown = list.filter((o) => o.mark !== "keep");
  return { open: shown.filter((o) => !orderDone(o)), done: shown.filter((o) => orderDone(o)), kept: list.length - shown.length }; }

/** A long order folded to its first lines: { short, more } (more: something was cut). */
export function foldText(text, lines = 3, chars = 150) {
  const t = String(text ?? ""), rows = t.split(/\r?\n/), short = rows.slice(0, lines).join("\n").slice(0, chars);
  return { short, more: short.length < t.length };
}

// 2026-12-12 the CARRIER drawer: an Enter the textarea already put in (its submit comes with the newline at the cursor), the work space to show first, a dragged drawer kept on screen
/** The order without the newline just before the cursor (cursor: UTF-16 offset, as InputRange gives it), when there is one. */
export const enterOut = (text, cursor) => { const t = String(text ?? ""), c = Number.isInteger(cursor) ? cursor : t.length; return c > 0 && t[c - 1] === "\n" ? t.slice(0, c - 1) + t.slice(c) : t; };
/** Of the work spaces (keys), the one an order went to last; null when none has one. */
export function lastSentSys(ordersBy, keys) { let best = null, at = -1; for (const k of keys ?? []) for (const o of ordersBy?.[k] ?? []) if ((o.at ?? 0) > at) { at = o.at ?? 0; best = k; } return best; }
/** A w x h box at (x, y) moved inside a W x H area (its top-left corner first, when it is bigger). */
export const clampBox = (x, y, w, h, W, H) => ({ x: Math.max(0, Math.min(Number(x) || 0, W - w)), y: Math.max(0, Math.min(Number(y) || 0, H - h)) });
