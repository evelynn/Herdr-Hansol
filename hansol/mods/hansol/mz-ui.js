// MOSSES shapes and colours in one place (2026-11-27, design docs/mosses-theme.md "디자인 규칙").
// The rule by role: what is pressed (buttons, tabs, tags) has two opposite corners cut at 45 degrees (top left, bottom right);
// what holds things (windows, panels, cards, menus) is rounded: R_OUT outside, R_IN for what sits inside a panel or window.
// Selected = the neon line at full strength with a faint neon fill; at rest = LINE.
import { div, PathBuilder } from "gpui-kit";
import { h_flex } from "gpui-base";
import { shared } from "herdr";
import { themeFor, toneOf, cacheGet, tipText } from "./mosses-model.js";

export const R_OUT = 10, R_IN = 6;
// A window: its body (the terminal's background too: layouts/hansol.json colors.background) is the panels' colour, its head and foot a step above;
// a selected window's head and foot carry a 6% neon fill. WORK: working, lit (STATE.working.color is a dark teal: too dim on the dark plates).
// 2026-12-10 colour themes: these follow the chosen theme (mzTheme), so they are `let`: importers read the current value.
export let NEON, NEON_FILL, LINE, RULE, WORK, WIN_BG, WIN_HEAD, WIN_HEAD_SEL;
// 2026-12-12 the flagship (기함): magenta, apart from the theme neon and the state colours. On the dark glass about 8:1; its badge: FLAG_INK on FLAG_C, about 8.5:1
export const FLAG_C = "#ff7ad9", FLAG_INK = "#1a0614";
const KO = "Malgun Gothic";
export const isMz = () => { try { return ["mosses", "terminal"].includes(shared("hansol.layout")); } catch { return false; } };

// The MOSSES palette of common.js P (the same object, refilled when the theme changes).
const MZ_BASE = { ink: "#e8f0fa", muted: "#8fa4bf", line: "#22364f", bg: "#060b16", white: "#132036", paper: "#0a1323", blue: "#56d3ea", hover: "#14233a", raised: "#182b46", press: "#1e3554", select: "#123a4c", solid: "#1a8ba4" };
export const MZ_PAL = { ...MZ_BASE };
let TH = null, TONED = new Map();
// The theme now in use: read on every draw (main.js render, mosses.js timed); the colours above are reset only when it changes. Outside MOSSES: the default.
export const mzTheme = () => {
  let key; try { if (isMz()) key = shared("hansol.mzTheme"); } catch {}
  const t = themeFor(key);
  if (TH === t) return TH;
  TH = t; TONED = new Map();
  NEON = t.neon; NEON_FILL = NEON + "1c"; WORK = t.work;
  LINE = tn("#8fb4d84d"); RULE = tn("#8fb4d833"); WIN_BG = tn("#0a1323"); WIN_HEAD = tn("#0c182b"); WIN_HEAD_SEL = tn("#102336");
  for (const k in MZ_BASE) MZ_PAL[k] = k === "blue" ? NEON : tn(MZ_BASE[k]);
  return t;
};
// ---- Glass (2026-12-10): the plates over the backdrop. The window has no blur, so glass = a dark tinted fill thick enough to read text on
// , a pale rim, and a sheen: a faint light band across the top with a bright 1 px edge.
export const glassFill = (alpha) => tn("#0b1526") + (alpha ?? (TH?.flat ? "ff" : "d9"));
export const glassRim = () => TH?.flat ? MZ_PAL.line : tn("#cfe3ff") + "38";
export const sheen = (r = R_OUT, h = 34) => div().absolute().left(0).top(0).w_full().h(h).rounded_t(r).bg("#ffffff08").border_t(1).border_color("#ffffff26").when(TH?.flat === true, (el) => el.opacity(0));
// el as a glass plate (corner r); o: { fill, rim, sheen (its height) }. The sheen is its first child: the content is drawn over it.
export const glass = (el, r = R_OUT, o = {}) => el.relative().bg(o.fill ?? glassFill()).border(1).border_color(o.rim ?? glassRim()).rounded(r).child(sheen(r, o.sheen));
// A colour darkened toward black (k: how much is left), "#rrggbb": the working card's fill from WORK, so it never takes the accent's hue.
export const shade = (hex, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
// A colour of the MOSSES screens in the current theme (kept per theme: the floor asks for the same colours on every draw).
export const tn = (hex) => { if (!TH?.tone) return hex; let v = TONED.get(hex); if (v === undefined) { v = toneOf(hex, TH); TONED.set(hex, v); } return v; };
// 2026-12-15 (user) a colour in the default theme (Nuxt) whatever is chosen: AGENT STATUS keeps its dark plates and text, the theme changes its accents only (NEON, rims, state dots).
const BASE_TONED = new Map();
export const bn = (hex) => { let v = BASE_TONED.get(hex); if (v === undefined) BASE_TONED.set(hex, (v = toneOf(hex, themeFor()))); return v; };
mzTheme();

// A text's width estimate (CJK a full em, a space a third, others 0.6 em): fixed-size plates are cheaper than rows sized by their content.
export const textW = (s, size) => [...String(s)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? size : ch === " " ? size * 0.32 : size * 0.6), 0);
const paint = (path, colour) => globalThis.window.paint_path(path, colour);
// 2026-12-02 built paths kept by shape: the same plates and lines are drawn on every refresh, and building a path costs more than painting it.
// key: the shape (its kind and sizes, never its colour); make: () => a PathBuilder. (Cleared when it grows: a turned plane makes a new shape per frame.)
const BUILT = new Map();
export const SHAPES = { built: 0, ms: 0 }; // (hansol.mosses:stat: paths built and the time it took)
/** A builder's path; the builder is spent. Its functions and itself hold each other, so in the App's engine each one stayed with all its points till the next garbage collection: the more of
 *  them, the longer that stopped the App (2026-12-16 measured: 26 ms at 100,000 objects, 78 at 300,000), and the draw it fell into went over the App's limit. Its functions taken off, it goes at once. */
