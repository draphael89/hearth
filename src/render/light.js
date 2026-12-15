// The day. Sun and moon positions, and the one hand-set curve in the whole renderer: how wide the eye opens.
import * as THREE from 'three';
import { G } from './frame.js';
import { sunTransmittance } from './sky.js';
import { clamp, lerp, smooth } from '../core/math.js';

const key = (x, pts) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const a = pts[i - 1], b = pts[i], t = smooth(0, 1, (x - a[0]) / (b[0] - a[0])); return lerp(a[1], b[1], clamp(t)); } return pts[pts.length - 1][1]; };
// elevation (deg) -> exposure
const EXPOSURE = [[-18, 4.2], [-10, 3.3], [-5, 1.8], [-2, 1.0], [1, 0.70], [5, 0.53], [14, 0.39], [30, 0.29], [70, 0.25]];
export const HEADING = 1.69;   // compass bearing of sunrise, radians
// hour 0..24 -> sun. Noon is kept low enough to model form; the sun swings round the disc during the day.
export function sunAt(hour) { const a = ((hour - 6) / 12) * Math.PI, el = Math.sin(a) * 52, az = HEADING + ((hour - 6) / 12) * Math.PI * 0.92; return { el, az }; }
// All of history is one day, as in the film: the year on the dial -> the hour. Past 24 is the next morning.
const DAY = [[0, 1.5], [0.08, 3.6], [0.15, 5.3], [0.20, 6.5], [0.26, 7.8], [0.35, 9.4], [0.50, 12], [0.62, 14], [0.70, 15.4], [0.78, 16.7], [0.85, 17.5], [0.885, 18.1], [0.91, 18.9], [0.94, 22.2], [0.97, 24.6], [1, 30.5]];
export function dayHour(u) { let i = 1; while (i < DAY.length - 1 && DAY[i][0] < u) i++; const [a, h] = DAY[i - 1], [b, k] = DAY[i]; return h + (k - h) * Math.min(1, Math.max(0, (u - a) / (b - a))); }
export function setLight(el, az, opt = {}) {
  const e = (el * Math.PI) / 180; const sun = G.uSunDir.value.set(Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az));
  const mel = ((opt.moonEl ?? clamp(14 - el * 1.1, -30, 46)) * Math.PI) / 180, maz = opt.moonAz ?? az + Math.PI * 0.86; const moon = G.uMoonDir.value.set(Math.cos(mel) * Math.cos(maz), Math.sin(mel), Math.cos(mel) * Math.sin(maz));
  const T = sunTransmittance(sun.y), E = G.uSunE.value; const sc = G.uSunCol.value.set(T[0] * E, T[1] * E, T[2] * E); const night = G.uNight.value = smooth(-1, -11, el); const moonK = smooth(-3.5, -9, el) * smooth(-0.02, 0.15, moon.y) * (opt.moon ?? 1); const mc = G.uMoonCol.value.set(0.30, 0.40, 0.62).multiplyScalar(moonK * 0.40);
  const dayKey = el > -3.2; G.uKeyDir.value.copy(dayKey ? sun : moon); if (dayKey && sun.y < 0.012) { G.uKeyDir.value.y = 0.012; G.uKeyDir.value.normalize(); } G.uKeyCol.value.copy(dayKey ? sc : mc);
  // the eye gets used to the colour of the light, though never completely
  { const l = Math.max(1e-5, T[0] * 0.2126 + T[1] * 0.7152 + T[2] * 0.0722), k = 0.40 * smooth(-3, 3, el) * (opt.adapt ?? 1), w = [0, 1, 2].map((i) => Math.pow(l / Math.max(T[i], l * 0.16), k)); const wl = w[0] * 0.2126 + w[1] * 0.7152 + w[2] * 0.0722; // the low sun gilds everything, and the bright cloud sea all round throws light back up into the shade
    const gold = smooth(17, 6, el) * smooth(-2.5, 2.5, el), g = (opt.gold ?? 1) * gold; G.uFill.value = 1 + 0.55 * (opt.fill ?? 1) * gold + ((opt.fill ?? 1) - 1) * 0.5; G.uWhite.value.set((w[0] / wl) * (1 + 0.085 * g), (w[1] / wl) * (1 + 0.004 * g), (w[2] / wl) * (1 - 0.15 * g)); }
  const n = smooth(1, -9, el); G.uNightSky.value.set(0.0052, 0.0085, 0.0195).multiplyScalar(n * (opt.nightSky ?? 1)); G.uExposure.value = key(el, EXPOSURE) * (opt.ev ?? 1); G.uLamp.value = smooth(5, -4, el); G.uGlowAmt.value = G.uLamp.value; G.uHaze.value = opt.haze ?? lerp(1.0, 1.5, smooth(14, 0, Math.abs(el)));
}
