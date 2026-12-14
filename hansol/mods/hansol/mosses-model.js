// hansol MOSSES layout (layout "mosses", 2026-11-26): the pure part, no gpui / herdr imports (tested by hansol/tests/mosses_model.test.mjs).
// The look follows a 1990s space-ship console: a star map where each star is a work space, each orbit a tab, each planet an agent;
// a dialog bar for system messages, an icon dock for the screens (mail = approvals, message = log, party = roster). Design: hansol/docs/mosses-theme.md.
// Everything is placed on a fixed 1280 x 800 stage that is scaled to the floor (stageFit).

export const STAGE = { w: 1280, h: 800 };
export const CENTRE = { x: 640, y: 330 }; // the hologram's / a star system's centre
export const STATE_COLOUR = { working: "#61afef", blocked: "#ffbf4d", done: "#8fe08a", idle: "#9aa3c4", shell: "#d58cff" };
export const STATES = ["working", "blocked", "done", "idle", "shell"];

// The system's lines (typed into the dialog bar). {s} a star (work space), {n} a count, {who} an agent.
export const MSG = {
  boot: "모세스의 세계에 오신 것을 환영합니다. 에이전트 성단을 스캔했습니다.",
  warpIn: "지금부터 워프를 시작합니다. 충격을 조심하세요.",
  warpDone: "{s} 항성계에 도착했습니다. 워프가 종료되었습니다.",
  warpOut: "성단 전체로 나갑니다.",
  back: "항성계로 돌아갑니다.",
  mail: "메인 데이터베이스에 접근합니다. 승인 요청 {n}건이 있습니다.",
  noMail: "도착한 승인 요청이 없습니다.",
  newMail: "새로운 승인 요청이 도착했습니다. 확인해 보세요.",
  done: "{who}의 작업 보고가 도착했습니다.",
  party: "개인 신상 정보 시스템을 가동시킵니다. 하나, 둘, 연결되었습니다.",
  log: "항해 메시지를 불러옵니다.",
  cancel: "취소되었습니다.",
  need: "먼저 행성(에이전트)을 선택해 주세요.",
  approving: "승인 신호를 보냅니다.",
  denying: "거절 신호를 보냅니다.",
  approved: "승인했습니다. 에이전트가 작업을 계속합니다.",
  denied: "거절했습니다. 에이전트에 알렸습니다.",
  failed: "신호가 닿지 않았습니다. 터미널에서 직접 확인해 주세요.",
  tuiAsk: "이 에이전트는 자기 터미널에서 직접 응답해야 합니다.",
  empty: "에이전트가 없습니다. 성단이 조용합니다.",
};
export const say = (key, vars = {}) => String(MSG[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

const fnv = (s) => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const PLANETS = 12; // mosses/planet-0..11.png
export const planetFor = (id) => fnv(`planet:${id}`) % PLANETS;
/** key -> planet for every work space: its own planet's look (hash, then the next free one) while there are no more than PLANETS; the same set gives the same looks in any order. */
export function planetsFor(keys) {
  const out = new Map(), used = new Set();
  for (const k of [...new Set(keys ?? [])].sort()) { let p = planetFor(k); for (let i = 0; i < PLANETS && used.has(p); i++) p = (p + 1) % PLANETS; used.add(p); if (used.size >= PLANETS) used.clear(); out.set(k, p); }
  return out;
}

// The state an agent shows: "shell" (a shell waiting) from the caller's stateKey, else working / blocked / done / idle (anything else: idle).
export const mossState = (status, stateKey) => (stateKey === "shell" ? "shell" : STATES.includes(status) && status !== "shell" ? status : "idle");

/**
 * The work spaces as stars: [{ key, title, tabs: [{ name, ids }] }] ordered by title then key; inside, tabs in the order first met,
 * agents by id. a.island (else `src:` + source) is the star, a.island_title (else space, island, source) its name, a.tab ("" none) the orbit.
 */
export function starGroups(list) {
  const stars = new Map(), byId = (p, q) => (String(p.id) < String(q.id) ? -1 : String(p.id) > String(q.id) ? 1 : 0);
  for (const a of [...(list ?? [])].sort(byId)) {
    const lost = a.source === "app" && !a.island, key = lost ? "free:공간 없음" : a.island ?? `src:${a.source ?? "?"}`; // (an App terminal of no known space: where the collector puts it)
    let st = stars.get(key);
    if (!st) { st = { key, title: lost ? "공간 없음" : String(a.island_title ?? a.space ?? a.island ?? a.source ?? "?"), tabs: new Map() }; stars.set(key, st); }
    const tn = String(a.tab ?? "");
    if (!st.tabs.has(tn)) st.tabs.set(tn, []);
    st.tabs.get(tn).push(a.id);
  }
  return [...stars.values()].sort((p, q) => p.title.localeCompare(q.title) || (p.key < q.key ? -1 : 1))
    .map((s) => ({ key: s.key, title: s.title, tabs: [...s.tabs].map(([name, ids]) => ({ name, ids })) }));
}

/** The stage (1280 x 800) fitted into the area x0..x0+W, 0..H: scale s (<= 1.6), and the stage's top-left (ox, oy), centred. */
export function stageFit(W, H, x0 = 0) {
  const s = Math.max(0.3, Math.min(1.6, W / STAGE.w, H / STAGE.h));
  return { s, ox: Math.round(x0 + (W - STAGE.w * s) / 2), oy: Math.round((H - STAGE.h * s) / 2) };
}

// Star places on the stage, chosen round the hologram so labels (to the right, above) stay clear of the comm window (560..1040 x 150..272),
// the status panel (14..354 x 328..542), the dock (14..290 x 652..) and the dialog (724.. x 646..).
export const SLOTS = [[430, 170], [1090, 190], [1090, 400], [480, 545], [900, 560], [250, 270], [700, 100], [810, 460], [380, 440], [600, 470],
  [1180, 300], [140, 160], [960, 330], [300, 600], [1000, 110], [520, 360]];
/** n star places: the slots first, then (more than 16) a ring of small extra places round the centre. */
export function starPlaces(n) {
  const out = SLOTS.slice(0, Math.min(n, SLOTS.length)).map(([x, y]) => ({ x, y }));
  for (let i = out.length; i < n; i++) { const k = i - SLOTS.length, a = (k * 137.5 * Math.PI) / 180, r = 150 + (k % 4) * 40; out.push({ x: Math.round(CENTRE.x + r * 1.6 * Math.cos(a)), y: Math.round(CENTRE.y + r * 0.7 * Math.sin(a)) }); }
  return out;
}

/** The orbit (ellipse radii) of tab ti of n tabs: from 230 x 70 out, spread so the outermost stays within 560 x 250. */
export function orbitR(ti, n) {
  const step = n <= 1 ? 0 : Math.min(150, 330 / (n - 1));
  return [230 + ti * step, 70 + ti * step * 0.3];
}

/** Where planet k of m on orbit ti of n sits at time t (seconds): { x, y, front } (front: the lower half, drawn over the sun). */
export function planetPlace(ti, n, k, m, t) {
  const [rx, ry] = orbitR(ti, n), ang = (k / Math.max(1, m)) * Math.PI * 2 + t * (ti % 2 ? -0.05 : 0.07) + ti * 0.7 + 0.6;
  const y = CENTRE.y + ry * Math.sin(ang);
  return { x: Math.round((CENTRE.x + rx * Math.cos(ang)) * 10) / 10, y: Math.round(y * 10) / 10, front: y >= CENTRE.y };
}

/** The text shown `ms` after typing began: two characters every 26 ms (characters, not UTF-16 units). */
export const TYPE_MS = 13;
export function typed(text, ms) {
  const ch = [...String(text ?? "")], n = Math.max(0, Math.floor(Math.max(0, ms) / TYPE_MS));
  return { text: ch.slice(0, n).join(""), done: n >= ch.length };
}

// ---- animation curves (p = elapsed / duration, any number; all return values in 0..1)
export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const easeOut = (p) => { const q = clamp01(p); return 1 - (1 - q) ** 3; };
/** A panel materializing: a bright line opens across (width), then down (height), then flickers. { w, h, o } */
export function matCurve(p) {
  const w = easeOut(p / 0.35), h = p < 0.3 ? 0 : easeOut((p - 0.3) / 0.4);
  const o = p <= 0 ? 0 : p < 0.72 ? 1 : p < 0.78 ? 0.45 : p < 0.84 ? 1 : p < 0.9 ? 0.7 : 1;
  return { w, h, o };
}
/** A popup opening: a line grows across (0..0.45), then the box opens down (0.45..1). { w, h } */
export function popCurve(p) { return { w: easeOut(p / 0.45), h: p < 0.45 ? 0 : easeOut((p - 0.45) / 0.55) }; }
/** Warp: the old view goes (0..0.5), the flash (0.5..0.75), the new view comes (0.55..1). */
export function warpCurve(p) {
  return { out: clamp01(1 - p / 0.45), streak: p < 0.85 ? clamp01(p / 0.3) * (1 - clamp01((p - 0.55) / 0.3)) : 0, scale: 0.4 + 2 * clamp01(p / 0.7) ** 2,
    flash: p < 0.45 ? 0 : p < 0.55 ? (p - 0.45) / 0.1 : clamp01(1 - (p - 0.55) / 0.25), into: clamp01((p - 0.55) / 0.45 + 1e-9) };
}

/** The orbits' long radii of one system at tilt T: A1 = the room sideways, A2 = half the room up and down (the height of an orbit is a * T),
 *  R = the planet's radius (fixed: turning the view never resizes a planet). nr orbits, innermost first. */
/** 2026-12-12 (user, W4) satellites share orbits: inner orbits hold 2, then 3, then 4 each; the next orbit takes the rest. list -> [[...], ...] in order. */
export const ORBIT_CAP = [2, 3, 4];
export function orbitGroups(list) { const out = []; for (let i = 0, k = 0; i < list.length; k++) { const c = ORBIT_CAP[Math.min(k, ORBIT_CAP.length - 1)]; out.push(list.slice(i, i + c)); i += c; } return out; }
export function ringsAr(A1, A2, R, nr, T) {
  const aMax = Math.max(60, Math.min(A1, A2 / Math.max(0.05, T))), aMin = Math.min(aMax, R * 1.75);
  return Array.from({ length: Math.max(0, nr) }, (_, k) => (nr <= 1 ? aMin + (aMax - aMin) * 0.85 : aMin + ((aMax - aMin) * k) / (nr - 1)));
}
/** The warp's dark veil: up to fully covered at the switch (the views change unseen), then away. */
export function warpVeil(p) { const sm = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }; return p < 0.5 ? sm(0.12, 0.46, p) : 1 - sm(0.56, 1, p); }

/** The systems in the person's order (shared "hansol.mzOrder": keys); keys not in it keep their place after the ordered ones. */
export function orderSystems(systems, order) {
  const at = new Map((order ?? []).map((k, i) => [k, i]));
  return [...(systems ?? [])].map((s, i) => ({ s, i })).sort((p, q) => (at.get(p.s.key) ?? 1e6 + p.i) - (at.get(q.s.key) ?? 1e6 + q.i)).map((x) => x.s);
}
/** keys with the one at `from` moved to `to` (both clamped). */
export function moveOrder(keys, from, to) {
  const out = [...(keys ?? [])]; if (!out.length) return out;
  const f = Math.max(0, Math.min(out.length - 1, from)), t = Math.max(0, Math.min(out.length - 1, to));
  out.splice(t, 0, ...out.splice(f, 1)); return out;
}
/** The warp's star streaks at p (0..1) round (ox, oy), reach R: [[x0, y0], [x1, y1]] each. inward: they fall back to the centre (leaving a system). */
export function warpLines(p, n, ox, oy, R, inward = false) {
  const q = clamp01(inward ? 1 - p : p), out = [];
  const travel = Math.expm1(2.6 * q) / Math.expm1(2.6);
  for (let i = 0; i < n; i++) {
    const f = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
    const a = i * 2.39996 + f * 0.3 + q * (0.64 - 0.46 * f);
    const head = 12 + f * R * 0.46 + R * 1.7 * travel * (0.55 + 0.45 * f);
    const tail = Math.max(6 + f * 20, head - (4 + R * 0.52 * travel));
    if (tail > R * 1.5) continue;
    const b = a - 0.22 * travel;
    out.push([[ox + Math.cos(b) * tail, oy + Math.sin(b) * tail], [ox + Math.cos(a) * head, oy + Math.sin(a) * head]]);
  }
  return out;
}

/** The approvals waiting (blocked), oldest first. */
export const mailList = (list) => (list ?? []).filter((a) => a.status === "blocked").sort((a, b) => (a.since ?? 0) - (b.since ?? 0) || (String(a.id) < String(b.id) ? -1 : 1));

/** A folded work space of AGENT STATUS in short: the states there are ([key, how many]), and the agent whose work matters most now (a decision waiting > at work > the latest report > its shell running; null: all idle). */
const FOLD_STATES = ["blocked", "working", "done", "shell", "idle"];
export function foldSummary(rows) {
  const counts = FOLD_STATES.map((k) => [k, rows.filter((r) => r.st === k).length]).filter(([, n]) => n), key = counts[0]?.[0];
  const top = !key || key === "idle" ? null : rows.filter((r) => r.st === key).sort((a, b) => (key !== "done" && !!b.flag - !!a.flag) || (key === "blocked" ? a.since - b.since : b.since - a.since))[0]; // (of several: the flagship, then the one waiting longest / the latest)
  return { counts, top };
}
/** Counts per state; stateKey(a) gives "shell" for a shell. */
export function stateCounts(list, stateKey = () => "") {
  const c = Object.fromEntries(STATES.map((k) => [k, 0]));
  for (const a of list ?? []) c[mossState(a.status, stateKey(a))]++;
  return c;
}

/**
 * What changed since the last look: prev = Map id -> status (null the first time: nothing is news then).
 * Returns { next: the new map, news: [{ kind: "ask" | "done", id }] } — "ask": became blocked, "done": became done.
 */
export function newsSince(prev, list) {
  const next = new Map((list ?? []).map((a) => [a.id, a.status])), news = [];
  if (prev) for (const a of list ?? []) {
    const was = prev.get(a.id);
    if (a.status === "blocked" && was !== "blocked") news.push({ kind: "ask", id: a.id });
    else if (a.status === "done" && was !== undefined && was !== "done") news.push({ kind: "done", id: a.id });
  }
  return { next, news };
}

/** A line cut to n characters with "…" (characters, not UTF-16 units). */
export const cut = (s, n) => { const c = [...String(s ?? "")]; return c.length > n ? c.slice(0, n - 1).join("") + "…" : c.join(""); };
// 2026-12-15 (user) what the pointer shows over a thing (tooltip): two short lines at most, in widths of a Korean letter: what it is (its name, its state), then the one thing a press does.
export const TIP_W = 24;
export const tipW = (s) => [...String(s)].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2e80 ? 1 : ch === " " ? 0.32 : 0.6), 0);
const tipLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim(), tipFit = (list, w) => { let n = 0, i = 0; while (i < list.length && (n += tipW(list[i])) <= w) i++; return i; };
const tipCut = (s, w) => { const t = tipLine(s), c = [...t]; return tipW(t) <= w ? t : c.slice(0, tipFit(c, w - tipW("…"))).join("").trimEnd() + "…"; };
/** Its lines, each cut to fit. A line may be [name, state, ...]: then only the name is cut. */
export const tipText = (...lines) => lines.flatMap((l) => (Array.isArray(l) ? [l] : String(l ?? "").split("\n")))
  .map((l) => { if (!Array.isArray(l)) return tipCut(l, TIP_W); const rest = l.slice(1).map(tipLine).filter(Boolean).map((t) => " · " + t).join(""); return tipCut(tipCut(l[0], Math.max(6, TIP_W - tipW(rest))) + rest, TIP_W); }).filter(Boolean).slice(0, 2).join("\n");
