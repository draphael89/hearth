// The lanterns on the river at Hiroshima: a paper box, a candle, a wooden float, and a name on the paper.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { share } from '../render/frame.js';
import { SPIRAL_GLSL, arcAt, place, riverWidth } from '../world/time.js';
import { lerp, rng } from '../core/math.js';
import { AIR, DEPTH, PLACE, QUAD, U, fxMaterial, mesh, table } from './fire-common.part.js';

const U0 = 0.906, U1 = 0.925, COUNT = 400, SPEED = 0.22;   // metres a second, downstream
// They all ride the same water, so the pattern they were set down in holds; the river only bends it.
const RIDE = SPIRAL_GLSL + /* glsl */`
in vec4 iA, iB;   // iA: how far along (0..1), where across (-1..1), seed, size   iB: paper colour, brightness
vec3 ride(float t, out float ends, out float turn) {
  float k = fract(iA.x + t * ${(SPEED / (arcAt(U1) - arcAt(U0))).toFixed(7)}); ends = smoothstep(0.0, 0.02, k) * smoothstep(1.0, 0.98, k); float u = mix(${U0.toFixed(4)}, ${U1.toFixed(4)}, k), s = k * ${(arcAt(U1) - arcAt(U0)).toFixed(2)};
  float d = iA.y * riverWidth(u) * 0.74 + 1.3 * sin(s / 23.0 + t * 0.021) + 0.5 * sin(s / 7.0 - t * 0.05 + iA.y * 2.0); float th = THETA0 + TAU_ * TURNS * u, r = radiusAt(u) + meander(u) + d; turn = -th + iA.z * 6.28 + 0.35 * sin(t * 0.11 + iA.z * 40.0);
  return vec3(cos(th) * r, riverLevel(u) + 0.018 * sin(t * 1.25 + s * 0.9 + iA.y * 5.0) + 0.010 * sin(t * 2.1 + iA.z * 30.0), sin(th) * r);
}
float candle(float t) { float h = iA.z * 91.0; return 0.88 + 0.08 * sin(t * 2.3 + h) + 0.05 * sin(t * 5.9 + h * 3.0) + 0.04 * sin(t * 11.3 + h * 7.0); }
`;
const VS = RIDE + /* glsl */`
in vec3 position, normal, tone; uniform mat4 uViewProj; uniform float uTime; out vec3 vW, vN, vL, vT; flat out vec4 vP; flat out float vS;
void main() {
  float ends, a; vec3 c = ride(uTime, ends, a); float ca = cos(a), sa = sin(a), t = uTime, tx = 0.045 * sin(t * 1.1 + iA.z * 50.0), tz = 0.045 * sin(t * 0.93 + iA.z * 71.0); vec3 p = position * iA.w * ends; p.y += p.x * tx + p.z * tz; p.x -= p.y * tx; p.z -= p.y * tz;
  mat3 R = mat3(ca, 0, -sa, 0, 1, 0, sa, 0, ca); vW = c + R * p; vN = R * normal; vL = position; vT = tone; vP = vec4(iB.rgb, iB.w * candle(uTime)); vS = iA.z; gl_Position = ends <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : uViewProj * vec4(vW, 1.0);
}`;
const FS = NOISE + LIT + GOUT + /* glsl */`
in vec3 vW, vN, vL, vT; flat in vec4 vP; flat in float vS; uniform float uPass, uEye, uLamp;
void main() {
  if (uPass > 0.5) return; vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; Surf s = surf(vec3(0.20, 0.13, 0.075), n);
  if (vT.x > 0.5) {   // paper: the flame shows through as a soft bright place low down; the ribs and the ink stay dark
    float across = vT.y, up = vT.z, px = length(uCamPos - vW) * 0.0011; float e = 0.13 + 0.95 * exp(-(pow((up - 0.28) / 0.27, 2.0) + across * across * 1.5)); vec2 g = vec2(across * 2.6 + 0.5, up * 5.2), id = floor(g), f = fract(g); float col = step(abs(id.x), 1.0) * step(0.5, id.y) * step(id.y, 4.5) * step(0.35, hash12(vec2(id.x + 3.0, vS * 991.0)));
    float ink = smoothstep(0.10, 0.28, gnoise(f * vec2(3.2, 3.6) + id * 7.3 + vS * 313.0)) * smoothstep(0.02, 0.16, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))) * col * exp(-px * 60.0); float rib = smoothstep(0.90, 0.95, abs(across)) + smoothstep(0.95, 0.975, up) + smoothstep(0.04, 0.02, up);
    s.albedo = vP.rgb * vec3(0.42, 0.36, 0.28); s.trans = 0.3; s.emit = vP.rgb * mix(vec3(1.0, 0.27, 0.020), vec3(1.0, 0.46, 0.085), sat(e)) * e * vP.a * (0.94 + 0.12 * gnoise(vec2(across * 9.0, up * 9.0 + vS * 70.0))) * (1.0 - 0.72 * ink) * (1.0 - 0.8 * sat(rib)) * 0.30 * uLamp * uEye;
  } else if (vT.x < -0.5) s.emit = vec3(1.0, 0.56, 0.18) * 2.4 * vP.a * uLamp * uEye;
  else s.emit = vec3(1.0, 0.42, 0.11) * 0.02 * vT.y * uLamp * uEye;
  emitG(vW, s, vW.y - 0.1);
}`;
const GLOW_VS = AIR + PLACE + RIDE + /* glsl */`
in vec3 position; out vec2 vQ; out vec3 vC; out float vCore; uniform float uEye, uLamp;
void main() {
  float ends, a; vec3 c = ride(uTime, ends, a) + vec3(0, 0.17, 0); float px = pxPerMetre(c) * 0.12, W = max(px * 5.5, 3.2), core = max(px, 0.85); vec4 p = uViewProj * vec4(c, 1.0); vQ = position.xy * W / core; vCore = W / core; vec3 ext, ins; airTo(c, ext, ins);
  float near = smoothstep(3.0, 1.0, px); vC = iB.rgb * vec3(1.0, 0.43, 0.115) * iB.w * candle(uTime) * ends * uLamp * uEye * ext * vec3(1.0); vC *= mix(0.016, 0.62 * pow(min(px / core, 1.0), 1.2), near); if (uLamp < 0.02 || p.w < 0.3) { gl_Position = NOWHERE; return; } p.xy += position.xy * W / (uRes * 0.5) * p.w; gl_Position = p;
}`;
const GLOW_FS = DEPTH + /* glsl */`
in vec2 vQ; in vec3 vC; in float vCore; out vec4 o; void main() { float r = length(vQ) / vCore; if (r > 1.0) discard; float k = exp(-dot(vQ, vQ) * 0.7) + 0.10 * (1.0 - r) * (1.0 - r); o = vec4(vC * k * clamp((sceneDepth() - 1.0 / gl_FragCoord.w) / 0.4 + 1.0, 0.0, 1.0), 0.0); }`;

