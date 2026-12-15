// Fire, which begins the story and ends it. Flames and their light, smoke, paper lanterns, fireworks, the ember that
// leads the camera, and the one flame big enough to leave the world. Everything is a function of uTime and the arguments
// given, never of the frame before, so frames may be rendered in any order and any number of times.
//
//   const F = HEARTH.life.parts.fires
//   F.emberPath((t) => Vector3)          the road of the ember for any time t (also a little before and after uTime); null forgets it
//   F.ember(position, velocity, power)   power 0..1; with a path set, position and velocity are ignored and may be null
//   F.celebrate(amount, time)            fireworks over the modern cities, 0..1; time defaults to uTime
//   F.plume(position, direction, power, { since, pad })   exhaust leaving `position` along `direction` (down, for a launch);
//                                        since = seconds the pad has been burning (else read from the height), pad = {x, y, z}
import * as THREE from 'three';
import { clamp, hash2, smooth, vnoise } from '../core/math.js';
import { U, depthProbe, prepareEye } from './fire-common.part.js';
import { Hearths } from './fire-flame.part.js';
import { Smoke, SMOKES } from './fire-smoke.part.js';
import { Lanterns } from './fire-lanterns.part.js';
import { Ember, Fireworks } from './fire-ember.part.js';
import { Rocket } from './fire-rocket.part.js';

export function create(ctx) {
  const { G, wonders, field, SITES } = ctx, site = (id) => SITES.find((s) => s.id === id), solid = new THREE.Group(), fx = new THREE.Group(); solid.name = 'fires-solid'; fx.name = 'fires-fx';
  const fires = wonders.fires.slice(), smokes = wonders.smokes.slice(); if (new URLSearchParams(location.search).has('firetest')) debugFires(fires, smokes, site);
  fires.forEach((f, i) => { f.seed = hash2(i, Math.round(f.x * 10), Math.round(f.z * 10)); });
  // a fire nobody gave a chimney to still has a breath of smoke over it
  for (const f of fires) if (f.size > 0.3 && !smokes.some((s) => Math.hypot(s.x - f.x, s.y - f.y, s.z - f.z) < 3 + f.size)) smokes.push({ x: f.x, y: f.y + f.size * 1.1, z: f.z, kind: 'hearth', size: f.size * 0.6, birth: f.birth });
  smokes.forEach((s, i) => { s.seed = hash2(i, Math.round(s.x * 10), Math.round(s.z * 10)); });
  const over = [['downtown', 1], ['megacity', 1], ['downtown', 1.5], ['opera', 2.2], ['megacity', 1.4]].map(([id, k]) => [site(id), k]).filter(([s]) => s).map(([s, k]) => ({ x: s.x, y: s.h, z: s.z, r: s.r * k }));
  const hearths = new Hearths(fires), smoke = new Smoke(smokes, field), lanterns = new Lanterns((site('dome')?.u ?? 0.9085) + 0.004), ember = new Ember(), shells = new Fireworks(over), rocket = new Rocket(site('saturn'), field);
  solid.add(depthProbe(), hearths.bed, lanterns.solid); fx.add(...smoke.fx, lanterns.glow, ...hearths.fx, ...shells.fx, ...rocket.fx, ...ember.fx);

  // A flame's light: never still, never strobing. Slow swell, the puffing of the column, and a quick shiver.
  const flicker = (f, t) => { const k = t / Math.sqrt(f.size), s = f.seed * 1000; return 1 + 0.30 * (vnoise(k * 1.1, s) - 0.5) + 0.34 * (vnoise(k * 3.1, s + 7) - 0.5) + 0.16 * (vnoise(k * 8.0, s + 13) - 0.5); };
  const light = (i, x, y, z, reach, r, g, b) => { G.uFires.value[i].set(x, y, z, reach); G.uFireCol.value[i].set(r, g, b); };
  // The eight lights: the rocket and the ember first, when they are burning, then the hearths whose pools of light are nearest.
  // The last of those fades as the next one draws level, so none ever pops.
  function lightUp(live, t) {
    let i = 0; const eye = U.uEye.value, r = rocket.light(t); if (r) light(i++, r.x, r.y, r.z, r.reach, r.e, r.e * 0.58, r.e * 0.26);
    if (ember.power > 0.001) { const h = ember.u.uHead.value, e = 0.10 * ember.power * ember.u.uPulse.value * eye; light(i++, h.x, h.y, h.z, 8, e, e * 0.40, e * 0.09); }
    const n = 8 - i, pools = live.map((f) => ({ f, key: f.d - f.size * 9 })).sort((a, b) => a.key - b.key), edge = pools[n] ? Math.max(pools[n].key, 1) : 1e9;
    for (const { f, key } of pools.slice(0, n)) { const s = f.size, k = t / Math.sqrt(s), q = f.seed * 1000, e = 0.20 * s * s * flicker(f, t) * f.grow * eye * clamp((edge - key) / (0.12 * edge + 1)), sway = (a, o) => (vnoise(k * a, q + o) - 0.5) * 0.14 * s; light(i++, f.x + sway(2.3, 3) + f.lx * s * 0.3, f.y + 0.5 * s + sway(2.0, 5), f.z + sway(2.6, 9) + f.lz * s * 0.3, 9 * s, e, e * 0.35, e * 0.07); }
    while (i < 8) light(i++, 0, -9999, 0, 0, 0, 0, 0);
  }
  function look(eye, now) {
    prepareEye(); const t = G.uTime.value, w = G.uWind.value, live = [];
    for (const f of fires) { if (now <= f.birth) continue; const gust = 0.10 + 0.16 * vnoise(t * 0.23, f.seed * 500); live.push({ x: f.x, y: f.y, z: f.z, size: f.size, seed: f.seed, d: Math.hypot(f.x - eye.x, f.y - eye.y, f.z - eye.z), grow: smooth(0, 0.002, now - f.birth), lx: w.x * gust, lz: w.y * gust }); }
    live.sort((a, b) => a.d - b.d); hearths.update(live); ember.update(t); shells.update(t); rocket.update(t, eye); lightUp(live, t);
  }
  return { solid, fx, list: fires,
    update(time, now) { look(G.uCamPos.value, now); },
    // update() runs before this frame's camera is known, so everything that depends on the eye is settled again here
    select(cam, eye, pass, now) { const main = pass === 'main'; hearths.bed.visible = main; lanterns.update(main, eye, now, G.uLamp.value); if (!main) return; look(eye, now); smoke.update(cam, eye, now, G.uWind.value, G.uRes.value.y); },
    celebrate(amount, time = null) { shells.amount = clamp(amount); shells.time = time; },
    emberPath(fn) { ember.fn = fn || null; },
    ember(position, velocity, power) { if (position) ember.pos.copy(position); if (velocity) ember.vel.copy(velocity); ember.power = clamp(power); },
    plume(position, direction, power, { since = null, pad = null } = {}) { if (position) rocket.pos.copy(position); if (direction) rocket.dir.copy(direction).normalize(); rocket.power = clamp(power); rocket.since = since; rocket.pad = pad; },
  };
}
// ?firetest: one fire where the first hearth will be, and one plume of every kind in a row at Giza.
function debugFires(fires, smokes, site) {
  const a = site('firstfire'), b = site('giza'); if (!fires.length) fires.push({ x: a.x, y: a.h + 0.05, z: a.z, size: 1.3, birth: 0 });
  Object.keys(SMOKES).forEach((kind, i) => smokes.push({ x: b.x + (i - 2) * 16, y: b.h + (kind === 'mill' ? 24 : 1), z: b.z, kind, size: 1, birth: 0 }));
}