/** A path or an address on one line: its end stays, the middle goes. */
export const tipPath = (p, w = TIP_W) => { const t = tipLine(p), c = [...t]; if (tipW(t) <= w) return t; const head = c.slice(0, tipFit(c, w / 4)), room = w - tipW(head.join("") + "…"), back = [...c].reverse(); return head.join("") + "…" + back.slice(0, tipFit(back, room)).reverse().join(""); };
/** A text cut where it stands, shown over two lines. */
export const tipFull = (s) => { const t = tipLine(s); if (tipW(t) <= TIP_W) return t; const c = [...t], i = tipFit(c, TIP_W), sp = c.slice(0, i + 1).lastIndexOf(" "), at = sp > i / 2 ? sp : i; return tipText(c.slice(0, at).join(""), c.slice(at).join("")); };
/** "HH:MM" of a Date. */
export const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// The boot lines (blink in one by one), original text.
export const BOOT_LINES = (stars, units) => ["MOSSES OPERATING SYSTEM  V1.5", "HERDR CORE LINK ............ OK", `SCAN AGENT CLUSTER ......... ${stars} STARS / ${units} UNITS`, "MAIL SERVER ................ ONLINE", "WELCOME ABOARD."];
export const BOOT_MS = 3000;

// ---- 2026-11-27 the cluster in 3D (OVERVIEW): each work space a star at P = [X, Y, Z] (Y up, Z toward the viewer at yaw 0), not a grid.
// A drag on the empty floor turns the whole cluster: yaw round Y; T = the tilt (the sine of the view's elevation, as the orbits use it).
/** Star i of n's home: on one ring round the carrier (메인시스템) on the floor (Y = 0), at equal angles; i = 0 in front of it (below on the screen),
 *  a half step for 4, 8, 12 (the corners). 2026-12-12 user: the carrier in the middle, the work spaces round it, laid out by a rule (no golden angle, no hash). */
