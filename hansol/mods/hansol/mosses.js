// hansol MOSSES layout (layout "mosses"): the HUD of a carrier travelling through space. Mixed into AgentHud (main.js).
// 2026-11-26 (4th design). Two instruments on one screen, over the view of space:
//   NAV RADAR (3D)   a work space = a planetary system: its planet on a tilted radar plane, one orbit per tab, each agent a satellite
//                    standing above the plane on a stem. One press on a satellite opens its channel (its terminal window) and locks it.
//                    Two views: CLUSTER (every system; the pointer on a moon shows its card) and SYSTEM (one entered system, every moon with its card);
//                    a loading screen between them. A satellite is a moon (a natural one) on its orbit's line.
//   COMM TERMINAL    INCOMING (the waiting approvals: the request, approve / deny / open), CHANNELS (every satellite as a row), COMM LOG.
// Every number is real (states, elapsed times, counts, times). Thin luminous lines on translucent plates; the depth comes from the
// pictures of mosses/ (made by hansol/tools/mosses-assets.py from noise and geometry). Colours: P and STATE of common.js.
// Pure parts: mosses-model.js. Design: hansol/docs/mosses-theme.md.
import { View, div, svg, image, PathBuilder } from "gpui-kit";
import { h_flex, v_flex, Popover, Input, InputState, TextView, Textarea, TextareaState } from "gpui-base";
import { setShared, shared, notify, hc, window as herdrWindow, openOverlay, closeOverlay, props, spaces, run, readTextFile, writeTextFile, exec, appHome } from "herdr";
import { P, stateOf, blockedText, platform, STATE, activityText, needsDecision, sendText } from "./common.js";
import { openTerminalWindow, openReportWindow, closeReportWindow, reportOn, selectWindow, REPORT } from "./terminal-window.js";
import { PANEL_STRIP_W } from "./panel.js";
import { NEON, NEON_FILL, FLAG_C, FLAG_INK, RULE, WIN_BG, tn, bn, mzTheme, glass, glassFill, glassRim, sheen, shade, R_OUT, R_IN, WORK, textW, cutNeon, cutRow, cutPlate, cutTag, shape, built, SHAPES, appear, firstDraw } from "./mz-ui.js";
import { icon } from "./icons.js";
import { starGroups, mailList, newsSince, planetFor, planetsFor, clamp01, easeOut, orderSystems, moveOrder, ringsAr, orbitGroups, warpVeil, clusterRooms, clusterDrop, pushWork, pastWork, sameWork, STATION_W, STATION_H, carrierK, carrierNarrow, carrierBox, overPlate, foldSummary, bandFit, tipText, cacheGet } from "./mosses-model.js";
import { galaxyFrame, GALAXY_SURFACES } from "./mosses-warp.js";
import { SHIP_LINES } from "./mosses-ships.js";
import { carrierArt, carrierWarm, carrierStep } from "./mz-carrier-art.js";
import { MOTION_MS, pulseAt, pulseStep, turnAt, turnStep } from "./mz-motion.js";
import { drawFire, drawHop, shipEnd, moonEnd, FIRE_MS } from "./mz-fire.js";
import { orderPlan, sendFailed, reachable, launchedAs, headed, briefing, crewOf, ADD_CAP, orderFile, ordersDirCommand, oneLine, clearFlag, flagArgv, LONG_ORDER } from "./mz-command.js";
import { reportGist, reportPath, isReportPath, reportTitle, reportShown, arrivals, orderFor, noteOrder, orderWord, orderLine, nosText, unifiedReports, trimReports, listCommand, listed, spaceLine, isUnified, unifiedTitle, reportOrders, reportOf, orderDone, undelivered, standOf, STAND, asksPerson, ackOrders, nextOrderNo, markOrder, orderView, planText, sentMark, enterOut, lastSentSys, clampBox } from "./mz-report.js";
import { deliverTick, joined, launchLost, roleDue } from "./mz-deliver.js";
import { HEARD_NOTE, heard, numSay, statusText, voiceAway, voiceLook, voiceNow, voiceOff, voiceRest, voiceSay, voiceToggle } from "./mz-voice.js";
import { endAgent } from "./actions.js";
import { watchDraw } from "./ui-log.js";

const A = "mods/hansol/mosses";
const KO = "Malgun Gothic", MONO = "Consolas";
const TICK_MS = 40, SLOW_MS = 5000, MOVE_MS = 1500, BOOT_MS = 2400, IN_MS = 500, LOCK_MS = 380, TILT = 0.42;
// 2026-11-27 warp (a press on a planet), an agent's arrival / departure, the turning of the radar plane (a drag on the empty floor)
const SETTLE_MS = 3000, SETTLE_MAX_MS = 12000, LOST_MS = 30000; // a new agent shows once its place (planet / tab) has held 3 s (at most 12 s): see mzSettle
// 2026-12-12 the 기함 지령 window: the floor it sends through and the planets it shows (set by the floor's draw; one script context for the mod's views)
const ORDER = { floor: null, systems: [] };
// 2026-12-12 W1 the carrier's own screen (CARRIER beside CLUSTER / SYSTEM, docs/mosses-fleet.md §4): shared "hansol.mzScreen" ("carrier": it stands in the scene's place),
// the reports have a window of their own (2026-12-15 user, terminal-window.js REPORT); "hansol.mzCarrier" { sys: the work space chosen, rep: the report read, crew: the crew / direct orders unfolded }. The 기함 지령 and 기함 보고서 windows are gone into it.
const carrierOn = () => shared("hansol.mzScreen") === "carrier";
let outPress = null; // the press outside the drawer whose release closes it
const openCarrier = (sys, at = shared("hansol.mzCarrier")?.at) => { outPress = null; setShared("hansol.mzCarrier", { ...(shared("hansol.mzCarrier") ?? {}), sys: sys ?? null, at: at ?? null }); setShared("hansol.mzScreen", "carrier"); }; // (no sys: the drawer shows the work space the last order went to)
/** The tab and the picture: the work space chosen last, or the entered one (at) when the drawer was last opened elsewhere. */
const openMain = (at = null) => { const c = shared("hansol.mzCarrier"); openCarrier(!at || c?.at === at ? c?.sys : at, at); };
const closeDrawer = () => setShared("hansol.mzScreen", null), closeCarrier = () => { if (!carrierOn()) return false; closeDrawer(); return true; };
const pickReport = (path) => setShared("hansol.mzCarrier", { ...(shared("hansol.mzCarrier") ?? {}), rep: path }), openReport = (path = reportPick(null)) => { pickReport(path); openReportWindow(); }; // (the window's draw reads the file in; opened again it comes to the front)
// A report's text (the REPORT window, the MAIN drawer): raw HTML as text; only web links open.
const reportMd = (id, text) => TextView.markdown(id, text).selectable(true).raw_html(false).on_link_click((url, c2) => { if (/^https?:\/\//i.test(url)) c2.open_url(url); }).text_color(tn("#dbe6f3"));
const stop = (_e, c2) => c2.stop_propagation(), dayTime = (t) => { const d = new Date(t); return d.toDateString() === new Date().toDateString() ? hms(t).slice(0, 5) : `${d.getMonth() + 1}/${d.getDate()} ${hms(t).slice(0, 5)}`; };
const chipBtn = (id, label, colour, tip, fn) => div().id(id).flex_none().px(6).h(20).flex().items_center().rounded(3).border(1).border_color(colour + "66").cursor_pointer().hover((e) => e.border_color(colour)).tooltip(tipText(tip))
  .on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); fn(c2); c2.notify(); }).child(cap(label, colour));
const VOICE_WORD = { start: "켜는 중", load: "듣기 시작", wait: "\"모세스\" 대기", listen: "듣는 중" }; // mz-voice.js: what the microphone is doing
const toggleCarrier = (sys) => { if (carrierOn() && (!sys || shared("hansol.mzCarrier")?.sys === sys)) closeCarrier(); else openCarrier(sys); }; // (C: the drawer opens and closes from the same places)
const crewToggle = (key, id) => { const all = { ...(shared("hansol.mzCrewOff") ?? {}) }, off = new Set(all[key] ?? []); if (off.has(id)) off.delete(id); else off.add(id); all[key] = [...off]; setShared("hansol.mzCrewOff", all); };
// The flagship's badge (panels, the plate by its ship): a crown and 기함, dark on magenta
// 2026-12-15 (user) the middle is called MOSSES itself, 메인시스템 / 메인 in a sentence, MAIN in English on the screen (code names stay: carrier)
/** Its state plate: the width and the title. w: the room in the title row (under 180: the plate stands in the scene, up to avail wide). Everything in it keeps its size, so the title is the short one where the full one does not fit. */
const mainLog = (w, avail, text, nRep) => { const used = 18 + 6 + 18 + 4 + textW(text, 10.5) + (nRep ? 6 + textW(`REPORT ${pad2(nRep)}`, 10) + 16 : 0), full = "MOSSES · 메인시스템", row = w >= 180;
  const title = used + textW(full, 10.5) <= (row ? w : Math.min(316, avail)) ? full : "MOSSES"; return { title, w: Math.ceil(Math.max(row ? w : 200, used + textW(title, 10.5))) }; };
const flagBadge = (large = false) => h_flex().flex_none().h(large ? 22 : 16).px(5).gap(3).items_center().rounded(3).bg(FLAG_C).child(icon("crown", large ? 12 : 10, FLAG_INK)).child(div().text_size(large ? 12.5 : 10.5).font_weight(700).font_family(KO).text_color(FLAG_INK).child("기함"));
const setFlag = (sys, id) => { const so = id == null ? ORDER.floor?.mzPends().find((x) => x.key === sys.key) : null; if (so) { if (so.long || so.more) ORDER.floor.mzLog(`대기 지령 취소 · ${so.pend}`, ROSE); so.pend = null; so.backAt = Date.now(); } // (put down while it starts: what waits for it is not sent; its first order went with the launch)
  setShared("hansol.mzFlag", { ...(shared("hansol.mzFlag") ?? {}), [sys.key]: id }); const a = sys.units.find((u) => u.id === id); ORDER.floor?.mzLog(a ? `기함 지정 · ${nameOf(a)}` : "기함 해제", FLAG_C); };
/** The report to show first: the newest unread one (of the system sys, when given), else the newest. */
// The reports the person can read: the combined ones (2026-12-15: the tab, the badge and the list count the same). The one to show first: the newest unread, else the newest.
const reportsNow = () => unifiedReports(shared("hansol.mzReports"), shared("hansol.mzReportRead")), unreadNow = () => reportsNow().filter((r) => r.unread).length;
const reportPick = (sys) => { const l = reportsNow().filter((r) => sys == null || r.sys === sys); return (l.find((r) => r.unread) ?? l[0])?.path ?? null; };
const sameDir = (p) => String(p).replace(/[\\/]+/g, "/").replace(/\/$/, "").toLowerCase();
const AWAY_MS = 10000, LATE_MS = 90000, NEVER_MS = 10 * 60000; // a flagship out of the list this long is closed; a launched one not seen: late, given up
const SORTIE_MS = 1600; // 2026-12-12 a mission's end: the flagship's lines stay this long after its report
// 2026-12-12 flagship id -> the crew addresses it was last given (briefing at launch, then each order): later orders send only the change.
// Kept in shared "hansol.mzTold" so a reload of the mod does not forget it (a plain Map made every order after an install say "승무원 추가" again)
const TOLD = { get: (id) => shared("hansol.mzTold")?.[id], set: (id, crew) => setShared("hansol.mzTold", { ...(shared("hansol.mzTold") ?? {}), [id]: crew }) };
// A flagship's role: its system prompt at launch (flagArgv), and the end of the first order to a satellite made the flagship by hand, or after a /clear (mzOrderAnew, #54) or, when that one went to the new session unknown, the text after it (mzRoleText, #58); no other order has it (#46).
const roleFile = () => `${appHome()}/mods/hansol/flagship-role.md`;
const BEAM_MS = 1400, ORDERED_MS = 10000, CARRIER = "carrier"; // 2026-12-11 the mothership: its console under a system, an order's / a report's / a message's beam, the flagship's gold (panel.js crown)
const FLY_MS = 2000; // 2026-12-10 a new agent: its satellite flies in from far away for FLY_MS, is caught by its orbit, then its plate and its line in the lists appear
const WARP_MS = 2400, WARP_SWITCH = WARP_MS / 2, FX_MS = 900, TILT_MIN = 0.12, TILT_MAX = 0.9, ORBIT_MS = 33;
// MzOrbit (the trails, the lines to the plates, the flagships, what is pressed) is drawn every LINES_MS. The moons, their turning arcs (svgs the App spins) and their marks are drawn often (MzMoons).
// Nothing is slid by the App (transition) without an end: that redraws the whole window 60 times a second.
// All of it was one view drawn 30 times a second; a draw over the App's limit showed "interrupted" (2026-12-03).
// Redrawing any view redraws the whole window, so steady motion ticks only on multiples of MOTION_MS.
const LINES_MS = 3 * MOTION_MS;
const turnSrc = (name, t, ms) => `${A}/turn/${name}-${pad2(turnAt(t, ms))}.svg`;
// 2026-11-26 the colours of the concept picture (navy glass, a cyan accent, pale thin lines): the same set as P of common.js, so the windows match
// Around a moon each mark has its own lane (px past the moon's edge), so they never cross (2026-11-27):
// ring: the working arcs (and where a beam lands), act: the shell arc, mark: the selected ring, sub: the companion symbols.
const MENU_W = 236, MENU_H = 38; // the planet menu's buttons
const LANE = { ring: 4, act: 10, mark: 14, sub: 21 }, MARKS_MAX = 10; // (more than 10: the count stays on the name plate)
// The band's labels in English (2026-11-27: no Korean on the top band; the Korean name stays in the tooltip)
const BAND_EN = { blocked: "APPROVAL", working: "WORKING", done: "DONE", idle: "IDLE", shell: "SHELL" };
const SHELL_C = "#c4a8ff";
const sc = (key) => key === "working" ? WORK : key === "shell" ? SHELL_C : (STATE[key] ?? STATE.idle).color;
// A card's state bar: working = wider and breathing, idle = faint.
const stateBar = (key, still = false, t = Date.now()) => div().flex_none().w(key === "working" || key === "done" ? 4 : 3).h(still ? 22 : 40).rounded(1).bg(sc(key) + (key === "idle" ? "66" : "")).when(!still && key === "working", (e) => e.opacity(pulseAt(t, { from: 0.35, to: 1, period: 1100 }))).when(!still && key === "done", (e) => e.opacity(pulseAt(t, { from: 0.45, to: 1, period: 1600 })));
const stateBarStep = (key) => key === "working" ? pulseStep(1100) : key === "done" ? pulseStep(1600) : Infinity;
// A state change (2026-12-03): a glow in the new state's colour over the card / plate, fading out. Drawn at full on its first draw, at 0 after (the transition fades it).
// chg: when the state changed (0: as first seen, no glow); seen: key -> the chg already shown.
const flashFx = (id, key, chg, seen, colour) => { if (!chg || Date.now() - chg > 5000) return null; const first = seen.get(key) !== chg; if (first) seen.set(key, chg);
  return div().id(id).absolute().left(0).top(0).w_full().h_full().rounded(R_IN).bg(colour + "4d").border(1).border_color(colour).opacity(first ? 1 : 0).transition("opacity", { duration: 1500, easing: "ease-out" }); };
const CARD_BG = { blocked: "#2a1c0ccc", get working() { return shade(WORK, 0.18) + "e6"; }, done: "#0b2a1be0" }, CARD_EDGE = { blocked: STATE.blocked.color + "aa", get working() { return WORK + "66"; }, done: STATE.done.color + "99" }; // (2026-12-03 a report has its own colours: it waits to be read; 2026-12-10 working: in the colour theme)
const GLASS = "#0a1323d9", GLASS_HEAD = "#101d33e6", ROSE = "#f0788a", PALE = "#a9c4e4"; // (2026-12-10: GLASS, GLASS_HEAD and PALE are drawn through tn: the colour theme. EDGE is NEON now)
// The colour theme's backdrop (2026-12-10): its picture covering the floor, and its moving layer (fx: the App swings it natively, no redraw).
// w x h the floor, k the cover scale (1920 x 1200 pictures), op the picture's opacity, still: no moving layer (BOARD).
const backdrop = (w, h, k, op = 1) => { // the theme's deep space (mosses-model.js THEMES bg); still: the star layers drift on the floor only
  const t = mzTheme(), x0 = (w - 1920 * k) / 2, y0 = (h - 1200 * k) / 2;
  return div().absolute().left(0).top(0).w(w).h(h).child(image(`${A}/${t.bg}`).absolute().left(x0).top(y0).w(1920 * k).h(1200 * k).opacity(op));
};
const pad2 = (n) => String(n).padStart(2, "0");
const hms = (ms) => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
const cap = (t, c) => div().flex_none().whitespace_nowrap().text_size(10.5).font_weight(500).text_color(c ?? P.muted).child(String(t));
const nameOf = (a) => a.name || platform(a).name;
// 2026-12-17 (#106) an open order's word (mz-report.js orderWord) and its colour (the rest: WORK); a report's title with its orders' numbers; the most lines shown in MAIN
const WORD_C = { "결정 필요": () => STATE.blocked.color, "멈춤": () => STATE.blocked.color, "보류": () => STATE.blocked.color, "전달 실패": () => ROSE, [STAND.gone]: () => ROSE, "보내는 중": () => NEON }, wordC = (w) => WORD_C[w]?.() ?? WORK;
const repTitle = (r) => [nosText(r.nos), unifiedTitle(r.title)].filter(Boolean).join(" "), REP_SHOWN = 2, ASKS_SHOWN = 3, WORDS_SHOWN = 6;
// 2026-12-12 shown text only: a message pasted by hc starts with its <hc from="…"> tag and the flagship's [기함 …] head; show the body's first line (the data is kept as it came)
const plainTask = (v) => { const raw = String(v ?? ""), m0 = raw.match(/^\s*<hc from="([^"]*)(">)?/), who = m0 ? m0[1].replace(/…$/, "").trim() : ""; // (a tag cut short: from="t6w hh-re…, no closing quote)
  const s = m0 ? raw.slice(m0[0].length).replace(/<\/hc>\s*$/, "") : raw, b = s.replace(/^\s*\[기함[^\]]*(\]\s*|$)/, ""), l1 = (b.split("\n").find((l) => l.trim()) ?? "").trim();
  return l1 || (b !== s ? "기함 지시 받음" : who ? `교신 수신 · ${who}` : raw.trim()); }; // (nothing after the head: say what it is)
const taskOf = (a) => { const t = a.status === "blocked" ? String(blockedText(a) ?? "") : ""; const v = plainTask(t || activityText(a)); return v === nameOf(a) ? "" : v; };
const paint = (path, bg) => globalThis.window.paint_path(built(path), bg);
const glowKey = (st) => (["working", "blocked", "done", "idle", "shell"].includes(st.key) ? st.key : "idle");
// ellipses (an orbit seen at an angle) into one path: list of [cx, cy, rx, ry]
function ellipses(list, dash) {
  let b = PathBuilder.stroke(1);
  if (dash) b = b.dash_array(dash);
  for (const [cx, cy, rx, ry] of list) for (let i = 0; i <= 72; i++) { const q = (i / 72) * Math.PI * 2, x = cx + rx * Math.cos(q), y = cy + ry * Math.sin(q); b = i ? b.line_to(x, y) : b.move_to(x, y); }
  return b;
}

// 2026-12-17 (#142) MAIN uses the band menu colours and a taller cut plate.
function button(id, label, kind, press, h = 26) {
  const amber = STATE.blocked.color, k = { menu: [tn("#0a132399"), tn("#8fb4d84d"), P.ink, NEON + "22"], on: [NEON_FILL, NEON, NEON, NEON + "22"], line: [tn("#0f1c30d0"), NEON + "aa", tn("#e8f0fa"), NEON + "2e"], ok: [amber, tn("#ffd9a8"), tn("#140c00"), tn("#ffb45e")], no: [tn("#2a0c1cb0"), ROSE + "bb", ROSE, ROSE + "30"] }[kind];
  const size = h === 26 ? 12 : 12.5, w = Math.ceil(textW(label, size) + 34), c = kind === "menu" || kind === "on" ? 9 : 10;
  return cutPlate(w, h, c, k[0], k[1]).id(id).cursor_pointer().when(kind === "on", (e) => e.child(cutNeon(w, h, c)))
    .child(div().id(`${id}-in`).absolute().left(c).top(3).w(w - c * 2).h(h - 6).flex().items_center().justify_center().whitespace_nowrap().text_size(size).font_family(KO).font_weight(700).text_color(k[2]).hover((s) => s.bg(k[3])).when(h !== 26, (e) => e.truncate()).child(label))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); press(cx); });
}
// A plate of translucent glass: a 1 px luminous line, a brighter title strip (a short bar, the title, a note on the right). A column; add the body to it.
function plate(title, note, accent) {
  return glass(v_flex().w_full().overflow_hidden(), R_OUT, accent ? { rim: accent + "88" } : {})
    .child(h_flex().flex_none().h(28).px(12).gap(8).items_center().border_b(1).border_color(RULE).bg(tn(GLASS_HEAD))
      .child(div().flex_none().w(2).h(10).bg(accent ?? NEON)).child(cap(title, accent ?? tn("#dcecff"))).child(div().flex_1()).child(cap(note ?? "")));
}

// ---- The orbits (2026-11-27, the 6th design). The moons move in a view of their own (a nested view: cx.new), which alone is redrawn about 25 times a second;
// the floor around it is not. A moon's place is a function of the clock only (angle = phase + 2 pi * now / period), so it is on its orbit in every frame.
// Everything in this view is a PATH: boxes, pictures and text are placed on whole screen dots (measured: a slow move shows as 1-dot jumps), a path is not.
// So the moons, their trails and the lines to their name plates are paths, a few for all the moons together (the cost does not grow with the element count);
// the name plates (text) stand still on the floor. The floor's draw writes what there is to show into SCENE; this view reads it.
// yaw / tilt: the radar plane as turned by a drag (mzDragMove); ghosts: moons of agents just gone (their last place, fading out); last: id -> the moon's place drawn last.
// A system's room (top left ox, oy, size vw x vh) -> its planet's centre and radius, its orbits' reach and its name plates' column (the floor and, while the cluster turns, the moons' view).
function roomGeom(ox, oy, vw, vh, big) {
  const lw = Math.max(170, Math.min(big ? 340 : 250, vw * (big ? 0.27 : 0.35) - 14)), lx0 = ox + vw - lw - 8;
  const cx0 = ox + (lx0 - ox) * 0.5, cy0 = oy + vh * 0.5 + (big ? 0 : 18);
  const A1 = (lx0 - ox) * 0.5 - 26, A2 = vh * 0.5 - (big ? 40 : 58), aRef = Math.max(60, Math.min(A1, A2 / TILT)); // the planet sized at the usual tilt: turning never resizes it
  const R = 0.85 * Math.max(20, Math.min(big ? 130 : 54, aRef * (big ? 0.34 : 0.3))); // (2026-12-12 user, W4: the planets a little smaller, x0.85)
  return { lw, lx0, cx0, cy0, A1, A2, R, IMG: R * 3.2, nx: ox + 6, ny: oy + 6 }; // (nx, ny: where a name would start, as clusterGeom: the flagship is placed from it - without them its place was NaN, 2026-12-12)
}
// 2026-11-27 a system in the cluster at full size (it does not shrink with the screen or the number of systems): the name on top, the planet and
// its orbits, the name plates beside them. clusterSize = its box [w, h]; clusterGeom = the parts' places in a box at (ox, oy), scaled by k (1 unless crowded).
const CL = { R: 42.5, A1: 168, A2: 84, LW: 250, LH: 50, PLATES: 4, NAME: 46, GAP: 22 };
const clusterSize = (np) => { const ph = Math.min(np, CL.PLATES) * CL.LH + (np > CL.PLATES ? 20 : 0), body = Math.max(CL.A2 * 2, CL.R * 3.2, ph), w = CL.A1 * 2 + CL.GAP + CL.LW + 12, h = CL.NAME + body + 10;
  return [w, h, 6 + CL.A1 - w / 2, CL.NAME + body / 2 - h / 2]; }; // (and the planet's offset from the box's centre: the planet is what sits on the ring round the carrier)
function clusterGeom(ox, oy, np, k = 1) {
  const ph = Math.min(np, CL.PLATES) * CL.LH, body = Math.max(CL.A2 * 2, CL.R * 3.2, ph + (np > CL.PLATES ? 20 : 0)) * k;
  const cx0 = ox + (6 + CL.A1) * k, cy0 = oy + CL.NAME * k + body / 2, lx0 = cx0 + (CL.A1 + CL.GAP) * k;
  return { k, cx0, cy0, lx0, lw: CL.LW * k, A1: CL.A1 * k, A2: CL.A2 * k, R: CL.R * k, IMG: CL.R * 3.2 * k, ply: cy0 - ((ph + (np > CL.PLATES ? 20 : 0)) * k) / 2, nx: ox + 6 * k, ny: oy };
}
// The cluster's view is fixed (2026-12-01, user): no zoom, no moving, no turning; a planet is dragged to another place, 자동 정렬 lays them out again.
const MAIN_SIZES = [0.7, 0.85, 1, 1.25, 1.5, 2], MAIN_SIZE_KEY = "hansol.mzMainSize"; let oldMainSize; // (oldMainSize: one kept in localStorage before it was a shared value) 2026-12-15 (user) the middle picture's size in the cluster, as the person set it (1: carrierK's own); the planets keep off its usual box only, so they never move for it
const SYS_FOLD = "hansol.mzSysFold", FOLD_W = 18, CAP_W = 250, sysFold = (key) => { const all = { ...(shared(SYS_FOLD) ?? {}) }; if (all[key]) delete all[key]; else all[key] = true; setShared(SYS_FOLD, all); }; // 2026-12-15 (user) the planets folded in the cluster ({ key: true }, kept over a restart; AGENT STATUS has its own, hansol.mzFold); FOLD_W: the ▾ / ▸ before the name; CAP_W: the room of the line under it, the same whatever it says, so the ship at its right never moves
const CARRIER_KEY = "hansol.mzCarrierAt"; // 2026-12-12 where the person put the carrier in the cluster ([x, y]: shares of the scene, so a resize keeps it; null: the middle)
const PLACE_KEY = "hansol.mzPlace2"; // 2026-11-27 where the person put each work space in the cluster ({ key: [X, Y, Z] }, kept between starts); 2 since 2026-12-12: in ring units round the carrier
const SCENE = { on: false, w: 0, h: 0, bodies: [], hot: null, yaw: 0, tilt: TILT, ghosts: [], last: new Map(), fxUntil: 0 };
const circle = (x, y, r, n = 18) => { const pts = []; for (let i = 0; i < n; i++) { const q = (i / n) * Math.PI * 2; pts.push([x + r * Math.cos(q), y + r * Math.sin(q)]); } return pts; };
// Unit contours reused at each moon's position and size. The lit edge closes along a curved terminator.
const MOON_FACE = [
  ...Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI * (0.75 + i / 9);
    return [0.91 * Math.cos(angle), 0.91 * Math.sin(angle)];
  }),
  ...Array.from({ length: 5 }, (_, i) => {
    const angle = Math.PI * (i + 1) / 6, u = 0.91 * Math.cos(angle), v = 0.43 * Math.sin(angle);
    return [(u + v) * Math.SQRT1_2, (-u + v) * Math.SQRT1_2];
  }),
];
const MOON_CRATERS = [circle(-0.29, -0.21, 0.22, 7), circle(0.16, -0.43, 0.13, 6)];
// A satellite's disc [dark, lit, craters]: an ordinary one; 2026-12-15 (user: its own colour, not a pin) one kept for the next work (hc label mz.keep=1), a dull ivory gold, paler than the amber of a decision.
const MOON_C = [["#203550", "#b0c7df", "#647e9a"], ["#4a3c24", "#ecdcb4", "#a8915f"]];
const PROBE = [[0, -4.8], [2, -1.5], [5.4, 0], [2, 1.5], [0, 4.8], [-2, 1.5], [-5.4, 0], [-2, -1.5]];
const MARK_BOX = (w, h) => PathBuilder.fill().add_polygon([[8 - w, 8 - h], [8 + w, 8 - h], [8 + w, 8 + h], [8 - w, 8 + h]], true), MARK_P = (k) => PathBuilder.fill().add_polygon(PROBE.map(([dx, dy]) => [8 + dx * k, 8 + dy * k]), true);
const MARK_PROBE = [["probe-rim", () => MARK_P(1.23), "#06121f"], ["probe", () => MARK_P(1), "#7ff0ff"]];
const MARK_CONSOLE = [["console-rim", () => MARK_BOX(6.6, 5.1), "#06121f"], ["console", () => MARK_BOX(5.5, 4), SHELL_C], ["console-prompt", () => PathBuilder.stroke(1.2).add_polygon([[5, 6.4], [7, 8], [5, 9.6]], false).add_polygon([[8.8, 9.6], [11.2, 9.6]], false), "#23163f"]];
const alpha = (v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0");
const hueSat = (hex) => { const n = parseInt(String(hex).slice(1, 7), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return [0, 0]; const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, d / (1 - Math.abs(mx + mn - 1))]; };
const stationLine = () => { const [h, s] = hueSat(NEON); return s >= 0.4 && (h >= 300 || h < 10) ? "#3df5ff" : NEON; }; // (a pink theme: cyan, the flagship's pink stays its own)
// 2026-12-12 (user) the flagships are drawn ships: mosses/ship-<n>-<f>.png, cut from the design sheet (n 1-7 a ship, f 0 plain, 1-3 its engines glowing, 4 a neon outline
// for hover, 5 an amber outline for a decision waiting, 6 the same in green for a report: made from 0 by tools/mosses-assets.py, SHIP_PAD wider on every side), facing right; a work space keeps its ship (a hash of its name). The state: two lights blinking out of step at its nose and stern; a decision
// waiting: that amber outline blinking round it, over a soft amber glow; done: the green one, slow and calm. Pictures only change by opacity (loops), nothing is built again by frame.
// At work: a neon light running round its outline (shipNeon, drawn by MzNeon).
const SHIP_W = 162, SHIP_HS = [72, 102, 66, 97, 93, 106, 77], SHIP_PAD = 20; // each picture's size (all as wide); SHIP_PAD: the margin round pictures 5 and 6
const shipOf = (key) => { let h = 0; for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) | 0; return (h >>> 0) % SHIP_HS.length; };
const shipBox = (n, k) => { const s = Math.min(125 / SHIP_W, 56 / SHIP_HS[n]) * k; return [Math.round(SHIP_W * s), Math.round(SHIP_HS[n] * s)]; }; // at most 125 x 56 at k 1
const shipSrc = (n, f) => `${A}/ship-${n + 1}-${f}.png`;
const flagStep = (st = "idle", hot = false) => {
  const per2 = { working: 1000, done: 2400, blocked: 500 }[st] ?? 4000, linePer = { blocked: 1000, done: 2400 }[st];
  return Math.min(st === "blocked" ? pulseStep(1000) : Infinity, linePer ? pulseStep(linePer) : Infinity, hot ? Infinity : pulseStep(2400), pulseStep(per2));
};
function flagSprite(n, k, st = "idle", hot = false, t = Date.now()) {
  const [W, H] = shipBox(n, k), pic = (f) => image(shipSrc(n, f)).absolute().left(0).top(0).w(W).h(H), el = div().relative().w(W).h(H);
  if (st === "blocked") { const GW = Math.round(W * 1.4), GH = Math.round(H * 1.7), oval = (f) => Array.from({ length: 28 }, (_, i) => { const q = (i / 28) * Math.PI * 2; return [GW / 2 + (W / 2) * f * Math.cos(q), GH / 2 + (H / 2) * f * Math.sin(q)]; });
    el.child(div().absolute().left((W - GW) / 2).top((H - GH) / 2).w(GW).h(GH).opacity(pulseAt(t, { from: 0.35, to: 1, period: 1000 }))
      .children([1.4, 1.22, 1.05, 0.88].map((f) => globalThis.window.paint_path(shape(`amb|${W}|${H}|${f}`, () => PathBuilder.fill().add_polygon(oval(f), true)), sc(st) + "10").absolute().left(0).top(0).w(GW).h(GH)))); // (ovals: soft toward the edge, and faint: the outline is what is read)
  }
  const line = { blocked: [5, 0.35, 1000], done: [6, 0.65, 2400] }[st], px = (SHIP_PAD * W) / SHIP_W, py = (SHIP_PAD * H) / SHIP_HS[n]; // its outline: amber blinking / green, calm, never dim (2026-12-15 user: a flagship that reported was hard to tell)
  if (line) el.child(image(shipSrc(n, line[0])).absolute().left(-px).top(-py).w(W + px * 2).h(H + py * 2).opacity(pulseAt(t, { from: line[1], to: 1, period: line[2] })));
  if (hot) el.child(pic(4));
  else el.child(pic(1)).child(pic(2).opacity(pulseAt(t, { from: 0, to: 1, period: 2400 }))).child(pic(3).opacity(pulseAt(t, { from: 1, to: 0, period: 2400 }))); // its engines: three pictures crossing
  const [lo, per2, hi] = { working: [0.15, 1000, 1], done: [0.25, 2400, 1], blocked: [0.1, 500, 1] }[st] ?? [0.1, 4000, 0.6], rr = Math.max(1.6, 2.2 * k);
  const lit = (x, from, to) => globalThis.window.paint_path(shape(`sl|${W}|${H}|${x}`, () => PathBuilder.fill().add_polygon(circle(x, H / 2, rr, 10), true)), sc(st)).absolute().left(0).top(0).w(W).h(H).opacity(pulseAt(t, { from, to, period: per2 }));
  el.child(lit(W - 2, lo, hi)).child(lit(Math.round(W * 0.2), hi, lo)); // nose and stern, out of step
  return el.opacity(st === "idle" ? 0.6 : 1);
}
// 2026-12-15 (user: "외곽선을 따라 회전하는 푸른 네온", not its engines) a flagship at work: its outline faint, a light with a fading tail running along it, a lap in NEON_LAP.
// The App's own loops only swing between two values, so MzNeon draws it, NEON_MS apart (10 a second). Each ship's tail is its own paths.
const NEON_LAP = 2400, NEON_MS = MOTION_MS, NEON_TAIL = 0.42, NEON_BANDS = 8;
/** The points of the closed line from a to b (laps, a < b; any lap). */
const lapPart = (line, a, b) => { const N = line.length, at = (q) => { const i = Math.floor(q), f = q - i, p = line[((i % N) + N) % N], r = line[(((i + 1) % N) + N) % N]; return [p[0] + (r[0] - p[0]) * f, p[1] + (r[1] - p[1]) * f]; };
  const out = [at(a * N)]; for (let i = Math.floor(a * N + 0.01) + 1; i < b * N - 0.01; i++) out.push(at(i)); out.push(at(b * N)); return out; };
