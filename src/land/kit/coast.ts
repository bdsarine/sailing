// @ts-nocheck
// The coast, after the reference paintings: pale limestone cliffs in strata, with ledges that catch the light and carry a
// little green, a wave-cut notch and a dark wet foot at the waterline, tall sea caves going back into the dark; bare crags
// on the hillsides; turquoise shallows over the sand fading to deep blue; real beach sand (dry and pale above, a damp band,
// wet and shining at the water's edge, a wrack line of weed, ripples); lines of surf that roll in and break white, the
// swash running up the sand and back, white water and spray at the cliffs' feet; and the river's water. All of it is built
// from the map data (CLIFFS, CRAGS, COAST, RIVER) and the ground's height, so a new map gets its coast by describing it.
// buildCoast(scene, map, mats) -> { meshes, update(t), cliffs, caves, tris }. About ten draw calls in all.
import { sized } from '../../render/device';
import { steady } from './steady';
import { cliffRock } from './cliffRock';
import { Q } from '../../render/quality';
import { B, V3, C3 } from '../../game/core';
import { batch, toMesh } from './mesh';
import { tiles } from './tiles';
import { coastData, coastPixels } from './coastData';
export { coastData, coastPixels };

function ptex(scene, name, P) { const N = P.N, t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), im = g.createImageData(N, N);
  im.data.set(P.d); g.putImageData(im, 0, 0); t.update(); t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; if (P.alpha) t.hasAlpha = true; if (!P.normal) t.anisotropicFilteringLevel = 4; return t; }

/* ---------- white water: foam that wears away ---------- */
// The strip's vertex alpha says how thick the foam lies; the texture (coastData.ts coastPixels surge) is where it holds
// out longest. Thick foam covers, thinner foam opens into lace and streaks sliding out to sea, the last of it threads; under
// it the water is milky with air. So its edges are ragged everywhere, and it surges and drains with the swell.
class FoamLace extends B.MaterialPluginBase {
  constructor(m) { super(m, 'FoamLace', 170, { FOAMLACE: false }); this.m = m; this._enable(true); }
  prepareDefines(d) { d.FOAMLACE = true; }
  getClassName() { return 'FoamLace'; }
  isCompatible() { return true; }
  getUniforms(lang) { return { ubo: [{ name: 'foamT', size: 4, type: 'vec4' }], fragment: lang === B.ShaderLanguage?.WGSL ? '' : '#ifdef FOAMLACE\nuniform vec4 foamT;\n#endif\n' }; }
  bindForSubMesh(ubo) { const t = this.m.foamT || 0; ubo.updateFloat4('foamT', t * .011, t * .024, t * .85, 0); }
  getCustomCode(type, lang) { if (type !== 'fragment') return null; const w = lang === B.ShaderLanguage?.WGSL;
    const F = w ? 'let ' : 'float ', V2 = w ? 'vec2f' : 'vec2', V3 = w ? 'vec3f' : 'vec3', T = uv => w ? `textureSample(diffuseSampler, diffuseSamplerSampler, ${uv})` : `texture2D(diffuseSampler, ${uv})`;
    const u = w ? 'fragmentInputs.vDiffuseUV' : 'vDiffuseUV', t = w ? 'uniforms.foamT' : 'foamT', col = w ? 'fragmentInputs.vColor.a' : 'vColor.a';
    return { CUSTOM_FRAGMENT_UPDATE_DIFFUSE: '#ifdef FOAMLACE\nbaseColor = ' + (w ? 'vec4f' : 'vec4') + '(1.);\n#endif\n',
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `#ifdef FOAMLACE
${w ? 'let' : 'vec2'} fuv = ${u};
${F}fSw = .5 + .5 * sin(${t}.z + fuv.x * 2.1 + 1.7 * sin(fuv.x * .63));
${F}fL = ${T(`fuv + ${V2}(${t}.x, -${t}.y * .5)`)}.r;
${F}fS = ${T(`fuv * ${V2}(1.3, .8) + ${V2}(.37 - ${t}.x * .4, -${t}.y)`)}.g;
${F}fB = ${T(`fuv * .43 + ${V2}(-${t}.x * .3, .21 - ${t}.y * .25)`)}.b;
${F}fD = min(.69, ${col} * (.8 + .34 * fSw) * (.45 + 1.15 * smoothstep(.28, .7, fB)));
${F}fH = fL * .5 + smoothstep(.25, .75, fS) * .42 + fB * .2;
${F}fA = smoothstep(1.02 - fD, 1.3 - fD, fH) * min(1., fD * 4.);
${F}fM = smoothstep(.12, .85, fD) * .42;
${F}fZ = fA + fM * (1. - fA);
color = ${w ? 'vec4f' : 'vec4'}(color.rgb * mix(${V3}(.42, .74, .74), ${V3}(1.), fA / max(fZ, .001)) * (.6 + .3 * fL + .12 * fS), fZ * .94);
#endif
` }; }
}
function foamLace(m) { try { new FoamLace(m); } catch (e) { console.warn('Plain foam:', e); } }