export function clusterHome(i, n) {
  const a = Math.PI / 2 + ((i + (n % 4 === 0 ? 0.5 : 0)) * 2 * Math.PI) / Math.max(1, n);
  return [Math.cos(a), 0, Math.sin(a)];
}
/** P seen at yaw / T: h across, v down (screen), d toward the viewer; z: P's depth on the turned floor (kept when a star is moved). */
export function clusterView(P, yaw, T) {
  const [X, Y, Z] = P, c = Math.sqrt(1 - T * T), cs = Math.cos(yaw), sn = Math.sin(yaw), h = X * cs + Z * sn, z = -X * sn + Z * cs;
  return { h, v: -Y * c + z * T, d: z * c + Y * T, z };
}
/** The star seen at (h, v) with floor depth z: clusterView's inverse. */
export function clusterPoint(h, v, z, yaw, T) {
  const c = Math.sqrt(1 - T * T), cs = Math.cos(yaw), sn = Math.sin(yaw);
  return [h * cs - z * sn, (z * T - v) / c, h * sn + z * cs];
}
/** 2026-12-12 a cache that drops its least used entry when over max (it was cleared whole: keys made while dragging - orbit lines at every planet place -
 * filled it in seconds, and the next draw rebuilt every path at once, the carrier's ~45 first, over the App's render limit: "interrupted"). */
