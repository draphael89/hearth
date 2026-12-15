import * as THREE from 'three';
import { Pipeline } from './render/pipeline.js';
import { G } from './render/frame.js';
import { setLight, sunAt, dayHour } from './render/light.js';
import { Field, FIELD_EXTENT } from './world/field.js';
import { Terrain } from './world/terrain.js';
import { buildRim } from './world/rim.js';
import { buildWater, buildRimfall } from './world/water.js';
import { place, riverLevel } from './world/time.js';
import { PADS, SITE, SITES } from './world/sites.js';
import { Wonders } from './world/build.js';
import { Life } from './life/index.js';
import { buildEdge } from './world/edge.js';
import { Towns } from './world/towns.js';
import { Lights } from './world/lights.js';
import { Lives } from './world/lives.js';
import { HOUSES } from './wonders/index.js';
import { Path, LENGTH, indoors } from './film/path.js';
import { drawWords, drawPlace } from './film/overlay.js';
import { start } from './ui/ui.js';
import { Cues } from './film/cues.js';
import { postcard, tallest } from './world/postcard.js';
import { loadFonts } from './ui/fonts.js';
import { Kit, instance } from './arch/kit.js';
import { archMaterial } from './arch/materials.js';

const params = new URLSearchParams(location.search);
export async function boot() {
  const t0 = performance.now(); const canvas = document.getElementById('c'); const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false }); renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false;
  const pipe = new Pipeline(renderer, params.get('q') || 'high');
  const field = new Field(renderer, PADS); G.uField.value = field.tex; G.uMask.value = field.mask; G.uLandN.value = field.normal;
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; G.uPaint.value = blank; G.uGlow.value = blank;
  const terrain = new Terrain(); pipe.world.add(terrain.group); const rim = buildRim(field); pipe.world.add(rim); pipe.world.add(buildWater(field)); const fall = buildRimfall(field); pipe.fx.add(fall); const edge = buildEdge(field); pipe.world.add(edge.solid); pipe.fx.add(edge.fx); const only = params.get('only')?.split(','); const wonders = new Wonders(field, only); pipe.world.add(wonders.group);
  const towns = params.get('towns') === '0' ? null : new Towns(field, HOUSES.length ? HOUSES : PLAIN); if (towns) { pipe.world.add(towns.group); G.uPaint.value = towns.paint; }
  const lights = new Lights(renderer, [...wonders.lamps, ...(towns?.lamps || []), ...wonders.fires.map((f) => ({ ...f, power: 2.2 * Math.sqrt(f.size), color: 'fire' }))]); pipe.fx.add(lights.points);
  const lives = params.get('lives') === '0' ? null : new Lives(field, params.get('q') === 'low' ? 0.35 : 1); if (lives) pipe.fx.add(lives.points);
  const path = new Path(field);
  path.views = SITES.filter((q) => q.r || q.bridge).map((q) => ({ ...postcard(q, tallest(wonders, q.id), path.ground), r: q.r || 30 }));
  const life = new Life({ field, G, SITES, wonders, towns, occupied: towns?.occupied, blocked: (x, z, top) => path.blocked(x, z, top), place, quality: params.get('q') || 'high' }, pipe, params.get('life')?.split(','));
  if (params.has('houses')) houseRow(pipe, field, HOUSES, params.get('houses'));
  const eye = new THREE.Vector3(); const bulk = new THREE.Box3().setFromObject(edge.solid).getBoundingSphere(new THREE.Sphere()), spot3 = new THREE.Vector3(), cone = new THREE.Frustum(), cm = new THREE.Matrix4();
  pipe.onPass = (kind, cam, i, rad, ctr) => { G.uPass.value = kind === 'shadow' ? 1 : 0; /* the rock under the rim and the stones beyond it, only where they can be seen or can shade something */ rim.visible = !ctr || Math.hypot(ctr.x, ctr.z) + rad > 1740; if (ctr) { spot3.copy(bulk.center).applyMatrix4(cam.matrixWorldInverse); edge.solid.visible = Math.abs(spot3.x) - bulk.radius < rad && Math.abs(spot3.y) - bulk.radius < rad; } else edge.solid.visible = cone.setFromProjectionMatrix(cm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).intersectsSphere(bulk); terrain.select(cam, pipe.cam.position, kind); wonders.select(cam, pipe.cam.position, kind, G.uNow.value, rad); life.select(cam, pipe.cam.position, kind, G.uNow.value, rad); towns?.select(cam, pipe.cam.position, kind, G.uNow.value, rad); };
  const app = { indoors, place, dayHour, sunAt, postcard: (id) => { const q = SITES.find((z) => z.id === id); return postcard(q, tallest(wonders, id), path.ground); }, path, LENGTH, drawWords, drawPlace, placeF: place, pipe, field, wonders, lives, towns, lights, life, SITES, renderer, G, view: { pos: new THREE.Vector3(1500, 1350, 3300), look: new THREE.Vector3(0, -60, 200), fov: 42 }, light: { hour: 17 } };
  app.size = (w, h) => { renderer.setPixelRatio(1); renderer.setSize(w, h, false); pipe.resize(w, h); fall.material.uniforms.uDepthT.value = lights.points.material.uniforms.uDepthT.value = pipe.main.depthTexture; edge.un.uDepthT.value = pipe.main.depthTexture; if (lives) lives.u.uDepthT.value = pipe.main.depthTexture; };
  app.prepare = () => { life.update(G.uTime.value, G.uNow.value); lights.update(G.uNow.value); lives?.update(); const v = app.view; const g = field.height(v.pos.x, v.pos.z), hd = Math.hypot(v.pos.x, v.pos.z); const above = hd < 2050 ? Math.max(1, v.pos.y - g) : Math.max(5, Math.hypot(Math.max(0, hd - 2000), v.pos.y)); pipe.nearest = above * 0.6; pipe.setView(v, Math.min(40, Math.max(0.25, above * 0.03))); const L = app.light; pipe.look.sat = 1.15 * (L.sat ?? 1); if (L.el !== undefined) setLight(L.el, L.az ?? 2.4, L); else { const s = sunAt(L.hour); setLight(s.el, s.az, L); } };
  const spot = (a) => { const [x, z] = place(a.u, a.d || 0); const g = Math.max(field.height(x, z), field.water(x, z) ?? -99); return new THREE.Vector3(x, a.y ?? g + (a.h || 0), z); };
  // orbit a wonder: yaw 0 looks at its front, pitch in degrees, zoom 1 fits it
  app.orbit = (id, yaw = 30, pitch = 18, zoom = 1, o = {}) => { const s = SITE[id], it = wonders.items.filter((i) => i.site === s); const R = it.length ? Math.max(...it.map((i) => i.r - 12)) : Math.max(s.r, 20), c = it.length ? it[0].c.clone() : new THREE.Vector3(s.x, s.h + 8, s.z); if (o.lookY !== undefined) c.y = s.h + o.lookY; const a = s.yaw + (yaw * Math.PI) / 180, p = (pitch * Math.PI) / 180, fov = o.fov || 38, D = (R * 1.02) / Math.sin((fov * Math.PI) / 360) / zoom; const pos = c.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)).multiplyScalar(D)); pos.y = Math.max(pos.y, field.height(pos.x, pos.z) + 1.6); return { pos: pos.toArray(), look: c.toArray(), fov }; };
  app.setView = (v) => { app.view = { pos: v.at ? spot(v.at) : new THREE.Vector3(...v.pos), look: v.to ? spot(v.to) : new THREE.Vector3(...v.look), fov: v.fov }; G.uNow.value = v.now ?? 1; if (v.time !== undefined) G.uTime.value = v.time; if (lives) { lives.u.uLives.value = v.lives ?? 0; lives.u.uRise.value = v.rise ?? 0; } app.light = v.hour !== undefined ? { hour: v.hour } : { el: v.el ?? 12, az: v.az ?? 3.9, ...(v.light || {}) }; };
  app.cues = new Cues(app); let filming = false;
  app.film = (t) => { const v = path.at(t); const a = innerWidth / innerHeight; /* a tall screen sees as far to the sides as it can without bending the picture */ if (a < 1.3) v.fov = Math.min(74, 2 * Math.atan(Math.tan(v.fov * Math.PI / 360) * Math.min(1.8, 1.3 / a)) * 180 / Math.PI); app.setView(v); app.cues.at(t); filming = true; return v; };
  app.calm = () => { if (filming) { filming = false; app.cues.quiet(); } };
  app.shot = (n = 16) => { app.prepare(); pipe.still(n); return canvas.toDataURL('image/jpeg', 0.93); };
  const ndc = new THREE.Vector3();
  app.project = (x, y, z) => { ndc.set(x, y, z).applyMatrix4(G.uViewProj.value); const c = pipe.cam; const f = new THREE.Vector3().subVectors(app.view.look, app.view.pos), d = new THREE.Vector3(x, y, z).sub(app.view.pos); if (f.dot(d) <= 0) return null; return { x: (ndc.x * 0.5 + 0.5) * innerWidth, y: (0.5 - ndc.y * 0.5) * innerHeight }; };
  // is there a hill in the way?
  app.visible = (a, b) => { for (let i = 1; i < 24; i++) { const k = i / 24, x = a[0] + (b[0] - a[0]) * k, z = a[2] + (b[2] - a[2]) * k; if (Math.hypot(x, z) < 2000 && field.height(x, z) > a[1] + (b[1] - a[1]) * k + 1) return false; } return true; };
  // where on the land the mouse is
  app.ray = (nx, ny) => { const v = app.view, f = new THREE.Vector3().subVectors(v.look, v.pos).normalize(), rt = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(rt, f), t = Math.tan((v.fov * Math.PI) / 360), asp = innerWidth / innerHeight; const d = f.addScaledVector(rt, nx * t * asp).addScaledVector(up, ny * t).normalize(); let s = 2; const p = new THREE.Vector3(); for (let i = 0; i < 260; i++) { p.copy(v.pos).addScaledVector(d, s); const r = Math.hypot(p.x, p.z), g = r < 2050 ? Math.max(0, field.height(p.x, p.z)) : -400; if (p.y - g < 0.4) return r < 2050 ? p : null; s += Math.max(0.6, (p.y - g) * 0.45); if (s > 9000) return null; } return null; };
  app.live = () => { app.prepare(); pipe.live(); };
  app.bootMs = performance.now() - t0; app.counts = { houses: towns?.lots, lamps: lights.n, why: towns?.why, cells: towns?.cells.length, places: wonders.stats.length }; return app;
}
// Stand-ins until an era has its own homes.
const PLAIN = [{ id: 'cube', u0: 0, u1: 0.46, w: 9, d: 8, build(k) { k.mat('adobe', 0xc09a6c); k.box(8, 3.4, 7); k.box(3.6, 2.6, 3.4, { x: -1.5, y: 3.4 }); k.lamp(0, 2, 4, 1, 'fire'); } }, { id: 'gable', u0: 0.46, u1: 0.83, w: 10, d: 9, build(k) { k.mat('plaster', 0xe0d4ba); k.box(8.5, 5, 7); k.mat('tile', 0xa85c3c); k.gable(8.5, 7, 3, { y: 5, wall: { id: 6, c: [0.7, 0.64, 0.5], age: 0.4, v: 0, z: 0, w: 0 } }); k.lamp(0, 2, 4, 1, 'fire'); } }, { id: 'terrace', u0: 0.83, u1: 0.92, w: 10, d: 10, build(k) { k.mat('windows', 0x9c5a40, { v: 0.33, z: 1 }); k.box(9, 10, 9); k.mat('slate', 0x4a5058); k.hip(9, 9, 3, { y: 10 }); k.lamp(0, 3, 5); } }, { id: 'tower', u0: 0.92, u1: 1, w: 16, d: 16, build(k) { k.mat('curtain', 0x8aa4b4, { v: 0.4, electric: true }); k.box(14, 34, 14); k.lamp(0, 4, 8, 1, 'white'); } }, { id: 'flat', u0: 0.92, u1: 1, w: 14, d: 12, build(k) { k.mat('windows', 0xc9bba4, { v: 0.66, electric: true }); k.box(13, 13, 10); k.lamp(0, 3, 6, 1, 'white'); } }];
// For looking at ordinary houses: sets every design out in a row at Giza's level ground.  ?houses=1 or ?houses=id,id
function houseRow(pipe, field, list, which) { const s = SITE.giza; const L = which === '1' ? list : list.filter((h) => which.split(',').includes(h.id)); L.forEach((h, i) => { const k = new Kit(i + 5); h.build(k, k.r); const o = k.finish(); console.log('house', h.id, o.tris, 'tris'); const per = Math.ceil(Math.sqrt(L.length * 2)), cx = (i % per) - (per - 1) / 2, cz = Math.floor(i / per); const c = Math.cos(s.yaw), n = Math.sin(s.yaw), lx = cx * 17, lz = 20 - cz * 18; for (const g of [o.solid, o.detail]) if (g) { instance(g, [{ x: s.x + c * lx + n * lz, y: s.h, z: s.z - n * lx + c * lz, yaw: s.yaw, birth: 0, span: 0.01, seed: 0.3, lit: 0.7 }]); const m = new THREE.Mesh(g, archMaterial()); m.frustumCulled = false; pipe.world.add(m); } }); }
window.HEARTH_BOOT = boot();
// a busy machine can take the graphics card away, and everything worked out on it goes too: say so, and offer the way back
if (!params.has('harness')) document.getElementById('c').addEventListener('webglcontextlost', () => { document.body.insertAdjacentHTML('beforeend', '<div role="alert" style="position:fixed;inset:0;z-index:99;display:grid;place-content:center;justify-items:center;gap:20px;padding:24px;background:#05060ae6;text-align:center;color:#fff6e8;font:500 22px/1.4 Georgia,serif">This computer took its graphics card back for a moment, and the world went with it.<button style="font:inherit;font-size:19px;padding:14px 28px;border:0;border-radius:99px;background:#ffdfba;color:#20130a;cursor:pointer" onclick="location.reload()">Bring it back</button></div>'); document.body.lastElementChild.lastElementChild.focus(); });
window.HEARTH_BOOT.then(async (app) => { window.HEARTH = app; await loadFonts(); if (!params.has('harness')) await start(app); window.READY = true; }).catch((e) => { console.error(e.stack || e); window.FAILED = String(e.stack || e); document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;inset:auto 0 45% 0;margin:0 24px;text-align:center;color:#fff6e8;font:20px Georgia,serif">This world needs WebGL 2 and a graphics card that can keep up. Try it on a computer with a recent Chrome, Edge, Safari or Firefox.</p>'); });
