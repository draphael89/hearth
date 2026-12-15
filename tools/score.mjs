// Renders the score.   node tools/score.mjs [film] [explore] [ambience] [cues]      (no names: everything)
//   --solo "regex"  only some film parts, into out/score/solo.wav      --table  print what every part did
import { writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mixdown, wav, pool } from '../src/score/mix.js';
import { TOTAL, cues } from '../src/score/timing.js';
import { TUNE } from '../src/score/notes.js';
import { loudness } from '../src/score/master.js';
const root = fileURLToPath(new URL('..', import.meta.url)), out = root + 'out/score/', arg = process.argv.slice(2), opt = (k) => { const i = arg.indexOf('--' + k); return i < 0 ? null : arg[i + 1] ?? true; };
const names = ['film', 'explore', 'ambience', 'cues'], want = arg.filter((a, i) => names.includes(a) && arg[i - 1] !== '--solo'), all = !want.length; mkdirSync(out, { recursive: true });
const mod = (f) => new URL('../src/score/' + f, import.meta.url).href, kb = (f) => Math.round(statSync(f).size / 1024) + ' KB';
export const encode = (bytes, file, rate, extra = []) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'wav', '-i', 'pipe:0', ...extra, '-c:a', 'aac_at', '-b:a', rate, '-movflags', '+faststart', file], { input: bytes, maxBuffer: 1e9 }); if (r.status) throw new Error(r.stderr.toString()); };
const show = (t) => { if (arg.includes('--table')) console.table(t.sort((a, b) => a.from - b.from)); const bad = t.filter((x) => x.bad); if (bad.length) console.log('BAD SAMPLES', bad); };

if (all || want.includes('film')) {
  const { PARTS, RIDE, GATES, WIDTH } = await import('../src/score/film.js'), solo = opt('solo'), t = performance.now();
  const m = await mixdown({ module: mod('film.js'), parts: PARTS, total: TOTAL, ride: RIDE, gates: GATES, width: WIDTH, target: -16, ceil: -1.8, solo: solo ? new RegExp(solo) : null });
  const bytes = wav(m.L, m.R), name = solo ? 'solo' : 'film'; writeFileSync(out + name + '.wav', bytes); if (!solo) encode(bytes, out + 'film.m4a', '192k'); show(m.table); if (arg.includes('--lead')) console.table(m.clear); console.log(name, m.stats, ((performance.now() - t) / 1000).toFixed(1) + ' s');
}
// Loops are written with PAD seconds of the circle repeated at both ends: play with loopStart / loopEnd from cues.json and the seam is
// exact whatever the decoder does with the encoder's own padding.
const PAD = 0.2, LOOPS = { fire: 12, wind: 13.5, river: 10, sea: 13.5, birds: 13.5, insects: 12, market: 12, mill: 12, traffic: 13 }, SR = 48000;
const wrap = (x) => { const n = x.length, p = Math.round(PAD * SR), y = new Float32Array(n + 2 * p); for (let i = 0; i < y.length; i++) y[i] = x[(((i - p) % n) + n) % n]; return y; };
// The codec's noise differs between the two ends, so join them where the decoded sound agrees best, within the padding.
const loopInfo = (file, secs) => {
  let o = 0; if (existsSync(out + file)) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', out + file, '-f', 'f32le', '-ac', '2', '-ar', '48000', '-'], { maxBuffer: 1 << 29 }), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), a = Math.round(PAD * SR), n = Math.round(secs * SR), W = 12; let best = Infinity;
    for (let q = -7000; q <= 7000; q++) { let e = 0; for (let i = -W; i <= W; i++) for (let c = 0; c < 2; c++) { const j = 2 * (a + q + i) + c; e += (x[j] - x[j + 2 * n]) ** 2 * (Math.abs(i) < 3 ? 4 : 1); } if (e < best) { best = e; o = q; } }
  }
  return { file, seconds: secs, loopStart: +(PAD + o / SR).toFixed(6), loopEnd: +(PAD + o / SR + secs).toFixed(6) };
};
const { LENGTH } = await import('../src/score/explore.js');

if (all || want.includes('explore')) {
  const { PARTS } = await import('../src/score/explore.js'), t = performance.now(), m = await mixdown({ module: mod('explore.js'), parts: PARTS, total: LENGTH, loop: true, target: -20, ceil: -2 });
  encode(wav(wrap(m.L), wrap(m.R)), out + 'explore.m4a', '128k'); show(m.table); console.log('explore', m.stats, kb(out + 'explore.m4a'), ((performance.now() - t) / 1000).toFixed(1) + ' s');
}
if (all || want.includes('ambience')) {
  const names = Object.keys(LOOPS), got = await pool(names.map((name) => ({ kind: 'loop', name, n: LOOPS[name] * SR }))); let sum = 0;
  names.forEach((name, k) => { const g = got[k], n = g.L.length, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (g.L[i] + g.R[i]) * 0.5; const want = { insects: -30, birds: -28, fire: -27 }[name] ?? -25, G = 10 ** ((want - loudness(x, x).I) / 20); let pk = 0; for (let i = 0; i < n; i++) { const v = x[i] * G, a = Math.abs(v); x[i] = a > 0.35 ? Math.sign(v) * (0.35 + 0.35 * Math.tanh((a - 0.35) / 0.35)) : v; pk = Math.max(pk, Math.abs(x[i])); } const w = wrap(x), f = `amb-${name}.m4a`; encode(wav(w, w), out + f, '52k', ['-ac', '1']); sum += statSync(out + f).size; console.log(f, kb(out + f), 'peak', pk.toFixed(2)); });
  console.log('ambience total', Math.round(sum / 1000) + ' KB');
}
if (all || want.includes('cues')) {
  const loops = { note: 'All loops: set source.loop = true AND loopStart and loopEnd (seconds) from here. The files hold 0.2 s of the circle at both ends, so looping a whole file is not seamless.', explore: { ...loopInfo('explore.m4a', LENGTH), bpm: 48, barSeconds: 5 }, ambience: Object.fromEntries(Object.entries(LOOPS).map(([k, s]) => [k, loopInfo(`amb-${k}.m4a`, s)])) };
  writeFileSync(root + 'src/score/cues.json', JSON.stringify(cues({ tune: { key: 'D', notes: TUNE }, files: { wav: 'film.wav', aac: 'film.m4a' }, loops }), null, 1)); console.log('cues.json');
}
