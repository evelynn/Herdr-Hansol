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
import { h_flex, v_flex, Popover } from "gpui-base";
import { setShared, shared, notify, window as herdrWindow } from "herdr";
import { P, stateOf, blockedText, platform, STATE, activityText } from "./common.js";
import { openTerminalWindow } from "./terminal-window.js";
import { PANEL_STRIP_W } from "./panel.js";
import { NEON, RULE, tn, mzTheme, glass, glassFill, glassRim, sheen, shade, R_OUT, R_IN, WORK, textW, cutBox, cutRow, cutPlate, cutTag, shape, appear, firstDraw } from "./mz-ui.js";
import { icon } from "./icons.js";
import { starGroups, mailList, newsSince, planetFor, planetsFor, clamp01, easeOut, orderSystems, moveOrder, ringsAr, warpVeil, clusterHome, clusterRooms, clusterDrop, pushWork, pastWork, sameWork } from "./mosses-model.js";
import { galaxyFrame, GALAXY_SURFACES } from "./mosses-warp.js";

const A = "mods/hansol/mosses";
const KO = "Malgun Gothic", MONO = "Consolas";
const TICK_MS = 40, SLOW_MS = 5000, MOVE_MS = 1500, BOOT_MS = 2400, IN_MS = 500, LOCK_MS = 380, TILT = 0.42;
// 2026-11-27 warp (a press on a planet), an agent's arrival / departure, the turning of the radar plane (a drag on the empty floor)
const SETTLE_MS = 3000, SETTLE_MAX_MS = 12000; // a new agent shows once its place (planet / tab) has held 3 s (at most 12 s): see mzSettle
const FLY_MS = 2000; // 2026-12-10 a new agent: its satellite flies in from far away for FLY_MS, is caught by its orbit, then its plate and its line in the lists appear
const WARP_MS = 2400, WARP_SWITCH = WARP_MS / 2, FX_MS = 900, TILT_MIN = 0.12, TILT_MAX = 0.9, ORBIT_MS = 33;
// MzOrbit (what surrounds the moons) is drawn every GLIDE_MS: its boxes are placed GLIDE_MS ahead and the App moves them there (transition), the turning
// arcs are svgs the App spins. Only the moons themselves are drawn often (MzMoons): boxes sit on whole dots, so a moon in a moved box steps dot by dot.
// All of it was one view drawn 30 times a second; a draw over the App's limit showed "interrupted" (2026-12-03).
const GLIDE_MS = 250, GLIDE = { duration: GLIDE_MS, easing: "linear" };
// 2026-11-26 the colours of the concept picture (navy glass, a cyan accent, pale thin lines): the same set as P of common.js, so the windows match
// Around a moon each mark has its own lane (px past the moon's edge), so they never cross (2026-11-27):
// the state ring (ask pulse included), working or shell arcs (never both: one state), the selected ring, the companion symbols.
const MENU_W = 236, MENU_H = 38; // the planet menu's buttons
const LANE = { ring: 4, act: 10, mark: 14, sub: 21 }, MARKS_MAX = 10; // (more than 10: the count stays on the name plate)
// The band's labels in English (2026-11-27: no Korean on the top band; the Korean name stays in the tooltip)
const BAND_EN = { blocked: "APPROVAL", working: "WORKING", done: "DONE", idle: "IDLE", shell: "SHELL" };
const SHELL_C = "#c4a8ff";
const sc = (key) => key === "working" ? WORK : key === "shell" ? SHELL_C : (STATE[key] ?? STATE.idle).color;
// A card's state bar: working = wider and breathing, idle = faint.
const stateBar = (key) => div().flex_none().w(key === "working" || key === "done" ? 4 : 3).h(40).rounded(1).bg(sc(key) + (key === "idle" ? "66" : "")).when(key === "working", (e) => e.loop("opacity", { from: 0.35, to: 1, period: 1100 })).when(key === "done", (e) => e.loop("opacity", { from: 0.45, to: 1, period: 1600 }));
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
const taskOf = (a) => { const t = a.status === "blocked" ? String(blockedText(a) ?? "") : ""; const v = t || activityText(a); return v === nameOf(a) ? "" : v; };
const paint = (path, bg) => globalThis.window.paint_path(path.build(), bg);
const glowKey = (st) => (["working", "blocked", "done", "idle", "shell"].includes(st.key) ? st.key : "idle");
// ellipses (an orbit seen at an angle) into one path: list of [cx, cy, rx, ry]
function ellipses(list, dash) {
  let b = PathBuilder.stroke(1);
  if (dash) b = b.dash_array(dash);
  for (const [cx, cy, rx, ry] of list) for (let i = 0; i <= 72; i++) { const q = (i / 72) * Math.PI * 2, x = cx + rx * Math.cos(q), y = cy + ry * Math.sin(q); b = i ? b.line_to(x, y) : b.move_to(x, y); }
  return b;
}

// The one button shape: 26 px high, two opposite corners cut at 45 degrees (a path: fill + a 1 px line). kind: "line" | "ok" (amber, filled) | "no" (rose line).
function button(id, label, kind, press) {
  const amber = STATE.blocked.color, k = { line: [tn("#0f1c30d0"), NEON + "aa", tn("#e8f0fa"), NEON + "2e"], ok: [amber, tn("#ffd9a8"), tn("#140c00"), tn("#ffb45e")], no: [tn("#2a0c1cb0"), ROSE + "bb", ROSE, ROSE + "30"] }[kind];
  const w = Math.ceil(textW(label, 12) + 34), h = 26, c = 10, at = (path, colour) => globalThis.window.paint_path(path, colour).absolute().left(0).top(0).w(w).h(h);
  return div().id(id).relative().flex_none().w(w).h(h).cursor_pointer()
    .child(at(shape(`cut-fill|${w}|${h}|${c}`, () => PathBuilder.fill().add_polygon(cutBox(w, h, c), true)), k[0]))
    .child(at(shape(`cut-line|${w}|${h}|${c}`, () => PathBuilder.stroke(1).add_polygon(cutBox(w, h, c), true)), k[1]))
    .child(div().id(`${id}-in`).absolute().left(c).top(3).w(w - c * 2).h(h - 6).flex().items_center().justify_center().whitespace_nowrap().text_size(12).font_family(KO).font_weight(700).text_color(k[2]).hover((s) => s.bg(k[3])).child(label))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); press(cx); });
}
// A plate of translucent glass: a 1 px luminous line, a brighter title strip (a short bar, the title, a note on the right). A column; add the body to it.
function plate(title, note, accent) {
  return glass(v_flex().w_full().overflow_hidden(), R_OUT, accent ? { rim: accent + "88" } : {})
    .child(h_flex().flex_none().h(28).px(12).gap(8).items_center().border_b(1).border_color(RULE).bg(tn(GLASS_HEAD))
      .child(div().flex_none().w(2).h(10).bg(accent ?? NEON)).child(cap(title, accent ?? tn("#dcecff"))).child(div().flex_1()).child(cap(note ?? "")));
}
// Four thin corner marks round a box (the frame of an instrument)
function corners(el, w, h, colour, L = 14) {
  for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]])
    el.child(div().absolute().left(sx ? w - L : 0).top(sy ? h - 1 : 0).w(L).h(1).bg(colour)).child(div().absolute().left(sx ? w - 1 : 0).top(sy ? h - L : 0).w(1).h(L).bg(colour));
  return el;
}

// ---- The orbits (2026-11-27, the 6th design). The moons move in a view of their own (a nested view: cx.new), which alone is redrawn about 25 times a second;
// the floor around it is not. A moon's place is a function of the clock only (angle = phase + 2 pi * now / period), so it is on its orbit in every frame.
// Everything in this view is a PATH: boxes, pictures and text are placed on whole screen dots (measured: a slow move shows as 1-dot jumps), a path is not.
// So the moons, their state rings, their trails and the lines to their name plates are paths, a few for all the moons together (the cost does not grow with the element count);
// the name plates (text) stand still on the floor. The floor's draw writes what there is to show into SCENE; this view reads it.
// yaw / tilt: the radar plane as turned by a drag (mzDragMove); ghosts: moons of agents just gone (their last place, fading out); last: id -> the moon's place drawn last.
// A system's room (top left ox, oy, size vw x vh) -> its planet's centre and radius, its orbits' reach and its name plates' column (the floor and, while the cluster turns, the moons' view).
function roomGeom(ox, oy, vw, vh, big) {
  const lw = Math.max(170, Math.min(big ? 340 : 250, vw * (big ? 0.27 : 0.35) - 14)), lx0 = ox + vw - lw - 8;
  const cx0 = ox + (lx0 - ox) * 0.5, cy0 = oy + vh * 0.5 + (big ? 0 : 18);
  const A1 = (lx0 - ox) * 0.5 - 26, A2 = vh * 0.5 - (big ? 40 : 58), aRef = Math.max(60, Math.min(A1, A2 / TILT)); // the planet sized at the usual tilt: turning never resizes it
  const R = Math.max(20, Math.min(big ? 130 : 54, aRef * (big ? 0.34 : 0.3)));
  return { lw, lx0, cx0, cy0, A1, A2, R, IMG: R * 3.2 };
}
// 2026-11-27 a system in the cluster at full size (it does not shrink with the screen or the number of systems): the name on top, the planet and
// its orbits, the name plates beside them. clusterSize = its box [w, h]; clusterGeom = the parts' places in a box at (ox, oy), scaled by k (1 unless crowded).
const CL = { R: 50, A1: 168, A2: 84, LW: 250, LH: 50, PLATES: 4, NAME: 46, GAP: 22 };
const clusterSize = (np) => { const ph = Math.min(np, CL.PLATES) * CL.LH + (np > CL.PLATES ? 20 : 0), body = Math.max(CL.A2 * 2, CL.R * 3.2, ph);
  return [CL.A1 * 2 + CL.GAP + CL.LW + 12, CL.NAME + body + 10]; };
