// The forests. They were here first: every tree on the disc stands on the same field as the ground, is wild until
// time reaches it, and is felled, spared or planted by the people who come.
//
//  - one record per tree in a data texture; a pass only uploads the numbers of the trees it wants
//  - each species is described once (trunk, limbs, puffs of leaf) and told three ways: leaf cards, lumpy crowns, and one
//    shared far crown shaped by the species' own outline, so a tree keeps its size as the detail changes hands
//  - history is a pure function of uNow: `birth` grows a tree, `death` fells it
//
// Looking at it:  --life 'forest&trees=row'  sets out every species on the level ground of Carnac; trees=oak,pine picks some;
// &lod=0..3 holds one level of detail.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { share } from '../render/frame.js';
import { CHAPTERS, TURNS, arcAt, meander, place, radiusAt, riverLevel, riverWidth } from '../world/time.js';
import { LAND } from '../world/eras.js';
import { rimRadius } from '../world/rim.js';
import { TAU, clamp, hash2, hashStr, hex, lerp, mod, rng, smooth, toLinear } from '../core/math.js';

// ------------------------------------------------------------------------------------------------ species
// leaf, leaf2: the two leaf colours a crown wanders between; t: light through the leaf; c: size of a tuft in metres;
// bark: colour, style 0 fissured, 1 birch, 2 plane, 3 palm rings, 4 bamboo, 5 smooth; keep: share that takes in a wood
const SPEC = {
  cypress:   { leaf: 0x3c4a26, leaf2: 0x4c5a2e, t: 0.16, c: 1.3, bark: 0x6b5a4a, b: 0, keep: 0.9 },
  palm:      { leaf: 0x66793a, leaf2: 0x87924c, t: 0.42, c: 1.6, bark: 0x8c775c, b: 3, keep: 0.50 },
  oak:       { leaf: 0x4b5f2a, leaf2: 0x66753a, t: 0.42, c: 2.3, bark: 0x5e5044, b: 0, keep: 0.50 },
  pine:      { leaf: 0x4c6740, leaf2: 0x6a8054, t: 0.32, c: 1.7, bark: 0x6a5140, b: 0, keep: 0.80 },
  cherry:    { leaf: 0xe3b3b8, leaf2: 0xf1d9d8, t: 0.16, c: 1.5, bark: 0x4f3f3a, b: 0, keep: 0.8 },
  olive:     { leaf: 0x75805a, leaf2: 0x95a07c, t: 0.22, c: 1.3, bark: 0x776b5c, b: 0, keep: 0.8 },
  acacia:    { leaf: 0x667038, leaf2: 0x858a4a, t: 0.36, c: 1.6, bark: 0x6f5b47, b: 0, keep: 0.20 },
  baobab:    { leaf: 0x66763a, leaf2: 0x7f8b4c, t: 0.36, c: 1.4, bark: 0x9a8676, b: 5, keep: 0.10 },
  jungle:    { leaf: 0x3c5a26, leaf2: 0x587434, t: 0.40, c: 2.7, bark: 0x7d7263, b: 5, keep: 0.34 },
  bamboo:    { leaf: 0x6d8a3c, leaf2: 0x93a552, t: 0.46, c: 1.5, bark: 0x7e9148, b: 4, keep: 0.85 },
  poplar:    { leaf: 0x586d30, leaf2: 0x75863f, t: 0.42, c: 1.6, bark: 0x7c7264, b: 0, keep: 0.9 },
  birch:     { leaf: 0x6f8540, leaf2: 0x8c9a4e, t: 0.50, c: 1.6, bark: 0xd2ccbf, b: 1, keep: 0.95 },
  maple:     { leaf: 0x55702f, leaf2: 0x72853c, t: 0.46, c: 1.9, bark: 0x64564a, b: 0, keep: 0.65 },
  plane:     { leaf: 0x5d7636, leaf2: 0x7a8c46, t: 0.46, c: 2.2, bark: 0xa39a7e, b: 2, keep: 0.42 },
  sapling:   { leaf: 0x7a9645, leaf2: 0x9bae58, t: 0.52, c: 0.8, bark: 0x6f5d48, b: 0, keep: 1 },
  shrub:     { leaf: 0x5f6f38, leaf2: 0x7d8248, t: 0.34, c: 0.9, bark: 0x5c4a3a, b: 0, keep: 1 },
  topiary:   { leaf: 0x3c5628, leaf2: 0x4b6531, t: 0.20, c: 0.7, bark: 0x5c4a3a, b: 0, keep: 1 },
  willow:    { leaf: 0x76893f, leaf2: 0x97a356, t: 0.48, c: 1.7, bark: 0x5f5142, b: 0, keep: 0.55 },
  stonepine: { leaf: 0x43592d, leaf2: 0x5a6c38, t: 0.22, c: 1.6, bark: 0x7d5f4a, b: 0, keep: 0.50 },
  snag:      { leaf: 0x3a332c, leaf2: 0x4a4138, t: 0.0, c: 1.0, bark: 0x3d352e, b: 0, keep: 1 },
};
const KINDS = Object.keys(SPEC), NS = KINDS.length, K = Object.fromEntries(KINDS.map((k, i) => [k, i])), NV = 2;
const GROW = 0.009, FELL = 0.0036;             // how much history a tree takes to grow, and to come down
const T0 = 170, T1 = 470, T2 = 1150, T3 = 9000; // where a ten-metre tree hands over: cards, lumps, far, farthest, gone
const BAND = 0.84;                             // each handover is spread from BAND * T to T and dithered

// ------------------------------------------------------------------------------------------------ leaf pictures
// Sixteen little pictures of leaves, painted here leaf by leaf: rg = which way the leaf leans, b = shade, a = cover.
const TS = 256, AT = 1024;
function painter(W, H, wrap) {
  const px = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { px[i * 4] = px[i * 4 + 1] = 128; px[i * 4 + 2] = 118; }
  // one leaf: base at x, y, pointing along ang; shapes 0 ovate, 1 narrow, 2 lobed, 3 petal
  const leaf = (ox, oy, S, x, y, ang, len, wid, shape, shade, lean = 0.5) => {
    const c = Math.cos(ang), s = Math.sin(ang), L = len * S, Wd = Math.max(wid * S, 0.62), bx = ox + x * S, by = oy + y * S, R = L + 2;
    const x0 = Math.floor(Math.min(bx, bx + c * L) - Wd - 2), x1 = Math.ceil(Math.max(bx, bx + c * L) + Wd + 2), y0 = Math.floor(Math.min(by, by + s * L) - Wd - 2), y1 = Math.ceil(Math.max(by, by + s * L) + Wd + 2);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (!wrap && (i < ox + 1 || j < oy + 1 || i >= ox + S - 1 || j >= oy + S - 1)) continue;
      const dx = i + 0.5 - bx, dy = j + 0.5 - by, a = (dx * c + dy * s) / L, b = -dx * s + dy * c; if (a < 0 || a > 1 || a * R < 0) continue;
      const w = shape === 1 ? Math.pow(1 - a, 0.55) * Math.min(1, a * 7 + 0.25) : shape === 2 ? Math.pow(Math.sin(Math.PI * Math.pow(a, 0.8)), 0.7) * (0.74 + 0.26 * Math.cos(a * 25)) : shape === 3 ? Math.pow(Math.sin(Math.PI * Math.pow(a, 1.7)), 0.6) : Math.pow(Math.sin(Math.PI * Math.pow(a, 0.75)), 0.85);
      const al = clamp(w * Wd - Math.abs(b) + 0.5); if (al <= 0.02) continue; const k = (mod(j, H) * W + mod(i, W)) * 4;
      if (al > 0.45) { const q = clamp(b / (Wd * w + 0.3), -1, 1); px[k] = clamp(0.5 + lean * c * 0.5 - s * q * 0.28) * 255; px[k + 1] = clamp(0.5 + lean * s * 0.5 + c * q * 0.28) * 255; px[k + 2] = clamp(shade * (0.86 + 0.24 * a) * (1 - 0.2 * Math.exp(-q * q * 40)) * (q > 0 ? 1.05 : 0.95)) * 255; }
      px[k + 3] = Math.max(px[k + 3], al * 255);
    }
  };
  return { px, leaf };
}
// bring a picture's leaves to one mean shade (0.40), so every distance agrees about how bright a crown is
function level(px, W, x, y, S, all = false) { let s = 0, n = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = ((y + j) * W + x + i) * 4; if (all || px[k + 3] > 127) { s += px[k + 2]; n++; } } const g = n ? 102 / (s / n) : 1; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = ((y + j) * W + x + i) * 4; px[k + 2] = px[k + 3] > 8 || all ? Math.min(255, px[k + 2] * g) : 102; } }
function leafAtlas() {
  const { px, leaf } = painter(AT, AT, false), r = rng('leaves');
  const tile = (n, fn) => { const ox = (n & 3) * TS, oy = (n >> 2) * TS; fn((x, y, a, l, w, s, sh, le) => leaf(ox, oy, TS, x, y, a, l, w, s, sh, le)); };
  // a sprig: a few sprays fanning from a point, each forked, leaves down both sides; the gaps between sprays are wide enough
  // to survive in the small copies, so a crown stays full of holes from far away
  const sprig = (n, o) => tile(n, (L) => {
    const tw = [], N = o.twigs, X = 0.5, Y = o.y ?? 0.5; for (let i = 0; i < N; i++) { const a = (o.dir ?? Math.PI / 2) + ((i + 0.5) / N - 0.5) * o.fan + r.gauss() * 0.13, len = (o.reach ?? 0.40) * (0.66 + 0.34 * r()), h = r(); tw.push([X, Y, a, len, h]); for (const e of [-1, 1]) { const q = 0.35 + 0.25 * r(); tw.push([X + Math.cos(a) * len * q, Y + Math.sin(a) * len * q, a + e * (0.42 + 0.22 * r()), len * (0.42 + 0.16 * r()), h]); } }
    tw.sort((a, b) => a[4] - b[4]); const m = Math.ceil(o.leaves / tw.length);
    for (const [x0, y0, a, len, h] of tw) { L(x0, y0, a, len, 0.005, 1, 0.22, 0.1); for (let i = 0; i < m; i++) { const t = 0.12 + 0.88 * ((i + r()) / m), bend = a - (o.droop ?? 0) * t * Math.cos(a), x = x0 + Math.cos(bend) * len * t + r.gauss() * 0.008, y = y0 + Math.sin(bend) * len * t + r.gauss() * 0.008, sd = i & 1 ? 1 : -1, d = Math.hypot(x - X, y - Y) / 0.42; L(x, y, bend + sd * (o.open ?? 0.85) * (0.6 + 0.6 * r()), o.len * (0.75 + 0.45 * r()), o.wid * (0.8 + 0.4 * r()), o.shape ?? 0, 0.15 + 0.17 * d + 0.24 * h + 0.14 * r(), 0.3 + 0.6 * r()); } }
  });
  sprig(0, { twigs: 6, fan: TAU, leaves: 190, len: 0.086, wid: 0.021, shape: 2, reach: 0.42 });                 // oak
  sprig(1, { twigs: 7, fan: TAU, leaves: 300, len: 0.060, wid: 0.016, reach: 0.43 });                            // small leaves
  tile(2, (L) => { for (const k of [0, 1]) { if (k) L(0.5, 0.0, Math.PI / 2, 0.97, 0.012, 1, 0.26, 0.1); for (let i = 0; i < 11; i++) { const t = 0.03 + 0.88 * ((i + k * 0.5) / 11); if (k && i > 9) continue; for (const sd of [-1, 1]) { const a = Math.PI / 2 - sd * (1.02 - 0.42 * t), len = (k ? 0.30 : 0.47) * Math.pow(Math.sin(Math.PI * (0.22 + 0.74 * t)), 0.9) + 0.03, n = Math.ceil(len * 52), h = r(); for (let j = 0; j < n; j++) { const q = j / n, x = 0.5 + Math.cos(a) * len * q, y = t + Math.sin(a) * len * q; for (const e of [-1, 1]) L(x, y, a + e * (0.55 + 0.25 * r()), 0.036 + 0.012 * r(), 0.0058, 1, 0.20 + 0.16 * k + 0.18 * q + 0.12 * h + 0.10 * r(), 0.5); } } } } }); // spruce bough
  tile(3, (L) => { for (let i = 0; i < 520; i++) { const t = Math.pow(r(), 0.85), w = 0.40 * Math.pow(Math.sin(Math.PI * clamp(0.10 + 0.86 * t)), 0.75), q = r() * 2 - 1; L(0.5 + q * w * 0.82, 0.02 + t * 0.84, Math.PI / 2 - q * 0.55 + r.gauss() * 0.16, 0.085 + 0.05 * r(), 0.011, 1, 0.30 + 0.28 * (i / 520) + 0.08 * r(), 0.5); } }); // cypress flame
  tile(4, (L) => { for (let i = 0; i < 27; i++) { const t = 0.06 + 0.90 * (i / 27); for (const sd of [-1, 1]) { const len = 0.47 * Math.pow(Math.sin(Math.PI * clamp(0.14 + 0.83 * t)), 0.75) * (0.88 + 0.2 * r()); L(0.5, t, Math.PI / 2 - sd * (1.12 - 0.78 * t) + r.gauss() * 0.05, len, 0.0105, 1, 0.24 + 0.34 * r(), 0.4); } } L(0.5, 0.0, Math.PI / 2, 0.98, 0.014, 1, 0.62, 0.1); }); // palm frond
  sprig(5, { twigs: 5, fan: 3.3, dir: -Math.PI / 2, y: 0.84, leaves: 92, len: 0.15, wid: 0.0115, shape: 1, reach: 0.60, open: 0.55 }); // bamboo
  tile(6, (L) => { for (let i = 0; i < 105; i++) { const a = r() * TAU, d = 0.40 * Math.sqrt(r()), x = 0.5 + Math.cos(a) * d, y = 0.5 + Math.sin(a) * d, sh = 0.40 + 0.22 * (i / 105), s = 0.036 + 0.012 * r(), b = r() * TAU; for (let k = 0; k < 5; k++) L(x, y, b + (k / 5) * TAU, s, s * 0.42, 3, sh + 0.06 * r(), 0.35); L(x - 0.006, y, 0, 0.013, 0.006, 3, 0.24, 0); } }); // blossom
  tile(7, (L) => { const G = []; for (let g = 0; g < 7; g++) { const a = (g / 7) * TAU + r.gauss() * 0.2, d = g === 0 ? 0.06 : 0.27 + 0.05 * r(); G.push([0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d, r()]); } G.sort((a, b) => a[2] - b[2]); for (const [gx, gy, h] of G) for (let i = 0; i < 13; i++) { const a = r() * TAU, d = 0.105 * Math.sqrt(r()), x = gx + Math.cos(a) * d, y = gy + Math.sin(a) * d, b = a + r.gauss() * 0.7, s = 0.062 + 0.018 * r(), sh = 0.16 + 0.26 * h + 0.10 * (i / 13) + 0.13 * r(); for (const [o, f] of [[-1.5, 0.6], [1.5, 0.6], [-0.75, 0.85], [0.75, 0.85], [0, 1]]) L(x, y, b + o, s * f, s * 0.23, 0, sh, 0.5); } }); // maple, plane
  sprig(8, { twigs: 6, fan: TAU, leaves: 92, len: 0.135, wid: 0.030, reach: 0.37 });                              // big wet leaves
  tile(9, (L) => { for (let i = 0; i < 30; i++) { const a = (i / 30) * TAU + r.gauss() * 0.1, x = 0.5 + Math.cos(a) * 0.05, y = 0.5 + Math.sin(a) * 0.05, len = 0.26 + 0.14 * r(); for (let j = 0; j < 17; j++) { const q = 0.1 + 0.9 * (j / 17); for (const e of [-1, 1]) L(x + Math.cos(a) * len * q, y + Math.sin(a) * len * q, a + e * 1.15, 0.048 * (1.1 - 0.5 * q), 0.0085, 0, 0.36 + 0.24 * r(), 0.3); } } }); // acacia feathers
  sprig(10, { twigs: 8, fan: TAU, leaves: 290, len: 0.080, wid: 0.0105, shape: 1, reach: 0.42, open: 0.6 });     // olive
  tile(11, (L) => { for (let k = 0; k < 15; k++) { const x = 0.05 + 0.90 * ((k + 0.5) / 15), top = 0.99 - 0.06 * r(), len = 0.60 + 0.34 * r(), w = r() * 6; L(x, top, -Math.PI / 2, len, 0.004, 1, 0.34, 0); for (let i = 0; i < 34; i++) { const t = i / 34; L(x + 0.012 * Math.sin(w + t * 5), top - len * t, -Math.PI / 2 + (i & 1 ? 1 : -1) * (0.32 + 0.3 * r()), 0.066 + 0.02 * r(), 0.0082, 1, 0.36 + 0.22 * r(), 0.4); } } }); // willow strings
  sprig(12, { twigs: 6, fan: 4.6, y: 0.42, leaves: 210, len: 0.056, wid: 0.020, reach: 0.50, open: 1.0 });       // birch, poplar
  tile(13, (L) => { for (let k = 0; k < 15; k++) { const a = k * 2.4 + r.gauss() * 0.2, d = 0.36 * Math.sqrt((k + 0.4) / 15), x = 0.5 + Math.cos(a) * d, y = 0.5 + Math.sin(a) * d; for (let i = 0; i < 34; i++) L(x, y, (i / 34) * TAU + r() * 0.2, 0.095 + 0.04 * r(), 0.0056, 1, 0.18 + 0.28 * hash2(k, 3) + 0.18 * r(), 0.6); } }); // pine tufts
  sprig(14, { twigs: 8, fan: TAU, leaves: 300, len: 0.070, wid: 0.017, reach: 0.43 });                            // scrub
  tile(15, (L) => { for (let i = 0; i < 900; i++) L(0.04 + 0.90 * r(), 0.04 + 0.90 * r(), r() * TAU, 0.05, 0.016, 0, 0.34 + 0.26 * r(), 0.5); }); // clipped box
  for (let t = 0; t < 16; t++) level(px, AT, (t & 3) * TS, (t >> 2) * TS, TS);
  // smaller copies that keep the same share of leaf, so a crown does not thin out as it recedes
  const cover = new Array(16).fill(0); for (let t = 0; t < 16; t++) { let n = 0; for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) if (px[(((t >> 2) * TS + j) * AT + (t & 3) * TS + i) * 4 + 3] > 127) n++; cover[t] = n / (TS * TS); }
  const mips = [{ data: px, width: AT, height: AT }]; let src = px, W = AT;
  for (let l = 1; l < 7; l++) { const w = W >> 1, d = new Uint8Array(w * w * 4); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const a = (j * 2 * W + i * 2) * 4, b = a + 4, c = a + W * 4, e = c + 4, k = (j * w + i) * 4; const wa = src[a + 3] + 8, wb = src[b + 3] + 8, wc = src[c + 3] + 8, we = src[e + 3] + 8, s = wa + wb + wc + we; for (let q = 0; q < 3; q++) d[k + q] = (src[a + q] * wa + src[b + q] * wb + src[c + q] * wc + src[e + q] * we) / s; d[k + 3] = (src[a + 3] + src[b + 3] + src[c + 3] + src[e + 3]) / 4; }
    const out = d.slice(), T = w >> 2; for (let t = 0; t < 16; t++) { const at = (i, j) => (((t >> 2) * T + j) * w + (t & 3) * T + i) * 4 + 3; let lo = 0.5, hi = 4; for (let it = 0; it < 9; it++) { const m = (lo + hi) / 2; let n = 0; for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) if (d[at(i, j)] * m > 127) n++; if (n / (T * T) < cover[t]) lo = m; else hi = m; } for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) out[at(i, j)] = Math.min(255, d[at(i, j)] * hi); }
    mips.push({ data: out, width: w, height: w }); src = d; W = w; }
  const tex = new THREE.DataTexture(px, AT, AT, THREE.RGBAFormat, THREE.UnsignedByteType); tex.mipmaps = mips; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; return tex;
}
// The skin of a distant crown: tufts of leaf with dark between them, repeating in both directions.
function clumpTexture() {
  const S = 256, { px, leaf } = painter(S, S, true), r = rng('clumps'); for (let i = 0; i < S * S; i++) { px[i * 4 + 2] = 46; }
  for (let k = 0; k < 330; k++) { const x = r(), y = r(), q = k / 330, n = 17; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r(); leaf(0, 0, S, x + Math.cos(a) * 0.012, y + Math.sin(a) * 0.012, a, 0.026 + 0.026 * r(), 0.0085, 0, 0.18 + 0.10 * q + 0.26 * hash2(k, 7) + 0.14 * r(), 0.9); } }
  level(px, S, 0, 0, S, true);
  const t = new THREE.DataTexture(px, S, S, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------------------------------------ shapes
const nrm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const BARK = 0, CARD = 1, BLOB = 2;
class Geo {
  constructor() { this.p = []; this.n = []; this.t = []; this.x = []; this.i = []; this.c = 0; }
  // position · normal, light that reaches it · u, v, picture, hue · sway, phase, kind, raggedness
  v(x, y, z, n, ao, u, v, pic, hue, flex, ph, kind, rag = 0) { this.p.push(x, y, z); this.n.push(n[0], n[1], n[2], ao); this.t.push(u, v, pic, hue); this.x.push(flex, ph, kind, rag); return this.c++; }
  get tris() { return this.i.length / 3; }
}
// A tapering limb through pts = [x, y, z, radius]
function tube(g, pts, sides, o = {}) {
  const n = pts.length, d = nrm(pts[n - 1][0] - pts[0][0], pts[n - 1][1] - pts[0][1], pts[n - 1][2] - pts[0][2]), ref = Math.abs(d[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0]; let L = 0, last = -1; const R0 = pts[0][3];
  for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], T = nrm(b[0] - a[0], b[1] - a[1], b[2] - a[2]), R = nrm(...cross(ref, T)), S = cross(T, R), p = pts[i]; if (i) L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]); const f = lerp(o.f0 ?? 0, o.f1 ?? 0, i / (n - 1)); const base = g.c;
    for (let k = 0; k <= sides; k++) { const an = (k / sides) * TAU + (o.twist ?? 0) * i, c = Math.cos(an), s = Math.sin(an), q = [R[0] * c + S[0] * s, R[1] * c + S[1] * s, R[2] * c + S[2] * s], rr = p[3] * (1 + (o.flute ?? 0) * Math.cos(an * (o.ribs ?? 5)) * (1 - i / n)); g.v(p[0] + q[0] * rr, p[1] + q[1] * rr, p[2] + q[2] * rr, q, o.ao ?? 0.8, (k / sides) * TAU * R0, L, 0, o.hue ?? 0.5, f, o.ph ?? 0, BARK); }
    if (last >= 0) for (let k = 0; k < sides; k++) g.i.push(last + k, base + k, last + k + 1, last + k + 1, base + k, base + k + 1); last = base; }
}
const ICO = (() => { const t = (1 + Math.sqrt(5)) / 2; const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => nrm(...p)); const f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]; const v2 = v.slice(), f2 = [], mid = new Map(); const m = (a, b) => { const k = a < b ? a * 99 + b : b * 99 + a; if (!mid.has(k)) { mid.set(k, v2.length); v2.push(nrm(v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2])); } return mid.get(k); }; for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [f[i], f[i + 1], f[i + 2]], x = m(a, b), y = m(b, c), z = m(c, a); f2.push(a, x, z, b, y, x, c, z, y, x, y, z); } return [{ v, f }, { v: v2, f: f2 }]; })();
// A lump of foliage. shade(x, y, z, puff) -> [nx, ny, nz, ao]
function lump(g, q, size, fine, r, shade, o = {}) {
  const I = ICO[fine ? 1 : 0], base = g.c, rot = r() * TAU, c = Math.cos(rot), s = Math.sin(rot), grow = (fine ? 1.04 : 1.14) * size;
  for (const d of I.v) { const k = grow * (1 + (o.rough ?? 0.14) * (r() * 2 - 1)), dx = (d[0] * c - d[2] * s), dz = (d[0] * s + d[2] * c), x = q.x + dx * q.r * k, y = q.y + d[1] * (q.ry ?? q.r) * k, z = q.z + dz * q.r * k, h = shade(x, y, z, q); const e = nrm(dx / q.r, d[1] / (q.ry ?? q.r), dz / q.r); g.v(x, y, z, h, h[3] * (o.ao ?? 1), e[0], e[1], e[2], o.hue ?? q.hue ?? 0.5, q.flex ?? 0.4, q.ph ?? 0, BLOB, o.rag ?? 0.8); }
  for (const i of I.f) g.i.push(base + i);
}
// One picture of leaves, hung in the air at c, facing n, its stem toward -up.
function card(g, c, n, up, w, h, pic, hue, flex, ph, shade, q, flip) {
  const u = nrm(up[0] - n[0] * (up[0] * n[0] + up[1] * n[1] + up[2] * n[2]), up[1] - n[1] * (up[0] * n[0] + up[1] * n[1] + up[2] * n[2]), up[2] - n[2] * (up[0] * n[0] + up[1] * n[1] + up[2] * n[2])), s = cross(u, n), b = g.c;
  for (const [i, j] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { const x = c[0] + s[0] * w * i + u[0] * h * j, y = c[1] + s[1] * w * i + u[1] * h * j, z = c[2] + s[2] * w * i + u[2] * h * j, k = shade(x, y, z, q); g.v(x, y, z, k, k[3], flip ? 0.5 - i : 0.5 + i, 0.5 + j, pic, hue, flex, ph, CARD); }
  g.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
}
const dirOf = (r) => { const y = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s]; };

