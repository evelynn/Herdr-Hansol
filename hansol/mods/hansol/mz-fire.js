// 2026-12-15 (user: "좀 더 확! 밝게", told apart from idle at a glance) an order going out. No gpui here: mosses.js gives the
// places, the time, put(colour "#rrggbbaa", width (0: filled), polygons, closed) that lays one path and light(x, y, r, opacity) that lays a soft white light (mosses/glow-white.png, 2r wide).
// All ends of a step go in one path: more ships, hardly more drawing.
import { clamp01, easeOut } from "./mosses-model.js";

// ms of the scene: the light gathers (0-GO), the flash and the beam leave at GO, the last packet lands at HIT; then the flagship's own to its crew, the same but smaller.
const GO = 500, HIT = 1500, CREW_GO = 1550, CREW_MS = 550, LAND_MS = 700;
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
/** A light with its tail: round in front (radius r), a point len behind. */
function comet(w, d, r, len) {
  const [x, y] = on(w, d), q = Math.atan2(w.uy, w.ux), pts = Array.from({ length: 9 }, (_, i) => { const a = q - Math.PI / 2 + (i / 8) * Math.PI; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });
  return [...pts, on(w, Math.max(0, d - len))];
}

const rays = (n, f) => Array.from({ length: n }, (_, i) => f(i * 2.39996, (i * 0.7549) % 1)).filter(Boolean); // (the golden angle: spread; the second, 0..1, apart from it)
const brush = (put, light) => {
  const ink = (colour, a, width, polys, closed = true) => { if (a > 0.01 && polys.length) put(colour + Math.round(clamp01(a) * 255).toString(16).padStart(2, "0"), width, polys, closed); };
  const glow = (a, ends, r) => { for (let v = a; v > 0.01; v--) for (const e of ends) light(e.x, e.y, r, Math.min(1, v)); }; // (over 1: laid twice)
  const wave = (colour, q, ends, r) => { if (q <= 0 || q >= 1) return; const o = ends.map((e) => ring(e.x, e.y, r(e), 48)); ink(colour, 0.4 * (1 - q), 3 + 8 * (1 - q), o); ink(WHITE, 1 - q, 1 + 2.2 * (1 - q), o); };
  return { ink, glow, wave };
};

/** From one end to others at t: the beam, three packets one after another (the last lands at ms), what happens where they land (LAND_MS more). size 1: a 3 px core in a 10 px glow. */
function hop({ ink, glow, wave }, t, from, ends, ms, size, colour) {
  if (!ends.length || t < 0) return;
  const u = t / ms, ways = ends.map((e) => way(from, e)).filter(Boolean), fade = 1 - ph(u, 1, 1.25);
  const beam = ways.map((w) => [on(w, 0), on(w, w.L * Math.max(0.02, easeOut(u / 0.35)))]);
  for (const [c, a, width] of [[colour, 0.14, 18], [colour, 0.4, 10], [colour, 0.6, 6], [WHITE, 1, 3]]) ink(c, a * fade, Math.max(1.2, width * size), beam, false);
  const fly = [0, 1, 2].map((k) => ph(u, 0.1 + k * 0.2, 0.6 + k * 0.2)).filter((p) => p > 0 && p < 1);
  const lights = (r, len) => ways.flatMap((w) => fly.map((p) => comet(w, w.L * p, r * size, Math.min(len * size, w.L * 0.3))));
  ink(colour, 0.35, 0, lights(13, 90)); ink(colour, 0.9, 0, lights(8.5, 76)); ink(WHITE, 1, 0, lights(5.5, 54));
  for (const p of [0.6, 0.8]) if (u >= p) glow(0.8 * (1 - ph(u, p, p + 0.18)), ends, 60 * size); // the first two: a small flash each
  const T = t - ms; if (T < 0) return;
  const reach = (e) => Math.max(e.w, e.h) / 2, big = Math.max(...ends.map(reach));
  glow((size < 1 ? 1 : 2) * (1 - ph(T, 0, 340)), ends, big * 1.2 + 64 * size);
  wave(colour, ph(T, 0, 520), ends, (e) => reach(e) * 0.5 + 62 * size * easeOut(T / 520));
  const s = ph(T, 0, 480), sparks = s >= 1 ? [] : ends.flatMap((e) => rays(12, (a, v) => { const d = (20 + 46 * v) * size * easeOut(s), l = 15 * size * (1 - s), c = Math.cos(a), n = Math.sin(a), x = e.x + (e.w / 2) * c, y = e.y + (e.h / 2) * n; return [[x + d * c, y + d * n], [x + (d + l) * c, y + (d + l) * n]]; }));
  ink(colour, 0.5 * (1 - s), 5 * size, sparks, false); ink(WHITE, 1 - s, 2 * size, sparks, false);
  const lit = 1 - ph(T, 200, LAND_MS), lines = ends.map((e) => e.line); // the whole outline white, then going out
  ink(colour, 0.35 * lit, 9 * size, lines); ink(WHITE, lit, 2.6 * size, lines);
}

