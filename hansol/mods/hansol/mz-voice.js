// hansol MOSSES (2026-12-17, 기함 지령 #129): orders by voice. py/voice.py is the ears and the mouth (its own process: microphone, SenseVoice, Windows' Korean voice, all on this PC);
// here is what a sentence means and the link to it. Two files in data/hansol-voice: ctl.json (ours: on, what to say) and state.json (its: the mode, what it heard).
// It hears only while ctl.json says on and is fresh (15 s): the App closed or loaded again lets the microphone go.
// Shared "hansol.mzVoice" { want: a press on the button (its time), on, mode: start | wait | listen, speaking, err }: what every copy of the mod draws.
// Pure: heard, statusText, plainTalk. Test: tests/mz_voice.test.mjs. Design: docs/mosses-voice.md.
import { appHome, exec, readTextFile, setShared, shared, writeTextFile } from "herdr";

const KEY = "hansol.mzVoice", BEAT_MS = 4000, START_MS = 25000, STALE_MS = 12000, SAY_MAX = 110;

// ---- what a sentence means
const bare = (t) => String(t ?? "").toLowerCase().replace(/[\s.,!?~·…"'。，、！？]/g, "");
const WORDS = { // a whole sentence of its own, as SenseVoice writes it (the misheard ones: measured with the PC's voice, docs/mosses-voice.md; not those that are words of their own, "신뢰", "전환": one missed is said again, one sent by mistake is not taken back. Nor how a sentence ends, "…" "실행해줘", "…" "지워줘": a breath in the middle of it would send or clear it)
  send: ["실행", "실행해", "전송", "전송해", "시행", "시행해", "실행이", "실ing", "실대", "신랭", "싫은해", "실은해", "실을해", "실응해", "7은해", "7해"],
  clear: ["취소", "취소해"],
  status: ["현황", "현황알려줘", "현황말해줘", "현황은", "상태알려줘", "작업현황", "작업현황알려줘", "현환", "현화"],
  rest: ["그만", "그만해", "대기", "대기해", "금만", "금란", "금난", "금간", "순만"],
};
const ACT = new Map(Object.entries(WORDS).flatMap(([act, ws]) => ws.map((w) => [w, act])));
const OFF = /^(음[성섬]|(음[성섬]|마이크)(꺼|거|끄기|종료)(줘|죠|해|력)?)$/; // 음성 꺼 (heard as 음성, 음섬 거, 마이크거죠)
const KNUM = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10 }, num = (t) => KNUM[t] ?? Number(t);
const PICK = /^(?:(\d{1,2})(?:번|본|바|버|en)|([일삼사오육칠팔구십]|이(?=번(?:작업|공간|기함|으로|을)*(?:열|선택|이동)))번|(일)본(?=작업|공간|열|선택))(작업공간|작업공|작업|공간|기함)?(으로|에|을)?(열어|열기|선택|이동)?(해|해줘|줘)?$/;
const HALF = /(을|를|고|서|까지|다시)[\s.,!?]*$/; // a text that stops in the middle of a sentence: "테스트를" "실행해" goes on with it
const PICK_AND = /^\s*(\d{1,2}|[일삼사오육칠팔구십])\s*번(?!째)[\s,.]+(.+)$/s; // ("이번 주 배포…" is no number: 이 only alone)
const THEN_SEND = /(줘|세요|[.!?])\s*(실행|실행해|전송)[\s.!]*$/;

/** One sentence -> what to do, in order: [{ act: open | pick | add | send | clear | status | rest | off, i, text }].
 *  e: { wake: it began with "모세스" (text: the rest of it), text }; chosen: a work space has been named since it was called, or since the last order; was: the text so far. */
export function heard(e, chosen = false, was = "") {
  const text = String(e?.text ?? "").replace(/\s+/g, " ").trim(), b = bare(text), more = /[가-힣a-z0-9]/.test(b) && b.length > 1 ? meaning(text, b, chosen, was) : [];
  return e?.wake ? [{ act: "open", more: more.length > 0 }, ...more] : more;
}
function meaning(text, b, chosen, was) {
  const act = ACT.get(b); if (act && !(act === "send" && HALF.test(was))) return [{ act }];
  if (OFF.test(b)) return [{ act: "off" }];
  const p = PICK.exec(b); if (p) return [{ act: "pick", i: num(p[1] ?? p[2] ?? p[3]) }];
  const q = chosen ? null : PICK_AND.exec(text); if (q) return [{ act: "pick", i: num(q[1]) }, ...heard({ text: q[2] }, true)];
  const s = THEN_SEND.exec(text), body = s ? text.slice(0, s.index + s[1].length).trim() : ""; if (bare(body)) return [{ act: "add", text: body }, { act: "send" }];
  return [{ act: "add", text }];
}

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
  return `진행 중 ${sum("open")}건, 결정 필요 ${sum("ask")}건입니다. ` + busy.map((r) => `${r.i}번 ${r.title}, ${[r.open && `진행 ${r.open}건`, r.ask && `결정 필요 ${r.ask}건`].filter(Boolean).join(", ")}.`).join(" ");
}