// A crown of puffs. C = centre and half sizes of the whole; every point is lit by where it lies in the whole and in its puff.
function crown(g, m, r, puffs, C, o) {
  const shade = (x, y, z, q) => { const a = (x - C.x) / C.rx, b = (y - C.y) / C.ry, c = (z - C.z) / C.rx, e = Math.sqrt(a * a + b * b + c * c), n = nrm((x - q.x) / q.r * 0.75 + a * 0.6, (y - q.y) / (q.ry ?? q.r) * 0.75 + b * 0.6 + 0.22, (z - q.z) / q.r * 0.75 + c * 0.6); n[3] = (0.42 + 0.58 * smooth(0.30, 0.95, e)) * (0.70 + 0.30 * smooth(-1.0, 0.35, b)); return n; };
  const tot = puffs.reduce((s, q) => s + q.r * (q.r + (q.ry ?? q.r)), 0); let k = 0;
  for (const q of puffs) {
    q.ph = r(); q.hue = 0.2 + 0.6 * r(); q.flex ??= 0.5; const ry = q.ry ?? q.r; if (o.core !== 0) lump(g, q, o.core ?? 0.62, false, r, shade, { ao: 0.45, rag: 0, rough: 0.12 });
    const n = Math.round((o.cards * q.r * (q.r + ry)) / tot);
    for (let i = 0; i < n; i++) { let d, c, tries = 0; do { d = dirOf(r); const R = 0.60 + 0.40 * Math.sqrt(r()); c = [q.x + d[0] * q.r * R, q.y + d[1] * ry * R, q.z + d[2] * q.r * R]; } while (++tries < 7 && ((d[1] < -0.55 && r() < 0.7) || puffs.some((p) => p !== q && Math.hypot((c[0] - p.x) / p.r, (c[1] - p.y) / (p.ry ?? p.r), (c[2] - p.z) / p.r) < 0.62)));
      const w = o.size * (0.78 + 0.5 * r()), e = dirOf(r), f = o.flat ?? 0, pn = nrm(d[0] * 0.75 + e[0] * 0.8, d[1] * 0.75 + e[1] * 0.8 + f * 2.2, d[2] * 0.75 + e[2] * 0.8), hang = o.hang ?? 0; const up = nrm(d[0] * 0.5 + e[2] * (1 - hang) * 0.8, 0.35 - hang * 1.9 + e[0] * 0.5 * (1 - hang), d[2] * 0.5 + e[1] * (1 - hang) * 0.8);
      card(g, c, pn, hang ? [-up[0], -up[1], -up[2]] : up, w, w * (o.tall ?? 1), o.pic, clamp(q.hue + (r() - 0.5) * 0.7), q.flex * (0.8 + 0.5 * r()), q.ph + 0.15 * r(), shade, q, k++ & 1); }
    lump(m, q, (o.midSize ?? 0.98) * 1.13, puffs.length < 4, r, shade, { rag: o.rag ?? 0.85, rough: 0.16 });
  }
  return shade;
}
// Puffs spread through the shell of an ellipsoid (an even spiral, shaken)
function shell(r, n, C, pr, o = {}) { const out = [], off = r() * TAU; for (let i = 0; i < n; i++) { const y = lerp(o.lo ?? -0.55, o.hi ?? 0.9, n > 1 ? i / (n - 1) : 0.5), a = off + i * 2.39996 + r.gauss() * 0.16, s = Math.sqrt(Math.max(0, 1 - y * y)), k = (o.at ?? 0.60) * (0.9 + 0.2 * r()), q = lerp(pr[0], pr[1], r()); out.push({ x: C.x + Math.cos(a) * s * C.rx * k, y: C.y + y * C.ry * k, z: C.z + Math.sin(a) * s * C.rx * k, r: q, ry: q * (o.sq ?? 0.86), flex: 0.35 + 0.45 * s }); } return out; }
// A limb that leaves the trunk, rises, and reaches for its puff
function limb(g, m, r, a, b, r0, r1, o = {}) { const h = o.rise ?? 0.35, mx = lerp(a[0], b[0], 0.45) + r.gauss() * 0.12, my = lerp(a[1], b[1], 0.45 + h * 0.4) , mz = lerp(a[2], b[2], 0.45) + r.gauss() * 0.12; tube(g, [[...a, r0], [mx, my, mz, lerp(r0, r1, 0.45)], [...b, r1]], o.sides ?? 4, { f0: 0.05, f1: o.flex ?? 0.4, ph: o.ph ?? 0, ao: 0.6 }); if (m && o.mid) tube(m, [[...a, r0], [mx, my, mz, lerp(r0, r1, 0.45)], [...b, r1]].slice(o.mid > 1 ? 0 : 0), 3, { f0: 0.05, f1: o.flex ?? 0.4, ph: o.ph ?? 0, ao: 0.6 }); }
// A turned body (cypress, poplar, clipped yew): radius(t) over height, with lumps
function spindle(g, r, y0, y1, rad, sides, rings, o = {}) { const base = g.c, ph = r() * 9; for (let j = 0; j <= rings; j++) { const t = j / rings, y = lerp(y0, y1, t), R = rad(t), dR = (rad(Math.min(1, t + 0.03)) - rad(Math.max(0, t - 0.03))) / (0.06 * (y1 - y0)); for (let i = 0; i <= sides; i++) { const a = (i / sides) * TAU, w = 1 + (o.rough ?? 0.1) * Math.sin(a * 3 + ph + j * 1.7) * Math.cos(a * 2 + j * 2.3), n = nrm(Math.cos(a), -dR * 0.8 + 0.12, Math.sin(a)); g.v(Math.cos(a) * R * w, y, Math.sin(a) * R * w, n, (o.ao ?? 1) * (0.55 + 0.45 * smooth(0, 0.35, t)), n[0], n[1], n[2], 0.5, (o.flex ?? 0.15) * t, 0.3, BLOB, o.rag ?? 0.6); } } for (let j = 0; j < rings; j++) for (let i = 0; i < sides; i++) { const k = base + j * (sides + 1) + i; g.i.push(k, k + sides + 1, k + 1, k + 1, k + sides + 1, k + sides + 2); } }

