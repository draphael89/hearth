// Small signal-processing kit. Everything is 48 kHz, double precision inside, Float32 in the buffers.
export const SR = 48000, TAU = Math.PI * 2;
export const db = (x) => Math.pow(10, x / 20);
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed) {
  let s = (typeof seed === 'string' ? hash(seed) : seed) >>> 0;
  const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.u = (a, b) => a + (b - a) * r();
  r.n = () => (r() + r() + r() + r() - 2) * 1.7320508; // near-gaussian, sd 1
  r.pick = (a) => a[Math.floor(r() * a.length)];
  r.int = (a, b) => Math.floor(r.u(a, b + 1));
  return r;
}
// Fast white noise, -1..1.
export class Noise { constructor(seed) { this.s = (typeof seed === 'string' ? hash(seed) : seed) | 1; } run() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x; return x * 4.656612873e-10; } }
// A stretch of stereo time that instruments write into.
export class Bus {
  constructor(t0, secs, L, R) { this.t0 = t0; this.n = Math.ceil(secs * SR); this.L = L || new Float32Array(this.n); this.R = R || new Float32Array(this.n); }
  i(t) { return Math.round((t - this.t0) * SR); }
}
export const panGains = (p) => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; return [Math.cos(a) * 1.4142, Math.sin(a) * 1.4142]; };
// Breakpoints [[t, value], ...] -> value at t (straight lines).
export function curve(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return x + ((y - x) * (t - a)) / (b - a); }
  return pts[pts.length - 1][1];
}