const NEON_STEP = NEON_MS, neonPaths = new Map(); // a ship's lights' paths, kept for each step of the lap while it stands still (2026-12-16 each ship its own: kept as one, a ship starting or ending its work had all of them built again, at twice a draw's time for a whole lap): the steps it is drawn at, so after one lap none is built again (2026-12-15 measured: building them took twice the whole rest of this view's draw)
function shipNeon(el, ships, ms) {
  const c = sc("working"), white = tn("#f2f7fd"), box = ships.map((f) => { const [W, H] = shipBox(f.ship, f.k); return { line: SHIP_LINES[f.ship], W, H, kx: W / SHIP_W, ky: H / SHIP_HS[f.ship], x: f.x - W / 2, y: f.y - H / 2 }; });
  ships.forEach((f, i) => { const { line, W, H, kx, ky, x, y } = box[i], P = Math.ceil(SHIP_PAD * Math.max(kx, ky));
    el.child(globalThis.window.paint_path(shape(`ship-line|${f.ship}|${W}|${H}`, () => PathBuilder.stroke(1.2).add_polygon(line.map(([u, v]) => [P + u * kx, P + v * ky]), true)), c + "59").absolute().left(x - P).top(y - P).w(W + P * 2).h(H + P * 2)); });
  const n = Math.floor((ms % NEON_LAP) / NEON_STEP), head = (n * NEON_STEP) / NEON_LAP, put = (path, colour) => el.child(globalThis.window.paint_path(path, colour).absolute().inset_0());
  ships.forEach((f, i) => { const { line, kx, ky, x, y } = box[i], at = cacheGet(neonPaths, [f.ship, f.x, f.y, f.k].join("|"), () => [], 8); // (8: seven ships and one that moved; more would only be more for the engine to look through)
  const run = (from, to, w) => built(PathBuilder.stroke(w).add_polygon(lapPart(line, head - to, head - from).map(([u, v]) => [x + u * kx, y + v * ky]), false));
  const dot = (r, k) => { const [u, v] = lapPart(line, head, head)[0]; return built(PathBuilder.fill().add_polygon(circle(x + u * kx, y + v * ky, r, k), true)); };
  const p = (at[n] ??= { glow: [0.2, 0.11].map((to) => run(0, to, 8)), halo: dot(5.5, 16), bands: Array.from({ length: NEON_BANDS }, (_, i) => run((i / NEON_BANDS) * NEON_TAIL, ((i + 1) / NEON_BANDS) * NEON_TAIL, 3)), core: [0.1, 0.06, 0.03].map((to) => run(0, to, 2.4)), tip: dot(2, 12) }); // (glow, core: laid over one another, so they fade toward the tail)
  for (const q of p.glow) put(q, c + alpha(0.16)); put(p.halo, c + alpha(0.3)); p.bands.forEach((q, i) => put(q, c + alpha((1 - i / NEON_BANDS) ** 1.2))); for (const q of p.core) put(q, white + alpha(0.45)); put(p.tip, white); });
}
// A beam from -> to (agent ids, or CARRIER: the carrier's nose), drawn by MzOrbit for BEAM_MS (60 a second meanwhile).
// 2026-12-15 an order going out (user), once, FIRE_MS (x slow: the review pictures), drawn by MzOrbit with mz-fire.js: to the flagship, or with none to each satellite (direct); neither: a flagship launched.
// crew: the review command's fan-out from the flagship; a real order's is the flagship's own hc send later (its beams then: the feed's messages, drawHop).
const mzFire = (to, direct, crew = [], slow = 1, at = Date.now()) => { (SCENE.fires ??= []).push({ to, direct, crew, d: FIRE_MS * slow, at }); SCENE.fxUntil = Math.max(SCENE.fxUntil ?? 0, at + FIRE_MS * slow); };
// What mz-fire.js draws with, on el (dx, dy: where the scene's corner is in it), and a flagship as an end of its beams.
const putOn = (el, dx = 0, dy = 0) => (colour, width, polys, closed) => el.child(paint(polys.reduce((b, p) => b.add_polygon(p.map(([x, y]) => [x + dx, y + dy]), closed), width ? PathBuilder.stroke(width) : PathBuilder.fill()), colour).absolute().inset_0());
const flagEnd = (f, [x, y] = [f.x, f.y]) => { const [W, H] = shipBox(f.ship, f.k ?? 0.96); return shipEnd(x, y, W, H, SHIP_LINES[f.ship], SHIP_W, SHIP_HS[f.ship]); };
const RECALL_MS = 1500, RECALL_GLOW = 700; // 2026-12-12 user: a flagship recalled - its ghost flies home to the carrier, then the hub glows once
const mzRecall = (f, slow = 1, at = Date.now()) => { (SCENE.recalls ??= []).push({ id: f.id, ship: f.ship ?? 0, x: f.x, y: f.y, k: f.k ?? 0.96, at, d: RECALL_MS * slow, g: RECALL_GLOW * slow }); SCENE.fxUntil = Math.max(SCENE.fxUntil ?? 0, at + (RECALL_MS + RECALL_GLOW) * slow); }; // (slow: the review pictures)
const mzBeam = (from, to, colour, at = Date.now()) => { (SCENE.beams ??= []).push({ from, to, colour, at }); SCENE.fxUntil = Math.max(SCENE.fxUntil ?? 0, at + BEAM_MS); };
// A system's orbit lines at the tilt T (ar: the orbits' reach): the far half fainter, broken where the planet's disc hides it; the near half over the disc.
// 2026-12-02 built once per shape and kept (shape, mz-ui.js): the floor paints them while the plane stands still, the moons' view only while it is turned.
// (They were rebuilt in every frame of the moons' view: about half its cost, and a frame over the App's ~50 ms render limit is shown as "interrupted".)
function orbitLines(o, ar, T) {
  const key = `${o.cx}|${o.cy}|${o.R}|${T}|${ar}`, pt = (a, q) => [o.cx + a * Math.cos(q), o.cy + a * T * Math.sin(q)];
  return [[shape(`orbit-far|${key}`, () => { let b = PathBuilder.stroke(1);
    for (const a of ar) { let run = []; for (let j = 0; j <= 48; j++) { const p = pt(a, Math.PI + (j / 48) * Math.PI); if (Math.hypot(p[0] - o.cx, p[1] - o.cy) < o.R - 1) { if (run.length > 1) b = b.add_polygon(run, false); run = []; } else run.push(p); }
      if (run.length > 1) b = b.add_polygon(run, false); }
    return b; }), o.colour + "3c"],
  [shape(`orbit-near|${key}`, () => { let b = PathBuilder.stroke(1); for (const a of ar) b = b.add_polygon(Array.from({ length: 49 }, (_, j) => pt(a, (j / 48) * Math.PI)), false); return b; }), o.colour + "8a"]];
}
// Where the moons are at time t (s): b.cx / cy / R / ar are set from the orbits (the plane's tilt), then { x, y, s, rr, under, born }.
const orbitReach = () => { const OR = SCENE.orbits ?? [], ARS = OR.map((o) => ringsAr(o.A1, o.A2, o.R, o.nr, SCENE.tilt)); for (const b of SCENE.bodies) { const o = OR[b.si]; if (o) { b.cx = o.cx; b.cy = o.cy; b.R = o.R; } b.ar = ARS[b.si]?.[b.k] ?? b.R * 2; } return ARS; };
const hidden = (b, x, y, s) => s < 0 && Math.hypot(x - b.cx, y - b.cy) < b.R - 1; // behind the planet's disc
const moonAt = (b, t, ms) => { const q = b.phase + SCENE.yaw + (t / b.period) * Math.PI * 2, s = Math.sin(q), x = b.cx + b.ar * Math.cos(q), y = b.cy + b.ar * SCENE.tilt * s;
  const f = b.born ? (ms - b.born) / FLY_MS : 1;
  if (f < 1) { // flying in: from far off the floor (a direction of its own) on a curve that slows into the moving orbit place; small while far
    let h = 0; for (const ch of String(b.a.id)) h = (h * 31 + ch.charCodeAt(0)) | 0;
    const ang = ((h >>> 0) % 360) * Math.PI / 180, D = Math.hypot(SCENE.w, SCENE.h) * 0.75, sx = b.cx + D * Math.cos(ang), sy = b.cy + D * Math.sin(ang);
    const kx = (sx + x) / 2 - (y - sy) * 0.35, ky = (sy + y) / 2 + (x - sx) * 0.35, e = 1 - (1 - Math.max(0, f)) ** 3, u = 1 - e;
    return { q, s: 1, x: u * u * sx + 2 * u * e * kx + e * e * x, y: u * u * sy + 2 * u * e * ky + e * e * y, born: 0, fly: f, rr: (b.z / 2) * (0.4 + 0.6 * e) };
  }
  const born = b.born ? clamp01((ms - b.born - FLY_MS) / FX_MS) : 1, grow = born < 1 ? 1 + 0.3 * Math.sin(Math.PI * born) : 1; // caught: a short swell as it settles into the orbit
  return { q, s, x, y, born, rr: (b.z / 2) * (1 + 0.16 * s) * grow }; };
// Redraws on its own clock (wait(t) ms apart), never while hidden; a draw the App stopped is tried again at once (its notice stands till then), one stopped again within a second after 120 ms.
const SAME_TICK = (t, last, ms) => Math.floor(t / ms) === Math.floor(last / ms);
const beat = (view, cx, wait) => { let last = 0; cx.timer.every(16, (c) => { const t = Date.now(); if (!SCENE.on || herdrWindow()?.visible === false) return; if (view.drawing && t - (view.againAt ?? 0) > 1000) view.againAt = t; else if (SAME_TICK(t, last, view.drawing ? 120 : wait(t))) return; last = t; view._beat = true; c.notify(); }); }; // 2026-12-15 every redraw of a view redraws the whole window (AGENTS.md): the views' beats fall on one clock's ticks (40, 60, 80, 120, 240 ms), so theirs come together
// (hansol.mosses:stat: ms = the time drawn; cut = draws the App stopped over its render limit, shown as "interrupted": they never reach their end)
const timed = (view, draw) => { mzTheme(); const t0 = Date.now(); if (view.drawing) SCENE.cut = (SCENE.cut ?? 0) + 1; view.drawing = true; const el = watchDraw(view, view.constructor.name, draw); view.drawing = false; SCENE.ms = (SCENE.ms ?? 0) + Date.now() - t0; return el; };

// The moons: disc, lit face, craters, the marked one's dashed ring. Paths (between whole dots), drawn as often as the fastest moves about 0.8 px.
class MzMoons extends View {
  init(_p, cx) { beat(this, cx, (t) => SCENE.fxUntil > t ? 15 : SCENE.step ?? MOTION_MS); }
  render() { return timed(this, () => this.draw()); }
  draw() {
    const W = SCENE.w, H = SCENE.h, el = div().absolute().left(0).top(0).w(W).h(H).overflow_hidden(), ms = Date.now();
    if (!SCENE.on || !SCENE.bodies.length) return el;
    SCENE.nMoons = (SCENE.nMoons ?? 0) + 1; const k0 = this.kept;
    if (!k0 || ms - k0.at > k0.step - NEON_MS / 2 || SCENE.fxUntil > ms || k0.bodies !== SCENE.bodies || k0.hot !== SCENE.hot) this.kept = { at: ms, bodies: SCENE.bodies, hot: SCENE.hot, ...this.moons(ms) }; // (the moons at their own pace, as ever: the marks' draws between lay the same paths again)
    const { list, acts, step } = this.kept;
    const actStep = acts.reduce((s, a) => Math.min(s, a.marks.length ? NEON_MS : Infinity, a.arc ? turnStep(a.arc[2]) : Infinity), Infinity);
    SCENE.step = Math.min(step, actStep, neonShips(ms).length ? NEON_MS : Infinity); // (marks, turning arcs, or a working flagship's neon: tick on MOTION_MS multiples)
    for (const [path, colour] of list) el.child(globalThis.window.paint_path(path, colour).absolute().inset_0());
    for (const a of acts) this.act(el, a, ms);
    return el;
  }
  /** What turns round a moon: its light arc (the App turns it), a mark for each sub-agent and shell. 2026-12-15 drawn here, at the moons' steps, not slid by the App in MzOrbit: a slide
   *  without an end made the App redraw the whole window at the screen's own rate (60 a second), these steps are under a dot or about one, as fine as the slide's (it moved by whole dots). */
  act(el, { id, x, y, rr, arc, marks }, ms) {
    if (arc) { const d = ((rr + arc[3]) * 64) / 24; el.child(div().id(`mz-a-${id}`).absolute().left(x - d / 2).top(y - d / 2).w(d).h(d).child(svg(turnSrc(arc[0], ms, arc[2])).absolute().inset_0().w(d).h(d).text_color(arc[1]))); } // (the arcs' radius is 24 of the 64 box)
    marks.forEach((probe, i) => { const q = (ms / 1000) * 0.9 + (i / marks.length) * Math.PI * 2, l = x + (rr + LANE.sub) * Math.cos(q) - 8, t = y + (rr + LANE.sub) * Math.sin(q) - 8; // one cyan probe per sub-agent, one violet console per shell
      for (const [key, make, colour] of probe ? MARK_PROBE : MARK_CONSOLE) el.child(globalThis.window.paint_path(shape(key, make), colour === SHELL_C ? colour : tn(colour)).absolute().left(l).top(t).w(16).h(16)); });
  }
  /** The moons at ms: { step: the time till they are worth drawing again, list: [path, colour], acts: what turns round them (act) }. */
  moons(ms) {
    const list = [], acts = [], put = (b, colour) => list.push([built(b), colour]), fx = (SCENE.fx ?? 0) > ms, B = SCENE.bodies; orbitReach();
    const discs = MOON_C.map(() => ({ dark: null, lit: null, craters: null, far: null })); let mark = null, fast = 0;
    for (const b of SCENE.bodies) {
      const { s, x, y, rr } = moonAt(b, ms / 1000, ms); fast = Math.max(fast, (b.ar * 2 * Math.PI) / b.period);
      const back = hidden(b, x, y, s); // behind the planet: the disc seen through it (2026-12-03)
      const m = discs[b.a.labels?.["mz.keep"] === "1" ? 1 : 0];
      if (back) m.far = (m.far ?? PathBuilder.fill()).add_polygon(circle(x, y, rr), true);
      else { m.dark = (m.dark ?? PathBuilder.fill()).add_polygon(circle(x, y, rr), true); m.lit = (m.lit ?? PathBuilder.fill()).add_polygon(MOON_FACE.map(([dx, dy]) => [x + rr * dx, y + rr * dy]), true);
        for (const crater of MOON_CRATERS) m.craters = (m.craters ?? PathBuilder.fill()).add_polygon(crater.map(([dx, dy]) => [x + rr * dx, y + rr * dy]), true); }
      const sk = stateOf(b.a).key, work = sk === "working";
      if (!back) { const a = b.a, nSub = fx && b === B[0] ? 3 : Number(a.helpers) || 0, nSh = fx && b === B[0] ? 2 : Number(a.shells) || 0, marks = Array.from({ length: Math.min(MARKS_MAX, nSub + nSh) }, (_, i) => i < nSub);
        const arc = work ? ["arc-work", tn("#e6fdff"), 2417, LANE.ring] : sk === "shell" || (fx && b === B[1]) ? ["arc-shell", SHELL_C, 6981, LANE.act] : null; // (2026-12-03 working: close to the moon, near white. 2026-12-15 the user: no state ring under them, or for any other state)
        if (arc || marks.length) acts.push({ id: a.id, x, y, rr, arc, marks }); }
      if (b.sel || SCENE.hot === b.a.id) mark = (mark ?? PathBuilder.stroke(1.2).dash_array([3, 3])).add_polygon(circle(x, y, rr + LANE.mark, 32), true); // the marked one: a dashed cyan ring
    }
    MOON_C.forEach(([dark, lit, craters], i) => { const m = discs[i]; if (m.dark) { put(m.dark, tn(dark)); put(m.lit, tn(lit)); put(m.craters, tn(craters)); } if (m.far) put(m.far, tn(lit + "4d")); });
    if (mark) put(mark, NEON);
    const want = 800 / Math.max(1, fast); return { step: want >= 3 * MOTION_MS ? 3 * MOTION_MS : want >= 2 * MOTION_MS ? 2 * MOTION_MS : MOTION_MS, list, acts }; // (ticks of beat's clock)
  }
}

const flagOrbitStep = () => (SCENE.flagSpots ?? []).reduce((s, f) => (SCENE.recalls?.some((o) => o.id === f.id) ? s : Math.min(s, flagStep(f.st ?? "idle", SCENE.hot === f.id))), Infinity);
class MzOrbit extends View {
  // every LINES_MS (or faster for flagship pulses); at once when the floor or the pointed moon changed; 60 a second while something arrives, leaves or the plane is turned
  init(_p, cx) { beat(this, cx, (t) => SCENE.fxUntil > t ? 15 : SCENE.bodies !== SCENE.drawn || SCENE.hot !== SCENE.drawnHot ? ORBIT_MS : Math.min(LINES_MS, flagOrbitStep())); }
  render() { return timed(this, () => this.draw()); }
  draw() {
    const W = SCENE.w, H = SCENE.h, el = div().absolute().left(0).top(0).w(W).h(H).overflow_hidden();
    const ms = Date.now(); SCENE.ghosts = SCENE.ghosts.filter((g) => ms - g.at < FX_MS);
    if (!SCENE.on || (!SCENE.bodies.length && !SCENE.ghosts.length && !SCENE.orbits?.length)) return el;
    SCENE.n = (SCENE.n ?? 0) + 1; SCENE.drawn = SCENE.bodies; SCENE.drawnHot = SCENE.hot;
    const now = ms / 1000, T = SCENE.tilt, put = (b, colour) => el.child(paint(b, colour).absolute().inset_0());
    const OR = SCENE.orbits ?? [];
    const ARS = orbitReach();
    if (SCENE.liveLines) OR.forEach((o, i) => { for (const [path, colour] of orbitLines(o, ARS[i], T)) el.child(globalThis.window.paint_path(path, colour).absolute().left(0).top(0).w(W).h(H)); }); // (the plane is turned: the floor does not follow)
    const live = SCENE.fxUntil > ms, mid = live ? now : now + LINES_MS / 2000; // (the lines are laid for the middle of the time they are seen)
    let hot = null, lead = PathBuilder.stroke(1), tail = PathBuilder.stroke(1.6);
    const at = new Map(), burst = [], moons = []; SCENE.last = new Map();
    const trail = [PathBuilder.stroke(1.6), PathBuilder.stroke(1.4), PathBuilder.stroke(1.2)], used = [0, 0, 0];
    const fx = (SCENE.fx ?? 0) > ms, B = SCENE.bodies;
    for (const b of SCENE.bodies) {
      const { q, s, x, y, born, rr, fly } = moonAt(b, mid, ms);
      if (fly != null) { SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50); const pts = []; // flying in: a comet tail of where it was
        for (let i = 0; i <= 10; i++) { const p = moonAt(b, mid - i * 0.03, ms - i * 30); pts.push([p.x, p.y]); }
        tail = tail.add_polygon(pts, false); }
      else if (born < 1) { SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50); burst.push([x, y, rr, born, NEON]); }
      if (born >= 0.5) for (let k = 0; k < 3; k++) { const pts = []; // the trail: three pieces along the orbit behind the moon, each fainter
        for (let i = 0; i <= 5; i++) { const a = q - (k * 5 + i) * 0.045, sn = Math.sin(a), px = b.cx + b.ar * Math.cos(a), py = b.cy + b.ar * T * sn; if (!hidden(b, px, py, sn)) pts.push([px, py]); }
        if (pts.length > 1) { trail[k] = trail[k].add_polygon(pts, false); used[k]++; } }
      if (fly == null && b.lx != null) { const ex = b.lx - 28, runs = [[[b.lx, b.ly], [ex, b.ly]]]; let run = runs[0]; // (flying: no plate yet, no line)
        for (let i = 1; i <= 14; i++) { const px = ex + ((x - ex) * i) / 14, py = b.ly + ((y - b.ly) * i) / 14;
          if (s < 0 && Math.hypot(px - b.cx, py - b.cy) < b.R + 4) run = null; else { if (!run) { run = []; runs.push(run); } run.push([px, py]); } }
        const isHot = SCENE.hot === b.a.id;
        for (const pts of runs) if (pts.length > 1) { if (isHot) hot = (hot ?? PathBuilder.stroke(1.4)).add_polygon(pts, false); else lead = lead.add_polygon(pts, false); }
      }
      at.set(b.a.id, [x, y]);
      const back = hidden(b, x, y, s), state = stateOf(b.a); // behind the planet: still pressed
      if (!back) SCENE.last.set(b.a.id, { x, y, rr, colour: state.color });
      const a = b.a;
      { const d = Math.max(30, rr * 2 + 18); // the moon itself is pressed like its name plate (a box on whole dots is fine for a target)
        moons.push(div().id(`mz-b-${a.id}`).absolute().left(x - d / 2).top(y - d / 2).w(d).h(d).rounded(d / 2).cursor_pointer().hover((h2) => h2.bg(NEON + "24"))
          .tooltip(tipText([nameOf(a), state.label], taskOf(a) || "누르면 터미널 열기")).on_hover((hv) => { if (hv) SCENE.hot = a.id; else if (SCENE.hot === a.id) SCENE.hot = null; })
          .on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); SCENE.open?.(a, c); })); }
    }
    trail.forEach((b, k) => { if (used[k]) put(b, tn(PALE) + ["8c", "4a", "20"][k]); });
    put(lead, tn(PALE) + "30");
    put(tail, NEON + "99");
    const ends = B.filter((b) => b.lx != null).map((b) => [b.lx, b.ly]); if (ends.length) { el.child(globalThis.window.paint_path(shape(`plate-ends|${ends.join(";")}`, () => ends.reduce((d, [x, y]) => d.add_polygon(circle(x, y, 1.6, 8), true), PathBuilder.fill())), NEON + "90").absolute().left(0).top(0).w(W).h(H)); } // (the plates stand still: their dots are kept)
    if (hot) put(hot, NEON);
    for (const moon of moons) el.child(moon);
    const dots = (x, y, r, n, size, spin) => { let d = PathBuilder.fill(); for (let i = 0; i < n; i++) { const q = spin + (i / n) * Math.PI * 2; d = d.add_polygon(circle(x + r * Math.cos(q), y + r * 0.8 * Math.sin(q), size, 6), true); } return d; };
    for (const [x, y, rr, p, colour] of burst) { const e = easeOut(p), o = 1 - p; // an agent arrives: two rings open out, sparks fall in onto the moon
      put(PathBuilder.stroke(1.8).add_polygon(circle(x, y, rr + 4 + 38 * e, 32), true), colour + alpha(o));
      put(PathBuilder.stroke(1.2).add_polygon(circle(x, y, rr + 3 + 18 * e, 28), true), tn("#ffffff") + alpha(o * 0.8));
      put(dots(x, y, rr + 6 + 44 * (1 - e), 8, 1.8, p * 2), tn("#dff8ff") + alpha(o)); }
    for (const g of SCENE.ghosts) { const p = clamp01((ms - g.at) / FX_MS), e = easeOut(p), o = 1 - p; SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50); // an agent leaves: the moon shrinks away, a ring and sparks fly out
      if (p < 0.7) { put(PathBuilder.fill().add_polygon(circle(g.x, g.y, g.rr * (1 - p / 0.7)), true), tn("#16243a")); put(PathBuilder.stroke(1.4).add_polygon(circle(g.x, g.y, (g.rr + 4) * (1 - p / 0.7), 24), true), g.colour + alpha(o)); }
      put(PathBuilder.stroke(1.6).add_polygon(circle(g.x, g.y, g.rr + 4 + 46 * e, 32), true), ROSE + alpha(o * 0.9));
      put(dots(g.x, g.y, g.rr + 6 + 42 * e, 10, 2 * o + 0.4, 0.3), tn("#ffd6de") + alpha(o)); }
    // 2026-12-15 (user) the link lines (work hand-offs, carrier -> flagship -> crew): thin, very faint and still, the same at work or not; an order is seen once, by its scene. None to an end that
    // is done or idle, but for ORDERED_MS after its flagship's order to it: the line is there when the beam fades, till the satellite shows as working.
    const look = new Map([...B.map((b) => [b.a.id, stateOf(b.a).key]), ...(SCENE.flagSpots ?? []).map((f) => [f.id, f.st ?? "idle"])]), rests = (id) => ["done", "idle"].includes(look.get(id));
    const lines = (pairs) => pairs.reduce((b, p) => b.add_polygon(p, false), PathBuilder.stroke(1)), LINK = alpha(0.15);
    { const links = [...(SCENE.links ?? []), ...(fx && B.length > 2 ? [[B[B.length - 1].a.id, B[B.length - 2].a.id]] : [])].filter(([p, q]) => at.get(p) && at.get(q) && !rests(q)).map((l) => l.map((id) => at.get(id)));
      if (links.length) put(lines(links), NEON + LINK); } // work handed from one agent to another
    for (const f of SCENE.flagSpots ?? []) { // 2026-12-12 the flagship (기함): a ship at a fixed place by its planet, not a moon. Seen first: it flies there out of the carrier
      if (SCENE.recalls?.some((o) => o.id === f.id)) continue; // (review recall: the ship is the ghost meanwhile)
      const c0 = SCENE.carrier ?? [f.x, f.y], p = clamp01((ms - f.at) / SORTIE_MS), e = easeOut(p), u = 1 - e, qx = (c0[0] + f.x) / 2, qy = Math.min(c0[1], f.y) - 60;
      if (p < 1) SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50);
      const x = u * u * c0[0] + 2 * u * e * qx + e * e * f.x, y = u * u * c0[1] + 2 * u * e * qy + e * e * f.y, k = f.k ?? 0.96, [W2, H2] = shipBox(f.ship, k);
      at.set(f.id, [x, y]); // (the beams to and from it start here)
      const sk = f.st ?? "idle"; // 2026-12-12 its state in its own lights (flagSprite; at work shipNeon), no plate around it (user); idle is dim
      el.child(div().absolute().left(x - W2 / 2).top(y - H2 / 2).w(W2).h(H2).child(flagSprite(f.ship, k, sk, SCENE.hot === f.id, ms))); // (hover: its neon picture)
    }
    { const on = (SCENE.sorties ?? []).filter((so) => !so.backAt && so.flag && at.get(so.flag)), c0 = SCENE.carrier; // 2026-12-12 the chain of command while a mission runs: carrier -> flagship -> crew (gone when the mission ends)
      const ways = c0 ? on.map((so) => [c0, at.get(so.flag)]) : [], key = ways.join("|"); if (SCENE.ways?.key !== key) SCENE.ways = { key, path: built(lines(ways)) }; // (both ends stand still: the path is kept)
      if (ways.length) el.child(globalThis.window.paint_path(SCENE.ways.path, NEON + LINK).absolute().inset_0());
      const crew = on.flatMap((so) => so.crew.filter((id) => at.get(id) && (!rests(id) || so.flow.some((e) => e.from === so.flag && e.to === id && ms - e.at < ORDERED_MS))).map((id) => [at.get(so.flag), at.get(id)]));
      if (crew.length) put(lines(crew), FLAG_C + LINK);
    }
    const placeOf = (id) => at.get(id) ?? SCENE.folds?.get(id)?.slice(0, 2); // (a satellite of a folded planet is not drawn: what goes to it lands on the planet)
    const endOfId = (id) => { const p = at.get(id), f = SCENE.flagSpots?.find((s) => s.id === id); if (!p) return moonEnd(...SCENE.folds.get(id)); return f ? flagEnd(f, p) : moonEnd(...p, (SCENE.last.get(id)?.rr ?? 8) + LANE.ring); }; // where a beam lands (mz-fire.js): a flagship, or a satellite's state ring
    const endsOf = (ids) => [...new Map(ids.filter(placeOf).map((id) => [String(placeOf(id)), endOfId(id)])).values()]; // (one beam to a folded planet, however many of its satellites it is for)
    { SCENE.beams = (SCENE.beams ?? []).filter((bm) => ms - bm.at < BEAM_MS); // 2026-12-11 an order leaves the carrier, a report comes back to it, a message runs from moon to moon: drawn out with a bright head, then fading
      const flagOf = (id) => SCENE.flagSpots?.find((f) => f.id === id), hops = new Map(); // 2026-12-15 a flagship's order to its crew: the order scene's own last part (drawHop), one for all it sent at once
      for (const bm of SCENE.beams) if (flagOf(bm.from) && bm.to !== CARRIER && at.get(bm.from) && placeOf(bm.to)) { const k = `${bm.at}|${bm.from}`; hops.set(k, [...(hops.get(k) ?? []), bm]); }
      for (const g of hops.values()) drawHop(putOn(el), ms - g[0].at, flagEnd(flagOf(g[0].from), at.get(g[0].from)), endsOf(g.map((bm) => bm.to)), FLAG_C);
      for (const bm of SCENE.beams) { if (hops.has(`${bm.at}|${bm.from}`) && bm.to !== CARRIER) continue;
        const p0 = bm.from === CARRIER ? SCENE.carrier : placeOf(bm.from), p1 = bm.to === CARRIER ? SCENE.carrier : placeOf(bm.to); if (!p0 || !p1 || String(p0) === String(p1)) continue; // (the same: inside one folded planet)
        const f = (ms - bm.at) / BEAM_MS, e = easeOut(Math.min(1, f * 1.8)), hx = p0[0] + (p1[0] - p0[0]) * e, hy = p0[1] + (p1[1] - p0[1]) * e, o = 1 - clamp01((f - 0.55) / 0.45);
        put(PathBuilder.stroke(1.6).add_polygon([p0, [hx, hy]], false), bm.colour + alpha(0.75 * o));
        put(PathBuilder.fill().add_polygon(circle(hx, hy, 3.2, 12), true), tn("#ffffff") + alpha(o)); }
      if (SCENE.beams.length) SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50); }
    let over = null;
    { SCENE.fires = (SCENE.fires ?? []).filter((o) => ms - o.at < o.d); const c0 = SCENE.carrier; // 2026-12-12 an order going out (mzFire)
      const spot = (path, colour, x, y, s) => el.child(globalThis.window.paint_path(path, colour).absolute().left(x - s).top(y - s).w(2 * s).h(2 * s));
      const dot = (x, y, r, colour) => { const rr = Math.max(1, Math.round(r * 2) / 2); spot(shape(`fx-dot|${rr}`, () => PathBuilder.fill().add_polygon(circle(rr, rr, rr, 12), true)), colour, x, y, rr); };
      const ring = (x, y, r, colour) => { const rr = Math.max(2, Math.round(r)); spot(shape(`fx-ring|${rr}`, () => PathBuilder.stroke(1.4).add_polygon(circle(rr + 1, rr + 1, rr, 28), true)), colour, x, y, rr + 1); };
      if (c0 && SCENE.fires.length) { const M = 200; over = div().absolute().left(-M).top(-M).w(W + M * 2).h(H + M * 2); // (not cut at the scene's edge: in a system the carrier stands above it, on the title row)
        for (const o of SCENE.fires) { const to = endsOf(o.to ? [o.to] : o.direct);
          drawFire(putOn(over, M, M), ((ms - o.at) / o.d) * FIRE_MS, { c0, R: (STATION_W * MAIN.k) / 2, to, crew: endsOf(o.crew), busy: SCENE.flagSpots?.find((f) => f.id === o.to)?.st === "working", head: (ms % NEON_LAP) / NEON_LAP, neon: NEON, work: sc("working"), flag: FLAG_C }); } }
      SCENE.recalls = (SCENE.recalls ?? []).filter((o) => ms - o.at < o.d + o.g); // a flagship recalled (mzRecall): its outline flies home shrinking and fading, then the hub glows softly
      for (const o of c0 ? SCENE.recalls : []) { const t = ms - o.at; SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50);
        if (t < o.d) { const p = t / o.d, e = p * p * (3 - 2 * p), u = 1 - e, qx = (o.x + c0[0]) / 2, qy = Math.min(o.y, c0[1]) - 60, x = u * u * o.x + 2 * u * e * qx + e * e * c0[0], y = u * u * o.y + 2 * u * e * qy + e * e * c0[1];
          const [W2, H2] = shipBox(o.ship, o.k * (1 - 0.75 * e)); el.child(image(shipSrc(o.ship, 0)).absolute().left(x - W2 / 2).top(y - H2 / 2).w(W2).h(H2).opacity(0.7 * (1 - e))); } // (its own picture, faint)
        else { const g = (t - o.d) / o.g; dot(c0[0], c0[1], 10 + 14 * easeOut(g), stationLine() + alpha(0.3 * (1 - g))); ring(c0[0], c0[1], 6 + 20 * easeOut(g), NEON + alpha(0.55 * (1 - g))); } }
      if (SCENE.fires.length) SCENE.fxUntil = Math.max(SCENE.fxUntil, ms + 50); }
    { const c = SCENE.carry; if (c?.d?.on && c.d.px != null) el.child(image(c.src).absolute().left(c.d.px - c.x0 - c.size / 2).top(c.d.py - c.y0 - c.size / 2).w(c.size).h(c.size).opacity(0.85)); }
    return over ? div().absolute().left(0).top(0).w(W).h(H).child(el).child(over) : el;
  }
}

