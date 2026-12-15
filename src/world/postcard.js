// The one best view of every place. The cards fly to it, the forest keeps it clear, and the blind test is shot from it.
export const tallest = (wonders, id) => { let t = 0; for (const it of wonders.items) if (it.site.id === id) t = Math.max(t, it.c.y + (it.top ?? it.r * 0.55) - it.site.h); return t || 20; };
// a few places are better from another side: [turn in radians, pitch in degrees, how close]
const ASIDE = { petra: [0.10, 9, 0.62], raft: [0.30, 17, 0.75], newgrange: [0.40, 13, 1.15], abusimbel: [0.36, 10, 0.95], flyer: [0.95, 12, 0.8], opera: [0.30, 12, 1.0], giza: [0.62, 10, 1.5], viking: [0.48, 15, 0.8], firstfire: [0.48, 11, 0.27], lastfire: [0.48, 12, 0.45], yourhouse: [0.48, 14, 0.75], machupicchu: [0.5, 22, 1.0], mammothhouse: [0.48, 15, 0.72], eiffel: [-0.25, 8, 1.0], ironbridge: [0.75, 14, 0.85], brooklynbridge: [0.8, 12, 0.9], goldengate: [0.8, 12, 0.9], gobekli: [0.48, 22, 0.8], carnac: [0.48, 20, 0.9], trenches: [0.48, 20, 0.8], stelae: [0.62, 6.5, 0.42], lalibela: [0.48, 34, 0.9], terracotta: [0.48, 24, 0.85] };
// the Great Wall is a line, not a place: stand below it and look up. The painted cave is seen from inside, by its own fires
const inside = (s, x, y, z) => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); return [s.x + c * x + n * z, s.h + y, s.z - n * x + c * z]; };
const FROM = { greatwall: () => ({ eye: [-642, 80, 564], look: [-504, 93, 532] }), chauvet: (s) => ({ eye: inside(s, -2.5, 2.3, -0.6), look: inside(s, 2.9, 1.65, -4.4), hour: 2, still: true }), lastfire: (s) => ({ eye: [s.x + 3.4, s.h + 3.6, s.z - 15], look: [s.x - 0.6, s.h + 2.2, s.z], hour: 6.28 }) };
// and one belongs to the night
const HOUR = { firstfire: 4.4 };
export function postcard(s, tall, ground) {
  const F = FROM[s.id]?.(s); if (F) { const [dx, dy, dz] = F.eye.map((v, i) => v - F.look[i]), dist = Math.hypot(dx, dy, dz); return { pos: F.eye, look: F.look, at: F.look, hour: F.hour, still: F.still, fov: 44, yaw: Math.atan2(dx, dz), pitch: Math.asin(dy / dist) * 180 / Math.PI, dist, lift: F.look[1] - (ground ? ground(F.look[0], F.look[2]) : 0) }; }
  const [turn, pitch, near] = ASIDE[s.id] || [s.ridge ? 0.5 : 0.48, 15, 1]; const R = Math.max(s.r || 0, 24), lift = Math.min(tall * 0.42, 60), d = Math.max(R * 1.6, tall * 1.5, 46) * 1.15 * near, p = pitch * Math.PI / 180, yaw = s.yaw + turn;
  const look = [s.x, s.h + lift, s.z], pos = [s.x + Math.sin(yaw) * Math.cos(p) * d, s.h + lift + Math.sin(p) * d, s.z + Math.cos(yaw) * Math.cos(p) * d]; if (ground) pos[1] = Math.max(pos[1], ground(pos[0], pos[2]) + 3); return { pos, look, fov: 44, yaw, pitch, dist: d, lift, hour: HOUR[s.id] };
}
