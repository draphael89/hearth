// Parts to a finished stereo mix: level each part by measurement, feed the rooms, ride the sections, squeeze gently, limit.
import { Worker } from 'node:worker_threads';
import { SR, db, curve, Biquad } from './dsp.js';
import { loudness, compress, limit } from './master.js';
import { spectrum, bandDb } from './analyse.js';

export function pool(jobs, size = 15) {
  return new Promise((ok, no) => {
    const out = new Array(jobs.length); let next = 0, done = 0; if (!jobs.length) return ok(out);
    const ws = Array.from({ length: Math.min(size, jobs.length) }, () => new Worker(new URL('./worker.js', import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 6000 } })), end = () => ws.forEach((w) => w.terminate());
    const give = (w) => { if (next < jobs.length) { const i = next++; w.postMessage({ ...jobs[i], i }); } };
    for (const w of ws) { w.on('message', (m) => { if (m.error) { end(); return no(new Error(m.error)); } out[m.i] = m; if (++done === jobs.length) { end(); ok(out); } else give(w); }); w.on('error', no); give(w); }
  });
}
const shared = (n) => new Float32Array(new SharedArrayBuffer(n * 4));
// ride: [[t, dB]] on everything; gates: { room: [[t, gain]] } on a room's return; loop: fold tails onto the start and run rooms twice round.
export async function mixdown({ module, parts, total, ride = [[0, 0]], gates = {}, width = [[0, 1.15]], loop = false, target = -16, ceil = -1.2, solo, comp = {} }) {
  const n = Math.round(total * SR), list = parts.map((p, part) => ({ p, part })).filter((x) => !solo || solo.test(x.p.name)).sort((a, b) => (b.p.to - b.p.from) - (a.p.to - a.p.from));
  const got = await pool(list.map((x) => ({ kind: 'part', module, part: x.part }))), rooms = [...new Set(list.map((x) => x.p.room))], L = new Float32Array(n), R = new Float32Array(n), m = loop ? 2 * n : n;
  const lead = new Float32Array(n), bus = Object.fromEntries(rooms.map((r) => [r, [shared(m), shared(m)]])), table = [];
  list.forEach(({ p }, k) => {
    const g = got[k], off = Math.round(p.from * SR), gain = g.I < -90 ? 0 : db(p.level - g.I), send = db(p.send), [wl, wr] = bus[p.room], auto = p.auto, N = g.L.length; let a0 = auto ? db(curve(auto, p.from)) : 1;
    table.push({ name: p.name, from: p.from, to: p.to, level: p.level, gain: +(p.level - g.I).toFixed(1), peak: +(20 * Math.log10(g.pk * gain + 1e-9)).toFixed(1), bad: g.bad, ms: Math.round(g.ms) });
    for (let i = 0; i < N; i += 64) { const a1 = auto ? db(curve(auto, p.from + (i + 64) / SR)) : 1; for (let j = 0; j < 64 && i + j < N; j++) { const q = off + i + j, t = loop ? ((q % n) + n) % n : q; if (t < 0 || t >= n) continue; const x = gain * (a0 + ((a1 - a0) * j) / 64), l = g.L[i + j] * x, r = g.R[i + j] * x; L[t] += l; R[t] += r; if (p.lead) lead[t] += l + r; wl[t] += l * send; wr[t] += r * send; } a0 = a1; }
  });
  if (loop) for (const r of rooms) for (const c of bus[r]) c.copyWithin(n, 0, n);
  const wet = await pool(rooms.map((room) => ({ kind: 'room', room, L: bus[room][0], R: bus[room][1] })));
  rooms.forEach((room, k) => { const gt = gates[room], o = loop ? n : 0; for (let i = 0; i < n; i++) { const g = gt ? curve(gt, i / SR) : 1; L[i] += wet[k].L[i + o] * g; R[i] += wet[k].R[i + o] * g; } });
  const clear = clarity(lead, L, R, parts);
  // finish
  for (const c of [L, R]) { const h = new Biquad('hp', 26, 0.7), air = new Biquad('hs', 7000, 0.6, 1.5); if (loop) for (let i = n - SR; i < n; i++) air.run(h.run(c[i])); for (let i = 0; i < n; i++) c[i] = air.run(h.run(c[i])); }
  for (let i = 0; i < n; i += 64) { const a = db(curve(ride, i / SR)), b = db(curve(ride, (i + 64) / SR)); for (let j = 0; j < 64 && i + j < n; j++) { const g = a + ((b - a) * j) / 64; L[i + j] *= g; R[i + j] *= g; } }
  { const h = new Biquad('hp', 190, 0.6); for (let i = 0; i < n; i += 64) { const w = curve(width, i / SR) - 1; for (let j = i; j < i + 64 && j < n; j++) { const d = h.run((L[j] - R[j]) * 0.5) * w; L[j] += d; R[j] -= d; } } }
  const pre = loudness(L, R).I, trimTo = (want) => { const g = db(want - loudness(L, R).I); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } }; trimTo(target);
  const squeeze = loop ? 0 : compress(L, R, comp); trimTo(target);
  const a = Float32Array.from(L), b = Float32Array.from(R); limit(a, b, ceil); const g = db(Math.max(0, target - loudness(a, b).I)); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } // make up what the limiter takes
  const lim = limit(L, R, ceil);
  return { L, R, table, clear, stats: { premix: +pre.toFixed(1), squeeze: +squeeze.toFixed(1), limited: +lim.reduction.toFixed(1), secondsOver: +lim.busy.toFixed(1), I: +loudness(L, R).I.toFixed(2) } };
}
// 24-bit WAV bytes.
export function wav(L, R, bits = 24) {
  const n = L.length, B = bits / 8, buf = Buffer.alloc(44 + n * 2 * B); buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2 * B, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2 * B, 28); buf.writeUInt16LE(2 * B, 32); buf.writeUInt16LE(bits, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2 * B, 40);
  const S = 2 ** (bits - 1) - 1; let o = 44, d = 22222; const tri = () => { d = (d * 1664525 + 1013904223) | 0; const a = d / 4294967296; d = (d * 1664525 + 1013904223) | 0; return a + d / 4294967296; };
  for (let i = 0; i < n; i++) for (const c of [L, R]) { const v = Math.max(-S, Math.min(S, Math.round(c[i] * S + tri()))); buf.writeIntLE(v, o, B); o += B; } return buf;
}

