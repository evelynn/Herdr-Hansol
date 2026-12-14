// node --test hansol/tests/cluster_layout.test.mjs   (MOSSES OVERVIEW: the work spaces round the carrier, mosses-model.js)
import test from "node:test";
import assert from "node:assert/strict";
import { clusterHome, clusterView, clusterPoint, clusterRooms, clusterDrop, carrierBox, overPlate } from "../mods/hansol/mosses-model.js";

const SZ = [620, 224, -136, 18], sizes = (n) => Array.from({ length: n }, () => SZ); // a system's box at full size and its planet's offset (mosses.js clusterSize, 2 plates)
const HUB = (W) => carrierBox(W), T = 0.42; // the carrier's box in a scene W wide (mosses.js draws it so: narrow scenes a smaller one), the cluster's tilt
const SCENES = [[1440, 940], [1100, 800], [800, 940], [560, 940]]; // the RADAR scene on a 1920 x 1152 window, narrower ones, the review's half screen (peek)
const homes = (n) => Array.from({ length: n }, (_, i) => clusterHome(i, n));
const auto = (n) => Array(n).fill(null); // no place set: each its home in the scene's shape
const core = (r, k = 0.88) => ({ x: r.x + (r.w * (1 - k)) / 2, y: r.y + (r.h * (1 - k)) / 2, w: r.w * k, h: r.h * k }); // rooms may meet at their empty edges
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const hubBox = (R, W) => ({ x: R.carrier[0] - HUB(W)[0] / 2, y: R.carrier[1] - HUB(W)[1] / 2, w: HUB(W)[0], h: HUB(W)[1] });
const planet = (r) => [r.x + r.w / 2 + SZ[2] * r.f, r.y + r.h / 2 + SZ[3] * r.f];

test("clusterPoint undoes clusterView", () => {
  for (const P of [[0.3, -0.5, 0.2], [-0.9, 0.1, -0.4]]) for (const yaw of [0, 1.1, -2.5]) for (const t of [0.12, 0.42, 0.9]) {
    const q = clusterView(P, yaw, t); clusterPoint(q.h, q.v, q.z, yaw, t).forEach((x, k) => assert.ok(Math.abs(x - P[k]) < 1e-9));
  }
});

