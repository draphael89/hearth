// How a frame is made, in order: shadows, opaque world, occlusion, composite (sky, haze, mirrors), clouds,
// glowing things, steadying, bloom, film.
import * as THREE from 'three';
import { Pass, target } from './gl.js';
import { NOISE } from './glsl.js';
import { G, share } from './frame.js';
import { MEDIUM, SKYVIEW, HEAVENS, Sky } from './sky.js';
import { Clouds, CLOUD_JOIN } from './clouds.js';
import { halton, clamp, lerp } from '../core/math.js';

export const QUALITY = {
  low:   { scale: 0.7, shadow: 2048, cloudScale: 0.34, cloudSteps: 56, ao: 1, trees: 0.4, people: 0.4, grass: 0.3 },
  high:  { scale: 1.0, shadow: 4096, cloudScale: 0.5,  cloudSteps: 96, ao: 2, trees: 1, people: 1, grass: 1 },
  film:  { scale: 1.0, shadow: 8192, cloudScale: 0.5,  cloudSteps: 150, ao: 3, trees: 1, people: 1, grass: 1 },
};
const GEO = /* glsl */`
uniform sampler2D uDepth; uniform mat4 uInvViewProj; uniform float uNear, uFar;
float lin(float z) { return 2.0 * uNear * uFar / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear)); }
vec3 posAt(vec2 uv, float z) { vec4 p = uInvViewProj * vec4(vec3(uv, z) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 unoct(vec2 e) { e = e * 2.0 - 1.0; vec3 n = vec3(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0); return normalize(n); }
`;
const AO_FS = NOISE + GEO + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uNormalT; uniform vec3 uCamPos; uniform vec2 uProjScale; uniform float uFrame; uniform int uDirs;
void main() {
  // positions must come from the middle of the pixel whose depth is read, or flat walls shade themselves in a plaid
  vec2 sz = vec2(textureSize(uDepth, 0)), c0 = (floor(vUv * sz) + 0.5) / sz; float z = textureLod(uDepth, c0, 0.0).r; if (z >= 1.0) { o = vec4(1); return; } vec3 P = posAt(c0, z), N = unoct(textureLod(uNormalT, c0, 0.0).xy), V = normalize(uCamPos - P); float dist = length(uCamPos - P);
  float R = clamp(dist * 0.020, 1.4, 70.0); vec2 rs = R / dist * uProjScale * 0.5; float j = ign(gl_FragCoord.xy, uFrame), j2 = fract(ign(gl_FragCoord.yx + 41.0, 0.0) + mod(uFrame, 1024.0) * 0.75487767); float vis = 0.0; int nd = uDirs;
  for (int i = 0; i < nd; i++) { float a = (float(i) + j) / float(nd) * PI; vec2 d = vec2(cos(a), sin(a)); vec3 cs = vec3(-1.0); vec2 hz = vec2(-1.0);
    vec3 tv = posAt(c0 + d * rs * 0.1, z) - P; tv = normalize(tv - V * dot(tv, V)); vec3 sn = cross(tv, V); vec3 pn = N - sn * dot(N, sn) / max(dot(sn, sn), 1e-5); float pl = length(pn); float cn = clamp(dot(pn, V) / max(pl, 1e-4), -1.0, 1.0); float gam = sign(dot(pn, tv)) * acos(cn);
    for (int s = 0; s < 2; s++) { float sg = s == 0 ? -1.0 : 1.0; float h = -1.0; for (int k = 1; k <= 5; k++) { float t = (float(k) - 1.0 + j2) / 5.0; t = t * t + 0.02; vec2 uv = (floor((c0 + d * rs * t * sg) * sz) + 0.5) / sz; if (all(lessThan(abs(uv - c0), 0.6 / sz))) continue; if (any(lessThan(uv, vec2(0))) || any(greaterThan(uv, vec2(1)))) break; float zz = textureLod(uDepth, uv, 0.0).r; if (zz >= 1.0) continue; vec3 w = posAt(uv, zz) - P; float l = length(w); float c = dot(w / l, V); float fo = sat(1.0 - l * l / (R * R) * 0.8); h = max(h, mix(-1.0, c, fo)); } if (s == 0) hz.x = h; else hz.y = h; }
    float h1 = -acos(hz.x), h2 = acos(hz.y); h1 = gam + max(h1 - gam, -PI * 0.5); h2 = gam + min(h2 - gam, PI * 0.5); float sg2 = sin(gam); vis += pl * 0.25 * ((cn + 2.0 * h1 * sg2 - cos(2.0 * h1 - gam)) + (cn + 2.0 * h2 * sg2 - cos(2.0 * h2 - gam)));
  }
  o = vec4(clamp(vis / float(nd), 0.0, 1.0), lin(z), 0.0, 1.0);
}`;
const AOBLUR_FS = /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uAo;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), e = textureSize(uAo, 0) - 1; vec2 c = texelFetch(uAo, p, 0).rg; float s = 0.0, w = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 q = texelFetch(uAo, clamp(p + ivec2(x, y), ivec2(0), e), 0).rg; float k = exp(-abs(q.y - c.y) / (0.02 * c.y + 0.05)); s += q.x * k; w += k; } o = vec4(s / w, c.y, 0.0, 1.0); }`;

