import { test } from "node:test";
import assert from "node:assert/strict";
import { spaceLine, fleetTotals, isUnified, unifiedTitle, orderProgress, orderDone, stampEnds, ackOrders, nextOrderNo, END_QUIET_MS, teamCalm, markOrder, orderView, enterOut, lastSentSys, clampBox, foldText, listCommand, listed, reportName, reportPath, isReportPath, reportTitle, reportShown, arrivals, orderFor, noteOrder, reportList, unifiedReports, trimReports, SHOW_MAX, KEEP, ORDERS_KEEP } from "../mods/hansol/mz-report.js";

test("only plain markdown names in the folder itself are reports", () => {
  for (const n of ["20261212-101500-result.md", "20261212-101500-결과.md", "a.md", "A-b_c.1.MD"]) assert.equal(reportName(n), true, n);
  for (const n of ["../x.md", "a/b.md", "a\\b.md", ".md", ".hidden.md", "x.txt", "a..md", "", null, "x.md.exe", "a b.md", "a:b.md"]) assert.equal(reportName(n), false, String(n));
});

test("paths are built under <folder>/.mosses/reports only", () => {
  assert.equal(reportPath("D:\\w\\", "a.md"), "D:\\w/.mosses/reports/a.md");
  assert.equal(reportPath("/w", "../a.md"), null);
  assert.equal(reportPath(null, "a.md"), null);
  assert.equal(isReportPath("D:\\w/.mosses/reports/a.md"), true);
  assert.equal(isReportPath("D:\\w\\.mosses\\reports\\a.md"), true);
  assert.equal(isReportPath("/w/.mosses/reports/sub/a.md"), false); // (no sub folders)
  assert.equal(isReportPath("/w/.mosses/a.md"), false);
  assert.equal(isReportPath("/etc/passwd"), false);
  assert.equal(isReportPath("/w/.mosses/reports/a.txt"), false);
});

test("the title is the first heading, else the name without its time", () => {
  assert.equal(reportTitle("intro\n# 결과 보고 \n## sub", "x.md"), "결과 보고");
  assert.equal(reportTitle("no heading", "20261212-101500-cluster-plan.md"), "cluster-plan");
  assert.equal(reportTitle("", "notes.md"), "notes");
  assert.equal(reportTitle("##not h1\n", "a.md"), "a");
});

test("a big report is cut with a note; a small one is whole", () => {
  assert.deepEqual(reportShown("# a"), { text: "# a", cut: false });
  const big = reportShown("x".repeat(SHOW_MAX + 5000));
  assert.equal(big.cut, true);
  assert.ok(big.text.startsWith("x".repeat(SHOW_MAX)));
  assert.match(big.text, /앞 200 KB만 표시 · 전체 205 KB/);
});

test("arrivals: new report names only, oldest name first", () => {
  assert.deepEqual(arrivals(["b.md", "a.md", "x.txt", "../c.md", "old.md", "b.md"], new Set(["old.md"])), ["a.md", "b.md"]);
});

test("a report belongs to the newest order sent before the file appeared, never by time alone", () => {
  const orders = [{ at: 1, base: [] }, { at: 2, base: ["r1.md"] }, { at: 3, base: null }];
  assert.equal(orderFor(orders, "r2.md"), 1); // new since order 2 (order 3's list not taken yet: not matched)
  assert.equal(orderFor(orders, "r1.md"), 0); // already there when order 2 was sent: order 1's
  assert.equal(orderFor([{ at: 5, base: ["r.md"] }], "r.md"), -1); // there before every order: no order's
  assert.equal(orderFor([], "r.md"), -1);
  assert.equal(orderFor([{ at: 9 }], "r.md"), -1);
});

test("orders kept per system: the newest ORDERS_KEEP", () => {
  let l = [];
  for (let i = 0; i < ORDERS_KEEP + 2; i++) l = noteOrder(l, { at: i });
  assert.equal(l.length, ORDERS_KEEP);
  assert.equal(l[0].at, 2);
});

test("list newest first, unread counts by system, trimmed to KEEP", () => {
  const rec = { p1: { sys: "s1", at: 1 }, p2: { sys: "s2", at: 3 }, p3: { sys: "s1", at: 2 } };
  assert.deepEqual(reportList(rec, { p3: 9 }).map((r) => [r.path, r.unread]), [["p2", true], ["p3", false], ["p1", true]]);
  assert.deepEqual(unifiedReports({ ...rec, "C:/w/.mosses/reports/통합-1.md": { sys: "s1", at: 9 } }, {}).map((r) => r.path), ["C:/w/.mosses/reports/통합-1.md"], "only the combined ones are shown and counted");
  const many = Object.fromEntries(Array.from({ length: KEEP + 3 }, (_, i) => [`p${i}`, { at: i }]));
  const t = trimReports(many, { p0: 1, [`p${KEEP + 2}`]: 1 });
  assert.equal(Object.keys(t.records).length, KEEP);
  assert.equal("p0" in t.records, false);
  assert.deepEqual(Object.keys(t.read), [`p${KEEP + 2}`]);
});

