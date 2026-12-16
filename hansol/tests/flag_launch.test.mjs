import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./mosses-load.mjs";

// 2026-12-15 (user): a launched flagship first flew in as a satellite and then, once ready, again as a ship. From its first sight it is its system's ship, one flight.
const launch = (w, text = "첫 지령") => { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, text); return w.RUNS.filter(([c]) => c === "tab.new").at(-1)[1].name; };
const argv = (w) => w.RUNS.filter(([c]) => c === "tab.new").at(-1)[1].argv, ROLE = "/app/mods/hansol/flagship-role.md";

// 2026-12-15 (#39) orders #36 and #38 were lost while their claude started (why: the next test). The terminal here reports idle early and takes a send only once it works.
test("a starting claude that drops every hc send still gets the first order, and the ones given while it started", async () => {
  const w = await world(); try {
    const got = []; let a = null; w.HC.on = (x) => { if (x[0] === "send" && x[1] === "tNew" && a.status !== "idle") got.push(x[2]); return null; };
    const name = launch(w, "첫 지령\n'둘째' 줄 ‘따옴표’"), args = argv(w); if (args.length > 2) got.push(args.at(-1));
    await w.run(20); a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "idle" }; w.list.push(a); await w.run(0.5); w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "다음 지령"); await w.run(3);
    a.status = "working"; await w.run(3);
    const all = got.join("\n"); for (const t of ["[기함 지령 #1] 첫 지령", "다음 지령"]) assert.equal(all.split(t).length, 2, t + " came, once"); assert.equal(w.SHARED.get("hansol.mzFlag")["app:Alpha"], "app:new");
  } finally { w.end(); }
});

// 2026-12-16 (#44) the cause of the lost orders: hc send types the text only at the end of its wait (a draft in the box: up to 60 s after the last key, 58.5 s measured; a claude just started: 34.4 s measured), and the App's hc() is stopped at 30 s.
test("an order held 58.5 s by a draft in the flagship's box still goes, once, and so does one sent at the join", async () => {
  const w = await world(); try {
    w.HC.hold = 58500; w.setFlag(w.system("Alpha"), "app:Alpha1"); w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "붙들린 지령"); await w.run(2);
    assert.equal(w.SENDS.length, 1, "lost: " + w.log().join(" | ")); assert.equal(w.SENDS[0][0], "Alpha1"); assert.ok(w.SENDS[0][1].startsWith("[기함 지령 #1] 붙들린 지령")); assert.ok(!w.log().some((t) => t.startsWith("지령 실패")));
  } finally { w.end(); }
  const u = await world(); try {
    u.HC.hold = 58500; const name = launch(u); u.part.mzOrderFleet(u.system("Alpha"), u.cx, null, "둘째"); u.list.push({ ...u.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }); await u.run(5);
    assert.deepEqual(u.SENDS, [["tNew", "[기함 지령 #2] 둘째"]]);
  } finally { u.end(); }
});

test("the launch: its role file, its tools all on (#106), the order last on one line; one over 8,000 characters goes by hc send once it is ready", async () => {
  const w = await world(); try {
    launch(w, "첫 줄\n‘둘째’ 줄"); const v = argv(w);
    assert.deepEqual(v.slice(0, 4), ["claude", "--allowedTools=Bash(hc:*)", "--append-system-prompt-file", ROLE]); assert.equal(v.length, 5); assert.ok(v[4].includes('--append-system-prompt-file "/app/mods/hansol/crew-role.md" "<승무원에게 시킬 일>"'));
    assert.ok(v[4].startsWith("[기함 지령 #1] 첫 줄 ⏎ '둘째' 줄 ⏎ 행성계: Alpha"), v[4].slice(0, 80)); assert.ok(!/[\n‘’]/.test(v[4]), "PowerShell ends a '…' string at a curly quote too"); assert.ok(v[4].includes("- Alpha2 · Alpha 2"));
  } finally { w.end(); }
  const u = await world(); try {
    const name = launch(u, "긴 지령 " + "가".repeat(8001)), a = { ...u.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }; assert.equal(argv(u).length, 4, "not an argument"); u.list.push(a);
    await u.run(2); assert.equal(u.SENDS.length, 0, "not while it starts"); a.status = "idle"; await u.run(3); assert.deepEqual(u.SENDS.map((s) => s[0]), ["tNew"]); assert.match(u.SENDS[0][1], /^\[기함 지령 #1\] 긴 지령 .*지령 전문: /);
  } finally { u.end(); }
});

test("a send at the join that the terminal did not take is in the log", async () => {
  for (const r of [{ code: 0, stdout: '{"started":false}' }, { code: 1, stderr: "blocked" }]) { const w = await world(); try {
    w.HC.on = (x) => (x[0] === "send" ? r : null); const name = launch(w); w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째"); w.list.push({ ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" });
    await w.run(5); assert.equal(w.SENDS.length, 1); assert.ok(w.log().some((t) => t.startsWith("기함 지령 전송 실패")), w.log().join("|"));
  } finally { w.end(); } }
});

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
    assert.equal(w.SENDS.length, 0, "its order went with the launch"); assert.equal((w.SCENE.recalls ?? []).length, 0);
  } finally { w.end(); }
});

