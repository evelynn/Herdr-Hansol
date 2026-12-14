import { test } from "node:test";
import assert from "node:assert/strict";
import { orderPlan, briefing, reachable, crewOf, ADD_CAP, orderFile, ordersDirCommand, LONG_ORDER, oneLine, bareOrder, followUp } from "../mods/hansol/mz-command.js";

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

test("the briefing (launch, once) gives the role, the crew and how they answer", () => {
  const b = briefing({ id: null }, [A("2", "working"), A("3", "blocked")], "build it", "MES");
  assert.match(b, /^\[기함 지령\] build it\n/);
  assert.match(b, /"MES"의 기함/);
  assert.match(b, /- t2 · n2 · working/);
  assert.match(b, /하위 작업으로 분해/);
  assert.match(b, /처음 지시할 때만 회신 방법/); // not a tail on every order to the crew
  assert.match(b, /이번 한 번만/);
  assert.match(b, /\.mosses\/reports\//); // where its md report goes (the carrier's report window)
  assert.doesNotMatch(b, /서브에이전트를 새로 만들지 말고|위 목록 밖/);
  assert.match(b, /증원: 작업공간 정보가 없어/); // no space given: it must not add crew
  const h = briefing({ id: null }, [], "x", "MES", { space: "sp1", folder: "D:/w s" });
  assert.match(h, new RegExp(`최대 ${ADD_CAP}명`));
  assert.match(h, /hc run --bg --name <영문 소문자 이름> --cwd "D:\/w s" --label herdr\.space=sp1 claude --allowedTools=Bash\(hc:\*\)/);
  for (const t of [b, h]) { // W2 (docs/mosses-fleet.md): ask first, one report at the end, tidy the crew only with the person's approval
    assert.match(t, /착수 전 점검: 해석이 여럿이거나 완료 기준·필요한 값이 없으면 분배 전에 질문을 한 번에 모아 질문 도구\(AskUserQuestion\)/);
    assert.match(t, /진행 중에는 보고서를 쓰지 않음\. 받은 지령이 모두 끝났을 때 통합 보고서 1장을 \.mosses\/reports\/통합-YYYYMMDD-HHMMSS-<짧은제목>\.md/); // (W1 t6w: the carrier lists the files named 통합-)
    assert.match(t, /첫 줄 # \[통합 보고\] <제목>, 이어서 ## 지령별 결과\(표: 지령 \| 담당 위성 \| 결과 \| 상태\) · ## 사용자 결정 사항 · ## 남은 위험/);
    assert.match(t, /회수 후보\(직접 추가한 위성만\)·초기화 후보·대기 유지\(다음 작업에 쓸 맥락 보유\)로 나눠 질문 도구로 승인을 받고, 승인된 것만 실행/);
    assert.match(t, /회수 = hc kill <주소> 후 hc rm <주소>/);
    assert.match(t, /초기화 = 일이 멈춘 뒤 MSYS_NO_PATHCONV=1 hc keys <주소> \/ c l e a r enter/); // (2026-12-12 checked: hc send wraps it in <hc> tags, Git Bash turns "/clear" into a path)
    assert.match(t, /대기 유지 = hc label <주소> mz\.keep=1/);
    assert.match(t, /서브에이전트·셸을 써도 됨/); // the crew may use their own subagents and shells
    assert.match(t, /앞서 맡긴 일의 후속·수정·결함은 그 일을 했던 승무원\(같은 파일·같은 기능 담당\)에게 맡기고, 그 승무원이 없어졌을 때만 다른 승무원에게\. 단, 담당이 이미 일하는 중이면 파일이 겹치지 않는 일.*바로 맡기고, 같은 파일을 고쳐야 하는 일만 담당에게 순서대로 맡김/); // (user 2026-12-12: related work to the related crew; 2026-12-15: it is busy and the files differ, a new one starts at once)
    assert.equal(t.match(/통합 보고서/g).length, 2); // said once (the report line, and the tidy-up after it): no repeats
  }
  assert.doesNotMatch(h, /서브에이전트처럼 hc kill/); // (the old tidy-up without approval is gone)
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

test("a flagship alone is told to do the work itself", () => {
  assert.match(briefing(A("1"), [A("1")], "x", "S"), /- 없음: 직접 처리하십시오/);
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
  for (const t of [b, f]) assert.ok(t.startsWith("[기함 지령] 서랍 이동 되나?"), t.slice(0, 80)); // the head once (the briefing's role text names it again further down)
  const fl = orderFile("[기함 지령] " + pasted + "x".repeat(LONG_ORDER), "D:/w", 0).line; assert.equal((fl.match(/\[기함 지령\]/g) ?? []).length, 1);
});

test("a numbered order (2026-12-15): its number in the head, how to say it is done once to a flagship not told yet; the head taken off again whatever its number", () => {
  const units = [{ id: "a", address: "t1", source: "app", status: "working", name: "n1" }], send = (tell) => orderPlan(units, new Set(), "a", "build it", "S", [], 12, tell).sends[0].text;
  assert.equal(send(false), "[기함 지령 #12] build it"); const t = send(true).split("\n"); assert.equal(t[0], "[기함 지령 #12] build it"); assert.equal(t.length, 2); assert.ok(t[1].includes("hc label t1 mz.done.12=1"), t[1]);
  assert.equal(bareOrder("[기함 지령 #12] [기함 지령] build it"), "build it"); assert.ok(orderFile("[기함 지령 #12] " + "x".repeat(LONG_ORDER), "D:/w", 0).line.startsWith("[기함 지령 #12] xxx"), "a long one keeps it too");
  const b = briefing({ id: null }, [], "build it", "S", null, 7); assert.ok(b.startsWith("[기함 지령 #7] build it\n")); assert.ok(b.includes("hc label <기함 주소> mz.done.<번호>=1"));
});
