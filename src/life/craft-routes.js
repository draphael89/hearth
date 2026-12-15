// Where everything goes: the river, lanes on the ocean, two railways and the roads of the air.
// A path is a curve cut into PW equal steps, kept twice: in a texture for the shader and here for culling.
import * as THREE from 'three';
import { Kit, instance } from '../arch/kit.js';
import { CraftKit } from './craft-parts.js';
import { archMaterial } from '../arch/materials.js';
import { place, radiusAt, thetaAt, riverLevel, riverWidth, arcAt, uAtYear } from '../world/time.js';
import { rimRadius } from '../world/rim.js';
import { SITES, SITE, PADS } from '../world/sites.js';
import { TAU, clamp, lerp, mod, rng, smooth, toLinear, hex } from '../core/math.js';

export const PW = 2048;
class Path {
  // pts: [[x, y, z, u, width], ...] along the way
  constructor(row, pts, closed = false) {
    this.row = row; this.closed = closed; const P = closed ? [...pts, pts[0]] : pts, n = P.length, L = new Float64Array(n); for (let i = 1; i < n; i++) L[i] = L[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]); this.len = L[n - 1]; this.a = new Float32Array(PW * 4); this.b = new Float32Array(PW * 4);
    for (let i = 0, j = 0; i < PW; i++) { const s = (i / (closed ? PW : PW - 1)) * this.len; while (j < n - 2 && L[j + 1] < s) j++; const k = clamp((s - L[j]) / Math.max(L[j + 1] - L[j], 1e-6)), p = P[j], q = P[j + 1]; this.a.set([lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k), lerp(p[3] || 0, q[3] || 0, k)], i * 4); this.b.set([lerp(p[4] ?? 1, q[4] ?? 1, k), 0, 0, 0], i * 4); }
  }
  _f(s) { const f = this.closed ? mod(s / this.len, 1) * PW : clamp(s / this.len) * (PW - 1), a = f | 0; return [a, this.closed ? (a + 1) % PW : Math.min(a + 1, PW - 1), f - a]; }
  at(s, o) { const f = this.closed ? mod(s / this.len, 1) * PW : clamp(s / this.len) * (PW - 1), a = (f | 0) * 4, b = (this.closed ? ((f | 0) + 1) % PW : Math.min((f | 0) + 1, PW - 1)) * 4, k = f - (f | 0), A = this.a; for (let c = 0; c < 4; c++) o[c] = A[a + c] + (A[b + c] - A[a + c]) * k; return o; }
  width(s) { const [a, b, k] = this._f(s); return lerp(this.b[a * 4], this.b[b * 4], k); }
  sAtU(u) { let lo = 0, hi = PW - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; this.a[m * 4 + 3] < u ? (lo = m) : (hi = m); } return (lo / (PW - 1)) * this.len; }
}
// Which boats belong to which stretch of the river, and how busy it was.
// The years each kind of craft was really afloat. Every boat on the river and every ship at sea is held to these: it sails only
// the water that belongs to its own lifetime, whatever the tables below ask for.
export const AGE = { raft: [-60000, -8000], canoe: [-12000, -2600], reedboat: [-4600, -700], plankboat: [-3000, -330], trireme: [-600, 360], merchantman: [-330, 640], felucca: [520, 1760], dhow: [600, 1720], longship: [780, 1110], cog: [1110, 1440], riverjunk: [1120, 1760], junk: [1150, 1640], gondola: [1150, 1760], caravel: [1430, 1590], galleon: [1540, 1790], flyboat: [1550, 1835], paddlesteamer: [1803, 1914], coalbarge: [1750, 1850], barge: [1845, 2060], steamer: [1840, 1950], liner: [1885, 1948], sloop: [1932, 2100], containership: [1956, 2100] };
export const ageOf = (kind) => AGE[kind].map(uAtYear);
// Off the Door of No Return nothing sails but the one ship that is moored there. [x0, x1, z0, z1]
export const QUIET = [1700, 1860, -320, -90];
// stretches of the river: from, to (years), how busy, and what is afloat
const RIVER = [
  [-52000, -11000, 0.34, ['raft']], [-11000, -4400, 0.46, ['canoe']], [-4400, -2600, 0.58, ['reedboat', 'canoe', 'reedboat']], [-2600, -700, 0.66, ['plankboat', 'reedboat', 'plankboat']], [-700, -330, 0.60, ['plankboat', 'trireme']],
  [-330, 360, 0.62, ['merchantman', 'trireme', 'merchantman']], [360, 640, 0.56, ['merchantman', 'felucca']], [640, 790, 0.56, ['dhow', 'felucca']], [790, 1110, 0.62, ['longship', 'dhow', 'longship']],
  [1120, 1440, 0.62, ['cog', 'riverjunk', 'felucca', 'cog']], [1440, 1560, 0.64, ['gondola', 'caravel', 'riverjunk', 'felucca']], [1560, 1750, 0.64, ['flyboat', 'gondola', 'flyboat', 'riverjunk']], [1750, 1803, 0.56, ['flyboat', 'coalbarge', 'flyboat']],
  [1803, 1848, 0.84, ['paddlesteamer', 'paddlesteamer', 'flyboat', 'coalbarge']], [1848, 1914, 0.74, ['paddlesteamer', 'barge', 'barge']], [1914, 1945, 0.40, ['barge']], [1945, 2040, 0.70, ['sloop', 'barge', 'sloop']], [2040, 2092, 0.45, ['sloop']],
];
const CURRENT = 2.4;   // metres a second: the river carries everyone at the same speed, so nobody ever collides

export class Routes {
  constructor(field) { this.field = field; this.paths = []; this.rails = []; }
  path(pts, closed) { const p = new Path(this.paths.length, pts, closed); this.paths.push(p); return p; }
  texture(ftex) { const H = Math.max(1, this.paths.length) * 2, d = new Float32Array(PW * H * 4); this.paths.forEach((p) => { d.set(p.a, p.row * 2 * PW * 4); d.set(p.b, (p.row * 2 + 1) * PW * 4); }); return ftex(d, PW, H); }
  populate(add, ctx) { this.towns = ctx.towns; this.river(add); this.sea(add); this.railways(add); this.sky(add, ctx); }

