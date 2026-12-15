// Everything that moves under human power: boats, carts, engines, aircraft, and one rocket.
// Every craft is one row in a small table (uInst). The vertex shader reads the row, finds where that craft is
// on its path at uTime, and moves its wheels, oars and sails; the same sums are done here only to cull.
//
// ?craft=row sets every kind out in a row at Giza; ?craft=junk,liner only those (tools/shot.mjs --only 'none&craft=row').
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { G as FRAME, share } from '../render/frame.js';
import { SURFACE_GLSL } from '../arch/materials.js';
import { TAU, clamp, hashStr, mod, rng, toLinear, hex } from '../core/math.js';
import { SITE } from '../world/sites.js';
import { BONES, CraftKit } from './craft-parts.js';
import { SHIPS } from './craft-ships.js';
import { LAND } from './craft-land.js';
import { AIR } from './craft-air.js';
import { Routes, PW } from './craft-routes.js';
import { buildFx } from './craft-fx.js';

export const MODELS = { ...SHIPS, ...LAND, ...AIR };
const MODE = { spot: 0, path: 1, rocket: 2, drift: 3 };
const IW = 6, SPECK = 80;   // SPECK: triangles in the smallest version of any craft

// ---------- where a craft is. Shared by the bodies, their wakes, their smoke and their contrails.
export const PLACE_GLSL = /* glsl */`
uniform highp sampler2D uInst, uPath; uniform mat4 uRocket; uniform float uRocketOn;
const int PW = ${PW};
struct Craft { vec3 o; mat3 R; float dist, scale, seed, birth, edge, moving, width; };
vec4 inst(int i, int k) { return texelFetch(uInst, ivec2(k, i), 0); }
void pathAt(int row, float s, float len, float closed, out vec4 A, out vec4 B) {
  float f = closed > 0.5 ? fract(s / len) * float(PW) : clamp(s / len, 0.0, 1.0) * float(PW - 1); int a = int(f), b = closed > 0.5 ? (a + 1) % PW : min(a + 1, PW - 1); f = fract(f);
  A = mix(texelFetch(uPath, ivec2(a, row * 2), 0), texelFetch(uPath, ivec2(b, row * 2), 0), f); B = mix(texelFetch(uPath, ivec2(a, row * 2 + 1), 0), texelFetch(uPath, ivec2(b, row * 2 + 1), 0), f);
}
mat3 basis(vec3 f, vec3 up) { vec3 x = normalize(cross(up, f)); return mat3(x, cross(f, x), f); }
Craft craftAt(int i, float time) {
  vec4 a = inst(i, 0), b = inst(i, 1), c = inst(i, 3), d = inst(i, 4), e = inst(i, 5); Craft k; int mode = int(b.x + 0.5); k.birth = b.y; k.scale = b.z; k.seed = b.w; k.edge = 1.0; k.moving = 0.0; k.dist = 0.0; k.width = 20.0; vec3 f; float roll = 0.0;
  if (mode == 1) {
    float s = mod(a.y + a.z * time, d.w); k.dist = a.y + a.z * time; k.moving = a.z > 0.0 ? 1.0 : 0.0; vec4 p0, p1, p2, q0, q1, q2; float h = max(c.x, 0.5);
    pathAt(int(a.x + 0.5), s, e.x, e.y, p0, q0); pathAt(int(a.x + 0.5), s + h, e.x, e.y, p1, q1); pathAt(int(a.x + 0.5), s - h, e.x, e.y, p2, q2);
    f = normalize(p1.xyz - p2.xyz + vec3(0, 0, 1e-5)); k.o = (p1.xyz + p2.xyz) * 0.5; vec3 x = normalize(cross(vec3(0, 1, 0), f)); k.o += x * a.w * q0.x; k.width = q0.x; k.birth = max(k.birth, p0.w);
    vec2 v1 = normalize(p1.xz - p0.xz + 1e-5), v2 = normalize(p0.xz - p2.xz + 1e-5); roll = -(v1.x * v2.y - v1.y * v2.x) * e.z;
    k.edge = d.z > 0.0 ? min(s - d.x, d.y - s) / d.z : 1.0;
  } else if (mode == 3) { float w = e.w, q = k.seed * 6.2831853; k.o = a.xyz + vec3(sin(time * w + q) * e.x, sin(time * w * 1.7 + q * 2.0) * e.z, cos(time * w * 0.83 + q * 1.3) * e.y); float y = a.w + time * 0.02 * (k.seed - 0.5); f = vec3(sin(y), 0.0, cos(y)); k.moving = 1.0; roll = 0.02 * sin(time * 0.4 + q); }
  else if (mode == 2 && uRocketOn > 0.5) { k.o = uRocket[3].xyz; k.R = mat3(uRocket); k.moving = 1.0; return k; }
  else { float y = a.w; k.o = a.xyz; if (c.y > 0.0) { y += 0.03 * sin(time * 0.13 + k.seed * 40.0); k.o.xz += 0.35 * c.y * vec2(sin(time * 0.21 + k.seed * 9.0), cos(time * 0.17 + k.seed * 23.0)); } f = vec3(sin(y), 0.0, cos(y)); }
  float pitch = 0.0; if (c.y > 0.0) { float q = k.seed * 43.0; k.o.y += c.y * (0.62 * sin(time * 0.95 + q) + 0.38 * sin(time * 0.61 + q * 1.7)); roll += c.z * (0.8 + 0.2 * sin(time * 0.37 + q)) + c.w * sin(time * 0.78 + q * 2.1); pitch = e.w * sin(time * 0.95 + q + 1.1); if (mode == 1) f.y = 0.0; f = normalize(f); }
  mat3 R = basis(f, vec3(0, 1, 0)); float cr = cos(roll), sr = sin(roll), cp = cos(pitch), sp = sin(pitch); k.R = R * mat3(1, 0, 0, 0, cp, sp, 0, -sp, cp) * mat3(cr, sr, 0, -sr, cr, 0, 0, 0, 1); return k;
}
`;
const VS = /* glsl */`
#ifdef SPECK
in float iId; uniform highp sampler2D uSpeck; vec3 position; vec4 normal, color, aux, part; vec2 uv; const float bone = 0.0;
vec4 pull(int v, int k) { int t = v * 6 + k; return texelFetch(uSpeck, ivec2(t & 1023, t >> 10), 0); }
#else
in vec3 position; in vec4 normal; in vec4 color; in vec4 aux; in vec4 part; in vec2 uv; in float bone; in float iId;
#endif
uniform mat4 uViewProj; uniform float uNow, uTime; uniform highp sampler2D uBone; ${PLACE_GLSL}
out vec3 vW, vN, vL; out vec4 vC, vX; out vec2 vU; out vec3 vT; flat out float vS;
vec3 spinv(vec3 v, vec3 a, float g) { float c = cos(g), s = sin(g); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
void motion(inout vec3 p, inout vec3 n, vec3 pv, vec2 q, Craft k) {
  int bi = int(bone + 0.5); if (bi == 0) return; vec4 b0 = texelFetch(uBone, ivec2(0, bi), 0), b1 = texelFetch(uBone, ivec2(1, bi), 0); int ty = int(b0.x + 0.5); float rate = b0.y, amp = b0.z, ph = b0.w; vec3 ax = b1.xyz; float ex = b1.w, go = k.moving, sd = k.seed * 6.2831853;
  if (ty == 1) { float g = k.dist * rate / k.scale + ph; p = pv + spinv(p - pv, ax, g); n = spinv(n, ax, g); }
  else if (ty == 2) { float g = uTime * rate * (1.0 + ex * (k.seed - 0.5)) + ph + sd; p = pv + spinv(p - pv, ax, g); n = spinv(n, ax, g); }
  else if (ty == 3) { float g = ex < 0.5 ? amp * sin(k.dist * rate + ph) * go + 0.04 * sin(uTime * 0.7 + ph + sd) : amp * sin(uTime * rate + ph) * (ex > 1.5 ? go : 1.0); p = pv + spinv(p - pv, ax, g); n = spinv(n, ax, g); }
  else if (ty == 4) { float sg = pv.x > 0.0 ? 1.0 : -1.0, f = uTime * rate + ph - pv.z * 0.02 + sd; float sw = sg * amp * cos(f) * go, li = sg * (ex * sin(f) * go + 0.16 * (1.0 - go)); p = pv + spinv(spinv(p - pv, vec3(0, 0, 1), li), vec3(0, 1, 0), sw); n = spinv(spinv(n, vec3(0, 0, 1), li), vec3(0, 1, 0), sw); }
  else if (ty == 5) { float f = k.dist * rate + ph; p += amp * vec3(0.0, cos(f), sin(f)); }
  else if (ty == 6) { float f = k.dist * rate + ph, c = amp * cos(f); p.z += amp * sin(f) + sqrt(ex * ex - c * c) - ex; }
  else if (ty == 7) { float f = k.dist * rate + ph; float b = asin(amp * cos(f) / ex); p = pv + spinv(p - pv, vec3(1, 0, 0), b) + amp * vec3(0.0, cos(f), sin(f)); n = spinv(n, vec3(1, 0, 0), b); }
  else if (ty == 8) { float w = 16.0 * q.x * (1.0 - q.x) * q.y * (1.0 - q.y); p += ax * amp * w * (0.65 * sin(uTime * 0.9 + sd + q.y * 2.0) + 0.35 * sin(uTime * 2.1 + sd * 2.0 + q.x * 5.0)); }
  else if (ty == 9) { float on = step(0.42, fract(uTime * 0.085 + k.seed * 7.0)); p = pv + (p - pv) * on * (0.82 + 0.18 * sin(uTime * 37.0 + sd)); }
  else if (ty == 10) { float d = dot(p - pv, ax); vec3 side = normalize(cross(ax, vec3(0, 1, 0))); float f = uTime * rate - d * (2.4 + 1.0 / (d + 0.6)) + sd; p += side * amp * d * sin(f) / (1.0 + 0.12 * d); p.y -= d * 0.06; n = normalize(n - ax * 0.35 * cos(f)); }
  else if (ty == 11) p = pv + (p - pv) * (1.0 - go);
}
void main() {
  int i = int(iId + 0.5);
#ifdef SPECK
  int v = (i >> 12) * ${SPECK * 3} + gl_VertexID; i &= 4095; position = pull(v, 0).xyz; normal = pull(v, 1); color = pull(v, 2); aux = pull(v, 3); part = pull(v, 4); uv = pull(v, 5).xy;
#endif
  Craft k = craftAt(i, uTime); vec4 tint = inst(i, 2); float order = abs(part.w), span = 0.0045, dur = 0.0016; if (k.birth <= 0.0) k.birth = -1.0;
  float t = (uNow - (k.birth + order * span)) / dur, e1 = clamp(t, 0.0, 1.0), e2 = clamp(k.edge, 0.0, 1.0), e = e2 > 0.0 ? e1 : 0.0;
  if (e <= 0.0) { gl_Position = vec4(0.0, 0.0, -3.0, 1.0); vW = vec3(0); vN = vec3(0, 1, 0); vL = vec3(0); vC = vec4(0); vX = vec4(0); vU = vec2(0); vT = vec3(0); vS = 0.0; return; }
  vec3 p = position, n = normal.xyz; motion(p, n, part.xyz, uv, k);
  if (e < 1.0) { float q = 1.0 - e; float s = clamp(1.0 - 2.2 * q * q * q + 1.2 * q * q, 0.0, 1.2); p = part.xyz + (p - part.xyz) * s; p.y += 5.0 * q * q * q; }
  int id = int(color.a * 255.0 + 0.5); if (id == 22 && aux.z > 0.0) { float w = aux.z * 2.0; p += n * w * (sin(uTime * 2.3 + position.x * 0.9 + position.y * 0.5 + k.seed) * 0.28 + sin(uTime * 3.7 + position.x * 1.7 + k.seed * 2.0) * 0.12); }
  vec3 c = color.rgb * color.rgb; if (id == 48 || id == 51) c *= tint.rgb; vL = p * k.scale; vW = k.o + k.R * (p * k.scale); vN = k.R * n; vC = vec4(c, color.a); vX = aux; vU = uv * (id == 45 || id == 46 ? 1.0 : k.scale); vT = vec3(t, tint.a, 1.0 - e2); vS = k.seed; gl_Position = uViewProj * vec4(vW, 1.0);
}`;
const FS = NOISE + LIT + GOUT + /* glsl */`
in vec3 vW, vN, vL; in vec4 vC, vX; in vec2 vU; in vec3 vT; flat in float vS; uniform float uPass; uniform sampler2D uField;
` + SURFACE_GLSL + /* glsl */`
float dotcover(float d, float r, float aa) { return smoothstep(r + aa, r - aa, d) * min(1.0, 2.2 * r * r / (aa * aa + r * r)); }
float cov(float d, float w, float aa) { return smoothstep(w + aa, w - aa, d) * min(1.0, 1.4 * w / (aa + w * 0.4)); }
vec3 hue3(float h) { return h < 0.14 ? vec3(0.62, 0.045, 0.030) : h < 0.28 ? vec3(0.82, 0.42, 0.025) : h < 0.42 ? vec3(0.030, 0.11, 0.42) : h < 0.54 ? vec3(0.76, 0.70, 0.58) : h < 0.66 ? vec3(0.030, 0.26, 0.17) : h < 0.78 ? vec3(0.72, 0.15, 0.025) : h < 0.90 ? vec3(0.22, 0.05, 0.28) : vec3(0.06, 0.34, 0.46); }
void craftSurface(int id, vec2 u, vec3 lp, vec3 tint, vec4 ax, float lit, float px, float seed, vec3 T, vec3 B, inout Surf s) {
  vec3 n = s.n, c = tint, V = normalize(uCamPos - vW); float nv = sat(dot(n, V)), nb = fbm(u / 2.7 + seed * 9.0, 3), far1 = exp(-px * 1.6);
  if (id == 40) { c = vec3(0.016, 0.020, 0.024); s.rough = 0.08; s.spec = 0.05; s.mirror = 0.05 + 0.75 * pow(1.0 - nv, 4.0); float on = ax.y > 0.5 ? 1.0 : step(hash12(floor(lp.zy * vec2(0.62, 0.4) + 40.0) + floor(seed * 91.0)), 0.30 + 0.65 * lit); s.emit += tint * ax.z * 3.2 * uLamp * on * (0.7 + 0.3 * hash12(floor(lp.zy * 0.8) + 7.0)); }
  else if (id == 41) { float p = 0.9 + 3.0 * ax.y; float g = pow(sat(cos((uTime / p + seed) * 6.2831853)), 60.0); c *= 0.3; s.emit += tint * (0.3 * uLamp + 60.0 * ax.z * g * (0.12 + 0.88 * uLamp)); }
  else if (id == 42) { // a painted steel side with a row of portholes every deck
    vec2 sz = vec2(1.9, 2.7), q = u / sz, id2 = floor(q), f = (fract(q) - vec2(0.5, 0.55)) * sz; float aa = max(px * 0.6, 0.02); bool sq = ax.y > 0.5; float w = sq ? dotcover(max(abs(f.x) * 0.72, abs(f.y) * 0.85), 0.42, aa) : dotcover(length(f), 0.21, aa); float rim_ = sq ? 0.0 : dotcover(length(f), 0.29, aa) - w; vec2 pl = abs(fract(u / vec2(5.2, 1.35)) - 0.5);
    c *= 0.92 + 0.16 * nb; c *= 1.0 - 0.22 * smoothstep(0.488, 0.497, max(pl.x, pl.y)) * exp(-px * 7.0); c = mix(c, vec3(0.19, 0.075, 0.03), sat(ax.x) * smoothstep(0.15, 0.6, nb + 0.4 * streaks(u, px) - 0.2) * 0.6); c = mix(c, vec3(0.35, 0.25, 0.1), max(rim_, 0.0) * 0.6); c = mix(c, vec3(0.015), w); s.rough = mix(0.42, 0.1, w); s.spec = 0.05; s.mirror = 0.02 + w * 0.12; float hh = hash12(id2 + floor(seed * 77.0)); s.emit += vec3(1.0, 0.66, 0.32) * w * step(hh, 0.25 + 0.65 * lit) * (0.6 + 0.4 * hash12(id2 + 9.0)) * ax.z * 4.0 * uLamp; }
  else if (id == 43) { // a wall of steel boxes
    vec2 sz = vec2(ax.y > 0.5 ? 2.44 : 12.2, 2.6), q = u / sz, id2 = floor(q), f = fract(q), e2 = min(f, 1.0 - f) * sz; float h = hash12(id2 + floor(seed * 50.0) + floor(tint.r * 90.0)); c = h < 0.22 ? vec3(0.34, 0.060, 0.035) : h < 0.40 ? vec3(0.030, 0.095, 0.24) : h < 0.54 ? vec3(0.38, 0.38, 0.36) : h < 0.68 ? vec3(0.48, 0.17, 0.030) : h < 0.80 ? vec3(0.040, 0.19, 0.12) : h < 0.90 ? vec3(0.22, 0.035, 0.030) : vec3(0.05, 0.22, 0.33); c *= 0.85 + 0.25 * nb; float rib = sin(u.x * 22.0); if (abs(n.y) < 0.5) { n = bend(n, T, B, vec2(rib * 0.35, 0.0) * exp(-px * 9.0)); c *= 1.0 - 0.13 * (0.5 + 0.5 * rib) * exp(-px * 7.0); } c *= mix(1.0, 0.22, cov(min(e2.x, e2.y), 0.05, px * 0.5)); s.rough = 0.55; }
  else if (id == 45) { // canvas. u, v run 0..1 across the sail
    int st = int(ax.y * 5.0 + 0.5); vec2 q = u - vec2(0.5, 0.52); float k = exp(-px * 3.0), wv = fbm(u * vec2(7.0, 3.0) + seed * 5.0, 3);
    if (st == 0 || st == 2) c = mix(vec3(dot(c, vec3(0.35, 0.45, 0.20))), c, 0.45) * vec3(1.12, 0.96, 0.84);
    if (st == 1) { float f = abs(fract(u.x * 5.0 + 0.25) - 0.5); c = mix(vec3(0.68, 0.585, 0.47), tint, smoothstep(0.23, 0.27, f)); }
    else if (st == 2) { vec2 a = abs(q) * vec2(1.0, 0.92); float lo = min(a.x, a.y), hi = max(a.x, a.y); float w = 0.040 + 0.62 * hi * hi; float cr = smoothstep(0.012, -0.006, max(lo - w, hi - 0.31)); float wh = smoothstep(0.010, -0.004, max(lo - 0.012, hi - 0.20)); c = mix(c, vec3(0.52, 0.022, 0.016), cr * (1.0 - 0.85 * wh)); }
    else if (st == 3) { float b = fract(u.y * 11.0), ed = min(b, 1.0 - b); c *= 0.90 + 0.20 * hash12(vec2(floor(u.y * 11.0), floor(u.x * 4.0) + seed * 30.0)) ; c = mix(c, vec3(0.10, 0.060, 0.03), smoothstep(0.085, 0.045, ed)); n = bend(n, T, B, vec2(0.0, (b - 0.5) * 0.55)); }
    else { float f = abs(fract(u.x * 9.0) - 0.5); c *= 1.0 - 0.16 * smoothstep(0.46, 0.49, f) * k; float r = abs(fract(u.y * 4.0) - 0.5); c *= 1.0 - 0.10 * smoothstep(0.47, 0.49, r) * k; if (st == 4) c *= 0.82 + 0.4 * wv; }
    c *= 0.93 + 0.26 * wv; c = mix(c, c * vec3(0.62, 0.56, 0.48), smoothstep(0.12, 0.0, u.y) * 0.4); s.trans = 0.85; s.rough = 0.95; n = bend(n, T, B, vec2(gnoise(u * vec2(9.0, 4.0) + seed), gnoise(u * 5.0 + 4.0)) * 0.10 * far1); }
  else if (id == 46) { // a balloon: sixteen gores, painted
    float g = u.x * 16.0, gi = floor(g), gf = abs(fract(g) - 0.5); float a = hash12(vec2(floor(seed * 977.0), 3.0)), b = hash12(vec2(floor(seed * 977.0), 8.0)), m = hash12(vec2(floor(seed * 977.0), 15.0)); vec3 c1 = hue3(a), c2 = hue3(fract(a + 0.28 + 0.4 * b)), c3 = hue3(fract(a + 0.60)); float yy = u.y;
    if (m < 0.30) c = mod(gi, 2.0) < 1.0 ? c1 : c2; else if (m < 0.55) { float z = fract(yy * 5.0 + abs(fract(g * 0.5) - 0.5) * 1.1); c = z < 0.33 ? c1 : z < 0.66 ? c2 : c3; } else if (m < 0.8) { c = c1; float bd = abs(yy - 0.56 - 0.035 * cos(g * 3.14159)); c = mix(c, c2, step(bd, 0.10)); c = mix(c, c3, step(bd, 0.045)); c = mix(c, c2, step(0.90, yy)); } else { c = mod(gi + floor(yy * 9.0), 2.0) < 1.0 ? c1 : mod(gi, 4.0) < 2.0 ? c2 : c3; }
    c *= 0.88 + 0.2 * nb; c *= 1.0 - 0.30 * smoothstep(0.44, 0.50, gf) * exp(-px * 1.2); n = bend(n, T, B, vec2((fract(g) - 0.5) * 0.45, 0.0)); s.trans = 0.75; s.rough = 0.7; float on = step(0.42, fract(uTime * 0.085 + seed * 7.0)); s.emit += c * vec3(1.0, 0.62, 0.30) * (0.12 + 1.25 * on) * exp(-yy * 1.9) * uLamp * 1.1; }
  else if (id == 48) { s.rough = 0.26; s.spec = 0.05; s.mirror = (0.035 + 0.5 * pow(1.0 - nv, 5.0)); c *= 0.90 + 0.10 * nb; c = mix(c, vec3(0.20, 0.17, 0.13), (0.10 + 0.22 * smoothstep(0.1, 0.7, nb + 0.2)) * smoothstep(1.3, 0.2, lp.y) * 0.6); }
  else if (id == 51) { // an aircraft's side: u = metres along, metres above the centreline
    float aa = max(px * 0.6, 0.01); vec2 q = vec2(abs(fract(u.x / 0.56) - 0.5) * 0.56, abs(u.y - 0.42)); float w = dotcover(max(q.x * 1.3, q.y), 0.165, aa) * ax.z; c = vec3(0.80, 0.81, 0.82); c = mix(c, tint, smoothstep(0.02, -0.02, abs(u.y + 0.06) - 0.17)); c = mix(c, vec3(0.42, 0.43, 0.45), smoothstep(-0.75, -0.95, u.y)); c = mix(c, vec3(0.02), w); s.rough = 0.25; s.spec = 0.05; s.mirror = 0.05 + 0.4 * pow(1.0 - nv, 5.0); s.emit += vec3(1.0, 0.82, 0.58) * w * uLamp * 1.6 * step(hash12(vec2(floor(u.x / 0.56), seed * 40.0)), 0.8); }
  else if (id == 54) { c *= 0.5; s.emit += tint * ax.z * 9.0; }
  else if (id == 55) { vec2 f = abs(fract(u / vec2(2.9, 9.5)) - 0.5); c *= 0.95 + 0.10 * nb; c *= 1.0 - 0.16 * smoothstep(0.475, 0.495, f.x) * exp(-px * 0.7) - 0.12 * smoothstep(0.485, 0.497, f.y) * exp(-px * 0.5); n = bend(n, T, B, vec2((fract(u.x / 2.9) - 0.5) * 0.20, 0.0)); s.rough = 0.42; s.spec = 0.06; s.mirror = 0.03 + 0.2 * pow(1.0 - nv, 4.0); }
  s.albedo = clamp(c, 0.0, 0.95); s.n = n;
}
uniform float uDbg;
void main() {
  int id = int(vC.a * 255.0 + 0.5); float px = length(uCamPos - vW) * 0.0011;
  if (id == 53) { vec2 sz = max(vX.yz * 2.0, 0.02), f = abs(fract(vU / sz) - 0.5) * sz; float d = min(sz.x * 0.5 - f.x, sz.y * 0.5 - f.y), w = 0.028; float a = d < max(w, px * 0.5) ? min(1.0, w / max(px * 0.5, w) * 1.3) : 0.0; if (a <= (uPass > 0.5 ? 0.6 : ign(gl_FragCoord.xy, uFrame))) discard; }
  if (vT.z > 0.0 && ign(gl_FragCoord.xy, uPass > 0.5 ? 0.0 : uFrame) < vT.z) discard;   // at the ends of its stretch a craft thins out like something going into haze
  if (uPass > 0.5) return; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 T = abs(n.y) > 0.999 ? vec3(1, 0, 0) : normalize(cross(vec3(0, 1, 0), n)); vec3 B = cross(n, T); float ground = textureLod(uField, vW.xz / uExtent + 0.5, 0.0).x;
  Surf s = surf(vC.rgb, n); if (id < 40) surfaceOf(id, vU, vL, vC.rgb, vX, vT.y, 0.2, px, vS, T, B, s); else craftSurface(id, vU, vL, vC.rgb, vX, vT.y, px, vS, T, B, s);
  float foot = sat((vW.y - ground) / 0.7); s.ao *= 0.70 + 0.30 * foot;
  float heat = exp(-max(vT.x - 0.75, 0.0) * 1.9) * step(vT.x, 6.0) ; s.emit += vec3(1.0, 0.30, 0.055) * heat * 1.15 * (0.25 + 0.75 * smoothstep(0.2, 0.8, gnoise(vU * 1.6) + 0.5));
  emitG(vW, s, ground);
}`;

