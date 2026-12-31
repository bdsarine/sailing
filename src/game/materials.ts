// @ts-nocheck
// Materials and procedural textures: deck, canvas, spars, flags.
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { paintCanvas, canvasNormal, canvasWeave, reefOverlay, CW } from './canvas';
import { Tears, REACH } from './tears';
import { PHONE } from '../render/device';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';

/* ================= materials ================= */
export function dynTex(name, w, h, draw) { const t = new B.DynamicTexture(name, { width: w, height: h }, scene, true); draw(t.getContext(), w, h); t.update(); return t; }
/** A big painted picture. On a phone it is painted full size on one canvas that they all share and kept at half that: ten ships' sails and sides, each
 *  with its own canvas behind it as well, were a third of a gigabyte. draw(g): paints N x N. */
let easel = null;
export function painted(t, N, flip, draw) { if (!PHONE) { draw(t.getContext()); t.update(flip); return; }
  easel ??= document.createElement('canvas'); easel.width = easel.height = N; draw(easel.getContext('2d'));
  const c = t.getContext(), n = c.canvas.width; c.imageSmoothingQuality = 'high'; c.drawImage(easel, 0, 0, N, N, 0, 0, n, n); t.update(flip);
  c.canvas.width = c.canvas.height = 1; clearTimeout(easel.off); easel.off = setTimeout(() => { easel.width = easel.height = 1; }, 3000); }   // (nothing is painted on them again)
export function mat(name, r, g, b, spec = .04, two = false) { const m = new B.StandardMaterial(name, scene);
  m.diffuseColor = new C3(r, g, b); m.specularColor = new C3(spec, spec, spec);
  if (two) { m.backFaceCulling = false; m.twoSidedLighting = true; } return m; }
