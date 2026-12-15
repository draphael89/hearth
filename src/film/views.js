// Composed views. pos/look in metres, or at:{u,d,h} on the spiral. now = how far history has run.
export const VIEWS = {
  hero: { pos: [2290, 1290, 2395], look: [20, -205, 90], fov: 46, now: 1, el: 7.8, az: -0.80, light: { haze: 0.35, ev: 1.58, gold: 1.22, fill: 1.6 } },
  low_hero: { pos: [2050, 900, 3000], look: [-60, -40, 60], fov: 46, now: 1, el: 5.4, az: -1.80, light: { haze: 0.3, ev: 1.44, gold: 1.35, fill: 1.8 } },
  heroB: { pos: [2350, 900, 2650], look: [0, -120, 60], fov: 46, now: 1, el: 9, az: 2.9 },
  heroC: { pos: [-1500, 1250, 3300], look: [0, -150, 120], fov: 44, now: 1, el: 13, az: 5.6 },
  falls: { pos: [2500, 60, 1500], look: [1500, -60, 900], fov: 46, now: 1, el: 14, az: 0.9 },
  edge: { pos: [-2300, 240, 1500], look: [-1200, -40, 800], fov: 48, now: 1, el: 12, az: 2.6 },
  top: { pos: [1, 5200, 1], look: [0, 0, 0], fov: 46, now: 1, el: 40, az: 3.9 },
  side: { pos: [-3600, 260, 1900], look: [0, -180, 0], fov: 44, now: 1, el: 7, az: 1.2 },
  night: { pos: [1700, 1500, 3150], look: [60, -160, 120], fov: 44, now: 1, el: -16, az: 3.9 },
  everyone: { pos: [1500, 1900, 3350], look: [60, 120, 60], fov: 52, now: 1, el: -17, az: 3.9, lives: 1, rise: 0 },
  rising: { pos: [1500, 1300, 3350], look: [60, 900, 60], fov: 62, now: 1, el: -17, az: 3.9, lives: 1, rise: 0.5 },
  milky: { pos: [1500, 500, 3350], look: [60, 1500, 60], fov: 70, now: 1, el: -17, az: 3.9, lives: 1, rise: 1 },
  low: { at: { u: 0.66, d: 60, h: 90 }, to: { u: 0.70, d: -20, h: 40 }, fov: 50, now: 1, el: 14, az: 3.9 },
  mountain: { at: { u: 0.12, d: 140, h: 120 }, look: [0, 170, 0], fov: 46, now: 1, el: 12, az: 3.9 },
};
