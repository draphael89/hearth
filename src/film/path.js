// One take. The camera follows the river of time from the first fire to the last, and history is always being
// made just ahead of it. Written as a short table of keys, turned into one smooth curve.
import { SITE, SITES } from '../world/sites.js';
import { place } from '../world/time.js';
import { clamp, lerp, smooth } from '../core/math.js';

export const LENGTH = 330;
// where the camera is: [time, u, metres off the river, metres above the ground] or [time, 'xyz', x, y, z]
const EYE = [
  [0, 'xyz', -2320, -560, 1330], [8, 'xyz', -2200, -250, 1270], [14, 'xyz', -1990, 130, 1180], [19, 'xyz', -1120, 270, 800], [24, 'xyz', -240, 190, 470], [29, 'xyz', 60, 78, 285], [34, 'xyz', 101.2, 51.8, 223], [38.5, 'xyz', 105.2, 49.5, 216.1], [42.5, 'xyz', 105.6, 49.3, 215.5], [46, 'xyz', 90, 57, 240], [50, 'xyz', -30, 108, 372],
  [55, 0.062, 34, 70], [60, 0.092, -30, 34], [64, 0.110, -50, 26], [68, 0.128, -78, 20], [71, 0.141, -86, 18], [75, 0.163, 8, 34],
  [80, 0.190, 12, 44], [85, 0.212, 0, 52], [90, 0.234, -8, 46], [95, 0.262, 10, 42], [99, 0.285, 4, 40],
  [104, 0.310, 10, 48], [108, 0.328, 4, 46], [113, 0.350, 6, 56], [118, 0.371, 0, 70], [123, 0.393, 22, 84], [127, 0.414, 0, 62], [131, 0.437, 0, 60],
  [136, 0.460, 0, 58], [141, 0.480, -6, 66], [146, 0.503, 4, 70], [151, 0.530, 10, 76], [156, 0.556, 0, 84], [160, 0.578, -14, 84],
  [165, 0.596, 4, 72], [170, 0.616, 0, 66], [175, 0.636, 0, 68], [181, 0.663, 10, 78], [187, 0.688, 0, 70], [191.5, 0.706, -14, 104],
  // up over the shoulder of the mountain, to look down into the city in the clouds
  [194, 0.7165, -44, 168], [196.4, 0.7250, -62, 176], [199, 0.7370, -24, 136], [202.4, 0.751, 8, 94], [207, 0.773, 40, 84], [212, 0.793, 40, 78],
  // out over the water, to see the door from the side nobody came back to
  [214.5, 0.8030, 150, 60], [216.5, 'xyz', 1668, 34, -352], [218.2, 'xyz', 1776, 17, -290], [220.2, 'xyz', 1800, 8.5, -212], [222.4, 'xyz', 1772, 22, -108], [225.8, 0.8285, 100, 34], [229, 0.837, 0, 42], [233, 0.848, 6, 52], [237, 0.860, 0, 46], [240, 0.869, 4, 62], [244, 0.879, 10, 82],
  [249, 0.887, -40, 50], [253, 0.8935, 50, 20], [257, 0.8985, 60, 14], [261, 0.9035, 0, 24], [266, 0.9095, 0, 44],
  // wait by the pad, watch it go, then race after it over the lit cities
  [270, 0.9130, -10, 66], [274, 0.9160, -34, 60], [278, 0.9180, -56, 46], [281.5, 0.9200, -50, 62], [284.5, 0.9300, 0, 150], [287.5, 0.946, 10, 260], [291, 'xyz', -1300, 620, 1960], [295.5, 'xyz', -2150, 1230, 2300], [300, 'xyz', -2640, 1480, 2240], [306, 'xyz', -2660, 1120, 2140], [312, 'xyz', -2360, 560, 1940],
];
// The last eighteen seconds are the shape of the world: one turn of a spiral, down from the sky to a fire at the edge,
// so that we end looking outward, past the last unfinished stones, at the morning.
{ const f = SITE.lastfire, A = { d: 1383, h: 555, y: 146 }, B = { d: 10.6, h: 1.75, y: 36 }; for (let t = 313.5; t <= 330; t += 1.5) { const x = (t - 312) / 18, e = smooth(0, 0.97, x), d = B.d * Math.pow(A.d / B.d, 1 - e), a = lerp(A.y, B.y, smooth(0.0, 1, x)) * Math.PI / 180; EYE.push([t, 'xyz', f.x + Math.cos(a) * d, f.h + B.h * Math.pow(A.h / B.h, 1 - e), f.z + Math.sin(a) * d]); } }
// what it looks at: the same, or a real place and a height above its ground
const LOOK = [
  [0, 'xyz', 0, -60, 300], [8, 'xyz', 0, -40, 260], [14, 'xyz', 0, 60, 120], [19, 'xyz', 0, 130, 40], [24, 'xyz', 80, 90, 160], [29, 'firstfire', 4], [34, 'firstfire', 1.6], [40, 'firstfire', 1.5], [45, 'firstfire', 3], [50, 0.075, 0, 20],
  [55, 0.094, 0, 8], [60, 0.116, -10, 6], [64, 'chauvet', 14], [68, 'chauvet', 8], [71, 0.170, -20, 14], [75, 'mammothhouse', 4],
  [80, 0.216, -30, 14], [85, 'gobekli', 6], [90, 'jericho', 8], [95, 'catalhoyuk', 6], [99, 0.300, 40, 12],
  [104, 'newgrange', 6], [108, 'stonehenge', 5], [113, 0.370, -20, 12], [118, 'giza', 24], [123, 'giza', 40], [127, 'karnak', 12], [131, 0.462, 30, 20],
  [136, 'babylon', 24], [141, 'persepolis', 14], [146, 'acropolis', 22], [151, 0.553, 20, 24], [156, 'colosseum', 20], [160, 'teotihuacan', 26],
  [165, 'hagiasophia', 26], [170, 'domeofrock', 18], [175, 'borobudur', 18], [181, 0.684, 40, 20], [187, 'angkor', 30], [191, 'carcassonne', 22],
  [193.6, 'machupicchu', 10], [196.4, 'machupicchu', 2], [198.8, 'forbiddencity', 12], [202, 'tenochtitlan', 14], [207, 'harbour', 14], [212, 'himeji', 24], [214, 'taj', 24], [216.2, 'goree', 8], [218, 'xyz', 1719, 10, -213], [221.8, 'xyz', 1719, 9.5, -213], [224.4, 'windmills', 12],
  [226, 0.840, -20, 16], [229, 0.850, -30, 22], [233, 'westminster', 40], [237, 'brooklynbridge', 34], [240, 'eiffel', 66], [244, 0.893, -50, 20],
  [249, 'trenches', 2], [253, 'poppies', 0], [257, 'poppies', 2], [261, 'dome', 16], [266, 'goldengate', 60],
  [270, 'goldengate', 60], [273.5, 'saturn', 44], [277, 'saturn', 34], [280.5, 'saturn', 52], [283.2, 'saturn', 150], [286, 'downtown', 110], [289, 'downtown', 30], [292, 'xyz', -300, 0, 900], [295, 'xyz', 0, -60, 120], [300, 'xyz', 120, 20, 0], [306, 'xyz', 260, 420, -60], [311, 'xyz', 100, 640, 60], [316, 'xyz', -700, 330, 720], [320.5, 'lastfire', 16], [325, 'lastfire', 4], [330, 'lastfire', 2.5],
];
// From the first stone circles to the last tower the camera is directed, not keyed: it looks at what is being made
// just ahead, favours the great ones, and turns away before it would be looking down on a roof.
// except for these, where the keys decide: from, held from, held until, until
const AIMED = [[191.6, 193.6, 197.0, 199.0], [213, 215.2, 223, 225]];
// Into the painted cave behind the ember: past the horses and the lions to the hands, and out again into the first light.
// In the cave's own metres: x along the cliff, y up, z out of the mouth. The ends are taken from the road outside.
const CAVE = { from: 60, to: 79,
  eye: [[61.5, 141, 19, -5], [63, 86, 13.5, 15], [64.2, 44, 8.6, 23], [65.2, 18, 5.0, 18], [66.1, 4.6, 2.7, 9], [66.9, 0.5, 2.0, 3.0], [67.7, -0.3, 1.75, -0.9], [68.6, 1.5, 1.6, -2.3], [69.6, 2.15, 1.55, -2.7], [70.4, 1.3, 1.7, -0.9], [71.1, -0.4, 2.2, 4.0], [71.9, -7, 6, 15], [73, -44, 19, 43], [74.2, -100, 28, 78], [75.6, -164, 29, 104]],
  look: [[62, 26, 6, 10], [63.5, 3, 6, 2], [65, 0, 3.2, 0], [66.1, -0.6, 2.2, -5], [67.0, -2.4, 1.9, -7.5], [67.7, 0.6, 1.8, -7.5], [68.5, 4.0, 1.55, -3.6], [69.8, 4.1, 1.5, -2.9], [70.5, 5, 2.2, 6], [71.1, -4, 4, 26], [72, -40, 8, 62], [73.2, -130, 8, 100], [75, -270, 0, 100]],
  ember: [[62.5, 62, 12, 16], [64, 16, 5.5, 12], [65.2, 2.5, 3.0, 5], [66.2, -0.8, 2.3, -2.5], [67.1, -2.2, 2.1, -6.2], [67.9, 0.8, 2.0, -5.8], [68.6, 2.9, 2.05, -4.1], [69.7, 3.1, 2.0, -3.7], [70.3, 1.6, 2.0, -0.5], [70.9, -1.0, 2.6, 7], [71.8, -16, 8, 26], [73.2, -80, 20, 70]] };
