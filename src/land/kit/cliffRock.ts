// @ts-nocheck
// The rock of the sea cliffs and crags: weathered limestone, worked out per pixel over the mesh's own colours (which it
// multiplies), to read as rock from 60 to 480 m. The ground's photo-scanned rock (kit/ground.ts) is laid on at two sizes,
// turned so its beds lie level; over it, beds that follow the height with a slight dip and break up along the face,
// upright joints that split them into blocks, dark streaks where rain runs down, grey weathering on the old and upward
// faces, warm fresh rock in patches, a blackened, pitted zone above the sea, a wet dark band at the waterline and scrub
// on flat ledges. Beds, joints and photo all bend the normal, so the low sun picks them out; it all fades with distance
// before it is finer than a pixel. GLSL (WebGL 2) and WGSL (WebGPU), from one text.
//   cliffRock(material, { lite }).ready = () => { ... };   // the textures arrive later; ready() once they are on
// Patterns are laid out in the mesh's own frame (the island in sea battles is moved and turned with its port): bind works
// that out from the mesh's world matrix. Eight texture reads (two of the three ways each point could be mapped, the ones
// it faces most, not all three); lite (Low quality) four reads and no relief from the photo.
import { B } from '../../game/core';
import { loadTextures } from './ground';

const HASH = wgsl => wgsl ? 'fn kHash(x: f32) -> f32 { return fract(sin(x * 12.9898 + 4.1) * 43758.547); }\nfn kLine(d: f32, w: f32, px: f32) -> f32 { return (1. - smoothstep(w * .4, w + px, d)) * clamp(1.5 * w / max(px, .0001), 0., 1.); }\n'
  : 'float kHash(float x) { return fract(sin(x * 12.9898 + 4.1) * 43758.547); }\nfloat kLine(float d, float w, float px) { return (1. - smoothstep(w * .4, w + px, d)) * clamp(1.5 * w / max(px, .0001), 0., 1.); }\n';

