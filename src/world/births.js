// How many people have ever been born, and when. Births between benchmark years from the Population Reference
// Bureau (Kaneda & Haub, "How Many People Have Ever Lived on Earth?", November 2022). These are estimates with
// wide margins, above all for the first 190,000 years; between benchmarks we assume steady growth.
export const BENCH = [[-190000, 0, 2], [-50000, 7856100000, 2e6], [-8000, 1137789769, 5e6], [1, 46025332354, 3e8], [1200, 26591343000, 4.5e8], [1650, 12782002453, 5e8], [1750, 3171931513, 7.95e8], [1850, 4046240009, 1.265e9], [1900, 2900237856, 1.656e9], [1950, 3390198215, 2.499e9], [2000, 6064994884, 6.149e9], [2010, 1364003405, 6.986e9], [2022, 1690275115, 7.963e9]];
export const EVER = BENCH.reduce((s, b) => s + b[1], 0);          // 117,020,448,575
const cum = []; BENCH.reduce((s, b, i) => (cum[i] = s + b[1]), 0);
// share of an interval's births that have happened by fraction f of its years, for births growing with population
const part = (i, f) => { const g = Math.log(Math.max(BENCH[i][2], 1) / Math.max(BENCH[i - 1][2], 1)); return Math.abs(g) < 1e-6 ? f : (Math.exp(g * f) - 1) / (Math.exp(g) - 1); };
const unpart = (i, p) => { const g = Math.log(Math.max(BENCH[i][2], 1) / Math.max(BENCH[i - 1][2], 1)); return Math.abs(g) < 1e-6 ? p : Math.log(1 + p * (Math.exp(g) - 1)) / g; };
// people born before a year
export function bornBefore(year) { if (year <= BENCH[0][0]) return 0; for (let i = 1; i < BENCH.length; i++) if (year <= BENCH[i][0]) return cum[i - 1] + BENCH[i][1] * part(i, (year - BENCH[i - 1][0]) / (BENCH[i][0] - BENCH[i - 1][0])); return EVER + (year - 2022) * 1.36e8; }
// the year in which the n-th person was born
export function yearOfBirth(n) { for (let i = 1; i < BENCH.length; i++) if (n <= cum[i]) return BENCH[i - 1][0] + unpart(i, (n - cum[i - 1]) / BENCH[i][1]) * (BENCH[i][0] - BENCH[i - 1][0]); return 2022; }
