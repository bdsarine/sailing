// @ts-nocheck
// Materials and procedural textures: deck, canvas, spars, flags.
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { paintCanvas, canvasNormal, canvasWeave, reefOverlay, CW } from './canvas';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';

/* ================= materials ================= */
export function dynTex(name, w, h, draw) { const t = new B.DynamicTexture(name, { width: w, height: h }, scene, true); draw(t.getContext(), w, h); t.update(); return t; }
export function mat(name, r, g, b, spec = .04, two = false) { const m = new B.StandardMaterial(name, scene);
  m.diffuseColor = new C3(r, g, b); m.specularColor = new C3(spec, spec, spec);
  if (two) { m.backFaceCulling = false; m.twoSidedLighting = true; } return m; }
export const deckMat = mat('deck', 1, 1, 1, .04, true);
deckMat.diffuseTexture = dynTex('deckT', 256, 256, (g, w, h) => { g.fillStyle = '#8a6a45'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#7d5f3d' : '#94734c'; g.fillRect(i * 16, 0, 15, h); g.fillStyle = '#3b2a1a'; g.fillRect(i * 16 + 15, 0, 1, h); } });
// sailcloth: rough, two-sided, lit from behind when the sun is on the far side, with a cloth sheen at grazing angles.
// The cloth itself (cloths, tablings, weather) is painted in canvas.ts, ONCE per ship, into one texture that every sail of
// the ship shares (so a shot hole or a new fight's repaint costs one texture, not one per sail). Two materials wear it:
//   the returned material (plain: courses, topgallants, spritsails, lateen, gaff sails, jibs and staysails; .course is it),
//   .reef  (topsails: two reef bands with their reef points, laid over by a small shared overlay, multiplied over the lit
//   colour as a lightmap used as a shadow map, so it costs no painting).
/** Every sail material, with the light it was made with (light.ts dims them under a storm's overcast). */
export const SAIL_MATS = [];
/** The cloth's light through itself, without a seam where the billow turns edge-on to the sun. PBR translucency lights
 *  the sunny face by NdotL and the shaded face by the light coming through (|NdotL|): both fall to nothing where the
 *  curved cloth turns edge-on to the sun, so a dark (by day) or burning orange (at dusk) ring ran round every billowed
 *  sail. Here both faces take a wrapped falloff, as light spreading in a thick weave: the turn is a soft half-light,
 *  the sails keep their glow against the light and their painted cloth, with no ring. */
class SailWrap extends B.MaterialPluginBase {
  constructor(m) { super(m, 'SailWrap', 310, { SAILWRAP: false }); this._enable(true); }
  prepareDefines(defines) { defines.SAILWRAP = true; }
  getClassName() { return 'SailWrap'; }
  isCompatible() { return true; }
  getCustomCode(type, lang) {
    if (type !== 'fragment') return null;
    const wgsl = lang === B.ShaderLanguage.WGSL, f = wgsl ? 'let' : 'float', W = .4;
    return { ['!info\\.diffuse=computeDiffuseLighting\\(preInfo,diffuse(\\d+)\\.rgb\\)\\*\\(1\\.0-subSurfaceOut\\.translucencyIntensity\\);info\\.diffuseTransmission=computeDiffuseTransmittedLighting\\(preInfo,diffuse\\d+\\.rgb,subSurfaceOut\\.transmittance\\);']:
      `{${f} swx=preInfo.NdotLUnclamped;${f} swf=saturate((swx+${W})/${1 + W});${f} swb=saturate((${W}-swx)/${1 + W});` +
      `info.diffuse=diffuse$1.rgb*(preInfo.attenuation*swf*swf*(1.0-subSurfaceOut.translucencyIntensity)/PI);` +
      `info.diffuseTransmission=diffuse$1.rgb*subSurfaceOut.transmittance*(preInfo.attenuation*swb*swb/PI);}` };
  }
}
export function canvasMat(name, base) {
  const W = CW, tx = new B.DynamicTexture(name + 'T', { width: W, height: W }, scene, true); tx.hasAlpha = true;
  // paint the cloth once and keep a copy; a new fight only puts the copy back (no repainting: that froze the page)
  const keep = document.createElement('canvas'); keep.width = keep.height = W;
  paintCanvas(tx.getContext(), base, name); keep.getContext('2d').drawImage(tx.getContext().canvas, 0, 0); tx.update();
  const paint = () => { const g = tx.getContext(); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, W); g.drawImage(keep, 0, 0); tx.update(); };
  const make = (nm, ov, reef) => { const m = new B.PBRMaterial(nm, scene);
    m.metallic = 0; m.roughness = .9; m.backFaceCulling = false; m.twoSidedLighting = true;
    m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = .75; m.subSurface.tintColor = new C3(1, .9, .76);
    m.subSurface.useAlbedoToTintTranslucency = true; m.subSurface.minimumThickness = 0; m.subSurface.maximumThickness = .25;
    // the shadow side is lit by the sky: cool and luminous, not muddy
    m.environmentIntensity = 2.2;
    // canvas takes the sun strongly (the lit sails are among the lightest things in a marine painting) without
    // changing the scene's light for anything else
    m.directIntensity = 1.9;
    m.sheen.isEnabled = true; m.sheen.intensity = .35; m.sheen.color = new C3(1, .94, .84); m.sheen.roughness = .55;
    m.albedoTexture = tx; m.useAlphaFromAlbedoTexture = false; m.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = .5;
    m.bumpTexture = canvasNormal(reef);
    m.detailMap.texture = canvasWeave(); m.detailMap.isEnabled = true; m.detailMap.texture.uScale = 90; m.detailMap.texture.vScale = 90;
    m.detailMap.diffuseBlendLevel = .25; m.detailMap.bumpLevel = .5; m.detailMap.roughnessBlendLevel = .3;
    if (ov) { m.lightmapTexture = ov; m.useLightmapAsShadowmap = true; }
    m.emissiveColor = new C3(.02, .017, .012);
    m.sailWrap = new SailWrap(m);
    m._sail0 = { env: m.environmentIntensity, dir: m.directIntensity, tr: m.subSurface.translucencyIntensity };
    SAIL_MATS.push(m); m.onDisposeObservable.add(() => { const i = SAIL_MATS.indexOf(m); if (i >= 0) SAIL_MATS.splice(i, 1); });
    return m; };
  const m = make(name, null, false);
  m.reef = make(name + 'R', reefOverlay(), true);
  // courses wear the plain cloth: their bonnet's lacing drew a line across the sail, and the sails are to show no seams
  m.course = m;
  m.redraw = paint;
  m.hole = (big) => { const g = tx.getContext(), k = W / 256, x = (20 + Math.random() * 216) * k, y = (20 + Math.random() * 216) * k, r = ((big ? 9 : 4) + Math.random() * (big ? 9 : 5)) * k;
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgba(70,50,30,.55)'; g.beginPath(); g.arc(x, y, r * 1.5, 0, 7); g.fill();
    g.globalCompositeOperation = 'destination-out'; g.beginPath();
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, rr = r * (.7 + Math.random() * .6); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.fill(); g.globalCompositeOperation = 'source-over'; tx.update(); };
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
