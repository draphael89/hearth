// One take. The camera follows the river of time from the first fire to the last, and history is always being
// made just ahead of it. Written as a short table of keys, turned into one smooth curve.
import { SITE } from '../world/sites.js';
import { place } from '../world/time.js';
import { clamp, lerp, smooth } from '../core/math.js';

export const LENGTH = 330;
// where the camera is: [time, u, metres off the river, metres above the ground] or [time, 'xyz', x, y, z]
const EYE = [
  [0, 'xyz', -2320, -560, 1330], [8, 'xyz', -2200, -250, 1270], [14, 'xyz', -1990, 130, 1180], [19, 'xyz', -1120, 270, 800], [24, 'xyz', -240, 190, 470], [29, 'xyz', 60, 78, 285], [34, 'xyz', 98, 53.2, 228], [40, 'xyz', 101, 52.2, 224], [45, 'xyz', 84, 60, 246], [50, 'xyz', -30, 108, 372],
  [55, 0.062, 34, 70], [60, 0.092, -30, 34], [64, 0.110, -50, 26], [68, 0.128, -78, 20], [71, 0.141, -86, 18], [75, 0.163, 8, 34],
  [80, 0.190, 12, 44], [85, 0.212, 0, 52], [90, 0.234, -8, 46], [95, 0.262, 10, 42], [99, 0.285, 4, 40],
  [104, 0.310, 10, 48], [108, 0.328, 4, 46], [113, 0.350, 6, 56], [118, 0.371, 0, 70], [123, 0.393, 22, 84], [127, 0.414, 0, 62], [131, 0.437, 0, 60],
  [136, 0.460, 0, 58], [141, 0.480, -6, 66], [146, 0.503, 4, 70], [151, 0.530, 10, 76], [156, 0.556, 0, 84], [160, 0.578, -14, 84],
  [165, 0.596, 4, 72], [170, 0.616, 0, 66], [175, 0.636, 0, 68], [181, 0.663, 10, 78], [187, 0.688, 0, 70], [192, 0.708, -6, 78],
  [197, 0.731, 0, 92], [202, 0.750, 8, 86], [207, 0.773, 40, 84], [212, 0.793, 40, 78], [217, 0.806, 90, 52], [221, 0.815, 130, 34],
  [225, 0.825, 18, 36], [229, 0.837, 0, 42], [233, 0.848, 6, 52], [237, 0.860, 0, 46], [240, 0.869, 4, 62], [244, 0.879, 10, 82],
  [249, 0.887, -40, 50], [253, 0.8935, 50, 20], [257, 0.8985, 60, 14], [261, 0.9035, 0, 24], [266, 0.911, 0, 40],
  [270, 0.921, 0, 92], [275, 0.932, 4, 110], [281, 0.943, 0, 150], [286, 0.957, 10, 210], [290, 'xyz', -1180, 520, 1900], [295, 'xyz', -2150, 1250, 2300], [300, 'xyz', -2640, 1480, 2240], [306, 'xyz', -2660, 1120, 2140], [312, 'xyz', -2360, 560, 1940], [318, 'xyz', -1720, 130, 1560], [324, 'xyz', -1285, 22, 1235], [330, 'xyz', -1262, 14.4, 1214],
];
// what it looks at: the same, or a real place and a height above its ground
const LOOK = [
  [0, 'xyz', 0, -60, 300], [8, 'xyz', 0, -40, 260], [14, 'xyz', 0, 60, 120], [19, 'xyz', 0, 130, 40], [24, 'xyz', 80, 90, 160], [29, 'firstfire', 4], [34, 'firstfire', 1.6], [40, 'firstfire', 1.5], [45, 'firstfire', 3], [50, 0.075, 0, 20],
  [55, 0.094, 0, 8], [60, 0.116, -10, 6], [64, 'chauvet', 14], [68, 'chauvet', 8], [71, 0.170, -20, 14], [75, 'mammothhouse', 4],
  [80, 0.216, -30, 14], [85, 'gobekli', 6], [90, 'jericho', 8], [95, 'catalhoyuk', 6], [99, 0.300, 40, 12],
  [104, 'newgrange', 6], [108, 'stonehenge', 5], [113, 0.370, -20, 12], [118, 'giza', 24], [123, 'giza', 40], [127, 'karnak', 12], [131, 0.462, 30, 20],
  [136, 'babylon', 24], [141, 'persepolis', 14], [146, 'acropolis', 22], [151, 0.553, 20, 24], [156, 'colosseum', 20], [160, 'teotihuacan', 26],
  [165, 'hagiasophia', 26], [170, 'domeofrock', 18], [175, 'borobudur', 18], [181, 0.684, 40, 20], [187, 'angkor', 30], [192, 'carcassonne', 22],
  [197, 'machupicchu', 10], [202, 'forbiddencity', 16], [207, 'harbour', 14], [212, 'himeji', 24], [217, 'goree', 10], [221, 'goree', 5],
  [225, 0.838, -20, 16], [229, 0.850, -30, 22], [233, 'westminster', 40], [237, 'brooklynbridge', 34], [240, 'eiffel', 66], [244, 0.893, -50, 20],
  [249, 'trenches', 2], [253, 'poppies', 0], [257, 'poppies', 2], [261, 'dome', 16], [266, 'goldengate', 60],
  [270, 'goldengate', 84], [275, 'saturn', 60], [281, 'downtown', 80], [286, 'downtown', 60], [290, 'xyz', -300, 0, 900], [295, 'xyz', 0, -60, 120], [300, 'xyz', 120, 20, 0], [306, 'xyz', 260, 420, -60], [312, 'xyz', 100, 640, 60], [318, 'xyz', -600, 260, 640], [324, 'lastfire', 7], [330, 'lastfire', 3.4],
];
const FOV = [[0, 46], [14, 50], [29, 40], [36, 34], [42, 34], [50, 46], [64, 48], [80, 48], [118, 50], [160, 50], [192, 50], [222, 46], [244, 48], [256, 40], [266, 50], [281, 54], [294, 52], [300, 56], [312, 66], [320, 54], [330, 40]];
// how far history has run, and the height of the sun, its bearing from where we are looking, and the air
const NOW = [[0, 0], [22, 0.0115], [30, 0.0175], [44, 0.020], [50, 0.060], [60, 0.110], [64, 0.1345], [70, 0.160], [75, 0.1830], [85, 0.2285], [90, 0.2485], [95, 0.2690], [99, 0.300], [104, 0.323], [108, 0.342], [113, 0.370], [119, 0.398], [127, 0.430], [131, 0.452], [136, 0.4745], [141, 0.492], [146, 0.514], [151, 0.550], [156, 0.573], [160, 0.590], [165, 0.6085], [170, 0.630], [175, 0.650], [181, 0.678], [187, 0.696], [192, 0.718], [197, 0.738], [202, 0.758], [207, 0.784], [212, 0.806], [221, 0.823], [225, 0.837], [229, 0.8485], [233, 0.861], [237, 0.872], [240, 0.8815], [244, 0.888], [249, 0.895], [253, 0.902], [261, 0.9155], [266, 0.9235], [270, 0.932], [275, 0.944], [281, 0.957], [286, 0.968], [294, 0.976], [312, 0.984], [322, 0.994], [328, 1]];
const SUN = [[0, -15, 70], [50, -16, 60], [60, -11, 30], [73, -4, 22], [80, 2, 26], [87, 8, 32], [96, 14, 42], [112, 21, 54], [130, 29, 64], [145, 38, 74], [160, 40, 84], [176, 33, 96], [192, 22, 104], [206, 13, 70], [216, 8, 44], [224, 5.5, 26], [236, 2.4, 14], [243, 0.0, 10], [249, -4, 10], [258, -9, 30], [266, -13, 60], [294, -17, 70], [312, -16, 20], [319, -7, 6], [325, -1, 4], [330, 2.6, 4]];
const AIR = [[0, 1, 1], [60, 1, 1], [72, 1.4, 1], [82, 1.5, 1.35], [92, 1.25, 1.25], [104, 1.0, 1.05], [130, 0.8, 1], [190, 0.9, 1], [214, 1.3, 1], [236, 1.9, 1], [246, 2.6, 0.80], [257, 3.0, 0.66], [264, 1.8, 0.85], [272, 1.1, 1], [312, 1.0, 1], [322, 1.6, 1], [330, 1.5, 1]];
const LIVES = [[0, 0], [287, 0], [295, 1], [322, 1], [329, 0.35], [330, 0.3]], RISE = [[0, 0], [296, 0], [316, 1], [330, 1]];

