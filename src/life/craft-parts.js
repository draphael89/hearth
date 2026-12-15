// What every boat, cart, engine and aircraft is put together from: a kit that remembers which pieces move,
// hulls, sails, wheels, crews and draught animals. +z is forward, y = 0 is the water or the ground.
import * as THREE from 'three';
import { Kit } from '../arch/kit.js';
import { hex, toLinear, lerp, clamp, TAU } from '../core/math.js';

// Surfaces only craft need (ids above the ones in arch/materials.js; drawn by craft.js).
export const EXT = { pane: 40, blink: 41, ports: 42, boxes: 43, sail: 45, envelope: 46, paint: 48, fuselage: 51, net: 53, glow: 54, skin: 55 };
// How a piece can move. Its pivot travels with the piece, so one motion serves a whole bank of oars.
export const MOVE = { still: 0, wheel: 1, spin: 2, swing: 3, oar: 4, crank: 5, piston: 6, conrod: 7, sail: 8, flicker: 9, flag: 10, parked: 11 };
export const BONES = [{ type: 0, rate: 0, amp: 0, phase: 0, axis: [0, 1, 0], q: 0 }];
const boneKey = new Map();
function boneId(b) { const k = JSON.stringify(b); if (!boneKey.has(k)) { boneKey.set(k, BONES.length); BONES.push(b); } return boneKey.get(k); }