export class Biquad {
  constructor(type, f, q, g) { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; if (type) this.set(type, f, q, g); }
  set(type, f, q = 0.7071, gain = 0) {
    const w = (TAU * Math.min(f, SR * 0.48)) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q); let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
    else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; } // 0 dB at the peak
    else if (type === 'pk') { const A = Math.pow(10, gain / 40); b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    else if (type === 'ls' || type === 'hs') {
      const A = Math.pow(10, gain / 40), k = 2 * Math.sqrt(A) * al, m = type === 'ls' ? 1 : -1;
      b0 = A * (A + 1 - m * (A - 1) * c + k); b1 = m * 2 * A * (A - 1 - m * (A + 1) * c); b2 = A * (A + 1 - m * (A - 1) * c - k);
      a0 = A + 1 + m * (A - 1) * c + k; a1 = -m * 2 * (A - 1 + m * (A + 1) * c); a2 = A + 1 + m * (A - 1) * c - k;
    } else throw new Error(type);
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0; return this;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}
// State-variable filter for moving cutoffs.
export class Svf {
  constructor(f = 1000, q = 0.7071) { this.s1 = 0; this.s2 = 0; this.lp = 0; this.bp = 0; this.hp = 0; this.set(f, q); }
  set(f, q) { const g = Math.tan((Math.PI * Math.min(Math.max(f, 10), SR * 0.45)) / SR); this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  run(x) { const v3 = x - this.s2, v1 = this.a1 * this.s1 + this.a2 * v3, v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3; this.s1 = 2 * v1 - this.s1; this.s2 = 2 * v2 - this.s2; this.lp = v2; this.bp = v1 * this.k; this.hp = x - this.k * v1 - v2; return v2; }
}
export class OnePole { constructor(f) { this.y = 0; this.set(f); } set(f) { this.a = 1 - Math.exp((-TAU * f) / SR); } run(x) { return (this.y += this.a * (x - this.y)); } }
// Slow random wander, sd about 1, `rate` new points a second, read at control rate.
export class Drift {
  constructor(r, rate) { this.r = r; this.rate = rate; this.a = r.n(); this.b = r.n(); this.x = r(); }
  step(dt) { this.x += dt * this.rate; while (this.x >= 1) { this.x -= 1; this.a = this.b; this.b = this.r.n(); } const t = this.x * this.x * (3 - 2 * this.x); return this.a + (this.b - this.a) * t; }
}

// Band-limited single-cycle tables: one per half octave of allowed harmonics.
export const TS = 4096;
const HCOUNT = [1, 2, 3, 4, 6, 8, 11, 16, 23, 32, 45, 64, 91, 128, 181, 256, 362, 512];
export class Tables {
  constructor(amp) {
    this.t = HCOUNT.map((H) => {
      const y = new Float32Array(TS + 1);
      for (let n = 1; n <= H; n++) { const a = amp(n); if (!a) continue; const w = (TAU * n) / TS, c = 2 * Math.cos(w); let y0 = 0, y1 = -Math.sin(w); for (let i = 0; i < TS; i++) { y[i] += a * y0; const y2 = c * y0 - y1; y1 = y0; y0 = y2; } }
      y[TS] = y[0]; return y;
    });
  }
  pick(f, top = 20000) { const H = top / f; let k = 0; while (k + 1 < HCOUNT.length && HCOUNT[k + 1] <= H) k++; return this.t[k]; }
}
let _saw, _reed, _glot;
export const sawTables = () => (_saw ||= new Tables((n) => 0.6 / n));
export const reedTables = () => (_reed ||= new Tables((n) => (0.35 * (n % 2 ? 1 : 0.62)) / Math.pow(n, 0.55)));
export const glotTables = () => (_glot ||= new Tables((n) => (0.6 / n) * (n === 1 ? 0.8 : 1)));
export const readTable = (tab, ph) => { const x = ph * TS, i = x | 0; return tab[i] + (tab[i + 1] - tab[i]) * (x - i); };

// Decaying sine modes, written straight into a bus. modes: [{f, a, t60, p?, pan?}]
export function ring(bus, t, modes, { pan = 0, gain = 1, attack = 0, max = 30, damp = null } = {}) {
  const i0 = bus.i(t);
  for (const m of modes) {
    if (m.f > SR * 0.45 || m.a === 0) continue;
    const len = Math.min(Math.round(Math.min(m.t60 * 1.25, max) * SR), bus.n - i0); if (len <= 0) continue;
    const w = (TAU * m.f) / SR, rr = Math.pow(0.001, 1 / (m.t60 * SR)), c = 2 * rr * Math.cos(w), r2 = rr * rr, ph = m.p || 0;
    const [gl, gr] = panGains(pan + (m.pan || 0)), L = bus.L, R = bus.R, A = m.a * gain, at = Math.round(attack * SR);
    let y1 = A * Math.sin(ph - w) / rr, y2 = A * Math.sin(ph - 2 * w) / r2;
    const fade = Math.min(len, 2400), dampAt = damp ? Math.round(damp.after * SR) : 1e12, dk = damp ? Math.pow(0.001, 1 / (damp.t60 * SR)) : 1; let dg = 1;
    for (let i = 0; i < len; i++) {
      const y = c * y1 - r2 * y2; y2 = y1; y1 = y; let g = 1;
      if (i < at) g = i / at; if (i > len - fade) g *= (len - i) / fade; if (i > dampAt) { dg *= dk; g *= dg; if (dg < 1e-4) break; }
      const j = i0 + i; if (j >= 0) { L[j] += y * gl * g; R[j] += y * gr * g; }
    }
  }
}
// Short shaped noise through a band-pass: clicks, hammers, crackles, sticks.
export function burst(bus, t, { f = 2000, q = 1, a = 0.2, t60 = 0.05, pan = 0, attack = 0.0005, type = 'bp', seed = 1 } = {}) {
  const i0 = bus.i(t), n = Math.min(Math.round((t60 * 1.2 + attack) * SR) + 8, bus.n - i0); if (n <= 0) return;
  const nz = new Noise((seed * 7919 + i0) | 0), flt = new Biquad(type, f, q), k = Math.pow(0.001, 1 / (t60 * SR)), at = Math.max(1, attack * SR), [gl, gr] = panGains(pan); let e = a;
  for (let i = 0; i < n; i++) { const g = i < at ? i / at : 1; if (i >= at) e *= k; const y = flt.run(nz.run()) * e * g, j = i0 + i; if (j >= 0) { bus.L[j] += y * gl; bus.R[j] += y * gr; } }
}
// Run a chain of fixed filters over a whole bus. spec: [[type, f, q, dB], ...]
export function eq(bus, spec) {
  for (const ch of [bus.L, bus.R]) { const fs = spec.map((s) => new Biquad(...s)); for (let i = 0; i < ch.length; i++) { let x = ch[i]; for (let k = 0; k < fs.length; k++) x = fs[k].run(x); ch[i] = x; } }
  return bus;
}
// A resonant wooden (or skin, or shell) body: parallel band-passes added to the direct sound. modes: [[f, q, gain], ...]
export function body(bus, modes, dry = 0.5) {
  [bus.L, bus.R].forEach((ch, c) => { const fs = modes.map(([f, q]) => new Biquad('bp', f * (c ? 1.012 : 0.988), q)), g = modes.map((m) => m[2]); for (let i = 0; i < ch.length; i++) { const x = ch[i]; let y = x * dry; for (let k = 0; k < fs.length; k++) y += fs[k].run(x) * g[k]; ch[i] = y; } });
  return bus;
}
export function fadeBus(bus, pts) { const N = 64; let g0 = curve(pts, bus.t0); for (let i = 0; i < bus.n; i += N) { const g1 = curve(pts, bus.t0 + (i + N) / SR), m = Math.min(N, bus.n - i); for (let k = 0; k < m; k++) { const g = g0 + ((g1 - g0) * k) / N; bus.L[i + k] *= g; bus.R[i + k] *= g; } g0 = g1; } return bus; }

// Real FFT magnitude helper (radix-2, in place complex).
export function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -TAU / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1; for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < h; k++) { const p = i + k, q = p + h, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
}