// ------------------------------------------------------------------------------------------------ the trees themselves, in metres
const trunk = (g, m, h, r0, r1, o = {}) => { const lx = o.lean?.[0] ?? 0, lz = o.lean?.[1] ?? 0, at = (t) => [lx * t * t * h, lerp(-0.7, h, t), lz * t * t * h, lerp(r0, r1, Math.pow(t, 0.8)) * (1 + (o.flare ?? 0.7) * Math.exp(-t * h / 0.55))]; const N = o.seg ?? 4, ts = [0, 0.7 / (h + 0.7) + 0.02]; for (let i = 1; i <= N; i++) ts.push(lerp(ts[1], 1, i / N)); tube(g, ts.map(at), o.sides ?? 8, { flute: o.flute, ribs: o.ribs, twist: o.twist, f1: 0, ao: 0.85 }); tube(m, [at(0.02), at(0.5), at(1)], o.mids ?? 5, { ao: 0.75 }); return at(1); };
function broad(g, m, r, o) {
  const C = { x: (o.lean?.[0] ?? 0) * o.trunk, y: o.cy, z: (o.lean?.[1] ?? 0) * o.trunk, rx: o.rx, ry: o.ry }, top = trunk(g, m, o.trunk + (o.lead ?? 0.35) * o.ry, o.r, o.r * (o.tip ?? 0.42), o); const puffs = o.puffs || shell(r, o.n, C, o.pr, o);
  const y0 = o.trunk * (o.fork ?? 0.82); for (const q of puffs) { if (o.limbs === 0) break; const t = clamp(0.2 + 0.8 * (q.y - C.y + o.ry) / (2 * o.ry)), y = lerp(y0, top[1] * 0.96, t * 0.8), f = y / top[1]; limb(g, m, r, [top[0] * f * f, y, top[2] * f * f], [lerp(C.x, q.x, 0.86), q.y - (q.ry ?? q.r) * 0.25, lerp(C.z, q.z, 0.86)], o.r * (o.lr ?? 0.42), o.r * 0.12, { flex: q.flex, rise: o.rise, mid: o.midLimbs }); }
  crown(g, m, r, puffs, C, o);
}
const BUILD = {
  oak(g, m, r, v) { broad(g, m, r, { trunk: 3.0, r: 0.50, cy: 7.9, rx: 6.4, ry: 4.7, n: v ? 8 : 9, pr: [2.5, 3.3], cards: 305, size: 2.2, pic: 0, lean: [r.gauss() * 0.04, r.gauss() * 0.04] }); },
  maple(g, m, r, v) { broad(g, m, r, { trunk: 2.5, r: 0.28, cy: 6.6, rx: 4.3, ry: 4.5, n: 8, pr: [1.9, 2.4], cards: 320, size: 1.75, pic: 7, sq: 0.95, lo: -0.7 }); },
  plane(g, m, r, v) { broad(g, m, r, { trunk: 5.2, r: 0.45, cy: 10.9, rx: 5.8, ry: 5.9, n: 9, pr: [2.4, 3.1], cards: 330, size: 2.25, pic: 7, sq: 0.9, flare: 0.4, lo: -0.75 }); },
  birch(g, m, r, v) { const puffs = []; for (let i = 0; i < 9; i++) { const t = i / 8, a = i * 2.4 + r(), R = lerp(1.75, 0.35, Math.pow(t, 1.4)) * (0.75 + 0.4 * r()); puffs.push({ x: Math.cos(a) * R, y: lerp(4.4, 13.0, t), z: Math.sin(a) * R, r: lerp(1.65, 0.85, t) * (0.9 + 0.2 * r()), ry: lerp(1.7, 1.15, t), flex: 0.8 }); } broad(g, m, r, { trunk: 11.2, r: 0.17, tip: 0.2, lead: 0, cy: 8.6, rx: 2.9, ry: 5.4, puffs, cards: 235, size: 1.45, tall: 1.25, pic: 12, hang: 0.55, core: 0.45, flare: 0.35, fork: 0.28, lr: 0.3, rise: 0.8, seg: 5, sides: 6, rag: 1.0, lean: [r.gauss() * 0.03, r.gauss() * 0.03] }); },
  cherry(g, m, r, v) { broad(g, m, r, { trunk: 1.35, r: 0.25, cy: 4.2, rx: 4.1, ry: 2.2, n: 9, pr: [1.25, 1.7], lo: -0.35, hi: 0.95, at: 0.70, cards: 265, size: 1.35, pic: 6, sq: 0.72, lr: 0.55, rise: 0.7, midLimbs: 1, lead: 0.1, lean: [r.gauss() * 0.10, r.gauss() * 0.10], core: 0.6 }); },
  olive(g, m, r, v) { broad(g, m, r, { trunk: 1.3, r: 0.36, cy: 3.7, rx: 2.9, ry: 2.0, n: 8, pr: [0.95, 1.35], lo: -0.6, at: 0.74, cards: 250, size: 1.05, pic: 10, sq: 0.85, lr: 0.5, rise: 0.6, flute: 0.2, ribs: 4, twist: 0.5, midLimbs: 1, lead: 0.15, lean: [r.gauss() * 0.16, r.gauss() * 0.16], core: 0.5, rag: 1 }); },
  jungle(g, m, r, v) { const C = [0, 1, 2, 3, 4, 5, 6, 7]; const puffs = C.map((i) => { const a = i * 2.4 + r(), R = i < 1 ? 0 : lerp(3.2, 6.2, i / 7); return { x: Math.cos(a) * R, y: 22.3 - R * 0.28 + r.gauss() * 0.7, z: Math.sin(a) * R, r: lerp(3.6, 2.6, i / 7), ry: lerp(2.5, 1.7, i / 7), flex: 0.5 }; }); if (v) puffs.push({ x: 3.0, y: 15.2, z: -1.2, r: 1.9, ry: 1.4, flex: 0.5 }); broad(g, m, r, { trunk: 18, r: 0.55, tip: 0.6, lead: 0.2, cy: 21.2, rx: 8.0, ry: 4.4, puffs, cards: 240, size: 2.7, pic: 8, flare: 2.6, flute: 0.55, ribs: 5, sides: 10, fork: 0.86, rise: 0.4, midLimbs: 0 }); for (let i = 0; i < 5; i++) { const a = r() * TAU, R = 1.5 + 4 * r(), y = 19 + r() * 1.5, d = 5 + 9 * r(); tube(g, [[Math.cos(a) * R, y, Math.sin(a) * R, 0.05], [Math.cos(a) * R * 1.02, y - d * 0.5, Math.sin(a) * R, 0.04], [Math.cos(a + 0.1) * R, y - d, Math.sin(a + 0.1) * R, 0.03]], 3, { f0: 0.4, f1: 1.1, ph: r() }); } },
  acacia(g, m, r, v) { // two or three stems opening like a hand under a flat roof
    const n = v ? 3 : 2, stems = []; for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r(), b = [Math.cos(a) * 1.5, 4.6 + r() * 0.5, Math.sin(a) * 1.5]; tube(g, [[Math.cos(a) * 0.1, -0.5, Math.sin(a) * 0.1, 0.30], [Math.cos(a) * 0.35, 1.6, Math.sin(a) * 0.35, 0.22], [b[0] * 0.65, 3.3, b[2] * 0.65, 0.18], [...b, 0.15]], 6, { f1: 0.1 }); tube(m, [[0, -0.5, 0, 0.30], [b[0] * 0.4, 2.2, b[2] * 0.4, 0.2], [...b, 0.15]], 4, { f1: 0.1 }); stems.push(b); }
    const puffs = []; for (let i = 0; i < 10; i++) { const a = i * 2.4 + r() * 0.4, R = i ? lerp(1.9, 4.9, Math.sqrt(i / 9)) : 0; puffs.push({ x: Math.cos(a) * R, y: 7.3 - R * 0.10 + r.gauss() * 0.16, z: Math.sin(a) * R, r: lerp(1.9, 1.45, i / 9), ry: 0.52 + 0.14 * r(), flex: 0.5 }); }
    for (const q of puffs) { let b = stems[0]; for (const s of stems) if (Math.hypot(s[0] - q.x, s[2] - q.z) < Math.hypot(b[0] - q.x, b[2] - q.z)) b = s; limb(g, m, r, b, [q.x * 0.9, q.y - 0.25, q.z * 0.9], 0.11, 0.035, { flex: 0.5, rise: 0.1, mid: q.r > 1.6 ? 1 : 0 }); } crown(g, m, r, puffs, { x: 0, y: 6.9, z: 0, rx: 6.0, ry: 1.3 }, { cards: 340, size: 1.3, pic: 9, flat: 0.8, core: 0.45, rag: 0.9, midSize: 1.0 }); },
  stonepine(g, m, r, v) { const puffs = []; for (let i = 0; i < 10; i++) { const a = i * 2.4 + r() * 0.4, R = i ? lerp(1.6, 4.1, Math.sqrt(i / 9)) : 0; puffs.push({ x: Math.cos(a) * R, y: 12.0 - R * R * 0.085 + r.gauss() * 0.15, z: Math.sin(a) * R, r: lerp(2.0, 1.55, i / 9), ry: 1.15, flex: 0.4 }); } broad(g, m, r, { trunk: 9.0, r: 0.34, tip: 0.6, lead: 0.3, cy: 11.2, rx: 5.3, ry: 2.4, puffs, cards: 260, size: 1.6, pic: 13, fork: 0.80, rise: 0.15, midLimbs: 0, flare: 0.4, lr: 0.4, lean: [r.gauss() * 0.05, r.gauss() * 0.05], flat: 0.25 }); },
  baobab(g, m, r, v) { const prof = [[-0.8, 3.1], [0.6, 2.65], [3, 2.45], [6, 2.5], [8.6, 2.0], [10.4, 1.15]]; tube(g, prof.map(([y, q]) => [0, y, 0, q]), 12, { flute: 0.10, ribs: 6, ao: 0.9 }); tube(m, prof.filter((_, i) => i !== 1 && i !== 3).map(([y, q]) => [0, y, 0, q]), 7, { ao: 0.85 });
    const puffs = []; for (let i = 0; i < 9; i++) { const a = i * 2.4 + r() * 0.5, R = i ? 3.0 + 3.2 * r() : 0.6, y = 13.2 + 2.2 * r() - R * 0.22; const q = { x: Math.cos(a) * R, y, z: Math.sin(a) * R, r: 1.45 + 0.45 * r(), ry: 0.85, flex: 0.4 }; puffs.push(q); limb(g, m, r, [Math.cos(a) * 0.9, 9.2 + r(), Math.sin(a) * 0.9], [q.x * 0.95, q.y - 0.2, q.z * 0.95], 0.62, 0.08, { sides: 5, flex: 0.3, rise: 0.2, mid: i < 7 ? 1 : 0 }); } crown(g, m, r, puffs, { x: 0, y: 12.8, z: 0, rx: 7.0, ry: 2.8 }, { cards: 175, size: 1.5, pic: 8, core: 0.35, rag: 1 }); },
  willow(g, m, r, v) { const C = { x: 0, y: 6.4, z: 0, rx: 5.2, ry: 4.2 }, puffs = shell(r, 8, { ...C, y: 7.2 }, [1.8, 2.4], { lo: -0.1, hi: 0.95, sq: 0.8, at: 0.6 }); broad(g, m, r, { trunk: 2.6, r: 0.48, cy: C.y, rx: C.rx, ry: C.ry, puffs, cards: 110, size: 1.8, pic: 10, rise: 0.6, midLimbs: 0, midSize: 0.95 });
    const sh = (x, y, z) => { const n = nrm(x, 0.35 + 0.08 * (y - 6), z); n[3] = 0.55 + 0.45 * smooth(2, 7, y); return n; }; for (let i = 0; i < 120; i++) { const a = i * 2.39996, R = 2.6 + 2.5 * Math.sqrt(r()), h = 3.4 + 2.6 * r(), y = 8.3 - 0.11 * R * R * 0.9 - h / 2 + 0.7 * r(); const n = nrm(Math.cos(a) + r.gauss() * 0.5, 0.1, Math.sin(a) + r.gauss() * 0.5); card(g, [Math.cos(a) * R, Math.max(y, h / 2 + 0.4), Math.sin(a) * R], n, [0, 1, 0], 1.7, h, 11, r(), 1.3, r(), sh, null, i & 1); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, q = { x: Math.cos(a) * 3.5, y: 4.7, z: Math.sin(a) * 3.5, r: 1.75, ry: 3.3, flex: 0.9, ph: r(), hue: r() }; lump(m, q, 0.95, false, r, (x, y, z) => sh(x, y, z), { rag: 0.95 }); } },
  pine(g, m, r, v) { // whorls of boughs, each a roof of needles sagging from its rib
    const H = 16.5, R = v ? 3.3 : 3.9; trunk(g, m, H * 0.97, 0.26, 0.03, { seg: 4, sides: 6, mids: 4, flare: 0.4 }); const W = 14, low = v ? 0.12 : 0.07, rad = (t) => R * Math.pow(1 - t, 0.82) * (0.72 + 0.28 * smooth(0, 0.16, t)) + 0.18;
    for (let k = 0; k < W; k++) { const t = k / W, y = H * lerp(low, 0.955, Math.pow(t, 0.92)), n = Math.round(lerp(8.4, 4.4, t)), off = r() * TAU; for (let i = 0; i < n; i++) { const a = off + (i / n) * TAU + r.gauss() * 0.12, L = rad(t) * (0.86 + 0.3 * r()), w = L * 0.74 + 0.62, drop = lerp(0.50, 0.16, t) * L, ca = Math.cos(a), sa = Math.sin(a), hue = r(), ph = r(), b = g.c; for (let s = 0; s <= 2; s++) { const q = s / 2, d = 0.06 + q * L, yy = y + 0.10 * L * q - drop * q * q * 1.35, sw = 0.5 * w; for (const e of [-1, 0, 1]) { const nn = nrm(ca * 0.62 - sa * e * 0.45, 0.62, sa * 0.62 + ca * e * 0.45); g.v(ca * d - sa * e * sw, yy - Math.abs(e) * sw * (0.50 + 0.25 * q), sa * d + ca * e * sw, nn, lerp(0.52, 1, Math.pow(q, 0.8)) * lerp(0.86, 1, t), 0.5 + e * 0.5, q, 2, hue, 0.15 + 0.5 * q, ph, CARD); } } for (let s = 0; s < 2; s++) for (let e = 0; e < 2; e++) { const j = b + s * 3 + e; g.i.push(j, j + 3, j + 1, j + 1, j + 3, j + 4); } } }
    spindle(g, r, H * low, H * 0.97, (t) => rad(t) * 0.30, 6, 3, { ao: 0.42, rag: 0, flex: 0 });
    const skirts = 6; for (let k = 0; k < skirts; k++) { const t = k / skirts, y = H * lerp(low, 0.94, Math.pow(t, 0.94)), yt = Math.min(H, y + H * 0.26 * (1 - t * 0.35)), n = 9, q = rad(t) * 1.02, c = g === m ? 0 : m.v(0, yt, 0, [0, 1, 0], 0.5, 0, 0, 0, 0.4, 0.1, 0, BLOB, 0), off = r(), b = m.c; for (let i = 0; i <= n; i++) { const a = off + (i / n) * TAU, z = i & 1 ? 0.80 : 1.10; m.v(Math.cos(a) * q * z, y - q * (i & 1 ? 0.02 : 0.20), Math.sin(a) * q * z, nrm(Math.cos(a) * 0.75, 0.55, Math.sin(a) * 0.75), lerp(0.80, 1, t), Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8, 0.5, 0.3, 0, BLOB, 0.35); } for (let i = 0; i < n; i++) m.i.push(c, b + i + 1, b + i); } },
  cypress(g, m, r, v) { const H = v ? 13.5 : 15.5, R = v ? 1.15 : 1.0, rad = (t) => R * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(0.05 + 0.945 * t, 0.66))), 0.75) + 0.04; trunk(g, m, 1.4, 0.2, 0.16, { seg: 1, sides: 6, mids: 4, flare: 0.3 }); spindle(g, r, 0.45, H * 0.985, (t) => rad(t) * 0.80, 8, 7, { ao: 0.55, rag: 0, rough: 0.12 });
    const sh = (x, y, z) => { const n = nrm(x / R, 0.16, z / R); n[3] = (0.62 + 0.38 * smooth(0.55, 1.0, Math.hypot(x, z) / Math.max(rad(clamp(y / H)), 0.1))) * (0.65 + 0.35 * smooth(0, 4, y)); return n; }; for (let i = 0; i < 225; i++) { const t = Math.pow((i + 0.5) / 225, 0.92), a = i * 2.39996, q = rad(t) * (0.84 + 0.2 * r()), y = lerp(0.5, H - 0.6, t), h = 1.9 + 0.8 * r(), n = nrm(Math.cos(a) + r.gauss() * 0.4, 0.12, Math.sin(a) + r.gauss() * 0.4); card(g, [Math.cos(a) * q, y + 0.2, Math.sin(a) * q], n, [Math.cos(a) * 0.16, 1, Math.sin(a) * 0.16], 0.92, h * (1 - 0.35 * t), 3, r(), 0.1 + 0.3 * t, r(), sh, null, i & 1); } spindle(m, r, 0.3, H, (t) => rad(t) * 1.06, 8, 8, { rag: 0.55, rough: 0.16 }); },
  poplar(g, m, r, v) { const H = v ? 19 : 21.5, R = 1.75, rad = (t) => R * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(0.06 + 0.93 * t, 0.74))), 0.7) + 0.05; trunk(g, m, 4, 0.30, 0.22, { seg: 2, sides: 7, mids: 4, flare: 0.5 }); spindle(g, r, 2.0, H * 0.97, (t) => rad(t) * 0.66, 8, 7, { ao: 0.5, rag: 0, rough: 0.2 });
    const sh = (x, y, z) => { const n = nrm(x / R + 0.5 * Math.sin(y * 1.9 + 3 * Math.atan2(z, x)), 0.22, z / R); n[3] = (0.55 + 0.45 * smooth(0.5, 1.0, Math.hypot(x, z) / Math.max(rad(clamp((y - 1.8) / (H - 1.8))), 0.1))) * (0.7 + 0.3 * smooth(1, 6, y)); return n; }; for (let i = 0; i < 270; i++) { const t = (i + 0.5) / 270, a = i * 2.39996, q = rad(t) * (0.72 + 0.36 * r()), y = lerp(2.2, H - 0.8, t), n = nrm(Math.cos(a) + r.gauss() * 0.5, 0.15, Math.sin(a) + r.gauss() * 0.5); card(g, [Math.cos(a) * q, y, Math.sin(a) * q], n, [Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35], 1.5, (2.3 + 0.8 * r()) * (1 - 0.3 * t), 12, r(), 0.2 + 0.6 * t, r(), sh, null, i & 1); } spindle(m, r, 1.8, H, (t) => rad(t) * 1.04, 9, 9, { rag: 0.85, rough: 0.28 }); },
  palm(g, m, r, v) { const H = v ? 11.5 : 14, lx = v ? 2.1 : 0.9, at = (t) => [lx * t * t, lerp(-0.6, H, t), 0.5 * Math.sin(t * 2.4) * (v ? 1 : 0.5), lerp(0.25, 0.16, t) * (1 + 0.9 * Math.exp(-t * H / 0.5))]; tube(g, [0, 0.06, 0.2, 0.4, 0.6, 0.8, 1].map(at), 7, { f1: 0 }); tube(m, [0.02, 0.5, 1].map(at), 4, {}); const [tx, , tz] = at(1), ty = H;
    const frond = (to, a, L, el, sag, w, seg, hue, ph) => { const ca = Math.cos(a), sa = Math.sin(a), b = to.c; let x = 0, y = 0, e = el; for (let s = 0; s <= seg; s++) { const q = s / seg; for (const k of [-1, 0, 1]) { const ww = w * 0.5; to.v(tx + ca * (0.12 + x) - sa * k * ww, ty + 0.05 + y - Math.abs(k) * ww * 0.75, tz + sa * (0.12 + x) + ca * k * ww, nrm(ca * 0.35 - sa * k * 0.4 - ca * Math.sin(e) * 0.5, 0.8, sa * 0.35 + ca * k * 0.4 - sa * Math.sin(e) * 0.5), lerp(0.5, 1, smooth(0, 0.4, q)) * (el < 0 ? 0.7 : 1), 0.5 + k * 0.5, q, 4, hue, 0.3 + 1.1 * q, ph, CARD); } x += Math.cos(e) * L / seg; y += Math.sin(e) * L / seg; e -= sag / seg; } for (let s = 0; s < seg; s++) for (let k = 0; k < 2; k++) { const j = b + s * 3 + k; to.i.push(j, j + 3, j + 1, j + 1, j + 3, j + 4); } };
    const n = 30; for (let i = 0; i < n; i++) { const q = i / n, a = i * 2.39996 + r() * 0.2, el = lerp(1.25, -0.55, Math.pow(q, 0.9)); frond(g, a, 4.3 * (0.86 + 0.25 * r()), el, lerp(1.55, 1.1, q), 1.25, 4, q * 0.8 + 0.2 * r(), r()); if (i % 2 === 0) frond(m, a, 4.5, el, lerp(1.55, 1.1, q), 1.55, 3, q * 0.8, r()); } const sh = (x, y, z) => { const k = nrm(x - tx, y - ty + 0.4, z - tz); k[3] = 0.5; return k; }; lump(g, { x: tx, y: ty - 0.15, z: tz, r: 0.42, ry: 0.5, flex: 0, ph: 0 }, 1, false, r, sh, { rag: 0 }); },
  bamboo(g, m, r, v) { const n = 17, tops = []; for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), R = 0.16 + 0.95 * Math.sqrt(i / n), H = lerp(11.5, 7, r() * 0.8), out = 0.5 + 1.5 * r(), ca = Math.cos(a), sa = Math.sin(a), pt = (t, rr) => [ca * (R + out * t * t * 1.15), H * (t - 0.10 * t * t * t), sa * (R + out * t * t * 1.15), rr]; tube(g, [pt(-0.04, 0.055), pt(0.4, 0.05), pt(0.75, 0.035), pt(1, 0.012)], 3, { f0: 0, f1: 1.4, ph: i / n, ao: 0.75, hue: r() }); if (i % 3 === 0) tube(m, [pt(-0.04, 0.07), pt(0.5, 0.06), pt(1, 0.03)], 3, { f1: 1.4, ph: i / n, hue: r() }); tops.push([pt, H, i / n]); }
    const sh = (x, y, z) => { const k = nrm(x / 2.2, 0.35 + (y - 6) * 0.06, z / 2.2); k[3] = (0.45 + 0.55 * smooth(0.3, 2.2, Math.hypot(x, z))) * (0.7 + 0.3 * smooth(3, 8, y)); return k; }; for (let i = 0; i < 260; i++) { const [pt, , ph] = tops[i % n], t = 0.34 + 0.66 * Math.pow(r(), 0.8), p = pt(t, 0), a = r() * TAU, q = 0.5 * r(), e = dirOf(r); card(g, [p[0] + Math.cos(a) * q, p[1] - 0.35, p[2] + Math.sin(a) * q], nrm(Math.cos(a) + e[0] * 0.5, 0.35, Math.sin(a) + e[2] * 0.5), [Math.cos(a) * -0.35, 1, Math.sin(a) * -0.35], 1.05, 1.25, 5, r(), 0.5 + t, ph, sh, null, i & 1); }
    for (let i = 0; i < 7; i++) { const a = i * 2.4, R = i ? 1.25 : 0, t = i / 6; lump(m, { x: Math.cos(a) * R, y: lerp(4.4, 8.6, t), z: Math.sin(a) * R, r: 1.05, ry: 1.9, flex: 0.9, ph: r(), hue: r() }, 1, false, r, sh, { rag: 1.0, rough: 0.2 }); } },
  sapling(g, m, r, v) { broad(g, m, r, { trunk: 1.5, r: 0.035, tip: 0.5, cy: 2.35, rx: 0.75, ry: 0.95, n: 4, pr: [0.42, 0.56], cards: 95, size: 0.55, pic: 12, sq: 1.1, lr: 0.5, core: 0.4, sides: 5, seg: 2, mids: 3, flare: 0.2, rag: 1 }); for (const s of [-1]) tube(g, [[0.16 * s, -0.2, 0.05, 0.028], [0.16 * s, 1.35, 0.05, 0.026]], 4, { hue: 0.9 }); },
  shrub(g, m, r, v) { const puffs = []; for (let i = 0; i < (v ? 4 : 3); i++) { const a = i * 2.4 + r(), R = i ? 0.55 : 0; puffs.push({ x: Math.cos(a) * R, y: 0.62 + (i ? -0.12 : 0.1), z: Math.sin(a) * R, r: 0.62 + 0.2 * r(), ry: 0.6, flex: 0.2 }); } crown(g, m, r, puffs, { x: 0, y: 0.45, z: 0, rx: 1.2, ry: 0.95 }, { cards: 105, size: 0.62, pic: 14, core: 0.66, rag: 0.9 }); },
  topiary(g, m, r, v) { trunk(g, m, v ? 0.5 : 1.1, 0.05, 0.05, { seg: 1, sides: 5, mids: 3, flare: 0.2 }); const prof = v ? [[0.12, 2.3, (t) => 0.62 * Math.pow(1 - t, 0.9) * (0.75 + 0.25 * smooth(0, 0.06, t)) + 0.01]] : [[0.85, 1.75, (t) => 0.5 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) + 0.005], [1.85, 2.4, (t) => 0.3 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) + 0.005]]; for (const [a, b, f] of prof) { spindle(g, r, a, b, f, 14, 10, { rag: 0.18, rough: 0.02, flex: 0 }); spindle(m, r, a, b, f, 8, 5, { rag: 0.2, rough: 0.02, flex: 0 }); const sh = (x, y, z) => { const n = nrm(x, (y - (a + b) / 2) * (v ? 0.25 : 1), z); n[3] = 0.95; return n; }; for (let i = 0; i < 70; i++) { const t = clamp(0.04 + 0.92 * ((i + 0.5) / 70)), q = i * 2.4, R = f(t); card(g, [Math.cos(q) * R, lerp(a, b, t), Math.sin(q) * R], nrm(Math.cos(q) + r.gauss() * 0.3, (t - 0.5) * (v ? 0.5 : 2), Math.sin(q) + r.gauss() * 0.3), [0, 1, 0.01], 0.2, 0.2, 14, r(), 0, 0, sh, null, i & 1); } } },
  snag(g, m, r, v) { const H = v ? 4.6 : 7.4, lx = r.gauss() * 0.07, lz = r.gauss() * 0.07, at = (t) => [lx * t * H, lerp(-0.5, H, t), lz * t * H, lerp(0.34, 0.17, t) * (1 + 0.5 * Math.exp(-t * H / 0.5))]; tube(g, [0, 0.12, 0.4, 0.75, 1].map(at), 7, { flute: 0.12, ao: 0.85 }); tube(m, [0, 0.5, 1].map(at), 5, {}); const e = at(1); for (let i = 0; i < 4; i++) { const a = r() * TAU, l = 0.4 + 0.9 * r(); tube(g, [[e[0] + Math.cos(a) * 0.09, e[1] - 0.15, e[2] + Math.sin(a) * 0.09, 0.08], [e[0] + Math.cos(a) * 0.16, e[1] + l, e[2] + Math.sin(a) * 0.16, 0.005]], 3, {}); }
    for (let i = 0; i < (v ? 3 : 6); i++) { const t = 0.42 + 0.5 * r(), a = i * 2.4 + r(), b = at(t), L = 0.8 + 1.9 * r(), p = [[b[0], b[1], b[2], 0.10], [b[0] + Math.cos(a) * L * 0.5, b[1] + L * 0.30, b[2] + Math.sin(a) * L * 0.5, 0.065], [b[0] + Math.cos(a + 0.2) * L, b[1] + L * (0.35 + 0.5 * r()), b[2] + Math.sin(a + 0.2) * L, 0.02]]; tube(g, p, 4, { f1: 0.1 }); if (i < 4) tube(m, p, 3, { f1: 0.1 }); if (r() < 0.6) tube(g, [p[1], [p[1][0] + Math.cos(a - 0.9) * 0.7, p[1][1] + 0.5, p[1][2] + Math.sin(a - 0.9) * 0.7, 0.012]], 3, {}); } },
};

