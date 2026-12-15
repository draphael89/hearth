// How a person plays a line: one control curve for pitch and one for loudness, with late entries, scoops, slides, vibrato that
// starts after the note has settled, wandering intonation and breath. Strings, voices, winds and brass are all driven by this.
import { SR, clamp, smooth, Drift } from './dsp.js';
export const CB = 32; // samples per control step
export function perform(line, bus, o, r) {
  const { attack = 0.08, release = 0.15, porta = 0.04, scoop = 0, vibRate = 5.5, vib = 15, vibDelay = 0.2, vibRamp = 0.4, drift = 4, det = 0, offset = 0, dip = 0.25, swell = 0.15, flutter = 0.06, trem = 0, human = 0.012, jitter = 0 } = o;
  const N = Math.ceil(bus.n / CB) + 2, lf = new Float32Array(N), env = new Float32Array(N), age = new Float32Array(N), idx = new Int16Array(N), dt = CB / SR;
  const early = Math.min(0.05, attack * 0.4); // players start a slow note ahead of the beat so that it arrives on it
  const ns = line.map((n) => ({ ...n, t: n.t + offset - early + human * r.n() })).sort((a, b) => a.t - b.t), M = ns.length; if (!M) return { lf, env, age, idx, ns };
  const pd = new Drift(r, 3), ad = new Drift(r, 5), vd = new Drift(r, 1.2), jd = new Drift(r, 90), rate = vibRate * (1 + 0.05 * r.n()); let vp = r(), tp = r(), e = 0, k = -1, p = Math.log2(ns[0].f), sc = 0, trate = trem;
  const kp = 1 - Math.exp(-dt / (porta / 2));
  for (let i = 0; i < N; i++) {
    const t = bus.t0 + i * dt;
    while (k + 1 < M && t >= ns[k + 1].t) { k++; const n = ns[k], gap = k ? n.t - (ns[k - 1].t + ns[k - 1].d) : 1; n.join = gap < 0.05; if (!n.join || n.glide === 0) { p = Math.log2(n.f); sc = -(n.scoop ?? scoop) * (0.6 + 0.8 * r()); } else sc *= 0.3; }
    const n = k < 0 ? ns[0] : ns[k], a = k < 0 ? -1 : t - n.t, on = k >= 0 && a < n.d;
    const u = clamp(a / n.d), sw = n.sw ?? swell, shape = 1 - sw + sw * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.85)) + (n.cr || 0) * u;
    let tgt = on ? n.v * shape * (n.join ? 1 - dip * Math.exp(-((a / 0.035) ** 2)) : 1) : 0;
    const at = n.at ?? attack, rl = n.rl ?? release;
    e += (tgt - e) * (1 - Math.exp((-dt * 2.3) / (tgt > e ? at : rl)));
    const kg = n.glide ? 1 - Math.exp(-dt / (n.glide / 2)) : kp; p += (Math.log2(n.f) - p) * kg; sc *= Math.exp(-dt / 0.045);
    const vdp = (n.vib ?? vib) * smooth(vibDelay, vibDelay + vibRamp, a) * (1 + 0.25 * vd.step(dt)); vp += rate * (1 + 0.04 * Math.sin(t * 1.3)) * dt;
    const s = Math.sin(vp * 2 * Math.PI); let g = 1 + flutter * ad.step(dt);
    if (trem) { tp += trate * dt; if (tp >= 1) { tp -= 1; trate = trem * (1 + 0.12 * r.n()); } g *= 0.35 + 0.65 * Math.abs(Math.sin(tp * Math.PI)); }
    lf[i] = p + (det + sc + vdp * s + drift * pd.step(dt) + (jitter ? jitter * jd.step(dt) : 0)) / 1200; env[i] = e * g * (1 + (vdp / 400) * s); age[i] = a; idx[i] = Math.max(0, k);
  }
  return { lf, env, age, idx, ns };
}
