// Smoke and steam. A plume is a row of soft puffs, the youngest at the source: each is placed by its age alone, so the
// row slides forward without ever swapping places, and can be drawn far puff first from either side.
import * as THREE from 'three';
import { clamp, hash2, smooth } from '../core/math.js';
import { share } from '../render/frame.js';
import { AIR, DEPTH, LIGHT_AT, PLACE, QUAD, fxMaterial, mesh, table } from './fire-common.part.js';

// rise: metres climbed · life: seconds · w0, w1: half-width when born and when gone · thick: opacity · wind: metres per second · colour of the stuff
export const SMOKES = {
  hearth:  { rise: 8.5, life: 9,  w0: 0.10, w1: 1.15, thick: 0.075, wind: 0.55, curl: 0.8, col: [0.42, 0.43, 0.46] },
  chimney: { rise: 13,  life: 13, w0: 0.22, w1: 2.6,  thick: 0.24, wind: 1.15, curl: 1.6, col: [0.36, 0.35, 0.35] },
  mill:    { rise: 74,  life: 38, w0: 1.5,  w1: 17,   thick: 0.50, wind: 4.2,  curl: 8.5, col: [0.095, 0.084, 0.076] },
  steam:   { rise: 9,   life: 5,  w0: 0.35, w1: 2.5,  thick: 0.50, wind: 1.2,  curl: 1.4, col: [0.80, 0.81, 0.82] },
  incense: { rise: 2.3, life: 6,  w0: 0.016, w1: 0.20, thick: 0.20, wind: 0.10, curl: 0.30, col: [0.66, 0.67, 0.72] },
};
const KIND = Object.keys(SMOKES), row = (f) => KIND.map((k) => f(SMOKES[k])).join(', '), N = KIND.length, fl = (x) => x.toFixed(4);
export const PUFFS = 33;   // near; from afar every third one is drawn, larger
const VS = (step) => AIR + PLACE + LIGHT_AT + /* glsl */`
#define STEP ${step}
const vec4 SA[${N}] = vec4[${N}](${row((s) => `vec4(${[s.rise, s.life, s.w0, s.w1].map(fl)})`)}); const vec3 SB[${N}] = vec3[${N}](${row((s) => `vec3(${[s.thick, s.wind, s.curl].map(fl)})`)}); const vec3 SC[${N}] = vec3[${N}](${row((s) => `vec3(${s.col.map(fl)})`)});
in vec3 position; in vec4 iA, iB; out vec2 vQ; flat out vec4 vN; flat out vec3 vCol, vKey, vUp, vSide, vExt, vIns, vSun, vW; uniform sampler3D uCurl; uniform vec2 uWind; uniform sampler2D uField; uniform float uEye, uNight;
// Where the smoke that left a fraction (age) of a lifetime ago has got to. xyz, and w = how wide it has grown.
vec4 drift(float age, float life, vec4 A, vec3 B, float s) {
  float a = age * life, born = uTime - a, lag = life * 0.22; vec4 slow = textureLod(uCurl, vec3(born * 0.031, iB.x, 0.3), 0.0); vec2 wd = normalize(uWind); wd += vec2(-wd.y, wd.x) * slow.y * 0.45;
  vec3 p = vec3(0, s * A.x * (1.0 - exp(-2.0 * age)) / 0.8647, 0); p.xz += wd * B.y * (1.0 + 0.55 * slow.x) * (a - lag * (1.0 - exp(-a / lag))) * sqrt(s);
  float cs = 1.0 / (9.0 * B.z * s); vec3 c = textureLod(uCurl, vec3(p.y * cs - uTime * 0.016, iB.x * 3.0, born * 0.045), 0.0).xyz, c2 = textureLod(uCurl, vec3(p.y * cs * 3.1 - uTime * 0.05, iB.x * 5.0 + 0.5, born * 0.11), 0.0).xyz;
  p += (c * 0.85 + c2 * 0.32) * B.z * s * smoothstep(0.02, 0.75, age) * vec3(1, 0.35, 1); return vec4(p, s * mix(A.z, A.w, pow(age, 0.85)));
}
void main() {
  int kind = int(iB.y + 0.5); vec4 A = SA[kind]; vec3 B = SB[kind]; float s = iA.w, n = float(${PUFFS}), i = float(gl_InstanceID % (${PUFFS} / STEP)); if (iB.w > 0.5) i = float(${PUFFS} / STEP) - 1.0 - i; float j = i * float(STEP) + (STEP == 3 ? 1.0 : 0.0);
  float life = A.y * sqrt(s), run = uTime * n / life + iB.x * 500.0, age = (j + fract(run)) / n, a = age * life; vec3 h = h31(mod(floor(run) - j, 4096.0) * 1.618 + iB.x * 77.0); bool kept = mod(j, 3.0) == 1.0; float far_ = STEP == 3 ? 1.0 : iB.z, gap = mix(0.5, 1.5, kept ? far_ : 0.0) * 1.15 / n;
  vec4 P = drift(age, life, A, B, s), P0 = drift(max(age - gap, 0.0), life, A, B, s), P1 = drift(age + gap, life, A, B, s); float w = P.w; vec3 p = iA.xyz + P.xyz + (h - 0.5) * w * vec3(0.9, 0.7, 0.9) * smoothstep(0.0, 0.2, age), along = P1.xyz - P0.xyz;
  float op = B.x * smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.40, 1.0, age)) * mix(1.0, 0.8, h.x); if (kept) { op = 1.0 - pow(1.0 - op, 1.0 + 1.4 * far_); w *= 1.0 + 0.20 * far_; } else op *= 1.0 - far_;
  vec4 v = uViewProj * vec4(p, 1.0); op *= smoothstep(0.25, 1.7, v.w / w); if (op < 0.004 || v.w < 0.1) { gl_Position = NOWHERE; return; }
  // a card facing the eye, its long side lying along the way the smoke is going
  vec3 F = normalize(uCamPos - p), T = along - F * dot(along, F); float tl = length(T); vec3 Up = tl > 1e-4 ? T / tl : vec3(0, 1, 0), R = cross(Up, F); float long_ = 1.0 + 0.5 * tl / w; vQ = position.xy; vec2 q = position.xy * w * 1.45 * vec2(1.0, long_);
  vN = vec4(h.xy * 7.0 + iB.x, a * 0.055 + h.z, op); vSun = vec3(dot(uKeyDir, R), dot(uKeyDir, Up), dot(uKeyDir, F)); gl_Position = uViewProj * vec4(p + R * q.x + Up * q.y, 1.0);
  airTo(p, vExt, vIns); skyAt(vUp, vSide); float ground = textureLod(uField, p.xz / uExtent + 0.5, 0.0).x, mu = dot(-F, uKeyDir); vec3 hot = glowAt(p - vec3(0, w * 0.5, 0), ground) * 0.20; hot /= 1.0 + dot(hot, vec3(0.6)) / (0.018 * uEye); vUp += hot * 0.6; vSide += hot;   // firelight catches its lower side, and only so much of it
  // by night the fires below are banked: soot thins out, and what is left takes the colour of the lit land under it rather than standing black against it
  if (kind == 1 || kind == 2) { float nt = clamp(uNight, 0.0, 1.0) * mix(0.35, 1.0, far_); vN.w *= 1.0 - 0.88 * nt; vSide += hot * 2.0 * nt; }
  vCol = SC[kind]; vKey = uKeyCol * keyAt(p, w); vW = vec3(w, 0.51 / pow(1.49 - 1.4 * mu, 1.5), long_);
}`;
export const PUFF_FS = DEPTH + /* glsl */`
in vec2 vQ; flat in vec4 vN; flat in vec3 vCol, vKey, vUp, vSide, vExt, vIns, vSun, vW; out vec4 o; uniform sampler3D uCurl;
void main() {
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; vec2 q = vQ * vec2(1.0, vW.z); vec4 a = textureLod(uCurl, vec3(q * 0.115 + vN.xy, vN.z), 0.0), b = textureLod(uCurl, vec3(q * 0.31 + vN.yx + a.xy * 0.06, vN.z * 1.9), 0.0); float n = a.a * 0.58 + b.a * 0.42;
  float body = (1.0 - r2) * 1.20 + (n - 0.5) * 2.3 - 0.26, d = smoothstep(0.0, 1.05, body) * smoothstep(1.0, 0.55, r2); float al = d * vN.w * softly(vW.x * 0.7); if (al < 0.002) discard;
  // a puff is a ball with a rough skin: sunlit on its sun side, and glowing at its thin edges when the sun is behind it
  vec3 nrm = normalize(vec3(vQ + a.xy * 0.75 + b.xy * 0.45, sqrt(max(1.0 - r2, 0.05)) * 0.8)); float nl = dot(nrm, vSun); vec3 key = vKey * (0.05 + 0.27 * clamp(nl * 0.7 + 0.3, 0.0, 1.0)), through = vKey * vW.y * 0.16 * (1.0 - 0.8 * d) * vec3(1.0, 0.90, 0.78);
  vec3 L = vCol * (key + mix(vSide * 0.6, vUp, nrm.y * 0.5 + 0.5) * (0.55 + 0.45 * n)) + vCol * mix(0.6, 1.0, vCol.r) * through; o = vec4((L * vExt + vIns) * al, al);
}`;

