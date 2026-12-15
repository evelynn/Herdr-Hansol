import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { STUB } from "./mosses-load.mjs";

// 2026-12-16 (#44) the App stops hc() at 30 s, and hc send types its text only at the end of its wait (a draft in the box: 58.5 s measured). The other two places that send a person's words:
// the conversation's input (detail.js) and a new agent's first instruction (launch.js, actions.js). Orders: flag_launch.test.mjs.
const SRC = new URL("../mods/hansol/", import.meta.url), tick = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
async function load(file) { // the view as it is; what it draws with and the App stubbed, its other helpers blank
  const dir = mkdtempSync(join(tmpdir(), "held-")), at = (f) => pathToFileURL(join(dir, f)).href, src = (f) => readFileSync(new URL(f, SRC), "utf8");
  writeFileSync(join(dir, "stub.mjs"), STUB); const stub = await import(at("stub.mjs"));
  for (const f of ["common.js", "mosses-model.js", "mz-ui.js", "mz-command.js", "actions.js"]) writeFileSync(join(dir, f), src(f).replace(/from "(gpui-kit|gpui-base|herdr|\.\/approve\.js|\.\/ui-rules\.js)"/g, 'from "./stub.mjs"'));
  const t = src(file), used = [...t.matchAll(/^import \{([^}]*)\} from "(?!\.\/(?:common|actions|mz-command)\.js)/gm)].flatMap((x) => x[1].split(",").map((n) => n.trim().split(" as ")[0]).filter(Boolean));
  writeFileSync(join(dir, "rest.mjs"), `import { div } from "./stub.mjs"; export * from "./stub.mjs"; export const Input = { new: div };\nconst blank = () => null; export const ${[...new Set(used)].filter((n) => !(n in stub)).map((n) => `${n} = blank`).concat("nothing = 0").join(", ")};`);
  writeFileSync(join(dir, file), t.replace(/from "(?!\.\/(?:common|actions|mz-command)\.js)[^"]+"/g, 'from "./rest.mjs"'));
  const m = await import(at(file)); rmSync(dir, { recursive: true, force: true }); stub.HC.hold = 58500; return { ...m, ...stub };
}
const cx = { notify() {}, stop_propagation() {}, spawn: (f) => f(cx) }, box = (v) => ({ v, value() { return this.v; }, set_value(x) { this.v = x; } });
const press = (s, draw, id) => { s.LOG.on = []; draw(); const b = s.LOG.on.find((e) => e.id === id); s.LOG.on = null; assert.ok(b, id + " is drawn"); b.click({}, cx); };

test("the conversation's input: words held 58.5 s still go, once; the box is empty and free at once", async () => {
  const s = await load("detail.js"), v = new s.DetailPart(); Object.assign(v, { msgState: box("안녕"), feed: { config: {} } }); const draw = () => v.composer({ id: "app:t1", address: "t1", source: "app", status: "idle" });
  let end; s.HC.on = (a) => (a[0] === "send" ? new Promise((r) => { end = r; }) : null); press(s, draw, "composer-send"); await tick();
  assert.deepEqual(s.SENDS, [["t1", "안녕"]], String(v.opError?.text)); assert.equal(v.msgState.v, ""); v.msgState.v = "둘째"; press(s, draw, "composer-send"); await tick(); assert.equal(s.SENDS.length, 2, "the first still held: the next one goes too");
  end({ code: 9, stderr: "blocked" }); await tick(); assert.equal(v.opError.text, "blocked");
});

test("a new agent's first instruction, held 58.5 s, still goes, once; the window closes without waiting for it", async () => {
  const s = await load("launch.js"), v = new s.LaunchPart(); let end; s.HC.on = (a) => (a[0] === "run" ? { code: 0, stdout: '{"address":"t9"}' } : new Promise((r) => { end = r; }));
  s.PROPS.now = { overlay: s.openOverlay({ key: "launch" }), spaces: [{ id: "s1", name: "Alpha" }] }; Object.assign(v, { fName: box(""), fFolder: box(""), fTask: box("이 일을 하라"), form: { space: "s1", kind: "agy", parentMode: "child", parent: "t1", model: "", effort: "", options: null, mem: {} } });
  press(s, () => v.launchView(), "launch-go"); await tick();
  assert.deepEqual(s.SENDS, [["t9", "이 일을 하라"]], String(v.form.error)); assert.equal(v.form.busy, false); assert.equal(s.OVER.length, 0, "closed"); end({ code: 0, stdout: "{}" });
});
