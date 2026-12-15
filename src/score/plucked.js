// Plucked strings: Karplus-Strong loops tuned by an all-pass, plucked at a point, and heard through a body.
import { SR, TAU, Noise, Biquad, rng, panGains, clamp, body } from './dsp.js';
export const PLUCK = {
  lyre: { rise: 1.3, t60: 2.6, s: 0.2, pos: 0.28, hard: 0.55, pulse: 0.5, det: 2, body: [[235, 6, 1.3], [415, 7, 0.9], [690, 8, 0.8], [1250, 6, 0.5], [2400, 3, 0.4]], dry: 0.55 },
  harp: { rise: 2.5, t60: 4.2, s: 0.28, pos: 0.42, hard: 0.35, pulse: 0.65, det: 1.2, body: [[140, 3, 0.7], [230, 5, 0.8], [380, 6, 0.5], [900, 3, 0.3]], dry: 0.75 },
  oud: { rise: 0.9, t60: 1.7, s: 0.22, pos: 0.18, hard: 0.7, pulse: 0.4, det: 6, body: [[112, 4, 1.4], [215, 6, 1.2], [340, 7, 0.9], [560, 6, 0.8], [1500, 3, 0.5]], dry: 0.45 },
  lute: { rise: 1.2, t60: 2.2, s: 0.18, pos: 0.2, hard: 0.6, pulse: 0.5, det: 4, body: [[130, 4, 1.1], [240, 6, 1], [420, 6, 0.7], [1800, 2, 0.4]], dry: 0.5 },
  guitar: { rise: 1.8, t60: 3.2, s: 0.2, pos: 0.22, hard: 0.45, pulse: 0.6, det: 1.5, body: [[104, 5, 1.2], [205, 6, 1], [400, 6, 0.5]], dry: 0.6 },
};
// One note into a mono-ish stereo bus; call finish() (the body) once per part.
export function pluck(bus, n, kind, r, { pan = 0, gain = 0.4, damp = 0.25, bend = 0 } = {}) {
  const P = PLUCK[kind], i0 = bus.i(n.t), [gl, gr] = panGains(pan), v = clamp(n.v, 0.02, 1.2);
  for (const side of P.det ? [-0.5, 0.5] : [0]) {
    const f = n.f * Math.pow(2, (side * P.det + 1.2 * r.n()) / 1200), w0 = (TAU * f) / SR, s = clamp(P.s * (1.25 - 0.5 * v), 0.03, 0.5), pd = Math.atan2(s * Math.sin(w0), 1 - s + s * Math.cos(w0)) / w0, mag = Math.sqrt((1 - s) ** 2 + s * s + 2 * s * (1 - s) * Math.cos(w0));
    const t60 = P.t60 * Math.pow(220 / f, 0.35) * (n.t60 || 1) * (side > 0 ? 1.25 : 0.8), g = Math.min(0.99995, Math.pow(10, -3 / (t60 * f)) / mag), total = SR / f - pd; let N = Math.floor(total - 0.3); const d = total - N, ap = (1 - d) / (1 + d);
    const buf = new Float64Array(N), nz = new Noise(r() * 1e9), cut = Math.exp((-TAU * (500 + 9000 * P.hard * Math.pow(v, 1.1))) / SR), wd = Math.max(3, N * 0.12 * (1.3 - v)); let y = 0, m = 0;
    for (let i = 0; i < N; i++) { const p = i < wd ? 0.5 - 0.5 * Math.cos((TAU * i) / wd) : 0; y = y * cut + (P.pulse * p * 1.6 + (1 - P.pulse) * nz.run()) * (1 - cut); buf[i] = y; }
    const k = Math.max(1, Math.round(N * (P.pos + 0.02 * r.n()))), ex = new Float64Array(N); for (let i = 0; i < N; i++) { ex[i] = buf[i] - 0.9 * buf[(i - k + N) % N]; m += ex[i]; } m /= N; let pk = 0; for (let i = 0; i < N; i++) { buf[i] = ex[i] - m; pk += buf[i] * buf[i]; } pk = 1 / Math.sqrt(pk / N + 1e-12);
    const A = pk * gain * 0.22 * Math.pow(v, 1.3), off = Math.round(n.d * SR), gd = Math.pow(10, -3 / (damp * f)); let lz = 0, ax = 0, ay = 0, p = 0; const up = Math.round((P.rise * (1.35 - 0.5 * v) * SR) / 1000); /* the finger takes a moment to let go */ const len = Math.min(bus.n - i0, Math.round(Math.min(n.d + damp * 1.2, t60 * 1.3) * SR));
    for (let i = 0; i < len; i++) { const x = buf[p], l = ((1 - s) * x + s * lz) * (i > off ? gd : g); lz = x; const z = ap * l + ax - ap * ay; ax = l; ay = z; buf[p] = z; if (++p >= N) p = 0; const j = i0 + i; if (j >= 0) { const o = x * A * (i < up ? 0.5 - 0.5 * Math.cos((Math.PI * i) / up) : i > len - 480 ? (len - i) / 480 : 1); bus.L[j] += o * gl; bus.R[j] += o * gr; } }
  }
}
export const finish = (bus, kind) => body(bus, PLUCK[kind].body, PLUCK[kind].dry);
// A whole part: notes roll across the stereo field from low to high, each slightly late or early.
export function plucks(bus, notes, kind, { seed = kind, pan = 0, width = 0.3, lo = 48, hi = 84, ring = 1, human = 0.006, gain = 0.4, damp } = {}) {
  const r = rng(seed); for (const n of notes) pluck(bus, { ...n, t: n.t + human * r.n(), d: n.d * ring }, kind, r, { pan: pan + width * (clamp((n.p - lo) / (hi - lo)) - 0.5), gain, damp });
  return finish(bus, kind);
}
