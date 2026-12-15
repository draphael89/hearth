// Fire, wind, water, animals, people and machines. Each sound has a steady bed and separate events,
// so that the same code can run through the film or be closed into a seamless loop.
import { SR, TAU, Svf, Biquad, OnePole, Noise, Drift, Bus, rng, ring, burst, panGains, clamp, smooth, glotTables, readTable, hash } from './dsp.js';

// Noise through a band whose centre, width and level wander. fn(t, drifts) -> [f, q, g]
function bed(bus, seed, type, fn, rates = [0.4, 1.5, 6]) {
  const r = rng(seed); for (const ch of [bus.L, bus.R]) { const nz = new Noise(r() * 1e9), s = new Svf(500, 1), ds = rates.map((x) => new Drift(r, x)); let g0 = -1; for (let b = 0; b < bus.n; b += 64) { const [f, q, g] = fn(bus.t0 + b / SR, ds.map((d) => d.step(64 / SR))); if (g0 < 0) g0 = g; s.set(f, q); for (let i = 0; i < 64 && b + i < bus.n; i++) { s.run(nz.run()); ch[b + i] += (type === 'lp' ? s.lp : type === 'hp' ? s.hp : s.bp) * (g0 + ((g - g0) * i) / 64); } g0 = g; } }
}
function tone(bus, t, d, f, amp, pan) { // a sine whose pitch and level are functions of 0..1
  const i0 = bus.i(t), n = Math.min(Math.round(d * SR), bus.n - i0), [gl, gr] = panGains(pan); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; ph += f(u) / SR; const y = Math.sin(TAU * ph) * amp(u), j = i0 + i; if (j >= 0) { bus.L[j] += y * gl; bus.R[j] += y * gr; } }
}
const poisson = (r, t0, t1, rate, fn) => { let t = t0; for (;;) { t += -Math.log(1 - r()) / rate; if (t >= t1) return; fn(t); } };

