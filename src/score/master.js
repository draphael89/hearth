// Loudness (BS.1770), gentle bus compression and a true-peak limiter.
import { SR, db, clamp } from './dsp.js';
export function kPower(L, R, hop = SR / 10) { // K-weighted energy per 100 ms
  const out = new Float64Array(Math.ceil(L.length / hop));
  for (const x of [L, R]) { let a1 = 0, a2 = 0, b1 = 0, b2 = 0; for (let i = 0; i < x.length; i++) { const u = x[i], y = 1.53512485958697 * u + a1; a1 = -2.69169618940638 * u + 1.69065929318241 * y + a2; a2 = 1.19839281085285 * u - 0.73248077421585 * y; const z = y + b1; b1 = -2 * y + 1.99004745483398 * z + b2; b2 = y - 0.99007225036621 * z; out[(i / hop) | 0] += z * z; } }
  return out;
}
const toL = (p) => -0.691 + 10 * Math.log10(p + 1e-20);
export function loudness(L, R) {
  const hop = SR / 10, p = kPower(L, R, hop), B = []; for (let i = 0; i + 4 <= p.length; i++) B.push((p[i] + p[i + 1] + p[i + 2] + p[i + 3]) / (4 * hop));
  const g1 = B.filter((x) => toL(x) > -70); if (!g1.length) return { I: -120, M: B.map(toL) }; const m = g1.reduce((a, b) => a + b, 0) / g1.length, g2 = g1.filter((x) => toL(x) > toL(m) - 10);
  return { I: toL(g2.reduce((a, b) => a + b, 0) / g2.length), M: B.map(toL) };
}
export function compress(L, R, { th = -19, ratio = 1.7, knee = 10, at = 0.03, rel = 0.28 } = {}) {
  const ka = 1 - Math.exp(-1 / (at * SR)), kr = 1 - Math.exp(-1 / (rel * SR)), kd = 1 - Math.exp(-1 / (0.012 * SR)); let e = 0, g = 0, max = 0;
  for (let i = 0; i < L.length; i += 1) {
    const s = (L[i] * L[i] + R[i] * R[i]) * 0.5; e += (s - e) * kd;
    if ((i & 15) === 0) { const x = 10 * Math.log10(e + 1e-12) - th; let o = 0; if (x > knee / 2) o = x * (1 - 1 / ratio); else if (x > -knee / 2) o = ((1 - 1 / ratio) * (x + knee / 2) ** 2) / (2 * knee); compress.t = o; }
    g += (compress.t - g) * (compress.t > g ? ka : kr); if (g > max) max = g; const m = Math.exp(-g * 0.115129); L[i] *= m; R[i] *= m;
  }
  return max;
}
// 4x interpolation for peaks between samples: windowed sinc, 12 taps a phase.
const FIR = [1, 2, 3].map((k) => { const h = new Float64Array(12); let s = 0; for (let i = 0; i < 12; i++) { const x = i - 5.5 - (k / 4 - 0.5), w = 0.5 + 0.5 * Math.cos((Math.PI * x) / 6.5); h[i] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w; s += h[i]; } return h.map((v) => v / s); });
export function truePeaks(x) { const n = x.length, p = new Float32Array(n); for (let i = 0; i < n; i++) { let m = Math.abs(x[i]); if (i >= 5 && i < n - 6 && m > 0.2) for (let k = 0; k < 3; k++) { const h = FIR[k]; let s = 0; for (let j = 0; j < 12; j++) s += h[j] * x[i - 5 + j]; s = Math.abs(s); if (s > m) m = s; } p[i] = m; } return p; }
export function limit(L, R, ceilDb = -1.2, look = 0.004) {
  const c = db(ceilDb), n = L.length, W = Math.round(look * SR), a = truePeaks(L), b = truePeaks(R), need = new Float32Array(n); let hit = 0;
  for (let i = 0; i < n; i++) { const m = Math.max(a[i], b[i], i + 1 < n ? a[i + 1] : 0, i + 1 < n ? b[i + 1] : 0); need[i] = m > c ? c / m : 1; if (m > c) hit++; }
  // sliding minimum over +-W, slow release, then a short average so the gain never jumps
  const q = new Int32Array(n); let h = 0, t = 0; const mn = new Float32Array(n); for (let i = 0; i < n + W; i++) { if (i < n) { while (t > h && need[q[t - 1]] >= need[i]) t--; q[t++] = i; } const j = i - W; if (j >= 0) { while (q[h] < j - W) h++; mn[j] = need[q[h]]; } }
  const kr = 1 - Math.exp(-1 / (0.09 * SR)); let g = 1, sum = 0, min = 1; const hist = new Float32Array(W).fill(1); sum = W; for (let i = 0; i < n; i++) { g = mn[i] < g ? mn[i] : g + (mn[i] - g) * kr; const k = i % W; sum += g - hist[k]; hist[k] = g; need[i] = sum / W; }
  for (let i = 0; i < n; i++) { const j = Math.min(n - 1, i + (W >> 1)), m = need[j]; if (m < min) min = m; L[i] *= m; R[i] *= m; }
  let over = 0; for (let i = 0; i < n; i++) if (need[i] < 0.84) over++; // seconds spent more than 1.5 dB down
  return { hit, reduction: 20 * Math.log10(min), busy: over / SR };
}
