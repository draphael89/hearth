// The ground. Wild until time reaches it; then fields, roads, terraces, sand, snow and streets.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { G, share } from '../render/frame.js';
import { CHAPTER_GLSL, LAND_GLSL, FIELD_EXTENT } from './field.js';
import { SPIRAL_GLSL, DISC_R } from './time.js';
import { LAND } from './eras.js';

const v3 = (k) => `const vec3 C_${k.toUpperCase()}[${LAND.length}] = vec3[${LAND.length}](${LAND.map((l) => `vec3(${l[k].map((x) => x.toFixed(4)).join(',')})`).join(',')});\n`;
export const PALETTE_GLSL = v3('grass') + v3('dry') + v3('soil') + v3('rock');
// Ground codes used by pads.
export const GROUND = { none: 0, sand: 1, paving: 2, lawn: 3, jungle: 4, snow: 5, dirt: 6, terrace: 7, concrete: 8, poppies: 9, mud: 10, cobble: 11, savanna: 12, blossom: 13 };

const VS = /* glsl */`
in vec3 position; in vec4 chunk; uniform mat4 uViewProj; uniform sampler2D uField; uniform float uExtent; out vec3 vW;
void main() { vec2 p = chunk.xy + position.xz * chunk.z; float h = textureLod(uField, p / uExtent + 0.5, 0.0).x; vW = vec3(p.x, h - position.y * chunk.w, p.y); gl_Position = uViewProj * vec4(vW, 1.0); }`;
export const GROUND_FS = /* glsl */`
uniform sampler2D uField, uMask, uLandN, uPaint, uRim; uniform float uPass, uFrontAmt, uHeart;
// rock laid down in uneven beds
float beds(float y, vec2 p, float px) { float w = y + 26.0 * fbm(p / 170.0, 3) + 5.0 * gnoise(p / 23.0); return gnoise(vec2(w / 15.0, 1.7)) * 0.75 + gnoise(vec2(w / 5.3, 8.1)) * 0.5 * exp(-px * 0.35) + gnoise(vec2(w / 1.9, 3.3)) * 0.35 * exp(-px * 1.4); }
float crag0(vec2 q) { return ridged(q / vec2(15.0, 24.0), 3) * 3.4; }
// x = colour detail, yz = slope of the rock in the plane we are looking along
vec3 crag(vec2 q, float px) { float a = crag0(q), e = max(0.35, px * 1.3); vec2 g = vec2(crag0(q + vec2(e, 0.0)) - a, crag0(q + vec2(0.0, e)) - a) / e; return vec3(a + (px < 6.0 ? gnoise(q / vec2(3.4, 5.2)) * 0.80 * exp(-px * 0.8) : 0.0) + (px < 1.8 ? gnoise(q / 1.25) * 0.45 * exp(-px * 3.0) : 0.0) + (gnoise(q / vec2(70.0, 2.3)) * 0.45 + (px < 2.6 ? gnoise(q / vec2(40.0, 0.9)) * 0.16 * exp(-px * 2.0) : 0.0)), g); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 cropColor(float h, float ci) {
  vec3 wheat = vec3(0.47, 0.34, 0.125), green = vec3(0.125, 0.19, 0.050), young = vec3(0.21, 0.28, 0.080), plough = vec3(0.19, 0.125, 0.080), rape = vec3(0.52, 0.42, 0.07), lav = vec3(0.215, 0.165, 0.185), barley = vec3(0.42, 0.36, 0.13);
  float late = step(4.6, ci); if (h < 0.22) return wheat; if (h < 0.42) return green; if (h < 0.56) return young; if (h < 0.68) return plough; if (h < 0.80) return barley; if (h < 0.93) return late > 0.5 ? rape : wheat; return late > 0.5 && h > 0.972 ? lav : green;
}
void main() {
  vec2 p = vW.xz; float r = length(p); float th = atan(p.y, p.x); float rim = textureLod(uRim, vec2(fract(th / 6.2831853), 0.5), 0.0).r; if (r > rim) discard; if (uPass > 0.5) return;
  vec2 uv = p / uExtent + 0.5; vec4 F = textureLod(uField, uv, 0.0), M = textureLod(uMask, uv, 0.0), L = textureLod(uLandN, uv, 0.0); float dist = length(uCamPos - vW); float px = dist * 0.0011;
  // Where two turns of the spiral meet, the stored year and the distance to the river jump; reading between texels there would invent a country
  // that is in neither. So take the turn from the map and the rest from the curve itself.
  float phi = mod(th - THETA0, TAU_) / (TAU_ * TURNS), u = phi + floor((F.y - phi) * TURNS + 0.5) / TURNS, d = F.z; { float rk0 = radiusAt(u), d0 = r - rk0, hf = 0.5 * abs(radiusAt(u + sign(d0) / TURNS) - rk0); if (abs(d0) > hf * 0.93) d = d0; }
  float h = vW.y, ci = chapterIndex(clamp(u, 0.0, 1.0)); float lived = smoothstep(0.0, 0.007, uNow - u - 0.002 * gnoise(p / 40.0)) * step(0.0, u); 
  // relief finer than the height map
  float k1 = exp(-px * 0.9), k2 = exp(-px * 5.0); vec2 e = vec2(max(0.25, px), 0.0); float steep = length(L.xy);
  float amp = mix(0.10, 1.5, smoothstep(0.35, 1.1, steep)); 
  bool fine = px < 1.1; /* what is smaller than a pixel is not worked out */
  #define DET(q) (ridged((q) / 21.0, 3) * 2.2 * k1 * amp + (fine ? fbm((q) / 3.1, 3) * 0.42 * k2 * (0.25 + amp) : 0.0))
  float dt0 = 0.0; vec2 dg = vec2(0.0); if (px < 5.5) { dt0 = DET(p); dg = vec2(DET(p + e.xy) - dt0, DET(p + e.yx) - dt0) / e.x; } vec3 n = normalize(vec3(-L.x - dg.x, 1.0, -L.y - dg.y)); float slope = 1.0 - n.y;
  // cliffs are textured from the side, so that rock is not smeared down them
  float cragK = smoothstep(0.10, 0.30, slope), cr = 1.8; if (cragK > 0.0) { vec2 sw = vec2(abs(L.x), abs(L.y)) / max(steep, 1e-3); sw = pow(sw, vec2(5.0)); sw /= sw.x + sw.y; vec3 a0 = sw.x > 0.02 ? crag(vW.zy + 70.0, px) : vec3(0), a1 = sw.y > 0.02 ? crag(vW.xy, px) : vec3(0); cr = a0.x * sw.x + a1.x * sw.y; vec3 g = vec3(a1.y * sw.y, a0.z * sw.x + a1.z * sw.y, a0.y * sw.x); g *= min(1.0, 1.6 / max(length(g), 1e-3)); n = normalize(n - (g - n * dot(g, n)) * cragK * 0.75); }
  float n1 = fbm(p / 64.0, 4), n2 = fbm(p / 11.0 + 5.0, 3) * exp(-px * 0.5), n3 = px < 1.8 ? gnoise(p * 1.7) * exp(-px * 3.0) : 0.0, n4 = fbm(p / 310.0 + 31.0, 3);
  vec3 grass = PICK(C_GRASS, ci), dry = PICK(C_DRY, ci), soil = PICK(C_SOIL, ci), rock = PICK(C_ROCK, ci); grass *= vec3(1.30, 1.26, 1.15); dry *= 1.16;
  // --- wild land
  vec3 c = mix(grass, dry, smoothstep(-0.16, 0.30, n1 + n4 * 0.7 + 0.35 * n2)); c = mix(c, soil, smoothstep(0.20, 0.46, n2 * 0.8 + n1 * 0.55 - 0.02) * 0.6); { float tuft = gnoise(p * 0.62 + 2.0 * n2); c *= 1.0 + 0.30 * n2 + 0.22 * n3 + 0.16 * tuft * exp(-px * 1.6) + (px < 0.6 ? 0.16 * gnoise(p * 5.3) * exp(-px * 9.0) : 0.0); c = mix(c, c * vec3(1.25, 1.08, 0.72), smoothstep(0.1, 0.6, tuft) * 0.35 * exp(-px * 1.2)); } c = mix(c, c * vec3(0.46, 0.56, 0.46), M.g * 0.72);
  // the river's green: life follows water
  float near = exp(-pow(abs(d) / 92.0, 2.0)); vec3 lush = mix(vec3(0.088, 0.155, 0.030), vec3(0.16, 0.24, 0.05), sat(n2 + 0.5)) * 1.22; float sandA = PICK(L_SAND, ci);
  vec3 dune = vec3(0.62, 0.465, 0.285) * (1.0 + 0.12 * n1); float rip = px < 1.3 && sandA > 0.0 ? sin((p.x * 0.8 + p.y * 0.5) * 2.4 + 5.0 * gnoise(p / 9.0)) * exp(-px * 4.0) : 0.0; dune *= 1.0 + 0.05 * rip; /* the Sahara was grassland until about 3,500 BCE, and dried in patches */ float dried = smoothstep(-0.30, 0.30, smoothstep(0.255, 0.335, uNow) * 2.0 - 1.0 + 0.7 * n1 + 0.3 * n2); float desert = sat(sandA * 1.5 - near * 1.5 - 0.1 + 0.3 * n1) * step(0.0, u) * dried; c = mix(c, dune, smoothstep(0.3, 0.62, desert)); c = mix(c, lush, near * (0.30 + 0.62 * sandA) * step(0.0, u));
  // rock, scree, snow
  float rk = smoothstep(0.17, 0.33, slope + 0.10 * n2 + 0.05 * n1 + 0.035 * (cr - 1.8)); if (rk > 0.0) { float str = beds(h, p, px); vec3 rc = rock * (0.84 + 0.34 * str) * mix(vec3(1.0), vec3(1.07, 0.98, 0.90), sat(str * 1.5)) * (0.80 + 0.55 * sat(dt0 * 0.24 + 0.28)); rc *= 0.62 + 0.62 * sat(cr * 0.26); rc = mix(rc, rc * vec3(0.72, 0.82, 0.58), smoothstep(0.0, 0.35, n1) * 0.5); c = mix(c, rc, rk); }
  float ub = d > 0.0 ? u : u - 1.0 / TURNS; float cs = chapterIndex(clamp(ub, 0.0, 1.0)); float sl = mix(PICK(L_SNOW, cs), PICK(L_SNOW, ci), 0.35); if (r < 330.0) sl = mix(118.0, sl, smoothstep(230.0, 330.0, r)); float snow = smoothstep(sl - 14.0, sl + 26.0, h + 40.0 * n1 + 14.0 * n2) * smoothstep(0.52, 0.28, slope);
  // in the ice age the cold reaches every country but the warm ones: the cradle and the lands that will be desert
  float ice = iceAge(); if (ice > 0.0) { float cold = (1.0 - 0.96 * smoothstep(0.12, 0.45, sandA)) * (r < 420.0 ? smoothstep(0.115, 0.131, u) : 1.0); snow = max(snow, smoothstep(0.0, 0.30, ice * 1.5 * cold - 0.35 + 0.45 * n1 + 0.25 * n2) * smoothstep(0.50, 0.26, slope) * 0.97); }
  // --- cultivated land
  float fl = M.r * lived * smoothstep(0.30, 0.12, slope) * (1.0 - smoothstep(0.35, 0.7, desert)); float rough = 0.95; float fieldK = smoothstep(0.42, 0.58, fl);
  if (fieldK > 0.0) { vec4 z = cell(p / 155.0 + 0.25 * vec2(n1, n4)); mat2 R = rot(floor(z.z * 6.0) * 0.5236 + z.w * 0.2); vec2 q = R * p; vec2 sz = mix(vec2(19.0, 42.0), vec2(36.0, 66.0), z.w); vec2 id = floor(q / sz); id.x += floor(hash12(vec2(id.y, z.z * 99.0)) * 3.0); vec2 f = fract(q / sz); float hh = hash12(id + z.zw * 37.0); vec3 cc = cropColor(hh, ci); float row = sin(q.x * 3.9) ; cc *= 1.0 + 0.20 * row * exp(-px * 2.2) + 0.16 * n2 + 0.12 * (hash12(id + 5.0) - 0.5); vec2 ed = min(f, 1.0 - f) * sz; float edge = min(ed.x, ed.y); float zb = (z.y - z.x) * 155.0 * 0.5; edge = min(edge, zb); vec3 hedge = ci > 4.5 ? vec3(0.055, 0.085, 0.022) : vec3(0.26, 0.19, 0.10); cc = mix(hedge, cc, smoothstep(0.7, 1.5 + px, edge)); c = mix(c, cc, fieldK); }
  // --- the named ground of real places
  vec2 jit2 = vec2(ign(gl_FragCoord.xy, uFrame), ign(gl_FragCoord.yx + 37.0, uFrame)) - 0.5; vec2 jp = p + 9.0 * vec2(gnoise(p / 13.0), gnoise(p / 13.0 + 30.0)) + 4.0 * vec2(gnoise(p / 3.0), gnoise(p / 3.0 + 9.0)) + jit2 * 9.0; int gt = int(texelFetch(uMask, ivec2(clamp(jp / uExtent + 0.5, 0.0, 0.9999) * vec2(textureSize(uMask, 0))), 0).b * 15.0 + 0.5); float gk = lived; 
  if (gt > 0) { vec3 t = c; float gl = 1.0 + 0.25 * n2 + 0.2 * n3;
    if (gt == 1) t = dune; else if (gt == 2) { vec2 q = p / 2.2; vec2 id = floor(q); vec2 f = abs(fract(q) - 0.5); t = vec3(0.46, 0.40, 0.31) * (0.86 + 0.2 * hash12(id)); t = mix(t, t * 0.62, smoothstep(0.45, 0.48, max(f.x, f.y)) * exp(-px * 6.0)); t *= gl; } else if (gt == 3) t = vec3(0.105, 0.185, 0.04) * gl * (1.0 + 0.08 * sign(sin(p.x * 0.7))); else if (gt == 4) t = vec3(0.045, 0.085, 0.022) * gl; else if (gt == 5) { t = vec3(0.80, 0.84, 0.90); } else if (gt == 6) t = vec3(0.30, 0.205, 0.125) * gl; else if (gt == 7) { float w = smoothstep(0.02, 0.10, slope); t = mix(mix(vec3(0.17, 0.30, 0.05), vec3(0.28, 0.36, 0.07), hash12(floor(p / 18.0))), vec3(0.09, 0.12, 0.035), w) * gl; rough = 0.6; }
    else if (gt == 8) { vec2 f = abs(fract(p / 6.0) - 0.5); t = vec3(0.30, 0.295, 0.28) * gl * (1.0 - 0.2 * smoothstep(0.48, 0.49, max(f.x, f.y)) * exp(-px * 4.0)); } else if (gt == 9) { /* they stand in drifts, thick here and thin there */ t = mix(c, vec3(0.115, 0.16, 0.045) * gl, 0.5); float drift = smoothstep(-0.34, 0.26, n1 * 0.9 + n2 * 0.75 + 0.35 * gnoise(p / 27.0 + 4.0)); float pop = 0.50; if (px < 1.2) { vec4 q1 = cell(p * 1.25 + 0.3 * n2), q2 = cell(p * 2.3 + 17.0); float near_ = max(smoothstep(0.40, 0.24, q1.x) * step(0.22, q1.z), smoothstep(0.36, 0.20, q2.x) * step(0.45, q2.w)); pop = mix(0.50, near_, smoothstep(1.2, 0.25, px)); } t = mix(t, vec3(0.46, 0.030, 0.014), pop * drift * 0.92); } else if (gt == 10) { t = mix(c, vec3(0.150, 0.112, 0.076) * gl * (1.0 + 0.5 * n2), smoothstep(-0.42, 0.05, n1 + 0.8 * n2 + 0.22)); rough = 0.55 + 0.4 * n2; } else if (gt == 11) { vec4 q = cell(p * 2.2); t = vec3(0.23, 0.20, 0.17) * (0.8 + 0.4 * q.z) * mix(1.0, smoothstep(0.0, 0.18, q.y - q.x), exp(-px * 9.0)) * gl; } else if (gt == 12) t = mix(vec3(0.44, 0.31, 0.12), vec3(0.30, 0.22, 0.09), sat(n2 + 0.5)) * gl; else if (gt == 13) { t = vec3(0.13, 0.20, 0.05) * gl; t = mix(t, vec3(0.72, 0.42, 0.46), smoothstep(0.1, 0.5, n2 + n1) * 0.7); }
    c = mix(c, t, gk * (gt == 5 ? 1.0 : 1.0 - 0.7 * rk)); }
  // --- roads and squares, painted from above
  vec4 P = textureLod(uPaint, uv, 0.0); float rd = P.r * lived; if (rd > 0.02) { float k = P.g / max(P.r, 0.05) * 4.0; vec3 t = mix(vec3(0.25, 0.18, 0.11), soil * 1.15, 0.4); if (k > 0.5) { vec4 q = cell(p / 1.3); t = mix(vec3(0.25, 0.22, 0.17), vec3(0.32, 0.28, 0.22), q.z) * mix(1.0, smoothstep(0.0, 0.14, q.y - q.x), exp(-px * 8.0)); } if (k > 1.5) { vec4 q = cell(p * 2.4); t = mix(vec3(0.19, 0.145, 0.10), vec3(0.17, 0.15, 0.13), smoothstep(4.6, 6.4, ci)) * (0.75 + 0.5 * q.z); } if (k > 2.5) { t = vec3(0.060, 0.061, 0.066); rough = 0.75; } if (k > 3.5) { t = vec3(0.62, 0.60, 0.56); } t *= 1.0 + 0.2 * n2 + 0.15 * n3; c = mix(c, t, smoothstep(0.25, 0.6, rd)); if (k > 2.5 && k < 3.5) c = mix(c, vec3(0.62, 0.58, 0.46), smoothstep(0.5, 0.9, P.b) * smoothstep(0.5, 0.8, rd) * exp(-px * 1.2)); }
  float plaza = P.a * lived; 
  // snow lies over everything in the ice
  c = mix(c, vec3(0.80, 0.85, 0.92), snow); rough = mix(rough, 0.62, snow);
  // wet banks
  float wl = u > 0.72 && M.a > 0.02 ? 0.0 : riverLevel(clamp(u, 0.0, 1.0)); float wet = smoothstep(1.5, 0.15, h - wl) * step(0.0, u); wet = max(wet, M.a * smoothstep(1.4, 0.1, h)); vec3 bank = mix(vec3(0.33, 0.26, 0.17), vec3(0.55, 0.46, 0.31), smoothstep(0.3, 0.6, max(sandA, M.a))); c = mix(c, bank * (1.0 + 0.2 * n2), wet * 0.85); c *= 1.0 - 0.45 * smoothstep(0.7, 0.0, h - wl) * step(0.0, u); 
  Surf s = surf(c, n); s.rough = rough; s.ao = mix(0.30, 1.0, L.z); s.trans = 0.0;
  if (snow > 0.5) s.spec = 0.06;
  // the edge of time: a line of firelight crossing the land
  float fr = (uNow - u) ; float line = exp(-pow(fr / mix(0.0011, 0.00045, uGlowAmt), 2.0)) + mix(0.16, 0.05, uGlowAmt) * exp(-max(fr, 0.0) / 0.0045) * step(0.0, fr); float sp = 0.0; if (line > 0.002 && px < 4.0) { vec4 sq = cell(p * 2.6 + floor(uTime * 3.0) * 7.0); sp = smoothstep(0.16, 0.02, sq.x) * step(0.62, sq.z); } s.emit = vec3(1.0, 0.36, 0.07) * line * (0.22 + 1.6 * sp * exp(-px * 1.2) + 0.5 * sat(n2 + 0.3)) * uFrontAmt * mix(1.0, 0.14, uGlowAmt) * mix(1.0, 0.25, rk) * step(0.0, u) * step(uNow, 0.9995) * step(0.0005, uNow);
  // the hearth of the world
  if (r < 40.0) { float lava = smoothstep(21.0, 9.0, r + 5.0 * n2); float crust = smoothstep(0.02, 0.22, abs(gnoise(p / 4.2 + 0.3 * gnoise(p / 1.7 + uTime * 0.05)))); s.emit += vec3(4.6, 0.92, 0.11) * lava * mix(1.0, 0.10, crust) * uHeart * (0.85 + 0.15 * sin(uTime * 0.7)); s.emit += vec3(1.0, 0.24, 0.04) * 0.16 * uHeart * smoothstep(34.0, 12.0, r); }
  emitG(vW, s, h);
}`;

