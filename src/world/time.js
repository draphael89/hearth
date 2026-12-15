// The spiral of time. History is a river that winds out from the first fire.
//
//   u  in [0,1]  how far along the river (and through history) a place is
//   d  metres    sideways from the river; negative = toward the centre of the disc
//
// The same numbers drive the land shader (see SPIRAL_GLSL), so nothing is ever typed twice.
import { TAU, clamp, lerp, mod } from '../core/math.js';

export const DISC_R = 2000;
export const TURNS = 2.25;          // 810 degrees
export const R0 = 260;              // the river begins this far from the centre
export const R1 = 1750;             // and leaves the disc here
export const THETA0 = 0.9;          // where on the compass history begins
export const POW = 1.15;

export const thetaAt = (u) => THETA0 + TAU * TURNS * u;
export const radiusAt = (u) => (u <= 0 ? Math.max(0, R0 * (1 + u * TURNS)) : R0 + (R1 - R0) * Math.pow(u, POW));
// Distance along the river in metres, and the river's own wander on top of the clean spiral.
export const arcAt = (u) => TAU * TURNS * (R0 * u + ((R1 - R0) * Math.pow(Math.max(u, 0), POW + 1)) / (POW + 1));
export const meander = (u) => {
  const s = arcAt(u), a = (14 + 74 * clamp(u * 2.2)) * clamp((1.0 - u) * 16 + 0.12) * clamp(u * 40);
  return a * (Math.sin(s / 212 + 0.6) * 0.52 + Math.sin(s / 127 + 2.1) * 0.34 + Math.sin(s / 61 + 4.0) * 0.12);
};
export function place(u, d = 0) {
  const t = thetaAt(u), r = radiusAt(u) + meander(u) + d;
  return [Math.cos(t) * r, Math.sin(t) * r];
}
// Unit vector downstream at u.
export function downstream(u) {
  const e = 0.0008, a = place(u - e), b = place(u + e);
  const x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}
// World position -> {u, d}. Picks the nearest arm of the spiral.
export function locate(x, z) {
  const r = Math.hypot(x, z), phi = mod(Math.atan2(z, x) - THETA0, TAU) / (TAU * TURNS);
  let best = null;
  for (let k = -1; k <= 2; k++) {
    const u = phi + k / TURNS;
    if (u < -1 / TURNS || u > 1.0001) continue;
    const d = r - radiusAt(u) - meander(Math.max(u, 0));
    if (!best || Math.abs(d) < Math.abs(best.d)) best = { u, d };
  }
  return best || { u: 1, d: r - R1 };
}
export const riverLevel = (u) => 42 * Math.pow(clamp(1 - u / 0.75), 1.25) + 1.2;
export const riverWidth = (u) => { const s = arcAt(u); return u < 0 ? 0 : lerp(6, 27, Math.pow(clamp(u), 0.8)) * (1 + 0.30 * Math.sin(s / 93 + 1) * Math.sin(s / 41)); };