// ---- the link to py/voice.py (the office copy's timer alone: mosses.js mzVoice)
const LINK = { want: undefined, on: false, token: null, at: 0, beat: 0, seen: 0, n: 0, wait: 0, say: [], dirty: false, busy: false };
const dir = () => `${appHome()}/data/hansol-voice`, show = (o) => { const was = shared(KEY) ?? {}, next = { ...was, ...o }; if (JSON.stringify(was) !== JSON.stringify(next)) setShared(KEY, next); };
export const voiceNow = () => shared(KEY) ?? {};
/** The button, the key and "hansol.voice". */
export const voiceToggle = () => setShared(KEY, { ...voiceNow(), want: Date.now() });
/** At the mod's start: off, whatever it was when the App closed. */
export const voiceInit = () => { LINK.want = voiceNow().want; if (LINK.on) voiceOff(); show({ on: false, mode: null, speaking: false, err: null }); };
/** Another layout than MOSSES: off, and a press there is for nothing (it turned the microphone on at the next MOSSES). */
export const voiceAway = () => { LINK.want = voiceNow().want; if (LINK.on) return voiceOff(); };
export const voiceSay = (t) => { const text = plainTalk(t); if (!LINK.on || !text) return; LINK.say = [...LINK.say, { n: ++LINK.n, text }].slice(-8); LINK.dirty = true; };
export const voiceRest = () => { LINK.wait++; LINK.dirty = true; };

async function control() {
  LINK.beat = Date.now(); LINK.dirty = false; const path = dir() + "/ctl.json";
  await writeTextFile(path, JSON.stringify({ token: LINK.token, at: LINK.beat, on: LINK.on, wait: LINK.wait, say: LINK.say }), await readTextFile(path));
}
export async function voiceOff(err = null) { LINK.on = false; LINK.say = []; show({ on: false, mode: null, speaking: false, err }); try { await control(); } catch {} } // (a write that fails: the old one goes stale, the helper stops by itself)
async function start(python, script) {
  const now = Date.now(); Object.assign(LINK, { on: true, token: String(now), at: now, seen: 0, n: 0, wait: 0, say: [], dirty: false }); show({ on: true, mode: "start", speaking: false, err: null });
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
    show({ mode: st.ready ? st.mode : "start", speaking: !!st.speaking, err: st.error ? "소리 내기 실패(듣기는 계속)" : null }); // (only its mouth failed: it goes on hearing)
    const events = (st.events ?? []).filter((e) => e.n > LINK.seen); if (events.length) LINK.seen = events.at(-1).n;
    return { events, started: false, hearing: !!st.hearing };
  } catch (e) { if (Date.now() - LINK.beat > STALE_MS) await voiceOff(`음성 연결이 끊김: ${String(e?.message ?? e).slice(0, 60)}`); return null; }
  finally { LINK.busy = false; }
}
