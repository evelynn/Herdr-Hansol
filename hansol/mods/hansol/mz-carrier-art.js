import { div, image, svg } from "gpui-kit";
import { pulseAt, pulseStep, turnAt, turnStep } from "./mz-motion.js";

const art = "mods/hansol/mosses";
const turnPath = (name, now, ms) => `${art}/turn/${name}-${String(turnAt(now, ms)).padStart(2, "0")}.svg`;
const intro = Array.from({ length: 37 }, (_, i) => `${art}/carrier-in-${String(i).padStart(2, "0")}.png`);
const frame = (i, size) => image(intro[i]).absolute().left(0).top(0).w(size).h(size);

export function carrierWarm(k = 1) {
  const size = Math.round(120 * k);
  return div().absolute().left(0).top(0).w(size).h(size).opacity(0.001)
    .children(intro.map((_, i) => frame(i, size)));
}

export function carrierStep(state, elapsed = 1600) {
  const send = state === "sending", wait = state === "waiting", ask = state === "decision";
  const transmit = send && elapsed >= 1600;
  return Math.min(
    pulseStep(send ? 1600 : 4800),
    pulseStep(transmit ? 600 : send ? 800 : 3200),
    pulseStep(transmit ? 600 : ask ? 600 : 3200),
    turnStep(transmit ? 1200 : send ? 3000 : 9000),
    turnStep(send ? 10000 : 30000),
    turnStep(send ? 6000 : 17000),
    pulseStep(send ? 2000 : wait ? 4200 : 4800),
    transmit ? pulseStep(600) : Infinity,
    ask ? pulseStep(1800) : Infinity,
    send ? turnStep(transmit ? 640 : 1600) : Infinity,
    send ? turnStep(transmit ? 960 : 2400) : Infinity,
  );
}

// Pass the elapsed time from the floor's existing clock for the 1.6 s entrance.
export function carrierArt(state, k = 1, elapsed = 1600, now = Date.now()) {
  const size = Math.round(120 * k);
  const box = (el, width = size) => el.absolute().left((size - width) / 2).top((size - width) / 2).w(width).h(width);
  const root = box(div());
  const fade = (start, end) => {
    const t = Math.max(0, Math.min(1, (elapsed - start) / (end - start)));
    return t * t * (3 - 2 * t);
  };
  // Keep the orbit siblings in fixed slots while only the core crossfades.
  const core = box(div()).id("carrier-core");
  const mix = fade(1400, 1600);
  if (elapsed < 1600) {
    const i = Math.max(0, Math.min(36, Math.floor(elapsed / 40)));
    // Compensate for the dim midpoint of two overlapping translucent layers.
    core.child(frame(i, size).opacity(Math.sqrt(1 - mix)));
  }
  const live = box(div()).id("carrier-live").opacity(Math.sqrt(mix));
  const send = state === "sending", wait = state === "waiting", ask = state === "decision";
  const transmit = send && elapsed >= 1600;
  if (transmit) {
    live.child(box(image(`${art}/carrier-flare.png`), 192 * k).id("carrier-flare")
      .opacity(pulseAt(now, { from: 1, to: k <= 0.6 ? 0.32 : 0.42, period: 600 })));
  }
  const layer = (name, from, to, period) => {
    const pic = box(image(`${art}/carrier-${name}.png`)).id(`carrier-${name}`)
      .opacity(pulseAt(now, { from, to, period }));
    // A slow envelope suppresses every third peak of the faster star pulse.
    if (name === "star" && ask) {
      live.child(box(div()).id("carrier-pair").opacity(pulseAt(now, { from: 0.18, to: 1, period: 1800 })).child(pic));
    } else live.child(pic);
  };
  layer("rim", send ? 0.75 : 0.7, 1, send ? 1600 : 4800);
  if (transmit) {
    layer("hub", 1, 0.9, 600);
    layer("star", 1, 0.94, 600);
  } else {
    layer("hub", send ? 0.7 : 0.86, 1, send ? 800 : 3200);
    layer("star", ask ? 1 : 0.72, ask ? 0.12 : 1, ask ? 600 : 3200);
  }

  live.child(box(svg(turnPath("carrier-comet", now, transmit ? 1200 : send ? 3000 : 9000))).id("carrier-comet").text_color("#bdeaff")
    .opacity(send ? 1 : 0.8));
  if (send) {
    const sweep = (diameter, period, alpha) => live.child(
      box(svg(turnPath("ring-seg", now, period)), diameter * k).text_color(transmit ? "#f5ffff" : "#a7eaff").opacity(alpha)
    );
    sweep(22, transmit ? 640 : 1600, 0.95);
    sweep(42, transmit ? 960 : 2400, 0.85);
  }
  root.child(core.child(live));

  // 2026-12-15 (user) Each pair turns at its own speed. Only split the moons when their pulses alternate.
  const orbit = (name, from, to) => {
    const spinMs = name === "needles" ? (send ? 10000 : 30000) : send ? 6000 : 17000;
    const pic = box(svg(turnPath(`carrier-${name}`, now, spinMs))).id(`carrier-${name}`)
      .text_color(name === "needles" ? "#89ceff" : "#b5e5ff")
      .opacity(pulseAt(now, { from, to, period: send ? 2000 : wait ? 4200 : 4800 }));
    const alpha = name === "needles" ? fade(800, 1400) : fade(450, 1100);
    root.child(box(div()).id(`carrier-orbit-${name}`).opacity(alpha).child(pic));
  };
  orbit("needles", send ? 0.85 : 0.65, 1);
  if (wait) {
    orbit("north", 1, 0.5);
    orbit("south", 0.5, 1);
  } else orbit("moons", 1, send ? 0.85 : 0.6);

  return root;
}
