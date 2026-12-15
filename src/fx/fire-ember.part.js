// The ember that leads the way, and the fireworks at the far end of its road.
import * as THREE from 'three';
import { clamp, hash2, smooth, vnoise } from '../core/math.js';
import { AIR, DEPTH, PLACE, QUAD, fxMaterial, mesh, table } from './fire-common.part.js';

const KNOTS = 52, STEP = 0.06, TRAIL = 2.5, SPARKS = 900;
// Where the ember was `age` seconds ago, from knots set at fixed moments, so the trail lies still while the ember moves on.
const PATH = /* glsl */`
uniform vec3 uKnot[${KNOTS}]; uniform vec4 uHead; uniform float uPower, uLast, uEye, uPulse; uniform vec3 uVel;
vec3 back(float age) { float x = clamp((uLast - (uTime - age)) / ${STEP.toFixed(3)}, 1.0, float(${KNOTS - 3})); int i = int(x); float f = x - float(i); vec3 a = uKnot[i - 1], b = uKnot[i], c = uKnot[i + 1], d = uKnot[i + 2]; return b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a))); }
vec3 cooling(float h) { return mix(mix(vec3(0.70, 0.065, 0.005), vec3(1.0, 0.26, 0.030), sat(h * 2.0)), vec3(1.0, 0.62, 0.24), sat(h * 2.0 - 1.0)) * (0.12 + 1.4 * h * h); }
`;
const SPARK_VS = AIR + PLACE + PATH + /* glsl */`
in vec3 position; out vec2 vQ; flat out vec3 vC; uniform sampler3D uCurl;
vec3 fall(float age, vec3 h, vec3 k) { float e = (1.0 - exp(-2.4 * age)) / 2.4; vec3 d = normalize(h - 0.5 + 1e-3) * (0.10 + 0.95 * k.z * k.z); vec3 w = textureLod(uCurl, h * 3.0 + vec3(0, age * 0.05, 0), 0.0).xyz; return uVel * 0.10 * k.y * e + d * e + w * 0.34 * age * age * 0.5 + vec3(0, -0.10 * age * age * (k.z - 0.3), 0); }
void main() {
  float rate = ${(SPARKS / TRAIL).toFixed(1)}, n = floor(uTime * rate) - float(gl_InstanceID), age = uTime - n / rate; vec3 h = h31(mod(n, 4099.0) * 1.37), k = h31(mod(n, 4099.0) * 2.11 + 9.0); float life = ${TRAIL.toFixed(1)} * (0.22 + 0.78 * k.y), x = age / life; vQ = position.xy; if (x >= 1.0 || uPower <= 0.0) { gl_Position = NOWHERE; return; }
  vec3 p = back(age) + fall(age, h, k), q = back(age) + fall(max(age - 0.03, 0.0), h, k); float dim; gl_Position = streak(q, p, 0.0034 * (0.40 + 1.9 * k.x * k.x * k.x), 0.58, position.xy, dim); float glint = 0.55 + 0.45 * sin(age * (14.0 + 30.0 * h.x) + h.y * 40.0);
  vec3 ext, ins; airTo(p, ext, ins); vC = cooling(sat(1.0 - 0.85 * x)) * 3.2 * glint * pow(1.0 - x, 0.8) * pow(dim, 0.55) * uPower * mix(uEye, 1.0, 0.25) * ext;
}`;
const DOT_FS = DEPTH + /* glsl */`
in vec2 vQ; flat in vec3 vC; out vec4 o; void main() { float r = dot(vQ, vQ); if (r > 1.0) discard; o = vec4(vC * (1.0 - r) * (1.0 - r) * 1.6 * step(0.0, sceneDepth() - 1.0 / gl_FragCoord.w), 0.0); }`;
// a thread of light down the middle of the trail, so that the road reads even where the sparks are few
const THREAD_VS = AIR + PLACE + PATH + /* glsl */`
in vec3 position; out vec2 vQ; out vec3 vC;
void main() {
  float age = position.x * position.x * 0.9; vec3 p = back(age), q = back(age + 0.02); vec4 A = uViewProj * vec4(p, 1.0), B = uViewProj * vec4(q, 1.0); vQ = vec2(0, position.y); if (A.w < 0.1 || B.w < 0.1 || uPower <= 0.0) { gl_Position = NOWHERE; return; } vec2 d = (B.xy / B.w - A.xy / A.w) * uRes; float l = length(d); d = l > 1e-4 ? d / l : vec2(1, 0); float r = 0.011 * pxPerMetre(p), R = max(r, 0.8); A.xy += vec2(-d.y, d.x) * position.y * R / (uRes * 0.5) * A.w; gl_Position = A;
  vec3 ext, ins; airTo(p, ext, ins); vC = cooling(sat(0.95 - age * 0.9)) * 0.80 * exp(-age * 5.0) * (1.0 - position.x) * pow(min(r / R, 1.0), 0.6) * uPower * uEye * ext;
}`;
const THREAD_FS = DEPTH + /* glsl */`
in vec2 vQ; in vec3 vC; out vec4 o; void main() { float r = 1.0 - vQ.y * vQ.y; o = vec4(vC * r * r * step(0.0, sceneDepth() - 1.0 / gl_FragCoord.w), 0.0); }`;
const HEAD_VS = AIR + PLACE + PATH + /* glsl */`
in vec3 position; out vec2 vQ; flat out vec3 vC; flat out vec2 vR;
void main() { vec4 p = uViewProj * vec4(uHead.xyz, 1.0); float ppm = pxPerMetre(uHead.xyz), core = max(0.034 * ppm, 1.5), halo = max(0.95 * ppm, 26.0); halo = min(halo, uRes.y * 0.45); if (p.w < 0.08 || uPower <= 0.0) { gl_Position = NOWHERE; return; } vQ = position.xy * halo; vR = vec2(core, halo); p.xy += position.xy * halo / (uRes * 0.5) * p.w; gl_Position = p; vec3 ext, ins; airTo(uHead.xyz, ext, ins); vC = ext * uPower * uPulse * uEye; }`;
const HEAD_FS = DEPTH + /* glsl */`
in vec2 vQ; flat in vec3 vC; flat in vec2 vR; out vec4 o;
void main() { float r = length(vQ), x = r / vR.y; if (x > 1.0) discard; float c = r / vR.x, edge = (1.0 - x) * (1.0 - x); vec3 L = vec3(1.0, 0.74, 0.38) * 5.5 * exp(-c * c * 1.1) + vec3(1.0, 0.40, 0.085) * 0.55 * exp(-c * 0.75) + vec3(1.0, 0.27, 0.040) * (0.030 * edge + 0.10 * edge * edge * edge * edge); o = vec4(L * vC * clamp((sceneDepth() - 1.0 / gl_FragCoord.w) / 0.35 + 1.0, 0.0, 1.0), 0.0); }`;

