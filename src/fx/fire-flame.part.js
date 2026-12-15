// A hearth: flames, coals, sparks, and the point of light it becomes from far away.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { share } from '../render/frame.js';
import { rng, TAU, lerp } from '../core/math.js';
import { AIR, CUBE, DEPTH, PLACE, QUAD, U, fxMaterial, mesh, table } from './fire-common.part.js';

// The colour of soot at a heat 0..1 (about 1200 to 2100 K), as light.
const SOOT = /* glsl */`
vec3 soot(float h) { return mix(mix(vec3(0.60, 0.060, 0.004), vec3(1.0, 0.215, 0.018), sat(h * 2.0)), vec3(1.0, 0.43, 0.085), sat(h * 2.0 - 1.0)) * (0.10 + 1.5 * h * h); }
`;
// Flames are marched in a space where the fire is 1 across its size and time runs slower for bigger fires, as it does.
const FLAME_VS = AIR + PLACE + /* glsl */`
in vec3 position; in vec4 iA, iB; out vec3 vP; out vec3 vAir; flat out vec3 vO; flat out vec4 vF; flat out vec2 vLean;
const vec3 LO = vec3(-0.95, -0.05, -0.95), HI = vec3(0.95, 1.25, 0.95);
void main() {
  float s = iA.w, px = pxPerMetre(iA.xyz) * s, near = smoothstep(7.0, 16.0, px) * iB.y; vF = vec4(uTime / sqrt(s) + iB.x * 97.0, iB.x, near, px); vO = (uCamPos - iA.xyz) / s; vLean = iB.zw;
  if (near <= 0.0) { gl_Position = NOWHERE; return; } vP = mix(LO, HI, position); vec3 ins; airTo(iA.xyz, vAir, ins); gl_Position = uViewProj * vec4(iA.xyz + vP * s, 1.0);
}`;
const FLAME_FS = NOISE + DEPTH + SOOT + /* glsl */`
in vec3 vP; in vec3 vAir; flat in vec3 vO; flat in vec4 vF; flat in vec2 vLean; out vec4 o; uniform sampler3D uCurl; uniform float uFrame, uEye;
const vec3 LO = vec3(-0.95, -0.05, -0.95), HI = vec3(0.95, 1.25, 0.95);
// Noise read along a skewed axis, so that nothing lines up with the grid and nothing comes round again.
const mat3 SKEW = mat3(0.8138, 0.4698, -0.3420, -0.5438, 0.8232, -0.1632, 0.2049, 0.3188, 0.9254);
vec4 curl(vec2 q, float t) { return textureLod(uCurl, SKEW * vec3(q, t), 0.0); }
// What burns at p: x = glowing soot, y = heat, z = blue gas. The gas here left the wood tau ago and sped up all the way;
// each step takes back a turn it took on the way up, and ends at the place in the wood it came from.
vec3 gas(vec3 p) {
  float y = max(p.y, 0.0), out_ = dot(p.xz, p.xz), R = 0.36 * (1.0 - 0.52 * smoothstep(0.05, 0.95, y)), bar = y * 0.62 + 0.40 * y * y + 2.6 * smoothstep(0.05, 0.28, out_) * smoothstep(0.15, 0.85, y) + 2.4 * smoothstep(0.85, 1.6, y) - 0.66;
  // most of the air around a fire is empty: leave before reading any noise if not even the luckiest noise could burn here
  float most = 1.22 + 0.44 * y - bar, gap = max(length(p.xz - vLean * y * y) - 0.22 * y - 0.17 * smoothstep(0.0, 0.5, y), 0.0) / R; if (most < 0.8 * gap * gap) return vec3(0);
  float v = sqrt(0.36 + 7.0 * y), tau = (v - 0.6) / 3.5, T = vF.x - tau; vec2 q = p.xz - vLean * y * y;
  q -= curl(q * 0.28, T * 0.15).xy * 0.24 * y;
  q -= curl(q * 0.72 + 0.3, T * 0.46 + y * 0.10).xy * 0.150 * smoothstep(0.0, 0.7, y);
  q -= curl(q * 1.75 + 0.6, T * 1.15 + y * 0.30).xy * 0.058 * smoothstep(0.0, 0.5, y);
  // tongues stand where the wood is giving off gas just now, and lean together as they climb
  float n = curl(q * 0.95 + 0.5, T * 0.40).a - 0.5, m = curl(q * 2.4, T * 0.95).a - 0.5; n = n > 0.0 ? n * 0.60 : n; float puff = sin(6.2832 * 1.5 * T + vF.y * 20.0 + n * 3.0);
  float r = length(q) / R, f = n * (2.9 + 0.8 * y) + m * 0.70 + 0.20 * y * puff - 0.80 * r * r - bar;
  float w = mix(0.07, 0.26, sat(y)), d = smoothstep(0.0, w, f); float skin = exp(-max(f - w, 0.0) * 3.4), hollow = mix(0.22 + 0.95 * skin, 0.65 + 0.35 * skin, smoothstep(0.10, 0.9, y));
  float heat = sat(0.34 + 0.50 * f) * (1.0 - 0.26 * y); return vec3(d * hollow * smoothstep(-0.03, 0.10, y), heat, d * (1.0 - smoothstep(0.0, 0.12, y)) * exp(-abs(f - 0.1) * 9.0));
}
void main() {
  vec3 rd = normalize(vP - vO), a = (LO - vO) / rd, b = (HI - vO) / rd, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.0), t1 = min(hi.x, min(hi.y, hi.z));
  t1 = min(t1, sceneDepth() * gl_FragCoord.w * length(vP - vO)); if (t1 <= t0) discard;
  // only where the column of fire can be
  vec2 c = vO.xz, d = rd.xz; float A = dot(d, d), B = dot(c, d), C = dot(c, c) - 0.40, D = B * B - A * C; if (D <= 0.0) discard; D = sqrt(D); t0 = max(t0, (-B - D) / A); t1 = min(t1, (-B + D) / A); if (t1 <= t0) discard;
  int N = int(clamp(vF.w * 0.14, 10.0, 22.0)); float dt = (t1 - t0) / float(N), t = t0 + dt * ign(gl_FragCoord.xy, uFrame); vec3 L = vec3(0); float thick = 0.0;
  for (int i = 0; i < N; i++, t += dt) { vec3 p = vO + rd * t; vec3 g = gas(p); if (g.x + g.z < 0.002) continue; L += (soot(g.y) * g.x + vec3(0.002, 0.006, 0.026) * g.z) * dt; thick += g.x * dt; }
  o = vec4(L * 4.3 * uEye * vAir * vF.z, (1.0 - exp(-thick * 2.4)) * 0.8 * vF.z);
}`;

