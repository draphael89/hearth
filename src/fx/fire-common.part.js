// What every burning or drifting thing shares: the depth it hides behind, the air it is seen through, a block of
// curling noise, and blending that leaves the distance in alpha alone (the steadying pass reads it).
// These files end in .part.js so that LANE (tools/build.mjs) never stubs them apart from fires.js.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { G, share } from '../render/frame.js';
import { MEDIUM, SKYVIEW } from '../render/sky.js';
import { rng } from '../core/math.js';

// A 64-cube that tiles: rgb = curl of a smooth field (about -1..1), a = soft noise (0..1).
function bakeCurl() {
  const N = 64, N2 = N * N, r = rng(9176);
  const layer = (cells) => {   // gradient noise on a wrapped lattice
    const L = cells ** 3, g = new Float32Array(L * 3); for (let i = 0; i < L; i++) { const z = r() * 2 - 1, a = r() * 6.2831853, s = Math.sqrt(1 - z * z); g[i * 3] = Math.cos(a) * s; g[i * 3 + 1] = Math.sin(a) * s; g[i * 3 + 2] = z; }
    const k = N / cells, I0 = new Uint16Array(N), I1 = new Uint16Array(N), F = new Float32Array(N), U = new Float32Array(N); for (let i = 0; i < N; i++) { const q = i / k; I0[i] = q | 0; I1[i] = (I0[i] + 1) % cells; const f = q - I0[i]; F[i] = f; U[i] = f * f * f * (f * (f * 6 - 15) + 10); }
    const out = new Float32Array(N * N2), dot = (x, y, z, a, b, c) => { const i = (z * cells * cells + y * cells + x) * 3; return g[i] * a + g[i + 1] * b + g[i + 2] * c; };
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
      const a = F[x], b = F[y], c = F[z], u = U[x], v = U[y], w = U[z], x0 = I0[x], x1 = I1[x], y0 = I0[y], y1 = I1[y], z0 = I0[z], z1 = I1[z];
      const p = dot(x0, y0, z0, a, b, c), q = dot(x1, y0, z0, a - 1, b, c), s = dot(x0, y1, z0, a, b - 1, c), t = dot(x1, y1, z0, a - 1, b - 1, c), p2 = dot(x0, y0, z1, a, b, c - 1), q2 = dot(x1, y0, z1, a - 1, b, c - 1), s2 = dot(x0, y1, z1, a, b - 1, c - 1), t2 = dot(x1, y1, z1, a - 1, b - 1, c - 1);
      const e = p + (q - p) * u, f = s + (t - s) * u, e2 = p2 + (q2 - p2) * u, f2 = s2 + (t2 - s2) * u, m = e + (f - e) * v, m2 = e2 + (f2 - e2) * v; out[o] = m + (m2 - m) * w;
    }
    return out;
  };
  const mix = (...L) => { const o = new Float32Array(N * N2); for (const [a, l] of L) for (let i = 0; i < o.length; i++) o[i] += a * l[i]; return o; };
  const P = [0, 1, 2].map(() => mix([1, layer(8)], [0.22, layer(16)])), S = mix([1, layer(8)], [0.45, layer(16)], [0.2, layer(32)]);
  const data = new Uint16Array(N * N2 * 4), half = THREE.DataUtils.toHalfFloat, w = (i) => i & (N - 1);
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
    const X = (f) => f[z * N2 + y * N + w(x + 1)] - f[z * N2 + y * N + w(x - 1)], Y = (f) => f[z * N2 + w(y + 1) * N + x] - f[z * N2 + w(y - 1) * N + x], Z = (f) => f[w(z + 1) * N2 + y * N + x] - f[w(z - 1) * N2 + y * N + x];
    data[o * 4] = half((Y(P[2]) - Z(P[1])) * 2.1); data[o * 4 + 1] = half((Z(P[0]) - X(P[2])) * 2.1); data[o * 4 + 2] = half((X(P[1]) - Y(P[0])) * 2.1); data[o * 4 + 3] = half(0.5 + S[o] * 0.72);
  }
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

// uDepthT is the opaque world's depth, caught from the G-buffer while it is being drawn (see depthProbe).
// uEye: the radiance of a flame is given for a dark-adapted eye; this is how much more it must shine to be seen by day.
export const U = { uDepthT: { value: null }, uCurl: { value: null }, uEye: { value: 1 } };
export function prepareEye() { U.uCurl.value ||= bakeCurl(); U.uEye.value = Math.pow(Math.max(G.uExposure.value, 0.05) / 4.6, -0.86); }