export function cacheGet(map, key, make, max) { let v = map.get(key); if (v !== undefined) { map.delete(key); map.set(key, v); return v; }
  v = make(); map.set(key, v); if (map.size > max) map.delete(map.keys().next().value); return v; }
export const STATION_W = 120, STATION_H = 120; // 2026-12-12 (user) a star without its ring: a square box (was 200 x 96)
// 2026-12-15 (user: a little larger): 1.3 and 0.85, were 1.06 and 0.69. Narrow: a scene whose title row has no room for it in a system (it is 72 px there at any scale, so the limit stays where it was).
export const carrierNarrow = (pw) => pw < 822, carrierK = (pw) => (carrierNarrow(pw) ? 0.85 : 1.3);
/** 2026-12-12 the carrier dims where it lies over a name plate (scene-local x, y, w, h vs plates { lx, ly, lw, lh }): it stays on top, the text under it shows through. */
export const overPlate = (x, y, w, h, plates) => [...(plates ?? [])].some((p) => x < p.lx + p.lw && x + w > p.lx && y < p.ly + p.lh && y + h > p.ly);
export const carrierBox = (pw) => { const k = carrierK(pw); return [Math.round(STATION_W * k), Math.round(STATION_H * k)]; }; // the carrier (메인시스템, mz-carrier-art.js): its scale in a scene pw wide (narrow: smaller), its box (clusterRooms keeps the systems off it)
const CORE = 0.88, GAP = 12; // rooms keep GAP apart; only their empty rims (the orbits' far ends, 12%) may meet
const clash = (a, b) => ((a.w * a.k + b.w * b.k) / 2 + GAP - Math.abs(a.cx - b.cx) > 0.5) && ((a.h * a.k + b.h * b.k) / 2 + GAP - Math.abs(a.cy - b.cy) > 0.5);
const RING_Q = [0.45, 0.6, 0.75, 0.9, 1.1, 1.4, 1.8, 2.4], FITS = new Map(); // the ring's height / width tried: the scene's shape picks one
/** The ring of n homes in a W x H scene: the largest scale f (1 unless they cannot all fit), then the smallest ring (rx, ry px) that keeps the rooms and the
 *  carrier's box (hub [w, h], at the ring's centre) apart; (sx, sy): the centre's offset from the scene's, so the whole group sits in the middle. */