// Can the tune be heard? In third-octave bands, every quarter second: how many bands does the lead win (or nearly win) against all the rest?
const THIRD = Array.from({ length: 18 }, (_, i) => [160 * Math.pow(2, i / 3), 160 * Math.pow(2, (i + 1) / 3)]);
function clarity(lead, L, R, parts) {
  const rows = []; const rest = new Float32Array(lead.length); for (let i = 0; i < rest.length; i++) rest[i] = L[i] + R[i] - lead[i];
  for (const p of parts.filter((q) => q.lead)) { const n = []; let won = 0, k = 0, d = 0, la = 0, lb = 0; for (let t = p.from + 0.5; t < p.to - 0.5; t += 0.25) { const a = spectrum(lead, t, t + 0.25, 4096), b = spectrum(rest, t, t + 0.25, 4096), A = THIRD.map(([x, y]) => bandDb(a, x, y)), B = THIRD.map(([x, y]) => bandDb(b, x, y)), top = Math.max(...A); if (top < -62) continue; const w = A.filter((x, i) => x > top - 28 && x > B[i] - 3).length; la += 10 ** (bandDb(a, 200, 400) / 10); lb += 10 ** (bandDb(b, 200, 400) / 10); won += w; k++; n.push(w); d += 10 * Math.log10(A.reduce((s, x) => s + 10 ** (x / 10), 0) / B.reduce((s, x) => s + 10 ** (x / 10), 0)); } n.sort((x, y) => x - y); rows.push({ lead: p.name, from: p.from, bandsWon: +(won / k).toFixed(1), weakest10pc: n[Math.floor(n.length / 10)], leadOverRest: +(d / k).toFixed(1), leadOf200to400: Math.round((100 * la) / (la + lb)) + '%' }); }
  return rows.sort((a, b) => a.from - b.from);
}
