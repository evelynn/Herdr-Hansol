import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadMosses, world } from "./mosses-load.mjs";

// 2026-12-17 (기함 지령 #129): orders by voice. What a sentence means, the link to py/voice.py, and the whole way to an order in the flagship.
async function voiceModule() {
  const d = mkdtempSync(join(tmpdir(), "mz-voice-")); const files = new Map(), S = new Map(), X = { runs: [], out: '{"ok":true}' }; globalThis.__v = { files, S, X };
  writeFileSync(join(d, "h.mjs"), `const { files, S, X } = globalThis.__v; export const appHome = () => "A", shared = (k) => S.get(k) ?? null, setShared = (k, v) => { S.set(k, v); return null; }, readTextFile = async (p) => files.get(p) ?? null,
    writeTextFile = async (p, t, was) => { if ((files.get(p) ?? null) !== was) throw new Error("stale"); files.set(p, t); }, exec = async (...a) => { X.runs.push(a); return { code: 0, stdout: X.out }; };`);
  writeFileSync(join(d, "v.mjs"), readFileSync(new URL("../mods/hansol/mz-voice.js", import.meta.url), "utf8").replace('from "herdr"', 'from "./h.mjs"'));
  const m = await import(pathToFileURL(join(d, "v.mjs")).href); rmSync(d, { recursive: true, force: true });
  return { ...m, files, S, X, ctl: () => JSON.parse(files.get("A/data/hansol-voice/ctl.json") ?? "null"), tell: (o) => files.set("A/data/hansol-voice/state.json", JSON.stringify(o)) };
}
const acts = (l) => l.map((a) => [a.act, a.i ?? a.text].filter((x) => x != null).join(":"));

test("a sentence -> what to do: the call, a number, the text, 실행", async () => {
  const { heard } = await voiceModule(), h = (text, chosen, wake) => acts(heard({ text, wake }, chosen));
  assert.deepEqual(h("", false, true), ["open"]); assert.deepEqual(h("1번 열어 줘.", false, true), ["open", "pick:1"]); assert.deepEqual(h("현황.", false, true), ["open", "status"]);
  for (const t of ["2번.", "2 번 작업 공간.", "이번 선택해줘"]) assert.deepEqual(h(t), ["pick:2"], t); assert.deepEqual(h("10번."), ["pick:10"]); assert.deepEqual(h("5 바."), ["pick:5"]); assert.deepEqual(h("일본 작업 공간", false, true), ["open", "pick:1"]); assert.deepEqual(h("일본 수출 화면을 고쳐줘"), ["add:일본 수출 화면을 고쳐줘"]);
  for (const [i, ts] of [[1, ["1", "일", "일번", "일본", "첫 번째", "한번"]], [2, ["이번", "이분", "2 분", "두번째 작업 공간", "2번으로 해줘"]], [3, ["삼본", "3", "세 번"]], [4, ["사번이요"]]]) for (const t of ts) assert.deepEqual(h(t), ["pick:" + i], t); for (const t of ["이번", "이번에", "이번 작업을", "일본", "한번"]) assert.deepEqual(h(t, true), ["add:" + t], "named already: " + t); for (const t of ["2번", "2번이요", "2번이요."]) assert.deepEqual(h(t, true), ["pick:2"], "another one, also after one was chosen: " + t);
  assert.deepEqual(h("2번 항목을 고쳐줘."), ["add:2번 항목을 고쳐줘."], "a number at the head is the text's own"); assert.deepEqual(h("출하 처리 화면을 고쳐줘. 1번 실행.", false, true), ["open", "add:출하 처리 화면을 고쳐줘.", "pick:1", "send"]);
  assert.deepEqual(h("2번 항목을 고쳐줘.", true), ["add:2번 항목을 고쳐줘."], "chosen already: a number in the text stays in the text"); for (const t of ["이번 주 배포를 정리해줘", "1번째 줄을 지워줘", "한번 확인해줘", "3분 안에 끝나게 고쳐줘", "1개 지워줘"]) assert.deepEqual(h(t), ["add:" + t], t);
  for (const t of ["실행", "실행.", "실행해!", "전송", "싫은 해.", "실 ing", "7은 해", "실행해줘", "시행", "신랭", "진행", "식행", "씰행", "일행", "설행", "신뢰", "전환"]) assert.deepEqual(h(t, true), ["send"], t); for (const t of ["실패", "실제", "실험", "시험", "신청", "설정", "시작", "전체", "전달", "저장해", "여행", "은행"]) assert.deepEqual(h(t, true), ["add:" + t], t); assert.deepEqual(h("취소."), ["clear"]); assert.deepEqual(h("그만"), ["rest"]); for (const t of ["음성 꺼 줘.", "음성", "음섬 거", "마이크거죠", "음성 종료"]) assert.deepEqual(h(t), ["off"], t); for (const t of ["마이크", "음성 인식 화면을 고쳐줘", "음성 꺼짐 표시를 고쳐줘"]) assert.deepEqual(h(t), ["add:" + t], t);
});