// ------------------------------------------------------------------------------------------------ shaders
const arr = (name, rows) => `const vec4 ${name}[${NS}] = vec4[${NS}](${rows.map((a) => `vec4(${a.map((x) => x.toFixed(4)).join(',')})`).join(',')});\n`;
const rgb = (h) => toLinear(hex(h)), green = (h) => { const c = rgb(h), l = c[0] * 0.30 + c[1] * 0.59 + c[2] * 0.11; return c[1] > c[0] ? [lerp(l, c[0], 0.92) * 0.96, lerp(l, c[1], 0.92) * 0.90, lerp(l, c[2], 0.92) * 0.92] : c; };  // less of the paint-box in the greens
const COLORS = arr('LEAF', KINDS.map((k) => [...green(SPEC[k].leaf), SPEC[k].t])) + arr('LEAF2', KINDS.map((k) => [...green(SPEC[k].leaf2), SPEC[k].c])) + arr('BARKC', KINDS.map((k) => [...rgb(SPEC[k].bark), SPEC[k].b]));
// What every tree shader knows about its tree. A: x y z yaw · B: scale, birth, death, kind + 32 variant · C: tint, snow*100 + seed
const TREE = /* glsl */`
in uint iId; uniform highp sampler2D uTrees; uniform mat4 uViewProj; uniform float uNow, uTime, uPass, uLodK; uniform vec3 uCamPos; uniform vec2 uWind; uniform vec4 uBands;
out vec3 vW, vL, vN; out vec4 vT; out vec4 vX; flat out vec4 vS; flat out vec4 vC; flat out vec2 vFade;
vec4 A, B, C; int kind_; float seed_, size_;
float hs(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
bool tree() {
  int i = int(iId); ivec2 q = ivec2((i & 511) * 3, i >> 9); A = texelFetch(uTrees, q, 0); B = texelFetch(uTrees, q + ivec2(1, 0), 0); C = texelFetch(uTrees, q + ivec2(2, 0), 0); kind_ = int(B.w + 0.5) & 31; seed_ = fract(C.w);
  float g = clamp((uNow - B.y) / ${GROW}, 0.0, 1.0), f = clamp((uNow - B.z) / ${FELL}, 0.0, 1.0); size_ = B.x * (1.0 - pow(1.0 - g, 2.2)) * (1.0 - smoothstep(0.45, 1.0, f));
  float sw = floor(C.w); vS = vec4(float(kind_), seed_, max(mod(sw, 100.0) * 0.0101, step(100.0, sw) * 0.86 * smoothstep(0.048 + 0.02 * seed_, 0.085, uNow) * (1.0 - smoothstep(0.165 + 0.03 * seed_, 0.215, uNow))), A.y); vC = vec4(C.rgb, B.x); vFade = vec2(1.0, 0.0); fell = f * f * 1.35; return size_ > 0.002;
}
void gone() { gl_Position = vec4(0.0, 0.0, -3.0, 1.0); vW = vL = vec3(0); vN = vec3(0, 1, 0); vT = vX = vec4(0); }
// how far along each handover this tree is: the same sum the CPU uses to choose
void handover(float lo, float hi, float H) { float d = distance(A.xyz + vec3(0.0, H * B.x * 0.5, 0.0), uCamPos) * uLodK / pow(H * B.x * 0.1, 0.7) * (0.92 + 0.16 * hs(seed_ * 91.0)); vFade = vec2(lo > 0.0 ? smoothstep(lo * ${BAND}, lo, d) : 1.0, smoothstep(hi * ${BAND}, hi, d)); }
void setDown(vec3 p, vec3 n) {
  float c = cos(A.w), s = sin(A.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); p = R * p; n = R * n; vL = p + seed_ * 37.0;
  if (fell > 0.0) { float a = seed_ * 50.0; vec2 d = vec2(cos(a), sin(a)); float cf = cos(fell), sf = sin(fell); float al = dot(p.xz, d); vec2 side = p.xz - d * al; p = vec3(d.x * (al * cf + p.y * sf) + side.x, p.y * cf - al * sf, d.y * (al * cf + p.y * sf) + side.y); float an = dot(n.xz, d); side = n.xz - d * an; n = vec3(d.x * (an * cf + n.y * sf) + side.x, n.y * cf - an * sf, d.y * (an * cf + n.y * sf) + side.y); }
  vW = A.xyz + p; vN = n; gl_Position = uViewProj * vec4(vW, 1.0);
}
`.replace('float seed_, size_;', 'float seed_, size_, fell;');
const SWAY = /* glsl */`
vec3 sway(vec3 w, float y, float H, float flex, float ph, float kind, float k) {
  float g = 0.55 + 0.45 * sin(uTime * 0.55 - dot(A.xz, uWind) * 0.021 + 1.7 * sin(A.x * 0.006 + A.z * 0.009)); float b = y / H; vec2 d = uWind * g * H * 0.016 * b * b * (1.0 + 0.45 * sin(uTime * 1.15 + seed_ * 30.0));
  vec3 o = vec3(d.x, 0.0, d.y); float a = uTime * 1.7 + ph * 6.2831 + seed_ * 40.0; o += vec3(uWind.x, 0.35, uWind.y) * flex * g * 0.10 * k * vec3(sin(a), cos(a * 1.31), sin(a * 0.83 + 1.0)); if (kind == 1.0) o += vec3(sin(uTime * 5.3 + w.y * 3.1 + ph * 50.0), sin(uTime * 6.1 + w.x * 2.7), cos(uTime * 4.7 + w.z * 3.3)) * 0.022 * g * k; return o;
}`;
const dims = (T) => arr('DIM', T.map((t) => [t.H, t.base, 0, 0]));
const VS = (T, near) => COLORS + dims(T) + TREE + SWAY + /* glsl */`
in vec3 position; in vec4 nrm, tex, aux;
void main() { if (!tree()) { gone(); return; } float H = DIM[kind_].x; handover(${near ? '0.0, uBands.x' : 'uBands.x, uBands.y'}, H); if (uPass < 0.5 && (vFade.x <= 0.0 || vFade.y >= 1.0)) { gone(); return; }
  float st = 0.90 + 0.20 * hs(seed_ * 17.0); vec3 sc = vec3(size_ * (2.0 - st), size_ * st, size_ * (2.0 - st)); vec3 p = position * sc; vT = tex; if (aux.z > 1.5) { float c = cos(A.w), q = sin(A.w); vT.xyz = vec3(c * tex.x + q * tex.z, tex.y, c * tex.z - q * tex.x); } vX = vec4(nrm.w, aux.z, aux.w, position.y / H);
  setDown(p, normalize(nrm.xyz)); if (fell <= 0.0) { vW += sway(p, max(position.y, 0.0) * size_, H * size_, aux.x, aux.y, aux.z, size_); gl_Position = uViewProj * vec4(vW, 1.0); } }`;
