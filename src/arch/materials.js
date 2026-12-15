// One material for everything people ever made. Each vertex carries a material id, a tint and a uv in
// metres; the surface is worked out here, so stone courses, bricks and tiles are always true to size.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { G, share } from '../render/frame.js';

export const MAT = { plain: 0, ashlar: 1, megalith: 2, rubble: 3, brick: 4, adobe: 5, plaster: 6, marble: 7, planks: 8, timber: 9, thatch: 10, tile: 11, glazed: 12, slate: 13, shingle: 14, copper: 15, steel: 16, gold: 17, curtain: 18, windows: 19, concrete: 20, asphalt: 21, cloth: 22, foliage: 23, rock: 24, lamp: 25, fire: 26, pool: 27, snow: 28, hide: 29, bronze: 30, panel: 31, reed: 33, paving: 34, turf: 35, stained: 36 };

const VS = /* glsl */`
in vec3 position; in vec4 normal; in vec4 color; in vec4 aux; in vec4 part; in vec2 uv;
in vec4 iA; in vec4 iB; in vec4 iC;     // iA: x y z yaw   iB: scale, birth, span, seed   iC: tint rgb, lit share
uniform mat4 uViewProj; uniform float uNow, uTime;
out vec3 vW, vN, vL; out vec4 vC, vX; out vec2 vU; out vec3 vT; flat out float vS;
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
void main() {
  float seed = iB.w, order = abs(part.w), span = max(iB.z, 1e-5), dur = span * 0.30 + 0.0006; float t = (uNow - (iB.y + order * span)) / dur; float e = clamp(t, 0.0, 1.0);
  if (e <= 0.0) { gl_Position = vec4(0.0, 0.0, -3.0, 1.0); vW = vec3(0); vN = vec3(0, 1, 0); vL = vec3(0); vC = vec4(0); vX = vec4(0); vU = vec2(0); vT = vec3(0); vS = 0.0; return; }
  vec3 p = position; float hh = h1(dot(part.xyz, vec3(1.7, 3.1, 2.3)) + seed); float q = 1.0 - e; 
  if (e < 1.0) { if (part.w < 0.0) { p.y = part.y + (p.y - part.y) * (1.0 - q * q * q); } else { float s = 1.0 + 2.2 * pow(e - 1.0, 3.0) + 1.2 * pow(e - 1.0, 2.0); s = clamp(s, 0.0, 1.2); p = part.xyz + (p - part.xyz) * s; float a = (hh - 0.5) * 1.6 * q * q; vec3 o = p - part.xyz; o.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * o.xz; p = part.xyz + o + vec3((hh - 0.5) * 9.0, 7.0 + 15.0 * hh, (h1(hh * 7.0) - 0.5) * 9.0) * q * q * q; } }
  vec3 n = normal.xyz; float c = cos(iA.w), s = sin(iA.w); mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  int id = int(color.a * 255.0 + 0.5); if (id == 22) { float w = aux.z * 2.0; p += n * w * (sin(uTime * 2.3 + position.x * 0.9 + position.y * 0.5 + seed) * 0.28 + sin(uTime * 3.7 + position.x * 1.7 + seed * 2.0) * 0.12); }
  vL = p * iB.x; vW = iA.xyz + R * (p * iB.x); vN = R * n; vC = vec4(color.rgb * color.rgb * iC.rgb, color.a); vX = aux; vU = uv * iB.x; vT = vec3(t, iC.a, (uNow - iB.y)); vS = seed; gl_Position = uViewProj * vec4(vW, 1.0);
}`;

