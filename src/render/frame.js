// The frame: every uniform that more than one shader reads. One object, shared by reference.
import * as THREE from 'three';
const V3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
export const G = {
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