// cubic Hermite through uneven keys, with slopes that never overshoot
function curve(keys, n) { const T = keys.map((k) => k[0]), out = []; for (let c = 0; c < n; c++) { const V = keys.map((k) => k[c + 1]), m = V.map((v, i) => { if (!i || i === V.length - 1) return 0; const a = (v - V[i - 1]) / (T[i] - T[i - 1]), b = (V[i + 1] - v) / (T[i + 1] - T[i]); return a * b <= 0 ? 0 : (3 * (T[i + 1] - T[i - 1])) / ((2 * T[i + 1] - T[i] - T[i - 1]) / a + (T[i + 1] + T[i] - 2 * T[i - 1]) / b); }); out.push({ V, m }); } return (t) => { let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], x = clamp((t - T[i]) / h), x2 = x * x, x3 = x2 * x; return out.map(({ V, m }) => (2 * x3 - 3 * x2 + 1) * V[i] + (x3 - 2 * x2 + x) * h * m[i] + (3 * x2 - 2 * x3) * V[i + 1] + (x3 - x2) * h * m[i + 1]); }; }
const DT = 0.1;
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
    this.fov = curve(FOV, 1); this.now = curve(NOW, 1); this.sun = curve(SUN, 2); this.air = curve(AIR, 2); this.lives = curve(LIVES, 1); this.rise = curve(RISE, 1);
    // the sun keeps its place in the frame, so follow the slow part of our heading
    const head = []; let last = null; for (let i = 0; i < N; i++) { let a = Math.atan2(this.look[i][2] - this.eye[i][2], this.look[i][0] - this.eye[i][0]); if (last !== null) { while (a - last > Math.PI) a -= 2 * Math.PI; while (a - last < -Math.PI) a += 2 * Math.PI; } last = a; head.push([a, 0, 0]); } this.head = gauss(head, 4.5);
  }
  at(t) {
    t = clamp(t, 0, LENGTH); const f = t / DT, i = Math.min(this.eye.length - 2, Math.floor(f)), k = f - i; const mix = (arr) => [0, 1, 2].map((c) => { const p0 = arr[Math.max(0, i - 1)][c], p1 = arr[i][c], p2 = arr[i + 1][c], p3 = arr[Math.min(arr.length - 1, i + 2)][c]; return p1 + 0.5 * k * (p2 - p0 + k * (2 * p0 - 5 * p1 + 4 * p2 - p3 + k * (3 * (p1 - p2) + p3 - p0))); });
    const [el, rel] = this.sun(t), [haze, ev] = this.air(t); const az = mix(this.head)[0] + (rel * Math.PI) / 180;
    return { t, pos: mix(this.eye), look: mix(this.look), fov: this.fov(t)[0], now: this.now(t)[0], el, az, light: { haze, ev }, lives: this.lives(t)[0], rise: this.rise(t)[0], time: t };
  }
}