export const SURFACE_GLSL = /* glsl */`
// height of a running-bond course pattern; returns (joint 0..1, per-block random, block edge shade)
vec3 bond(vec2 u, vec2 sz, float jw, float px) { float row = floor(u.y / sz.y); u.x += (mod(row, 2.0) * 0.5 + 0.17 * hash12(vec2(row, 3.0))) * sz.x; vec2 id = vec2(floor(u.x / sz.x), row), f = fract(u / sz), e = min(f, 1.0 - f) * sz; float d = min(e.x, e.y); float w = max(jw, px * 0.7); float j = smoothstep(w, w * 0.3, d) * min(1.0, jw / w * 1.2); return vec3(j, hash12(id + 17.0), d); }
float streaks(vec2 u, float px) { return sat(0.5 + fbm(vec2(u.x / 1.3, u.y / 9.0), 3) * 1.4) ; }
vec3 lampColor(float h, float electric) { vec3 candle = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.55, 0.20), h); vec3 el = h < 0.62 ? vec3(1.0, 0.68, 0.36) : h < 0.86 ? vec3(1.0, 0.86, 0.66) : vec3(0.72, 0.86, 1.0); return mix(candle, el, electric); }
uniform float uLamp;
// Bend the normal by a height difference in the plane of the surface.
vec3 bend(vec3 n, vec3 T, vec3 B, vec2 g) { return normalize(n - T * g.x - B * g.y); }
void surfaceOf(int id, vec2 u, vec3 lp, vec3 tint, vec4 ax, float lit, float age, float px, float seed, vec3 T, vec3 B, inout Surf s) {
  vec3 n = s.n; float far1 = exp(-px * 1.6), far2 = exp(-px * 7.0); float electric = step(0.5, ax.w); float nb = fbm(u / 3.7 + seed, 4), ns = fbm(u * 2.3 + seed * 3.0, 3) * far1; vec3 c = tint; float grime = sat(ax.x + age * 0.35); s.rough = 0.88;
  if ((id == 18 || id == 19) && abs(n.y) > 0.75) id = 100;   // a flat roof has no windows in it
  if (id == 1 || id == 2 || id == 3) {
    vec2 sz = id == 1 ? vec2(1.25, 0.52) : id == 2 ? vec2(2.3, 1.25) : vec2(0.62, 0.30); float jw = id == 2 ? 0.05 : id == 1 ? 0.022 : 0.04; if (id == 3) u += 0.10 * vec2(gnoise(u * 2.1), gnoise(u * 2.1 + 9.0)) * far1; vec3 b = bond(u, sz, jw, px);
    c *= 0.80 + 0.34 * mix(0.5, b.y, exp(-px * 1.1)) + 0.30 * nb + 0.25 * ns; c = mix(c, c * 0.42, b.x * 0.85); float sk = streaks(u, px); c = mix(c, c * vec3(0.62, 0.58, 0.52), grime * smoothstep(0.42, 0.95, sk) * 0.75); c = mix(c, vec3(0.16, 0.18, 0.09), grime * smoothstep(0.18, 0.55, nb) * 0.35 * sat(0.6 + n.y)); n = bend(n, T, B, vec2(ns, gnoise(u * 3.1)) * 0.16 * far1 + (b.y - 0.5) * 0.06 * far1); s.ao = 1.0 - b.x * 0.35;
  } else if (id == 4) { vec3 b = bond(u, vec2(0.235, 0.078), 0.011, px); float k = exp(-px * 22.0); c *= 0.82 + 0.5 * (b.y - 0.5) * k + 0.28 * nb + 0.12 * (hash12(floor(u / vec2(0.47, 0.156))) - 0.5) * exp(-px * 9.0); c = mix(c, vec3(0.46, 0.42, 0.37), b.x * k * 0.72 + (1.0 - k) * 0.10); c = mix(c, c * 0.42, grime * smoothstep(0.35, 0.9, streaks(u, px)) * 0.8); n = bend(n, T, B, vec2(0.0, ns * 0.05));
  } else if (id == 5) { vec3 b = bond(u, vec2(0.42, 0.16), 0.02, px); c *= 0.88 + 0.34 * nb + 0.20 * ns; c = mix(c, c * 0.78, b.x * exp(-px * 11.0) * 0.5); c = mix(c, c * vec3(0.70, 0.62, 0.55), smoothstep(0.45, 0.95, streaks(u, px)) * (0.35 + 0.4 * grime)); n = bend(n, T, B, vec2(ns, nb) * 0.14 * far1); s.rough = 0.96;
  } else if (id == 6) { c *= 0.92 + 0.20 * nb + 0.08 * ns; c = mix(c, c * vec3(0.66, 0.62, 0.56), smoothstep(0.48, 1.0, streaks(u, px)) * (0.22 + 0.6 * grime)); c = mix(c, c * 0.72, smoothstep(1.4, 0.0, lp.y) * 0.4 * (0.5 + nb)); n = bend(n, T, B, vec2(ns) * 0.05);
  } else if (id == 7) { float v = abs(gnoise(u * 0.8 + 1.6 * vec2(nb, ns) + seed)); vec3 b = bond(u, vec2(1.9, 0.95), 0.008, px); c *= 0.93 + 0.10 * nb + 0.05 * (b.y - 0.5); c = mix(c * vec3(0.78, 0.77, 0.78), c, smoothstep(0.0, 0.10, v)); c = mix(c, c * 0.6, b.x * 0.5); c = mix(c, c * vec3(0.80, 0.70, 0.54), grime * smoothstep(0.4, 0.95, streaks(u, px)) * 0.55); s.rough = 0.48; s.spec = 0.05;
  } else if (id == 8 || id == 9) { float w = id == 8 ? 0.19 : 0.34; float i = floor(u.x / w), f = fract(u.x / w); float gr = fbm(vec2(u.x * 16.0 + i * 7.0, u.y * 0.8 + i * 3.0), 3) * far2; c *= 0.82 + 0.42 * (hash12(vec2(i, seed)) - 0.4) * exp(-px * 8.0) + 0.5 * gr + 0.2 * nb; c = mix(c, c * 0.35, smoothstep(0.09, 0.02, min(f, 1.0 - f)) * exp(-px * 12.0)); c = mix(c, vec3(dot(c, vec3(0.33))) * vec3(1.0, 0.98, 0.93), grime * 0.45); n = bend(n, T, B, vec2(gr * 0.3, 0.0)); s.rough = 0.85;
  } else if (id == 10 || id == 33) { float st = fbm(vec2(u.x * 11.0, u.y * 1.3), 3) * far2, ly = fract(u.y / 0.62 + 0.12 * gnoise(vec2(u.x * 1.7, 4.0))); c *= 0.74 + 0.75 * st + 0.30 * nb + 0.22 * ly * far1; c = mix(c, c * vec3(0.62, 0.60, 0.56), grime * 0.7 * smoothstep(-0.2, 0.4, nb)); n = bend(n, T, B, vec2(st * 0.7, -0.18 * ly * far1)); s.rough = 1.0; s.trans = 0.12;
  } else if (id == 11 || id == 12) { float w = id == 11 ? 0.26 : 0.32, l = id == 11 ? 0.38 : 0.34; float i = floor(u.x / w), f = fract(u.x / w) - 0.5, r = fract(u.y / l); float k = exp(-px * 7.0); float hh = hash12(vec2(i, floor(u.y / l)) + seed); c *= 0.80 + 0.46 * (hh - 0.5) * k + 0.34 * nb; c *= mix(1.0, (0.62 + 0.55 * cos(f * 5.2)) * (0.72 + 0.36 * (1.0 - r)), k) ; n = bend(n, T, B, vec2(f * 1.9, -0.12) * k); c = mix(c, vec3(0.20, 0.19, 0.12), grime * smoothstep(0.05, 0.45, nb + 0.3 * ns) * 0.55); s.rough = id == 12 ? 0.28 : 0.82; s.spec = id == 12 ? 0.06 : 0.04; if (id == 12) s.mirror = 0.05;
  } else if (id == 13 || id == 14) { vec2 sz = id == 13 ? vec2(0.30, 0.22) : vec2(0.17, 0.30); vec3 b = bond(u, sz, 0.012, px); float k = exp(-px * 10.0); float r = fract(u.y / sz.y); c *= 0.82 + 0.5 * (b.y - 0.5) * k + 0.30 * nb; c *= mix(1.0, 0.70 + 0.42 * (1.0 - r), k); n = bend(n, T, B, vec2((b.y - 0.5) * 0.08, -0.10) * k); s.rough = id == 13 ? 0.55 : 0.9; c = mix(c, vec3(0.17, 0.19, 0.11), grime * smoothstep(0.1, 0.5, nb) * 0.5);
  } else if (id == 15 || id == 16) { c *= 0.90 + 0.25 * nb + 0.1 * ns; if (id == 15) c = mix(c, vec3(0.20, 0.42, 0.34), smoothstep(-0.1, 0.4, nb + age * 0.5 - 0.1)); else c = mix(c, vec3(0.20, 0.085, 0.035), grime * smoothstep(0.1, 0.5, nb + 0.4 * ns) * 0.8); s.rough = 0.46; s.spec = 0.10; float sm = fract(u.x / 0.6); if (id == 15) n = bend(n, T, B, vec2(smoothstep(0.06, 0.0, abs(sm - 0.5)) * 0.4, 0.0) * exp(-px * 6.0));
  } else if (id == 17 || id == 30) { s.metal = 1.0; s.rough = id == 17 ? 0.24 : 0.42; c *= 0.92 + 0.16 * nb; n = bend(n, T, B, vec2(ns, nb) * 0.06); if (id == 30) c = mix(c, vec3(0.16, 0.30, 0.24), grime * smoothstep(0.0, 0.5, nb) * 0.7);
  } else if (id == 18) { // curtain wall: ax.y picks the module
    float mod_ = ax.y; vec2 sz = vec2(mix(1.4, 3.0, fract(mod_ * 3.7)), 3.8); vec2 q = u / sz, id2 = floor(q), f = fract(q); float k = exp(-px * 0.55); float w = max(0.045, px * 0.35 / sz.x); float mul = smoothstep(w, w * 0.4, min(f.x, 1.0 - f.x)) * min(1.0, 0.05 / w); float sp = smoothstep(0.80, 0.83, f.y) ; float hh = hash12(id2 + seed * 13.0); vec3 glass = tint * (0.10 + 0.10 * hh * k); vec3 fr = mix(vec3(0.42), tint, 0.4) * 0.7; float solid = max(mul * 0.8, sp * 0.55); c = mix(glass, fr, solid * mix(0.5, 1.0, k)); s.rough = mix(0.07, 0.5, solid); s.spec = 0.05; vec3 V = normalize(uCamPos - vW); float fr2 = 0.10 + 0.90 * pow(1.0 - sat(dot(n, V)), 4.0); s.mirror = fr2 * (1.0 - solid * 0.8); n = bend(n, T, B, (vec2(hash12(id2 + 3.0), hash12(id2 + 9.0)) - 0.5) * 0.022 * k);
    float on = step(hash12(vec2(floor(id2.x / 3.0), id2.y) + seed * 7.0), 0.18 + 0.42 * lit) * step(0.25, hash12(id2 * 1.7 + seed)); float flr = step(0.93, hash12(vec2(id2.y, seed * 3.0))); on = max(on, flr); float room = 0.55 + 0.45 * hh; s.emit += lampColor(hash12(vec2(floor(id2.x / 3.0), id2.y) + 5.0), 1.0) * on * room * (1.0 - solid) * uLamp * 0.30;
  } else if (id == 19) { // a wall with windows in it. ax.y: style 0 small shutters, .33 sash, .66 strip, 1 tall
    int st = int(ax.y * 3.0 + 0.5); vec2 sz = st == 0 ? vec2(2.7, 2.9) : st == 1 ? vec2(2.2, 3.2) : st == 2 ? vec2(3.3, 3.2) : vec2(2.6, 4.2); vec2 wn = st == 0 ? vec2(0.17, 0.20) : st == 1 ? vec2(0.21, 0.27) : st == 2 ? vec2(0.40, 0.25) : vec2(0.18, 0.34); vec2 q = u / sz, id2 = floor(q), f = fract(q) - vec2(0.5, 0.52); float k = exp(-px * 1.3); vec2 a = abs(f) - wn; float aa = max(px * 0.4, 0.012); float w = smoothstep(aa, -aa, max(a.x * sz.x, a.y * sz.y)); float sur = smoothstep(aa, -aa, max(a.x * sz.x, a.y * sz.y) - 0.13) - w; 
    vec3 wall = tint * (0.90 + 0.22 * nb + 0.1 * ns); if (ax.z > 0.75) { vec3 b = bond(u, vec2(0.235, 0.078), 0.011, px); wall = mix(wall * (0.82 + 0.4 * (b.y - 0.5) * exp(-px * 20.0) + 0.2 * nb), vec3(0.46, 0.42, 0.37), b.x * exp(-px * 22.0) * 0.7); } wall = mix(wall, wall * vec3(0.5, 0.47, 0.43), grime * smoothstep(0.42, 0.95, streaks(u, px)) * 0.8); float hh = hash12(id2 + seed * 11.0); float bar = max(smoothstep(0.03 + px * 0.3, 0.0, abs(f.x) * sz.x), smoothstep(0.03 + px * 0.3, 0.0, abs(f.y + 0.02) * sz.y)) * exp(-px * 5.0); vec3 gl = mix(vec3(0.022, 0.026, 0.032), vec3(0.30), bar * 0.6);
    c = mix(wall, gl, w); c = mix(c, mix(wall * 1.18, vec3(0.5, 0.47, 0.42), 0.4), sur * 0.75 * k); s.ao = 1.0 - 0.3 * w * k; s.rough = mix(0.9, 0.12, w); s.mirror = w * 0.10; float on = step(hh, (electric > 0.5 ? 0.30 : 0.26) + 0.35 * lit); s.emit += lampColor(hash12(id2 + 5.0 + seed), electric) * on * w * (1.0 - bar * 0.7) * (0.45 + 0.55 * hash12(id2 + 8.0)) * uLamp * (electric > 0.5 ? 0.42 : 0.34) * (electric > 0.5 ? 1.0 : 0.86 + 0.14 * sin(uTime * (5.0 + 6.0 * hh) + hh * 50.0));
  } else if (id == 20) { vec2 f = abs(fract(u / vec2(2.4, 1.2)) - 0.5); c *= 0.90 + 0.22 * nb + 0.10 * ns; c = mix(c, c * 0.72, smoothstep(0.485, 0.498, max(f.x, f.y)) * exp(-px * 8.0)); c = mix(c, c * vec3(0.55, 0.53, 0.50), grime * smoothstep(0.4, 0.95, streaks(u, px)) * 0.8); s.rough = 0.85;
  } else if (id == 21) { c *= 0.9 + 0.3 * ns + 0.2 * nb; s.rough = 0.72;
  } else if (id == 22) { float wv = sin(u.x * 240.0) * sin(u.y * 240.0) * exp(-px * 60.0); c *= 0.94 + 0.10 * nb + 0.05 * wv; s.trans = 0.8; s.rough = 0.95; float fo = sin(u.x * 3.0 + gnoise(u) * 2.0); n = bend(n, T, B, vec2(cos(u.x * 3.0) * 0.13, 0.0) * far1); if (ax.y > 0.5) { float stp = step(0.5, fract(u.x / (0.3 + ax.y))); c = mix(c, vec3(0.62, 0.56, 0.44), stp); }
  } else if (id == 23) { vec4 q = cell(u * 3.1); c *= 0.60 + 0.55 * q.z * far1 + 0.45 * nb + 0.3 * ns; n = normalize(n + (vec3(q.z, q.w, hash12(q.zw * 91.0)) - 0.5) * 1.1 * far1); s.trans = 0.55; s.rough = 0.8; s.ao = 0.55 + 0.45 * smoothstep(0.0, 0.5, q.y - q.x + 0.1);
  } else if (id == 24) { float rr = ridged(u / 5.0 + seed, 4), r2 = ridged(u / 1.1 + 3.0, 3) * far1; float str = gnoise(vec2(u.x / 12.0, u.y / 0.9)) ; c *= 0.58 + 0.45 * rr + 0.25 * r2 + 0.16 * str; n = bend(n, T, B, vec2(gnoise(u / 1.7), gnoise(u / 1.7 + 7.0)) * 0.55 * far1 + vec2(gnoise(u * 2.0), gnoise(u * 2.0 + 5.0)) * 0.25 * far2); c = mix(c, vec3(0.13, 0.15, 0.06), grime * smoothstep(0.0, 0.4, nb) * sat(n.y + 0.2) * 0.8); s.rough = 0.95;
  } else if (id == 25) { c *= 0.5; s.emit += tint * (0.25 + 5.0 * ax.z) * uLamp; s.rough = 0.4;
  } else if (id == 26) { float fl = 0.8 + 0.2 * sin(uTime * 13.0 + seed * 9.0 + u.x) * sin(uTime * 7.3 + u.y * 3.0); s.emit += tint * (0.4 + 7.0 * ax.z) * fl;
  } else if (id == 27) { vec2 q = u; vec2 g = vec2(gnoise(q * 1.3 + uTime * 0.3), gnoise(q * 1.3 + 8.0 - uTime * 0.3)) * 0.05 + vec2(gnoise(q * 4.0 - uTime * 0.5), gnoise(q * 4.0 + 8.0)) * 0.03 * far1; n = bend(n, T, B, g * 0.6); c = tint * 0.35; vec3 V = normalize(uCamPos - vW); s.mirror = 0.03 + 0.97 * pow(1.0 - sat(dot(n, V)), 5.0); s.rough = 0.06; s.spec = 0.02;
  } else if (id == 28) { c *= 0.95 + 0.08 * nb; s.rough = 0.6; s.trans = 0.25; n = bend(n, T, B, vec2(ns, nb) * 0.2);
  } else if (id == 29) { c *= 0.80 + 0.45 * nb + 0.25 * ns; float sm = smoothstep(0.03, 0.0, abs(fract(u.x / 1.3) - 0.5) * 1.3 - 0.0) * far2; c = mix(c, c * 0.4, sm); s.rough = 0.8; s.trans = 0.18; n = bend(n, T, B, vec2(gnoise(u * 1.1), ns) * 0.25 * far1);
  } else if (id == 31) { vec2 f = abs(fract(u / vec2(3.0, 1.5)) - 0.5); c *= 0.97 + 0.05 * nb; c = mix(c, c * 0.6, smoothstep(0.492, 0.499, max(f.x, f.y)) * exp(-px * 8.0)); s.rough = 0.30; s.spec = 0.05; s.mirror = 0.05;
  } else if (id == 34) { vec3 b = bond(u, vec2(0.9, 0.9), 0.02, px); c *= 0.85 + 0.28 * (b.y - 0.5) * far1 + 0.22 * nb; c = mix(c, c * 0.55, b.x * 0.7 * exp(-px * 4.0)); s.rough = 0.8;
  } else if (id == 35) { c *= 0.75 + 0.5 * ns + 0.45 * nb; n = normalize(n + vec3(gnoise(u * 6.0), 0.0, gnoise(u * 6.0 + 9.0)) * 0.35 * far2); s.trans = 0.3; s.rough = 0.95;
  } else if (id == 36) { vec4 q = cell(u * 2.2); vec3 h3 = hash32(q.zw * 517.0); vec3 g = h3.x < 0.36 ? vec3(0.04, 0.10, 0.72) : h3.x < 0.64 ? vec3(0.78, 0.03, 0.04) : h3.x < 0.82 ? vec3(0.95, 0.52, 0.06) : vec3(0.05, 0.50, 0.20); float ld = smoothstep(0.02, 0.07, q.y - q.x); c = g * 0.10 * ld + 0.01; s.emit += g * ld * uLamp * 1.1; s.rough = 0.15; s.mirror = 0.05;
  } else if (id == 100) { vec2 f = abs(fract(u / 2.6) - 0.5); c = mix(vec3(0.17, 0.165, 0.16), tint, 0.22) * (0.85 + 0.35 * nb + 0.15 * ns); c *= 1.0 - 0.2 * smoothstep(0.47, 0.5, max(f.x, f.y)) * far1; s.rough = 0.9;
  } else { c *= 0.93 + 0.18 * nb + 0.08 * ns; }
  s.albedo = clamp(c, 0.0, 0.95); s.n = n;
}
`;
const FS = NOISE + LIT + GOUT + /* glsl */`
in vec3 vW, vN, vL; in vec4 vC, vX; in vec2 vU; in vec3 vT; flat in float vS; uniform float uPass; uniform sampler2D uField;
` + SURFACE_GLSL + /* glsl */`
void main() {
  if (uPass > 0.5) return; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; float px = length(uCamPos - vW) * 0.0011; vec3 T = abs(n.y) > 0.999 ? vec3(1, 0, 0) : normalize(cross(vec3(0, 1, 0), n)); vec3 B = cross(n, T); float ground = textureLod(uField, vW.xz / uExtent + 0.5, 0.0).x;
  Surf s = surf(vC.rgb, n); surfaceOf(int(vC.a * 255.0 + 0.5), vU, vL, vC.rgb, vX, vT.y, sat(vT.z * 1.6), px, vS, T, B, s);
  // where the wall meets the earth
  float foot = sat((vW.y - ground) / 1.1); s.ao *= 0.60 + 0.40 * foot; s.albedo *= 0.82 + 0.18 * foot;
  // fresh from the hands that made it: every piece arrives glowing and cools
  int kind_ = int(vC.a * 255.0 + 0.5); float heat = exp(-max(vT.x - 0.70, 0.0) * 2.5) * step(vT.x, 5.0) * (kind_ == 35 || kind_ == 27 || kind_ == 28 ? 0.12 : 1.0); /* grass, water and snow were not made by hand */
  if (heat > 0.003) {
    // it cools from the outside in: a dark skin closes over the glow, and the last heat sits in the joints
    float skin = gnoise(vU * 2.7 + vS) * 0.22 + gnoise(vU * 9.0) * 0.16 * exp(-px * 5.0) + 0.42; float open_ = smoothstep(skin - 0.34, skin + 0.40, heat);
    vec3 hot = mix(vec3(0.55, 0.055, 0.008), mix(vec3(1.0, 0.27, 0.045), vec3(1.0, 0.56, 0.20), smoothstep(0.72, 1.0, heat)), smoothstep(0.05, 0.62, heat));
    float face = 0.42 + 0.58 * pow(1.0 - abs(dot(n, normalize(uCamPos - vW))), 1.5); float up_ = 0.72 + 0.28 * n.y;
    s.emit += hot * open_ * heat * face * up_ * mix(1.25, 0.26, uNight);
  }
  emitG(vW, s, ground);
}`;
let shared = null;
export function archMaterial() { return (shared ||= raw(VS, FS, { ...litUniforms(), ...share('uPass', 'uField', 'uLamp') }, { side: THREE.DoubleSide })); }