const COMP_FS = NOISE + MEDIUM + SKYVIEW + HEAVENS + GEO + CLOUD_JOIN + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uDirect, uAmb, uNormalT, uAo, uAmbient, uGlow; uniform vec3 uCamPos, uKeyDir, uKeyCol, uGlowTotal; uniform mat4 uViewProj; uniform float uHaze, uFrame, uGlowAmt, uExtent;
vec3 radiance(vec2 uv) { return textureLod(uDirect, uv, 0.0).rgb + textureLod(uAmb, uv, 0.0).rgb; }
void main() {
  vec4 f = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(f.xyz / f.w - uCamPos); float z = textureLod(uDepth, vUv, 0.0).r; vec3 col; float dist;
  if (z >= 1.0) { col = heavens(rd, uCamPos.y); dist = 1e6; }
  else {
    vec3 P = posAt(vUv, z); dist = length(P - uCamPos); vec4 am = textureLod(uAmb, vUv, 0.0); float ao = textureLod(uAo, vUv, 0.0).r; vec3 dir = textureLod(uDirect, vUv, 0.0).rgb; vec4 nt = textureLod(uNormalT, vUv, 0.0);
    vec3 aoc = pow(vec3(ao), vec3(1.0, 1.08, 1.15) * 1.25); col = dir * mix(1.0, ao, 0.28) + am.rgb * aoc;
    if (am.a > 0.012) {
      vec3 N = unoct(nt.xy), R = reflect(rd, N); R.y = max(R.y, 0.012); R = normalize(R); vec3 env = skyRadiance(R, P.y) * uSunE + uNightSky * (0.35 + 0.65 * exp(-R.y * 3.0)); if (uNight > 0.02) { env += stars(R) * uNight * 0.08 + moonDisc(R) * 0.5 * uNight; }
      // march the screen for what this surface mirrors
      float hit = 0.0; vec2 huv = vec2(0); float st = max(0.35, dist * 0.006); float t = st * (0.4 + ign(gl_FragCoord.xy, uFrame)); 
      for (int i = 0; i < 40; i++) { vec3 q = P + N * 0.05 + R * t; vec4 c = uViewProj * vec4(q, 1.0); if (c.w <= 0.0) break; vec2 uv = c.xy / c.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break; float zz = textureLod(uDepth, uv, 0.0).r; float a = lin(zz), b = lin(c.z / c.w * 0.5 + 0.5); if (zz < 1.0 && b > a && b - a < st * 2.5 + 2.0) { hit = 1.0; huv = uv; break; } t += st; st *= 1.16; }
      if (hit > 0.0) { vec2 ed = smoothstep(vec2(0.0), vec2(0.08), huv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - huv); env = mix(env, min(radiance(huv), vec3(40.0)), ed.x * ed.y); }
      col += env * am.a;
    }
  }
  // the air between
  if (dist < 5e5) {
    float y0 = uCamPos.y, y1 = y0 + rd.y * dist, Hh = 620.0; float dn = abs(y1 - y0) < 1.0 ? exp(-max(y0, -300.0) / Hh) : Hh * (exp(-max(y0, -300.0) / Hh) - exp(-max(y1, -300.0) / Hh)) / (y1 - y0 + 1e-4); float tau = dist * max(dn, 0.0) * uHaze / 9000.0 + dist / 90000.0;
    vec3 ext = exp(-tau * vec3(0.82, 1.0, 1.28)); vec3 sd = normalize(vec3(rd.x, max(rd.y, 0.02) , rd.z)); vec3 ins = skyRadiance(sd, 0.0) * uSunE * 0.92 + uNightSky * 0.9; ins += uGlowTotal * uGlowAmt * 0.0016;
    col = col * ext + ins * (1.0 - ext);
  }
  vec4 cl = cloudAt(vUv, dist); col = col * cl.a + cl.rgb; o = vec4(max(col, 0.0), min(dist, 1e5));
}`;
const TAA_FS = GEO + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uCur, uHist; uniform mat4 uPrevViewProj; uniform vec2 uJit; uniform vec3 uCamPos; uniform float uReset;
vec3 yc(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); } vec3 cy(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 tm(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); } vec3 itm(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-4); }
vec3 hist(vec2 uv) { vec2 sz = vec2(textureSize(uHist, 0)), p = uv * sz, c = floor(p - 0.5) + 0.5, f = p - c, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2; vec2 t0 = (c - 1.0) / sz, t3 = (c + 2.0) / sz, t12 = (c + w2 / w12) / sz;
  vec3 r = texture(uHist, vec2(t12.x, t0.y)).rgb * w12.x * w0.y + texture(uHist, vec2(t0.x, t12.y)).rgb * w0.x * w12.y + texture(uHist, t12).rgb * w12.x * w12.y + texture(uHist, vec2(t3.x, t12.y)).rgb * w3.x * w12.y + texture(uHist, vec2(t12.x, t3.y)).rgb * w12.x * w3.y; float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y; return max(r / w, 0.0); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy), e = textureSize(uCur, 0) - 1; vec3 m1 = vec3(0), m2 = vec3(0), cur = vec3(0); float dz = 2.0; ivec2 dq = px; float wsum = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 q = clamp(px + ivec2(i, j), ivec2(0), e); vec3 c = tm(texelFetch(uCur, q, 0).rgb); vec3 y = yc(c); m1 += y; m2 += y * y; vec2 d = vec2(i, j) + uJit; float w = exp(-dot(d, d) * 2.2); cur += c * w; wsum += w; float z = texelFetch(uDepth, q, 0).r; if (z < dz) { dz = z; dq = q; } }
  cur /= wsum; m1 /= 9.0; m2 /= 9.0; vec3 sg = sqrt(max(m2 - m1 * m1, 0.0));
  vec2 quv = (vec2(dq) + 0.5) / vec2(e + 1); float dist = texelFetch(uCur, dq, 0).a; vec4 f = uInvViewProj * vec4(quv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(f.xyz / f.w - uCamPos); vec4 c = uPrevViewProj * vec4(uCamPos + rd * dist, 1.0); vec2 pv = c.xy / c.w * 0.5 + 0.5 + (vUv - quv);
  if (uReset > 0.5 || c.w <= 0.0 || any(lessThan(pv, vec2(0))) || any(greaterThan(pv, vec2(1)))) { o = vec4(itm(cur), 1.0); return; }
  vec3 h = yc(tm(hist(pv))); vec3 ext = sg * 1.15 + 1e-4; vec3 v = h - m1; vec3 a = abs(v / ext); float ma = max(a.x, max(a.y, a.z)); if (ma > 1.0) h = m1 + v / ma; vec3 r = mix(cy(h), cur, 0.085); o = vec4(itm(max(r, 0.0)), 1.0);
}`;
const DOWN_FS = /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform float uFirst;
vec3 s(vec2 d) { vec3 c = textureLod(uSrc, vUv + d / vec2(textureSize(uSrc, 0)), 0.0).rgb; if (uFirst > 0.5) c /= 1.0 + dot(c, vec3(0.3)) * 0.05; return c; }
void main() { vec3 c = s(vec2(0)) * 0.125 + (s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2))) * 0.03125 + (s(vec2(0, -2)) + s(vec2(0, 2)) + s(vec2(-2, 0)) + s(vec2(2, 0))) * 0.0625 + (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * 0.125; o = vec4(min(c, vec3(400.0)), 1.0); }`;
const UP_FS = /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uSrc, uBase; uniform float uMixK;
void main() { vec2 t = 1.0 / vec2(textureSize(uSrc, 0)); vec3 c = vec3(0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += textureLod(uSrc, vUv + vec2(x, y) * t, 0.0).rgb * float((2 - abs(x)) * (2 - abs(y))) / 16.0; o = vec4(mix(textureLod(uBase, vUv, 0.0).rgb, c, uMixK), 1.0); }`;
const FINAL_FS = NOISE + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uSrc, uBloom; uniform float uExposure, uFrame, uFade, uBloomK, uSat, uVig; uniform vec3 uLift, uGain, uWhite; uniform vec2 uSunUv; uniform float uShaft; uniform sampler2D uSoft;
vec3 aces(vec3 v) { const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777), B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602); v = A * v; vec3 a = v * (v + 0.0245786) - 0.000090537, b = v * (0.983729 * v + 0.4329510) + 0.238081; return sat(B * (a / b)); }
void main() {
  vec2 q = vUv - 0.5; float ca = dot(q, q) * 0.0032; vec3 c = vec3(texture(uSrc, vUv + q * ca).r, texture(uSrc, vUv).g, texture(uSrc, vUv - q * ca).b); vec3 b = texture(uBloom, vUv).rgb; c = mix(c, b, uBloomK);
  c *= uExposure * uWhite;
  // light caught in the air between us and a low sun, cut by whatever stands in the way
  if (uShaft > 0.002) { vec2 st = (uSunUv - vUv) * (0.92 / 36.0), p = vUv + st * ign(gl_FragCoord.xy, uFrame); vec3 sum = vec3(0); float w = 1.0; for (int i = 0; i < 36; i++) { if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) { vec3 s = textureLod(uSoft, p, 0.0).rgb * uExposure * uWhite; sum += min(max(s - 0.55, 0.0), vec3(2.2)) * w; } w *= 0.955; p += st; } float near_ = exp(-length((uSunUv - vUv) * vec2(1.7, 1.0)) * 1.5); c += sum / 18.0 * uShaft * near_; }
  float vg = 1.0 - uVig * smoothstep(0.18, 0.95, length(q * vec2(1.15, 1.0)) * 1.25); c *= vg; c = c * uGain + uLift * 0.01;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, uSat), 0.0); c = aces(c * 1.35);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); uvec3 gh = uvec3(uint(gl_FragCoord.x), uint(gl_FragCoord.y), uint(uFrame)) * uvec3(1597334673u, 3812015801u, 2798796415u); uint gn = (gh.x ^ gh.y ^ gh.z) * 1597334673u; gn ^= gn >> 15; gn *= 2246822519u; gn ^= gn >> 13; float g = float(gn & 0xffffu) / 65535.0 + float(gn >> 16) / 65535.0 - 1.0; c += g * 0.011 * (1.0 - 0.5 * min(l, 1.0)); o = vec4(c * uFade, 1.0);
}`;

export class Pipeline {
  constructor(renderer, qualityName = 'high') {
    this.r = renderer; this.q = { ...QUALITY[qualityName] }; this.sky = new Sky(); this.clouds = new Clouds(renderer, this.q); this.world = new THREE.Scene(); this.fx = new THREE.Scene(); this.casters = this.world; this.world.matrixWorldAutoUpdate = true;
    const S = this.q.shadow; this.shadowRT = new THREE.WebGLRenderTarget(S, S, { depthBuffer: true, type: THREE.UnsignedByteType, format: THREE.RedFormat }); const dt = new THREE.DepthTexture(S, S, THREE.UnsignedIntType); dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter; this.shadowRT.depthTexture = dt; G.uShadow.value = dt; this.shadowTex = dt; const dd = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); dd.compareFunction = THREE.LessEqualCompare; const drt = new THREE.WebGLRenderTarget(1, 1, { depthTexture: dd }); renderer.setRenderTarget(drt); renderer.clear(); this.noShadow = dd;
    this.shadowCams = [0, 1, 2, 3].map(() => new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); this.shadowCams.forEach((c) => { c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; });
    this.cam = new THREE.PerspectiveCamera(50, 1, 1, 60000); this.cam.matrixWorldAutoUpdate = true; this.frame = 0; this.cut = true; this.look = { bloom: 0.055, sat: 1.15, vig: 0.32, lift: new THREE.Vector3(0.25, 0.3, 0.5), gain: new THREE.Vector3(1.02, 1.0, 0.98), fade: 1 };
    const g = share('uInvViewProj', 'uNear', 'uFar', 'uCamPos', 'uFrame'); const t = () => ({ value: null });
    this.pAo = new Pass(AO_FS, { ...g, uDepth: t(), uNormalT: t(), uProjScale: { value: new THREE.Vector2() }, uDirs: { value: 2 } }); this.pBlur = new Pass(AOBLUR_FS, { uAo: t() });
    this.pComp = new Pass(COMP_FS, { ...g, ...share('uMie', 'uSkyView', 'uSunDir', 'uMoonDir', 'uNightSky', 'uSunCol', 'uNight', 'uTime', 'uSunE', 'uAmbient', 'uGlow', 'uGlowAmt', 'uGlowTotal', 'uExtent', 'uKeyDir', 'uKeyCol', 'uViewProj', 'uHaze'), uStarTurn: { value: 0 }, uDirect: t(), uAmb: t(), uNormalT: t(), uAo: t(), uDepth: t(), uCloudC: t(), uCloudD: t() });
    this.pTaa = new Pass(TAA_FS, { ...g, uPrevViewProj: G.uPrevViewProj, uDepth: t(), uCur: t(), uHist: t(), uJit: { value: new THREE.Vector2() }, uReset: { value: 1 } });
    this.pDown = new Pass(DOWN_FS, { uSrc: t(), uFirst: { value: 0 } }); this.pUp = new Pass(UP_FS, { uSrc: t(), uBase: t(), uMixK: { value: 0.5 } });
    this.pAdd = new Pass('in vec2 vUv; out vec4 o; uniform sampler2D uSrc; uniform float uK; void main(){ o = vec4(min(texture(uSrc, vUv).rgb, vec3(3000.0)) * uK, 1.0); }', { uSrc: t(), uK: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.pFinal = new Pass(FINAL_FS, { uSrc: t(), uBloom: t(), uExposure: G.uExposure, uWhite: G.uWhite, uFrame: G.uFrame, uFade: { value: 1 }, uBloomK: { value: 0.05 }, uSat: { value: 1 }, uVig: { value: 0.4 }, uLift: { value: this.look.lift }, uGain: { value: this.look.gain }, uSunUv: { value: new THREE.Vector2() }, uShaft: { value: 0 }, uSoft: t() });
  }
  resize(w, h) {
    this.outW = w; this.outH = h; const W = Math.round(w * this.q.scale), H = Math.round(h * this.q.scale); this.W = W; this.H = H; for (const k of ['main', 'comp', 'ao', 'ao2', 'acc']) this[k]?.dispose(); this.hist?.forEach((t) => t.dispose()); this.mips?.forEach((t) => t.dispose()); this.ups?.forEach((t) => t.dispose());
    this.main = target(W, H, { count: 3, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.main.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType); this.main.depthTexture.minFilter = this.main.depthTexture.magFilter = THREE.NearestFilter;
    this.comp = target(W, H); const a = this.q.ao >= 3 ? 1 : 0.5; this.ao = target(Math.ceil(W * a), Math.ceil(H * a)); this.ao2 = target(Math.ceil(W * a), Math.ceil(H * a)); this.hist = [target(W, H), target(W, H)]; this.mips = []; this.ups = []; let mw = W, mh = H; for (let i = 0; i < 7; i++) { mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); this.mips.push(target(mw, mh)); this.ups.push(target(mw, mh)); }
    this.acc = target(W, H, { type: THREE.FloatType }); this.clouds.resize(W, H); G.uRes.value.set(W, H); this.hflip = 0; this.cut = true;
  }
  // view: {pos, look, fov, roll}
  setView(v, near) {
    const c = this.cam; c.position.copy(v.pos); c.up.set(0, 1, 0); c.lookAt(v.look); if (v.roll) c.rotateZ(v.roll); c.fov = v.fov || 45; c.aspect = this.W / this.H; c.near = near; c.far = 60000; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  }
  // Four maps in one sheet, near to far. In a live picture the two far ones take turns, and a map that already
  // holds the whole disc leaves nothing for the ones after it.
  shadows(film) {
    const L = G.uKeyDir.value, c = this.cam, S = this.q.shadow / 2; const up = Math.abs(L.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); const fwd = new THREE.Vector3(); c.getWorldDirection(fwd); const r = this.r; const had = (this.had ||= [0, 0, 0, 0]), OUT = (this.outMat ||= new THREE.Matrix4().set(0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 1)); let whole = false; this.shadowRT.scissorTest = true;
    const near = this.nearest ?? 10; const hd = Math.hypot(c.position.x, c.position.z); const far = Math.min(this.shadowFar ?? 9000, Math.hypot(hd, c.position.y) + 2250); const n0 = Math.max(near * 0.6, c.near), sp = [n0]; for (let i = 1; i <= 4; i++) sp.push(lerp(n0 * Math.pow(far / n0, i / 4), n0 + (far - n0) * (i / 4), 0.12)); const tf = Math.tan((c.fov * Math.PI) / 360), tdiag = tf * Math.hypot(1, c.aspect); this.world.visible = true; G.uShadow.value = this.noShadow;
    for (let i = 0; i < 4; i++) {
      if (whole) { G.uShadowMat.value[i].copy(OUT); had[i] = 0; continue; }
      const a = i === 0 ? 0 : sp[i] * 0.92, b = sp[i + 1]; const k2 = tdiag * tdiag; let cz = (a + b) / 2 * (1 + k2), rad; if (cz > b) { cz = b; rad = b * tdiag; } else rad = Math.sqrt((b - cz) ** 2 + (b * tdiag) ** 2); const ctr = c.position.clone().addScaledVector(fwd, cz); if (i === 3 || rad > 2150) { if (rad > 2150) { ctr.set(0, 0, 0); rad = 2150; whole = true; } }
      if (!film && !this.cut && had[i] && i > 1 && !whole && (this.frame + i) % 2) continue; had[i] = 1;
      const right = new THREE.Vector3().crossVectors(up, L).normalize(), upv = new THREE.Vector3().crossVectors(L, right).normalize(); const tex = (2 * rad) / S; const x = Math.round(ctr.dot(right) / tex) * tex, y = Math.round(ctr.dot(upv) / tex) * tex, z = ctr.dot(L); const C = right.clone().multiplyScalar(x).addScaledVector(upv, y).addScaledVector(L, z);
      const sc = this.shadowCams[i]; sc.left = -rad; sc.right = rad; sc.top = rad; sc.bottom = -rad; const reach = rad + 1400; sc.near = 0; sc.far = reach * 2; sc.position.copy(C).addScaledVector(L, reach); const m = new THREE.Matrix4().makeBasis(right, upv, L); m.setPosition(sc.position); sc.matrixWorld.copy(m); sc.matrixWorldInverse.copy(m).invert(); sc.updateProjectionMatrix();
      const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); G.uShadowMat.value[i].copy(bias).multiply(sc.projectionMatrix).multiply(sc.matrixWorldInverse); G.uShadowSize.value.setComponent(i, tex);
      this.shadowRT.viewport.set((i & 1) * S, (i >> 1) * S, S, S); this.shadowRT.scissor.copy(this.shadowRT.viewport); r.setRenderTarget(this.shadowRT); r.clear(true, true, false); G.uViewProj.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); this.onPass?.('shadow', sc, i, rad, ctr); r.render(this.world, sc);
    }
    G.uShadow.value = this.shadowTex;
  }
  // Draw the world once into this.comp (linear light, before film).
  sample(jit, film) {
    const r = this.r, c = this.cam, g = G; r.autoClear = false; r.info.autoReset = false; g.uFrame.value = this.frame; g.uNear.value = c.near; g.uFar.value = c.far; g.uCamPos.value.copy(c.position);
    const view = c.matrixWorldInverse, proj = c.projectionMatrix; const clean = new THREE.Matrix4().multiplyMatrices(proj, view);
    this.sky.update(r); if (g.uShadowOn.value > 0.5 && !this.held) this.shadows(film);
    const pj = proj.clone(); pj.elements[8] += (jit[0] * 2) / this.W; pj.elements[9] += (jit[1] * 2) / this.H; g.uViewProj.value.multiplyMatrices(pj, view); g.uInvViewProj.value.copy(g.uViewProj.value).invert(); g.uProj.value.copy(pj); g.uView.value.copy(view);
    r.setRenderTarget(this.main); r.setClearColor(0x000000, 0); r.clear(true, true, false); this.onPass?.('main', c, 0, 0); r.render(this.world, c);
    const T = this.main.textures, D = this.main.depthTexture; let u = this.pAo.u; u.uDepth.value = D; u.uNormalT.value = T[2]; u.uProjScale.value.set(proj.elements[0], proj.elements[5]); u.uDirs.value = this.q.ao; this.pAo.render(r, this.ao); this.pBlur.u.uAo.value = this.ao.texture; this.pBlur.render(r, this.ao2);
    const [cc, cd] = this.clouds.render(r, D, film); u = this.pComp.u; u.uDirect.value = T[0]; u.uAmb.value = T[1]; u.uNormalT.value = T[2]; u.uDepth.value = D; u.uAo.value = this.ao2.texture; u.uCloudC.value = cc; u.uCloudD.value = cd; u.uStarTurn.value = this.starTurn || 0; this.pComp.render(r, this.comp);
    if (this.fx.children.length) { r.setRenderTarget(this.comp); r.render(this.fx, c); }
    this.prevClean = clean;
  }
  finish(src) {
    const r = this.r, L = this.look; let s = src; for (let i = 0; i < this.mips.length; i++) { this.pDown.u.uSrc.value = s.texture; this.pDown.u.uFirst.value = i === 0 ? 1 : 0; this.pDown.render(r, this.mips[i]); s = this.mips[i]; } let up = this.mips[this.mips.length - 1]; for (let i = this.mips.length - 2; i >= 0; i--) { this.pUp.u.uSrc.value = up.texture; this.pUp.u.uBase.value = this.mips[i].texture; this.pUp.u.uMixK.value = 0.62; this.pUp.render(r, this.ups[i]); up = this.ups[i]; }
    const u = this.pFinal.u; u.uSrc.value = src.texture; u.uBloom.value = up.texture; u.uBloomK.value = L.bloom; u.uSat.value = L.sat; u.uVig.value = L.vig; u.uFade.value = L.fade; u.uSoft.value = this.mips[1].texture;
    { const c = this.cam, s = G.uSunDir.value, f = new THREE.Vector3(); c.getWorldDirection(f); const d = f.dot(s); const v = new THREE.Vector3().copy(c.position).addScaledVector(s, 1000).project(c); u.uSunUv.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); const off = Math.max(0, Math.abs(v.x) - 1, Math.abs(v.y) - 1), sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; u.uShaft.value = d > 0.2 ? (L.shaft ?? 0.5) * sm(0.6, 0.0, off) * sm(-2.5, 1.0, Math.asin(s.y) * 57.3) * sm(26, 10, Math.asin(s.y) * 57.3) : 0; }
    this.pFinal.render(r, null);
  }
  live() {
    const k = (this.frame % 8) + 1, j = [halton(k, 2) - 0.5, halton(k, 3) - 0.5]; this.r.info.reset(); this.sample(j, false); const u = this.pTaa.u, next = this.hist[this.hflip], past = this.hist[1 - this.hflip]; u.uCur.value = this.comp.texture; u.uHist.value = past.texture; u.uDepth.value = this.main.depthTexture; u.uJit.value.set(j[0], j[1]); u.uReset.value = this.cut ? 1 : 0; this.pTaa.render(this.r, next); this.hflip = 1 - this.hflip; this.finish(next); G.uPrevViewProj.value.copy(this.prevClean); this.cut = false; this.frame++;
  }
  // A film frame: n full samples across the shutter, averaged in light.
  // The shadows are drawn for the first sample and kept: nothing in them moves while one frame's shutter is open.
  // With `quick` the clouds are marched as in a live picture, and the samples smooth them.
  still(n, step, quick = false) {
    const r = this.r; r.setRenderTarget(this.acc); r.setClearColor(0, 0); r.clear(true, false, false); this.r.info.reset();
    for (let i = 0; i < n; i++) { step?.((i + 0.5) / n); this.held = i > 0; this.sample([halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5], !quick); this.pAdd.u.uSrc.value = this.comp.texture; this.pAdd.u.uK.value = 1 / n; this.pAdd.render(r, this.acc); this.frame++; }
    this.held = false; this.finish(this.acc); this.cut = true; this.clouds.reset = true;
  }
}