function ringFit(n, W, H, sizes, hub) {
  const key = JSON.stringify([n, W, H, sizes, hub]); if (FITS.has(key)) return FITS.get(key);
  const U = Array.from({ length: n }, (_, i) => clusterHome(i, n)), hb = hub ? { cx: 0, cy: 0, w: hub[0], h: hub[1], k: 1 } : null;
  // the smallest rx keeping two places L apart along one axis, their gap there being d * rx + b (0: always; Infinity: never)
  const need = (d, b, L) => (Math.abs(b) >= L ? 0 : Math.abs(d) < 1e-9 ? Infinity : (L + Math.abs(b)) / Math.abs(d));
  const level = (f) => { let best = null;
  for (const q of RING_Q) { // (worked out, not tried step by step: it runs inside a frame)
    const box = U.map(([u, , v], i) => ({ u, v: v * q, ax: (sizes[i][2] ?? 0) * f, ay: (sizes[i][3] ?? 0) * f, w: sizes[i][0] * f, h: sizes[i][1] * f })), all = hb ? [...box, { u: 0, v: 0, ax: 0, ay: 0, w: hb.w / CORE, h: hb.h / CORE }] : box;
    let rx = 4;
    for (let i = 0; i < box.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j];
      rx = Math.max(rx, Math.min(need(a.u - b.u, b.ax - a.ax, ((a.w + b.w) * CORE) / 2 + GAP), need(a.v - b.v, b.ay - a.ay, ((a.h + b.h) * CORE) / 2 + GAP))); }
    if (!Number.isFinite(rx)) continue;
    rx = Math.ceil(rx);
    const ry = rx * q, rooms = box.map((o) => ({ cx: o.u * rx - o.ax, cy: o.v * rx - o.ay, w: o.w, h: o.h }));
    const x0 = Math.min(hb ? -hb.w / 2 : 0, ...rooms.map((o) => o.cx - o.w / 2)), x1 = Math.max(hb ? hb.w / 2 : 0, ...rooms.map((o) => o.cx + o.w / 2));
    const y0 = Math.min(hb ? -hb.h / 2 : 0, ...rooms.map((o) => o.cy - o.h / 2)), y1 = Math.max(hb ? hb.h / 2 : 0, ...rooms.map((o) => o.cy + o.h / 2));
    if (ry > H || x1 - x0 > W || y1 - y0 > H) continue;
    const area = (x1 - x0) * (y1 - y0);
    if (!best || area < best.area) best = { f, rx, ry, area, sx: -(x0 + x1) / 2, sy: -(y0 + y1) / 2 };
  }
  return best; };
  let best = level(1);
  if (!best) { let lo = 1, hi = 20; // the scale 0.94^k: the smallest k that fits, halving the steps (a smaller scale fits more easily)
    while (lo < hi) { const k = (lo + hi) >> 1, b = level(0.94 ** k); if (b) { best = b; hi = k; } else lo = k + 1; }
    best = level(0.94 ** lo) ?? best; }
  const col = colFit(n, W, H, sizes, hb); if (col && (!best || col.f > best.f)) best = col; // (the ring unless the column shrinks less)
  best ??= { f: 0.3, rx: W / 3, ry: H / 3, sx: 0, sy: 0 }; // (none fits even small: the rooms are pushed apart below)
  if (FITS.size > 64) FITS.clear();
  FITS.set(key, best);
  return best;
}
/** The other shape (2026-12-12, a tall narrow scene, where a ring puts two rooms side by side): one column through the carrier, the planets one above another,
 *  i = 0 just below it, 1 just above, then on outwards in turn, GAP apart. The largest scale f that fits, its homes' depths (colZ, in units of rx = ry = U px). */
function colFit(n, W, H, sizes, hb) {
  for (let f = 1; f > 0.3; f *= 0.94) {
    if (sizes.some((s) => s[0] * f > W)) continue;
    const prev = [{ y: 0, half: hb ? hb.h / 2 : 0 }, { y: 0, half: hb ? hb.h / 2 : 0 }], cy = []; // the last room below / above the carrier
    for (let i = 0; i < n; i++) { const s = i % 2, p = prev[s], half = (sizes[i][1] * f * CORE) / 2, c = p.y + (s ? -1 : 1) * (p.half + half + GAP); cy.push(c); prev[s] = { y: c, half }; }
    const rooms = cy.map((c, i) => ({ cx: -(sizes[i][2] ?? 0) * f, cy: c, w: sizes[i][0] * f, h: sizes[i][1] * f }));
    const x0 = Math.min(hb ? -hb.w / 2 : 0, ...rooms.map((o) => o.cx - o.w / 2)), x1 = Math.max(hb ? hb.w / 2 : 0, ...rooms.map((o) => o.cx + o.w / 2));
    const y0 = Math.min(hb ? -hb.h / 2 : 0, ...rooms.map((o) => o.cy - o.h / 2)), y1 = Math.max(hb ? hb.h / 2 : 0, ...rooms.map((o) => o.cy + o.h / 2));
    if (x1 - x0 > W || y1 - y0 > H) continue;
    const z = cy.map((c, i) => c + (sizes[i][3] ?? 0) * f), U = Math.max(1, ...z.map(Math.abs));
    return { f, rx: U, ry: U, shape: "col", colZ: z.map((v) => v / U), area: (x1 - x0) * (y1 - y0), sx: -(x0 + x1) / 2, sy: -(y0 + y1) / 2 };
  }
  return null;
}
const PLANET_RADIUS = 42.5; // CL.R in mosses.js, before scaling.
/** The rooms of stars Ps at yaw / T in a W x H scene round the carrier. sizes[i] = [w, h, ax, ay]: what system i draws at full size, and its planet's offset
 *  from the box's centre (the planet is what sits on the ring). hub = the carrier's box [w, h] (none: no carrier), kept clear.
 *  Ps[i] null: its home in the shape the scene takes (the ring, or the column: ringFit).
 *  Only the automatic layout reserves the carrier's home.
 *  -> [{ x, y, w, h, f, d }] (top left, size, f = the scale, d = depth -1 far .. 1 near), .carrier = [x, y]: the ring's centre, the carrier's home, .shape ("ring" | "col").
 *  Manual placements keep the automatic scale and avoid only other planet discs. */