// A folded work space (the status panel's, a folded planet's): how many in each state, and the one work that matters most (a press opens that agent, like its card). A decision waiting: amber.
const FOLD_LABEL = { shell: "셸 대기", idle: "대기" };
const foldBox = (key, rows, open) => {
  const { counts, top } = foldSummary(rows), ask = top?.st === "blocked", box = v_flex().id(`mzs-sum-${key}`).flex_none().px(10).py(8).gap(6).rounded(R_IN).bg(CARD_BG[top?.st] ?? bn("#0b1526") + "99").border(1).border_color(CARD_EDGE[top?.st] ?? tn("#8fb4d824"));
  if (!top) return box.child(div().text_size(12.5).font_family(KO).text_color(bn("#8fa4bf")).child("모두 대기 중"));
  return box.child(h_flex().flex_wrap().gap(10).items_center().children(counts.map(([k, n]) => h_flex().flex_none().gap(5).items_center().child(div().w(7).h(7).rounded(4).bg(sc(k))).child(div().text_size(12).font_weight(600).font_family(KO).text_color(sc(k)).child(`${FOLD_LABEL[k] ?? STATE[k].label} ${n}`)))))
    .child(h_flex().id(`mzs-top-${key}`).gap(7).items_center().overflow_hidden().rounded(3).cursor_pointer().tooltip(tipText("누르면 터미널 열기")).hover((s) => s.bg(NEON + "1f")).on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); open(top, c); })
      .when(!!top.flag, (e) => e.child(flagBadge())).child(div().flex_1().min_w(0).truncate().text_size(13.5).font_weight(600).font_family(KO).text_color(ask ? sc("blocked") : bn("#f2f7fd")).child(top.task || top.name))
      .child(div().flex_none().text_size(11).font_family(KO).text_color(ask ? sc("blocked") : bn("#8fa4bf")).child(top.el || "")));
};

// The lights of the flagships at work (shipNeon), a view of its own over the moons (2026-12-17, #114): the moons' view was drawn at the neon's pace too, all its paths laid again only for it.
// With none at work it never draws; where a ship was put elsewhere it follows with MzOrbit. Its ticks are the moons' own or fall on them (100, 200, 300 ms): every view's redraw is the whole window's.
const neonShips = (ms) => (SCENE.flagSpots ?? []).filter((f) => f.st === "working" && ms - f.at >= SORTIE_MS && !SCENE.recalls?.some((o) => o.id === f.id)); // (not while it flies)
class MzNeon extends View {
  init(_p, cx) { beat(this, cx, (t) => !this.lit && !neonShips(t).length ? Infinity : SCENE.flagSpots !== this.spots ? ORBIT_MS : Math.min(NEON_MS, SCENE.step ?? NEON_MS)); }
  render() { return timed(this, () => this.draw()); }
  draw() { const ms = Date.now(), ships = SCENE.on ? neonShips(ms) : [], el = div().absolute().left(0).top(0).w(SCENE.w).h(SCENE.h).overflow_hidden(); this.lit = ships.length > 0; this.spots = SCENE.flagSpots; if (this.lit) shipNeon(el, ships, ms); return el; }
}

// What the floor's scene is made of (mzScene: the planets, the names, the plates), as its own view: the largest part of a floor's draw, made right after it (SCENE.els: what to make, new at each of them).
class MzScene extends View {
  init(_p, cx) { beat(this, cx, () => SCENE.els !== this.els ? 15 : (SCENE.sceneStep ?? Infinity)); }
  render() { return timed(this, () => { const now = Date.now(), els = SCENE.els, fromBeat = this._beat; this._beat = false;
    const el = div().absolute().left(0).top(0).w(SCENE.w).h(SCENE.h).children((els ?? []).map((make) => make(now)));
    if (els && els === this.els && !fromBeat) SCENE.asked = true; this.els = els; return el; }); } // (the same again: a press on it asked (its cx is this view's, not the floor's): the floor is to draw, at its next tick)
}

// The status panel (AGENT STATUS) as its own view: drawn again only when what it shows changed (hansol.mzBoard is written with every change). In the floor it was the
// largest part of each draw, and the floor's draws were stopped there ("mz-inbox" in render-slow.jsonl, 2026-12-03).
class MzStatus extends View {
  init(_p, cx) { let last = 0; cx.timer.every(16, (c) => { if (herdrWindow()?.visible === false) return; const t = Date.now();
    if (this.refold || shared("hansol.mzBoard")?.at !== this.at) { last = t; c.notify(); return; }
    const wait = this.drawing || (this.flashUntil ?? 0) > t ? MOTION_MS : SCENE.statusOn ? (this.motionStep ?? Infinity) : Infinity;
    if (SAME_TICK(t, last, wait)) return;
    last = t; c.notify(); }); }
  render() { return timed(this, () => { const at = shared("hansol.mzBoard")?.at; this.refold = false; const el = MossesPart.prototype.mzStatusPanel.call(this); this.at = at; return el; }); }
}

// ---- The warp between the views: fly past the galaxy's core into one of its spiral arms.
// Only this view animates during the warp. The floor switches under the dark veil at WARP_SWITCH.
const WARP = { at: 0, x: 0, y: 0, inward: false, w: 0, h: 0, slow: 1, size: 160, variant: 0 };
const STAR_LIGHT = [["#8ebeff", 0.56], ["#e3bce8", 0.52], ["#ffe6be", 0.68], ["#e5f2ff", 0.85]];
class MzWarp extends View {
  init(_p, cx) { cx.timer.every(ORBIT_MS, (c) => { if (Date.now() - WARP.at < WARP_MS * WARP.slow + 50 && herdrWindow()?.visible !== false) c.notify(); }); }
  render() {
    const t = (Date.now() - WARP.at) / WARP.slow, W = WARP.w, H = WARP.h;
    const el = div().absolute().left(0).top(0).w(W).h(H).overflow_hidden();
    if (t < 0 || t >= WARP_MS || !W) return el;
    const p = t / WARP_MS, frame = galaxyFrame(p, W, H, WARP, WARP.inward);
    el.child(div().absolute().left(0).top(0).w(W).h(H).bg(tn("#01030c")).opacity(warpVeil(p)));
    for (const { x, y, size, tint, opacity } of frame.lights) {
      el.child(image(`${A}/glow-${tint}.png`).absolute().left(x - size / 2).top(y - size / 2).w(size).h(size).opacity(opacity));
    }
    const layer = (shapes, [colour, strength], opacity) => {
      if (!shapes.length) return;
      let path = PathBuilder.fill();
      for (const shape of shapes) path = path.add_polygon(shape, true);
      el.child(paint(path, colour + alpha(opacity * strength)).absolute().left(0).top(0).w(W).h(H));
    };
    frame.disk.forEach((shapes, i) => layer(shapes, GALAXY_SURFACES[i], frame.diskOpacity));
    frame.points.forEach((shapes, i) => layer(shapes, STAR_LIGHT[i], frame.opacity));
    return el;
  }
}

// The picture in the middle (mz-carrier-art.js), a view of its own (2026-12-15): its entrance is a picture every 40 ms and the whole floor takes longer than that to draw.
// MAIN: what the floor wants shown (look, k) and whether its start-up veil is gone (ready); at: when the entrance began. A veil put up again (the review command boot) plays it again.
const ENTER_MS = 1600, MAIN = { look: "idle", k: 1, ready: false, at: null };
/** ms of the entrance (ENTER_MS: through), null under the veil. It begins at the first look after the veil is gone. */
const mainMs = (now) => { if (!MAIN.ready) return (MAIN.at = null); MAIN.at ??= now; return Math.min(ENTER_MS, now - MAIN.at); };
/** Sending till the order's scene is through, however soon hc send is done (a decision waiting still comes first). */
const mainLook = (now) => MAIN.look !== "decision" && SCENE.fires?.some((o) => now - o.at < o.d) ? "sending" : MAIN.look;
const mainKey = (now) => `${mainLook(now)}|${MAIN.k}|${mainMs(now)}`; // (the same key: nothing new to draw)
class MzMain extends View {
  init(_p, cx) { beat(this, cx, (t) => { const k = mainKey(t), ms = mainMs(t); return k !== this.key ? TICK_MS : ms == null ? Infinity : carrierStep(mainLook(t), ms); }); }
  render() { return timed(this, () => this.draw()); }
  draw() { const now = Date.now(), ms = mainMs(now), { k } = MAIN; this.key = mainKey(now);
    const el = div().absolute().left(0).top(0).w(0).h(0); if (ms !== ENTER_MS) el.child(carrierWarm(k)); // (the entrance's pictures read in beforehand, behind the veil; gone with the entrance)
    return ms == null ? el : el.child(carrierArt(mainLook(now), k, ms, now)); }
}

// Dedicated lightweight views for the floor's star layers and carrier-log status dot so the floor itself never redraws on the motion beat.
const SKY = { w: 0, h: 0, stars: 0 };
const SKY_STEP = Math.min(pulseStep(120000), pulseStep(14000), pulseStep(20000));
const skyStars = (w, h, st, t) => div().absolute().left(0).top(0).w(w).h(h)
  .child(image(`${A}/stars.png`).absolute().left(pulseAt(t, { from: 0, to: -260, period: 120000 })).top(0).w(1600).h(900).opacity(0.8 * st))
  .child(image(`${A}/stars.png`).absolute().left(pulseAt(t, { from: -80, to: -620, period: 120000 })).top(120).w(2240).h(1260).opacity(0.5 * st))
  .child(image(`${A}/stars.png`).absolute().left(-420).top(-260).w(1920).h(1080).opacity(pulseAt(t, { from: 0.05 * st, to: 0.4 * st, period: 14000 })))
  .child(image(`${A}/stars.png`).absolute().left(260).top(-90).w(2600).h(1460).opacity(pulseAt(t, { from: 0.35 * st, to: 0.04 * st, period: 20000 })));
class MzSky extends View {
  init(_p, cx) { beat(this, cx, () => SKY.w !== this.w || SKY.h !== this.h || SKY.stars !== this.stars ? ORBIT_MS : SKY.stars > 0 ? SKY_STEP : Infinity); }
  render() { return timed(this, () => { this.w = SKY.w; this.h = SKY.h; this.stars = SKY.stars; return skyStars(SKY.w, SKY.h, SKY.stars, Date.now()); }); }
}

const DOT = { colour: null, live: false };
const carrierDot = (colour, live, t) => div().flex_none().w(6).h(6).rounded(3).bg(colour ?? P.muted).when(live, (e) => e.opacity(pulseAt(t, { from: 0.3, to: 1, period: 700 })));
class MzDot extends View {
  init(_p, cx) { beat(this, cx, () => DOT.colour !== this.colour || DOT.live !== this.live ? ORBIT_MS : DOT.live ? pulseStep(700) : Infinity); }
  render() { return timed(this, () => { this.colour = DOT.colour; this.live = DOT.live; return carrierDot(DOT.colour, DOT.live, Date.now()); }); }
}

export class MossesPart {
  mzInit() {
    if (!this.mz) this.mz = { t0: Date.now(), bootAt: Date.now(), prev: null, busyUntil: Date.now() + BOOT_MS + 2000, slowAt: 0, log: [], lastSel: null, selAt: 0, booted: false, placed: new Set() };
  }
  /** The missions, kept across a reload (2026-12-12): the floor's and mzKeep's; the board's own copy of this class has none (mzPends). */
  mzMissions() { const m = this.mz; if (!m.sorties) { m.sorties = new Map(Object.entries(shared("hansol.mzSorties") ?? {})); for (const so of m.sorties.values()) if (!so.backAt) for (const id of so.ids) (m.ordered ??= new Map()).set(id, { at: so.at, work: true }); } return m.sorties; }
  // The clock, started from init (main.js; a timer made in a draw never redraws). While something moves it redraws every 40 ms; otherwise every second (the orbits).
  mzStartTimer(cx) {
    try { this.mzOrbit = cx.new(MzOrbit); } catch (e) { this.mzOrbit = null; }
    try { this.mzMoons = cx.new(MzMoons); } catch (e) { this.mzMoons = null; }
    try { this.mzNeon = cx.new(MzNeon); } catch (e) { this.mzNeon = null; }
    try { this.mzSceneV = cx.new(MzScene); } catch (e) { this.mzSceneV = null; }
    try { this.mzMain = cx.new(MzMain); } catch (e) { this.mzMain = null; }
    try { this.mzSky = cx.new(MzSky); } catch (e) { this.mzSky = null; }
    try { this.mzDot = cx.new(MzDot); } catch (e) { this.mzDot = null; }
    try { this.mzStatus = cx.new(MzStatus); } catch (e) { this.mzStatus = null; }
    try { this.mzWarp = cx.new(MzWarp); } catch (e) { this.mzWarp = null; }
    try { this.mzOrderIn = TextareaState.new({ placeholder: "메인 지령 · Enter 전송 · Shift+Enter 줄바꿈" }); this.mzOrderIn.set_auto_grow(3, 14);
      this.mzOrderIn.on("submit", (e, c2) => { if (e?.shift) return; try { const v = this.mzOrderIn.value(), t = enterOut(v, this.mzOrderIn.selected_range()?.start); if (t !== v) this.mzOrderIn.set_value(t); } catch {} this.mzOrderGo?.(c2); }); } catch (e) { this.mzOrderIn = null; } // 2026-12-12 Enter sends (the textarea takes the key itself: its submit, the newline it put in taken out), Shift+Enter is a new line // W1 the CARRIER screen's order (several lines)
    cx.timer.every(TICK_MS, (c) => {
      const m = this.mz;
      if (!m || !this.isMosses() || shared("hansol.view") === "board") { SCENE.on = false; SCENE.statusOn = false; return; } // (the board shows no floor: nothing to move, the orbits' view stops too)
      const now = Date.now();
      const cut = globalThis.__hudPhase, again = cut && now - (m.againAt ?? 0) > 1000; if (again) m.againAt = now;
      if (SCENE.asked || again || (cut && now - cut.t > 150)) { SCENE.asked = false; c.notify(); return; } // the App stopped the floor's last draw (office.js ph; no timer runs within a draw): once more at once, one stopped again within a second after 150 ms
      if (MAIN.at != null && now - MAIN.at < ENTER_MS) return; // (the middle picture's entrance: the floor waits, it would hold up its pictures)
      if (now < m.busyUntil) { c.notify(); return; }
      if (now - m.slowAt >= SLOW_MS) { m.slowAt = now; c.notify(); }
    });
  }
  mzBusy(ms) { this.mz.busyUntil = Math.max(this.mz.busyUntil, Date.now() + ms); }
  mzFlying(a, now = Date.now()) { const t = this.mz.born?.get(a.id); return t != null && now - t < FLY_MS; }
  mzLanded(units) { return units.filter((a) => !this.mzFlying(a)).length; }
  mzLog(text, colour, rep) { const m = this.mz; m.log.push({ at: Date.now(), text: String(text), colour, rep }); if (m.log.length > 40) m.log.shift(); } // (rep: a report's path, the line opens it)
  // One press on a satellite: it is locked and its channel opens (an App agent's terminal window; anyone else's conversation).
  /** The agent the floor marks: the chosen one, while its terminal window is open (2026-11-28: a closed window left its moon marked, like a hover). */
  mzLit(list, sel) {
    const a = sel && list.find((x) => x.id === sel);
    return a && !(a.source === "app" && a.address && !(shared("hansol.terminalWindows") ?? {})[a.address]) ? sel : null;
  }
  mzOpen(a, cx) {
    SCENE.hot = null; // the window opens over the moon: its pointer-leave never comes
    this.selId = a.id; this.panel = null; this.open = false; this.termPick = null;
    setShared("hansol.sel", a.id);
    if (a.source === "app" && a.address && !this.demo?.()) openTerminalWindow(a.address, a.name || a.title || a.address); else this.openChat?.(a);
    this.mzLog(`채널 개방 · ${nameOf(a)}`);
    cx.notify();
  }


