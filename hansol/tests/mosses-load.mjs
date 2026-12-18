import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// The MOSSES modules in node, the App's own modules stubbed (used by scene_finite and flag_launch). Every path point and place that is not finite is noted in BAD;
// the App's commands in RUNS, hc send in SENDS.
const SRC = new URL("../mods/hansol/", import.meta.url), MODS = ["mosses.js", "mosses-model.js", "mz-ui.js", "mz-motion.js", "common.js", "mz-command.js", "mz-report.js", "mz-deliver.js", "mz-voice.js", "terminal-window.js", "mosses-ships.js", "mz-carrier-art.js", "mz-fire.js", "ui-log.js"].filter((f) => existsSync(new URL(f, SRC)));
export const STUB = `
export const BAD = [];
const fin = (v) => typeof v !== "number" || Number.isFinite(v), note = (what) => { if (BAD.length < 5) BAD.push(what + " @ " + new Error().stack.split("\\n").slice(3, 5).join(" | ")); };
export const LOG = { on: null }; // on: every element made while it is a list: { src (a picture's), id, text, click, loop, slide: moved by the App (transition) on these properties, at: [left, top], size: [w, h], tip, spin, on: { the handlers: down, out, up, move } }
// As the App's engine (asked of it by herdr-app check, 2026-12-15): an element put in a parent is spent. Any call on it but when(), and putting it in a second parent, throws; so does a child that is nothing.
// Noted in BAD too: the code under test may catch the throw.
const ELS = new WeakSet(), SPENT = new WeakSet(), bad = (text) => { note(text); throw new Error(text); };
const fresh = (e) => { if (SPENT.has(e)) bad("element was already added to a parent; elements are single-use values"); };
const put = (px, kids) => { for (const k of kids) { if (k == null) bad("child(value) expects an element, a string or an entity"); if (k === px) bad("an element cannot be added to itself"); if (ELS.has(k)) { fresh(k); SPENT.add(k); } } };
const el = (src) => { const rec = { src: typeof src === "string" ? src : null, id: null, text: [], click: null, loop: null, slide: [], at: [], size: [], tip: null, spin: null, on: {}, did: {} }; LOG.on?.push(rec); const px = new Proxy(function () {}, { get: (t, p) => p === "then" ? undefined : (...a) => { if (p !== "when" && !(p === "children" && !a[0]?.length)) fresh(px); if (p === "child") put(px, a); if (p === "children") put(px, a[0]); rec.did[p] = a; if (p === "id") rec.id = a[0]; if (p === "child" && typeof a[0] === "string") rec.text.push(a[0]); if (p === "on_click") rec.click = a[0]; if (p === "loop") rec.loop = a[1]; { const h = { on_mouse_down: "down", on_mouse_down_out: "out", on_window_mouse_up: "up", on_mouse_up: "up", on_mouse_move: "move" }[p], f = a.at(-1); if (h && a[0] !== "right") rec.on[h] = f; } if (p === "transition") rec.slide.push(a[0]); if (p === "left") rec.at[0] = a[0]; if (p === "top") rec.at[1] = a[0]; if (p === "w") rec.size[0] = a[0]; if (p === "h") rec.size[1] = a[0]; if (p === "tooltip") rec.tip = a[0]; if (p === "spin") rec.spin = a[0]; if (["left", "top", "w", "h"].includes(p) && !a.every(fin)) note(p + "=" + a); if (p === "when" && a[0]) a[1](px); return px; }, apply: () => px }); ELS.add(px); return px; };
const builder = (w = null) => { const b = { w, polys: [], add_polygon(pts) { b.polys.push(pts); if (!pts.every((q) => Array.isArray(q) && q.every(Number.isFinite))) note("path " + JSON.stringify(pts.slice(0, 2))); return b; }, dash_array: () => b, build: () => b }; return b; };
export const PathBuilder = { fill: builder, stroke: builder };
export class View {} export class InputState {} export class TextareaState {}
export const div = el, svg = el, image = el, h_flex = el, v_flex = el, Popover = { new: el }, Input = el, TextView = { markdown: (id, text) => el().id(id).child(text) }, Textarea = { new: el }, icon = el, galaxyFrame = el;
export const SHARED = new Map(), shared = (k) => SHARED.get(k) ?? null, setShared = (k, v) => { SHARED.set(k, v); return null; };
export const checking = () => false, TOASTS = [], notify = (n) => { TOASTS.push(n); }, HC = { calls: [], on: null }, hcRun = async (args, limit) => { HC.calls.push(args); if (args[0] === "send") { if (HC.hold > limit) throw new Error("hc took longer than " + limit / 1000 + " s and was stopped"); SENDS.push(args.slice(1)); } return (await HC.on?.(args)) ?? { code: 0, stdout: "" }; }, hc = (args) => hcRun(args, 30000), OVER = [], openOverlay = (spec) => { const i = OVER.findIndex((o) => o.spec.key === spec.key), o = { id: "o" + (++OVER.n), spec }; if (i >= 0) OVER.splice(i, 1); OVER.push(o); return o.id; }, closeOverlay = (id) => { const i = OVER.findIndex((o) => o.id === id); if (i >= 0) OVER.splice(i, 1); }, PROPS = { now: {} }, props = () => PROPS.now, agents = () => [], panes = () => [], focused = () => null, inlineRename = el, renameState = () => ({}), answerOnce = async () => ({}), answerLocked = () => false, KEY_NOT_SENT = new Set(), SPACES = [], RUNS = [], SENDS = [], spaces = () => SPACES, run = (cmd, args) => { RUNS.push([cmd, args]); return null; }, FILES = new Map(), READS = [], appHome = () => "/app", readTextFile = async (p) => { READS.push(p); return FILES.get(p) ?? null; }, writeTextFile = async (p, t) => { FILES.set(p, t); }, exec = async (cmd, args, o) => (cmd === "hc" ? hcRun(args, o?.timeout ?? 30000) : cmd === "py" ? HC.look(args) : ""); // as the App's (measured 2026-12-16): hc() and an exec of no timeout are stopped at 30 s, the text not typed yet. HC.hold: how long hc send holds (ms)
export const window = Object.assign(() => ({ visible: true }), { paint_path: el }); globalThis.window = { paint_path: el };
OVER.n = 0; // OVER: the App's windows open now (the same key again replaces), PROPS.now: what the view drawn now was given
export const PANEL_STRIP_W = 20, GALAXY_SURFACES = [], endAgent = () => {}, answeredNow = () => false, shellWaiting = () => false;
`;