function boxes() {
  const pos = [], nor = [], tone = [], idx = []; const quad = (a, b, c, d, n, t) => { const k = pos.length / 3; pos.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { nor.push(...n); tone.push(...t[i]); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const box = (w, h, y, t) => { for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), q = (x, yy, z) => [x * c + z * s, yy, -x * s + z * c]; quad(q(-w, y, w), q(w, y, w), q(w, y + h, w), q(-w, y + h, w), q(0, 0, 1), t ? [[1, -1, 0], [1, 1, 0], [1, 1, 1], [1, -1, 1]] : Array(4).fill([0, 1, 0])); } };
  box(0.17, 0.045, -0.015); quad([-0.17, 0.03, 0.17], [0.17, 0.03, 0.17], [0.17, 0.03, -0.17], [-0.17, 0.03, -0.17], [0, 1, 0], Array(4).fill([0, 1, 0])); box(0.118, 0.27, 0.032, true);
  for (const r of [0, 1]) { const x = r ? 0 : 0.014, z = r ? 0.014 : 0; quad([-x, 0.08, -z], [x, 0.08, z], [x * 0.3, 0.15, z * 0.3], [-x * 0.3, 0.15, -z * 0.3], [0, 1, 0], Array(4).fill([-1, 0, 0])); }
  const f = (a) => new THREE.Float32BufferAttribute(a, 3); return { position: f(pos), normal: f(nor), tone: f(tone), index: new THREE.Uint16BufferAttribute(idx, 1) };
}
export class Lanterns {
  constructor(birth) {
    this.birth = birth; const r = rng(19450806), L = arcAt(U1) - arcAt(U0), W = riverWidth((U0 + U1) / 2) * 0.74, put = []; // set down in drifts, as hands let them go, and never two in one place
    const drifts = Array.from({ length: 17 }, () => [r(), r.range(-0.75, 0.75), r.range(0.012, 0.05), r.range(0.10, 0.28)]);
    for (let n = 0; put.length < COUNT && n < 40000; n++) { const loose = r() < 0.30, c = r.pick(drifts), k = loose ? r() : (((c[0] + r.gauss() * c[2]) % 1) + 1) % 1, d = loose ? r.range(-1, 1) : c[1] + r.gauss() * c[3]; if (Math.abs(d) > 1 || put.some((p) => Math.hypot((p.k - k) * L, (p.d - d) * W) < 0.75)) continue; put.push({ k, d }); }
    const PAPER = [[1, 0.94, 0.82], [1, 0.94, 0.82], [1, 0.90, 0.74], [1, 0.96, 0.88], [1, 0.62, 0.48], [0.96, 0.98, 0.62], [0.72, 0.98, 0.80]]; const rows = { iA: 4, iB: 4 }, fill = (p) => [[p.k, p.d, p.s, p.z], [...p.c, p.b]]; put.forEach((p) => { p.s = r(); p.z = r.range(1.05, 1.35); p.c = PAPER[r() < 0.72 ? r.int(0, 3) : r.int(4, 6)]; p.b = r.range(0.72, 1.12); });
    this.mid = new THREE.Vector3(...(([x, z]) => [x, 1.2, z])(place(lerp(U0, U1, 0.5), 0))); this.solid = mesh(table(boxes(), rows, COUNT).fill(put, fill), raw(VS, FS, { ...litUniforms(), ...share('uPass', 'uLamp'), ...U }, { side: THREE.DoubleSide }), 0, 'lanterns'); this.glow = mesh(table(QUAD, rows, COUNT).fill(put, fill), fxMaterial(GLOW_VS, GLOW_FS), 19, 'lantern-glow');
  }
  update(main, eye, now, lamp) { const on = lamp > 0.02 && now > this.birth; this.glow.visible = on; this.solid.visible = on && main && eye.distanceTo(this.mid) < 1100; }
}