// Chapters. u ranges in degrees of the 810-degree spiral; years are negative for BCE.
const deg = (a) => a / 810;
export const CHAPTERS = [
  { id: 'fire',     name: 'The First Fire', short: 'Fire',     u: [0, deg(70)],          years: [-300000, -70000] },
  { id: 'walk',     name: 'The Long Walk', short: 'Walk',      u: [deg(70), deg(170)],   years: [-70000, -10000] },
  { id: 'seed',     name: 'The Seed',           u: [deg(170), deg(260)],  years: [-10000, -3500] },
  { id: 'rivers',   name: 'The River Cities', short: 'Rivers',   u: [deg(260), deg(370)],  years: [-3500, -800] },
  { id: 'marble',   name: 'The Question',       u: [deg(370), deg(480)],  years: [-800, 400] },
  { id: 'faith',    name: 'The Roads of Faith', short: 'Faith', u: [deg(480), deg(590)],  years: [400, 1400] },
  { id: 'oceans',   name: 'The Edges Meet', short: 'Oceans',     u: [deg(590), deg(665)],  years: [1400, 1760] },
  { id: 'engine',   name: 'The Engine',         u: [deg(665), deg(715)],  years: [1760, 1914] },
  { id: 'storm',    name: 'The Storm',          u: [deg(715), deg(740)],  years: [1914, 1945] },
  { id: 'electric', name: 'The Electric Night', short: 'Electric', u: [deg(740), deg(785)],  years: [1945, 2026] },
  { id: 'unbuilt',  name: 'The Unbuilt',        u: [deg(785), 1],         years: [2026, 2100] },
];
export const chapterAt = (u) => CHAPTERS.find((c) => u < c.u[1]) || CHAPTERS[CHAPTERS.length - 1];
// Long chapters of deep time are stretched logarithmically so a day's walk near
// the end is not the same as a day's walk near the beginning.
export function yearAt(u) {
  u = clamp(u);
  const c = chapterAt(u), t = clamp((u - c.u[0]) / (c.u[1] - c.u[0]));
  const a = 2100 - c.years[0] + 60, b = 2100 - c.years[1] + 60;
  return 2160 - a * Math.pow(b / a, t);
}
export function uAtYear(y) {
  y = clamp(y, -300000, 2100);
  const c = CHAPTERS.find((k) => y <= k.years[1]) || CHAPTERS[CHAPTERS.length - 1];
  const a = 2160 - c.years[0], b = 2160 - c.years[1];
  const t = Math.log((2160 - y) / a) / Math.log(b / a);
  return lerp(c.u[0], c.u[1], clamp(t));
}
export function yearLabel(y) {
  if (y < -20000) return `${(Math.round(-y / 1000) * 1000).toLocaleString('en-US')} years ago`;
  if (y < -9999) return `${(Math.round(-y / 500) * 500).toLocaleString('en-US')} BCE`;
  if (y < -3000) return `${(Math.round(-y / 100) * 100).toLocaleString('en-US')} BCE`;
  if (y < 0) return `${Math.round(-y / 10) * 10} BCE`;
  if (y < 1000) return `${Math.max(1, Math.round(y / 10) * 10)} CE`;
  if (y > 2026.5) return 'not yet';
  return `${Math.round(y)}`;
}

export const SPIRAL_GLSL = /* glsl */`
const float TAU_ = 6.28318530718;
const float TURNS = ${TURNS.toFixed(4)};
const float SR0 = ${R0.toFixed(1)};
const float SR1 = ${R1.toFixed(1)};
const float THETA0 = ${THETA0.toFixed(4)};
const float DISC_R = ${DISC_R.toFixed(1)};
float radiusAt(float u) { return u <= 0.0 ? max(0.0, SR0 * (1.0 + u * TURNS)) : SR0 + (SR1 - SR0) * pow(u, ${POW.toFixed(3)}); }
float arcAt(float u) { return TAU_ * TURNS * (SR0 * u + (SR1 - SR0) * pow(max(u, 0.0), ${(POW + 1).toFixed(3)}) / ${(POW + 1).toFixed(3)}); }
float meander(float u) {
  float s = arcAt(u), a = (14.0 + 74.0 * clamp(u * 2.2, 0.0, 1.0)) * clamp((1.0 - u) * 16.0 + 0.12, 0.0, 1.0) * clamp(u * 40.0, 0.0, 1.0);
  return a * (sin(s / 212.0 + 0.6) * 0.52 + sin(s / 127.0 + 2.1) * 0.34 + sin(s / 61.0 + 4.0) * 0.12);
}
float riverLevel(float u) { return 42.0 * pow(clamp(1.0 - u / 0.75, 0.0, 1.0), 1.25) + 1.2; }
float riverWidth(float u) { float s = arcAt(u); return u < 0.0 ? 0.0 : mix(6.0, 27.0, pow(clamp(u, 0.0, 1.0), 0.8)) * (1.0 + 0.30 * sin(s / 93.0 + 1.0) * sin(s / 41.0)); }
`;