// From far off a fire is a warm point that breathes. It never gets smaller than a pixel and a half, only dimmer.
const GLOW_VS = AIR + PLACE + /* glsl */`
in vec3 position; in vec4 iA, iB; out vec2 vQ; out vec3 vC; uniform float uEye;
float wob(float t) { return sin(t * 2.1) * 0.5 + sin(t * 4.7 + 1.3) * 0.3 + sin(t * 9.9 + 4.0) * 0.2; }
void main() {
  vQ = position.xy; float s = iA.w, on = smoothstep(0.0, 0.002, uNow - iB.y); vec3 c = iA.xyz + vec3(0, s * 0.42, 0); float ppm = pxPerMetre(c), px = ppm * s, far = 1.0 - smoothstep(7.0, 16.0, px); if (far * on <= 0.0) { gl_Position = NOWHERE; return; }
  vec3 ext, ins; airTo(c, ext, ins); float fl = 1.0 + 0.16 * wob(uTime / sqrt(s) + iB.x * 61.0), w = 0.42 * px, W = max(w, 1.5); float dim = pow(w / W, 0.75);
  vC = vec3(1.0, 0.36, 0.065) * 1.15 * fl * dim * far * on * uEye * ext; vec4 p = uViewProj * vec4(c, 1.0); if (p.w < 0.1) { gl_Position = NOWHERE; return; } p.xy += position.xy * W * 3.2 / (uRes * 0.5) * p.w; gl_Position = p;
}`;
const GLOW_FS = DEPTH + /* glsl */`
in vec2 vQ; in vec3 vC; out vec4 o; void main() { float r = dot(vQ, vQ); if (r > 1.0) discard; float k = exp(-r * 9.0) + 0.09 * (1.0 - r) * (1.0 - r); o = vec4(vC * k * step(0.0, sceneDepth() - 1.0 / gl_FragCoord.w + 1.5), 0.0); }`;