function clusterGeom(ox, oy, np, k = 1) {
  const ph = Math.min(np, CL.PLATES) * CL.LH, body = Math.max(CL.A2 * 2, CL.R * 3.2, ph + (np > CL.PLATES ? 20 : 0)) * k;
  const cx0 = ox + (6 + CL.A1) * k, cy0 = oy + CL.NAME * k + body / 2, lx0 = cx0 + (CL.A1 + CL.GAP) * k;
  return { k, cx0, cy0, lx0, lw: CL.LW * k, A1: CL.A1 * k, A2: CL.A2 * k, R: CL.R * k, IMG: CL.R * 3.2 * k, ply: cy0 - ((ph + (np > CL.PLATES ? 20 : 0)) * k) / 2, nx: ox + 6 * k, ny: oy };
}
// The cluster's view is fixed (2026-12-01, user): no zoom, no moving, no turning; a planet is dragged to another place, 자동 정렬 lays them out again.
const PLACE_KEY = "hansol.mzPlace"; // 2026-11-27 where the person put each work space in the cluster ({ key: [X, Y, Z] }, kept between starts)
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
const PROBE = [[0, -4.8], [2, -1.5], [5.4, 0], [2, 1.5], [0, 4.8], [-2, 1.5], [-5.4, 0], [-2, -1.5]];
const alpha = (v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0");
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
// Redraws on its own clock (wait(t) ms apart), never while hidden; a draw the App stopped is tried again after 100 ms.
const beat = (view, cx, wait) => { let last = 0; cx.timer.every(16, (c) => { const t = Date.now(); if (!SCENE.on || herdrWindow()?.visible === false || t - last < (view.drawing ? 100 : wait(t))) return; last = t; c.notify(); }); };
// (hansol.mosses:stat: ms = the time drawn; cut = draws the App stopped over its render limit, shown as "interrupted": they never reach their end)
const timed = (view, draw) => { mzTheme(); const t0 = Date.now(); if (view.drawing) SCENE.cut = (SCENE.cut ?? 0) + 1; view.drawing = true; const el = draw(); view.drawing = false; SCENE.ms = (SCENE.ms ?? 0) + Date.now() - t0; return el; };

// The moons: disc, lit face, craters, state ring, the marked one's dashed ring. Paths (between whole dots), drawn as often as the fastest moves about 0.8 px.
class MzMoons extends View {
  init(_p, cx) { beat(this, cx, (t) => SCENE.fxUntil > t ? 15 : SCENE.step ?? 100); }
  render() { return timed(this, () => this.draw()); }
  draw() {
    const W = SCENE.w, H = SCENE.h, el = div().absolute().left(0).top(0).w(W).h(H).overflow_hidden(), ms = Date.now();
    if (!SCENE.on || !SCENE.bodies.length) return el;
    SCENE.nMoons = (SCENE.nMoons ?? 0) + 1; orbitReach();
    const put = (b, colour, e = div()) => el.child(e.absolute().left(0).top(0).w(W).h(H).child(paint(b, colour).absolute().left(0).top(0).w(W).h(H)));
    let dark = PathBuilder.fill(), lit = PathBuilder.fill(), craters = PathBuilder.fill(), far = null, mark = null, n = 0, fast = 0; const rings = new Map();
    for (const b of SCENE.bodies) {
      const { s, x, y, rr } = moonAt(b, ms / 1000, ms); fast = Math.max(fast, (b.ar * 2 * Math.PI) / b.period);
      const back = hidden(b, x, y, s); // behind the planet: the disc and its state ring seen through it (2026-12-03)
      if (back) far = (far ?? PathBuilder.fill()).add_polygon(circle(x, y, rr), true);
      else { n++; dark = dark.add_polygon(circle(x, y, rr), true); lit = lit.add_polygon(MOON_FACE.map(([dx, dy]) => [x + rr * dx, y + rr * dy]), true);
        for (const crater of MOON_CRATERS) craters = craters.add_polygon(crater.map(([dx, dy]) => [x + rr * dx, y + rr * dy]), true); }
      const sk = stateOf(b.a).key, ask = b.a.status === "blocked", work = sk === "working", colour = sc(sk) + (back ? "8c" : b.sel || ask ? "ff" : work ? "4d" : sk === "idle" ? "70" : "e0"), key = `${colour}|${ask}|${work}`;
      const r = rings.get(key) ?? { colour, ask, work, b: PathBuilder.stroke(work ? 1.2 : 1.4) } // (2026-12-03 working: a faint thin ring, so its two white lights stand out); r.b = r.b.add_polygon(circle(x, y, rr + LANE.ring, 24), true); rings.set(key, r);
      if (b.sel || SCENE.hot === b.a.id) mark = (mark ?? PathBuilder.stroke(1.2).dash_array([3, 3])).add_polygon(circle(x, y, rr + LANE.mark, 32), true); // the marked one: a dashed cyan ring
    }
    SCENE.step = Math.max(40, Math.min(120, 800 / Math.max(1, fast)));
    if (n) { put(dark, tn("#203550")); put(lit, tn("#b0c7df")); put(craters, tn("#647e9a")); }
    if (far) put(far, tn("#b0c7df4d"));
    if (mark) put(mark, NEON);
    for (const r of rings.values()) put(r.b, r.colour, r.ask ? div().loop("opacity", { from: 0.35, to: 1, period: 1400 }) : r.work ? div().loop("opacity", { from: 0.6, to: 1, period: 3900 }) : div()); // asking / working: the ring's light breathes (the App's own animation)
    return el;
  }
}

class MzOrbit extends View {
  // every GLIDE_MS; at once when the floor or the pointed moon changed; 60 a second while something arrives, leaves or the plane is turned
  init(_p, cx) { beat(this, cx, (t) => SCENE.fxUntil > t ? 15 : SCENE.bodies !== SCENE.drawn || SCENE.hot !== SCENE.drawnHot ? ORBIT_MS : GLIDE_MS); }
  render() { return timed(this, () => this.draw()); }
  draw() {
    const W = SCENE.w, H = SCENE.h, el = div().absolute().left(0).top(0).w(W).h(H).overflow_hidden();
    const ms = Date.now(); SCENE.ghosts = SCENE.ghosts.filter((g) => ms - g.at < FX_MS);
    if (!SCENE.on || (!SCENE.bodies.length && !SCENE.ghosts.length && !SCENE.orbits?.length)) return el;
    SCENE.n = (SCENE.n ?? 0) + 1; SCENE.drawn = SCENE.bodies; SCENE.drawnHot = SCENE.hot;
    const now = ms / 1000, T = SCENE.tilt, put = (b, colour) => el.child(paint(b, colour).absolute().left(0).top(0).w(W).h(H));
    const OR = SCENE.orbits ?? [];
    const ARS = orbitReach();
    if (SCENE.liveLines) OR.forEach((o, i) => { for (const [path, colour] of orbitLines(o, ARS[i], T)) el.child(globalThis.window.paint_path(path, colour).absolute().left(0).top(0).w(W).h(H)); }); // (the plane is turned: the floor does not follow)
    const live = SCENE.fxUntil > ms, mid = live ? now : now + GLIDE_MS / 2000, end = live ? now : now + GLIDE_MS / 1000; // gliding: the moons are placed for the glide's end, their lines for its middle
    const glide = (e) => live ? e : e.transition("left", GLIDE).transition("top", GLIDE);
    const still = (e, size, key, make, colour) => e.child(globalThis.window.paint_path(shape(key, make), colour).absolute().left(0).top(0).w(size).h(size));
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
      if (fly == null) { const ex = b.lx - 28, runs = [[[b.lx, b.ly], [ex, b.ly]]]; let run = runs[0]; // (flying: no plate yet, no line)
        for (let i = 1; i <= 14; i++) { const px = ex + ((x - ex) * i) / 14, py = b.ly + ((y - b.ly) * i) / 14;
          if (s < 0 && Math.hypot(px - b.cx, py - b.cy) < b.R + 4) run = null; else { if (!run) { run = []; runs.push(run); } run.push([px, py]); } }
        const isHot = SCENE.hot === b.a.id;
        for (const pts of runs) if (pts.length > 1) { if (isHot) hot = (hot ?? PathBuilder.stroke(1.4)).add_polygon(pts, false); else lead = lead.add_polygon(pts, false); }
      }
      at.set(b.a.id, [x, y]);
      const back = hidden(b, x, y, s), state = stateOf(b.a), sk = state.key; // behind the planet: no arcs, no marks, but still pressed
      if (!back) SCENE.last.set(b.a.id, { x, y, rr, colour: state.color });
      const a = b.a, D = 96, C = D / 2, e = moonAt(b, end, ms), work = sk === "working";
      const moon = glide(div().id(`mz-m-${a.id}`).absolute().left(e.x - C).top(e.y - C).w(D).h(D));
      if (!back) { const arc = (name, colour, turn, lane = LANE.act) => { const d = ((rr + lane) * 64) / 24; moon.child(svg(`${A}/${name}.svg`).absolute().left(C - d / 2).top(C - d / 2).w(d).h(d).text_color(colour).spin(turn)); }; // (the arcs' radius is 24 of the 64 box)
        if (work) arc("arc-work", tn("#e6fdff"), 2417, LANE.ring); // (2026-12-03 on the moon's ring line, not outside it; near white: lights running on the cyan ring)
        if (sk === "shell" || (fx && b === B[1] && !work)) arc("arc-shell", SHELL_C, 6981); }
      if (!back) { const nSub = fx && b === B[0] ? 3 : Number(a.helpers) || 0, nSh = fx && b === B[0] ? 2 : Number(a.shells) || 0, m = Math.min(MARKS_MAX, nSub + nSh);
        for (let i = 0; i < m; i++) { // One cyan probe per sub-agent and one violet console per shell.
          const q2 = end * 0.9 + (i / m) * Math.PI * 2, probe = i < nSub, box = (w, h) => [[8 - w, 8 - h], [8 + w, 8 - h], [8 + w, 8 + h], [8 - w, 8 + h]];
          const k = glide(div().id(`mz-k-${a.id}-${i}`).absolute().left(C + (rr + LANE.sub) * Math.cos(q2) - 8).top(C + (rr + LANE.sub) * Math.sin(q2) - 8).w(16).h(16));
          if (probe) {
            still(k, 16, "probe-rim", () => PathBuilder.fill().add_polygon(PROBE.map(([dx, dy]) => [8 + dx * 1.23, 8 + dy * 1.23]), true), tn("#06121f"));
            still(k, 16, "probe", () => PathBuilder.fill().add_polygon(PROBE.map(([dx, dy]) => [8 + dx, 8 + dy]), true), tn("#7ff0ff"));
          } else {
            still(k, 16, "console-rim", () => PathBuilder.fill().add_polygon(box(6.6, 5.1), true), tn("#06121f"));
            still(k, 16, "console", () => PathBuilder.fill().add_polygon(box(5.5, 4), true), SHELL_C);
            still(k, 16, "console-prompt", () => PathBuilder.stroke(1.2).add_polygon([[5, 6.4], [7, 8], [5, 9.6]], false).add_polygon([[8.8, 9.6], [11.2, 9.6]], false), tn("#23163f"));
          }
          moon.child(k);
        } }
      { const d = Math.max(30, rr * 2 + 18); // the moon itself is pressed like its name plate (a box on whole dots is fine for a target)
        moon.child(div().id(`mz-b-${a.id}`).absolute().left(C - d / 2).top(C - d / 2).w(d).h(d).rounded(d / 2).cursor_pointer().hover((h2) => h2.bg(NEON + "24"))
          .tooltip(`${taskOf(a) || nameOf(a)} — 눌러서 열기`).on_hover((hv) => { if (hv) SCENE.hot = a.id; else if (SCENE.hot === a.id) SCENE.hot = null; })
          .on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); SCENE.open?.(a, c); })); }
      moons.push(moon);
    }
    trail.forEach((b, k) => { if (used[k]) put(b, tn(PALE) + ["8c", "4a", "20"][k]); });
    put(lead, tn(PALE) + "30");
    put(tail, NEON + "99");
    if (B.length) { const ends = B.map((b) => [b.lx, b.ly]); el.child(globalThis.window.paint_path(shape(`plate-ends|${ends.join(";")}`, () => ends.reduce((d, [x, y]) => d.add_polygon(circle(x, y, 1.6, 8), true), PathBuilder.fill())), NEON + "90").absolute().left(0).top(0).w(W).h(H)); } // (the plates stand still: their dots are kept)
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
    { let link = null; // work handed from one agent to another: a dashed line from the leader's moon, a dot running along it
      for (const [from, to] of [...(SCENE.links ?? []), ...(fx && B.length > 2 ? [[B[B.length - 1].a.id, B[B.length - 2].a.id]] : [])]) { const p0 = at.get(from), p1 = at.get(to); if (!p0 || !p1) continue;
        link = (link ?? PathBuilder.stroke(1.2).dash_array([4, 4])).add_polygon([p0, p1], false);
        const run = end * 0.4, f = run % 1; // (a new run is a new element: it starts at the leader's moon, it does not glide back)
        el.child(still(glide(div().id(`mz-p-${from}-${to}-${Math.floor(run)}`).absolute().left(p0[0] + (p1[0] - p0[0]) * f - 4).top(p0[1] + (p1[1] - p0[1]) * f - 4).w(8).h(8)), 8, "pulse", () => PathBuilder.fill().add_polygon(circle(4, 4, 2.4, 10), true), tn("#ffffff"))); }
      if (link) put(link, NEON + "aa"); }
    { const c = SCENE.carry; if (c?.d?.on && c.d.px != null) el.child(image(c.src).absolute().left(c.d.px - c.x0 - c.size / 2).top(c.d.py - c.y0 - c.size / 2).w(c.size).h(c.size).opacity(0.85)); }
    return el;
  }
}

