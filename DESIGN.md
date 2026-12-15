# HEARTH

All of human history on one disc, floating above the clouds. Read this before building anything.

## The idea
History is a spiral, not a pie. A river of time winds outward from the first fire, at the mountain in the middle,
to an edge that is still being built. `u` runs 0..1 along the river. Everything has a birth `u`, and one number,
`uNow`, says how far history has run. Things do not fade in: they are **built**, piece by piece, each piece arriving
glowing like an ember and cooling into stone. The whole film is one camera move following one ember, and one day.

What should make someone cry is not size. It is recognition: somebody like you sat by a fire, and everything here
was made by people like that, almost all of them unknown.

## The bar
- **Named at a glance.** Silhouette and proportion first. A stranger shown a bare picture must say the name.
- **As it was when it was new.** Painted, gilded, roofed, lived in. The pyramids have white casing and a gold tip. The
  Parthenon has colour. Not ruins (except the few that are about ruin).
- **True construction.** Metres, real storey heights, real counts (46 outer columns, 13 steps, 52 towers). People are
  1.75 m tall. If the real thing does not fit the site's level radius `r`, shrink the plan and the count, never the detail size.
- **Three sizes of detail**: the mass, the bays and openings, the trim. A flat wall bigger than 6 m is a failure.
- **Imperfect.** Small seeded variation, wear, a market stall, washing, a ladder left out.
- **It meets the ground.** Plinths, steps, paths, a courtyard, a garden, outbuildings. Nothing lands on grass like a toy.
- **It is inhabited.** Crowds doing what people did there. Trees. Animals. Lamps at night. Smoke.
- **Dignity.** Sacred, colonised or grieving places are treated with the care of someone whose family it was.

## Space
- y up, metres. A builder works at its own origin, on y = 0 (the level ground), **+z is the front and faces the river**,
  +x runs along the bank. Level ground is a disc of radius `site.r`; outside it the land is whatever it is: ask
  `site.ground(x, z)` (height relative to you) and `site.water(x, z)` (water level relative to you, or null).
- Bridges (`site.bridge`): +x runs **across** the river, +z points downstream, y = 0 is the water surface,
  `site.riverHalf` is half the water's width. Land abutments on `site.ground(x, 0)`.
- `site.toLocal(X, Z)` / `site.world(x, z)` convert; `site.place(u, d)` gives the world point beside the river.

## Writing a wonder
```js
export const builders = { colosseum(k, site) { ... } };       // key = id in src/world/sites.js
export const houses = [ { id: 'domus', u0: 0.46, u1: 0.59, w: 12, d: 10, build(k, r) { ... } } ];
```
Read the top comments and signatures in `src/arch/kit.js`; every primitive is there. The essentials:
- `k.mat(name, 0xcolour, { age 0..1, v, z, electric })`. Materials are true-to-scale patterns, from `MAT` in
  `src/arch/materials.js`: plain ashlar megalith rubble brick adobe plaster marble planks timber thatch tile glazed slate shingle copper
  steel gold curtain windows concrete asphalt cloth foliage rock lamp fire pool snow hide bronze panel reed paving turf stained.
  Colours are ordinary sRGB hex; keep them believable (stone 0x9..–0xd.., never pure white or pure hue). `windows`: v = 0 small, .33 sash,
  .66 strip, 1 tall; z > .75 makes the wall brick; they light at night by themselves. `lamp`/`fire`: z = brightness. `cloth`: z = flutter, v > .5 striped.
  `electric: true` from the 1880s on (changes the colour and steadiness of lit windows).
- Placing: `push pop move turn tilt scale at(x,y,z,ry,fn) ring(n,radius,fn)`.
- Solids stand on their own base: `box(w,h,d,{x,y,z,ry,taper})` `cyl` `cone` `lathe(profile)` `dome(r,h,{shape})` `sphere` `prism(poly,h)`
  `slab(outline,depth,{holes})` `tube` `beam(a,b,w)` `gable hip pyramid sweptRoof` `stairs column colonnade arcade rampart tower`, raw `mesh quad tri`.