// ---------- models
const geoCache = new Map();
function bake(name) {
  if (geoCache.has(name)) return geoCache.get(name); const m = MODELS[name], out = { name, m };
  for (const lod of ['near', 'far']) {
    const k = new CraftKit(hashStr(name), lod === 'near'); (m.build)(k); const o = k.finish(), g = o.solid; out[lod] = g; out[lod + 'Tris'] = g.index.count / 3 | 0; if (lod === 'near') { out.smokes = o.smokes; out.lamps = o.lamps; const b = g.boundingSphere; out.r = b.radius; out.c = b.center.clone(); }
  }
  geoCache.set(name, out); return out;
}

// The smallest version: the far model with its corners drawn together on a coarse grid, so the outline stays whole, then the
// largest SPECK triangles of what is left. Every kind's goes into one texture, and one draw call covers every distant craft.
function speck(g, out, at) {
  const A = g.attributes, ix = g.index.array, pos = A.position.array, n = ix.length / 3; g.computeBoundingBox(); const b = g.boundingBox, size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z], lo = [b.min.x, b.min.y, b.min.z], big = Math.max(...size);
  const P = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], area = (a, c, d) => { const u = [0, 1, 2].map((k) => c[k] - a[k]), v = [0, 1, 2].map((k) => d[k] - a[k]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
  let best = []; for (let res = 16; res >= 4; res--) {
    const cell = size.map((q) => Math.max(q / Math.max(2, Math.round(res * Math.sqrt(q / big))), 1e-4)), sum = new Map(), key = (p) => p.map((q, k) => Math.round((q - lo[k]) / cell[k])).join(), K = [];
    for (let i = 0; i < n; i++) { const v = [0, 1, 2].map((k) => ix[i * 3 + k]), p = v.map(P), w = area(...p) + 1e-6; p.forEach((q, k) => { const c = key(q); K.push(c); const e = sum.get(c) || [0, 0, 0, 0]; for (let m = 0; m < 3; m++) e[m] += q[m] * w; e[3] += w; sum.set(c, e); }); }
    const at3 = (c) => { const e = sum.get(c); return [e[0] / e[3], e[1] / e[3], e[2] / e[3]]; }, seen = new Map();
    for (let i = 0; i < n; i++) { const c = [K[i * 3], K[i * 3 + 1], K[i * 3 + 2]]; if (c[0] === c[1] || c[1] === c[2] || c[0] === c[2]) continue; const p = c.map(at3), w = area(...p), o = area(...[0, 1, 2].map((k) => P(ix[i * 3 + k]))), id = [...c].sort().join('|'), e = seen.get(id); if (!e || o > e.o) seen.set(id, { i, p, w, o }); }
    best = [...seen.values()].sort((x, y) => Math.sqrt(y.w * y.o) - Math.sqrt(x.w * x.o)); if (best.length <= SPECK * 1.25) break;
  }
  best.slice(0, SPECK).forEach(({ i, p }, t) => [0, 1, 2].forEach((k) => { const v = ix[i * 3 + k], o = (at + t * 3 + k) * 24; out.set(p[k], o); const put = (a, q) => { for (let m = 0; m < a.itemSize; m++) out[o + q + m] = a.getComponent(v, m); }; put(A.normal, 4); put(A.color, 8); put(A.aux, 12); put(A.part, 16); put(A.uv, 20); }));
}

export function create(ctx) {
  const { field, wonders } = ctx, G = ctx.G || FRAME; const params = new URLSearchParams(globalThis.location?.search || ''); const t0 = performance.now();
  const solid = new THREE.Group(); solid.name = 'craft'; const R = new Routes(field); const debug = params.get('craft'); const list = [];   // one entry per craft
  // add a craft. at: { mode, ... } see rows() below
  const add = (kind, o) => { const b = MODELS[kind]; if (!b) { console.warn('craft: unknown kind', kind); return null; } const it = { kind, scale: 1, birth: 0, seed: 0.5, tint: [1, 1, 1], lit: 0.7, ...o, m: b }; it.i = list.length; list.push(it); return it; };
  if (debug) debugRow(debug, add, field); else { placed(ctx, add); R.populate(add, ctx); }

  // ---------- tables the shader reads
  const N = Math.max(1, list.length), inst = new Float32Array(N * IW * 4);
  const rows = (it) => {
    const m = it.m, w = m.water && !it.dry ? 1 : 0, d = inst, o = it.i * IW * 4, p = it.path, L = p ? p.len : 1; const bob = w * (it.bob ?? m.bob ?? 0.1), sc = it.scale;
    d.set(p ? [p.row, it.s0, it.speed, it.lane || 0] : [it.x, it.y, it.z, it.yaw || 0], o); d.set([it.rocket ? MODE.rocket : p ? MODE.path : it.drift ? MODE.drift : MODE.spot, it.birth, sc, it.seed], o + 4); d.set([...it.tint, it.lit], o + 8);
    d.set([it.base ?? m.base ?? 2, bob, w * (it.heel ?? (p || it.sailing ? m.heel ?? 0 : 0)), w * (m.roll ?? 0.03)], o + 12); d.set(p ? [it.a ?? 0, it.b ?? L, it.fade ?? 0, it.period ?? L] : [0, 0, 0, 1], o + 16); d.set(it.drift ? it.drift : [L, p?.closed ? 1 : 0, it.bank ?? m.bank ?? 0, w * (m.pitch ?? 0.012)], o + 20);
  };
  list.forEach(rows);
  const ftex = (data, w, h) => { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
  const instTex = ftex(inst, IW, N), pathTex = R.texture(ftex); const used = [...new Set(list.map((i) => i.kind))].map(bake);
  const bones = new Float32Array(Math.max(1, BONES.length) * 8); BONES.forEach((b, i) => bones.set([b.type, b.rate, b.amp, b.phase, ...b.axis, b.q], i * 8)); const boneTex = ftex(bones, 2, BONES.length);
  const table = { uInst: { value: instTex }, uPath: { value: pathTex }, uBone: { value: boneTex }, uRocket: { value: new THREE.Matrix4() }, uRocketOn: { value: 0 } };
  const mat = raw(VS, FS, { ...litUniforms(), ...share('uPass', 'uField', 'uLamp'), ...table, uDbg: { value: 0 } }, { side: THREE.DoubleSide });

  // ---------- one mesh per kind and detail level; the visible ones are named by an index each pass
  const groups = used.map((b) => {
    const items = list.filter((i) => i.kind === b.name); items.forEach((i) => { i.r = b.r * i.scale; i.c = b.c.clone().multiplyScalar(i.scale); });
    const mk = (g, lod) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(items.length), 1); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iId', a); g.instanceCount = 0; const me = new THREE.Mesh(g, mat); me.frustumCulled = false; me.visible = false; me.name = `craft.${b.name}.${lod}`; solid.add(me); return { me, a, n: 0, last: '' }; };
    return { b, items, near: mk(b.near, 'near'), far: mk(b.far, 'far') };
  });
  const sw = 1024, sv = used.length * SPECK * 3, sh = Math.ceil((sv * 6) / sw), sd = new Float32Array(sw * sh * 4); used.forEach((b, i) => { b.row = i; speck(b.far, sd, i * SPECK * 3); });
  const speckMat = raw('#define SPECK\n' + VS, FS, { ...mat.uniforms, uSpeck: { value: ftex(sd, sw, sh) } }, { side: THREE.DoubleSide }); const sg = new THREE.InstancedBufferGeometry(); sg.setIndex([...Array(SPECK * 3).keys()]); const sa = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); sa.setUsage(THREE.DynamicDrawUsage); sg.setAttribute('iId', sa); sg.instanceCount = 0;
  const specks = { me: new THREE.Mesh(sg, speckMat), a: sa, n: 0 }; specks.me.frustumCulled = false; specks.me.visible = false; specks.me.name = 'craft.specks'; solid.add(specks.me);
  const track = debug ? null : R.buildTrack(solid, ctx); const fx = buildFx({ list, table, G, groups, solid, ctx, R });

  // ---------- where things are, on the CPU, for culling and for anyone who asks
  const P = new Float32Array(N * 4); let at = NaN, atNow = NaN; const A = [0, 0, 0, 0], B = [0, 0, 0, 0];
  const where = (it, time, out) => {
    if (it.path) { const s = mod(it.s0 + it.speed * time, it.period ?? it.path.len), h = Math.max(it.base ?? it.m.base ?? 2, 0.5); it.path.at(s + h, A); it.path.at(s - h, B); out[0] = (A[0] + B[0]) / 2; out[1] = (A[1] + B[1]) / 2; out[2] = (A[2] + B[2]) / 2; if (it.lane) { const dx = A[0] - B[0], dz = A[2] - B[2], l = Math.hypot(dx, dz) || 1, w = it.path.width(s) * it.lane; out[0] += (dz / l) * w; out[2] -= (dx / l) * w; } out[3] = it.fade > 0 && (s < it.a || s > it.b) ? 0 : Math.max(it.birth, A[3]) + 1e-6; return out; }
    if (it.drift) { const [ex, ez, ey, w] = it.drift, q = it.seed * TAU; out[0] = it.x + Math.sin(time * w + q) * ex; out[1] = it.y + Math.sin(time * w * 1.7 + q * 2) * ey; out[2] = it.z + Math.cos(time * w * 0.83 + q * 1.3) * ez; } else if (it.rocket && table.uRocketOn.value > 0.5) { const e = table.uRocket.value.elements; out[0] = e[12]; out[1] = e[13]; out[2] = e[14]; } else { out[0] = it.x; out[1] = it.y; out[2] = it.z; } out[3] = it.birth + 1e-6; return out;
  };
  const tmp = [0, 0, 0, 0]; const locateAll = (time, now) => { if (time === at && now === atNow) return; at = time; atNow = now; for (const it of list) { const o = it.i * 4; if (it.still) { P[o] = it.x; P[o + 1] = it.y; P[o + 2] = it.z; P[o + 3] = it.birth + 1e-6; continue; } if (it.birth > now) { P[o + 3] = it.birth; continue; } if (it.fade > 0) { const s = mod(it.s0 + it.speed * time, it.period ?? it.path.len); if (s < it.a || s > it.b) { P[o + 3] = 0; continue; } } where(it, time, tmp); P[o] = tmp[0]; P[o + 1] = tmp[1]; P[o + 2] = tmp[2]; P[o + 3] = tmp[3]; } }; for (const it of list) it.still = !it.path && !it.drift && !it.rocket;
  const fr = new THREE.Frustum(), sp = new THREE.Sphere(), m4 = new THREE.Matrix4(); const stats = { drawn: 0, tris: 0, calls: 0 }, solo = { kind: '' };
  const pl = new Float32Array(24); const lods = groups.flatMap((g) => [g.near, g.far]).concat(specks);
  const put = (t, id) => { if (t.a.array[t.n] !== id) { t.a.array[t.n] = id; t.dirty = true; } t.n++; };
  function select(cam, eye, pass, now, rad) {
    locateAll(G.uTime.value, now); fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const shadow = pass === 'shadow', H = G.uRes.value.y || 720, e5 = cam.projectionMatrix.elements[5]; if (!shadow) { stats.drawn = stats.tris = stats.calls = 0; }
    fr.planes.forEach((p, i) => { pl[i * 4] = p.normal.x; pl[i * 4 + 1] = p.normal.y; pl[i * 4 + 2] = p.normal.z; pl[i * 4 + 3] = p.constant; }); const ex = eye.x, ey = eye.y, ez = eye.z; for (const t of lods) t.n = 0;
    for (const g of groups) { const nearPx = g.b.m.nearPx ?? 95, tag = g.b.row * 4096;
      for (const it of g.items) {
        const o = it.i * 4, b = P[o + 3], r = it.r; if (!shadow) it.seen = 0; if (!b || (now < b && b > 2e-6) || (shadow && r < rad / 300)) continue; if (solo.kind && it.kind !== solo.kind) continue;
        let x = P[o], y = P[o + 1] + it.c.y, z = P[o + 2]; if (it.flight != null) { const e = table.uRocket.value.elements; x = e[12] + e[4] * it.c.y; y = e[13] + e[5] * it.c.y; z = e[14] + e[6] * it.c.y; }
        let q = 0; for (; q < 24; q += 4) if (pl[q] * x + pl[q + 1] * y + pl[q + 2] * z + pl[q + 3] < -r) break; if (q < 24) continue;
        const dx = x - ex, dy = y - ey, dz = z - ez, dist = Math.sqrt(dx * dx + dy * dy + dz * dz); let lod;
        if (shadow) lod = r > rad / 14 && dist < r * 14 ? 2 : r > rad / 18 ? 1 : 0; else { const px = (r * e5 * H) / Math.max(dist - r * 0.5, 1); if (px < 1.2) continue; it.seen = px; lod = px > nearPx ? 2 : px > 11 ? 1 : 0; }
        if (solo.lod !== undefined) lod = solo.lod; if (lod) put(lod > 1 ? g.near : g.far, it.i); else put(specks, it.i + tag);
      } }
    for (const t of lods) { t.me.visible = t.n > 0; if (!t.n) continue; t.me.geometry.instanceCount = t.n; if (t.dirty) { t.dirty = false; t.a.clearUpdateRanges(); t.a.addUpdateRange(0, t.n); t.a.needsUpdate = true; } if (!shadow) { stats.drawn += t.n; stats.calls++; stats.tris += (t.n * t.me.geometry.index.count) / 3; } }
    if (!shadow) stats.specks = specks.n; track?.select(fr, eye, shadow, now, rad); fx.select(fr, eye, shadow, now);
  }
  // ---------- the rocket
  const rk = list.find((i) => i.rocket); const fly = rocketFlight(rk, table, field); const launch = (t = null) => { at = NaN; return fly(t); };   // the rocket moved though the clock may not have: place it again before culling
  const kinds = used.map((b) => `${b.name} ${b.nearTris}/${b.farTris}`); console.log('craft', list.length, 'instances,', used.length, 'kinds,', (performance.now() - t0) | 0, 'ms |', kinds.join(', '));
  return { solid, fx: fx.group, select, update: (time, now) => { locateAll(time, now); fx.update(time, now); }, launch, stats, solo, list, groups, kinds, track, routes: R, plumes: fx.plumes, where: (i, time) => where(list[i], time, [0, 0, 0, 0]) };
}