export const NATURE = {
  fire: {
    bed(b) { bed(b, 'f1', 'lp', (t, d) => [150 + 50 * d[1], 0.7, 0.16 * Math.max(0.1, 1 + 0.35 * d[2] + 0.3 * d[1])], [0.4, 2, 9]); bed(b, 'f2', 'bp', (t, d) => [420 + 120 * d[1], 0.8, 0.02 * Math.max(0, 1 + 0.5 * d[2])], [0.4, 2, 11]); bed(b, 'f3', 'hp', (t, d) => [3800, 0.7, 0.0035 * Math.max(0, 1 + 0.6 * d[1])]); },
    ev(b, t0, t1) { const r = rng('fire'); poisson(r, t0, t1, 13, (t) => { const a = Math.pow(r(), 5) * 0.55 + 0.012, p = r.u(-0.45, 0.45); burst(b, t, { f: r.u(900, 6500), q: r.u(0.7, 3), a, t60: r.u(0.003, 0.022), pan: p, seed: Math.round(r() * 1e6) }); if (a > 0.1) burst(b, t, { f: r.u(220, 600), q: 1, a: a * 0.7, t60: 0.03, pan: p, seed: Math.round(r() * 1e6) }); if (r() < 0.16) for (let k = 0, x = t; k < 7; k++) { x += r.u(0.008, 0.05); burst(b, x, { f: r.u(1500, 7500), q: 2, a: a * r.u(0.2, 0.7) + 0.01, t60: r.u(0.002, 0.01), pan: p + 0.1 * r.n(), seed: Math.round(r() * 1e6) }); } }); poisson(r, t0, t1, 0.35, (t) => { const p = r.u(-0.3, 0.3); ring(b, t, [{ f: r.u(110, 210), a: 1, t60: 0.05 }], { pan: p, gain: 0.14, attack: 0.001 }); burst(b, t, { f: 1700, q: 0.7, a: 0.4, t60: 0.014, pan: p, seed: Math.round(r() * 1e6) }); }); },
  },
  wind: { bed(b) { bed(b, 'w1', 'bp', (t, d) => [Math.max(120, 330 * Math.pow(2, 0.5 * d[0])), 1.1, 0.1 * Math.max(0.12, 1 + 0.5 * d[0] + 0.25 * d[1])], [0.35, 1.1, 6]); bed(b, 'w2', 'bp', (t, d) => [Math.max(300, 760 * Math.pow(2, 0.35 * d[0])), 5, 0.035 * Math.max(0, 0.6 + 0.8 * d[0] + 0.3 * d[1])], [0.45, 1.3, 6]); bed(b, 'w3', 'lp', (t, d) => [110, 0.7, 0.12 * Math.max(0.1, 1 + 0.5 * d[0])]); }, ev() {} },
  river: {
    bed(b) { bed(b, 'r1', 'bp', (t, d) => [620 + 60 * d[1], 0.6, 0.02 * (1 + 0.12 * d[2])]); bed(b, 'r2', 'bp', (t, d) => [2600, 0.5, 0.006 * (1 + 0.15 * d[2])]); bed(b, 'r3', 'lp', () => [200, 0.7, 0.03]); },
    ev(b, t0, t1) { const r = rng('river'); poisson(r, t0, t1, 95, (t) => { const f = 320 * Math.pow(9, r()), d = r.u(0.02, 0.09) * Math.sqrt(900 / f), a = 0.05 * Math.pow(r(), 2.5) * Math.pow(700 / f, 0.35) + 0.002, up = r.u(0.05, 0.5); tone(b, t, d * 3, (u) => f * (1 + up * u), (u) => a * Math.min(1, u * 40) * Math.exp(-u * 5.5), r.u(-0.8, 0.8)); }); },
  },
  sea: {
    bed(b) { bed(b, 's1', 'lp', (t, d) => [130, 0.6, 0.12 * (1 + 0.25 * d[0])]); bed(b, 's2', 'bp', (t, d) => [700, 0.5, 0.012 * (1 + 0.3 * d[0])]); },
    ev(b, t0, t1, every = 4.9) { // each wave gathers, breaks and drains away
      const r = rng('sea'); const n = Math.max(1, Math.round((t1 - t0) / every)); for (let k = 0; k < n; k++) { const t = t0 + ((k + 0.1 * r.n()) * (t1 - t0)) / n, D = 6.2, v = r.u(0.7, 1.1), p = r.u(-0.4, 0.4), i0 = b.i(t), N = Math.min(Math.round(D * SR), b.n - i0); for (const [ch, g] of [[b.L, panGains(p)[0]], [b.R, panGains(p)[1]]]) { const nz = new Noise(r() * 1e9), s = new Svf(500, 0.6), h = new Biquad('hp', 2500, 0.7); for (let i = 0; i < N; i++) { const x = i / SR; if (i % 64 === 0) s.set(x < 1.9 ? 260 + 2600 * Math.pow(x / 1.9, 3) : 700 + 2160 * Math.exp(-(x - 1.9) / 1.1), 0.6); const w = nz.run(), e = x < 1.9 ? Math.pow(x / 1.9, 2.2) : Math.exp(-(x - 1.9) / 1.25) * smooth(D, D - 1.5, x), hiss = x < 1.7 ? 0 : smooth(1.7, 2.3, x) * Math.exp(-(x - 2.3) / 0.9) * smooth(D, D - 1, x); s.run(w); const j = i0 + i; if (j >= 0) ch[j] += (s.lp * 0.1 * e + h.run(w) * 0.012 * hiss) * v * g; } } }
    },
  },
  birds: {
    bed(b) { bed(b, 'b1', 'bp', (t, d) => [2600 + 500 * d[0], 0.5, 0.0011 * Math.max(0.2, 1 + 0.6 * d[0] + 0.3 * d[1])]); bed(b, 'b2', 'lp', () => [300, 0.7, 0.004]); }, // leaves
    ev(b, t0, t1, rate = 1.5) { const r = rng('birds'); poisson(r, t0, t1, rate, (t) => { const kind = r(), p = r.u(-0.9, 0.9), far = r.u(0.25, 1); if (kind < 0.35) { let x = t, f = r.u(1900, 2700); for (let k = 0; k < r.int(3, 6); k++) { const f0 = f * r.pick([1, 1.122, 1.26, 0.89, 1.5]), d = r.u(0.07, 0.2), bend = r.u(-0.12, 0.2); tone(b, x, d, (u) => f0 * (1 + bend * Math.sin(u * 3)), (u) => 0.045 * far * Math.sin(Math.PI * u) ** 0.8, p); x += d + r.u(0.02, 0.09); } } else if (kind < 0.65) { const f = r.u(3600, 5200), n = r.int(6, 14), dt = r.u(0.045, 0.075); for (let k = 0; k < n; k++) tone(b, t + k * dt, dt * 0.75, (u) => f * (1.16 - 0.3 * u), (u) => 0.026 * far * Math.sin(Math.PI * u) * Math.min(1, (k + 1) / 3), p); } else if (kind < 0.85) { const f = r.u(2900, 4300); for (let k = 0; k < r.int(2, 3); k++) { tone(b, t + k * 0.42, 0.13, (u) => f * 1.2, (u) => 0.03 * far * Math.sin(Math.PI * u), p); tone(b, t + k * 0.42 + 0.17, 0.17, (u) => f * (1 - 0.05 * u), (u) => 0.03 * far * Math.sin(Math.PI * u), p); } } else { const f = r.u(430, 520); [0, 0.34, 0.9, 1.25].forEach((x, k) => tone(b, t + x, k === 1 ? 0.5 : 0.22, (u) => f * (1 + 0.06 * Math.sin(Math.PI * u)), (u) => 0.04 * far * Math.sin(Math.PI * u) ** 1.3, p)); } }); },
  },
  insects: {
    bed(b) { bed(b, 'i1', 'bp', (t, d) => [6100, 9, 0.004 * (0.8 + 0.3 * d[1]) * (0.75 + 0.25 * Math.sin(TAU * 46 * t))]); },
    ev(b, t0, t1) { const r = rng('insects'), L = t1 - t0; for (let c = 0; c < 8; c++) { const f = r.u(3900, 5100), per = L / Math.round(L / r.u(0.48, 0.95)), p = r.u(-0.9, 0.9), a = 0.018 * r.u(0.25, 1), n = r.int(3, 4), off = r() * per; for (let t = t0 + off; t < t1; t += per) { if (r() < 0.06) continue; const j = r.n() * 0.008; for (let k = 0; k < n; k++) tone(b, t + j + k * 0.034, 0.024, (u) => f * (1 + 0.008 * u), (u) => a * Math.sin(Math.PI * u) * (0.6 + 0.4 * k / n), p); } } },
  },
  market: {
    bed(b) { bed(b, 'm1', 'bp', (t, d) => [480, 0.7, 0.008 * (1 + 0.2 * d[1])]); bed(b, 'm2', 'lp', () => [180, 0.7, 0.02]); },
    ev(b, t0, t1) { // many people talking at once: no words, only the tunes of speech
      const r = rng('market'), tabs = glotTables(), VW = [[700, 1150, 2500], [450, 1800, 2550], [320, 2150, 2800], [480, 850, 2450], [340, 750, 2350], [560, 1500, 2500]];
      for (let s = 0; s < 22; s++) { const base = r() < 0.5 ? r.u(95, 140) : r.u(175, 260), p = r.u(-0.95, 0.95), near = Math.pow(r(), 1.5), [gl, gr] = panGains(p); let t = t0 + r() * 2.5; while (t < t1) { const syl = r.int(4, 13), f0 = base * r.u(0.9, 1.2); const bq = [0, 1, 2].map(() => new Biquad('bp', 800, 8)), lp = new OnePole(1200 + 4200 * near); let ph = 0; for (let k = 0; k < syl; k++) { const d = r.u(0.09, 0.2), v = r.pick(VW), i0 = b.i(t), N = Math.min(Math.round(d * SR), b.n - i0), a = r.u(0.5, 1) * (0.25 + 0.75 * near) * 0.07, up = r.n() * 0.08; v.forEach((f, q) => bq[q].set('bp', f * (base > 160 ? 1.15 : 1), 7 + q * 3)); for (let i = 0; i < N; i++) { const u = i / N, f = f0 * (1.12 - (0.25 * k) / syl + up * u); ph += f / SR; if (ph >= 1) ph -= 1; const x = readTable(tabs.pick(f), ph) * Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.7, y = lp.run(bq[0].run(x) + 0.5 * bq[1].run(x) + 0.4 * bq[2].run(x)) * a, j = i0 + i; if (j >= 0) { b.L[j] += y * gl; b.R[j] += y * gr; } } t += d + (r() < 0.12 ? 0.08 : 0.01); } t += r.u(0.3, 2.2); } }
      poisson(r, t0, t1, 0.8, (t) => ring(b, t, [{ f: r.u(1400, 3600), a: 1, t60: 0.14 }, { f: r.u(3700, 6400), a: 0.6, t60: 0.08 }], { pan: r.u(-0.8, 0.8), gain: 0.02 * r.u(0.3, 1), attack: 0.001 }));
    },
  },
  mill: {
    bed(b) { bed(b, 'ml1', 'lp', () => [140, 0.7, 0.07]); bed(b, 'ml2', 'bp', (t, d) => [1500, 0.6, 0.006 * (1 + 0.3 * d[2])]); },
    ev(b, t0, t1) { const r = rng('mill'), L = t1 - t0, n = Math.round(L / 0.75), p = L / n; for (let k = 0; k < n; k++) { const t = t0 + k * p; ring(b, t, [{ f: 58, a: 1, t60: 0.3 }, { f: 97, a: 0.5, t60: 0.2 }, { f: 171, a: 0.25, t60: 0.12 }], { gain: 0.2, attack: 0.004 }); burst(b, t, { f: 700, q: 0.8, a: 0.08, t60: 0.06, seed: k }); burst(b, t + p * 0.5, { f: 3800, q: 0.5, a: 0.05, t60: 0.26, attack: 0.03, pan: 0.2, seed: k + 50 }); for (let j = 0; j < 4; j++) burst(b, t + (p * j) / 4 + 0.004 * r.n(), { f: j % 2 ? 2100 : 1500, q: 2.5, a: 0.05, t60: 0.02, pan: -0.35, seed: k * 4 + j }); if (k % 4 === 1 || k % 4 === 2) ring(b, t + p * 0.25, [{ f: 1130, a: 1, t60: 0.5 }, { f: 1830, a: 0.7, t60: 0.35 }, { f: 2720, a: 0.6, t60: 0.28 }, { f: 4410, a: 0.5, t60: 0.2 }], { pan: 0.5, gain: 0.022 * r.u(0.7, 1), attack: 0.0006 }); } },
  },
  traffic: {
    bed(b) { bed(b, 't1', 'lp', (t, d) => [210 + 30 * d[1], 0.6, 0.11 * (1 + 0.12 * d[1])]); bed(b, 't2', 'bp', (t, d) => [760, 0.5, 0.012 * (1 + 0.2 * d[1])]); },
    ev(b, t0, t1) { const r = rng('traffic'), n = Math.round((t1 - t0) / 2.1); for (let k = 0; k < n; k++) { const t = t0 + ((k + 0.9 * r()) * (t1 - t0)) / n, D = r.u(3, 4.6), dir = r() < 0.5 ? 1 : -1, i0 = b.i(t), N = Math.min(Math.round(D * SR), b.n - i0), nz = new Noise(r() * 1e9), s = new Svf(700, 0.7), a = 0.05 * r.u(0.4, 1), f = r.u(70, 120); let ph = 0; for (let i = 0; i < N; i++) { const u = i / N, x = (u - 0.5) * 2, near = 1 / (1 + 22 * x * x), e = near * smooth(0, 0.15, u) * smooth(1, 0.85, u); if (i % 64 === 0) s.set(380 + 1300 * near, 0.7); s.run(nz.run()); ph += (f * (1 - 0.06 * Math.tanh(x * 5))) / SR; const y = (s.bp * 1.1 + 0.25 * Math.sin(TAU * ph) + 0.15 * Math.sin(TAU * ph * 2)) * a * e, q = panGains(dir * x * 0.8), j = i0 + i; if (j >= 0) { b.L[j] += y * q[0]; b.R[j] += y * q[1]; } } } const h = (t, f, d, p) => { for (const m of [1, 1.26]) tone(b, t, d, () => f * m, (u) => 0.006 * Math.min(1, u * 20) * smooth(1, 0.9, u), p); }; h(t0 + (t1 - t0) * 0.37, 392, 0.35, -0.6); h(t0 + (t1 - t0) * 0.41, 392, 0.6, -0.6); },
  },
};
// Through a stretch of film.
export function nature(bus, kind, t0, t1, ...a) { NATURE[kind].bed(bus); NATURE[kind].ev(bus, t0, t1, ...a); return bus; }
// Closed into a circle: the bed's overhang is cross-faded into its own beginning, the events' tails are folded back.
export function natureLoop(kind, n) {
  const X = Math.round(1.5 * SR), secs = n / SR, a = new Bus(0, (n + X) / SR), b = new Bus(0, secs + 8), out = new Bus(0, secs); NATURE[kind].bed(a); NATURE[kind].ev(b, 0, secs);
  for (const c of ['L', 'R']) { for (let i = 0; i < n; i++) { const u = (i / X) * Math.PI * 0.5; out[c][i] = i < X ? a[c][i] * Math.sin(u) + a[c][n + i] * Math.cos(u) : a[c][i]; } for (let i = 0; i < b.n; i++) out[c][i % n] += b[c][i]; }
  return out;
}