export class Smoke {
  constructor(list, field) {
    this.list = list; const rows = { iA: 4, iB: 4 }, u = { uField: { value: field.tex }, ...share('uNight') }; this.NEAR = 40; this.near = table(QUAD, rows, this.NEAR, PUFFS); this.far = table(QUAD, rows, 320, PUFFS / 3);
    this.fx = [mesh(this.far, fxMaterial(VS(3), PUFF_FS, u), 10, 'smoke-far'), mesh(this.near, fxMaterial(VS(1), PUFF_FS, u), 11, 'smoke')]; this.frustum = new THREE.Frustum(); this.ball = new THREE.Sphere(); this.m = new THREE.Matrix4();
  }
  update(cam, eye, now, wind, resY) {
    const near = [], far = [], scale = (cam.projectionMatrix.elements[5] * resY) / 2, wl = Math.hypot(wind.x, wind.y) || 1; this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const s of this.list) {
      if (now <= s.birth) continue; const K = SMOKES[s.kind] || SMOKES.hearth, z = s.size, drift = K.wind * K.life * z * 0.4; const c = this.ball.center.set(s.x + (wind.x / wl) * drift, s.y + K.rise * z * 0.5, s.z + (wind.y / wl) * drift); this.ball.radius = Math.hypot(K.rise * z * 0.6, drift) + K.w1 * z * 1.5; if (!this.frustum.intersectsSphere(this.ball)) continue;
      const d = Math.max(Math.min(c.distanceTo(eye), Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z)), 0.5), px = (K.rise * z * scale) / d; if (px < 5) continue; const flip = (eye.x - s.x) * wind.x + (eye.z - s.z) * wind.y > 0 ? 0 : 1; (px > 120 ? near : far).push({ s, d, k: 1 - smooth(120, 230, px), flip });
    }
    const sort = (a, b) => b.d - a.d, put = ({ s, k, flip }) => [[s.x, s.y, s.z, s.size], [s.seed, Math.max(0, KIND.indexOf(s.kind)), k, flip]]; near.sort(sort); far.sort(sort); if (near.length > this.NEAR) far.push(...near.splice(0, near.length - this.NEAR)); this.near.fill(near, put); this.far.fill(far, put);
  }
}