// ---------- craft the builders asked for
// A builder asks for a kind of boat; a place older than that kind gets what was afloat there at the time. [kind, scale]
function inPeriod(kind, u) {
  if (u === undefined) return null; if (kind === 'barge' && u < 0.850) return u < 0.616 ? ['merchantman', 0.85] : u < 0.740 ? ['cog', 0.85] : u < 0.826 ? ['flyboat', 1] : ['coalbarge', 1];
  if (kind === 'felucca' && u < 0.600) return u < 0.502 ? ['plankboat', 0.8] : ['merchantman', 0.7]; if (kind === 'sloop' && u < 0.895) return ['flyboat', 0.9]; return null;
}
function placed({ wonders, field }, add) {
  const n = {}, trains = []; let rocket = null; for (const c of wonders.craft) { const i = (n[c.kind] = (n[c.kind] || 0) + 1), r = rng(hashStr(`${c.site}${c.kind}${i}`)); let kind = c.kind; const m = MODELS[kind]; if (!m) { console.warn('craft: unknown kind', kind, 'at', c.site); continue; } if (m.pick) kind = m.pick(c, r); const old = inPeriod(kind, c.u); if (old) kind = old[0]; if (c.furled && MODELS[kind + 'Furled']) kind += 'Furled';
    const scale = kind === 'millsails' ? 0.78 * (c.size ?? 13) / 13 : (c.size ?? c.scale ?? 1) * (old?.[1] ?? 1); const it = add(kind, { x: c.x, y: c.y, z: c.z, yaw: c.yaw || 0, scale, birth: c.birth, seed: r(), tint: c.tint ? tintOf(c.tint) : (m.tints ? tintOf(r.pick(m.tints)) : [1, 1, 1]), lit: c.lit ?? 0.75, rocket: c.kind === 'rocket', dry: MODELS[kind].water && field.water(c.x, c.z) === null }); if (it?.rocket) rocket = it; if (kind === 'steamtrain') trains.push({ ...it });
    const out = it && bake(kind), cs = Math.cos(it.yaw), sn = Math.sin(it.yaw), W = (p) => ({ x: it.x + (cs * p.x + sn * p.z) * scale, y: it.y + p.y * scale, z: it.z + (-sn * p.x + cs * p.z) * scale }); for (const s of out.smokes) wonders.smokes.push({ ...s, ...W(s), size: s.size * scale, birth: it.birth, u: c.u, site: c.site }); for (const l of out.lamps) wonders.lamps?.push({ ...l, ...W(l), birth: it.birth, site: c.site }); }
  for (const it of trains) { let b = 6.1; for (const [k, h] of [['tender', 3.9], ['coachcar', 9.3], ['coachcar', 9.3]]) { b += h; add(k, { ...it, x: it.x - Math.sin(it.yaw) * b, z: it.z - Math.cos(it.yaw) * b, seed: mod(it.seed + b * 0.01, 1), m: undefined }); b += h; } }
  if (!rocket) { const s = SITE.saturn; add('rocket', { x: s.x, y: s.h, z: s.z, yaw: s.yaw, birth: s.u, seed: 0.4, rocket: true }); }
}
export const tintOf = (c) => (typeof c === 'number' ? toLinear(hex(c)) : c);