const DIRECTED = [79, 272], STAR = { gobekli: 2, jericho: 1.4, catalhoyuk: 2, stonehenge: 2.6, newgrange: 0.7, ur: 1.6, giza: 5, karnak: 1.8, abusimbel: 1.6, babylon: 2.2, persepolis: 1.2, acropolis: 4, terracotta: 1.8, alexandria: 1.5, colosseum: 4, petra: 1.6, teotihuacan: 2.4, hagiasophia: 4, domeofrock: 2.4, borobudur: 2, tikal: 1.6, angkor: 4, chartres: 2.6, carcassonne: 2, machupicchu: 3, forbiddencity: 3, tenochtitlan: 1.8, florence: 2, stbasil: 2.6, himeji: 3.4, taj: 4, goree: 3.5, windmills: 1.4, ironbridge: 1.2, mills: 1.6, westminster: 4, neuschwanstein: 1.6, brooklynbridge: 1.6, liberty: 2, eiffel: 5, sagrada: 1.6, flyer: 1.5, trenches: 3, poppies: 3, stelae: 1.5, dome: 3, goldengate: 2, saturn: 4, berlin: 1.4, opera: 2, downtown: 3, megacity: 2, piledwellings: 0.4, terraces: 0.2, horyuji: 1.4, samarra: 1.2 };
const TALL = { giza: 70, acropolis: 28, hagiasophia: 34, westminster: 52, eiffel: 120, saturn: 66, downtown: 110, megacity: 90, chartres: 48, himeji: 32, liberty: 50, taj: 42, stbasil: 34, goldengate: 70, brooklynbridge: 36, colosseum: 24, angkor: 34, ur: 20, samarra: 30, sagrada: 60, neuschwanstein: 70, machupicchu: 30, alexandria: 46, trenches: 2, poppies: 0, stelae: 2, goree: 6 };
const FOV = [[0, 46], [14, 50], [29, 40], [36, 36], [43, 37], [50, 46], [65, 50], [66.8, 60], [68.9, 46], [70, 48], [71.5, 56], [76, 49], [80, 48], [118, 50], [160, 50], [192, 50], [222, 46], [244, 48], [256, 40], [266, 50], [281, 54], [294, 52], [300, 56], [312, 66], [321, 54], [330, 47]];
// how far history has run, and the height of the sun, its bearing from where we are looking, and the air
const NOW = [[0, 0.0], [22, 0.0115], [29, 0.0208], [44, 0.0250], [50, 0.06], [60, 0.11], [62.6, 0.1355], [64.6, 0.1475], [70, 0.1500], [75, 0.183], [85, 0.2305], [90, 0.2533], [95, 0.2742], [99, 0.3052], [104, 0.3282], [108, 0.3472], [113, 0.3752], [119, 0.4032], [127, 0.4352], [131, 0.4572], [136, 0.4797], [141, 0.4972], [146, 0.5192], [151, 0.5552], [156, 0.5782], [160, 0.5952], [165, 0.6137], [170, 0.6352], [175, 0.6552], [181, 0.6832], [187, 0.7012], [191, 0.7200], [194.5, 0.7395], [197.5, 0.7480], [202, 0.7632], [207, 0.7892], [212, 0.8140], [216, 0.8222], [221, 0.8285], [225, 0.8422], [229, 0.8537], [233, 0.8662], [237, 0.8772], [240, 0.8867], [244, 0.8932], [249, 0.9002], [253, 0.9072], [261, 0.9207], [266, 0.9280], [270, 0.9330], [275, 0.9385], [281, 0.9440], [284, 0.9520], [288, 0.9690], [294, 0.976], [312, 0.984], [322, 0.994], [328, 1.0]];
const SUN = [[0, -15, 70], [50, -16, 60], [60, -11, 30], [73, -4, 22], [80, 2, 26], [87, 8, 32], [96, 14, 42], [112, 21, 54], [130, 33, 62], [145, 45, 70], [160, 50, 74], [176, 46, 76], [192, 37, 66], [204, 24, 56], [216, 9.5, 42], [224, 5.5, 26], [236, 3.0, 14], [243, 1.5, 12], [249, 0.4, 14], [253.5, -1.8, 18], [259, -8.5, 34], [266, -13, 60], [294, -17, 70], [308, -16, 20], [315, -7.5, 8], [319.5, -2.6, 5], [323, 0.4, 5], [326.5, 2.8, 5], [330, 5.0, 5]];
const AIR = [[0, 1, 1.15], [50, 1.1, 1.1], [58, 1.7, 1.6], [65.5, 2.1, 1.9], [67, 1.4, 0.40], [70, 1.4, 0.36], [71.6, 2.4, 3.6], [75, 2.4, 4.4], [79, 2.1, 2.3], [84, 1.9, 1.42], [92, 1.8, 1.25], [104, 1.7, 1.05], [130, 1.6, 1], [190, 1.6, 1], [213, 1.7, 1], [216.5, 2.6, 0.72], [221.5, 2.6, 0.72], [225, 1.9, 0.95], [236, 1.9, 1], [246, 1.9, 2.0], [251, 2.0, 2.1], [255, 2.0, 1.9], [258, 1.9, 1.5], [264, 1.7, 0.95], [272, 1.1, 1], [312, 1.0, 1], [319, 1.7, 1.5], [324, 1.8, 1.25], [330, 1.7, 1.1]];
// how much colour is left in the picture: it drains at the Door and over the graves, and comes back
const SAT = [[0, 1], [213, 1], [216.5, 0.62], [221.5, 0.62], [226, 1], [245, 1], [251, 0.80], [259, 0.80], [266, 1], [330, 1]];
const LIVES = [[0, 0], [287, 0], [295, 1], [322, 1], [329, 0.35], [330, 0.3]], RISE = [[0, 0], [296, 0], [303, 0.22], [311, 0.72], [318, 1], [330, 1]];