export function clusterRooms(Ps, yaw, T, W, H, sizes, hub = null) {
  if (!Ps.length) return Object.assign([], { carrier: [W / 2, H / 2] });
  const R = ringFit(Ps.length, W, H, sizes, hub), cx = W / 2 + R.sx, cy = H / 2 + R.sy, base = Ps.map((_, i) => clusterView(homeOf(R, i, Ps.length), yaw, T)), Bd = Math.max(1e-3, ...base.map((q) => Math.abs(q.d)));
  const fixed = hub ? { cx, cy, w: hub[0], h: hub[1], k: 1 } : null;
  const keep = (o) => { o.cx = o.w >= W ? W / 2 : Math.max(o.w / 2, Math.min(W - o.w / 2, o.cx)); o.cy = o.h >= H ? H / 2 : Math.max(o.h / 2, Math.min(H - o.h / 2, o.cy)); };
  let out = [];
  for (let shrink = R.f; ; shrink *= 0.94) { // rooms that cannot all be pushed apart are made a little smaller, and pushed again (down to 0.3; at least once)
    out = base.map((q, i) => ({ cx: cx + q.h * R.rx - (sizes[i][2] ?? 0) * shrink, cy: cy + (q.v / T) * R.ry - (sizes[i][3] ?? 0) * shrink, w: sizes[i][0] * shrink, h: sizes[i][1] * shrink, f: shrink, d: q.d / Bd, k: CORE }));
    out.forEach(keep);
    const all = fixed ? [...out, fixed] : out;
    let moved = true;
    for (let it = 0; it < 60 && moved; it++) {
      moved = false;
      for (let i = 0; i < out.length; i++) for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j]; if (!clash(a, b)) continue;
        moved = true;
        const ox = (a.w * a.k + b.w * b.k) / 2 + GAP - Math.abs(a.cx - b.cx), oy = (a.h * a.k + b.h * b.k) / 2 + GAP - Math.abs(a.cy - b.cy), ka = b === fixed ? 1 : 0.5;
        const fx = (a.w * a.k + b.w * b.k) + GAP <= W, fy = (a.h * a.k + b.h * b.k) + GAP <= H; // the shorter way apart, but not along an axis with no room for both
        if (fx && (ox < oy || !fy)) { const s = a.cx <= b.cx ? -1 : 1; a.cx += s * ox * ka; b.cx -= s * ox * (1 - ka); }
        else { const s = a.cy <= b.cy ? -1 : 1; a.cy += s * oy * ka; b.cy -= s * oy * (1 - ka); }
      }
      out.forEach(keep);
    }
    if (!moved || shrink * 0.94 <= 0.3) break;
  }
  if (Ps.some((p) => p != null)) {
    const f = out[0].f, gap = 2 * PLANET_RADIUS * f;
    const placed = [];
    const remember = (o, i) => placed.push([o.cx + (sizes[i][2] ?? 0) * f, o.cy + (sizes[i][3] ?? 0) * f]);
    out.forEach((o, i) => { if (Ps[i] == null) remember(o, i); });
    Ps.forEach((p, i) => {
      if (p == null) return;
      const q = clusterView(p, yaw, T), o = out[i], ax = (sizes[i][2] ?? 0) * f, ay = (sizes[i][3] ?? 0) * f;
      o.cx = cx + q.h * R.rx - ax;
      o.cy = cy + (q.v / T) * R.ry - ay;
      o.d = Math.max(-1, Math.min(1, q.d / Bd));
      keep(o);
      const x = o.cx + ax, y = o.cy + ay;
      const blocked = (px, py) => placed.some(([a, b]) => Math.hypot(px - a, py - b) < gap - 1e-6);
      if (blocked(x, y)) {
        // Try the radial projection first, then nearby points on the exclusion circles at walls or crowded drops.
        let best = Infinity;
        for (const [a, b] of placed) {
          if (Math.hypot(x - a, y - b) > gap + best) continue;
          for (let j = -1; j < 32; j++) {
            const angle = j < 0 ? Math.atan2(y - b, x - a) : j * Math.PI / 16;
            const px = a + gap * Math.cos(angle), py = b + gap * Math.sin(angle), dist = Math.hypot(px - x, py - y);
            if (dist >= best || blocked(px, py)) continue;
            const candidate = { ...o, cx: px - ax, cy: py - ay };
            keep(candidate);
            if (Math.hypot(candidate.cx + ax - px, candidate.cy + ay - py) > 1e-6) continue;
            best = dist; o.cx = candidate.cx; o.cy = candidate.cy;
          }
        }
      }
      remember(o, i);
    });
  }
  return Object.assign(out.map((o) => ({ x: o.cx - o.w / 2, y: o.cy - o.h / 2, w: o.w, h: o.h, f: o.f, d: o.d })), { carrier: [cx, cy], shape: R.shape ?? "ring" });
}
const homeOf = (R, i, n) => (R.shape === "col" ? [0, 0, R.colZ[i]] : clusterHome(i, n));
/** Star i moved so its room's centre is at (rcx, rcy) on the screen (its depth kept): clusterRooms' mapping undone, the planet held inside the scene. */
export function clusterDrop(Ps, i, rcx, rcy, yaw, T, W, H, sizes, hub = null) {
  const R = ringFit(Ps.length, W, H, sizes, hub), z = clusterView(Ps[i] ?? homeOf(R, i, Ps.length), yaw, T).z;
  const px = Math.max(0, Math.min(W, rcx + (sizes[i][2] ?? 0) * R.f)), py = Math.max(0, Math.min(H, rcy + (sizes[i][3] ?? 0) * R.f));
  return clusterPoint((px - W / 2 - R.sx) / R.rx, ((py - H / 2 - R.sy) / R.ry) * T, z, yaw, T);
}

