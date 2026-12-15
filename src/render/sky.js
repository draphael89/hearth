// The air. A physically based sky after Hillaire (2020): transmittance, multiple scattering, a sky-view
// table and a four-texel ambient probe. Every colour of light in HEARTH comes from these.
import * as THREE from 'three';
import { Pass, target } from './gl.js';
import { NOISE } from './glsl.js';
import { G, share } from './frame.js';

const RG = 6360, RT = 6460, ALT = 1.3;   // the disc floats 1.3 km up, where the air is still thick enough to redden a sunset
export const MEDIUM = /* glsl */`
#ifndef G_MEDIUM
#define G_MEDIUM
#define RG 6360.0
#define RT 6460.0
#define ALT ${ALT.toFixed(2)}
const vec3 BETA_R = vec3(5.802e-3, 13.558e-3, 33.1e-3);
const float BETA_MS = 3.996e-3;
const float BETA_MA = 4.40e-3;
const vec3 BETA_O = vec3(0.650e-3, 1.881e-3, 0.085e-3);
uniform float uMie;
void medium(float r, out vec3 scatR, out float scatM, out vec3 ext) {
  float alt = max(r - RG, 0.0), dr = exp(-alt / 8.0), dm = exp(-alt / 1.2) * uMie, oz = max(0.0, 1.0 - abs(alt - 25.0) / 15.0);
  scatR = BETA_R * dr; scatM = BETA_MS * dm; ext = scatR + scatM + BETA_MA * dm + BETA_O * oz;
}
float toTop(float r, float mu) { float d = r * r * (mu * mu - 1.0) + RT * RT; return max(0.0, -r * mu + sqrt(max(d, 0.0))); }
float toGround(float r, float mu) { float d = r * r * (mu * mu - 1.0) + RG * RG; if (d < 0.0 || mu >= 0.0) return -1.0; return -r * mu - sqrt(d); }
vec2 transUv(float r, float mu) {
  float H = sqrt(RT * RT - RG * RG), rho = sqrt(max(r * r - RG * RG, 0.0)), d = toTop(r, mu), dmin = RT - r, dmax = rho + H;
  return vec2((d - dmin) / (dmax - dmin), rho / H) * (1.0 - 1.0 / vec2(256.0, 64.0)) + 0.5 / vec2(256.0, 64.0);
}
#endif
`;
const LOOK = /* glsl */`
uniform sampler2D uTransmittance;
vec3 transmittance(float r, float mu) { return textureLod(uTransmittance, transUv(r, mu), 0.0).rgb; }
vec3 lightTransmittance(float r, float mu) { float hz = -sqrt(max(1.0 - (RG * RG) / (r * r), 0.0)); return transmittance(r, mu) * smoothstep(hz - 0.012, hz + 0.022, mu); }
float phaseR(float c) { return 3.0 / (16.0 * PI) * (1.0 + c * c); }
float phaseM(float c) { float g = 0.78, g2 = g * g; return 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
`;
const TRANS_FS = MEDIUM + /* glsl */`
in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = (vUv - 0.5 / vec2(256.0, 64.0)) / (1.0 - 1.0 / vec2(256.0, 64.0));
  float H = sqrt(RT * RT - RG * RG), rho = H * uv.y, r = sqrt(rho * rho + RG * RG), dmin = RT - r, dmax = rho + H, d = dmin + uv.x * (dmax - dmin);
  float mu = d < 1e-4 ? 1.0 : clamp((H * H - rho * rho - d * d) / (2.0 * r * d), -1.0, 1.0);
  vec3 tau = vec3(0); float L = toTop(r, mu), dt = L / 48.0;
  for (int i = 0; i < 48; i++) { float t = (float(i) + 0.5) * dt; float ri = sqrt(r * r + t * t + 2.0 * r * mu * t); vec3 a; float b; vec3 e; medium(ri, a, b, e); tau += e * dt; }
  o = vec4(exp(-tau), 1.0);
}`;
const MULTI_FS = MEDIUM + LOOK + /* glsl */`
in vec2 vUv; out vec4 o;
void main() {
  vec2 uv = clamp((vUv - 0.5 / 32.0) * (32.0 / 31.0), 0.0, 1.0);
  float muS = uv.x * 2.0 - 1.0, r = RG + 0.01 + uv.y * (RT - RG - 0.02);
  vec3 sun = vec3(sqrt(max(0.0, 1.0 - muS * muS)), muS, 0.0), L2 = vec3(0), F = vec3(0);
  for (int i = 0; i < 64; i++) {
    float a = 6.2831853 * fract(float(i) * 0.61803), c = 1.0 - 2.0 * (float(i) + 0.5) / 64.0, s = sqrt(1.0 - c * c); vec3 d = vec3(cos(a) * s, c, sin(a) * s);
    float g = toGround(r, d.y), L = g > 0.0 ? g : toTop(r, d.y), dt = L / 20.0; vec3 T = vec3(1);
    for (int k = 0; k < 20; k++) {
      float t = (float(k) + 0.3) * dt; vec3 p = vec3(0, r, 0) + d * t; float ri = length(p); vec3 sr; float sm; vec3 e; medium(ri, sr, sm, e);
      vec3 st = exp(-e * dt), sc = sr + sm, I = (sc - sc * st) / e; F += T * I / 64.0;
      L2 += T * (sr + sm) * lightTransmittance(ri, dot(p / ri, sun)) * (1.0 - st) / e / (4.0 * PI) / 64.0; T *= st;
    }
    if (g > 0.0) { vec3 p = normalize(vec3(0, r, 0) + d * g); L2 += T * lightTransmittance(RG + 0.01, dot(p, sun)) * sat(dot(p, sun)) * 0.5 / PI / 64.0; }
  }
  o = vec4(L2 / (1.0 - F), 1.0);
}`;
export const SKYVIEW = /* glsl */`
#ifndef G_SKYVIEW
#define G_SKYVIEW
uniform sampler2D uSkyView;
uniform vec3 uSunDir;
float camRadius(float y) { return RG + ALT + max(y, -900.0) * 0.001; }
vec2 skyViewUv(vec3 dir, float r) {
  float beta = acos(sqrt(max(r * r - RG * RG, 0.0)) / r), hz = PI - beta, zen = acos(clamp(dir.y, -1.0, 1.0)), v;
  if (zen < hz) v = 0.5 * (1.0 - sqrt(max(1.0 - zen / hz, 0.0))); else v = 0.5 + 0.5 * sqrt(clamp((zen - hz) / beta, 0.0, 1.0));
  vec2 a = normalize(dir.xz + vec2(1e-6, 0.0)), s = normalize(uSunDir.xz + vec2(1e-6, 0.0));
  float u = sqrt(clamp(0.5 - 0.5 * dot(a, s), 0.0, 1.0));
  return vec2(u, v) * (1.0 - 1.0 / vec2(256.0, 144.0)) + 0.5 / vec2(256.0, 144.0);
}
vec3 skyRadiance(vec3 dir, float y) { return textureLod(uSkyView, skyViewUv(dir, camRadius(y)), 0.0).rgb; }
#endif
`;
const VIEW_FS = MEDIUM + LOOK + SKYVIEW + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D uMultiScatter; uniform vec3 uCamPos;
vec3 multi(float r, float mu) { return textureLod(uMultiScatter, clamp(vec2(mu * 0.5 + 0.5, (r - RG) / (RT - RG)), 0.0, 1.0) * (31.0 / 32.0) + 0.5 / 32.0, 0.0).rgb; }
void main() {
  vec2 uv = clamp((vUv - 0.5 / vec2(256.0, 144.0)) / (1.0 - 1.0 / vec2(256.0, 144.0)), 0.0, 1.0);
  float r = camRadius(uCamPos.y), beta = acos(sqrt(max(r * r - RG * RG, 0.0)) / r), hz = PI - beta, zen;
  if (uv.y < 0.5) { float c = 1.0 - 2.0 * uv.y; zen = hz * (1.0 - c * c); } else { float c = uv.y * 2.0 - 1.0; zen = hz + beta * c * c; }
  float ca = 1.0 - 2.0 * uv.x * uv.x, sa = sqrt(max(0.0, 1.0 - ca * ca)); vec2 s = normalize(uSunDir.xz + vec2(1e-6, 0.0));
  vec3 d = vec3((s * ca + vec2(-s.y, s.x) * sa) * sin(zen), cos(zen)).xzy;
  float g = toGround(r, d.y), L = g > 0.0 ? g : toTop(r, d.y); float nu = dot(d, uSunDir), pr = phaseR(nu), pm = phaseM(nu); vec3 T = vec3(1), S = vec3(0); float t0 = 0.0;
  for (int i = 0; i < 40; i++) {
    float f = (float(i) + 1.0) / 40.0, t1 = L * f * f, dt = t1 - t0, t = t0 + dt * 0.4; t0 = t1;
    vec3 p = vec3(0, r, 0) + d * t; float ri = length(p), ms = dot(p / ri, uSunDir); vec3 sr; float sm; vec3 e; medium(ri, sr, sm, e);
    vec3 st = exp(-e * dt), lt = lightTransmittance(ri, ms), src = (sr * pr + sm * pm) * lt + (sr + sm) * multi(ri, ms); S += T * src * (1.0 - st) / e; T *= st;
  }
  o = vec4(S, 1.0);
}`;
const AMB_FS = MEDIUM + SKYVIEW + /* glsl */`
in vec2 vUv; out vec4 o;
void main() {
  int k = int(gl_FragCoord.x); vec3 s = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(1e-5, 0, 0)); vec3 n = k == 0 ? vec3(0, 1, 0) : k == 1 ? s : k == 2 ? -s : vec3(0, -1, 0); vec3 sum = vec3(0); float wsum = 0.0;
  for (int i = 0; i < 128; i++) { float a = 6.2831853 * fract(float(i) * 0.61803), c = 1.0 - 2.0 * (float(i) + 0.5) / 128.0, q = sqrt(1.0 - c * c); vec3 d = vec3(cos(a) * q, c, sin(a) * q); float w = max(dot(d, n), 0.0); if (w <= 0.0) continue;
    vec3 L = skyRadiance(vec3(d.x, max(d.y, 0.015), d.z) , 0.0); if (d.y < 0.0) L *= 0.55; sum += L * w; wsum += w; }
  o = vec4(sum / wsum * PI, 1.0);
}`;

// The same medium on the CPU, for the one number every surface needs: the colour of the sun.
export function sunTransmittance(mu, alt = ALT) {
  const r = RG + alt, hz = -Math.sqrt(Math.max(1 - (RG * RG) / (r * r), 0));
  const L = -r * mu + Math.sqrt(Math.max(r * r * (mu * mu - 1) + RT * RT, 0)), n = 64, dt = L / n, tau = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * dt, ri = Math.sqrt(r * r + t * t + 2 * r * mu * t), al = Math.max(ri - RG, 0);
    const dr = Math.exp(-al / 8), dm = Math.exp(-al / 1.2) * G.uMie.value, oz = Math.max(0, 1 - Math.abs(al - 25) / 15);
    tau[0] += (5.802e-3 * dr + 8.396e-3 * dm + 0.65e-3 * oz) * dt; tau[1] += (13.558e-3 * dr + 8.396e-3 * dm + 1.881e-3 * oz) * dt; tau[2] += (33.1e-3 * dr + 8.396e-3 * dm + 0.085e-3 * oz) * dt;
  }
  const e = Math.min(1, Math.max(0, (mu - (hz - 0.012)) / 0.034)), k = e * e * (3 - 2 * e);
  return tau.map((x) => Math.exp(-x) * k);
}

export class Sky {
  constructor() {
    this.trans = target(256, 64, { type: THREE.FloatType }); this.multi = target(32, 32); this.view = target(256, 144); this.amb = target(4, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    G.uTransmittance.value = this.trans.texture; G.uMultiScatter.value = this.multi.texture; G.uSkyView.value = this.view.texture; G.uAmbient.value = this.amb.texture;
    this.pTrans = new Pass(TRANS_FS, share('uMie')); this.pMulti = new Pass(MULTI_FS, share('uMie', 'uTransmittance'));
    this.pView = new Pass(VIEW_FS, { ...share('uMie', 'uTransmittance', 'uMultiScatter', 'uSunDir', 'uCamPos'), uSkyView: { value: null } });
    this.pAmb = new Pass(AMB_FS, share('uMie', 'uSkyView', 'uSunDir'));
    this.mie = -1;
  }
  update(renderer) {
    if (Math.abs(this.mie - G.uMie.value) > 0.02) { this.mie = G.uMie.value; this.pTrans.render(renderer, this.trans); this.pMulti.render(renderer, this.multi); }
    this.pView.render(renderer, this.view); this.pAmb.render(renderer, this.amb);
  }
}

// Stars, moon and sun for the background.
export const HEAVENS = NOISE + /* glsl */`
uniform vec3 uMoonDir, uNightSky, uSunCol; uniform float uNight, uTime, uSunE, uStarTurn;
vec3 stars(vec3 d) {
  float ca = cos(uStarTurn), sa = sin(uStarTurn); d.xy = mat2(ca, -sa, sa, ca) * d.xy; vec3 col = vec3(0);
  for (int k = 0; k < 3; k++) {
    float sc = k == 0 ? 46.0 : k == 1 ? 92.0 : 170.0; vec3 a = abs(d); vec2 uv; float f;
    if (a.x > a.y && a.x > a.z) { uv = d.yz / a.x; f = d.x > 0.0 ? 1.0 : 2.0; } else if (a.y > a.z) { uv = d.xz / a.y; f = d.y > 0.0 ? 3.0 : 4.0; } else { uv = d.xy / a.z; f = d.z > 0.0 ? 5.0 : 6.0; }
    vec2 q = uv * sc + f * 311.0 + float(k) * 71.0, id = floor(q); vec3 h = hash32(id); vec2 c = (h.xy - 0.5) * 0.7 + 0.5; float dist = length(fract(q) - c);
    float keep = step(0.62, hash12(id + 7.7)); float mag = pow(h.z, 9.0) * (k == 0 ? 5.0 : 1.7) + 0.05; float w = fwidth(q.x) * 0.9 + 0.028;
    float tw = 0.85 + 0.15 * sin(uTime * (2.0 + 5.0 * h.x) + h.y * 40.0);
    vec3 tint = mix(vec3(1.0, 0.78, 0.6), vec3(0.68, 0.8, 1.0), hash12(id + 3.1)); col += tint * keep * mag * tw * exp(-dist * dist / (w * w) ) * min(1.0, 0.0024 / (w * w));
  }
  return col;
}
vec3 moonDisc(vec3 d) {
  float c = dot(d, uMoonDir); float ang = acos(clamp(c, -1.0, 1.0)); float R = 0.0135; vec3 glow = vec3(0.55, 0.68, 1.0) * (0.012 * exp(-ang * 14.0) + 0.05 * exp(-ang * 70.0));
  if (ang > R * 1.1) return glow;
  vec3 up = normalize(cross(uMoonDir, vec3(0.1, 1, 0.2))), ri = cross(up, uMoonDir); vec2 q = vec2(dot(d, ri), dot(d, up)) / R; float z = sqrt(max(0.0, 1.0 - dot(q, q)));
  vec3 n = vec3(q, z); float lit = sat(dot(n, normalize(vec3(0.55, 0.25, 0.8))) * 1.4 + 0.1); float mare = 0.80 + 0.20 * smoothstep(-0.25, 0.35, fbm(q * 1.1 + 3.0, 3));
  return glow + vec3(1.0, 0.97, 0.9) * 1.5 * lit * mare * smoothstep(1.06, 0.98, length(q));
}
vec3 heavens(vec3 d, float y) {
  vec3 sky = skyRadiance(d, y) * uSunE + uNightSky * (0.35 + 0.65 * exp(-max(d.y, 0.0) * 3.0));
  float s = dot(d, uSunDir); sky += uSunCol * min(160.0, 1400.0 / max(1.0, max(uSunCol.r, max(uSunCol.g, uSunCol.b)))) * smoothstep(0.99990, 0.99998, s);
  { float a = max(s, 0.0); sky += uSunCol * (0.75 * pow(a, 2600.0) + 0.075 * pow(a, 300.0) + 0.014 * pow(a, 36.0)) * smoothstep(-0.05, 0.04, d.y); } // the glare round the sun
  float vis = uNight * smoothstep(-0.03, 0.16, d.y); sky += stars(d) * vis * 0.11; sky += moonDisc(d) * smoothstep(-0.05, 0.02, d.y) * sat(uNight * 1.3 + 0.05);
  return sky;
}
`;
