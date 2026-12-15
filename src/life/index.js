// The living systems. Each module exports create(ctx) -> { solid, fx, select(cam, eye, pass, now, shadowRadius), update(time, now) } (all optional).
import * as people from './people.js'; import * as animals from './animals.js'; import * as craft from './craft.js'; import * as forest from '../nature/forest.js'; import * as fires from '../fx/fires.js';
export class Life {
  constructor(ctx, pipe, only) { this.parts = {}; for (const [name, m] of Object.entries({ forest, people, animals, craft, fires })) { if (!m.create || (only && !only.includes(name))) continue; const t = performance.now(); const p = m.create(ctx); p.ms = performance.now() - t; if (p.solid) pipe.world.add(p.solid); if (p.fx) pipe.fx.add(p.fx); this.parts[name] = p; } this.list = Object.values(this.parts); }
  select(cam, eye, pass, now, rad) { for (const p of this.list) p.select?.(cam, eye, pass, now, rad); }
  update(time, now) { for (const p of this.list) p.update?.(time, now); }
}
