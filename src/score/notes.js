// The one tune, and small helpers for writing parts down.
// A line is written "A3:1 D4:1 B4:2 | ..." = pitch:beats, r = rest, | = bar line (checked), and becomes [{p, b, d}].
import { at, GRIDS } from './timing.js';

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (s) => { const m = /^([A-G])(##|bb|#|b)?(-?\d)$/.exec(s); if (!m) throw new Error('bad note ' + s); return PC[m[1]] + ({ '#': 1, b: -1, '##': 2, bb: -2 }[m[2]] || 0) + 12 * (+m[3] + 1); };
export const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// THE TUNE, in D. Two notes step up to the leap (a sixth, D to B); the sixth sighs onto the fifth; the second half climbs
// every step of the scale and then comes home down every one of them.
export const TUNE = 'A3:1 D4:1 B4:2 | A4:1.5 F#4:.5 E4:2 | A3:1 D4:1 A4:2 | F#4:1.5 E4:.5 B3:2 | D4:1 E4:1 F#4:2 | A4:1 B4:1 D5:2 | B4:1.5 A4:.5 F#4:1 E4:1 | D4:4';
// The same notes when the key turns dark (the shadow, the storm).
export const TUNE_MINOR = 'A3:1 D4:1 Bb4:2 | A4:1.5 F4:.5 E4:2 | A3:1 D4:1 A4:2 | F4:1.5 E4:.5 D4:2';
// In six, for the sea.
export const TUNE_SIX = 'A3:2 D4:1 B4:3 | A4:2 F#4:1 E4:3 | A3:2 D4:1 A4:3 | F#4:2 E4:1 B3:3 | D4:2 E4:1 F#4:3 | A4:2 B4:1 D5:3 | B4:2 A4:1 F#4:2 E4:1 | D4:6';

export function line(str, o = {}) {
  const { tr = 0, beats = 4, bar = 0, v = 0.6 } = o, out = [];
  let b = bar * beats, inBar = 0;
  for (const tok of str.trim().split(/\s+/)) {
    if (tok === '|') { if (Math.abs(inBar - beats) > 1e-6) throw new Error(`bar of ${inBar} beats, not ${beats}, before beat ${b} in: ${str}`); inBar = 0; continue; }
    const m = /^([^:]+):([\d.]+)(?:\*([\d.]+))?(!)?$/.exec(tok); if (!m) throw new Error('bad token ' + tok);
    const d = +m[2];
    if (m[1] !== 'r') for (const p of m[1].split('+')) out.push({ p: midi(p) + tr, b, d, v: v * (m[3] ? +m[3] : 1), acc: !!m[4] });
    b += d; inBar += d;
  }
  return out;
}
// Beats to seconds on a section's grid. o.legato = part of each note that sounds, o.human = timing spread in seconds.
export function place(notes, grid, r, o = {}) {
  const { legato = 1, human = 0, vh = 0.05, shift = 0, rubato } = o, g = GRIDS[grid], T = (b) => { const t = at(grid, 0, b); return rubato ? rubato(t, b) : t; };
  globalThis.__score?.push(...notes.map((n) => ({ grid, t: at(grid, 0, n.b), e: at(grid, 0, n.b + n.d), b: n.b, d: n.d, p: n.p })));
  return notes.map((n) => {
    const t0 = T(n.b), t1 = T(n.b + n.d * legato), j = human ? human * r.n() : 0;
    return { ...n, t: t0 + j + shift, d: Math.max(0.02, t1 - t0 - j * 0.5), f: hz(n.p), v: Math.max(0.02, n.v * (1 + vh * r.n())), beat: n.b % g.beats };
  });
}
// Phrase shaping: a line breathes in and out over `len` beats.
export const phrase = (notes, len, amt = 0.25, peak = 0.6) => notes.map((n) => { const x = (n.b % len) / len, y = x < peak ? x / peak : (1 - x) / (1 - peak); return { ...n, v: n.v * (1 - amt + amt * Math.sin(y * Math.PI / 2)) }; });
export const transpose = (notes, k) => notes.map((n) => ({ ...n, p: n.p + k }));
export const bars = (notes, a, b, beats = 4, to = a) => notes.filter((n) => n.b >= a * beats - 1e-6 && n.b < b * beats - 1e-6).map((n) => ({ ...n, b: n.b + (to - a) * beats }));
export const loud = (notes, k) => notes.map((n) => ({ ...n, v: n.v * k }));