test("orders given while it starts: no second flagship, sent once it has taken the first, a direct order does not drop them", async () => {
  const w = await world(); try {
    const name = launch(w), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "idle" };
    w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째 지령"); w.list.push(a); await w.run(5); w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "셋째 지령"); await w.run(1);
    assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 1, "one flagship"); assert.equal(w.SENDS.length, 0);
    w.part.mzOrder(w.system("Alpha"), new Set(["app:Alpha1"]), null, w.cx, null, "직접 지시"); await w.run(1);
    assert.deepEqual(w.SENDS.map((s) => s[0]), ["Alpha1"]);
    a.status = "working"; await w.run(4);
    assert.deepEqual(w.SENDS.slice(1), [["tNew", "[기함 지령 #2] 둘째 지령"], ["tNew", "[기함 지령 #3] 셋째 지령"]], "the two, in order; the first went with the launch");
    assert.equal(w.SHARED.get("hansol.mzOrders")["app:Alpha"].length, 3, "each kept in the order list");
  } finally { w.end(); }
});

test("not seen at all in 90 s: given up, an ordinary satellite then, and the next order launches again", async () => {
  const w = await world(); try {
    const name = launch(w); await w.run(95); w.list.push({ ...w.agent("Alpha", 9), id: "app:new", name, tab: name, status: "working" }); const r = await w.run(5); assert.ok(w.log().some((t) => t.startsWith("기함 출격 실패"))); assert.ok(r.moons.includes("app:new")); assert.equal(r.ships.length, 0); assert.equal(w.SENDS.length, 0);
    launch(w, "다시"); assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 2);
  } finally { w.end(); }
});

test("slow to start, its terminal there (2026-12-17 #106): said once, waited for, no second launch; it joins when it shows; never: given up after 10 minutes, its first order unsure", async () => {
  for (const shows of [true, false]) { const w = await world(); try {
    const name = launch(w), tab = { name, id: "t" }; w.SPACES[0].tabs.push(tab); await w.run(150); const late = () => w.log().filter((t) => t.startsWith("기함이 늦음")).length;
    assert.deepEqual([late(), w.log().filter((t) => t.startsWith("기함 출격 실패")).length, w.TOASTS.filter((t) => t.title === "기함이 아직 나타나지 않음").length], [1, 0, 1]);
    w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째"); assert.equal(w.RUNS.filter(([c]) => c === "tab.new").length, 1, "no second one");
    if (shows) { w.list.push({ ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }); await w.run(8); assert.equal(w.SHARED.get("hansol.mzFlag")["app:Alpha"], "app:new"); assert.deepEqual(w.SENDS.map((s) => s[1]), ["[기함 지령 #2] 둘째"]); assert.equal(w.SHARED.get("hansol.mzOrders")["app:Alpha"][0].sent.st, "ok"); }
    else { await w.run(460); assert.ok(w.log().some((t) => t.startsWith("기함 출격 실패"))); assert.deepEqual(w.SHARED.get("hansol.mzOrders")["app:Alpha"].map((o) => [o.sent.st, o.sent.unsure]), [["failed", true], ["failed", false]]); }
  } finally { w.end(); } }
});

test("put down while it starts: what waits for it is not sent; a launch in the same minute does not take the old terminal", async () => {
  const w = await world(); try {
    const name = launch(w), old = { ...w.agent("Alpha", 9), id: "app:old", address: "tOld", name, tab: name, status: "idle" }; w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째"); w.list.push(old); await w.run(5);
    w.setFlag(w.system("Alpha"), null); assert.ok(w.log().some((t) => t.startsWith("대기 지령 취소"))); old.status = "working"; await w.run(3); assert.equal(w.SENDS.length, 0);
    assert.equal(launch(w, "새 지령"), name, "the same minute, the same name"); await w.run(2); assert.equal(w.SENDS.length, 0, "the old one is not it");
    w.list.push({ ...w.agent("Alpha", 10), id: "app:new", address: "tNew", name, tab: name }); await w.run(5); assert.equal(w.SHARED.get("hansol.mzFlag")["app:Alpha"], "app:new"); assert.equal(w.SENDS.length, 0);
  } finally { w.end(); }
});

