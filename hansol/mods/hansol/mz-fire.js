// 2026-12-15 an order going out. User, later the same day: "하나의 신호만", "회신할 때처럼 반짝거리는 움직임이면 충분", "스프라이트 과하지 않게, 무겁지 않게":
// one small twinkling light with a short tail runs to each end, the end's outline lights up once, briefly; no pictures (the white light sprites are gone), a few paths.
// No gpui here: mosses.js gives the places, the time and put(colour "#rrggbbaa", width (0: filled), polygons, closed) that lays one path. All ends of a step go in one path.
import { clamp01 } from "./mosses-model.js";

// ms of the scene: the light leaves at GO (before it, the carrier's own sending look), lands at HIT; then the flagship's own to its crew, the same but smaller.
const GO = 1000, HIT = 3000, CREW_GO = 3100, CREW_MS = 1100, LAND_MS = 1400;
export const FIRE_MS = CREW_GO + CREW_MS + LAND_MS, HOP_MS = CREW_MS + LAND_MS;
const WHITE = "#ffffff", TAU = Math.PI * 2;
const ph = (t, a, b) => clamp01((t - a) / (b - a));
const ring = (x, y, r, n = 32) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * TAU), y + r * Math.sin((i / n) * TAU)]);

/** An end of a beam: its middle, its box, its outline (closed). line: SHIP_LINES[n], in a picture pw x pic drawn W x H. */
export const shipEnd = (x, y, W, H, line, pw, pic) => ({ x, y, w: W, h: H, ship: true, line: line.map(([u, v]) => [x - W / 2 + (u * W) / pw, y - H / 2 + (v * H) / pic]) });
export const moonEnd = (x, y, r) => ({ x, y, w: r * 2, h: r * 2, ship: false, line: ring(x, y, r, 24) });

/** From a's box to b's box: { x, y (the start), ux, uy, L }, null when they touch. */
function way(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, D = Math.hypot(dx, dy); if (!(D > 1)) return null;
  const ux = dx / D, uy = dy / D, cut = (e) => Math.min(e.w / 2 / (Math.abs(ux) || 1e-6), e.h / 2 / (Math.abs(uy) || 1e-6)), g = cut(a), L = D - g - cut(b);
  return L > 4 ? { x: a.x + ux * g, y: a.y + uy * g, ux, uy, L } : null;
}
const on = (w, d) => [w.x + w.ux * d, w.y + w.uy * d];
const ink = (put) => (colour, a, width, polys, closed = true) => { if (a > 0.01 && polys.length) put(colour + Math.round(clamp01(a) * 255).toString(16).padStart(2, "0"), width, polys, closed); };
const dots = (ways, d, r) => ways.map((w) => ring(...on(w, d(w)), r, 10));

/** From one end to others at t: one light along each way (it lands at ms), then each end's outline lit once (LAND_MS more). As the flagship's neon (mosses.js shipNeon):
 *  a tail of strokes laid over one another (fading toward its end) and a white tip. size 1: the carrier's to its flagship. */
function hop(ink, t, from, ends, ms, size, colour) {
  if (!ends.length || t < 0) return;
  const u = t / ms, ways = ends.map((e) => way(from, e)).filter(Boolean);
  if (u < 1) { const p = u * u * (3 - 2 * u), d = (w) => w.L * p, twinkle = 0.8 + 0.2 * Math.sin(t / 45);
    for (const [c, a, width, len] of [[colour, 0.25, 6, 36], [colour, 0.7, 2.6, 22], [WHITE, 0.85, 1.6, 10]]) ink(c, a, width * size, ways.map((w) => [on(w, Math.max(0, d(w) - len * size)), on(w, d(w))]), false);
    ink(colour, 0.35 * twinkle, 0, dots(ways, d, 5.5 * size * twinkle)); ink(WHITE, 1, 0, dots(ways, d, 2.4 * size)); return; }
  const T = t - ms, a = clamp01(T / 90) * (1 - clamp01((T - 90) / 360)), lines = ends.map((e) => e.line); // the outline: up at once, out within half a second
  ink(colour, 0.3 * a, 5 * size, lines); ink(WHITE, 0.85 * a, 2.2 * size, lines);
}

/** The flagship's own order to its crew (a real hc send of its), t ms after it: the small one, HOP_MS long. */
export const drawHop = (put, t, from, ends, colour) => { if (t < HOP_MS) hop(ink(put), t, from, ends, CREW_MS, 0.55, colour); };

/** The order's scene at t (0..FIRE_MS). c0: the carrier's middle, R: its picture's radius; to: the ends it goes to (the flagship, or the satellites ordered directly; none: a flagship being
 *  launched), crew: the flagship's; busy: the flagship is at work already (its own neon is drawn below); head: where that neon is on its lap (0..1), so the scene's hands over to it without a jump. */
export function drawFire(put, t, { c0, R, to, crew = [], busy = false, head = 0, work, neon, flag }) {
  if (!(t >= 0 && t < FIRE_MS)) return;
  const b = ink(put), C = { x: c0[0], y: c0[1], w: R * 1.6, h: R * 1.6 }, ship = to.find((e) => e.ship); // (it leaves from the picture's rim)
  hop(b, t - GO, C, to, HIT - GO, ship ? 1 : 0.7, neon);
  if (!ship) return;
  hop(b, t - CREW_GO, ship, crew, CREW_MS, 0.55, flag);
  if (busy) return;
  // The blue light takes over on its outline: the flagship reads the order before it shows as working.
  const a = ph(t, HIT + 250, HIT + 650) * (1 - ph(t, FIRE_MS - 250, FIRE_MS)), N = ship.line.length, h = Math.floor(head * N);
  const tail = (f) => [Array.from({ length: Math.round(N * f) }, (_, i) => ship.line[(((h - i) % N) + N) % N])];
  b(work, 0.35 * a, 1.2, [ship.line]); b(work, 0.28 * a, 8, tail(0.2), false); b(work, 0.4 * a, 3, tail(0.42), false); b(work, 0.8 * a, 3, tail(0.24), false); b(WHITE, 0.9 * a, 2.4, tail(0.07), false);
}