export class CraftKit extends Kit {
  constructor(seed, near) { super(seed); this.near = near; this.boneNow = 0; this.solid.bone = []; }
  fine(fn) { if (this.near) fn(this); return this; }
  _newPart(order) { const p = super._newPart(order); if (this.cur?.pivot) p.pivot = this.cur.pivot; return p; }   // a piece inside a moving piece turns with it
  // detail level: n(near value, far value)
  n(a, b) { return this.near ? a : b; }
  ext(name, color = 0xffffff, o = {}) { this.style = { id: EXT[name], c: typeof color === 'number' ? toLinear(hex(color)) : color, age: o.age ?? 0.2, v: o.v ?? 0, z: o.z ?? 0, w: 0 }; return this; }
  mesh(P, I, U, N) { const b = this.buf, n0 = b.n; super.mesh(P, I, U, N); for (let i = n0; i < b.n; i++) b.bone.push(this.boneNow); return this; }
  // Everything drawn inside fn is one piece that moves about the pivot (x, y, z).
  // o: { rate, amp, phase, axis:[x,y,z], q }
  moving(kind, x, y, z, o, fn) {
    const ax = new THREE.Vector3(...(o.axis || [1, 0, 0])).transformDirection(this.m), pv = new THREE.Vector3(x, y, z).applyMatrix4(this.m);
    const r3 = (v) => Math.round(v * 1e4) / 1e4, keepB = this.boneNow, keepP = this.cur; this.boneNow = boneId({ type: MOVE[kind], rate: r3(o.rate ?? 1), amp: r3(o.amp ?? 0), phase: r3(o.phase ?? 0), axis: [r3(ax.x), r3(ax.y), r3(ax.z)], q: r3(o.q ?? 0) });
    this.cur = this._newPart(o.order); this.cur.pivot = pv; fn(this); this.cur = keepP; this.boneNow = keepB; return this;
  }
  finish() {
    const out = super.finish(), g = out.solid; if (!g) return out; const a = g.attributes.part.array;
    for (const p of this.parts) if (p.pivot) for (const [, i0, i1] of p.spans) for (let i = i0; i < i1; i++) { a[i * 4] = p.pivot.x; a[i * 4 + 1] = p.pivot.y; a[i * 4 + 2] = p.pivot.z; }
    g.setAttribute('bone', new THREE.BufferAttribute(new Uint16Array(this.solid.bone), 1)); return out;
  }
  // ---------- smooth surfaces. f(s, t) -> [x, y, z]; s to the right and t up, seen from outside. o: { flip, uv(s,t,p), closed }
  grid(n, m, f, o = {}) {
    const P = [], U = [], I = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const s = i / n, t = j / m, p = f(s, t); P.push(p); U.push(o.uv ? o.uv(s, t, p) : [s, t]); if (i < n && j < m && !o.skip?.(i, j)) { const k = j * (n + 1) + i; o.flip ? I.push(k, k + n + 2, k + 1, k, k + n + 1, k + n + 2) : I.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); } }
    const N = P.map(() => [0, 0, 0]); for (let i = 0; i < I.length; i += 3) { const a = P[I[i]], b = P[I[i + 1]], c = P[I[i + 2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const k of [I[i], I[i + 1], I[i + 2]]) for (let q = 0; q < 3; q++) N[k][q] += x[q]; }
    if (o.closed) for (let j = 0; j <= m; j++) { const a = j * (n + 1), b = a + n; for (let q = 0; q < 3; q++) N[a][q] = N[b][q] = N[a][q] + N[b][q]; }
    for (const v of N) { const l = Math.hypot(...v) || 1; v[0] /= l; v[1] /= l; v[2] /= l; } return this.mesh(P, I, U, N);
  }
  // a rod, a rope, an axle: round-ish bar between two points
  rod(a, b, r, o = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(); if (L < 1e-4) return this; d.normalize(); const up = Math.abs(d.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(up, d).normalize(), t = new THREE.Vector3().crossVectors(d, s), seg = o.seg || 5, r1 = o.r1 ?? r, P = [], N = [], U = [], I = [];
    for (let i = 0; i <= 1; i++) for (let j = 0; j <= seg; j++) { const q = (j / seg) * TAU, x = Math.cos(q), y = Math.sin(q), n = s.clone().multiplyScalar(x).addScaledVector(t, y), R = i ? r1 : r, c = i ? B : A; P.push([c.x + n.x * R, c.y + n.y * R, c.z + n.z * R]); N.push([n.x, n.y, n.z]); U.push([q * R, i * L]); if (!i && j < seg) { const k = j; I.push(k, k + 1, k + seg + 2, k, k + seg + 2, k + seg + 1); } } this.mesh(P, I, U, N);
    if (o.caps !== false && r > 0.04) for (const [c, e, R] of [[A, -1, r], [B, 1, r1]]) { if (R < 0.03) continue; const p = [[c.x, c.y, c.z]], ii = []; for (let j = 0; j < seg; j++) { const q = (j / seg) * TAU, n = s.clone().multiplyScalar(Math.cos(q) * R).addScaledVector(t, Math.sin(q) * R); p.push([c.x + n.x, c.y + n.y, c.z + n.z]); e > 0 ? ii.push(0, 1 + j, 1 + ((j + 1) % seg)) : ii.push(0, 1 + ((j + 1) % seg), 1 + j); } this.mesh(p, ii); }
    return this;
  }
  // rope: a flat ribbon turned both ways, cheap enough to rig a ship with
  rope(a, b, w = 0.05) { const dz = b[2] - a[2], dx = b[0] - a[0], h = Math.hypot(dx, dz), sx = h > 0.01 ? -dz / h * w / 2 : w / 2, sz = h > 0.01 ? dx / h * w / 2 : 0, v = h > Math.abs(b[1] - a[1]) ? w / 2 : 0; this.quad([a[0] - sx, a[1] - v, a[2] - sz], [a[0] + sx, a[1] + v, a[2] + sz], [b[0] + sx, b[1] + v, b[2] + sz], [b[0] - sx, b[1] - v, b[2] - sz]); if (!v) this.quad([a[0] - sz, a[1], a[2] + sx], [a[0] + sz, a[1], a[2] - sx], [b[0] + sz, b[1], b[2] - sx], [b[0] - sz, b[1], b[2] + sx]); return this; }
  // solid of revolution lying along z. profile: [[radius, z], ...] from stern to bow
  spindle(profile, o = {}) { this.push().move(o.x || 0, o.y || 0, o.z || 0); this.m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)); if (o.sx || o.sy) this.scale(o.sx || 1, 1, o.sy || 1); this.lathe(profile, { capTop: false, smooth: true, ...o, x: 0, y: 0, z: 0 }); return this.pop(); }
  // disc or drum whose axle runs along x
  drum(r, w, o = {}) { this.push().move(o.x || 0, o.y || 0, o.z || 0); this.m.multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)); this.lathe(o.profile || [[r, -w / 2], [r, w / 2]], { seg: o.seg || 16, capBottom: true, smooth: true, ...o, x: 0, y: 0, z: 0 }); return this.pop(); }
}

