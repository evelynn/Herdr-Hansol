import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { orderPlan, briefing, reachable, crewOf, ADD_CAP, orderFile, ordersDirCommand, LONG_ORDER, oneLine, bareOrder, followUp, sendFailed, DONE_LABEL, PLAN_LABEL } from "../mods/hansol/mz-command.js";
import { REPORT_DIR, reportPath, isReportPath, isUnified, reportTitle, unifiedTitle, reportGist } from "../mods/hansol/mz-report.js";

const A = (id, status = "idle", extra = {}) => ({ id, address: `t${id}`, source: "app", status, name: `n${id}`, ...extra });
const fleet = [A("1"), A("2", "working"), A("3", "blocked"), { id: "4", source: "claude", status: "idle" }];

test("only App terminals with an address are reachable", () => {
  assert.deepEqual(fleet.filter(reachable).map((a) => a.id), ["1", "2", "3"]);
});

test("no text or no target is an error, nothing is sent", () => {
  assert.equal(orderPlan(fleet, new Set(["1"]), null, "  ", "S").error, "지령을 입력하세요");
  assert.equal(orderPlan(fleet, new Set(), null, "go", "S").error, "대상을 고르세요");
  assert.equal(orderPlan(fleet, new Set(["4"]), null, "go", "S").error, "대상을 고르세요"); // not reachable
});

test("picked satellites get the order; one waiting for approval is held", () => {
  const p = orderPlan(fleet, new Set(["1", "2", "3"]), null, " go ", "S");
  assert.deepEqual(p.sends, [{ id: "1", address: "t1", text: "go" }, { id: "2", address: "t2", text: "go" }]);
  assert.deepEqual(p.held.map((a) => a.id), ["3"]);
});

test("the first order: the order, its work space, how to add crew, the crew; nothing of the role", () => {
  const b = briefing({ id: null }, [A("2", "working"), A("3", "blocked")], "build it", "MES");
  assert.deepEqual(b.split("\n"), ["[기함 지령] build it", "행성계: MES", "증원: 작업공간 정보가 없어 승무원을 추가하지 마십시오.", "승무원 (주소 · 이름 · 상태 · 하는 일):", "- t2 · n2 · working", "- t3 · n3 · blocked"]); // no space given: it must not add crew
  const h = briefing({ id: null }, [], "x", "MES", { space: "sp1", folder: "D:/w s" });
  assert.match(h, new RegExp(`최대 ${ADD_CAP}명`));
  assert.match(h, /hc run --bg --name <영문 소문자 이름> --cwd "D:\/w s" --label herdr\.space=sp1 claude '--allowedTools=Bash\(hc:\*\)' "<승무원에게 시킬 일>"/); // (its first task with the launch: a send to a starting one can be lost)
});

test("the role file (#46): short; orchestrate, and what it must know to talk to its crew and the carrier", () => {
  const t = readFileSync(new URL("../mods/hansol/flagship-role.md", import.meta.url), "utf8"); assert.ok(t.length <= 1200, String(t.length));
  for (const s of ["너는 이 행성계(작업공간)의 기함이다", "오케스트레이션을 활용", "네가 정한다", "$HC_TERMINAL_ID", "hc send <주소>", "hc wait <주소>", "hc read <주소>", "blocked", "AskUserQuestion", `hc label $HC_TERMINAL_ID ${PLAN_LABEL}<번호>=`, `hc label $HC_TERMINAL_ID ${DONE_LABEL}<번호>=1`, "회수(hc kill 후 hc rm)는 네가 추가한 승무원만 한다"]) assert.ok(t.includes(s), s);
  // a report made as it says is one the carrier takes
  const file = /통합-YYYYMMDD-HHMMSS-<짧은제목>\.md/.exec(t)[0].replace("YYYYMMDD-HHMMSS", "20261216-014500").replace("<짧은제목>", "짧은제목"), path = reportPath("D:/w", file); assert.ok(t.includes(REPORT_DIR + "/통합-")); assert.ok(isReportPath(path) && isUnified(path));
  const md = `${/# \[통합 보고\] <제목>/.exec(t)[0]}\n\n${/## 지령별 결과/.exec(t)[0]}\n| ${/표\((.*?)\)/.exec(t)[1]} |\n|---|---|---|---|\n| #7 | t2 | 고침 | 완료 |\n`; assert.equal(unifiedTitle(reportTitle(md, file)), "<제목>"); assert.deepEqual(reportGist(md).lines, ["#7 고침 · 완료"]);
});