// The status panel (AGENT STATUS) as its own view: drawn again only when what it shows changed (hansol.mzBoard is written with every change). In the floor it was the
// largest part of each draw, and the floor's draws were stopped there ("mz-inbox" in render-slow.jsonl, 2026-12-03).
class MzStatus extends View {
  init(_p, cx) { cx.timer.every(250, (c) => { if (herdrWindow()?.visible !== false && (this.drawing || (this.flashUntil ?? 0) > Date.now() || shared("hansol.mzBoard")?.at !== this.at)) c.notify(); }); }
  render() { return timed(this, () => { const at = shared("hansol.mzBoard")?.at, el = MossesPart.prototype.mzStatusPanel.call(this); this.at = at; return el; }); }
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

export class MossesPart {
  mzInit() {
    if (!this.mz) this.mz = { t0: Date.now(), bootAt: Date.now(), prev: null, busyUntil: Date.now() + BOOT_MS + 2000, slowAt: 0, log: [], lastSel: null, selAt: 0, booted: false, placed: new Set() };
  }
  // The clock, started from init (main.js; a timer made in a draw never redraws). While something moves it redraws every 40 ms; otherwise every second (the orbits).
  mzStartTimer(cx) {
    try { this.mzOrbit = cx.new(MzOrbit); } catch (e) { this.mzOrbit = null; }
    try { this.mzMoons = cx.new(MzMoons); } catch (e) { this.mzMoons = null; }
    try { this.mzStatus = cx.new(MzStatus); } catch (e) { this.mzStatus = null; }
    try { this.mzWarp = cx.new(MzWarp); } catch (e) { this.mzWarp = null; }
    cx.timer.every(TICK_MS, (c) => {
      const m = this.mz;
      if (!m || !this.isMosses() || shared("hansol.view") === "board") { SCENE.on = false; return; } // (the board shows no floor: nothing to move, the orbits' view stops too)
      const now = Date.now();
      if (globalThis.__hudPhase && now - globalThis.__hudPhase.t > 150) { c.notify(); return; } // the App stopped the floor's last draw (office.js ph): once more, do not wait for the next change
      if (now < m.busyUntil) { c.notify(); return; }
      if (now - m.slowAt >= SLOW_MS) { m.slowAt = now; c.notify(); }
    });
  }
  mzBusy(ms) { this.mz.busyUntil = Math.max(this.mz.busyUntil, Date.now() + ms); }
  mzFlying(a, now = Date.now()) { const t = this.mz.born?.get(a.id); return t != null && now - t < FLY_MS; }
  mzLanded(units) { return units.filter((a) => !this.mzFlying(a)).length; }
  mzLog(text, colour) { const m = this.mz; m.log.push({ at: Date.now(), text: String(text), colour }); if (m.log.length > 40) m.log.shift(); }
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
      ["folder", "작업 폴더 열기", "탐색기로 작업 공간 폴더 열기", (cx) => this.folderOpenFor(s.units, s.title, cx)]];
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
  mzEnter(key) { setShared("hansol.mzView", { key: key ?? null, at: Date.now() }); }
  // The warp from (x, y) on the floor (a pressed planet; leaving: the middle), the view changing under its flash. One at a time.
  mzWarpStart(key, x, y, size = 160) {
    if (Date.now() - WARP.at < WARP_MS * WARP.slow) return false;
    const variant = planetFor(key ?? this.mz.viewKey);
    Object.assign(WARP, { at: Date.now(), x, y, inward: key == null, size, variant, slow: WARP.nextSlow || 1, nextSlow: 0 });
    return true;
  }
  mzWarpTo(key, x, y, cx, size) { if (this.mzWarpStart(key, x, y, size)) cx.timer.after(WARP_SWITCH * WARP.slow, () => this.mzEnter(key)); }