// ---------- hulls
// h: { L, B, keel (y, negative), sheer(t), plan(t) 0..1, n(t) section fullness 1 = V, 2 = round, 4 = box, rocker, rakeB, rakeS, tumble, rows: [[v, matFn], ...], deck(t) or number, thick, st (stations) }
// t runs 0 stern .. 1 bow, v runs 0 keel .. 1 rail.
export function hullShape(h) {
  const keel = (t) => h.keel + (h.rocker ?? 0) * Math.pow(Math.abs(2 * t - 1), h.rockP ?? 3); const z = (t, v) => { const w = Math.pow(1 - v, h.rakeP ?? 1.5); return lerp(-h.L / 2 + (h.rakeS ?? 0) * w, h.L / 2 - (h.rakeB ?? 0) * w, t); };
  const at = (t, v) => { const n = h.n ? h.n(t) : 2, a = v * Math.PI / 2, x = Math.pow(Math.sin(a), 2 / n) * h.plan(t) * h.B / 2 * (1 - (h.tumble ?? 0) * v * v), k = keel(t), y = k + (h.sheer(t) - k) * (1 - Math.pow(Math.cos(a), 2 / n)); return [x, y, z(t, v)]; };
  const vAt = (t, y) => { const n = h.n ? h.n(t) : 2, k = keel(t), f = clamp((y - k) / Math.max(h.sheer(t) - k, 1e-3)); return Math.acos(Math.pow(1 - f, n / 2)) / (Math.PI / 2); }; return { at, vAt, keel, z };
}
export function hull(k, h) {
  if (h.L > 15) k.crewLo = true;
  const S = hullShape(h), st = k.n(h.st || 20, h.stFar || 8), th = h.thick ?? 0.1; let rows = h.rows; const val = (q, t) => (typeof q === 'function' ? q(t, S) : q);
  const tOf = (i) => { const q = i / st; return h.even ? q : (0.5 - 0.5 * Math.cos(q * Math.PI)) * 0.55 + q * 0.45; };
  if (!k.near) rows = rows.filter((r, i) => i === 0 || val(i + 1 < rows.length ? rows[i + 1][0] : 1, 0.5) - val(r[0], 0.5) > 0.06);   // thin stripes are lost far away
  k.piece(() => {
    // each band: [v where it starts (number or fn of t), material, 'side' for uv = metres along and up]
    rows.forEach(([v0, matFn, mode], r) => { const v1 = r + 1 < rows.length ? rows[r + 1][0] : 1, sub = k.n(Math.max(1, Math.round((val(v1, 0.5) - val(v0, 0.5)) * (h.ring || 9))), Math.max(1, Math.round((val(v1, 0.5) - val(v0, 0.5)) * 3))); matFn(k);
      for (const s of [1, -1]) k.grid(st, sub, (a, b) => { const t = tOf(a * st), p = S.at(t, lerp(val(v0, t), val(v1, t), b)); return [p[0] * s, p[1], p[2]]; }, { flip: s > 0, uv: (a, b, p) => (mode === 'side' ? [p[2], p[1]] : [lerp(val(v0, 0.5), val(v1, 0.5), b) * (h.B * 0.5 + h.sheer(0.5) - h.keel), p[2]]) }); });
    for (const t of [0, 1]) if (h.plan(t) > 0.04) { rows[rows.length - 1][1](k); if (h.transom && t === 0) h.transom(k); const n = k.n(8, 3), P = [], I = []; for (let i = 0; i <= n; i++) { const p = S.at(t, i / n); P.push([p[0], p[1], p[2]], [-p[0], p[1], p[2]]); if (i < n) { const q = i * 2; t ? I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3) : I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } k.mesh(P, I, P.map((p) => [p[0], p[1]])); }
  });
  if (h.deck !== undefined) { const dk = typeof h.deck === 'function' ? h.deck : () => h.deck; const edge = (t) => { const y = Math.min(dk(t), h.sheer(t) - 0.02), v = S.vAt(t, y), p = S.at(t, v); return [Math.max(p[0] - th, 0), y, p[2]]; };
    k.piece(() => { (h.deckMat || ((q) => q.mat('planks', 0xa98a5e, { age: 0.5 })))(k); k.grid(2, st, (a, b) => { const e = edge(tOf(b * st)); return [e[0] * (1 - 2 * a), e[1] + 0.0, e[2]]; }, { uv: (a, b, p) => [p[0], p[2]] });
      if (k.near) { (h.inMat || rows[rows.length - 1][1])(k); for (const s of [1, -1]) { k.grid(st, 1, (a, b) => { const t = tOf(a * st), e = edge(t), p = S.at(t, 1), q = Math.max(p[0] - th, 0); return [s * lerp(e[0], q, b), lerp(e[1], p[1], b), lerp(e[2], p[2], b)]; }, { flip: s < 0, uv: (a, b, p) => [p[1], p[2]] }); (h.railMat || rows[rows.length - 1][1])(k); k.grid(st, 1, (a, b) => { const t = tOf(a * st), p = S.at(t, 1); return [s * (Math.max(p[0] - th * b, 0) + (b ? 0 : 0.03)), p[1] + 0.02, p[2]]; }, { flip: s > 0, uv: (a, b, p) => [p[0], p[2]] }); } } }); }
  return S;
}
// ---------- sails. uv runs 0..1 over the cloth, so emblems and seams are drawn by the surface itself.
// style of cloth: v = 0 plain, .2 stripes, .4 red cross, .6 battened mat, .8 weathered tan
export const cloth = (k, color, v = 0, z = 0.3) => k.ext('sail', color, { v, z, age: 0.3 });
// square sail hanging from a yard at height y (top), w wide, h tall; bellies toward +z
export function squareSail(k, w, h, o = {}) { const b = o.belly ?? w * 0.16, f = o.foot ?? 1.0, n = k.n(8, 3), m = k.n(7, 3), y = o.y ?? 0; k.moving('sail', o.x || 0, y, o.z || 0, { axis: [0, 0, 1], amp: b * 0.14 }, () => k.grid(n, m, (s, t) => { const q = (s - 0.5) * 2, dn = 1 - t; return [(o.x || 0) + q * w / 2 * lerp(1, f, dn) * (1 - 0.05 * Math.sin(Math.PI * t)), y - dn * h + (1 - q * q) * h * 0.06 * dn, (o.z || 0) + b * Math.sin(Math.PI * (0.10 + 0.82 * dn)) * (1 - 0.82 * q * q)]; })); return k; }
// three-cornered cloth: a = tack, b = peak, c = clew; bellies sideways (+x by default)
export function triSail(k, a, b, c, o = {}) { const n = k.n(8, 3), m = k.n(8, 3), d = o.dir || [1, 0, 0], B = o.belly ?? 0.5; k.moving('sail', a[0], a[1], a[2], { axis: d, amp: B * 0.14 }, () => k.grid(n, m, (s, t) => { const L = [0, 1, 2].map((i) => lerp(a[i], b[i], t)), R = [0, 1, 2].map((i) => lerp(c[i], b[i], t)), w = B * Math.sin(Math.PI * Math.pow(s, 0.8)) * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)); return [0, 1, 2].map((i) => lerp(L[i], R[i], s) + d[i] * w); }, { uv: (s, t) => [s * (1 - t) + t * 0.5, t] })); return k; }
// four-cornered fore-and-aft cloth: a tack, b throat, c peak, d clew
export function quadSail(k, a, b, c, d, o = {}) { const n = k.n(o.n || 8, 3), m = k.n(o.m || 8, 3), dir = o.dir || [1, 0, 0], B = o.belly ?? 0.5; k.moving('sail', a[0], a[1], a[2], { axis: dir, amp: B * 0.14 }, () => k.grid(n, m, (s, t) => { const w = B * Math.sin(Math.PI * Math.pow(s, 0.8)) * (0.35 + 0.65 * Math.sin(Math.PI * t)); return [0, 1, 2].map((i) => lerp(lerp(a[i], d[i], s), lerp(b[i], c[i], s), t) + dir[i] * w); })); return k; }
// a yard or spar, thickest in the middle
export function spar(k, a, b, r) { const m = [0, 1, 2].map((i) => (a[i] + b[i]) / 2); const s = k.n(6, 3); k.piece(() => { k.rod(a, m, r * 0.5, { r1: r, seg: s }); k.rod(m, b, r, { r1: r * 0.5, seg: s }); }); return k; }
export function mast(k, x, z, y0, y1, r, rake = 0) { k.rod([x, y0, z], [x, y1, z + rake], r, { r1: r * 0.55, seg: k.n(8, 4) }); return k; }
export function flag(k, x, y, z, w, h, color, o = {}) { k.mat('cloth', color, { z: 0, v: o.v || 0 }); k.moving('flag', x, y, z, { axis: [0, 0, -1], amp: 0.16, rate: 5.5 }, () => k.grid(k.n(6, 2), 1, (s, t) => [x, y + t * h * (o.taper ? 1 - s * (1 - o.taper) : 1), z - s * w], { uv: (s, t) => [s * w, t * h] })); return k; }
// shrouds: a triangle of rope and ratlines from the rail to the masthead
export function shrouds(k, x, z, y0, y1, w, o = {}) { if (!k.near) return k; k.ext('net', 0x2a2018, { v: (o.sx ?? 0.42) / 2, z: (o.sy ?? 0.45) / 2 }); for (const s of [1, -1]) { const X = s * x, T = s * (o.top ?? 0.12); k.mesh([[X, y0, z + w / 2], [X, y0, z - w / 2], [T, y1, z - (o.tw ?? 0.3) / 2], [T, y1, z + (o.tw ?? 0.3) / 2]], [0, 1, 2, 0, 2, 3], [[0, 0], [w, 0], [w / 2 + 0.15, y1 - y0], [w / 2 - 0.15, y1 - y0]]); } return k; }