/** The flagship's own order to its crew (a real hc send of its), t ms after it: the small one, HOP_MS long. */
export const drawHop = (put, light, t, from, ends, colour) => { if (t < HOP_MS) hop(brush(put, light), t, from, ends, CREW_MS, 0.55, colour); };

/** The order's scene at t (0..FIRE_MS). c0: the carrier's middle, R: its picture's radius; to: the ends it goes to (the flagship, or the satellites ordered directly; none: a flagship being
 *  launched), crew: the flagship's; busy: the flagship is at work already (its own neon is drawn below); head: where that neon is on its lap (0..1), so the scene's hands over to it without a jump. */
export function drawFire(put, light, t, { c0, R, to, crew = [], busy = false, head = 0, neon, work, flag }) {
  if (!(t >= 0 && t < FIRE_MS)) return;
  const b = brush(put, light), { ink, glow, wave } = b, C = { x: c0[0], y: c0[1], w: 0, h: 0 }, q = ph(t, 0, GO);
  if (q < 1) { // the light gathers
    const L = R * 2.3, streaks = (r, len) => rays(22, (a, v) => { const p = ph(t, v * 200, v * 200 + 300), ux = -Math.cos(a), uy = -Math.sin(a); return p > 0 && p < 1 && comet({ x: C.x - ux * L, y: C.y - uy * L, ux, uy }, L * 0.95 * p * p, r, len); });
    ink(neon, 0.4, 0, streaks(5, R * 0.95)); ink(WHITE, 0.95, 0, streaks(2, R * 0.7));
    for (const [a, width] of [[0.14, 16], [0.25, 8], [0.8, 2]]) ink(neon, a * q, width, [ring(C.x, C.y, R * (1.7 - 1.2 * q * q), 48)]); // a wave closing in
    glow(1.6 * q, [C], R * (0.4 + 0.8 * q));
    return;
  }
  const out = (from, ms) => ph(t, GO + from, GO + from + ms); // the flash, two waves out to about twice the picture
  glow(2 * (1 - out(0, 420)), [C], R * (1.9 + 0.9 * easeOut(out(0, 420))));
  wave(neon, out(0, 560), [C], () => R * (0.3 + 1.75 * easeOut(out(0, 560)))); wave(neon, out(130, 630), [C], () => R * (0.2 + 1.6 * easeOut(out(130, 630))));
  if (to.length) glow(1 - ph(t, HIT - 150, HIT + 150), [C], R * 0.9); // (lit while the beam runs)
  const ship = to.find((e) => e.ship);
  hop(b, t - GO, C, to, HIT - GO, ship ? 1 : 0.7, neon);
  if (!ship) return;
  hop(b, t - CREW_GO, ship, crew, CREW_MS, 0.55, flag);
  if (busy) return;
  // The blue light takes over on its outline: the flagship reads the order before it shows as working.
  const a = ph(t, HIT + 250, HIT + 650) * (1 - ph(t, FIRE_MS - 250, FIRE_MS)), N = ship.line.length, h = Math.floor(head * N);
  const tail = (f) => [Array.from({ length: Math.round(N * f) }, (_, i) => ship.line[(((h - i) % N) + N) % N])];
  ink(work, 0.35 * a, 1.2, [ship.line]); ink(work, 0.28 * a, 8, tail(0.2), false); ink(work, 0.4 * a, 3, tail(0.42), false); ink(work, 0.8 * a, 3, tail(0.24), false); ink(WHITE, 0.9 * a, 2.4, tail(0.07), false);
}
