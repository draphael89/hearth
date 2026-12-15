// The outline of the disc, its cliffs and its underside. Four and a half billion years of rock, with a
// fire still burning at the bottom. The last edge is unfinished: it is still being built.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { G, share } from '../render/frame.js';
import { DISC_R, thetaAt, THETA0 } from './time.js';
import { TAU, clamp, fbm, lerp, mod, smooth, vnoise } from '../core/math.js';

export const THETA_END = mod(thetaAt(1), TAU);
export const BITE = 0.36;                 // radians of disc that do not exist yet
const RES = 8192;
const ring = (t, f, s) => { const x = Math.cos(t) * f + 50, y = Math.sin(t) * f + 50; return fbm(x, y, 4, s) * 2 - 1; };
export function rimRadius(t) {
  t = mod(t, TAU);
  let r = DISC_R * (1 + 0.030 * ring(t, 3.2, 3) + 0.014 * ring(t, 11, 9) + 0.006 * ring(t, 40, 21));
  const a = mod(t - THETA_END + Math.PI, TAU) - Math.PI;   // angle past the present
  if (a > -0.07 && a < BITE + 0.05) {
    const jag = 0.035 * ring(t, 60, 31) + 0.012 * ring(t, 170, 33);
    const down = smooth(-0.045, 0.085, a + jag), up = smooth(BITE - 0.055, BITE - 0.012, a + jag * 0.5);
    const k = down * (1 - up), steps = Math.round(k * 6) / 6, kk = lerp(k, steps, 0.75);
    const inner = 1420 + 70 * ring(t, 24, 41);
    r = lerp(r, inner, kk);
  }
  return r;
}
export function buildRim(field) {
  const arr = new Float32Array(RES); for (let i = 0; i < RES; i++) arr[i] = rimRadius(((i + 0.5) / RES) * TAU);
  const tex = new THREE.DataTexture(arr, RES, 1, THREE.RedFormat, THREE.FloatType); tex.wrapS = THREE.RepeatWrapping; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; G.uRim.value = tex;

  // rock below
  const NA = 3000, NR = 84, pos = new Float32Array((NA + 1) * (NR + 1) * 3), aux = new Float32Array((NA + 1) * (NR + 1) * 2), idx = [];
  for (let j = 0; j <= NA; j++) {
    const t = (j / NA) * TAU, r0 = rimRadius(t), c = Math.cos(t), s = Math.sin(t); let top = field.height(c * (r0 - 4), s * (r0 - 4)); if (top < 0.2) top = Math.min(top, -0.4);
    const lump = fbm(c * 3 + 20, s * 3 + 20, 4, 7), lump2 = fbm(c * 9 + 20, s * 9 + 20, 4, 8), deepen = 0.62 + 0.62 * lump + 0.22 * lump2;
    for (let i = 0; i <= NR; i++) {
      const q = i / NR, k = (j * (NR + 1) + i); let r, y;
      const cliff = 0.26; if (q < cliff) { const e = q / cliff; y = top - e * (140 + 100 * lump); r = r0 - 6 * smooth(0, 0.15, e) - 48 * Math.pow(e, 1.5); }
      else { const e = (q - cliff) / (1 - cliff); const yb = top - (140 + 100 * lump); y = yb - Math.pow(e, 1.12) * 780 * deepen * (0.35 + 0.65 * Math.sin(Math.min(e * 1.25, 1) * Math.PI / 2)); r = (r0 - 54) * Math.pow(1 - e, 0.62 + 0.22 * lump2); }
      const nz = fbm(c * r / 95 + 60, s * r / 95 + y / 60 + 60, 5, 5) - 0.5, nb = fbm(t * 60, y / 17, 3, 6) - 0.5; const amp = smooth(0, 0.05, q) * lerp(30, 95, smooth(0.2, 0.7, q)); r = Math.max(0, r + nz * amp * 2 + nb * 12 * smooth(0, 0.04, q)); if (q > 0.3) y += nz * 130 * smooth(0.3, 0.6, q);
      pos[k * 3] = c * r; pos[k * 3 + 1] = y; pos[k * 3 + 2] = s * r; aux[k * 2] = q; aux[k * 2 + 1] = top - y;
      if (j < NA && i < NR) { const a = k, b = k + NR + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = raw(/* glsl */`
in vec3 position, normal; in vec2 aux; uniform mat4 uViewProj; out vec3 vW, vN; out vec2 vA; void main() { vW = position; vN = normal; vA = aux; gl_Position = uViewProj * vec4(position, 1.0); }`, NOISE + LIT + GOUT + /* glsl */`
in vec3 vW, vN; in vec2 vA; uniform float uPass, uHeart;
float bump(vec3 p, float px) { float a = atan(p.z, p.x) * 1500.0; vec2 q = vec2(a, p.y); return ridged(q / vec2(46.0, 60.0), 4) * 5.0 + gnoise(vec2(a / 60.0, p.y / 2.6)) * 1.6 + gnoise(vec2(a / 90.0, p.y / 7.0 + 4.0)) * 2.6 + (px < 7.0 ? fbm(q / 6.0, 3) * 1.1 * smoothstep(7.0, 3.0, px) : 0.0); }
void main() {
  if (uPass > 0.5) return; vec3 n = normalize(vN); float dist = length(uCamPos - vW); float e = max(0.6, dist * 0.0016);
  float px = dist * 0.0011, b0 = bump(vW, px); /* the rock faces outwards, so two slopes are enough: along the rim and up it */ vec2 ax = normalize(vec2(-vW.z, vW.x) + 1e-4); float bt = bump(vW + vec3(ax.x, 0, ax.y) * e, px), by = bump(vW + vec3(0, e, 0), px); vec3 gr = (vec3(ax.x, 0, ax.y) * (bt - b0) + vec3(0, by - b0, 0)) / e; n = normalize(n - (gr - n * dot(gr, n)) * 0.55);
  float a = atan(vW.z, vW.x); float warp = 18.0 * gnoise(vec2(a * 5.0, vW.y / 160.0)) + 5.0 * gnoise(vec2(a * 31.0, vW.y / 40.0)); float dep = vA.y + warp; float band = vnoise(vec2(dep / 3.1, 3.0)) * 0.6 + vnoise(vec2(dep / 11.0, 9.0)) * 0.6 - 0.6;
  // the column of time: soil, clay, chalk, red beds, coal, slate, old granite
  vec3 c = vec3(0.105, 0.064, 0.038); c = mix(c, vec3(0.30, 0.21, 0.13), smoothstep(3.0, 7.0, dep)); c = mix(c, vec3(0.56, 0.50, 0.39), smoothstep(20.0, 26.0, dep)); c = mix(c, vec3(0.40, 0.20, 0.115), smoothstep(52.0, 60.0, dep)); c = mix(c, vec3(0.52, 0.36, 0.22), smoothstep(82.0, 88.0, dep)); c = mix(c, vec3(0.045, 0.043, 0.045), smoothstep(103.0, 105.0, dep) * (1.0 - smoothstep(110.0, 112.0, dep))); c = mix(c, vec3(0.20, 0.215, 0.24), smoothstep(126.0, 150.0, dep)); c = mix(c, vec3(0.135, 0.125, 0.135), smoothstep(230.0, 330.0, dep));
  c *= 1.0 + band * 0.62; c = mix(c, c * 0.55, smoothstep(0.2, 0.75, 0.5 - b0 * 0.09)); float grass = smoothstep(5.0, 0.5, vA.y + 3.0 * gnoise(vec2(a * 90.0, 1.0))) ; c = mix(c, vec3(0.13, 0.16, 0.045), grass * 0.85); c = mix(c, vec3(0.10, 0.13, 0.04), smoothstep(0.35, 0.75, n.y) * smoothstep(200.0, 40.0, vA.y) * 0.8);
  Surf s = surf(c, n); s.rough = 0.92; s.ao = mix(0.55, 1.0, sat(0.5 + b0 * 0.08));
  // the fire underneath
  float deep = smoothstep(360.0, 760.0, vA.y); s.emit = vec3(0); if (deep > 0.0) { vec2 hq = vW.xz / 88.0 + vW.y / 210.0; float cr = 1.0 - abs(gnoise(hq + 0.55 * gnoise(hq * 2.9 + 7.0))); cr = pow(sat(cr), 26.0 - 14.0 * deep); float pulse = 0.75 + 0.25 * sin(uTime * 0.9 + vW.y * 0.01);
  s.emit = vec3(3.2, 0.72, 0.10) * cr * deep * pulse * uHeart; } s.flag = 0.0; emitG(vW, s, 0.0);
}`, { ...litUniforms(), uPass: G.uPass, uHeart: G.uHeart }, { side: THREE.DoubleSide });
  // in thirty pieces round the edge, so that only the side that can be seen is drawn
  const rim = new THREE.Group(); rim.name = 'rim'; const PIECES = 30, STEP = NA / PIECES, per = STEP * NR * 6, all = g.index; const box = new THREE.Vector3();
  for (let p = 0; p < PIECES; p++) { const q = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aux']) q.setAttribute(k, g.attributes[k]); q.setIndex(all); q.setDrawRange(p * per, per); const b = new THREE.Box3(); for (let j = p * STEP; j <= (p + 1) * STEP; j++) for (let i = 0; i <= NR; i++) b.expandByPoint(box.fromArray(pos, (j * (NR + 1) + i) * 3)); q.boundingBox = b; q.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); const mesh = new THREE.Mesh(q, m); mesh.name = 'rim'; mesh.matrixAutoUpdate = false; rim.add(mesh); }
  return rim;
}
