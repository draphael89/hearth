// What craft leave behind them: wakes on the water, steam and coal smoke, contrails, the points of light
// that cross the stars, and the fire under the rocket. All worked out from uTime; nothing is remembered.
import * as THREE from 'three';
import { raw } from '../render/gl.js';
import { NOISE } from '../render/glsl.js';
import { LIT, GOUT, litUniforms } from '../render/lit.js';
import { share } from '../render/frame.js';
import { sunTransmittance } from '../render/sky.js';
import { PLACE_GLSL } from './craft.js';
import { TAU, rng, smooth } from '../core/math.js';

const DEPTH = /* glsl */`
uniform sampler2D uDepthT; uniform float uHasDepth, uNear, uFar;
float linz(float z) { return 2.0 * uNear * uFar / (uFar + uNear - (z * 2.0 - 1.0) * (uFar - uNear)); }
// 1 in the open, 0 behind something; soft over \`r\` metres
float clearOf(float r) { if (uHasDepth < 0.5) return 1.0; float z = texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r; if (z >= 1.0) return 1.0; return clamp((linz(z) - linz(gl_FragCoord.z)) / max(r, 0.01), 0.0, 1.0); }
`;
const BLEND = { side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
const grid = (n, m) => { const p = [], I = []; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { p.push((i / n) * 2 - 1, j / m, 0); if (i < n && j < m) { const k = j * (n + 1) + i; I.push(k, k + 1, k + n + 2, k, k + n + 2, k + n + 1); } } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); return g; };
const attr = (g, name, n, c) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * c), c); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };

