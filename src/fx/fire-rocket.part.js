// The one flame that left: five engines' worth of exhaust, marched through its own length, and the steam it makes of the pad.
import * as THREE from 'three';
import { clamp, hash2, smooth, vnoise } from '../core/math.js';
import { NOISE } from '../render/glsl.js';
import { AIR, CUBE, DEPTH, LIGHT_AT, PLACE, QUAD, U, fxMaterial, mesh, table } from './fire-common.part.js';
import { PUFF_FS } from './fire-smoke.part.js';

const LONG = 190, WIDE = 34;   // metres of flame at full power, and how far out to look for it
const JET_VS = AIR + PLACE + /* glsl */`
in vec3 position; uniform vec3 uJet, uX, uY, uZ; out vec3 vP, vAir; flat out vec3 vO;
void main() { vec3 p = vec3(mix(-4.0, ${LONG.toFixed(1)}, position.x), (position.yz * 2.0 - 1.0) * ${WIDE.toFixed(1)}); vec3 d = uCamPos - uJet, ins; vO = vec3(dot(d, uX), dot(d, uY), dot(d, uZ)); vP = p; vec3 w = uJet + uX * p.x + uY * p.y + uZ * p.z; airTo(uJet, vAir, ins); gl_Position = uViewProj * vec4(w, 1.0); }`;
const JET_FS = NOISE + DEPTH + /* glsl */`
in vec3 vP, vAir; flat in vec3 vO; out vec4 o; uniform sampler3D uCurl; uniform float uFrame, uTime, uEye, uPush;
void main() {
  vec3 rd = normalize(vP - vO), lo = vec3(-4.0, vec2(-${WIDE.toFixed(1)})), hi = vec3(${LONG.toFixed(1)}, vec2(${WIDE.toFixed(1)})), a = (lo - vO) / rd, b = (hi - vO) / rd, mn = min(a, b), mx = max(a, b); float t0 = max(max(mn.x, max(mn.y, mn.z)), 0.0), t1 = min(mx.x, min(mx.y, mx.z)); t1 = min(t1, sceneDepth() * gl_FragCoord.w * length(vP - vO)); if (t1 <= t0) discard;
  const int N = 44; float dt = (t1 - t0) / float(N), t = t0 + dt * ign(gl_FragCoord.xy, uFrame), len = ${(LONG * 0.94).toFixed(1)} * (0.25 + 0.75 * uPush); vec3 L = vec3(0); float thick = 0.0;
  for (int i = 0; i < N; i++, t += dt) {
    vec3 p = vO + rd * t; float x = max(p.x, 0.0), q = x / len; if (p.x < 0.0 || q > 1.0) continue; float r = length(p.yz), R = 5.2 + 5.6 * smoothstep(0.0, 0.35, q) + 7.0 * q; if (r > R * 2.0) continue;
    // gas leaves at a run; the edges are torn by the air it passes
    vec3 c = textureLod(uCurl, vec3(x * 0.0085 - uTime * 0.95, p.yz * 0.016 + 0.4), 0.0).xyz, c2 = textureLod(uCurl, vec3(x * 0.024 - uTime * 2.3, p.yz * 0.045), 0.0).xyz; float tear = smoothstep(0.02, 0.5, q); r = length(p.yz + (c.yz * 4.6 + c2.yz * 1.7) * tear); float n = c.x * 0.5 + c2.x * 0.5;
    float f = 1.0 - r / R + n * 0.55 * tear - 0.9 * smoothstep(0.55, 1.0, q + n * 0.16); float d = smoothstep(0.0, mix(0.35, 0.75, tear), f); if (d <= 0.0) continue;
    // a collar of cooler, sooty gas at the engines; then white heat, with a faint beat of shock waves; then orange, torn and fading
    float collar = 1.0 - smoothstep(3.0, 13.0, x), beat = 1.0 + 0.45 * (1.0 - tear) * pow(0.5 + 0.5 * cos(x * 0.55), 4.0) * exp(-r * r * 0.12); float heat = sat(f * 1.5 + 0.25) * (1.0 - 0.72 * smoothstep(0.15, 0.95, q));
    vec3 e = mix(vec3(1.0, 0.17, 0.016) * 0.30, vec3(1.0, 0.50, 0.15) * 1.5, heat * heat) * mix(1.0, 0.22 + 0.3 * step(0.2, sin(atan(p.z, p.y) * 5.0)), collar) * beat; float k = 0.10 * d * d; L += e * k * dt * exp(-thick * 0.35); thick += k * dt;
  }
  o = vec4(L * 0.85 * uEye * vAir * uPush, (1.0 - exp(-thick * 1.2)) * uPush);
}`;
const GLARE_VS = AIR + PLACE + /* glsl */`
in vec3 position; uniform vec3 uJet, uX; uniform float uPush, uEye, uShake; out vec2 vQ; flat out vec3 vC;
void main() { vec3 c = uJet + uX * 26.0 * uPush; vec4 p = uViewProj * vec4(c, 1.0); if (p.w < 2.0 || uPush < 0.002) { gl_Position = NOWHERE; return; } vQ = position.xy; float W = max(150.0 * pxPerMetre(c), 10.0); p.xy += position.xy * W / (uRes * 0.5) * p.w; gl_Position = p; vec3 ext, ins; airTo(c, ext, ins); vC = vec3(1.0, 0.50, 0.19) * 0.30 * uPush * uEye * uShake * ext; }`;
const GLARE_FS = DEPTH + /* glsl */`
in vec2 vQ; flat in vec3 vC; out vec4 o; void main() { float r = length(vQ); if (r > 1.0) discard; float e = 1.0 - r; o = vec4(vC * (0.10 * e * e + 0.55 * pow(e, 7.0) + 0.35 * exp(-r * r * 160.0)) * softly(60.0), 0.0); }`;
// Steam: each ball is placed here, on the processor, so that they can be drawn far to near. Lit by sun, sky and the flame (it is one of uFires).
const STEAM_VS = AIR + PLACE + LIGHT_AT + /* glsl */`
in vec3 position; in vec4 iA, iB; out vec2 vQ; flat out vec4 vN; flat out vec3 vFire, vFireC, vCol, vKey, vUp, vSide, vExt, vIns, vSun, vW; uniform sampler2D uField; uniform float uEye;
void main() {
  vec3 p = iA.xyz, F = normalize(uCamPos - p), R = normalize(cross(vec3(0, 1, 0), F)), Up = cross(F, R); float w = iA.w, op = iB.y; vec4 v = uViewProj * vec4(p, 1.0); op *= smoothstep(0.2, 1.3, v.w / w); if (op < 0.004 || v.w < 0.5) { gl_Position = NOWHERE; return; }
  float tn = iB.x * 6.28 + iB.z * 0.04, ct = cos(tn), st = sin(tn); vec3 R2 = R * ct + Up * st, U2 = Up * ct - R * st; vQ = position.xy; vec2 q = position.xy * w * 1.45; gl_Position = uViewProj * vec4(p + R2 * q.x + U2 * q.y, 1.0); vN = vec4(iB.x * 7.0, iB.x * 3.3, iB.z * 0.035 + iB.x, op); vSun = vec3(dot(uKeyDir, R2), dot(uKeyDir, U2), dot(uKeyDir, F));
  airTo(p, vExt, vIns); skyAt(vUp, vSide); vec3 hot = glowAt(p, p.y) * 0.32; hot /= 1.0 + dot(hot, vec3(0.4)) / (0.13 * uEye); vUp += hot * 0.10; vSide += hot * 0.22;   // a little reaches everywhere, scattered through the cloud
  // the rest comes from one side. The flame is a tall column: the part of it nearest this billow's underside is what lights it
  vec3 fl = uFires[0].xyz; fl.y = clamp(p.y - w * 0.5, fl.y - 45.0, fl.y + 45.0); vec3 tf = fl - p; float df = max(length(tf), 1.0); tf /= df; vFire = vec3(dot(tf, R2), dot(tf, U2), dot(tf, F)); float near = 1.0 / (1.0 + df * df / 2400.0); vFireC = mix(vec3(1.0, 0.34, 0.045), vec3(1.0, 0.50, 0.12), near) * uFireCol[0].r / 4200.0 * uEye * (11.0 * near * near + 2.2 * near + 0.18 * exp(-df / 90.0));
  float mu = dot(-F, uKeyDir); vCol = mix(vec3(0.80, 0.80, 0.81), vec3(0.50, 0.42, 0.36), iB.w); vKey = uKeyCol * keyAt(p + uKeyDir * w * 0.6, w); vW = vec3(w, 0.51 / pow(1.49 - 1.4 * mu, 1.5), 1.0);
}`;
// The puff of every other smoke, with firelight added: strongest on the edge that faces the flame, gone two fifths of the way across,
// and kept out of the folds, which stay dark so the billows have form.
const STEAM_FS = PUFF_FS.replace('flat in vec4 vN; flat in vec3 vCol,', 'flat in vec4 vN; flat in vec3 vFire, vFireC, vCol,').replace('vec3 L = vCol * (key', /* glsl */`float fold = smoothstep(0.30, 0.66, n + 0.10 * (1.0 - r2)), face = clamp(dot(nrm, vFire) * 0.75 + 0.25, 0.0, 1.0), deep = max(0.0, 0.5 - 0.5 * dot(vQ, vFire.xy) / max(length(vFire.xy), 0.25)); float fire = face * face * (0.16 + 0.84 * exp(-deep * deep / 0.16)) * mix(0.06, 1.0, fold);
  vec3 L = vCol * vFireC * fire + mix(0.30, 0.90, fold) * vCol * (key`);
