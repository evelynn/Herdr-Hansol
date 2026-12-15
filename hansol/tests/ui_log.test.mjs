import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// 2026-12-16 (#47) a draw the App stops ("This view could not be re-rendered (interrupted)") runs no catch and no finally, so nothing was left of it but for the floor's.
// Here the real main.js draws; node's vm timeout ends a draw the same way the App does.
const SRC = new URL("../mods/hansol/", import.meta.url), BASE = globalThis.UI_LOG_SRC ?? SRC;
async function hud() {
  const dir = mkdtempSync(join(tmpdir(), "ui-log-")), read = (f) => readFileSync(new URL(f, BASE), "utf8"), main = read("main.js"), has = existsSync(new URL("ui-log.js", BASE));
  const names = [...main.matchAll(/^import \{([^}]*)\} from "(?!\.\/ui-log\.js)/gm)].flatMap((x) => x[1].split(",").map((n) => n.trim().split(" as ")[0]).filter(Boolean));
  const own = ["View", "props", "appHome", "checking", "readTextFile", "writeTextFile"];
  writeFileSync(join(dir, "stub.mjs"), `const blank = () => { const px = new Proxy(function () {}, { get: (f, p) => p === "prototype" ? f.prototype : p === Symbol.toPrimitive ? () => "" : px, apply: () => px }); return px; };
export const HOST = { role: "band", checking: false, file: null, writes: 0, stale: 0 }; export class View {} export const props = () => ({ role: HOST.role }), appHome = () => "H", checking = () => HOST.checking;
export const readTextFile = async (p) => (p === "H/hansol-office/ui-errors.jsonl" ? HOST.file : null), writeTextFile = async (p, t, prev) => { if (p !== "H/hansol-office/ui-errors.jsonl") return; if (HOST.stale-- > 0 || prev !== HOST.file) throw new Error("stale"); HOST.file = t; HOST.writes++; };
export const ${[...new Set(names)].filter((n) => !own.includes(n)).map((n) => `${n} = blank()`).join(", ")};`);
  if (has) writeFileSync(join(dir, "ui-log.js"), read("ui-log.js").replace(/from "herdr"/, 'from "./stub.mjs"'));
  writeFileSync(join(dir, "main.js"), main.replace(/from "(?!\.\/ui-log\.js)[^"]+"/g, 'from "./stub.mjs"'));
  const { default: Hud } = await import(pathToFileURL(join(dir, "main.js")).href), { HOST } = await import(pathToFileURL(join(dir, "stub.mjs")).href), log = has ? await import(pathToFileURL(join(dir, "ui-log.js")).href) : null;
  rmSync(dir, { recursive: true, force: true });
  const timers = [], cx = { timer: { every: (ms, f) => timers.push([ms, f]), after() {} }, notify() {}, spawn() {} };
  const view = (role, draw) => { const v = Object.create(Hud.prototype); Object.assign(v, { syncMode() {}, items: () => [], isMosses: () => true, band: draw, terminal: draw, office: draw, mzStartTimer() {}, refresh() {}, loadConfig: async () => {} }); v.role = role; return v; };
  const render = (v) => { HOST.role = v.role; return v.render(cx); };
  const stop = (v) => assert.throws(() => vm.runInNewContext("f()", { f: () => render(v) }, { timeout: 60 }), /timed out/); // ended from outside, as the App does
  const lines = () => (HOST.file ?? "").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const flush = async () => { for (const [, f] of timers) f(cx); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
  HOST.role = "band"; try { view("band").init({}, cx); } catch {} // (its timers: the real ones of the band)
  return { HOST, log, view, render, stop, lines, flush, timers };
}
const busy = () => { for (;;); };

test("a draw the App stopped is written down: the view, the phase, when, how often", async () => {
  const w = await hud(); let draw = busy; const v = w.view("band", () => draw());
  const t0 = Date.now(); w.stop(v); w.stop(v); draw = () => "el"; assert.equal(w.render(v), "el"); w.render(v); await w.flush();
  const l = w.lines(); assert.equal(l.length, 1, "one line for the same fault"); assert.deepEqual([l[0].kind, l[0].view, l[0].n], ["cut", "band", 2]);
  assert.match(l[0].first, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/); assert.ok(l[0].notice_max_ms >= 50 && l[0].notice_max_ms <= Date.now() - t0);
});
test("the floor: the phase it was stopped in and the time of those before", async () => {
  const w = await hud(); let cut = true; const v = w.view("office", function () { if (cut) { v._ph = [["mz-data", 27]]; v._cur = { name: "mz-scene", t: Date.now() }; busy(); } v._cur = null; return "el"; });
  w.stop(v); cut = false; w.render(v); await w.flush(); assert.deepEqual(w.lines().map((r) => [r.view, r.where, r.text]), [["office", "mz-scene", "mz-data:27ms"]]);
});
test("an error in a draw: its message and place, still thrown; one that goes well leaves nothing", async () => {
  const w = await hud(), v = w.view("band", () => { throw new Error("boom"); }), ok = w.view("band", () => "el");
  for (let i = 0; i < 3; i++) assert.throws(() => w.render(v), /boom/); w.render(ok); w.render(ok); await w.flush();
  const l = w.lines(); assert.equal(l.length, 1); assert.deepEqual([l[0].kind, l[0].view, l[0].n], ["error", "band", 3]); assert.match(l[0].text, /boom/);
});
test("the file is added to, kept small, and written from a timer only", async () => {
  const w = await hud(), { uiNote } = w.log; uiNote("error", "a", "x", "one"); assert.equal(w.HOST.writes, 0); await w.flush(); await w.flush(); assert.equal(w.HOST.writes, 1, "nothing new: no write");
  uiNote("error", "a", "x", "one"); await w.flush(); assert.equal(w.lines()[0].n, 2);
  w.HOST.stale = 1; uiNote("error", "a", "x", "one"); await w.flush(); await w.flush(); assert.equal(w.lines()[0].n, 3, "a refused write comes with the next");
  for (let r = 0; r < 4; r++) { for (let i = 0; i < 300; i++) uiNote("error", "v", "w", "e" + r + "-" + i + " " + "x".repeat(5000)); await w.flush(); } assert.ok(w.lines().length <= 60); assert.ok(w.HOST.file.length < 120000, w.HOST.file.length + " chars");
  const n = w.HOST.writes; w.HOST.checking = true; uiNote("error", "a", "y", "two"); await w.flush(); assert.equal(w.HOST.writes, n, "nothing is written by herdr-app check");
});
test("the message is kept though the App's engine leaves it out of the stack", async () => {
  const { errorText } = (await hud()).log; assert.equal(errorText({ message: "bad svg", stack: "    at layer (mz.js?v=5:3:1)" }), "bad svg\n    at layer (mz.js:3:1)"); assert.equal(errorText(null), "null thrown"); assert.equal(errorText("text"), "text");
});