test("the folder listing command: PowerShell on Windows paths (quotes doubled), sh with the paths as arguments", () => {
  const [w, wa] = listCommand("C:/w/it's/", true, true);
  assert.equal(w, "powershell");
  assert.match(wa[3], /-Path 'C:\/w\/it''s\/\.mosses\/reports'/);
  assert.match(wa[3], /Set-Content -LiteralPath 'C:\/w\/it''s\/\.mosses\/\.gitignore' -Value '\*'/);
  assert.match(wa[3], /ReparsePoint/); // (links are not listed)
  assert.doesNotMatch(listCommand("C:/w", false, true)[1][3], /New-Item|Set-Content/); // (only an order makes the folder)
  const [s, sa] = listCommand("/home/u/w", true, false);
  assert.equal(s, "sh");
  assert.deepEqual(sa.slice(2), ["sh", "/home/u/w/.mosses/reports", "/home/u/w/.mosses/.gitignore"]);
  assert.match(sa[1], /\[ ! -L "\$f" \]/);
  assert.deepEqual(listed("a.md\r\n\r\n b.md \n"), ["a.md", "b.md"]);
});

test("a work space's line: the flagship's state from values the carrier keeps", () => {
  const flow = [{ from: "f", to: "c1" }, { from: "f", to: "c2" }, { from: "c1", to: "f" }];
  assert.equal(spaceLine({}).state, "none");
  assert.equal(spaceLine({ so: { pend: "기함 03:00", flow: [] } }).state, "launch"); // (launching: no flagship yet)
  const m = spaceLine({ flagId: "f", so: { flag: "f", flow }, unread: 2, asks: 1, crew: 3, added: 1 });
  assert.deepEqual([m.state, m.label, m.down, m.up, m.live], ["mission", "임무 중", 2, 1, true]);
  assert.equal(spaceLine({ flagId: "f", so: { flag: "f", flow, backAt: 5 }, unread: 1 }).state, "report"); // (mission over: its counts are not live)
  assert.equal(spaceLine({ flagId: "f", so: { flag: "f", flow, backAt: 5 }, unread: 1 }).down, 0);
  assert.equal(spaceLine({ flagId: "f" }).label, "대기");
});

test("the 전체 line sums every work space", () => {
  const ls = [spaceLine({ flagId: "a", so: { flag: "a", flow: [] }, asks: 2, unread: 1 }), spaceLine({ so: { pend: "x" }, asks: 1 }), spaceLine({ flagId: "b", unread: 3 })];
  assert.deepEqual(fleetTotals(ls), { missions: 2, asks: 3, unread: 4 });
  assert.deepEqual(fleetTotals([]), { missions: 0, asks: 0, unread: 0 });
});



test("W1: combined reports, progress, folded orders", () => {
  assert.equal(isUnified("D:/w/.mosses/reports/통합-20261212-051000-화면.md"), true);
  assert.equal(isUnified("D:\\w\\.mosses\\reports\\20261212-051000-화면.md"), false);
  assert.equal(isUnified(null), false);
  assert.equal(unifiedTitle("[통합 보고] 화면 정리"), "화면 정리");
  assert.equal(unifiedTitle("화면"), "화면");
  assert.equal(unifiedTitle(""), "통합 보고서");
  assert.deepEqual(orderProgress([{ at: 1 }, { at: 5 }, { at: 9 }], [{ at: 6 }, { at: 3 }]), { got: 3, done: 2, lastAt: 6 });
  assert.deepEqual(orderProgress([{ at: 1 }], []), { got: 1, done: 0, lastAt: null });
  assert.deepEqual(orderProgress(null, null), { got: 0, done: 0, lastAt: null });
  assert.deepEqual(foldText("a\nb\nc\nd"), { short: "a\nb\nc", more: true });
  assert.deepEqual(foldText("a\nb"), { short: "a\nb", more: false });
  assert.equal(foldText("x".repeat(500)).short.length, 150);
  assert.equal(foldText("x".repeat(500)).more, true);
});

