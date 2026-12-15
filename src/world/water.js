// The river of time, the outer ocean, and the rimfall where the ocean leaves the world.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { G, share } from '../render/frame.js';
import { place, riverLevel, riverWidth, SPIRAL_GLSL, TURNS, THETA0 } from './time.js';
import { THETA_END, BITE, rimRadius } from './rim.js';
import { TAU, mod, lerp, smooth } from '../core/math.js';

// where the sea finds a low place in the rim; the surface and the falls below it must agree
const POURS = /* glsl */`const float T0 = ${(THETA_END + BITE - 0.06).toFixed(6)};
float pours(float s, float q) { return smoothstep(-0.10, 0.20, gnoise(vec2(s / 95.0, 1.7)) + 0.55 * gnoise(vec2(s / 33.0, 8.1)) + 0.25 * gnoise(vec2(s / 11.0, 4.4)) - 0.10 * q); }
`;
const WATER_FS = NOISE + SPIRAL_GLSL + LIT + GOUT + POURS + /* glsl */`
in vec3 vW; in vec2 vF; uniform sampler2D uField, uRim, uMask; uniform float uPass, uSea;
float wave(vec2 p, float t, float px, float salt) { float s = 0.0; s += gnoise(p / 5.2 + vec2(t * 0.33, t * 0.21)) * 0.55 * exp(-px * 0.5); s += gnoise(p / 2.1 - vec2(t * 0.42, -t * 0.3)) * 0.26 * exp(-px * 1.3); s += gnoise(p / 0.85 + vec2(-t * 0.6, t * 0.5)) * 0.11 * exp(-px * 3.5); s += gnoise(p / 19.0 + t * 0.10) * 1.1 * salt; return s; }
void main() {
  if (uPass > 0.5) discard; vec2 p = vW.xz; float r = length(p); float rim = textureLod(uRim, vec2(fract(atan(p.y, p.x) / 6.2831853), 0.5), 0.0).r; if (r > rim) discard; vec4 F = textureLod(uField, p / uExtent + 0.5, 0.0); float depth = vW.y - F.x; if (depth < 0.0) discard; if (uSea > 0.5 && F.y < 0.552) discard;
  // at the harbour mouth (field.js carves it) the river's colour turns to the sea's across its width, so the two surfaces meet as one water
  float hm = abs((F.y - 0.772) * 6.2831853 * TURNS * r); float salt = uSea > 0.5 ? 1.0 : smoothstep(120.0, 44.0, hm) * smoothstep(-16.0, 30.0, F.z);
  float dist = length(uCamPos - vW), px = dist * 0.0011; vec2 q = p; float t = uTime; vec2 flow = vF; q -= flow * t * (uSea > 0.5 ? 0.0 : 2.1);
  float e = max(0.16, px * 0.8); float w0 = wave(q, t, px, salt); vec2 g = vec2(wave(q + vec2(e, 0), t, px, salt) - w0, wave(q + vec2(0, e), t, px, salt) - w0) / e; float amp = mix(0.11, 0.16, salt); vec3 n = normalize(vec3(-g.x * amp, 1.0, -g.y * amp)); vec3 V = normalize(uCamPos - vW); float nv = max(dot(n, V), 0.02); float fr = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 deep = mix(vec3(0.018, 0.070, 0.080), vec3(0.010, 0.060, 0.105), salt); vec3 bed = mix(vec3(0.25, 0.20, 0.13), vec3(0.46, 0.40, 0.27), salt) * 0.8; vec3 tr = exp(-depth * mix(vec3(0.95, 0.46, 0.50), vec3(0.50, 0.13, 0.11), salt)); vec3 body = mix(deep, bed, tr); 
  float shore = smoothstep(0.75, 0.0, depth + 0.22 * gnoise(p / 2.2 + t * 0.25)); float lap = uSea > 0.5 ? smoothstep(0.55, 0.95, sin(depth * 2.6 + t * 0.9 + 2.0 * gnoise(p / 14.0)) * 0.5 + 0.5) * smoothstep(3.2, 0.2, depth) : 0.0; float fast = smoothstep(0.10, 0.0, F.y) * 0.8 * (1.0 - uSea); float foamN = smoothstep(0.05, 0.5, gnoise(q / 0.9) + 0.6 * gnoise(q / 0.35)); float foam = sat(shore * 0.7 + lap * 0.8 + fast * smoothstep(0.2, 0.6, gnoise(q / 3.0) + 0.3)) * mix(0.75, foamN, exp(-px * 1.5));
  // pack ice
  if (uSea > 0.5) { float ice = iceAge(); if (ice > 0.0) { float fl = smoothstep(0.0, 0.035, 0.30 - abs(gnoise(p / 38.0 + 0.4 * gnoise(p / 21.0))) * 0.2 - 0.62 * (1.0 - ice) - 0.34 * smoothstep(0.02, 0.0, abs(gnoise(p / 24.0 + 9.0)) * 0.32) - 0.30 * smoothstep(0.02, 0.30, gnoise(p / 120.0))); foam = max(foam, fl * ice); } }
  // the sea leans over the edge of the world
  float back = rim - r; if (uSea > 0.5 && back < 70.0) { float as = (T0 + mod(atan(p.y, p.x) - T0, 6.2831853)) * 2000.0, gap = pours(as, 0.0); float lip = smoothstep(7.0 + 3.0 * gnoise(vec2(as / 21.0, 2.0)), 0.0, back) * 0.75, reach = mix(12.0, 58.0, gap * (0.75 + 0.5 * gnoise(vec2(as / 40.0, 5.0)))); float run = sat(1.0 - back / reach), v = back * 0.045 + t * 0.55; float str = gnoise(vec2(as / 13.0, v * 0.5)) * 0.55 + gnoise(vec2(as / 5.0, v)) * 0.45 * exp(-px * 0.25) + gnoise(vec2(as / 1.9, v * 1.7)) * 0.3 * exp(-px * 0.9); foam = max(foam, max(lip, run * run * mix(0.25, 0.95, gap) * sat(0.62 + str))); }
  Surf s = surf(mix(body, vec3(0.78, 0.84, 0.86), foam), n); s.rough = mix(0.10 + 0.22 * sat(px * 0.35), 0.8, foam); s.spec = 0.02; s.mirror = fr * (1.0 - foam); s.flag = 1.0; s.trans = 0.0; emitG(vW, s, vW.y);
}`;
export function buildWater(field) {
  const group = new THREE.Group(); const VS = /* glsl */`in vec3 position; in vec2 flow; uniform mat4 uViewProj; out vec3 vW; out vec2 vF; void main() { vW = position; vF = flow; gl_Position = uViewProj * vec4(position, 1.0); }`;
  const mat = (sea) => raw(VS, WATER_FS, { ...litUniforms(), ...share('uField', 'uRim', 'uMask', 'uPass'), uSea: { value: sea } }, { side: THREE.DoubleSide });
  { // river ribbon
    const n = 2600, pos = [], flow = [], idx = []; for (let i = 0; i <= n; i++) { const u = lerp(-0.0005, 1.012, i / n), w = riverWidth(Math.max(u, 0)) * 1.2 + 9, y = riverLevel(u), a = place(u, -w), b = place(u, w), c = place(u - 0.0006), d = place(u + 0.0006); let fx = d[0] - c[0], fz = d[1] - c[1]; const l = Math.hypot(fx, fz); fx /= l; fz /= l; const out = Math.abs(u - 0.772) * TAU * TURNS * Math.hypot(b[0], b[1]), yb = lerp(y, 0.03, smooth(120, 50, out)); pos.push(a[0], y, a[1], b[0], yb, b[1]); flow.push(fx, fz, fx, fz); if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, mat(0)); m.frustumCulled = false; m.name = 'river'; group.add(m);
  }
  { // the ocean
    const nA = 360, nR = 26, pos = [], flow = [], idx = [], a0 = THETA_END + BITE - 0.12, a1 = THETA_END + TAU; for (let j = 0; j <= nA; j++) for (let i = 0; i <= nR; i++) { const t = lerp(a0, a1, j / nA), r = lerp(1120, 2090, i / nR); pos.push(Math.cos(t) * r, 0, Math.sin(t) * r); flow.push(0, 0); if (i < nR && j < nA) { const k = j * (nR + 1) + i; idx.push(k, k + nR + 1, k + 1, k + 1, k + nR + 1, k + nR + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, mat(1)); m.frustumCulled = false; m.name = 'sea'; group.add(m);
  }
  return group;
}
// Falling water: the ocean over the rim, and the river at the end of time.
export function buildRimfall(field) {
  const pos = [], aux = [], idx = []; const strip = (pts, drop, rows, wide) => { const base = pos.length / 3, n = pts.length - 1; pts.forEach((p, j) => { for (let i = 0; i <= rows; i++) { const q = i / rows, fall = q * q * drop, out = wide ? 10 + 92 * Math.pow(q, 0.7) : 5 + 26 * Math.sqrt(q); pos.push(p.x + p.nx * out, p.y - fall, p.z + p.nz * out); aux.push(p.s + (wide ? 30000 : 0), q, p.w, fall); if (j < n && i < rows) { const k = base + j * (rows + 1) + i; idx.push(k, k + 1, k + rows + 1, k + 1, k + rows + 2, k + rows + 1); } } }); };
  const N = 2400; let run = []; let arc = 0; const flush = () => { const n = run.length; if (n > 12) { const e = Math.min(48, n / 2); run.forEach((p, i) => { p.w *= smooth(0, e, Math.min(i, n - 1 - i)); }); strip(run, 560, 26, 0); strip(run.filter((_, i) => i % 4 === 0 || i === n - 1), 690, 12, 1); } run = []; };   // thinning to nothing where the rock begins
  for (let i = 0; i <= N; i++) { const t = THETA_END + BITE - 0.06 + ((TAU - BITE + 0.06) * i) / N, r = rimRadius(t), x = Math.cos(t) * (r - 5), z = Math.sin(t) * (r - 5), h = field.height(x, z); if (h < -0.6 && field.at(field.sea, x, z) > 120) { const r2 = rimRadius(t + 0.002), dx = Math.cos(t + 0.002) * r2 - Math.cos(t) * r, dz = Math.sin(t + 0.002) * r2 - Math.sin(t) * r, l = Math.hypot(dx, dz); run.push({ x: Math.cos(t) * r, y: 0.1, z: Math.sin(t) * r, nx: dz / l, nz: -dx / l, s: t * 2000, w: Math.min(1, -h / 7) }); } else flush(); } flush();
  { // the river's own fall, off the unfinished edge
    const pts = []; let ue = 1; for (let k = 0; k < 400; k++) { const u = 0.985 + k * 0.0001, p = place(u), r = Math.hypot(p[0], p[1]); if (r > rimRadius(Math.atan2(p[1], p[0])) - 2) { ue = u; break; } } const a = place(ue, 0), b = place(ue - 0.0008, 0), L = Math.hypot(a[0] - b[0], a[1] - b[1]), fx = (a[0] - b[0]) / L, fz = (a[1] - b[1]) / L, w = riverWidth(1) * 1.02; for (let i = 0; i <= 24; i++) { const k = lerp(-w, w, i / 24); pts.push({ x: a[0] - fz * k, y: riverLevel(1) + 0.1, z: a[1] + fx * k, nx: fx, nz: fz, s: k + 9000, w: smooth(1.0, 0.45, Math.abs(i / 12 - 1)) }); } strip(pts, 620, 30, 0);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(aux, 4)); g.setIndex(idx);
  const m = raw(/* glsl */`in vec3 position; in vec4 aux; uniform mat4 uViewProj; out vec4 vA; out vec3 vW; void main() { vA = aux; vW = position; gl_Position = uViewProj * vec4(position, 1.0); }`, NOISE + LIT + POURS + /* glsl */`
in vec4 vA; in vec3 vW; out vec4 o; uniform sampler2D uDepthT; uniform vec2 uRes; uniform mat4 uViewProj;
void main() {
  vec4 c0 = uViewProj * vec4(vW, 1.0); if (texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r < gl_FragCoord.z - 1e-6) discard; float px = length(uCamPos - vW) * 0.0011; bool spray = vA.x > 20000.0; float s = spray ? vA.x - 30000.0 : vA.x, s0 = s, f = sqrt(vA.w); float v = f * 1.15 - uTime * 2.7, a; s += (gnoise(vec2(s / 46.0, v * 0.055)) * 11.0 + gnoise(vec2(s / 15.0, v * 0.12 + 3.0)) * 4.0) * vA.y;
  if (spray) { // what the fall throws off: drifting, wider than the water, gone before the clouds
    float g = pours(s0, 0.0) * 0.6 + 0.2 * (pours(s0 - 28.0, 0.0) + pours(s0 + 28.0, 0.0)); float w = v * 0.6 + uTime * 0.6; float b = 0.34 + 0.95 * gnoise(vec2(s / 62.0, w * 0.070)) + 0.55 * gnoise(vec2(s / 27.0, w * 0.13 + 5.0)) + 0.30 * gnoise(vec2(s / 11.0, w * 0.26 + 9.0)) * exp(-px * 0.15); a = sat(b) * g * vA.z * smoothstep(0.03, 0.30, vA.y) * smoothstep(1.0, 0.42, vA.y) * 0.62;
  } else {
  float st = gnoise(vec2(s / 2.6, v * 0.36)) * 0.5 * exp(-px * 0.55) + gnoise(vec2(s / 7.5, v * 0.22 + 3.0)) * 0.6 * exp(-px * 0.12) + gnoise(vec2(s / 24.0, v * 0.10 + 7.0)) * 0.55 * exp(-px * 0.16) + gnoise(vec2(s / 1.0, v * 0.8)) * 0.25 * exp(-px * 2.0) + 0.42; float lace = smoothstep(vA.y * 1.15 - 0.50, vA.y * 1.15 + 0.45, st); lace = mix(lace, 0.62, sat(px * 0.13 - 0.1) * 0.7); /* it tears into pulses as it falls */ lace *= mix(1.0, sat(0.62 + 0.9 * gnoise(vec2(s / 17.0, v * 0.13 + 2.0)) + 0.6 * gnoise(vec2(s / 6.0, v * 0.21))), smoothstep(0.05, 0.4, vA.y)); a = lace * (1.0 - smoothstep(0.50, 1.0, vA.y)) * vA.z * 0.9;
  // ragged at its sides, not cut
  float side = smoothstep(0.02, 0.34, vA.z + 0.55 * (gnoise(vec2(s / 3.4, v * 0.12)) * 0.7 + gnoise(vec2(s / 9.0, v * 0.05 + 2.0)) * 0.6) * (1.0 - vA.z) * smoothstep(0.0, 0.1, vA.z)); a *= side;
  // it breaks into mist long before it lands
  float mist = smoothstep(0.08, 0.45, vA.y) * smoothstep(1.0, 0.55, vA.y) * vA.z * sat(0.42 + 0.9 * gnoise(vec2(s / 70.0, v * 0.045)) + 0.5 * gnoise(vec2(s / 23.0, v * 0.08 + 4.0))); a = 1.0 - (1.0 - a) * (1.0 - 0.55 * mist);
  // it pours through the low places in the rim; between them the rock is only wet
  if (s0 < 8960.0 || s0 > 9040.0) { float gap = pours(mix(s0, s, 0.5), vA.y); a *= mix(0.07 * (1.0 - 0.7 * vA.y), 1.0, gap); }
  }
  // and where the curtain turns edge-on to us it must not end in a line
  a *= smoothstep(0.08, 0.55, abs(dot(normalize(cross(dFdx(vW), dFdy(vW))), normalize(uCamPos - vW))));
  vec3 n = normalize(vec3(vW.x, 180.0, vW.z)); vec3 L = (uKeyCol * (0.35 + 0.65 * sat(dot(normalize(vec3(vW.x, 0, vW.z)), uKeyDir) * 0.6 + 0.4)) / PI * shadowAt(vW, n) + skyLight(n) * 1.5 / PI) * vec3(0.90, 0.95, 0.98); float b = pow(sat(dot(normalize(vW - uCamPos), uKeyDir)), 8.0); L += uKeyCol * b * 0.4; o = vec4(L * a, a);
}`, { ...litUniforms(), uDepthT: { value: null }, uRes: G.uRes }, { side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.name = 'rimfall'; return mesh;
}