export const built = (b) => { const p = b.build(); for (const k of Object.keys(b)) if (typeof b[k] === "function") delete b[k]; return p; };
export const shape = (key, make) => cacheGet(BUILT, key, () => { const t0 = Date.now(), p = built(make()); SHAPES.built++; SHAPES.ms += Date.now() - t0; return p; }, 600);
export const cutBox = (w, h, c) => [[c, 0.5], [w - 0.5, 0.5], [w - 0.5, h - c], [w - c, h - 0.5], [0.5, h - 0.5], [0.5, c]];
// A fixed-size cut plate (fill + 1 px line); the caller adds its content (absolute) on top.
export const cutPlate = (w, h, c, fill, line) => {
  const at = (e) => e.absolute().left(0).top(0).w(w).h(h);
  return div().relative().flex_none().w(w).h(h).child(at(paint(shape(`cut-fill|${w}|${h}|${c}`, () => PathBuilder.fill().add_polygon(cutBox(w, h, c), true)), fill)))
    .child(at(paint(shape(`cut-line|${w}|${h}|${c}`, () => PathBuilder.stroke(1).add_polygon(cutBox(w, h, c), true)), line)));
};
// ---- The appearing (2026-12-03): how a MOSSES panel comes in (a box with two corners cut, cutBox), about 1 s:
// its lines are drawn one by one, straight (top, bottom, left, right), the outline flickers twice, lights up as neon with a surge of glow,
// then its glass fills in and its content shows.
// Transitions run only on a change: the first draw of an opening has every line at 0 and every layer clear, the next draws the end state
// (each step waits its delay). So the caller must draw once more soon after the first (a busy floor, or a timer).
// firstDraw(key, token): true on the first draw of one opening (token: what opened it, e.g. the open-state object; a new token is a new opening).
const DRAWN = new Map();
export const firstDraw = (key, token) => { if (DRAWN.get(key) === token) return false; if (DRAWN.size > 400) DRAWN.clear(); DRAWN.set(key, token); return true; };
const cutLine = (w, h, c, colour, width, pad) => paint(shape(`cut-ol|${w}|${h}|${c}|${width}|${pad}`, () => PathBuilder.stroke(width).add_polygon(cutBox(w, h, c).map(([x, y]) => [x + pad, y + pad]), true)), colour)
  .absolute().left(-pad).top(-pad).w(w + pad * 2).h(h + pad * 2);
