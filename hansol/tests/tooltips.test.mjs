import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { world } from "./mosses-load.mjs";
import { TIP_W, tipFull, tipPath, tipText, tipW } from "../mods/hansol/mosses-model.js";

// 2026-12-15 (user): what the pointer shows over a thing was too long: two short lines at most.
const fits = (t) => { const l = t.split("\n"); return l.length <= 2 && l.every((x) => x && tipW(x) <= TIP_W + 1e-6); }, NAME = "마우스를 올리면 나오는 문구를 짧고 보기 좋게 정리하는 위성 이름", TASK = "D:/VBOX/아주/긴/경로/보고서.md 를 읽고 수행한 다음 결과를\n여러 줄로 정리해서 기함에 회신하는 긴 작업 제목";

test("a line is cut to fit, the state after a long name stays; a path keeps its end; a cut text goes over two lines", () => {
  assert.equal(tipText("t68", "누르면 터미널 열기"), "t68\n누르면 터미널 열기"); assert.equal(tipText("한 줄", "", null), "한 줄"); assert.equal(tipText("하나\n둘\n셋"), "하나\n둘");
  for (const t of [tipText([NAME, "작업 중"], TASK), tipText([NAME, NAME], NAME), tipText(TASK), tipFull(TASK), tipPath(TASK), tipFull("가".repeat(99)), tipPath("가".repeat(99))]) assert.ok(fits(t), t);
  const [a, b] = tipText([NAME, "작업 중"], TASK).split("\n"); assert.match(a, /^마우스.*… · 작업 중$/); assert.match(b, /…$/);
  const p = tipPath("D:/VBOX/Herdr-Hansol/hansol/mods/hansol/mosses-model.js"); assert.match(p, /^D:.*….*mosses-model\.js$/); assert.equal(tipPath("a/b.js"), "a/b.js");
  assert.equal(tipFull("짧은 이름"), "짧은 이름"); assert.equal(tipFull(NAME).replace("\n", " "), NAME, "nothing of it lost");
});