// cubic Hermite through uneven keys, with slopes that never overshoot
function curve(keys, n) { const T = keys.map((k) => k[0]), out = []; for (let c = 0; c < n; c++) { const V = keys.map((k) => k[c + 1]), m = V.map((v, i) => { if (!i || i === V.length - 1) return 0; const a = (v - V[i - 1]) / (T[i] - T[i - 1]), b = (V[i + 1] - v) / (T[i + 1] - T[i]); return a * b <= 0 ? 0 : (3 * (T[i + 1] - T[i - 1])) / ((2 * T[i + 1] - T[i] - T[i - 1]) / a + (T[i + 1] + T[i] - 2 * T[i - 1]) / b); }); out.push({ V, m }); } return (t) => { let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], x = clamp((t - T[i]) / h), x2 = x * x, x3 = x2 * x; return out.map(({ V, m }) => (2 * x3 - 3 * x2 + 1) * V[i] + (x3 - 2 * x2 + x) * h * m[i] + (3 * x2 - 2 * x3) * V[i + 1] + (x3 - x2) * h * m[i + 1]); }; }
const DT = 0.1;
// Share of the land in view that a hill keeps from the sun, 0..1.
export function shade(field, eye, look, el, az) { if (el < -1 || el > 60) return 0; const e = Math.max(el, 1.2) * Math.PI / 180, sx = Math.cos(az), sz = Math.sin(az), tan = Math.tan(e); const fx = look[0] - eye[0], fz = look[2] - eye[2], h = Math.atan2(fz, fx); let n = 0, s = 0; for (const a of [-0.45, -0.2, 0, 0.2, 0.45]) for (const d of [60, 130, 230, 360]) { const x = eye[0] + Math.cos(h + a) * d, z = eye[2] + Math.sin(h + a) * d; if (Math.hypot(x, z) > 1980) continue; const y = Math.max(0, field.height(x, z)) + 2; n++; for (let k = 18; k < 700; k *= 1.22) { if (field.height(x + sx * k, z + sz * k) > y + tan * k) { s++; break; } } } return n ? (s / n) * smooth(-1, 3, el) : 0; }
// The painted cave is dark but for its fires, and our eyes get used to the light we are in: 1 outside, less within.
export function indoors(pos) { const s = SITE.chauvet, c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = pos[0] - s.x, dz = pos[2] - s.z, x = c * dx - n * dz, z = n * dx + c * dz; return 1 - 0.62 * smooth(5.2, 3.8, Math.abs(x)) * smooth(5, -0.5, z) * smooth(-13, -11, z) * smooth(6, 4.5, pos[1] - s.h); }
export class Path {
  constructor(field) {
    const ground = (x, z) => Math.max(field.height(x, z), field.water(x, z) ?? -99); this.ground = ground; const N = Math.round(LENGTH / DT) + 1;
    const world = (k) => { if (k[1] === 'xyz') return [k[2], k[3], k[4]]; if (typeof k[1] === 'string') { const s = SITE[k[1]]; return [s.x, s.h + k[2], s.z]; } const [x, z] = place(k[1], k[2]); return [x, ground(x, z) + k[3], z]; };
    // between two keys on the river, follow the river; otherwise go straight
    const track = (keys) => { const pts = []; for (let i = 0; i < keys.length; i++) { const a = keys[i], b = keys[i + 1]; pts.push([a[0], ...world(a)]); if (b && typeof a[1] === 'number' && typeof b[1] === 'number') { const n = Math.max(2, Math.round((b[0] - a[0]) / 1.2)); for (let j = 1; j < n; j++) { const f = j / n; const [x, z] = place(lerp(a[1], b[1], f), lerp(a[2], b[2], smooth(0, 1, f))); const ya = world(a)[1], yb = world(b)[1]; pts.push([lerp(a[0], b[0], f), x, lerp(ya, yb, smooth(0, 1, f)), z]); } } } const c = curve(pts, 3); const raw = Array.from({ length: N }, (_, i) => c(i * DT)); return raw; };
    const gauss = (arr, sig) => { const R = Math.ceil(sig * 3 / DT), w = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-0.5 * (((i - R) * DT) / sig) ** 2)); return arr.map((_, i) => { const o = [0, 0, 0]; let s = 0; for (let j = -R; j <= R; j++) { const v = arr[clamp(i + j, 0, N - 1)], q = w[j + R]; s += q; for (let k = 0; k < 3; k++) o[k] += v[k] * q; } return o.map((v) => v / s); }); };
    this.eye = gauss(gauss(track(EYE), 0.8), 0.6); this.look = gauss(gauss(track(LOOK), 1.1), 0.8);
    // never closer to the ground than this
    for (let pass = 0; pass < 2; pass++) { const lift = this.eye.map((p, i) => { const t = i * DT; const min = t > 28 && t < 46 ? 1.5 : t > 318 ? 1.7 : t < 13 ? -999 : 8; return Math.max(0, ground(p[0], p[2]) + min - p[1]); }); const R = 12; this.eye = this.eye.map((p, i) => { let m = 0; for (let j = -R; j <= R; j++) m = Math.max(m, lift[clamp(i + j, 0, N - 1)] * smooth(R + 1, 0, Math.abs(j))); return [p[0], p[1] + m, p[2]]; }); this.eye = gauss(this.eye, 0.35); }
    { const nowAt = curve(NOW, 1), raw = this.look.map((p) => p.slice()); for (let i = Math.round(DIRECTED[0] / DT); i <= DIRECTED[1] / DT; i++) {
      const t = i * DT, e = this.eye[i], u = nowAt(t)[0], a = this.eye[Math.min(N - 1, i + 8)], b = this.eye[Math.max(0, i - 8)]; let hx = a[0] - b[0], hz = a[2] - b[2]; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      let uc = u; { let best = 1e9; for (let q = u - 0.03; q <= u + 0.03; q += 0.002) { const [x, z] = place(q, 0), d = Math.hypot(x - e[0], z - e[2]); if (d < best) { best = d; uc = q; } } } const [fx, fz] = place(uc + 0.024, 0); const D = [0, 0, 0]; const add = (x, y, z, w) => { const dx = x - e[0], dy = y - e[1], dz = z - e[2], l = Math.hypot(dx, dy, dz); D[0] += dx / l * w; D[1] += dy / l * w; D[2] += dz / l * w; }; add(fx, ground(fx, fz) + 16, fz, 0.8);
      for (const s of SITES) { if (!s.r && !s.bridge) continue; const dx = s.x - e[0], dz = s.z - e[2], d = Math.hypot(dx, dz), ah = (dx * hx + dz * hz) / d, r = Math.max(s.r || 0, 26); const w = (STAR[s.id] ?? 0.9) * smooth(400, 270, d) * smooth(r * 0.55 + 22, r * 0.55 + 66, d) * smooth(0.10, 0.55, ah) * smooth(s.u - 0.004, s.u + 0.006, u); if (w > 0.001) add(s.x, s.h + (TALL[s.id] ?? 16) * 0.5, s.z, w * w); }
      const l = Math.hypot(...D), k = smooth(DIRECTED[0], DIRECTED[0] + 2.5, t) * smooth(DIRECTED[1], DIRECTED[1] - 3, t) * AIMED.reduce((k, [a, b, c, d]) => k * (1 - smooth(a, b, t) * smooth(d, c, t)), 1); for (let c = 0; c < 3; c++) raw[i][c] = lerp(this.look[i][c], e[c] + D[c] / l * 180, k); } this.look = gauss(gauss(raw, 1.0), 0.7); }
    this.fov = curve(FOV, 1); this.now = curve(NOW, 1); this.sun = curve(SUN, 2); this.air = curve(AIR, 2); this.sat = curve(SAT, 1); this.lives = curve(LIVES, 1); this.rise = curve(RISE, 1);
    // the sun keeps its place in the frame, so follow the slow part of our heading
    const head = []; let last = null; for (let i = 0; i < N; i++) { let a = Math.atan2(this.look[i][2] - this.eye[i][2], this.look[i][0] - this.eye[i][0]); if (last !== null) { while (a - last > Math.PI) a -= 2 * Math.PI; while (a - last < -Math.PI) a += 2 * Math.PI; } last = a; head.push([a, 0, 0]); } this.head = gauss(head, 4.5); this.morning = head[N - 1][0] - 9 * Math.PI / 180;
    const s = SITE.chauvet, cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), out = (k) => [k[0], s.x + cs * k[1] + sn * k[3], s.h + k[2], s.z - sn * k[1] + cs * k[3]]; this.emberInside = curve(CAVE.ember.map(out), 3); this.emberSpan = [CAVE.ember[0][0], CAVE.ember[CAVE.ember.length - 1][0]]; this.outside = { eye: this.eye, look: this.look };
    const detour = (base, keys, sig) => { const at = (t) => [t, ...base[Math.round(t / DT)]], c = curve([at(CAVE.from - 1), at(CAVE.from), ...keys.map(out), at(CAVE.to), at(CAVE.to + 1)], 3), a = base.map((p, i) => (i * DT > CAVE.from && i * DT < CAVE.to ? c(i * DT) : p)), g = gauss(a, sig); return base.map((p, i) => { const t = i * DT, w = smooth(CAVE.from - 1, CAVE.from + 0.5, t) * smooth(CAVE.to + 1, CAVE.to - 0.5, t); return p.map((v, q) => lerp(v, g[i][q], w)); }); };
    this.eye = detour(this.eye, CAVE.eye, 0.22); this.look = detour(this.look, CAVE.look, 0.26);
    // the eye opens when we fly into the shadow of a hill, and closes again in the sun
    const sh = this.eye.map((p, i) => { if (i % 5) return null; const t = i * DT, [el, rel] = this.sun(t), az = this.head[i][0] + rel * Math.PI / 180; return [shade(field, p, this.look[i], el, az), 0, 0]; }); for (let i = 0; i < N; i++) sh[i] ||= sh[i - (i % 5)]; this.dim = gauss(sh, 1.6);
  }
  // Would something standing here, this tall, get in the way of the film?
  blocked(x, z, top = 12) {
    if (!this.cells) { const C = (this.cells = new Map()), put = (X, Y, Z, r) => { const k = `${Math.floor(X / 24)},${Math.floor(Z / 24)}`; if (!C.has(k)) C.set(k, []); C.get(k).push([X, Y, Z, r]); };
      for (const { pos: e, look: l, r } of this.views || []) { const d = Math.hypot(l[0] - e[0], l[1] - e[1], l[2] - e[2]); for (let k = 0; k < d - r * 0.75; k += 5) { const f = k / d; put(lerp(e[0], l[0], f), lerp(e[1], l[1], f) - k * 0.10, lerp(e[2], l[2], f), 3 + k * 0.16); } }
      for (let i = 130; i < this.eye.length; i += 2) { const t = i * DT, e = this.eye[i], l = this.look[i]; put(...e, 9); if ((t > 25 && t < 47) || (t > 63 && t < 72.5) || t > 321) { const d = Math.hypot(l[0] - e[0], l[1] - e[1], l[2] - e[2]); for (let k = 2; k < Math.min(d, 90); k += 3) { const f = k / d; put(lerp(e[0], l[0], f), lerp(e[1], l[1], f), lerp(e[2], l[2], f), 2.2 + k * 0.10); } } } }
    const g = this.ground(x, z), a = Math.floor(x / 24), b = Math.floor(z / 24); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) for (const p of this.cells.get(`${i},${j}`) || []) if (Math.hypot(p[0] - x, p[2] - z) < p[3] + top * 0.22 && p[1] < g + top + 3) return true; return false;
  }
  at(t) {
    t = clamp(t, 0, LENGTH); const f = t / DT, i = Math.min(this.eye.length - 2, Math.floor(f)), k = f - i; const mix = (arr) => [0, 1, 2].map((c) => { const p0 = arr[Math.max(0, i - 1)][c], p1 = arr[i][c], p2 = arr[i + 1][c], p3 = arr[Math.min(arr.length - 1, i + 2)][c]; return p1 + 0.5 * k * (p2 - p0 + k * (2 * p0 - 5 * p1 + 4 * p2 - p3 + k * (3 * (p1 - p2) + p3 - p0))); });
    const [el, rel] = this.sun(t), [haze, ev] = this.air(t); let az = mix(this.head)[0] + (rel * Math.PI) / 180; if (t > 284) { let d = this.morning - az; d = Math.atan2(Math.sin(d), Math.cos(d)); az += d * smooth(284, 300, t); }
    return { t, pos: mix(this.eye), look: mix(this.look), fov: this.fov(t)[0], now: this.now(t)[0], el, az, light: { haze, sat: this.sat(t)[0], ev: ev * (1 + 0.75 * this.dim[Math.round(f)][0]) }, lives: this.lives(t)[0], rise: this.rise(t)[0], time: t };
  }
}