export class Ember {
  constructor() {
    const u = this.u = { uKnot: { value: Array.from({ length: KNOTS }, () => new THREE.Vector3()) }, uHead: { value: new THREE.Vector4() }, uPower: { value: 0 }, uLast: { value: 0 }, uPulse: { value: 1 }, uVel: { value: new THREE.Vector3() } }; this.power = 0; this.fn = null; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    const n = 80, pos = [], idx = []; for (let i = 0; i <= n; i++) { pos.push(i / n, -1, 0, i / n, 1, 0); if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); strip.setIndex(idx); const spark = table(QUAD, {}, SPARKS); spark.instanceCount = SPARKS; const one = table(QUAD, {}, 1); one.instanceCount = 1;
    this.fx = [mesh(strip, fxMaterial(THREAD_VS, THREAD_FS, u), 30, 'ember-thread'), mesh(spark, fxMaterial(SPARK_VS, DOT_FS, u), 31, 'ember-trail'), mesh(one, fxMaterial(HEAD_VS, HEAD_FS, u), 32, 'ember')];
  }
  // where it is at time t: the path it was given, and a small restlessness of its own that dies when it comes to rest
  at(t, now, out) {
    if (this.fn) { const p = this.fn(t); out.set(p.x, p.y, p.z); const q = this.fn(t - 0.05), v = Math.hypot(out.x - q.x, out.y - q.y, out.z - q.z) / 0.05; const a = 0.26 * smooth(0.3, 5, v); if (a > 0) { const w = (s) => (vnoise(t * 0.9, s) - 0.5) * 1.5 + (vnoise(t * 2.3, s + 5) - 0.5) * 0.6; out.x += a * w(11); out.y += a * w(23) * 0.8; out.z += a * w(37); } return out; }
    return out.copy(this.pos).addScaledVector(this.vel, t - now);
  }
  update(t) {
    const on = this.power > 0.001; for (const m of this.fx) m.visible = on; if (!on) return; const u = this.u, k0 = Math.floor(t / STEP) + 2, p = new THREE.Vector3(); this.at(t, t, p); u.uHead.value.set(p.x, p.y, p.z, 1); this.at(t - 0.04, t, u.uVel.value); u.uVel.value.sub(p).multiplyScalar(-1 / 0.04); u.uLast.value = k0 * STEP; for (let i = 0; i < KNOTS; i++) this.at((k0 - i) * STEP, t, u.uKnot.value[i]);
    // it breathes, and now and then it remembers something
    const beat = Math.pow(vnoise(t * 1.15, 77), 4) * 0.9; u.uPulse.value = 0.82 + 0.30 * vnoise(t * 3.1, 5) + 0.14 * (vnoise(t * 9, 9) - 0.5) + beat; u.uPower.value = clamp(this.power);
  }
}

