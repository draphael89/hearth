// One field, many readers. The land is a single function of (x, z), baked once on the GPU into two
// textures and read back, so the ground, the water, the planting, the buildings, the people and the
// camera all stand on exactly the same world.
import { THREE, Pass, target } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { SPIRAL_GLSL, CHAPTERS, place, riverLevel } from './time.js';
import { LAND } from './eras.js';
import { clamp, lerp } from '../core/math.js';

export const FIELD_EXTENT = 4300;
export const FIELD_RES = 2048;
const N = CHAPTERS.length;
const centers = CHAPTERS.map((c) => (c.u[0] + c.u[1]) / 2);
const halfs = CHAPTERS.map((c) => (c.u[1] - c.u[0]) / 2);
const fl = (a) => a.map((x) => x.toFixed(5)).join(', ');

export const CHAPTER_GLSL = /* glsl */`
const int NCH = ${N};
const float CH_START[${N}] = float[${N}](${fl(CHAPTERS.map((c) => c.u[0]))});
// Continuous chapter index: whole numbers in the middle of a chapter, gliding across borders.
float chapterIndex(float u) {
  for (int i = 1; i < NCH; i++) {
    float e = CH_START[i];
    float w = 0.011 + 0.006 * float(i < 4);
    if (u < e - w) return float(i) - 1.0;
    if (u < e + w) return float(i) - 1.0 + smoothstep(e - w, e + w, u);
  }
  return float(NCH - 1);
}
`;
const arr = (name, k) => `const float ${name}[${N}] = float[${N}](${fl(LAND.map((l) => l[k]))});\n`;
export const LAND_GLSL = arr('L_RIDGE', 'ridge') + arr('L_FLOOR', 'floor') + arr('L_FOREST', 'forest') + arr('L_FARM', 'farm') + arr('L_SAND', 'sand') + arr('L_SNOW', 'snow')
  + `#define PICK(A, ci) mix(A[int(ci)], A[min(int(ci) + 1, ${N - 1})], fract(ci))\n`;

