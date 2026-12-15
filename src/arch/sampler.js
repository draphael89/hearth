// Every primitive and material of the kit, set out on a field. node tools/shot.mjs --sampler
import { Kit } from './kit.js'; import { MAT } from './materials.js';
const TINT = { plain: 0xbbb5aa, ashlar: 0xd0bb92, megalith: 0xa39d90, rubble: 0xa89c86, brick: 0x9c5236, adobe: 0xb98a5c, plaster: 0xe9dfcb, marble: 0xeeeae0, planks: 0x8a6440, timber: 0x6b4a2e, thatch: 0xb59a5e, tile: 0xb5623c, glazed: 0xc9962c, slate: 0x55606b, shingle: 0x7a6248, copper: 0x9a5a3a, steel: 0x7d858c, gold: 0xe8b64c, curtain: 0x9fb8c8, windows: 0xcdbfa6, concrete: 0xb3aea4, asphalt: 0x3a3b3d, cloth: 0xb8322a, foliage: 0x3f5f28, rock: 0x8d7f6c, lamp: 0xffb060, fire: 0xff7a22, pool: 0x1a4038, snow: 0xf2f5f8, hide: 0x9a744c, bronze: 0xa8783c, panel: 0xf2f2ee, reed: 0xb8a468, paving: 0xb8ac98, turf: 0x4f7030, stained: 0xffffff };
export function sampler(k) {
  let i = 0; for (const n of Object.keys(MAT)) { const x = -66 + (i % 12) * 12, z = 34 - Math.floor(i / 12) * 14; k.mat(n, TINT[n] ?? 0xbbbbbb, { z: 0.5, v: 0.3 }); k.box(7, 7, 7, { x, z }); i++; }
  const row = -14; k.mat('marble', 0xeeeae0); ['doric', 'ionic', 'corinthian', 'lotus', 'plain'].forEach((o, j) => k.column(0.9, 9, { kind: o, x: -66 + j * 5, z: row }));
  k.mat('plaster', 0xeee6d6); ['round', 'onion', 'bulb', 'pointed', 'saucer'].forEach((s, j) => k.dome(3.4, s === 'round' ? 3.4 : s === 'saucer' ? 2 : 6, { shape: s, x: -40 + j * 9, z: row }));
  k.mat('ashlar', 0xd0bb92); ['round', 'pointed', 'horseshoe', 'ogee', 'flat'].forEach((s, j) => k.arcade(2, 4, 6, { kind: s, x: 8 + j * 10, z: row }));
  const wall = { id: MAT.plaster, c: [0.75, 0.7, 0.6], age: 0.3, v: 0, z: 0, w: 0 }; const r2 = -32;
  const house = (x, f) => { k.mat('plaster', 0xe9dfcb); k.box(10, 4, 7, { x, z: r2 }); f(x); };
  house(-60, (x) => { k.mat('tile', 0xb5623c); k.gable(10, 7, 3, { x, y: 4, z: r2, wall }); }); house(-42, (x) => { k.mat('slate', 0x55606b); k.hip(10, 7, 3, { x, y: 4, z: r2 }); }); house(-22, (x) => { k.mat('glazed', 0x44565e); k.sweptRoof(10, 7, 4, { x, y: 4, z: r2 }); }); house(-2, (x) => { k.mat('glazed', 0xc9962c); k.sweptRoof(10, 10, 5, { x, y: 4, z: r2, ridge: 0.05 }); });
  k.mat('ashlar', 0xb5a78c); k.tower(3, 14, { x: 14, z: r2 }); k.rampart([18, r2 - 4], [40, r2 + 4], 6, 2); k.stairs(8, 5, 8, 12, { x: 50, z: r2 }); k.sphere(3, { x: 62, z: r2 });
  const r3 = -50; k.mat('steel', 0x8a3a2a); k.tube([[-60, 0, r3], [-55, 8, r3], [-48, 2, r3 - 4], [-42, 6, r3]], 0.5); k.beam([-38, 0, r3], [-28, 9, r3], 0.8); k.prism([[-22, r3], [-14, r3 - 3], [-10, r3 + 4], [-18, r3 + 6]], 5, { taper: 0.7 }); k.pyramid(10, 7, { x: 2, z: r3 }); k.cone(4, 8, { x: 14, z: r3 });
  k.mat('plaster', 0xe9dfcb); k.slab([[20, 0], [40, 0], [40, 8], [30, 12], [20, 8]], 1, { z: r3, holes: [Kit.archPath(3, 5, { x: 25, y: 1, kind: 'pointed' }), Kit.archPath(3, 5, { x: 35, y: 1, kind: 'round' })] }); k.fire(50, 0, r3, 2); k.lamp(55, 4, r3, 2);
}
