// The frame: every uniform that more than one shader reads. One object, shared by reference.
import * as THREE from 'three';
const V3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
// Slopes for the noise: one for every corner of a 512 by 512 square, the same numbers the shaders' own hash gives near the middle of the world.
function lattice() {
  const N = 512, mul = Math.imul, A = new Uint8Array(N * N * 2), K = 1664525; const hash = (a, b) => { let x = (mul(a, K) + 1013904223) | 0, y = (mul(b, K) + 1013904223) | 0; x = (x + mul(y, K)) | 0; y = (y + mul(x, K)) | 0; x ^= x >>> 16; y ^= y >>> 16; x = (x + mul(y, K)) | 0; y = (y + mul(x, K)) | 0; x ^= x >>> 16; return x >>> 0; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = (hash((i < 256 ? i : i - N) + 100000, (j < 256 ? j : j - N) + 100000) >>> 8) / 16777216 * 6.2831853, k = (j * N + i) * 2; A[k] = Math.round((Math.cos(a) * 0.5 + 0.5) * 255); A[k + 1] = Math.round((Math.sin(a) * 0.5 + 0.5) * 255); }
  const T = new Uint16Array(N * N * 4), at = (i, j) => { const k = ((j & 511) * N + (i & 511)) * 2; return A[k] | (A[k + 1] << 8); }; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) T.set([at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)], (j * N + i) * 4);
  const t = new THREE.DataTexture(T, N, N, THREE.RGBAIntegerFormat, THREE.UnsignedShortType); t.internalFormat = 'RGBA16UI'; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
export const G = {
  uLattice: { value: lattice() },
  uTime: { value: 0 }, uNow: { value: 1 }, uFrame: { value: 0 }, uRes: { value: new THREE.Vector2() },
  uCamPos: V3(), uView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() },
  uViewProj: { value: new THREE.Matrix4() }, uInvViewProj: { value: new THREE.Matrix4() }, uPrevViewProj: { value: new THREE.Matrix4() },
  uNear: { value: 1 }, uFar: { value: 60000 },
  uSunDir: V3(0, 1, 0), uMoonDir: V3(0, 1, 0), uKeyDir: V3(0, 1, 0), uKeyCol: V3(), uSunCol: V3(), uMoonCol: V3(),
  uSunE: { value: 20 }, uMie: { value: 1 }, uNight: { value: 0 }, uNightSky: V3(), uExposure: { value: 0.16 }, uHaze: { value: 1 }, uFill: { value: 1 },
  uTransmittance: { value: null }, uMultiScatter: { value: null }, uSkyView: { value: null }, uAmbient: { value: null },
  uShadow: { value: null }, uShadowMat: { value: [0, 1, 2, 3].map(() => new THREE.Matrix4()) }, uShadowSize: { value: new THREE.Vector4(1, 1, 1, 1) }, uShadowOn: { value: 1 },
  uField: { value: null }, uMask: { value: null }, uLandN: { value: null }, uPaint: { value: null }, uRim: { value: null }, uExtent: { value: 4300 },
  uGlow: { value: null }, uGlowAmt: { value: 0 }, uGlowTotal: V3(),
  uFires: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -9999, 0, 0)) }, uFireCol: { value: Array.from({ length: 8 }, () => new THREE.Vector3()) },
  uWind: { value: new THREE.Vector2(0.8, 0.6) }, uLamp: { value: 0 }, uPass: { value: 0 }, uFrontAmt: { value: 1 }, uHeart: { value: 1 }, uWhite: V3(1, 1, 1),
};
export const share = (...names) => Object.fromEntries((names.length ? names : Object.keys(G)).map((k) => [k, G[k]]));