test("the numbers in English, as the recognizer writes them", async () => {
  const { heard, numSay } = await voiceModule(), h = (text, chosen, wake) => acts(heard({ text, wake }, chosen)); assert.deepEqual([numSay(2), numSay(11)], ["투번", "11번"]); for (const [i, ts] of [[1, ["1번", "일번", "원번"]], [2, ["2번", "이번", "투번", "two번"]], [3, ["3번", "삼번", "쓰리번"]]]) for (const t of ts) assert.deepEqual(h("버튼을 고쳐줘 " + t + " 실행"), ["add:버튼을 고쳐줘", "pick:" + i, "send"], "#141 user: both 1 2 3 and English: " + t);
  for (const [i, ts] of [[1, ["one", "원", "원본", "원번"]], [2, ["2", "투", "Two.", "두 번", "넘버2", "투번이요", "고노2", "권호2."]], [3, ["3리", "수리", "그리", "쓰리", "3리번", "3번"]], [4, ["4", "보", "포번"]], [5, ["5이브", "바이브"]], [6, ["싱스"]], [7, ["세 분", "7 분", "세븐"]], [9, ["9인"]], [10, ["텐"]]]) for (const t of ts) assert.deepEqual(h(t), ["pick:" + i], t);
  assert.deepEqual(h("2", false, true), ["open", "pick:2"], "모세스 투"); // #139 user: the order first, then the number, then 실행
  for (const [t, i] of [["투번 실행", 2], ["두 번 실행", 2], ["2번 실행", 2], ["투실랭", 2], ["3리번 실행해", 3], ["고노2 실행", 2], ["원번 시행", 1]]) for (const c of [false, true]) assert.deepEqual(h(t, c), ["pick:" + i, "send"], t);
  for (const t of ["로그인 오류 를 고쳐 줘 2번 실행", "로그인 오류 를 고쳐 줘 투번 실행해줘", "로그인 오류 를 고쳐 줘 두 번 실행"]) assert.deepEqual(h(t), ["add:로그인 오류 를 고쳐 줘", "pick:2", "send"], t); assert.deepEqual(h("로그인 오류를 고쳐줘 투번"), ["add:로그인 오류를 고쳐줘", "pick:2"]); assert.deepEqual(h("시험 결과 보고 2번 실행"), ["add:시험 결과 보고", "pick:2", "send"]);
  for (const t of ["테스트를 두 번 실행", "테스트를 2번 실행", "매일 두 번 실행", "한번 실행해줘", "이거 다시 한번 실행해줘", "2번 실행하면", "실행하고", "3번까지만 실행해", "1번 화면과 2번 화면을 고쳐줘", "투번 로그인 오류를 고쳐줘", "이번에", "이번 작업을"]) assert.deepEqual(h(t), ["add:" + t], t);
  assert.deepEqual(acts(heard({ text: "두 번 실행해줘" }, false, "테스트를")), ["add:두 번 실행해줘"]);
  for (const t of ["원본 파일을 지워줘", "두 번 저장되는 오류를 고쳐줘", "원 단위로 바꿔줘", "3 페이지를 고쳐줘", "2 개로 줄여줘", "포스트 화면을 고쳐줘", "원인을 찾아줘", "투입 화면을 고쳐줘", "2026 실적을 보여줘"]) assert.deepEqual(h(t), ["add:" + t], t);
  for (const t of ["원", "투번", "쓰리"]) assert.match(h(t, true)[0], /^pick:/, "another one after one was named: " + t); for (const t of ["그리", "수리", "원본", "고노2", "투 로그인 오류를 고쳐줘"]) assert.deepEqual(h(t, true), ["add:" + t], t);
});