function shader(wgsl, lite) {
  // F, V2, V3, V4: declare a variable (the two languages differ only in this, the vector names and the texture calls)
  const v2 = wgsl ? 'vec2f' : 'vec2', v3 = wgsl ? 'vec3f' : 'vec3', v4 = wgsl ? 'vec4f' : 'vec4';
  const dec = (g, w) => (n, e) => (wgsl ? `var ${n}: ${w} = ${e};\n` : `${g} ${n} = ${e};\n`), F = dec('float', 'f32'), V2 = dec('vec2', 'vec2f'), V3 = dec('vec3', 'vec3f'), V4 = dec('vec4', 'vec4f');
  const P = wgsl ? 'fragmentInputs.vPositionW' : 'vPositionW', EYE = wgsl ? 'scene.vEyePosition' : 'vEyePosition', R = wgsl ? 'uniforms.kFrame' : 'kFrame', dx = wgsl ? 'dpdx' : 'dFdx', dy = wgsl ? 'dpdy' : 'dFdy';
  // the rock layer (4) with its own derivatives: which way a point is mapped changes from pixel to pixel
  const T = (t, uv, gx, gy) => wgsl ? `textureSampleGrad(${t}, ${t}Sampler, ${uv}, 4, ${gx}, ${gy})` : `textureGrad(${t}, vec3(${uv}, 4.), ${gx}, ${gy})`;
  const M = uv => wgsl ? `textureSample(gMacro, gMacroSampler, ${uv})` : `texture(gMacro, ${uv})`;
  const ML = (uv, l) => wgsl ? `textureSampleLevel(gMacro, gMacroSampler, ${uv}, ${l})` : `textureLod(gMacro, ${uv}, ${l})`;
  const two = (t, s, o) => `${T(t, `kU * ${s} + ${o}`, `kUx * ${s}`, `kUy * ${s}`)} * kW.x + ${T(t, `kV * ${s} + ${o}`, `kVx * ${s}`, `kVy * ${s}`)} * kW.y`;
  // the photo's beds run 25.6 degrees off level: turned to lie flat, its top up
  const CA = .902, SA = .432, turn = (h, v) => `${v2}(${h} * ${CA} - ${v} * ${SA}, -(${h}) * ${SA} - ${v} * ${CA})`;
  const NEAR = '.137', FAR = '.0385', REL = '.083';   // one over the tile, metres: 7.3, 26 and 12
  let s = V3('kG', 'normalize(normalW)') + V2('kL', `${P}.xz - ${R}.zw`)
    + V3('kQ', `${v3}(kL.x * ${R}.x + kL.y * ${R}.y, ${P}.y, kL.y * ${R}.x - kL.x * ${R}.y)`)   // the point and
    + V3('kN', `${v3}(kG.x * ${R}.x + kG.z * ${R}.y, kG.y, kG.z * ${R}.x - kG.x * ${R}.y)`)     // the normal in the mesh's frame
    + F('kDist', `length(${EYE}.xyz - ${P})`)
    + V4('kM', 'clamp((' + ML('(kQ.xz + kQ.y * .35) * .0056', '4.5') + ` - .5) * 1.5 + .5, ${v4}(0.), ${v4}(1.))`)   // patches tens of metres wide (a small copy of the map: smooth, as it bends the beds)
    + (lite ? V4('kS', M('(kM.xz - .5) * .02 + ' + v2 + '(kQ.x * .8 - kQ.z * .6, kQ.x * .6 + kQ.z * .8) * .027 + kQ.y * .0012'))
      : V4('kS', M(v2 + '(kQ.x * .8 - kQ.z * .6, kQ.x * .6 + kQ.z * .8) * .027 + kQ.y * .0012')))   // read by the plan alone, so on a face it runs in streaks from top to bottom
    + F('kSteep', '1. - smoothstep(.3, .65, kN.y)')
    + F('kB', 'kQ.y + kQ.x * .045 + kQ.z * .03 + (kM.r - .5) * 4.');   // height in the beds: dipping a little, and swaying
  /* the photo, mapped by the two axes the face looks along most */
  s += V2('kX', turn('kQ.z', 'kB')) + V2('kY', turn('kQ.x', 'kQ.z')) + V2('kZ', turn('kQ.x', 'kB'))
    + V3('kA', `abs(kN) * ${v3}(1., .8, 1.)`) + 'kA = kA / length(kA);\n'
    + F('kaX', 'step(kA.y, kA.x) * step(kA.z, kA.x)') + F('kaZ', '(1. - kaX) * step(kA.y, kA.z)') + F('kaY', '1. - kaX - kaZ')      // most
    + F('kcX', '(1. - kaX) * step(kA.x, kA.y) * step(kA.x, kA.z)') + F('kcZ', '(1. - kaZ) * (1. - kcX) * step(kA.z, kA.y) * step(kA.z, kA.x)')   // least
    + F('kbX', '1. - kaX - kcX') + F('kbZ', '1. - kaZ - kcZ') + F('kbY', '1. - kbX - kbZ')                                          // the one between
    + V2('kW', `clamp((${v2}(kA.x * kaX + kA.y * kaY + kA.z * kaZ, kA.x * kbX + kA.y * kbY + kA.z * kbZ) - .5773) * 2.366, ${v2}(.0001), ${v2}(1.))`) + 'kW = kW * kW; kW = kW / (kW.x + kW.y);\n'
    + ['x', 'y'].map(k => { const d = k === 'x' ? dx : dy; return ['X', 'Y', 'Z'].map(a => V2(`kd${a}${k}`, `${d}(k${a})`)).join('')
      + V2('kU' + k, `kdX${k} * kaX + kdY${k} * kaY + kdZ${k} * kaZ`) + V2('kV' + k, `kdX${k} * kbX + kdY${k} * kbY + kdZ${k} * kbZ`); }).join('')
    + V2('kU', 'kX * kaX + kY * kaY + kZ * kaZ') + V2('kV', 'kX * kbX + kY * kbY + kZ * kbZ')
    + V4('kF', two('gAlb', lite ? '.062' : FAR, '(kM.gb - .5) * .5'));
  s += lite ? V4('kC', 'kF') : V4('kC', two('gAlb', NEAR, '(kM.br - .5) * .9'));
  s += F('kNear', '1. - smoothstep(90., 340., kDist)') + F('kH', 'mix(kF.a, kC.a, .5 * kNear)')
    + V3('kP', `kF.rgb / ${v3}(.573, .537, .443)`) + `kP = kP * mix(${v3}(1.), kC.rgb / ${v3}(.573, .537, .443), .2 + .35 * kNear);\n`
    + F('kLum', `dot(kP, ${v3}(.35, .5, .15))`) + `kP = mix(${v3}(kLum), kP, .25) * .84 + .2;\n`;   // (the photo's moss is yellow: half of it is plenty)
  /* the beds: each harder or softer, paler or darker, with a dark parting under it that comes and goes along the face */
  s += F('kq', 'kB * .33 + .3 * sin(kB * .71)') + F('kqw', 'fwidth(kq)') + 'kq = kq + (kF.a - .6) * .3;\n' + F('kId', 'floor(kq)') + F('kf', 'fract(kq)') + F('kHd', 'kHash(kId)')
    + F('kBr', 'smoothstep(.32, .62, kHd * .5 + kS.b * .9 - .18) * (.35 + .65 * kSteep)')
    + F('kPart', 'kLine(min(kf, 1. - kf), .02 + .04 * kHd, kqw) * kBr') + F('kUnder', 'smoothstep(.6, 1., kf) * kBr * .5')
  /* the joints: two sets of upright cracks at right angles, each showing on the faces that cut across it */
    + F('kGp', 'floor(kB * .13 + kS.r * .6)') + V2('kE', '.94 * kQ.xz + .34 * ' + v2 + '(kQ.z, -kQ.x)') + V2('kJ', `kE * ${v2}(.15, .125) + (kS.rg - .5) * .8`) + V2('kJw', 'fwidth(kJ)')
    + `kJ = kJ + ${v2}(kHash(kGp), kHash(kGp + 17.)) + (kF.a - .6) * .2;\n` + V2('kJi', 'floor(kJ)') + V2('kJf', 'fract(kJ)')
    + V2('kNe', '.94 * kN.xz + .34 * ' + v2 + '(kN.z, -kN.x)')
    + V2('kJs', `smoothstep(${v2}(.2), ${v2}(.7), 1. - abs(kNe)) * step(${v2}(.38), ${v2}(kHash(kJi.x + kGp * 7.), kHash(kJi.y + kGp * 5. + 31.))) * kSteep`)
    + F('kJx', 'kLine(min(kJf.x, 1. - kJf.x), .022 + .04 * kS.b, kJw.x) * kJs.x') + F('kJz', 'kLine(min(kJf.y, 1. - kJf.y), .022 + .04 * kS.b, kJw.y) * kJs.y') + F('kCrack', 'max(kJx, kJz)');
  /* the weather on it */
  s += F('kSea', '1. - smoothstep(1.8, 6.5, kQ.y + (kS.r - .5) * 5. + (kH - .6) * 5.)')      // blackened and pitted by the spray
    + F('kWet', '1. - smoothstep(.7, 1.7, kQ.y + (kS.b - .5) * 1.6 + (kH - .6) * 2.)')        // wet by every wave
    + F('kRun', 'smoothstep(.58, .86, kS.g * .75 + kM.g * .45 + (kF.a - .6) * .3) * kSteep')  // where the rain runs down
    + F('kLime', 'smoothstep(.6, .85, kS.r * .8 + kM.b * .3) * kSteep')                        // and leaves white lime
    + F('kFresh', 'smoothstep(.66, .86, kM.b * .7 + kS.b * .3 + (kHd - .5) * .2) * kSteep * (1. - kSea)')
    + F('kOld', 'clamp(.4 + (kM.r - .5) * 1.5 + kN.y * .8 - kFresh, 0., 1.)')
    + F('kPit', '1. - smoothstep(.34, .6, kH)');
  // (the mesh's colour is held to 0..1: at a triangle's edge it can run far past its corners' colours, and flare)
  s += V3('kVc', `clamp(baseColor.rgb, ${v3}(0.), ${v3}(1.))`) + V3('kCol', `kP * (.93 + .16 * kHd)`)
    + `kCol = kCol * mix(${v3}(1.05, .99, .88), ${v3}(.86, .87, .85), kOld);\n`
    + `kCol = kCol * mix(${v3}(1.), ${v3}(1.12, 1., .82), kFresh * .8);\n`
    + `kCol = mix(kCol, ${v3}(1.12, 1.1, 1.04) * (.6 + .4 * kLum), kLime * .35);\n`
    + `kCol = kCol * mix(${v3}(1.), ${v3}(.5, .5, .51), kRun * .8);\n`
    + `kCol = kCol * mix(${v3}(1.), ${v3}(.8, .8, .78), kSea * .75);\n`
    + 'kCol = kCol * (1. - kPit * (.18 + .22 * kSea)) * (1. - .5 * kPart) * (1. - .3 * kUnder) * (1. - .55 * kCrack);\n'
    + V3('kBase', 'kVc * kCol') + `kBase = kBase * 1.5 / (${v3}(1.) + kBase * .6);\n`   // limestone is pale: the darks lifted, the lights left
    + `kBase = mix(kBase, min(kBase, ${v3}(.21, .2, .155) * (.5 + .9 * kH)), kWet);\n`
    + F('kGreen', 'smoothstep(.62, .85, kN.y + (kS.g - .5) * .7 + (kH - .6) * .7) * smoothstep(4., 8., kQ.y)')
    + `kBase = mix(kBase, ${v3}(.31, .34, .17) * (.55 + .8 * kH) * min(1., dot(kVc, ${v3}(1.))), kGreen * .85);\n`;
  /* the relief: the photo's, the beds' rounded edges, the joints' */
  if (!lite) s += V3('kn1', T('gNrm', `kU * ${REL}`, `kUx * ${REL}`, `kUy * ${REL}`) + '.xyz * 2. - 1.') + V3('kn2', T('gNrm', `kV * ${REL}`, `kVx * ${REL}`, `kVy * ${REL}`) + '.xyz * 2. - 1.')
    + V2('kt1', `${turn('kn1.x', 'kn1.y')} * kW.x`) + V2('kt2', `${turn('kn2.x', 'kn2.y')} * kW.y`)
    + V3('kD', `${v3}(kt1.x * (kaZ + kaY) + kt2.x * (kbZ + kbY), kt1.y * (kaX + kaZ) + kt2.y * (kbX + kbZ), kt1.x * kaX + kt1.y * kaY + kt2.x * kbX + kt2.y * kbY)`) + 'kD = kD * (.55 + .4 * kSea);\n';
  else s += V3('kD', `${v3}(0.)`);
  const edge = (f, w) => `(smoothstep(${1 - w}, 1., ${f}) - (1. - smoothstep(0., ${w}, ${f})))`;
  s += `kD.y = kD.y + ${edge('kf', .3)} * .55 * kBr * clamp(1.4 - kqw * 3., 0., 1.);\n`
    + V2('kJd', `${v2}(${edge('kJf.x', .16)}, ${edge('kJf.y', .16)}) * kJs * .6 * clamp(1.4 - kJw * 6., ${v2}(0.), ${v2}(1.))`)
    + `kD = kD + ${v3}(.94 * kJd.x - .34 * kJd.y, 0., .34 * kJd.x + .94 * kJd.y);\n`
    + V3('kNn', 'normalize(kN + kD * mix(1.15, .5, smoothstep(80., 420., kDist)) * (1. - .6 * kGreen))')
    + `normalW = ${v3}(kNn.x * ${R}.x - kNn.z * ${R}.y, kNn.y, kNn.x * ${R}.y + kNn.z * ${R}.x);\n`
    + (wgsl ? 'baseColor = vec4f(kBase, baseColor.a);\n' : 'baseColor.rgb = kBase;\n');
  return `#ifdef KROCK\n${s}#endif\n`; }