export class Terrain {
  constructor() {
    const LODS = [{ n: 134, d: 0 }, { n: 67, d: 330 }, { n: 34, d: 900 }, { n: 12, d: 3400 }]; this.lods = LODS; const C = 32, S = FIELD_EXTENT / C; this.size = S; this.group = new THREE.Group(); this.chunks = [];
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const x = (i + 0.5) * S - FIELD_EXTENT / 2, z = (j + 0.5) * S - FIELD_EXTENT / 2; if (Math.hypot(x, z) - S * 0.75 < DISC_R * 1.06) this.chunks.push([x, z]); }
    this.material = raw(VS, NOISE + SPIRAL_GLSL + CHAPTER_GLSL + LAND_GLSL + PALETTE_GLSL + LIT + GOUT + 'in vec3 vW;' + GROUND_FS, { ...litUniforms(), ...share('uField', 'uMask', 'uLandN', 'uPaint', 'uRim', 'uPass', 'uFrontAmt', 'uHeart') }, { side: THREE.DoubleSide });
    this.meshes = LODS.map(({ n }) => {
      const pos = [], idx = [], m = n + 2; for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const a = Math.min(Math.max(i - 1, 0), n) / n - 0.5, b = Math.min(Math.max(j - 1, 0), n) / n - 0.5, sk = i === 0 || j === 0 || i === m || j === m ? 1 : 0; pos.push(a, sk, b); if (i < m && j < m) { const k = j * (m + 1) + i; idx.push(k, k + m + 1, k + 1, k + 1, k + m + 1, k + m + 2); } }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const inst = new THREE.InstancedBufferAttribute(new Float32Array(this.chunks.length * 4), 4); inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('chunk', inst); g.instanceCount = 0; const me = new THREE.Mesh(g, this.material); me.frustumCulled = false; this.group.add(me); return me;
    });
    this.frustum = new THREE.Frustum(); this.box = new THREE.Box3();
  }
  // Pick chunks and detail for whichever camera is about to draw.
  select(cam, eye, pass) {
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const count = this.meshes.map(() => 0), S = this.size;
    for (const [x, z] of this.chunks) {
      this.box.min.set(x - S / 2, -40, z - S / 2); this.box.max.set(x + S / 2, 460, z + S / 2); if (!this.frustum.intersectsBox(this.box)) continue; const d = this.box.distanceToPoint(eye); let l = 0; while (l < this.lods.length - 1 && d > this.lods[l + 1].d) l++; if (pass === 'shadow') l = Math.min(l + 1, this.lods.length - 1);
      const a = this.meshes[l].geometry.attributes.chunk; a.setXYZW(count[l]++, x, z, S, 14);
    }
    this.meshes.forEach((m, i) => { m.geometry.instanceCount = count[i]; m.visible = count[i] > 0; m.geometry.attributes.chunk.needsUpdate = true; });
  }
}