test("2026-12-17 (#106) the crew's role: its own file, given by the command the flagship adds crew with", () => {
  const t = readFileSync(new URL("../mods/hansol/crew-role.md", import.meta.url), "utf8"); assert.ok(t.length <= 600, String(t.length)); for (const s of ["승무원이다", "네가 정한다", "서브에이전트", "hc get $HC_TERMINAL_ID --json 의 parent", "hc send <기함 주소>"]) assert.ok(t.includes(s), s);
  const b = briefing({ id: null }, [], "x", "MES", { space: "sp1", folder: "D:/w", crewRole: "C:/Users/a b/crew-role.md" }); assert.ok(b.includes(`claude '--allowedTools=Bash(hc:*)' --append-system-prompt-file "C:/Users/a b/crew-role.md" "<승무원에게 시킬 일>"`), b);
});

test("crew a flagship added (its children) join up to the cap; the rest are over it", () => {
  const kid = (n, parent = "f") => A(String(n), "idle", { parent_id: parent });
  const units = [A("f"), kid(1), kid(2), kid(3), kid(4), kid(5), kid(6, "other"), { id: "7", source: "claude", parent_id: "f" }];
  assert.deepEqual(crewOf("f", []), { added: [], over: [] });
  const two = crewOf("f", units.slice(0, 3));
  assert.deepEqual([two.added.map((a) => a.id), two.over.length], [["1", "2"], 0]);
  const all = crewOf("f", units);
  assert.deepEqual([all.added.map((a) => a.id), all.over.map((a) => a.id)], [["1", "2", "3", "4"], ["5"]]); // not another's child, not an unreachable one
  assert.deepEqual(crewOf(null, units), { added: [], over: [] });
});

test("a later order to a flagship on duty is the order alone; the crew only when it changed", () => {
  const p = orderPlan(fleet, new Set(["1", "2", "3"]), "1", "build it", "MES", ["t2", "t3"]);
  assert.equal(p.sends.length, 1);
  assert.equal(p.sends[0].address, "t1");
  assert.equal(p.sends[0].text, "[기함 지령] build it"); // no role text again
  assert.deepEqual(p.crew, ["t2", "t3"]); // not itself, not an unreachable one
  const q = orderPlan(fleet, new Set(["1", "2"]), "1", "more", "MES", ["t3"]);
  assert.equal(q.sends[0].text, "[기함 지령] more\n승무원 추가: t2 · n2\n승무원 제외: t3");
});

test("a flagship waiting for approval is held; a gone flagship falls back to the picks", () => {
  assert.deepEqual(orderPlan(fleet, new Set(), "3", "x", "S").held.map((a) => a.id), ["3"]);
  assert.deepEqual(orderPlan(fleet, new Set(["2"]), "gone", "x", "S").sends.map((s) => s.text), ["x"]);
});

test("a flagship alone is told to add crew for work it gives away", () => {
  assert.match(briefing(A("1"), [A("1")], "x", "S", { space: "sp1" }), /- 없음: 맡길 일이 있으면 증원하십시오$/); assert.match(briefing(A("1"), [A("1")], "x", "S"), /- 없음$/); // (no space known: it cannot add any)
});

test("an hc send that did not arrive: its exit code, or an answer saying it did not start", () => {
  assert.equal(sendFailed({ code: 0, stdout: '{"started":true,"status":"working"}' }), null); assert.equal(sendFailed({ code: 0, stdout: "" }), null);
  assert.ok(sendFailed({ code: 0, stdout: '{"started":false}' })); assert.equal(sendFailed({ code: 2, stderr: "blocked" }), "blocked");
});

