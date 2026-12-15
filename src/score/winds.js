// Winds: the bone flute and its relatives, double reeds, and brass whose brightness follows how hard it is blown.
import { SR, TAU, Biquad, Svf, Noise, OnePole, rng, reedTables, readTable, panGains, clamp, smooth, hash, Drift } from './dsp.js';
import { perform, CB } from './perform.js';
const FL = { // harmonic levels, breath, edge noise
  bone: { h: [1, 0.2, 0.11, 0.03, 0.012], breath: 0.42, air: 0.035, q: 14, chiff: 0.5 },
  low: { h: [1, 0.34, 0.2, 0.07, 0.03], breath: 0.36, air: 0.03, q: 12, chiff: 0.4 },
  ney: { h: [1, 0.55, 0.42, 0.12, 0.08, 0.03], breath: 0.5, air: 0.045, q: 10, chiff: 0.35 },
  pipe: { h: [1, 0.12, 0.16, 0.02, 0.02], breath: 0.16, air: 0.012, q: 20, chiff: 0.3 },
};
// Notes may carry crack: [when, how long] (the tone breaks to the octave and catches again), grace: semitones, breathy: 0..1.
export function flute(bus, line, o = {}) {
  const { type = 'bone', pan = 0, gain = 0.3, seed = 'fl', breath = 1 } = o, F = FL[type], r = rng(seed), nz = new Noise(hash(seed)), [gl, gr] = panGains(pan);
  const c = perform(line, bus, { attack: 0.1, release: 0.14, porta: 0.03, scoop: 55, vibRate: 4.7, vib: 16, vibDelay: 0.5, vibRamp: 0.9, drift: 5, dip: 0.55, swell: 0.22, flutter: 0.07, human: 0.003, ...o }, r);
  const b1 = new Biquad('bp', 800, F.q), b2 = new Biquad('bp', 1600, F.q), hp = new Biquad('bp', 4200, 0.5), lp = new OnePole(9000), rough = new Drift(r, 70), slow = new Drift(r, 9), N = Math.floor(bus.n / CB), H = F.h.length; let ph = r(), q0 = 0, br0 = 0, oct0 = 0, e0 = 0;
  for (let b = 0; b < N; b++) {
    const env = c.env[b + 1], nt = c.ns[c.idx[b]], a = c.age[b], rg = rough.step(CB / SR), sl = slow.step(CB / SR); if (env < 2e-5 && e0 < 2e-5) { e0 = 0; continue; }
    let lf = c.lf[b], oct = 0, rag = 0;
    if (nt.grace && a < 0.075) lf += nt.grace / 12;
    if (nt.crack) { const [w, d] = nt.crack, x = smooth(w - 0.02, w, a) * (1 - smooth(w + d, w + d + 0.04, a)); oct = x * 0.85; rag = x; }
    const bl = (nt.breathy ?? 0), start = nt.join ? 0.3 * smooth(0.08, 0, a) : smooth(0.2, 0.02, a); // air first, then tone
    const tone = env * (1 - 0.55 * start) * (1 - 0.75 * bl) * (1 + 0.5 * rag * rg), br = env * (0.5 + 0.5 * env + F.chiff * 2.2 * start * smooth(0, 0.03, a) + bl + rag * 1.2 + 0.18 * sl) * breath;
    const f = Math.pow(2, lf), inc = f / SR; if (b % 2 === 0) { b1.set('bp', f, F.q); b2.set('bp', f * 2.005, F.q); } const o0 = b * CB;
    for (let i = 0; i < CB; i++) {
      const u = i / CB, t = q0 + (tone - q0) * u, bb = br0 + (br - br0) * u, oc = oct0 + (oct - oct0) * u; let s = 0;
      for (let h = 1; h <= H; h++) { let A = F.h[h - 1] * (h > 1 ? 0.45 + 0.9 * t : 1); if (h === 1) A *= 1 - oc; if (h === 2) A += oc * 0.8; s += A * Math.sin(TAU * ph * h); }
      ph += inc; if (ph >= 1) ph -= 1; const w = nz.run(), y = lp.run(s * t + (b1.run(w) * 2.4 + b2.run(w) * 1.1) * F.breath * bb + hp.run(w) * F.air * 4 * bb) * gain; bus.L[o0 + i] += y * gl; bus.R[o0 + i] += y * gr;
    }
    q0 = tone; br0 = br; oct0 = oct; e0 = env;
  }
  return bus;
}
// A breath in, before the first note.
export function inhale(bus, t, d, { gain = 0.05, pan = 0, seed = 3 } = {}) {
  const nz = new Noise(seed), a = new Svf(1100, 2.2), b = new Svf(2600, 2.5), i0 = bus.i(t), n = Math.round(d * SR), [gl, gr] = panGains(pan);
  for (let i = 0; i < n; i++) { const u = i / n, e = Math.pow(Math.sin(Math.PI * Math.pow(u, 1.5)), 1.4), w = nz.run(); if (i % 64 === 0) { a.set(800 + 700 * u, 2.2); b.set(2100 + 1300 * u, 2.5); } a.run(w); b.run(w); const y = (a.bp + b.bp * 0.7) * e * gain, j = i0 + i; if (j >= 0 && j < bus.n) { bus.L[j] += y * gl; bus.R[j] += y * gr; } }
}
// Double reed: aulos (bright, narrow) and the like.
export function reed(bus, line, o = {}) {
  const { n = 1, pan = 0, width = 0.2, gain = 0.2, seed = 'reed', f1 = 1050, f2 = 2900, bright = 1 } = o, r = rng(seed), tabs = reedTables();
  for (let q = 0; q < n; q++) {
    const c = perform(line, bus, { attack: 0.035, release: 0.06, porta: 0.02, scoop: 40, vibRate: 5.8, vib: 14, vibDelay: 0.25, vibRamp: 0.4, drift: 6, dip: 0.5, human: 0.005, ...o, det: n > 1 ? 7 * r.n() : 0 }, r);
    const a = new Biquad('pk', f1, 2.2, 10), b = new Biquad('pk', f2, 2.5, 8), hp = new Biquad('hp', 260, 0.7), lp = new Svf(4000, 0.6), nz = new Noise(hash(seed) + q), nb = new Biquad('bp', 3000, 1), [gl, gr] = panGains(pan + (n > 1 ? width * (q / (n - 1) - 0.5) : 0)); let ph = r();
    for (let k = 0, N = Math.floor(bus.n / CB); k < N; k++) {
      const e0 = c.env[k], e1 = c.env[k + 1]; if (e0 < 2e-5 && e1 < 2e-5) continue; const f = Math.pow(2, c.lf[k]), tab = tabs.pick(f * 1.02), inc = f / SR, o0 = k * CB; lp.set(bright * (1400 + 5200 * e1), 0.6);
      for (let i = 0; i < CB; i++) { const e = e0 + ((e1 - e0) * i) / CB, s = readTable(tab, ph) + nb.run(nz.run()) * 0.05; ph += inc; if (ph >= 1) ph -= 1; const y = hp.run(b.run(a.run(lp.run(s * e)))) * gain * 0.5; bus.L[o0 + i] += y * gl; bus.R[o0 + i] += y * gr; }
    }
  }
  return bus;
}
const BR = { horn: { lp: 2600, pk: [[360, 1.5, 5], [700, 2, 2]], b: [0.22, 0.85], hp: 70 }, trumpet: { lp: 8000, pk: [[1150, 1.4, 6], [2300, 2, 3]], b: [0.45, 0.85], hp: 160 }, trombone: { lp: 4600, pk: [[520, 1.4, 5], [1500, 2, 3]], b: [0.3, 1.0], hp: 60 }, tuba: { lp: 1500, pk: [[230, 1.3, 4]], b: [0.2, 0.7], hp: 34 }, lur: { lp: 2200, pk: [[300, 2, 5], [620, 3, 6], [1300, 3, 3]], b: [0.4, 0.85], hp: 60 } };
export function brass(bus, line, o = {}) {
  const { kind = 'horn', n = 4, pan = 0, width = 0.4, gain = 0.25, seed = 'br', det = 5, bright = 1 } = o, K = BR[kind], r = rng(seed);
  for (let q = 0; q < n; q++) {
    const c = perform(line, bus, { attack: 0.055, release: 0.12, porta: 0.03, scoop: 28, vibRate: 5, vib: 5, vibDelay: 0.5, drift: 4, dip: 0.45, swell: 0.12, ...o, det: det * r.n(), offset: n > 1 ? Math.abs(0.014 * r.n()) : 0 }, r);
    const pk = K.pk.map(([f, w, g]) => new Biquad('pk', f * (1 + 0.03 * r.n()), w, g)), lp = new Svf(K.lp, 0.6), hp = new Biquad('hp', K.hp, 0.7), nz = new Noise(hash(seed) + q * 31), nb = new Biquad('bp', 1800, 0.7), [gl, gr] = panGains(pan + (n > 1 ? width * (q / (n - 1) - 0.5) : 0)), G = (gain * 1.4) / Math.pow(n, 0.6); let ph = r(), y1 = 0, y2 = 0;
    for (let k = 0, N = Math.floor(bus.n / CB); k < N; k++) {
      const e0 = c.env[k], e1 = c.env[k + 1]; if (e0 < 2e-5 && e1 < 2e-5) continue; const f = Math.pow(2, c.lf[k]), inc = f / SR, o0 = k * CB, a = c.age[k], blip = 0.16 * Math.exp(-a / 0.07) * (a >= 0 ? 1 : 0), E = clamp(e1, 0, 1.15), hi = 1 - smooth(500, 1500, f) * 0.35, be = Math.min(1.15, (K.b[0] + K.b[1] * Math.pow(E, 1.1) * bright + blip) * hi); lp.set(Math.max(f * 1.6, K.lp * (0.22 + 0.95 * E) * bright), 0.6);
      for (let i = 0; i < CB; i++) { const e = e0 + ((e1 - e0) * i) / CB, s = Math.sin(TAU * ph + be * (y1 + y2) * 0.5); y2 = y1; y1 = s; ph += inc; if (ph >= 1) ph -= 1; let y = lp.run(s * e) + nb.run(nz.run()) * 0.025 * e; for (let j = 0; j < pk.length; j++) y = pk[j].run(y); y = hp.run(y) * G; bus.L[o0 + i] += y * gl; bus.R[o0 + i] += y * gr; }
    }
  }
  return bus;
}