test("실행 inside a sentence never sends it; right after its end it does", async () => {
  const { heard } = await voiceModule(), h = (t) => acts(heard({ text: t }, true));
  for (const t of ["내일 오전까지 테스트 실행 결과를 정리해줘.", "빌드하고, 실행해줘", "전부 다 실행해줘", "테스트를 실행", "서버를 실행해", "실행 파일을 지워줘", "취소 버튼을 고쳐줘", "작업 현황 화면을 고쳐줘", "고쳐줘. 실패", "보내줘", "지워줘", "취소해줘"]) assert.deepEqual(h(t), ["add:" + t], t);
  assert.deepEqual(h("오류가 나오게 해줘 실행."), ["add:오류가 나오게 해줘", "send"]); for (const t of ["실행해.", "실은해", "시행", "실행해줘"]) assert.deepEqual(h("정리해 주세요. " + t), ["add:정리해 주세요.", "send"], t);
  for (const was of ["테스트를", "빌드하고.", "테스트를 다시"]) assert.deepEqual(acts(heard({ text: "실행해" }, true, was)), ["add:실행해"], was); assert.deepEqual(acts(heard({ text: "실행" }, true, "테스트를")), ["send"], "the bare word always"); assert.deepEqual(acts(heard({ text: "실행해" }, true, "고쳐줘")), ["send"]); assert.deepEqual(acts(heard({ text: "취소" }, true, "테스트를")), ["clear"]);
  for (const t of ["", "  ", ".", "음", "네."]) assert.deepEqual(h(t), [], JSON.stringify(t));
});

test("what is said: no markdown, no links, cut short; the state in numbers", async () => {
  const { plainTalk, statusText } = await voiceModule();
  assert.equal(plainTalk("**완료** · [보고서](https://a.b/c) `x`"), "완료, 보고서 x"); const long = plainTalk("가나다 ".repeat(80)); assert.ok(long.length < 120 && long.endsWith("이하 생략"));
  assert.equal(statusText([{ title: "A", open: 0, ask: 0 }]), "진행 중인 지령이 없습니다."); assert.equal(statusText([{ title: "A", open: 2, ask: 0 }, { title: "B", open: 0, ask: 0 }, { title: "C", open: 1, ask: 1 }]), "진행 중 3건, 결정 필요 1건입니다. 원번 A, 진행 2건. 쓰리번 C, 진행 1건, 결정 필요 1건.");
});

test("the link: off at the start whatever was kept; a press starts the helper, its heartbeat goes on, what it heard comes once; a press again, an error, or silence turns it off", async () => {
  const real = Date.now; let t = 1800000000000; Date.now = () => t; try {
    const v = await voiceModule(), look = () => v.voiceLook("py", "voice.py"); v.S.set("hansol.mzVoice", { on: true, want: 5 }); v.voiceInit(); v.voiceToggle(); v.voiceAway(); assert.equal(await look(), null, "a press in another layout is for nothing"); t += 5; assert.equal(v.voiceNow().on, false); assert.equal(await look(), null); assert.equal(v.X.runs.length, 0, "off: nothing runs"); assert.equal(v.ctl(), null);
    t += 10; v.voiceToggle(); assert.equal((await look()).started, true); const tok = v.ctl().token; assert.deepEqual(v.X.runs, [["py", ["voice.py", "start", tok]]]); assert.deepEqual([v.ctl().on, v.ctl().at], [true, t]);
    t += 500; v.tell({ token: tok, at: t, ready: false, mode: "wait", events: [] }); await look(); assert.equal(v.voiceNow().mode, "load", "the models are being read: it hears already"); v.tell({ token: "old", at: t, ready: true, mode: "listen", events: [{ n: 1, text: "실행" }] }); assert.equal(await look(), null, "another start's state is not read");
    v.tell({ token: tok, at: t, ready: true, mode: "listen", hearing: true, events: [{ n: 1, text: "가" }, { n: 2, text: "나" }] }); let g = await look(); assert.deepEqual(g.events.map((e) => e.n), [1, 2]); assert.equal(g.hearing, true); assert.equal(v.voiceNow().mode, "listen"); assert.deepEqual((await look()).events, [], "once");
    v.voiceSay("보냅니다"); v.voiceRest(); await look(); assert.deepEqual(v.ctl().say, [{ n: 1, text: "보냅니다" }]); assert.equal(v.ctl().wait, 1);
    v.tell({ token: tok, at: t, ready: true, mode: "listen", error: "speak: x", events: [] }); assert.ok(await look()); assert.deepEqual([v.voiceNow().on, v.voiceNow().err], [true, "소리 내기 실패(듣기는 계속)"], "only its mouth failed");
    const at = v.ctl().at; t += 4000; v.tell({ token: tok, at: t, ready: true, mode: "wait", events: [] }); await look(); assert.equal(v.ctl().at, at + 4000, "the heartbeat");
    t += 10; v.voiceToggle(); assert.equal(await look(), null); assert.deepEqual([v.voiceNow().on, v.ctl().on, v.ctl().say], [false, false, []], "nothing said stays in the file");
    t += 10; v.voiceToggle(); await look(); assert.equal(v.ctl().on, true); v.voiceInit(); await new Promise((r) => setImmediate(r)); assert.deepEqual([v.voiceNow().on, v.ctl().on], [false, false], "the view made anew: the microphone is let go too"); assert.equal(await look(), null);
    for (const [bad, st, ms] of [["음성 오류: 마이크 없음", (tk) => ({ token: tk, at: t, error: "마이크 없음" }), 0], ["음성 프로그램이 멈춤", (tk) => ({ token: tk, at: t - 13000, ready: true }), 0], ["음성 프로그램이 응답하지 않음", () => ({ token: "x" }), 26000]]) { t += 100; v.voiceToggle(); await look(); t += ms; v.tell(st(v.ctl().token)); assert.equal(await look(), null); assert.deepEqual([v.voiceNow().on, v.voiceNow().err, v.ctl().on], [false, bad, false]); }
    v.X.out = 'x\n{"ok":false,"error":"setup"}'; t += 100; v.voiceToggle(); assert.equal(await look(), null); assert.match(v.voiceNow().err, /설치 필요/); assert.equal(v.voiceNow().on, false);
  } finally { Date.now = real; }
});