  // ---- the two views. CLUSTER: every planetary system (work space). SYSTEM: one entered system, its planet big, its satellites with their data.
  // The view is shared ("hansol.mzView": { key }) because the band (its own copy of this class) shows and changes it too.
  // 2026-11-27 a planet's right-press menu (RADAR: a callout tied to the planet; BOARD: the column head's planet). Later features add an item in mzMenuItems.
  mzMenuItems(s) { // one item per feature; a feature with more to it opens its own window (Git: changes, remote and tools are sides of the Git window)
    return [["git", "GIT", "커밋 그래프 · 변경, 원격, 도구는 Git 창에서", (cx) => this.gitOpenFor(s.units, s.title, cx)],
      ["folder", "작업 폴더 열기", "탐색기로 작업 공간 폴더 열기", (cx) => this.folderOpenFor(s.units, s.title, cx)],
      ["cmd", "기함 지령", "이 행성계의 위성에게 지시 · 기함 지정", (cx) => { if (shared("hansol.view") === "board") { setShared("hansol.view.at", Date.now()); setShared("hansol.view", "office"); } this.mzCmdShow(s.key, cx); }]];
  }
  // The menu's rows [{ el, h, btn }]: the system's name, then per section a small head and its buttons (each button gets a stub line from the spine).
  mzMenuRows(id, s, done) {
    const btn = (k, label, sub, act) => cutPlate(MENU_W, MENU_H, 9, tn("#0a1626ee"), NEON + "55").id(`${id}-${k}`).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); done(cx); act(cx); }) // (on the press: a popover may close before a click completes)
      .child(div().absolute().left(0).top(0).w(MENU_W).h(MENU_H).opacity(0).hover((h) => h.opacity(1)).child(cutPlate(MENU_W, MENU_H, 9, NEON + "1c", NEON)))
      .child(h_flex().absolute().left(0).top(0).w(MENU_W).h(MENU_H).px(12).gap(8).items_center()
        .child(div().flex_none().w(2).h(18).bg(NEON + "aa"))
        .child(v_flex().min_w(0).gap(1).child(div().truncate().text_size(12.5).font_family(KO).font_weight(600).text_color(tn("#f2f7fd")).child(label)).child(div().truncate().text_size(10).font_family(KO).text_color(P.muted).child(sub))));
    const rows = [{ h: 22, el: h_flex().w(MENU_W).h(22).items_center().gap(7).child(div().text_size(9).text_color(NEON).child("◆")).child(div().truncate().text_size(12.5).font_family(KO).font_weight(600).text_color(tn("#f2f7fd")).child(String(s.title))) }];
    for (const [k, label, sub, act] of this.mzMenuItems(s)) rows.push({ h: MENU_H, btn: true, el: btn(k, label, sub, act) });
    return rows;
  }
  /** The planet's order console (2026-12-11): opened by a press on the planet or its menu's 기함 지령, for that system; closed by its × or Esc. */
  mzCmdShow(key, cx) { toggleCarrier(key); this.mzBusy(600); cx.notify(); } // (a press on the planet / its menu: the CARRIER screen on it)
  mzMenuOpenAt(s, cx) { this.mzMenuOpen = { key: s.key, at: Date.now() }; this.mzBusy(1300); cx.notify(); } // (busy: the next draws come at once, so the menu unfolds)
  mzMenuClose(cx) { if (!this.mzMenuOpen) return false; this.mzMenuOpen = null; cx.notify(); return true; }
  // RADAR: a callout out of the planet, as the name plates are tied to their moons: a line from the planet's edge, a spine, a stub to each button.
  mzCallout(lx, ly, s, cx0, cy0, R, w, h) { // -> a layer the size of the scene, put last on the floor (above the moons, the plates, the inbox and the list)
    const m = this.mz, first = firstDraw("mz-menu", this.mzMenuOpen); // the menu appears (mz-ui.js appear): its first draw is clear, the next ones draw it in
    const el = div().id("mz-callout").absolute().left(lx).top(ly).w(w).h(h).opacity(first ? 0 : 1).transition("opacity", { duration: 250, easing: "ease-out" });
    const rows = this.mzMenuRows("mz-menu", s, (c) => this.mzMenuClose(c)), GAP = 5, H2 = rows.reduce((t, r) => t + r.h + GAP, -GAP);
    const right = cx0 + R * 0.7 + 62 + MENU_W < w - 6, sgn = right ? 1 : -1, q = right ? -Math.PI / 4 : (-3 * Math.PI) / 4;
    const ax = cx0 + R * Math.cos(q), ay = cy0 + R * Math.sin(q), ex = ax + sgn * 26, ey = ay - 26, sx = ex + sgn * 22, bx = right ? sx + 14 : sx - 14 - MENU_W;
    const top = Math.max(6, Math.min(h - H2 - 6, ey - 30));
    let y = top, line = PathBuilder.stroke(1.2).add_polygon([[ax, ay], [ex, ey], [sx, ey]], false), lo = ey, hi = ey;
    const items = v_flex().p(8).gap(GAP); // (its box appears round it: mz-ui.js appear, after the line from the planet)
    for (const r of rows) { if (r.btn) { const my = y + r.h / 2; line = line.add_polygon(right ? [[sx, my], [bx, my]] : [[bx + MENU_W, my], [sx, my]], false); lo = Math.min(lo, my); hi = Math.max(hi, my); } items.child(r.el); y += r.h + GAP; }
    line = line.add_polygon([[sx, lo], [sx, hi]], false);
    el.child(paint(PathBuilder.stroke(1).dash_array([3, 3]).add_polygon(circle(cx0, cy0, R + 6, 48), true), NEON + "66").absolute().left(0).top(0).w(w).h(h)); // the chosen planet
    el.child(div().absolute().left(bx - 8).top(top - 8).child(appear("mz-menu-box", MENU_W + 16, H2 + 16, first, items, { line: NEON })));
    el.child(paint(line, NEON + "cc").absolute().left(0).top(0).w(w).h(h));
    el.child(paint(PathBuilder.fill().add_polygon(circle(ax, ay, 3.2, 12), true).add_polygon(circle(sx, ey, 2, 8), true), NEON).absolute().left(0).top(0).w(w).h(h));
    return el;
  }
  // BOARD: the column head's planet opens the same rows in a popover, hung off a plain spine.
  mzMenuPopover(id, s, trigger) {
    const open = this.mzMenuOpen?.key === s.key && this.mzMenuOpen.board, done = (c) => this.mzMenuClose(c);
    const rows = this.mzMenuRows(id, s, done);
    return Popover.new(id).mouse_button("right").anchor("top_left").trigger(trigger)
      .open(!!open).on_open_change((o, cx) => { this.mzMenuOpen = o ? { key: s.key, at: Date.now(), board: true } : null; if (o) this.mzBusy(1300); cx.notify(); if (o) try { cx.timer.after(40, (c2) => c2.notify()); } catch {} }) // (a second draw soon: the menu appears)
      .content(div().ml(12).mt(4).child(appear(`${id}-ap`, MENU_W + 30, rows.reduce((t, r) => t + r.h + 5, -5) + 16, firstDraw(id, this.mzMenuOpen), v_flex().p(8) // (mz-ui.js appear, as the RADAR menu)
        .child(v_flex().pl(14).gap(5).border_l(1).border_color(NEON + "cc")
          .children(rows.map((r) => r.btn ? h_flex().items_center().ml(-14).child(div().w(14).h(1).bg(NEON + "cc")).child(r.el) : r.el))), { line: NEON })));
  }
  mzEnter(key) { setShared("hansol.mzView", { key: key ?? null, at: Date.now() }); } // (the CARRIER drawer stays open: orders while looking at the system)
  // The warp from (x, y) on the floor (a pressed planet; leaving: the middle), the view changing under its flash. One at a time.
  mzWarpStart(key, x, y, size = 160) {
    if (Date.now() - WARP.at < WARP_MS * WARP.slow) return false;
    const variant = planetFor(key ?? this.mz.viewKey);
    Object.assign(WARP, { at: Date.now(), x, y, inward: key == null, size, variant, slow: WARP.nextSlow || 1, nextSlow: 0 });
    return true;
  }
  mzWarpTo(key, x, y, cx, size) { if (this.mzWarpStart(key, x, y, size)) cx.timer.after(WARP_SWITCH * WARP.slow, () => this.mzEnter(key)); }

  // Each shown system's star: where the person put it (PLACE_KEY), else null: its home round the carrier (mosses-model.js clusterRooms: the ring, or a column in a narrow scene).
  mzPlaces(shown) {
    const m = this.mz;
    if (!m.place) { try { m.place = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}") ?? {}; } catch { m.place = {}; } }
    return shown.map((s) => { const p = m.place[s.key]; return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p : null; });
  }
  // The carrier's centre in the cluster (scene px): under the pointer while dragged, else where the person put it (CARRIER_KEY), else null: its home.
  // 2026-12-12 user: free, anywhere, drawn over the planets (the planets never move for it); only its centre is kept inside the scene (never quite gone).
  mzCarrierAt(x, y, w, h) {
    const m = this.mz, d = m.cdrag, inside = ([cx, cy]) => [Math.max(0, Math.min(w, cx)), Math.max(0, Math.min(h, cy))];
    if (d?.on && d.px != null) return inside([d.px - d.gx - x, d.py - d.gy - y]);
    if (m.carrierAt === undefined) { try { const v = JSON.parse(localStorage.getItem(CARRIER_KEY) ?? "null"); m.carrierAt = Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? v : null; } catch { m.carrierAt = null; } }
    return m.carrierAt ? inside([m.carrierAt[0] * w, m.carrierAt[1] * h]) : null;
  }
  mzCarrierSet(v) { this.mz.carrierAt = v; try { localStorage.setItem(CARRIER_KEY, JSON.stringify(v)); } catch {} }
  /** The middle picture's size in the cluster (MAIN_SIZES), set in the settings menu (main.js settingsMenuView). */
  mzMainSize() { if (oldMainSize === undefined) { oldMainSize = null; try { oldMainSize = JSON.parse(localStorage.getItem(MAIN_SIZE_KEY) ?? "null"); } catch {} } const v = shared(MAIN_SIZE_KEY) ?? oldMainSize; return MAIN_SIZES.includes(v) ? v : 1; }
  mzMainSizeSet(v) { if (MAIN_SIZES.includes(v)) setShared(MAIN_SIZE_KEY, v); }
  /** The settings menu's line for it: a press changes it at once, the menu stays; at either end that button is faint and does nothing. */
  mzMainSizeRow(h, text) {
    const size = this.mzMainSize(), btn = (d) => { const to = MAIN_SIZES[MAIN_SIZES.indexOf(size) + d]; return div().id(d < 0 ? "main-size-minus" : "main-size-plus").flex_none().w(26).h(26).flex().items_center().justify_center().rounded(6).border(1).border_color(P.line).text_size(text).font_weight(700).text_color(P.ink).child(d < 0 ? "−" : "+")
      .when(to == null, (e) => e.opacity(0.35)).when(to != null, (e) => e.cursor_pointer().hover((s) => s.bg(P.raised)).on_click((_e, c2) => { this.mzMainSizeSet(to); c2.notify(); })); };
    return h_flex().id("main-size").w_full().flex_none().h(h).px(10).gap(10).items_center().child(div().flex_none().w(16)).child(div().flex_1().min_w(0).truncate().text_size(text).text_color(P.ink).child("메인시스템 크기"))
      .child(h_flex().flex_none().gap(4).items_center().child(btn(-1)).child(div().w(48).flex().justify_center().text_size(text).text_color(P.ink).child(`${Math.round(size * 100)}%`)).child(btn(1)));
  }
  // 자동 정렬: every work space back to its home round the carrier, the carrier back in the middle.
  mzAutoArrange(cx) {
    const m = this.mz; m.place = {}; try { localStorage.setItem(PLACE_KEY, "{}"); } catch {} this.mzCarrierSet(null);
    this.mzLog("작업 공간 자동 정렬"); cx.notify();
  }
  // ---- dragging on the floor: the empty floor turns the radar plane (left / right: round, up / down: tilt); a planet in the cluster is moved to another place.
  mzDragMove(e, cx) {
    const m = this.mz, p = e?.local_position, d = m?.pdrag ?? m?.cdrag ?? m?.rdrag; if (!d || !p) return;
    if (e.pressed_button !== "left") { this.mzDragEnd(cx); return; } // the button went up outside the floor
    const dx = p.x - d.x, dy = p.y - d.y;
    if (!d.on && Math.hypot(dx, dy) < 5) return;
    const first = !d.on; d.on = true; SCENE.fxUntil = Date.now() + 300; // (the moons' view runs at 60 a second; the floor is redrawn only when what it shows changes)
    if (d === m.cdrag) { d.px = p.x; d.py = p.y; cx.notify(); return; } // the carrier: it alone moves, under the pointer (the planets stay)
    if (d === m.pdrag) { d.px = p.x; d.py = p.y; if (first) cx.notify(); return; } // the faded planet left behind (the one under the pointer is the moons' view's)
    SCENE.tilt = Math.max(TILT_MIN, Math.min(TILT_MAX, d.tilt + dy * 0.003));
    SCENE.yaw = d.yaw + dx * 0.008;
    if (first) cx.notify(); // the "시점 초기화" button
  }
  mzDragEnd(cx) {
    const m = this.mz, pd = m?.pdrag, rd = m?.rdrag, cd = m?.cdrag; if (!pd && !rd && !cd) return;
    const put = cd?.on && m.cl ? this.mzCarrierAt(m.cl.x, m.cl.y, m.cl.w, m.cl.h) : null; // where it is let go, as last drawn (no jump)
    m.pdrag = m.rdrag = m.cdrag = null; if (cd?.on && SCENE.hot === CARRIER) SCENE.hot = null; // (a leave during the drag was not heard)
    if (put) { const c = m.cl; this.mzCarrierSet([Math.round((put[0] / c.w) * 1e4) / 1e4, Math.round((put[1] / c.h) * 1e4) / 1e4]); this.mzLog("메인 위치 변경"); }
    if (pd?.on && m.cl && pd.px != null) { const c = m.cl, i = c.keys.indexOf(pd.key), off = c.off.get(pd.key) ?? [0, 0]; // where it was let go: the planet's new place (its depth kept), saved
      if (i >= 0) { m.place = { ...(m.place ?? {}), [pd.key]: clusterDrop(c.Ps, i, pd.px - c.x - off[0], pd.py - c.y - off[1], 0, TILT, c.w, c.h, c.sizes, c.box) };
        try { localStorage.setItem(PLACE_KEY, JSON.stringify(m.place)); } catch {}
        this.mzLog(`작업 공간 위치 변경 · ${pd.title}`); } }
    if (pd?.on || rd?.on || cd?.on) this.dragAt = Date.now(); // (office.js justDragged: the click that ends a drag opens nothing)
    cx.notify();
  }

  // ---- the top band in the MOSSES layout (main.js band()): the mark, CLUSTER (back to every system), the menus MAIN and REPORT, the state counts, the link, the switches
  mzBand(list, x) {
    const now = Date.now(), cur = starGroups(list).find((s) => s.key === shared("hansol.mzView")?.key), picked = shared("hansol.pick")?.state, cvOn = carrierOn(), rpOn = reportOn(), nRep = unreadNow(), vo = voiceNow();
    const fitAt = (w) => bandFit(w, { nRep, chips: x.states.map((st) => { const n = x.members(st.key).length; return [BAND_EN[st.key] ?? st.label, pad2(n), x.caret(n)]; }), linked: pad2(list.length), sw: !!x.sw, win: !!x.win }), fit = fitAt(this.bandW ?? 1920);
    let hasHot = false;
    const crumb = (id, label, on, press, n = 0) => cutRow(h_flex().id(id).flex_none().items_center(), 24, 8, on ? NEON + "1c" : "#00000000", on ? NEON : "#00000000",
      h_flex().px(4).gap(5).items_center().child(div().whitespace_nowrap().text_size(11).font_weight(600).text_color(on ? NEON : P.muted).when(!!press, (e2) => e2.hover((s) => s.text_color(tn("#ffffff")))).child(label))
        .when(n > 0, (e2) => e2.child(div().flex_none().text_size(11).font_family(MONO).font_weight(700).text_color(FLAG_C).child(String(n)))))
      .when(!!press, (el) => el.cursor_pointer().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); press(); }));
    // 2026-12-15 (user) MAIN and REPORT are MOSSES's menus: framed buttons even when closed (as Color and the gear), the neon line when open, brighter under the pointer
    const menu = (id, label, on, press, n = 0) => cutRow(h_flex().id(id).flex_none().items_center().cursor_pointer().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); press(); }), 28, 9, on ? NEON + "1c" : tn("#0a132399"), on ? NEON : tn("#8fb4d84d"),
      h_flex().h(20).px(4).gap(5).items_center().hover((s) => s.bg(NEON + "22")).child(div().whitespace_nowrap().text_size(11).font_weight(600).text_color(on ? NEON : P.ink).child(label))
        .when(n > 0, (e2) => e2.child(div().flex_none().text_size(11).font_family(MONO).font_weight(700).text_color(FLAG_C).child(String(n)))));
    const chip = (st) => {
      const people = x.members(st.key), n = people.length, sel = picked === st.key && n > 0, hot = st.key === "blocked" && n > 0;
      if (hot) hasHot = true;
      const color = st.key === "working" ? WORK : st.color;
      const dot = div().flex_none().w(7).h(7).rounded(4).bg(color), num = div().flex_none().text_size(13).font_family(MONO).font_weight(700).text_color(color).child(pad2(n));
      return cutRow(h_flex().id(`pill-${st.key}`).flex_none().items_center(), 28, 9, sel ? color + "22" : tn("#0a132399"), sel ? color : hot ? color + "88" : tn("#8fb4d82e"),
        h_flex().px(3).gap(7).items_center().tooltip(tipText(st.label)).when(n > 0, (el) => el.hover((s) => s.bg(color + "22")))
          .child(hot ? dot.opacity(pulseAt(now, { from: 0.35, to: 1, period: 700 })) : dot)
          .when(fit.words, (el) => el.child(div().flex_none().text_size(11).font_weight(600).text_color(n ? P.ink : P.muted).child(BAND_EN[st.key] ?? st.label)))
          .child(num).when(!!x.caret(n), (el) => el.child(div().text_size(10).text_color(P.muted).child(x.caret(n)))))
        .when(n === 0, (el) => el.opacity(0.45)).when(n > 0, (el) => el.cursor_pointer())
        .on_mouse_down("left", (e) => { this.chipBox = e?.bounds ?? null; })
        .on_size_change((size) => { const w = Math.round(size?.width ?? 0), prev = shared("hansol.chipw") ?? {}; if (w > 0 && prev[st.key] !== w) setShared("hansol.chipw", { ...prev, [st.key]: w }); })
        .on_click((e) => this.pressChip(st, people, e));
    };
    const iconTool = (id, name, tip, colour, on = false) => cutRow(h_flex().id(id).flex_none().items_center().cursor_pointer().tooltip(tipText(tip)), 28, 9, on ? NEON + "1c" : tn("#0a132399"), on ? NEON : tn("#8fb4d84d"),
      h_flex().w(22).h(20).justify_center().items_center().hover((s) => s.bg(NEON + "22")).child(icon(name, 15, colour)));
    const root = h_flex().id("hud-band").size_full().px(16).gap(12).items_center().bg(tn("#0a1323")).rounded(R_OUT).border(1).border_color(tn("#8fb4d82e")).text_color(P.ink)
      .on_size_change((size, cx) => { const was = this.bandW ?? 1920, now = size?.width ?? was; this.bandW = now; if (fitAt(was) !== fitAt(now)) cx.notify(); })
      .child(div().flex_none().w(22).h(22).child(svg(turnSrc("ring-seg", now, 9000)).absolute().w(22).h(22).text_color(NEON)).child(div().absolute().left(9).top(9).w(4).h(4).rounded(2).bg(tn("#ffffff"))))
      .child(div().flex_none().whitespace_nowrap().text_size(15).font_weight(700).text_color(tn("#f2f7fd")).child("MOSSES"))
      .child(h_flex().flex_none().ml(8).gap(6).items_center()
        .child(crumb("mz-crumb-cluster", "CLUSTER", !cur, cur ? () => {
          if (shared("hansol.view") === "board") this.mzEnter(null);
          else setShared("hansol.mosses", { cmd: "enter:0", at: Date.now() });
        } : null))
        .child(div().mx(2).w(1).h(20).bg(tn("#8fb4d82e")).flex_none())
        .child(menu("mz-crumb-carrier", "MAIN", cvOn, () => (cvOn ? closeDrawer() : openMain(cur?.key)))) // 2026-12-12 C the carrier's drawer: open / close
        .child(menu("mz-crumb-report", "REPORT", rpOn, () => (rpOn ? closeReportWindow() : openReport()), nRep))) // 2026-12-15 (user) the reports' own window; its number: unread
      .child(div().w(1).h(20).bg(tn("#8fb4d82e")).flex_none())
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().children(x.states.map((st) => chip(st))))
      .child(h_flex().flex_none().gap(6).items_center().child(div().w(6).h(6).rounded(3).bg(STATE.done.color).opacity(pulseAt(now, { from: 0.4, to: 1, period: 1600 }))).when(fit.link, (e) => e.child(cap(`Linked · ${pad2(list.length)}`, P.ink))))
      .when(!!x.sw, (el) => { const view = shared("hansol.view") === "board" ? "board" : "office";
        const seg = (key, label) => cutRow(h_flex().id(`view-${key}`).flex_none().items_center().cursor_pointer()
          .on_click(() => { setShared("hansol.view.at", Date.now()); setShared("hansol.view", key); }), 20, 6, view === key ? NEON + "26" : "#00000000", "#00000000",
          div().px(5).flex().items_center().text_size(11.5).font_weight(600).text_color(view === key ? NEON : P.muted).hover((s) => s.text_color(tn("#ffffff"))).child(label));
        return el.child(cutRow(h_flex().flex_none().items_center(), 28, 9, tn("#0a132399"), tn("#8fb4d84d"), h_flex().gap(2).items_center().child(seg("office", "RADAR")).child(seg("board", "BOARD")))); })
      .child(cutRow(h_flex().id("hansol-color").flex_none().items_center().cursor_pointer().tooltip(tipText("색 바꾸기", `지금: ${mzTheme().label}`)), 28, 9, tn("#0a132399"), tn("#8fb4d84d"),
        h_flex().px(3).gap(5).items_center().hover((s) => s.bg(NEON + "22"))
          .child(div().flex_none().w(9).h(9).rounded(5).bg(NEON)).child(cap("Color", P.ink)))
        .on_mouse_down("left", (e, cx) => { this.colorBox = e?.bounds ?? null; cx.stop_propagation(); })
        .on_click((_e, cx) => { cx.stop_propagation(); this.openColorMenu(this.colorBox); this.colorBox = null; }))
      .child(iconTool("mz-voice", "mic", vo.err ?? (vo.on ? `음성 끄기 · ${VOICE_WORD[vo.mode] ?? ""}` : "음성 켜기 · Ctrl+Shift+M"), vo.err ? ROSE : vo.on ? NEON : P.muted, !!vo.on).on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); voiceToggle(); })) // 2026-12-17 (#129)
      .child(iconTool("hansol-settings", "settings", "화면 배치와 앱 설정", NEON)
        .on_mouse_down("left", (e, cx) => { this.setBox = e?.bounds ?? null; cx.stop_propagation(); })
        .on_click(() => this.openSettingsMenu()));
    this.bandStep = Math.min(turnStep(9000), pulseStep(1600), hasHot ? pulseStep(700) : Infinity);
    if (x.win) root.child(x.win);
    return div().size_full().px(10).py(6).bg(tn("#050914")).child(root);
  }

  // ---- the status line under the floor in the MOSSES layout (main.js footer())
  mzFooter(n, spaces, fresh) {
    const rows = shared("hansol.mzBoard")?.rows; // the floor's own count (settled agents, spaces with agents), so the line agrees with OVERVIEW while a new agent waits (mzSettle)
    if (rows) { n = rows.length; spaces = new Set(rows.map((r) => r.space)).size; }
    const fact = (k, v) => h_flex().flex_none().gap(7).items_center().child(cap(k)).child(div().text_size(12.5).font_family(MONO).text_color(tn("#f2f7fd")).child(String(v)));
    return h_flex().id("hud-footer").size_full().px(20).gap(22).items_center().bg(tn("#050914")).border_t(1).border_color(tn("#8fb4d81a")).text_color(P.ink)
      .child(fact("SATELLITES", pad2(n))).child(fact("SYSTEMS", pad2(spaces))).child(h_flex().flex_none().gap(7).items_center().child(cap("SYNC")).child(div().text_size(11.5).text_color(P.muted).child(fresh)))
      .child(div().flex_1());
  }

  // The work spaces as systems in the person's order, with their agents by orbit (tab); shared by RADAR and BOARD.
  mzSystems(list) {
    const byId = new Map(list.map((a) => [a.id, a]));
    let systems = orderSystems(starGroups(list), shared("hansol.mzOrder")).map((s) => ({ ...s, rings: s.tabs.map((tb) => tb.ids.map((id) => byId.get(id)).filter(Boolean)).filter((r) => r.length) })).map((s) => ({ ...s, units: s.rings.flat() }));
    const hide = this.mzSettle(systems), pends = this.mzPends();
    for (const s of systems) for (const a of s.units) { const mine = pends.filter((so) => launchedAs(so, a)); if (mine.length && !mine.some((so) => so.key === s.key)) hide.add(a.id); } // a launched flagship not in its own space yet: not shown
    if (hide.size) systems = systems.map((s) => ({ ...s, rings: s.rings.map((r) => r.filter((a) => !hide.has(a.id))).filter((r) => r.length) })).map((s) => ({ ...s, units: s.rings.flat() })).filter((s) => s.units.length);
    return { byId, systems, units: systems.flatMap((s) => s.units) };
  }
  /** The missions whose launched flagship is still starting (the board's copy of this class has no sorties of its own: the saved ones). */
  mzPends() { return [...(this.mz?.sorties?.values() ?? Object.values(shared("hansol.mzSorties") ?? {}))].filter((so) => so.pend && !so.backAt); }
  /** A system's flagship, the one answer for every view: the one launched and still starting (2026-12-15: reachable or not, it is never a satellite), else the one on duty. */
  mzFlagOf(s) {
    const so = this.mzPends().find((x) => x.key === s.key), id = shared("hansol.mzFlag")?.[s.key];
    return (so && s.units.find((a) => launchedAs(so, a))) ?? s.units.find((a) => a.id === id && reachable(a)) ?? null;
  }
  // 2026-12-03 a new agent is shown once its place (planet / tab) has held SETTLE_MS (at most SETTLE_MAX_MS): a launch lands in one space first and is then moved
  // (office.auto_rooms), and the planet and the list disagreed for a moment. Everybody there at the first look is shown at once. -> the ids not shown yet.
  mzSettle(systems) {
    const m = this.mz, now = Date.now(), wait = (m.wait ??= new Map()), shown = (m.shown ??= new Set()), first = !m.settleInit, hide = new Set(), here = new Set(); m.settleInit = true;
    for (const s of systems) s.rings.forEach((r, k) => { for (const a of r) { here.add(a.id); const lost = a.source === "app" && !a.island; if ((first && !lost) || shown.has(a.id)) { shown.add(a.id); continue; } // (lost: its space not known yet, main.js items(); shown without one after LOST_MS)
      const place = `${s.key}|${k}`, w = wait.get(a.id); if (!w || w.place !== place) wait.set(a.id, { place, at: now, since: w?.since ?? now });
      const v = wait.get(a.id); if (lost ? now - v.since >= LOST_MS : now - v.at >= SETTLE_MS || now - v.since >= SETTLE_MAX_MS) { shown.add(a.id); wait.delete(a.id); } else hide.add(a.id); } });
    for (const id of shown) if (!here.has(id)) shown.delete(id);
    for (const id of [...wait.keys()]) if (!here.has(id)) wait.delete(id);
    return hide;
  }
  // What both views keep up to date on every draw: each terminal's tab, the work history and the status rows (shared).
  mzTrack(list, units, byId, now, cx) {
    const m = this.mz, amber = STATE.blocked.color;
    { const ids = Object.fromEntries(units.filter((a) => a.address).map((a) => [a.address, `T${a.tab || "-"}`])), key = JSON.stringify(ids); // each terminal's tab for the terminal windows' heads (never set in a draw)
      if (key !== m.idsKey) { m.idsKey = key; cx.timer.after(0, () => setShared("hansol.mzUnits", ids)); } }
    { const hist = (m.hist ??= JSON.parse(JSON.stringify(shared("hansol.mzHist") ?? {}))); let dirty = false; // what each agent worked on, as its work title changed (the last 8)
      for (const a of units) { const text = a.status === "blocked" ? "" : activityText(a), h = (hist[a.id] ??= []), last = h[h.length - 1];
        if (text && !sameWork(last?.text, text)) { pushWork(h, text, now); dirty = true; } // (a work coming back moves to the end: the 8 kept are all different)
        else if (a.status === "done" && last && !last.done) { last.done = now; dirty = true; } }
      for (const id of Object.keys(hist)) if (!byId.has(id) && now - (hist[id][hist[id].length - 1]?.at ?? 0) > 86400000) { delete hist[id]; dirty = true; }
      const sa = (m.stAt ??= new Map()); for (const a of units) { const k = stateOf(a).key, o = sa.get(a.id); if (!o) sa.set(a.id, { k, at: 0 }); else if (o.k !== k) { sa.set(a.id, { k, at: now }); this.mzBusy(200); } } // (first seen: no glow)
      const duty = new Set(Object.values(shared("hansol.mzFlag") ?? {})), pends = this.mzPends(), rows = units.map((a) => ({ chg: sa.get(a.id)?.at ?? 0, id: a.id, address: a.source === "app" ? a.address ?? null : null, name: nameOf(a), space: String(a.island_title ?? a.space ?? ""), tab: a.tab ?? null, st: stateOf(a).key, since: a.since ?? 0, task: taskOf(a), el: this.elapsedText?.(a) ?? "",
        helpers: Number(a.helpers) || 0, shells: Number(a.shells) || 0, parent: a.parent_id ?? null, kids: units.filter((x) => x.parent_id === a.id).length, flag: duty.has(a.id) || pends.some((so) => launchedAs(so, a)) })), key = JSON.stringify(rows); m.rows = rows;
      if (dirty || key !== m.boardKey) { m.boardKey = key; const copy = JSON.parse(JSON.stringify(hist)); cx.timer.after(0, () => { setShared("hansol.mzBoard", { at: Date.now(), rows }); if (dirty) setShared("hansol.mzHist", copy); }); } }
  }
  /** The news since the last look (log, toasts). */
  mzNews(list, byId) {
    const m = this.mz, amber = STATE.blocked.color;
    { const first = m.prev == null, { next, news } = newsSince(m.prev, list); m.prev = next;
      const crewing = new Set([...(m.sorties?.values() ?? [])].filter((so) => !so.backAt).flatMap((so) => so.crew)); // (2026-12-12 crew on a mission: their report is the flagship's, not the carrier log's)
      if (!first) for (const n of news) { const a = byId.get(n.id); if (a && !(n.kind !== "ask" && crewing.has(a.id))) this.mzLog(`${n.kind === "ask" ? "승인 요청 수신" : "작업 보고 수신"} · ${nameOf(a)}`, n.kind === "ask" ? amber : STATE.done.color);
        if (a && n.kind === "ask") { try { notify({ title: "승인 요청", body: `${String(blockedText(a) ?? "").slice(0, 80)} · ${String(a.island_title ?? a.space ?? "")}` }); } catch {} } } }
  }

  /** 2026-12-17 (#106) What must go on whether or not the floor is drawn (BOARD, a small window, a draw the App stopped): the news, flagships joining, what they say of their orders, their reports.
   *  On main.js's timer alone, never in a draw; the draws read what it leaves (shared, m.open, m.away). */
  mzKeep(cx) {
    if (!this.isMosses()) return; this.mzInit();
    const m = this.mz, now = Date.now(), list = this.items(); if (list.length) m.any = true; else if (!m.any && now - (m.t0 ??= now) < 30000) return; // (nothing read yet; later: every agent is closed)
    this.mzMissions();
    const { byId, systems } = this.mzSystems(list), fl0 = shared("hansol.mzFlag") ?? {};
    this.mzNews(list, byId); this.mzFlagJoin(systems, now, cx); this.mzCrewJoin(systems, now);
    { const key = [...m.sorties].map(([k, so]) => `${k}:${so.flow.length}:${so.pend ?? ""}:${so.pid ?? ""}:${so.late ?? ""}:${so.more ?? 0}:${so.flag ?? ""}:${so.backAt ?? 0}:${so.ids.length}`).join("|"); if (key !== m.soKey) { m.soKey = key; setShared("hansol.mzSorties", Object.fromEntries(m.sorties)); } } // (saved when a mission changes)
    const fl = shared("hansol.mzFlag") ?? fl0, all = shared("hansol.mzOrders") ?? {}, next = {}, open = {}, lines = {}, away = (m.away ??= new Map()), scans = (m.scans ??= new Map()), seen = (m.flagSeen ??= new Map()), asked = (m.baseAsk ??= new Set()), wait = new Set();
    for (const key of new Set([...systems.map((s) => s.key), ...Object.keys(all)])) {
      const s = systems.find((x) => x.key === key) ?? { key, title: key.slice(key.indexOf(":") + 1), units: [] }, was = all[key] ?? [], acked = ackOrders(was, list, now), os = acked ?? was; // 2026-12-15 the orders a flagship (the one on duty or one put down) labelled done: ended, each alone
      if (acked) next[key] = acked;
      const left = os.filter((o) => !orderDone(o) && o.mark !== "keep"), live = left.filter((o) => !undelivered(o)); if (left.length) lines[key] = left.map((o) => ({ n: o.n, to: o.to ?? o.sent?.id ?? fl[key] ?? null, at: o.at, plan: o.plan, sent: o.sent, title: String(o.text ?? "").split("\n").find((t) => t.trim())?.slice(0, 80) ?? "" })); // (lines: the ones not delivered too, as the floor shows them: a draw reads no orders, orders_read_once.test.mjs)
      if (live.length) open[key] = live.map((o) => ({ at: o.at, to: o.to ?? o.sent?.id ?? fl[key] ?? null, plan: o.plan }));
      for (const { to } of open[key] ?? []) if (!byId.has(to)) { wait.add(to); if (!away.has(to)) away.set(to, now); }
      // the reports: looked for when the flagship stops (and when first seen), when it says an order is done, every 30 s for 10 minutes while an ended order is in no report, every 5 minutes while one is open; a look that failed, again (5 times)
      const a = s.units.find((u) => u.id === fl[key]), k = a && stateOf(a).key, k0 = a && seen.get(a.id), q = scans.get(key) ?? { at: 0, bad: 0 }, late = os.filter((o) => o.endAt != null && now - o.endAt < 600000); if (a) seen.set(a.id, k);
      const lost = now - q.at >= 30000 && late.length > 0 && (() => { const reps = reportsNow(); return late.some((o) => !reportOf(o, reps)); })(), gap = lost || (q.bad > 0 && q.bad < 5) ? 30000 : live.length ? 300000 : Infinity;
      if ((a && k !== "working" && (k0 === undefined || k0 === "working")) || os.some((o, i) => o.endAt != null && was[i].endAt == null) || now - q.at >= gap) {
        scans.set(key, { ...q, at: now }); const dir = a?.cwd || os.filter((o) => o.dir).at(-1)?.dir || s.units.find((u) => u.cwd)?.cwd, so = m.sorties.get(key);
        cx.spawn(async () => { const ok = await this.mzReportScan(s, dir, a ? nameOf(a) : null, so); scans.set(key, { ...scans.get(key), bad: ok === false ? q.bad + 1 : 0 }); }); }
      for (const o of os) if (o.base == null && now - (o.at ?? 0) < 60000 && !asked.has(`${key}|${o.at}`)) { asked.add(`${key}|${o.at}`); this.mzOrderBase(key, o.at, o.dir); } // an order without its folder list yet (a minute at most: later, files made since would count as there before)
    }
    for (const id of [...away.keys()]) if (!wait.has(id)) away.delete(id);
    if (Object.keys(next).length) setShared("hansol.mzOrders", { ...(shared("hansol.mzOrders") ?? {}), ...next });
    if (JSON.stringify([open, lines]) !== JSON.stringify([m.open ?? {}, m.lines ?? {}])) { m.open = open; m.lines = lines; cx.notify(); }
  }
  /** 2026-12-17 (#129) Orders by voice (mz-voice.js, docs/mosses-voice.md): what was heard, done as a hand would in the MAIN drawer (the text goes into its order box, "실행" sends it), and what is said back.
   *  On main.js's timer alone, never in a draw. */
  async mzVoice(cx) {
    const c = this.feed?.config; if (!this.isMosses()) { await voiceAway(); return; } if (!this.mz || !c?.python || !c.collector) return;
    const got = await voiceLook(c.python, c.collector.replace(/[^\\/]*$/, "voice.py")); if (!got) return;
    const now = Date.now(), { systems } = this.mzSystems(this.items()), sysNow = () => shared("hansol.mzCarrier")?.sys ?? null, box = () => { try { return String(this.mzOrderIn?.value() ?? "").trim(); } catch { return ""; } };
    if (got.started) this.mzV = { picked: false, sys0: null, draft: "", heardAt: 0, newsAt: 0, asks: null, ended: null, late: [], sent: [], news: [] };
    const v = this.mzV; if (!v) return;
    const chosen = () => v.picked || (sysNow() != null && sysNow() !== v.sys0); // (by its number, or by a press on its row since it was called)
    const show = () => { if (shared("hansol.view") === "board") { setShared("hansol.view.at", Date.now()); setShared("hansol.view", "office"); } if (!carrierOn()) openMain(); };
    for (const e of got.events) for (const a of heard(e, !e.wake && chosen(), box())) { v.heardAt = now;
      if (a.act === "open") { show(); v.picked = false; v.sys0 = sysNow(); v.draft = box(); } // (the answer is voice.py's chime: "네" said aloud kept it from hearing the order)
      if (a.act === "pick") { const s = systems[a.i - 1]; if (s) { show(); openCarrier(s.key); v.picked = true; voiceSay(`${numSay(a.i)} ${s.title}`); } else voiceSay(`${numSay(a.i)}은 없습니다. ${numSay(systems.length)}까지 있습니다.`); }
      if (a.act === "add") { show(); const was = box(); this.mzOrderIn?.set_value(was ? `${was} ${a.text}` : a.text); }
      if (a.act === "clear") { const was = box(); this.mzOrderIn?.set_value(""); v.draft = ""; voiceSay(was ? "지웠습니다." : "지울 내용이 없습니다."); }
      if (a.act === "send") { const i = systems.findIndex((s) => s.key === sysNow()), s = systems[i], t = Date.now();
        if (!box()) voiceSay("보낼 내용이 없습니다."); else if (!chosen() || !s) voiceSay("원번, 투번처럼 번호를 말해 주세요.");
        else if (v.draft && box().startsWith(v.draft)) { v.draft = ""; voiceSay("전에 적어 둔 글이 있습니다. 함께 보내려면 실행, 지우려면 취소."); }
        else { this.mzOrderFleet(s, cx, this.mzOrderIn, box() + HEARD_NOTE); if (this.mzCmdErr?.at >= t) voiceSay(this.mzCmdErr.text); else { v.picked = false; v.sys0 = sysNow(); v.sent.push({ key: s.key, at: t }); voiceSay(`${numSay(i + 1)} ${s.title}에 보냅니다.`); } } }
      if (a.act === "status") { const asks = this.mzAsks(systems); voiceSay(statusText(systems.map((s) => ({ title: s.title, open: (this.mz.lines?.[s.key] ?? []).filter((o) => !sentMark(o)?.bad).length, ask: asks.filter((q) => q.s.key === s.key).length })))); }
      if (a.act === "rest") { voiceSay("대기합니다."); voiceRest(); }
      if (a.act === "off") { await voiceOff(); return; } }
    if (got.events.length) cx.notify();
    if (now - v.newsAt >= 2000) { v.newsAt = now; await this.mzVoiceNews(v, systems, now); }
    // the news wait for the end of what the person is saying (it hears nothing while it speaks)
    if (v.news.length && !got.hearing && now - v.heardAt > 6000 && !(voiceNow().mode === "listen" && box())) voiceSay(v.news.shift());
  }
  /** What the voice tells by itself: a decision asked for, an order that ended (its line in the combined report), one given by voice that did not arrive. None of what was there when it was turned on. */
  async mzVoiceNews(v, systems, now) {
    const all = shared("hansol.mzOrders") ?? {}, name = (key) => systems.find((s) => s.key === key)?.title ?? key.slice(key.indexOf(":") + 1);
    const asks = new Map(this.mzAsks(systems).map((q) => [`${q.a.id}|${q.halt}|${q.text}`, `${q.s.title}, ${q.halt ? "멈춤" : "결정 필요"}. ${q.text}`])); if (v.asks) for (const [k, t] of asks) if (!v.asks.has(k)) v.news.push(t); v.asks = new Map([...[...(v.asks ?? [])].filter(([, at]) => now - at < 60000), ...[...asks.keys()].map((k) => [k, now])]); // (one out of the list for a moment is not told again)
    const ended = Object.entries(all).flatMap(([key, os]) => os.filter((o) => o.endAt != null).map((o) => ({ key, o, id: `${key}|${o.at}` }))); if (v.ended) v.late.push(...ended.filter((x) => !v.ended.has(x.id)).map((x) => ({ ...x, since: now }))); v.ended = new Set(ended.map((x) => x.id));
    for (const x of v.late.splice(0)) { const rep = reportOf(all[x.key]?.find((o) => o.at === x.o.at) ?? x.o, reportsNow()); if (!rep && now - x.since < 60000) { v.late.push(x); continue; } // (its report comes a little later)
      const md = rep ? await this.mzReportText(rep.path) : null, g = md?.text ? reportGist(md.text) : null; v.news.push(`${name(x.key)}, 지령 ${x.o.n ?? ""}번 끝남. ${g?.by?.[x.o.n] ?? g?.lines?.[0] ?? ""}`); }
    v.sent = v.sent.filter((x) => { const o = all[x.key]?.find((y) => y.at >= x.at), st = o?.sent?.st, lost = st === "failed" || st === "unsure"; if (lost) v.news.push(`${name(x.key)}, 지령 ${o.n ?? ""}번 ${sentMark(o)?.text ?? "전달 실패"}`); else if (o?.sent?.hold && st === "wait" && !x.hold) { x.hold = true; v.news.push(`${name(x.key)}, 승인 대기가 끝나면 보냅니다.`); } return !lost && st !== "ok" && now - x.at < 40 * 60000; }); // (one being sent again is not lost yet: given up at 30 min, mz-deliver.js)
  }
  /** How the orders os (open ones that arrived) of the flagship id stand, it and whoever works for it taken together (mz-report.js standOf): the badge, the ship, the middle picture and an order's line all ask this.
   *  Its crew: named in an order's plan, added by it, or in its mission. */
  mzStand(systems, key, id, os = (this.mz.open?.[key] ?? []).filter((o) => o.to === id)) {
    const m = this.mz, now = Date.now(), units = systems.flatMap((s) => s.units), f = units.find((a) => a.id === id), so = m.sorties?.get(key), plan = new Set(os.flatMap((o) => String(o.plan ?? "").split(/[,\s]+/)));
    if (!f && os.length && now - (m.away?.get(id) ?? now) < AWAY_MS) return "working"; // (out of the list for a moment: moved, or not read yet)
    const one = (a) => ({ state: a.status !== "blocked" && (Number(a.helpers) > 0 || (a.status === "done" && a.shell_active)) ? "working" : stateOf(a).key, since: a.since });
    return standOf(f ? one(f) : null, units.filter((a) => a.id !== id && (plan.has(a.address) || a.parent_id === id || (so?.flag === id && so.crew.includes(a.id)))).map(one), Math.max(0, ...os.map((o) => o.at ?? 0)), now);
  }
  /** The flagship a's, as every view shows it (the review command flagst first). */
  mzFlagStand(systems, key, a) { const look = this.mz.flagLook; return look && STATE[look] ? (look === "blocked" ? "decision" : look) : this.mzStand(systems, key, a.id); }

  /** An open order's word (mz-report.js orderWord), by how its own flagship stands with all its orders, as the ship and the badge (one waiting its turn while the crew does another is not 멈춤). */
  mzWord(systems, key, o, to = o.to) { return orderWord(o, undelivered(o) ? null : this.mzStand(systems, key, to)); }
  /** 2026-12-17 (#106, B1) Who waits for the person, with what: a flagship that asks or has stopped (mzFlagStand), and any other agent waiting for an approval. The longest waiting first, the stopped ones last. */
  mzAsks(systems) {
    const out = [], units = systems.flatMap((s) => s.units);
    for (const s of systems) { const f = this.mzFlagOf(s); for (const a of s.units) if (a.id === f?.id ? this.mzFlagStand(systems, s.key, a) === "decision" : needsDecision(a)) out.push({ a, s, halt: false, text: (taskOf(a) || "승인 대기").replace(/^answer:\s*/i, "") }); }
    for (const [key, os] of Object.entries(this.mz.open ?? {})) for (const id of new Set(os.map((o) => o.to))) { const a = units.find((u) => u.id === id); if (!a || this.mzStand(systems, key, id) !== "stopped") continue; // (by who took the order: one put down or moved away since, too)
      const o = this.mz.lines?.[key]?.filter((x) => x.to === id && !undelivered(x)).at(-1); out.push({ a, s: systems.find((s) => s.key === key) ?? { key, title: key.slice(key.indexOf(":") + 1) }, halt: true, text: `${o?.n ? `#${o.n} ` : ""}멈춤${o?.title ? ` · ${o.title}` : ""}` }); }
    return out.sort((p, q) => p.halt - q.halt || (p.a.since ?? 0) - (q.a.since ?? 0));
  }
  /** The whole MOSSES floor into `shell` (the office's root); returns this.floorTail(...). left: { width, height } of the floor. */
  mossesFloor(shell, list, sel, left, termOn, cx) {
    this.mzInit();
    const m = this.mz, now = Date.now();
    list = list ?? []; m.nFloor = (m.nFloor ?? 0) + 1;
    { const rq = shared("hansol.mosses"); if (rq?.at && rq.at !== m.cmdAt) { m.cmdAt = rq.at; if (now - rq.at < 15000) { // a review command (herdr-app do hansol.mosses:<what>, room.js)
      const [what, arg] = String(rq.cmd).split(":");
      if (what === "note" || what === "unnote") m.noteReq = [what, String(rq.cmd).slice(what.length + 1)]; // note:<system>:<text> = an order kept as sent (mzOrderNote) without sending it; unnote:<system> = those removed (the review pictures of the 지령·보고 bundles)
      if (what === "report" || what === "reportopen" || what === "replist") m.repReq = [what, String(rq.cmd).slice(what.length + 1)]; // report:<system> = every folder looked at, as when a flagship stops (mz-report.js); reportopen:<system> = its newest report under its order in the 기함 지령 window; replist:<system> = the 기함 보고서 window
      if (what === "sendtest") cx.timer.after(0, (c2) => c2.spawn(async () => this.mzSendTest(arg))); // sendtest:<address> = a 21-line order sent the real way to a test terminal (label mz.probe=1 only, W2 check)
      if (what === "carrier") { const v = String(rq.cmd).split(":").slice(1, 3).map(Number); this.mzCarrierSet(v.length === 2 && v.every(Number.isFinite) ? v : null); } // carrier:<x>:<y> = the carrier put there in the cluster (shares of the scene, as a drag leaves it); carrier:off = back in the middle
      if (what === "flagst") m.flagLook = arg && arg !== "off" ? arg : null; // flagst:<working|blocked|done|idle|off> = the flagship ships drawn in that state (review pictures only)
      if (what === "hot") { const v = String(rq.cmd).slice(4), fl = v.match(/^flag(?::(\d+))?$/); SCENE.hot = v === "off" ? null : fl ? (SCENE.flagSpots ?? [])[(Number(fl[1]) || 1) - 1]?.id ?? null : v; } // hot:<agent id>|carrier|flag[:<n>]|off = a pointer on that end (flag: the n-th flagship drawn, 1 if no n) (the link lines' strong look, for a review picture); MzOrbit redraws on the change
      if (what === "fold") { const k = String(rq.cmd).slice(5), all = { ...(shared("hansol.mzFold") ?? {}) }; if (all[k]) delete all[k]; else all[k] = true; cx.timer.after(0, () => setShared("hansol.mzFold", all)); } // fold:<work space> = as a press on its head in AGENT STATUS (folds / unfolds)
      if (what === "sysfold") m.sysFoldReq = String(rq.cmd).slice(8); // sysfold:<work space> = as a press on the ▾ / ▸ before its planet's name
      if (what === "mainsize") cx.timer.after(0, () => this.mzMainSizeSet(Number(arg))); // mainsize:<0.7|0.85|1|1.25|1.5|2> = the middle picture's size, as the settings menu sets it
      if (what === "cmd") m.cmdReq = String(rq.cmd).slice(4); else if (what === "pick" || what === "flag" || what === "sys" || what === "pop") m.cmdTap = [what, String(rq.cmd).slice(what.length + 1)]; // sys:<system> = the console's system (OVERVIEW); pick:<system>:<n> / flag:<system>:<n> = the n-th reachable satellite's chip / crown; cmd:<system>:<text> = typed and sent. Nothing happens unless <system> is the console's system (2026-12-11: a reload had moved the console to another system and a test order reached real agents)
      if (what === "screen") { const [, , px, py] = String(rq.cmd).split(":"); cx.timer.after(0, () => { if (arg === "report") openReport(); else if (arg === "carrier") { openCarrier(); if (px === "dock") setShared("hansol.mzDrawerAt", null); else if (px != null && py != null) setShared("hansol.mzDrawerAt", { x: Number(px) || 0, y: Number(py) || 0 }); } else { closeDrawer(); closeReportWindow(); } }); } // screen:carrier[:<x>:<y>|:dock]|report|off = the MAIN drawer shown (moved to x, y / back in its place) / the REPORT window / both closed
      if (what === "peek") m.peek = arg !== "off"; else if (what === "boot") { m.bootAt = now; this.mzBusy(BOOT_MS + 2000); } else if (what === "stat") cx.timer.after(0, () => setShared("hansol.mzStat", { n: SCENE.n ?? 0, moons: SCENE.nMoons ?? 0, orbitMs: SCENE.ms ?? 0, orbitCut: SCENE.cut ?? 0, floor: m.nFloor, draw: this.drawMs ?? null, shapes: { ...SHAPES }, at: Date.now() })); else if (what === "fx") SCENE.fx = now + 30000; else if (what === "fire") m.fireReq = [(Number(arg) || 1) - 1, Math.max(1, Number(String(rq.cmd).split(":")[2]) || 1)]; /* fire:<n>[:<slow>] = the n-th system's order flight played, nothing sent (slow: n times slower, for the review pictures) */ else if (what === "recall") { const [, w, sl] = String(rq.cmd).split(":"); m.recallReq = [w ?? "", Math.max(1, Number(sl) || 1)]; } /* recall:<n or work space name>[:<slow>] = that system's flagship recall played, nothing ends (slow: n times slower) */ else if (what === "arrive") m.arriveReq = Number(arg) || 1; else if (what === "menu") m.menuReq = arg ?? "0"; else if (what === "openid") m.openId = String(rq.cmd).slice(7); else if (what === "lock") m.lockN = Number(arg) || 0; else if (what === "open") m.openN = Number(arg) || 0; else if (what === "enter") { m.enterN = arg == null ? -1 : Number(arg) || 0; WARP.nextSlow = Math.max(1, Number(String(rq.cmd).split(":")[2]) || 1); } /* enter:<n>[:<slow>] (slow: the warp n times slower, for the review pictures) */ else if (what === "view") { const [, yw, tl] = String(rq.cmd).split(":"); SCENE.yaw = Number(yw) || 0; SCENE.tilt = Math.max(TILT_MIN, Math.min(TILT_MAX, Number(tl) || TILT)); } else if (what === "order") { const [, f, t] = String(rq.cmd).split(":"); m.orderReq = [Number(f) - 1, Number(t) - 1]; } // view:<yaw>:<tilt> = as a drag on the empty floor; order:<from>:<to> = as a planet dragged to another place (1-based) // enter:<n> = into the n-th system, enter:0 = back to the cluster // lock:<n> = lock the n-th satellite without opening its channel
    } } }
    const x0 = Math.max(this.termPanel && !this.demo?.() ? PANEL_STRIP_W : 0, m.peek ? Math.round(left.width * 0.49) : 0); // peek: the review pictures (the console in the right half). The open list lies over the floor: the floor keeps its place (2026-12-03)
    const W = Math.max(0, left.width - this.fitMargin() - x0), H = left.height;
    // the view of space: the picture covers the floor, a layer of stars drifts across it (the carrier is under way)
    { const k = Math.max(left.width / 1920, left.height / 1200), st = mzTheme().stars;
      Object.assign(SKY, { w: left.width, h: left.height, stars: st });
      shell.child(div().absolute().left(0).top(0).w(left.width).h(left.height).bg(tn("#01030c")).overflow_hidden()
        .child(backdrop(left.width, left.height, k)) // (2026-12-10 the colour theme's picture; the stars show as much as the theme wants)
        .child(this.mzSky ?? skyStars(left.width, left.height, st, now))); }
    if (W < 360 || H < 240) return this.floorTail(shell, list, sel, left, termOn, cx);

    this.ph("mz-data");
    // ---- the data: systems (work spaces), satellites (agents, numbered in the systems' order), incoming (waiting approvals)
    this.mzMissions(); const { byId, systems, units } = this.mzSystems(this.mzQuiet(list));
    if (m.cmdTap || m.cmdReq != null) this.mzReview(systems, cx);
    if (m.noteReq) { const [what, t] = m.noteReq, cut = t.indexOf(":"), title = cut > 0 ? t.slice(0, cut) : t, s = systems.find((x) => String(x.title) === title); m.noteReq = null;
      if (s && what === "note" && cut > 0) this.mzOrderNote(s, t.slice(cut + 1), "점검", null);
      if (s && what === "unnote") { const all = shared("hansol.mzOrders") ?? {}, test = (all[s.key] ?? []).filter((o) => o.flag === "점검"), reps = test.flatMap((o) => o.reps ?? []); setShared("hansol.mzOrders", { ...all, [s.key]: (all[s.key] ?? []).filter((o) => o.flag !== "점검") });
        if (reps.length) { const k = { ...(shared("hansol.mzReports") ?? {}) }; for (const p of reps) delete k[p]; setShared("hansol.mzReports", k); } } } // (a report that came under a review order is forgotten: the next look finds it again under a real order)
    if (m.sysFoldReq != null) { const s = systems.find((x) => String(x.title) === m.sysFoldReq); m.sysFoldReq = null; if (s) cx.timer.after(0, () => sysFold(s.key)); }
    if (m.repReq) { const [what, t] = m.repReq; m.repReq = null; this.mzReportScanAll(systems).then(() => { const s = systems.find((x) => String(x.title) === t); if (what !== "report") openReport(reportPick(s?.key ?? null)); }); }
    if (m.menuReq != null) { const sy = systems[Number(m.menuReq) || 0]; this.mzMenuOpen = m.menuReq === "off" || !sy ? null : { key: sy.key, at: now }; m.menuReq = null; this.mzBusy(1300); } // (review: hansol.mosses:menu:<n>|off)
    if (m.orderReq) { const [f, t] = m.orderReq, keys = systems.map((s) => s.key); m.orderReq = null; cx.timer.after(0, () => setShared("hansol.mzOrder", moveOrder(keys, f, t))); }
    { const seen = (m.seen ??= new Set()), born = (m.born ??= new Map()), gone = (m.gone ??= new Map()), first = !m.seenInit, ships = new Set(systems.map((s) => this.mzFlagOf(s)?.id)); m.seenInit = true; // arrivals and departures (none on the first look)
      for (const a of units) if (!seen.has(a.id)) { seen.add(a.id); if (!first) { if (!ships.has(a.id)) born.set(a.id, now); gone.delete(a.id); this.mzBusy(FLY_MS + FX_MS); } } // (a flagship: its ship's flight alone, mzScene flagAt)
      for (const id of [...seen]) if (!byId.has(id)) { seen.delete(id); born.delete(id); const at = SCENE.last.get(id), pl = m.plates?.get(id);
        if (at) SCENE.ghosts.push({ ...at, at: now }); if (pl) gone.set(id, { ...pl, at: now }); this.mzBusy(FX_MS); }
      for (const [id, t] of born) if (now - t > FLY_MS + FX_MS) born.delete(id);
      for (const [id, g] of gone) if (now - g.at > FX_MS) gone.delete(id);
      if (m.arriveReq) { const a = units[m.arriveReq - 1]; m.arriveReq = 0; if (a) { born.set(a.id, now); this.mzBusy(FLY_MS + FX_MS); } } } // (review: hansol.mosses:arrive:<n> = the n-th satellite arrives again)
    if (m.lockN) { const a = units[m.lockN - 1]; m.lockN = 0; if (a) { this.selId = a.id; sel = a.id; } }
    if (m.openId) { const a = units.find((x) => x.id === m.openId); m.openId = null; if (a) cx.timer.after(0, (c2) => this.mzOpen(a, c2)); }
    if (m.openN) { const a = units[m.openN - 1]; m.openN = 0; if (a) cx.timer.after(0, (c2) => this.mzOpen(a, c2)); } // open:<n> = as a press on the n-th satellite
    const alerts = mailList(list), amber = STATE.blocked.color;
    this.mzTrack(list, units.filter((a) => !this.mzFlying(a, now)), byId, now, cx); // (a satellite still flying in: not counted, not listed yet)
    { const od = (m.ordered ??= new Map()); // 2026-12-11 a satellite that took an order: once it has worked and stopped, its report flies back to the carrier
      for (const [id, o] of od) { const a = byId.get(id), k = a ? stateOf(a).key : null;
        if (!a || now - o.at > 7200000) od.delete(id); else if (k === "working") o.work = true; else if (o.work && (k === "done" || k === "idle")) { od.delete(id); mzBeam(id, CARRIER, STATE.done.color, now); if (![...(m.sorties?.values() ?? [])].some((so) => so.flag === id)) this.mzLog(`지령 보고 · ${nameOf(a)}`, STATE.done.color); } } } // (a flagship's report: one line below, 기함 보고)
    { const msgs = this.feed?.state?.messages ?? [], last = m.msgAt; let top = last ?? 0; // agent -> agent (hc send between them, e.g. a flagship's orders): a beam from moon to moon (the first look only learns)
      for (const e of msgs) { if (last != null && e.at > last) { mzBeam(e.from, e.to, NEON, now);
        for (const so of m.sorties?.values() ?? []) if (so.flag && (e.from === so.flag || e.to === so.flag) && !so.backAt) { so.flow.push({ from: e.from, to: e.to, at: e.at }); if (so.flow.length > 40) so.flow.shift(); const mate = e.from === so.flag ? e.to : e.from; if (!so.crew.includes(mate)) so.crew.push(mate); if (e.to === so.flag) setShared("hansol.mzQuiet", { ...(shared("hansol.mzQuiet") ?? {}), [mate]: false }); } } // the flagship and its crew, both ways: the 기함 지령 window's 교신 log and the lines
        top = Math.max(top, e.at); } m.msgAt = top; }
    for (const [k, so] of m.sorties ?? []) { // 2026-12-12 the double flies back once every satellite it ordered has reported (m.ordered), and is gone after the flight
      { const busy = [so.flag, ...so.crew].some((id) => { const a = id && byId.get(id); return !!a && ["working", "blocked"].includes(stateOf(a).key); }); if (busy) so.calm = null; else so.calm ??= now; } // 2026-12-12 the mission lasts while its flagship or any of its crew works (the flagship rests between its turns)
      if (!so.backAt && !so.pend && so.ids.every((id) => !m.ordered?.has(id)) && so.calm && now - so.calm > 15000) { so.backAt = now; this.mzBusy(SORTIE_MS + 200); this.mzLog(`기함 보고 · ${so.title} · 지시 ${so.flow.filter((f) => f.from === so.flag).length} · 회신 ${so.flow.filter((f) => f.to === so.flag).length}`, STATE.done.color);
        if (so.crew.length) setShared("hansol.mzQuiet", { ...(shared("hansol.mzQuiet") ?? {}), ...Object.fromEntries(so.crew.map((id) => [id, false])) }); }
      if (so.backAt && now - so.backAt > SORTIE_MS) m.sorties.delete(k); }
    if (!m.booted && now - m.bootAt >= BOOT_MS) { m.booted = true; this.mzLog(`통신망 연결 · 행성계 ${systems.length} · 위성 ${units.length} · 수신 대기 ${alerts.length}`); }
    if (sel !== m.lastSel) { m.lastSel = sel; m.selAt = now; this.mzBusy(LOCK_MS + 700); }

    // ---- the frame: the scene (title, systems, the moons' own view) and the status panel
    const PAD = 22, X = x0 + PAD, AW = W - PAD * 2, TOP = 16, HEAD = 62, wide = AW >= 760;
    const RW = wide ? 380 : AW, PW = wide ? AW - RW - 18 : 0, SY = TOP + HEAD, SH = H - SY - 12;
    const root = div().id("mz-root").absolute().left(0).top(0).w(left.width).h(left.height)
      .on_mouse_down("right", (_e, c2) => { this.mzMenuClose(c2); })
      .on_mouse_down("left", (e, c2) => { this.mzMenuClose(c2); const p = e?.local_position; if (!p) return; c2.stop_propagation(); m.pdrag = null; m.rdrag = m.viewKey == null ? null : { x: p.x, y: p.y, yaw: SCENE.yaw, tilt: SCENE.tilt, on: false }; }) // (the cluster's view is fixed: an empty-floor drag there does nothing) // (a planet press whose release was missed must not take this drag) // (a press on anything pressable stops before this)
      .on_mouse_move((e, c2) => this.mzDragMove(e, c2)).on_mouse_up("left", (_e, c2) => this.mzDragEnd(c2)).on_hover((h, c2) => { if (!h) this.mzDragEnd(c2); });
    root.child(div().id("mz-empty").absolute().left(0).top(0).w(left.width).h(left.height).on_click((_e, c2) => { if (this.justDragged?.()) return; c2.stop_propagation(); if (this.open || this.termPick || this.selId) this.closePanel(c2); }));
    WARP.w = left.width; WARP.h = left.height;
    if (m.enterN != null) {
      const k = m.enterN > 0 ? systems[m.enterN - 1]?.key : null;
      m.enterN = null;
      const [px, py, size] = m.platesAt?.get(k ?? m.viewKey) ?? [X + PW / 2, SY + SH / 2, 160];
      this.mzWarpTo(k, px, py, cx, size);
    }
    const cur = systems.find((s) => s.key === shared("hansol.mzView")?.key) ?? null; // the entered system (null: the cluster)
    if (!cur && shared("hansol.mzView")?.key != null && m.booted) cx.timer.after(0, () => this.mzEnter(null)); // the entered system is gone: the view is the cluster for good
    if ((cur?.key ?? null) !== m.viewKey) { const first = m.viewKey === undefined; m.viewAt = first ? 0 : now; m.viewKey = cur?.key ?? null; this.mzBusy(1200); if (m.booted) this.mzLog(cur ? `행성계 진입 · ${cur.title}` : "성단 화면 복귀");
      if (!first && now - WARP.at > WARP_MS * WARP.slow) Object.assign(WARP, { at: now - WARP_SWITCH, x: X + PW / 2, y: SY + SH / 2, inward: !cur, size: 160, variant: planetFor(cur?.key), slow: 1 }); } // changed outside the radar: play the second half
    const vp = easeOut((now - (m.viewAt ?? 0)) / 700); // the view's change: 0 -> 1
    if (cur) { const S = Math.round(left.height * (0.86 + 0.08 * vp)); // inside a system: its planet close by, low on the left
      shell.child(image(`${A}/limb.png`).absolute().left(x0 - Math.round(S * 0.08)).top(left.height - Math.round(S * 0.86)).w(S).h(S).opacity(0.6 * vp)); }
    m.mid = [X + PW / 2, SY + SH / 2];
    this.ph("mz-scene");
    const cvOn = carrierOn() && wide; // 2026-12-12 C the MAIN drawer stands in the status column's place (the scene stays)
    this.mzTitle(root, X, TOP, systems, units, cur);
    SCENE.on = false; this.mzTop = null;
    SCENE.carrier = null;
    m.fresh = reportsNow().filter((r) => r.unread);
    if (PW > 0) { this.mzScene(root, X, SY, PW, SH, systems, this.mzLit(list, sel), cur);
      this.ph("mz-carrier");
      if (this.mzMoons) root.child(div().absolute().left(X).top(SY).w(0).h(0).child(this.mzMoons)); // 2026-12-12 user: the carrier on top: the satellites under it, MzOrbit (its beams, the hub's flash) over it
      if (this.mzNeon) root.child(div().absolute().left(X).top(SY).w(0).h(0).child(this.mzNeon));
{ const K0 = carrierK(PW), narrow = carrierNarrow(PW), K = !cur && m.cl?.hub ? K0 * this.mzMainSize() : Math.min(K0, Math.max(0.4, (HEAD + 10) / STATION_H)), CW = Math.round(STATION_W * K), CH = Math.round(STATION_H * K), tx = PW - CW - (narrow ? 20 : 34), ty = narrow ? 6 : TOP + (HEAD - CH) / 2 - SY; // (tx, ty: its place in a system, the title row on the right; narrow: no room there, a smaller ship in the scene's top right corner) // the carrier (the middle, MOSSES · 메인시스템); the orders leave from its centre
        const hub = !cur && m.cl?.hub, kx = hub ? hub[0] - CW / 2 : tx, ky = hub ? hub[1] - CH / 2 : ty; // 2026-12-12 user: in the cluster the carrier sits in the middle, the work spaces on a ring round it (mosses-model.js clusterRooms keeps them off it)
        const asks = this.mzAsks(systems), cs = this.mzCarrierState(asks.length); Object.assign(MAIN, { look: cs.look, k: K, ready: now - m.bootAt >= BOOT_MS }); const lw = Math.min(316, (hub ? PW - 161 : tx) - 24 - 640) /* (161: the picture in the middle takes nothing from the title row, whatever its size) */, askN = Math.min(asks.length, lw >= 180 ? 2 : 1), logs = lw >= 180 && askN < 2 ? m.log.slice(askN - 2) : []; const nRep = (m.fresh ?? []).length, plate = mainLog(lw, hub ? PW - 12 : tx - 10, cs.text, nRep); // the carrier at work: engines and deck lights faster, its state and last comm lines beside it (real values: mzCarrierState, mzLog); a narrow window: the state only
        const dim = hub && !m.cdrag?.on && overPlate(kx, ky, CW, CH, m.plates?.values()); // 2026-12-12 over a satellite's name plate (a narrow scene keeps the person's place as a fraction): the text shows through, the carrier stays on top
        root.child(div().id("mz-carrier").absolute().left(X + kx).top(SY + ky).w(CW).h(CH).opacity(dim ? 0.55 : 1).transition("opacity", { duration: 200, easing: "ease-out" }).cursor_pointer().tooltip(tipText(["메인시스템", cs.tip], cvOn ? "누르면 지령 창 닫기" : "누르면 지령 창 열기"))
          .on_hover((hv) => { if (m.pdrag?.on || m.rdrag?.on || m.cdrag?.on) return; if (hv) SCENE.hot = CARRIER; else if (SCENE.hot === CARRIER) SCENE.hot = null; }) // its lines lit (MzOrbit); a drag's own enter / leave changes nothing
          .on_mouse_down("left", (e, c2) => { c2.stop_propagation(); const p = e?.local_position; m.pdrag = m.rdrag = null; m.cdrag = hub && p ? { x: X + kx + p.x, y: SY + ky + p.y, gx: p.x - CW / 2, gy: p.y - CH / 2, on: false } : null; }) // (in the cluster a drag moves it: mzDragMove)
          .on_click((_e, c2) => { if (this.justDragged?.()) return; c2.stop_propagation(); if (!closeCarrier()) openMain(cur?.key); c2.notify(); }).child(this.mzMain ?? carrierArt(MAIN.look, K)));
        Object.assign(DOT, { colour: cs.colour, live: !!cs.live });
        root.child(v_flex().id("mz-carrier-log").absolute().left(hub ? X + PW - plate.w : X + tx - (lw >= 180 ? 18 : 10) - plate.w).top(lw >= 180 ? TOP + 2 : hub ? SY + 6 : SY + ky + CH / 2 - 11).w(plate.w).gap(1).px(8).py(4).rounded(R_IN).bg(glassFill("b3")).border(1).border_color(tn("#8fb4d824"))
          .child(h_flex().gap(6).items_center().child(this.mzDot ? div().flex_none().w(6).h(6).child(this.mzDot) : carrierDot(cs.colour, cs.live, now)).child(cap(plate.title, tn(PALE))).child(div().flex_1())
            .when(nRep > 0, (e) => e.child(div().id("mz-rep-badge").flex_none().cursor_pointer().tooltip(tipText(`안 읽은 보고서 ${nRep}건`, "누르면 보고서 창 열기")).on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); openReport(); }).child(cutTag(`REPORT ${pad2(nRep)}`, FLAG_C, 17, MONO)))) // 2026-12-12 unread flagship reports
            .child(cap(cs.text, cs.colour)))
          .children(asks.slice(0, askN).map((q, i) => div().id(`mz-ask-${i}`).truncate().text_size(10.5).font_weight(600).font_family(KO).text_color(amber).cursor_pointer().tooltip(tipText([nameOf(q.a), q.halt ? "멈춤" : "승인 대기"], "누르면 터미널 열기")).on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); this.mzOpen(q.a, c2); }).child(`${q.s.title} · ${q.text}`))) // (B1: what it asks, in the log lines' place)
          .children(logs.map((l, i) => div().id(`mz-log-${i}`).truncate().text_size(10.5).font_family(KO).text_color((l.colour ?? tn(PALE)) + "cc").child(`${hms(l.at)}  ${l.text}`)
            .when(!!l.rep, (e) => e.cursor_pointer().tooltip(tipText("누르면 보고서 창 열기")).on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); openReport(l.rep); })))));
        SCENE.carrier = [kx + CW / 2, ky + CH / 2]; // the picture's centre: where the orders leave from (above the scene: a beam shows from the scene's top edge on)
        this.ph("mz-cmd");
        ORDER.floor = this; ORDER.systems = systems; }
      if (this.mzOrbit) root.child(div().absolute().left(X).top(SY).w(0).h(0).child(this.mzOrbit)); }
    this.ph("mz-status");
    { const sx = X + (wide ? PW + 18 : 0), sy = wide ? TOP : SY, sh = H - sy - 12, bt = now - m.bootAt, first = firstDraw("mz-status", m.bootAt); // on start-up (boot) it appears (mz-ui.js appear): its outline, then its content
    const dFl = cvOn ? (m.ddrag?.x != null ? m.ddrag : shared("hansol.mzDrawerAt")) : null; // (C: the drawer docked in the status column's place, its panel folded, or dragged anywhere: hansol.mzDrawerAt)
    SCENE.statusOn = !cvOn || !!dFl;
    if (!cvOn || dFl) root.child(v_flex().id("mz-status-col").absolute().left(sx).top(sy).w(RW).h(sh).opacity(first ? 0 : 1).transition("opacity", { delay: 600, duration: 400, easing: "ease-out" }) // the right column: the status panel, the full height (2026-12-03 the inbox was removed: approvals are answered in the terminal window)
      .child(this.mzStatus ? v_flex().flex_1().min_h(0).w_full().child(this.mzStatus) : this.mzStatusPanel()));
    if (!cvOn) { m.past = null; m.cvFx = null; }
    if (cvOn) { const DW = Math.min(600, left.width), p = dFl ? clampBox(dFl.x, dFl.y, DW, 420, left.width, left.height - 12) : null; ORDER.floor = this; ORDER.systems = systems; root.child(this.mzCarrierView(p ? p.x : Math.max(0, sx + RW - DW), p ? p.y : sy, DW, p ? Math.min(sh, left.height - 12 - p.y) : sh, systems, cx)); }
    if (bt < 1600) root.child(div().id("mz-status-fx").absolute().left(sx).top(sy).opacity(bt < 1100 ? 1 : 0).transition("opacity", { duration: 300, easing: "ease-out" }).child(appear("mz-status-ap", RW, sh, first, null, { fill: null }))); } // (the outline gives way to the panel's own frame)
    shell.child(root);
    if (this.mzWarp) shell.child(div().absolute().left(0).top(0).w(0).h(0).child(this.mzWarp));
    if (now - m.bootAt < BOOT_MS) this.mzBoot(shell, x0, W, left, now - m.bootAt, systems.length, units.length, alerts.length);
    this.ph("mz-tail");
    const out = this.floorTail(shell, list, sel, left, termOn, cx);
    if (this.mzTop) out.child(this.mzTop); // the planet menu: over everything on the floor
    return out;
  }

  // ---- the title: where you are (the cluster, or one system and the way back)
  mzTitle(root, x, y, systems, units, cur) {
        root.child(h_flex().absolute().left(x).top(y).gap(14).items_center()
      .child(div().flex_none().text_size(38).font_weight(200).text_color(tn(PALE)).child(cur ? "02" : "01"))
      .child(v_flex().gap(3)
        .child(div().whitespace_nowrap().text_size(22).font_weight(300).text_color(tn("#f2f7fd")).child(cur ? String(cur.title) : "OVERVIEW"))
        .child(cap(cur ? `PLANETARY SYSTEM  ·  ${this.mzLanded(cur.units)} AGENTS  ·  ${cur.rings.length} TABS  ·  빈 곳 드래그: 시점 회전` : `STAR CLUSTER  ·  ${systems.length} WORKSPACES  ·  ${this.mzLanded(units)} AGENTS  ·  행성 드래그: 위치 변경`)))
      .when(!!cur, (el) => el.child(div().ml(10).child(button("mz-back", "‹  모든 작업 공간", "line", (c2) => {
        const [px, py, size] = this.mz.platesAt?.get(cur.key) ?? [...(this.mz.mid ?? [x, y]), 160];
        this.mzWarpTo(null, px, py, c2, size);
      }))))
      .when(!cur, (el) => el.child(div().ml(10).child(button("mz-auto", "자동 정렬", "line", (c2) => this.mzAutoArrange(c2))))) // the places the person set go; the spread is laid out again
      .when(!!cur && (SCENE.yaw !== 0 || SCENE.tilt !== TILT), (el) => el.child(div().ml(cur ? 0 : 10).child(button("mz-view-reset", "시점 초기화", "line", (c2) => { SCENE.yaw = 0; SCENE.tilt = TILT; c2.notify(); })))));
  }

  // ---- the planet's (모성) order console (2026-12-11; orders stay in one system, the carrier (메인시스템) relays them and shows its state). Orders go to the chosen satellites (hc send), or to the system's
  // flagship alone, which directs the others with hc (mz-command.js briefing). A satellite waiting for approval is held (Enter could answer its dialog) and told in a toast.
  /** What the carrier is doing, from real counts: who waits for the person (asks: how many, mzAsks), hc sends in flight, satellites working on an order (m.ordered), or nothing. */
  mzCarrierState(asks) {
    const m = this.mz, sending = m.sending ?? 0, wait = new Set([...(m.ordered?.keys() ?? []), ...[...(m.sorties?.values() ?? [])].filter((so) => !so.backAt && !so.pend && so.flag).map((so) => so.flag)]).size; // (a flagship on a mission counts until the mission ends)
    return asks ? { look: "decision", text: `결정 필요 ${asks}`, colour: STATE.blocked.color, tip: `결정 ${asks}건 기다림`, live: true }
      : sending ? { look: "sending", text: `TRANSMITTING ${pad2(sending)}`, colour: NEON, tip: `지령 ${sending}건 보내는 중`, live: true }
      : wait ? { look: "waiting", text: `AWAITING ${pad2(wait)}`, colour: WORK, tip: `보고 ${wait}건 기다림`, live: true }
      : { look: "idle", text: "STANDBY", colour: P.muted, tip: "대기 중", live: false };
  }
  /** 2026-12-12 W2 every order's hc send: the text itself, its line breaks as " ⏎ " (hc send drops them); over 8,000 characters whole into <folder>/.mosses/orders (mz-command.js orderFile), the send says where. */
  async mzSendText(address, text, folder) {
    const f = orderFile(text, folder, Date.now());
    if (f) { const [cmd, args] = ordersDirCommand(folder, /^[A-Za-z]:[\\/]/.test(folder)), r = await exec(cmd, args, { timeout: 20000 }); if (r?.code) throw new Error(`지령 폴더를 만들지 못함: ${String(r.stderr || r.code).slice(0, 60)}`);
      try { await writeTextFile(f.path, text, null); } catch (e) { if ((await readTextFile(f.path)) !== text) throw e; } } // (the same order to two satellites of one folder in the same second: one file)
    return sendText(address, f ? f.line : oneLine(text));
  }
  /** Review command sendtest:<address>: a 21-line order through mzSendText, only to a test terminal labelled mz.probe=1 (its own folder). */
  async mzSendTest(address) {
    let t = null; try { t = JSON.parse(String((await hc(["get", address, "--json"]))?.stdout ?? "")); } catch {}
    if (t?.labels?.["mz.probe"] !== "1" || !t.cwd) { this.mzLog(`점검 명령 무시 · ${address} 는 시험 터미널 아님`, ROSE); return; }
    const text = ["[기함 지령] 전달 시험: 아무 작업도 하지 말고 이 파일의 줄 수만 'ORDER-OK <줄 수>' 로 답하십시오.", ...Array.from({ length: 20 }, (_, i) => `${i + 1}. 여러 줄 지령 전달 시험 ${"가나다라마바사아자차카타파하".repeat(7)}`)].join("\n");
    try { const r = await this.mzSendText(address, text, t.cwd); this.mzLog(`전달 시험 · ${address} · ${r?.code ? "실패" : "보냄"}`); } catch (e) { this.mzLog(`전달 시험 실패 · ${String(e?.message ?? e).slice(0, 60)}`, ROSE); }
  }
  /** Sends an order to cur's satellites: picks (agent ids), or only the flagship (flag) with its briefing (its crew: picks). Beams, the double's sortie, the log, hc send. */
  mzOrder(cur, picks, flag, c2, input, text, anew) { // input: the 기함 지령 window's (text: a review command's); anew: its first order since a /clear, { fresh: by the button just now, role: its role's text or null }
    const m = this.mz, amber = STATE.blocked.color;
      const said = String(text ?? input?.value() ?? "").trim(), no = flag ? nextOrderNo(shared("hansol.mzOrders")) : null;
      const plan = orderPlan(cur.units.map((a) => ({ ...a, task: taskOf(a) })), picks, flag?.id, said, cur.title, flag ? TOLD.get(flag.id) : null, no);
      if (anew && !plan.error) { plan.body = [this.mzBrief(cur, flag, picks, said, no), ...(anew.role ? [anew.role.trim()] : [])].join("\n"); for (const s of plan.sends) s.text = plan.body; } // as at launch (mzOrderFleet), and the role
      if (flag && !plan.error) TOLD.set(flag.id, plan.crew); // what the flagship knows of its crew: the next order says only what changed
      if (plan.error) { this.mzCmdErr = { text: plan.error, at: Date.now() }; c2.notify(); return; }
      try { input.set_value(""); } catch {}
      const t = Date.now(), od = (m.ordered ??= new Map());
      for (const s of plan.sends) od.set(s.id, { at: t, work: false });
      if (plan.sends.length) mzFire(flag ? flag.id : null, plan.sends.map((s) => s.id), [], 1, t); // 2026-12-12 the order's flight (MzOrbit), was a plain beam per send
      if (plan.sends.length) { const so = (m.sorties ??= new Map()), was = so.get(cur.key), keep = was && !was.backAt; // the carrier's double flies to this planet (one per planet: a new order joins it)
        so.set(cur.key, { ...(keep && was.pend ? was : {}), key: cur.key, title: String(cur.title), at: keep ? was.at : t, text: said, ids: [...new Set([...(keep ? was.ids : []), ...plan.sends.map((s) => s.id)])], held: plan.held.map((a) => a.id),
          flag: flag?.id ?? (keep ? was.flag : null), flow: keep ? was.flow : [], crew: keep ? was.crew : [], backAt: null, st: null }); this.mzBusy(SORTIE_MS + 400); }
      if (plan.sends.length) this.mzLog(flag ? `기함 지령 · ${nameOf(flag)}` : `지령 송신 · ${plan.sends.length}척`);
      if (flag) { const s = plan.sends[0]; this.mzOrderNote(cur, said, nameOf(flag), flag, no, { st: "wait", hold: !s, to: flag.address, id: flag.id, sid: anew?.fresh ? null : flag.session_id ?? null, fresh: !!anew?.fresh, role: !!anew?.role, body: plan.body }); } // (sent by mz-deliver.js: now, or once no approval is waited for) // 2026-12-12 kept with its reports to come (mz-report.js)
      if (plan.held.length) { const names = plan.held.map((a) => taskOf(a) || nameOf(a)).join(", ");
        if (flag) { this.mzLog(`지령 보류 · ${names}`, amber); try { notify({ title: "지령 보류 (승인 대기)", body: names.slice(0, 120) }); } catch {} }
        else { this.mzLog(`지령 보내지 않음 · 승인 대기 · ${names}`, amber); try { notify({ title: "지령 보내지 않음 (승인 대기)", body: `${names.slice(0, 100)} · 글과 고른 위성은 남겨 둠` }); } catch {} } }
      const onSys = shared("hansol.mzCarrier")?.sys, again = (ids) => { try { if (!["", said].includes(input.value().trim()) || shared("hansol.mzCarrier")?.sys !== onSys) throw 0; input.set_value(said); (this.mzPicks ??= new Map()).set(cur.key, new Set(ids)); } catch { this.mzLog(`보내지 못한 글 · ${said}`, ROSE); } }; // 2026-12-17 (#106) a direct order not sent: its text and those satellites stay, to press again (another text typed, or another work space chosen, meanwhile: those stay, the text goes to the log)
      if (!flag && plan.held.length) again(plan.held.map((a) => a.id));
      if (flag) { this.mzDeliver(c2); c2.notify(); return; }
      m.sending = (m.sending ?? 0) + plan.sends.length;
      c2.spawn(async (c3) => { const bad = [];
        await Promise.all(plan.sends.map(async (s) => { try { const r = await this.mzSendText(s.address, s.text, cur.units.find((u) => u.id === s.id)?.cwd); const why = sendFailed(r); if (why) bad.push([s, why]); } catch (e) { bad.push([s, String(e?.message ?? e)]); } }));
        m.sending = Math.max(0, (m.sending ?? 0) - plan.sends.length);
        if (bad.length) { again([...plan.held.map((a) => a.id), ...bad.map(([s]) => s.id)]); this.mzLog(`지령 실패 · ${bad.length}건`, ROSE); try { notify({ title: "지령 전송 실패", body: bad.map(([s, why]) => `${s.address}: ${why.slice(0, 80)}`).join("\n").slice(0, 200) }); } catch {} }
        c3.notify(); });
      c2.notify();
  }
  // 2026-12-12 C the CARRIER drawer (the user's pick, .mosses/reports/carrier-mockups/C-drawer.png): in the status column's place (the cluster stays in view and live).
  // A row per work space (its state, the flagship's state or "결정 필요", a dot per open order, amber = waiting on a decision);
  // the chosen row unfolds below (the order box, open orders with 완료 처리 · 보관, the done ones behind 지난 지령, the crew and direct orders, 2026-12-15 its reports: 완료 보고서). All the reports, read at ease: their own window (mzReportView). Dragged by the head anywhere (hansol.mzDrawerAt).
  mzCarrierView(X, Y, W, H, systems, cx) {
    systems = [...systems, ...Object.keys(this.mz.open ?? {}).filter((k) => !systems.some((s) => s.key === k)).map((key) => ({ key, title: key.slice(key.indexOf(":") + 1), units: [], rings: [] }))]; // 2026-12-17 (#106) a work space with no agent left, an order of it still open
    const vo = voiceNow(), m = this.mz, amber = STATE.blocked.color, SOFT = tn("#8fb4d8"), cv = shared("hansol.mzCarrier") ?? {}, ordersBy = shared("hansol.mzOrders") ?? {}, cur = systems.find((s) => s.key === cv.sys) ?? systems.find((s) => s.key === lastSentSys(ordersBy, systems.map((x) => x.key))) ?? systems.find((s) => (shared("hansol.mzFlag") ?? {})[s.key]) ?? systems[0];
    const put = (o) => setShared("hansol.mzCarrier", { ...(shared("hansol.mzCarrier") ?? {}), ...o }), asks = this.mzAsks(systems);
    // 2026-12-15 (user) this work space's reports come here too: each unread one as its title and gist (mz-report.js reportGist; the text itself: 크게 보기 or REPORT), till 확인 or 크게 보기
    // (it may have come unseen); none unread: the latest's title alone
    const unified = reportsNow(), reps = unified.filter((r) => r.sys === cur?.key), fresh = reps.filter((r) => r.unread), shownReps = fresh.length ? fresh.slice(0, REP_SHOWN) : reps.slice(0, 1), gists = (this.mzCvGists ??= new Map()), gk = (r) => `${r.path}|${r.title}|${r.nos}`; // (gists: a report as last read -> its gist, read in once)
    // 2026-12-17 (#142) Auto-height glass: three concentric rims, with no timer after the opening.
    const glow = (el, r) => el.border(1).border_color(NEON).children([4, 2].map((p) => div().absolute().left(-p).right(-p).top(-p).bottom(-p).rounded(r + p).border(2 * p).border_color(NEON + (p === 4 ? "1c" : "40"))));
    const fx = (m.cvFx ??= {}), box0 = v_flex().id("mz-cv").on_size_change(({ height }, c2) => {
      if (fx.at != null) { if (fx.h !== Math.round(height)) fx.h = 0; return; }
      if (!(height > 0)) return;
      fx.at = Date.now(); fx.h = Math.round(height); c2.notify();
      for (const delay of [32, 1050]) c2.timer.after(delay, (c3) => { if (m.cvFx === fx) c3.notify(); });
    });
    const frame = glow(glass(box0.absolute().left(X).top(Y).max_h(H).w(W).p(10).gap(10), R_OUT), R_OUT).on_mouse_down("left", stop).on_mouse_down("right", stop).on_scroll_wheel(stop)
      .on_window_mouse_move((e, c2) => { const d = m.ddrag; if (!d || (d.x == null && Math.hypot(e.position.x - d.px, e.position.y - d.py) < 5)) return; d.x = d.x0 + e.position.x - d.px; d.y = d.y0 + e.position.y - d.py; c2.notify(); }) // (dragged by its head: it follows the pointer anywhere)
      .on_mouse_down_out((e) => { outPress = e.button === "left" ? { x: e.position.x, y: e.position.y, rep: shared("hansol.mzReportWin")?.id } : null; }) // 2026-12-15 (user) a click anywhere outside closes it (the pressed thing does its own too): at the release, so a drag does not
      .on_window_mouse_up("left", (e, c2) => { const o = outPress, d = m.ddrag; if (o && Math.hypot(e.position.x - o.x, e.position.y - o.y) >= 5) outPress = null; else if (o) c2.timer.after(0, (c3) => { // (after the press's own click: one that opened MAIN anew or REPORT keeps it)
          if (outPress !== o) return; outPress = null; if (!this.justDragged?.() && shared("hansol.mzReportWin")?.id === o.rep && closeCarrier()) c3.notify(); });
        if (!d) return; m.ddrag = null; if (d.x != null) setShared("hansol.mzDrawerAt", { x: Math.round(d.x), y: Math.round(d.y) }); c2.notify(); });
    // The outline alone animates behind the controls. A resize ends it without replaying it.
    if (fx.at != null && Date.now() - fx.at < 1000 && fx.h > 20 && fx.h <= H + 1) frame.child(div().absolute().left(0).top(0).child(appear("mz-cv-ap", W, fx.h, firstDraw("mz-cv-ap", fx), null, { fill: null })));
    const note = (t, c = SOFT) => div().flex_none().whitespace_nowrap().text_size(12.5).font_family(KO).text_color(c).child(String(t));
    const status = (t, c) => cutTag(t, c, 24, KO, c === FLAG_C || c === STATE.done.color);
    const card = (el, key, on = false) => el.relative().flex_none().rounded(R_IN).border(1).border_color(CARD_EDGE[key] ?? glassRim()).bg(on ? NEON_FILL : CARD_BG[key] ?? glassFill())
      .child(sheen(R_IN, 18)).when(on, (e) => glow(e, R_IN)).child(stateBar(key, true).absolute().left(6).top(7)).pl(16).pr(8);
    const title = (t) => div().min_w(0).truncate().text_size(15).font_family(KO).font_weight(700).text_color(P.ink).child(t);
    const heading = (t, n) => h_flex().flex_none().h(36).gap(8).items_center().border_b(1).border_color(RULE).child(div().flex_none().w(2).h(10).bg(NEON)).child(title(t)).when(n != null, (e) => e.child(cutTag(pad2(n), SOFT, 24, MONO)));
    const section = (h) => v_flex().flex_none().px(10).pb(10).gap(6).child(h);
    const action = (id, label, tip, press, kind = "menu") => button(id, label, kind, (c2) => { press(c2); c2.notify(); }, 30).tooltip(tipText(tip));
    const head = h_flex().id("mz-cv-head").flex_none().h(38).border_b(1).border_color(RULE).gap(8).items_center().cursor_move().tooltip(tipText("끌어서 옮기기", "더블클릭: 원래 자리로"))
      .on_mouse_down("left", (e, c2) => { if ((e?.click_count ?? 1) >= 2) { m.ddrag = null; setShared("hansol.mzDrawerAt", null); c2.notify(); return; } m.ddrag = { px: e.position.x, py: e.position.y, x0: X, y0: Y }; })
      .child(title("MAIN")), headEnd = (e) => e.child(div().flex_1()).child(action("mz-cv-mic", vo.on ? "음성 끄기" : "음성 켜기", "Ctrl+Shift+M", () => voiceToggle(), vo.on ? "on" : "menu")).child(action("mz-cv-close", "닫기", "바깥을 눌러도 닫힘", () => closeDrawer()));
    const unfold = v_flex().id("mz-cv-unfold").flex_initial().min_h(0).overflow_y_scroll().gap(10);
    if (!cur) return frame.child(headEnd(head)).child(section(heading("작업공간", 0)).child(note("작업공간 없음")))
      .child(unfold.child(section(heading("지령", 0))).child(section(heading("진행 중", 0))).child(section(heading("완료 보고서", 0).id("mz-cv-rhead"))));
    const err = this.mzCmdErr && Date.now() - this.mzCmdErr.at < 4000 ? this.mzCmdErr.text : null;
    const flagOf = (s) => this.mzFlagOf(s), flags = shared("hansol.mzFlag") ?? {};
    const lineOf = (s) => { const fl = s.units.filter(reachable), fa = flagOf(s), mine = unified.filter((r) => r.sys === s.key), st = fa ? this.mzFlagStand(systems, s.key, fa) : (m.open?.[s.key] ?? []).some((o) => this.mzStand(systems, s.key, o.to, [o]) === "gone") ? "gone" : null;
      return { ...spaceLine({ flagId: fa?.id ?? null, so: m.sorties?.get(s.key), unread: mine.filter((r) => r.unread).length, crew: fl.filter((a) => a.id !== fa?.id).length, added: crewOf(fa?.id, fl).added.length }),
        fa, st, ask: asks.find((q) => q.s.key === s.key), view: orderView(ordersBy[s.key]) }; };
    const wordOf = (s, o) => this.mzWord(systems, s.key, o, o.to ?? o.sent?.id ?? flags[s.key] ?? null);
    const lines = systems.map(lineOf), live = (l) => l.view.open.filter((o) => !sentMark(o)?.bad).length, sum = (f) => lines.reduce((n, l) => n + f(l), 0);
    const total = [[`결정 필요 ${asks.length}`, asks.length, amber], [`진행 ${sum(live)}`, sum(live), WORK], [`새 보고서 ${sum((l) => l.unread)}`, sum((l) => l.unread), FLAG_C]].filter(([, n]) => n); // 2026-12-17 (#141 user: the state at a glance) every work space's, on top
    // B1: who waits for the person, with what, over the rows
    const askRows = asks.slice(0, ASKS_SHOWN).map((q, i) => h_flex().id(`mz-cv-q-${i}`).flex_none().h(32).px(8).gap(6).items_center().rounded(R_IN).bg(amber + "1a").border(1).border_color(amber + "88").cursor_pointer().hover((e) => e.border_color(amber)).tooltip(tipText([nameOf(q.a), q.halt ? "멈춤" : "승인 대기"], "누르면 터미널 열기"))
      .on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); this.mzOpen(q.a, c2); }).child(div().flex_none().max_w(110).truncate().text_size(14).font_weight(700).font_family(KO).text_color(amber).child(String(q.s.title))).child(div().flex_1().min_w(0).truncate().text_size(14).font_family(KO).text_color(tn("#f2f7fd")).child(q.text)));
    if (asks.length > ASKS_SHOWN) askRows.push(status(`외 ${asks.length - ASKS_SHOWN}건`, amber));
    // the rows: one per work space, its open orders each as its number and a word
    const narrow = W < 550, stacked = W < 430, nameW = stacked ? Math.max(0, W - 220) : Math.min(160, W - (narrow ? 370 : 455));
    const row = (s, i) => { const l = lines[i], on = s.key === cur.key, bc = l.state === "launch" ? WORK : l.st === "gone" ? ROSE : l.st ? sc(l.st) : SOFT;
      const badge = l.ask ? status(l.ask.halt ? STAND.stopped : STAND.decision, amber).id(`mz-cv-ask-${i}`).cursor_pointer().tooltip(tipText(l.ask.halt ? "지령이 남았는데 2분 넘게 멈춤" : "결정을 기다림", "누르면 터미널 열기"))
          .on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); this.mzOpen(l.ask.a, c2); })
        : status(l.state === "launch" ? "기함 출격 중" : STAND[l.st] ?? (l.st ? `${l.st === "working" ? "● " : ""}기함 ${STATE[l.st].label}` : "기함 없음"), bc);
      const dots = l.view.open.slice(0, WORDS_SHOWN).map((o, j) => { const w = wordOf(s, o); return note([o.n && `#${o.n}`, w].filter(Boolean).join(" "), wordC(w)).id(`mz-cv-d-${i}-o${j}`); }); if (l.view.open.length > WORDS_SHOWN) dots.push(note(`외 ${l.view.open.length - WORDS_SHOWN}건`)); // (2026-12-15 user: a done order is not shown here at all)
      const report = l.unread ? status(`보고서 ${l.unread}`, FLAG_C) : null;
      const key = l.ask ? "blocked" : l.state === "launch" ? "working" : l.st === "gone" ? "idle" : l.st ?? "idle";
      const count = () => live(l) ? status(`진행 ${live(l)}`, WORK) : note("진행 0");
      return card(v_flex().id(`mz-cv-p-${i}`).py(6).gap(4), key, on).cursor_pointer().hover((e) => e.bg(on ? NEON + "2b" : tn("#15294af0")).border_color(NEON))
        .on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); put({ sys: s.key }); c2.notify(); })
        .child(h_flex().gap(8).items_center().child(div().id(`mz-cv-no-${i}`).flex_none().w(20).text_size(14).font_weight(700).font_family(MONO).text_color(on ? P.ink : SOFT).child(String(i + 1))) // (its number by voice)
          .child(div().flex_none().w(nameW).truncate().text_size(14).font_weight(700).font_family(KO).text_color(tn("#f2f7fd")).child(String(s.title)))
          .child(div().flex_none().w(120).child(badge))
          .when(!stacked, (e) => e.child(div().flex_1().min_w(0).child(dots.length === 1 ? dots[0] : count())))
          .children(report && !narrow ? [report] : []))
        .when(stacked || dots.length > 1 || (narrow && !!report), (e) => e.child(h_flex().pl(28).flex_wrap().gap(8).items_center()
          .when(stacked && dots.length !== 1, (r) => r.child(count())).children(stacked || dots.length > 1 ? dots : []).children(narrow && report ? [report] : []))); };

    // the chosen work space: the flagship, the order box, its crew and direct orders, the open orders (the done ones: 지난 지령)
    const fleet = cur.units.filter(reachable), flag = flagOf(cur), kin = crewOf(flag?.id, fleet), addIds = new Set(kin.added.map((a) => a.id)), overIds = new Set(kin.over.map((a) => a.id));
    const off = new Set(shared("hansol.mzCrewOff")?.[cur.key] ?? []), crewAll = fleet.filter((a) => a.id !== flag?.id), nCrew = crewAll.filter((a) => !off.has(a.id) && !overIds.has(a.id)).length;
    const so0 = m.sorties?.get(cur.key), onMission = !!so0 && !so0.backAt, starting = onMission && !!so0.pend, spare = [...kin.added, ...kin.over].filter((a) => !["working", "blocked"].includes(stateOf(a).key));
    const asked = (k) => this.mzAsk?.k === k && Date.now() - this.mzAsk.at < 8000, ask = (k, c2, go) => { if (asked(k)) { this.mzAsk = null; go(); } else { this.mzAsk = { k, at: Date.now() }; this.mzCmdErr = { text: "확인: 8초 안에 같은 단추를 한 번 더 누르면 실행", at: Date.now() }; this.mzBusy(8200); } c2.notify(); }; // a second press within 8 s does it (2026-12-12: the floor redraws till then, so the "확인" label goes when the time is up; before, it stayed and a press then only asked again)
    const box = (on) => div().flex_none().w(14).h(14).rounded(3).border(1).border_color(on ? P.ink : P.muted).bg(on ? P.ink + "33" : "#00000000").flex().items_center().justify_center().when(on, (e) => e.child(div().w(6).h(6).rounded(1).bg(P.ink)));
    const picks = (this.mzPicks ??= new Map()), pk = picks.get(cur.key) ?? new Set(); // direct orders: the satellites picked (kept while the app runs)
    const blank = (c2) => { try { c2.timer.after(60, () => { try { if (!this.mzOrderIn?.value().trim()) this.mzOrderIn.set_value(""); } catch {} }); } catch {} }; // (an Enter the textarea took as a new line after the send)
    const send = (c2) => { this.mzOrderFleet(cur, c2, this.mzOrderIn); blank(c2); }; this.mzOrderGo = send; // (Enter: the textarea's submit, mzStartTimer)
    const sendDirect = (c2) => { if (!pk.size) { this.mzCmdErr = { text: "직접 지시할 위성을 고르세요", at: Date.now() }; return; } this.mzOrder(cur, new Set(pk), null, c2, this.mzOrderIn); blank(c2); };
    const unit = (a) => { const st = stateOf(a), inCrew = !off.has(a.id), ask1 = needsDecision(a), picked = pk.has(a.id);
      return h_flex().id(`mz-cv-u-${a.id}`).flex_none().h(30).px(6).gap(7).items_center().rounded(R_IN).hover((e) => e.bg(NEON + "14")).opacity(inCrew && !overIds.has(a.id) ? 1 : 0.6)
        .child(div().id(`mz-cv-uc-${a.id}`).flex_none().cursor_pointer().tooltip(inCrew ? tipText("승무원에서 빼기", "기함이 일을 맡기지 않음") : tipText("승무원에 넣기", "기함이 일을 나눠 줌"))
          .on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); crewToggle(cur.key, a.id); c2.notify(); }).child(box(inCrew)))
        .child(div().id(`mz-cv-ud-${a.id}`).flex_none().cursor_pointer().tooltip(picked ? tipText("직접 지시에서 빼기") : tipText("직접 지시에 넣기", "기함 없이 바로 보냄"))
          .on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); const n = new Set(pk); if (picked) n.delete(a.id); else n.add(a.id); picks.set(cur.key, n); c2.notify(); }).child(box(picked)))
        .child(div().flex_none().text_size(12.5).font_family(MONO).text_color(SOFT).child(`T${a.tab || "-"}`))
        .child(div().flex_1().min_w(0).truncate().text_size(14).font_family(KO).text_color(tn("#dbe6f3")).child(taskOf(a) || nameOf(a)))
        .when(addIds.has(a.id), (e) => e.child(note("기함 추가"))).when(overIds.has(a.id), (e) => e.child(note(`상한 ${ADD_CAP} 초과`, ROSE)))
        .child(status(ask1 ? "승인 대기" : st.key === "working" ? `● ${st.label}` : st.label, ask1 ? amber : sc(st.key))); };
    const nAdd = kin.added.length + kin.over.length;
    // 2026-12-17 (#141 user) the flagship, its crew and what is done with them: one line, folded; a press unfolds it
    const flagTools = flag ? [h_flex().flex_wrap().gap(6).items_center().child(div().flex_1()).child(action("mz-cv-newflag", "새 기함으로", "다음 지령부터 새 기함이 맡음\n지금 기함 터미널은 유지", () => setFlag(cur, null)))
      .child(action("mz-cv-endflag", asked("end") ? `해산 확인${nAdd ? ` · 추가 승무원 ${nAdd}명도 종료` : ""}` : "해산", `기함 터미널 종료${nAdd ? `\n추가 승무원 ${nAdd}명도 종료` : ""}`,
        (c2) => ask("end", c2, () => { const f = flag; setFlag(cur, null); endAgent(run, f, true).then((r) => { if (!r?.ok) notify({ title: "기함 해산 실패", body: String(r?.error ?? "").slice(0, 120) }); }); this.mzLog(`기함 해산 · ${nameOf(f)}`, ROSE); }), "no"))] : [];
    const crewHead = h_flex().id("mz-cv-crew").flex_none().h(30).gap(6).items_center().cursor_pointer().tooltip(tipText(cv.crew ? "접기" : "기함 바꾸기 · 해산 · 승무원 · 직접 지시")).on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); put({ crew: !cv.crew }); c2.notify(); })
      .child(note(cv.crew ? "▾" : "▸")).children(flag ? [flagBadge(true)] : []).child(div().flex_1().min_w(0).truncate().text_size(14).font_family(KO).text_color(flag ? tn("#dbe6f3") : SOFT).child(starting ? `${flag ? "" : "기함 "}출격 중 · 준비되면 함께 전달` : flag ? [nameOf(flag).replace(/^기함\s*/, ""), taskOf(flag) || "대기"].filter(Boolean).join(" · ") : "기함 없음 · 보내면 출격"))
      .when(!!flag && !onMission && spare.length > 0, (e) => e.child(action("mz-cv-spare", asked("spare") ? `정리 확인 · ${spare.length}명 종료` : `추가 승무원 정리 ${spare.length}`, `일이 끝난 추가 승무원\n터미널 ${spare.length}개 종료`,
        (c2) => ask("spare", c2, () => { for (const a of spare) endAgent(run, a, true); this.mzLog(`추가 승무원 정리 · ${spare.length}명`, ROSE); }), "no"))).child(note(`승무원 ${nCrew}척`));

    const typed = (() => { try { return String(this.mzOrderIn?.value() ?? ""); } catch { return ""; } })();
    const voiceRow = !vo.on && !vo.err ? null : h_flex().id("mz-cv-voice").flex_none().min_h(22).flex_wrap().gap(8).items_center()
      .children(vo.on ? [status(vo.speaking ? "말하는 중" : VOICE_WORD[vo.mode] ?? "켜는 중", vo.mode === "listen" && !vo.speaking ? NEON : SOFT), note(vo.err ?? (vo.quiet ? "아직 들린 소리 없음" : vo.miss ? `들은 말: ${vo.miss}` : vo.mode === "start" ? "준비 중" : vo.mode === "load" ? "준비 중. 지금 불러도 곧 반응" : vo.mode === "wait" ? "\"모세스\"라고 부르면 시작" : "지령 → 번호 → \"실행\" · 취소 · 현황 · 그만"), vo.err ? ROSE : SOFT).id("mz-cv-heard").max_w(W - 60).truncate().tooltip(tipText("쓰는 마이크", vo.mic ?? "확인 중"))] : [note(vo.err, ROSE)]);
    const suffix = flag || starting ? " 기함에 지령 · Enter" : " 기함 출격 · Enter", target = String(cur.title);
    const room = W - 90 - textW(suffix, 12.5);
    const short = textW(target, 12.5) <= room ? target : [...target].slice(0, Math.max(0, Math.floor(room / 12.5) - 1)).join("") + "…";
    const input = v_flex().flex_none().w_full().gap(6).children(voiceRow ? [voiceRow] : [])
      .child(div().id("mz-cv-in").w_full().px(10).py(6).rounded(R_IN).border(1).border_color(P.muted).bg(tn("#050914b0")).text_size(14).font_family(KO).on_mouse_down("left", stop)
        .child(this.mzOrderIn ? Textarea.new(this.mzOrderIn) : status("입력 칸을 만들지 못함", ROSE)))
      .children(err ? [div().text_size(12.5).font_family(KO).text_color(ROSE).child(err)] : [])
      .child(h_flex().flex_wrap().gap(8).items_center().children(typed ? [note(`${typed.length}자 · ${typed.split(/\r?\n/).length}줄`, SOFT)] : []).child(div().flex_1())
        .when(!!flag && !starting && (!!typed.trim() || !!this.mzClearing), (e) => e.child(action("mz-cv-clear", this.mzClearing ? "초기화 중…" : "초기화 후 보내기", "기함 /clear 후 이 지령을 처음 지령처럼 보냄\n(역할과 승무원 목록 다시 붙임)", (c2) => { if (!this.mzClearing) this.mzClearOrder(cur, c2, this.mzOrderIn); }).opacity(this.mzClearing ? 0.4 : 1)))
        .child(button("mz-cv-send", short + suffix, "ok", send, 30)));
    const li = lines[systems.indexOf(cur)], nLost = li.view.open.length - live(li), openO = (this.mzOpenOrders ??= new Set());
    const mark = (o, v) => { const all = shared("hansol.mzOrders") ?? {}; setShared("hansol.mzOrders", { ...all, [cur.key]: markOrder(all[cur.key], o.at, v) }); };
    const replies = (o) => { const so = m.sorties?.get(cur.key); if (!so?.flag) return null; const next = (ordersBy[cur.key] ?? []).find((x) => x.at > o.at)?.at ?? Infinity, fl = so.flow.filter((f) => f.at >= o.at && f.at < next);
      const sent = new Set(fl.filter((f) => f.from === so.flag).map((f) => f.to)), back = new Set(fl.filter((f) => f.to === so.flag && sent.has(f.from)).map((f) => f.from)); return sent.size ? `위성 ${back.size}/${sent.size} 회신` : null; };
    const textLines = (t) => v_flex().children(String(t).split(/\r?\n/).map((ln) => div().min_h(16).child(ln || " "))); // (a line each: the order's own line breaks)
    const orderRow = (o, i, done) => { const k = `${cur.key}|${o.at}`, full = openO.has(k), title = String(o.text ?? "").split(/\r?\n/).find((t) => t.trim()) ?? "", sm = done ? null : sentMark(o), rp = done || sm ? null : replies(o), who = planText(o.plan) ?? (done || sm || !o.n ? null : "미정"), whoTip = planText(o.plan, (x) => { const a = cur.units.find((u) => u.address === x); return a && `${x} ${nameOf(a)}`; }) ?? who;
      const rep = done ? reportOf(o, unified) : null, g = rep && gists.get(gk(rep)), got = g && (g.by ? g.by[o.n] : g.lines?.[0]), word = done ? null : wordOf(cur, o);
      // 2026-12-17 (#141 user) what it is, how it stands, who has it, and the one button it needs; the rest with its whole text, on a press
      const key = done ? "done" : wordC(word) === amber ? "blocked" : sm?.bad || wordC(word) === ROSE ? "idle" : "working";
      return card(v_flex().id(`mz-cv-o-${done ? "d" : "o"}${i}`).gap(6).py(8), key)
        .child(div().id(`mz-cv-ot-${done ? "d" : "o"}${i}`).cursor_pointer().tooltip(tipText(full ? "접기" : done ? "전체 글 · 다시 진행 · 보관" : "전체 글 · 보관")).on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); if (full) openO.delete(k); else openO.add(k); c2.notify(); })
          .child(full ? div().text_size(14).font_family(KO).text_color(tn("#dbe6f3")).child(textLines(o.text ?? "")) : div().truncate().text_size(14).font_weight(600).font_family(KO).text_color(tn("#f2f7fd")).child(o.n ? `#${o.n} ${title}` : title)))
        .children(got ? [div().id(`mz-cv-res-${i}`).truncate().text_size(12.5).font_family(KO).text_color(tn("#b9cbe0")).child(got)] : []) // (B3: what its report says of it)
        .child(h_flex().flex_wrap().gap(6).items_center().children(word && !sm ? [status(word, wordC(word)).id(`mz-cv-st-${i}`)] : []).children(sm ? [div().id(`mz-cv-sent-${i}`).flex_none().tooltip(tipText(sm.text, sm.why ?? "")).child(status(sm.text, sm.bad ? ROSE : amber))] : []).children(who ? [div().id(`mz-cv-who-${done ? "d" : "o"}${i}`).min_w(0).truncate().tooltip(tipText("담당", whoTip)).text_size(12.5).font_family(KO).text_color(SOFT).child(`담당 · ${who}`)] : []).child(div().flex_none().text_size(12.5).font_family(MONO).text_color(SOFT).child([dayTime(o.at), rp].filter(Boolean).join(" · "))).child(div().flex_1())
          .children(!done ? [action(`mz-cv-done-${i}`, "완료 처리", "지난 지령으로 옮기기", () => mark(o, "done"))] : rep ? [action(`mz-cv-orep-${i}`, "보고서", "이 지령의 통합 보고서 보기", () => openReport(rep.path))] : [note("보고서 없음", SOFT)]))
        .children(full ? [h_flex().gap(6).items_center().child(div().flex_1()).children(done ? [action(`mz-cv-reopen-${i}`, "다시 진행", "진행 중으로 되돌리기", () => mark(o, "open"))] : [])
          .child(action(`mz-cv-keep-${done ? "d" : "o"}${i}`, "보관", "목록에서 빼기\n기록은 남음", () => mark(o, "keep")))] : []); };
    if (m.past !== cur.key || !li.view.done.length) m.past = null; // the done orders unfolded (this work space's key): folded again with another one chosen, none left, or the drawer closed
    const pastHead = m.past ? h_flex().flex_none().gap(6).items_center().child(note(`지난 지령 ${li.view.done.length}`)).child(div().flex_1())
      .child(action("mz-cv-dkeep", "모두 보관", "모두 목록에서 빼기\n기록은 남음", () => { const all = shared("hansol.mzOrders") ?? {}; let l2 = all[cur.key]; for (const o of li.view.done) l2 = markOrder(l2, o.at, "keep"); setShared("hansol.mzOrders", { ...all, [cur.key]: l2 }); })) : null;
    const toRead = [...new Set([...(fresh.length ? shownReps : []), ...(m.past ? li.view.done.map((o) => reportOf(o, unified)).filter(Boolean) : [])])].filter((r) => !gists.has(gk(r))); if (toRead.length) cx.timer.after(0, (c2) => { for (const r of toRead) { if (gists.has(gk(r))) continue; gists.set(gk(r), null); c2.spawn(async (c3) => { const md = await this.mzReportText(r.path); gists.set(gk(r), md.text == null ? { err: md.err } : reportGist(md.text)); c3.notify(); }); } }); // (after the draw)
    const repRow = (r, i) => { const g = r.unread ? gists.get(gk(r)) : null;
      return card(v_flex().id(`mz-cv-rp-${i}`).gap(6).py(8), "done")
        .child(h_flex().gap(6).items_center().child(div().flex_1().min_w(0).truncate().text_size(14).font_weight(r.unread ? 700 : 500).font_family(KO).text_color(tn("#f2f7fd")).child(repTitle(r)))
          .child(div().flex_none().text_size(12.5).font_family(MONO).text_color(tn("#8fb4d8")).child(dayTime(r.at))))
        .children(!r.unread ? [] : [
          ...(g == null ? [note("불러오는 중")] : g.err ? [note(g.err, ROSE).max_w(W - 80).truncate()] : g.lines.map((l) => div().w_full().min_w(0).truncate().text_size(12.5).font_family(KO).text_color(tn("#b9cbe0")).child(l))),
          ...(g?.more ? [note(`외 ${g.more}건`)] : []),
          h_flex().gap(6).items_center().child(div().flex_1())
            .child(action(`mz-cv-rok-${i}`, "확인", "읽음으로", () => setShared("hansol.mzReportRead", { ...(shared("hansol.mzReportRead") ?? {}), [r.path]: Date.now() })))
            .child(action(`mz-cv-rbig-${i}`, "크게 보기", "보고서 창에서 보기", () => openReport(r.path)))]); };
    // 2026-12-17 (#142) Keep the workspace rows pinned. Only the lower three sections scroll.
    const summary = total.length ? total.map(([t, , c]) => status(t, c)) : [status("대기 중", SOFT)];
    const spaces = section(heading("작업공간", systems.length)).children(askRows).children(systems.map(row));
    const command = section(heading(`지령 → ${target}`))
      .child(crewHead)
      .when(!!cv.crew, (e) => e.children(flagTools).child(note("왼쪽 칸 · 기함 승무원     오른쪽 칸 · 직접 지시")).child(v_flex().id("mz-cv-units").flex_none().gap(2).children(crewAll.length ? crewAll.map(unit) : [note("위성 없음")]))
        .child(h_flex().gap(6).items_center().child(div().flex_1()).child(action("mz-cv-direct", `고른 위성 ${pk.size}척에 직접 보냄`, "기함 없이 바로 보냄", sendDirect))))
      .child(input);
    const progress = section(heading("진행 중", li.view.open.length - nLost).when(nLost > 0, (e) => e.child(status(`전달 실패 ${nLost}`, ROSE))).child(div().flex_1())
        .when(li.view.done.length > 0, (e) => e.child(action("mz-cv-past", "지난 지령", m.past ? "끝난 지령 접기" : "끝난 지령 보기", () => { m.past = m.past ? null : cur.key; }, m.past ? "on" : "menu"))))
      .children(li.view.open.map((o, i) => orderRow(o, i, false))).children(pastHead ? [pastHead, ...li.view.done.map((o, i) => orderRow(o, i, true))] : []);
    const reports = section(heading("완료 보고서", reps.length).id("mz-cv-rhead").when(!!fresh.length, (e) => e.child(status(`안 읽음 ${fresh.length}`, FLAG_C))).child(div().flex_1())
      .when(fresh.length > REP_SHOWN, (e) => e.child(action("mz-cv-rmore", `외 ${fresh.length - REP_SHOWN}장`, "보고서 창에서 보기", () => openReport(fresh[REP_SHOWN].path))))
      .when(fresh.length <= REP_SHOWN && reps.length > shownReps.length, (e) => e.child(action("mz-cv-rall", "전체 보기", "보고서 창에서 보기", () => openReport())))).children(shownReps.map(repRow));
    frame.child(headEnd(head.when(!narrow, (e) => e.children(summary)))).when(narrow, (e) => e.child(h_flex().flex_none().flex_wrap().gap(8).children(summary))).child(spaces).child(unfold.child(command).child(progress).child(reports));
    return frame;
  }
  /** 2026-12-15 (user) The REPORT window's middle (terminal-window.js: its frame, the agents' terminals' own): the combined reports, the chosen one as markdown; the list at the left when wide, else on top. */
  mzReportView(cx) {
    const { width: W = 900, height: H = 720 } = props() ?? {}, wide = W >= 760, list = reportsNow(), nNew = list.filter((r) => r.unread).length, asked = shared("hansol.mzCarrier")?.rep, rep = list.some((r) => r.path === asked) ? asked : reportPick(null), md = rep && this.mzRep?.path === rep ? this.mzRep : null;
    const root = (wide ? h_flex() : v_flex()).id("mz-rep").size_full().px(12).py(10).gap(10).bg(WIN_BG).on_mouse_down("left", (_e, c2) => { selectWindow(REPORT); c2.stop_propagation(); }); // (the window is dragged by its head only: text is selected here)
    if (!rep) return root.child(cap("보고서 없음"));
    if (!md && this.mzRepAsk !== rep) { this.mzRepAsk = rep; cx.timer.after(0, (c2) => this.mzReportLoad(rep, c2)); } // (read in once, after the draw)
    const repRow = (r, i) => { const on = r.path === rep;
      return h_flex().id(`mz-cv-r-${i}`).flex_none().px(8).py(4).gap(6).items_center().rounded(R_IN).border(1).border_color(on ? FLAG_C : "#00000000").bg(on ? FLAG_C + "1a" : "#00000000").cursor_pointer().hover((e) => e.bg(NEON + "14"))
        .on_click((_e, c2) => { c2.stop_propagation(); pickReport(r.path); c2.notify(); })
        .child(div().flex_none().w(6).h(6).rounded(3).bg(r.unread ? FLAG_C : "#00000000")).child(div().flex_1().min_w(0).truncate().text_size(12).font_weight(r.unread ? 700 : 500).font_family(KO).text_color(tn("#f2f7fd")).child(repTitle(r)))
        .child(cap(`${r.space} · ${dayTime(r.at)}`)); };
    const body = md?.text != null
      ? reportMd(`mz-cv-md-${rep}`, md.text).scrollable(true).size_full().text_size(14)
      : cap(md?.err ?? "불러오는 중", md?.err ? ROSE : undefined);
    const reps = v_flex().id("mz-cv-reps").overflow_y_scroll().gap(2).children(list.map(repRow)), side = v_flex().flex_none().gap(6)
      .child(h_flex().flex_none().h(20).items_center().child(cap(`전체 ${list.length} · 안 읽음 ${nNew}`, FLAG_C)).child(div().flex_1()).when(nNew > 0, (e) => e.child(chipBtn("mz-cv-allread", "모두 읽음", NEON, "모두 읽음으로 표시", () => { const read = shared("hansol.mzReportRead") ?? {}, now = Date.now(); setShared("hansol.mzReportRead", { ...read, ...Object.fromEntries(list.map((r) => [r.path, read[r.path] ?? now])) }); }))))
      .child(wide ? reps.flex_1().min_h(0) : reps.flex_none().max_h(Math.round(H * 0.25)));
    return root.child(wide ? side.w(Math.min(320, Math.round(W * 0.32))).h_full() : side.w_full())
      .child(div().id("mz-cv-body").flex_1().min_w(0).min_h(0).when(wide, (e) => e.h_full()).rounded(R_IN).bg(tn("#050914b0")).p(10).child(body));
  }
  mzReview(systems, cx) {
    const m = this.mz, cur = carrierOn() ? systems.find((s) => s.key === shared("hansol.mzCarrier")?.sys) ?? systems[0] ?? null : null;
    const wrong = (t) => { if (cur && t === String(cur.title)) return false; this.mzLog(`점검 명령 무시 · MAIN 화면 작업공간은 ${cur?.title ?? "없음"}`, ROSE); return true; };
    if (m.cmdTap) { const [what, arg] = m.cmdTap; m.cmdTap = null;
      if (what === "sys" || what === "pop") { const s = systems.find((t) => String(t.title) === arg); cx.timer.after(0, () => openCarrier(s?.key)); return; } // sys:<system> = the CARRIER screen on that work space
      const cut = arg.lastIndexOf(":"); if (wrong(arg.slice(0, cut))) return;
      const a = cur.units.filter(reachable)[(Number(arg.slice(cut + 1)) || 0) - 1]; if (!a) return;
      if (what === "pick") crewToggle(cur.key, a.id);
      if (what === "flag") setFlag(cur, shared("hansol.mzFlag")?.[cur.key] === a.id ? null : a.id); }
    if (m.cmdReq != null) { const t = m.cmdReq, cut = t.indexOf(":"); m.cmdReq = null;
      if (cut > 0 && !wrong(t.slice(0, cut))) cx.timer.after(0, (c2) => this.mzOrderFleet(cur, c2, null, t.slice(cut + 1))); }
  }
  /** The flagship orchestrates (2026-12-12): the order goes to the flagship alone, with the crew chosen in the window (the others of the planet left out). */
  /** 2026-12-15 (기함 지령 #35) 초기화 후 보내기: the flagship's /clear (mz-command.js clearFlag), then the typed order as its first, the whole crew and its role again (mzOrderAnew).
   *  Not while it works or waits for a decision; a failed /clear or wait sends nothing and leaves the text in the box. */
  mzClearOrder(cur, c2, input) {
    const err = (t, c = c2) => { this.mzCmdErr = { text: t, at: Date.now() }; c.notify(); };
    const said = String(input?.value() ?? "").trim(), fleet = cur.units.filter(reachable), flag = fleet.find((a) => a.id === shared("hansol.mzFlag")?.[cur.key]) ?? null;
    if (!flag) return err("기함이 없어 초기화할 수 없음");
    if (!said) return err("지령을 입력하세요");
    const st = stateOf(flag).key; if (st === "blocked" || st === "working") return err(st === "blocked" ? "기함이 승인 대기 중이라 초기화하지 않음" : "기함이 작업 중이라 초기화하지 않음");
    if (this.mzClearing) return err("기함 초기화 중");
    const off = new Set(shared("hansol.mzCrewOff")?.[cur.key] ?? []), over = new Set(crewOf(flag.id, fleet).over.map((a) => a.id)), crew = fleet.filter((a) => a.id !== flag.id && !off.has(a.id) && !over.has(a.id)); // (as mzOrderFleet)
    this.mzClearing = true; this.mzLog(`기함 초기화 · ${nameOf(flag)}`, FLAG_C);
    c2.spawn(async (c3) => { let why; try { why = await clearFlag({ hc, sleep: (ms) => c3.sleep(ms) }, flag.address); } catch (e) { why = String(e?.message ?? e).slice(0, 80); } finally { this.mzClearing = false; }
      if (why) { this.mzLog(`기함 초기화 실패 · ${why}`, ROSE); return err(why, c3); }
      await this.mzOrderAnew(cur, new Set(crew.map((a) => a.id)), flag, c3, input, said, true); });
    c2.notify();
  }
  /** 2026-12-16 (기함 지령 #54) The first order since the flagship's /clear: as at launch, its role after it (user: given again, also to one that has it as a system prompt). */
  async mzOrderAnew(cur, picks, flag, c, input, said, fresh) {
    let role = null; try { role = await readTextFile(roleFile()); } catch {}
    if (!role) this.mzLog("역할 파일을 읽지 못함 · 역할 없이 보냄", ROSE);
    if (!fresh && !roleDue(cur.key, flag)) return this.mzOrder(cur, picks, flag, c, input, said); // (two orders at once: the first has it)
    this.mzOrder(cur, picks, flag, c, input, said, { fresh, role });
  }
  /** The order as at launch, its crew listed whole. */
  mzBrief(cur, flag, picks, said, no) { return briefing(flag, cur.units.filter((a) => picks.has(a.id) && a.id !== flag.id), said, no); }
  /** 2026-12-16 (기함 지령 #58) What follows the order no that went into a new session alone (mz-deliver.js remind): the crew and the role, no order's head (it is none). null: the role file was not read. */
  async mzRoleText(key, id, no) {
    let role = null; try { role = await readTextFile(roleFile()); } catch {}
    const cur = this.mzSystems(this.items()).systems.find((s) => s.key === key), flag = cur?.units.find((a) => a.id === id); if (!flag) return null;
    if (!role) { this.mzLog("역할 파일을 읽지 못함 · 역할 다시 전달 안 함", ROSE); return null; }
    const fleet = cur.units.filter(reachable), off = new Set(shared("hansol.mzCrewOff")?.[key] ?? []), over = new Set(crewOf(id, fleet).over.map((a) => a.id)), crew = fleet.filter((a) => a.id !== id && !off.has(a.id) && !over.has(a.id)); // (as mzOrderFleet)
    TOLD.set(id, crew.map((a) => a.address));
    return [`[기함 역할 #${no}] 초기화되어 역할을 다시 보냄. 새 지령 아님: 지령 #${no} 계속.`, ...this.mzBrief(cur, flag, new Set(crew.map((a) => a.id)), "", no).split("\n").slice(1), role.trim()].join("\n");
  }
  mzOrderFleet(cur, c2, input, text) {
    const so = this.mzPends().find((x) => x.key === cur.key), more = so ? String(text ?? input?.value() ?? "").trim() : "";
    if (more) { // 2026-12-15 its flagship is still starting: the order waits for it (it launched a second flagship)
      const no = nextOrderNo(shared("hansol.mzOrders")); so.more = (so.more || 0) + 1; try { input?.set_value(""); } catch {}
      this.mzLog(`기함 지령 대기 · ${so.pend} 준비되면 전달`, FLAG_C); this.mzOrderNote(cur, more, so.pend, this.mzFlagOf(cur), no, { st: "queued", role: false, body: headed(more, no) }); c2.notify(); return; }
    const fleet = cur.units.filter(reachable), flag = fleet.find((a) => a.id === shared("hansol.mzFlag")?.[cur.key]) ?? null;
    const off = new Set(shared("hansol.mzCrewOff")?.[cur.key] ?? []), over = new Set(crewOf(flag?.id, fleet).over.map((a) => a.id)), crew = fleet.filter((a) => a.id !== flag?.id && !off.has(a.id) && !over.has(a.id)); // (over the cap: not its crew)
    const said = String(text ?? input?.value() ?? "").trim(), picks = new Set(crew.map((a) => a.id));
    if (flag && said && roleDue(cur.key, flag)) { try { input?.set_value(""); } catch {} this.mzLog(`기함 역할 전달 · ${nameOf(flag)} · 지령에 함께 보냄`, FLAG_C); c2.spawn((c3) => this.mzOrderAnew(cur, picks, flag, c3, null, said, false)); return; }
    if (flag) { this.mzOrder(cur, picks, flag, c2, input, text); return; } // the flagship on duty takes the next order
    const err = (t) => { this.mzCmdErr = { text: t, at: Date.now() }; c2.notify(); };
    if (!said || so) return err("지령을 입력하세요");
    const sp = spaces().find((s) => s.name === String(cur.title)); if (!sp) return err("작업 공간을 찾지 못함");
    const m = this.mz, t = Date.now(), name = `기함 ${hms(t).slice(0, 5)}`, folder = cur.units.find((a) => a.cwd)?.cwd, no = nextOrderNo(shared("hansol.mzOrders"));
    const brief = briefing({ id: null }, crew, said, no), long = brief.length > LONG_ORDER;
    try { run("tab.new", { space: sp.id, name, ...(folder ? { folder } : {}), argv: flagArgv(roleFile(), long ? null : brief), focus: false }); } // a new agent of its own, apart from the crew, with its role and its first order (#39: by hc send once ready, a claude still starting lost it)
    catch (e) { return err(`기함 출격 실패: ${String(e?.message ?? e).slice(0, 60)}`); }
    try { input?.set_value(""); } catch {}
    (m.sorties ??= new Map()).set(cur.key, { key: cur.key, title: String(cur.title), at: t, text: said, ids: [], held: [], flag: null, pend: name, had: [...(m.shown ?? []), ...(m.wait?.keys() ?? [])], long, more: 0, told: crew.map((a) => a.address), flow: [], crew: [], backAt: null, st: null }); // the double flies out at once; the flagship joins it when it shows (mzFlagJoin); long, more: whether its first order, and how many given since, wait for it (their records: st "queued")
    mzFire(null, [], [], 1, t); this.mzBusy(SORTIE_MS + 400); this.mzLog(`기함 출격 · ${name} · 승무원 ${crew.length}척`, FLAG_C); this.mzOrderNote(cur, said, name, null, no, long ? { st: "queued", role: true, body: brief } : { st: "launch", role: true }); c2.notify();
  }
  /** A launched flagship shows up as a satellite of its planet (by its tab's name) once its program reports a status: it becomes the planet's flagship. Its first order went with the launch; one over LONG_ORDER
   *  goes now, when it is idle. Orders given while it started go once it has taken the first (working, done): an hc send to one still starting can be lost. Not seen at all in 90 s: given up (a start takes 50 to 68 s). */
  /** 2026-12-12 a satellite that reported to its flagship (hc send to it, or the mission ended) shows "대기 중", not "작업 보고": the report is the flagship's.
   *  Kept in shared "hansol.mzQuiet" { id: seenIdle } until it works again. */
  mzQuiet(list) {
    const q = shared("hansol.mzQuiet"); if (!q || !Object.keys(q).length) return list;
    let next = null; const out = list.map((a) => { if (!(a.id in q)) return a;
      if (a.status === "working") { if (q[a.id]) { (next ??= { ...q }); delete next[a.id]; } return a; } // working again after a rest: its own work from here
      if (!q[a.id]) (next ??= { ...q })[a.id] = true;
      return a.status === "done" ? { ...a, status: "idle" } : a; });
    if (next) setShared("hansol.mzQuiet", next);
    return out;
  }
  /** 2026-12-12 E: crew a flagship added itself (hc run from its terminal: parent_id = the flagship) join it: the lines while a mission runs, the window's crew,
   *  and what it was told (TOLD: no "승무원 추가" line for its own). Over ADD_CAP: not joined, a warning in the carrier's log (nothing closed). */
  mzCrewJoin(systems, now) {
    const m = this.mz, flags = shared("hansol.mzFlag") ?? {}, seen = (m.addSeen ??= new Set());
    for (const s of systems) { const fid = flags[s.key]; if (!fid) continue;
      const { added, over } = crewOf(fid, s.units), known = new Set(TOLD.get(fid) ?? []), busy = s.units.filter((a) => (added.includes(a) || known.has(a.address)) && stateOf(a).key === "working");
      if (busy.length && !(m.sorties?.get(s.key) && !m.sorties.get(s.key).backAt)) (m.sorties ??= new Map()).set(s.key, { key: s.key, title: String(s.title), at: now, text: "", ids: [], held: [], flag: fid, pend: null, flow: [], crew: busy.map((a) => a.id), backAt: null, st: null }); // (its crew at work: lines and AWAITING until they all rest)
      const so = m.sorties?.get(s.key);
      for (const a of added) { const told = TOLD.get(fid); if (told && !told.includes(a.address)) TOLD.set(fid, [...told, a.address]); // (never told: its first order lists them all)
        if (so && !so.backAt && so.flag === fid && !so.crew.includes(a.id)) { so.crew.push(a.id); mzBeam(fid, a.id, FLAG_C, now); }
        if (!seen.has(a.id)) { seen.add(a.id); this.mzLog(`기함 승무원 추가 · ${s.title} ${added.length}/${ADD_CAP}`, FLAG_C); } }
      for (const a of over) if (!seen.has(a.id)) { seen.add(a.id); this.mzLog(`추가 승무원 상한 ${ADD_CAP} 초과 · ${nameOf(a)} 합류 안 함`, ROSE); } }
  }
  mzFlagJoin(systems, now, cx) {
    const m = this.mz;
    for (const so of m.sorties?.values() ?? []) { if (!so.pend) continue;
      const a = systems.find((s) => s.key === so.key)?.units.find((u) => launchedAs(so, u)); if (a) so.pid = a.id;
      const idle = a?.status === "idle", up = !!a && reachable(a) && !a.unknown && (so.long ? idle : !so.more || a.status === "working" || a.status === "done" || (idle && now - so.at > 90000)); // (idle so long: its first turn is over and was looked at)
      if (up) { const name = so.pend;
        setShared("hansol.mzFlag", { ...(shared("hansol.mzFlag") ?? {}), [so.key]: a.id }); so.flag = a.id; so.ids = [...new Set([...so.ids, a.id])]; so.pend = null; so.long = false; so.more = 0; TOLD.set(a.id, so.told ?? []); (m.ordered ??= new Map()).set(a.id, { at: now, work: !idle }); mzFire(a.id, [], [], 1, now); this.mzLog(`기함 합류 · ${name}`, FLAG_C);
        cx.timer.after(0, (c2) => { joined(so.key, a, so.at); this.mzDeliver(c2); }); }
      else if (!a && now - so.at > LATE_MS) { const tab = spaces().some((sp) => sp.tabs?.some((t) => t.name === so.pend)); // 2026-12-17 (#106) its terminal still there: it only starts slowly, and has its first order (a second launch would do that twice)
        if (!tab || now - so.at > NEVER_MS) { this.mzLog(`기함 출격 실패 · ${so.pend} ${tab ? "가 10분 안에 나타나지 않음" : "터미널이 없음"}`, ROSE); so.pend = null; so.backAt = now; launchLost(this, so.key, so.at, tab); }
        else if (!so.late) { so.late = true; this.mzLog(`기함이 늦음 · ${so.pend} · 나타나면 합류`, ROSE); try { notify({ title: "기함이 아직 나타나지 않음", body: `${so.title} · ${so.pend} 터미널 확인 필요 · 나타나면 합류` }); } catch {} } } }
  }

  // ---- 2026-12-12 the flagships' reports (mz-report.js): md files in <folder>/.mosses/reports, looked for when a flagship stops working, shown in the 기함 보고서 window.
  /** An order sent to a flagship: kept per system (shared "hansol.mzOrders") with its folder's report names then (base), so a report new after it is its own
   *  (mz-report.js orderFor), and .mosses/.gitignore (the reports stay out of git). */
  mzOrderNote(cur, text, flagName, flag, n, sent) { // n: its number (nextOrderNo); sent: how it goes (mz-deliver.js)
    const dir = flag?.cwd || cur.units.find((u) => u.cwd)?.cwd || null;
    setShared("hansol.mzOrders", { ...(shared("hansol.mzOrders") ?? {}), [cur.key]: noteOrder(shared("hansol.mzOrders")?.[cur.key], { at: Date.now(), n, text: String(text), flag: flagName, to: flag?.id ?? null, dir, base: null, reps: [], sent: { n: 0, t: Date.now(), ...sent } }) }); // (its base: mzOrderBase, from the floor)
  }
  /** The orders to the flagships, sent and looked after (mz-deliver.js): at once for a new one, else on main.js's timer. */
  mzDeliver(cx) { if (this.mz?.log) cx.spawn(() => deliverTick(this)); }
  /** An order given up: the log; its flagship never took it, so nothing is awaited of it. */
  mzLost(key, id, text) { const m = this.mz, so = m.sorties?.get(key); this.mzLog(text, ROSE);
    if (m.ordered?.get(id)?.work === false) { m.ordered.delete(id); if (so && !so.pend && !so.backAt) so.backAt = Date.now(); } }
  /** An order's folder list (base), taken by the floor: a call started in the 기함 지령 window ends when the window closes (2026-12-12: the orders sent there kept no base). */
  mzOrderBase(key, at, dir) {
    const put = (base) => { const all = shared("hansol.mzOrders") ?? {}; setShared("hansol.mzOrders", { ...all, [key]: (all[key] ?? []).map((o) => (o.at === at ? { ...o, base } : o)) }); };
    if (!dir) return put([]);
    this.mzListReports(dir, true).then((n) => put(n ?? []));
  }
  /** The plain file names in <folder>/.mosses/reports (null: not listed); make: the folder and its .gitignore made first (mz-report.js listCommand). */
  async mzListReports(folder, make) {
    const [cmd, args] = listCommand(folder, make, /^[A-Za-z]:[\\/]/.test(folder)); // shortcut: local work spaces only (no "on"), when remote spaces get flagships pass their machine
    try { const r = await exec(cmd, args, { timeout: 20000 }); return r?.code ? null : listed(r.stdout); } catch { return null; }
  }
  /** The new reports in s's folder: kept (shared "hansol.mzReports"), each under its order (shared "hansol.mzOrders"), a log line each (a press opens it), one notice. so: the mission running there. */
  async mzReportScan(s, folder, flag, so) {
    if (!folder) return;
    const busy = (this.mzRepBusy ??= new Set()); const dir = sameDir(folder); if (busy.has(dir)) return; busy.add(dir);
    try {
      const names = await this.mzListReports(folder, false); if (!names) return false;
      const was = shared("hansol.mzReports") ?? {}, past = shared("hansol.mzReportPast") ?? {}, spelt = new Map([...Object.keys(past), ...Object.keys(was)].map((p) => [sameDir(p), p])), pathOf = (n) => { const p = reportPath(folder, n); return spelt.get(sameDir(p)) ?? p; }, kept = names.filter((n) => was[pathOf(n)]), got = arrivals(names, new Set([...kept, ...names.filter((n) => past[pathOf(n)])])); // (past: no longer kept, trimReports: not new again; spelt: C:\\w and C:/w are one folder)
      const old = kept.filter((n) => isUnified(n) && (!was[pathOf(n)].nos || Date.now() - was[pathOf(n)].at < 86400000)); // read again for a day: it may have been half written, or finished since
      const gone = [...Object.keys(was), ...Object.keys(past)].filter((p) => sameDir(p).startsWith(sameDir(reportPath(folder, "x.md")).slice(0, -4)) && !names.includes(p.slice(p.lastIndexOf("/") + 1))); // a report deleted from the folder leaves the lists
      if (gone.length) for (const [k0, v] of [["hansol.mzReports", was], ["hansol.mzReportPast", past]]) if (gone.some((p) => v[p])) { const k = { ...v }; for (const p of gone) delete k[p]; setShared(k0, k); }
      const add = {}, again = {}, said = [], unread = (this.mzUnread ??= new Map()), all = shared("hansol.mzOrders") ?? {}, orders = all[s.key] ?? [], here = (k, o) => k === s.key || (!!o.dir && sameDir(o.dir) === sameDir(folder)); let wait = false; // said: what each report says is done, { name, path, nos, more: the numbers new in one kept before }
      const read = async (n) => { try { return await readTextFile(pathOf(n)); } catch { return null; } };
      for (const n of old) { const text = await read(n), r = was[pathOf(n)]; if (!text) continue;
        const nos = reportOrders(text), title = reportTitle(text, n); said.push({ name: n, nos, more: r.nos ? nos.filter((x) => !r.nos.includes(x)) : [] });
        if (title !== r.title || String(nos) !== String(r.nos)) again[pathOf(n)] = { title, nos }; }
      for (const n of got) { const path = pathOf(n), text = await read(n), tries = (unread.get(path) ?? 0) + 1;
        if (!text && tries < 5) { unread.set(path, tries); wait = true; continue; } // (being written or locked: the next look)
        unread.delete(path); const nos = isUnified(n) ? reportOrders(text) : [], own = (k) => all[k]?.some((o) => nos.includes(o.n) && here(k, o)), key = !nos.length || own(s.key) ? s.key : Object.keys(all).find(own) ?? s.key; // (two work spaces on one folder: its orders' own)
        said.push({ name: n, path, nos, at: nos.length ? null : orders[orderFor(orders, n)]?.at });
        const title = key === s.key ? String(s.title) : key.slice(key.indexOf(":") + 1);
        add[path] = { sys: key, space: title, flag: (key === s.key ? flag : all[key].find((o) => nos.includes(o.n) && here(key, o)).flag) ?? "-", at: Date.now(), title: reportTitle(text ?? "", n), nos };
        this.mzLog(`보고 도착 · ${unifiedTitle(add[path].title)} · ${title}`, FLAG_C, isUnified(path) ? path : null); }
      if (Object.keys(add).length || Object.keys(again).length) { const now1 = { ...(shared("hansol.mzReports") ?? {}), ...add }; for (const [p, r] of Object.entries(again)) if (now1[p]) now1[p] = { ...now1[p], ...r };
        const t = trimReports(now1, shared("hansol.mzReportRead") ?? {}), out = Object.keys(now1).filter((p) => !t.records[p]); if (out.length) setShared("hansol.mzReportPast", { ...(shared("hansol.mzReportPast") ?? {}), ...Object.fromEntries(out.map((p) => [p, 1])) });
        setShared("hansol.mzReports", t.records); setShared("hansol.mzReportRead", t.read); }
      // onto the orders as they are now (a base put meanwhile stays), in every work space of this folder. One set back by hand ends only by what is new; a report older than the order says nothing of it
      const ends = (o) => said.some(({ name, nos, more }) => nos.includes(o.n) && (more?.includes(o.n) || (!o.base?.includes(name) && (!more || o.mark !== "open")))), now2 = shared("hansol.mzOrders") ?? {}; let hit = false;
      const next = Object.fromEntries(Object.entries(now2).map(([k, l]) => [k, l.map((o) => { const reps = said.filter((r) => r.path && here(k, o) && (r.nos.length ? r.nos.includes(o.n) : k === s.key && r.at === o.at)).map((r) => r.path), end = here(k, o) && (o.endAt == null || o.mark === "open") && ends(o);
        if (!reps.length && !end) return o; hit = true;
        return { ...o, ...(end ? { endAt: Date.now(), mark: o.mark === "open" ? undefined : o.mark } : {}), ...(reps.length ? { reps: [...(o.reps ?? []), ...reps], ...(k === s.key && so?.flag && !so.pend ? { down: so.flow.filter((f) => f.from === so.flag).length, up: so.flow.filter((f) => f.to === so.flag).length } : {}) } : {}) }; })]));
      if (hit) setShared("hansol.mzOrders", next);
      if (Object.keys(add).length) try { notify({ title: `기함 보고서 도착 · ${s.title}`, body: Object.values(add).map((r) => r.title).join(", ").slice(0, 160) }); } catch {}
      return !wait;
    } finally { busy.delete(dir); }
  }
  /** Every system's folder looked at once (the review command report:<system>). */
  mzReportScanAll(systems) { const fl = shared("hansol.mzFlag") ?? {};
    return Promise.all(systems.map((s) => { const a = s.units.find((u) => u.id === fl[s.key]); return this.mzReportScan(s, a?.cwd || s.units.find((u) => u.cwd)?.cwd, a ? nameOf(a) : null, this.mz.sorties?.get(s.key)); })); }
  /** A report's text as shown: { path, text, err }. Only <folder>/.mosses/reports/<plain name>.md is ever read. */
  async mzReportText(path) {
    let text = null; if (isReportPath(path)) try { text = await readTextFile(path); } catch {}
    return text == null ? { path, text: null, err: "읽지 못함: 파일이 없거나 1 MB를 넘음" } : { path, text: reportShown(text).text, err: null };
  }
  // A report read in the REPORT window (marked read, its choice kept)
  mzReportLoad(path, cx) {
    if (!isReportPath(path)) return;
    this.mzRep = { path, text: null, err: null };
    setShared("hansol.mzCarrier", { ...(shared("hansol.mzCarrier") ?? {}), rep: path });
    setShared("hansol.mzReportRead", { ...(shared("hansol.mzReportRead") ?? {}), [path]: Date.now() });
    cx.spawn(async (c2) => { const md = await this.mzReportText(path); if (this.mzRep?.path === path) this.mzRep = md; c2.notify(); });
  }
  // ---- the scene: each system's planet, orbit lines, name and name plates (all still), and what the moons' view needs (SCENE)
  mzScene(root, x, y, w, h, systems, sel, cur) {
    const big = !!cur, shown = big ? [cur] : systems, amber = STATE.blocked.color;
    const els = [], put = (make) => els.push(make), lh = big ? 66 : 50, m = this.mz, now = Date.now(), pd = m.pdrag?.on && !big ? m.pdrag : null, orbits = [], bodies = [];
    // 2026-11-27 the cluster in 3D: each system a star at its own place (no rows); a drag on the empty floor turns the whole cluster (mosses-model.js clusterRooms)
    if (!big && (SCENE.yaw !== 0 || SCENE.tilt !== TILT)) { SCENE.yaw = 0; SCENE.tilt = TILT; } // the cluster is always seen from the same side (a system's turned orbits do not come along)
    const ships = shown.map((s) => this.mzFlagOf(s)), nps = shown.map((s, i) => s.units.length - (ships[i] ? 1 : 0)), sizes = nps.map(clusterSize), liveLines = big && !!m.rdrag?.on;
    const Ps = big ? [] : this.mzPlaces(shown), rooms = big ? [{ x: 0, y: 0, w, h, d: 0, f: 1 }] : clusterRooms(Ps, 0, TILT, w, h, sizes, carrierBox(w));
    m.cl = big ? null : { x, y, w, h, keys: shown.map((s) => s.key), Ps, sizes, box: carrierBox(w), hub: this.mzCarrierAt(x, y, w, h) ?? rooms.carrier, off: new Map() }; // hub: where the carrier is drawn (the rooms keep off its home, rooms.carrier)
    const flagSpots = [], flagEls = [], folds = new Map(), folded = big ? {} : shared(SYS_FOLD) ?? {}; // 2026-12-11 each system's flagship; 2026-12-12 where its ship stays (MzOrbit draws it)
    const look = planetsFor(systems.map((s) => s.key)); // every work space its own planet (taken over the whole cluster, so it keeps it inside)
    m.plates = new Map(); // id -> its name plate as drawn (kept for the fade-out when the agent goes)
    SCENE.carry = null;
    let menuAt = null, sceneStep = Infinity;
    shown.map((_, i) => i).sort((p, q) => rooms[p].d - rooms[q].d).forEach((i) => { const s = shown[i]; // far systems first: the near ones are drawn over them
      const fa = ships[i], rg2 = orbitGroups(s.rings.flat().filter((a) => a.id !== fa?.id)); // 2026-12-12 the flagship is a ship, not a satellite: off the rings
      if (m.fireReq?.[0] === i) { const ids = rg2.flat().filter(reachable).map((a) => a.id); mzFire(fa?.id ?? null, ids, fa ? ids : [], m.fireReq[1]); m.fireReq = null; } // (no mzBusy: MzOrbit wakes itself by fxUntil; a busy floor for the slowed minute cut its frames) // (review: fire)
      const room = rooms[i], nr = Math.max(1, rg2.length), ox = room.x, oy = room.y, vw = room.w, vh = room.h;
      const g = big ? roomGeom(ox, oy, vw, vh, true) : clusterGeom(ox, oy, nps[i], room.f), { lw, lx0, cx0, cy0, A1, A2 } = g, shut = !!folded[s.key], R = g.R * (shut ? 0.5 : 1), IMG = g.IMG * (shut ? 0.5 : 1), si = orbits.length, dim = big ? 1 : 0.78 + 0.11 * (room.d + 1);
      if (!big) { (m.platesAt ??= new Map()).set(s.key, [x + cx0, y + cy0, IMG]); m.cl.off.set(s.key, [cx0 - (ox + vw / 2), cy0 - (oy + vh / 2)]); }
      const zk = big ? 1 : g.k, plh = lh * zk; // (zoomed: the plates scale with the system)
      const ask = s.units.filter((a) => a.status === "blocked").length, done = s.units.filter((a) => a.status === "done").length;
      // 2026-12-15 (user) folded: a small planet on the same spot, at its right the name and the ship, the summary under them (all inside its own box: the layout is asked for the same sizes); no orbits, moons, name plates or their lines
      // 2026-12-17 (#106, B2) under its name: its open orders (the most urgent: number, word, who does it) and its unread reports; with neither, how many agents, as before. A press: MAIN on it / the report
      const ol = orderLine((m.lines?.[s.key] ?? []).map((o) => ({ ...o, word: this.mzWord(systems, s.key, o) }))), fresh = (m.fresh ?? []).filter((r) => r.sys === s.key);
      const marks = [...(ol ? [{ id: `mz-ol-${i}`, t: ol.text, cut: true, c: wordC(ol.word), tip: "누르면 지령 창 열기", go: () => openCarrier(s.key) }] : []), ...(fresh.length ? [{ id: `mz-or-${i}`, t: `${!ol && fresh[0].nos?.length ? `${nosText(fresh[0].nos)} 끝남 · ` : ""}보고서 ${fresh.length}`, c: FLAG_C, tip: "누르면 보고서 창 열기", go: () => openReport(fresh[0].path) }] : [])];
      const under = [...(marks.length ? marks : [{ t: `${this.mzLanded(s.units)} Agents` }]), ...(ask ? [{ t: `승인 대기 ${ask}`, c: amber }] : []), ...(done && !marks.length ? [{ t: `작업 보고 ${done}`, c: STATE.done.color }] : [])];
      const markEl = (u) => (u.go ? (u.cut ? div().min_w(0).truncate().text_size(10.5).font_weight(500).text_color(u.c).child(u.t) : cap(u.t, u.c)).id(u.id).cursor_pointer().hover((e2) => e2.bg(NEON + "24")).tooltip(tipText(u.tip)).on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); if (this.justDragged?.()) return; u.go(); c2.notify(); }) : cap(u.t, u.c));
      const nx = shut ? cx0 + R + 16 : g.nx, nw = shut ? Math.min(300, ox + vw - 6 - nx) : vw - 30, sw = fa ? shipBox(shipOf(s.title), 0.96 * zk) : [0, 0], rowH = Math.max(24, sw[1]), nameMax = Math.max(60, nw - FOLD_W - (fa ? sw[0] + 20 : 0)), nameW = Math.min(Math.max(textW(String(s.title), 17 * zk), shut ? 0 : CAP_W), nameMax), sy = marks.length ? Math.min(cy0, h - 90) : cy0, rowY = sy - 4 - rowH / 2; // (sy: the folded one's summary; the lowest planet's moves up, so its line stays inside the scene)
      if (shut) for (const a of s.units) if (a.id !== fa?.id) folds.set(a.id, [cx0, cy0, R]);
      if (this.mzMenuOpen?.key === s.key && !this.mzMenuOpen.board) menuAt = [s, cx0, cy0, R];
      const orbit = { cx: cx0, cy: cy0, R, A1, A2, nr, colour: ask ? amber : tn(PALE), i, np: nps[i], src: `${A}/planet-${look.get(s.key)}.png` }; orbits.push(orbit);
      if (fa) { // 2026-12-12 (user, 14) its fixed place: right of the system's name (over the planet it was hard to see; off the orbits it never meets a moon)
        const stand = this.mzFlagStand(systems, s.key, fa), fAsk = asksPerson(stand), st = fAsk ? "blocked" : stand, fk = Math.round(0.96 * zk * 100) / 100, ship = shipOf(s.title), [fw, fh] = shipBox(ship, fk), fx = nx + (big ? 0 : FOLD_W + nameW + 14) + fw / 2, fy = shut ? rowY : g.ny + (big ? fh / 2 : 11 * zk); // (big: no name is drawn there - under the title, at its left) // (right of the name and of the line under it: the ship is taller than the name)
        if (!m.flagAt?.has(fa.id)) (m.flagAt ??= new Map()).set(fa.id, now); // first seen: it flies out of the carrier to there
        flagSpots.push({ id: fa.id, ship, x: fx, y: fy, k: fk, st, at: m.flagAt.get(fa.id) });
        const open = (c2) => { c2.stop_propagation(); this.mzOpen(fa, c2); }, tip = tipText([nameOf(fa).startsWith("기함") ? nameOf(fa) : `기함 ${nameOf(fa)}`, STAND[stand] ?? STATE[stand].label], "누르면 터미널 열기"); // 2026-12-12 W3 (user): the ship always opens its own terminal (orders and reports: the CARRIER screen)
        flagEls.push(() => div().id(`mz-fh-${fa.id}`).absolute().left(fx - fw / 2).top(fy - fh / 2).w(fw).h(fh).cursor_pointer().tooltip(tip).on_hover((hv) => { if (hv) SCENE.hot = fa.id; else if (SCENE.hot === fa.id) SCENE.hot = null; }).on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { SCENE.hot = null; open(c2); })); } // (hot cleared on open: the window may cover the ship, its pointer-leave never comes) // (no text on the floor, user 2026-12-12: the ship alone; its state is in its lights)
      sceneStep = Math.min(sceneStep, pulseStep(7000));
      put((t) => image(`${A}/glow-blue.png`).absolute().left(cx0 - R * 2.6).top(cy0 - R * 2.6).w(R * 5.2).h(R * 5.2).opacity(pulseAt(t, { from: 0.2, to: 0.36, period: 7000 })));
      const moving = pd?.key === s.key;
      put(() => image(`${A}/planet-${look.get(s.key)}.png`).absolute().left(cx0 - IMG / 2).top(cy0 - IMG / 2).w(IMG).h(IMG).opacity(moving ? 0.3 : dim));
      if (!liveLines && !shut) for (const [path, colour] of orbitLines(orbit, ringsAr(A1, A2, R, nr, SCENE.tilt), SCENE.tilt)) put(() => globalThis.window.paint_path(path, colour).absolute().left(0).top(0).w(w).h(h)); // (turning the plane: the moons' view draws them)
      if (big && marks.length) put(() => h_flex().absolute().left(nx + (fa && !carrierNarrow(w) ? sw[0] + 14 : 0)).max_w(w - nx - 150).overflow_hidden().top(g.ny + (carrierNarrow(w) ? 74 : fa ? sw[1] / 2 - 8 : 0)).gap(8).items_center().children(marks.map(markEl))); // (inside a system: beside its ship; in a narrow window the state plate is there, so under both)
      if (big) put(() => div().id("mz-big-hit").absolute().left(cx0 - R).top(cy0 - R).w(R * 2).h(R * 2).rounded(R).cursor_pointer().tooltip(tipText(s.title, "오른쪽 클릭: 메뉴")).on_mouse_down("right", (_e, c2) => { c2.stop_propagation(); this.mzMenuOpenAt(s, c2); })
        .on_click((_e, c2) => { c2.stop_propagation(); })); // the entered planet: the right press its menu (a left press: nothing, 2026-12-12; a left drag still turns the view)
      if (!big) { // a press on the planet (or the system's name) warps into it; a drag on the planet moves the system to another place
        const go = (c2) => { if (this.justDragged?.()) return; this.mzWarpTo(s.key, x + cx0, y + cy0, c2, IMG); };
        const press = (e, c2) => { c2.stop_propagation(); if (this.justDragged?.()) return; if ((e?.click_count ?? 1) >= 2) go(c2); }; // 2026-12-12 one press: nothing (it opened CARRIER, which took the scene away before the second press); CARRIER: the top band, the carrier, the planet menu // 2026-12-11 one press: the planet's order console; a double press: into the system
        put(() => div().id(`mz-enter-${i}`).absolute().left(cx0 - R).top(cy0 - R).w(R * 2).h(R * 2).rounded(R).cursor_pointer().border(1).border_color("#00000000").hover((s2) => s2.border_color(NEON))
          .when(!this.mzMenuOpen, (e2) => e2.tooltip(tipText(s.title, "더블클릭: 들어가기"))).on_mouse_down("right", (_e, c2) => { c2.stop_propagation(); this.mzMenuOpenAt(s, c2); })
          .on_mouse_down("left", (e, c2) => { c2.stop_propagation(); const p = e?.local_position; if (!p) return; // in the root's coordinates (the moves are read on the root)
            m.pdrag = { key: s.key, i, title: s.title, x: x + cx0 - R + p.x, y: y + cy0 - R + p.y, on: false }; })
          .on_click(press));
        put(() => v_flex().id(`mz-sys-${i}`).absolute().left(nx).top(shut ? rowY - rowH / 2 : g.ny).gap(3).when(shut, (e2) => e2.h(rowH).justify_center()).cursor_pointer().on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click(press)
          .child(h_flex().items_center().child(div().id(`mz-fold-${i}`).flex_none().w(FOLD_W).h(22).flex().items_center().cursor_pointer().hover((e2) => e2.bg(NEON + "24")).tooltip(tipText(shut ? "펼치기" : "접기")).on_mouse_down("left", stop).on_click((_e, c2) => { c2.stop_propagation(); sysFold(s.key); c2.notify(); }).child(cap(shut ? "▸" : "▾", NEON)))
            .child(div().max_w(nameMax).truncate().text_size(17 * zk).font_weight(600).text_color(tn("#f2f7fd")).child(String(s.title))))
          .children(shut ? [] : [h_flex().ml(FOLD_W).max_w(fa ? nameW : nameMax).overflow_hidden().gap(8).items_center().children(under.map(markEl))]));
        if (shut) { const rows = (m.rows ?? []).filter((r) => s.units.some((a) => a.id === r.id)); m.plates.set(`fold|${s.key}`, { lx: nx, ly: sy, lw: nw, lh: 58 }); // (a plate too: the middle picture over it lets it show through)
          put(() => div().absolute().left(nx).top(sy).w(nw).on_mouse_down("left", stop).child(foldBox(`sys-${i}`, rows, (r, c2) => { const a = s.units.find((u) => u.id === r.id); if (a) this.mzOpen(a, c2); })).children(marks.length ? [h_flex().mt(4).max_w(nw).overflow_hidden().gap(8).items_center().children(marks.map(markEl))] : [])); }
        if (moving) SCENE.carry = { src: `${A}/planet-${look.get(s.key)}.png`, size: IMG, x0: x, y0: y, d: pd }; // the planet under the pointer: drawn by MzOrbit as the pointer moves (the floor is not redrawn)
      }
      // the name plates: a still column beside the system (text that moves is placed on whole dots and shakes); a thin line ties each to its moon
      const flat = shut ? [] : rg2.flatMap((ring, k) => ring.map((a, j) => ({ a, k, j, of: ring.length }))), room2 = big ? vh - 30 : 2 * (cy0 - g.ply), tight = flat.length * plh > room2 + 0.5, ph = tight ? 26 * zk : plh, hh = ph - (tight ? 4 : 8), list = flat.slice(0, Math.max(1, Math.floor(room2 / ph + 1e-6))); // (+1e-6: room2 is n plates tall, give or take a float's last digit) // 2026-12-12 (user) every agent is a moon: a short column gets one-line plates, and past those the moon alone is pressed (its tooltip: name, state)
      const moonOf = ({ a, k, j, of }, lx, ly) => bodies.push({ a, cx: cx0, cy: cy0, R, si, k, phase: (j / of) * Math.PI * 2 + k * 2.1 + (look.get(s.key) % 5), period: (big ? 150 : 130) + k * 45, z: big ? 20 : 14 * zk, lx, ly, sel: a.id === sel, born: m.born?.get(a.id) });
      const y0 = big ? Math.max(oy + 10, cy0 - (list.length * ph) / 2) : g.ply + (room2 - list.length * ph) / 2;
      list.forEach((it, li) => { const { a } = it;
        const st = stateOf(a), isAsk = a.status === "blocked", task = taskOf(a), on = a.id === sel, ly = y0 + li * ph, born = m.born?.get(a.id), work = st.key === "working", idle = st.key === "idle", colr = sc(st.key);
        m.plates.set(a.id, { lx: lx0, ly, lw, lh: ph, text: task || nameOf(a), colour: colr, view: m.viewKey ?? null });
        const caught = born ? now - born - FLY_MS : null; // (since its satellite was caught by the orbit: the plate comes then)
        if (caught != null && caught >= 0 && caught < FX_MS) put(() => div().id(`mz-lf-${a.id}`).absolute().left(lx0).top(ly).w(lw).h(hh).opacity(caught < 700 ? 1 : 0).transition("opacity", { duration: 200, easing: "ease-out" })
          .child(appear(`mz-lt-${a.id}`, lw, hh, caught < 120, null, { c: 8, line: NEON, fill: null, ms: 650 }))); // a new agent's plate: its outline appears first (mz-ui.js appear), then gives way to the plate
        if (work) sceneStep = Math.min(sceneStep, pulseStep(1100), pulseStep(700));
        put((t) => v_flex().id(`mz-l-${a.id}`).absolute().left(lx0).top(ly).w(lw).h(hh).pl(13).pr(10).justify_center().gap(2).rounded(R_IN).bg(on ? tn("#12304af2") : isAsk ? tn("#2a1c0cd0") : work ? shade(WORK, 0.18) + "c4" : st.key === "done" ? tn("#0b2a1bc8") : "#00000000").border(1).border_color(on ? NEON : isAsk ? amber + "cc" : work ? WORK + "55" : st.key === "done" ? STATE.done.color + "88" : "#00000000").cursor_pointer()
          .opacity(caught != null && caught < 120 ? 0 : 1).transition("opacity", { duration: 300, delay: 500, easing: "ease-out" }) // a new agent's plate: it comes after its outline (below)
          .children([flashFx(`mz-lfx-${a.id}`, a.id, m.stAt?.get(a.id)?.at, (m.flashSeen ??= new Map()), colr)].filter(Boolean)) // a state change: a glow that fades
          .child(div().absolute().left(2).top((hh - Math.min(28 * zk, hh - 6)) / 2).w(work ? 3 : 2).h(Math.min(28 * zk, hh - 6)).bg(colr + (idle ? "55" : "dd")).when(work, (e2) => e2.opacity(pulseAt(t, { from: 0.35, to: 1, period: 1100 }))))
          .tooltip(tipText(nameOf(a), "누르면 터미널 열기"))
          .hover((h2) => h2.bg(tn("#15294af5")).border_color(NEON)).on_hover((hv) => { if (hv) SCENE.hot = a.id; else if (SCENE.hot === a.id) SCENE.hot = null; })
          .on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); this.mzOpen(a, c2); })
          .children(tight ? [h_flex().gap(6).items_center().overflow_hidden().child(div().flex_none().w(6).h(6).rounded(3).bg(colr).when(work, (e2) => e2.opacity(pulseAt(t, { from: 0.3, to: 1, period: 700 }))))
            .child(div().flex_1().min_w(0).truncate().text_size(big ? 12.5 : 11.5 * zk).font_family(KO).font_weight(600).text_color(isAsk ? tn("#ffd9a8") : idle ? tn("#aab6c6") : tn("#f2f7fd")).child(task || nameOf(a)))
            .child(div().flex_none().text_size(10).font_family(MONO).text_color(tn("#6d83a3")).child(`T${a.tab || "-"}`))] : [div().truncate().text_size(big ? 13.5 : 12.5 * zk).font_family(KO).font_weight(600).text_color(isAsk ? tn("#ffd9a8") : idle ? tn("#aab6c6") : tn("#f2f7fd")).child(task || nameOf(a)),
            h_flex().gap(6).items_center().overflow_hidden().child(div().flex_none().w(6).h(6).rounded(3).bg(colr).when(work, (e2) => e2.opacity(pulseAt(t, { from: 0.3, to: 1, period: 700 })))).child(div().flex_none().whitespace_nowrap().text_size(10.5 * zk).font_family(KO).font_weight(work || st.key === "done" ? 700 : 400).text_color(colr).child(st.label))
            .child(div().min_w(0).truncate().text_size(10.5 * zk).font_family(KO).text_color(P.muted).child(this.elapsedText?.(a) ?? "")).child(div().flex_1())
            .when(Number(a.helpers) > 0, (e2) => e2.child(cap(`서브 ${a.helpers}`, NEON))).when(Number(a.shells) > 0, (e2) => e2.child(cap(`셸 ${a.shells}`, SHELL_C))).when(!!a.parent_id, (e2) => e2.child(cap("↳ 연계", NEON)))
            .child(div().flex_none().text_size(10).font_family(MONO).text_color(tn("#6d83a3")).child(`T${a.tab || "-"}`))]));
        moonOf(it, lx0, ly + hh / 2);
      });
      flat.slice(list.length).forEach((it) => moonOf(it, null, null)); // (no plate: no line to one)
    });
    for (const e of flagEls) put(e); // the flagships' marks, over the planets
    for (const [id, g] of m.gone ?? []) if (g.view === (m.viewKey ?? null) && !m.plates.has(id)) // a gone agent's plate: drawn once more where it was, fading out (same id: the fade starts from the last look)
      put(() => v_flex().id(`mz-l-${id}`).absolute().left(g.lx).top(g.ly).w(g.lw).h(g.lh - 8).pl(13).justify_center().opacity(now - g.at < 40 ? 1 : 0).transition("opacity", { duration: 600, easing: "ease-in" })
        .child(div().absolute().left(2).top((g.lh - 8 - 28) / 2).w(2).h(28).bg(ROSE)).child(div().truncate().text_size(12.5).font_family(KO).font_weight(600).text_color(tn("#f2f7fd")).child(g.text)).child(cap("연결 종료", ROSE)));
    this.mzTop = menuAt ? this.mzCallout(x, y, ...menuAt, w, h) : null;
    const box = div().absolute().left(x).top(y).w(w).h(h).overflow_hidden(); SCENE.els = els; SCENE.sceneStep = sceneStep; // 2026-12-16 (#47) only told here what to draw: MzScene makes it, a draw of its own with its own share of the App's 50 ms
    root.child(this.mzSceneV ? box.child(this.mzSceneV) : box.children(els.map((make) => make(now))));
    m.look = look;
    { const ids = new Set(systems.map((s) => this.mzFlagOf(s)?.id)), view = cur?.key ?? "", last = (m.flagLast ??= new Map()); // 2026-12-12 user: a flagship gone (disbanded, ended, its work space gone) is recalled home
      for (const [id, f] of last) if (!ids.has(id)) { if (f.view === view) mzRecall(f); last.delete(id); m.flagAt?.delete(id); } // (seen in another view: no flight; back later: it flies out again)
      for (const f of flagSpots) last.set(f.id, { ...f, view });
      if (m.recallReq != null) { const [w, sl] = m.recallReq, s = shown.find((s2, j) => w === String(j + 1) || w === String(s2.title)), f = s && flagSpots.find((x) => x.id === this.mzFlagOf(s)?.id); if (f) mzRecall(f, sl); m.recallReq = null; } } // (review: recall)
    Object.assign(SCENE, { on: true, w, h, bodies, orbits, liveLines, flagSpots, folds, sorties: [...(m.sorties?.values() ?? [])], open: (a, c) => this.mzOpen(a, c), links: bodies.filter((b) => b.a.parent_id).map((b) => [b.a.parent_id, b.a.id]) });
  }

  // ---- BOARD in the MOSSES layout (2026-11-27): a column per work space (in the OVERVIEW's order), a card per agent (2026-12-03 the inbox on the right was removed).
  // A column's head goes to RADAR and into that system; a card opens the agent's channel (as a moon). The data is the RADAR's (mzSystems, mzTrack).
  mzBoardView(list, cx) {
    this.mzInit(); list = list ?? [];
    const now = Date.now(), size = this.mzBoardSize ?? this.left ?? { width: 1200, height: 700 }, W = size.width, H = size.height;
    const { byId, systems, units } = this.mzSystems(list);
    this.mzTrack(list, units, byId, now, cx);
    const look = planetsFor(systems.map((s) => s.key)), hist = shared("hansol.mzHist") ?? {}, sel = this.mzLit(list, shared("hansol.sel")), amber = STATE.blocked.color;
    const RANK = { blocked: 0, working: 1, done: 2, idle: 3, shell: 4 }, PAD = 16, k = Math.max(W / 1920, H / 1200);
    const CW = W - PAD * 2, colW = Math.max(300, Math.min(440, systems.length ? (CW - 12 * (systems.length - 1)) / systems.length : CW));
    const tag = (text, colour) => cutTag(text, colour);
    let boardStep = Infinity;
    const card = (a) => {
      const st = stateOf(a), ask = a.status === "blocked", on = a.id === sel, task = taskOf(a), past = pastWork(hist[a.id], task, 2);
      boardStep = Math.min(boardStep, stateBarStep(st.key));
      return h_flex().id(`mzb-c-${a.id}`).relative().flex_none().w_full().gap(10).items_start().px(10).py(9).rounded(R_IN).cursor_pointer().child(sheen(R_IN, 18)) // (2026-12-10 glass)
        .bg(on ? tn("#12304af2") : CARD_BG[st.key] ?? glassFill()).border(1).border_color(on ? NEON : CARD_EDGE[st.key] ?? glassRim()).opacity(st.key === "idle" && !on ? 0.72 : 1).hover((s) => s.bg(tn("#15294af0")).border_color(NEON))
        .on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); this.mzOpen(a, c); })
        .child(stateBar(st.key, false, now))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().max_h(40).overflow_hidden().text_size(13.5).font_family(KO).font_weight(600).text_color(ask ? tn("#ffd9a8") : st.key === "working" ? tn("#ffffff") : tn("#c9d3df")).child(task || nameOf(a)))
          .child(h_flex().gap(7).items_center().overflow_hidden().child(tag(st.key === "working" ? `● ${st.label}` : st.label, sc(st.key))).child(div().flex_none().text_size(11).font_family(MONO).text_color(tn("#b9cbe0")).child(`T${a.tab || "-"}`))
            .child(div().min_w(0).truncate().text_size(11).font_family(KO).text_color(P.muted).child(nameOf(a)))
            .child(div().flex_none().text_size(11).font_family(KO).text_color(P.muted).child(this.elapsedText?.(a) ?? ""))
            .when(Number(a.helpers) > 0, (e) => e.child(tag(`서브 ${a.helpers}`, NEON))).when(Number(a.shells) > 0, (e) => e.child(tag(`셸 ${a.shells}`, SHELL_C))).when(!!a.parent_id, (e) => e.child(tag("↳ 연계", NEON))))
          .when(past.length > 0, (e) => e.child(v_flex().mt(2).pt(4).gap(2).border_t(1).border_color(tn("#8fb4d81a"))
            .children(past.map((h) => h_flex().gap(8).items_center().child(div().flex_none().w(34).text_size(10.5).font_family(MONO).text_color(tn("#6d83a3")).child(hms(h.at).slice(0, 5)))
              .child(div().flex_1().min_w(0).truncate().text_size(11).font_family(KO).text_color(tn("#9fb3cc")).child(plainTask(h.text))))))));
    };
    const column = (s, i) => {
      const counts = Object.entries(RANK).map(([key]) => [key, s.units.filter((a) => stateOf(a).key === key).length]).filter(([, n]) => n > 0), ask = s.units.some((a) => a.status === "blocked");
      const sorted = [...s.units].sort((p, q) => RANK[stateOf(p).key] - RANK[stateOf(q).key] || (p.since ?? 0) - (q.since ?? 0));
      return v_flex().id(`mzb-col-${i}`).flex_none().w(colW).h_full().gap(8)
        .child(h_flex().id(`mzb-h-${i}`).relative().flex_none().h(56).px(10).gap(10).items_center().rounded(R_IN).bg(glassFill()).border(1).border_color(ask ? amber + "88" : glassRim()).cursor_pointer().child(sheen(R_IN, 24))
          .hover((e) => e.border_color(NEON)).tooltip(tipText(s.title, "누르면 행성계로 들어가기"))
          .on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); setShared("hansol.view.at", Date.now()); setShared("hansol.view", "office"); this.mzEnter(s.key); })
          .child(this.mzMenuPopover(`mzb-menu-${i}`, s, image(`${A}/planet-${look.get(s.key)}.png`).flex_none().w(40).h(40)))
          .child(v_flex().flex_1().min_w(0).gap(3).child(div().truncate().text_size(15).font_weight(600).text_color(tn("#f2f7fd")).child(String(s.title)))
            .child(h_flex().gap(8).items_center().child(cap(`${s.units.length} AGENTS`)).children(counts.map(([key, n]) => h_flex().gap(4).items_center().child(div().w(6).h(6).rounded(3).bg(STATE[key]?.color ?? P.muted)).child(cap(String(n), STATE[key]?.color)))))))
        .child(v_flex().id(`mzb-body-${i}`).flex_1().min_h(0).overflow_y_scroll().gap(6).children(sorted.map(card)));
    };
    const root = div().id("mzb-root").relative().size_full().overflow_hidden().bg(tn("#01030c"))
      .on_size_change((sz, c) => { const o = this.mzBoardSize; if (!o || Math.abs(o.width - sz.width) > 1 || Math.abs(o.height - sz.height) > 1) { this.mzBoardSize = sz; c.notify(); } })
      .child(backdrop(W, H, k, 0.8)) // (no drifting star layers on the board)
      .child(h_flex().id("mzb-cols").absolute().left(PAD).top(PAD).w(CW).h(H - PAD * 2).gap(12).items_start().overflow_x_scroll()
        .children(systems.length ? systems.map(column) : [div().p(20).text_size(13).font_family(KO).text_color(P.muted).child("표시할 에이전트 없음")]));
    this.mzBoardStep = boardStep;
    return root;
  }

  // ---- the status panel (the right column): every agent at a glance, what it does now and what it did.
  // It reads what the floor publishes: shared "hansol.mzBoard" (the agents) and "hansol.mzHist" (id -> [{ at, text, done }], the work titles as they changed).
  mzStatusPanel() {
    const now = Date.now(), rows = shared("hansol.mzBoard")?.rows ?? [], hist = shared("hansol.mzHist") ?? {}, amber = STATE.blocked.color, hm = (ms) => hms(ms).slice(0, 5);
    const groups = []; for (const r of rows) { let g = groups.find((x) => x.space === r.space); if (!g) groups.push((g = { space: r.space, rows: [] })); g.rows.push(r); }
    const open = (r) => { if (r.address) openTerminalWindow(r.address, r.name); else setShared("hansol.mosses", { cmd: `openid:${r.id}`, at: Date.now() }); };
    const chip = (text, colour) => cutTag(text, colour), seen = (this.flashSeen ??= new Map());
    this.flashUntil = Math.max(0, ...rows.map((r) => r.chg || 0)) + 2000;
    const body = v_flex().id("mzs-body").flex_1().min_h(0).overflow_y_scroll().px(10).pb(10).gap(4);
    const folded = shared("hansol.mzFold") ?? {}; // { work space: true }: folded to one box (2026-12-15 user), kept over a restart
    let motionStep = Infinity;
    for (const g of groups) {
      const shut = !!folded[g.space], key = String(g.space);
      body.child(h_flex().id(`mzs-h-${key}`).flex_none().h(34).gap(8).items_end().pb(5).cursor_pointer().tooltip(tipText(shut ? "펼치기" : "접기")).on_mouse_down("left", (_e, c) => c.stop_propagation())
        .on_click((_e, c) => { c.stop_propagation(); const all = { ...(shared("hansol.mzFold") ?? {}) }; if (shut) delete all[g.space]; else all[g.space] = true; setShared("hansol.mzFold", all); this.refold = true; c.notify(); }) // (refold: the panel draws itself on news only)
        .child(cap(shut ? "▸" : "▾", NEON)).child(div().text_size(14).font_weight(600).text_color(bn("#f2f7fd")).child(String(g.space || "—"))).child(cap(`${g.rows.length} AGENTS`, bn("#8fa4bf"))).child(div().flex_1().h(1).mb(4).bg(RULE)));
      if (shut) { body.child(foldBox(key, g.rows, open)); continue; }
      for (const r of g.rows) { const st = STATE[r.st] ?? STATE.idle, past = pastWork(hist[r.id], r.task, 2), leader = r.parent ? rows.find((x) => x.id === r.parent) : null, w0 = past[0] ? plainTask(past[0].text) : "", now0 = /^[….\s]*$/.test(w0) ? "" : w0; // (now0: a read cut right after a message's head leaves only "…")
        motionStep = Math.min(motionStep, stateBarStep(st.key));
        body.child(h_flex().id(`mzs-${r.id}`).flex_none().ml(leader ? 16 : 0).gap(10).items_start().px(10).py(8).rounded(R_IN).bg(CARD_BG[r.st] ?? bn("#0b1526") + "99").border(1).border_color(CARD_EDGE[r.st] ?? tn("#8fb4d824")).opacity(r.st === "idle" ? 0.72 : 1).when(!!r.flag, (e2) => e2.border_color(FLAG_C + "b3")).cursor_pointer()
          .hover((s) => s.bg(bn("#15294acc")).border_color(NEON)).on_hover((hv) => { if (hv) SCENE.hot = r.id; else if (SCENE.hot === r.id) SCENE.hot = null; }).on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); open(r); })
          .children([flashFx(`mzs-fx-${r.id}`, r.id, r.chg, seen, sc(r.st))].filter(Boolean))
          .child(stateBar(st.key, false, now))
          .child(v_flex().flex_1().min_w(0).gap(4)
            .child(div().max_h(40).overflow_hidden().text_size(14).font_family(KO).font_weight(600).text_color(r.st === "blocked" ? bn("#ffd9a8") : r.st === "working" ? bn("#ffffff") : r.st === "done" ? bn("#e3f9e8") : bn("#c9d3df")).child(r.task || r.name))
            .child(h_flex().gap(7).items_center().overflow_hidden().when(!!r.flag, (e2) => e2.child(flagBadge())).child(r.st === "done" ? cutTag(`✓ ${st.label}`, sc(r.st), 17, KO, true) : chip(r.st === "working" ? `● ${st.label}` : st.label, sc(r.st)))
              .child(div().flex_1().min_w(0).truncate().text_size(11.5).font_family(KO).text_color(bn("#dbe6f3")).child(now0)) // 2026-12-12 user: the latest work on the state's line, all the room left ("" when only a cut mark was read)
              .child(div().flex_none().text_size(11).font_family(KO).text_color(bn("#8fa4bf")).child(r.el || "")))
            .child(h_flex().mt(1).pt(5).gap(8).items_center().border_t(1).border_color(tn("#8fb4d81a")) // the work before, then where it is (tab, agent, links): moved off the state's line to give the latest work its room
              .when(!!past[1], (e2) => e2.child(div().flex_none().w(34).text_size(10.5).font_family(MONO).text_color(bn("#8fa4bf")).child(hm(past[1].at)))
                .child(div().flex_none().w(4).h(4).rounded(2).bg(past[1].done ? STATE.done.color : tn("#6d83a3"))).child(div().flex_1().min_w(0).truncate().text_size(11.5).font_family(KO).text_color(bn("#9fb3cc")).child(plainTask(past[1].text)))
                .when(!!past[1].done, (e3) => e3.child(div().flex_none().text_size(10).font_family(KO).text_color(STATE.done.color).child("완료"))))
              .when(!past[1], (e2) => e2.child(div().flex_1()))
              .child(div().flex_none().text_size(10.5).font_family(KO).text_color(bn("#b9cbe0")).child(`T${r.tab || "-"}`)).child(div().min_w(0).max_w(90).truncate().text_size(10.5).font_family(KO).text_color(bn("#8fa4bf")).child(r.name))
              .when(r.helpers > 0, (e2) => e2.child(chip(`서브 ${r.helpers}`, NEON))).when(r.shells > 0, (e2) => e2.child(chip(`셸 ${r.shells}`, SHELL_C))).when(r.kids > 0, (e2) => e2.child(chip(`연계 ${r.kids}`, NEON)))
              .when(!!leader, (e2) => e2.child(chip(`↳ ${String(leader.task || leader.name).slice(0, 10)}`, NEON))))));
      }
    }
    if (!rows.length) body.child(div().py(20).text_size(12.5).font_family(KO).text_color(bn("#8fa4bf")).child("표시할 에이전트 없음"));
    this.motionStep = motionStep;
    return glass(v_flex().id("mz-status").flex_1().min_h(0).w_full(), R_OUT, { fill: bn("#0b1526") }).overflow_hidden().on_mouse_down("left", (_e, c2) => c2.stop_propagation())
      .child(h_flex().flex_none().h(40).px(12).gap(8).items_center().border_b(1).border_color(RULE)
        .child(div().text_size(14).font_weight(600).text_color(bn("#f2f7fd")).child("AGENT STATUS")).child(cap("지금 하는 일 · 지금까지 한 일", bn("#8fa4bf"))).child(div().flex_1())
        .child(cutTag(pad2(rows.length), bn("#8fa4bf"), 20, MONO)))
      .child(body);
  }

  // ---- start-up: the checks with the real counts, a progress line, then the instruments open (a press skips it)
  mzBoot(shell, x0, W, left, t, nSys, nUnits, nAlert) {
    const fade = t < BOOT_MS - 350 ? 1 : clamp01((BOOT_MS - t) / 350), bw = Math.min(460, W - 60), bx = x0 + (W - bw) / 2, by = left.height / 2 - 130;
    const ov = div().id("mz-boot").absolute().left(0).top(0).w(left.width).h(left.height).bg(tn("#01030ce6")).opacity(fade)
      .on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); this.mz.bootAt = Date.now() - BOOT_MS; this.mzBusy(2000); c2.notify(); });
    const lines = [["COMM LINK", "ONLINE", STATE.done.color], ["PLANETARY SYSTEMS", pad2(nSys), tn("#eaf3ff")], ["SATELLITES TRACKED", pad2(nUnits), tn("#eaf3ff")], ["INCOMING", pad2(nAlert), nAlert ? STATE.blocked.color : tn("#eaf3ff")], ["NAV RADAR", "READY", STATE.done.color]];
    const emb = div().relative().flex_none().w(72).h(72).child(carrierArt("sending", 72 / STATION_W));
    const box = v_flex().absolute().left(bx).top(by).w(bw).gap(7)
      .child(h_flex().gap(14).items_center().child(emb).child(v_flex().gap(3).child(div().whitespace_nowrap().text_size(24).font_weight(600).text_color(tn("#eaf3ff")).child("MOSSES")).child(cap("NAV RADAR · COMM TERMINAL · START-UP", NEON))))
      .child(div().mt(6).w_full().h(1).bg(NEON + "66"));
    lines.forEach(([k, v, c], i) => { const at = 250 + i * 320; if (t > at) box.child(h_flex().h(20).gap(8).items_center().child(div().whitespace_nowrap().text_size(12).font_family(MONO).text_color(P.muted).child(k)).child(div().flex_1().h(1).bg(RULE))
      .child(div().whitespace_nowrap().text_size(12).font_family(MONO).text_color(t > at + 200 ? c : P.muted).child(t > at + 200 ? v : "…"))); });
    box.child(div().mt(6).w_full().h(2).bg(RULE).child(div().h(2).w(bw * clamp01(t / (BOOT_MS - 450))).bg(NEON)));
    shell.child(ov.child(box));
  }
}
