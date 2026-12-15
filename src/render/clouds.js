// The sea of clouds the disc floats on. A volume marched at half resolution, lit by the key light through
// its own body, darkened by the shadow of the disc, and warmed at night by every lamp on it.
import * as THREE from 'three';
import { Pass, target } from './gl.js';
import { NOISE } from './glsl.js';
import { G, share } from './frame.js';
import { MEDIUM, SKYVIEW } from './sky.js';
import { THETA_END, BITE } from '../world/rim.js';

const NOISE3 = /* glsl */`
in vec2 vUv; out vec4 o; uniform float uSlice; uniform int uKind;
uint h3(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v.x; }
vec3 rnd3(ivec3 p, int per, uint s) { ivec3 q = ((p % per) + per) % per; uint a = h3(uvec3(q) + s); uint b = h3(uvec3(q.zxy) + s + 77u); return vec3(a & 1023u, (a >> 10u) & 1023u, b & 1023u) / 1023.0; }
float worley(vec3 p, int per, uint s) { ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), r = g + rnd3(i + ivec3(x, y, z), per, s) - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
float perlin(vec3 p, int per, uint s) { ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float r = 0.0;
  for (int z = 0; z < 2; z++) for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) { vec3 g = rnd3(i + ivec3(x, y, z), per, s) * 2.0 - 1.0; vec3 w = mix(1.0 - u, u, vec3(x, y, z)); r += w.x * w.y * w.z * dot(normalize(g + 1e-4), f - vec3(x, y, z)); } return r; }
float pf(vec3 p, int per, int oct, uint s) { float a = 0.5, r = 0.0; for (int i = 0; i < oct; i++) { r += a * perlin(p, per, s + uint(i) * 13u); p *= 2.0; per *= 2; a *= 0.5; } return r; }
float wf(vec3 p, int per, uint s) { return worley(p, per, s) * 0.625 + worley(p * 2.0, per * 2, s + 5u) * 0.25 + worley(p * 4.0, per * 4, s + 9u) * 0.125; }
void main() {
  vec3 p = vec3(vUv, uSlice);
  if (uKind == 0) { float a = clamp(pf(p * 4.0, 4, 5, 5u) * 1.1 + 0.5, 0.0, 1.0), w = wf(p * 4.0, 4, 23u); float b = clamp((a - (1.0 - w) * 0.0) * 0.45 + w * 0.62, 0.0, 1.0); o = vec4(b, wf(p * 6.0, 6, 51u), wf(p * 12.0, 12, 61u), w); }
  else if (uKind == 1) { o = vec4(wf(p * 3.0, 3, 91u), wf(p * 6.0, 6, 93u), wf(p * 12.0, 12, 97u), 1.0); }
  else if (uKind == 3) { // cloud tops from above: heads upon heads
    vec2 wp = vec2(pf(vec3(vUv * 4.0, 0.3), 4, 4, 211u), pf(vec3(vUv * 4.0, 0.7), 4, 4, 223u)); float h = 0.0, g = 0.0, am = 0.50, k = 5.0;
    for (int i = 0; i < 5; i++) { float c = worley(vec3((vUv + wp * 0.10 / float(i + 1)) * k, 0.5), int(k), 301u + uint(i) * 17u); float dome = 1.0 - (1.0 - c) * (1.0 - c) * 1.25; h += am * max(dome, 0.0); if (i < 2) g += (i == 0 ? 0.65 : 0.35) * max(dome, 0.0); am *= 0.50; k *= 2.0; }
    float big = pf(vec3(vUv * 3.0, 0.9), 3, 4, 251u) * 1.2 + 0.5; o = vec4(clamp(h * 1.25 - 0.34 + (big - 0.5) * 0.55, 0.0, 1.0), clamp(g * 0.9 - 0.15 + (big - 0.5) * 0.9, 0.0, 1.0), big, 1.0); }
  else { vec3 q = vec3(vUv, 0.37); float a = pf(q * 5.0, 5, 6, 3u) * 1.15 + 0.5, b = wf(vec3(vUv * 7.0, 0.5), 7, 41u), c = pf(q * 3.0 + 0.0, 3, 5, 119u) * 1.3 + 0.5; o = vec4(a, b, c, wf(vec3(vUv * 16.0, 0.5), 16, 141u)); }
}`;
const BASE = -960, TOP = 330;
export const CLOUD_FIELD = /* glsl */`
uniform sampler3D uBody, uDetail; uniform sampler2D uWeather, uTops; uniform vec3 uCloudDrift; uniform float uCloudCover;
const float CB = ${BASE.toFixed(1)}, CT = ${TOP.toFixed(1)};
// Height of the cloud tops over a place: a rolling deck, with towers that stand clear of the disc.
vec2 cloudTop(vec2 p) {
  vec2 q = p + uCloudDrift.xz; float r = length(p); vec4 a = textureLod(uWeather, q / 26000.0 + 0.13, 0.0); vec2 w = (a.zx - 0.5) * 2200.0; const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
  float b = textureLod(uTops, (q + w) / 12500.0, 0.0).r, c = textureLod(uTops, R * (q - w * 0.7) / 34000.0 + vec2(0.31, 0.62), 0.0).g;
  float body = b * (0.50 + 0.62 * c), cover = smoothstep(0.30, 0.52, c * 0.62 + a.r * 0.42 + uCloudCover);
  float deck = mix(-880.0, -215.0, body) - (1.0 - cover) * 560.0;
  float tower = smoothstep(0.56, 0.92, c) * smoothstep(0.35, 0.95, b) * 430.0 * smoothstep(2300.0, 5200.0, r);
  float under = smoothstep(2350.0, 1800.0, r); deck = mix(deck, min(deck, -500.0), under); // keep the deck clear of the rock
  { vec2 e = p - vec2(${(Math.cos(THETA_END + BITE * 0.5) * 2050).toFixed(1)}, ${(Math.sin(THETA_END + BITE * 0.5) * 2050).toFixed(1)}); deck = mix(deck, min(deck, -560.0), smoothstep(1500.0, 800.0, length(e))); } // and open air where the land is still being made
  return vec2(deck + tower, cover);
}
// Solid inside, boiling at the skin: a heap of round heads, each made of smaller ones.
float cloudDensity(vec3 p, vec2 top, float lod, bool fine) {
  float s = top.x - p.y; if (s <= 0.0 || p.y <= CB) return 0.0;
  vec3 q = p + uCloudDrift; vec4 n = textureLod(uBody, q / 1500.0, lod); float er = n.g * 0.60 + n.b * 0.40;
  if (fine) { vec3 f = textureLod(uDetail, q / 330.0 + n.gbr * 0.10, max(lod - 0.5, 0.0)).rgb; er = er * 0.66 + (f.r * 0.6 + f.g * 0.4) * 0.34; float nr = 1.0 - sat(lod * 0.8); if (nr > 0.0) { vec3 c = textureLod(uDetail, q / 118.0 + f.gbr * 0.12, 0.0).rgb; er += (c.r * 0.6 + c.g * 0.4 - 0.5) * 0.26 * nr; } }
  float d = s / 165.0 - (1.0 - er) * 1.55 + 0.12; return smoothstep(0.0, mix(0.22, 0.42, sat(lod)), d) * smoothstep(CB, CB + 190.0, p.y);
}
// Shadow of the disc on the clouds below it.
float discShade(vec3 p, vec3 key) { if (key.y < 0.01) return 1.0; float t = (-60.0 - p.y) / key.y; if (t <= 0.0) return 1.0; float r = length(p.xz + key.xz * t); float soft = 40.0 + t * 0.10; return smoothstep(1985.0 - soft, 1985.0 + soft, r) * 0.93 + 0.07; }
`;
const MARCH_FS = NOISE + MEDIUM + SKYVIEW + CLOUD_FIELD + /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD;
uniform sampler2D uDepth, uAmbient; uniform mat4 uInvViewProj; uniform vec3 uCamPos, uKeyDir, uKeyCol, uNightSky, uGlowTotal; uniform float uNear, uFar, uFrame, uSunE, uGlowAmt; uniform int uSteps;
float lin(float z) { return 2.0 * uNear * uFar / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear)); }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
void main() {
  vec4 a = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 far_ = a.xyz / a.w; vec3 rd = normalize(far_ - uCamPos); vec4 n4 = uInvViewProj * vec4(0.0, 0.0, 1.0, 1.0); vec3 fw = normalize(n4.xyz / n4.w - uCamPos);
  vec2 tx = 0.5 / vec2(textureSize(uDepth, 0)); float z = max(max(texture(uDepth, vUv + tx).r, texture(uDepth, vUv - tx).r), max(texture(uDepth, vUv + vec2(tx.x, -tx.y)).r, texture(uDepth, vUv - vec2(tx.x, -tx.y)).r));
  float scene = z >= 1.0 ? 1e6 : lin(z) / max(dot(rd, fw), 0.01);
  vec3 ro = uCamPos; float t0, t1;
  if (abs(rd.y) < 1e-4) { t0 = 0.0; t1 = ro.y > CB && ro.y < CT ? 60000.0 : -1.0; }
  else { float ta = (CB - ro.y) / rd.y, tb = (CT - ro.y) / rd.y; t0 = max(min(ta, tb), 0.0); t1 = max(ta, tb); }
  t1 = min(t1, min(scene, 70000.0));
  vec3 light = vec3(0); float thr = 1.0, wt = 0.0, ww = 0.0;
  if (t1 > t0) {
    float nu = dot(rd, uKeyDir), phase = mix(hg(nu, 0.62), hg(nu, -0.18), 0.34) + 0.32 * hg(nu, 0.90);
    vec3 up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb * uSunE / PI, side = texelFetch(uAmbient, ivec2(2, 0), 0).rgb * uSunE / PI; up += uNightSky * 1.6; side += uNightSky;
    float jit = ign(gl_FragCoord.xy, uFrame); float t = t0, dt = max(16.0, t * 0.011); t += dt * jit; float sig = 0.030;
    for (int i = 0; i < uSteps; i++) {
      if (t >= t1 || thr < 0.012) break;
      vec3 p = ro + rd * t; vec2 top = cloudTop(p.xz); dt = max(9.0, t * 0.0088);
      if (p.y > top.x) { float fall = rd.y < 0.0 ? (p.y - top.x) / -rd.y * 0.62 : 260.0; t += clamp(fall, dt, dt * 14.0); continue; }
      float lod = clamp(log2(max(t, 1.0) / 2200.0), 0.0, 4.0), d = cloudDensity(p, top, lod, t < 16000.0);
      if (d > 0.002) {
        float tau = 0.0, reach = 26.0, at = 0.0; for (int k = 0; k < 5; k++) { at += reach; vec3 q = p + uKeyDir * (at - reach * 0.5); tau += cloudDensity(q, cloudTop(q.xz), lod + float(k) * 0.4, k < 1) * reach; reach *= 1.9; } tau *= sig * 1.15;
        float h = sat((p.y - CB) / (top.x - CB)); float sun = exp(-tau) * phase + exp(-tau * 0.26) * mix(phase, 0.0796, 0.6) * 0.52 + exp(-tau * 0.07) * 0.034; float pow_ = 1.0 - 0.6 * exp(-d * 6.0) * sat(0.65 - nu);
        float ds = discShade(p, uKeyDir); vec3 amb = mix(side * 0.42, up * 1.05, pow(h, 1.6)) * (1.0 - 0.35 * d) * mix(0.62, 1.0, ds);
        vec3 s = uKeyCol * sun * pow_ * 2.35 * ds + amb * vec3(0.50, 0.565, 0.70);
        float rr = length(p.xz); s += uGlowTotal * uGlowAmt * exp(-max(rr - 1600.0, 0.0) / 620.0) * exp(-max(-150.0 - p.y, 0.0) / 420.0) * (0.3 + 0.7 * h) * 0.045;
        float e = d * sig * (t > 9000.0 ? 1.5 : 1.0), st = exp(-e * dt); light += thr * s * (1.0 - st); ww += thr * (1.0 - st) * t; wt += thr * (1.0 - st); thr *= st;
      } else dt *= 1.5;
      t += dt;
    }
  }
  float mean = wt > 1e-4 ? ww / wt : min(scene, 70000.0);
  // far cloud melts into the sky it meets
  float hz = 1.0 - exp(-pow(mean / 27000.0, 1.35)); vec3 sk = skyRadiance(normalize(vec3(rd.x, max(rd.y, 0.004), rd.z)), uCamPos.y) * uSunE + uNightSky; light = mix(light, sk * (1.0 - thr), hz);
  if (rd.y < 0.0 && scene > 5e5) { float under = thr; vec3 deep = up_(); float lum = dot(sk, vec3(0.2126, 0.7152, 0.0722)); deep = mix(deep, vec3(0.21, 0.37, 0.68) * lum, 0.72);
    { float tl = (uCamPos.y + 3400.0) / max(-rd.y, 1e-3); vec2 q = uCamPos.xz + rd.xz * tl + uCloudDrift.xz * 0.4; vec4 w = textureLod(uWeather, q / 41000.0 + 0.37, 0.0); vec2 k = q + (w.zx - 0.5) * 3000.0; float h = textureLod(uTops, k / 15000.0 + 0.2, 0.0).r, h1 = textureLod(uTops, (k + uKeyDir.xz * 260.0) / 15000.0 + 0.2, 0.0).r, f = textureLod(uTops, k / 4300.0 + 0.6, 0.0).r; float veil = smoothstep(0.20, 0.62, h * 0.72 + f * 0.22 + (w.r - 0.5) * 0.9) * exp(-tl / 30000.0);
      float lit = sat(0.52 + (h - h1) * 3.2 + (f - 0.4) * 0.35); vec3 cl = mix(deep * 1.25 + sk * 0.10, uKeyCol * 0.115 + sk * 0.30, lit); float ds = discShade(vec3(q.x - uCloudDrift.x * 0.4, -3400.0, q.y - uCloudDrift.z * 0.4), uKeyDir); deep = mix(deep, cl * mix(0.55, 1.0, ds), veil * 0.86); } light += under * mix(deep * 0.62, sk, pow(sat(1.0 + rd.y * 3.2), 2.2)); thr = 0.0; }
  oC = vec4(light, thr); oD = vec4(mean, min(scene, 1e5), 0.0, 0.0);
}`.replace('up_()', 'texelFetch(uAmbient, ivec2(0, 0), 0).rgb * uSunE / PI * vec3(0.45, 0.62, 0.9)');
const STEADY_FS = /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uRaw, uRawD, uPast; uniform mat4 uInvViewProj, uPrevViewProj; uniform vec3 uCamPos; uniform float uReset;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), e = textureSize(uRaw, 0) - 1; vec4 cur = texelFetch(uRaw, px, 0), lo = cur, hi = cur, av = vec4(0); float dist = texelFetch(uRawD, px, 0).r;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 s = texelFetch(uRaw, clamp(px + ivec2(i, j), ivec2(0), e), 0); lo = min(lo, s); hi = max(hi, s); av += s; } av /= 9.0;
  vec4 f = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(f.xyz / f.w - uCamPos); vec4 c = uPrevViewProj * vec4(uCamPos + rd * dist, 1.0); vec2 pv = c.xy / c.w * 0.5 + 0.5;
  if (uReset > 0.5 || c.w <= 0.0 || any(lessThan(pv, vec2(0))) || any(greaterThan(pv, vec2(1)))) { o = mix(cur, av, 0.6); return; }
  vec4 pad = (hi - lo) * 0.35 + vec4(vec3(0.004), 0.01); vec4 past = clamp(texture(uPast, pv), lo - pad, hi + pad); o = mix(past, cur, 0.09);
}`;
export const CLOUD_JOIN = /* glsl */`
uniform sampler2D uCloudC, uCloudD;
vec4 cloudAt(vec2 uv, float scene) {
  ivec2 size = textureSize(uCloudC, 0); vec2 p = uv * vec2(size) - 0.5; ivec2 c = ivec2(floor(p)); vec2 f = p - vec2(c); vec4 sum = vec4(0); float tot = 0.0, want = log(clamp(scene, 1.0, 1e5));
  for (int j = 0; j <= 1; j++) for (int i = 0; i <= 1; i++) { ivec2 q = clamp(c + ivec2(i, j), ivec2(0), size - 1); float w = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y) + 0.002; vec2 d = texelFetch(uCloudD, q, 0).rg;
    w /= 0.04 + abs(log(clamp(d.y, 1.0, 1e5)) - want); vec4 s = texelFetch(uCloudC, q, 0); if (d.x > scene * 1.05) s = vec4(0, 0, 0, 1); sum += s * w; tot += w; }
  return sum / tot;
}`;

