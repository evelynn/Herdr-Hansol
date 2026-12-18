import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { world, loadMosses } from "./mosses-load.mjs";

// 2026-12-15 (user): the picture in the middle (mz-carrier-art.js) and its name: MOSSES · 메인시스템 (MAIN), never 모함 / CARRIER on the screen or in what the flagships are told.
const draw = async (w) => { w.LOG.on = []; await w.run(0.5); const e = w.LOG.on; w.LOG.on = null; return e; };
const pic = (els, name) => els.find((e) => e.id === "carrier-" + name);

test("the picture follows the real state: decision over sending over waiting over idle", async () => {
  const w = await world(); try {
    const look = async () => { assert.ok(pic(await draw(w), "rim")); return w.MAIN.look; }; // (what the floor asks of mz-carrier-art.js: the picture itself changes on its own)
    assert.equal(await look(), "idle"); const m = w.part.mz, flag = w.list[0];
    (m.ordered ??= new Map()).set(w.list[1].id, { at: Date.now(), work: false }); assert.equal(await look(), "waiting");
    m.sending = 1; assert.equal(await look(), "sending");
    w.list[1].status = "blocked"; assert.equal(await look(), "decision", "a satellite's approval too (2026-12-17 #106 B1)"); w.list[1].status = "idle"; assert.equal(await look(), "sending");
    w.SHARED.set("hansol.mzFlag", { "app:Alpha": flag.id }); flag.status = "blocked"; assert.equal(await look(), "decision");
    flag.status = "idle"; assert.equal(await look(), "sending"); m.sending = 0; m.ordered.clear(); assert.equal(await look(), "idle"); assert.deepEqual(w.BAD, []);
  } finally { w.end(); }
});

test("its entrance: 1.6 s once the start-up veil is gone, a picture every 40 ms while the floor waits, then stepped motion on MOTION_MS; skipped or played again: from the start", async () => {
  const L = await loadMosses("BOOT_MS", "TICK_MS", "MOTION_MS", "MzMain", "MAIN", "SCENE"), { MAIN, SCENE, SHARED, LOG } = L, p = Object.create(L.MossesPart.prototype); let t = 1800000000000; const real = Date.now; Date.now = () => t; try {
    const ticks = [], timer = { every: (ms, f) => ticks.push([ms, f]), after() {} }; let floor = 0, view; Object.assign(p, { isMosses: () => true, mz: { bootAt: t, busyUntil: t + L.BOOT_MS + 2000, slowAt: t } }); SCENE.on = true;
    p.mzStartTimer({ new: (C) => { const v = new C(); if (C === L.MzMain) view = v; return v; }, timer }); assert.equal(p.mzMain, view); const tickFloor = ticks[0][1], own = []; view.init(null, { timer: { every: (ms, f) => own.push([ms, f]) } }); assert.equal(own[0][0], 16);
    const step = (ms) => { const out = []; for (const end = t + ms; t < end;) { t += 40; tickFloor({ notify: () => { floor++; MAIN.ready = t - p.mz.bootAt >= L.BOOT_MS; } }); own[0][1]({ notify: () => { LOG.on = []; view.draw(); const n = LOG.on.filter((e) => /carrier-in-/.test(e.src ?? "")).length, live = LOG.on.some((e) => e.id === "carrier-live"); LOG.on = null; out.push({ art: live || n === 38, warm: n >= 37, key: view.key }); } }); } return out; };
    const seen = (l) => l.map((x) => +x.key.split("|")[2]);
    const veil = step(L.BOOT_MS - 40); assert.equal(veil.length, 1, "under the veil: drawn once"); assert.deepEqual([veil[0].art, veil[0].warm], [false, true], "only its pictures read in, nothing shows through"); assert.ok(floor > 50);
    const play = (l) => { const s = seen(l); assert.equal(s[0], 0, "from the start"); assert.equal(s.at(-1), 1600); assert.equal(s.length, 41, "every 40 ms"); assert.ok(l.every((x) => x.art)); assert.ok(l.slice(0, -1).every((x) => x.warm) && !l.at(-1).warm, "read in till the end, then taken away"); };
    step(0); floor = 0; play(step(1680)); assert.ok(floor <= 3, `the floor waited: ${floor} draws`);
    const steady = step(20000); assert.ok(steady.length >= 95 && steady.length <= 105, `stepped motion at MOTION_MS: ${steady.length} in 20 s`); assert.ok(seen(steady).every((v) => v === 1600));
    MAIN.k = 0.6; assert.ok(seen(step(400)).every((v) => v === 1600), "another view or size: the picture as it is, no entrance"); MAIN.look = "waiting"; assert.ok(step(400).length >= 1);
    p.mz.bootAt = t; p.mz.busyUntil = t + L.BOOT_MS + 2000; const again = step(400); assert.equal(again.length, 1); assert.equal(again[0].art, false, "boot: under the veil again"); p.mz.bootAt = t - L.BOOT_MS; play(step(1680)); // (the veil pressed away)
  } finally { Date.now = real; }
});