// Sparks: each has its own clock. They leave in small bursts, ride the hot air, wander, cool from yellow to red, and go out.
export const SPARKS = 54;
const SPARK_VS = NOISE + AIR + PLACE + SOOT + /* glsl */`
in vec3 position; in vec4 iA, iB; out vec2 vQ; flat out vec3 vC; uniform sampler3D uCurl; uniform float uEye; uniform vec2 uWind;
vec3 way(float a, vec3 h, float seed) { float up = 0.12 + (0.7 + 1.5 * h.x) * a * (1.0 + 0.5 * a) / (1.0 + 0.34 * a * a); float an = h.y * 6.2832, r = 0.20 * sqrt(h.z); vec3 p = vec3(cos(an) * r, up, sin(an) * r) ; vec3 w = textureLod(uCurl, vec3(seed * 0.37, a * 0.10 + h.x, h.y) + p * 0.09, 0.0).xyz; vec3 w2 = textureLod(uCurl, vec3(h.z, a * 0.42 + seed, h.x), 0.0).xyz; p.xz += w.xz * 0.50 * a + w2.xz * 0.10 * min(a, 1.0) + uWind * 0.16 * a * a; return p; }
void main() {
  float j = float(gl_InstanceID % ${SPARKS}), s = iA.w, ts = sqrt(s), g = floor(j / 5.0), T = uTime / ts + iB.x * 97.0; vQ = position.xy;
  float life = 1.5 + 1.5 * h11(g * 3.1 + iB.x), turn = T / life + h11(g * 7.7 + iB.x * 31.0) + 0.035 * h11(j), n = floor(turn), a = fract(turn) * life; vec3 h = h31(j * 1.7 + n * 13.31 + iB.x * 211.0), k = h31(j * 2.9 + n * 5.17 + 3.0);
  float span = life * (0.35 + 0.65 * k.x), age = a / span; if (age >= 1.0 || k.y > 0.62 || iB.y <= 0.0) { gl_Position = NOWHERE; return; }
  vec3 p = iA.xyz + way(a, h, n + j) * s, q = iA.xyz + way(max(a - 0.020 - 0.02 * k.x, 0.0), h, n + j) * s; float dim; gl_Position = streak(q, p, 0.0017 * ts * (0.5 + k.z * k.z), 0.55, position.xy, dim);
  float fade = (1.0 - smoothstep(0.55, 1.0, age)) * smoothstep(0.0, 0.05, a) * (0.75 + 0.25 * sin(a * 40.0 * (0.5 + k.z) + j)); vec3 ext, ins; airTo(p, ext, ins); vC = soot(sat(0.92 - 0.62 * age)) * 2.6 * fade * dim * iB.y * mix(uEye, 1.0, 0.3) * ext;
}`;
const SPARK_FS = DEPTH + /* glsl */`
in vec2 vQ; flat in vec3 vC; out vec4 o; void main() { float r = dot(vQ, vQ); if (r > 1.0) discard; o = vec4(vC * (1.0 - r) * step(0.0, sceneDepth() - 1.0 / gl_FragCoord.w), 0.0); }`;