export const MAX_PADS = 160;
const FIELD_FS = NOISE + SPIRAL_GLSL + CHAPTER_GLSL + LAND_GLSL + /* glsl */`
in vec2 vUv;
uniform sampler2D uPads;      // row 0: x, z, radius, height   row 1: blend, ground type, ground radius, birth
uniform int uPadCount;
uniform float uExtent;
layout(location = 0) out vec4 oField;   // height, u, d, w
layout(location = 1) out vec4 oMask;    // farm, forest, ground type / 15, sea
float rimAt(float th) {
  float a = th / TAU_;
  vec2 q = vec2(cos(th), sin(th));
  float r = DISC_R * (1.0 + 0.022 * gnoise(q * 3.1 + 4.0) + 0.012 * gnoise(q * 9.0) + 0.005 * gnoise(q * 31.0));
  return r;
}
void main() {
  vec2 p = (vUv - 0.5) * uExtent;
  float r = length(p);
  float phi = mod(atan(p.y, p.x) - THETA0, TAU_) / (TAU_ * TURNS);
  float T1 = 1.0 / TURNS;
  // nearest arm
  float u = 0.0, bd = 1e9, rk = 0.0;
  for (int k = -1; k <= 3; k++) {
    float uu = phi + float(k) * T1;
    if (uu < -T1 || uu > 1.0 + T1) continue;
    float q = abs(r - radiusAt(uu));
    if (q < bd) { bd = q; u = uu; rk = radiusAt(uu); }
  }
  float d0 = r - rk;
  float rOut = radiusAt(u + T1), rIn = radiusAt(u - T1);
  float half_ = d0 > 0.0 ? (rOut - rk) * 0.5 : (rk - rIn) * 0.5;
  float w = sat(abs(d0) / max(half_, 1.0));
  float d = d0 - meander(u) * (1.0 - smoothstep(0.45, 0.95, w));
  float ub = d0 > 0.0 ? u : u - T1;
  float uo = d0 > 0.0 ? u + T1 : u - T1;
  float uc = clamp(u, 0.0, 1.0);
  float ci = chapterIndex(uc);
  float cib = chapterIndex(clamp(ub, 0.0, 1.0));

  // --- valley floor
  float L = riverLevel(uc);
  float Lo = riverLevel(clamp(uo, 0.0, 1.0));
  if (u < 0.0) L = riverLevel(0.0);
  float base = mix(L, 0.5 * (L + Lo), smoothstep(0.35, 1.0, w));
  vec2 warp = vec2(fbm(p / 260.0, 3), fbm(p / 260.0 + 40.0, 3));
  float roll = fbm((p + warp * 70.0) / 190.0, 5);
  float fr = PICK(L_FLOOR, ci);
  float hw = riverWidth(u);
  float away = smoothstep(hw, hw + 130.0, abs(d));
  float h = base + 2.6 + (roll * 1.6 + 0.35) * fr * away + 7.0 * w * w;

  // --- the ridge between one turn of the spiral and the next
  float rh = PICK(L_RIDGE, cib);
  vec2 q = p + warp * 120.0;
  float rd = ridged(q / 330.0, 7);
  float massif = 0.42 + 0.95 * sat(fbm(p / 520.0 + 9.0, 3) + 0.42);
  float foot = smoothstep(0.44 + 0.12 * roll, 1.0, w);
  float crest = pow(foot, 1.55);
  float ridgeH = rh * crest * massif * (0.28 + 1.25 * rd);
  // --- the mountain at the centre of the world
  // A broad old volcano with snow on its shoulders and the hearth of the world in its crater.
  float rim0 = ridged((p + warp * 60.0) / 150.0, 7);
  vec2 md = p / max(r, 1.0); float gully = ridged(md * 2.6 + warp * 0.5 + r / 420.0, 5);
  float mr = r + 22.0 * roll - 16.0 * (gully - 0.5) * smoothstep(20.0, 110.0, r);
  float cone = pow(sat(1.0 - mr / 244.0), 1.62);
  float mountain = 236.0 * cone * (0.93 + 0.14 * rim0 * smoothstep(10.0, 90.0, r));
  mountain = min(mountain, 168.0 + 9.0 * gnoise(md * 2.4) + 4.0 * gnoise(md * 7.0)) - 34.0 * smoothstep(30.0, 9.0, r + 5.0 * gnoise(md * 3.0));
  if (u < 0.0 || (u < T1 && d0 < 0.0)) ridgeH = mix(ridgeH, 0.0, smoothstep(330.0, 240.0, r));
  // the range comes down to the ground where the spiral runs out
  if (ub < 1.0 - T1) ridgeH *= smoothstep(-0.002, 0.034, 1.0 - T1 - ub);
  h += ridgeH + mountain;

  // --- the outer ocean: a crescent, widest where the ages of sail begin
  float uLast = phi + floor((1.0 - phi) / T1) * T1;
  float halfL = 0.5 * (radiusAt(uLast + T1) - radiusAt(uLast));
  float cn = fbm(p / 300.0 + 3.0, 4) * 0.9 + 0.22 * gnoise(p / 95.0);
  float coastR = radiusAt(uLast) + halfL * (0.66 + 0.30 * cn) ;
  float seaD = r - coastR;
  float sea = smoothstep(-6.0, 8.0, seaD);
  if (uLast > 1.0 - T1) {
    float nearSea = smoothstep(190.0, 10.0, -seaD);
    float bluff = smoothstep(0.02, 0.30, gnoise(p / 240.0 + 70.0)) ;
    float shore = mix(1.2 + 3.0 * sat(-seaD / 60.0), 13.0 + 12.0 * rd, bluff * smoothstep(0.0, -16.0, seaD));
    h = mix(h, min(h, shore + max(-seaD - 60.0, 0.0) * 0.25), nearSea);
    h = mix(h, -15.0 - 8.0 * roll, smoothstep(-3.0, 70.0, seaD));
    // islands
    // some low and sandy, some green, a few with a peak of rock
    vec2 ip = p + 26.0 * vec2(gnoise(p / 47.0), gnoise(p / 47.0 + 50.0)) + 7.0 * vec2(gnoise(p / 15.0), gnoise(p / 15.0 + 50.0));
    float iv = (gnoise(ip / 118.0 + 17.0) - 0.26) / 0.46 - 0.9 * (1.0 - smoothstep(45.0, 120.0, seaD)) - 0.9 * (1.0 - smoothstep(10.0, 130.0, rimAt(atan(p.y, p.x)) - r)); iv = min(iv, 1.0);
    float tall = sat(gnoise(p / 260.0 + 90.0) * 1.3 + 0.55);
    if (iv > -0.35) { float body = iv < 0.0 ? iv * 46.0 : 2.6 * smoothstep(0.0, 0.10, iv) + smoothstep(0.08, 1.0, iv) * mix(9.0, 74.0, tall * tall) * (0.38 + 1.05 * ridged(ip / 96.0 + 3.0, 6)); h = max(h, body); }
  }

  // --- pads: every real place gets level ground (or its own hill)
  float ground = 0.0, padK = 0.0;
  for (int i = 0; i < uPadCount; i++) {
    vec4 a = texelFetch(uPads, ivec2(i, 0), 0), b = texelFetch(uPads, ivec2(i, 1), 0);
    float dist = length(p - a.xy);
    if (dist > a.z + max(b.x, b.z) + 60.0) continue;
    float wob = dist + (b.x > 8.0 ? 7.0 * gnoise(p / 23.0) : 0.0);
    float k = 1.0 - smoothstep(a.z, a.z + b.x, wob);
    h = mix(h, a.w, k); padK = max(padK, k);
    float gr = b.z + 12.0 * gnoise(p / 31.0); if (b.y > 8.5 && b.y < 10.5) gr = max(a.z * (b.y > 9.5 ? 1.17 : 0.98) + 5.0 * gnoise(p / 9.0), b.z * (1.02 + 0.75 * gnoise(p / 74.0 + a.xy) + 0.42 * gnoise(p / 29.0) + 0.22 * gnoise(p / 11.0)));
    if (dist < gr) ground = b.y;
  }
  // rice terraces
  if (abs(ground - 7.0) < 0.5) { float st = 3.4; float f = h / st; h = (floor(f) + smoothstep(0.72, 1.0, fract(f))) * st; }

  // --- the river cuts through all of it
  if (u >= -0.001 && u <= 1.02) {
    float bank = smoothstep(hw * 0.72, hw * 1.12 + 5.0, abs(d));
    float fl = max(smoothstep(hw + 4.0, hw + 95.0, abs(d)), padK);
    h = mix(min(h, L + 2.2 + 0.8 * roll), h, fl);
    h = mix(L - 3.6, h, bank);
  }
  // harbour mouth: the river meets the sea where the ships leave
  float hm = abs((u - 0.772) * TAU_ * TURNS * r);
  if (uLast > 1.0 - T1 && d0 > 0.0 && u > 0.7 && u < 0.85 && seaD < 60.0) {
    float bank = smoothstep(30.0, 52.0, hm + 10.0 * gnoise(p / 40.0));
    h = mix(-4.0, h, bank);
  }

  // --- masks
  float slopeish = crest;
  float farm = PICK(L_FARM, ci);
  float fn = fbm(p / 210.0 + 21.0, 3) + 0.5;
  float fm = smoothstep(1.0 - farm - 0.12, 1.0 - farm + 0.12, fn + 0.10) * (1.0 - smoothstep(0.50, 0.66, w)) * (1.0 - sea) * step(0.0, u);
  float fo = PICK(L_FOREST, ci);
  float ff = fbm(p / 120.0 + 60.0, 4) + 0.5;
  float forest = smoothstep(1.0 - fo - 0.18, 1.0 - fo + 0.16, ff + 0.18 * smoothstep(0.35, 0.75, w)) * (1.0 - sea);
  oField = vec4(h, u, d, w);
  oMask = vec4(fm, forest, ground / 15.0, sea);
}`;

