// Everything that is hit: piano, bells, bronze, tines, skins, snares, cymbals, feet, iron.
import { SR, TAU, Biquad, Noise, OnePole, Svf, rng, ring, burst, panGains, clamp, smooth, body } from './dsp.js';

export function piano(bus, notes, { gain = 0.3, seed = 'pno', width = 0.5, bright = 1, pedal = 0.6, partials = 40 } = {}) {
  const r = rng(seed);
  for (const n of notes) {
    const f = n.f, v = clamp(n.v, 0.03, 1.1), B = 0.00012 * Math.pow(f / 130, 1.1) + 0.00006, fc = bright * (420 + 4200 * Math.pow(v, 1.6)) * Math.pow(f / 262, 0.35), T = 11 * Math.pow(220 / f, 0.55), modes = [], pan = width * clamp((n.p - 64) / 36, -1, 1) * 0.7;
    for (let k = 1; k <= partials; k++) {
      const fk = k * f * Math.sqrt(1 + B * k * k); if (fk > 14000) break; const hit = Math.abs(Math.sin(k * Math.PI * 0.122)) * 0.9 + 0.1, a = (hit / Math.pow(k, 0.75)) * Math.exp(-Math.pow(fk / fc, 1.1) * 0.75), t = T / (1 + Math.pow(fk / 1900, 1.15)), s = 0.1 * r.n(); if (a < 2e-4) continue;
      modes.push({ f: fk * (1 - 0.00012), a: a * 0.6, t60: t * 0.38, pan: s }, { f: fk * (1 + 0.00016 + 0.0001 * r()), a: a * 0.4, t60: t, pan: -s });
    }
    const t = n.t + 0.004 * r.n(), g = gain * 0.5 * Math.pow(v, 1.35), hold = Math.max(n.d, pedal);
    ring(bus, t, modes, { pan, gain: g, attack: 0.0012, max: hold + 1.2, damp: { after: hold, t60: 0.35 + 0.3 * (f < 200 ? 1 : 0) } });
    burst(bus, t, { f: 190, q: 1.2, a: g * 0.9, t60: 0.05, pan, seed: n.p }); burst(bus, t, { f: 2600, q: 0.8, a: g * 0.22 * v, t60: 0.02, pan, seed: n.p + 1 });
  }
  return body(bus, [[92, 4, 0.12], [185, 5, 0.1], [310, 5, 0.06]], 1);
}
// Bells and bronze: partial ratios, levels and ringing times relative to the strike note.
const B = {
  church: { r: [[0.5, 0.5, 1.4], [1, 0.6, 1], [1.183, 0.48, 0.85], [1.506, 0.3, 0.6], [2, 1, 0.55], [2.514, 0.25, 0.35], [2.662, 0.3, 0.33], [3.011, 0.55, 0.3], [4.166, 0.4, 0.2], [5.433, 0.25, 0.13], [6.796, 0.16, 0.09], [8.215, 0.1, 0.06]], t: 9, beat: 0.0014, hit: 0.18 },
  glad: { r: [[0.5, 0.4, 1.4], [1, 0.7, 1], [1.26, 0.35, 0.8], [1.5, 0.3, 0.6], [2, 1, 0.55], [2.52, 0.22, 0.35], [3, 0.5, 0.3], [4.1, 0.4, 0.2], [5.4, 0.25, 0.13], [6.8, 0.16, 0.09], [8.2, 0.1, 0.06]], t: 6, beat: 0.0014, hit: 0.18 }, // a bell with a major third
  temple: { r: [[1, 1, 1.4], [1.98, 0.55, 0.9], [2.82, 0.45, 0.6], [3.6, 0.2, 0.4], [4.45, 0.22, 0.3], [5.9, 0.12, 0.2], [7.6, 0.08, 0.12]], t: 12, beat: 0.005, hit: 0.1 },
  bowl: { r: [[1, 1, 1], [2.71, 0.5, 0.7], [5.15, 0.2, 0.4], [8.1, 0.08, 0.2]], t: 10, beat: 0.003, hit: 0.03 },
  gender: { r: [[1, 1, 1], [2.756, 0.16, 0.25], [5.404, 0.07, 0.08], [8.93, 0.03, 0.04]], t: 3.2, beat: 0.012, hit: 0.05 },
  saron: { r: [[1, 1, 1], [2.756, 0.35, 0.4], [5.404, 0.22, 0.16], [8.93, 0.1, 0.08]], t: 2, beat: 0.01, hit: 0.1 },
  gong: { r: [[1, 1, 1], [1.49, 0.22, 0.6], [2.0, 0.5, 0.7], [2.72, 0.12, 0.4], [3.42, 0.1, 0.3], [4.1, 0.07, 0.2], [5.6, 0.04, 0.12]], t: 10, beat: 0.018, hit: 0.02 },
  celesta: { r: [[1, 1, 1], [3.99, 0.16, 0.3], [10.7, 0.03, 0.06]], t: 2.4, beat: 0.0005, hit: 0.03 },
  anvil: { r: [[1, 1, 1], [1.62, 0.7, 0.8], [2.41, 0.6, 0.6], [3.9, 0.5, 0.4], [5.1, 0.35, 0.25]], t: 0.7, beat: 0.002, hit: 0.5 },
  glass: { r: [[1, 1, 1], [2.32, 0.3, 0.6], [4.25, 0.12, 0.3]], t: 5, beat: 0.0012, hit: 0 },
};
export function bell(bus, n, kind, { gain = 0.3, pan = 0, r = rng('b' + kind), soft = 0 } = {}) {
  const K = B[kind], v = clamp(n.v, 0.02, 1.2), k = Math.pow(v, 1.3) * gain, T = K.t * (n.t60 || 1) * (kind === 'church' || kind === 'temple' || kind === 'gong' ? 1 : Math.pow(440 / n.f, 0.4)), modes = [];
  K.r.forEach(([ra, a, t], i) => { const br = Math.pow(0.35 + 0.65 * v, i * 0.35 * (1 + soft)), d = n.f * ra * K.beat * (0.6 + 0.6 * r()) * (i ? 0.7 : 0.5), s = 0.25 * r.n(); modes.push({ f: n.f * ra - d / 2, a: a * br * 0.55, t60: T * t, pan: s, p: 0 }, { f: n.f * ra + d / 2, a: a * br * 0.45, t60: T * t * 0.9, pan: -s, p: 0 }); });
  ring(bus, n.t, modes, { pan, gain: k * 0.45, attack: soft ? 0.012 : 0.0015, damp: n.damp ? { after: n.damp, t60: 0.25 } : null });
  if (K.hit) burst(bus, n.t, { f: Math.min(7000, n.f * 5), q: 0.9, a: k * K.hit * (0.4 + v), t60: 0.03, pan, seed: 11 });
}
export const bells = (bus, notes, kind, o = {}) => { const r = rng(o.seed || kind); for (const n of notes) bell(bus, n, kind, { ...o, pan: (o.pan || 0) + (o.width || 0) * r.n(), r }); return bus; };
// Thumb piano: a tine, its overtone, a soft knock of wood and the buzz of the shells.
export function mbira(bus, notes, { gain = 0.3, pan = 0, width = 0.25, buzz = 0.5, seed = 'mb' } = {}) {
  const r = rng(seed);
  for (const n of notes) { const v = n.v, g = gain * 0.5 * Math.pow(v, 1.2), t = n.t + 0.006 * r.n(), p = pan + width * (r() - 0.5), T = 1.5 * Math.pow(262 / n.f, 0.5); ring(bus, t, [{ f: n.f, a: 1, t60: T }, { f: n.f * 2.0, a: 0.12, t60: T * 0.5 }, { f: n.f * 5.4, a: 0.18 * v, t60: T * 0.14 }, { f: n.f * 11.2, a: 0.06 * v, t60: 0.06 }], { pan: p, gain: g, attack: 0.002 }); burst(bus, t, { f: 420, q: 2, a: g * 0.5, t60: 0.03, pan: p, seed: n.p }); burst(bus, t + 0.004, { f: 3400, q: 2, a: g * 0.16 * buzz, t60: 0.32, pan: p, seed: n.p + 9 }); }
  return bus;
}
// Skins. kind sets size, tension and how much slap there is.
const D = {
  frame: { f: 92, m: [[1, 1, 1], [1.59, 0.5, 0.6], [2.14, 0.35, 0.45], [2.3, 0.3, 0.4], [2.92, 0.2, 0.3]], t: 0.55, drop: 0.12, slap: [1400, 0.35, 0.03] },
  tek: { f: 340, m: [[1, 0.7, 0.5], [1.59, 0.8, 0.5], [2.14, 0.7, 0.4], [2.92, 0.5, 0.3], [4.1, 0.3, 0.2]], t: 0.16, drop: 0.03, slap: [3400, 0.9, 0.03] },
  hand: { f: 74, m: [[1, 1, 1], [1.59, 0.45, 0.6], [2.14, 0.25, 0.4], [2.65, 0.15, 0.3]], t: 0.5, drop: 0.18, slap: [700, 0.4, 0.04] },
  tone: { f: 205, m: [[1, 1, 0.8], [1.59, 0.5, 0.5], [2.14, 0.35, 0.4], [2.92, 0.15, 0.3]], t: 0.28, drop: 0.05, slap: [1700, 0.45, 0.03] },
  big: { f: 52, m: [[1, 1, 1], [1.59, 0.55, 0.6], [2.14, 0.3, 0.45], [2.65, 0.2, 0.35], [3.2, 0.12, 0.3]], t: 1.5, drop: 0.2, slap: [420, 0.35, 0.06] },
  kick: { f: 47, m: [[1, 1, 1], [2.1, 0.15, 0.3]], t: 0.42, drop: 1.3, slap: [2600, 0.12, 0.012] },
  tom: { f: 98, m: [[1, 1, 1], [1.59, 0.4, 0.6], [2.14, 0.2, 0.4]], t: 0.7, drop: 0.25, slap: [900, 0.3, 0.04] },
};
export function drum(bus, t, kind, v, { gain = 0.5, pan = 0, f, r = rng('d'), t60 = 1 } = {}) {
  const K = D[kind], i0 = bus.i(t), T = K.t * t60, n = Math.min(Math.round(T * 1.3 * SR), bus.n - i0), [gl, gr] = panGains(pan), F = (f || K.f) * (1 + 0.012 * r.n()), g = gain * 0.6 * Math.pow(v, 1.3), ms = K.m.map(([ra, a, k], i) => ({ ra: ra * (1 + 0.01 * r.n()), a: a * (i ? 0.5 + 0.5 * v : 1) * (0.85 + 0.3 * r()), k: Math.pow(0.001, 1 / (T * k * SR)), e: 1, ph: 0 }));
  let dr = K.drop * (0.6 + 0.6 * v); const kd = Math.exp(-1 / (0.035 * SR));
  for (let i = 0; i < n; i++) { const inc = (F * (1 + dr)) / SR; dr *= kd; let y = 0; for (let q = 0; q < ms.length; q++) { const m = ms[q]; m.ph += inc * m.ra; m.e *= m.k; y += Math.sin(TAU * m.ph) * m.a * m.e; } const at = i < 48 ? i / 48 : 1, fd = i > n - 900 ? (n - i) / 900 : 1, j = i0 + i; if (j >= 0) { y *= g * at * fd; bus.L[j] += y * gl; bus.R[j] += y * gr; } }
  burst(bus, t, { f: K.slap[0] * (1 + 0.1 * r.n()), q: 0.8, a: g * K.slap[1] * (0.5 + v), t60: K.slap[2], pan, seed: Math.round(t * 1000) });
}
// Kettle drum at a true pitch.
export function timp(bus, t, f, v, { gain = 0.5, pan = 0.1, t60 = 1.6 } = {}) { const g = gain * 0.5 * Math.pow(v, 1.3); ring(bus, t, [[1, 1, 1], [1.504, 0.55, 0.8], [1.987, 0.4, 0.6], [2.44, 0.22, 0.45], [2.9, 0.14, 0.35], [0.6, 0.25, 0.25]].map(([k, a, d], i) => ({ f: f * k, a: a * (i ? 0.45 + 0.6 * v : 1), t60: t60 * d, pan: 0.04 * (i % 2 ? 1 : -1) })), { pan, gain: g, attack: 0.002 }); burst(bus, t, { f: 380, q: 0.8, a: g * 0.5 * v, t60: 0.05, pan, seed: 5 }); }
export function roll(bus, t, d, fn, { rate = 13, v0 = 0.1, v1 = 0.8, pow = 1.5, r = rng('roll') } = {}) { let x = 0; while (x < d) { fn(t + x + 0.006 * r.n(), v0 + (v1 - v0) * Math.pow(x / d, pow) * (0.85 + 0.3 * r())); x += (1 / rate) * (1 + 0.12 * r.n()); } }
export function snare(bus, t, v, { gain = 0.4, pan = 0, tight = 1, r = rng('sn') } = {}) { const g = gain * Math.pow(v, 1.3); ring(bus, t, [{ f: 186, a: 0.5, t60: 0.12 }, { f: 332, a: 0.35, t60: 0.09 }, { f: 515, a: 0.15, t60: 0.06 }], { pan, gain: g * 0.6, attack: 0.001 }); burst(bus, t, { f: 4200, q: 0.45, a: g * 0.9, t60: 0.14 * tight * (0.7 + 0.5 * v), pan, seed: Math.round(r() * 1e6) }); burst(bus, t, { f: 1500, q: 0.8, a: g * 0.35, t60: 0.05, pan, seed: Math.round(r() * 1e6) }); }
// A cymbal is a crowd of unrelated high modes: the top blooms late and dies first.
export function cymbal(bus, t, v, { gain = 0.3, pan = 0, t60 = 3.2, swell = 0, lo = 350, seed = 'cym', width = 0.5 } = {}) {
  const r = rng(seed), ms = []; for (let i = 0; i < 260; i++) { const f = lo * Math.pow(15000 / lo, Math.pow(r(), 0.6)); ms.push({ f, a: (0.4 + r()) * Math.pow(f / 2500, f < 2500 ? 0.5 : -0.35), t60: t60 * Math.pow(1200 / Math.max(700, f), 0.5), p: r() * TAU, pan: width * (r() - 0.5) }); }
  ring(bus, t - swell, ms, { pan, gain: gain * 0.03 * Math.pow(v, 1.2), attack: swell || 0.004 });
  const i0 = bus.i(t - swell), N = Math.min(Math.round((swell + t60 * 0.9) * SR), bus.n - i0), hp = new Biquad('hp', 3800, 0.7), hp2 = new Biquad('hp', 3800, 0.7), a = new Noise(r() * 1e9), b = new Noise(r() * 1e9), k = Math.pow(0.001, 1 / (t60 * 0.8 * SR)), sw = swell * SR; let e = 1;
  for (let i = 0; i < N; i++) { const x = i < sw ? Math.pow(i / sw, 2.5) : i < sw + 60 ? 1 : (e *= k), g = x * gain * 0.17 * Math.pow(v, 1.2), j = i0 + i, fd = i > N - 4000 ? (N - i) / 4000 : 1; const l = hp.run(a.run()), q = hp2.run(b.run()); if (j >= 0) { bus.L[j] += l * g * fd; bus.R[j] += q * g * fd; } }
}
// One footfall: the thump of a heel, then earth and dry grass under the sole.
export function step(bus, t, v, r, { pan = 0, gain = 0.3, ground = 1 } = {}) {
  const g = gain * v; ring(bus, t, [{ f: r.u(52, 78), a: 1, t60: 0.11 }, { f: r.u(95, 140), a: 0.45, t60: 0.07 }], { pan, gain: g * 0.8, attack: 0.006 }); const n = r.int(9, 18);
  for (let i = 0; i < n; i++) { const x = Math.pow(r(), 1.6) * 0.13; burst(bus, t + 0.008 + x, { f: r.u(700, 4200) * ground, q: r.u(0.8, 2.5), a: g * 0.2 * r.u(0.3, 1) * Math.exp(-x / 0.08), t60: r.u(0.006, 0.028), pan: pan + 0.05 * r.n(), seed: Math.round(r() * 1e6) }); }
  burst(bus, t + 0.075 + 0.02 * r(), { f: 900, q: 0.7, a: g * 0.1, t60: 0.05, pan, seed: Math.round(r() * 1e6) });
}
// Dry seeds in a shell.
export function rattle(bus, t, v, r, { pan = 0, gain = 0.2 } = {}) { const n = r.int(10, 18); for (let i = 0; i < n; i++) burst(bus, t + Math.abs(r.n()) * 0.018, { f: r.u(4500, 9000), q: 2, a: gain * v * r.u(0.15, 0.5), t60: r.u(0.008, 0.02), pan: pan + 0.08 * r.n(), seed: Math.round(r() * 1e6) }); }
export function jingle(bus, t, v, r, { pan = 0, gain = 0.2 } = {}) { for (let i = 0; i < 7; i++) ring(bus, t + Math.abs(r.n()) * 0.01, [{ f: r.u(5200, 11500), a: r.u(0.4, 1), t60: r.u(0.08, 0.24) }], { pan: pan + 0.1 * r.n(), gain: gain * 0.12 * v, attack: 0.001 }); burst(bus, t, { f: 8000, q: 1, a: gain * 0.2 * v, t60: 0.04, pan, seed: Math.round(r() * 1e6) }); }
// Steam let go.
export function steam(bus, t, d, v, { pan = 0, gain = 0.2, seed = 1 } = {}) { const nz = new Noise(seed * 977 + 1), f = new Svf(3000, 0.8), i0 = bus.i(t), n = Math.min(Math.round(d * SR), bus.n - i0), [gl, gr] = panGains(pan); for (let i = 0; i < n; i++) { const u = i / n, e = Math.min(1, i / 250) * Math.pow(1 - u, 1.8); if (i % 64 === 0) f.set(5200 - 2800 * u, 0.8); f.run(nz.run()); const y = (f.bp * 0.8 + f.hp * 0.25) * e * v * gain, j = i0 + i; if (j >= 0) { bus.L[j] += y * gl; bus.R[j] += y * gr; } } }