  ageOf(kind) { return ageOf(kind); }
  // ---------- the river
  river(add) {
    // The new bridge at Westminster stands five metres over the water. The channel leads through the middle of its finished arch,
    // and whatever is taller than a barge turns back on either side of it.
    const W = SITE.westminster, wc = Math.cos(W.yaw), ws = Math.sin(W.yaw), AX = W.x + wc * 62 + ws * 54, AZ = W.z - ws * 62 + wc * 54; let lowU = 0, lowD = 1e9; for (let u = 0.84; u < 0.86; u += 0.00002) { const [x, z] = place(u, 0), d = Math.hypot(x - AX, z - AZ); if (d < lowD) { lowD = d; lowU = u; } }
    const [w0, w1] = [place(lowU, 0), place(lowU, 1)], shift = (AX - w0[0]) * (w1[0] - w0[0]) + (AZ - w0[1]) * (w1[1] - w0[1]);
    const bridges = SITES.filter((s) => s.bridge).map((s) => s.u), pts = []; const n = 4200; for (let i = 0; i <= n; i++) { const u = lerp(0.004, 0.9995, i / n); let w = riverWidth(u) * 0.50, c = 0; for (const b of bridges) w *= 1 - 0.9 * Math.exp(-Math.pow((arcAt(u) - arcAt(b)) / 95, 2)); const q = Math.exp(-Math.pow((u - SITE.piledwellings.u) / 0.0055, 2)); c -= 5.5 * q; w *= 1 - 0.8 * q; const g = Math.exp(-Math.pow((arcAt(u) - arcAt(lowU)) / 42, 2)); c += shift * g; w *= 1 - 0.95 * g; const [x, z] = place(u, c); pts.push([x, riverLevel(u), z, u, w]); }
    const p = this.path(pts), gap = 88, slots = Math.floor(p.len / gap), r = rng('river'); this.riverPath = p; const low = p.sAtU(lowU), LOW = new Set(['barge', 'coalbarge', 'gondola', 'canoe', 'raft']);
    for (let i = 0; i < slots; i++) { const s0 = i * gap + r.range(-18, 18), lane = (i % 2 ? 1 : -1) * r.range(0.25, 0.62), seed = r(); for (const [y0, y1, busy, kinds] of RIVER) { const roll = r(), kind = r.pick(kinds), tint = r(); if (roll > busy) continue; const age = ageOf(kind), u0 = Math.max(uAtYear(y0), age[0]), u1 = Math.min(uAtYear(y1), age[1]); if (u1 - u0 < 0.003) continue; const a = p.sAtU(u0), b = p.sAtU(u1); const runs = LOW.has(kind) || b < low - 50 || a > low + 50 ? [[a, b]] : [[a, low - 78], [low + 50, b]].filter(([p0, p1]) => p1 - p0 > 60); for (const [a, b] of runs) add(kind, { path: p, s0, speed: CURRENT, lane, a, b, fade: 16, period: p.len, birth: u0 * 0.999, seed: mod(seed + tint, 1), tint: kind === 'barge' || kind === 'coalbarge' ? toLinear(hex([0x2f4a3a, 0x7a2c22, 0x2a3c58, 0x3a342c][Math.floor(tint * 4)])) : [1, 1, 1] }); } }
  }