test("every one drawn (the cluster, a system, MAIN with its crew, orders and reports, the band, the board, a terminal's window) fits, with long names too; none of the fixed words is cut", async () => {
  for (const long of [false, true]) { const w = await world(), seen = new Map(), add = (draw) => { w.LOG.on = []; draw(); for (const e of w.LOG.on) if (e.tip != null) seen.set(String(e.id ?? e.tip).replace(/app:|\d+/g, ""), e.tip); w.LOG.on = null; }, P = "C:/r/.mosses/reports/통합-1.md", at = Date.now();
    try { const space = (s) => (long ? "아주 긴 이름이 들어온 작업 공간 " + s + " 그리고 그 뒤에 붙은 말" : s);
      for (const [i, a] of w.list.entries()) { a.island_title = a.space = space(a.space); if (long) { a.name = NAME + i; a.title = TASK; } else a.title = ""; } w.list[0].status = "working"; w.list[1].status = "done";
      w.SHARED.set("hansol.mzFlag", { "app:Alpha": w.list[0].id }); w.SHARED.set("hansol.mzOrders", { "app:Alpha": [{ at: at - 9, text: "끝난 일", mark: "done" }, { at: at - 5, text: "하는 일" }] }); w.SHARED.set("hansol.mzReports", { [P]: { sys: "app:Alpha", space: "Alpha", flag: "기함", at: at - 7, title: "[통합 보고] 첫째" } }); w.FILES.set(P, "본문"); w.SHARED.set("hansol.mzCrewOff", { "app:Alpha": [w.list[1].id] });
      const floor = () => add(() => w.part.mossesFloor(w.div(), w.list.map((a) => ({ ...a })), null, { width: 1500, height: 1000 }, false, w.cx)), step = async () => { await w.run(1); floor(); w.LOG.on = []; await w.run(1); for (const e of w.LOG.on) if (e.tip != null) seen.set(String(e.id ?? e.tip).replace(/app:|\d+/g, ""), e.tip); w.LOG.on = null; };
      await step(); for (const s of ["idle", "waiting", "sending"]) { w.part.mz.sending = s === "sending" ? 12 : 0; if (s === "waiting") w.part.mz.ordered = new Map([[w.list[0].id, { at: Date.now() }]]); await step(); } w.part.mz.sending = 0;
      w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha", crew: true }); w.SHARED.set("hansol.mzScreen", "carrier"); await step(); w.LOG.on = []; await w.run(0.5); w.LOG.on.find((e) => e.id === "mz-cv-past").click({}, { stop_propagation() {}, notify() {} }); w.LOG.on = null; await w.run(0.5); w.LOG.on = []; await w.run(0.5); for (const id of ["mz-cv-ot-o0", "mz-cv-ot-d0"]) w.LOG.on.find((e) => e.id === id).click({}, { stop_propagation() {}, notify() {} }); w.LOG.on = null; /* (#141: 보관 shows with an order's whole text) */ w.list[0].status = "blocked"; await step(); w.SHARED.set("hansol.mzCarrier", { sys: "app:Beta" }); await step(); w.SHARED.set("hansol.mzScreen", null);
      w.SHARED.set("hansol.mzView", { key: "app:Alpha" }); await step(); w.SHARED.set("hansol.mzView", { key: null }); w.SHARED.set("hansol.mzSysFold", { "app:Alpha": true }); await step();
      add(() => w.part.mzBand(w.list, { members: () => [w.list[0]], states: [{ key: "working", label: "작업 중", color: "#fff" }], caret: () => "", sw: null, win: null })); add(() => w.part.mzBoardView(w.list.map((a) => ({ ...a })), w.cx));
      add(() => w.part.mzStatusPanel()); w.PROPS.now = { address: "Alpha1", name: long ? NAME : "t1", overlay: "o1", width: 600, height: 400 }; add(() => w.terminalWindowHead()); add(() => w.terminalWindowGrip()); w.PROPS.now = {};
      for (const id of ["mz-carrier", "mz-cv-head", "mz-cv-close", "mz-cv-uc-Alpha", "mz-cv-ud-Alpha", "mz-cv-keep-o", "mz-cv-dkeep", "mz-cv-rok-", "mz-cv-rbig-", "mz-cv-newflag", "mz-cv-endflag", "mz-l-Beta", "mz-fh-Alpha", "mz-rep-badge", "hansol-color", "hansol-settings", "terminal-close", "terminal-save-default"]) assert.ok(seen.has(id), id + " was drawn: " + [...seen.keys()].join(" "));
      assert.ok(seen.size > 35, String(seen.size)); for (const [id, t] of seen) { assert.ok(fits(t), id + ": " + t); assert.ok(!/—|서랍|모함|CARRIER|RADAR|스테이지|눌러서/.test(t), id + ": " + t); if (!long) assert.ok(!t.includes("…"), id + " is cut: " + t); }
      assert.match(seen.get("mz-cv-endflag"), /기함 터미널 종료/); assert.match(seen.get("mz-carrier"), /^메인시스템 · /); assert.deepEqual(w.BAD, []); if (process.env.TIPS && !long) for (const [k, v] of seen) console.log("TIP", k, "|", v.replace("\n", " / "));
    } finally { w.end(); } }
});

// What is shown as it is (the whole of a text cut on the screen: a command to approve, a program's output, an error), and the guild hall's own.
const RAW = { "detail.js": ["w1", "askFull", "String(blk.text)", "String(blk.title)", "`id: "], "git-tree.js": ["g.msg.text"], "mosses.js": ["tip).on_hover"], "main.js": ['"대화 탭 사용 여부"', '"레이아웃 선택'], "office.js": ["a.model_label"], "rank.js": ["`${r.tier.name}"], "terminal-window.js": ["`작업공간: "], "ui.js": ["String(opts.tip)"] };
test("every .tooltip() goes through tipText, tipPath or tipFull; the words given to the buttons fit whole", () => {
  const dir = new URL("../mods/hansol/", import.meta.url), out = [], long = []; let n = 0;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) { const src = readFileSync(new URL(f, dir), "utf8");
    for (const m of src.matchAll(/\.tooltip\(/g)) { const a = src.slice(m.index + 9, m.index + 90); n++; if (!/^(\w+(\.\w+)? \? |inCrew \? |picked \? )?tip(Text|Path|Full)\(/.test(a) && !(RAW[f] ?? []).some((r) => a.startsWith(r))) out.push(f + ": " + a.slice(0, 60)); }
    for (const m of src.matchAll(/(?:tipText\(|tip: |gitTextBtn\("[^"]*", (?:"[^"]*"|`[^`]*`), |chipBtn\((?:"[^"]*"|`[^`]*`), "[^"]*", [^"]*?)"([^"]*)"/g)) for (const l of m[1].split("\\n")) if (tipW(l) > TIP_W) long.push(f + ": " + l); }
  assert.ok(n >= 60, String(n)); assert.deepEqual(out, []); // (2026-12-15 the drawer's report fold/unfold tooltip went with the unfolding) assert.deepEqual(long, []);
});
