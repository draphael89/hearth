// The one best view of every place. The cards fly to it, the forest keeps it clear, and the blind test is shot from it.
export const tallest = (wonders, id) => { let t = 0; for (const it of wonders.items) if (it.site.id === id) t = Math.max(t, it.c.y + (it.top ?? it.r * 0.55) - it.site.h); return t || 20; };
// a few places are better from another side: [turn in radians, pitch in degrees, how close]
const ASIDE = { giza: [0.62, 13, 1.12], viking: [0.48, 15, 0.8], firstfire: [0.48, 14, 0.42], lastfire: [0.48, 12, 0.45], yourhouse: [0.48, 14, 0.75], machupicchu: [0.5, 22, 1.0], mammothhouse: [0.48, 15, 0.72], eiffel: [0.48, 8, 1.0], ironbridge: [0.75, 14, 0.85], brooklynbridge: [0.8, 12, 0.9], goldengate: [0.8, 12, 0.9], gobekli: [0.48, 22, 0.8], carnac: [0.48, 20, 0.9], trenches: [0.48, 20, 0.8], stelae: [0.48, 14, 0.8], lalibela: [0.48, 34, 0.9], terracotta: [0.48, 24, 0.85] };
export function postcard(s, tall, ground) {
  const [turn, pitch, near] = ASIDE[s.id] || [s.ridge ? 0.5 : 0.48, 15, 1]; const R = Math.max(s.r || 0, 24), lift = Math.min(tall * 0.42, 60), d = Math.max(R * 1.6, tall * 1.5, 46) * 1.15 * near, p = pitch * Math.PI / 180, yaw = s.yaw + turn;
  const look = [s.x, s.h + lift, s.z], pos = [s.x + Math.sin(yaw) * Math.cos(p) * d, s.h + lift + Math.sin(p) * d, s.z + Math.cos(yaw) * Math.cos(p) * d]; if (ground) pos[1] = Math.max(pos[1], ground(pos[0], pos[2]) + 3); return { pos, look, fov: 44, yaw, pitch, dist: d, lift };
}
