// When everything happens, in seconds. The picture is cut to these numbers (tools/score.mjs writes them to cues.json).
export const TOTAL = 330;
export const SECTIONS = [
  { id: 'prologue', t: [0, 22], key: 'D' },
  { id: 'fire', t: [22, 50], key: 'D' },
  { id: 'walk', t: [50, 74], key: 'G' },
  { id: 'seed', t: [74, 98], key: 'C' },
  { id: 'rivers', t: [98, 130], key: 'F' },
  { id: 'marble', t: [130, 160], key: 'Bb' },
  { id: 'faith', t: [160, 192], key: 'Eb' },
  { id: 'oceans', t: [192, 222], key: 'Ab' },
  { id: 'engine', t: [222, 244], key: 'Db' },
  { id: 'storm', t: [244, 266], key: 'F#' },
  { id: 'electric', t: [266, 294], key: 'B, E, A' },
  { id: 'everyone', t: [294, 318], key: 'D' },
  { id: 'unbuilt', t: [318, 330], key: 'D' },
];
export const MARKS = {
  fluteInhale: 23.75, firstNote: 24.5, firstLeap: 26.0, shadow: 215.5, cut: 252, bell1: 256, bell2: 261,
  pianoNote: 266, pulse: 268, rocket: 280, heldBreath: 282, buildUp: 284, lift: 294, release: 296, releaseEnd: 312,
  lastFlute: 317, lastLeap: 318.05, answer: 321.2, home: 327.5, lastCrackle: 329.45,
};
// The musical grid of each section: first downbeat, seconds per bar, beats per bar, bars; `tune` = bar where the tune begins.
// `ratio` (the engine) is last tempo period / first tempo period: the pulse doubles in speed on a smooth curve.
export const GRIDS = {
  fire: { t0: 24.5, bar: 3, beats: 4, bars: 8, tune: 0 },
  walk: { t0: 50, bar: 2.4, beats: 4, bars: 10, tune: 2 },
  seed: { t0: 74, bar: 3, beats: 4, bars: 8, tune: 0 },
  rivers: { t0: 98, bar: 32 / 12, beats: 4, bars: 12, tune: 2 },
  marble: { t0: 130, bar: 2.5, beats: 4, bars: 12, tune: 0 },
  faith: { t0: 160, bar: 4, beats: 4, bars: 8, tune: 0 },
  oceans: { t0: 192, bar: 2.3, beats: 6, bars: 10, tune: 0 },
  shadow: { t0: 215.5, bar: 2.9, beats: 4, bars: 2, tune: 0 },
  engine: { t0: 222, bar: 2, beats: 4, bars: 11, tune: 3, ratio: 0.5 },
  storm: { t0: 244, bar: 1.6, beats: 4, bars: 5, tune: 0 },
  electric: { t0: 266, bar: 2, beats: 4, bars: 15, tune: 2 },
  everyone: { t0: 296, bar: 2, beats: 4, bars: 8, tune: 0 },
  explore: { t0: 0, bar: 5, beats: 4, bars: 30, tune: 0 }, // the interactive mode's loop, not part of the film
  unbuilt: { t0: 317, bar: 2.1, beats: 4, bars: 6, tune: 0 },
};
// Seconds at a bar (from 0) and beat (from 0) of a section's grid.
export function at(id, bar, beat = 0) {
  const g = GRIDS[id], b = bar * g.beats + beat;
  if (!g.ratio) return g.t0 + (b * g.bar) / g.beats;
  const B = g.bars * g.beats, T = g.bar * g.bars, r = g.ratio;
  if (b > B) return g.t0 + T + ((b - B) * T * -Math.log(r) * r) / (B * (1 - r));
  return g.t0 + (T * (1 - Math.pow(r, b / B))) / (1 - r);
}
export const bpmAt = (id, bar, beat = 0) => 60 / ((at(id, bar, beat + 0.01) - at(id, bar, beat)) / 0.01);

export function cues(extra = {}) {
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const grids = Object.fromEntries(Object.entries(GRIDS).filter(([id]) => id !== 'explore').map(([id, g]) => [id, {
    start: g.t0, end: r3(at(id, g.bars)), beatsPerBar: g.beats, tuneStartsAtBar: g.tune,
    bpm: g.ratio ? [r3(bpmAt(id, 0)), r3(bpmAt(id, g.bars, -0.02))] : r3((60 * g.beats) / g.bar),
    downbeats: Array.from({ length: g.bars }, (_, i) => r3(at(id, i))),
  }]));
  const leap = (id) => r3(at(id, GRIDS[id].tune, id === 'oceans' ? 3 : 2));
  const leaps = Object.fromEntries(['fire', 'walk', 'seed', 'rivers', 'marble', 'faith', 'oceans', 'shadow', 'engine', 'electric', 'everyone', 'unbuilt'].map((id) => [id, leap(id)])); // the top of the tune's leap in each age: the best place for a cut or a reveal
  const tempo = Object.entries(GRIDS).filter(([id]) => id !== 'explore').sort((a, b) => a[1].t0 - b[1].t0).flatMap(([id, g]) => Array.from({ length: g.ratio ? g.bars : 1 }, (_, k) => ({ t: r3(at(id, k)), bpm: g.ratio ? r3(bpmAt(id, k)) : r3((60 * g.beats) / g.bar), beatsPerBar: g.beats, section: id })));
  const accents = [
    [MARKS.firstNote, 'the flute begins'], [MARKS.firstLeap, 'the first leap'], ...SECTIONS.slice(2, 8).map((s) => [s.t[0], `${s.id}: downbeat`]), [MARKS.shadow, 'the shadow falls'], [222, 'engine: first piston'], [r3(at('engine', 3)), 'engine: the tune enters'], [r3(at('engine', 7)), 'engine: the brass enter'], [244, 'storm: downbeat'], [MARKS.cut, 'everything stops'], [MARKS.bell1, 'bell'], [MARKS.bell2, 'bell, softer'], [MARKS.pianoNote, 'one piano note'], [MARKS.pulse, 'the pulse starts'], [270, 'electric: the tune enters'], [MARKS.rocket, 'the engines light'], [MARKS.heldBreath, 'held breath'], [MARKS.buildUp, 'the climb'], [MARKS.lift, 'the lift'], [MARKS.release, 'THE RELEASE'], [r3(at('everyone', 0, 2)), 'the leap, sung by everyone'], [r3(at('everyone', 5, 2)), 'the top of the tune'], [r3(at('everyone', 7)), 'home'], [MARKS.releaseEnd, 'the lights begin to leave'], [MARKS.lastFlute, 'the flute alone again'], [MARKS.lastLeap, 'the leap, unbroken'], [MARKS.answer, 'someone answers'], [MARKS.home, 'both are home: an open fifth'], [MARKS.lastCrackle, 'the last sound: the fire'],
  ].map(([t, what]) => ({ t, what }));
  return {
    total: TOTAL, sampleRate: 48000,
    sections: SECTIONS.map((s) => ({ id: s.id, start: s.t[0], end: s.t[1], key: s.key })),
    marks: MARKS, accents, leaps, tempo, grids, ...extra,
  };
}