// ---------- everything in a row, smallest first, on the sand at Giza (or at &at=u,d)
function debugRow(which, add, field) {
  const kinds = which === 'row' ? Object.keys(MODELS).filter((k) => !MODELS[k].alias) : which.split(','); const s = SITE.giza, c = Math.cos(s.yaw), n = Math.sin(s.yaw); const sized = kinds.map((k) => { const b = bake(k), g = b.near; g.computeBoundingBox(); const q = g.boundingBox; return { k, w: (q.max.x - q.min.x) * 1.25 + 4, d: q.max.z - q.min.z, lift: Math.max(0, -q.min.y) }; }).sort((a, b) => a.d - b.d);
  const top = (x, z, k) => { const d = sized.find((q) => q.k === k), C = Math.ceil(d.w / 12), D = Math.ceil(d.d / 12); let h = Math.max(s.h, 0); for (let i = -C; i <= C; i++) for (let j = -D; j <= D; j++) { const a = (i / C / 2) * d.w, b = (j / D / 2) * d.d; h = Math.max(h, field.height(x + c * a + n * b, z - n * a + c * b)); } return h + 0.15; };
  const spots = []; let z = 0, row = [], w = 0; const flush = () => { if (!row.length) return; const D = Math.max(...row.map((r) => r.d)); let x = -w / 2; for (const r of row) { spots.push([r.k, x + r.w / 2, z + D / 2, r.lift]); x += r.w; } z += D + 6; row = []; w = 0; }; for (const r of sized) { if (w + r.w > 170) flush(); row.push(r); w += r.w; } flush(); const tot = z;
  spots.forEach(([k, x, zz, lift], i) => { const Z = tot / 2 - zz, X = s.x + c * x + n * Z, ZZ = s.z - n * x + c * Z; const r = rng(i + 3), m = MODELS[k]; add(k, { x: X, y: top(X, ZZ, k) + lift, z: ZZ, yaw: s.yaw, birth: 0, seed: r(), tint: m.tints ? tintOf(m.tints[0]) : k === 'barge' ? tintOf(0x2f4a3a) : [1, 1, 1], rocket: k === 'rocket', dry: true, sailing: true }); });
}

