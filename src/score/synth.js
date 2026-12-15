// The electric age: a filtered pulse, a round bass, wide pads, rumbles and risers.
import { SR, TAU, Svf, Biquad, Noise, OnePole, Drift, rng, sawTables, readTable, panGains, clamp, curve, hash } from './dsp.js';
// Sequencer voice: two saws and a sub through a low-pass with its own little envelope. cut: [[t, Hz], ...]
export function pulse(bus, notes, { gain = 0.3, pan = 0, width = 0.3, cut = [[0, 1200]], q = 1.4, env = 2.2, t60 = 0.22, seed = 'pulse', sub = 0.4 } = {}) {
  const r = rng(seed), tabs = sawTables(); let side = 1;
  for (const n of notes) {
    const f = n.f, i0 = bus.i(n.t), N = Math.min(Math.round((n.d + t60) * SR), bus.n - i0), tab = tabs.pick(f * 1.01), lp = new Svf(800, q), c0 = curve(cut, n.t); side = -side; const [gl, gr] = panGains(pan + side * width); let a = r(), b = r(), s = 0, e = 0; const i1 = (f * 1.0029) / SR, i2 = (f * 0.9971) / SR, kr = Math.pow(0.001, 1 / (t60 * SR)), off = Math.round(n.d * SR), g = gain * Math.pow(n.v, 1.2) * 0.4; let am = 1;
    for (let i = 0; i < N; i++) { const t = i / SR; if (i % 32 === 0) lp.set(Math.min(14000, c0 * (1 + env * n.v * Math.exp(-t / 0.055))), q); e = i < 120 ? i / 120 : 1; if (i > off) am *= kr; const y = lp.run(readTable(tab, a) + readTable(tab, b) + Math.sin(TAU * s) * sub) * e * am * g * (i > N - 200 ? (N - i) / 200 : 1); a += i1; if (a >= 1) a -= 1; b += i2; if (b >= 1) b -= 1; s += (f * 0.5) / SR; if (s >= 1) s -= 1; const j = i0 + i; if (j >= 0) { bus.L[j] += y * gl; bus.R[j] += y * gr; } }
  }
  return bus;
}
export function bass(bus, notes, { gain = 0.4, cut = 260, attack = 0.012, rel = 0.12, drive = 1.5, seed = 'bass' } = {}) {
  const r = rng(seed), tabs = sawTables();
  for (const n of notes) { const f = n.f, i0 = bus.i(n.t), N = Math.min(Math.round((n.d + rel * 3) * SR), bus.n - i0), tab = tabs.pick(f), lp = new Svf(cut, 0.8); let a = r(), b = r(), s = 0, e = 0; const ka = 1 - Math.exp(-1 / (attack * SR)), kr = 1 - Math.exp(-1 / (rel * SR)), off = Math.round(n.d * SR); for (let i = 0; i < N; i++) { e += ((i < off ? n.v : 0) - e) * (i < off ? ka : kr); if (i % 64 === 0) lp.set(cut * (0.6 + 1.6 * e), 0.8); const x = lp.run(readTable(tab, a) * 0.7 + readTable(tab, b) * 0.5) + Math.sin(TAU * s) * 0.7, y = Math.tanh(x * drive * e) / drive * gain; a += f / SR; if (a >= 1) a -= 1; b += (f * 1.003) / SR; if (b >= 1) b -= 1; s += f / SR; if (s >= 1) s -= 1; const j = i0 + i; if (j >= 0) { bus.L[j] += y; bus.R[j] += y; } } }
  return bus;
}
// Long detuned chord tones that open and close slowly.
export function pad(bus, notes, { gain = 0.2, attack = 0.8, release = 1.2, cut = [[0, 900]], voices = 5, det = 9, seed = 'pad', width = 0.9, air = 0.02 } = {}) {
  const r = rng(seed), tabs = sawTables(), CBL = 32;
  for (const n of notes) for (let k = 0; k < voices; k++) {
    const f = n.f * Math.pow(2, (det * r.n()) / 1200), tab = tabs.pick(f * 1.01), i0 = bus.i(n.t), N = Math.min(Math.round((n.d + release) * SR), bus.n - i0), lp = new Svf(500, 0.65), [gl, gr] = panGains(width * ((k + 0.5) / voices - 0.5) * 2), w = new Drift(r, 0.8), nz = new Noise(r() * 1e9); let ph = r(), off = n.d, g0 = 0;
    for (let b = 0; b < N; b += CBL) { const t = b / SR, up = Math.min(1, t / attack), dn = t > off ? Math.max(0, 1 - (t - off) / release) : 1, g1 = Math.sin((up * Math.PI) / 2) ** 2 * dn * dn * n.v * gain * 0.4 / Math.sqrt(voices), inc = (f * (1 + 0.0012 * w.step(CBL / SR))) / SR; if (b % 128 === 0) lp.set(curve(cut, n.t + t), 0.65); const m = Math.min(CBL, N - b); for (let i = 0; i < m; i++) { const g = g0 + ((g1 - g0) * i) / CBL, y = lp.run(readTable(tab, ph) + nz.run() * air) * g, j = i0 + b + i; ph += inc; if (ph >= 1) ph -= 1; if (j >= 0) { bus.L[j] += y * gl; bus.R[j] += y * gr; } } g0 = g1; }
  }
  return bus;
}
// A tone whose pitch and loudness follow curves: sub drops, sirens, gliding drones. shape: 0 sine .. 1 saw; det in cents between voices.
export function glide(bus, { f, g, shape = 0, voices = 1, det = 6, gain = 0.3, cut = 600, width = 0.4, seed = 'glide', wob = 0.0015 }) {
  const r = rng(seed), tabs = sawTables();
  for (let k = 0; k < voices; k++) { const w = new Drift(r, 0.7), dd = Math.pow(2, (det * (voices > 1 ? (k / (voices - 1) - 0.5) * 2 : 0)) / 1200), lp = new Svf(500, 0.6), [gl, gr] = panGains(voices > 1 ? width * ((k / (voices - 1)) * 2 - 1) : 0); let ph = r(), g0 = 0, inc = 0; for (let b = 0; b < bus.n; b += 64) { const t = bus.t0 + b / SR, g1 = curve(g, t) * gain / Math.sqrt(voices), F = Math.pow(2, curve(f, t)) * dd * (1 + wob * w.step(64 / SR)); if (g1 < 1e-6 && g0 < 1e-6) { g0 = g1; continue; } const tab = tabs.pick(F * 1.02), i1 = F / SR; if (!inc) inc = i1; if (typeof cut === 'number') lp.set(cut, 0.6); else lp.set(curve(cut, t), 0.6); const di = (i1 - inc) / 64; for (let i = 0; i < 64 && b + i < bus.n; i++) { const gg = g0 + ((g1 - g0) * i) / 64, y = (shape ? lp.run(readTable(tab, ph)) * shape : 0) + Math.sin(TAU * ph) * (1 - shape); inc += di; ph += inc; if (ph >= 1) ph -= 1; bus.L[b + i] += y * gg * gl; bus.R[b + i] += y * gg * gr; } g0 = g1; } }
  return bus;
}
export const lg = (pts) => pts.map(([t, f]) => [t, Math.log2(f)]);
// Filtered noise that follows curves for centre, width and level: rumble, rush, riser, wind.
export function rush(bus, { f, g, q = 0.7, gain = 0.3, seed = 'rush', type = 'bp', wob = 0 }) {
  const r = rng(seed); for (const ch of [bus.L, bus.R]) { const nz = new Noise(r() * 1e9), s = new Svf(500, q), s2 = new Svf(500, q), w = new Drift(r, 6), w2 = new Drift(r, 0.8); let g0 = 0; for (let b = 0; b < bus.n; b += 64) { const t = bus.t0 + b / SR, g1 = curve(g, t) * gain * (1 + wob * (w.step(64 / SR) * 0.5 + w2.step(64 / SR) * 0.7)), F = Math.pow(2, curve(f, t)); if (g1 < 1e-7 && g0 < 1e-7) { g0 = 0; continue; } s.set(F, q); s2.set(F * 1.1, q); for (let i = 0; i < 64 && b + i < bus.n; i++) { s.run(nz.run()); const x = type === 'lp' ? s.lp : type === 'hp' ? s.hp : s.bp; s2.run(x); const y = type === 'lp' ? s2.lp : type === 'hp' ? s2.hp : s2.bp; ch[b + i] += y * (g0 + ((g1 - g0) * i) / 64); } g0 = g1; } }
  return bus;
}