/** names: mosses.js consts a test needs besides its exports. -> { ...mosses.js, ...the stub's records } */
export async function loadMosses(...names) {
  const dir = mkdtempSync(join(tmpdir(), "mosses-fd-"));
  writeFileSync(join(dir, "stub.mjs"), STUB);
  for (const f of MODS) { let t = readFileSync(new URL(f, SRC), "utf8").replace(/from "(gpui-kit|gpui-base|herdr|\.\/ui\.js|\.\/panel\.js|\.\/icons\.js|\.\/mosses-warp\.js|\.\/actions\.js|\.\/approve\.js|\.\/ui-rules\.js)"/g, 'from "./stub.mjs"');
    if (f === "mosses.js") t += `\nexport { ${names.join(", ")} };\n`; writeFileSync(join(dir, f), t); }
  { const t = readFileSync(new URL("main.js", SRC), "utf8"), used = [...t.matchAll(/^import \{([^}]*)\} from "(?!\.\/(?:actions|common|mz-motion)\.js)/gm)].flatMap((x) => x[1].split(",").map((n) => n.trim().split(" as ")[0]).filter(Boolean)); // main.js for its items(): everything but actions.js, common.js and mz-motion.js is a blank
    writeFileSync(join(dir, "main-stub.mjs"), `const blank = () => { const px = new Proxy(function () {}, { get: (f, p) => p === "prototype" ? f.prototype : p === Symbol.toPrimitive ? () => "" : px, apply: () => px }); return px; };
export const HOST = { agents: [], terminals: [] }; export { shared, setShared, spaces } from "./stub.mjs"; export class View {} export const agents = () => HOST.agents, terminals = () => HOST.terminals, panes = () => [];
export const ${[...new Set(used)].filter((n) => !["shared", "setShared", "spaces", "View", "agents", "terminals", "panes"].includes(n)).map((n) => `${n} = blank()`).join(", ")};`);
    writeFileSync(join(dir, "actions.js"), readFileSync(new URL("actions.js", SRC))); writeFileSync(join(dir, "main.js"), t.replace(/from "(?!\.\/(?:actions|common|mz-motion)\.js)[^"]+"/g, 'from "./main-stub.mjs"')); }
  const main = await import(pathToFileURL(join(dir, "main.js")).href), { HOST } = await import(pathToFileURL(join(dir, "main-stub.mjs")).href);
  const m = await import(pathToFileURL(join(dir, "mosses.js")).href), again = await import(pathToFileURL(join(dir, "mz-deliver.js")).href + "?again"), tw = await import(pathToFileURL(join(dir, "terminal-window.js")).href), s = await import(pathToFileURL(join(dir, "stub.mjs")).href);
  const vo = await import(pathToFileURL(join(dir, "mz-voice.js")).href); rmSync(dir, { recursive: true, force: true });
  return { ...vo, ...tw, ...m, deliverAgain: again.deliverTick, OVER: s.OVER, FILES: s.FILES, READS: s.READS, PROPS: s.PROPS, Hud: main.default, HOST, BAD: s.BAD, HC: s.HC, SHARED: s.SHARED, SPACES: s.SPACES, RUNS: s.RUNS, SENDS: s.SENDS, TOASTS: s.TOASTS, LOG: s.LOG, div: s.div };
}

// The whole floor is drawn (mossesFloor) on a clock of the test's own.
/** source(L, list): where the floor's agents come from (none: the list itself). */
export async function world(source) {
  const L = await loadMosses("MzOrbit", "SCENE", "MAIN", "shipOf", "setFlag", "deliverTick"), { MossesPart, MzOrbit, SCENE, SHARED, SPACES, div } = L;
  let clock = 1800000000000; const real = Date.now; Date.now = () => clock;
  const agent = (space, n, extra = {}) => ({ id: `app:${space}${n}`, address: `${space}${n}`, source: "app", name: `${space} ${n}`, title: "work", status: "idle", island: `app:${space}`, island_title: space, space, tab: String(n), cwd: "C:/w", since: clock, labels: {}, ...extra });
  const list = [agent("Alpha", 1), agent("Alpha", 2), agent("Alpha", 3), agent("Beta", 1), agent("Beta", 2)];
  SPACES.push({ id: "s1", name: "Alpha", tabs: [] }, { id: "s2", name: "Beta", tabs: [] });
  const items = source?.(L, list) ?? (() => list.map((a) => ({ ...a })));
  const jobs = [], cx = { timer: { after: (_ms, f) => jobs.push(f) }, notify() {}, spawn: (f) => f(cx) };
  const part = Object.create(MossesPart.prototype); Object.assign(part, { isMosses: () => true, ph() {}, floorTail: () => null, fitMargin: () => 0, items }); const orbit = new MzOrbit();
  const draw = async () => { part.mossesFloor(div(), items(), null, { width: 1500, height: 1000 }, false, cx); for (const f of jobs.splice(0)) f(cx); orbit.draw(); await new Promise((r) => setImmediate(r));
    return { moons: SCENE.bodies.map((b) => b.a.id), ships: SCENE.flagSpots.map((f) => ({ ...f })), places: JSON.stringify([...(part.mz.platesAt ?? [])]), keys: [...new Set(SCENE.orbits.map((o) => o.src))].length, orbits: JSON.stringify(SCENE.orbits.map((o) => [o.cx, o.cy, o.nr])) }; };
  const run = async (sec, see = () => {}) => { let r; for (let i = 0; i < sec * 2; i++) { clock += 500; if (clock % 2000 === 0) { part.mzKeep(cx); for (const f of jobs.splice(0)) f(cx); await new Promise((r2) => setImmediate(r2)); } r = await draw(); see(r); } return r; };
  const system = (t) => part.mzSystems(items()).systems.find((s) => s.title === t);
  await run(5);
  return { ...L, part, cx, list, agent, run, tick: (ms) => { clock += ms; }, system, log: () => part.mz.log.map((l) => l.text), end: () => { Date.now = real; } };
}