class CliffRock extends B.MaterialPluginBase {
  constructor(m, o) { super(m, 'RockSurface', 160, { KROCK: false, KROCKLITE: false }); this.tex = null; this.o = o; }
  setTextures(t) { this.tex = t; this._enable(true); this.markAllDefinesAsDirty?.(); }
  prepareDefines(defines) { defines.KROCK = !!this.tex; defines.KROCKLITE = !!this.o.lite; }
  isReadyForSubMesh() { return !this.tex || (this.tex.alb.isReady() && this.tex.nrm.isReady() && this.tex.macro.isReady()); }
  getClassName() { return 'CliffRock'; }
  isCompatible() { return true; }
  getSamplers(s) { s.push('gAlb', 'gNrm', 'gMacro'); }
  getActiveTextures(a) { if (this.tex) a.push(this.tex.alb, this.tex.nrm, this.tex.macro); }
  hasTexture(t) { return !!this.tex && (t === this.tex.alb || t === this.tex.nrm || t === this.tex.macro); }
  getUniforms(lang) { return { ubo: [{ name: 'kFrame', size: 4, type: 'vec4' }], fragment: lang === B.ShaderLanguage?.WGSL ? '' : '#ifdef KROCK\nuniform vec4 kFrame;\n#endif\n' }; }
  // kFrame: how the mesh's node is turned (cosine, sine) and where it stands
  bindForSubMesh(ubo, scene, engine, subMesh) { if (!this.tex) return; const w = subMesh?.getMesh().getWorldMatrix().m; if (w) ubo.updateFloat4('kFrame', w[0], w[2], w[12], w[14]); else ubo.updateFloat4('kFrame', 1, 0, 0, 0);
    ubo.setTexture('gAlb', this.tex.alb); ubo.setTexture('gNrm', this.tex.nrm); ubo.setTexture('gMacro', this.tex.macro); }
  getCustomCode(type, lang) {
    if (type !== 'fragment') return null; const wgsl = lang === B.ShaderLanguage?.WGSL, lite = !!this.o?.lite;   // (asked for once by the constructor too, before o is set)
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef KROCK\n${wgsl ? 'var gAlbSampler: sampler;\nvar gAlb: texture_2d_array<f32>;\nvar gMacroSampler: sampler;\nvar gMacro: texture_2d<f32>;\nvar gNrmSampler: sampler;\nvar gNrm: texture_2d_array<f32>;\n'
        : 'uniform highp sampler2DArray gAlb;\nuniform sampler2D gMacro;\nuniform highp sampler2DArray gNrm;\n'}${HASH(wgsl)}#endif\n`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: shader(wgsl, lite),
      // the wet foot shines
      [wgsl ? '!var glossiness: f32=uniforms\\.vSpecularColor\\.a;var specularColor: vec3f=uniforms\\.vSpecularColor\\.rgb;' : '!float glossiness=vSpecularColor\\.a;vec3 specularColor=vSpecularColor\\.rgb;']:
        wgsl ? 'var glossiness: f32=uniforms.vSpecularColor.a;var specularColor: vec3f=uniforms.vSpecularColor.rgb;\n#ifdef KROCK\nspecularColor=specularColor+vec3f(.3*kWet);glossiness=mix(glossiness,42.,kWet);\n#endif\n'
             : 'float glossiness=vSpecularColor.a;vec3 specularColor=vSpecularColor.rgb;\n#ifdef KROCK\nspecularColor+=vec3(.3*kWet);glossiness=mix(glossiness,42.,kWet);\n#endif\n' }; }
}
/** Give the cliffs' material its rock. o.lite: the light version, for Low quality. */
export function cliffRock(mat, o = {}) {
  const plug = new CliffRock(mat, o);
  loadTextures(mat.getScene()).then(t => { if (!t) return; plug.setTextures(t); plug.ready?.(); }); return plug; }
