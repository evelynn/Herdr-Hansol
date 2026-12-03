// node --test hansol/tests/meet_walk.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { walkDistances, MeetPart } from "../mods/hansol/meet.js";

// the fill as it was before (string keys), to compare with
function reference(walk, start) {
  const key = ([x, y]) => `${x},${y}`, ok = (x, y) => !!walk[y] && x >= 0 && x < walk[y].length && walk[y][x] === ".";
  const d = new Map([[key(start), 0]]), q = [start];
  for (let i = 0; i < q.length; i++) { const [x, y] = q[i], dd = d.get(key(q[i])); if (dd >= 60) continue;
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = [x + ox, y + oy]; if (d.has(key(n)) || !ok(n[0], n[1])) continue; d.set(key(n), dd + 1); q.push(n); } }
  return (x, y) => d.get(key([x, y])) ?? 999;
}

test("walkDistances gives the same distances as the string-key fill", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 40; round++) {
    const cols = 3 + Math.floor(rnd() * 28), rows = 3 + Math.floor(rnd() * 36);
    const walk = Array.from({ length: rows }, () => Array.from({ length: cols }, () => (rnd() < 0.25 ? "#" : ".")).join(""));
    for (const start of [[0, 0], [cols - 1, rows - 1], [-1, 1], [cols, 1], [Math.floor(cols / 2), Math.floor(rows / 2)]]) {
      const a = walkDistances(walk, start), b = reference(walk, start);
      for (let y = -2; y <= rows + 1; y++) for (let x = -2; x <= cols + 1; x++) assert.equal(a(x, y), b(x, y), `${start} -> ${x},${y}`);
    }
  }
});

test("a try that is cut short is not repeated in every draw", () => {
  const o = Object.create(MeetPart.prototype); let tries = 0;
  const now = Date.now();
  Object.assign(o, { feed: { state: { messages: [] } }, meetSeen: now, meetQueue: [{ from: "a", to: "b", at: now }], meetEvent() { tries++; throw new Error("interrupted"); } });
  const cx = { timer: { after: () => 1 } }, list = [{ id: "a" }, { id: "b" }];
  for (let i = 0; i < 5; i++) try { o.meetFromState(list, cx); } catch {}
  assert.equal(tries, 1);
});

test("a pair that is not free yet stays in the queue", () => {
  const o = Object.create(MeetPart.prototype); let tries = 0; const now = Date.now();
  Object.assign(o, { feed: { state: { messages: [] } }, meetSeen: now, meetQueue: [{ from: "a", to: "b", at: now }], meetEvent() { return ++tries === 3; } });
  const cx = { timer: { after: () => 1 } }, list = [{ id: "a" }, { id: "b" }];
  for (let i = 0; i < 5; i++) o.meetFromState(list, cx);
  assert.equal(tries, 3); assert.equal(o.meetQueue.length, 0);
});