// The far tree: position = (cos, ring, sin) on an outline every species supplies
const FAR_VS = (T, last) => COLORS + dims(T) + arr('FA', T.map((t) => [t.yb, t.y1, t.r1, t.y2])) + arr('FB', T.map((t) => [t.r2, t.yt, t.tr, t.H])) + TREE + /* glsl */`
in vec3 position;
void main() { if (!tree()) { gone(); return; } vec4 a = FA[kind_], b = FB[kind_]; handover(${last ? 'uBands.z, uBands.w' : 'uBands.y, uBands.z'}, b.w); if (uPass < 0.5 && (vFade.x <= 0.0 || vFade.y >= 1.0)) { gone(); return; }
  float ring = position.y, ang = position.x * 3.0 + position.z * 5.0; vec3 p, n; float ao, k = 0.86 + 0.28 * hs(seed_ * 71.0 + ang * 3.1 + ring * 1.7); vec2 d = position.xz; float bark = 0.0;
  ${last ? /* glsl */`float rr = max(a.z, b.x) * 1.12, ym = a.z > b.x ? mix(a.y, a.w, 0.25) : mix(a.y, a.w, 0.75); if (ring < 0.5) { p = vec3(0.0, a.x * 0.62, 0.0); n = vec3(0, -0.4, 0); ao = 0.45; } else if (ring < 1.5) { p = vec3(d.x * rr * k, ym, d.y * rr * k); n = vec3(d.x, 0.22, d.y); ao = 0.86; } else { p = vec3(0.0, b.y * 1.02, 0.0); n = vec3(0, 1, 0); ao = 1.0; }`
    : /* glsl */`if (ring < 0.5) { p = vec3(0.0, a.x, 0.0); n = vec3(0, -0.6, 0); ao = 0.42; } else if (ring < 1.5) { p = vec3(d.x * a.z * k, a.y, d.y * a.z * k); n = vec3(d.x, -0.02, d.y); ao = 0.76; } else if (ring < 2.5) { p = vec3(d.x * b.x * k, a.w, d.y * b.x * k); n = vec3(d.x * 0.85, 0.55, d.y * 0.85); ao = 0.98; } else if (ring < 3.5) { p = vec3(0.0, b.y * (0.96 + 0.08 * k), 0.0); n = vec3(0, 1, 0); ao = 1.0; }
  else { vec2 e = normalize(uCamPos.xz - A.xz + 0.01); float ca = cos(A.w), sa = sin(A.w); vec2 s = vec2(-e.y, e.x) * position.x * max(b.z, 0.06); s = vec2(ca * s.x - sa * s.y, sa * s.x + ca * s.y); p = vec3(s.x, ring < 4.5 ? -0.5 : mix(a.x, a.y, 0.5), s.y); n = vec3(s.x * 0.4, 0.3, s.y * 0.4) + vec3(ca * e.x - sa * e.y, 0.0, sa * e.x + ca * e.y) * 0.8; ao = 0.7; bark = 1.0; }`}
  float st = 0.90 + 0.20 * hs(seed_ * 17.0); vT = vec4(0.0, p.y, 0.0, hs(seed_ * 5.0)); vX = vec4(ao, bark > 0.5 ? 0.0 : 2.0, 0.28, p.y / b.w); setDown(p * vec3(size_ * (2.0 - st), size_ * st, size_ * (2.0 - st)), normalize(n)); if (bark < 0.5) vT.xyz = vN; }`;
const FS = 'precision highp sampler2DArray;\n' + NOISE + LIT + GOUT + COLORS + /* glsl */`
in vec3 vW, vL, vN; in vec4 vT; in vec4 vX; flat in vec4 vS; flat in vec4 vC; flat in vec2 vFade; uniform float uPass; uniform sampler2D uAtlas, uClump;
void main() {
  int kind = int(vX.y + 0.5), sp = int(vS.x + 0.5); if (uPass < 0.5) { float d = ign(gl_FragCoord.xy + vec2(41.0, 17.0), uFrame + 23.0); if (d >= vFade.x || d < vFade.y) discard; }
  vec4 t = vec4(0.5); vec3 N = normalize(vN), V = normalize(uPass > 0.5 ? uKeyDir : uCamPos - vW);
  if (kind == 1) { float l = floor(vT.z + 0.5); t = texture(uAtlas, (vec2(mod(l, 4.0), floor(l * 0.25)) + clamp(vT.xy, 0.004, 0.996)) * 0.25); if (t.a < 0.5) discard; }
  else if (kind == 2) { vec3 q = vL / (LEAF2[sp].w * 2.6), w = abs(N); w *= w; t = (texture(uClump, q.zy + 0.31) * w.x + texture(uClump, q.xz) * w.y + texture(uClump, q.xy + 0.67) * w.z) / (w.x + w.y + w.z); vec3 L = normalize(vT.xyz); if (vX.z > 0.0 && abs(dot(L, V)) < vX.z * (1.30 - t.b * 2.2)) discard; }
  if (uPass > 0.5) return;
  float dist = length(uCamPos - vW), px = dist * 0.0011; Surf s;
  if (kind == 0) {
    vec4 b = BARKC[sp]; vec3 c = b.rgb * (0.86 + 0.28 * vT.w); vec2 u = vT.xy; float k = exp(-px * 6.0), k1 = exp(-px * 1.5);
    if (b.w < 0.5) { float f = gnoise(vec2(u.x * 7.0, u.y * 1.3)) + 0.5 * gnoise(vec2(u.x * 17.0, u.y * 3.1)); c *= 0.80 + 0.55 * f * k; N = normalize(N + vec3(f, 0.0, -f) * 0.4 * k); }
    else if (b.w < 1.5) { float f = smoothstep(0.28, 0.5, gnoise(vec2(u.x * 2.2, u.y * 9.0))) * k1, g2 = smoothstep(0.30, 0.55, gnoise(u * vec2(2.5, 1.1) + 7.0)) * k1; c = mix(c, vec3(0.055, 0.045, 0.04), max(f * 0.8, g2 * 0.7)); c = mix(c, vec3(0.08, 0.06, 0.05), smoothstep(0.10, 0.0, vX.w) * 0.6); }
    else if (b.w < 2.5) { float f = gnoise(u * vec2(2.1, 1.3)), g2 = gnoise(u * vec2(3.1, 1.7) + 9.0); c = mix(c, c * vec3(0.52, 0.50, 0.42), smoothstep(0.02, 0.12, f) * k1); c = mix(c, c * vec3(1.25, 1.22, 1.05), smoothstep(0.10, 0.2, g2) * k1); }
    else if (b.w < 3.5) { float f = abs(fract(u.y * 4.3) - 0.5) * 2.0; c *= 0.70 + 0.5 * f * k + 0.15 * (1.0 - k) + 0.25 * gnoise(u * 5.0) * k; }
    else if (b.w < 4.5) { float f = fract(u.y * 2.6 + vT.w); c = mix(c, c * vec3(1.35, 1.15, 0.8), vT.w); c *= 1.0 - 0.45 * smoothstep(0.08, 0.0, abs(f - 0.5)) * k1; }
    else { c *= 0.88 + 0.30 * gnoise(u * vec2(0.9, 0.5)) + 0.18 * gnoise(u * vec2(3.0, 6.0)) * k; }
    s = surf(c, N); s.ao = vX.x; s.rough = 0.92;
  } else {
    vec4 a = LEAF[sp], b = LEAF2[sp]; float far1 = exp(-px * 0.5); float big = gnoise(vL.xz * 0.23 + vL.y * 0.17); vec3 c = mix(a.rgb, b.rgb, sat(vT.w * 0.8 + 0.35 * big + 0.1)) * vC.rgb; float sh = t.b * 2.5;
    c *= (0.12 + 0.88 * sh) * (kind == 1 ? 1.0 : 0.84); c *= 0.70 + 0.30 * vX.x; N = normalize(N + vec3(t.x - 0.5, (t.b - 0.40) * 0.8, t.y - 0.5) * (kind == 1 ? 1.5 : 1.6 * far1)); s = surf(c, N); s.trans = a.w * (kind == 1 ? 1.0 : 0.72); s.ao = pow(vX.x, 0.7) * (0.68 + 0.32 * min(sh, 1.3)); s.rough = 0.78; s.spec = 0.035;
  }
  float sn = vS.z * smoothstep(0.10, 0.62, N.y + 0.35 * (t.b - 0.4)) * (kind == 0 ? 0.5 : 1.0); s.albedo = mix(s.albedo, vec3(0.78, 0.83, 0.90), sn); s.trans *= 1.0 - 0.8 * sn;
  s.ao *= 0.60 + 0.40 * sat((vW.y - vS.w) / 1.2); emitG(vW, s, vS.w);
}`;

// ------------------------------------------------------------------------------------------------ the land's own noise, word for word
// so that a hedgerow tree stands in the hedge the ground shader has painted
const I = Math.imul, uh = (x, y) => { x = (I(x, 1664525) + 1013904223) | 0; y = (I(y, 1664525) + 1013904223) | 0; x = (x + I(y, 1664525)) | 0; y = (y + I(x, 1664525)) | 0; x ^= x >>> 16; y ^= y >>> 16; x = (x + I(y, 1664525)) | 0; y = (y + I(x, 1664525)) | 0; x ^= x >>> 16; return x >>> 0; };
const h12 = (x, y) => (uh(Math.floor(x) + 100000, Math.floor(y) + 100000) >>> 8) / 16777216;
const CS = new Float32Array(8194); for (let i = 0; i <= 4096; i++) { CS[i * 2] = Math.cos((i / 4096) * TAU); CS[i * 2 + 1] = Math.sin((i / 4096) * TAU); }
const gd = (i, j, x, y) => { const k = (uh(i + 100000, j + 100000) >>> 20) * 2; return CS[k] * x + CS[k + 1] * y; };
function gnoise(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10); const p = gd(i, j, a, b), q = gd(i + 1, j, a - 1, b), r = gd(i, j + 1, a, b - 1), s = gd(i + 1, j + 1, a - 1, b - 1); return 1.414 * lerp(lerp(p, q, u), lerp(r, s, u), v); }
function fbmG(x, y, n) { let a = 0.5, s = 0; for (let i = 0; i < n; i++) { s += a * gnoise(x, y); const X = (0.8 * x - 0.6 * y) * 2.03 + 11.7; y = (0.6 * x + 0.8 * y) * 2.03 + 11.7; x = X; a *= 0.5; } return s; }
const CELL = new Float64Array(4);
function cell(x, y) { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j; let d1 = 8, d2 = 8, ci = 0, cj = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const h = uh(i + u + 100000, j + v + 100000), d = Math.hypot(u + (h & 65535) / 65535 - a, v + (h >>> 16) / 65535 - b); if (d < d1) { d2 = d1; d1 = d; ci = i + u; cj = j + v; } else if (d < d2) d2 = d; } const h = uh(ci + 31 + 100000, cj + 31 + 100000); CELL[0] = d1; CELL[1] = d2; CELL[2] = (h & 65535) / 65535; CELL[3] = (h >>> 16) / 65535; return CELL; }
const START = CHAPTERS.map((c) => c.u[0]), NC = CHAPTERS.length;
const chapterIndex = (u) => { for (let i = 1; i < NC; i++) { const e = START[i], w = 0.011 + (i < 4 ? 0.006 : 0); if (u < e - w) return i - 1; if (u < e + w) return i - 1 + smooth(e - w, e + w, u); } return NC - 1; };
const pick = (k, ci) => { const i = ci | 0; return lerp(LAND[i][k], LAND[Math.min(i + 1, NC - 1)][k], ci - i); };
// The field a point lies in: turn, plot size, plot coordinates
function plot(x, z) { const n1 = fbmG(x / 64, z / 64, 4), n4 = fbmG(x / 310 + 31, z / 310 + 31, 3), c = cell(x / 155 + 0.25 * n1, z / 155 + 0.25 * n4), a = c[2], b = c[3], t = Math.floor(a * 6) * 0.5236 + b * 0.2, cs = Math.cos(t), sn = Math.sin(t); return { a, b, cs, sn, zb: (c[1] - c[0]) * 77.5, qx: cs * x + sn * z, qy: -sn * x + cs * z, sx: lerp(19, 36, b), sy: lerp(42, 66, b) }; }
const unplot = (p, qx, qy) => [p.cs * qx - p.sn * qy, p.sn * qx + p.cs * qy];
const cropHash = (p) => { const iy = Math.floor(p.qy / p.sy), ix = Math.floor(p.qx / p.sx) + Math.floor(h12(iy, p.a * 99) * 3); return h12(ix + p.a * 37, iy + p.b * 37); };

