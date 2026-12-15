// GLSL shared by every shader.
export const HEAD = /* glsl */`
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DShadow;
#define PI 3.14159265359
#define sat(x) clamp(x, 0.0, 1.0)
`;
export const NOISE = /* glsl */`
#ifndef G_NOISE
#define G_NOISE
uint uhash(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v.x; }
float hash12(vec2 p) { return float(uhash(uvec2(ivec2(floor(p)) + 100000)) >> 8u) / 16777216.0; }
vec2 hash22(vec2 p) { uint h = uhash(uvec2(ivec2(floor(p)) + 100000)); return vec2(h & 65535u, h >> 16u) / 65535.0; }
vec3 hash32(vec2 p) { vec2 a = hash22(p); return vec3(a, fract(a.x * 57.31 + a.y * 113.7)); }
float hash13(vec3 p) { return hash12(p.xz + floor(p.y) * vec2(37.0, 113.0)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
vec2 grad2(vec2 i) { float a = hash12(i) * 6.2831853; return vec2(cos(a), sin(a)); }
#ifdef LATTICE
// the same noise, with the four slopes round each square read from a table instead of worked out
uniform usampler2D uLattice;
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); uvec4 t = texelFetch(uLattice, ivec2(i) & 511, 0);
  vec4 d = (vec4(t & 255u) * 0.00784313725 - 1.0) * vec4(f.x, f.x - 1.0, f.x, f.x - 1.0) + (vec4(t >> 8u) * 0.00784313725 - 1.0) * vec4(f.y, f.y, f.y - 1.0, f.y - 1.0);
  vec2 m = mix(d.xz, d.yw, u.x); return 1.414 * mix(m.x, m.y, u.y);
}
#else
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.414 * mix(mix(dot(grad2(i), f), dot(grad2(i + vec2(1, 0)), f - vec2(1, 0)), u.x),
             mix(dot(grad2(i + vec2(0, 1)), f - vec2(0, 1)), dot(grad2(i + vec2(1, 1)), f - vec2(1, 1)), u.x), u.y);
}
#endif
const mat2 ROT2 = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 p, int oct) { float a = 0.5, s = 0.0; for (int i = 0; i < oct; i++) { s += a * gnoise(p); p = ROT2 * p * 2.03 + 11.7; a *= 0.5; } return s; }
float ridged(vec2 p, int oct) {
  float a = 0.5, s = 0.0, w = 1.0;
  for (int i = 0; i < oct; i++) { float n = 1.0 - abs(gnoise(p)); n *= n * w; w = sat(n * 1.8); s += a * n; p = ROT2 * p * 2.07 + 7.3; a *= 0.5; }
  return s;
}
// cellular: x = distance to nearest, y = distance to second, zw = cell id hash
vec4 cell(vec2 p) {
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = hash22(i + g); float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = i + g; } else if (d < d2) d2 = d;
  }
  return vec4(d1, d2, hash22(id + 31.0));
}
// even over a neighbourhood, and stepped by the golden ratio so that it is also even over time at every pixel
float ign(vec2 px, float frame) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))) + mod(frame, 1024.0) * 0.61803399); }
#endif
`;
export const FSV = /* glsl */`
precision highp float;
in vec3 position; out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