// ---------- wheels. R radius, w width of tyre; the hub is at (x, y, z) and turns with the road
export function wheel(k, x, y, z, R, w, o = {}) {
  const sp = o.spokes ?? 10, rim = o.rim || ((q) => q.mat('timber', 0x6b4526)), tyre = o.tyre || ((q) => q.mat('steel', 0x55524c, { age: 0.6 })), seg = k.n(o.seg || 18, 9);
  k.moving(o.fixed ? 'still' : 'wheel', x, y, z, { axis: [1, 0, 0], rate: 1 / R, phase: o.phase || 0, order: o.order }, () => {
    if (!k.near) { rim(k); if (o.solid) k.drum(R, w, { x, y, z, seg }); else { tyre(k); ring(k, x, y, z, R, R * 0.84, w, seg); rim(k); for (let i = 0; i < 2; i++) { const a = i * Math.PI / 2 + 0.4, c = Math.cos(a) * R * 0.9, s = Math.sin(a) * R * 0.9; k.beam([x, y - c, z - s], [x, y + c, z + s], w * 0.6, R * 0.12); } } return; }
    if (o.solid) { tyre(k); k.drum(R, w, { x, y, z, seg, profile: [[R * 0.9, -w / 2], [R, -w / 2 * 0.7], [R, w / 2 * 0.7], [R * 0.9, w / 2]], capTop: true }); rim(k); k.drum(R * (o.disc ?? 0.62), w * 1.06, { x, y, z, seg: Math.max(10, seg - 4) }); if (o.hub) { o.hub(k); k.drum(R * 0.2, w * 1.2, { x, y, z, seg: 8 }); } return; }
    tyre(k); ring(k, x, y, z, R, R * 0.95, w, seg); rim(k); ring(k, x, y, z, R * 0.95, R * (o.felloe ?? 0.84), w * 0.9, seg); for (let i = 0; i < sp; i++) { const a = (i / sp) * TAU, c = Math.cos(a), s = Math.sin(a); k.rod([x, y + c * R * 0.12, z + s * R * 0.12], [x, y + c * R * 0.88, z + s * R * 0.88], (o.spoke ?? 0.045), { r1: (o.spoke ?? 0.045) * 0.8, seg: 4, caps: false }); } k.drum(R * (o.nave ?? 0.15), w * 1.9, { x, y, z, seg: 8 });
  }); return k;
}
export function ring(k, x, y, z, R0, R1, w, seg) { k.push().move(x, y, z); k.m.multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)); k.lathe([[R1, -w / 2], [R0, -w / 2], [R0, w / 2], [R1, w / 2], [R1, -w / 2]], { seg, capTop: false, smooth: seg <= 8 ? true : undefined }); k.pop(); return k; }