export const deckMat = mat('deck', 1, 1, 1, .04, true);
deckMat.diffuseTexture = dynTex('deckT', 256, 256, (g, w, h) => { g.fillStyle = '#8a6a45'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#7d5f3d' : '#94734c'; g.fillRect(i * 16, 0, 15, h); g.fillStyle = '#3b2a1a'; g.fillRect(i * 16 + 15, 0, 1, h); } });
// sailcloth: matt, two-sided, letting some of the sun through when it stands behind.
// The cloth itself (its weathering) is painted in canvas.ts, ONCE per ship, into one texture that every sail of the ship
// shares. Shot damage is each sail's own, kept beside it (tears.ts). Two materials wear the cloth:
//   the returned material (plain: courses, topgallants, spritsails, lateen, gaff sails, jibs and staysails; .course is it),
//   .reef  (topsails: two reef bands with their reef points, multiplied over the cloth from a small shared overlay, so it
//   costs no painting).
/** Every sail material, with the light it was made with (light.ts dims them under a storm's overcast). */
export const SAIL_MATS = [];
/** How canvas takes the light, and how it tears.
 *  Light: coarse cloth has no shine at all, and it is nearly as bright turned half away from the sun as facing it, so the
 *  light falls off slowly and evenly round a belly and runs on past the edge into the shade. (The old falloff was steep and
 *  burnt out at its peak: that is how satin looks.) Where the belly turns edge-on to the sun, the sail's own shadow is not
 *  used: the shadow map cannot tell the cloth from itself there, and drew rings on it like watered silk that slid about
 *  as she moved.
 *  Tears: tears.ts tells how far the nearest torn edge is; here the cloth is cut there, thread by thread, the frayed edge
 *  pale and the lips curled. */
class Cloth extends B.MaterialPluginBase {
  constructor(m, torn, reef) { super(m, 'SailWrap', 310, { SAILWRAP: false, SAILREEF: false }); this.torn = torn; this.reef = reef; this._enable(true); }
  prepareDefines(defines) { defines.SAILWRAP = true; defines.SAILREEF = !!this.reef; }
  getClassName() { return 'SailWrap'; }
  isCompatible() { return true; }
  getSamplers(list) { list.push('tornSampler', 'weaveSampler', 'reefSampler'); }
  bindForSubMesh(ubo) { ubo.setTexture('tornSampler', this.torn.tex); ubo.setTexture('weaveSampler', canvasWeave()); if (this.reef) ubo.setTexture('reefSampler', this.reef); }
  hasTexture(t) { return t === this.torn.tex || t === this.reef || t === canvasWeave(); }
  getActiveTextures(list) { list.push(this.torn.tex, canvasWeave()); if (this.reef) list.push(this.reef); }
  getCustomCode(type, lang) {
    const wgsl = lang === B.ShaderLanguage.WGSL, f = wgsl ? 'let' : 'float', v2 = wgsl ? 'vec2f' : 'vec2', v3 = wgsl ? 'vec3f' : 'vec3', W = .45;
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: wgsl ? 'varying vTorn: vec2f;' : 'varying vec2 vTorn;', CUSTOM_VERTEX_MAIN_END: wgsl ? 'vertexOutputs.vTorn=uv2Updated;' : 'vTorn=uv2Updated;' };
    const at = wgsl ? 'fragmentInputs.vTorn' : 'vTorn', uv = wgsl ? 'fragmentInputs.vMainUV1' : 'vMainUV1';
    const rnd = (a, b) => `fract(sin(dot(floor(${uv}*${v2}(${a}.,${b}.)),${v2}(12.9898,78.233)))*43758.5453)`;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: wgsl ? 'varying vTorn: vec2f;var tornSamplerSampler: sampler;var tornSampler: texture_2d<f32>;var weaveSamplerSampler: sampler;var weaveSampler: texture_2d<f32>;\n#ifdef SAILREEF\nvar reefSamplerSampler: sampler;var reefSampler: texture_2d<f32>;\n#endif\n' : 'varying vec2 vTorn;uniform sampler2D tornSampler;uniform sampler2D weaveSampler;\n#ifdef SAILREEF\nuniform sampler2D reefSampler;\n#endif\n',
      CUSTOM_FRAGMENT_MAIN_BEGIN: (wgsl ? `let torn: vec4f=textureSample(tornSampler,tornSamplerSampler,${at});let tornW: f32=fwidth(${uv}.y);` : `vec4 torn=texture2D(tornSampler,${at});float tornW=fwidth(${uv}.y);`) +
        // how far inside the hole (m); loose threads, warp and weft, stand a few centimetres out into it, until they are too fine to see
        `${wgsl ? 'var tornIn: f32' : 'float tornIn'}=(.5-torn.a)*${(2 * REACH).toFixed(2)};` +
        `if(tornIn>-.12){tornIn+=.085*(${rnd(41, 760)}*.6+${rnd(690, 37)}*.4-.55)*clamp(1.4-tornW*760.,0.,1.);if(tornIn>0.){discard;}}`,
      CUSTOM_FRAGMENT_UPDATE_ALPHA:
        `{${f} lip=(torn.g-.5)*2.;${f} fray=smoothstep(-.07,-.005,tornIn);` +
        `surfaceAlbedo*=(1.+lip*.42)*(1.+(torn.r-.5)*.5)*mix(1.,.66,smoothstep(.3,.6,torn.b));` +
        `surfaceAlbedo=mix(surfaceAlbedo,${v3}(.62,.56,.44),fray*.5);}\n` +
        // the weave and the reef bands (read here and not as Babylon's detail map and lightmap, which each need a way of their
        // own from vertex to pixel: WebGPU allows sixteen of those, and with the shadows on High the sails use them all)
        `surfaceAlbedo*=1.+(${wgsl ? `textureSample(weaveSampler,weaveSamplerSampler,${uv}*90.)` : `texture2D(weaveSampler,${uv}*90.)`}.r-.5)*.9;\n` +
        `#ifdef SAILREEF\nsurfaceAlbedo*=${wgsl ? `textureSample(reefSampler,reefSamplerSampler,${uv})` : `texture2D(reefSampler,${uv})`}.rgb*1.25;\n#endif\n`,
      ['!info\\.diffuse=computeDiffuseLighting\\(preInfo,diffuse(\\d+)\\.rgb\\)\\*\\(1\\.0-subSurfaceOut\\.translucencyIntensity\\);info\\.diffuseTransmission=computeDiffuseTransmittedLighting\\(preInfo,diffuse\\d+\\.rgb,subSurfaceOut\\.transmittance\\);']:
      `{${f} swx=preInfo.NdotLUnclamped;${f} swf=saturate((swx+${W})/${1 + W});${f} swb=saturate((${W}-swx)/${1 + W});` +
      `info.diffuse=diffuse$1.rgb*(preInfo.attenuation*swf*(.45+.55*swf)*(1.0-subSurfaceOut.translucencyIntensity)/PI);` +
      `info.diffuseTransmission=diffuse$1.rgb*subSurfaceOut.transmittance*(preInfo.attenuation*swb*(.45+.55*swb)/PI);}`,
      '!diffuseBase\\+=info\\.diffuse\\*shadow;': 'diffuseBase+=info.diffuse*mix(1.,shadow,smoothstep(.08,.46,abs(preInfo.NdotLUnclamped)));',
      '!diffuseTransmissionBase\\+=info\\.diffuseTransmission\\*shadow;': 'diffuseTransmissionBase+=info.diffuseTransmission*mix(1.,shadow,smoothstep(.08,.46,abs(preInfo.NdotLUnclamped)));',
    };
  }
}
const cloth = (name, draw) => { const n = PHONE ? CW / 2 : CW, t = new B.DynamicTexture(name, { width: n, height: n }, scene, true); painted(t, CW, undefined, draw); return t; };
/** worn: another ship's sails (canvasMat's own result) to share the cloth of, damage and all: the player's ship in the raid. */
export function canvasMat(name, base, worn = null) {
  const tx = worn ? worn.albedoTexture : cloth(name + 'T', g => paintCanvas(g, base, name)), torn = new Tears(name, worn?.torn);
  tx.wrapU = tx.wrapV = B.Texture.CLAMP_ADDRESSMODE;
  const make = (nm, ov, reef) => { const m = new B.PBRMaterial(nm, scene);
    m.metallic = 0; m.roughness = 1; m.backFaceCulling = false; m.twoSidedLighting = true;
    // no shine whatever: not off the sun, nor the sky's off the cloth seen edge-on
    m.specularIntensity = 0; m.metallicF0Factor = 0;
    // heavy flax: the sun behind a sail shows through it, but never as brightly as it lights the side it falls on
    m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = .44; m.subSurface.tintColor = new C3(1, .9, .74);
    m.subSurface.useAlbedoToTintTranslucency = true; m.subSurface.minimumThickness = 0; m.subSurface.maximumThickness = .25;
    // the shadow side is lit by the sky: cool and luminous, not muddy
    m.environmentIntensity = 2.15;
    // canvas takes the sun well (the lit sails are among the lightest things in a marine painting) without changing the
    // scene's light for anything else, and without burning out, so that its weave and weather still show in full sun
    m.directIntensity = 1.75;
    m.albedoColor = new C3(1, .95, .87);   // unbleached linen
    m.albedoTexture = tx; m.useAlphaFromAlbedoTexture = false; m.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = .5;
    // the shadow she throws has the same tears in it (Babylon cuts a shadow by this texture's alpha)
    m.torn = torn; m.getAlphaTestTexture = () => torn.tex;
    m.bumpTexture = canvasNormal(reef);
    m.emissiveColor = new C3(.02, .017, .012);
    m.sailWrap = new Cloth(m, torn, ov);
    m._sail0 = { env: m.environmentIntensity, dir: m.directIntensity, tr: m.subSurface.translucencyIntensity };
    if (worn) return m;   // (lit by the scene she is in, not by the battle's time of day)
    SAIL_MATS.push(m); m.onDisposeObservable.add(() => { const i = SAIL_MATS.indexOf(m); if (i >= 0) SAIL_MATS.splice(i, 1); });
    return m; };
  const m = make(name, null, false);
  m.reef = make(name + 'R', reefOverlay(), true);
  // courses wear the plain cloth: their bonnet's lacing drew a line across the sail, and the sails are to show no seams
  m.course = m;
  m.redraw = () => torn.mend();
  /** A shot through her sails (tears.ts Tears.hit). */
  m.hole = (big, chain, at, dir, root, rig) => torn.hit(big, chain, at, dir, root, rig); m.meets = (at, dir, root) => torn.meets(at, dir, root, true);
  return m; }