// ---- 2026-11-27 an agent's work history (shared "hansol.mzHist": [{ at, text, done }], oldest first) without repeats.
// Two texts are the same work when equal or one is the other cut short (the collector cuts long texts and adds "…").
const workKey = (t) => String(t ?? "").replace(/…$/, "").replace(/\s+/g, " ").trim();
export const sameWork = (a, b) => { const x = workKey(a), y = workKey(b); return !!x && !!y && (x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)))); };
/** h with text as its newest entry: an earlier entry of the same work moves to the end (the longer text kept), so the list holds max different works. */
export function pushWork(h, text, at, max = 8) {
  const i = h.findIndex((e) => sameWork(e.text, text)), prev = i >= 0 ? h.splice(i, 1)[0] : null;
  h.push({ at, text: prev && workKey(prev.text).length > workKey(text).length ? prev.text : text });
  while (h.length > max) h.shift();
  return h;
}
/** The n latest different works before the current one (newest first). */
export function pastWork(h, task, n) {
  const out = [];
  for (let i = (h ?? []).length - 1; i >= 0 && out.length < n; i--) { const e = h[i]; if (!sameWork(e.text, task) && !out.some((o) => sameWork(o.text, e.text))) out.push(e); }
  return out;
}

// Source colours for the dark surfaces, shared by the radar, panels and terminal themes.
const darkSurfaces = ({ canvas, panel, raised, border, text, muted }) => ({
  "#050914": canvas, "#060b16": canvas, "#070c18": canvas, "#04121a": canvas,
  "#0a1323": panel, "#0b1526": panel, "#0b1628": panel, "#0c1628": panel,
  "#0c182b": raised, "#101d33": raised, "#132036": raised, "#14233a": raised,
  "#22364f": border, "#e8f0fa": text, "#8fa4bf": muted,
});

