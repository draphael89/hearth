// How long a live frame really takes: draws frames back to back and waits for the GPU after each one.
import { unlinkSync } from 'node:fs';
import { bundle } from './build.mjs';
import { open } from './browser.mjs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const W = +arg('w', 1920), H = +arg('h', 1080), names = arg('views', 'hero,low,night,everyone,top').split(','), q = arg('q', 'high');
const f = await bundle({ dev: true, out: `out/bench-${process.pid}.html` });
const { page, close } = await open({ page: f, query: `harness&q=${q}${arg('life') ? '&life=' + arg('life') : ''}`, width: W, height: H });
const { VIEWS } = await import('../src/film/views.js');
for (const n of names) { const r = await page.evaluate(([v, W, H]) => { const A = HEARTH, gl = A.renderer.getContext(), px = new Uint8Array(4); A.size(W, H); A.setView(v); const t = []; const p0 = A.view.pos.clone(); for (let i = 0; i < 90; i++) { A.view.pos.copy(p0); A.view.pos.x += Math.sin(i * 0.05) * 8; A.G.uTime.value += 1 / 60; const a = performance.now(); A.live(); A.renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a); } const s = t.slice(20).sort((a, b) => a - b); return { med: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], tris: A.renderer.info.render.triangles }; }, [VIEWS[n], W, H]); console.log(n.padEnd(10), 'median', r.med.toFixed(1), 'ms  p95', r.p95.toFixed(1), 'ms  =', (1000 / r.med).toFixed(0), 'fps'); }
await close(); unlinkSync(f);
