// Rooms. A sixteen-line feedback delay network with slow modulation, input diffusion and a few early reflections.
// Every room is scaled so that a steady sound comes back as loud as it went in; parts then choose how much they send.
import { SR, TAU, Biquad, Noise } from './dsp.js';
export const ROOMS = {
  //          seconds low / high, size, pre-delay, low cut, high cut, early reflections [ms, gain]
  open: { lo: 1.1, hi: 0.35, size: 1.5, pre: 0.03, cut: 200, top: 4200, early: [[47, 0.35], [83, -0.3], [131, 0.24], [210, -0.17], [290, 0.1]], late: 0.5 },
  cave: { lo: 2.7, hi: 0.7, size: 0.85, pre: 0.014, cut: 230, top: 5200, early: [[11, 0.5], [17, -0.4], [29, 0.4], [41, -0.3], [59, 0.2]], late: 1 },
  temple: { lo: 2.4, hi: 0.8, size: 1.0, pre: 0.018, cut: 280, top: 6500, early: [[13, 0.45], [23, 0.4], [37, -0.3], [53, 0.25]], late: 1 },
  cathedral: { lo: 6.0, hi: 1.3, size: 1.55, pre: 0.045, cut: 260, top: 6000, early: [[31, 0.3], [49, -0.3], [71, 0.28], [97, -0.2], [139, 0.16]], late: 1 },
  stage: { lo: 1.3, hi: 0.6, size: 0.7, pre: 0.01, cut: 280, top: 7500, early: [[9, 0.45], [15, -0.4], [22, 0.35], [34, -0.25]], late: 1 },
  hall: { lo: 2.5, hi: 0.9, size: 1.15, pre: 0.024, cut: 290, top: 7500, early: [[17, 0.4], [27, -0.35], [39, 0.3], [56, -0.25], [74, 0.18]], late: 1 },
  works: { lo: 1.8, hi: 0.8, size: 0.9, pre: 0.012, cut: 220, top: 6500, early: [[12, 0.5], [21, -0.45], [33, 0.4], [47, -0.3]], late: 1 },
  war: { lo: 3.2, hi: 0.8, size: 1.3, pre: 0.03, cut: 120, top: 5000, early: [[43, 0.4], [88, -0.35], [160, 0.3]], late: 1 },
  space: { lo: 9.0, hi: 2.4, size: 1.6, pre: 0.06, cut: 240, top: 9000, early: [], late: 1 },
};
const MS = [29.71, 31.93, 34.13, 37.39, 41.17, 43.73, 47.93, 53.33, 59.93, 61.37, 67.13, 71.93, 77.31, 83.91, 89.33, 97.17];
const SI = [1, -1, 1, 1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, -1, 1], SA = [1, 1, -1, 1, -1, -1, 1, 1, 1, -1, 1, -1, 1, -1, 1, -1], SB = [1, -1, 1, 1, 1, -1, -1, 1, -1, 1, 1, 1, -1, -1, 1, 1];
function network(inL, inR, R) {
  const n = inL.length, outL = new Float32Array(n), outR = new Float32Array(n), M = 16384, mask = M - 1, lines = MS.map(() => new Float32Array(M)), len = MS.map((m) => (m * R.size * SR) / 1000), p = new Float64Array(16), k = new Float64Array(16), st = new Float64Array(16), x = new Float64Array(16);
  for (let i = 0; i < 16; i++) { const d = len[i] / SR, g = Math.pow(10, (-3 * d) / R.lo), h = Math.pow(10, (-3 * d) / R.hi), q = h / g; p[i] = (1 - q) / (1 + q); k[i] = g; }
  const pre = Math.round(R.pre * SR), hp = [0, 1].map(() => new Biquad('hp', R.cut, 0.6)), lp = [0, 1].map(() => new Biquad('lp', R.top, 0.6));
  const AP = [[229, 0.7], [173, 0.7], [613, 0.62], [449, 0.62]].map(([d, g], i) => [0, 1].map((c) => ({ d: d + c * 11 + i, g, b: new Float32Array(1024) })));
  const early = R.early.map(([ms, g], i) => ({ l: Math.round(ms * 48), r: Math.round(ms * 48 * (1.07 + 0.03 * i)), g })), mod = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ w: (TAU * (0.31 + 0.083 * i)) / SR, a: 5 + i * 0.7 })); let w = 0; const off = new Float64Array(16);
  const pl = new Float32Array(n + pre), pr = new Float32Array(n + pre); for (let i = 0; i < n; i++) { pl[i + pre] = lp[0].run(hp[0].run(inL[i])); pr[i + pre] = lp[1].run(hp[1].run(inR[i])); }
  for (let i = 0; i < n; i++, w = (w + 1) & mask) {
    if ((i & 31) === 0) for (let m = 0; m < 8; m++) off[m * 2] = mod[m].a * Math.sin(mod[m].w * i);
    let a = pl[i], b = pr[i]; const ap = i & 1023;
    for (let q = 0; q < 4; q++) { const A = AP[q][0], B = AP[q][1]; let d = A.b[(ap - A.d) & 1023], v = a - A.g * d; A.b[ap] = v; a = d + A.g * v; d = B.b[(ap - B.d) & 1023]; v = b - B.g * d; B.b[ap] = v; b = d + B.g * v; }
    for (let q = 0; q < 16; q++) { const D = len[q] + off[q], di = D | 0, fr = D - di, L = lines[q], y = L[(w - di) & mask] * (1 - fr) + L[(w - di - 1) & mask] * fr; st[q] = k[q] * (1 - p[q]) * y + p[q] * st[q]; x[q] = st[q]; }
    let l = 0, r = 0; for (let q = 0; q < 16; q++) { l += x[q] * SA[q]; r += x[q] * SB[q]; }
    for (let h = 8; h; h >>= 1) for (let q = 0; q < 16; q++) if (!(q & h)) { const u = x[q], v = x[q + h]; x[q] = u + v; x[q + h] = u - v; }
    for (let q = 0; q < 16; q++) lines[q][w] = x[q] * 0.25 + (q & 1 ? b : a) * SI[q] * 0.35;
    l *= R.late; r *= R.late; for (let e = 0; e < early.length; e++) { const E = early[e]; if (i > E.r) { l += pl[i - E.l] * E.g * 0.9 + pr[i - E.l] * E.g * 0.2; r += pr[i - E.r] * E.g * 0.9 + pl[i - E.r] * E.g * 0.2; } }
    outL[i] = l; outR[i] = r;
  }
  return [outL, outR];
}
const trims = {};
export function trim(name) { // steady pinkish noise in, same level out
  if (trims[name]) return trims[name];
  const n = SR * 3, a = new Float32Array(n), b = new Float32Array(n), na = new Noise(77), nb = new Noise(991), f = new Biquad('bp', 800, 0.4), g = new Biquad('bp', 800, 0.4); for (let i = 0; i < n; i++) { a[i] = f.run(na.run()); b[i] = g.run(nb.run()); }
  const [l, r] = network(a, b, { ...ROOMS[name], lo: Math.min(ROOMS[name].lo, 4) }); let e = 0, x = 0; for (let i = n >> 1; i < n; i++) { e += a[i] * a[i] + b[i] * b[i]; x += l[i] * l[i] + r[i] * r[i]; }
  return (trims[name] = Math.sqrt(e / x));
}
export function reverb(inL, inR, name) { const g = trim(name), [l, r] = network(inL, inR, ROOMS[name]); for (let i = 0; i < l.length; i++) { l[i] *= g; r[i] *= g; } return [l, r]; }