export const DEPTH = /* glsl */`
uniform sampler2D uDepthT; uniform float uNear, uFar;
float lin(float z) { return 2.0 * uNear * uFar / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear)); }
float sceneDepth() { return lin(texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r); }
// 1 in the clear, 0 behind something solid, and a gentle meeting between
float softly(float thick) { return clamp((sceneDepth() - 1.0 / gl_FragCoord.w) / max(thick, 1e-4), 0.0, 1.0); }
`;
// The same air the composite lays over the land, for things that are blended in after it.
export const AIR = MEDIUM + SKYVIEW + /* glsl */`
uniform vec3 uCamPos, uNightSky, uGlowTotal; uniform float uSunE, uHaze, uGlowAmt;
void airTo(vec3 wp, out vec3 ext, out vec3 ins) {
  vec3 d = wp - uCamPos; float dist = length(d); vec3 rd = d / max(dist, 1e-3); float y0 = uCamPos.y, y1 = wp.y, Hh = 620.0;
  float dn = abs(y1 - y0) < 1.0 ? exp(-max(y0, -300.0) / Hh) : Hh * (exp(-max(y0, -300.0) / Hh) - exp(-max(y1, -300.0) / Hh)) / (y1 - y0 + 1e-4); float tau = dist * max(dn, 0.0) * uHaze / 9000.0 + dist / 90000.0;
  ext = exp(-tau * vec3(0.82, 1.0, 1.28)); ins = (skyRadiance(normalize(vec3(rd.x, max(rd.y, 0.02), rd.z)), 0.0) * uSunE * 0.92 + uNightSky * 0.9 + uGlowTotal * uGlowAmt * 0.0016) * (1.0 - ext);
}
`;
// Helpers for vertex shaders: hashes, pixels per metre, and a quad stretched between two points.
export const PLACE = /* glsl */`
uniform mat4 uViewProj, uProj, uView; uniform vec2 uRes; uniform float uTime, uNow;
float h11(float n) { return fract(sin(n * 12.9898 + 4.137) * 43758.5453); }
vec3 h31(float n) { return fract(sin(vec3(n, n + 1.37, n + 2.71) * vec3(12.9898, 78.233, 37.719)) * 43758.5453); }
float pxPerMetre(vec3 p) { return uProj[1][1] * uRes.y * 0.5 / max(length(p - uCamPos), 0.05); }
const vec4 NOWHERE = vec4(2.0, 2.0, 2.0, 1.0);
// A streak of half-width w from a to b. Never thinner than minPx on screen; gives back how much to dim it by.
vec4 streak(vec3 a, vec3 b, float w, float minPx, vec2 q, out float dim) {
  vec4 A = uViewProj * vec4(a, 1.0), B = uViewProj * vec4(b, 1.0); dim = 0.0; if (A.w < 0.05 || B.w < 0.05) return NOWHERE; vec2 half_ = uRes * 0.5, sa = A.xy / A.w * half_, sb = B.xy / B.w * half_, d = sb - sa; float l = length(d); d = l > 1e-3 ? d / l : vec2(1, 0); vec2 n = vec2(-d.y, d.x);
  float r = w * uProj[1][1] * half_.y / A.w, R = max(r, minPx); dim = min(1.0, r / R) * min(1.0, (l + 2.0 * r) / (l + 2.0 * R)); vec4 C = q.x < 0.0 ? A : B; C.xy += (d * q.x + n * q.y) * R / half_ * C.w; return C;
}
`;
export const fxUniforms = () => ({ ...share('uNear', 'uFar', 'uCamPos', 'uNightSky', 'uGlowTotal', 'uSunE', 'uHaze', 'uGlowAmt', 'uMie', 'uSkyView', 'uSunDir', 'uViewProj', 'uProj', 'uView', 'uRes', 'uTime', 'uNow', 'uFrame', 'uWind', 'uKeyDir', 'uKeyCol', 'uAmbient', 'uShadow', 'uShadowMat', 'uShadowSize', 'uShadowOn', 'uLamp', 'uNight', 'uGlow', 'uExtent', 'uFires', 'uFireCol'), ...U });
// The light that falls on a small thing in the air, for vertex shaders: how much of the sun or moon reaches it, the sky
// above and beside it, the towns below it, and the nearest fires.
export const LIGHT_AT = /* glsl */`
uniform sampler2D uAmbient, uGlow; uniform sampler2DShadow uShadow; uniform mat4 uShadowMat[4]; uniform float uShadowOn, uExtent; uniform vec3 uKeyDir, uKeyCol; uniform vec4 uFires[8]; uniform vec3 uFireCol[8];
float keyAt(vec3 p, float soft) {
  if (uShadowOn < 0.5) return 1.0;
  for (int i = 0; i < 4; i++) { vec3 q = (uShadowMat[i] * vec4(p, 1.0)).xyz; if (any(lessThan(q.xy, vec2(0.01))) || any(greaterThan(q.xy, vec2(0.99))) || q.z > 1.0) continue; vec2 o = vec2(i & 1, i >> 1) * 0.5; float r = soft * length(uShadowMat[i][0].xyz) * 0.5 + 0.0004, s = 0.0; for (int k = 0; k < 4; k++) { vec2 d = vec2(k & 1, k >> 1) - 0.5; s += texture(uShadow, vec3(clamp(q.xy + d * r, 0.002, 0.998) * 0.5 + o, q.z - 0.0002)); } return s * 0.25; }
  return 1.0;
}
vec3 glowAt(vec3 p, float ground) { vec3 c = textureLod(uGlow, p.xz / uExtent + 0.5, 0.0).rgb * uGlowAmt * exp(-max(p.y - ground, 0.0) / 26.0) * 0.6; for (int i = 0; i < 8; i++) { vec4 f = uFires[i]; vec3 L = f.xyz - p; float d2 = dot(L, L); if (f.w <= 0.0 || d2 > f.w * f.w) continue; float w = 1.0 - d2 / (f.w * f.w); c += uFireCol[i] / (d2 + 1.2) * w * w; } return c; }
void skyAt(out vec3 up, out vec3 side) { up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb * uSunE / PI + uNightSky; side = 0.5 * (texelFetch(uAmbient, ivec2(1, 0), 0).rgb + texelFetch(uAmbient, ivec2(2, 0), 0).rgb) * uSunE / PI + uNightSky * 0.8; }
`;
// Premultiplied colour over what is there; alpha 0 adds light. The distance already in the target's alpha is kept.
// The near plane moves out to tens of metres when the camera flies high; these things hide themselves by depth (see DEPTH),
// so their own z is flattened and an ember an arm's length away is never cut off.
export const fxMaterial = (vs, fs, extra = {}, opt = {}) => raw('precision highp sampler3D;\nprecision highp sampler2DShadow;\n#define PI 3.14159265359\n#define sat(x) clamp(x, 0.0, 1.0)\n' + vs.replace(/\}\s*$/, ' gl_Position.z = 0.0;\n}'), fs, { ...fxUniforms(), ...extra }, { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, ...opt });