export const sparMat = mat('spar', .36, .25, .14), blackMat = mat('black', .06, .06, .07, .25);
export const jollyTex = dynTex('jolly', 128, 96, (g, w, h) => { g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#efe9da'; g.lineWidth = 7; g.lineCap = 'round';
  g.beginPath(); g.moveTo(40, 64); g.lineTo(88, 84); g.moveTo(88, 64); g.lineTo(40, 84); g.stroke();
  g.fillStyle = '#efe9da'; g.beginPath(); g.arc(64, 40, 18, 0, Math.PI * 2); g.fill(); g.fillRect(55, 50, 18, 12);
  g.fillStyle = '#0c0c0e'; g.beginPath(); g.arc(57, 39, 5, 0, 7); g.arc(71, 39, 5, 0, 7); g.fill(); });
export const burgundyTex = dynTex('burg', 128, 96, (g, w, h) => { g.fillStyle = '#f1ede2'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#b3242c'; g.lineWidth = 11; g.lineCap = 'round';
  g.beginPath(); g.moveTo(18, 12); g.lineTo(110, 84); g.moveTo(110, 12); g.lineTo(18, 84); g.stroke();
  g.fillStyle = '#b3242c'; for (const [x, y] of [[40, 29], [86, 29], [40, 67], [86, 67]]) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } });
