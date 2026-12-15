import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-15 (user): a new terminal was first a planet of its own ("src:app") and moved later: the App lists it at once, the collector (its island) 7-13 s after.
// The floor is fed by main.js items(): HOST.agents = the App's live list, feed = the collector's last look, HOST.terminals = the core's list.
async function late() {
  const feed = { state: null }; let HOST, hud;
  const w = await world((L, list) => { HOST = L.HOST; feed.state = { agents: list.map((a) => ({ ...a })) }; HOST.agents = list.map((a) => live(a.address, a.space, a.tab)); HOST.terminals = list.map((a) => ({ address: a.address, state: "live" }));
    hud = Object.assign(Object.create(L.Hud.prototype), { feed, observed: {} }); return () => hud.items(); });
  const open = (address, space, tab, extra = {}) => { HOST.agents = [...HOST.agents, live(address, space, tab, extra)]; HOST.terminals = [...HOST.terminals, { address, state: "live" }]; };
  const collect = (address, space, island = `app:${space}`) => { feed.state = { agents: [...feed.state.agents.filter((a) => a.address !== address), w.agent(space, address, { id: `app:${address}`, address, island, island_title: space })] }; };
  return { ...w, HOST, feed, open, collect, items: () => hud.items(), keys: () => w.part.mzSystems(hud.items()).systems.map((s) => s.key) };
}
const live = (address, space_name, tab_name, extra = {}) => ({ address, space_name, tab_name: String(tab_name), title: "work", status: "idle", program: { name: "Claude Code" }, pane: "p" + address, app: "claude-code", ...extra });
const launch = (w, text) => { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, text); return w.RUNS.filter(([c]) => c === "tab.new").at(-1)?.[1].name; };

test("a new satellite whose island comes late: its own system from the start, no extra planet, no second place", async () => {
  const w = await late(); try {
    const two = (r) => assert.equal(JSON.parse(r.orbits).length, 2, "two systems"); w.open("tNew", "Alpha", "4");
    const shown = await w.run(4, two); assert.ok(shown.moons.includes("app:tNew"), "shown within the settle time"); assert.ok(w.system("Alpha").units.some((a) => a.id === "app:tNew"));
    const at = w.part.mz.born.get("app:tNew"), same = (r) => { two(r); assert.equal(r.orbits, shown.orbits, "nothing moved"); assert.ok(r.moons.includes("app:tNew")); };
    await w.run(9, same); w.collect("tNew", "Alpha"); await w.run(6, same); assert.ok(at > 0); assert.ok([undefined, at].includes(w.part.mz.born.get("app:tNew")), "one flight");
  } finally { w.end(); }
});

test("a launched flagship whose island comes late: the ship within the settle time, nothing moves, its order not sent again", async () => {
  const w = await late(); try {
    const before = await w.run(1), name = launch(w, "첫 지령"), still = (r) => { assert.equal(r.orbits, before.orbits, "nothing moved"); assert.ok(!r.moons.includes("app:tNew")); }; w.open("tNew", "Alpha", name, { status: "working" });
    const r = await w.run(4, still), ship = r.ships[0]; assert.equal(ship?.id, "app:tNew", "the ship within 4 s");
    w.HOST.agents.find((a) => a.address === "tNew").status = "idle"; await w.run(2, still); w.collect("tNew", "Alpha"); const q = await w.run(6, still);
    assert.deepEqual([q.ships.length, q.ships[0].at, q.ships[0].x, q.ships[0].y], [1, ship.at, ship.x, ship.y]); assert.equal(w.SHARED.get("hansol.mzFlag")["app:Alpha"], "app:tNew"); assert.equal(w.SENDS.length, 0, "its order went with the launch");
  } finally { w.end(); }
});

test("no place known: no planet made for it, but not hidden for ever; one in no space (the collector says so) is shown as before", async () => {
  const w = await late(); try {
    w.open("tLost", "", ""); const r = await w.run(28, () => assert.deepEqual(w.keys(), ["app:Alpha", "app:Beta"])); assert.ok(!r.moons.includes("app:tLost"));
    const s = await w.run(5); assert.ok(s.moons.includes("app:tLost"), "shown in the end"); const keys = w.keys(); assert.ok(keys.includes("free:공간 없음"));
    w.collect("tLost", "공간 없음", "free:공간 없음"); await w.run(5, () => assert.deepEqual(w.keys(), keys, "the collector agrees: no move"));
    w.open("tFree", "공간 없음", "1"); await w.run(4); assert.equal(w.items().find((a) => a.address === "tFree").island, "free:공간 없음", "the App's own free space: the collector's key");
  } finally { w.end(); }
});

test("a closed terminal is gone at once, not at the collector's next look: the next order launches a flagship", async () => {
  const w = await late(); try {
    const name = launch(w, "첫 지령"); w.open("tNew", "Alpha", name); w.collect("tNew", "Alpha"); await w.run(5); assert.equal(w.SHARED.get("hansol.mzFlag")["app:Alpha"], "app:tNew"); const sent = w.SENDS.length;
    w.HOST.agents = w.HOST.agents.filter((a) => a.address !== "tNew"); w.HOST.terminals = w.HOST.terminals.map((t) => (t.address === "tNew" ? { ...t, state: "finished" } : t)); // (its tab closed; the collector's list still has it)
    const r = await w.run(1); assert.equal(r.ships.length, 0); launch(w, "둘째 지령"); await w.run(1);
    assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 2, "a new flagship"); assert.equal(w.SENDS.length, sent, "nothing to the closed one");
  } finally { w.end(); }
});

test("a running terminal in no pane stays, and so does everybody while the core's list is not there yet", async () => {
  const w = await late(); try {
    w.collect("tBack", "공간 없음", "free:공간 없음"); w.HOST.terminals = [...w.HOST.terminals, { address: "tBack", state: "live" }]; assert.ok(w.items().some((a) => a.address === "tBack"));
    w.HOST.agents = []; w.HOST.terminals = []; assert.equal(w.items().length, 6);
  } finally { w.end(); }
});
