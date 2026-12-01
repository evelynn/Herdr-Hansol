// A small 3D spiral used only during a MOSSES transition.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const smooth = (from, to, x) => {
  const t = clamp((x - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const armAngle = (r) => 2.48 * Math.log(r + 0.14);
const armPoint = (r, arm, spread = 0) => {
  const theta = armAngle(r) + arm * Math.PI + 0.07 * Math.sin(r * 19 + arm) + spread;
  return [r * Math.cos(theta), r * Math.sin(theta)];
};

// The disk and arms represent light from stars too small to draw individually.
// Each strip becomes a handful of polygons so it can be clipped when the camera crosses it.
function disk(z, radius) {
  return Array.from({ length: 32 }, (_, i) => {
    const angle = 2 * Math.PI * i / 32;
    return [radius * Math.cos(angle), radius * Math.sin(angle), z];
  });
}

function ribbon(arm, start, end, z, offset, width) {
  const a = [], b = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, r = start + (end - start) * t;
    const taper = smooth(0, 0.17, t) * (1 - smooth(0.72, 1, t));
    const lump = 0.86 + 0.14 * Math.sin(r * 23 + arm * 2);
    const half = width * taper * lump;
    a.push([...armPoint(r, arm, offset - half), z]);
    b.push([...armPoint(r, arm, offset + half), z]);
  }
  return Array.from({ length: 5 }, (_, i) => {
    const lo = i * 8, hi = lo + 9;
    return a.slice(lo, hi).concat(b.slice(lo, hi).reverse());
  });
}

export const GALAXY_SURFACES = [
  ["#4669a9", 0.027], ["#657eb2", 0.038],
  ["#4974c0", 0.10], ["#73a0f0", 0.115], ["#a6c3ff", 0.13],
  ["#261b24", 0.40], ["#100b15", 0.28],
];
const surfaces = [
  [disk(-0.065, 1.06)], [disk(-0.05, 0.74)],
  [], [], [], [], [],
];
for (let arm = 0; arm < 2; arm++) {
  const tip = arm ? 1.02 : 1.13;
  surfaces[2].push(...ribbon(arm, 0.11, tip, -0.045, 0.00, 0.59));
  surfaces[3].push(...ribbon(arm, 0.13, tip - 0.03, -0.035, 0.04, 0.38));
  surfaces[4].push(...ribbon(arm, 0.20, tip - 0.08, -0.02, 0.08, 0.21));
  surfaces[5].push(...ribbon(arm, 0.19, tip - 0.12, -0.007, -0.25, 0.13));
  surfaces[6].push(...ribbon(arm, 0.23, tip - 0.24, -0.004, -0.27, 0.045));
}

const stars = [], clouds = [];
{
  let seed = 137;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 480; i++) {
    const core = i < 80, field = i >= 432;
    const r = core ? 0.29 * rand() ** 1.5 : field ? 1.35 * Math.sqrt(rand()) : 0.12 + 0.91 * rand() ** 0.9;
    const spread = (rand() + rand() + rand() - 1.5) * (0.34 + 0.16 * r);
    const [x, y] = armPoint(r, i % 2, core || field ? rand() * Math.PI * 2 : spread);
    const z = (rand() + rand() - 1) * (core ? 0.16 : field ? 0.45 : 0.10);
    const luminosity = rand() ** 4;
    const tone = core ? 2 : field || luminosity > 0.63 ? 3 : spread < -0.12 ? 1 : 0;
    stars.push([x, y, z, 0.0022 + 0.007 * luminosity, tone]);
  }
  clouds.push([0, 0, 0.015, 0.43, "blocked", 0.87], [0, 0, 0.028, 0.18, "white", 0.81]);
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 7; i++) {
      const r = 0.22 + 0.123 * i + 0.014 * arm;
      const [x, y] = armPoint(r, arm, 0.11 + 0.075 * Math.sin(i * 2.4 + arm));
      const z = -0.022 + 0.04 * Math.sin(i * 3.1 + arm * 3);
      clouds.push([x, y, z, 0.23 + 0.22 * r, "blue", 0.32 + 0.14 * Math.sin(i * 1.8 + arm) ** 2]);
    }
    for (const r of [0.38 + arm * 0.06, 0.68 + arm * 0.07]) {
      const [x, y] = armPoint(r, arm, 0.12);
      clouds.push([x, y, 0.035, 0.065 + r * 0.035, "nebula", 0.56]);
    }
  }
}