// A layer shown from `on` ms to `off` ms (off null: it stays); fade: how long it takes to go.
const span = (id, w, h, first, on, off, el, fade = 16) => div().id(`${id}-off`).absolute().left(0).top(0).w(w).h(h).opacity(first || off == null ? 1 : 0).transition("opacity", { delay: off ?? 0, duration: fade, easing: "ease-out" })
  .child(div().id(id).absolute().left(0).top(0).w(w).h(h).opacity(first ? 0 : 1).transition("opacity", { delay: on, duration: 16, easing: "linear" }).child(el));
// The lines cut one by one from t0 over ms, as by a blade: each a fast straight stroke (top, bottom: left to right; left, right: top to bottom)
// whose white-hot cut runs past both ends and dies away, leaving the line. The cut corners come last.
const SLASH = 16; // how far a cut runs past the box's corner
const drawLines = (id, w, h, c, colour, first, t0, ms) => { const gap = ms / 4, d = Math.round(gap * 0.6), at = (k) => Math.round(t0 + k * gap), tr = (k) => ({ delay: at(k), duration: d, easing: "ease-in" });
  const hot = (k, el) => span(`${id}-hot${k}`, w, h, first, at(k), at(k) + d + 40, el, 220); // the cut's glint: drawn with its line, then fading
  const out = div().id(id).absolute().left(0).top(0).w(w).h(h);
  [[c, 0, w - c, true], [0, h - 1, w - c, true], [0, c, h - c, false], [w - 1, 0, h - c, false]].forEach(([x, y, len, across], k) => {
    const line = (key, e, l) => across ? e.left(x - l).top(y).h(1).w(first ? 0 : len + l * 2).transition("width", tr(k)) : e.left(x).top(y - l).w(1).h(first ? 0 : len + l * 2).transition("height", tr(k));
    out.child(line(`${id}-${k}`, div().id(`${id}-${k}`).absolute().bg(colour), 0))
      .child(hot(k, line(`${id}-hc${k}`, div().id(`${id}-hc${k}`).absolute().bg(tn("#f2feff")), SLASH))); });
  return out.child(span(`${id}-c`, w, h, first, t0 + ms, null, cutLine(w, h, c, colour, 1, 0))); };
