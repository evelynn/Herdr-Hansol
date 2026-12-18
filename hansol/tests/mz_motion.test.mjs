import { test } from "node:test";
import assert from "node:assert/strict";
import { MOTION_MS, pulseAt, pulseStep, turnAt, turnStep } from "../mods/hansol/mz-motion.js";

test("MOTION_MS is 200", () => {
  assert.equal(MOTION_MS, 200);
});

test("pulseAt returns from at 0, midpoint at period/4 and 3*period/4, to at period/2, and snaps to MOTION_MS ticks", () => {
  const pol = { from: 0.2, to: 1.0, period: 1600 };
  assert.equal(pulseAt(0, pol), 0.2);
  assert.ok(Math.abs(pulseAt(400, pol) - 0.6) < 1e-9, "period/4 midpoint");
  assert.equal(pulseAt(800, pol), 1.0, "period/2 peak");
  assert.ok(Math.abs(pulseAt(1200, pol) - 0.6) < 1e-9, "3*period/4 midpoint");
  assert.equal(pulseAt(1600, pol), 0.2, "wraps at period");

  // Snaps t down to MOTION_MS multiple
  assert.equal(pulseAt(199, pol), pulseAt(0, pol));
  assert.equal(pulseAt(450, pol), pulseAt(400, pol));
  assert.equal(pulseAt(999, pol), pulseAt(800, pol));

  // Works when from > to (descending range, e.g., stars left or inverse crossfade)
  const inv = { from: 1, to: 0, period: 2400 };
  assert.equal(pulseAt(0, inv), 1);
  assert.ok(Math.abs(pulseAt(600, inv) - 0.5) < 1e-9);
  assert.equal(pulseAt(1200, inv), 0);

  // Supports linear / ease-in / ease-out / ease-in-out
  const lin = pulseAt(200, { from: 0, to: 1, period: 1600, easing: "linear" });
  const ein = pulseAt(200, { from: 0, to: 1, period: 1600, easing: "ease-in" });
  const eout = pulseAt(200, { from: 0, to: 1, period: 1600, easing: "ease-out" });
  assert.ok(Math.abs(lin - 0.25) < 1e-9);
  assert.ok(ein < lin && eout > lin);
});

test("turnAt returns integer 0..71 slots for 5-degree steps and wraps cleanly", () => {
  assert.equal(turnAt(0, 7200), 0);
  assert.equal(turnAt(1800, 7200), 18); // 90 deg
  assert.equal(turnAt(3600, 7200), 36); // 180 deg
  assert.equal(turnAt(5400, 7200), 54); // 270 deg
  assert.equal(turnAt(7200, 7200), 0);  // wraps to 0
  assert.equal(turnAt(199, 7200), turnAt(0, 7200)); // snapped to MOTION_MS

  for (const ms of [640, 1200, 2417, 6981, 9000, 30000]) {
    for (let t = 0; t < ms * 2; t += MOTION_MS) {
      const slot = turnAt(t, ms);
      assert.ok(Number.isInteger(slot) && slot >= 0 && slot <= 71, `slot=${slot} at t=${t}, ms=${ms}`);
    }
  }
});

test("pulseStep and turnStep return multiples of MOTION_MS with minimum MOTION_MS", () => {
  for (const p of [500, 600, 700, 1000, 1600, 2400, 4800, 7000, 14000, 20000, 120000]) {
    const s = pulseStep(p);
    assert.ok(s >= MOTION_MS, `pulseStep(${p}) >= MOTION_MS`);
    assert.equal(s % MOTION_MS, 0, `pulseStep(${p}) = ${s} is multiple of MOTION_MS`);
  }
  assert.equal(pulseStep(700), 200);
  assert.equal(pulseStep(4800), 200);
  assert.equal(pulseStep(7000), 400);
  assert.equal(pulseStep(14000), 600);
  assert.equal(pulseStep(20000), 1000);
  assert.equal(pulseStep(120000), 5000);

  for (const ms of [640, 960, 1200, 2417, 6981, 9000, 10000, 17000, 30000]) {
    const s = turnStep(ms);
    assert.ok(s >= MOTION_MS, `turnStep(${ms}) >= MOTION_MS`);
    assert.equal(s % MOTION_MS, 0, `turnStep(${ms}) = ${s} is multiple of MOTION_MS`);
  }
  assert.equal(turnStep(9000), 200);
  assert.equal(turnStep(17000), 400);
  assert.equal(turnStep(30000), 600);
});
