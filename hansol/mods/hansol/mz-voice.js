// hansol MOSSES (2026-12-17, 기함 지령 #129): orders by voice. py/voice.py is the ears and the mouth (its own process: microphone, SenseVoice, Windows' Korean voice, all on this PC);
// here is what a sentence means and the link to it. Two files in data/hansol-voice: ctl.json (ours: on, what to say) and state.json (its: the mode, what it heard).
// It hears only while ctl.json says on and is fresh (15 s): the App closed or loaded again lets the microphone go.
// Shared "hansol.mzVoice" { want: a press on the button (its time), on, mode: start | load (it hears already, the models are being read) | wait | listen, speaking, err, mic: its name, quiet: no sound has come from it, miss: a short sentence not taken for the call }: what every copy of the mod draws.
// Pure: heard, statusText, plainTalk. Test: tests/mz_voice.test.mjs. Design: docs/mosses-voice.md.
import { appHome, exec, readTextFile, setShared, shared, writeTextFile } from "herdr";

const KEY = "hansol.mzVoice", BEAT_MS = 4000, START_MS = 25000, STALE_MS = 12000, SAY_MAX = 110;

// ---- what a sentence means
const bare = (t) => String(t ?? "").toLowerCase().replace(/[\s.,!?~·…"'。，、！？]/g, "");
const WORDS = { // a whole sentence of its own, as SenseVoice writes it (the misheard ones: measured with the PC's voice, docs/mosses-voice.md; what only sounds like a send word is one too: likeSend). Not how a sentence ends, "…" "지워줘": a breath in the middle of it would clear it
  send: ["실행", "실행해", "실행해줘", "실행하자", "실행해주세요", "전송", "전송해", "신랭", "실대", "실은해", "싫은해", "실을해", "실응해", "7은해", "7해", "신뢰", "전환"],
  clear: ["취소", "취소해"],
  status: ["현황", "현황알려줘", "현황말해줘", "현황은", "상태알려줘", "작업현황", "작업현황알려줘", "현환", "현화"],
  rest: ["그만", "그만해", "대기", "대기해", "금만", "금란", "금난", "금간", "순만"],
};
const ACT = new Map(Object.entries(WORDS).flatMap(([act, ws]) => ws.map((w) => [w, act])));
// 2026-12-17 (#134 user: "실행도 비슷하면 실행"): a short sentence that sounds like a send word is one. Near sounds count as one letter; nearer to a word of ELSE: not.
const ON = "k,k,n,t,t,l,m,p,p,s,s,,s,s,s,k,t,p,h".split(","), VO = "aeaeoeoeuaeeuuoeiuuii", CO = ",k,k,k,n,n,n,t,l,l,l,l,l,l,l,l,m,p,p,t,t,N,t,t,k,t,p,".split(","), DIGIT = "공일이삼사오육칠팔구";
const sound = (t) => [...bare(t).replace(/\d/g, (d) => DIGIT[d]).replace(/ing/g, "잉")].map((c) => { const n = c.charCodeAt(0) - 0xac00; return n < 0 || n > 11171 ? c : ON[Math.floor(n / 588)] + VO[Math.floor(n / 28) % 21] + CO[n % 28]; }).join("");
const far = (a, b) => { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const was = row; row = [i]; for (let j = 1; j <= b.length; j++) row[j] = Math.min(was[j] + 1, row[j - 1] + 1, was[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); } return row[b.length] / Math.max(a.length, b.length, 1); };
const ELSE = ["실패", "실제", "실수", "시험", "신청", "설명", "수행", "설정", "일정", "취소", "실험", "현황"].map(sound), SENDS = ["실행", "실행해", "실행해줘", "실행하자"].map(sound), nearest = (s, ws) => Math.min(...ws.map((w) => far(s, w)));
const likeSend = (t) => { const b = bare(t), s = sound(t); if (b.length < 2 || b.length > 7 || /[면고는은를을서]$/.test(b)) return false; const d = nearest(s, SENDS); return d < 0.35 && d < nearest(s, ELSE); };
const OFF = /^(음[성섬]|(음[성섬]|마이크)(꺼|거|끄기|종료)(줘|죠|해|력)?)$/; // 음성 꺼 (heard as 음성, 음섬 거, 마이크거죠)
const KNUM = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10 }, num = (t) => KNUM[t] ?? Number(t);
const PICK = /^(?:(\d{1,2})(?:번|본|바|버|en)|([일삼사오육칠팔구십]|이(?=번(?:작업|공간|기함|으로|을)*(?:열|선택|이동)))번|(일)본(?=작업|공간|열|선택))(작업공간|작업공|작업|공간|기함)?(으로|에|을)?(열어|열기|선택|이동)?(해|해줘|줘)?(이요|요)?$/;
const PICK_FREE = /^(?:(\d{1,2})(?:번|본|분|반|벌|범|버|바|en|은|안)?|([일이삼사오육칠팔구십])(?:번|본|분|반|벌|범|버)|([일삼사육칠팔구십])|(하나|첫번|한번)|(둘|두번)|(셋|세번)|(넷|네번)|(다섯번?))(?:째)?(?:이요|요|에|으로|을|작업|공간|기함|열어|열기|선택|이동|해|줘|주세요)*$/; // #134 user: "번호만 맞으면 됨". While none is named yet: whatever is only a number
// #137 user: the numbers in English (원 · 투 · 쓰리; "2번에" was heard as "이번에"). As the recognizer writes each (measured); the first of a line is what is said (shown: 1 2 3, #141 user; both are taken).
const EN = ["원 one", "투 two 툴", "쓰리 three 스리 수리 3리 그리 트리 드리", "포 four 보", "파이브 five 바이브 5이브", "식스 six 싱스", "세븐 seven 세분", "에잇 eight 에이트", "나인 nine 9인", "텐 ten"].map((l) => l.split(" "));
const TAIL = "(?:번|본)?(?:이요|요|에|으로|을|작업|공간|기함|열어|열기|선택|이동|해|줘|주세요)*", EN_ALONE = EN.map((l) => new RegExp(`^(?:${l.join("|")})${TAIL}$`)), EN_SURE = EN.map((l) => new RegExp(`^(?:${l[0]}|${l[1]})번?(?:이요|요)?$`));
export const numSay = (i) => (EN[i - 1]?.[0] ?? i) + "번";
/** The number a whole sentence is, or null. chosen: one is named already, so only a clear one counts. */
const numberIn = (b, chosen) => { if (/^이번(?:에|을|으로|작업)$|^이번작업을$/.test(b)) return null; const i = (chosen ? EN_SURE : EN_ALONE).findIndex((r) => r.test(b)); if (i >= 0) return i + 1; const p = PICK.exec(b); if (p) return num(p[1] ?? p[2] ?? p[3]); const n = chosen ? null : PICK_FREE.exec(b), z = chosen ? null : /^\D{1,4}(\d{1,2})$/.exec(b); return z ? Number(z[1]) /* "번호 2" heard as "고노2" */ : !n ? null : n[1] ? Number(n[1]) : n[2] || n[3] ? KNUM[n[2] ?? n[3]] : [4, 5, 6, 7, 8].findIndex((k) => n[k]) + 1; };
const HALF = /(을|를|(?<!보)고|서|까지|다시)[\s.,!?]*$/; // a text that stops in the middle of a sentence: "테스트를" "실행해" goes on with it
const THEN_SEND = /^(.*(?:줘|세요|[.!?]))\s*([^.!?]+)[\s.!]*$/s;
// 2026-12-17 (#139 user): the whole order first, then the number, then 실행. A number at the head of a text is the text's own ("2번 항목을 고쳐줘").
const isSend = (b) => ACT.get(b) === "send" || likeSend(b), ENDED = /(줘|세요|것|도록|자|해|다|요|까|[.!?])\s*$/;
/** "투번 실행" (b, bare) -> 2, or null. Not "한번 실행해줘". */
const numberSend = (b) => { for (let k = Math.min(4, b.length - 2); k > 0; k--) { const p = b.slice(0, k), i = p === "한번" || !isSend(b.slice(k)) ? null : numberIn(p, false); if (i != null) return i; } return null; };
/** "… 고쳐줘 투번 실행", "… 고쳐줘 투번" -> { body, i, send } or null. "테스트를 두 번 실행" is text. */
const tailNumber = (text) => { const ws = text.split(" "); for (let k = 1; k <= 4 && k < ws.length; k++) { const body = ws.slice(0, -k).join(" "), b = bare(ws.slice(-k).join("")), i = numberSend(b);
  if (i != null) return (/^[두세네]번/.test(b) ? ENDED.test(body) : !HALF.test(body)) ? { body, i, send: true } : null;
  if (/번$/.test(b) && b !== "한번" && b !== "이번" && ENDED.test(body) && numberIn(b, false) != null) return { body, i: numberIn(b, false), send: false }; } return null; };

/** One sentence -> what to do, in order: [{ act: open | pick | add | send | clear | status | rest | off, i, text }].
 *  e: { wake: it began with "모세스" (text: the rest of it), text }; chosen: a work space has been named since it was called, or since the last order; was: the text so far. */
export function heard(e, chosen = false, was = "") {
  const text = String(e?.text ?? "").replace(/\s+/g, " ").trim(), b = bare(text), more = /[가-힣a-z0-9]/.test(b) && (b.length > 1 || numberIn(b, chosen) != null) ? meaning(text, b, chosen, was) : [];
  return e?.wake ? [{ act: "open", more: more.length > 0 }, ...more] : more;
}
function meaning(text, b, chosen, was) {
  const goesOn = /[해줘자]$/.test(b) && HALF.test(was), both = goesOn ? null : numberSend(b); if (both != null) return [{ act: "pick", i: both }, { act: "send" }];
  const act = ACT.get(b) ?? (likeSend(text) ? "send" : null), n = numberIn(b, chosen); if (act && !(act === "send" && goesOn)) return [{ act }];
  if (n != null) return [{ act: "pick", i: n }];
  if (OFF.test(b)) return [{ act: "off" }];
  const t = tailNumber(text); if (t) return [{ act: "add", text: t.body }, { act: "pick", i: t.i }, ...(t.send ? [{ act: "send" }] : [])];
  const s = THEN_SEND.exec(text), body = s && isSend(bare(s[2])) ? s[1].trim() : ""; if (bare(body)) return [{ act: "add", text: body }, { act: "send" }];
  return [{ act: "add", text }];
}

/** #138 user: "음성으로 전달받은 명령은 해석해서 처리". Goes after an order given by voice. */
export const HEARD_NOTE = " (음성으로 받아 적은 지령. 잘못 적힌 낱말은 문맥으로 해석해 처리하고, 뜻이 갈리면 먼저 확인)";

// ---- what is said
/** A text for the voice: no markdown, links, paths' slashes or marks read out; its first SAY_MAX letters. */
export function plainTalk(t) {
  const s = String(t ?? "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[`*_#>|\[\]{}<>]/g, " ").replace(/\s*[·→]\s*/g, ", ").replace(/\s+/g, " ").trim();
  return s.length > SAY_MAX ? s.slice(0, SAY_MAX).replace(/\s+\S*$/, "") + " 이하 생략" : s;
}
/** rows: [{ title, open, ask }] in the numbers' order. */
export function statusText(rows) {
  const busy = rows.map((r, i) => ({ ...r, i: i + 1 })).filter((r) => r.open || r.ask), sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  if (!busy.length) return "진행 중인 지령이 없습니다.";
  return `진행 중 ${sum("open")}건, 결정 필요 ${sum("ask")}건입니다. ` + busy.map((r) => `${numSay(r.i)} ${r.title}, ${[r.open && `진행 ${r.open}건`, r.ask && `결정 필요 ${r.ask}건`].filter(Boolean).join(", ")}.`).join(" ");
}

// ---- the link to py/voice.py (the office copy's timer alone: mosses.js mzVoice)
const LINK = { want: undefined, on: false, token: null, at: 0, beat: 0, seen: 0, n: 0, wait: 0, say: [], dirty: false, busy: false };
const dir = () => `${appHome()}/data/hansol-voice`, show = (o) => { const was = shared(KEY) ?? {}, next = { ...was, ...o }; if (JSON.stringify(was) !== JSON.stringify(next)) setShared(KEY, next); };
export const voiceNow = () => shared(KEY) ?? {};
/** The button, the key and "hansol.voice". */
export const voiceToggle = () => setShared(KEY, { ...voiceNow(), want: Date.now() });
/** At the mod's start: off, whatever it was when the App closed. */
export const voiceInit = () => { LINK.want = voiceNow().want; if (LINK.on) voiceOff(); show({ on: false, mode: null, quiet: false, miss: null, speaking: false, err: null }); };
/** Another layout than MOSSES: off, and a press there is for nothing (it turned the microphone on at the next MOSSES). */
export const voiceAway = () => { LINK.want = voiceNow().want; if (LINK.on) return voiceOff(); };
export const voiceSay = (t) => { const text = plainTalk(t); if (!LINK.on || !text) return; LINK.say = [...LINK.say, { n: ++LINK.n, text }].slice(-8); LINK.dirty = true; };
export const voiceRest = () => { LINK.wait++; LINK.dirty = true; };

async function control() {
  LINK.beat = Date.now(); LINK.dirty = false; const path = dir() + "/ctl.json";
  await writeTextFile(path, JSON.stringify({ token: LINK.token, at: LINK.beat, on: LINK.on, wait: LINK.wait, say: LINK.say }), await readTextFile(path));
}
export async function voiceOff(err = null) { LINK.on = false; LINK.say = []; show({ on: false, mode: null, quiet: false, miss: null, speaking: false, err }); try { await control(); } catch {} } // (a write that fails: the old one goes stale, the helper stops by itself)
async function start(python, script) {
  const now = Date.now(); Object.assign(LINK, { on: true, token: String(now), at: now, seen: 0, n: 0, wait: 0, say: [], dirty: false }); show({ on: true, mode: "start", quiet: false, miss: null, speaking: false, err: null });
  try { await control(); const r = await exec(python, [script, "start", LINK.token]), o = JSON.parse(String(r.stdout ?? "").trim().split(/\r?\n/).pop() || "{}");
    if (!o.ok) await voiceOff(o.error === "setup" ? "음성 프로그램 설치 필요 (py/voice.py setup)" : String(o.error ?? "음성 프로그램을 켜지 못함").slice(0, 80)); }
  catch (e) { await voiceOff(`음성 프로그램을 켜지 못함: ${String(e?.message ?? e).slice(0, 60)}`); }
}
/** One look: a press carried out, the heartbeat and what is to be said written, what it heard read. -> { events, started, hearing } or null (off, or the last look still going). */
export async function voiceLook(python, script) {
  const want = voiceNow().want; if (LINK.busy || (want === LINK.want && !LINK.on)) return null;
  LINK.busy = true;
  try {
    if (want !== LINK.want) { LINK.want = want; if (LINK.on) { await voiceOff(); return null; } await start(python, script); return LINK.on ? { events: [], started: true, hearing: false } : null; }
    const now = Date.now(); if (LINK.dirty || now - LINK.beat >= BEAT_MS) await control();
    let st = null; try { st = JSON.parse(await readTextFile(dir() + "/state.json") ?? "null"); } catch {} // (half a file: the next look)
    if (st?.token !== LINK.token) { if (now - LINK.at > START_MS) await voiceOff("음성 프로그램이 응답하지 않음"); return null; }
    if ((st.error && !st.ready) || now - st.at > STALE_MS) { await voiceOff(st.error ? `음성 오류: ${String(st.error).slice(0, 80)}` : "음성 프로그램이 멈춤"); return null; }
    show({ mic: st.mic ?? null, quiet: !!st.quiet, miss: st.miss ?? null, mode: st.ready ? st.mode : "load", speaking: !!st.speaking, err: st.error ? "소리 내기 실패(듣기는 계속)" : null }); // (only its mouth failed: it goes on hearing)
    const events = (st.events ?? []).filter((e) => e.n > LINK.seen); if (events.length) LINK.seen = events.at(-1).n;
    return { events, started: false, hearing: !!st.hearing };
  } catch (e) { if (Date.now() - LINK.beat > STALE_MS) await voiceOff(`음성 연결이 끊김: ${String(e?.message ?? e).slice(0, 60)}`); return null; }
  finally { LINK.busy = false; }
}