// ---------- the climb. t = seconds since ignition (null: standing on the pad).
// Returns { t, pos, dir (unit, nose), nozzle, exhaust (unit), thrust 0..1, altitude, speed, scale, radius }, all in world metres.
const HOLD = 3.2;
function rocketFlight(it, table, field) {
  if (!it) return () => null; const dt = 0.05, T = 240, n = Math.round(T / dt), tab = new Float32Array((n + 1) * 4); const len = Math.hypot(it.x, it.z) || 1, ox = it.x / len, oz = it.z / len; let h = 0, x = 0, v = 0;
  for (let i = 0; i <= n; i++) { const t = i * dt, a = 1.75 + 0.032 * t + 0.00052 * t * t; const k = clamp((t - 13) / 118), th = 1.36 * k * k * (3 - 2 * k); tab.set([h, x, v, th], i * 4); v += a * dt; h += v * Math.cos(th) * dt; x += v * Math.sin(th) * dt; }
  const up = new THREE.Vector3(), q = new THREE.Vector3(), w = new THREE.Vector3(), M = table.uRocket.value;
  return (t = null) => {
    const on = t !== null && t !== undefined; let hh = 0, xx = 0, vv = 0, th = 0, shake = 0; if (on) { const f = clamp((t - HOLD) / dt, 0, n - 1e-3), i = f | 0, g = f - i, j = i * 4; [hh, xx, vv, th] = [0, 1, 2, 3].map((c) => tab[j + c] + (tab[j + 4 + c] - tab[j + c]) * g); shake = 0.03 * Math.sin(t * 61) * clamp(t / HOLD) * Math.exp(-hh / 90); }
    up.set(ox * Math.sin(th), Math.cos(th), oz * Math.sin(th)); const px = it.x + ox * xx + shake, py = it.y + hh, pz = it.z + oz * xx; q.set(Math.sin(it.yaw), 0, Math.cos(it.yaw)); w.crossVectors(up, q).normalize(); q.crossVectors(w, up); M.makeBasis(w, up, q).scale(new THREE.Vector3(1, 1, 1)); M.setPosition(px, py, pz); table.uRocketOn.value = on ? 1 : 0; it.flight = on ? t : null;
    const thrust = on ? clamp(t / 1.6) : 0; return { t: on ? t : null, pos: [px, py, pz], dir: up.toArray(), nozzle: [px + up.x * 0.4, py + up.y * 0.4, pz + up.z * 0.4], exhaust: [-up.x, -up.y, -up.z], thrust, altitude: hh, speed: vv, scale: it.scale, radius: 5.05 * it.scale };
  };
}
