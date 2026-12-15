// Everyone who has ever lived. One light for every hundred thousand births, set where and when they were born.
// At the end they leave the ground and become the sky. There is no Milky Way over this world until they do.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { G, share } from '../render/frame.js';
import { EVER, yearOfBirth, bornBefore } from './births.js';
import { place, riverWidth, uAtYear } from './time.js';
import { rng, clamp, lerp } from '../core/math.js';

export const PER = 100000;
export const CORE = new THREE.Vector3(0.66, 0.50, -0.56).normalize();      // where the heart of the Milky Way will be
export const BAND = new THREE.Vector3().crossVectors(CORE, new THREE.Vector3(0.50, 0.62, 0.60)).normalize();
export class Lives {
  constructor(field, share_ = 1) {
    const n = this.n = Math.floor(EVER / PER * share_), pos = new Float32Array(n * 3), aux = new Float32Array(n * 2), r = rng(117); this.pos = pos; this.aux = aux; this.share = share_;
    for (let i = 0; i < n; i++) { const year = yearOfBirth((i + r()) * (PER / share_)); const u = clamp(uAtYear(year), 0.002, 0.9699); let x, z, y, t = 0; do { const w = riverWidth(u), sg = r() < 0.5 ? -1 : 1, spread = lerp(22, 50, clamp(u * 1.5)); const d = sg * (w + 6 + Math.abs(r.gauss()) * spread); [x, z] = place(u + (r() - 0.5) * 0.004, d); y = field.height(x, z); t++; } while (t < 4 && (field.at(field.sea, x, z) > 60 || y > 150)); pos[i * 3] = x; pos[i * 3 + 1] = Math.max(y, field.water(x, z) ?? -99) + 1.2 + 2.2 * r(); pos[i * 3 + 2] = z; aux[i * 2] = u; aux[i * 2 + 1] = r(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2)); this.u = { uLives: { value: 0 }, uRise: { value: 0 }, uPole: { value: BAND.clone() }, uCore: { value: CORE.clone() }, uTurnSky: { value: 0 }, uYou: { value: -1 }, uDepthT: { value: null } };
    const m = raw(/* glsl */`in vec3 position; in vec2 aux; uniform mat4 uViewProj; uniform vec3 uCamPos, uCore, uPole; uniform vec2 uRes; uniform float uNow, uTime, uLives, uRise, uTurnSky; uniform int uYou; out vec3 vC; flat out float vP;
uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
float h3(vec3 p) { return float(pcg(uvec3(ivec3(p) + 4096)).x) / 4294967295.0; }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 rnd(uint k) { return vec3(pcg(uvec3(uint(gl_VertexID), k, 117u))) / 4294967295.0; }
void main() {
  gl_Position = vec4(0.0, 0.0, -3.0, 1.0); gl_PointSize = 1.0; vC = vec3(0); vP = 1.0; /* outside on purpose: vec4(3.0) would be the corner of the screen */ float lit = smoothstep(0.0, 0.004, uNow - aux.x) * uLives; if (lit <= 0.002) return;
  vec3 a = rnd(1u), b = rnd(2u), e = rnd(3u), f = rnd(4u);
  // first born, first to leave
  float go = clamp(uRise * 1.85 - aux.x * 0.55 - a.x * 0.30, 0.0, 1.0), lift = smoothstep(0.0, 1.0, go);
  vec3 p = position; float rr = length(p.xz), th = atan(p.z, p.x);
  // they climb in one slow turning column, widening as it goes
  float an = th - lift * (0.9 + 0.8 * a.y), R = rr * mix(1.0, 0.75 + 1.5 * a.z * a.z + 0.4 * lift, lift); float hgt = 40.0 * go + 5200.0 * pow(go, 2.7) * (0.35 + 1.0 * b.x); vec3 up = vec3(cos(an) * R, p.y + hgt, sin(an) * R) + vec3(sin(uTime * 0.5 + b.y * 40.0), 0.6 * sin(uTime * 0.3 + b.z * 30.0), cos(uTime * 0.43 + b.y * 31.0)) * 14.0 * go;
  // where each will hang: a band with a bright heart, torn by lanes of dust
  float g0 = sqrt(-2.0 * log(max(e.x, 1e-6))), ga = e.y * 6.2831853; vec2 q = g0 * vec2(cos(ga), sin(ga)); bool heart = e.z < 0.30; float l = heart ? q.x * 0.26 : (f.x * 2.0 - 1.0) * 3.14159; float lat = q.y * (heart ? 0.085 * exp(-l * l * 3.0) + 0.045 : (f.y < 0.30 ? 0.19 : 0.070)); lat += 0.022 * sin(l * 2.1 + 0.6);
  vec3 sp = vec3(l * 3.2, lat * 9.0, 3.7); float warp = vn(sp * 1.3 + 9.0) - 0.5; float dn = vn(sp * vec3(1.0, 1.6, 1.0) + warp * 1.6) * 0.5 + vn(sp * vec3(2.4, 4.0, 1.0) + 5.0 + warp) * 0.3 + vn(sp * vec3(6.0, 9.0, 1.0) + 11.0) * 0.2; float spine = exp(-pow((lat - 0.012 - 0.030 * sin(l * 2.3 + 0.4)) / 0.042, 2.0)); float dust = smoothstep(0.40, 0.66, dn + 0.26 * spine - 0.10) * exp(-pow(lat / 0.15, 2.0)); float cloudy = 0.55 + 0.9 * vn(sp * vec3(1.7, 2.2, 1.0) + 31.0);
  l += uTurnSky; vec3 side = cross(uPole, uCore), dir = normalize((uCore * cos(l) + side * sin(l)) * cos(lat) + uPole * sin(lat)); float far_ = smoothstep(0.50, 1.0, go), fly = far_ * far_ * far_ * far_; vec3 w = mix(up, uCamPos + dir * 42000.0, fly);
  vec4 c = uViewProj * vec4(w, 1.0); if (c.w <= 0.0) return; float d = length(w - uCamPos), k = uRes.y / 900.0, mag = 0.10 * pow(b.z, 12.0) + 0.9 * pow(b.z, 160.0), tw = 0.80 + 0.20 * sin(uTime * (1.0 + 3.0 * a.x) + a.y * 70.0);
  vec3 ember = mix(vec3(1.0, 0.30, 0.07), vec3(1.0, 0.56, 0.22), a.z), star = mix(vec3(1.0, 0.76, 0.54), vec3(0.62, 0.78, 1.0), b.x * b.x), col = mix(ember, star, smoothstep(0.35, 1.0, go));
  float near = clamp(380.0 / d, 0.0, 1.0); float size = mix(1.25 + 5.5 * near, 0.72 + 1.7 * mag, far_) * k; float bright = mix(mix(0.0062, 0.0075, smoothstep(0.0, 0.3, go)) + 0.34 * near * near, 0.0046 * cloudy * (1.0 - 0.88 * dust) + 0.55 * mag * (1.0 - 0.6 * dust), far_ * far_); float above = mix(1.0, smoothstep(-0.03, 0.10, dir.y), far_);
  // one in two hundred becomes the soft glow between the others
  if (f.z < 0.009) { size = mix(size, 58.0 * k, fly); bright = mix(bright, 0.0027 * cloudy * (1.0 - 0.96 * dust), fly); } col = mix(col, col * vec3(1.0, 0.72, 0.50), dust * far_);
  if (gl_VertexID == uYou) { size = max(size * 1.8, 7.0 * k); bright = max(bright * 3.0, 0.9) * (0.8 + 0.2 * sin(uTime * 2.2)); }
  vC = col * bright * tw * lit * above; if (max(vC.r, vC.b) < 1e-6) return; vP = size; gl_PointSize = max(size * 1.7, 1.5); gl_Position = c; }`, NOISE + /* glsl */`in vec3 vC; flat in float vP; out vec4 o; uniform sampler2D uDepthT; void main() { if (texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r < gl_FragCoord.z - 2e-5) discard; vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; o = vec4(vC * exp(-r * 3.2), 0.0); }`, { ...share('uViewProj', 'uCamPos', 'uRes', 'uNow', 'uTime'), ...this.u }, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.name = 'lives';
  }
  update() { this.points.visible = this.u.uLives.value > 0.002; }
  // the light that holds someone born in this year
  find(year) { const i = clamp(Math.floor((bornBefore(year) / PER) * this.share), 0, this.n - 1); return { index: i, u: this.aux[i * 2], pos: new THREE.Vector3(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]), before: bornBefore(year) }; }
}
