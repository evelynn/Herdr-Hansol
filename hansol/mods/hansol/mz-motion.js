// Pure stepped-motion helpers shared by MOSSES views and the top band (no gpui-kit / herdr imports).
// Every steady motion ticks on multiples of MOTION_MS so all views redraw the window together.

export const MOTION_MS = 200;

const ceilMotion = (ms) => Math.max(MOTION_MS, Math.ceil(ms / MOTION_MS - 1e-9) * MOTION_MS);

const EASING = {
  linear: (x) => x,
  "ease-in": (x) => x * x,
  "ease-out": (x) => 1 - (1 - x) * (1 - x),
  "ease-in-out": (x) => x * x * (3 - 2 * x),
};

/** Value of a native-style ping-pong pulse (from -> to -> from in `period` ms) snapped to MOTION_MS ticks. */
export function pulseAt(t, { from, to, period = 1000, easing = "ease-in-out" }) {
  const p = Math.max(100, period ?? 1000);
  const ms = Math.floor(t / MOTION_MS) * MOTION_MS;
  const u = (((ms % p) + p) % p) / p;
  const x = u <= 0.5 ? u * 2 : (1 - u) * 2;
  const ease = EASING[easing] ?? EASING["ease-in-out"];
  return from + (to - from) * ease(x);
}

/** Redraw step (a multiple of MOTION_MS, at least MOTION_MS) needed for a pulse of `period` ms. */
export function pulseStep(period) {
  return ceilMotion(Math.max(100, period ?? 1000) / 24);
}

/** Rotation slot 0..71 (5 deg steps) for a turn of `ms` per full revolution, snapped to MOTION_MS ticks. */
export function turnAt(t, ms) {
  const p = Math.max(100, ms);
  const now = Math.floor(t / MOTION_MS) * MOTION_MS;
  const u = (((now % p) + p) % p) / p;
  return Math.round(u * 72) % 72;
}

/** Redraw step (a multiple of MOTION_MS, at least MOTION_MS) needed for a turn of `ms` per full revolution. */
export function turnStep(ms) {
  return ceilMotion(Math.max(100, ms) / 72);
}