  // Each shown system's star: where the person put it (PLACE_KEY), else its home in the spread (clusterHome).
  mzPlaces(shown) {
    const m = this.mz;
    if (!m.place) { try { m.place = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}") ?? {}; } catch { m.place = {}; } }
    return shown.map((s, i) => { const p = m.place[s.key]; return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? p : clusterHome(i, shown.length, s.key); });
  }
  // 자동 정렬: every work space back to its place in the automatic spread (clusterHome).
  mzAutoArrange(cx) {
    const m = this.mz; m.place = {}; try { localStorage.setItem(PLACE_KEY, "{}"); } catch {}
    this.mzLog("작업 공간 자동 정렬"); cx.notify();
  }
  // ---- dragging on the floor: the empty floor turns the radar plane (left / right: round, up / down: tilt); a planet in the cluster is moved to another place.
  mzDragMove(e, cx) {
    const m = this.mz, p = e?.local_position, d = m?.pdrag ?? m?.rdrag; if (!d || !p) return;
    if (e.pressed_button !== "left") { this.mzDragEnd(cx); return; } // the button went up outside the floor
    const dx = p.x - d.x, dy = p.y - d.y;
    if (!d.on && Math.hypot(dx, dy) < 5) return;
    const first = !d.on; d.on = true; SCENE.fxUntil = Date.now() + 300; // (the moons' view runs at 60 a second; the floor is redrawn only when what it shows changes)
    if (d === m.pdrag) { d.px = p.x; d.py = p.y; if (first) cx.notify(); return; } // the faded planet left behind (the one under the pointer is the moons' view's)
    SCENE.tilt = Math.max(TILT_MIN, Math.min(TILT_MAX, d.tilt + dy * 0.003));
    SCENE.yaw = d.yaw + dx * 0.008;
    if (first) cx.notify(); // the "시점 초기화" button
  }
  mzDragEnd(cx) {
    const m = this.mz, pd = m?.pdrag, rd = m?.rdrag; if (!pd && !rd) return;
    m.pdrag = m.rdrag = null;
    if (pd?.on && m.cl && pd.px != null) { const c = m.cl, i = c.keys.indexOf(pd.key), off = c.off.get(pd.key) ?? [0, 0]; // where it was let go: the planet's new place (its depth kept), saved
      if (i >= 0) { m.place = { ...(m.place ?? {}), [pd.key]: clusterDrop(c.Ps, i, pd.px - c.x - off[0], pd.py - c.y - off[1], 0, TILT, c.w, c.h, c.sizes) };
        try { localStorage.setItem(PLACE_KEY, JSON.stringify(m.place)); } catch {}
        this.mzLog(`작업 공간 위치 변경 · ${pd.title}`); } }
    if (pd?.on || rd?.on) this.dragAt = Date.now(); // (office.js justDragged: the click that ends a drag opens nothing)
    cx.notify();
  }

  // ---- the top band in the MOSSES layout (main.js band()): the mark, where you are (CLUSTER / SYSTEM), the state counts, the link, the switches
  mzBand(list, x) {
    const cur = starGroups(list).find((s) => s.key === shared("hansol.mzView")?.key), picked = shared("hansol.pick")?.state;
    const crumb = (id, label, on, press) => cutRow(h_flex().id(id).flex_none().items_center(), 24, 8, on ? NEON + "1c" : "#00000000", on ? NEON : "#00000000",
      h_flex().px(4).items_center().child(div().max_w(200).truncate().text_size(11).font_weight(600).text_color(on ? NEON : P.muted).when(!!press, (e2) => e2.hover((s) => s.text_color(tn("#ffffff")))).child(label)))
      .when(!!press, (el) => el.cursor_pointer().on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); press(); }));
    const chip = (st) => {
      const people = x.members(st.key), n = people.length, sel = picked === st.key && n > 0, hot = st.key === "blocked" && n > 0;
      const color = st.key === "working" ? WORK : st.color;
      const dot = div().flex_none().w(7).h(7).rounded(4).bg(color), num = div().flex_none().text_size(13).font_family(MONO).font_weight(700).text_color(color).child(pad2(n));
      return cutRow(h_flex().id(`pill-${st.key}`).flex_none().items_center(), 28, 9, sel ? color + "22" : tn("#0a132399"), sel ? color : hot ? color + "88" : tn("#8fb4d82e"),
        h_flex().px(3).gap(7).items_center().tooltip(st.label).when(n > 0, (el) => el.hover((s) => s.bg(color + "22")))
          .child(hot ? dot.loop("opacity", { from: 0.35, to: 1, period: 700 }) : dot)
          .when(!x.narrow, (el) => el.child(div().flex_none().text_size(11).font_weight(600).text_color(n ? P.ink : P.muted).child(BAND_EN[st.key] ?? st.label)))
          .child(num).when(!!x.caret(n), (el) => el.child(div().text_size(10).text_color(P.muted).child(x.caret(n)))))
        .when(n === 0, (el) => el.opacity(0.45)).when(n > 0, (el) => el.cursor_pointer())
        .on_mouse_down("left", (e) => { this.chipBox = e?.bounds ?? null; })
        .on_size_change((size) => { const w = Math.round(size?.width ?? 0), prev = shared("hansol.chipw") ?? {}; if (w > 0 && prev[st.key] !== w) setShared("hansol.chipw", { ...prev, [st.key]: w }); })
        .on_click((e) => this.pressChip(st, people, e));
    };
    const iconTool = (id, name, tip, colour) => cutRow(h_flex().id(id).flex_none().items_center().cursor_pointer().tooltip(tip), 28, 9, tn("#0a132399"), tn("#8fb4d84d"),
      h_flex().w(22).h(20).justify_center().items_center().hover((s) => s.bg(NEON + "22")).child(icon(name, 15, colour)));
    const root = h_flex().id("hud-band").size_full().px(16).gap(12).items_center().bg(tn("#0a1323")).rounded(R_OUT).border(1).border_color(tn("#8fb4d82e")).text_color(P.ink)
      .on_size_change((size, cx) => { const was = this.bandW ?? 1920, now = size?.width ?? was; this.bandW = now; if ((was < 1500) !== (now < 1500) || (was < 1250) !== (now < 1250)) cx.notify(); })
      .child(div().flex_none().w(22).h(22).child(svg(`${A}/ring-seg.svg`).absolute().w(22).h(22).text_color(NEON).spin(9000)).child(div().absolute().left(9).top(9).w(4).h(4).rounded(2).bg(tn("#ffffff"))))
      .child(div().flex_none().whitespace_nowrap().text_size(15).font_weight(700).text_color(tn("#f2f7fd")).child("MOSSES"))
      .when(!x.tight, (el) => el.child(cap("Spatial Workspace")))
      .child(h_flex().flex_none().ml(8).gap(2).items_center()
        .child(crumb("mz-crumb-cluster", "CLUSTER", !cur, cur ? () => {
          if (shared("hansol.view") === "board") this.mzEnter(null);
          else setShared("hansol.mosses", { cmd: "enter:0", at: Date.now() });
        } : null))
        .child(div().text_size(11).text_color(P.line).child("/"))
        .child(crumb("mz-crumb-system", cur ? `SYSTEM · ${cur.title}` : "SYSTEM", !!cur, null)))
      .child(div().w(1).h(20).bg(tn("#8fb4d82e")).flex_none())
      .child(h_flex().flex_1().min_w(0).gap(6).items_center().children(x.states.map((st) => chip(st))))
      .child(h_flex().flex_none().gap(6).items_center().child(div().w(6).h(6).rounded(3).bg(STATE.done.color).loop("opacity", { from: 0.4, to: 1, period: 1600 })).child(cap(`Linked · ${pad2(list.length)}`, P.ink)))
      .when(!!x.sw, (el) => { const view = shared("hansol.view") === "board" ? "board" : "office";
        const seg = (key, label) => cutRow(h_flex().id(`view-${key}`).flex_none().items_center().cursor_pointer()
          .on_click(() => { setShared("hansol.view.at", Date.now()); setShared("hansol.view", key); }), 20, 6, view === key ? NEON + "26" : "#00000000", "#00000000",
          div().px(5).flex().items_center().text_size(11.5).font_weight(600).text_color(view === key ? NEON : P.muted).hover((s) => s.text_color(tn("#ffffff"))).child(label));
        return el.child(cutRow(h_flex().flex_none().items_center(), 28, 9, tn("#0a132399"), tn("#8fb4d84d"), h_flex().gap(2).items_center().child(seg("office", "RADAR")).child(seg("board", "BOARD")))); })
      .child(cutRow(h_flex().id("hansol-color").flex_none().items_center().cursor_pointer().tooltip(mzTheme().label), 28, 9, tn("#0a132399"), tn("#8fb4d84d"),
        h_flex().px(3).gap(5).items_center().hover((s) => s.bg(NEON + "22"))
          .child(div().flex_none().w(9).h(9).rounded(5).bg(NEON)).child(cap("Color", P.ink)))
        .on_mouse_down("left", (e, cx) => { this.colorBox = e?.bounds ?? null; cx.stop_propagation(); })
        .on_click((_e, cx) => { cx.stop_propagation(); this.openColorMenu(this.colorBox); this.colorBox = null; }))
      .child(iconTool("hansol-settings", "settings", "설정: 레이아웃 선택 · Herdr 앱 설정", NEON)
        .on_mouse_down("left", (e, cx) => { this.setBox = e?.bounds ?? null; cx.stop_propagation(); })
        .on_click(() => this.openSettingsMenu()));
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
    const hide = this.mzSettle(systems);
    if (hide.size) systems = systems.map((s) => ({ ...s, rings: s.rings.map((r) => r.filter((a) => !hide.has(a.id))).filter((r) => r.length) })).map((s) => ({ ...s, units: s.rings.flat() })).filter((s) => s.units.length);
    return { byId, systems, units: systems.flatMap((s) => s.units) };
  }
  // 2026-12-03 a new agent is shown once its place (planet / tab) has held SETTLE_MS (at most SETTLE_MAX_MS): a launch lands in one space first and is then moved
  // (office.auto_rooms), and the planet and the list disagreed for a moment. Everybody there at the first look is shown at once. -> the ids not shown yet.
  mzSettle(systems) {
    const m = this.mz, now = Date.now(), wait = (m.wait ??= new Map()), shown = (m.shown ??= new Set()), first = !m.settleInit, hide = new Set(), here = new Set(); m.settleInit = true;
    for (const s of systems) s.rings.forEach((r, k) => { for (const a of r) { here.add(a.id); if (first || shown.has(a.id)) { shown.add(a.id); continue; }
      const place = `${s.key}|${k}`, w = wait.get(a.id); if (!w || w.place !== place) wait.set(a.id, { place, at: now, since: w?.since ?? now });
      const v = wait.get(a.id); if (now - v.at >= SETTLE_MS || now - v.since >= SETTLE_MAX_MS) { shown.add(a.id); wait.delete(a.id); } else hide.add(a.id); } });
    for (const id of shown) if (!here.has(id)) shown.delete(id);
    for (const id of [...wait.keys()]) if (!here.has(id)) wait.delete(id);
    return hide;
  }
  // What both views keep up to date on every draw: each terminal's tab, the work history and the status rows (shared), the news (log, toasts).
  mzTrack(list, units, byId, now, cx) {
    const m = this.mz, amber = STATE.blocked.color;
    { const ids = Object.fromEntries(units.filter((a) => a.address).map((a) => [a.address, `T${a.tab || "-"}`])), key = JSON.stringify(ids); // each terminal's tab for the terminal windows' heads (never set in a draw)
      if (key !== m.idsKey) { m.idsKey = key; cx.timer.after(0, () => setShared("hansol.mzUnits", ids)); } }
    { const hist = (m.hist ??= JSON.parse(JSON.stringify(shared("hansol.mzHist") ?? {}))); let dirty = false; // what each agent worked on, as its work title changed (the last 8)
      for (const a of units) { const text = a.status === "blocked" ? "" : activityText(a), h = (hist[a.id] ??= []), last = h[h.length - 1];
        if (text && !sameWork(last?.text, text)) { pushWork(h, text, now); dirty = true; } // (a work coming back moves to the end: the 8 kept are all different)
        else if (a.status === "done" && last && !last.done) { last.done = now; dirty = true; } }
      for (const id of Object.keys(hist)) if (!byId.has(id) && now - (hist[id][hist[id].length - 1]?.at ?? 0) > 86400000) { delete hist[id]; dirty = true; }
      const sa = (m.stAt ??= new Map()); for (const a of units) { const k = stateOf(a).key, o = sa.get(a.id); if (!o) sa.set(a.id, { k, at: 0 }); else if (o.k !== k) { sa.set(a.id, { k, at: now }); this.mzBusy(1800); } } // (first seen: no glow)
      const rows = units.map((a) => ({ chg: sa.get(a.id)?.at ?? 0, id: a.id, address: a.source === "app" ? a.address ?? null : null, name: nameOf(a), space: String(a.island_title ?? a.space ?? ""), tab: a.tab ?? null, st: stateOf(a).key, task: taskOf(a), el: this.elapsedText?.(a) ?? "",
        helpers: Number(a.helpers) || 0, shells: Number(a.shells) || 0, parent: a.parent_id ?? null, kids: units.filter((x) => x.parent_id === a.id).length })), key = JSON.stringify(rows);
      if (dirty || key !== m.boardKey) { m.boardKey = key; const copy = JSON.parse(JSON.stringify(hist)); cx.timer.after(0, () => { setShared("hansol.mzBoard", { at: Date.now(), rows }); if (dirty) setShared("hansol.mzHist", copy); }); } }
    { const first = m.prev == null, { next, news } = newsSince(m.prev, list); m.prev = next;
      if (!first) for (const n of news) { const a = byId.get(n.id); if (a) this.mzLog(`${n.kind === "ask" ? "승인 요청 수신" : "작업 보고 수신"} · ${nameOf(a)}`, n.kind === "ask" ? amber : STATE.done.color);
        if (a && n.kind === "ask") { try { notify({ title: "승인 요청", body: `${String(blockedText(a) ?? "").slice(0, 80)} · ${String(a.island_title ?? a.space ?? "")}` }); } catch {} } } }
  }

  /** The whole MOSSES floor into `shell` (the office's root); returns this.floorTail(...). left: { width, height } of the floor. */
  mossesFloor(shell, list, sel, left, termOn, cx) {
    this.mzInit();
    const m = this.mz, now = Date.now();
    list = list ?? []; m.nFloor = (m.nFloor ?? 0) + 1;
    { const rq = shared("hansol.mosses"); if (rq?.at && rq.at !== m.cmdAt) { m.cmdAt = rq.at; if (now - rq.at < 15000) { // a review command (herdr-app do hansol.mosses:<what>, room.js)
      const [what, arg] = String(rq.cmd).split(":");
      if (what === "peek") m.peek = arg !== "off"; else if (what === "boot") { m.bootAt = now; this.mzBusy(BOOT_MS + 2000); } else if (what === "stat") cx.timer.after(0, () => setShared("hansol.mzStat", { n: SCENE.n ?? 0, moons: SCENE.nMoons ?? 0, orbitMs: SCENE.ms ?? 0, orbitCut: SCENE.cut ?? 0, floor: m.nFloor, draw: this.drawMs ?? null, at: Date.now() })); else if (what === "fx") SCENE.fx = now + 30000; else if (what === "arrive") m.arriveReq = Number(arg) || 1; else if (what === "menu") m.menuReq = arg ?? "0"; else if (what === "openid") m.openId = String(rq.cmd).slice(7); else if (what === "lock") m.lockN = Number(arg) || 0; else if (what === "open") m.openN = Number(arg) || 0; else if (what === "enter") { m.enterN = arg == null ? -1 : Number(arg) || 0; WARP.nextSlow = Math.max(1, Number(String(rq.cmd).split(":")[2]) || 1); } // enter:<n>[:<slow>] (slow: the warp n times slower, for the review pictures) else if (what === "view") { const [, yw, tl] = String(rq.cmd).split(":"); SCENE.yaw = Number(yw) || 0; SCENE.tilt = Math.max(TILT_MIN, Math.min(TILT_MAX, Number(tl) || TILT)); } else if (what === "order") { const [, f, t] = String(rq.cmd).split(":"); m.orderReq = [Number(f) - 1, Number(t) - 1]; } // view:<yaw>:<tilt> = as a drag on the empty floor; order:<from>:<to> = as a planet dragged to another place (1-based) // enter:<n> = into the n-th system, enter:0 = back to the cluster // lock:<n> = lock the n-th satellite without opening its channel
    } } }
    const x0 = Math.max(this.termPanel && !this.demo?.() ? PANEL_STRIP_W : 0, m.peek ? Math.round(left.width * 0.49) : 0); // peek: the review pictures (the console in the right half). The open list lies over the floor: the floor keeps its place (2026-12-03)
    const W = Math.max(0, left.width - this.fitMargin() - x0), H = left.height;
    // the view of space: the picture covers the floor, a layer of stars drifts across it (the carrier is under way)
    { const k = Math.max(left.width / 1920, left.height / 1200), st = mzTheme().stars;
      shell.child(div().absolute().left(0).top(0).w(left.width).h(left.height).bg(tn("#01030c")).overflow_hidden()
        .child(backdrop(left.width, left.height, k)) // (2026-12-10 the colour theme's picture; the stars show as much as the theme wants)
        .child(image(`${A}/stars.png`).absolute().top(0).w(1600).h(900).opacity(0.8 * st).loop("left", { from: 0, to: -260, period: 120000 }))
        .child(image(`${A}/stars.png`).absolute().top(120).w(2240).h(1260).opacity(0.5 * st).loop("left", { from: -80, to: -620, period: 120000 }))
        .child(image(`${A}/stars.png`).absolute().left(-420).top(-260).w(1920).h(1080).loop("opacity", { from: 0.05 * st, to: 0.4 * st, period: 14000 })) // the stars twinkle: two still layers that fade in and out at their own pace
        .child(image(`${A}/stars.png`).absolute().left(260).top(-90).w(2600).h(1460).loop("opacity", { from: 0.35 * st, to: 0.04 * st, period: 20000 }))); }
    if (W < 360 || H < 240) return this.floorTail(shell, list, sel, left, termOn, cx);

    this.ph("mz-data");
    // ---- the data: systems (work spaces), satellites (agents, numbered in the systems' order), incoming (waiting approvals)
    const { byId, systems, units } = this.mzSystems(list);
    if (m.menuReq != null) { const sy = systems[Number(m.menuReq) || 0]; this.mzMenuOpen = m.menuReq === "off" || !sy ? null : { key: sy.key, at: now }; m.menuReq = null; this.mzBusy(1300); } // (review: hansol.mosses:menu:<n>|off)
    if (m.orderReq) { const [f, t] = m.orderReq, keys = systems.map((s) => s.key); m.orderReq = null; cx.timer.after(0, () => setShared("hansol.mzOrder", moveOrder(keys, f, t))); }
    { const seen = (m.seen ??= new Set()), born = (m.born ??= new Map()), gone = (m.gone ??= new Map()), first = !m.seenInit; m.seenInit = true; // arrivals and departures (none on the first look)
      for (const a of units) if (!seen.has(a.id)) { seen.add(a.id); if (!first) { born.set(a.id, now); gone.delete(a.id); this.mzBusy(FLY_MS + FX_MS); } }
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
    if (!m.booted && now - m.bootAt >= BOOT_MS) { m.booted = true; this.mzLog(`통신망 연결 · 행성계 ${systems.length} · 위성 ${units.length} · 수신 대기 ${alerts.length}`); }
    if (sel !== m.lastSel) { m.lastSel = sel; m.selAt = now; this.mzBusy(LOCK_MS + 700); }

    // ---- the frame: the scene (title, systems, the moons' own view) and the status panel
    const PAD = 22, X = x0 + PAD, AW = W - PAD * 2, TOP = 16, HEAD = 62, wide = AW >= 760;
    const RW = wide ? 380 : AW, PW = wide ? AW - RW - 18 : 0, SY = TOP + HEAD, SH = H - SY - 12;
    const root = div().id("mz-root").absolute().left(0).top(0).w(left.width).h(left.height)
      .on_mouse_down("right", (_e, c2) => this.mzMenuClose(c2))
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
    this.mzTitle(root, X, TOP, systems, units, cur);
    SCENE.on = false; this.mzTop = null;
    if (PW > 0) { this.mzScene(root, X, SY, PW, SH, systems, this.mzLit(list, sel), cur);
      for (const v of [this.mzOrbit, this.mzMoons]) if (v) root.child(div().absolute().left(X).top(SY).w(0).h(0).child(v)); }
    this.ph("mz-status");
    { const sx = X + (wide ? PW + 18 : 0), sy = wide ? TOP : SY, sh = H - sy - 12, bt = now - m.bootAt, first = firstDraw("mz-status", m.bootAt); // on start-up (boot) it appears (mz-ui.js appear): its outline, then its content
    root.child(v_flex().id("mz-status-col").absolute().left(sx).top(sy).w(RW).h(sh).opacity(first ? 0 : 1).transition("opacity", { delay: 600, duration: 400, easing: "ease-out" }) // the right column: the status panel, the full height (2026-12-03 the inbox was removed: approvals are answered in the terminal window)
      .child(this.mzStatus ? v_flex().flex_1().min_h(0).w_full().child(this.mzStatus) : this.mzStatusPanel()));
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

  // ---- the scene: each system's planet, orbit lines, name and name plates (all still), and what the moons' view needs (SCENE)
  mzScene(root, x, y, w, h, systems, sel, cur) {
    const big = !!cur, shown = big ? [cur] : systems, amber = STATE.blocked.color;
    const el = div().absolute().left(x).top(y).w(w).h(h).overflow_hidden(), lh = big ? 66 : 50, m = this.mz, now = Date.now(), pd = m.pdrag?.on && !big ? m.pdrag : null, orbits = [], bodies = [];
    // 2026-11-27 the cluster in 3D: each system a star at its own place (no rows); a drag on the empty floor turns the whole cluster (mosses-model.js clusterRooms)
    if (!big && (SCENE.yaw !== 0 || SCENE.tilt !== TILT)) { SCENE.yaw = 0; SCENE.tilt = TILT; } // the cluster is always seen from the same side (a system's turned orbits do not come along)
    const nps = shown.map((s) => s.rings.reduce((t, r) => t + r.length, 0)), sizes = nps.map(clusterSize), liveLines = big && !!m.rdrag?.on;
    const Ps = big ? [] : this.mzPlaces(shown), rooms = big ? [{ x: 0, y: 0, w, h, d: 0, f: 1 }] : clusterRooms(Ps, 0, TILT, w, h, sizes);
    m.cl = big ? null : { x, y, w, h, keys: shown.map((s) => s.key), Ps, sizes, off: new Map() };
    const look = planetsFor(systems.map((s) => s.key)); // every work space its own planet (taken over the whole cluster, so it keeps it inside)
    m.plates = new Map(); // id -> its name plate as drawn (kept for the fade-out when the agent goes)
    SCENE.carry = null;
    let menuAt = null;
    shown.map((_, i) => i).sort((p, q) => rooms[p].d - rooms[q].d).forEach((i) => { const s = shown[i]; // far systems first: the near ones are drawn over them
      const room = rooms[i], nr = s.rings.length, ox = room.x, oy = room.y, vw = room.w, vh = room.h;
      const g = big ? roomGeom(ox, oy, vw, vh, true) : clusterGeom(ox, oy, nps[i], room.f), { lw, lx0, cx0, cy0, A1, A2, R, IMG } = g, si = orbits.length, dim = big ? 1 : 0.78 + 0.11 * (room.d + 1);
      if (!big) { (m.platesAt ??= new Map()).set(s.key, [x + cx0, y + cy0, IMG]); m.cl.off.set(s.key, [cx0 - (ox + vw / 2), cy0 - (oy + vh / 2)]); }
      const zk = big ? 1 : g.k, plh = lh * zk; // (zoomed: the plates scale with the system)
      const ask = s.units.filter((a) => a.status === "blocked").length, done = s.units.filter((a) => a.status === "done").length;
      if (this.mzMenuOpen?.key === s.key && !this.mzMenuOpen.board) menuAt = [s, cx0, cy0, R];
      const orbit = { cx: cx0, cy: cy0, R, A1, A2, nr, colour: ask ? amber : tn(PALE), i, np: nps[i], src: `${A}/planet-${look.get(s.key)}.png` }; orbits.push(orbit);
      el.child(image(`${A}/glow-blue.png`).absolute().left(cx0 - R * 2.6).top(cy0 - R * 2.6).w(R * 5.2).h(R * 5.2).opacity(0.3).loop("opacity", { from: 0.2, to: 0.36, period: 7000 }));
      const moving = pd?.key === s.key;
      el.child(image(`${A}/planet-${look.get(s.key)}.png`).absolute().left(cx0 - IMG / 2).top(cy0 - IMG / 2).w(IMG).h(IMG).opacity(moving ? 0.3 : dim));
      if (!liveLines) for (const [path, colour] of orbitLines(orbit, ringsAr(A1, A2, R, nr, SCENE.tilt), SCENE.tilt)) el.child(globalThis.window.paint_path(path, colour).absolute().left(0).top(0).w(w).h(h)); // (turning the plane: the moons' view draws them)
      if (big) el.child(div().id("mz-big-hit").absolute().left(cx0 - R).top(cy0 - R).w(R * 2).h(R * 2).rounded(R).on_mouse_down("right", (_e, c2) => { c2.stop_propagation(); this.mzMenuOpenAt(s, c2); })); // the entered planet: only the right-press menu (a left drag still turns the view)
      if (!big) { // a press on the planet (or the system's name) warps into it; a drag on the planet moves the system to another place
        const go = (c2) => { if (this.justDragged?.()) return; this.mzWarpTo(s.key, x + cx0, y + cy0, c2, IMG); };
        el.child(div().id(`mz-enter-${i}`).absolute().left(cx0 - R).top(cy0 - R).w(R * 2).h(R * 2).rounded(R).cursor_pointer().border(1).border_color("#00000000").hover((s2) => s2.border_color(NEON))
          .when(!this.mzMenuOpen, (e2) => e2.tooltip(`${s.title} — 눌러서 진입 · 끌어서 위치 변경 · 오른쪽 클릭: 메뉴`)).on_mouse_down("right", (_e, c2) => { c2.stop_propagation(); this.mzMenuOpenAt(s, c2); })
          .on_mouse_down("left", (e, c2) => { c2.stop_propagation(); const p = e?.local_position; if (!p) return; // in the root's coordinates (the moves are read on the root)
            m.pdrag = { key: s.key, i, title: s.title, x: x + cx0 - R + p.x, y: y + cy0 - R + p.y, on: false }; })
          .on_click((_e, c2) => { c2.stop_propagation(); go(c2); }));
        el.child(v_flex().id(`mz-sys-${i}`).absolute().left(g.nx).top(g.ny).gap(3).cursor_pointer().on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); go(c2); })
          .child(div().max_w(vw - 30).truncate().text_size(17 * zk).font_weight(600).text_color(tn("#f2f7fd")).child(String(s.title)))
          .child(h_flex().gap(8).items_center().child(cap(`${this.mzLanded(s.units)} Agents`)).when(ask > 0, (e2) => e2.child(cap(`승인 대기 ${ask}`, amber))).when(done > 0, (e2) => e2.child(cap(`작업 보고 ${done}`, STATE.done.color)))));
        if (moving) SCENE.carry = { src: `${A}/planet-${look.get(s.key)}.png`, size: IMG, x0: x, y0: y, d: pd }; // the planet under the pointer: drawn by MzOrbit as the pointer moves (the floor is not redrawn)
      }
      // the name plates: a still column beside the system (text that moves is placed on whole dots and shakes); a thin line ties each to its moon
      const flat = s.rings.flatMap((ring, k) => ring.map((a, j) => ({ a, k, j, of: ring.length }))), fit = Math.max(1, Math.floor((vh - 30) / plh)), list = big ? flat.slice(0, flat.length > fit ? fit - 1 : fit) : flat.slice(0, CL.PLATES);
      const y0 = big ? Math.max(oy + 10, cy0 - (Math.min(flat.length, fit) * plh) / 2) : g.ply;
      list.forEach(({ a, k, j, of }, li) => {
        const st = stateOf(a), isAsk = a.status === "blocked", task = taskOf(a), on = a.id === sel, ly = y0 + li * plh, born = m.born?.get(a.id), work = st.key === "working", idle = st.key === "idle", colr = sc(st.key);
        m.plates.set(a.id, { lx: lx0, ly, lw, lh: plh, text: task || nameOf(a), colour: colr, view: m.viewKey ?? null });
        const caught = born ? now - born - FLY_MS : null; // (since its satellite was caught by the orbit: the plate comes then)
        if (caught != null && caught >= 0 && caught < FX_MS) el.child(div().id(`mz-lf-${a.id}`).absolute().left(lx0).top(ly).w(lw).h(plh - 8).opacity(caught < 700 ? 1 : 0).transition("opacity", { duration: 200, easing: "ease-out" })
          .child(appear(`mz-lt-${a.id}`, lw, plh - 8, caught < 120, null, { c: 8, line: NEON, fill: null, ms: 650 }))); // a new agent's plate: its outline appears first (mz-ui.js appear), then gives way to the plate
        el.child(v_flex().id(`mz-l-${a.id}`).absolute().left(lx0).top(ly).w(lw).h(plh - 8).pl(13).pr(10).justify_center().gap(2).rounded(R_IN).bg(on ? tn("#12304af2") : isAsk ? tn("#2a1c0cd0") : work ? shade(WORK, 0.18) + "c4" : st.key === "done" ? tn("#0b2a1bc8") : "#00000000").border(1).border_color(on ? NEON : isAsk ? amber + "cc" : work ? WORK + "55" : st.key === "done" ? STATE.done.color + "88" : "#00000000").cursor_pointer()
          .opacity(caught != null && caught < 120 ? 0 : 1).transition("opacity", { duration: 300, delay: 500, easing: "ease-out" }) // a new agent's plate: it comes after its outline (below)
          .children([flashFx(`mz-lfx-${a.id}`, a.id, m.stAt?.get(a.id)?.at, (m.flashSeen ??= new Map()), colr)].filter(Boolean)) // a state change: a glow that fades
          .child(div().absolute().left(2).top((plh - 8 - 28 * zk) / 2).w(work ? 3 : 2).h(28 * zk).bg(colr + (idle ? "55" : "dd")).when(work, (e2) => e2.loop("opacity", { from: 0.35, to: 1, period: 1100 })))
          .tooltip(`${nameOf(a)} · ${String(a.island_title ?? a.space ?? "")} / T${a.tab || "-"}`)
          .hover((h2) => h2.bg(tn("#15294af5")).border_color(NEON)).on_hover((hv) => { if (hv) SCENE.hot = a.id; else if (SCENE.hot === a.id) SCENE.hot = null; })
          .on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); this.mzOpen(a, c2); })
          .child(div().truncate().text_size(big ? 13.5 : 12.5 * zk).font_family(KO).font_weight(600).text_color(isAsk ? tn("#ffd9a8") : idle ? tn("#aab6c6") : tn("#f2f7fd")).child(task || nameOf(a)))
          .child(h_flex().gap(6).items_center().overflow_hidden().child(div().flex_none().w(6).h(6).rounded(3).bg(colr).when(work, (e2) => e2.loop("opacity", { from: 0.3, to: 1, period: 700 }))).child(div().flex_none().whitespace_nowrap().text_size(10.5 * zk).font_family(KO).font_weight(work || st.key === "done" ? 700 : 400).text_color(colr).child(st.label))
            .child(div().min_w(0).truncate().text_size(10.5 * zk).font_family(KO).text_color(P.muted).child(this.elapsedText?.(a) ?? "")).child(div().flex_1())
            .when(Number(a.helpers) > 0, (e2) => e2.child(cap(`서브 ${a.helpers}`, NEON))).when(Number(a.shells) > 0, (e2) => e2.child(cap(`셸 ${a.shells}`, SHELL_C))).when(!!a.parent_id, (e2) => e2.child(cap("↳ 연계", NEON)))
            .child(div().flex_none().text_size(10).font_family(MONO).text_color(tn("#6d83a3")).child(`T${a.tab || "-"}`))));
        bodies.push({ a, cx: cx0, cy: cy0, R, si, k, phase: (j / of) * Math.PI * 2 + k * 2.1 + (look.get(s.key) % 5), period: (big ? 150 : 130) + k * 45, z: big ? 20 : 14 * zk, lx: lx0, ly: ly + (plh - 8) / 2, sel: on, born });
      });
      if (flat.length > list.length) el.child(div().absolute().left(lx0 + 4).top(y0 + list.length * plh + 4).child(cap(`+${flat.length - list.length} · 행성을 눌러 전체 보기`, NEON)));
    });
    for (const [id, g] of m.gone ?? []) if (g.view === (m.viewKey ?? null) && !m.plates.has(id)) // a gone agent's plate: drawn once more where it was, fading out (same id: the fade starts from the last look)
      el.child(v_flex().id(`mz-l-${id}`).absolute().left(g.lx).top(g.ly).w(g.lw).h(g.lh - 8).pl(13).justify_center().opacity(now - g.at < 40 ? 1 : 0).transition("opacity", { duration: 600, easing: "ease-in" })
        .child(div().absolute().left(2).top((g.lh - 8 - 28) / 2).w(2).h(28).bg(ROSE)).child(div().truncate().text_size(12.5).font_family(KO).font_weight(600).text_color(tn("#f2f7fd")).child(g.text)).child(cap("연결 종료", ROSE)));
    this.mzTop = menuAt ? this.mzCallout(x, y, ...menuAt, w, h) : null;
    root.child(el);
    m.look = look;
    Object.assign(SCENE, { on: true, w, h, bodies, orbits, liveLines, open: (a, c) => this.mzOpen(a, c), links: bodies.filter((b) => b.a.parent_id).map((b) => [b.a.parent_id, b.a.id]) });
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
    const card = (a) => {
      const st = stateOf(a), ask = a.status === "blocked", on = a.id === sel, task = taskOf(a), past = pastWork(hist[a.id], task, 2);
      return h_flex().id(`mzb-c-${a.id}`).relative().flex_none().w_full().gap(10).items_start().px(10).py(9).rounded(R_IN).cursor_pointer().child(sheen(R_IN, 18)) // (2026-12-10 glass)
        .bg(on ? tn("#12304af2") : CARD_BG[st.key] ?? glassFill()).border(1).border_color(on ? NEON : CARD_EDGE[st.key] ?? glassRim()).opacity(st.key === "idle" && !on ? 0.72 : 1).hover((s) => s.bg(tn("#15294af0")).border_color(NEON))
        .on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); this.mzOpen(a, c); })
        .child(stateBar(st.key))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().max_h(40).overflow_hidden().text_size(13.5).font_family(KO).font_weight(600).text_color(ask ? tn("#ffd9a8") : st.key === "working" ? tn("#ffffff") : tn("#c9d3df")).child(task || nameOf(a)))
          .child(h_flex().gap(7).items_center().overflow_hidden().child(tag(st.key === "working" ? `● ${st.label}` : st.label, sc(st.key))).child(div().flex_none().text_size(11).font_family(MONO).text_color(tn("#b9cbe0")).child(`T${a.tab || "-"}`))
            .child(div().min_w(0).truncate().text_size(11).font_family(KO).text_color(P.muted).child(nameOf(a)))
            .child(div().flex_none().text_size(11).font_family(KO).text_color(P.muted).child(this.elapsedText?.(a) ?? ""))
            .when(Number(a.helpers) > 0, (e) => e.child(tag(`서브 ${a.helpers}`, NEON))).when(Number(a.shells) > 0, (e) => e.child(tag(`셸 ${a.shells}`, SHELL_C))).when(!!a.parent_id, (e) => e.child(tag("↳ 연계", NEON))))
          .when(past.length > 0, (e) => e.child(v_flex().mt(2).pt(4).gap(2).border_t(1).border_color(tn("#8fb4d81a"))
            .children(past.map((h) => h_flex().gap(8).items_center().child(div().flex_none().w(34).text_size(10.5).font_family(MONO).text_color(tn("#6d83a3")).child(hms(h.at).slice(0, 5)))
              .child(div().flex_1().min_w(0).truncate().text_size(11).font_family(KO).text_color(tn("#9fb3cc")).child(h.text)))))));
    };
    const column = (s, i) => {
      const counts = Object.entries(RANK).map(([key]) => [key, s.units.filter((a) => stateOf(a).key === key).length]).filter(([, n]) => n > 0), ask = s.units.some((a) => a.status === "blocked");
      const sorted = [...s.units].sort((p, q) => RANK[stateOf(p).key] - RANK[stateOf(q).key] || (p.since ?? 0) - (q.since ?? 0));
      return v_flex().id(`mzb-col-${i}`).flex_none().w(colW).h_full().gap(8)
        .child(h_flex().id(`mzb-h-${i}`).relative().flex_none().h(56).px(10).gap(10).items_center().rounded(R_IN).bg(glassFill()).border(1).border_color(ask ? amber + "88" : glassRim()).cursor_pointer().child(sheen(R_IN, 24))
          .hover((e) => e.border_color(NEON)).tooltip(`${s.title} — 눌러서 RADAR에서 진입 · 오른쪽 클릭 메뉴`)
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
    return root;
  }

  // ---- the status panel (the right column): every agent at a glance, what it does now and what it did.
  // It reads what the floor publishes: shared "hansol.mzBoard" (the agents) and "hansol.mzHist" (id -> [{ at, text, done }], the work titles as they changed).
  mzStatusPanel() {
    const rows = shared("hansol.mzBoard")?.rows ?? [], hist = shared("hansol.mzHist") ?? {}, amber = STATE.blocked.color, hm = (ms) => hms(ms).slice(0, 5);
    const groups = []; for (const r of rows) { let g = groups.find((x) => x.space === r.space); if (!g) groups.push((g = { space: r.space, rows: [] })); g.rows.push(r); }
    const open = (r) => { if (r.address) openTerminalWindow(r.address, r.name); else setShared("hansol.mosses", { cmd: `openid:${r.id}`, at: Date.now() }); };
    const chip = (text, colour) => cutTag(text, colour), seen = (this.flashSeen ??= new Map());
    this.flashUntil = Math.max(0, ...rows.map((r) => r.chg || 0)) + 2000;
    const body = v_flex().id("mzs-body").flex_1().min_h(0).overflow_y_scroll().px(10).pb(10).gap(4);
    for (const g of groups) {
      body.child(h_flex().flex_none().h(34).gap(8).items_end().pb(5).child(div().text_size(14).font_weight(600).text_color(tn("#f2f7fd")).child(String(g.space || "—"))).child(cap(`${g.rows.length} AGENTS`)).child(div().flex_1().h(1).mb(4).bg(RULE)));
      for (const r of g.rows) { const st = STATE[r.st] ?? STATE.idle, past = pastWork(hist[r.id], r.task, 3), leader = r.parent ? rows.find((x) => x.id === r.parent) : null;
        body.child(h_flex().id(`mzs-${r.id}`).flex_none().ml(leader ? 16 : 0).gap(10).items_start().px(10).py(8).rounded(R_IN).bg(CARD_BG[r.st] ?? glassFill("99")).border(1).border_color(CARD_EDGE[r.st] ?? tn("#8fb4d824")).opacity(r.st === "idle" ? 0.72 : 1).cursor_pointer()
          .hover((s) => s.bg(tn("#15294acc")).border_color(NEON)).on_hover((hv) => { if (hv) SCENE.hot = r.id; else if (SCENE.hot === r.id) SCENE.hot = null; }).on_mouse_down("left", (_e, c) => c.stop_propagation()).on_click((_e, c) => { c.stop_propagation(); open(r); })
          .children([flashFx(`mzs-fx-${r.id}`, r.id, r.chg, seen, sc(r.st))].filter(Boolean))
          .child(stateBar(st.key))
          .child(v_flex().flex_1().min_w(0).gap(4)
            .child(div().max_h(40).overflow_hidden().text_size(14).font_family(KO).font_weight(600).text_color(r.st === "blocked" ? tn("#ffd9a8") : r.st === "working" ? tn("#ffffff") : r.st === "done" ? tn("#e3f9e8") : tn("#c9d3df")).child(r.task || r.name))
            .child(h_flex().gap(7).items_center().overflow_hidden().child(r.st === "done" ? cutTag(`✓ ${st.label}`, sc(r.st), 17, KO, true) : chip(r.st === "working" ? `● ${st.label}` : st.label, sc(r.st))).child(div().flex_none().text_size(11).font_family(KO).text_color(tn("#b9cbe0")).child(`T${r.tab || "-"}`))
              .child(div().min_w(0).truncate().text_size(11).font_family(KO).text_color(P.muted).child(r.name)).child(div().flex_none().text_size(11).font_family(KO).text_color(P.muted).child(r.el || ""))
              .when(r.helpers > 0, (e2) => e2.child(chip(`서브에이전트 ${r.helpers}`, NEON))).when(r.shells > 0, (e2) => e2.child(chip(`셸 ${r.shells}`, SHELL_C))).when(r.kids > 0, (e2) => e2.child(chip(`연계 ${r.kids}`, NEON)))
              .when(!!leader, (e2) => e2.child(chip(`↳ ${String(leader.task || leader.name).slice(0, 18)}`, NEON))))
            .when(past.length > 0, (e2) => e2.child(v_flex().mt(3).pt(5).gap(3).border_t(1).border_color(tn("#8fb4d81a"))
              .children(past.map((h) => h_flex().gap(8).items_center().child(div().flex_none().w(34).text_size(10.5).font_family(MONO).text_color(tn("#6d83a3")).child(hm(h.at)))
                .child(div().flex_none().w(4).h(4).rounded(2).bg(h.done ? STATE.done.color : tn("#6d83a3"))).child(div().flex_1().min_w(0).truncate().text_size(11.5).font_family(KO).text_color(tn("#9fb3cc")).child(h.text))
                .when(!!h.done, (e3) => e3.child(div().flex_none().text_size(10).font_family(KO).text_color(STATE.done.color).child("완료")))))))
            .when(!past.length, (e2) => e2.child(div().text_size(10.5).font_family(KO).text_color(tn("#6d83a3")).child("이전 작업 기록 없음 (이 화면을 켠 뒤부터 기록)")))));
      }
    }
    if (!rows.length) body.child(div().py(20).text_size(12.5).font_family(KO).text_color(P.muted).child("표시할 에이전트 없음"));
    return glass(v_flex().id("mz-status").flex_1().min_h(0).w_full(), R_OUT).overflow_hidden().on_mouse_down("left", (_e, c2) => c2.stop_propagation())
      .child(h_flex().flex_none().h(40).px(12).gap(8).items_center().border_b(1).border_color(RULE)
        .child(div().text_size(14).font_weight(600).text_color(tn("#f2f7fd")).child("AGENT STATUS")).child(cap("지금 하는 일 · 지금까지 한 일")).child(div().flex_1())
        .child(cutTag(pad2(rows.length), P.muted, 20, MONO)))
      .child(body);
  }

  // ---- start-up: the checks with the real counts, a progress line, then the instruments open (a press skips it)
  mzBoot(shell, x0, W, left, t, nSys, nUnits, nAlert) {
    const fade = t < BOOT_MS - 350 ? 1 : clamp01((BOOT_MS - t) / 350), bw = Math.min(460, W - 60), bx = x0 + (W - bw) / 2, by = left.height / 2 - 130;
    const ov = div().id("mz-boot").absolute().left(0).top(0).w(left.width).h(left.height).bg(tn("#01030ce6")).opacity(fade)
      .on_mouse_down("left", (_e, c2) => c2.stop_propagation()).on_click((_e, c2) => { c2.stop_propagation(); this.mz.bootAt = Date.now() - BOOT_MS; this.mzBusy(2000); c2.notify(); });
    const lines = [["COMM LINK", "ONLINE", STATE.done.color], ["PLANETARY SYSTEMS", pad2(nSys), tn("#eaf3ff")], ["SATELLITES TRACKED", pad2(nUnits), tn("#eaf3ff")], ["INCOMING", pad2(nAlert), nAlert ? STATE.blocked.color : tn("#eaf3ff")], ["NAV RADAR", "READY", STATE.done.color]];
    const emb = div().flex_none().w(72).h(72)
      .child(svg(`${A}/ring-seg.svg`).absolute().w(72).h(72).text_color(NEON).spin(5000)).child(svg(`${A}/ring-dash.svg`).absolute().left(10).top(10).w(52).h(52).text_color(tn("#dcecff")).spin(12000))
      .child(div().absolute().left(33).top(33).w(6).h(6).rounded(3).bg(tn("#ffffff")));
    const box = v_flex().absolute().left(bx).top(by).w(bw).gap(7)
      .child(h_flex().gap(14).items_center().child(emb).child(v_flex().gap(3).child(div().whitespace_nowrap().text_size(24).font_weight(600).text_color(tn("#eaf3ff")).child("MOSSES")).child(cap("NAV RADAR · COMM TERMINAL · START-UP", NEON))))
      .child(div().mt(6).w_full().h(1).bg(NEON + "66"));
    lines.forEach(([k, v, c], i) => { const at = 250 + i * 320; if (t > at) box.child(h_flex().h(20).gap(8).items_center().child(div().whitespace_nowrap().text_size(12).font_family(MONO).text_color(P.muted).child(k)).child(div().flex_1().h(1).bg(RULE))
      .child(div().whitespace_nowrap().text_size(12).font_family(MONO).text_color(t > at + 200 ? c : P.muted).child(t > at + 200 ? v : "…"))); });
    box.child(div().mt(6).w_full().h(2).bg(RULE).child(div().h(2).w(bw * clamp01(t / (BOOT_MS - 450))).bg(NEON)));
    shell.child(ov.child(box));
  }
}
