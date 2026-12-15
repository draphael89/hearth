// Thin helpers over three.js. The engine's own lights, fog and tone mapping are never used.
import * as THREE from 'three';
import { HEAD, FSV } from './glsl.js';
import { G } from './frame.js';

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const dummyCam = new THREE.Camera();

// A full-screen pass. Uniforms may be shared objects ({value}) so one write reaches every shader.
export class Pass {
  constructor(frag, uniforms = {}, opt = {}) {
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: FSV, fragmentShader: HEAD + frag, uniforms,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...opt,
    });
    this.mesh = new THREE.Mesh(tri, this.material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
  }
  get u() { return this.material.uniforms; }
  render(renderer, target = null) {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, dummyCam);
  }
}
export function target(w, h, opt = {}) {
  const t = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...opt,
  });
  for (const x of t.textures) { x.wrapS = x.wrapT = opt.wrap || THREE.ClampToEdgeWrapping; x.colorSpace = THREE.NoColorSpace; }
  return t;
}
const TABLE = '#define LATTICE\nprecision highp usampler2D;\n';
export const raw = (vs, fs, uniforms, opt = {}) => new THREE.RawShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\nprecision highp int;\nprecision highp sampler2D;\n' + vs, fragmentShader: HEAD + (fs.includes('G_NOISE') ? TABLE : '') + fs, uniforms: fs.includes('G_NOISE') ? { ...uniforms, uLattice: G.uLattice } : uniforms, ...opt,
});
export { THREE };
