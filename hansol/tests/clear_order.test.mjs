import { test } from "node:test";
import assert from "node:assert/strict";
import { clearFlag } from "../mods/hansol/mz-command.js";
import { world } from "./mosses-load.mjs";

// 2026-12-15 (기함 지령 #35): 초기화 후 보내기 in the MAIN window. The flagship's /clear (keys), a wait till it takes input, then the order with its crew again; its role only to one that did not get it at its launch.
const live = (state) => ({ code: 0, stdout: JSON.stringify({ state: "live", status: { state } }) });

test("clearFlag: /clear typed as keys, then hc get till it is idle or done; a failed send or a timeout says why", async () => {
  const calls = [], io = (gets) => ({ hc: async (a) => { calls.push(a); return a[0] === "get" ? live(gets.shift() ?? "idle") : { code: 0 }; }, sleep: async () => {} });
  assert.equal(await clearFlag(io(["working", "working", "done"]), "t9"), null);
  assert.deepEqual(calls[0], ["keys", "t9", "/", "c", "l", "e", "a", "r", "enter"]); assert.deepEqual(calls.slice(1).map((a) => a[0]), ["get", "get", "get"]);
  assert.match(await clearFlag({ hc: async () => ({ code: 1, stderr: "no such terminal" }), sleep: async () => {} }, "t9"), /^\/clear 전송 실패: no such terminal/);
  let n = 0; assert.match(await clearFlag({ hc: async (a) => (a[0] === "get" ? (n++, live("working")) : { code: 0 }), sleep: async () => {} }, "t9", 30000, 1000), /30초/); assert.equal(n, 30, "at most 30 s");
});

async function drawer(answer) {
  const w = await world(), later = [], tick = () => new Promise((r) => setImmediate(r));
  const box = { v: "새 일을 하라", value() { return this.v; }, set_value(x) { this.v = x; } }, ev = { stop_propagation() {}, notify() {}, sleep: async () => {}, timer: { after: (_m, f) => later.push(f) } }; ev.spawn = (f) => f(ev);
  w.FILES.set("/app/mods/hansol/flagship-role.md", "# 기함 역할"); w.part.mzOrderIn = box; w.setFlag(w.system("Alpha"), "app:Alpha2"); w.HC.on = answer; w.HC.calls.length = 0;
  w.SHARED.set("hansol.mzCarrier", { sys: "app:Alpha" }); w.SHARED.set("hansol.mzScreen", "carrier");
  const press = async () => { w.LOG.on = []; await w.run(0.5); const b = w.LOG.on.find((e) => e.id === "mz-cv-clear"); w.LOG.on = null; assert.ok(b, "the button is drawn"); b.click({}, ev); for (let i = 0; i < 5; i++) await tick(); for (const f of later.splice(0)) f(ev); };
  return { w, box, press, err: () => w.part.mzCmdErr?.text ?? null, hcs: () => w.HC.calls.map((a) => a.slice(0, 2).join(" ")) };
}

for (const how of [null, "sent", "launch"]) test(`the button (role: ${how}): /clear, then the order with the whole crew (TOLD anew), the role unless it is a system prompt, the box emptied, the log line`, async () => {
  const { w, box, press, hcs } = await drawer((a) => (a[0] === "get" ? live("idle") : null)); try {
    w.SHARED.set("hansol.mzRole", { "app:Alpha2": how }); await press(); const sends = w.SENDS.filter((s) => s[0] === "Alpha2");
    assert.deepEqual(hcs().filter((c) => !c.startsWith("get")), ["keys Alpha2", "send Alpha2"], "/clear first, then the order");
    const text = sends[0][1]; assert.match(text, /^\[기함 지령 #\d+\] 새 일을 하라/); assert.ok(text.includes("행성계: Alpha"), "as a first order"); assert.equal(text.includes("# 기함 역할"), how !== "launch"); assert.equal(w.SHARED.get("hansol.mzRole")["app:Alpha2"], how === "launch" ? "launch" : "sent");
    assert.ok(text.includes("Alpha1 · Alpha 1") && text.includes("Alpha3 · Alpha 3"), "the crew list again");    assert.equal(box.v, ""); assert.ok(w.log().includes("기함 초기화 · Alpha 2"));
  } finally { w.end(); }
});

test("a failed /clear or a flagship not ready in 30 s: nothing sent, the text stays, the error shows", async () => {
  for (const [answer, why] of [[(a) => (a[0] === "keys" ? { code: 1, stderr: "denied" } : null), /\/clear 전송 실패/], [(a) => (a[0] === "get" ? live("working") : null), /30초/]]) {
    const { w, box, press, err } = await drawer(answer); try {
      await press(); assert.equal(w.SENDS.length, 0); assert.equal(box.v, "새 일을 하라"); assert.match(err(), why); assert.ok(w.log().some((t) => t.startsWith("기함 초기화 실패")));
    } finally { w.end(); }
  }
});

test("a flagship at work or waiting for a decision: not cleared, the reason beside the box", async () => {
  for (const [st, why] of [["working", /작업 중/], ["blocked", /승인 대기/]]) {
    const { w, box, press, err, hcs } = await drawer(() => null); try {
      w.list.find((a) => a.id === "app:Alpha2").status = st; await press();
      assert.deepEqual(hcs().filter((c) => !c.startsWith("get")), []); assert.equal(box.v, "새 일을 하라"); assert.match(err(), why);
    } finally { w.end(); }
  }
});