- **Building order.** Each primitive is one piece; `k.piece(fn)` groups several into one. Pieces arrive in height order; `k.order(0..1)` overrides
  (null resets); `k.rise()` makes large bodies grow up from the ground. Break big masses into many pieces (courses, bays), because the
  audience will watch it being built. Check it with `--grow 0.5`.
- `k.fine(fn)`: small ornament, drawn only within about 500 m. Put most triangles here.
- Life: `k.crowd(x,y,z,n,radius,act,{face,dress})` act = stand walk sit kneel work carry dance cheer march ·
  `k.tree(kind,x,y,z,size)` kind = cypress palm oak pine cherry olive acacia baobab jungle bamboo poplar birch maple plane sapling shrub topiary ·
  `k.animal(kind,x,y,z,n,radius)` · `k.vehicle(kind,x,y,z,yaw)` (boats too; kinds below). Someone else draws them; say who stands where, what they do.
- Light: `k.lamp(x,y,z,power,'fire'|'warm'|'white'|'cool'|'neon')` `k.fire(x,y,z,size)` `k.smoke(x,y,z,'hearth'|'chimney'|'mill'|'steam'|'incense',size)`.
- `k.anchor(name,x,y,z)`: a spot the film camera may want.
- Use `k.r()` (seeded) for every random number; never Math.random.

**Budget per wonder**: solid up to 25k triangles, detail up to 45k. City districts may double that.
**Houses**: ordinary homes, instanced by the hundred. 3 to 5 per era, at most 260 triangles each, all in `solid`, footprint `w` × `d` with the
front door on +z, one `k.lamp`. They make the towns, so give them the era's true roofline, wall and colour.

## Looking at it
```
LANE=rivers node tools/shot.mjs --wonder stonehenge,ur --yaw 30,150 --pitch 14 --n 12 --w 1280 --h 720
```
`LANE` loads only your file so nobody else's half-written code can break you. Pictures go to `out/shots/<id>-<yaw>[tag].jpg`.
Options: `--zoom 2 --lookY 12 --fov 30` close up · `--sun noon|gold|dusk|night` · `--grow 0.5` half built · `--tag x`.
`--wonder giza --houses 1` sets out your house designs in a row. `zsh tools/sheet.sh out/x.jpg 2 a.jpg b.jpg ...` makes a contact sheet.
**Open every picture and look at it.** Compare with what you know of the real place; fix what a stranger would not recognise; look again.

## Living systems
`create(ctx)` returns `{ solid, fx, select(cam, eye, pass, now, shadowRadius), update(time, now) }`. `ctx = { field, G, SITES, wonders, place, quality }`.
`ctx.wonders.trees / crowds / animals / craft / fires / smokes / lamps` hold what the builders asked for, in world space, each with `birth` and `u`.
`solid` is drawn into the G-buffer and the shadow maps (material: `raw(VS, FS, uniforms)` with `NOISE + LIT + GOUT`, as in `src/arch/materials.js`;
`if (uPass > 0.5) return;` skips shading in the shadow pass). `fx` is blended afterwards (see `buildRimfall` in `src/world/water.js`).
Everything is instanced, animated in the vertex shader from `uTime`, hidden until its `birth`, and identical for the same time and seed (no state from
frame to frame: the film is rendered out of order).

Vehicle kinds: raft reedboat canoe trireme felucca longship dhow junk caravel galleon gondola barge sloop paddlesteamer steamer liner containership ·
chariot oxcart coach steamtrain tram car taxi truck bus tank bullettrain · balloon zeppelin biplane airliner helicopter.
Animal kinds: mammoth horse deer aurochs cow sheep goat camel elephant llama dog wildebeest giraffe lion zebra chicken pigeon gull crane whale dolphin.

## House rules
- Edit only the files your brief names. Do not commit, do not touch git, do not install anything, do not start other agents.
- The disk is nearly full: write nothing large, and keep pictures at 1280×720 or smaller.
- Plain JavaScript modules, no new dependencies, no network, no image or model files. Everything is made in code.