function camera(q, w, h, { x, y, size, variant }) {
  const fly = smooth(0.23, 0.86, q);
  const steer = smooth(0.31, 0.79, q);
  const short = Math.min(w, h);
  const focal = short * 0.73;
  const distance = Math.max(2.25, focal / Math.max(short * 0.26, size * 0.53));
  // Keep moving along the arm after reaching it while the system comes into view.
  const radius = 0.58 + 0.02 * (variant % 4) + 0.055 * smooth(0.58, 0.91, q);
  const [tx, ty] = armPoint(radius, variant % 2);
  const angle = (variant % 6 - 2.5) * 0.26 + steer * 0.45;
  const tilt = 0.63 + steer * 0.52;
  const center = smooth(0.025, 0.32, q);
  return {
    x: tx * steer, y: ty * steer, depth: distance * (0.044 / distance) ** fly,
    c: Math.cos(angle), s: Math.sin(angle), ct: Math.cos(tilt), st: Math.sin(tilt),
    ox: x + (w / 2 - x) * center, oy: y + (h / 2 - y) * center, focal,
  };
}

const NEAR = 0.032;

function cameraPoint(x, y, z, c) {
  const dx = x - c.x, dy = y - c.y;
  const side = dx * c.c - dy * c.s, up = dx * c.s + dy * c.c;
  return [side, up * c.ct + z * c.st, c.depth + up * c.st - z * c.ct];
}

function screenPoint([side, up, depth], c) {
  const scale = c.focal / depth;
  return [c.ox + side * scale, c.oy - up * scale, scale];
}

function project(x, y, z, c) {
  const p = cameraPoint(x, y, z, c);
  return p[2] < NEAR ? null : screenPoint(p, c);
}

function projectSurface(poly, c, w, h) {
  const vertices = poly.map(([x, y, z]) => cameraPoint(x, y, z, c));
  const points = [];
  let a = vertices[vertices.length - 1];
  for (const b of vertices) {
    const front = b[2] >= NEAR;
    if ((a[2] >= NEAR) !== front) {
      const t = (NEAR - a[2]) / (b[2] - a[2]);
      points.push(screenPoint([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR], c).slice(0, 2));
    }
    if (front) points.push(screenPoint(b, c).slice(0, 2));
    a = b;
  }
  if (points.length < 3 || points.every(([x]) => x < 0) || points.every(([x]) => x > w)
    || points.every(([, y]) => y < 0) || points.every(([, y]) => y > h)) return null;
  return points;
}

/** Fly towards an arm (or back out). Each streak follows that star's own projected motion. */
export function galaxyFrame(p, w, h, source, inward = false) {
  const q = clamp(inward ? 1 - p : p, 0, 1);
  const opacity = smooth(0.035, 0.19, q) * (1 - smooth(0.73, 0.95, q));
  const points = [[], [], [], []], lights = [];
  if (!opacity || w <= 0 || h <= 0) return { opacity: 0, points, lights, disk: [] };
  const view = camera(q, w, h, source);
  // Resolve the arm's light into nearby clouds and individual stars as the camera enters.
  const diskOpacity = opacity * (1 - smooth(0.38, 0.55, q));
  const disk = diskOpacity ? surfaces.map((layer) => layer.map((poly) => projectSurface(poly, view, w, h)).filter(Boolean)) : [];
  const shutter = 0.004 + 0.005 * smooth(0.29, 0.56, q);
  const previous = camera(clamp(q + (inward ? shutter : -shutter), 0, 1), w, h, source);
  for (const [x, y, z, width, tone] of stars) {
    const pos = project(x, y, z, view);
    if (!pos) continue;
    const [px, py, scale] = pos;
    if (px < -6 || py < -6 || px > w + 6 || py > h + 6) continue;
    const size = clamp(width * scale, 0.56, 3.0);
    const prev = project(x, y, z, previous);
    const dx = prev ? px - prev[0] : 0, dy = prev ? py - prev[1] : 0;
    const travel = Math.hypot(dx, dy);
    if (travel > 1.6) {
      const ux = dx / travel, uy = dy / travel, tail = Math.min(travel, 26);
      points[tone].push([[px - ux * tail, py - uy * tail], [px + uy * size, py - ux * size],
        [px + ux * size, py + uy * size], [px - uy * size, py + ux * size]]);
    } else {
      points[tone].push([[px - size, py], [px, py - size], [px + size, py], [px, py + size]]);
    }
  }
  const extent = Math.hypot(w, h);
  for (const [x, y, z, width, tint, strength] of clouds) {
    const pos = project(x, y, z, view);
    if (!pos) continue;
    const [px, py, scale] = pos, size = Math.min(extent, width * scale * 2);
    if (px + size / 2 < 0 || py + size / 2 < 0 || px - size / 2 > w || py - size / 2 > h) continue;
    lights.push({ x: px, y: py, size, tint, opacity: opacity * strength, scale });
  }
  lights.sort((a, b) => a.scale - b.scale);
  return { opacity, points, lights, disk, diskOpacity };
}
