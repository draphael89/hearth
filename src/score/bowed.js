// Bowed strings. Each player is a sawtooth (the true motion of a bowed string) with their own pitch, vibrato, timing and wood;
// the body resonances stay still while the vibrato moves the harmonics through them, which is what makes many sound like many.
import { SR, Svf, Biquad, Noise, rng, sawTables, readTable, panGains, clamp } from './dsp.js';
import { perform, CB } from './perform.js';
const KIND = {
  violin: { hp: 190, lp: 7000, top: 5200, pk: [[285, 4, 5], [460, 6, 5], [560, 6, 5], [820, 3, -3], [1150, 3, 2], [1800, 2, -3], [2900, 1.2, 6], [4600, 2, -3]] },
  viola: { hp: 125, lp: 5600, top: 4200, pk: [[225, 4, 5], [375, 5, 6], [620, 4, 2], [1100, 3, -2], [1500, 3, 2], [2300, 1.4, 4]] },
  cello: { hp: 62, lp: 4600, top: 3300, pk: [[102, 3, 3], [185, 4, 4], [300, 4, -1], [420, 4, 2], [700, 3, -2], [1050, 3, 2], [2000, 1.3, 5]] },
  bass: { hp: 34, lp: 2800, top: 1700, pk: [[64, 3, 3], [110, 3, 3], [240, 2, -2], [700, 2, 1], [1400, 1.5, 3]] },
  viol: { hp: 85, lp: 5200, top: 3600, pk: [[160, 4, 4], [290, 5, 3], [430, 6, 6], [780, 4, -2], [1250, 4, 4], [2200, 2, 3], [3400, 2, 2]] },
  fiddle: { hp: 190, lp: 7600, top: 6000, pk: [[280, 5, 6], [470, 7, 7], [590, 6, 4], [900, 4, -4], [1300, 4, 4], [2500, 1.5, 7], [3600, 2, 3]] },
};
export function strings(bus, line, o = {}) {
  const { kind = 'violin', n = 8, desks = Math.min(4, n), pan = 0, width = 0.5, gain = 0.3, bright = 1, noise = 0.05, seed = 'str', det = 6, spread = 0.018 } = o;
  const r = rng(seed), K = KIND[kind], tabs = sawTables(), tmp = new Float32Array(CB), solo = n === 1;
  for (let dk = 0; dk < desks; dk++) {
    const count = Math.floor(n / desks) + (dk < n % desks ? 1 : 0), ps = [];
    for (let q = 0; q < count; q++) ps.push({ c: perform(line, bus, { ...o, vibRate: (o.vibRate || 5.6) * (1 + 0.07 * r.n()), vib: (o.vib ?? 16) * (0.8 + 0.4 * r()), det: solo ? 0 : det * r.n(), offset: solo ? 0 : Math.abs(spread * r.n()), human: o.human ?? (solo ? 0.004 : 0.012) }, r), ph: r(), g: 0.85 + 0.3 * r() });
    const lp = new Svf(2000, 0.6), lp2 = new Biquad('lp', K.lp * Math.min(1.2, bright), 0.6), hp = new Biquad('hp', K.hp, 0.7), nb = new Biquad('bp', 3200, 0.6), nz = new Noise(hashSeed(seed, dk));
    const pk = K.pk.map(([f, q, g]) => new Biquad('pk', f * (1 + 0.035 * r.n()), q, g + 2 * r.n()));
    const x = desks === 1 ? pan : pan + width * ((dk + 0.5) / desks - 0.5) * 2 * 0.5 + 0.03 * r.n(), [gl, gr] = panGains(x), G = gain / Math.pow(n, 0.6);
    const cut = (e) => Math.max(300, K.top * bright * (0.16 + 0.95 * Math.pow(clamp(e, 0, 1.3), 1.25)));
    const N = Math.floor(bus.n / CB); let quiet = 1e9;
    for (let b = 0; b < N; b++) {
      let ea = 0; for (const p of ps) ea = Math.max(ea, p.c.env[b], p.c.env[b + 1]);
      if (ea < 2e-5) { if (++quiet > 900) continue; } else quiet = 0;
      tmp.fill(0); let na = 0;
      for (const p of ps) {
        const f0 = Math.pow(2, p.c.lf[b]), f1 = Math.pow(2, p.c.lf[b + 1]), e0 = p.c.env[b] * p.g, e1 = p.c.env[b + 1] * p.g, tab = tabs.pick(f1 * 1.01), di = (f1 - f0) / CB / SR, de = (e1 - e0) / CB; let inc = f0 / SR, e = e0, ph = p.ph;
        for (let i = 0; i < CB; i++) { tmp[i] += readTable(tab, ph) * e; ph += inc; if (ph >= 1) ph -= 1; inc += di; e += de; } p.ph = ph; na += e1;
      }
      na *= noise / ps.length; lp.set(Math.max(cut(ea), Math.pow(2, ps[0].c.lf[b]) * 1.7), 0.6); const o0 = b * CB, nph = ps[0];
      for (let i = 0; i < CB; i++) { let y = lp.run(tmp[i]); y += nb.run(nz.run()) * na * (nph.ph < 0.3 ? 1.6 : 0.8) * ps.length * 0.6; y = hp.run(y); for (let k = 0; k < pk.length; k++) y = pk[k].run(y); y = lp2.run(y) * G; bus.L[o0 + i] += y * gl; bus.R[o0 + i] += y * gr; }
    }
  }
  return bus;
}
const hashSeed = (s, k) => { let h = 5381 + k * 977; for (const c of String(s)) h = (h * 33 + c.charCodeAt(0)) | 0; return h | 1; };