// 2026-12-17 (#142) The steady part of appear, also used by active MAIN buttons.
export const cutNeon = (w, h, c, line = NEON) => div().absolute().left(0).top(0).w(w).h(h).child(cutLine(w, h, c, line + "1c", 8, 6)).child(cutLine(w, h, c, line + "40", 4, 6)).child(cutLine(w, h, c, line, 1.2, 6));
// A panel (w x h) that appears in `ms` (as fractions of it): lines 0-0.36, flicker 0.43-0.53, neon from 0.57 (its surge fades 0.6-0.85),
// glass 0.6-0.8, content 0.7-1. content: laid out from the panel's top left (null: the outline alone).
// o: { c (the cut, 10), line (the neon colour, #rrggbb), fill (null: no glass), ms (1000) }.
export const appear = (id, w, h, first, content, o = {}) => {
  const { c = 10, line = NEON, fill = tn("#07111ffa"), ms = 1000 } = o, t = (x) => Math.round(ms * x), fade = (from, to) => ({ delay: t(from), duration: t(to - from), easing: "ease-out" });
  const neon = cutNeon(w, h, c, line);
  return div().id(id).relative().flex_none().w(w).h(h)
    .when(!!fill, (e) => e.child(div().id(`${id}-glass`).absolute().left(0).top(0).w(w).h(h).opacity(first ? 0 : 1).transition("opacity", fade(0.6, 0.8))
      .child(paint(shape(`cut-fill|${w}|${h}|${c}`, () => PathBuilder.fill().add_polygon(cutBox(w, h, c), true)), fill).absolute().left(0).top(0).w(w).h(h))))
    .child(span(`${id}-draw`, w, h, first, 0, t(0.4), drawLines(`${id}-ln`, w, h, c, line + "cc", first, 0, t(0.36))))
    .child(span(`${id}-f1`, w, h, first, t(0.43), t(0.47), cutLine(w, h, c, line + "99", 1, 0)))
    .child(span(`${id}-f2`, w, h, first, t(0.5), t(0.53), cutLine(w, h, c, line, 1.2, 0)))
    .child(span(`${id}-surge`, w, h, first, t(0.57), t(0.6), cutLine(w, h, c, line + "66", 12, 6), t(0.25)))
    .child(span(`${id}-neon`, w, h, first, t(0.57), null, neon))
    .when(!!content, (e) => e.child(div().id(`${id}-in`).absolute().left(0).top(0).w(w).h(h).opacity(first ? 0 : 1).transition("opacity", fade(0.7, 1)).child(content)));
};
// The ends of a cut row: as wide as its content (a wedge each side, the middle a bordered strip).
const wedge = (h, c, fill, line, right) => { const pts = () => right ? [[0, 0.5], [c - 0.5, 0.5], [c - 0.5, h - c], [0, h - 0.5]] : [[c, 0.5], [0.5, c], [0.5, h - 0.5], [c, h - 0.5]], at = (e) => e.absolute().left(0).top(0).w(c).h(h), key = `${right}|${h}|${c}`;
  return div().relative().flex_none().w(c).h(h).child(at(paint(shape(`wedge-fill|${key}`, () => PathBuilder.fill().add_polygon(pts(), true)), fill))).child(at(paint(shape(`wedge-line|${key}`, () => PathBuilder.stroke(1).add_polygon(pts(), false)), line))); };
export const cutRow = (el, h, c, fill, line, mid) => el.child(wedge(h, c, fill, line, false)).child(mid.flex_none().h(h).bg(fill).border_t(1).border_b(1).border_color(line)).child(wedge(h, c, fill, line, true));
// A small label (a state, a count, a tab): its colour's faint fill and line, corners cut. strong: the line at full strength (a lit button's neon).
// A fixed-size plate (2 paths; a cut row is 4): the status panel draws many of these on every refresh (2026-11-28: 4-path tags made the floor's
// draw 65% slower and its render was sometimes cut off, "This view could not be re-rendered: interrupted").
export const cutTag = (text, colour, h = 17, font = KO, strong = false) => {
  const t = String(text), size = h === 24 ? 12.5 : h > 18 ? 11 : 10, c = h > 18 ? 6 : 5, w = Math.ceil(textW(t, size) + 2 * c + 6);
  return cutPlate(w, h, c, colour + (strong ? "1c" : "22"), strong ? colour : colour + "66")
    .child(div().absolute().left(0).top(0).w(w).h(h).flex().items_center().justify_center().whitespace_nowrap().text_size(size).font_family(font).font_weight(600).text_color(colour).child(t));
};
// An icon button (w x h, corners cut): bare at rest, the neon line and fill under the pointer (always when on). Stops the press (a window's head drags otherwise).
export const cutIconButton = (id, w, h, content, tip, press, on = false) => div().id(id).relative().flex_none().w(w).h(h).cursor_pointer().when(!!tip, (e) => e.tooltip(tipText(tip)))
  .child(div().absolute().left(0).top(0).w(w).h(h).flex().items_center().justify_center().child(content))
  .child(div().absolute().left(0).top(0).w(w).h(h).opacity(on ? 1 : 0).hover((s) => s.opacity(1)).child(cutPlate(w, h, 7, NEON_FILL, NEON + "aa"))) // on top: shown under the pointer
  .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { cx.stop_propagation(); press(cx); });