// One quad (corner in -1..1), drawn once per row of the instance table. rows: { name: size }, each = how many instances share a row.
export function table(base, rows, max, each = 1) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', base.position); if (base.normal) g.setAttribute('normal', base.normal); if (base.tone) g.setAttribute('tone', base.tone); g.setIndex(base.index); g.instanceCount = 0; const a = {};
  for (const [n, size] of Object.entries(rows)) { a[n] = new THREE.InstancedBufferAttribute(new Float32Array(max * size), size, false, each); a[n].setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a[n]); }
  // fill(list, (item, i) => [values for row 1, values for row 2, ...])
  g.fill = (list, f) => { const n = Math.min(list.length, max), K = Object.keys(a); for (let i = 0; i < n; i++) { const v = f(list[i], i); K.forEach((k, j) => a[k].array.set(v[j], i * a[k].itemSize)); } for (const k of K) a[k].needsUpdate = true; g.instanceCount = n * each; return g; };
  return g;
}
export const QUAD = { position: new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3), index: new THREE.Uint16BufferAttribute([0, 1, 2, 0, 2, 3], 1) };
export const CUBE = { position: new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1], 3), index: new THREE.Uint16BufferAttribute([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 6, 2, 3, 7, 6, 1, 2, 6, 1, 6, 5, 0, 4, 7, 0, 7, 3], 1) };
export function mesh(g, m, order, name) { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.name = name; return o; }

// Nothing to see: it sits in the opaque scene and notes the depth texture of the target it is being drawn into.
export function depthProbe() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)); g.setDrawRange(0, 0);
  const m = mesh(g, raw('in vec3 position; void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }', 'layout(location = 0) out vec4 a; layout(location = 1) out vec4 b; layout(location = 2) out vec4 c; void main() { a = b = c = vec4(0.0); }', {}), 0, 'fire-depth-probe');
  m.onBeforeRender = (r) => { const t = r.getRenderTarget(); if (t?.textures.length === 3 && t.depthTexture) U.uDepthT.value = t.depthTexture; }; return m;
}