export function buildCoast(scene, M, mats, o = {}) {
  const t0 = performance.now(), D = o.prepared || coastData(M, o), t1 = performance.now(), X = o.pixels || coastPixels(o), t2 = performance.now();
  const meshes = [], up = {}, mt = {}; let tq = performance.now(); const lap = k => { const t = performance.now(); mt[k] = Math.round(t - tq); tq = t; };
  /* the rock material: limestone beds with a normal map, so ledges and partings catch the low sun */
  const stoneT = ptex(scene, 'kCliffT', X.stone), stoneN = ptex(scene, 'kCliffN', X.stoneN);
  // the faces wear the ground's photo-scanned limestone under weather, beds and joints (kit/cliffRock.ts); the drawn beds stand in until it loads
  lap('stoneTex');
  const rockM = new B.StandardMaterial('kCliffM', scene); rockM.diffuseTexture = stoneT; rockM.bumpTexture = stoneN; rockM.bumpTexture.level = .8;
  cliffRock(rockM, { lite: o.lite || Q.madeLevel === 0 }).ready = () => { rockM.diffuseTexture = null; rockM.bumpTexture = null; };
  rockM.specularColor = new C3(.05, .05, .045); rockM.specularPower = 20; rockM.backFaceCulling = false;
  lap('rockMat');
  let faces = []; const cliffs = toMesh(D.RF, 'kCliffs', scene, rockM); if (cliffs) { cliffs.receiveShadows = true; faces = o.tiles ? tiles(cliffs, o.tiles) : [cliffs]; meshes.push(...faces); }
  lap('cliffMesh');
  const shallows = toMesh(D.SH, 'kShallows', scene); if (shallows) { const m = new B.StandardMaterial('kShallowM', scene); m.specularColor = new C3(.7, .66, .58); m.specularPower = 120; m.emissiveColor = new C3(.1, .14, .14);
    m.backFaceCulling = false; m.disableDepthWrite = true; shallows.material = m; shallows.hasVertexAlpha = true; shallows.alphaIndex = 1; meshes.push(shallows); }
  lap('shallowMesh');
  const sandT = ptex(scene, 'kSandT', X.sand);
  lap('sandTex');
  const sand = toMesh(D.SD, 'kSand', scene); if (sand) { const m = new B.StandardMaterial('kSandM', scene); m.diffuseTexture = sandT; m.specularColor = new C3(.04, .04, .035);
    m.backFaceCulling = false; m.zOffset = -2; sand.material = m; sand.hasVertexAlpha = true; sand.alphaIndex = -2; sand.receiveShadows = true; meshes.push(sand); }
  lap('sandMesh');
  const wet = toMesh(D.WS, 'kWetSand', scene); if (wet) { const m = new B.StandardMaterial('kWetM', scene); m.specularColor = new C3(.9, .85, .72); m.specularPower = 70;
    m.backFaceCulling = false; m.zOffset = -3; m.disableDepthWrite = true; wet.material = m; wet.hasVertexAlpha = true; wet.alphaIndex = -1; meshes.push(wet); }
  lap('wetMesh');
  const waveT = ptex(scene, 'kWaveT', X.wave);
  lap('waveTex');
  const waves = toMesh(D.WV, 'kWaves', scene); if (waves) { const m = new B.StandardMaterial('kWaveM', scene); m.diffuseTexture = waveT; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new C3(.65, .67, .67); m.specularColor = new C3(0, 0, 0);
    m.backFaceCulling = false; m.disableDepthWrite = true; waves.material = m; waves.hasVertexAlpha = true; waves.alphaIndex = 3; meshes.push(waves); }
  lap('waveMesh');
  const lace = ptex(scene, 'kLaceT', X.lace);
  const swash = toMesh(D.SW, 'kSwash', scene); if (swash) { const m = new B.StandardMaterial('kSwashM', scene); m.diffuseTexture = lace; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new C3(.6, .62, .62); m.specularColor = new C3(0, 0, 0);
    m.backFaceCulling = false; m.disableDepthWrite = true; m.zOffset = -4; swash.material = m; swash.hasVertexAlpha = true; swash.alphaIndex = 4; meshes.push(swash); }
  const surge = ptex(scene, 'kSurgeT', X.surge);
  const foam = toMesh(D.CF, 'kCliffFoam', scene); if (foam) { const m = new B.StandardMaterial('kFoamM', scene); m.diffuseTexture = surge; foamLace(m); m.emissiveColor = new C3(.5, .52, .53); m.specularColor = new C3(0, 0, 0);
    m.backFaceCulling = false; m.disableDepthWrite = true; foam.material = m; foam.hasVertexAlpha = true; foam.alphaIndex = 3; meshes.push(foam); }
  // spray thrown up the cliffs as the swell hits (in world space: under o.frame, the cliffs' feet are carried through its matrix)
  let spray = null; const feet = D.feet;
  if (o.spray !== false && feet.length) { spray = new B.ParticleSystem('kSpray', 700, scene); const t = new B.Texture(sized('./textures/smoke.webp'), scene, false, true); t.hasAlpha = true; spray.particleTexture = t;
    Object.assign(spray, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 7, spriteCellChangeSpeed: 0, spriteRandomStartCell: true,
      minLifeTime: 1.2, maxLifeTime: 2.6, minSize: 2, maxSize: 5, emitRate: 0, minEmitPower: 1, maxEmitPower: 1, gravity: new V3(0, -5, 0), blendMode: B.ParticleSystem.BLENDMODE_STANDARD });
    spray.addColorGradient(0, new B.Color4(1, 1, 1, .7)); spray.addColorGradient(1, new B.Color4(.95, .97, 1, 0)); spray.addSizeGradient(0, 1); spray.addSizeGradient(1, 2.8);
    spray.emitter = V3.Zero(); let cur = null; const F = o.frame;
    spray.startPositionFunction = (wm, pos) => { const c = cur || feet[0]; pos.set(c.x + c.nx * .8 + (Math.random() - .5) * 4, .3, c.z + c.nz * .8 + (Math.random() - .5) * 4); if (F) V3.TransformCoordinatesToRef(pos, F.getWorldMatrix(), pos); };
    spray.startDirectionFunction = (wm, dir) => { const c = cur || feet[0]; dir.set(c.nx * 1.5 + (Math.random() - .5) * 2, (4 + Math.random() * 9) * (.5 + .5 * c.k), c.nz * 1.5 + (Math.random() - .5) * 2); if (F) V3.TransformNormalToRef(dir, F.getWorldMatrix(), dir); };
    spray.start(); up.spray = { feet, set: c => { cur = c; } }; }
  lap('spray');
  const rip = ptex(scene, 'kRippleT', X.rip);
  const river = toMesh(D.RV, 'kRiver', scene); if (river) { const m = new B.StandardMaterial('kRiverM', scene); m.diffuseTexture = rip; m.specularColor = new C3(.75, .72, .65); m.specularPower = 80; m.backFaceCulling = false;
    m.emissiveColor = new C3(.04, .07, .07); river.material = m; river.hasVertexAlpha = true; river.receiveShadows = true; meshes.push(river); }
  for (const m of [shallows, sand, wet, waves, swash, foam, river]) steady(m?.material);
  lap('river'); const ms = { ...D.ms, ...mt, data: Math.round(t1 - t0), pixels: Math.round(t2 - t1), meshes: Math.round(performance.now() - t2) };

  let next = 0;
  function update(t) {
    waveT.vOffset = (t * .055) % 1; waveT.uOffset = Math.sin(t * .05) * .1;
    const ph = (t / 7.5) % 1, wash = Math.sin(ph * Math.PI * 2);
    lace.vOffset = -wash * .1 + t * .002; if (swash) swash.material.alpha = .6 + .4 * Math.max(0, Math.sin(ph * Math.PI * 2 + .6));
    if (foam) foam.material.foamT = t;
    rip.uOffset = -t * .05;
    if (up.spray && t > next) { next = t + .3 + Math.random() * .9; const f = up.spray.feet[Math.floor(Math.random() * up.spray.feet.length)]; if (Math.random() < f.k) { up.spray.set(f); spray.manualEmitCount = Math.floor((20 + Math.random() * 40) * f.k); } }
  }
  return { meshes, update, cliffs, faces, caves: D.caves, ledges: D.ledges, ms, spray, tris: meshes.reduce((a, m) => a + (m.getTotalIndices() / 3), 0) };
}
