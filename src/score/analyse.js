// Ears made of arithmetic: pitch tracking, spectra, band levels, onsets.
import { SR, fft, TAU } from './dsp.js';
export const mono = (L, R) => { const m = new Float32Array(L.length); for (let i = 0; i < m.length; i++) m[i] = (L[i] + R[i]) * 0.5; return m; };
// YIN. Returns [{t, f, conf}] every hop seconds.
export function pitch(x, t0, t1, { lo = 60, hi = 1500, win = 0.046, hop = 0.02, th = 0.25 } = {}) {
  const W = Math.round(win * SR), maxL = Math.ceil(SR / lo), minL = Math.floor(SR / hi), out = [], d = new Float64Array(maxL + 2);
  for (let t = t0; t < t1; t += hop) {
    const s = Math.round(t * SR); if (s + W + maxL + 2 >= x.length) break; let run = 0, best = -1, bv = 1; d[0] = 1; let e = 0; for (let i = 0; i < W; i++) e += x[s + i] * x[s + i];
    const c = new Float64Array(maxL + 2).fill(1); for (let L = 1; L <= maxL + 1; L++) { let q = 0; for (let i = 0; i < W; i += 2) { const z = x[s + i] - x[s + i + L]; q += z * z; } run += q; d[L] = q; c[L] = (q * L) / (run + 1e-20); }
    for (let L = minL; L <= maxL; L++) if (c[L] < th && c[L] <= c[L - 1] && c[L] <= c[L + 1]) { best = L; bv = c[L]; break; } if (best < 0) for (let L = minL; L <= maxL; L++) if (c[L] < bv) { bv = c[L]; best = L; }
    const a = c[best - 1], b = c[best], g = c[best + 1], sh = (a - g) / (2 * (a - 2 * b + g) + 1e-20); out.push({ t: t + win / 2, f: SR / (best + Math.max(-1, Math.min(1, sh))), conf: 1 - bv, rms: Math.sqrt(e / W) });
  }
  return out;
}
export function spectrum(x, t0, t1, N = 16384) { const re = new Float64Array(N), im = new Float64Array(N), P = new Float64Array(N / 2); let k = 0; for (let s = Math.round(t0 * SR); s + N <= Math.min(x.length, Math.round(t1 * SR)); s += N / 2, k++) { for (let i = 0; i < N; i++) { re[i] = x[s + i] * (0.5 - 0.5 * Math.cos((TAU * i) / N)); im[i] = 0; } fft(re, im); for (let i = 0; i < N / 2; i++) P[i] += re[i] * re[i] + im[i] * im[i]; } for (let i = 0; i < N / 2; i++) P[i] /= Math.max(1, k) * N * N * 0.09375; return P; }
export const BANDS = [[20, 45], [45, 90], [90, 180], [180, 355], [355, 710], [710, 1400], [1400, 2800], [2800, 5600], [5600, 11000], [11000, 20000]];
export const bandDb = (P, a, b) => { const N = P.length * 2; let s = 0; for (let i = Math.ceil((a * N) / SR); i < (b * N) / SR; i++) s += P[i]; return 10 * Math.log10(s + 1e-20); };
export const cents = (f, g) => 1200 * Math.log2(f / g);