// ------------------------------------------------------------------------------------------------ what grows where
const MIX = {
  savanna: { acacia: 60, baobab: 7, shrub: 33 }, tundra: { pine: 46, birch: 24, shrub: 30 }, north: { pine: 58, birch: 34, shrub: 8 }, oakwood: { oak: 56, birch: 12, maple: 8, shrub: 14, pine: 6, olive: 4 },
  med: { cypress: 17, olive: 28, oak: 20, stonepine: 20, shrub: 15 }, nile: { palm: 78, acacia: 6, shrub: 16 }, desert: { shrub: 88, acacia: 8, palm: 4 }, jungle: { jungle: 52, palm: 17, bamboo: 9, shrub: 22 }, east: { cherry: 19, pine: 31, bamboo: 20, maple: 30 },
  temperate: { oak: 42, maple: 20, birch: 14, poplar: 5, shrub: 11, pine: 8 }, park: { plane: 34, maple: 24, oak: 14, birch: 18, shrub: 10 }, coast: { palm: 72, shrub: 28 }, dune: { shrub: 100 }, smoke: { plane: 30, poplar: 26, birch: 16, shrub: 16, oak: 12 }, young: { sapling: 62, birch: 16, maple: 10, shrub: 12 }, terrace: { bamboo: 30, palm: 30, jungle: 22, shrub: 18 }, andes: { shrub: 66, oak: 34 },
};
for (const k in MIX) { const e = Object.entries(MIX[k]), t = e.reduce((s, a) => s + a[1], 0); let c = 0; MIX[k] = e.map(([n, w]) => [K[n], (c += w / t)]); }
const draw = (mix, h) => { const m = MIX[mix]; for (const [k, c] of m) if (h < c) return k; return m[m.length - 1][0]; };
//             fire       walk      seed       rivers    marble  faith        oceans       engine    storm        electric  unbuilt
const WILD = ['savanna', 'tundra', 'oakwood', 'desert', 'med', 'temperate', 'temperate', 'smoke', 'temperate', 'park', 'young'];
const STAND = [0.60, 0.62, 0.92, 0.45, 0.80, 1.0, 0.95, 0.62, 0.62, 0.66, 0.42];     // how close a wood stands
const CLEAR = [0, 0.02, 0.06, 0.14, 0.15, 0.10, 0.13, 0.42, 1, 0.28, 0.40];           // share of woods outside the fields that are cut
// the country round a real place keeps its own trees
const HOME = { firstfire: 'savanna', raft: 'coast', mammothhouse: 'tundra', chauvet: 'north', newgrange: 'oakwood', stonehenge: 'oakwood', olmec: 'jungle', sanchi: 'jungle', persepolis: 'desert', petra: 'desert', babylon: 'nile', alexandria: 'nile', terracotta: 'east', greatwall: 'north', teotihuacan: 'desert', horyuji: 'east', hagiasophia: 'med', domeofrock: 'med', tikal: 'jungle', borobudur: 'jungle', samarra: 'nile', viking: 'north', terraces: 'terrace', zimbabwe: 'savanna', angkor: 'jungle', chartres: 'temperate', lalibela: 'savanna', carcassonne: 'med', djenne: 'savanna', machupicchu: 'andes', forbiddencity: 'east', tenochtitlan: 'oakwood', harbour: 'med', florence: 'med', moai: 'coast', stbasil: 'north', himeji: 'east', taj: 'nile', goree: 'coast', neuschwanstein: 'north', flyer: 'dune', favela: 'jungle', opera: 'park', dishes: 'desert', saturn: 'coast' };
// Three places want more room than their level ground. A wood stands there until the place is begun, then is cut back so that
// it can be seen. cut(kind, metres away, bearing from the front, chance): the rice steps reach 88 m out; the hall looks on water.
const LOW = new Set([K.shrub, K.sapling, K.topiary]), GIANT = new Set([K.jungle, K.poplar, K.plane, K.pine, K.baobab, K.cypress, K.stonepine]);
const ROOM = {
  machupicchu: [80, (k, q, a, h) => !LOW.has(k) || h > 0.4],
  terraces: [260, (k, q, a, h) => (q < 100 ? (k === K.palm ? h > 0.2 : !LOW.has(k) || h > 0.5) : q < 170 ? !LOW.has(k) && k !== K.palm : GIANT.has(k) && Math.abs(a) < 1.65)],
  viking: [96, (k, q, a) => !LOW.has(k) && (q < 52 || Math.abs(a) > 1.45 || Math.abs(a - 0.48) < 1.0)],
};
// The level ground a wonder will stand on is country like any other until the builders come. Deserts keep a few bushes and palms;
// a place that is there from the start, or somebody's home, is left alone.
const SCRUB = new Set(['giza', 'abusimbel', 'petra', 'karnak', 'ur', 'mohenjo', 'samarra']), BARE = new Set(['firstfire', 'lastfire', 'yourhouse', 'chauvet']);
const STONEPINE = new Set(['acropolis', 'colosseum', 'pontdugard', 'hagiasophia', 'florence', 'carcassonne', 'knossos']);

