// Turns sites into meshes, and hands every lamp, fire and chimney to the systems that light them.
import * as THREE from 'three';
import { Kit, instance, lodCount } from '../arch/kit.js';
import { archMaterial } from '../arch/materials.js';
import { SITES } from './sites.js';
import { BUILDERS } from '../wonders/index.js';
import { riverLevel, riverWidth, place } from './time.js';
import { hashStr } from '../core/math.js';
import { sampler } from '../arch/sampler.js';

export class Wonders {
  constructor(field, only) {
    this.group = new THREE.Group(); this.items = []; this.lamps = []; this.fires = []; this.smokes = []; this.trees = []; this.crowds = []; this.animals = []; this.craft = []; this.anchors = {}; this.stats = [];
    const mat = archMaterial();
    for (const s of SITES) {
      const fn = only?.[0] === 'sampler' ? (s.id === 'giza' ? sampler : null) : BUILDERS[s.id]; if (!fn || (only && only[0] !== 'sampler' && !only.includes(s.id))) continue; const t0 = performance.now(); const k = new Kit(hashStr(s.id));
      const y = s.bridge || s.r === 0 ? riverLevel(s.u) : s.h; const c = Math.cos(s.yaw), sn = Math.sin(s.yaw); const world = (x, z) => [s.x + c * x + sn * z, s.z - sn * x + c * z];
      // what a builder may ask about its site
      const ctx = { ...s, y, riverHalf: riverWidth(s.u), ground: (x, z) => { const w = world(x, z); return field.height(w[0], w[1]) - y; }, water: (x, z) => { const w = world(x, z); const v = field.water(w[0], w[1]); return v === null ? null : v - y; }, field, world, toLocal: (X, Z) => { const dx = X - s.x, dz = Z - s.z; return [c * dx - sn * dz, sn * dx + c * dz]; }, place };
      try { fn(k, ctx); } catch (e) { console.error(`builder ${s.id} error: ${e.stack || e}`); continue; } const out = k.finish(); const seed = (hashStr(s.id) % 1000) / 1000, span = s.span ?? 0.011, birth = s.u - 0.004;
      for (const part of ['solid', 'detail']) { const g = out[part]; if (!g) continue; instance(g, [{ x: s.x, y, z: s.z, yaw: s.yaw, birth, span, seed, lit: s.lit ?? 0.6 }]); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = s.id; this.group.add(m); const b = g.boundingSphere, w = world(b.center.x, b.center.z); this.items.push({ mesh: m, c: new THREE.Vector3(w[0], y + b.center.y, w[1]), r: b.radius + 12, fine: part === 'detail', birth, site: s }); }
      const put = (p) => { const w = world(p.x, p.z); return { ...p, x: w[0], y: y + p.y, z: w[1], birth: birth + span, site: s.id }; }; this.lamps.push(...out.lamps.map(put)); this.fires.push(...out.fires.map(put)); this.smokes.push(...out.smokes.map(put)); for (const n of ['trees', 'crowds', 'animals', 'craft']) this[n].push(...out[n].map((p) => { const q = put(p); if (q.yaw !== undefined) q.yaw += s.yaw; if (q.face !== undefined) q.face += s.yaw; q.u = s.u; return q; })); for (const [n, a] of Object.entries(out.anchors)) { const w = world(a[0], a[2]); this.anchors[`${s.id}.${n}`] = new THREE.Vector3(w[0], y + a[1], w[1]); } s.height = out.height; this.stats.push([s.id, out.tris | 0, (performance.now() - t0) | 0]);
    }
    this.frustum = new THREE.Frustum(); this.sphere = new THREE.Sphere();
  }
  select(cam, eye, pass, now, shadowRadius) { this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const i of this.items) { this.sphere.center.copy(i.c); this.sphere.radius = i.r; const d = eye.distanceTo(i.c) - i.r; i.mesh.visible = now > i.birth && this.frustum.intersectsSphere(this.sphere) && (!i.fine || (d < 900 && !(pass === 'shadow' && shadowRadius > 400))); if (i.mesh.visible) i.mesh.geometry.setDrawRange(0, lodCount(i.mesh.geometry, Math.max(d * 0.0016, pass === 'shadow' ? shadowRadius * 0.0016 : 0))); } }
}