test("an order goes as its text, line breaks as ⏎; only one over LONG_ORDER goes into a file (user 2026-12-12: no md for an ordinary order)", () => {
  const ms = new Date(2026, 11, 12, 5, 7, 9).getTime(), many = "[기함 지령] 첫 줄 지시\n둘째 줄\r\n셋째 줄";
  assert.equal(orderFile(many, "D:/w s/", ms), null); // many lines but short: sent as text
  assert.equal(oneLine(many), "[기함 지령] 첫 줄 지시 ⏎ 둘째 줄 ⏎ 셋째 줄");
  assert.equal(orderFile("x".repeat(LONG_ORDER), "D:/w", ms), null);
  assert.equal(orderFile(briefing({ id: null }, [], "build it", "S"), "D:/w", ms), null); // the launch briefing goes as text too
  const long = orderFile("가".repeat(LONG_ORDER + 1), "D:/w s/", ms);
  assert.deepEqual(long, { path: "D:/w s/.mosses/orders/20261212-050709.md", line: `[기함 지령] ${"가".repeat(80)} … 지령 전문: D:/w s/.mosses/orders/20261212-050709.md 를 읽고 수행` }); // the first line cut at 80
  assert.ok(!/\n/.test(orderFile("a\r\n" + "b".repeat(LONG_ORDER), "D:/w", ms).line));
  assert.equal(orderFile("가".repeat(LONG_ORDER + 1), null, ms), null); // no folder known: sent as text
  const [pc, pa] = ordersDirCommand("D:/w s/", true); assert.equal(pc, "powershell"); assert.match(pa[3], /New-Item -ItemType Directory -Force -Path 'D:\/w s\/\.mosses\/orders'.*'D:\/w s\/\.mosses\/\.gitignore'/);
  assert.deepEqual(ordersDirCommand("/h/w", false).slice(0, 1), ["sh"]); assert.deepEqual(ordersDirCommand("/h/w", false)[1].slice(-2), ["/h/w/.mosses/orders", "/h/w/.mosses/.gitignore"]);
});

test("an order already headed [기함 지령] (a sent line pasted back) is not headed again (2026-12-12: [기함 지령] [기함 지령] ... 지령 전문:)", () => {
  const pasted = "[기함 지령] [기함 지령] 서랍 이동 되나?  … 지령 전문: D:\\VBOX\\docker/.mosses/orders/20261212-065347.md 를 읽고 수행";
  assert.equal(bareOrder(pasted), "서랍 이동 되나?  … 지령 전문: D:\\VBOX\\docker/.mosses/orders/20261212-065347.md 를 읽고 수행");
  assert.equal(bareOrder("본문 [기함 지령] 가운데"), "본문 [기함 지령] 가운데"); // only the heads at the start
  const b = briefing({ id: null }, [], pasted, "S"), f = followUp([], pasted, null);
  for (const t of [b, f]) assert.ok(t.startsWith("[기함 지령] 서랍 이동 되나?"), t.slice(0, 80)); // the head once  const fl = orderFile("[기함 지령] " + pasted + "x".repeat(LONG_ORDER), "D:/w", 0).line; assert.equal((fl.match(/\[기함 지령\]/g) ?? []).length, 1);
});

test("a numbered order (2026-12-15): its number in the head; the head taken off again whatever its number", () => {
  const units = [{ id: "a", address: "t1", source: "app", status: "working", name: "n1" }], text = orderPlan(units, new Set(), "a", "build it", "S", [], 12).sends[0].text;
  assert.equal(text, "[기함 지령 #12] build it");
  assert.equal(bareOrder("[기함 지령 #12] [기함 지령] build it"), "build it"); assert.ok(orderFile("[기함 지령 #12] " + "x".repeat(LONG_ORDER), "D:/w", 0).line.startsWith("[기함 지령 #12] xxx"), "a long one keeps it too");
  const b = briefing({ id: null }, [], "build it", "S", null, 7); assert.ok(b.startsWith("[기함 지령 #7] build it\n"));
});