const PUFFS = 120;

export class Rocket {
  constructor(site, field) {
    this.site = site; this.field = field; this.power = 0; this.pos = new THREE.Vector3(); this.dir = new THREE.Vector3(0, -1, 0); this.pad = null; this.since = null; const V = () => ({ value: new THREE.Vector3() }); this.u = { uJet: V(), uX: V(), uY: V(), uZ: V(), uPush: { value: 0 }, uShake: { value: 1 } }; const one = (b) => { const g = table(b, {}, 1); g.instanceCount = 1; return g; };
    const steam = () => table(QUAD, { iA: 4, iB: 4 }, PUFFS), cloud = fxMaterial(STEAM_VS, STEAM_FS, { uField: { value: field.tex } }); this.behind = steam(); this.before = steam(); this.fx = [mesh(this.behind, cloud, 15, 'rocket-steam'), mesh(this.before, cloud, 29, 'rocket-steam-near'), mesh(one(CUBE), fxMaterial(JET_VS, JET_FS, this.u, { side: THREE.BackSide }), 27, 'rocket-flame'), mesh(one(QUAD), fxMaterial(GLARE_VS, GLARE_FS, this.u), 28, 'rocket-glare')];
  }
  // its light, as one of the eight: { x, y, z, reach, e } or null
  light(t) { if (this.power < 0.002) return null; const k = 18 + 20 * this.power; return { x: this.pos.x + this.dir.x * k, y: this.pos.y + this.dir.y * k, z: this.pos.z + this.dir.z * k, reach: 620, e: 4200 * this.power * this.power * Math.pow(U.uEye.value, 0.7) * this.shake(t) }; }
  shake(t) { return 0.90 + 0.14 * vnoise(t * 9, 3) + 0.10 * vnoise(t * 23, 8); }
  update(t, eye) {
    const on = this.power > 0.002; for (const m of this.fx) m.visible = on; if (!on) return; const u = this.u, X = u.uX.value.copy(this.dir).normalize(), Y = u.uY.value.set(Math.abs(X.x) > 0.9 ? 0 : 1, 0, Math.abs(X.x) > 0.9 ? 1 : 0).cross(X).normalize(); u.uZ.value.crossVectors(X, Y); u.uJet.value.copy(this.pos); u.uPush.value = this.power; u.uShake.value = this.shake(t);
    // how long the pad has been burning: told, or read from how high the rocket has got
    const pad = this.pad || this.site, px = pad.x, pz = pad.z, py = this.pad ? pad.y : pad.h, up = Math.max(0, this.pos.y - py), since = this.since ?? this.power * (5 + 1.25 * Math.sqrt(up)), made = Math.min(since, 14), L = [], yaw = this.site.yaw || 0, ease = (x) => 1 - Math.exp(-x);
    for (let i = 0; i < PUFFS; i++) {
      const h = (s) => hash2(i, s, 1969), age = since - (made * (i + h(1))) / PUFFS; if (age <= 0) continue; // out of the flame trench both ways, and less to the sides
      const lobe = h(2) < 0.72 ? (h(2) < 0.36 ? 0 : Math.PI) + (h(3) - 0.5) * 1.1 : h(3) * 6.2832, a = yaw + lobe, far = (26 + 92 * ease(age * 0.26)) * (0.25 + 0.75 * Math.sqrt(h(4))) * (h(2) < 0.72 ? 1 : 0.62) * ease(age * 1.4), w = (5 + 19 * ease(age * 0.24)) * (0.7 + 0.6 * h(5)); const x = px + Math.cos(a) * far + 0.8 * age * 0.8, z = pz - Math.sin(a) * far + 0.6 * age * 0.8, g = Math.max(this.field.height(x, z), py - 6), y = g + w * 0.45 + (2 + 30 * h(6) * h(6)) * ease(age * 0.16) * (1.3 - far / 130) + (vnoise(age * 0.4, i) - 0.5) * 3;
      const op = 0.80 * smooth(0, 0.8, age) * (1 - smooth(16, 34, age)) * clamp(this.power * 3); if (op > 0.004) L.push({ x, y, z, w, s: h(7), op, age, dirt: 0.75 * h(8) * (1 - smooth(1, 7, age)), d: Math.hypot(x - eye.x, y - eye.y, z - eye.z) });
    }
    L.sort((a, b) => b.d - a.d); const dj = Math.hypot(px - eye.x, pz - eye.z, py - eye.y), sx = (pz - eye.z) / (dj + 1), sz = -(px - eye.x) / (dj + 1), row = (p) => [[p.x, p.y, p.z, p.w], [p.s, p.op, p.age, p.dirt]]; this.behind.fill(L.filter((p) => p.d >= dj), row); this.before.fill(L.filter((p) => p.d < dj).map((p) => ({ ...p, op: p.op * (0.03 + 0.97 * smooth(10, 62, Math.abs((p.x - px) * sx + (p.z - pz) * sz))) })), row); // the flame stands inside its own cloud, which parts a little in front of it
  }
}