function plant(ctx, dims, Q) {
  const { field, SITES } = ctx, X = [], Y = [], Z = [], S = [], B = [], D = [], KV = [], TR = [], TG = [], TB = [], SN = [], SD = []; const count = { wild: 0, felled: 0, pad: 0, hedge: 0, orchard: 0, river: 0, avenue: 0, garden: 0, snag: 0, isle: 0, built: 0 };
  const occ0 = ctx.occupied, taken = occ0 ? (x, z) => { let m = occ0(x, z); for (let i = 0; i < 4; i++) { const q = occ0(x + (i < 2 ? (i ? 3.2 : -3.2) : 0), z + (i > 1 ? (i > 2 ? 3.2 : -3.2) : 0)); if (q > 0 && (m === 0 || q < m)) m = q; } return m; } : () => 0;
  const rim = new Float32Array(2048); for (let i = 0; i < 2048; i++) rim[i] = rimRadius((i / 2048) * TAU); const inside = (x, z, pad) => { const r = Math.hypot(x, z); return r < 1380 || r < rim[(mod(Math.atan2(z, x), TAU) / TAU * 2048) & 2047] - pad; };
  const sites = SITES.filter((s) => s.r > 0 || s.bridge || s.u > 0).map((s) => ({ x: s.x, z: s.z, r: s.r > 0 ? s.r : s.ridge ? 46 : 30, id: s.id, u: s.u, pad: s.r > 0 && !BARE.has(s.id) }));
  let near = null, nearD = 0; const clearOfSites = (x, z, pad) => { near = null; nearD = 1e9; for (const s of sites) { const dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz, R = s.r + 190; if (d2 > R * R) continue; const d = Math.sqrt(d2) - s.r; if (d < pad) return false; if (d < nearD) { nearD = d; near = s; } } return true; };
  // open country, or level ground not yet built on: there the wood comes down from the middle outwards, all of it between u - 0.010 and u - 0.003
  let pad = null, padEnd = 9; const open = (x, z) => { pad = null; padEnd = 9; if (clearOfSites(x, z, 5)) return true; for (const s of sites) { const q = Math.hypot(x - s.x, z - s.z), R = s.r + 5; if (q >= R) continue; if (!s.pad) return false; const e = s.u - 0.010 + (0.0064 - FELL) * (0.8 * q / R + 0.2 * hash2(x * 8, z * 8, 22)); if (e < padEnd) { padEnd = e; pad = s; } } near = pad; nearD = 0; return pad !== null; };
  const rooms = SITES.filter((s) => ROOM[s.id]).map((s) => ({ s, far: ROOM[s.id][0], cut: ROOM[s.id][1] })), room = (k, x, z) => { for (const { s, far, cut } of rooms) { const dx = x - s.x, dz = z - s.z, q = Math.hypot(dx, dz); if (q < far && cut(k, q, mod(Math.atan2(dx, dz) - s.yaw + Math.PI, TAU) - Math.PI, hash2(x * 8, z * 8, 21))) return s.u - 0.002; } return 9; };
  const add = (k, x, y, z, size, birth, death, seed, tint, snow = 0) => { const v = hash2(x * 8, z * 8, 5) < 0.5 ? 0 : 1; X.push(x); Y.push(y); Z.push(z); S.push(size); B.push(birth); D.push(death); KV.push(k + 32 * v); TR.push(tint[0]); TG.push(tint[1]); TB.push(tint[2]); SN.push(snow); SD.push(seed); };
  // each tree a little warmer, cooler, older; gold and rust in the high late north
  const AUT = { [K.maple]: [2.35, 0.78, 0.62], [K.birch]: [1.75, 1.15, 0.55], [K.oak]: [1.75, 0.92, 0.66], [K.poplar]: [1.85, 1.25, 0.55], [K.plane]: [1.55, 1.0, 0.62] }, tint = [1, 1, 1];
  const colour = (k, x, z, u, up, h) => { const l = 0.84 + 0.32 * h, w = (hash2(x * 4, z * 4, 8) - 0.5) * 0.20; tint[0] = l * (1 + w); tint[1] = l; tint[2] = l * (1 - w); const a = AUT[k]; if (a && u > 0.70 && k !== undefined) { const q = smooth(0.12, 0.62, gnoise(x / 150 + 9, z / 150) * 0.9 + up / 190 + (hash2(x * 2, z * 2, 9) - 0.5) * 0.7 - 0.10) * 0.85; tint[0] *= lerp(1, a[0], q); tint[1] *= lerp(1, a[1], q); tint[2] *= lerp(1, a[2], q); } return tint; };
  // woods the farmers left standing among their fields
  const copse = (x, z, f) => f > 0.40 && gnoise(x / 115 + 70, z / 115) + 0.35 * gnoise(x / 34, z / 34 + 20) > 0.10;
  const CLOUD = { [K.shrub]: 2.1, [K.oak]: 0.42 }, mist = (t) => { t[0] *= 0.58; t[1] *= 0.80; t[2] *= 0.72; };
  const SIZE = (h) => 0.72 + 0.52 * Math.pow(h, 0.9), thin = ctx.quality === 'low' ? 0.45 : 1;
  const snowLine = (u, d, r, ci) => { const cs = chapterIndex(clamp(d > 0 ? u : u - 1 / TURNS)); let sl = lerp(pick('snow', cs), pick('snow', ci), 0.35); if (r < 330) sl = lerp(118, sl, smooth(230, 330, r)); return sl; };
  // the painted wood on level ground is the builders' garden, so ask the country just outside it
  const around = (s, x, z) => { const dx = x - s.x, dz = z - s.z, q = Math.hypot(dx, dz) || 1, R = s.r + 40; return Math.max(0.30, field.at(field.forest, s.x + dx / q * R, s.z + dz / q * R) / 255); };
  // the next turn of the river lies just behind the desert's mountains: would this tree show over the crest, seen from the desert?
  const overDesert = (x, z, r, u, h) => { if (u < 1 / TURNS || Math.round(chapterIndex(u - 1 / TURNS)) !== 3) return false; let top = h, past = 0; for (let e = 8; e < 150 && past < 5; e += 8) { const f = 1 - e / r, a = x * f, b = z * f; top = Math.max(top, field.height(a, b)); if (past || field.at(field.u, a, b) < u - 0.2) past++; } return past > 0 && h + 18 > top; };
  const G7 = 4.8, N = Math.ceil(2010 / G7);
  for (let j = -N; j < N; j++) for (let i = -N; i < N; i++) {
    const h1 = hash2(i, j, 1), h2 = hash2(i, j, 2), h3 = hash2(i, j, 3), x = (i + 0.10 + 0.80 * h1) * G7, z = (j + 0.10 + 0.80 * h2) * G7, r = Math.hypot(x, z); if (r > 2010 || r < 70 || h3 > thin) continue;
    const h = field.height(x, z); if (field.at(field.sea, x, z) > 90) { // islands and the shore
      if (h < 4 || !inside(x, z, 14)) continue; const sl = Math.max(field.slope(x, z, 4), field.slope(x, z, 3)); if (sl > 0.7) continue; const q = hash2(i, j, 4), c = gnoise(x / 38, z / 38); if (q > 0.40 + 0.7 * c || !open(x, z)) continue; if (pad && SCRUB.has(pad.id) && q > 0.012) continue; const k = draw((pad && HOME[pad.id]) || (Math.hypot(x - 1254, z - 1227) < 210 ? 'dune' : gnoise(x / 260 + 5, z / 260) > 0 ? 'coast' : 'north'), hash2(i, j, 6)); add(k, x, h - 0.15, z, SIZE(hash2(i, j, 7)) * 0.9, -1, padEnd, h1, colour(k, x, z, 0.8, h, h2)); count[pad ? 'pad' : 'isle']++; continue; }
    const sl = field.slope(x, z, 4); if (sl > 0.74) continue; const u = field.at(field.u, x, z), uc = clamp(u); if (!inside(x, z, 12)) continue;
    const d = r - radiusAt(uc) - meander(uc), L = riverLevel(uc); if (u >= 0 && (Math.abs(d) < riverWidth(uc) + 7 || h < L + 1.1)) continue; if (!open(x, z)) continue; if (pad) { const w = field.water(x, z); if (w !== null && h < w + 0.4) continue; }
    const ci = chapterIndex(uc), ch = Math.min(NC - 1, Math.floor(ci + hash2(i, j, 10))), up = h - L, f = pad ? around(pad, x, z) : field.at(field.forest, x, z) / 255, n1 = fbmG(x / 64, z / 64, 4), c = gnoise(x / 44 + 3, z / 44) * 0.62 + gnoise(x / 17, z / 17 + 8) * 0.30, h5 = hash2(i, j, 5);
    const sand = pick('sand', ci), nr = Math.exp(-((d / 92) ** 2)), desert = u >= 0 ? clamp(sand * 1.5 - nr * 1.5 - 0.1 + 0.3 * n1) : 0, dry = smooth(0.25, 0.6, desert); const snow = smooth(-14, 26, h + 40 * n1 - snowLine(u, d, r, ci));
    let mix = WILD[ch], stand = STAND[ch]; if (near && HOME[near.id] && hash2(i, j, 11) < 1 - smooth(near.id === 'machupicchu' ? 130 : 50, 185, nearD)) { mix = HOME[near.id]; if (mix === 'jungle') stand = 1; if (mix === 'andes') stand = 0.45; } const cloud = mix === 'andes'; if (ch === 3 && mix === 'desert' && Math.abs(d) < 130 && dry < 0.6) { mix = 'nile'; stand = 0.75; } if (ch === 9 && up > 45) mix = 'temperate';
    // after and before: the same wood, once cut back and once whole
    const grove = smooth(0.08, 0.36, gnoise(x / 105 + 60, z / 105 + 9) + 0.45 * c) * (ch === 3 ? 0.3 : 0.85); let keep = Math.max(smooth(0.26, 0.70, f + 0.42 * c), grove) * stand, was = Math.max(keep, smooth(0.02, 0.66, f + 0.26 + 0.46 * c) * stand * 0.92); if (mix === 'jungle') { keep = Math.max(keep, 0.85 * smooth(-0.35, 0.15, c)); was = Math.max(was, keep); } if (mix === 'savanna') { keep = Math.max(keep, 0.30 + 0.4 * c); was = Math.max(was, keep); }
    const damp = (1 - 0.94 * dry) * (1 - 0.72 * smooth(0.5, 1, snow)) * (1 - smooth(0.46, 0.70, sl) * 0.90); keep = Math.max(keep * damp, 0.020 * (1 - dry)); was = Math.max(was * damp, 0.03); if (dry > 0.5) { keep = Math.max(keep, 0.022); was = Math.max(was, 0.026); }
    const scrub = pad && SCRUB.has(pad.id); if (scrub) was = 0.012; if (h5 > was || field.slope(x, z, 3) > 0.75) continue; let k = scrub ? (hash2(i, j, 6) < 0.7 ? K.shrub : K.palm) : draw(dry > 0.6 ? 'desert' : mix, hash2(i, j, 6));
    const rivers = ch === 3 || Math.round(ci) === 3, high = !cloud && !scrub && up > 22 && ch >= 2 && mix !== 'jungle' && dry < 0.5 && h - (field.height(x + 26, z) + field.height(x - 26, z) + field.height(x, z + 26) + field.height(x, z - 26)) / 4 > 1.6, ridge = high && !rivers;
    if (!pad && ((rivers && (high || up > 62)) || overDesert(x, z, r, uc, h))) { if (hash2(i, j, 12) > 0.08) continue; k = h1 < 0.3 ? K.acacia : K.shrub; } // bare hills over the desert rivers, now and then a bush
    else if (ridge && hash2(i, j, 12) < 0.72) k = mix === 'med' ? (h1 < 0.6 ? K.stonepine : K.cypress) : K.pine; else if (!cloud && !scrub && up > 62 && ch >= 2 && !rivers && mix !== 'jungle' && mix !== 'med' && hash2(i, j, 12) < smooth(62, 130, up) * 0.85) k = K.pine; if (snow > 0.6 && !cloud && !scrub && !rivers && k !== K.birch && k !== K.shrub) k = K.pine;
    const sp = SPEC[KINDS[k]]; if (hash2(i, j, 13) > sp.keep) continue;
    // who cuts it, and when
    const farm = field.at(field.farm, x, z) / 255, field_ = farm > 0.40 && sl < 0.5 && dry < 0.7 && !copse(x, z, f); let death = 9; const storm = u > 0.885 && u < 0.915; const h14 = hash2(i, j, 14);
    if (u > 0 && (field_ || h5 > keep || hash2(i, j, 15) < CLEAR[ch] * (0.35 + 0.65 * Math.exp(-Math.max(0, Math.abs(d) - 60) / 160)))) death = u + 0.0005 + 0.0065 * h14; if (storm) death = u - 0.0005 + 0.002 * h14; const oc = taken(x, z); if (oc > 0) death = Math.min(death, oc - 0.001); death = Math.min(death, room(k, x, z), padEnd);
    const tn = colour(k, x, z, cloud ? 0 : u, up, h2); if (cloud) mist(tn); add(k, x, h - 0.12 - sl * 0.5, z, SIZE(hash2(i, j, 7)) * (1 - 0.22 * smooth(0.4, 1, snow)) * (cloud ? CLOUD[k] : 1), -1, death, h1, tn, snow * 0.9); count[pad ? 'pad' : death < 2 ? 'felled' : 'wild']++;
    if (storm && !oc && !pad && h14 < 0.17) { add(K.snag, x, h - 0.1, z, 0.75 + 0.6 * h2, u, 9, h1, [0.8 + 0.3 * h2, 0.8 + 0.3 * h2, 0.8 + 0.3 * h2]); count.snag++; }
  }
  // ---- planted by hand. `put` refuses water, roads, houses, slopes and the level ground of real places
  const put = (name, k, x, z, size, birth, o = {}) => { if (!inside(x, z, 10) || field.at(field.sea, x, z) > 60) return false; const sl = field.slope(x, z, 3); if (sl > (o.steep ?? 0.5)) return false; const h = field.height(x, z), u = clamp(field.at(field.u, x, z)); if (field.water(x, z) !== null || h < riverLevel(u) + (o.dry ?? 0.8)) return false; if ((o.tight ? (occ0 ? occ0(x, z) : 0) : taken(x, z)) > 0 || !clearOfSites(x, z, o.pad ?? 4) || hash2(x * 8, z * 8, 33) > thin || room(k, x, z) < 2) return false; const a = hash2(x * 8, z * 8, 31), b = hash2(x * 8, z * 8, 32); add(k, x, h - 0.12 - sl * 0.4, z, size * (0.82 + 0.36 * a), Math.min(birth, 0.9915), 9, b, colour(k, x, z, u, h - riverLevel(u), a)); count[name]++; return true; };
  // hedgerows: snapped to the painted edge of the nearest plot. Trees now and then, bushes between
  //              seed                  rivers        marble                     faith                          oceans                          engine                   storm electric            unbuilt
  const HEDGE = [null, null, ['olive', 'oak', 'shrub'], ['palm', 'palm', 'shrub'], ['cypress', 'olive', 'stonepine', 'shrub'], ['oak', 'poplar', 'oak', 'shrub'], ['oak', 'maple', 'poplar', 'oak', 'shrub'], ['poplar', 'plane', 'oak', 'shrub'], null, ['poplar', 'maple', 'birch', 'shrub'], null], HG = 8.2, HN = Math.ceil(1990 / HG); const rows = new Set();
  for (let j = -HN; j < HN; j++) for (let i = -HN; i < HN; i++) { const x = (i + hash2(i, j, 41)) * HG, z = (j + hash2(i, j, 42)) * HG; if (field.at(field.farm, x, z) < 128) continue; const u = field.at(field.u, x, z); if (u < 0.2) continue; const ch = Math.min(NC - 1, Math.round(chapterIndex(clamp(u)))), list = HEDGE[ch]; if (!list || copse(x, z, field.at(field.forest, x, z) / 255)) continue; const p = plot(x, z), ch_ = cropHash(p), born = u + 0.0045 + 0.008 * hash2(i, j, 43);
    if (ch_ > 0.22 && ch_ < 0.335 && p.zb > 5 && (ch === 4 || ch === 2 || hash2(Math.floor(p.a * 999), Math.floor(p.b * 999), 6) < 0.6)) { // an orchard: straight rows on one green plot
      const st = ch === 4 || ch === 2 ? 7.0 : 6.0, ix = Math.round(p.qx / st), iy = Math.round(p.qy / st), fx = mod(ix * st, p.sx), fy = mod(iy * st, p.sy), key = `${ix}|${iy}|${(p.a * 1e4) | 0}`; if (Math.min(fx, p.sx - fx) < 2.2 || Math.min(fy, p.sy - fy) < 2.2 || rows.has(key)) continue; rows.add(key); const [a, b] = unplot(p, ix * st, iy * st); if (field.at(field.farm, a, b) > 135) put('orchard', ch === 3 ? K.palm : ch === 4 || ch === 2 ? K.olive : hash2(ix >> 3, (p.a * 999) | 0, 7) < 0.5 ? K.cherry : K.olive, a, b, ch === 3 ? 0.75 : 0.72, born, { steep: 0.4 }); continue; }
    const fx = mod(p.qx, p.sx), fy = mod(p.qy, p.sy), ex = Math.min(fx, p.sx - fx), ey = Math.min(fy, p.sy - fy); if (Math.min(ex, ey) > 6.5) continue; let qx = p.qx, qy = p.qy; const jit = (hash2(i, j, 44) - 0.5) * 1.1; if (ex < ey) qx += (fx < p.sx / 2 ? -fx : p.sx - fx) + jit; else qy += (fy < p.sy / 2 ? -fy : p.sy - fy) + jit; const [a, b] = unplot(p, qx, qy), c = gnoise(a / 90 + 40, b / 90), h = hash2(i, j, 45); const late = ch >= 5 ? 1 : 0.55; if (h > (0.42 + 0.5 * c) * late) continue;
    const tree = hash2(i, j, 46) < (ch >= 5 ? 0.46 : 0.62), k = tree ? K[list[Math.floor(hash2(i, j, 47) * (list.length - 1))]] : K.shrub; put('hedge', k, a, b, tree ? 0.74 : 1.25, born, { steep: 0.45 }); }
  // the river's own trees
  const RIVER = ['acacia', 'birch', 'willow', 'palm', 'poplar', 'willow', 'willow', 'poplar', null, 'willow', 'birch'], R2 = ['palm', 'pine', 'poplar', 'palm', 'willow', 'poplar', 'poplar', 'willow', null, 'plane', 'willow'];
  for (const sg of [-1, 1]) for (let u = 0.012, n = 0; u < 0.995; n++) { const ch = Math.min(NC - 1, Math.round(chapterIndex(u))), q = hash2(n, sg, 51), c = gnoise(u * 310, sg * 9.5) + 0.25; u += (5.5 + 9 * q) / (TAU * TURNS * radiusAt(u)); if (hash2(n, sg, 52) > 0.25 + 1.1 * c || !RIVER[ch]) continue; const jung = ch === 5 && u > 0.625 && u < 0.695; const d = sg * (riverWidth(u) * 1.12 + (hash2(n, sg, 53) < 0.45 ? 5.6 + 2 * q : 15 + 22 * hash2(n, sg, 54))), [x, z] = place(u, d), k = jung ? (q < 0.6 ? K.palm : K.bamboo) : K[q < 0.62 ? RIVER[ch] : R2[ch]]; put('river', k, x, z, 0.78, ch < 2 ? -1 : q < 0.5 ? -1 : u + 0.004, { dry: 0.45, pad: 6 }); }
  // avenues beside the long road, street trees in the late towns
  const AVE = [null, null, null, null, 'cypress', null, 'poplar', 'plane', null, 'plane', 'sapling'], STEP = [0, 0, 0, 0, 11, 0, 13, 13, 0, 12, 10];
  for (const sg of [-1, 1]) for (let u = 0.45, n = 0; u < 0.992; n++) { const ch = Math.min(NC - 1, Math.round(chapterIndex(u))), st = STEP[ch] || 12; u += st / (TAU * TURNS * radiusAt(u)); if (!AVE[ch] || (ch < 7 && gnoise(u * 190, sg * 3.3 + 7) < 0.06) || hash2(n, sg, 61) < 0.08) continue; for (const e of [-1, 1]) for (let q = 0; q < 7; q++) { const d = sg * (riverWidth(u) + 10) + sg * e * (3.4 + q * 1.1), [x, z] = place(u, d); if (put('avenue', K[AVE[ch]], x, z, ch === 4 ? 0.7 : 0.60, u + 0.003 + 0.003 * hash2(n, sg, 62), { pad: 3, dry: 0.6, tight: true })) break; } }
  // gardens: a tree just outside somebody's wall
  const YARD = [null, null, ['olive', 'oak'], ['palm', 'palm', 'olive'], ['cypress', 'olive', 'olive'], ['oak', 'cherry', 'maple'], ['maple', 'oak', 'cherry', 'cypress'], ['plane', 'birch'], null, ['maple', 'birch', 'plane', 'cherry'], ['sapling', 'birch']];
  if (occ0) for (let j = -HN; j < HN; j++) for (let i = -HN; i < HN; i++) { const x = (i + hash2(i, j, 71)) * HG, z = (j + hash2(i, j, 72)) * HG; if (hash2(i, j, 73) > 0.50 || occ0(x, z) > 0) continue; let o = 0; for (let a = 0; a < 6 && !o; a++) o = occ0(x + Math.cos(a * 1.047) * 6.4, z + Math.sin(a * 1.047) * 6.4); if (!o || o > 0.985) continue; const u = field.at(field.u, x, z), ch = Math.min(NC - 1, Math.round(chapterIndex(clamp(u)))), y = YARD[ch]; if (!y) continue; let k = K[y[Math.floor(hash2(i, j, 74) * y.length)]]; clearOfSites(x, z, -99); const hm = near && nearD < 120 && HOME[near.id]; if (hm && hash2(i, j, 76) < 0.8) { k = draw(hm, hash2(i, j, 77)); if (k === K.baobab || k === K.jungle) k = K.palm; } put('garden', k, x, z, 0.60, o + 0.004 + 0.005 * hash2(i, j, 75), { pad: 2 }); }
  // and the ones the builders asked for, exactly where they asked
  const mp = SITES.find((s) => s.id === 'machupicchu'), peak = (p) => mp && Math.hypot(p.x - mp.x, p.z - mp.z) > 60; const odd = new Set(); for (const p of ctx.wonders?.trees || []) { let k = K[p.kind]; if (k === undefined) { odd.add(p.kind); k = K.oak; } if (k === K.pine && STONEPINE.has(p.site)) k = K.stonepine; const a = hash2(p.x * 8, p.z * 8, 81), b = hash2(p.x * 8, p.z * 8, 82); let size = p.size ?? 1; if (p.site === 'machupicchu' && (k === K.jungle || (k === K.shrub && peak(p)))) { if (gnoise((p.x + p.y) / 17, (p.z - p.y) / 17 + 4) < 0.14 + 0.5 * (b - 0.5)) continue; if (k === K.jungle) k = a < 0.7 ? K.shrub : K.oak; const t = colour(k, p.x, p.z, 0, 0, b); mist(t); add(k, p.x, p.y - 0.1, p.z, size * CLOUD[k], p.birth ?? 0, 9, a, t); count.built++; continue; } if (k === K.jungle && room(k, p.x, p.z) < 2) k = K.palm; add(k, p.x, p.y - 0.04, p.z, size > 4 ? size / dims[k].H : size, p.birth ?? 0, 9, a, colour(k, p.x, p.z, 0, 0, b)); count.built++; } if (odd.size) console.warn('forest: unknown tree kinds drawn as oak:', [...odd].join(' '));
  return { X, Y, Z, S, B, D, KV, TR, TG, TB, SN, SD, count };
}
// A specimen row, for looking: ?trees=row or ?trees=oak,pine
function specimen(ctx, dims, which) { const s = ctx.SITES.find((q) => q.id === 'carnac'), o = { X: [], Y: [], Z: [], S: [], B: [], D: [], KV: [], TR: [], TG: [], TB: [], SN: [], SD: [], count: { row: 0 } }, list = which === 'row' ? KINDS : which.split(',').filter((k) => k in K), c = Math.cos(s.yaw), n = Math.sin(s.yaw); const all = []; for (const k of list) for (let v = 0; v < NV; v++) all.push([K[k], v]); let x = 0; const at = all.map(([k], i) => { const w = Math.max(2.2, Math.max(dims[k].r1, dims[k].r2) * 1.12); x += w; const p = x; x += w + 0.4; return p; }); const rows_ = which === 'row' ? 2 : 1, half = Math.ceil(all.length / rows_); all.forEach(([k, v], i) => { const row = Math.floor(i / half), a = at[row * half] ?? 0, b = at[Math.min(all.length, (row + 1) * half) - 1], lx = at[i] - (a + b) / 2, lz = 10 - row * 34; o.X.push(s.x + c * lx + n * lz); o.Z.push(s.z - n * lx + c * lz); o.Y.push(s.h); o.S.push(1); o.B.push(-1); o.D.push(9); o.KV.push(k + 32 * v); o.TR.push(1); o.TG.push(1); o.TB.push(1); o.SN.push(0); o.SD.push(hash2(i, 3, 3)); o.count.row++; }); return o; }

