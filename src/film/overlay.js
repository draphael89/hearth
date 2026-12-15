// The words on the picture, drawn the same way on screen and in the rendered film.
import { SCRIPT } from './script.js';
import { SITES } from '../world/sites.js';
import { yearAt, yearLabel } from '../world/time.js';
import { clamp, smooth } from '../core/math.js';

const env = (t, a, b, i = 0.9, o = 0.9) => smooth(a, a + i, t) * smooth(b, b - o, t);
const spaced = (c, text, x, y, gap) => { let w = 0; for (const ch of text) w += c.measureText(ch).width + gap; w -= gap; let p = x - w / 2; for (const ch of text) { c.fillText(ch, p + c.measureText(ch).width / 2, y); p += c.measureText(ch).width + gap; } return w; };
export function drawWords(c, t, W, H, o = {}) {
  const s = H / 1080; c.save(); c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  for (const [a, b, text, kind] of SCRIPT) { if (t < a || t > b) continue; if (kind === 'title') { title(c, t - a, b - a, W, H, s); continue; } const k = env(t, a, b); c.globalAlpha = k; c.font = `500 ${Math.round((W < H ? 40 : 46) * s)}px "EB Garamond", Garamond, Georgia, serif`; c.shadowColor = 'rgba(0,0,0,0.75)'; c.shadowBlur = 22 * s; c.fillStyle = '#fff6e8'; const lines = wrap(c, text, W * 0.86); lines.forEach((l, i) => { for (let q = 0; q < 2; q++) c.fillText(l, W / 2, H * (W < H ? 0.76 : 0.865) + (i - (lines.length - 1)) * 56 * s + (1 - smooth(a, a + 1.4, t)) * 7 * s); }); }
  c.restore();
}
const wrap = (c, text, max) => { const out = []; let cur = ''; for (const w of text.split(' ')) { const n = cur ? cur + ' ' + w : w; if (c.measureText(n).width > max && cur) { out.push(cur); cur = w; } else cur = n; } out.push(cur); return out; };
// HEART, then EARTH, then both: HEARTH. The letters never move; they are only lit.
function title(c, t, len, W, H, s) {
  s = Math.min(s, W / 1290);
  c.font = `500 ${Math.round(190 * s)}px "Cormorant Garamond", "EB Garamond", Garamond, Georgia, serif`; const word = 'HEARTH', gap = 34 * s; const ws = [...word].map((ch) => c.measureText(ch).width); const total = ws.reduce((a, b) => a + b, 0) + gap * 5; let x = W / 2 - total / 2; const y = H * 0.54, out = smooth(len, len - 1.3, t);
  // which letters glow: 0-4 HEART (t<3), 1-5 EARTH, then all
  const heart = smooth(0.2, 1.3, t) * smooth(3.3, 2.5, t), earth = smooth(2.7, 3.5, t) * smooth(5.6, 4.9, t), all = smooth(5.1, 6.1, t); c.textAlign = 'left';
  [...word].forEach((ch, i) => { const k = clamp(Math.max(i < 5 ? heart : 0, i > 0 ? earth : 0, all)); c.globalAlpha = out * k; c.shadowColor = `rgba(255,${120 + 40 * k},50,0.9)`; c.shadowBlur = 60 * s; c.fillStyle = '#ffe9c9'; c.fillText(ch, x, y); c.shadowBlur = 16 * s; c.fillText(ch, x, y); x += ws[i] + gap; }); c.shadowBlur = 0;
}
// small print: the year, and the place being made
// Which place is named when. Worked out once for the whole film, so a name never flickers or outstays its place.
export function planPlaces(path) {
  const pick = (v) => { let best = null; for (const p of SITES) { if (!p.r && !p.bridge) continue; if ((v.now - (p.u - 0.004)) / 0.011 < 0.15) continue; const dx = p.x - v.pos[0], dz = p.z - v.pos[2], d = Math.hypot(dx, dz), lx = v.look[0] - v.pos[0], lz = v.look[2] - v.pos[2], L = Math.hypot(lx, lz) || 1, cos = (dx * lx + dz * lz) / (d * L); if (cos < 0.84 || d > 430 || d < 14) continue; const score = cos * cos * cos / (90 + d); if (!best || score > best.score) best = { p, score }; } return best?.p ?? null; };
  const out = []; let cur = null; for (let t = 51; t <= 290; t += 0.25) { const p = pick(path.at(t)); if (cur && cur.p === p) cur.to = t; else { if (cur?.p) out.push(cur); cur = { p, from: t, to: t }; } } if (cur?.p) out.push(cur);
  // forget glimpses, join a name to itself across a short gap, and let each name rest long enough to read
  const kept = []; for (const s of out.filter((s) => s.to - s.from >= 1.25)) { const l = kept[kept.length - 1]; if (l && l.p === s.p && s.from - l.to < 3) l.to = s.to; else kept.push(s); } for (let i = 0; i < kept.length; i++) kept[i].to = Math.min(kept[i].to + 0.8, (kept[i + 1]?.from ?? 999) - 0.1); const A = 274.4, B = 283.2; for (const k of kept) { if (k.from < A && k.to > A) k.to = A - 0.1; else if (k.from >= A && k.from < B) k.from = B + 0.1; }   // whoever else is nearer, this is the rocket's moment
  kept.push({ p: SITES.find((s) => s.id === 'saturn'), from: A, to: B }); return kept.filter((s) => s.to - s.from > 1.4);
}
let plan = null;
export function drawPlace(c, v, W, H, path) {
  const t = v.t; if (t < 51 || t > 291) return; plan ||= planPlaces(path); const s = H / 1080, k = env(t, 51, 291, 2, 2), p = plan.find((q) => t >= q.from && t <= q.to); c.save(); c.textAlign = 'left'; c.shadowColor = 'rgba(0,0,0,0.8)'; c.shadowBlur = 14 * s; const x = 64 * s, y = H - 62 * s;
  const said = p ? env(t, p.from, p.to, 0.5, 0.5) : 0, size = (px) => { c.font = `500 ${Math.round(px * s)}px "EB Garamond", Garamond, Georgia, serif`; }; c.fillStyle = '#fff6e8';
  // a place is given its own date; between places the years run on
  size(29); c.globalAlpha = 0.95 * k * (1 - said); c.fillText(yearLabel(Math.min(2026, Math.round(yearAt(Math.max(0.03, v.now - 0.0105 * env(t, 78, 289, 9, 4)))))), x, y);
  if (p) { c.globalAlpha = 0.95 * k * said; c.fillText(yearLabel(p.p.year), x, y); size(33); c.fillText(p.p.name, x, y - 40 * s); } c.restore();

}