test("orders done: by the team going quiet, a combined report, or by hand", () => {
  const Q = 120000, o = [{ at: 100, text: "a" }, { at: 200, text: "b" }, { at: 300, text: "c" }];
  const flag = (state, since) => ({ state, since });
  // the flagship idles while a crew member works: nothing ends (the 06:44 defect: orders marked done too early)
  assert.equal(stampEnds(o, [flag("idle", 250), flag("working", 240)], 250 + Q * 2), null);
  assert.equal(stampEnds(o, [flag("idle", 250), flag("blocked", 240)], 250 + Q * 2), null);
  // all quiet, but not long enough yet
  assert.equal(stampEnds(o, [flag("idle", 250), flag("done", 240)], 250 + Q - 1), null);
  assert.equal(teamCalm([flag("idle", 250), flag("done", 240)], 250 + Q - 1), null);
  // all quiet for 2 minutes: the orders before the last of them went quiet end then (250), the later one not
  const s1 = stampEnds(o, [flag("idle", 250), flag("done", 240)], 250 + Q);
  assert.deepEqual(s1.map((x) => x.endAt ?? null), [250, 250, null]);
  assert.equal(stampEnds(s1, [flag("idle", 250)], 250 + Q), null); // looked at again: no change
  assert.deepEqual(stampEnds(s1, [flag("done", 400)], 400 + Q).map((x) => x.endAt), [250, 250, 400]); // an end once stamped stays
  assert.equal(stampEnds(o, [], 1e9), null); // no team: nothing
  assert.equal(stampEnds(o, [flag("idle", 0)], 1e9), null); // (since unknown)
  // the old o.end (the flagship alone) no longer counts
  assert.equal(orderDone({ at: 200, end: 250 }, null), false);
  assert.equal(orderDone({ at: 200, endAt: 250 }, null), true);
  assert.equal(orderDone(o[0], null), false);
  assert.equal(orderDone(o[0], 150), true); // a combined report after it
  const m = markOrder(markOrder(o, 300, "done"), 200, "keep");
  assert.deepEqual(m.map((x) => x.mark ?? null), [null, "keep", "done"]);
  assert.equal(markOrder(m, 300, null)[2].mark, undefined); // the mark off
  assert.equal(orderDone(markOrder([{ at: 200, endAt: 250 }], 200, "open")[0], 300), false); // ended by itself and by a report, opened again by hand
  const v = orderView(m, null);
  assert.deepEqual([v.open.map((x) => x.at), v.done.map((x) => x.at), v.kept], [[100], [300], 1]);
  assert.deepEqual(orderProgress(m, []), { got: 2, done: 1, lastAt: null }); // a put-away order is out of the count
});

test("the CARRIER drawer: Enter out of the order, the work space shown first, a dragged drawer kept on screen", () => {
  assert.equal(enterOut("ab\n", 3), "ab"); // Enter at the end
  assert.equal(enterOut("a\nb", 2), "ab"); // Enter in the middle (the cursor after it)
  assert.equal(enterOut("line1\nline2\n", 12), "line1\nline2"); // a Shift+Enter line kept, only the sending Enter out
  assert.equal(enterOut("ab", 2), "ab"); // no newline put in (the submit came first): nothing cut
  assert.equal(enterOut("ab\n", undefined), "ab");
  assert.equal(enterOut("", 0), "");
  assert.equal(enterOut("한글\n", 3), "한글");
  const by = { a: [{ at: 5 }], b: [{ at: 9 }, { at: 2 }], c: [] };
  assert.equal(lastSentSys(by, ["a", "b", "c"]), "b");
  assert.equal(lastSentSys(by, ["a", "c"]), "a");
  assert.equal(lastSentSys({}, ["a"]), null);
  assert.deepEqual(clampBox(100, 50, 470, 420, 1500, 1000), { x: 100, y: 50 });
  assert.deepEqual(clampBox(-20, -5, 470, 420, 1500, 1000), { x: 0, y: 0 });
  assert.deepEqual(clampBox(1400, 900, 470, 420, 1500, 1000), { x: 1030, y: 580 });
  assert.deepEqual(clampBox(10, 10, 470, 420, 300, 200), { x: 0, y: 0 }); // bigger than the area: its corner at the top-left
});

test("an order its flagship says is done (label mz.done.<n>) ends alone; the hand's mark comes first; orders without a number stay as they were", () => {
  const orders = [{ at: 1, text: "old" }, { at: 2, n: 4, text: "a" }, { at: 3, n: 5, text: "b" }, { at: 4, n: 6, text: "c", mark: "open" }], flag = (...ns) => [{ labels: Object.fromEntries(ns.map((n) => ["mz.done." + n, "1"])) }, {}];
  assert.equal(ackOrders(orders, flag(), 100), null); assert.equal(ackOrders(undefined, flag(4), 100), null); assert.equal(ackOrders(orders, [{ labels: { "mz.done.4": "" , "mz.done.undefined": "1" } }], 100), null);
  const out = ackOrders(orders, flag(5, 6, 99), 100); assert.deepEqual(out.map((o) => o.endAt ?? null), [null, null, 100, 100]); assert.deepEqual(orderView(out, null).open.map((o) => o.text), ["c", "a", "old"], "c: put back in progress by hand, it stays");
  assert.equal(ackOrders(out, flag(5, 6), 200), null, "once"); assert.equal(stampEnds(out, [{ state: "idle", since: 50 }], 50 + END_QUIET_MS).filter((o) => o.endAt).length, 4, "the quiet rule as before");
  assert.equal(nextOrderNo({ a: orders, b: [{ at: 9, n: 8 }, { at: 10 }] }), 9, "one count over every work space"); assert.equal(nextOrderNo(null), 1);
});