const NORMAL_FS = /* glsl */`
in vec2 vUv;
uniform sampler2D uField;
uniform float uExtent;
out vec4 o;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), e = textureSize(uField, 0) - 1;
  #define H(a, b) texelFetch(uField, clamp(px + ivec2(a, b), ivec2(0), e), 0).x
  float t = uExtent / float(e.x + 1);
  float dx = (H(1, 0) - H(-1, 0)) / (2.0 * t), dz = (H(0, 1) - H(0, -1)) / (2.0 * t);
  float h0 = H(0, 0), occ = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988 + 0.2; vec2 d = vec2(cos(a), sin(a)); float m = 0.0;
    for (int k = 0; k < 5; k++) { float r = k == 0 ? 2.0 : k == 1 ? 5.0 : k == 2 ? 12.0 : k == 3 ? 28.0 : 60.0; ivec2 s = ivec2(d * r); m = max(m, (H(s.x, s.y) - h0) / (r * t)); }
    occ += m / sqrt(1.0 + m * m);
  }
  float lap = (H(3, 0) + H(-3, 0) + H(0, 3) + H(0, -3)) * 0.25 - h0;
  o = vec4(dx, dz, clamp(1.0 - occ / 12.0 * 1.25, 0.1, 1.0), lap);
}`;