// ------------------------------------------------------------------------------------------------ drawing
export function create(ctx) { try { return grow(ctx); } catch (e) { console.error('forest error: ' + (e.stack || e)); return {}; } }
function grow(ctx) {
  const Q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search), only = Q.get('trees'), hold = Q.has('lod') ? +Q.get('lod') : -1;
  // ---- every species, two individuals each, near and mid; and the outline the far crown is cut to
  const near = [], mid = [], out = KINDS.map(() => ({ H: 0, base: 0, n: 0, yb: 0, y1: 0, r1: 0, y2: 0, r2: 0, yt: 0, tr: 0 }));
  const geometry = (g) => ({ position: new THREE.Float32BufferAttribute(g.p, 3), nrm: new THREE.Float32BufferAttribute(g.n, 4), tex: new THREE.Float32BufferAttribute(g.t, 4), aux: new THREE.Float32BufferAttribute(g.x, 4), index: new THREE.BufferAttribute(g.c > 65535 ? new Uint32Array(g.i) : new Uint16Array(g.i), 1), tris: g.tris });
  KINDS.forEach((name, k) => { for (let v = 0; v < NV; v++) { const g = new Geo(), m = new Geo(); BUILD[name](g, m, rng(hashStr(name) + v * 977), v); near.push(geometry(g)); mid.push(geometry(m)); const o = out[k]; let lo = 1e9, hi = 0, top = 0, tr = 0; for (let i = 0; i < m.c; i++) { const y = m.p[i * 3 + 1]; top = Math.max(top, y); if (m.x[i * 4 + 2] > 0.5) { lo = Math.min(lo, y); hi = Math.max(hi, y); } else if (y < 2.5) tr = Math.max(tr, Math.hypot(m.p[i * 3], m.p[i * 3 + 2])); } if (hi === 0) { lo = 0.2; hi = top; }
    const ring = (f, w) => { const a = []; for (let i = 0; i < m.c; i++) { const y = (m.p[i * 3 + 1] - lo) / (hi - lo); if ((m.x[i * 4 + 2] > 0.5 || name === 'snag') && Math.abs(y - f) < w) a.push(Math.hypot(m.p[i * 3], m.p[i * 3 + 2])); } a.sort((p, q) => p - q); return a.length ? a[Math.floor(a.length * 0.84)] : 0.2; };
    const add = { H: top, yb: lo, y1: lerp(lo, hi, 0.30), r1: ring(0.30, 0.24), y2: lerp(lo, hi, 0.68), r2: ring(0.68, 0.2), yt: hi, tr: tr * 0.8 }; for (const q in add) o[q] += add[q] / NV; } });
  Object.assign(out[K.palm], { yb: out[K.palm].yt * 0.70, y1: out[K.palm].yt * 0.80, r1: 2.9, y2: out[K.palm].yt * 0.92, r2: 3.0 }); Object.assign(out[K.snag], { r1: 0.35, r2: 0.28, yb: 0 }); { const p = out[K.pine]; p.y1 = p.yb + 1.4; p.r1 = 3.5; p.y2 = lerp(p.yb, p.yt, 0.5); p.r2 = 2.2; }
  // ---- where they stand
  const t0 = performance.now(), P = only === 'none' ? { ...specimen(ctx, out, 'oak') } : only ? specimen(ctx, out, only) : plant(ctx, out, Q); const ms = performance.now() - t0, n = P.X.length;
  const CS_ = 64, CN = Math.ceil(4300 / CS_), cellOf = (i) => Math.floor((P.Z[i] + 2150) / CS_) * CN + Math.floor((P.X[i] + 2150) / CS_), group = (i) => (P.D[i] < 2 ? 1 : P.B[i] > -0.5 ? 2 : 0), when = (i) => (P.D[i] < 2 ? P.D[i] : P.B[i]);
  const order = Array.from({ length: n }, (_, i) => i), key = new Float64Array(n); for (let i = 0; i < n; i++) key[i] = (cellOf(i) * 3 + group(i)) * 16 + when(i); order.sort((a, b) => key[a] - key[b] || a - b);
  const rows = Math.max(1, Math.ceil(n / 512)), data = new Float32Array(1536 * rows * 4), px = new Float32Array(n), py = new Float32Array(n), pz = new Float32Array(n), fs = new Float32Array(n), sv = new Uint8Array(n), time = new Float32Array(n), seeds = new Float32Array(n), cells = [];
  // does the ice age reach this tree? the twin of the rule in terrain.js
  const cold = (x, z) => { const field = ctx.field, u = field.at(field.u, x, z); return !(Math.hypot(x, z) < 420 && u < 0.122) && pick('sand', chapterIndex(clamp(u))) < 0.28; }, WARM = new Set([K.palm, K.jungle, K.bamboo, K.acacia]);
  order.forEach((i, j) => { const k = P.KV[i] & 31, v = P.KV[i] >> 5, seed = Math.min(0.999, Math.max(0.001, P.SD[i])); data.set([P.X[i], P.Y[i], P.Z[i], hash2(P.X[i] * 8, P.Z[i] * 8, 91) * TAU, P.S[i], P.B[i], P.D[i], P.KV[i], P.TR[i], P.TG[i], P.TB[i], Math.floor(clamp(P.SN[i]) * 99) + (!WARM.has(P.KV[i] & 31) && cold(P.X[i], P.Z[i]) ? 100 : 0) + seed], j * 12); px[j] = P.X[i]; py[j] = P.Y[i] + out[k].H * P.S[i] * 0.5; pz[j] = P.Z[i]; fs[j] = Math.pow(out[k].H * P.S[i] * 0.1, 0.7); sv[j] = k * NV + v; time[j] = when(i); seeds[j] = Math.fround(seed);
    const c = cellOf(i), g = group(i); let e = cells[cells.length - 1]; if (!e || e.id !== c) cells.push((e = { id: c, a: [j, j, j], b: [j, j, j], y0: 1e9, y1: -1e9, x: ((c % CN) + 0.5) * CS_ - 2150, z: (Math.floor(c / CN) + 0.5) * CS_ - 2150, y: 0, r: 0, hi: 0, lo: 1e9 })); if (e.b[g] === e.a[g]) e.a[g] = j; e.b[g] = j + 1; e.y0 = Math.min(e.y0, P.Y[i]); e.y1 = Math.max(e.y1, P.Y[i] + out[k].H * P.S[i] * 1.1); e.hi = Math.max(e.hi, fs[j]); e.lo = Math.min(e.lo, fs[j]); });
  for (const e of cells) { e.y = (e.y0 + e.y1) / 2; e.r = Math.hypot(CS_ * 0.7072, (e.y1 - e.y0) / 2) + 6; }
  // the same little shake of the handover distance that the shader gives each tree
  const shake = new Float32Array(n); for (let j = 0; j < n; j++) { const q = Math.sin(seeds[j] * 91 * 127.1 + 3.7) * 43758.5453; shake[j] = 0.92 + 0.16 * (q - Math.floor(q)); }
  const trees = new THREE.DataTexture(data, 1536, rows, THREE.RGBAFormat, THREE.FloatType); trees.needsUpdate = true;
  // ---- materials and meshes
  const bands = { value: new THREE.Vector4(T0, T1, T2, T3) }, lodK = { value: 1 }, uniforms = { ...litUniforms(), ...share('uPass', 'uWind'), uTrees: { value: trees }, uAtlas: { value: leafAtlas() }, uClump: { value: clumpTexture() }, uLodK: lodK, uBands: bands }; if (hold >= 0) bands.value.set(hold > 0 ? 1e-3 : 1e6, hold > 1 ? 2e-3 : 2e6, hold > 2 ? 3e-3 : 3e6, 1e7);
  const mats = [raw(VS(out, true), FS, uniforms, { side: THREE.DoubleSide }), raw(VS(out, false), FS, uniforms, { side: THREE.DoubleSide }), raw(FAR_VS(out, false), FS, uniforms, { side: THREE.DoubleSide }), raw(FAR_VS(out, true), FS, uniforms, { side: THREE.DoubleSide })];
  const farGeo = (sides, two) => { const p = [0, 0, 0], idx = [], ringAt = (q) => { const b = p.length / 3; for (let i = 0; i < sides; i++) { const a = ((i + (q === 2 ? 0.5 : 0)) / sides) * TAU; p.push(Math.cos(a), q, Math.sin(a)); } return b; }; const a = ringAt(1), b = two ? ringAt(2) : a; p.push(0, two ? 3 : 2, 0); const top = p.length / 3 - 1; for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; idx.push(0, a + i, a + j); if (two) idx.push(a + i, b + i, a + j, a + j, b + i, b + j); idx.push(b + i, top, b + j); } if (two) { const t = p.length / 3; p.push(-1, 4, 0, 1, 4, 0, 1, 5, 0, -1, 5, 0); idx.push(t, t + 1, t + 2, t, t + 2, t + 3); } return { position: new THREE.Float32BufferAttribute(p, 3), index: new THREE.BufferAttribute(new Uint16Array(idx), 1), tris: idx.length / 3 }; };
  const far = [farGeo(5, true), farGeo(4, false)], solid = new THREE.Group(); solid.name = 'forest'; const NSV = NS * NV, have = new Int32Array(NSV); for (let j = 0; j < n; j++) have[sv[j]]++;
  // the sets: near 0..NSV-1, mid NSV..2NSV-1, far, farthest. One list of tree numbers per set per pass.
  const SETS = NSV * 2 + 2, src = [...near, ...mid, ...far], caps = src.map((_, i) => (i < NSV * 2 ? have[i % NSV] : n)), meshes = src.map((s, i) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mats[i < NSV ? 0 : i < NSV * 2 ? 1 : i - NSV * 2 + 2]); m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; solid.add(m); return m; });
  const slots = [0, 1, 2, 3, 4].map(() => ({ geo: new Array(SETS).fill(null), ids: new Array(SETS).fill(null), n: new Int32Array(SETS), key: new Float64Array(24), vp: new Float64Array(16), rad: 0 })), planes = new Float64Array(24), key2 = new Float64Array(24);
  const open = (slot, i) => { const s = src[i], g = new THREE.InstancedBufferGeometry(); for (const a of ['position', 'nrm', 'tex', 'aux']) if (s[a]) g.setAttribute(a, s[a]); g.setIndex(s.index); const at = new THREE.InstancedBufferAttribute(new Uint32Array(Math.max(1, caps[i])), 1); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iId', at); g.instanceCount = 0; slot.geo[i] = g; slot.ids[i] = at.array; };
  // Nothing may stand in the film camera's way. The camera's path is laid after the forest is planted, so this is asked once,
  // on the first update, before any tree has been drawn: a tree in the way is given no size.
  let ask = ctx.blocked && !only ? 3 : 0; const clearView = () => { try { let c = 0; for (let j = 0; j < n; j++) { const at = j * 12, k = data[at + 7] & 31; if (ctx.blocked(data[at], data[at + 2], out[k].H * data[at + 4])) { data[at + 4] = 0; c++; } } stats.inTheWay = c; trees.needsUpdate = true; ask = 0; } catch (e) { if (--ask === 0) console.warn('forest: could not ask where the camera goes:', e.message); } };
  let cascade = 0; const stats = { trees: n, ...P.count, plantMs: ms | 0, near: near.map((g) => g.tris), mid: mid.map((g) => g.tris), drawn: [0, 0, 0, 0], tris: 0 };
  function select(cam, eye, pass, now, rad) {
    const main = pass !== 'shadow', si = main ? 4 : Math.min(3, cascade), slot = slots[si]; if (main) cascade = 0; else cascade++;
    const a = cam.projectionMatrix.elements, b = cam.matrixWorldInverse.elements, M = key2; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) M[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    M[16] = eye.x; M[17] = eye.y; M[18] = eye.z; M[19] = now; M[20] = main ? a[5] : rad; M[21] = 1; let same = true; for (let i = 0; i < 22; i++) if (slot.key[i] !== M[i]) { same = false; break; }
    const K_ = main ? 2.4751 / a[5] : 1; if (main) lodK.value = K_;
    if (!same) {
      slot.key.set(M); slot.vp.set(M.subarray(0, 16)); slot.rad = rad; slot.n.fill(0); const cnt = slot.n;
      for (let i = 0; i < 6; i++) { const s = i & 1 ? -1 : 1, r = i >> 1, x = M[3] + s * M[r], y = M[7] + s * M[4 + r], z = M[11] + s * M[8 + r], w = M[15] + s * M[12 + r], l = 1 / Math.hypot(x, y, z); planes[i * 4] = x * l; planes[i * 4 + 1] = y * l; planes[i * 4 + 2] = z * l; planes[i * 4 + 3] = w * l; }
      const floor = main ? 0 : rad < 48 ? 0 : rad < 420 ? 1 : rad < 1100 ? 2 : 3, small = main ? 0 : rad > 1100 ? 0.42 : rad > 420 ? 0.3 : 0;
      for (let ci = 0; ci < cells.length; ci++) { const c = cells[ci]; let hit = true; for (let i = 0; i < 24; i += 4) if (planes[i] * c.x + planes[i + 1] * c.y + planes[i + 2] * c.z + planes[i + 3] < -c.r) { hit = false; break; } if (!hit) continue;
        // a nearer cascade already holds every shadow this cell can cast
        if (!main) { let held = false; for (let q = 0; q < si && !held; q++) { const v = slots[q].vp, e = 0.985 - (c.r + 8) / slots[q].rad; held = e > 0 && Math.abs(v[0] * c.x + v[4] * c.y + v[8] * c.z + v[12]) < e && Math.abs(v[1] * c.x + v[5] * c.y + v[9] * c.z + v[13]) < e; } if (held) continue; }
        const dc = Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - c.z), d0 = Math.max(0, dc - c.r) * K_ * 0.92, d1 = (dc + c.r) * K_ * 1.08; if (d0 / c.hi > T3) continue;
        for (let g = 0; g < 3; g++) { let i0 = c.a[g], i1 = c.b[g]; if (i0 === i1) continue; if (g === 1) { while (i0 < i1 && time[i0] + FELL <= now) i0++; } else if (g === 2) { while (i1 > i0 && time[i1 - 1] >= now) i1--; } if (i0 === i1) continue;
          if (hold < 0 && ((d0 * BAND) / c.hi > T2 || floor === 3)) { const s = NSV * 2 + 1; if (!slot.geo[s]) open(slot, s); const ids = slot.ids[s]; let k = cnt[s]; if (small > 0 || d1 / c.lo > T3) { for (let j = i0; j < i1; j++) if (fs[j] >= small && Math.hypot(eye.x - px[j], eye.y - py[j], eye.z - pz[j]) * K_ * shake[j] < T3 * fs[j]) ids[k++] = j; } else for (let j = i0; j < i1; j++) ids[k++] = j; cnt[s] = k; continue; }
          for (let j = i0; j < i1; j++) { if (fs[j] < small) continue; const d = (Math.hypot(eye.x - px[j], eye.y - py[j], eye.z - pz[j]) * K_ * shake[j]) / fs[j]; let l0, l1; if (hold >= 0) l0 = l1 = hold; else if (main) { if (d >= T3) continue; l0 = d * 1.002 < T0 ? 0 : d * 1.002 < T1 ? 1 : d * 1.002 < T2 ? 2 : 3; const e = d * 0.998; l1 = e > T2 * BAND ? 3 : e > T1 * BAND ? 2 : e > T0 * BAND ? 1 : 0; } else { const e = d / 0.92; l0 = l1 = Math.max(floor, e < T0 ? 0 : e < T1 ? 1 : e < T2 ? 2 : 3); }
            for (let l = l0; l <= l1; l++) { const s = l < 2 ? l * NSV + sv[j] : NSV * 2 + l - 2; if (!slot.geo[s]) open(slot, s); slot.ids[s][cnt[s]++] = j; } } } }
      for (let i = 0; i < SETS; i++) { const g = slot.geo[i]; if (!g) continue; g.instanceCount = cnt[i]; if (cnt[i]) { const at = g.attributes.iId; at.clearUpdateRanges(); at.addUpdateRange(0, cnt[i]); at.needsUpdate = true; } }
    }
    for (let i = 0; i < SETS; i++) { const m = meshes[i], k = slot.n[i]; m.visible = k > 0; if (k) m.geometry = slot.geo[i]; }
    if (main) { stats.drawn.fill(0); stats.tris = 0; for (let i = 0; i < SETS; i++) { stats.drawn[i < NSV ? 0 : i < NSV * 2 ? 1 : i - NSV * 2 + 2] += slot.n[i]; } } for (let i = 0; i < SETS; i++) stats.tris += slot.n[i] * src[i].tris;
  }
  if (only === 'none') return { stats };
  return { solid, select, update() { cascade = 0; if (ask) clearView(); }, stats };
}