// The bed: lumps of charcoal, black and ash-grey outside, alight in the cracks and wherever the air gets in.
const COAL_VS = /* glsl */`
in vec3 position, normal, tone; in vec4 iA, iB; uniform mat4 uViewProj; out vec3 vW, vN, vL, vT; flat out vec2 vS;
void main() { float c = cos(iB.x * 6.28), n = sin(iB.x * 6.28); mat3 R = mat3(c, 0, -n, 0, 1, 0, n, 0, c); vL = position; vT = tone; vN = R * normal; vW = iA.xyz + R * position * iA.w * mix(0.2, 1.0, iB.y); vS = vec2(iB.x, iA.w); gl_Position = uViewProj * vec4(vW, 1.0); }`;
const COAL_FS = NOISE + LIT + GOUT + SOOT + /* glsl */`
in vec3 vW, vN, vL, vT; flat in vec2 vS; uniform float uPass, uEye;
void main() {
  if (uPass > 0.5) return; vec3 n = normalize(vN); vec2 u = vL.xz * 30.0 + vL.y * vec2(21.0, -17.0) + vT.x * 30.0; float mott = gnoise(u) * 0.6 + gnoise(u * 2.7) * 0.4, vein = 1.0 - smoothstep(0.0, 0.16, abs(gnoise(u * 1.3 + 9.0)));
  // the air moving through the bed wakes one part of it and then another
  float t = uTime / sqrt(vS.y), breath = 0.80 + 0.45 * gnoise(vL.xz * 4.5 + vec2(t * 0.55, -t * 0.40) + vS.x * 40.0) + 0.25 * gnoise(vec2(t * 0.9 + vT.x * 40.0, vT.y * 9.0)); float r = length(vL.xz) / 0.37; float heat = sat(0.35 + 0.75 * vT.y - 0.55 * r * r) * breath;
  float open_ = smoothstep(-0.42, 0.30, mott + heat * 0.9 - 0.62 + 0.30 * sat(0.4 - n.y)); float glow = heat * max(open_, vein * 0.55);
  float ash = (1.0 - open_) * smoothstep(0.15, 0.8, n.y + 0.6 * mott) * sat(vT.z * 1.4); Surf s = surf(mix(vec3(0.010, 0.008, 0.008), vec3(0.16, 0.145, 0.13), ash), n); s.rough = 0.95; s.ao = 0.6; s.emit = soot(sat(0.16 + 0.50 * glow)) * glow * 1.5 * uEye; emitG(vW, s, vW.y - 1.0);
}`;
function coalGeometry() {
  const r = rng(4141), pos = [], nor = [], tone = [], idx = []; const ico = new THREE.IcosahedronGeometry(1, 1).attributes.position; const v = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const lump = (x, y, z, a, b, c, t) => { const base = pos.length / 3, cuts = Array.from({ length: 7 }, () => { const w = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); w.d = lerp(0.45, 0.8, r()); return w; }); m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(r() * 6, r() * 6, r() * 6)), new THREE.Vector3(a, b, c)); const P = []; for (let i = 0; i < ico.count; i++) { v.fromBufferAttribute(ico, i); for (const w of cuts) { const o = v.dot(w) - w.d; if (o > 0) v.addScaledVector(w, -o); } v.applyMatrix4(m); P.push(v.clone()); }
    for (let i = 0; i < P.length; i += 3) { const n = new THREE.Vector3().crossVectors(P[i + 1].clone().sub(P[i]), P[i + 2].clone().sub(P[i])); if (n.lengthSq() < 1e-14) continue; n.normalize(); for (let j = 0; j < 3; j++) { idx.push(pos.length / 3); pos.push(P[i + j].x, P[i + j].y, P[i + j].z); nor.push(n.x, n.y, n.z); tone.push(...t); } } };
  for (let i = 0; i < 130; i++) { const a = r() * TAU, k = Math.sqrt(r()), d = 0.36 * k, s = r.range(0.016, 0.036); lump(Math.cos(a) * d, 0.055 * (1 - k * k) - 0.03 + r() * 0.025, Math.sin(a) * d, s * r.range(1, 1.8), s * 0.8, s, [r(), r.range(0.25, 1), r()]); }
  const f = (a, n) => new THREE.Float32BufferAttribute(a, n); return { position: f(pos, 3), normal: f(nor, 3), tone: f(tone, 3), index: new THREE.Uint16BufferAttribute(idx, 1) };
}

// near: the hearths close enough to have a body. all: every fire there will ever be.
export class Hearths {
  constructor(all) {
    const rows = { iA: 4, iB: 4 }; this.NEAR = 24; this.flame = table(CUBE, rows, this.NEAR); this.spark = table(QUAD, rows, 8, SPARKS); this.coal = table(coalGeometry(), rows, 12); this.glow = table(QUAD, rows, Math.max(all.length, 1)); this.glow.fill(all, (f) => [[f.x, f.y, f.z, f.size], [f.seed, f.birth, 0, 0]]);
    this.bed = mesh(this.coal, raw(COAL_VS, COAL_FS, { ...litUniforms(), ...share('uPass'), ...U }, {}), 0, 'coals');
    this.fx = [mesh(this.glow, fxMaterial(GLOW_VS, GLOW_FS), 20, 'fire-glow'), mesh(this.flame, fxMaterial(FLAME_VS, FLAME_FS, {}, { side: THREE.BackSide }), 21, 'flames'), mesh(this.spark, fxMaterial(SPARK_VS, SPARK_FS), 22, 'sparks')];
  }
  // list: burning fires, nearest first, each with d (metres away), grow 0..1 and its lean in the wind
  update(list) {
    const row = (f) => [[f.x, f.y, f.z, f.size], [f.seed, f.grow, f.lx, f.lz]]; this.flame.fill(list.filter((f) => f.d < 420 * f.size), row); this.spark.fill(list.filter((f) => f.d < 70 * f.size), row); this.coal.fill(list.filter((f) => f.d < 60 * f.size), row);
  }
}
