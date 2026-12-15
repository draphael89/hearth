// One lighting function for every surface. It returns direct light and sky light apart, so the
// composite can apply ambient occlusion to the sky light only.
import { MEDIUM, SKYVIEW } from './sky.js';
import { share } from './frame.js';

export const GOUT = /* glsl */`
layout(location = 0) out vec4 oDirect;
layout(location = 1) out vec4 oAmbient;   // a = mirror strength, resolved in the composite
layout(location = 2) out vec4 oNormal;    // octahedral normal, roughness, flag
vec2 oct(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); vec2 e = n.y >= 0.0 ? n.xz : (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0); return e * 0.5 + 0.5; }
void emitG(vec3 wp, Surf s, float ground) { vec3 d, a; shade(wp, s, ground, d, a); oDirect = vec4(d, 1.0); oAmbient = vec4(a, s.mirror); oNormal = vec4(oct(s.n), s.rough, s.flag); }
`;
export const LIT = MEDIUM + SKYVIEW + /* glsl */`
uniform sampler2DShadow uShadow; uniform mat4 uShadowMat[4]; uniform vec4 uShadowSize; uniform float uShadowOn;
uniform sampler2D uAmbient, uGlow; uniform vec3 uKeyDir, uKeyCol, uNightSky, uCamPos; uniform float uSunE, uGlowAmt, uExtent, uFrame, uTime, uNow, uNight, uFill;
uniform vec4 uFires[8]; uniform vec3 uFireCol[8];
// the last ice age, on this disc's clock: in by about 90,000 years ago, deepest near 20,000 BCE, gone by 9,000 BCE
float iceAge() { return smoothstep(0.048, 0.090, uNow) * (1.0 - smoothstep(0.172, 0.222, uNow)); }
const vec2 PD[8] = vec2[8](vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621), vec2(0.962, -0.195), vec2(0.473, -0.480), vec2(0.519, 0.767), vec2(0.185, -0.893));
float shadowAt(vec3 wp, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  for (int i = 0; i < 4; i++) {
    float tex = uShadowSize[i]; vec3 q = (uShadowMat[i] * vec4(wp + n * tex * 1.6, 1.0)).xyz; float m = 5.0 / 2048.0;
    if (any(lessThan(q.xy, vec2(m))) || any(greaterThan(q.xy, vec2(1.0 - m))) || q.z > 1.0) continue;
    float a = ign(gl_FragCoord.xy, uFrame) * 6.2831853; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a)); float s = 0.0; vec2 o = vec2(i & 1, i >> 1) * 0.5;
    float rad = max(1.5, (i == 0 ? 0.10 : 0.16) / tex) / 2048.0; rad = min(rad, 4.0 / 2048.0);
    for (int k = 0; k < 8; k++) s += texture(uShadow, vec3((q.xy + r * PD[k] * rad) * 0.5 + o, q.z - 0.00012)); return s / 8.0;
  }
  return 1.0;
}
vec3 skyLight(vec3 n) {
  vec3 up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb, to = texelFetch(uAmbient, ivec2(1, 0), 0).rgb, aw = texelFetch(uAmbient, ivec2(2, 0), 0).rgb, dn = texelFetch(uAmbient, ivec2(3, 0), 0).rgb;
  vec2 s = normalize(uSunDir.xz + vec2(1e-5, 0.0)); vec3 side = mix(aw, to, dot(n.xz, s) * 0.5 + 0.5); vec3 irr = n.y > 0.0 ? mix(side, up, n.y) : mix(side, dn, -n.y);
  return irr * uSunE + uNightSky * PI * (0.75 + 0.35 * n.y);
}
struct Surf { vec3 albedo, n, emit; float rough, spec, metal, ao, trans, mirror, flag; };
Surf surf(vec3 a, vec3 n) { return Surf(a, n, vec3(0), 0.9, 0.04, 0.0, 1.0, 0.0, 0.0, 0.0); }
// Light from lamps, windows and fires, gathered into one map seen from above.
vec3 townGlow(vec3 wp, vec3 n, float ground) { vec4 g = textureLod(uGlow, wp.xz / uExtent + 0.5, 0.0); return g.rgb * uGlowAmt * exp(-max(wp.y - ground, 0.0) / 26.0) * (0.65 - 0.35 * n.y * 0.4); }
void shade(vec3 wp, Surf s, float ground, out vec3 direct, out vec3 ambient) {
  vec3 V = normalize(uCamPos - wp); float nl = dot(s.n, uKeyDir); float sh = nl > 0.0 || s.trans > 0.0 ? shadowAt(wp, s.n) : 0.0;
  vec3 dif = s.albedo * (1.0 - s.metal); // by moonlight the eye loses colour and keeps a little blue; lamps and fires below still show true colour
  vec3 dim = mix(dif, dot(dif, vec3(0.26, 0.62, 0.12)) * vec3(0.80, 0.94, 1.30), 0.68 * uNight); direct = dim / PI * uKeyCol * max(nl, 0.0) * sh;
  if (s.trans > 0.0) { float b = sat(dot(-V, uKeyDir)); direct += dif / PI * uKeyCol * sh * s.trans * (sat(-nl) * 0.55 + 0.35 + pow(b, 5.0) * 1.1) * vec3(1.05, 1.15, 0.55); }
  vec3 H = normalize(V + uKeyDir); float nh = sat(dot(s.n, H)), a = max(s.rough * s.rough, 0.004), a2 = a * a, dn = nh * nh * (a2 - 1.0) + 1.0; float D = a2 / (PI * dn * dn), vh = sat(dot(V, H)); vec3 F0 = mix(vec3(s.spec), s.albedo, s.metal); vec3 F = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
  direct += min(D * 0.25 / max(0.1, vh * vh * (s.rough + 0.5)), 60.0) * F * uKeyCol * max(nl, 0.0) * sh;
  for (int i = 0; i < 8; i++) { vec4 f = uFires[i]; if (f.w <= 0.0) continue; vec3 L = f.xyz - wp; float d2 = dot(L, L); if (d2 > f.w * f.w) continue; vec3 l = L / sqrt(d2 + 1e-4); float w = 1.0 - d2 / (f.w * f.w); direct += dif / PI * uFireCol[i] * max(dot(s.n, l) * 0.8 + 0.2, 0.0) / (d2 + 1.2) * w * w; }
  direct += dif / PI * townGlow(wp, s.n, ground) + s.emit;
  vec3 sky = skyLight(s.n); sky = mix(vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))), sky, mix(0.74, 1.0, uNight)); // shade takes colour from the ground around it, not only from the sky
  ambient = dim / PI * (sky * mix(1.62, 1.28, uNight) * uFill + uKeyCol * max(uKeyDir.y, 0.0) * vec3(0.070, 0.064, 0.050) * (1.0 - 0.6 * s.n.y)) * s.ao;
  if (s.metal > 0.0) { vec3 R = reflect(-V, s.n); R.y = abs(R.y); ambient += s.albedo * s.metal * (skyRadiance(normalize(R + s.n * s.rough), wp.y) * uSunE + uNightSky) * s.ao; }
}
`;
export const litUniforms = () => share('uMie', 'uSkyView', 'uSunDir', 'uShadow', 'uShadowMat', 'uShadowSize', 'uShadowOn', 'uAmbient', 'uGlow', 'uKeyDir', 'uKeyCol', 'uNightSky', 'uCamPos', 'uSunE', 'uGlowAmt', 'uExtent', 'uFrame', 'uTime', 'uNow', 'uNight', 'uFill', 'uFires', 'uFireCol', 'uViewProj');
