// @ts-nocheck
// Materials and procedural textures: deck, canvas, spars, flags.
import * as BABYLON from '../babylon';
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
/** A sail's cloth: painted once on a canvas, and from then on kept as plain pixels (now) that shot holes are cut in and
 *  sent to the graphics card from, only the part that changed. Drawing the holes on the canvas made the page wait each time
 *  until the card had caught up with everything it was still drawing: every shot through a sail stopped the game for that
 *  long. whole: as she was painted, for the next battle. */
function clothTexture(name, base) {
  const c = document.createElement('canvas'); c.width = c.height = CW; const g = c.getContext('2d', { willReadFrequently: true });
  paintCanvas(g, base, name);
  const px = new Uint32Array(g.getImageData(0, 0, CW, CW).data.buffer), whole = new Uint32Array(CW * CW);
  for (let r = 0; r < CW; r++) whole.set(px.subarray(r * CW, (r + 1) * CW), (CW - 1 - r) * CW);   // (textures are kept bottom row first)
  const now = whole.slice(), tx = B.RawTexture.CreateRGBATexture(new Uint8Array(now.buffer), CW, CW, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  tx.name = name + 'T'; tx.wrapU = tx.wrapV = B.Texture.CLAMP_ADDRESSMODE; tx.hasAlpha = true; tx.cloth = { now, whole, holed: false };
  return tx;
}
/** Cut a hole of radius r at x, y: nine ragged corners, with a scorched, frayed edge half as wide again. */
function cut(tx, x, y, r) {
  y = CW - y; const d = new Uint8Array(tx.cloth.now.buffer), N = 9, R = 1.5 * r, rr = Array.from({ length: N }, () => r * (.7 + Math.random() * .6));
  const cover = v => v <= 0 ? 0 : v >= 1 ? 1 : v, sn = Math.sin(2 * Math.PI / N), cs = Math.cos(2 * Math.PI / N);
  const x0 = Math.max(0, Math.floor(x - R - 1)), x1 = Math.min(CW, Math.ceil(x + R + 1)), y0 = Math.max(0, Math.floor(y - R - 1)), y1 = Math.min(CW, Math.ceil(y + R + 1));
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
    const dx = i + .5 - x, dy = y - j - .5, l = Math.hypot(dx, dy), a = .55 * cover(R - l + .5); if (!a) continue;
    // how far the hole's edge is from its middle this way: along the straight cut between the two corners either side
    const u = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1) * N, k = Math.floor(u) % N, th = (u - k) * 2 * Math.PI / N, A = rr[k], C = rr[(k + 1) % N];
    const edge = A * C * sn / (A * Math.sin(th) + C * (sn * Math.cos(th) - cs * Math.sin(th)));
    const q = (j * CW + i) * 4, da = d[q + 3] / 255, ao = a + da * (1 - a), left = Math.round(ao * (1 - cover(edge - l + .5)) * 255);
    if (!left) { d[q] = d[q + 1] = d[q + 2] = d[q + 3] = 0; continue; }
    const f = da * (1 - a) / ao, h = a / ao; d[q] = 70 * h + d[q] * f + .5; d[q + 1] = 50 * h + d[q + 1] * f + .5; d[q + 2] = 30 * h + d[q + 2] * f + .5; d[q + 3] = left; }
  tx.cloth.holed = true; const t = torn.get(tx); if (!t) torn.set(tx, [x0, y0, x1, y1]);
  else { t[0] = Math.min(t[0], x0); t[1] = Math.min(t[1], y0); t[2] = Math.max(t[2], x1); t[3] = Math.max(t[3], y1); }
}
/** The part of the cloth from x0, y0 to x1, y1 goes to the graphics card. */
function send(tx, x0, y0, x1, y1) {
  if (globalThis.__HEADLESS) return;   // (the battle lab draws nothing)
  const w = x1 - x0, h = y1 - y0, { now } = tx.cloth, part = w === CW && h === CW ? now : new Uint32Array(w * h);
  if (part !== now) for (let r = 0; r < h; r++) part.set(now.subarray((y0 + r) * CW + x0, (y0 + r) * CW + x1), r * w);
  engine.updateTextureData(tx.getInternalTexture(), new Uint8Array(part.buffer), x0, y0, w, h, 0, 0, true);
}
/** Whole again, if there are any holes in her. */
function mend(tx) { torn.delete(tx); if (!tx.cloth.holed) return; tx.cloth.holed = false; tx.cloth.now.set(tx.cloth.whole); send(tx, 0, 0, CW, CW); }
/** Cloths with new holes in them, waiting to be sent, and the part of each that they are in. A broadside's hits are
 *  gathered: one ship's cloth a frame at most, and the same ship's no more than eight times a second. */
