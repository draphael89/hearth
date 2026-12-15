// What happens when, besides the camera: the ember that leads us out of the first fire, the rocket, the fireworks,
// and the ember's way home. Everything is worked out from the film's own time, so any frame can be drawn alone.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math.js';
import { SITE } from '../world/sites.js';

const LIFT = 276.0, HASTE = 1.7;                 // the rocket, and how much faster than life it climbs
export class Cues {
  constructor(app) {
    this.app = app; const p = app.life.parts; this.fires = p.fires; this.craft = p.craft;
    const hearth = (id) => { const s = SITE[id]; let best = null, bd = 1e9; for (const f of app.wonders.fires) { const d = Math.hypot(f.x - s.x, f.z - s.z); if (d < bd) { bd = d; best = f; } } return best && bd < (s.r || 30) + 30 ? new THREE.Vector3(best.x, best.y + 0.5, best.z) : new THREE.Vector3(s.x, s.h + 0.6, s.z); };
    this.first = hearth('firstfire'); this.camp = hearth('mammothhouse'); this.last = hearth('lastfire');
  }
  // a point carried in front of the camera, a little below the middle of the picture
  ahead(t, far) {
    const v = this.app.path.at(t), e = new THREE.Vector3(...v.pos), f = new THREE.Vector3(...v.look).sub(e).normalize(), r = new THREE.Vector3(-f.z, 0, f.x).normalize();
    e.addScaledVector(f, far).addScaledVector(r, far * 0.16 * Math.sin(t * 0.47 + 1.2)); e.y += far * (-0.10 + 0.05 * Math.sin(t * 0.83)); e.y = Math.max(e.y, this.app.path.ground(e.x, e.z) + 2.2); return e;
  }
  ember(t) {
    if (t < 200) {
      const far = lerp(24, 40, smooth(46, 54, t)), out = smooth(43.5, 51, t), home = smooth(72.5, 77, t); const p = this.first.clone(); p.y += 3.4 * smooth(42.5, 46, t); p.x += 0.7 * Math.sin(t * 1.9) * smooth(43, 45, t); p.z += 0.7 * Math.cos(t * 1.9) * smooth(43, 45, t);
      if (out > 0) p.lerp(this.ahead(t, far), out); { const P = this.app.path, [a, b] = P.emberSpan, w = smooth(a - 1.5, a + 0.6, t) * smooth(b + 1.2, b - 0.8, t); if (w > 0) p.lerp(new THREE.Vector3(...P.emberInside(clamp(t, a, b))), w); } if (home > 0) { p.lerp(this.camp, home); p.y += 5 * Math.sin(home * Math.PI); } return p;
    }
    const home = smooth(318.5, 325.6, t), p = this.ahead(t, lerp(46, 30, home)); p.y += 26 * (1 - smooth(314, 320, t)); p.lerp(this.last, home); p.y += 3.5 * Math.sin(home * Math.PI); return p;
  }
  at(t) {
    const { fires, craft } = this; const power = t < 200 ? smooth(42.5, 44.5, t) * smooth(77.4, 76.2, t) : smooth(315, 317.5, t) * smooth(326.8, 325.4, t);
    if (fires) { fires.emberPath(power > 0 ? (q) => this.ember(q) : null); fires.ember(null, null, power); fires.celebrate(smooth(281, 286, t) * smooth(297, 293.5, t), t); }
    if (craft?.launch) this.rocket(t > LIFT && t < 322 ? (t - LIFT) * HASTE : null);
  }
  rocket(s) { const r = this.craft.launch(s); if (!this.fires) return r; if (s === null || !r) this.fires.plume(null, null, 0); else { const a = SITE.saturn; this.fires.plume(new THREE.Vector3(...r.nozzle), new THREE.Vector3(...r.exhaust), clamp(r.thrust), { since: s, pad: { x: a.x, y: a.h, z: a.z } }); } return r; }
  quiet() { this.fires?.emberPath(null); this.fires?.ember(null, null, 0); this.fires?.celebrate(0); if (this.craft?.launch) this.rocket(null); }
}