// ---- Fireworks: a few shells in the air at a time, each one drawn whole from its age.
const STARS = 132, SEG = 9, SHELLS = 22;
const SHELL_VS = AIR + PLACE + /* glsl */`
in vec3 position; in vec4 iA, iB; out float vSide_; out vec3 vC; uniform float uEye;   // iA: centre, reach   iB: age, kind, seed, height climbed
vec3 hueOf(float h) { return h < 0.30 ? vec3(1.0, 0.42, 0.09) : h < 0.50 ? vec3(1.0, 0.075, 0.055) : h < 0.62 ? vec3(1.0, 0.74, 0.46) : h < 0.80 ? vec3(0.085, 0.24, 1.0) : h < 0.92 ? vec3(0.09, 0.72, 0.25) : vec3(0.56, 0.12, 1.0); }
vec3 starAt(float t, vec3 d, float reach, float k, float g) { float e = 1.0 - exp(-k * t); return d * reach * e + vec3(0, -g / k * (t - e / k), 0); }
void main() {
  float i = float(gl_InstanceID % ${STARS}), age = iB.x, kind = iB.y; vec3 h = h31(i * 1.91 + iB.z * 371.0); vSide_ = position.y; float x = position.x, b; vec3 p, q, col; float w = 0.16;
  if (age < 0.0) {   // climbing: one spark, drawing a thin line
    if (i > 0.5 || age < -1.7) { gl_Position = NOWHERE; return; } float a = age - x * 0.30, f = clamp(-a / 1.7, 0.0, 1.0); p = vec3(sin(a * 9.0 + iB.z * 9.0) * 0.8, -iB.w * f * f, 0); f = clamp(-(a - 0.02) / 1.7, 0.0, 1.0); q = vec3(sin((a - 0.02) * 9.0 + iB.z * 9.0) * 0.8, -iB.w * f * f, 0); col = vec3(1.0, 0.52, 0.18) * 0.5; b = (1.0 - x) * (1.0 - x) * smoothstep(-1.7, -1.5, age);
  } else {
    bool willow = kind < 0.5, mum = kind > 1.5; float k = willow ? 1.35 : mum ? 1.9 : 2.5, g = willow ? 8.5 : 5.0, life = (willow ? 4.4 : mum ? 2.9 : 2.0) * (0.82 + 0.3 * h.x), tail = willow ? 1.35 : mum ? 0.70 : 0.34; if (age > life) { gl_Position = NOWHERE; return; }
    float y = 1.0 - 2.0 * (i + 0.5) / float(${STARS}), an = i * 2.39996 + iB.z * 40.0; vec3 d = normalize(vec3(cos(an) * sqrt(1.0 - y * y), y, sin(an) * sqrt(1.0 - y * y)) + (h - 0.5) * 0.20) * (0.90 + 0.14 * h.y); if (willow) d.y = d.y * 0.72 + 0.16;
    float a = max(age - x * min(tail, age), 0.0); p = starAt(a, d, iA.w, k, g); q = starAt(max(a - 0.03, 0.0), d, iA.w, k, g); if (a < 0.031) q = p - d * 0.1; float end = age / life; vec3 c0 = hueOf(iB.z), c1 = hueOf(fract(iB.z * 7.3)); col = willow ? mix(vec3(1.0, 0.60, 0.24), vec3(1.0, 0.36, 0.09), sat(end * 1.2 + x * 0.4)) : mix(c0, c1, (mum ? 1.0 : step(0.5, fract(iB.z * 31.0))) * smoothstep(0.45, 0.6, end)); if (mum) col = mix(col, vec3(1.0, 0.66, 0.34), smoothstep(0.02, 0.35, x));
    col = mix(vec3(1.0, 0.80, 0.55), col, smoothstep(0.0, 0.25, age)); float tw = willow ? mix(1.0, 0.45 + 0.9 * step(0.5, fract(sin(floor(a * 17.0) * 12.9 + i * 7.7) * 437.5)), smoothstep(0.35, 0.75, end)) : 1.0; b = pow(1.0 - x, willow ? 1.25 : 1.8) * (1.0 - smoothstep(0.62, 1.0, end)) * tw * (1.0 + 1.8 * exp(-age * 5.0)); w = willow ? 0.15 : 0.20;
  }
  p += iA.xyz; q += iA.xyz; vec4 A = uViewProj * vec4(p, 1.0), B = uViewProj * vec4(q, 1.0); if (A.w < 1.0 || B.w < 1.0) { gl_Position = NOWHERE; return; } vec2 dd = (A.xy / A.w - B.xy / B.w) * uRes; float l = length(dd); dd = l > 1e-4 ? dd / l : vec2(0, 1); float r = w * pxPerMetre(p), R = max(r, 0.85); A.xy += vec2(-dd.y, dd.x) * position.y * R / (uRes * 0.5) * A.w; gl_Position = A; vec3 ext, ins; airTo(p, ext, ins); vC = col * b * 0.85 * pow(min(r / R, 1.0), 0.7) * mix(uEye, 1.0, 0.3) * ext;
}`;
const SHELL_FS = DEPTH + /* glsl */`
in float vSide_; in vec3 vC; out vec4 o; void main() { float r = 1.0 - vSide_ * vSide_; o = vec4(vC * r * r * step(0.0, sceneDepth() - 1.0 / gl_FragCoord.w), 0.0); }`;
export class Fireworks {
  // over: [{ x, y, z, r }] the cities, with how far from the middle a shell may burst
  constructor(over) {
    this.over = over; this.amount = 0; this.time = null; const pos = [], idx = []; for (let i = 0; i <= SEG; i++) { pos.push(i / SEG, -1, 0, i / SEG, 1, 0); if (i < SEG) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    this.g = table({ position: new THREE.Float32BufferAttribute(pos, 3), index: new THREE.Uint16BufferAttribute(idx, 1) }, { iA: 4, iB: 4 }, SHELLS, STARS); this.fx = [mesh(this.g, fxMaterial(SHELL_VS, SHELL_FS), 25, 'fireworks')];
  }
  update(now) {
    const on = this.amount > 0.001; this.fx[0].visible = on; if (!on) return; const t = this.time ?? now, gap = 0.36, k1 = Math.floor((t + 1.7) / gap), L = [];
    for (let k = k1; k > k1 - 20 && L.length < SHELLS; k--) { const h = (s) => hash2(k, s, 2026); if (h(1) > 0.15 + 0.85 * this.amount) continue; const c = this.over[Math.floor(h(2) * this.over.length)], a = h(3) * 6.2832, r = Math.sqrt(h(4)) * c.r, up = 170 + 120 * h(5), kind = h(6) < 0.36 ? 0 : h(6) < 0.72 ? 1 : 2; L.push([[c.x + Math.cos(a) * r, c.y + up, c.z + Math.sin(a) * r, (kind === 0 ? 52 : kind === 1 ? 44 : 60) * (0.75 + 0.45 * h(7))], [t - (k + h(8) * 0.7) * gap, kind, h(9), up]]); }
    this.g.fill(L, (v) => v);
  }
}