// The whole way: the helper's state file, the MAIN drawer, the order kept for the flagship, the helper's say list.
test("모세스 → 2번 → the text → 실행: an order to that work space's flagship alone; no number or no text: asked, nothing sent", async () => {
  const w = await world(); try {
    const said = () => JSON.parse(w.FILES.get(CTL)).say.map((s) => s.text), D = "data/hansol-voice", CTL = "/app/" + D + "/ctl.json", ST = CTL.replace("ctl", "state");
    const box = { v: "", value() { return this.v; }, set_value(t) { this.v = t; } }; Object.assign(w.part, { mzOrderIn: box, feed: { config: { python: "py", collector: "C:/m/py/collect.py" } }, mzDeliver() {} }); w.HC.look = async () => ({ code: 0, stdout: '{"ok":true}' });
    w.SHARED.set("hansol.mzFlag", { "app:Alpha": w.list[0].id, "app:Beta": w.list[3].id }); w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha" });
    let n = 0; const events = [], go = async (text, wake) => { if (text != null) events.push({ n: ++n, wake: !!wake, text }); w.tick(400); w.FILES.set(ST, JSON.stringify({ token: JSON.parse(w.FILES.get(CTL) ?? "{}").token, at: Date.now(), ready: true, mode: "listen", hearing: false, events })); await w.part.mzVoice(w.cx); await w.part.mzVoice(w.cx); }, NOTE = / \(음성으로 받아 적은 지령\. .*해석해 처리하고, .*\)$/, orders = () => Object.entries(w.SHARED.get("hansol.mzOrders") ?? {}).flatMap(([k, os]) => os.map((o) => { assert.match(o.text, NOTE, "told that it was heard"); assert.match(o.sent.body ?? o.text, /해석해 처리/); return [k, o.text.replace(NOTE, "")]; }));
    w.voiceInit(); w.voiceToggle(); await go(null); assert.equal(w.SHARED.get("hansol.mzVoice").on, true);
    await go("", true); assert.equal(w.SHARED.get("hansol.mzScreen"), "carrier", "MAIN is open"); assert.deepEqual(said(), [], "nothing said: it would not hear the order meanwhile (voice.py's chime answers)");
    await go("실행"); assert.match(said().at(-1), /보낼 내용이 없습니다/); await go("출하 화면을 고쳐줘."); await go("실행."); assert.match(said().at(-1), /번호를 말해/); assert.deepEqual(orders(), [], "no number: not sent to the one that was open"); assert.equal(box.v, "출하 화면을 고쳐줘.");
    await go("7번"); assert.match(said().at(-1), /세븐번은 없습니다/); await go("2번"); assert.equal(w.SHARED.get("hansol.mzCarrier").sys, "app:Beta"); await go("시험도 해줘."); assert.equal(box.v, "출하 화면을 고쳐줘. 시험도 해줘."); await go("실행");
    assert.deepEqual(orders(), [["app:Beta", "출하 화면을 고쳐줘. 시험도 해줘."]]); assert.equal(box.v, ""); assert.match(said().at(-1), /투번 Beta에 보냅니다/);
    await go("로그인 오류를 고쳐줘. 2번 실행."); assert.equal(orders().length, 2, "the next order names its own work space"); assert.equal(orders()[1][1], "로그인 오류를 고쳐줘."); await go("또 하나"); await go("실행"); assert.equal(orders().length, 2); assert.match(said().at(-1), /번호를 말해/); await go("취소"); await go("지울 글"); await go("취소"); assert.equal(box.v, ""); w.part.mzKeep(w.cx); await go("현황"); assert.match(said().at(-1), /진행 중 2건, 결정 필요 0건입니다. 투번 Beta/);
    await go("", true); await go("첫째 줄"); w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha" }); await go("실행"); assert.equal(orders().length, 3, "a row pressed by hand counts as chosen"); assert.deepEqual(orders()[2], ["app:Alpha", "첫째 줄"]);
    await go("첫 일을 해줘. 1번 실행.", true); assert.deepEqual(orders().at(-1), ["app:Alpha", "첫 일을 해줘."], "all in one breath"); w.SHARED.set("hansol.mzCarrier", { sys: "app:Beta" }); await go("둘째 일을 해줘.", true); await go("원번 실행"); assert.deepEqual(orders().at(-1), ["app:Alpha", "둘째 일을 해줘."]);
    const many = orders().length; box.v = "쓰다 만 글"; await go("2번", true); await go("고쳐줘. 실행."); assert.equal(orders().length, many, "a draft that was there: asked first"); assert.match(said().at(-1), /적어 둔 글/); await go("실행"); assert.deepEqual([orders().length, orders().filter(([k]) => k === "app:Beta").at(-1)[1]], [many + 1, "쓰다 만 글 고쳐줘."]);
    { const put = (st) => w.SHARED.set("hansol.mzOrders", Object.fromEntries(Object.entries(w.SHARED.get("hansol.mzOrders")).map(([k, os]) => [k, os.map((o) => ({ ...o, sent: { ...o.sent, st, n: 1 } }))]))), lost = () => w.part.mzV.news.concat(said()).filter((t) => /전달 실패/.test(t)).length; put("retry"); for (let i = 0; i < 12; i++) await go(null); assert.equal(lost(), 0, "sent again: not lost yet"); put("failed"); for (let i = 0; i < 12; i++) await go(null); assert.ok(lost() > 0); for (let i = 0; i < 150; i++) await go(null); }
    w.SHARED.set("hansol.mzOrders", { ...w.SHARED.get("hansol.mzOrders"), "app:Beta": w.SHARED.get("hansol.mzOrders")["app:Beta"].map((o) => ({ ...o, endAt: Date.now() })) }); const before = said().length; for (let i = 0; i < 200; i++) { if (i % 5 === 0) w.part.mzKeep(w.cx); await go(null); } assert.ok(said().some((t) => /Beta, 지령 \d+번 끝남/.test(t)), said().join(" / ")); assert.ok(before);
    assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("MAIN and the band show it: a button when off; the state, the numbers and the words to say when on; the reason when it failed", async () => {
  const w = await world(); try { w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha" }); w.SHARED.set("hansol.mzScreen", "carrier"); const draw = async () => { w.LOG.on = []; await w.run(0.5); const e = w.LOG.on; w.LOG.on = null; return e; }, text = (e) => e.flatMap((r) => r.text).join("\n");
    let e = await draw(); assert.ok(e.find((r) => r.id === "mz-cv-mic").click); assert.match(text(e), /음성 켜기/); const nums = () => [0, 1].map((i) => e.find((r) => r.id === `mz-cv-no-${i}`).text[0]); assert.deepEqual(nums(), ["1", "2"], "#141 user: shown as 1 2 3");
    w.SHARED.set("hansol.mzVoice", { on: true, mode: "wait" }); e = await draw(); assert.match(text(e), /"모세스" 대기/); assert.deepEqual(nums(), ["1", "2"]);
    w.SHARED.set("hansol.mzVoice", { on: true, mode: "load" }); assert.match(text(await draw()), /듣기 시작[\s\S]*지금 불러도/); w.SHARED.set("hansol.mzVoice", { on: true, mode: "listen" }); assert.match(text(await draw()), /듣는 중[\s\S]*실행/); w.SHARED.set("hansol.mzVoice", { on: true, mode: "wait", miss: "무세" }); assert.match(text(await draw()), /들은 말: 무세/); w.SHARED.set("hansol.mzVoice", { on: true, mode: "wait", quiet: true }); assert.match(text(await draw()), /들린 소리 없음/); w.SHARED.set("hansol.mzVoice", { on: false, err: "마이크 없음" }); assert.match(text(await draw()), /마이크 없음/);
    const x = { members: () => [], states: [], caret: () => "", sw: null, win: null }; w.LOG.on = []; w.part.mzBand(w.list, x); assert.ok(w.LOG.on.find((r) => r.id === "mz-voice").click); w.LOG.on = null; assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});