export class Field {
  constructor(renderer, pads) {
    this.extent = FIELD_EXTENT; this.res = FIELD_RES;
    const data = new Float32Array(MAX_PADS * 2 * 4);
    pads.forEach((p, i) => {
      if (i >= MAX_PADS) throw new Error('too many pads');
      data.set([p.x, p.z, p.r, p.h], i * 4);
      data.set([p.blend ?? 18, p.ground ?? 0, p.groundR ?? 0, p.birth ?? 0], (MAX_PADS + i) * 4);
    });
    const padTex = new THREE.DataTexture(data, MAX_PADS, 2, THREE.RGBAFormat, THREE.FloatType);
    padTex.needsUpdate = true;
    const rt = target(FIELD_RES, FIELD_RES, { count: 2, type: THREE.FloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const pass = new Pass(FIELD_FS, { uPads: { value: padTex }, uPadCount: { value: pads.length }, uExtent: { value: FIELD_EXTENT } });
    pass.render(renderer, rt);
    const nrt = target(FIELD_RES, FIELD_RES, { type: THREE.HalfFloatType });
    new Pass(NORMAL_FS, { uField: { value: rt.textures[0] }, uExtent: { value: FIELD_EXTENT } }).render(renderer, nrt);
    this.tex = rt.textures[0]; this.mask = rt.textures[1]; this.normal = nrt.texture;
    // read back once for everything that lives on the CPU
    const buf = new Float32Array(FIELD_RES * FIELD_RES * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, FIELD_RES, FIELD_RES, buf, undefined, 0);
    const n = FIELD_RES * FIELD_RES;
    this.h = new Float32Array(n); this.u = new Float32Array(n);
    for (let i = 0; i < n; i++) { this.h[i] = buf[i * 4]; this.u[i] = buf[i * 4 + 1]; }
    renderer.readRenderTargetPixels(rt, 0, 0, FIELD_RES, FIELD_RES, buf, undefined, 1);
    this.farm = new Uint8Array(n); this.forest = new Uint8Array(n); this.ground = new Uint8Array(n); this.sea = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      this.farm[i] = clamp(buf[i * 4]) * 255; this.forest[i] = clamp(buf[i * 4 + 1]) * 255;
      this.ground[i] = Math.round(buf[i * 4 + 2] * 15); this.sea[i] = clamp(buf[i * 4 + 3]) * 255;
    }
  }
  _ix(x, z) {
    const fx = (x / this.extent + 0.5) * this.res - 0.5, fz = (z / this.extent + 0.5) * this.res - 0.5;
    return [clamp(fx, 0, this.res - 1.001), clamp(fz, 0, this.res - 1.001)];
  }
  height(x, z) {
    const [fx, fz] = this._ix(x, z), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, R = this.res, k = j * R + i, h = this.h;
    return lerp(lerp(h[k], h[k + 1], a), lerp(h[k + R], h[k + R + 1], a), b);
  }
  at(arr, x, z) { const [fx, fz] = this._ix(x, z); return arr[Math.round(fz) * this.res + Math.round(fx)]; }
  slope(x, z, e = 3) { const dx = this.height(x + e, z) - this.height(x - e, z), dz = this.height(x, z + e) - this.height(x, z - e); return Math.hypot(dx, dz) / (2 * e); }
  // Level of water at a place, or null on dry land.
  water(x, z) {
    const h = this.height(x, z);
    if (this.at(this.sea, x, z) > 100) return h < 0 ? 0 : null;
    const u = this.at(this.u, x, z), L = riverLevel(u);
    return h < L - 0.3 && u >= 0 ? L : h < -0.2 ? 0 : null;
  }
}
// The outline of the disc as a function of compass angle. Twin of rimAt() plus the unfinished bite.
export { place };
