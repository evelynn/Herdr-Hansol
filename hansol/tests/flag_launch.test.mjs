import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-15 (user): a launched flagship first flew in as a satellite and then, once ready, again as a ship. From its first sight it is its system's ship, one flight.
const launch = (w, text = "첫 지령") => { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, text); return w.RUNS.filter(([c]) => c === "tab.new").at(-1)[1].name; };

test("a launched flagship is its system's ship from the first sight: one flight, no moon, nothing moves", async () => {
  const w = await world(); try {
    w.SHARED.set("hansol.mzScreen", "carrier"); // (the CARRIER drawer open: drawn with the launch going on)
    const board = Object.create(w.MossesPart.prototype), look = () => board.mzSystems(w.list.map((x) => ({ ...x }))).systems.find((s) => s.title === "Alpha"); board.mzBoardSize = { width: 1500, height: 900 }; board.mzInit(); look(); // the board: its own copy of the class, without the floor's missions
    const before = await w.run(1), name = launch(w), id = "app:new", never = (r) => { assert.ok(!r.moons.includes(id), "never a moon"); assert.ok(!w.part.mz.plates.has(id), "no plate"); assert.ok(!w.part.mz.born?.has(id), "no satellite flight"); assert.equal(r.orbits, before.orbits, "no planet moved"); };
    const a = { ...w.agent("Alpha", 9), id, address: null, name, tab: name, island: undefined, island_title: undefined, status: "working" }; w.list.push(a); // the App's live list only: no space from the collector yet
    await w.run(5, (r) => { never(r); assert.equal(r.ships.length, 0, "not shown while it is not in its space"); });
    assert.ok(!board.mzSystems(w.list.map((x) => ({ ...x }))).units.some((x) => x.id === id), "nor on the board");
    Object.assign(a, { island: "app:Alpha", island_title: "Alpha" });
    const seen = await w.run(5, (r) => { never(r); look(); }), ship = seen.ships[0];
    assert.equal(ship?.id, id, "a ship before it is ready or reachable"); assert.equal(ship.ship, w.shipOf("Alpha"));
    assert.equal(w.SHARED.get("hansol.mzBoard").rows.find((r) => r.id === id)?.flag, true, "AGENT STATUS: the flagship");
    assert.equal(board.mzFlagOf(look())?.id, id, "the board: the same flagship"); board.mzBoardView(w.list.map((x) => ({ ...x })), w.cx);
    assert.equal(w.part.mzFlagOf(w.system("Alpha"))?.id, id, "the drawer: the same"); assert.equal(w.BAD.length, 0);
    assert.equal(w.SENDS.length, 0, "nothing sent before it is ready");
    Object.assign(a, { address: "tNew", status: "idle" });
    const ready = await w.run(5, (r) => { never(r); assert.deepEqual([r.ships[0].at, r.ships[0].x, r.ships[0].y, r.ships[0].ship], [ship.at, ship.x, ship.y, ship.ship], "ready: no second flight"); });
    assert.equal(ready.ships.length, 1); assert.equal(w.SHARED.get("hansol.mzFlag")["app:Alpha"], id);
    assert.deepEqual(w.SENDS.map((s) => s[0]), ["tNew"], "the briefing once"); assert.equal((w.SCENE.recalls ?? []).length, 0);
  } finally { w.end(); }
});

test("orders given while it starts: no second flagship, nothing ahead of the briefing, a direct order does not drop it", async () => {
  const w = await world(); try {
    const name = launch(w), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }; w.list.push(a);
    w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째 지령"); await w.run(5); w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "셋째 지령"); await w.run(1);
    assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 1, "one flagship"); assert.equal(w.SENDS.length, 0);
    w.part.mzOrder(w.system("Alpha"), new Set(["app:Alpha1"]), null, w.cx, null, "직접 지시"); await w.run(1);
    assert.deepEqual(w.SENDS.map((s) => s[0]), ["Alpha1"]);
    a.status = "idle"; await w.run(4);
    assert.deepEqual(w.SENDS.map((s) => s[0]), ["Alpha1", "tNew"]); const text = w.SENDS[1][1], at = ["첫 지령", "둘째 지령", "셋째 지령"].map((t) => text.indexOf(t));
    assert.ok(at[0] >= 0 && at[0] < at[1] && at[1] < at[2], "all three orders, in order");
    assert.equal(w.SHARED.get("hansol.mzOrders")["app:Alpha"].length, 3, "each kept in the order list");
  } finally { w.end(); }
});

test("not ready in 90 s: given up as before, an ordinary satellite then, and the next order launches again", async () => {
  const w = await world(); try {
    const name = launch(w); w.list.push({ ...w.agent("Alpha", 9), id: "app:new", name, tab: name, status: "working" });
    const r = await w.run(95); assert.ok(w.log().some((t) => t.startsWith("기함 출격 실패"))); assert.ok(r.moons.includes("app:new")); assert.equal(r.ships.length, 0); assert.equal(w.SENDS.length, 0);
    launch(w, "다시"); assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 2);
  } finally { w.end(); }
});