  // ---------- the ocean
  // Signed distance to the nearest shore, shoal or brink: positive in open water, negative inland.
  clearance() {
    if (this.clear) return this.clear; const C = 12, N = 360, o = -N * C / 2, F = this.field, wet = new Uint8Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = o + (i + 0.5) * C, z = o + (j + 0.5) * C, r = Math.hypot(x, z); wet[j * N + i] = r > 1200 && r < 2100 && r < rimRadius(Math.atan2(z, x)) - 26 && F.at(F.sea, x, z) > 100 && F.height(x, z) < -2.6 ? 1 : 0; }
    const chamfer = (inside) => { const d = new Float32Array(N * N); for (let k = 0; k < d.length; k++) d[k] = wet[k] === inside ? 1e6 : 0; const D = C, Q = C * 1.4142; for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; d[k] = Math.min(d[k], d[k - 1] + D, d[k - N] + D, d[k - N - 1] + Q, d[k - N + 1] + Q); } for (let j = N - 2; j > 0; j--) for (let i = N - 2; i > 0; i--) { const k = j * N + i; d[k] = Math.min(d[k], d[k + 1] + D, d[k + N] + D, d[k + N + 1] + Q, d[k + N - 1] + Q); } return d; };
    const a = chamfer(1), b = chamfer(0), d = a.map((v, k) => Math.min(v, 900) - Math.min(b[k], 900));
    return (this.clear = (x, z) => { const fx = clamp((x - o) / C - 0.5, 0, N - 1.01), fz = clamp((z - o) / C - 0.5, 0, N - 1.01), i = fx | 0, j = fz | 0, p = fx - i, q = fz - j, k = j * N + i; return lerp(lerp(d[k], d[k + 1], p), lerp(d[k + N], d[k + N + 1], p), q); });
  }
  // The cheapest smooth way from u0 to u1 that stays `room` metres off every shore; `side` 0 coast .. 1 rim.
  lane(u0, u1, side, room, avoid = [], sep = 60) {
    const clear = this.clearance(), st = 13, rs = []; for (let r = 1300; r <= 2050; r += 9) rs.push(r); const steps = Math.max(8, Math.round((thetaAt(u1) - thetaAt(u0)) * 1800 / st)), M = rs.length; let cost = new Float64Array(M), back = []; const band = [];
    const at = (i, m) => { const t = thetaAt(lerp(u0, u1, i / steps)); return [Math.cos(t) * rs[m], Math.sin(t) * rs[m]]; };
    for (let i = 0; i <= steps; i++) { const c = new Float64Array(M), b = new Int16Array(M); const cl = rs.map((_, m) => clear(...at(i, m))); let lo = rs.findIndex((r, m) => cl[m] > room * 0.5), hi = M - 1; while (hi > 0 && cl[hi] <= room * 0.5) hi--; const want = lo < 0 ? 0 : lerp(rs[lo], rs[Math.max(hi, lo)], side);
      for (let m = 0; m < M; m++) { let v = cl[m] < room ? 60 + 260 * (1 - cl[m] / room) : 0; v += Math.pow((rs[m] - want) / 110, 2) * 1.2; for (const a of avoid) { const p = a[Math.min(i, a.length - 1)], q = at(i, m), dd = Math.hypot(p[0] - q[0], p[1] - q[1]); if (dd < sep) v += 90 * (1 - dd / sep); } let best = 1e18, bi = m; for (let k = -2; k <= 2; k++) { const q = m + k; if (q < 0 || q >= M) continue; const w = (i ? cost[q] : 0) + k * k * 1.6; if (w < best) { best = w; bi = q; } } c[m] = best + v; b[m] = bi; } cost = c; back.push(b); }
    let m = cost.indexOf(Math.min(...cost)); const out = []; for (let i = steps; i >= 0; i--) { out.push(at(i, m)); m = back[i][m]; } return out.reverse();
  }
  // Ease a lane into long curves while pushing it back into open water and away from the other lanes.
  ease(lane, room, others = [], apart = 70, back = false) {
    const clear = this.clearance(), st = 12; let P = back ? lane.slice().reverse() : lane.slice(); const resample = (A) => { const R = [A[0]]; let carry = st; for (let i = 0; i + 1 < A.length; i++) { const a = A[i], b = A[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let s = carry; while (s <= l) { R.push([lerp(a[0], b[0], s / l), lerp(a[1], b[1], s / l)]); s += st; } carry = s - l; } return R; };
    const push = ([x, z], f) => { const c = clear(x, z); if (c >= room) return [x, z]; const e = 9, gx = clear(x + e, z) - clear(x - e, z), gz = clear(x, z + e) - clear(x, z - e), l = Math.hypot(gx, gz); if (l < 1e-3) return [x, z]; const m = Math.min(room - c, 14) * f; return [x + (gx / l) * m, z + (gz / l) * m]; };
    const keep = (p) => { for (const o of others) { let bd = 1e9, bq = null; for (const q of o) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; bq = q; } } if (bd < apart && bd > 0.1) p = [p[0] + ((p[0] - bq[0]) / bd) * (apart - bd) * 0.35, p[1] + ((p[1] - bq[1]) / bd) * (apart - bd) * 0.35]; } return p; };
    P = resample(P); for (let k = 0; k < 260; k++) { const Q = P; P = P.map((p, i) => { const n = P.length - 1, a = Q[Math.max(i - 1, 0)], b = Q[Math.min(i + 1, n)], a2 = Q[Math.max(i - 3, 0)], b2 = Q[Math.min(i + 3, n)]; if (i === 0 || i === n) return push(keep(p), 0.3); return push(keep([p[0] * 0.3 + (a[0] + b[0]) * 0.2 + (a2[0] + b2[0]) * 0.15, p[1] * 0.3 + (a[1] + b[1]) * 0.2 + (a2[1] + b2[1]) * 0.15]), 0.35); }); if (k % 20 === 19) P = resample(P); }
    for (let k = 0; k < 12; k++) P = P.map((p, i) => { const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, P.length - 1)]; return i && i < P.length - 1 ? [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25] : p; }); const path = this.path(P.map(([x, z]) => [x, 0, z, 0, 1])); path.line = P; return path;
  }
  // One-way lanes, each with the ships of its age; a ship comes out of the haze where its age begins and goes back into it where the age ends.
  sea(add) {
    const r = rng('sea'); this.loops = []; const fleet = (path, speed, ships, fade = 90, loose = 0.08) => { const n = ships.length, per = path.len + 40, o = [0, 0, 0, 0]; const sAt = (u) => { let best = 0, bd = 1e9; for (let s = 0; s <= path.len; s += 6) { path.at(s, o); const d = Math.abs(mod(Math.atan2(o[2], o[0]) - thetaAt(u) + Math.PI, TAU) - Math.PI); if (d < bd) { bd = d; best = s; } } return best; };
      ships.forEach((kind, i) => { const [u0, u1] = ageOf(kind), a = sAt(u0), b = sAt(u1); if (b - a < fade * 1.5) return; add(kind, { path, s0: ((i + r.range(-loose, loose)) / n) * per, speed, a, b, fade, period: per, birth: Math.max(u0, path.u0), seed: r(), tint: [1, 1, 1] }); }); this.loops.push(path); };
    const lane = (u0, u1, side, room) => { const p = this.ease(this.lane(u0, u1, side, room), room); p.u0 = u0; return p; };
    fleet(lane(0.578, 0.608, 0.5, 40), 3.6, ['trireme', 'merchantman', 'trireme', 'merchantman']);
    fleet(lane(0.616, 0.668, 0.4, 36), 4.0, ['longship', 'longship', 'dhow', 'longship', 'longship']);
    fleet(lane(0.680, 0.726, 0.5, 36), 3.6, ['cog', 'junk', 'dhow', 'cog', 'junk']);
    fleet(lane(0.732, 0.8045, 0.5, 44), 4.0, ['caravel', 'dhow', 'galleon', 'junk', 'caravel', 'dhow', 'junk', 'galleon', 'caravel', 'dhow', 'galleon']);   // stops short of Goree
    fleet(lane(0.832, 0.890, 0.5, 42), 5.0, ['liner', 'steamer', 'steamer', 'liner', 'steamer', 'steamer'], 110);
    fleet(lane(0.901, 0.9300, 0.5, 44), 3.6, ['containership', 'sloop', 'containership'], 70, 0.02);   // beyond this the sea is too narrow for 190 m of ship
  }

  // ---------- the railways. The line keeps its distance from the river but goes round every real place.
  // A line for rails at about d0 from the river: the cheapest way through the back gardens, clear of houses and great sites, then eased into long curves.
  line(u0, u1, d0, margin, half) {
    const n = Math.round((arcAt(u1) - arcAt(u0)) * (1 + d0 / 1550) / 4), U = []; for (let i = 0; i <= n; i++) U.push(lerp(u0, u1, i / n)); const R = U.map((u) => radiusAt(u) + d0), X = U.map((u, i) => (thetaAt(u) - thetaAt(u0)) * R[i]), xAt = (u) => (thetaAt(u) - thetaAt(u0)) * (radiusAt(u) + d0);
    const discs = PADS.filter((p) => SITE[p.id].d > 0 && p.r > 0 && p.id !== 'harbour').map((p) => { const s = SITE[p.id]; return { x: xAt(s.u), d: s.d, r: s.r + margin, w: 900 }; });
    for (const l of this.towns?.houses || []) { if (l.u < u0 - 0.004 || l.u > u1 + 0.004) continue; const d = Math.hypot(l.x, l.z) - radiusAt(l.u); if (Math.abs(d - d0) < 90) discs.push({ x: xAt(l.u), d, r: (l.h.w / 2) * l.scale + 4, rd: (l.h.d / 2) * l.scale + half, w: 160 }); }
    const reach = (q, dx) => { const t = Math.abs(dx) / q.r; return t >= 1 ? -1 : q.rd ? q.rd * Math.pow(1 - Math.pow(t, 6), 1 / 6) : Math.sqrt(q.r * q.r - dx * dx); };   // how far it stands out from its own middle, dx along the line
    const st = 1.5, lo = d0 - 46, M = Math.round(92 / st), col = U.map((u, i) => { const c = new Float64Array(M + 1); for (let m = 0; m <= M; m++) { const d = lo + m * st, [x, z] = place(u, d); c[m] = Math.pow((d - d0) / 40, 2) * 0.35 + (this.field.height(x, z) < 0.4 ? 5 : 0); } for (const q of discs) { const h = reach(q, X[i] - q.x); if (h < 0) continue; for (let m = 0; m <= M; m++) { const e = h - Math.abs(lo + m * st - q.d); if (e > -1) c[m] += q.w * (0.15 + Math.max(0, e) / h); } } return c; });
    // state = (offset, lean): a change of lean costs far more than leaning, so the way comes out as long curves
    const L = 5, S = 2 * L + 1; let cost = new Float64Array((M + 1) * S); const back = []; for (let i = 0; i <= n; i++) { const c = new Float64Array((M + 1) * S).fill(1e15), b = new Int32Array((M + 1) * S); for (let m = 0; m <= M; m++) for (let v = 0; v < S; v++) { const dv = v - L, q = m - dv * 0.2; let best = 1e15, bi = 0; for (let w = Math.max(0, v - 1); w <= Math.min(S - 1, v + 1); w++) { const j = clamp(Math.round(q + ((i * 7 + m * 3) % 5 - 2) * 0.12), 0, M), k = j * S + w, z = (i ? cost[k] : 0) + (w === v ? 0 : 1.6) + dv * dv * 0.05; if (z < best) { best = z; bi = k; } } c[m * S + v] = best + col[i][m]; b[m * S + v] = bi; } cost = c; back.push(b); }
    let k = cost.indexOf(Math.min(...cost)); const D = new Array(n + 1); for (let i = n; i >= 0; i--) { D[i] = lo + ((k / S) | 0) * st; k = back[i][k]; } const want = D.slice();
    for (const q of discs) { const i = clamp(Math.round((q.x / X[n]) * n), 0, n); q.out = want[i] >= q.d; q.free = q.w < 500 && Math.abs(want[i] - q.d) < q.rd * 0.5; }
    for (let t = 0; t < 700; t++) { const E = D.slice(); for (let i = 0; i <= n; i++) { const a = D[Math.max(i - 1, 0)], b = D[Math.min(i + 1, n)], a2 = D[Math.max(i - 2, 0)], b2 = D[Math.min(i + 2, n)]; E[i] = D[i] + (-(a2 - 4 * a + 6 * D[i] - 4 * b + b2)) * 0.055 + (a + b - 2 * D[i]) * 0.12 + (want[i] - D[i]) * 0.003; } for (const q of discs) { if (q.free) continue; const i0 = Math.max(0, Math.floor(((q.x - q.r) / X[n]) * n)), i1 = Math.min(n, Math.ceil(((q.x + q.r) / X[n]) * n)); for (let i = i0; i <= i1; i++) { const h = reach(q, X[i] - q.x); if (h < 0) continue; const e = q.out ? q.d + h - E[i] : E[i] - (q.d - h); if (e > 0) E[i] += (q.out ? e : -e) * 0.35; } } for (let i = 0; i <= n; i++) D[i] = E[i]; }
    for (let t = 0; t < 22; t++) for (let i = 1; i < n; i++) D[i] = D[i] * 0.5 + (D[i - 1] + D[i + 1]) * 0.25; return U.map((u, i) => [...place(u, D[i]), u, D[i]]);
  }
  profile(pts, low, grade, smoothN) {
    const F = this.field, n = pts.length, g = pts.map(([x, z], i) => { const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let m = -9; for (const k of [-3.4, 0, 3.4]) m = Math.max(m, F.height(x - dz / l * k, z + dx / l * k)); return m; }); const st = g.map((_, i) => (i ? Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) : 0)); const run = [0]; for (let i = 1; i < n; i++) run[i] = run[i - 1] + st[i]; const lows = run.map((q) => lerp(Math.min(low, 1.5), low, smooth(25, 260, Math.min(q, run[n - 1] - q)))); let y = g.map((h, i) => Math.max(h, 0) + lows[i]); for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] - grade * st[i]); for (let i = n - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - grade * st[i + 1]); for (let k = 0; k < smoothN; k++) y = y.map((v, i) => (y[Math.max(i - 1, 0)] + 2 * v + y[Math.min(i + 1, n - 1)]) / 4); y = y.map((v, i) => Math.max(v, g[i] + lows[i] * 0.8)); for (let k = 0; k < 8; k++) y = y.map((v, i) => (y[Math.max(i - 1, 0)] + 2 * v + y[Math.min(i + 1, n - 1)]) / 4); return { y, g };
  }
  railways(add) {
    const mk = (id, u0, u1, d0, margin, low, grade, sm, half) => { const p = this.line(u0, u1, d0, margin, half), { y, g } = this.profile(p, low, grade, sm); const path = this.path(p.map(([x, z, u], i) => [x, y[i], z, u, 1])); const rail = { id, path, pts: p, y, g }; this.rails.push(rail); return rail; };
    const TUN = 15; const train = (rail, cars, speed, gap, lead, seed, lit = 1) => { const P = rail.path, per = P.len + gap; let s = lead * per; cars.forEach(([kind, half, o], i) => { s -= half; add(kind, { path: P, s0: s, speed, a: TUN, b: P.len - TUN, fade: 0.02, period: per, birth: 0, seed: seed + i * 0.003, base: half * 0.66, lit, bank: 0, ...o }); s -= half; }); };
    const steam = mk('steam', 0.838, 0.884, 178, 9, 1.5, 0.012, 46, 3.4); for (const q of [0, 0.5]) train(steam, [['steamtrain', 6.1, { head: 1 }], ['tender', 3.9], ...Array.from({ length: 6 }, () => ['coachcar', 9.3])], 13.5, 150, q, 0.21 + q * 0.4);
    const fast = mk('bullet', 0.930, 0.968, 190, 12, 8.5, 0.016, 90, 5.6); train(fast, [['bullettrain', 13.1], ...Array.from({ length: 6 }, () => ['bulletcar', 12.6]), ['bullettail', 13.1]], 46, 620, 0, 0.6);
    this.clearPlots();
  }
  // The plots the railway needed: those houses are given a birth after the end of time, so they are never built.
  clearPlots() {
    const T = this.towns, gone = new Set(), o = [0, 0, 0, 0]; if (!T?.cells) return; const key = (x, z) => Math.round(x * 20) + ',' + Math.round(z * 20);
    for (const r of this.rails) { const need = r.id === 'steam' ? 2.9 : 4.9, P = r.path, u0 = r.pts[0][2] - 0.004, u1 = r.pts[r.pts.length - 1][2] + 0.004, pts = []; for (let s = 0; s <= P.len; s += 1.5) { P.at(s, o); pts.push([o[0], o[2]]); } for (const l of T.houses) { if (l.u < u0 || l.u > u1) continue; const c = Math.cos(l.yaw), n = Math.sin(l.yaw), w = (l.h.w / 2) * l.scale + need, d = (l.h.d / 2) * l.scale + need; if (pts.some(([x, z]) => { const a = x - l.x, b = z - l.z; return Math.abs(c * a - n * b) < w && Math.abs(n * a + c * b) < d; })) gone.add(key(l.x, l.z)); } }
    for (const { g } of T.cells) { const A = g.attributes.iA, B = g.attributes.iB; for (let i = 0; i < A.count; i++) if (gone.has(key(A.array[i * 4], A.array[i * 4 + 2]))) { B.array[i * 4 + 1] = 9; B.needsUpdate = true; } } this.cleared = gone.size;
  }
  // Lay the track: ballast, sleepers and rails, stone arches or concrete piers wherever the ground falls away.
  buildTrack(group) {
    const items = [], mat = archMaterial();
    for (const rail of this.rails) {
      const stone = rail.id === 'steam', P = rail.path, n = P.len, A = [0, 0, 0, 0], B = [0, 0, 0, 0], F = this.field, at = (s) => { P.at(s, A); P.at(Math.min(s + 1, n), B); if (s > n - 1) { P.at(n - 1, B); const dx = A[0] - B[0], dz = A[2] - B[2], l = Math.hypot(dx, dz); return { x: A[0], y: A[1], z: A[2], u: A[3], fx: dx / l, fz: dz / l }; } const dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1; return { x: A[0], y: A[1], z: A[2], u: A[3], fx: dx / l, fz: dz / l }; };
      const gy = (p) => F.height(p.x, p.z), span = stone ? 11.5 : 32, piers = Math.round(n / span), sp = n / piers; const high = []; for (let i = 0; i < piers; i++) { let h = 0; for (let q = 0; q <= 4; q++) { const p = at((i + q / 4) * sp); h = Math.max(h, p.y - gy(p)); } high.push(stone ? h > 3.3 : true); } for (let i = 1; i < piers - 1; i++) if (!high[i] && high[i - 1] && high[i + 1]) high[i] = true;
      const per = stone ? 7 : 3, chunks = Math.ceil(piers / per);
      for (let c = 0; c < chunks; c++) {
        const s0 = c * per * sp, s1 = Math.min(n, (c + 1) * per * sp), O = at((s0 + s1) / 2), k = new Kit(900 + c + (stone ? 0 : 400)); const L = (p, side, y) => [p.x - O.x + p.fz * side, y - O.y, p.z - O.z - p.fx * side]; const strip = (st, f, ord) => { const m = Math.max(1, Math.round((s1 - s0) / st)); for (let i = 0; i < m; i++) { const a = at(lerp(s0, s1, i / m)), b = at(lerp(s0, s1, (i + 1) / m)); k.order(ord + 0.45 * (i / m)); k.piece(() => f(a, b)); } k.order(null); };
        const Q = (a, b, l0, y0, l1, y1) => k.quad(L(a, l0, a.y + y0), L(b, l0, b.y + y0), L(b, l1, b.y + y1), L(a, l1, a.y + y1));
        const hi = (s) => high[clamp(Math.floor(s / sp), 0, piers - 1)];
        if (stone) {
          k.mat('rubble', 0x7d7468, { age: 0.6 }); strip(5.6, (a, b) => { Q(a, b, 1.85, -0.24, -1.85, -0.24); for (const e of [1, -1]) { e > 0 ? Q(a, b, 2.5, -0.7, 1.85, -0.24) : Q(a, b, -1.85, -0.24, -2.5, -0.7); } }, 0.45);
          for (let i = c * per; i < Math.min(piers, (c + 1) * per); i++) {
            const a = at(i * sp), b = at((i + 1) * sp), ord = 0.06 + 0.4 * ((i - c * per) / per);
            if (high[i]) { k.order(ord); const W = 5.4, yaw = Math.atan2(-(b.z - a.z), b.x - a.x), len = Math.hypot(b.x - a.x, b.z - a.z) + 0.06, top = Math.min(a.y, b.y) - 0.62 - O.y, mx = (a.x + b.x) / 2 - O.x, mz = (a.z + b.z) / 2 - O.z, ga = Math.min(gy(a), gy({ x: a.x + a.fz * 2.7, z: a.z - a.fx * 2.7 }), gy({ x: a.x - a.fz * 2.7, z: a.z + a.fx * 2.7 })) - 1.2 - O.y, gb = Math.min(gy(b), ga + O.y + 30) - 1.2 - O.y, lo = Math.min(ga, gb), H = top - lo;
              k.mat('ashlar', 0xa8987e, { age: 0.55 }); k.at(mx, lo, mz, yaw, () => { const op = len - 2.3, rise = Math.min(op / 2, H - 0.9), pts = []; for (let q = 0; q <= 10; q++) { const t = Math.PI * (q / 10); pts.push([-Math.cos(t) * op / 2, H - 0.75 - rise + Math.sin(t) * rise]); } k.slab([[-len / 2, 0], [-op / 2, 0], ...pts, [op / 2, 0], [len / 2, 0], [len / 2, H], [-len / 2, H]], W); for (const e of [1, -1]) { k.box(2.7, 0.5, W + 0.5, { x: e * len / 2, y: H - 0.75 - rise - 0.4 }); } });
              k.mat('ashlar', 0xb8a98e, { age: 0.4 }); k.piece(() => { for (const e of [1, -1]) { Q(a, b, e > 0 ? 2.95 : -2.45, -0.10 + 0.62, e > 0 ? 2.45 : -2.95, -0.10 + 0.62); e > 0 ? Q(b, a, 2.95, -0.66, 2.95, 0.52) : Q(a, b, -2.95, -0.66, -2.95, 0.52); e > 0 ? Q(a, b, 2.45, -0.66, 2.45, 0.52) : Q(b, a, -2.45, -0.66, -2.45, 0.52); } }); k.order(null); }
            else { k.order(ord); k.mat('turf', 0x5d6e38, {}); const m = 2; for (let q = 0; q < m; q++) { const p = at((i + q / m) * sp), r = at((i + (q + 1) / m) * sp); k.piece(() => { for (const e of [1, -1]) { const foot = (w) => { const d = Math.max(0.4, w.y - 0.7 - F.height(w.x + w.fz * e * 4, w.z - w.fx * e * 4)); const s = e * (2.5 + d * 1.5 + 0.8); return L(w, s, F.height(w.x + w.fz * s, w.z - w.fx * s) - 0.35); }; e > 0 ? k.quad(foot(p), foot(r), L(r, 2.5, r.y - 0.68), L(p, 2.5, p.y - 0.68)) : k.quad(foot(r), foot(p), L(p, -2.5, p.y - 0.68), L(r, -2.5, r.y - 0.68)); } }); } k.order(null); }
          }
          k.mat('steel', 0x8a8078, { age: 0.25 }); strip(7, (a, b) => { for (const e of [-0.75, 0.75]) { Q(a, b, e + 0.04, 0, e - 0.04, 0); Q(a, b, e + 0.04, -0.16, e + 0.04, 0); Q(b, a, e - 0.04, -0.16, e - 0.04, 0); } }, 0.5);
          k.fine(() => { k.mat('timber', 0x4a3626, { age: 0.5 }); const m = Math.round((s1 - s0) / 0.72); for (let i = 0; i < m; i++) { const p = at(lerp(s0, s1, (i + 0.5) / m)); k.box(2.5, 0.14, 0.25, { x: p.x - O.x, y: p.y - O.y - 0.28, z: p.z - O.z, ry: Math.atan2(p.fx, p.fz), order: 0.42 + 0.45 * (i / m) }); } });
          { const p = at((s0 + s1) / 2), e = 4.1, g = F.height(p.x + p.fz * e, p.z - p.fx * e); k.mat('timber', 0x5a4634, { age: 0.6 }); const b = L(p, hi((s0 + s1) / 2) ? 3.2 : e, 0), y = hi((s0 + s1) / 2) ? p.y - O.y - 0.6 : g - O.y; k.cyl(0.13, 0.09, 7.4, { x: b[0], y, z: b[2], seg: 5 }); for (const q of [6.3, 6.9]) k.box(1.9, 0.1, 0.1, { x: b[0], y: y + q, z: b[2], ry: Math.atan2(p.fx, p.fz) }); }
        } else {
          k.mat('concrete', 0xc4c1ba, { age: 0.25 }); strip(8, (a, b) => { Q(a, b, 3.3, 0.55, 3.05, 0.55); Q(a, b, -3.05, 0.55, -3.3, 0.55); Q(a, b, 3.05, -0.3, -3.05, -0.3); Q(b, a, 3.3, -0.65, 3.3, 0.55); Q(a, b, -3.3, -0.65, -3.3, 0.55); Q(a, b, 3.05, -0.3, 3.05, 0.55); Q(b, a, -3.05, -0.3, -3.05, 0.55); Q(b, a, 1.5, -2.5, 3.3, -0.65); Q(a, b, -1.5, -2.5, -3.3, -0.65); Q(b, a, -1.5, -2.5, 1.5, -2.5); }, 0.42);
          for (let i = c * per; i < Math.min(piers, (c + 1) * per); i++) { const p = at((i + 0.5) * sp), g = Math.min(gy(p), gy({ x: p.x + 3, z: p.z }), gy({ x: p.x, z: p.z + 3 })) - 1.5; k.order(0.05 + 0.3 * ((i - c * per) / per)); const H = p.y - 2.5 - g; k.at(p.x - O.x, g - O.y, p.z - O.z, Math.atan2(p.fx, p.fz), () => k.piece(() => { k.cyl(1.25, 1.15, H - 1.6, { seg: 14 }); k.box(2.3, 1.7, 2.2, { y: H - 1.7, tx: 1.5 }); if (gy(p) < -1) k.cyl(3.4, 3.2, 1.9, { y: 0 - g - 1.0, seg: 16 }); })); k.order(null); }
          k.mat('steel', 0x9a968e, { age: 0.1 }); strip(9, (a, b) => { for (const e of [-0.72, 0.72]) { Q(a, b, e + 0.04, 0, e - 0.04, 0); Q(a, b, e + 0.04, -0.2, e + 0.04, 0); Q(b, a, e - 0.04, -0.2, e - 0.04, 0); } }, 0.5);
          const m = Math.max(1, Math.round((s1 - s0) / 46)); for (let i = 0; i < m; i++) { const p = at(lerp(s0, s1, (i + 0.5) / m)), yaw = Math.atan2(p.fx, p.fz); k.mat('steel', 0x8d949a, { age: 0.05 }); k.at(p.x - O.x, p.y - O.y, p.z - O.z, yaw, () => k.piece(() => { k.cyl(0.14, 0.11, 7.0, { x: 3.18, y: 0.3, seg: 6 }); k.beam([3.18, 6.3, 0], [0.2, 5.5, 0], 0.07); k.beam([3.18, 7.1, 0], [0.2, 6.4, 0], 0.05); }, 0.8)); } k.fine(() => strip(12, (a, b) => { const w = (y) => k.quad(L(a, 0.02, a.y + y), L(b, 0.02, b.y + y), L(b, 0.02, b.y + y + 0.03), L(a, 0.02, a.y + y + 0.03)); k.mat('steel', 0x4a4038); w(5.4); w(6.5); }, 0.5));
        }
        // a mouth in a green hill at each end, so trains arrive from somewhere and go somewhere
        for (const [end, s, dir] of [[0, 30, 1], [1, n - 30, -1]]) if ((end ? chunks - 1 : 0) === c) this.tunnel(k, at(s), at(end ? n : 0), O, dir, stone, gy);
        const out = k.finish(), birth = at(s0).u, du = Math.max(0.0015, (at(s1).u - birth) * 1.2);
        for (const part of ['solid', 'detail']) { const g = out[part]; if (!g) continue; instance(g, [{ x: O.x, y: O.y, z: O.z, yaw: 0, birth, span: du * 2.5, seed: c * 0.07 % 1, lit: 0.5 }]); const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.name = `rail.${rail.id}`; group.add(me); const b = g.boundingSphere; items.push({ me, c: new THREE.Vector3(O.x + b.center.x, O.y + b.center.y, O.z + b.center.z), r: b.radius + 6, fine: part === 'detail', birth, tris: g.index.count / 3 }); }
      }
    }
    const sp = new THREE.Sphere(); return { items, select(fr, eye, shadow, now, rad) { for (const i of items) { sp.center.copy(i.c); sp.radius = i.r; i.me.visible = now > i.birth && fr.intersectsSphere(sp) && (!i.fine || (eye.distanceTo(i.c) - i.r < 240 && !(shadow && rad > 160))); } } };
  }
  tunnel(k, p, q, O, dir, stone, gy) {
    const F = this.field, yaw = Math.atan2(p.fx * dir, p.fz * dir); k.at(p.x - O.x, 0, p.z - O.z, yaw, () => { const base = Math.min(gy(p), gy(q)) - 3 - O.y, rail = p.y - O.y, H = rail + (stone ? 8.6 : 10) - base, W = stone ? 17 : 19, D = 34;   // local +z looks out of the mouth
      // the hill it goes into: laid over the real ground and eased out to nothing on every side but the mouth
      const cs = Math.cos(yaw), sn = Math.sin(yaw), G = (x, z) => F.height(p.x + x * cs + z * sn, p.z - x * sn + z * cs) - O.y, E = (t) => { t = clamp(t); return 1 - t * t * (3 - 2 * t); }, HW = W * 1.5, HD = D * 1.7, HF = W * 0.8, wing = W * 0.78, zs = [HF, HF * 0.7, HF * 0.45, HF * 0.2, 0.45, -0.35, -4, -9, -15, -22, -30, -38, -46, -52, -HD], xs = [-HW, -HW * 0.86, -HW * 0.72, -wing - 1.4, -wing, -wing + 0.5, -W * 0.5, -W * 0.28, 0]; for (let i = 7; i >= 0; i--) xs.push(-xs[i]);
      k.mat('turf', stone ? 0x7c8650 : 0x828c58, { age: 0.2 }); k.order(0.02).rise(true); k.piece(() => CraftKit.prototype.grid.call(k, xs.length - 1, zs.length - 1, (a, b) => { const x = xs[Math.round(a * (xs.length - 1))], z = zs[Math.round(b * (zs.length - 1))], g = G(x, z); if (z > 0 && Math.abs(x) < wing - 0.1) return [x, g - 1.5, z]; const lift = Math.max(0, rail + (stone ? 7.2 : 8.4) - g), f = E((Math.abs(x) - W * 0.3) / (HW - W * 0.3)) * (z > 0 ? E(z / HF) : E((-z / HD - 0.25) / 0.75)); return [x, g - 0.4 + lift * f, z]; }, { uv: (a, b, q) => [q[0], q[2]], skip: (i, j) => j === 4 && i >= 6 && i < xs.length - 7 })); k.rise(false);
      const op = stone ? 5.2 : 8.0, oh = stone ? 6.2 : 7.6, y0 = rail - 0.5; k.order(0.3); k.mat(stone ? 'ashlar' : 'concrete', stone ? 0xa08e74 : 0xbcb9b2, { age: 0.5 }); const X = W * 0.80, pts = Kit.archPath(op, oh, { y: 0, kind: 'round', n: 12 }), top = pts.slice(2).reverse(); k.slab([[-X, base - y0], [-op / 2, base - y0], [-op / 2, 0], ...top, [op / 2, 0], [op / 2, base - y0], [X, base - y0], [X * 0.92, 2.5], [X * 0.5, H - (y0 - base) - 1.6], [-X * 0.5, H - (y0 - base) - 1.6], [-X * 0.92, 2.5]], 1.2, { y: y0, z: 0.1 });
      k.mat(stone ? 'ashlar' : 'concrete', stone ? 0xbba98a : 0xd0cdc6, { age: 0.3 }); k.box(X * 1.04, 0.7, 1.9, { y: base + H - 1.6, z: 0.1 }); if (stone) for (const e of [1, -1]) { k.box(1.6, H - (y0 - base) - 0.2, 1.9, { x: e * (op / 2 + 1.5), y: y0, z: 0.25 }); } for (let i = 0; i < 13 && stone; i++) { const a = Math.PI * (i / 12), R = op / 2 + 0.35; k.at(-Math.cos(a) * R, y0 + oh - op / 2 + Math.sin(a) * R, 0.75, 0, () => { k.m.multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2 - a)); k.box(0.62, 0.75, 0.3, { y: -0.3 }); }); }
      k.mat('plain', 0x060606); k.box(op + 1, oh + 1, 0.3, { y: y0, z: -11 }); for (const e of [1, -1]) k.box(0.2, oh, 11, { x: e * (op / 2 + 0.3), y: y0, z: -5.6 }); k.box(op + 1, 0.2, 11, { y: y0 + oh + 0.1, z: -5.6 }); k.order(null); });
  }

  // ---------- the air
  sky(add) {
    const r = rng('sky'), F = this.field; const loop = (P, u = 0) => { const c = new THREE.CatmullRomCurve3(P.map((p) => new THREE.Vector3(...p)), true, 'centripetal'); return this.path(c.getSpacedPoints(400).slice(0, 400).map((p) => [p.x, p.y, p.z, u, 1]), true); };
    const over = (u, d, h) => { const [x, z] = place(u, d); return [x, h, z]; };
    // balloons over the Engine
    for (let i = 0; i < 11; i++) { const u = 0.826 + i * 0.0054 + r.range(-0.002, 0.002), d = r.range(-150, 190), [x, z] = place(u, d); let top = 0; for (let a = 0; a < 12; a++) for (const q of [60, 130]) top = Math.max(top, F.height(x + Math.cos(a * 0.524) * q, z + Math.sin(a * 0.524) * q)); add('balloon', { x, y: Math.max(top + 45, 70) + r.range(10, 150), z, yaw: r.range(0, 6.28), seed: r(), birth: 0.828 + i * 0.0045, drift: [r.range(40, 90), r.range(40, 90), r.range(6, 16), r.range(0.011, 0.019)] }); }
    this.zep = loop([over(0.862, 30, 205), over(0.872, 150, 215), over(0.884, 210, 230), over(0.896, 120, 225), over(0.898, -60, 235), over(0.886, -190, 262), over(0.872, -180, 260), over(0.861, -90, 228)], 0); add('zeppelin', { path: this.zep, s0: 160, speed: 9, birth: 0.880, seed: 0.37, period: this.zep.len });
    this.bi = loop([over(0.872, 170, 95), over(0.884, 250, 88), over(0.898, 210, 120), over(0.908, 60, 150), over(0.905, -90, 170), over(0.893, -150, 190), over(0.880, -60, 150), over(0.870, 60, 118)], 0); [[0, 0], [26, 11], [26, -11], [this.bi.len * 0.5, 4]].forEach(([b, l], i) => add('biplane', { path: this.bi, s0: 300 - b, lane: l, speed: 34, birth: 0.884, seed: r(), period: this.bi.len, bank: i < 3 ? 7 : 7 }));
    const city = SITE.downtown, fav = SITE.favela; this.heli = loop([0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * TAU; return [city.x + Math.cos(a) * 190, 260 + 24 * Math.sin(a * 2), city.z + Math.sin(a) * 170]; }), 0); add('helicopter', { path: this.heli, s0: 0, speed: 27, birth: 0.946, seed: 0.3, period: this.heli.len }); this.heli2 = loop([0, 1, 2, 3, 4].map((i) => { const a = -(i / 5) * TAU; return [fav.x + Math.cos(a) * 130, 235 + 14 * Math.cos(a), fav.z + Math.sin(a) * 130]; }), 0); add('helicopter', { path: this.heli2, s0: 120, speed: 21, birth: 0.941, seed: 0.8, period: this.heli2.len });
    // airliners, high up, from one horizon to the other
    this.high = [[0.35, -700, 1320], [1.9, 900, 1480], [2.9, 300, 1660], [5.0, -1500, 1400]].map(([a, off, h]) => { const c = Math.cos(a), s = Math.sin(a), P = []; for (let i = 0; i <= 80; i++) { const t = (i / 80 - 0.5) * 26000; const b = 700 * Math.pow(t / 13000, 2); P.push([c * t - s * (off + b), h, s * t + c * (off + b), 0, 1]); } return this.path(P); }); const gap = 5200; this.high.forEach((p, i) => [0, 0.5].forEach((q) => add('airliner', { path: p, s0: (0.36 + i * 0.21 + q) * (p.len + gap), speed: 120, a: 10, b: p.len - 10, fade: 5, period: p.len + gap, birth: 0.934, seed: r(), tint: toLinear(hex([0x1c3f7a, 0xa8242a, 0x1f6a50, 0xd07a1c][i])), contrail: 1 })));
  }
}