export function buildFx({ list, table, G, groups, solid, ctx }) {
  const group = new THREE.Group(); group.name = 'craft.fx'; const uDepthT = { value: null }, uHasDepth = { value: 0 }, uSunHigh = { value: new THREE.Vector3() }; const common = { ...table, uDepthT, uHasDepth, uSunHigh, ...share('uNear', 'uFar', 'uView', 'uRes', 'uWind') };
  const depthNow = () => { const p = ctx.pipe || globalThis.HEARTH?.pipe, t = p?.main?.depthTexture || null; uDepthT.value = t; uHasDepth.value = t ? 1 : 0; };
  const mesh = (g, m, name, parent = group) => { const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.visible = false; me.name = name; me.onBeforeRender = depthNow; parent.add(me); return me; };
  const baked = new Map(groups.map((g) => [g.b.name, g.b]));

  // ---------- wakes: foam laid on the water, drawn with the solid world so the light and the haze are right
  const afloat = list.filter((i) => i.path && i.m.water); const wg = grid(8, 26), wa = attr(wg, 'iW', afloat.length, 4);
  const wake = mesh(wg, raw(/* glsl */`
in vec3 position; in vec4 iW; uniform mat4 uViewProj; uniform float uNow, uTime; uniform vec3 uCamPos; out vec3 vW; out vec4 vD; flat out vec2 vH; ${PLACE_GLSL}
void main() {
  int i = int(iW.x + 0.5); Craft k = craftAt(i, uTime); vec4 a = inst(i, 0), d4 = inst(i, 4), e = inst(i, 5); float s = mod(a.y + a.z * uTime, d4.w); float L = iW.z, hb = iW.y, len = L * 1.1 + hb * 9.0 + a.z * (2.0 + min(hb, 3.0) * 1.6) + 3.0; float b = position.y * position.y * len; float sb = s + L * 0.46 - b;
  vec4 p0, q0, p1, q1; pathAt(int(a.x + 0.5), sb, e.x, e.y, p0, q0); pathAt(int(a.x + 0.5), sb + 2.0, e.x, e.y, p1, q1); vec3 f = normalize(vec3(p1.x - p0.x, 0.0, p1.z - p0.z) + vec3(1e-5)); vec3 x = vec3(f.z, 0.0, -f.x); float w = hb * 1.25 + b * 0.34 + 0.6; float lat = position.x * w;
  vW = p0.xyz + x * (a.w * q0.x + lat); vW.y += 0.05; vec3 V = uCamPos - vW; float dist = length(V); vec3 q = vW + V * (0.0012 + 0.00000025 * dist); float born = smoothstep(0.0, 0.004, uNow - k.birth) * clamp(k.edge * 1.5, 0.0, 1.0); vD = vec4(lat, b, len, born * iW.w); vH = vec2(hb, L); gl_Position = uViewProj * vec4(q, 1.0);
}`, NOISE + LIT + GOUT + /* glsl */`
in vec3 vW; in vec4 vD; flat in vec2 vH; uniform float uPass;
void main() {
  if (uPass > 0.5) discard; float y = abs(vD.x), b = vD.y, hb = vH.x, L = vH.y, px = length(uCamPos - vW) * 0.0011; float tail = vD.z - L * 1.1, arm = hb * 0.35 + b * 0.25, th = 0.07 + hb * 0.075 + b * 0.014; float lam = 1.1 + hb * 0.75; float cusp = 0.62 + 0.38 * cos((b * 0.9 - y * 1.5) * 6.2832 / lam);   // the arms are made of short crests, one behind the other
  float g = exp(-pow((y - arm) / th, 2.0)) * exp(-max(b - L * 0.25, 0.0) / (tail * 0.42 + L * 0.2)) * smoothstep(0.0, 0.6 + hb * 0.3, b) * mix(1.0, cusp, exp(-px * 1.2 / lam));
  float st = smoothstep(L * 0.92, L * 0.99, b) * exp(-max(b - L, 0.0) / (tail * 0.30)) * smoothstep(hb * 0.85 + (b - L) * 0.05, hb * 0.25, y); float hull = exp(-pow((y - hb * 0.96) / (0.08 + hb * 0.05), 2.0)) * smoothstep(L * 1.0, L * 0.8, b) * 0.5 * step(b, L);
  // foam thins by breaking up into lace, not by turning to grey
  float cell = 0.22 + hb * 0.10, n = clamp(0.5 + gnoise(vW.xz / cell) * 0.42 + gnoise(vW.xz / (cell * 3.1) + 4.0) * 0.40, 0.0, 1.0), amt = clamp((g + st + hull) * vD.w, 0.0, 1.0) * (1.0 - smoothstep(vD.z * 0.75, vD.z, b)); float a = mix(amt * 0.6, smoothstep(0.96 - amt - 0.10, 0.96 - amt + 0.16, n) * smoothstep(0.02, 0.12, amt) * 0.9, exp(-px * 0.9 / cell)); if (a <= ign(gl_FragCoord.xy + 17.0, uFrame)) discard;
  Surf s = surf(vec3(0.74, 0.80, 0.82), normalize(vec3(gnoise(vW.xz) * 0.25, 1.0, gnoise(vW.xz + 9.0) * 0.25))); s.rough = 0.85; s.flag = 1.0; emitG(vW, s, vW.y);
}`, { ...litUniforms(), ...share('uPass'), ...table }, { side: THREE.DoubleSide }), 'craft.wake', solid);

  // ---------- smoke and steam from anything under way
  const plumes = [], puffs = []; const KIND = { steam: 0, chimney: 1, mill: 1, hearth: 2, incense: 2 };
  for (const it of list) { if (!it.path) continue; for (const s of baked.get(it.kind).smokes) { const steam = KIND[s.kind] === 0, n = steam ? 60 : 34, life = steam ? 6.5 : 13; plumes.push({ kind: s.kind, size: s.size, craft: it.i, offset: [s.x, s.y, s.z] }); for (let i = 0; i < n; i++) puffs.push({ it, v: [it.i, i / n, life, KIND[s.kind], s.x, s.y, s.z, s.size] }); } }
  const pg = grid(1, 1), pa = attr(pg, 'iP', puffs.length, 4), po = attr(pg, 'iO', puffs.length, 4);
  const puff = mesh(pg, raw(/* glsl */`
in vec3 position; in vec4 iP; in vec4 iO; uniform mat4 uViewProj, uView; uniform float uNow, uTime; uniform vec2 uWind; out vec2 vQ; out vec4 vA; out vec3 vW; flat out float vK; ${PLACE_GLSL}
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
void main() {
  int i = int(iP.x + 0.5); float life = iP.z, c = uTime / life + iP.y, age = fract(c) * life, id = floor(c) + iP.y * 64.0; Craft k = craftAt(i, uTime - age); float r1 = h1(id), r2 = h1(id + 3.7), r3 = h1(id + 9.1); float q = age / life; bool steam = iP.w < 0.5; float sz = iO.w;
  vec3 p = k.o + k.R * (iO.xyz * k.scale); p.y += sz * (steam ? 4.2 * (1.0 - exp(-age * 1.1)) + age * 0.55 : 2.2 * (1.0 - exp(-age * 0.9)) + age * 1.15); p.xz += uWind * age * (steam ? 0.9 : 1.5) * (0.6 + 0.4 * q) + (vec2(r1, r2) - 0.5) * age * 0.55 * sz; p += (k.R * vec3(0, 0, 1)) * (1.0 - exp(-age * 2.0)) * 1.6;
  float rad = sz * (steam ? 0.42 + 2.1 * pow(q, 0.62) : 0.50 + 3.0 * pow(q, 0.75)) * (0.8 + 0.5 * r3); float a = smoothstep(0.0, 0.05, q) * pow(1.0 - q, steam ? 1.5 : 1.25) * (steam ? 0.80 : 0.50); if (steam) a *= 0.45 + 0.55 * smoothstep(-0.2, 0.7, sin(k.dist * 1.5)); a *= step(0.0, k.edge) * step(k.birth + 0.002, uNow) * clamp(craftAt(i, uTime).edge + 0.3, 0.0, 1.0); /* smoke goes soon after its ship */ if (a < 0.004) { gl_Position = vec4(0, 0, -3, 1); vQ = vec2(0); vA = vec4(0); vW = vec3(0); vK = 0.0; return; }
  vec3 rt = vec3(uView[0][0], uView[1][0], uView[2][0]), up = vec3(uView[0][1], uView[1][1], uView[2][1]); vec2 o = vec2(position.x, position.y * 2.0 - 1.0); vQ = o; vW = p + (rt * o.x + up * o.y) * rad; vA = vec4(a, q, id, rad); vK = iP.w; gl_Position = uViewProj * vec4(vW, 1.0);
}`, NOISE + LIT + DEPTH + /* glsl */`
in vec2 vQ; in vec4 vA; in vec3 vW; flat in float vK; out vec4 o; uniform mat4 uView;
void main() {
  float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; float n = fbm(vQ * 1.7 + vA.z * 3.1 + vec2(0.0, -vA.y * 1.2), 4); float d = smoothstep(1.0, 0.15, r2 + n * 1.15); float a = d * vA.x * clearOf(vA.w * 0.6); if (a < 0.003) discard;
  vec3 rt = vec3(uView[0][0], uView[1][0], uView[2][0]), up = vec3(uView[0][1], uView[1][1], uView[2][1]), bk = vec3(uView[0][2], uView[1][2], uView[2][2]); vec3 N = normalize(rt * (vQ.x + n * 0.5) + up * (vQ.y + n * 0.3) + bk * sqrt(max(1.0 - r2, 0.05)));
  vec3 alb = vK < 0.5 ? vec3(0.90, 0.90, 0.91) : mix(vec3(0.10, 0.09, 0.085), vec3(0.34, 0.32, 0.31), vA.y); vec3 V = normalize(vW - uCamPos); float fw = pow(sat(dot(V, uKeyDir)), 6.0); vec3 L = uKeyCol / PI * (sat(dot(N, uKeyDir) * 0.6 + 0.4) * 0.95 + fw * 1.2 * (1.0 - d * 0.5)) + skyLight(normalize(N + vec3(0, 0.6, 0))) / PI * 1.1; L += vec3(1.0, 0.42, 0.12) * uNight * 0.05 * exp(-vA.y * 16.0);
  o = vec4(alb * L * a, a);
}`, { ...litUniforms(), ...common }, BLEND), 'craft.smoke');

  // ---------- contrails
  const jets = list.filter((i) => i.contrail); const cg = grid(2, 70), ca = attr(cg, 'iJ', jets.length * 2, 2);
  const trail = mesh(cg, raw(/* glsl */`
in vec3 position; in vec2 iJ; uniform mat4 uViewProj; uniform float uNow, uTime; uniform vec3 uCamPos; out vec3 vW; out vec4 vA; ${PLACE_GLSL}
void main() {
  int i = int(iJ.x + 0.5); Craft k = craftAt(i, uTime); vec4 a = inst(i, 0), d4 = inst(i, 4), e = inst(i, 5); float s = mod(a.y + a.z * uTime, d4.w), t = position.y, b = 46.0 + t * t * 5200.0; float sb = s - b; vec4 p0, q0, p1, q1; pathAt(int(a.x + 0.5), sb, e.x, e.y, p0, q0); pathAt(int(a.x + 0.5), sb + 20.0, e.x, e.y, p1, q1);
  vec3 f = normalize(p1.xyz - p0.xyz + vec3(1e-4, 0, 0)), x = normalize(cross(vec3(0, 1, 0), f)); vec3 p = p0.xyz + x * iJ.y * (7.0 + 9.0 * t) + vec3(0.0, 1.5 - 18.0 * t, 0.0); vec3 V = normalize(uCamPos - p); vec3 sd = normalize(cross(f, V)); float w = 1.1 + 26.0 * pow(t, 0.75); w = max(w, length(uCamPos - p) * 0.0007); vW = p + sd * position.x * w;
  float ok = step(0.0, sb) * step(sb, e.x) * step(k.birth, uNow) * smoothstep(d4.y + 4000.0, d4.y, s); vA = vec4(position.x, t, ok * min(1.0, (1.1 + 26.0 * pow(t, 0.75)) / w), sb); gl_Position = uViewProj * vec4(vW, 1.0);
}`, NOISE + LIT + DEPTH + /* glsl */`
in vec3 vW; in vec4 vA; out vec4 o; uniform vec3 uSunHigh;
void main() {
  float t = vA.y, n = fbm(vec2(vA.w / 60.0, vA.x * 1.2 + 3.0), 4), m = fbm(vec2(vA.w / 420.0, vA.x * 0.5 + 9.0), 3); float x = vA.x + n * 0.55 * t; float a = exp(-x * x * 3.4) * smoothstep(1.0, 0.75, abs(vA.x)) * mix(1.0, sat(0.62 + 1.6 * n + 1.1 * m), smoothstep(0.05, 0.5, t)) * pow(1.0 - t, 1.5) * smoothstep(0.0, 0.004, t) * vA.z * 0.80 * clearOf(30.0); if (a < 0.002) discard;
  float mu = dot(normalize(vW - uCamPos), uSunDir); vec3 L = uSunHigh / PI * (0.62 + 1.5 * pow(sat(mu), 5.0)) + skyLight(vec3(0, 1, 0)) / PI + uNightSky; o = vec4(vec3(0.92) * L * a, a);
}`, { ...litUniforms(), ...common }, BLEND), 'craft.contrail');

  // ---------- satellites: quiet points that cross the stars
  const SN = 9, sg = grid(1, 1), sa = attr(sg, 'iS', SN, 4), r = rng('sputnik'); for (let i = 0; i < SN; i++) sa.setXYZW(i, r.range(0, TAU), r.range(0.15, 1.25), r(), i); sg.instanceCount = SN;
  const sats = mesh(sg, raw(/* glsl */`
in vec3 position; in vec4 iS; uniform mat4 uViewProj; uniform vec3 uCamPos; uniform vec2 uRes; uniform float uTime, uNow, uNight; out vec2 vQ; out float vB;
void main() { float w = 0.030 + 0.022 * iS.z, a = uTime * w + iS.z * 40.0; vec3 X = vec3(cos(iS.x), 0.0, sin(iS.x)), Y = vec3(-sin(iS.x) * cos(iS.y), sin(iS.y), cos(iS.x) * cos(iS.y)); vec3 d = X * cos(a) + Y * sin(a); vec4 c = uViewProj * vec4(uCamPos + d * 40000.0, 1.0); vec2 q = vec2(position.x, position.y * 2.0 - 1.0); vQ = q; float px = max(1.7, uRes.y / 420.0);
  vB = uNight * smoothstep(0.05, 0.22, d.y) * step(0.915 + iS.w * 0.004, uNow) * (0.55 + 0.45 * iS.z + 2.4 * pow(max(0.0, cos(a * 3.0 + iS.x)), 90.0)) * (iS.w < 0.5 ? 0.6 + 0.8 * pow(max(0.0, cos(uTime * 1.7)), 6.0) : 1.0); gl_Position = c + vec4(q * px * 2.4 / uRes * 2.0 * c.w, 0.0, 0.0); if (vB < 0.002) gl_Position = vec4(0, 0, -3, 1); }`, `
in vec2 vQ; in float vB; out vec4 o; ` + DEPTH + /* glsl */`void main() { if (uHasDepth > 0.5 && texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r < 1.0) discard; float g = exp(-dot(vQ, vQ) * 5.0); o = vec4(vec3(1.0, 0.95, 0.86) * g * vB * 0.30, 0.0); }`, { ...share('uViewProj', 'uCamPos', 'uTime', 'uNow', 'uNight'), ...common }, BLEND), 'craft.satellites');

  // ---------- the rocket's fire: a long bright column under the bells
  const fg = grid(2, 40), fa = attr(fg, 'iF', 1, 1); fa.setX(0, 0); fg.instanceCount = 1;
  const rocket = list.find((i) => i.rocket); const flame = mesh(fg, raw(/* glsl */`
in vec3 position; in float iF; uniform mat4 uViewProj, uRocket; uniform vec3 uCamPos; uniform float uTime; uniform vec4 uThrust; out vec4 vA; out vec3 vW;
void main() { float t = position.y, L = uThrust.y; vec3 n = uRocket[3].xyz, e = -normalize(uRocket[1].xyz); vec3 p = n + e * (t * t * L - 1.0); vec3 V = normalize(uCamPos - p), s = normalize(cross(e, V)); float w = uThrust.z * (0.95 + 0.9 * smoothstep(0.0, 0.25, t) + uThrust.w * t * 3.5); p += s * position.x * w * (1.0 + 0.05 * sin(uTime * 50.0 + t * 30.0)); vA = vec4(position.x, t, t * t * L, uThrust.x); vW = p; gl_Position = uViewProj * vec4(p, 1.0); }`, NOISE + DEPTH + /* glsl */`
in vec4 vA; in vec3 vW; out vec4 o; uniform float uTime;
void main() { float n = fbm(vec2(vA.x * 2.2, vA.z / 9.0 - uTime * 9.0), 4); float x = abs(vA.x) * (1.0 + 0.4 * n); float core = exp(-x * x * 11.0) * exp(-vA.y * 3.2), body = exp(-x * x * 4.2) * pow(1.0 - vA.y, 1.4) * (0.75 + 0.6 * n); float dia = 0.75 + 0.25 * cos(vA.z * 0.33); vec3 c = vec3(1.0, 0.86, 0.60) * core * 34.0 * dia + vec3(1.0, 0.50, 0.14) * body * 9.0; float a = sat(core + body * 0.7) * vA.w * smoothstep(1.0, 0.8, abs(vA.x)) * clearOf(6.0); o = vec4(c * a, a * 0.7); }`, { ...share('uViewProj', 'uCamPos', 'uTime'), ...common, uThrust: { value: new THREE.Vector4() } }, BLEND), 'craft.flame');

  let lastMu = 9, other; return {
    group, plumes,
    update() { const mu = G.uSunDir.value.y; if (Math.abs(mu - lastMu) > 1e-4) { lastMu = mu; const T = sunTransmittance(mu + 0.028, 6), E = G.uSunE.value; uSunHigh.value.set(T[0] * E, T[1] * E, T[2] * E); } },
    select(fr, eye, shadow, now) {
      wake.visible = false; if (shadow) return; this.update(); let n = 0; for (const it of afloat) if (it.seen > 9) { const L = (it.m.len ?? it.r * 1.8) * it.scale; wa.setXYZW(n++, it.i, (it.m.beam ?? L * 0.12) * it.scale, L, it.m.wake ?? 0.8); } wake.visible = n > 0; wg.instanceCount = n; wa.needsUpdate = true;
      n = 0; for (const p of puffs) if (p.it.seen > 5 || (p.it.seen === 0 && near(p.it, eye, 130))) { pa.array.set(p.v.slice(0, 4), n * 4); po.array.set(p.v.slice(4), n * 4); n++; } puff.visible = n > 0; pg.instanceCount = n; pa.needsUpdate = po.needsUpdate = true;
      n = 0; for (const j of jets) if (now >= j.birth) for (const s of [1, -1]) ca.setXY(n++, j.i, s); trail.visible = n > 0; cg.instanceCount = n; ca.needsUpdate = true; sats.visible = G.uNight.value > 0.01 && now > 0.915;
      const f = rocket?.flight; const lit = f !== null && f !== undefined; if (lit && other === undefined) { let top = group; while (top.parent) top = top.parent; other = top.getObjectByName('rocket-flame') || null; } flame.visible = lit && !other?.visible; /* the fires have a finer flame: when theirs burns, this one is out */ if (flame.visible) { const on = Math.min(1, f / 1.6), h = table.uRocket.value.elements[13] - rocket.y; flame.material.uniforms.uThrust.value.set(on, (40 + 150 * smooth(0, 220, h)) * (0.3 + 0.7 * on), 5.2, smooth(1500, 9000, h)); }
    },
  };
  function near() { return false; }
}