test("homes: one ring on the floor, equal angles, the first in front", () => {
  for (let n = 1; n <= 12; n++) {
    const H = homes(n), ang = H.map(([x, , z]) => Math.atan2(z, x));
    H.forEach(([x, y, z]) => { assert.equal(y, 0); assert.ok(Math.abs(Math.hypot(x, z) - 1) < 1e-9); });
    for (let i = 1; i < n; i++) assert.ok(Math.abs((((ang[i] - ang[i - 1]) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - (2 * Math.PI) / n) < 1e-9, n + " equal steps");
    if (n % 4) assert.ok(Math.abs(ang[0] - Math.PI / 2) < 1e-9, n + ": the first below the carrier");
  }
  assert.deepEqual(clusterHome(2, 5), clusterHome(2, 5, "another key")); // no hash: the same place whatever the name
});

test("rooms (1..12 spaces, four scenes): on the screen, apart, clear of the carrier; the planets on one ellipse round it, or in one column through it", () => {
  for (const [W, H] of SCENES) for (let n = 1; n <= 12; n++) {
    const R = clusterRooms(auto(n), 0, T, W, H, sizes(n), HUB(W)), tag = n + " in " + W + "x" + H;
    for (const r of R) { assert.ok(r.x >= -0.5 && r.y >= -0.5 && r.x + r.w <= W + 0.5 && r.y + r.h <= H + 0.5, tag + " off screen"); assert.ok(r.f >= 0.3 - 1e-9 && r.f <= 1); assert.ok(overlap(core(r, 1), hubBox(R, W)) === 0 || overlap(core(r), hubBox(R, W)) === 0, tag + " covers the carrier"); }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(overlap(core(R[i]), core(R[j])) === 0, tag + ": rooms " + i + "," + j + " overlap");
    const [cx, cy] = R.carrier, pts = R.map(planet), U = homes(n), sx = [], sy = []; // planet - carrier = (rx cos a, ry sin a): one rx, one ry
    if (R[0].f <= 0.3 + 1e-9) continue; // nothing fits even at the smallest scale (12 in 800 x 940): apart and on the screen only (checked above)
    if (R.shape === "col") { pts.forEach(([x, y], i) => { assert.ok(Math.abs(x - cx) < 1, tag + ": not one column"); assert.ok(i % 2 ? y < cy : y > cy, tag + ": " + i + " on the wrong side"); }); continue; }
    pts.forEach(([x, y], i) => { if (Math.abs(U[i][0]) > 0.2) sx.push((x - cx) / U[i][0]); if (Math.abs(U[i][2]) > 0.2) sy.push((y - cy) / U[i][2]); });
    for (const s of [sx, sy]) if (s.length > 1) assert.ok(Math.max(...s) - Math.min(...s) < 1, tag + ": not one ring " + s.map(Math.round));
  }
});

test("full size up to 4 spaces in the big scene; the group in the middle", () => {
  const [W, H] = SCENES[0];
  for (let n = 1; n <= 4; n++) { const R = clusterRooms(auto(n), 0, T, W, H, sizes(n), HUB(W)); assert.ok(R.every((r) => r.f === 1), n + " shrunk"); assert.equal(R.shape, "ring");
    const x0 = Math.min(...R.map((r) => r.x), R.carrier[0] - HUB(W)[0] / 2), x1 = Math.max(...R.map((r) => r.x + r.w), R.carrier[0] + HUB(W)[0] / 2);
    assert.ok(Math.abs((x0 + x1) / 2 - W / 2) < 1, n + " not centred"); }
});

test("the ring is as small as keeps them apart (not spread over the scene)", () => {
  const [W, H] = SCENES[0];
  for (let n = 2; n <= 4; n++) { const R = clusterRooms(auto(n), 0, T, W, H, sizes(n), HUB(W)), pts = R.map(planet);
    const gap = Math.min(...pts.flatMap((p, i) => pts.slice(i + 1).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
    assert.ok(gap < 700, n + ": nearest planets " + Math.round(gap) + " px apart"); }
});

test("turning moves the stars and keeps them apart", () => {
  const Ps = homes(3), a = clusterRooms(Ps, 0, T, 1400, 900, sizes(3), HUB(1400)), b = clusterRooms(Ps, 1.2, T, 1400, 900, sizes(3), HUB(1400));
  assert.ok(a.some((r, i) => Math.abs(r.x - b[i].x) > 40), "a turn moves the rooms");
  for (const yaw of [0.7, 1.6, -2]) { const R = clusterRooms(homes(6), yaw, T, 1440, 940, sizes(6), HUB(1440));
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) assert.ok(overlap(core(R[i]), core(R[j])) === 0); }
});

test("clusterDrop: a star lands where it is let go, the others stay; never on the carrier", () => {
  const [W, H] = SCENES[0], Ps = auto(3), R = clusterRooms(Ps, 0, T, W, H, sizes(3), HUB(W)), r = R[1], free = (c) => R.every((q, i) => i === 1 || overlap(core(q), core({ x: c[0] - r.w / 2, y: c[1] - r.h / 2, w: r.w, h: r.h })) === 0) && overlap(core({ x: c[0] - r.w / 2, y: c[1] - r.h / 2, w: r.w, h: r.h }), hubBox(R, W)) === 0;
  const to = [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => [r.w / 2 + 4 + a * (W - r.w - 8), r.h / 2 + 4 + b * (H - r.h - 8)]).find(free); // (the ring is tight: a free place off it)
  assert.ok(to, "a free place");
  const P = clusterDrop(Ps, 1, ...to, 0, T, W, H, sizes(3), HUB(W)), R2 = clusterRooms(Ps.map((q, i) => (i === 1 ? P : q)), 0, T, W, H, sizes(3), HUB(W));
  assert.ok(Math.hypot(R2[1].x + R2[1].w / 2 - to[0], R2[1].y + R2[1].h / 2 - to[1]) < 40, "near the drop point");
  R2.forEach((q, i) => { if (i !== 1) assert.ok(Math.hypot(q.x - R[i].x, q.y - R[i].y) < 1, "room " + i + " moved"); });
  const on = clusterDrop(Ps, 0, R.carrier[0] - SZ[2], R.carrier[1] - SZ[3], 0, T, W, H, sizes(3), HUB(W)), R3 = clusterRooms(Ps.map((q, i) => (i === 0 ? on : q)), 0, T, W, H, sizes(3), HUB(W));
  assert.ok(overlap(core(R3[0]), hubBox(R3, W)) === 0, "dropped on the carrier: pushed off it");
  const far = clusterDrop(Ps, 1, 99999, -99999, 0, T, W, H, sizes(3), HUB(W)); assert.ok(far.every(Number.isFinite));
});

test("a narrow tall scene: a column, so the names stay readable (not side by side and small)", () => {
  for (const [W, H] of [[560, 940], [800, 940]]) for (let n = 2; n <= 4; n++) { const R = clusterRooms(auto(n), 0, T, W, H, sizes(n), HUB(W)); // (2: the ring is already one above the other: kept on the tie)
    if (n > 2) assert.equal(R.shape, "col", n + " in " + W); assert.ok(R[0].f >= 0.88, n + " in " + W + ": " + R[0].f.toFixed(2)); }
  const R = clusterRooms(auto(3), 0, T, 560, 940, sizes(3), HUB(560)), P = clusterDrop(auto(3), 2, 300, 120, 0, T, 560, 940, sizes(3), HUB(560)); // a drop in the column's units lands there too
  const R2 = clusterRooms([null, null, P], 0, T, 560, 940, sizes(3), HUB(560)); assert.ok(Math.hypot(R2[2].x + R2[2].w / 2 - 300, R2[2].y + R2[2].h / 2 - 120) < 40 || R2[2].y < R[2].y, "dropped near the top");
});

test("the carrier's place changes no room (2026-12-12 user: it moves freely, over the planets)", () => {
  for (const [W, H] of SCENES) { const Ps = [null, clusterDrop(auto(3), 1, 200, 160, 0, T, W, H, sizes(3), HUB(W)), null], R0 = clusterRooms(Ps, 0, T, W, H, sizes(3), HUB(W));
    for (const at of [[0, 0], [W * 0.3, H * 0.35], [W, H], R0.map((r) => [r.x + r.w / 2, r.y + r.h / 2])[1]]) assert.deepEqual(clusterRooms(Ps, 0, T, W, H, sizes(3), HUB(W), at), R0, W + "x" + H + " at " + at.map(Math.round)); } // (an 8th argument, a carrier place, is not read)
});

test("sizes and scales (report)", () => {
  for (const [W, H] of SCENES) console.log(W + "x" + H, Array.from({ length: 12 }, (_, k) => { const R = clusterRooms(auto(k + 1), 0, T, W, H, sizes(k + 1), HUB(W)); return (k + 1) + ":" + R[0].f.toFixed(2) + (R.shape === "col" ? "c" : ""); }).join(" "));
});

test("the carrier dims only where its box lies over a name plate", () => {
  const pm = new Map([["a", { lx: 100, ly: 50, lw: 120, lh: 22 }]]), plates = () => pm.values(); // (as drawn: m.plates.values())
  assert.equal(overPlate(150, 40, 83, 83, plates()), true); // over the plate
  assert.equal(overPlate(17, 40, 83, 83, plates()), false); // its right edge touches the plate's left (100): not over
  assert.equal(overPlate(150, 72, 83, 83, plates()), false); // just under it
  assert.equal(overPlate(150, 40, 83, 83, undefined), false); // no plates drawn yet
});
