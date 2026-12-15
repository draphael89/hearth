// Each file exports { builders: { siteId(kit, site) {...} }, houses: [ { id, u0, u1, w, d, build(kit, rng) } ] }. See DESIGN.md.
import * as dawn from './dawn.js'; import * as rivers from './rivers.js'; import * as marble from './marble.js'; import * as faith from './faith.js'; import * as faith2 from './faith2.js'; import * as oceans from './oceans.js'; import * as oceans2 from './oceans2.js'; import * as engine from './engine.js'; import * as engine2 from './engine2.js'; import * as storm from './storm.js'; import * as electric from './electric.js'; import * as city from './city.js';
const all = [dawn, rivers, marble, faith, faith2, oceans, oceans2, engine, engine2, storm, electric, city];
export const BUILDERS = Object.assign({}, ...all.map((m) => m.builders || {}));
export const HOUSES = all.flatMap((m) => m.houses || []);
