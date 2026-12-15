// Voices: a glottal source per singer, a vocal tract per small group. The tract is five formants that move from vowel to vowel.
import { SR, Biquad, OnePole, Noise, rng, glotTables, readTable, panGains, clamp, smooth, hash } from './dsp.js';
import { perform, CB } from './perform.js';
// [frequency, level dB, bandwidth] for each vowel and kind of voice (after the published Csound formant tables).
const V = {
  soprano: { a: [[800, 0, 80], [1150, -6, 90], [2900, -32, 120], [3900, -20, 130], [4950, -50, 140]], e: [[350, 0, 60], [2000, -20, 100], [2800, -15, 120], [3600, -40, 150], [4950, -56, 200]], i: [[270, 0, 60], [2140, -12, 90], [2950, -26, 100], [3900, -26, 120], [4950, -44, 120]], o: [[450, 0, 70], [800, -11, 80], [2830, -22, 100], [3800, -22, 120], [4950, -50, 120]], u: [[325, 0, 50], [700, -16, 60], [2700, -35, 170], [3800, -40, 180], [4950, -60, 200]], m: [[260, 0, 60], [1050, -30, 120], [2400, -38, 200], [3500, -50, 200], [4900, -60, 200]] },
  alto: { a: [[800, 0, 80], [1150, -4, 90], [2800, -20, 120], [3500, -36, 130], [4950, -60, 140]], e: [[400, 0, 60], [1600, -24, 80], [2700, -30, 120], [3300, -35, 150], [4950, -60, 200]], i: [[350, 0, 50], [1700, -20, 100], [2700, -30, 120], [3700, -36, 150], [4950, -60, 200]], o: [[450, 0, 70], [800, -9, 80], [2830, -16, 100], [3500, -28, 130], [4950, -55, 135]], u: [[325, 0, 50], [700, -12, 60], [2530, -30, 170], [3500, -40, 180], [4950, -64, 200]], m: [[250, 0, 60], [1000, -28, 120], [2300, -36, 200], [3300, -48, 200], [4900, -60, 200]] },
  tenor: { a: [[650, 0, 80], [1080, -6, 90], [2650, -7, 120], [2900, -8, 130], [3250, -22, 140]], e: [[400, 0, 70], [1700, -14, 80], [2600, -12, 100], [3200, -14, 120], [3580, -20, 120]], i: [[290, 0, 40], [1870, -15, 90], [2800, -18, 100], [3250, -20, 120], [3540, -30, 120]], o: [[400, 0, 60], [800, -10, 80], [2600, -12, 100], [2800, -12, 120], [3000, -26, 120]], u: [[350, 0, 50], [600, -16, 60], [2700, -17, 100], [2900, -14, 120], [3300, -26, 120]], m: [[230, 0, 60], [950, -26, 120], [2200, -34, 200], [2900, -44, 200], [3300, -55, 200]] },
  bass: { a: [[600, 0, 60], [1040, -7, 70], [2250, -9, 110], [2450, -9, 120], [2750, -20, 130]], e: [[400, 0, 50], [1620, -12, 80], [2400, -9, 100], [2800, -12, 120], [3100, -18, 120]], i: [[250, 0, 60], [1750, -30, 90], [2600, -16, 100], [3050, -22, 120], [3340, -28, 120]], o: [[400, 0, 50], [750, -11, 80], [2400, -21, 100], [2600, -20, 120], [2900, -40, 120]], u: [[350, 0, 50], [600, -16, 80], [2400, -32, 100], [2675, -28, 120], [2950, -36, 120]], m: [[220, 0, 60], [900, -24, 120], [2100, -32, 200], [2600, -42, 200], [3000, -55, 200]] },
};
const tract = (kind, v) => V[kind][v].map(([f, g, bw], i) => [f, Math.pow(10, g / 20) * Math.pow(f / V[kind][v][0][0], 0.35), f / bw]);
// o.kind; notes may carry vow ('a','o',...) or vow 'm>a' (hum opening into ah), cons: true for a soft m at the start of the syllable.
export function choir(bus, line, o = {}) {
  const { kind = 'alto', n = 8, desks = Math.min(4, n), pan = 0, width = 0.6, gain = 0.3, vow = 'a', air = 0.04, bright = 1, seed = 'choir', det = 9, spread = 0.03, size = 1 } = o;
  const r = rng(seed), tabs = glotTables(), tmp = new Float32Array(CB), solo = n === 1;
  for (let dk = 0; dk < desks; dk++) {
    const count = Math.floor(n / desks) + (dk < n % desks ? 1 : 0), ps = [];
    for (let q = 0; q < count; q++) ps.push({ c: perform(line, bus, { attack: 0.12, release: 0.2, porta: 0.07, scoop: 35, swell: 0.2, drift: 7, jitter: 4, vibDelay: 0.35, vibRamp: 0.6, dip: 0.3, ...o, vibRate: (o.vibRate || 5.2) * (1 + 0.08 * r.n()), vib: (o.vib ?? 22) * (0.6 + 0.8 * r()), det: solo ? 0 : det * r.n(), offset: solo ? 0 : Math.abs(spread * r.n()), human: o.human ?? (solo ? 0.004 : 0.015) }, r), ph: r(), g: 0.8 + 0.4 * r() });
    const bank = [0, 1, 2, 3, 4].map(() => new Biquad('bp', 1000, 5)), tone = new OnePole(1500), tone2 = new OnePole(4500), air1 = new Biquad('hp', 900, 0.7), nz = new Noise(hash(seed) + dk * 7717), scale = size * (1 + 0.035 * r.n()), low = new Biquad('lp', 500, 0.6), out = new Biquad('hp', kind === 'bass' ? 55 : kind === 'tenor' ? 85 : 130, 0.7);
    const cur = tract(kind, (line[0]?.vow || vow)[0]).map((x) => [...x]), [gl, gr] = panGains(desks === 1 ? pan : pan + width * ((dk + 0.5) / desks - 0.5) + 0.03 * r.n()), G = (gain * 2.2) / Math.pow(n, 0.6), N = Math.floor(bus.n / CB), lead = ps[0].c; let quiet = 1e9;
    const k5 = 1 - Math.exp(-CB / SR / 0.05);
    for (let b = 0; b < N; b++) {
      let ea = 0; for (const p of ps) ea = Math.max(ea, p.c.env[b], p.c.env[b + 1]);
      if (ea < 2e-5) { if (++quiet > 900) continue; } else quiet = 0;
      const nt = lead.ns[lead.idx[b]], a = lead.age[b], w = nt.vow || vow; let key = w[0]; if (w.length > 2) key = a > (nt.open ?? nt.d * 0.35) ? w[2] : w[0]; if (nt.cons && a < 0.075) key = 'm';
      const tg = tract(kind, key); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) cur[i][j] += (tg[i][j] - cur[i][j]) * k5;
      const fl = Math.pow(2, lead.lf[b]); // singers open the mouth so that the first formant never falls below the note
      if (b % 2 === 0) { for (let i = 0; i < 5; i++) bank[i].set('bp', i === 0 ? Math.max(cur[0][0] * scale, fl * 1.03) : i === 1 ? Math.max(cur[1][0] * scale, fl * 1.9) : cur[i][0] * scale, cur[i][2]); low.set('lp', Math.max(420, fl * 1.25), 0.7); }
      tmp.fill(0);
      for (const p of ps) {
        const f0 = Math.pow(2, p.c.lf[b]), f1 = Math.pow(2, p.c.lf[b + 1]), e0 = p.c.env[b] * p.g, e1 = p.c.env[b + 1] * p.g, tab = tabs.pick(f1 * 1.01), di = (f1 - f0) / CB / SR, de = (e1 - e0) / CB; let inc = f0 / SR, e = e0, ph = p.ph;
        for (let i = 0; i < CB; i++) { tmp[i] += readTable(tab, ph) * e; ph += inc; if (ph >= 1) ph -= 1; inc += di; e += de; } p.ph = ph;
      }
      tone.set(bright * (500 + 5200 * Math.pow(clamp(ea, 0, 1.2), 1.2))); tone2.set(bright * (2500 + 7000 * clamp(ea))); const na = ea * air * Math.sqrt(ps.length) * (1 + 1.5 * smooth(0.15, 0, a)), o0 = b * CB;
      for (let i = 0; i < CB; i++) { const s = tone2.run(tone.run(tmp[i])) + air1.run(nz.run()) * na; let y = low.run(s) * 0.3; for (let k = 0; k < 5; k++) y += bank[k].run(s) * cur[k][1]; y = out.run(y) * G; bus.L[o0 + i] += y * gl; bus.R[o0 + i] += y * gr; }
    }
  }
  return bus;
}