// ---------- the people aboard: simple, upright, dressed. pose: stand | sit | row | hold
export function person(k, x, y, z, ry = 0, o = {}) {
  if (!k.near) return k; const c = o.dress ?? k.r.pick([0xb8a07a, 0x8a5a3a, 0xa8482e, 0x4a5a6e, 0xc8b898, 0x6e7048]), skin = o.skin ?? k.r.pick([0x8a5a3c, 0xb07a54, 0x6a422a, 0xc89870]), pose = o.pose || 'stand', s = o.s ?? k.r.range(0.94, 1.04);
  if (k.crewLo) { const lo = () => k.push().move(x, y, z).turn(ry).scale(s).piece(() => { const sit = pose === 'sit' || pose === 'row', hip = sit ? 0.46 : 0.9, sh = hip + 0.5; k.mat('cloth', c, { z: 0 }); if (sit) k.box(0.32, 0.17, 0.5, { y: hip - 0.1, z: 0.2, top: true }); else k.lathe([[o.robe ? 0.25 : 0.13, 0], [0.16, hip]], { seg: 5, capTop: false, smooth: true }); k.lathe([[0.15, hip - 0.04], [0.19, sh - 0.08], [0.07, sh + 0.06]], { seg: 6, smooth: true, capTop: false }); for (const q of [1, -1]) k.rod([q * 0.19, sh - 0.04, 0], pose === 'row' || pose === 'hold' || sit ? [q * 0.15, sh - 0.22, 0.46] : [q * 0.25, sh - 0.5, 0.06], 0.05, { seg: 3, caps: false }); k.mat('plain', skin); k.sphere(0.115, { y: sh + 0.2, seg: 6, rows: 4, squash: 1.2, centred: true }); if (o.hat) { k.mat('cloth', o.hat, { z: 0 }); k.lathe([[o.brim ? 0.2 : 0.12, 0], [0.11, 0.04], [0.09, o.tall ?? 0.13]], { y: sh + 0.24, seg: 6 }); } }).pop(); if (pose === 'row') k.moving('swing', x, y + 0.45, z, { axis: [1, 0, 0], amp: 0.22, rate: o.rate ?? 2.6, phase: o.phase ?? 0, q: 2 }, lo); else lo(); return k; }
  const body = () => k.push().move(x, y, z).turn(ry).scale(s).piece(() => {
    const sit = pose === 'sit' || pose === 'row', hip = sit ? 0.46 : 0.90, sh = hip + 0.49; k.mat('cloth', c, { z: 0 });
    if (sit) { for (const q of [1, -1]) { k.rod([q * 0.09, hip - 0.02, 0.02], [q * 0.12, hip + 0.02, 0.42], 0.085, { r1: 0.07, seg: 5 }); k.rod([q * 0.12, hip + 0.02, 0.42], [q * 0.12, 0.04, 0.46], 0.065, { r1: 0.05, seg: 5 }); } }
    else if (o.robe) k.push().scale(1, 1, 0.78).lathe([[0.27, 0], [0.23, 0.4], [0.17, 0.95]], { seg: 8, capTop: false, smooth: true }).pop();
    else for (const q of [1, -1]) k.rod([q * 0.085, 0.94, 0], [q * 0.11, 0.0, q * 0.05], 0.088, { r1: 0.058, seg: 5 });
    k.push().move(0, hip - 0.04, 0).scale(1, 1, 0.62).lathe([[0.165, 0], [0.16, 0.16], [0.20, 0.40], [0.185, 0.50], [0.07, 0.57]], { seg: 8, smooth: true }).pop();
    for (const q of [1, -1]) { const hand = pose === 'row' ? [q * 0.14, sh - 0.2, 0.50] : pose === 'hold' || pose === 'sit' ? [q * 0.17, sh - 0.22, 0.38] : pose === 'point' && q > 0 ? [0.28, sh + 0.16, 0.58] : [q * 0.25, sh - 0.52, 0.07], el = pose === 'point' && q > 0 ? [0.25, sh + 0.04, 0.28] : [lerp(q * 0.27, hand[0], 0.3), sh - 0.28, hand[2] * 0.36]; k.rod([q * 0.19, sh - 0.03, 0], el, 0.058, { seg: 5, r1: 0.047, caps: false }); k.mat('plain', skin); k.rod(el, hand, 0.042, { seg: 4, r1: 0.032 }); k.mat('cloth', c, { z: 0 }); }
    k.mat('plain', skin); k.rod([0, sh + 0.03, 0], [0, sh + 0.16, 0.01], 0.052, { seg: 5, caps: false }); k.sphere(0.098, { y: sh + 0.24, z: 0.012, seg: 8, rows: 6, squash: 1.22, centred: true }); const top = sh + 0.28;
    if (o.hat) { k.mat('cloth', o.hat, { z: 0 }); if (o.brim) k.cyl(o.cone ? 0.25 : 0.2, o.cone ? 0.1 : 0.2, o.cone ? 0.08 : 0.02, { y: top, seg: 9 }); k.cyl(0.108, o.cone ? 0.01 : 0.10, o.tall ?? 0.12, { y: top + (o.cone ? 0.07 : 0), seg: 8 }); } else { k.mat('plain', o.hair ?? 0x2a1c12); k.sphere(0.105, { y: sh + 0.262, z: -0.016, seg: 8, rows: 5, squash: 1.14, centred: true }); }
  }).pop();
  if (pose === 'row') k.moving('swing', x, y + 0.45, z, { axis: [1, 0, 0], amp: 0.22, rate: o.rate ?? 2.6, phase: o.phase ?? 0, q: 2 }, body); else body(); return k;
}
// ---------- a horse, an ox, a donkey in harness, walking with the road. Faces +z, feet at y = 0.
export function beast(k, kind, x, y, z, o = {}) {
  const ox = kind === 'ox', c = o.color ?? (ox ? 0xa08a6c : 0x5a3620), H = ox ? 1.32 : 1.55, gait = o.gait ?? (ox ? 1.9 : 1.35), sg = k.n(9, 5); k.push().move(x, y, z); const coat = () => k.mat('hide', c, { age: 0.1 });
  coat(); k.piece(() => { // barrel, chest, rump
    const bh = H * 0.72, fat = ox ? 0.36 : 0.30; k.grid(sg, k.n(7, 4), (s, t) => { const a = -s * TAU, q = t, r = fat * Math.pow(Math.sin(Math.PI * clamp(0.10 + 0.82 * q)), 0.45) * (1 + (ox ? 0.10 : 0.06) * Math.sin(q * 6.2)); return [Math.cos(a) * r * 0.86, bh + Math.sin(a) * r * 1.12 + (ox ? 0.09 * Math.exp(-Math.pow((q - 0.82) / 0.12, 2)) : 0.04 * Math.cos(q * 6.28)), lerp(-0.82, 0.80, q)]; }, { closed: true, uv: (s, t) => [s * 1.8, t * 1.6] });
    const neck = ox ? [[0, bh + 0.1, 0.62], [0, bh + 0.2, 1.0], [0, bh + 0.16, 1.25]] : [[0, bh + 0.08, 0.58], [0, bh + 0.5, 0.95], [0, bh + 0.78, 1.12]]; k.tube(neck, ox ? 0.24 : 0.2, { r1: ox ? 0.16 : 0.115, seg: k.n(7, 4), n: k.n(5, 2) }); const hd = neck[2];
    k.push().move(hd[0], hd[1], hd[2]).tilt(ox ? 0.62 : 0.85); k.grid(k.n(8, 5), k.n(6, 3), (s, t) => { const a = -s * TAU, e = Math.sin(Math.PI * clamp(0.10 + 0.80 * t)), w = (ox ? 0.15 : 0.108) * (1 - 0.34 * t) * Math.pow(e, 0.5), h = (ox ? 0.155 : 0.14) * (1 - 0.36 * t) * Math.pow(e, 0.5); return [Math.cos(a) * w, Math.sin(a) * h - 0.02 * t, lerp(-0.12, ox ? 0.46 : 0.52, t)]; }, { closed: true, uv: (s, t) => [s * 0.5, t * 0.6] });
    if (k.near) { k.mat('plain', 0x0c0a08); for (const s of [1, -1]) { k.sphere(0.022, { x: s * (ox ? 0.135 : 0.098), y: 0.05, z: 0.08, seg: 5, rows: 3, centred: true }); } k.mat('hide', ox ? 0x3a2c22 : 0x2a1c16); k.sphere(ox ? 0.085 : 0.066, { y: -0.03, z: ox ? 0.43 : 0.47, seg: 7, rows: 4, centred: true }); coat(); if (ox) { for (const s of [1, -1]) { k.push().move(s * 0.15, 0.04, -0.06).tilt(0, -s * 1.75).cone(0.05, 0.22, { seg: 5 }).pop(); } k.mat('plain', 0xd8ccb0); for (const s of [1, -1]) k.tube([[s * 0.08, 0.10, -0.04], [s * 0.30, 0.16, -0.06], [s * 0.40, 0.36, 0.02]], 0.036, { r1: 0.010, seg: 5, n: 4 }); coat(); } else for (const s of [1, -1]) k.cone(0.038, 0.15, { x: s * 0.062, y: 0.09, z: -0.08, seg: 4 }); if (o.plume) { k.mat('cloth', o.plume, { z: 0 }); k.push().move(0, 0.1, -0.05).tilt(-0.85); k.lathe([[0.015, 0], [0.05, 0.1], [0.06, 0.2], [0.01, 0.32]], { seg: 6, smooth: true }); k.pop(); } } k.pop(); coat();
    if (!ox) { k.mat('hide', o.mane ?? 0x1c1410); k.grid(1, k.n(5, 2), (s, t) => { const p = [0, lerp(bh + 0.34, bh + 0.98, t), lerp(0.46, 1.0, t)]; return [(s - 0.5) * 0.05, p[1] - 0.02, p[2] - 0.06]; }); for (let i = 0; i < k.n(5, 2); i++) { const n = k.n(5, 2), f = (q) => [0, lerp(bh + 0.32, bh + 1.0, q), lerp(0.44, 1.04, q)]; const a = f(i / n), b = f((i + 1) / n); k.quad([0, a[1], a[2]], [0, a[1] - 0.16, a[2] + 0.14], [0, b[1] - 0.16, b[2] + 0.14], [0, b[1] + 0.04, b[2] - 0.04]); } }
  });
  k.mat('hide', o.mane ?? (ox ? c : 0x1c1410)); k.moving('swing', 0, H * 0.78, -0.82, { axis: [0, 0, 1], amp: 0.22, rate: 1.7, q: 1 }, () => k.tube([[0, H * 0.78, -0.8], [0, H * 0.66, -0.98], [0, H * 0.34, -1.0]], ox ? 0.03 : 0.07, { r1: ox ? 0.05 : 0.02, seg: 4, n: k.n(4, 2) })); coat();
  [[0.17, 0.56, 0], [-0.17, 0.56, Math.PI], [0.17, -0.62, Math.PI * 0.55], [-0.17, -0.62, Math.PI * 1.55]].forEach(([lx, lz, ph]) => k.moving('swing', lx, H * 0.62, lz, { axis: [1, 0, 0], amp: 0.36, rate: gait, phase: ph + (o.phase || 0), q: 0 }, () => { const s = lz > 0 ? 0.03 : -0.06; k.rod([lx, H * 0.62, lz], [lx, H * 0.32, lz + s], ox ? 0.10 : 0.095, { r1: 0.055, seg: k.n(5, 3), caps: false }); k.rod([lx, H * 0.32, lz + s], [lx, 0.0, lz + (lz > 0 ? 0 : 0)], 0.052, { r1: 0.06, seg: k.n(5, 3), caps: false }); }));
  k.pop(); return k;
}