const torn = new Map(), sent = new Map(), GATHER = 125;
scene.onBeforeRenderObservable.add(() => { if (!torn.size) return; const now = performance.now();
  for (const [tx, q] of torn) { if (now - (sent.get(tx) ?? -1e9) < GATHER) continue; torn.delete(tx); sent.set(tx, now); send(tx, ...q); return; } });
/** worn: another ship's sails (canvasMat's own result) to share the cloth of, shot holes and all: the player's ship in the raid. */
export function canvasMat(name, base, worn = null) {
  const W = CW, tx = worn ? worn.albedoTexture : clothTexture(name, base);
  const make = (nm, ov, reef) => { const m = new B.PBRMaterial(nm, scene);
    m.metallic = 0; m.roughness = .9; m.backFaceCulling = false; m.twoSidedLighting = true;
    m.subSurface.isTranslucencyEnabled = true; m.subSurface.translucencyIntensity = .75; m.subSurface.tintColor = new C3(1, .9, .76);
    m.subSurface.useAlbedoToTintTranslucency = true; m.subSurface.minimumThickness = 0; m.subSurface.maximumThickness = .25;
    // the shadow side is lit by the sky: cool and luminous, not muddy
    m.environmentIntensity = 2.2;
    // canvas takes the sun strongly (the lit sails are among the lightest things in a marine painting) without
    // changing the scene's light for anything else
    m.directIntensity = 1.9;
    // unbleached linen, and matt: no shine off the cloth (it read as vinyl), only a breath of sheen at grazing angles
    m.albedoColor = new C3(1, .955, .86); m.specularIntensity = .15;
    m.sheen.isEnabled = true; m.sheen.intensity = .14; m.sheen.color = new C3(1, .94, .84); m.sheen.roughness = .55;
    m.albedoTexture = tx; m.useAlphaFromAlbedoTexture = false; m.transparencyMode = B.PBRMaterial.PBRMATERIAL_ALPHATEST; m.alphaCutOff = .5;
    m.bumpTexture = canvasNormal(reef);
    m.detailMap.texture = canvasWeave(); m.detailMap.isEnabled = true; m.detailMap.texture.uScale = 90; m.detailMap.texture.vScale = 90;
    m.detailMap.diffuseBlendLevel = .25; m.detailMap.bumpLevel = .5; m.detailMap.roughnessBlendLevel = .3;
    if (ov) { m.lightmapTexture = ov; m.useLightmapAsShadowmap = true; }
    m.emissiveColor = new C3(.02, .017, .012);
    m.sailWrap = new SailWrap(m);
    m._sail0 = { env: m.environmentIntensity, dir: m.directIntensity, tr: m.subSurface.translucencyIntensity };
    if (worn) return m;   // (lit by the scene she is in, not by the battle's time of day)
    SAIL_MATS.push(m); m.onDisposeObservable.add(() => { const i = SAIL_MATS.indexOf(m); if (i >= 0) SAIL_MATS.splice(i, 1); });
    return m; };
  const m = make(name, null, false);
  m.reef = make(name + 'R', reefOverlay(), true);
  // courses wear the plain cloth: their bonnet's lacing drew a line across the sail, and the sails are to show no seams
  m.course = m;
  m.redraw = () => { if (!worn) mend(tx); };
  m.hole = (big) => { const k = W / 256, x = (20 + Math.random() * 216) * k, y = (20 + Math.random() * 216) * k, r = ((big ? 9 : 4) + Math.random() * (big ? 9 : 5)) * k; cut(tx, x, y, r); };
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
