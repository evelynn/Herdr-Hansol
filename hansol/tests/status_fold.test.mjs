import { test } from "node:test";
import assert from "node:assert/strict";
import { foldSummary } from "../mods/hansol/mosses-model.js";
import { loadMosses } from "./mosses-load.mjs";

// 2026-12-15 (user): a work space folds in AGENT STATUS; folded, one box sums its work up.
const row = (id, st, since, x = {}) => ({ id, st, since, space: "One", name: "n-" + id, task: "일 " + id, el: "3분", tab: 1, chg: 0, address: null, ...x });

test("the summary: the states there only, and the one work that matters most", () => {
  const pick = (...rows) => { const s = foldSummary(rows); return [s.counts.map(([k, n]) => k + n).join(" "), s.top?.id ?? null]; };
  assert.deepEqual(pick(row("i", "idle", 9), row("d", "done", 8), row("w", "working", 7), row("s", "shell", 6), row("b", "blocked", 1)), ["blocked1 working1 done1 shell1 idle1", "b"], "a decision waiting first");
  assert.deepEqual(pick(row("d", "done", 8), row("w", "working", 7), row("i", "idle", 9)), ["working1 done1 idle1", "w"], "then work");
  assert.deepEqual(pick(row("d1", "done", 5), row("d2", "done", 8), row("f", "done", 3, { flag: true }), row("i", "idle", 9)), ["done3 idle1", "d2"], "the latest report, the flagship's or not");
  assert.deepEqual(pick(row("b1", "blocked", 5), row("b2", "blocked", 2)), ["blocked2", "b2"], "the one waiting longest (INBOX's order)");
  assert.deepEqual(pick(row("w1", "working", 5), row("f", "working", 1, { flag: true }), row("w2", "working", 9)), ["working3", "f"], "the flagship speaks for its crew"); assert.equal(pick(row("w1", "working", 5), row("w2", "working", 9))[1], "w2");
  assert.deepEqual(pick(row("s", "shell", 1), row("i", "idle", 2)), ["shell1 idle1", "s"]); assert.deepEqual(pick(row("i", "idle", 1), row("j", "idle", 2)), ["idle2", null]); assert.deepEqual(foldSummary([]), { counts: [], top: null });
});

async function panel(rows) {
  const L = await loadMosses("MzStatus"), { SHARED, LOG } = L; SHARED.set("hansol.mzBoard", { at: 1, rows });
  const make = () => { const v = new L.MzStatus(); v.n = 0; let tick; v.init(null, { timer: { every: (_ms, f) => { tick = f; } } }); v.tick = () => { const n = v.n; tick({ notify: () => v.n++ }); return v.n > n; };
    v.look = () => { LOG.on = []; v.render(); const els = LOG.on; LOG.on = null; const ids = els.map((e) => String(e.id ?? "")); return { texts: els.flatMap((e) => e.text), cards: ids.filter((x) => /^mzs-[a-z]\d?$/.test(x)), has: (id) => ids.includes(id), press: (id) => els.find((e) => e.id === id).click({}, { stop_propagation() {}, notify: () => v.n++ }) }; }; return v; };
  return { SHARED, make };
}

test("a press on the work space's line folds it and folds it out; the state is kept, drawn at once, the other space left alone", async () => {
  const { SHARED, make } = await panel([row("f", "working", 1, { flag: true }), row("w", "working", 5), row("i", "idle", 2), row("o", "done", 3, { space: "Two" })]), v = make(); let d = v.look();
  assert.deepEqual(d.cards, ["mzs-f", "mzs-w", "mzs-i", "mzs-o"]); assert.ok(d.texts.filter((t) => t === "▾").length === 2 && !d.has("mzs-sum-One")); assert.equal(v.tick(), false, "nothing new: not drawn");
  d.press("mzs-h-One"); assert.equal(v.n, 1, "asked to be drawn"); assert.equal(v.tick(), true, "and by its timer"); d = v.look(); assert.equal(v.tick(), false);
  assert.deepEqual(d.cards, ["mzs-o"]); assert.ok(d.has("mzs-sum-One") && d.texts.includes("▸") && d.texts.includes("▾")); assert.ok(["작업 중 2", "대기 1", "일 f", "3분"].every((t) => d.texts.includes(t)), d.texts.join("|")); assert.ok(!d.texts.some((t) => /^승인 대기|^셸/.test(t)), "none of it: not named");
  d.press("mzs-top-One"); assert.equal(SHARED.get("hansol.mosses").cmd, "openid:f", "its screen opens, like its card");
  assert.deepEqual(make().look().cards, ["mzs-o"], "the app started again: still folded");
  d.press("mzs-h-One"); assert.deepEqual(v.look().cards, ["mzs-f", "mzs-w", "mzs-i", "mzs-o"]);
});

test("folded, a state's change shows with the cards' own news; all idle says so only; a decision does not unfold it", async () => {
  const { SHARED, make } = await panel([row("a", "idle", 1), row("b", "idle", 2)]), v = make(); v.look().press("mzs-h-One"); let d = v.look();
  assert.ok(d.texts.includes("모두 대기 중") && !d.texts.some((t) => /^대기 /.test(t)) && !d.has("mzs-top-One")); assert.equal(v.tick(), false);
  SHARED.set("hansol.mzBoard", { at: 2, rows: [row("a", "blocked", 9), row("b", "idle", 2)] }); assert.equal(v.tick(), true, "the same news as the cards'"); d = v.look();
  assert.deepEqual(d.cards, []); assert.ok(["승인 대기 1", "대기 1", "일 a"].every((t) => d.texts.includes(t)) && !d.texts.includes("모두 대기 중"), d.texts.join("|"));
});