test("an ordinary new satellite still flies in; a satellite made flagship by hand becomes the ship", async () => {
  const w = await world(); try {
    w.list.push(w.agent("Alpha", 4)); let born = false; const r = await w.run(6, () => { born ||= w.SCENE.bodies.some((b) => b.a.id === "app:Alpha4" && b.born); }); assert.ok(born && r.moons.includes("app:Alpha4"));
    w.setFlag(w.system("Alpha"), "app:Alpha2"); const f = await w.run(1); assert.ok(!f.moons.includes("app:Alpha2")); assert.equal(f.ships[0].id, "app:Alpha2");
    w.setFlag(w.system("Alpha"), null); const g = await w.run(1); assert.ok(g.moons.includes("app:Alpha2")); assert.equal(w.SCENE.recalls?.length, 1, "recalled home");
  } finally { w.end(); }
});

test("the mod reloaded during the launch, in the system view: still the ship, the waiting order once", async () => {
  const w = await world(); try {
    w.SHARED.set("hansol.mzView", { key: "app:Alpha" }); const name = launch(w), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "idle" }; w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째"); w.list.push(a);
    const r = await w.run(5); assert.equal(r.ships[0]?.id, "app:new"); assert.ok(!r.moons.includes("app:new"));
    w.SHARED.set("hansol.mzSorties", JSON.parse(JSON.stringify(w.SHARED.get("hansol.mzSorties")))); w.part.mz = null; a.name = a.tab = "renamed"; // (known by its id now)
    const q = await w.run(2); assert.equal(q.ships[0]?.id, "app:new"); assert.ok(!q.moons.includes("app:new")); assert.equal(w.SENDS.length, 0);
    a.status = "working"; await w.run(3); assert.deepEqual(w.SENDS.map((s) => s[0]), ["tNew"]); assert.equal(w.BAD.length, 0);
  } finally { w.end(); }
});

test("orders are numbered, and one its flagship labels done leaves the open ones at once, the flagship still at work", async () => {
  const w = await world(); try {
    const name = launch(w, "첫 지령"), a = { ...w.agent("Alpha", 9), id: "app:new", address: "tNew", name, tab: name, status: "working" }; w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, "둘째 지령"); w.list.push(a); await w.run(5);
    assert.ok(argv(w).at(-1).startsWith("[기함 지령 #1] 첫 지령")); assert.equal(w.SENDS.at(-1)[1], "[기함 지령 #2] 둘째 지령");
    const order = (t) => { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, t); return w.SENDS.at(-1)[1]; }; w.SHARED.set("hansol.mzOrders", { ...w.SHARED.get("hansol.mzOrders"), "app:Beta": [{ at: 5, n: 7, text: "x" }] });
    order("셋째 지령"); await w.run(1); order("넷째 지령"); await w.run(1); const sent = w.SENDS.slice(-2).map((s) => s[1]); assert.ok(sent[0].startsWith("[기함 지령 #8] 셋째 지령")); assert.equal(sent[1], "[기함 지령 #9] 넷째 지령", "nothing said twice");
    const open = () => w.SHARED.get("hansol.mzOrders")["app:Alpha"].filter((o) => !o.endAt).map((o) => o.n); assert.deepEqual(open(), [1, 2, 8, 9]);
    a.labels = { "mz.done.2": "1", "mz.done.8": "1" }; await w.run(2); assert.deepEqual(open(), [1, 9]); await w.run(2); assert.deepEqual(open(), [1, 9]);
  } finally { w.end(); }
});

test("an order to a flagship not launched as one (a satellite made one by hand) is the order alone with its crew's change, never the role (#46)", async () => {
  const w = await world(); try {
    w.FILES.set(ROLE, "# 기함 역할\n나눠 맡김"); w.SHARED.set("hansol.mzFlag", { "app:Alpha": "app:Alpha1" }); w.SHARED.set("hansol.mzTold", { "app:Alpha1": ["Alpha2"] }); w.SHARED.set("hansol.mzOrders", { "app:Alpha": [{ at: 1, text: "옛 지령", flag: "Alpha 1" }] });
    for (const t of ["하나", "둘"]) { w.part.mzOrderFleet(w.system("Alpha"), w.cx, null, t); await w.run(1); }
    assert.deepEqual(w.SENDS.map((s) => s[1]), ["[기함 지령 #1] 하나 ⏎ 승무원 추가: Alpha3 · Alpha 3", "[기함 지령 #2] 둘"]); assert.deepEqual(w.SHARED.get("hansol.mzOrders")["app:Alpha"].map((o) => o.n ?? null), [null, 1, 2]);
  } finally { w.end(); }
});