test("put down while it starts: no briefing; a launch in the same minute does not take the old terminal", async () => {
  const w = await world(); try {
    const name = launch(w), old = { ...w.agent("Alpha", 9), id: "app:old", address: "tOld", name, tab: name, status: "working" }; w.list.push(old); await w.run(5);
    w.setFlag(w.system("Alpha"), null); old.status = "idle"; await w.run(3); assert.equal(w.SENDS.length, 0);
    assert.equal(launch(w, "새 지령"), name, "the same minute, the same name"); await w.run(2); assert.equal(w.SENDS.length, 0, "the old one is not it");
    w.list.push({ ...w.agent("Alpha", 10), id: "app:new", address: "tNew", name, tab: name }); await w.run(5); assert.deepEqual(w.SENDS.map((s) => s[0]), ["tNew"]);
  } finally { w.end(); }
});

test("an ordinary new satellite still flies in; a satellite made flagship by hand becomes the ship", async () => {
  const w = await world(); try {
    w.list.push(w.agent("Alpha", 4)); let born = false; const r = await w.run(6, () => { born ||= w.SCENE.bodies.some((b) => b.a.id === "app:Alpha4" && b.born); }); assert.ok(born && r.moons.includes("app:Alpha4"));
    w.setFlag(w.system("Alpha"), "app:Alpha2"); const f = await w.run(1); assert.ok(!f.moons.includes("app:Alpha2")); assert.equal(f.ships[0].id, "app:Alpha2");
    w.setFlag(w.system("Alpha"), null); const g = await w.run(1); assert.ok(g.moons.includes("app:Alpha2")); assert.equal(w.SCENE.recalls?.length, 1, "recalled home");
  } finally { w.end(); }
});

test("the mod reloaded during the launch, in the system view: still the ship, the briefing once", async () => {
  const w = await world(); try {
    w.SHARED.set("hansol.mzView", { key: "app:Alpha" }); const name = launch(w), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }; w.list.push(a);
    const r = await w.run(5); assert.equal(r.ships[0]?.id, "app:new"); assert.ok(!r.moons.includes("app:new"));
    w.SHARED.set("hansol.mzSorties", JSON.parse(JSON.stringify(w.SHARED.get("hansol.mzSorties")))); w.part.mz = null; a.name = a.tab = "renamed"; // (known by its id now)
    const q = await w.run(2); assert.equal(q.ships[0]?.id, "app:new"); assert.ok(!q.moons.includes("app:new")); assert.equal(w.SENDS.length, 0);
    a.status = "idle"; await w.run(3); assert.deepEqual(w.SENDS.map((s) => s[0]), ["tNew"]); assert.equal(w.BAD.length, 0);
  } finally { w.end(); }
});

test("orders are numbered, and one its flagship labels done leaves the open ones at once, the flagship still at work", async () => {
  const w = await world(); try {
    const name = launch(w, "첫 지령"), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }; w.list.push(a); await w.run(1); w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째 지령"); await w.run(1);
    a.status = "idle"; await w.run(3); a.status = "working"; await w.run(1); const brief = w.SENDS.at(-1)[1]; assert.ok(brief.startsWith("[기함 지령 #1] 첫 지령")); assert.ok(brief.includes("[기함 지령 #2] 둘째 지령")); assert.ok(brief.includes("hc label tNew mz.done.<번호>=1"), "its own address filled in");
    const order = (t) => { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, t); return w.SENDS.at(-1)[1]; }; w.SHARED.set("hansol.mzOrders", { ...w.SHARED.get("hansol.mzOrders"), "app:Beta": [{ at: 5, n: 7, text: "x" }] });
    order("셋째 지령"); await w.run(1); order("넷째 지령"); await w.run(1); const sent = w.SENDS.slice(-2).map((s) => s[1]); assert.ok(sent[0].startsWith("[기함 지령 #8] 셋째 지령")); assert.equal(sent[1], "[기함 지령 #9] 넷째 지령", "nothing said twice");
    const open = () => w.SHARED.get("hansol.mzOrders")["app:Alpha"].filter((o) => !o.endAt).map((o) => o.n); assert.deepEqual(open(), [1, 2, 8, 9]);
    a.labels = { "mz.done.2": "1", "mz.done.8": "1" }; await w.run(1); assert.deepEqual(open(), [1, 9]); await w.run(2); assert.deepEqual(open(), [1, 9]);
  } finally { w.end(); }
});

test("a flagship on duty from before the numbers is told with its next order, once", async () => {
  const w = await world(); try {
    w.SHARED.set("hansol.mzFlag", { "app:Alpha": "app:Alpha1" }); w.SHARED.set("hansol.mzTold", { "app:Alpha1": ["Alpha2", "Alpha3"] }); w.SHARED.set("hansol.mzOrders", { "app:Alpha": [{ at: 1, text: "옛 지령", flag: "Alpha 1" }] });
    for (const t of ["하나", "둘"]) { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, t); await w.run(1); }
    assert.deepEqual(w.SENDS.map((s) => s[1].includes("hc label Alpha1 mz.done.")), [true, false]); assert.deepEqual(w.SHARED.get("hansol.mzOrders")["app:Alpha"].map((o) => o.n ?? null), [null, 1, 2]);
  } finally { w.end(); }
});
