// Renders one part, one room or one ambience loop off the main thread.
import { parentPort } from 'node:worker_threads';
import { Bus, SR, eq, db } from './dsp.js';
import { loudness } from './master.js';
import { reverb } from './reverb.js';
import { natureLoop } from './nature.js';
const shared = (n) => new Float32Array(new SharedArrayBuffer(n * 4));
// Drums: round off the very tips so that the limiter never has to duck the music for them. crest = dB allowed above the part's loudness.
const tame = (b, crest) => { const th = db(loudness(b.L, b.R).I + crest), k = th * 0.55; for (const c of [b.L, b.R]) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > k) c[i] = Math.sign(c[i]) * (k + (th - k) * Math.tanh((a - k) / (th - k))); } };
parentPort.on('message', async (job) => {
  try {
    const t = performance.now();
    if (job.kind === 'part') {
      const { PARTS } = await import(job.module), P = PARTS[job.part], secs = P.to - P.from, n = Math.ceil(secs * SR), b = new Bus(P.from, secs, shared(n), shared(n)); P.fn(b); if (P.eq) eq(b, P.eq); if (P.crest) tame(b, P.crest);
      let pk = 0, bad = 0; for (const c of [b.L, b.R]) for (let i = 0; i < c.length; i++) { const x = Math.abs(c[i]); if (!(x < 1e6)) { bad++; c[i] = 0; } else if (x > pk) pk = x; }
      parentPort.postMessage({ i: job.i, L: b.L, R: b.R, I: loudness(b.L, b.R).I, pk, bad, ms: performance.now() - t });
    } else if (job.kind === 'room') { const [l, r] = reverb(job.L, job.R, job.room), L = shared(l.length), R = shared(r.length); L.set(l); R.set(r); parentPort.postMessage({ i: job.i, L, R, ms: performance.now() - t }); }
    else if (job.kind === 'loop') { const b = natureLoop(job.name, job.n), L = shared(job.n), R = shared(job.n); L.set(b.L); R.set(b.R); parentPort.postMessage({ i: job.i, L, R, I: loudness(b.L, b.R).I, ms: performance.now() - t }); }
  } catch (e) { parentPort.postMessage({ i: job.i, error: e.stack }); }
});
