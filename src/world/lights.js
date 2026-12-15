// Every lamp on the disc, twice: as light falling on the ground round it, gathered into one map seen from
// above, and as a point that still glints when its window is far smaller than a pixel.
import * as THREE from 'three';
import { raw, target } from '../render/gl.js';
import { G, share } from '../render/frame.js';
import { NOISE } from '../render/glsl.js';

const COL = { fire: [1.0, 0.42, 0.11], warm: [1.0, 0.66, 0.33], white: [1.0, 0.86, 0.68], cool: [0.66, 0.82, 1.0], neon: [1.0, 0.25, 0.55] };
const MAP = 1024;
export class Lights {
  constructor(renderer, lamps) {
    this.r = renderer; lamps = lamps.slice().sort((a, b) => a.birth - b.birth); this.lamps = lamps; const n = this.n = lamps.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), aux = new Float32Array(n * 3); this.sum = new Float32Array((n + 1) * 3); let h = 1;
    const neon = [[1, 0.2, 0.45], [0.2, 0.75, 1], [0.95, 0.3, 1], [0.3, 1, 0.65], [1, 0.75, 0.2]];
    lamps.forEach((l, i) => { h = (h * 16807) % 2147483647; const rnd = h / 2147483647; const c = l.color === 'neon' ? neon[(rnd * 5) | 0] : COL[l.color] || COL.warm, p = l.power ?? 1; pos.set([l.x, l.y, l.z], i * 3); col.set([c[0] * p, c[1] * p, c[2] * p], i * 3); aux.set([l.birth, rnd, l.color === 'fire' ? 1 : 0], i * 3); for (let k = 0; k < 3; k++) this.sum[(i + 1) * 3 + k] = this.sum[i * 3 + k] + c[k] * p; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 3)); this.g = g; const add = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation };
    this.map = target(MAP, MAP, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const splat = raw(/* glsl */`in vec3 position, col, aux; uniform float uNow, uExtent; out vec3 vC; void main() { float on = smoothstep(0.0, 0.0012, uNow - aux.x); vC = col * on; gl_Position = on > 0.0 ? vec4(position.xz / uExtent * 2.0, 0.0, 1.0) : vec4(0.0, 0.0, -3.0, 1.0); gl_PointSize = 21.0; }`, /* glsl */`precision highp float; in vec3 vC; out vec4 o; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; float m = sqrt(r) * 44.0; o = vec4(vC * 13.0 / (9.0 + m * m) * (1.0 - r) * (1.0 - r), 1.0); }`, share('uNow', 'uExtent'), add);
    this.splat = new THREE.Points(g, splat); this.splat.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.splat); this.cam = new THREE.Camera(); G.uGlow.value = this.map.texture;
    const glint = raw(/* glsl */`in vec3 position, col, aux; uniform mat4 uViewProj; uniform vec3 uCamPos; uniform vec2 uRes; uniform float uNow, uTime, uLamp; uniform sampler2D uDepthT; out vec3 vC; out float vS;
void main() { float on = smoothstep(0.0, 0.0012, uNow - aux.x) * uLamp; float d = length(position - uCamPos); vec4 c = uViewProj * vec4(position, 1.0); float far_ = smoothstep(60.0, 420.0, d); vC = vec3(0); vS = 1.0; gl_Position = vec4(0.0, 0.0, -3.0, 1.0); gl_PointSize = 1.0; if (on * far_ <= 0.001 || c.w <= 0.0) return;
  vec2 uv = c.xy / c.w * 0.5 + 0.5; if (any(lessThan(uv, vec2(-0.01))) || any(greaterThan(uv, vec2(1.01)))) return; float tw = 1.0 - (0.22 + 0.2 * aux.z) * (0.5 + 0.5 * sin(uTime * (1.3 + 4.0 * aux.y) + aux.y * 90.0));
  float size = uRes.y * 1.1 * 1.6 / d; float px = max(size, 1.7); vC = col * on * far_ * tw * 0.42 * min(1.0, 1500.0 * 1500.0 / (d * d) + 0.12) * (uRes.y / 900.0); vS = px; gl_PointSize = px * 2.2; gl_Position = c; gl_Position.z -= 0.00002 * c.w; }`, NOISE + /* glsl */`in vec3 vC; in float vS; out vec4 o; uniform sampler2D uDepthT; void main() { if (texelFetch(uDepthT, ivec2(gl_FragCoord.xy), 0).r < gl_FragCoord.z - 2e-5) discard; vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; float core = exp(-r * 7.0) + 0.10 * (1.0 - r) * (1.0 - r); o = vec4(vC * core * 1.15, 0.0); }`, { ...share('uViewProj', 'uCamPos', 'uRes', 'uNow', 'uTime', 'uLamp'), uDepthT: { value: null } }, add);
    this.points = new THREE.Points(g, glint); this.points.frustumCulled = false; this.last = -1;
  }
  update(now) {
    let lo = 0, hi = this.n; while (lo < hi) { const m = (lo + hi) >> 1; if (this.lamps[m].birth < now) lo = m + 1; else hi = m; } const s = this.sum; G.uGlowTotal.value.set(s[lo * 3], s[lo * 3 + 1], s[lo * 3 + 2]).multiplyScalar(0.00045); this.g.setDrawRange(0, lo); this.points.visible = G.uLamp.value > 0.001 && lo > 0;
    if (Math.abs(now - this.last) > 1e-6) { this.last = now; const r = this.r; r.setRenderTarget(this.map); r.setClearColor(0, 0); r.clear(true, false, false); r.render(this.scene, this.cam); }
  }
}