export class Clouds {
  constructor(renderer, quality) {
    this.q = quality; const bake = new Pass(NOISE3, { uSlice: { value: 0 }, uKind: { value: 0 } });
    const vol = (n, kind) => { const t = new THREE.WebGL3DRenderTarget(n, n, n, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.RepeatWrapping; t.texture.generateMipmaps = false; bake.u.uKind.value = kind;
      for (let i = 0; i < n; i++) { bake.u.uSlice.value = (i + 0.5) / n; if (i === n - 1) t.texture.generateMipmaps = true; renderer.setRenderTarget(t, i); renderer.render(bake.scene, new THREE.Camera()); } return t.texture; };
    this.body = vol(128, 0); this.detail = vol(48, 1);
    const w = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); w.texture.wrapS = w.texture.wrapT = THREE.RepeatWrapping; bake.u.uKind.value = 2; bake.render(renderer, w);
    const tp = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); tp.texture.wrapS = tp.texture.wrapT = THREE.RepeatWrapping; bake.u.uKind.value = 3; bake.render(renderer, tp);
    this.u = { uTops: { value: tp.texture }, uBody: { value: this.body }, uDetail: { value: this.detail }, uWeather: { value: w.texture }, uCloudDrift: { value: new THREE.Vector3() }, uCloudCover: { value: 0.165 } };
    this.march = new Pass(MARCH_FS, { ...this.u, ...share('uAmbient', 'uInvViewProj', 'uCamPos', 'uKeyDir', 'uKeyCol', 'uNightSky', 'uNear', 'uFar', 'uFrame', 'uSunE', 'uMie', 'uSkyView', 'uSunDir', 'uGlowTotal', 'uGlowAmt'), uDepth: { value: null }, uSteps: { value: 110 } });
    this.steady = new Pass(STEADY_FS, { uRaw: { value: null }, uRawD: { value: null }, uPast: { value: null }, uReset: { value: 1 }, ...share('uInvViewProj', 'uPrevViewProj', 'uCamPos') });
    this.flip = 0; this.reset = true;
  }
  resize(w, h) {
    this.raw?.dispose(); this.hist?.forEach((t) => t.dispose()); const s = this.q.cloudScale; const W = Math.ceil(w * s), H = Math.ceil(h * s);
    this.raw = target(W, H, { count: 2, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.FloatType }); this.hist = [target(W, H), target(W, H)]; this.reset = true;
  }
  render(renderer, depth, film) {
    const t = G.uTime.value; this.u.uCloudDrift.value.set(t * 5.5, -t * 1.1, t * 3.0); this.march.u.uDepth.value = depth; this.march.u.uSteps.value = this.q.cloudSteps; this.march.render(renderer, this.raw);
    if (film) return [this.raw.textures[0], this.raw.textures[1]];
    const next = this.hist[this.flip], past = this.hist[1 - this.flip]; const u = this.steady.u; u.uRaw.value = this.raw.textures[0]; u.uRawD.value = this.raw.textures[1]; u.uPast.value = past.texture; u.uReset.value = this.reset ? 1 : 0;
    this.steady.render(renderer, next); this.flip = 1 - this.flip; this.reset = false; return [next.texture, this.raw.textures[1]];
  }
}