// neon: controls and selection; work: the separately labelled working state.
// tone: [hue, saturation multiplier] for remaining navy/blue-grey colours; bg: the tone-matched star field.
export const THEMES = [
  {
    key: "nuxt", label: "Nuxt · 기본", neon: "#00dc82", work: "#7dd3fc", tone: [0, 0], bg: "bg-nuxt.jpg", stars: 0.35, term: "mosses-nuxt", flat: true,
    palette: {
      "#050914": "#0a0a0a", "#060b16": "#0a0a0a", "#070c18": "#0f0f0f",
      "#0a1323": "#111111", "#0b1526": "#111111", "#0b1628": "#111111",
      "#0c1628": "#171717", "#0c182b": "#171717", "#101d33": "#171717", "#132036": "#171717",
      "#14233a": "#171717", "#182b46": "#212121", "#1e3554": "#262626",
      "#22364f": "#262626", "#2b4262": "#404040",
      "#102336": "#091f16", "#123a4c": "#091f16", "#1b3a52": "#083e28", "#04121a": "#171717",
      "#5d718c": "#737373", "#8fa4bf": "#a1a1a1", "#e8f0fa": "#e5e5e5", "#f2f7fd": "#ffffff",
    },
  },
  {
    key: "linear", label: "Linear", neon: "#828fff", work: "#7dd3fc", tone: [235, 0.2], bg: "bg-linear.jpg", stars: 0.4, term: "mosses-linear", flat: true,
    palette: darkSurfaces({ canvas: "#010102", panel: "#0f1011", raised: "#18191a", border: "#34343a", text: "#f7f8f8", muted: "#8a8f98" }),
  },
  {
    key: "langchain", label: "LangChain", neon: "#7fc8ff", work: "#36d9da", tone: [217, 0.65], bg: "bg-langchain.jpg", stars: 0.55, term: "mosses-langchain", flat: true,
    palette: darkSurfaces({ canvas: "#030710", panel: "#0d1322", raised: "#161f34", border: "#262c36", text: "#cce9ff", muted: "#9a9c9f" }),
  },
  {
    key: "sentry", label: "Sentry", neon: "#c2ef4e", work: "#7dd3fc", tone: [267, 0.72], bg: "bg-sentry.jpg", stars: 0.48, term: "mosses-sentry", flat: true,
    palette: darkSurfaces({ canvas: "#150f23", panel: "#1f1633", raised: "#29203e", border: "#362d59", text: "#ffffff", muted: "#bdb8c0" }),
  },
  {
    key: "storybook", label: "Storybook", neon: "#ff4785", work: "#7dd3fc", tone: [232, 0.7], bg: "bg-storybook.jpg", stars: 0.5, term: "mosses-storybook", flat: true,
    palette: darkSurfaces({ canvas: "#020617", panel: "#0d1026", raised: "#1e293b", border: "#252840", text: "#ffffff", muted: "#94a3b8" }),
  },
  {
    key: "raycast", label: "Raycast", neon: "#ffffff", work: "#7dd3fc", tone: [0, 0], bg: "bg-raycast.jpg", stars: 0.3, term: "mosses-raycast", flat: true,
    palette: darkSurfaces({ canvas: "#07080a", panel: "#0d0d0d", raised: "#121212", border: "#242728", text: "#f4f4f6", muted: "#9c9c9d" }),
  },
];
export const themeFor = (key) => THEMES.find((t) => t.key === key) ?? THEMES[0];
// A colour moved into the theme's tone: navy / blue-grey (hue 200-235) to the theme's hue, cyan (165-200, saturated) to the accent's hue.
// Other colours (the states' amber, rose, green, violet) stay. Pure: (hex "#rrggbb[aa]", theme) -> hex.
export function toneOf(hex, t) {
  if (!t?.tone || typeof hex !== "string" || !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(hex)) return hex;
  const override = t.palette?.[hex.slice(0, 7).toLowerCase()];
  if (override) return override + hex.slice(7);
  const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(...n), mn = Math.min(...n), l = (mx + mn) / 2, d = mx - mn;
  if (d < 0.02) return hex; // grey
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; h = (h * 60 + 360) % 360;
  let H2, S2;
  let L2 = l;
  if (h >= 200 && h <= 235) { H2 = t.tone[0]; S2 = Math.min(1, s * t.tone[1]); if (s < 0.6 && l > 0.3 && l < 0.86) L2 = Math.min(0.93, l + (t.lift ?? 0)); } // lift: text and lines brighter over a patterned backdrop
  else if (h >= 165 && h < 200 && s > 0.35) { const accentHue = hueOf(t.neon); H2 = accentHue ?? 0; S2 = accentHue === null ? 0 : s; }
  else return hex;
  const c = (1 - Math.abs(2 * L2 - 1)) * S2, x = c * (1 - Math.abs(((H2 / 60) % 2) - 1)), m = L2 - c / 2, k = Math.floor(H2 / 60) % 6;
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k];
  return "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(1, v + m)) * 255).toString(16).padStart(2, "0")).join("") + hex.slice(7);
}
const hueOf = (hex) => { const n = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(...n), d = mx - Math.min(...n);
  if (!d) return null; const h = mx === n[0] ? ((n[1] - n[2]) / d) % 6 : mx === n[1] ? (n[2] - n[0]) / d + 2 : (n[0] - n[1]) / d + 4; return (h * 60 + 360) % 360; };

// 2026-12-15 (a fourth tab, REPORT): what the top band (mosses.js mzBand) leaves out as it gets narrow, so the state counts never run into what is right of them: first its slogan, then a long
// work space's name is cut shorter, then the words beside the counts, last the "Linked" text and the strokes between the tabs. Widths are reckoned (capitals 0.68 of the size: the counts measured on the screen, hansol.chipw).
const BAND_FITS = [{ slogan: true, words: true }, { words: true }, { words: true, title: 110 }, { slogan: true }, {}, { title: 110 }, { title: 70, link: false }].map((f) => ({ slogan: false, words: false, title: 200, link: true, ...f }));
/** The band's width with fit f. system: the entered work space's name (null: the cluster); chips: [word, count, caret]; sw, win: the view switch and the window's buttons are in it. */
export function bandNeed(f, { system = null, nRep = 0, chips = [], linked = "00", sw = false, win = false }) {
  const tw = (s, size) => [...String(s)].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e80 ? size : ch === " " ? size * 0.32 : size * 0.68), 0), tab = (s, n = 0) => 24 + Math.min(f.title, tw(s, 11)) + (n ? 5 + tw(n, 11) : 0);
  const tabs = 8 + tab("CLUSTER") + tab(system == null ? "SYSTEM" : `SYSTEM · ${system}`) + tab("MAIN") + tab("REPORT", nRep) + (f.link ? 3 * 7 + 6 * 2 : 3 * 2);
  const counts = chips.reduce((n, [word, count, caret]) => n + 31 + tw(count, 13) + (f.words ? 7 + tw(word, 11) : 0) + (caret ? 17 : 0), 0) + 6 * Math.max(0, chips.length - 1);
  const parts = [22, tw("MOSSES", 15), ...(f.slogan ? [tw("Spatial Workspace", 10.5)] : []), tabs, 1, counts, 6 + (f.link ? 6 + tw(`Linked · ${linked}`, 10.5) : 0), ...(sw ? [143] : []), 32 + tw("Color", 10.5), 40, ...(win ? [124] : [])];
  return 54 + parts.reduce((a, b) => a + b, 0) + 12 * (parts.length - 1);
}
/** The fit for a band w wide (the words from 1500, the slogan from 1250 at most, as before); the last one when none is narrow enough. Always the same object for the same fit. */
export const bandFit = (w, o) => BAND_FITS.filter((f) => !(f.words && w < 1500) && !(f.slogan && w < 1250)).find((f) => bandNeed(f, o) <= w) ?? BAND_FITS.at(-1);