test("the picture in every look and along its entrance is put together as the App allows: an element in a parent is spent (2026-12-15: it was filled after it was added, the App showed an error)", async () => {
  const { carrierArt, carrierWarm, LOG, BAD, div } = await loadMosses("carrierArt", "carrierWarm"), drawn = (...a) => { LOG.on = []; div().child(carrierArt(...a)); const e = LOG.on; LOG.on = null; return e; };
  for (const look of ["idle", "waiting", "sending", "decision"]) { assert.ok(pic(drawn(look, 1.3), "comet"), look); for (const ms of [0, 700, 1500]) { const e = drawn(look, 1.3, ms); assert.ok(e.some((x) => /carrier-in-/.test(x.src ?? "")), `${look} ${ms}`); assert.ok(pic(e, "orbit-needles"), `${look} ${ms}: its needles turn from the start, one element all along (an element put in later would show at another angle)`); } }
  div().child(carrierWarm(1.3)); assert.deepEqual(BAD, []);
  const spent = () => { const e = div(); div().child(e); return e; }, no = /already added to a parent/; // the check itself
  for (const f of [(e) => e.child("x"), (e) => e.children([div()]), (e) => div().child(e), (e) => div().children([e]), (e) => e.opacity(1)]) assert.throws(() => f(spent()), no); spent().when(true, () => {}); { const e = div(); assert.throws(() => div().children([e, e]), no); }
});

test("pressed, dragged and aimed at by one centre: the picture fills its box and the orders leave from the middle, in both views", async () => {
  const w = await world(); try { for (const key of [null, "app:Alpha"]) { w.SHARED.set("hansol.mzView", { key }); await w.run(2); const e = await draw(w), box = e.find((x) => x.id === "mz-carrier"), rim = pic(e, "rim"), o = e.find((x) => x.at.length === 2 && x.id === "mz-carrier");
    assert.deepEqual(rim.size, box.size); assert.deepEqual(rim.at, [0, 0]); const c = w.SCENE.carrier, dx = box.at[0] + box.size[0] / 2 - c[0], dy = box.at[1] + box.size[1] / 2 - c[1]; assert.ok(o && Math.abs(dx - 22) < 1e-9 && Math.abs(dy - 78) < 1e-9, `${key}: ${dx} ${dy}`); } } finally { w.end(); } // (22, 78: the scene's own place in the floor)
});

test("1.3 in a wide scene, 0.85 in a narrow one (2026-12-15 user); in a system as high as the title row allows, where it was", async () => {
  const w = await world(); try { const cx = w.cx; for (const [width, side] of [[1500, 156], [1000, 102]]) for (const key of [null, "app:Alpha"]) { w.SHARED.set("hansol.mzView", { key }); await w.run(2); w.LOG.on = []; w.part.mossesFloor(w.div(), w.list.map((a) => ({ ...a })), null, { width, height: 1000 }, false, cx); const e = w.LOG.on; w.LOG.on = null;
    const box = e.find((x) => x.id === "mz-carrier"), PW = width - 44 - 398; assert.deepEqual(box.size, key ? [72, 72] : [side, side], `${width} ${key}`);
    if (key) assert.deepEqual(box.at.map(Math.round), PW < 822 ? [22 + PW - 72 - 20, 78 + 6] : [22 + PW - 72 - 34, 16 + (62 - 72) / 2], "its corner in a narrow scene, the title row in a wide one");
    else { const plate = e.find((x) => x.id === "mz-carrier-log"); assert.ok(plate.at[0] >= box.at[0] + side || plate.at[1] + 60 <= box.at[1], "clear of its plate"); assert.ok(box.at[0] >= 22 && box.at[0] + side <= 22 + PW && box.at[1] >= 78 && box.at[1] + side <= 988, "whole, inside the scene"); } } } finally { w.end(); }
});

test("its plate: the name and the state never wider than the plate, at any width", async () => {
  const { mainLog, textW } = { ...(await loadMosses("mainLog", "textW")) };
  for (const avail of [320, 420, 700]) for (let w = -200; w <= 316; w += 4) for (const text of ["STANDBY", "AWAITING 12", "TRANSMITTING 12"]) for (const n of [0, 7, 120]) { const p = mainLog(w, avail, text, n), inner = p.w - 18, used = 6 + textW(p.title, 10.5) + textW(text, 10.5) + (n ? textW("REPORT " + String(n).padStart(2, "0"), 10) + 16 + 24 : 18);
    assert.ok(used <= inner, `${w} ${text} ${n}: ${used} > ${inner}`); assert.ok(p.w <= Math.max(316, w), "within the scene"); assert.ok(p.title.startsWith("MOSSES")); }
  assert.equal(mainLog(316, 700, "TRANSMITTING 12", 7).title, "MOSSES · 메인시스템"); assert.equal(mainLog(0, 700, "AWAITING 12", 0).title, "MOSSES · 메인시스템");
});

test("no 모함 and no CARRIER in what is shown or told", async () => {
  const bad = /모함|\bCARRIER\b/, dir = new URL("../mods/hansol/", import.meta.url), hits = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".js"))) readFileSync(new URL(f, dir), "utf8").split("\n").forEach((l, i) => { if (/^\s*(\/?\*|\/\/)/.test(l)) return; const code = l.split(/(?:^|\s)\/\/ /)[0].replace(/\/\*.*?\*\//g, ""); // (comments may keep the old word, and the code name CARRIER stays)
    if (code.includes("모함") || (code.match(/"[^"]*"|`[^`]*`/g) ?? []).some((s) => /^.(?:[^$]*\s)?CARRIER\b/.test(s))) hits.push(`${f}:${i + 1}`); });
  assert.deepEqual(hits, []);
  const w = await world(); try { w.SHARED.set("hansol.mzScreen", "carrier"); for (const key of [null, "app:Alpha"]) { w.SHARED.set("hansol.mzView", { key }); const e = await draw(w), all = [...e.flatMap((x) => x.text), ...e.map((x) => x.tip ?? "")]; assert.deepEqual(all.filter((t) => bad.test(t)), []); assert.ok(all.includes("MAIN") && all.includes("MOSSES · 메인시스템")); assert.ok(all.some((t) => t.startsWith("메인시스템 · "))); } } finally { w.end(); }
});
