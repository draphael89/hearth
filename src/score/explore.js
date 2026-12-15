// The interactive mode: the same tune at walking-through-a-garden pace, 150 seconds that close on themselves.
// Piano in D, a low flute in G, then a cello in D under harp and celesta. Nothing jumps out; everything rings.
import { at } from './timing.js';
import { line, place, hz, midi, TUNE, phrase, bars } from './notes.js';
import { Bus, rng } from './dsp.js';
import { strings } from './bowed.js';
import { choir } from './voice.js';
import { flute, inhale } from './winds.js';
import { plucks } from './plucked.js';
import { piano, bell, bells } from './struck.js';
import { pad } from './synth.js';

export const LENGTH = 150;
export const PARTS = [];
const part = (name, from, to, o, fn) => PARTS.push({ name, from, to, room: 'hall', send: -7, level: -28, ...o, fn }), G = 'explore';
const L = (s, tr = 0, bar = 0, v = 0.5) => line(s, { tr, bar, v }), T = (bar, beat = 0) => at(G, bar, beat), nt = (p, t, d, v, o = {}) => ({ p: midi(p), f: hz(midi(p)), t, d, v, ...o });
const ALTO = 'F#4:2 B4:2 | D5:2 D5:1 C#5:1 | F#4:2 C#5:2 | B4:2 G4:2 | B4:2 D5:1 C#5:1 | D5:2 G5:2 | F#5:2 D5:1 C#5:1 | B4:2 A4:2';
const TENOR = 'D4:2 G4:2 | A4:1 F#4:1 E4:2 | D4:2 F#4:1 E4:1 | D4:2 E4:2 | D4:2 F#4:2 | A4:2 B4:2 | A4:3 G4:1 | G4:2 F#4:2';
const BASS = 'D3:2 G2:2 | F#3:2 A2:2 | B2:2 F#2:2 | G2:2 E2:2 | G2:2 B2:2 | F#2:2 E2:2 | A2:4 | D3:4';
const HARP = ['D3 A3 D4 F#4', 'G2 D3 B3 D4', 'F#3 A3 D4 F#4', 'A2 E3 A3 D4', 'B2 F#3 A3 D4', 'F#3 C#4 E4 A4', 'G2 D3 B3 F#4', 'E3 B3 D4 G4', 'G2 D3 B3 D4', 'B2 F#3 A3 D4', 'F#3 A3 D4 A4', 'E3 B3 D4 G4', 'A2 E3 A3 D4', 'A2 E3 G3 C#4', 'D3 A3 D4 E4', 'D3 A3 D4 F#4'].map((s) => s.split(' '));
const bed = (name, bar, tr, v, o = {}) => part(name, T(bar) - 1.5, T(bar + 8) + 5, { send: -6, level: o.level ?? -28, eq: [['pk', 300, 0.9, -3]] }, (b) => {
  const r = rng(name), q = (s, k) => place(phrase(L(s, k, bar, v), 8, 0.2), G, r, { human: 0.03 }), w = { attack: 0.9, release: 1.4, porta: 0.12, swell: 0.3, dip: 0.15, bright: 0.75, vib: 10 };
  strings(b, q(BASS, tr), { kind: 'cello', n: 6, pan: 0.35, width: 0.5, seed: name + 1, ...w }); strings(b, q(TENOR, tr), { kind: 'viola', n: 7, pan: 0.1, width: 0.7, seed: name + 2, ...w }); if (o.alto) strings(b, q(ALTO, tr), { kind: 'violin', n: 8, pan: -0.3, width: 0.8, seed: name + 3, ...w, bright: 0.6 });
});
bed('bed A', 0, 0, 0.38, { level: -30 }); bed('bed B', 10, 5 - 12, 0.4, { alto: true, level: -29 }); bed('bed C', 22, 0, 0.4, { alto: true, level: -29 });
part('between', T(7, 2), T(22) + 6, { send: -5, level: -31 }, (b) => { // open fifths while nobody is singing
  const c = [[8, 'D3 A3 D4 E4', 10.5], [18, 'G2 D3 B3 D4', 5.4], [19, 'E3 B3 D4 G4', 5.4], [20, 'A2 E3 B3 D4', 5.4], [21, 'A2 E3 A3 C#4', 5.4]]; pad(b, c.flatMap(([k, s, d]) => s.split(' ').map((p) => nt(p, T(k) - 0.4, d, 0.4))), { attack: 2, release: 2.5, cut: [[0, 700]], gain: 0.3, seed: 'btw' });
});
part('air', 0, 150, { room: 'space', send: -4, level: -39 }, (b) => pad(b, Array.from({ length: 15 }, (_, i) => [nt('D5', i * 10, 9, 0.25 + 0.05 * (i % 3)), nt(i >= 5 && i < 9 ? 'G5' : 'A5', i * 10 + 5, 8.5, 0.2)]).flat().map((n) => ({ ...n, d: Math.min(n.d, 149 - n.t) })), { attack: 3.5, release: 1, cut: [[0, 1500]], voices: 4, gain: 0.25, seed: 'air', air: 0.06 }));
part('piano tune', 0, 49, { send: -6, level: -24 }, (b) => {
  const r = rng('pt'), n = place(phrase(L(TUNE, 12, 0, 0.42), 8, 0.2), G, r, { human: 0.02 }), x = n.map((q) => ({ ...q, d: q.d * 1.15 })); n.forEach((q, i) => { if ([2, 5, 8, 11, 14, 17, 22].includes(i)) x.push({ ...q, p: q.p - 12, f: q.f / 2, t: q.t + T(0, 1) - 0.04, v: q.v * 0.55, d: 3.5 }); });
  HARP.forEach((c, h) => { x.push(nt(c[0], T(0, h * 2), 4.6, 0.3), nt(c[1], T(0, h * 2 + 1) + 0.02, 3.6, 0.22)); }); piano(b, x, { seed: 'pt', bright: 0.75, pedal: 1.2, gain: 0.35, width: 0.6 });
});
part('harp drops', T(6), 156, { send: -6, level: -30, eq: [['ls', 220, 0.7, -4]] }, (b) => {
  const r = rng('hd'), n = [], up = (p, k) => hz(midi(p) + k); for (let k = 8; k < 30; k++) for (let h = 0; h < 2; h++) { const i = ((k < 10 ? 14 : k < 18 ? (k - 10) * 2 : k < 22 ? 6 + (k - 18) * 2 : (k - 22) * 2) + h) % 16, tr = k >= 10 && k < 18 ? 5 : 0, c = HARP[i]; [0, 1, 2, 3].forEach((q, j) => { if (r() < (k < 10 || (k >= 18 && k < 22) ? 0.05 : 0.22) && j) return; const p = midi(c[q]) + tr + (j > 1 ? 12 : 0); n.push({ p, f: hz(p), t: T(k, h * 2 + j / 2) + 0.02 * r.n(), d: 3, v: (j ? 0.34 : 0.42) * r.u(0.8, 1.15) }); }); }
  plucks(b, n, 'harp', { seed: 'hd', width: 0.9, pan: 0.1, human: 0.01, lo: 40, hi: 80 });
});
part('low flute', T(10) - 1, T(18) + 4, { send: -5, level: -24.5 }, (b) => { const r = rng('lfl'), n = place(phrase(L(TUNE, 5, 10, 0.5), 8, 0.25), G, r, { human: 0.02 }).map((q, i) => ({ ...q, d: q.d * ([5, 11, 17].includes(i) ? 0.82 : 0.98), ...(i % 6 === 0 ? { at: 0.3, breathy: 0.15 } : {}) })); flute(b, n, { type: 'low', gain: 0.35, seed: 'lfl', pan: -0.15, vibRate: 4.3 }); for (const i of [0, 6, 12, 18]) inhale(b, n[i].t - 0.6, 0.5, { gain: 0.016, seed: i + 2 }); });
part('voices', T(14), T(18) + 5, { room: 'space', send: -5, level: -32 }, (b) => { const r = rng('vo'); choir(b, place(L('G4:2 B4:2 | D5:2 C5:2 | B4:2 A4:1 A4:1 | G4:4', 0, 14, 0.4), G, r, { human: 0.03 }), { kind: 'alto', n: 10, desks: 5, vow: 'u', attack: 0.9, release: 1.3, porta: 0.15, width: 1.1, vib: 12, seed: 'vo' }); });
part('cello tune', T(22) - 1, T(30) + 4, { send: -6, level: -24 }, (b) => { const r = rng('ct'), n = place(phrase(L(TUNE, 0, 22, 0.55), 8, 0.25), G, r, { human: 0.02 }).map((q, i) => ({ ...q, d: q.d * ([5, 11, 17].includes(i) ? 0.9 : 1) })); strings(b, n, { kind: 'cello', n: 1, pan: 0.15, attack: 0.22, release: 0.5, porta: 0.07, vib: 20, vibRate: 5.1, noise: 0.06, seed: 'ct', swell: 0.3 }); });
part('celesta', T(17, 2), T(30) + 3, { room: 'space', send: -5, level: -35 }, (b) => { const r = rng('ce'), n = []; [[18, 0.5], [20, 1.5], [22, 3], [24, 3], [26, 3], [28, 2.5]].forEach(([k, q]) => ['A5', 'D6', 'B6'].forEach((p, i) => n.push(nt(p, T(k, q + i * 0.5), 1, 0.36 - 0.05 * i)))); bells(b, n, 'celesta', { seed: 'ce', width: 0.5, gain: 0.3 }); });
part('stars', 0, 160, { room: 'space', send: -2, level: -42 }, (b) => { const r = rng('st'), P = ['A5', 'D6', 'E6', 'A6', 'B6', 'D7']; let t = 2; while (t < 149) { bell(b, nt(r.pick(P), t, 1, r.u(0.1, 0.35)), 'glass', { gain: 0.3, pan: r.u(-0.9, 0.9), r, soft: 1 }); t += r.u(1.5, 5); } });
