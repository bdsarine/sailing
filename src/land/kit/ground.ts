// @ts-nocheck
// The land's ground: one heightfield mesh wearing a splat material. Seven painted layers (tools/map/textures_ground.py:
// wet sand, dry sand, red-brown earth, mangrove mud, rock, jungle litter, scrub grass) are chosen per pixel from weights
// the mesh carries in two vertex attributes, worked out here from the terrain (height, slope, distance to the shore,
// kindAt, the tracks and the river). The layers meet by their painted heights (grass tufts stand up through the earth,
// sand fills the hollows between pebbles), each at two scales with a macro map over them so no tile repeat shows; rock
// is mapped three ways (triplanar) so cliffs and banks don't stretch, and every layer has a normal map, made from its
// height map at load, so the low sun picks out ripples, tufts, ruts and strata. GLSL (WebGL 2) and WGSL (WebGPU).
//   const g = buildGround(scene, { x, z, w, h, subdivisions });   // g.mesh, g.mat; textures arrive asynchronously
// Also exported: rockSurface(material), the same triplanar rock (colour and normal) for boulders (kit/rocks.ts).
import { PHONE } from '../../render/device';
import { B, C3 } from '../../game/core';
import { grid } from './grid';
import { parted } from './tiles';
export { splatAt } from './grid';

/** The layers, in texture-array order, with the size of one tile in metres and how strongly their relief shows. */
const LAYERS = [
  { name: 'wet', m: 3.2, n: 2.2 }, { name: 'sand', m: 2.6, n: 2.4 }, { name: 'earth', m: 2.8, n: 3 }, { name: 'mud', m: 3.2, n: 2.5 },
  { name: 'rock', m: 5.5, n: 4.5 }, { name: 'litter', m: 2.8, n: 3 }, { name: 'grass', m: 4.2, n: 4 }];
const TS = PHONE ? 512 : 1024;
const BASE = () => (typeof window !== 'undefined' && window.LAND_TEX_BASE) || './textures/land/';
const f = v => (Number.isInteger(v) ? v + '.' : String(v));

/* ---------- textures: colour + height and normal, each a 2D array of the seven layers ---------- */
// Prime the HTTP image cache on approach. Decode at most two images at a time,
// leave GPU allocations to the actual land scene, and let direct starts take over.
let primed = false;
export function primeGround() {
  if (primed || TEX || typeof Image === 'undefined') return;
  primed = true;
  const names = ['macro', ...LAYERS.flatMap(l => [l.name, l.name + '_h'])];
  function next() {
    if (TEX || !names.length) return;
    const image = new Image();
    image.fetchPriority = 'low';
    image.onload = image.onerror = next;
    image.src = BASE() + 'ground_' + names.shift() + '.webp';
  }
  next(); next();
}
let TEX = null;   // Promise<{ alb, nrm, macro }>
async function pixels(url, size) {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, size, size); return g.getImageData(0, 0, size, size).data; }
export function loadTextures(scene) {
  if (TEX) return TEX;
  TEX = (async () => {
    // colour + height at 1024 px; normals at the height maps' own 512 px (a quarter of the memory)
    const L = LAYERS.length, P = TS * TS, NS = TS / 2, PN = NS * NS, alb = new Uint8Array(P * 4 * L), nrm = new Uint8Array(PN * 4 * L);
    await Promise.all(LAYERS.map(async (ly, k) => {
      const [c, h, hs] = await Promise.all([pixels(BASE() + `ground_${ly.name}.webp`, TS), pixels(BASE() + `ground_${ly.name}_h.webp`, TS), pixels(BASE() + `ground_${ly.name}_h.webp`, NS)]);
      const o = P * 4 * k, on = PN * 4 * k, s = ly.n * 4;   // normal strength: height (0..1) change per texel -> slope
      for (let i = 0; i < P; i++) { alb[o + i * 4] = c[i * 4]; alb[o + i * 4 + 1] = c[i * 4 + 1]; alb[o + i * 4 + 2] = c[i * 4 + 2]; alb[o + i * 4 + 3] = h[i * 4]; }
      for (let y = 0; y < NS; y++) { const yu = ((y + NS - 1) % NS) * NS, yd = ((y + 1) % NS) * NS, yr = y * NS;
        for (let x = 0; x < NS; x++) { const xl = (x + NS - 1) % NS, xr = (x + 1) % NS;
          const dx = (hs[(yr + xr) * 4] - hs[(yr + xl) * 4]) / 255 * s, dy = (hs[(yd + x) * 4] - hs[(yu + x) * 4]) / 255 * s;
          const nx = -dx, ny = -dy, inv = 1 / Math.sqrt(nx * nx + ny * ny + 1), q = on + (yr + x) * 4;
          nrm[q] = (nx * inv * .5 + .5) * 255; nrm[q + 1] = (ny * inv * .5 + .5) * 255; nrm[q + 2] = (inv * .5 + .5) * 255; nrm[q + 3] = 255; } } }));
    const arr = (data, n, name) => { const t = new B.RawTexture2DArray(data, n, n, L, B.Constants.TEXTUREFORMAT_RGBA, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
      t.name = name; t.wrapU = t.wrapV = B.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8;
      const it = t.getInternalTexture(); if (it) it._bufferView = null;   // don't keep a second copy in memory
      return t; };
    const macro = new B.Texture(BASE() + 'ground_macro.webp', scene, false, false, B.Texture.TRILINEAR_SAMPLINGMODE); macro.wrapU = macro.wrapV = B.Texture.WRAP_ADDRESSMODE;
    await new Promise(r => macro.isReady() ? r() : macro.onLoadObservable.addOnce(r));
    return { alb: arr(alb, TS, 'gAlbT'), nrm: arr(nrm, NS, 'gNrmT'), macro };
  })().catch(e => { console.warn('Ground textures did not load:', e); return null; });
  return TEX; }

/* ---------- the shader, written once for both languages ---------- */
// A tiny dialect: T(tex, uv, layer) samples a layer, V3/V2/V4 vectors, F float, let/var where needed.
function shader(wgsl, lite = false) {   // lite (Low quality): one sample per layer, no relief: about a third of the texture reads
  const V2 = wgsl ? 'vec2f' : 'vec2', V3 = wgsl ? 'vec3f' : 'vec3', V4 = wgsl ? 'vec4f' : 'vec4';
  const D = (n, t) => wgsl ? `var ${n}: ${t}` : `${t === 'f32' ? 'float' : t.replace(/f$/, '')} ${n}`;
  const T = (t, uv, k) => wgsl ? `textureSample(${t}, ${t}Sampler, ${uv}, ${k})` : `texture(${t}, ${V3}(${uv}, ${f(k)}))`;
  const IN = n => wgsl ? `fragmentInputs.${n}` : n, U = n => wgsl ? `uniforms.${n}` : n, EYE = wgsl ? 'scene.vEyePosition' : 'vEyePosition';
  const sat = x => wgsl ? `saturate(${x})` : `clamp(${x}, 0., 1.)`;
  const L = LAYERS, planar = [0, 1, 2, 3, 5, 6];
  const W = ['gA.x', 'gA.y', 'gA.z', 'gA.w', 'gR', 'gB.y', 'gG'];
  let s = `
${D('gP', V3)} = ${IN('vPositionW')};
${D('gA', V4)} = ${IN('vSplatA')};
${D('gB', V4)} = ${IN('vSplatB')};
${D('gN', V3)} = normalW;
${D('gDist', 'f32')} = length(${EYE}.xyz - gP);
${D('gM', V4)} = textureSampleMacro(gP.xz / 640.);
${D('gM2', V4)} = textureSampleMacro(gP.xz / 151. + ${V2}(.37, .61));
${D('gFar', 'f32')} = clamp(gDist / ${f(U('gParams') + '.y')} + (gM.b - .5) * .9, .12, .88);
${D('gUb', V2)} = ${wgsl ? 'mat2x2f' : 'mat2'}(.8, -.6, .6, .8) * gP.xz * .27 + ${V2}(.31, .77);
${D('gR', 'f32')} = max(gB.x, (1. - smoothstep(.45, .6, gN.y)) * (.12 + .5 * smoothstep(.4, .6, gM2.g)));
${D('gG', 'f32')} = max(0., 1. - gA.x - gA.y - gA.z - gA.w - gR - gB.y);
${D('gDry', 'f32')} = ${sat('gB.z + (gM.g - .5) * .7 + (gM2.g - .5) * .3')};
`.replace(/textureSampleMacro\(([^;]*)\);/g, (_, uv) => (wgsl ? `textureSample(gMacro, gMacroSampler, ${uv});` : `texture(gMacro, ${uv});`));
  // each planar layer: colour (two scales, mixed), its height, its near normal
  for (const k of planar) {
    const sc = f(1 / L[k].m);
    s += lite ? `${D('c' + k, V4)} = ${T('gAlb', `gP.xz * ${sc}`, k)};\n` : `${D('c' + k, V4)} = mix(${T('gAlb', `gP.xz * ${sc}`, k)}, ${T('gAlb', `gUb * ${sc}`, k)}, gFar);\n`;
    s += lite ? `${D('n' + k, V2)} = ${V2}(0.);\n` : `${D('n' + k, V2)} = ${T('gNrm', `gP.xz * ${sc}`, k)}.xy * 2. - 1.;\n`; }
  // rock, three ways, at two scales; on the steep faces the beds are warped a little by the macro map (more, and they swirl like marbling),
  // and broad patches of it are paler or darker (gM3: else a bare hillside is one smooth grey sheet)
  const sr = f(1 / L[4].m), sr2 = f(1 / (L[4].m * 3.7));
  s += `${D('gTw', V3)} = pow(abs(gN), ${V3}(4.)); gTw = gTw / (gTw.x + gTw.y + gTw.z);
${D('gWp', 'f32')} = (gM.b - .5) * 2.4 + (gM2.r - .5) * 1.6;
${D('gM3', V4)} = ${lite ? 'gM2;' : (wgsl ? 'textureSample(gMacro, gMacroSampler, ' : 'texture(gMacro, ') + `${V2}(gP.x * .0061 + gP.z * .0083, gP.y * .0072 + (gP.x - gP.z) * .0021));`}
${D('gPx', V2)} = ${V2}(gP.z, gP.y + gWp);
${D('gPz', V2)} = ${V2}(gP.x, gP.y + gWp);
${lite ? `${D('c4', V4)} = ${T('gAlb', `gPx * ${sr}`, 4)} * gTw.x + ${T('gAlb', `gP.xz * ${sr}`, 4)} * gTw.y + ${T('gAlb', `gPz * ${sr}`, 4)} * gTw.z;
${D('gRn', V3)} = ${V3}(0.);` : `${D('c4', V4)} = mix(${T('gAlb', `gPx * ${sr}`, 4)} * gTw.x + ${T('gAlb', `gP.xz * ${sr}`, 4)} * gTw.y + ${T('gAlb', `gPz * ${sr}`, 4)} * gTw.z,
  ${T('gAlb', `gPx * ${sr2}`, 4)} * gTw.x + ${T('gAlb', `gP.xz * ${sr2}`, 4)} * gTw.y + ${T('gAlb', `gPz * ${sr2}`, 4)} * gTw.z, .5);
${D('rX', V2)} = ${T('gNrm', `gPx * ${sr}`, 4)}.xy * 2. - 1.;
${D('rY', V2)} = ${T('gNrm', `gP.xz * ${sr}`, 4)}.xy * 2. - 1.;
${D('rZ', V2)} = ${T('gNrm', `gPz * ${sr}`, 4)}.xy * 2. - 1.;
${D('gRn', V3)} = ${V3}(0., rX.y, rX.x) * gTw.x + ${V3}(rY.x, 0., rY.y) * gTw.y + ${V3}(rZ.x, rZ.y, 0.) * gTw.z;`}
c4 = ${V4}(c4.rgb * (.85 + .3 * gM.g) * mix(1., .74 + .36 * smoothstep(.3, .7, gM3.g), 1. - gTw.y) * ${V3}(1.02, 1., .95), c4.a);
`;
  // grass: lush or burnt dry; the jungle litter a little greener where it is damp
  s += `c6 = ${V4}(c6.rgb * mix(${V3}(.84, 1.0, .8), ${V3}(1.05, .98, .8), gDry), c6.a);\n`;
  // blend by height: a layer shows where its weight plus its painted height stands highest
  s += `${D('gMx', 'f32')} = max(max(max(c0.a * .5 + ${W[0]}, c1.a * .5 + ${W[1]}), max(c2.a * .5 + ${W[2]}, c3.a * .5 + ${W[3]})), max(max(c4.a * .5 + ${W[4]}, c5.a * .5 + ${W[5]}), c6.a * .5 + ${W[6]})) - .18;\n`;
  for (let k = 0; k < 7; k++) s += `${D('b' + k, 'f32')} = max(c${k}.a * .5 + ${W[k]} - gMx, 0.) * min(${W[k]} * 10., 1.);\n`;
  s += `${D('gSum', 'f32')} = b0 + b1 + b2 + b3 + b4 + b5 + b6 + 1e-4;
${D('gCol', V3)} = (c0.rgb * b0 + c1.rgb * b1 + c2.rgb * b2 + c3.rgb * b3 + c4.rgb * b4 + c5.rgb * b5 + c6.rgb * b6) / gSum;
${D('gH', 'f32')} = (c0.a * b0 + c1.a * b1 + c2.a * b2 + c3.a * b3 + c4.a * b4 + c5.a * b5 + c6.a * b6) / gSum;
${D('gTn', V2)} = (n0 * b0 + n1 * b1 + n2 * b2 + n3 * b3 + n5 * b5 + n6 * b6) / gSum;
${D('gNs', 'f32')} = ${U('gParams')}.x * mix(1., .35, smoothstep(25., 160., gDist));
${D('gT', V3)} = normalize(${V3}(1., 0., 0.) - gN * gN.x);
${D('gBt', V3)} = normalize(${V3}(0., 0., 1.) - gN * gN.z);
normalW = normalize(gN + (gT * gTn.x + gBt * gTn.y) * gNs + gRn * (b4 / gSum) * gNs);
gCol = gCol * mix(.8, 1.07, gH);
gCol = gCol * (.84 + .3 * gM.r) * (.92 + .16 * gM2.r);
gCol = mix(gCol, gCol * ${V3}(.52, .6, .6), gB.w);
${D('gWet', 'f32')} = ${sat('(b0 + b3 * .7) / gSum + gB.w * .5')};
`;
  s += wgsl ? `baseColor = vec4f(gCol, baseColor.a);\n` : `baseColor.rgb = gCol;\n`;
  return `#ifdef GSPLAT\n${s}#endif\n`; }

class GroundSplat extends B.MaterialPluginBase {
  constructor(m) { super(m, 'GroundSplat', 150, { GSPLAT: false }); this.tex = null; this.p = [1, 55, 0, 0]; }
  setTextures(t) { this.tex = t; this._enable(true); this.markAllDefinesAsDirty?.(); }
  prepareDefines(defines) { defines.GSPLAT = !!this.tex; }
  isReadyForSubMesh() { return !this.tex || (this.tex.alb.isReady() && this.tex.nrm.isReady() && this.tex.macro.isReady()); }
  getClassName() { return 'GroundSplat'; }
  isCompatible() { return true; }
  getSamplers(s) { s.push('gAlb', 'gNrm', 'gMacro'); }
  getAttributes(a) { a.push('splatA', 'splatB'); }
  getActiveTextures(a) { if (this.tex) a.push(this.tex.alb, this.tex.nrm, this.tex.macro); }
  hasTexture(t) { return !!this.tex && (t === this.tex.alb || t === this.tex.nrm || t === this.tex.macro); }
  getUniforms(lang) { return { ubo: [{ name: 'gParams', size: 4, type: 'vec4' }],
    fragment: lang === B.ShaderLanguage?.WGSL ? '' : '#ifdef GSPLAT\nuniform vec4 gParams;\n#endif\n' }; }
  bindForSubMesh(ubo) { if (!this.tex) return; ubo.updateFloat4('gParams', ...this.p); ubo.setTexture('gAlb', this.tex.alb); ubo.setTexture('gNrm', this.tex.nrm); ubo.setTexture('gMacro', this.tex.macro); }
  getCustomCode(type, lang) {
    const wgsl = lang === B.ShaderLanguage?.WGSL;
    if (type === 'vertex') return wgsl ? {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef GSPLAT\nattribute splatA: vec4f;\nattribute splatB: vec4f;\nvarying vSplatA: vec4f;\nvarying vSplatB: vec4f;\n#endif\n',
      CUSTOM_VERTEX_MAIN_END: '#ifdef GSPLAT\nvertexOutputs.vSplatA = vertexInputs.splatA; vertexOutputs.vSplatB = vertexInputs.splatB;\n#endif\n' } : {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef GSPLAT\nattribute vec4 splatA;\nattribute vec4 splatB;\nvarying vec4 vSplatA;\nvarying vec4 vSplatB;\n#endif\n',
      CUSTOM_VERTEX_MAIN_END: '#ifdef GSPLAT\nvSplatA = splatA; vSplatB = splatB;\n#endif\n' };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: wgsl
        ? '#ifdef GSPLAT\nvarying vSplatA: vec4f;\nvarying vSplatB: vec4f;\nvar gAlbSampler: sampler;\nvar gAlb: texture_2d_array<f32>;\nvar gNrmSampler: sampler;\nvar gNrm: texture_2d_array<f32>;\nvar gMacroSampler: sampler;\nvar gMacro: texture_2d<f32>;\n#endif\n'
        : '#ifdef GSPLAT\nvarying vec4 vSplatA;\nvarying vec4 vSplatB;\nuniform highp sampler2DArray gAlb;\nuniform highp sampler2DArray gNrm;\nuniform sampler2D gMacro;\n#endif\n',
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: shader(wgsl, this.lite),
      // wet sand and mud shine a little in the low sun
      [wgsl ? '!var glossiness: f32=uniforms\\.vSpecularColor\\.a;var specularColor: vec3f=uniforms\\.vSpecularColor\\.rgb;' : '!float glossiness=vSpecularColor\\.a;vec3 specularColor=vSpecularColor\\.rgb;']:
        wgsl ? 'var glossiness: f32=uniforms.vSpecularColor.a;var specularColor: vec3f=uniforms.vSpecularColor.rgb;\n#ifdef GSPLAT\nspecularColor=specularColor+vec3f(.16*gWet);glossiness=mix(glossiness,48.,gWet);\n#endif\n'
             : 'float glossiness=vSpecularColor.a;vec3 specularColor=vSpecularColor.rgb;\n#ifdef GSPLAT\nspecularColor+=vec3(.16*gWet);glossiness=mix(glossiness,48.,gWet);\n#endif\n',
    }; }
}

/** The ground mesh over the map, with its splat weights; the material's textures arrive when loaded. */
export function buildGround(scene, o) {
  const { p, nm, uv, A, Bw, indices } = o.prepared || grid(o);
  const ground = new B.Mesh('lground', scene);
  ground.setVerticesData(B.VertexBuffer.PositionKind, p);
  ground.setVerticesData(B.VertexBuffer.NormalKind, nm);
  ground.setVerticesData(B.VertexBuffer.UVKind, uv);
  ground.setVerticesData('splatA', A, false, 4); ground.setVerticesData('splatB', Bw, false, 4);
  if (o.tiles) { parted(ground, p, indices, o.tiles); ground.freezeWorldMatrix(); } else ground.setIndices(indices);
  const mat = new B.StandardMaterial('lgroundM', scene); mat.specularColor = new C3(.035, .035, .03); mat.specularPower = 14;
  mat.diffuseColor = new C3(1, 1, 1);
  const plug = new GroundSplat(mat); plug.lite = !!o.lite; mat.groundSplat = plug; ground.material = mat;
  // until the layers arrive: a plain earthy green, not white
  mat.diffuseColor = new C3(.42, .44, .28);
  loadTextures(scene).then(t => { if (!t) return; mat.diffuseColor = new C3(1, 1, 1); plug.setTextures(t);
    if (!ground.isDisposed()) mat.forceCompilationAsync(ground).catch(() => {});
  });
  ground.receiveShadows = true; ground.isPickable = false;
  return { mesh: ground, mat, plugin: plug }; }

/* ---------- the same rock for boulders: triplanar colour and relief from the ground's rock layer ---------- */
class RockSurface extends B.MaterialPluginBase {
  constructor(m, o) { super(m, 'RockSurface', 160, { GROCK: false }); this.tex = null; this.o = o; }
  setTextures(t) { this.tex = t; this._enable(true); this.markAllDefinesAsDirty?.(); }
  prepareDefines(defines) { defines.GROCK = !!this.tex; }
  isReadyForSubMesh() { return !this.tex || (this.tex.alb.isReady() && this.tex.nrm.isReady()); }
  getClassName() { return 'RockSurface'; }
  isCompatible() { return true; }
  getSamplers(s) { s.push('gAlb', 'gNrm'); }
  getActiveTextures(a) { if (this.tex) a.push(this.tex.alb, this.tex.nrm); }
  hasTexture(t) { return !!this.tex && (t === this.tex.alb || t === this.tex.nrm); }
  getUniforms(lang) { return { ubo: [{ name: 'gRockP', size: 4, type: 'vec4' }], fragment: lang === B.ShaderLanguage?.WGSL ? '' : '#ifdef GROCK\nuniform vec4 gRockP;\n#endif\n' }; }
  bindForSubMesh(ubo) { if (!this.tex) return; ubo.updateFloat4('gRockP', 1 / this.o.scale, this.o.normal, this.o.mix, 0); ubo.setTexture('gAlb', this.tex.alb); ubo.setTexture('gNrm', this.tex.nrm); }
  getCustomCode(type, lang) {
    if (type !== 'fragment') return null; const wgsl = lang === B.ShaderLanguage?.WGSL;
    const T = (t, uv) => wgsl ? `textureSample(${t}, ${t}Sampler, ${uv}, 4)` : `texture(${t}, vec3(${uv}, 4.))`;
    const P = wgsl ? 'fragmentInputs.vPositionW' : 'vPositionW', K = wgsl ? 'uniforms.gRockP' : 'gRockP', V3 = wgsl ? 'vec3f' : 'vec3', V2 = wgsl ? 'vec2f' : 'vec2';
    const D = (n, t) => wgsl ? `var ${n}: ${t === 'f' ? 'f32' : t + 'f'}` : `${t === 'f' ? 'float' : t} ${n}`;
    const v3 = wgsl ? 'vec3' : 'vec3', v4 = wgsl ? 'vec4' : 'vec4', v2 = wgsl ? 'vec2' : 'vec2';
    const code = `#ifdef GROCK
${D('kP', v3)} = ${P} * ${K}.x;
${this.o?.strata ? `kP.y += .25*sin(kP.x*1.71+kP.z*1.13) + .17*sin(kP.z*2.67-kP.x*.82+kP.y*.75);
kP.x += .16*sin(kP.y*1.6+kP.z);
kP.z += .13*sin(kP.y*1.3-kP.x);` : ''}
${D('kN', v3)} = normalW;
${D('kW', v3)} = pow(abs(kN), ${V3}(4.)); kW = kW / (kW.x + kW.y + kW.z);
${D('kC', v4)} = ${T('gAlb', 'kP.zy')} * kW.x + ${T('gAlb', 'kP.xz')} * kW.y + ${T('gAlb', 'kP.xy')} * kW.z;
${D('kX', v2)} = ${T('gNrm', 'kP.zy')}.xy * 2. - 1.;
${D('kY', v2)} = ${T('gNrm', 'kP.xz')}.xy * 2. - 1.;
${D('kZ', v2)} = ${T('gNrm', 'kP.xy')}.xy * 2. - 1.;
normalW = normalize(kN + (${V3}(0., kX.y, kX.x) * kW.x + ${V3}(kY.x, 0., kY.y) * kW.y + ${V3}(kZ.x, kZ.y, 0.) * kW.z) * ${K}.y);
${wgsl ? 'baseColor = vec4f(baseColor.rgb * mix(vec3f(1.), kC.rgb * 1.55 * mix(.75, 1.1, kC.a), uniforms.gRockP.z), baseColor.a);' : 'baseColor.rgb *= mix(vec3(1.), kC.rgb * 1.55 * mix(.75, 1.1, kC.a), gRockP.z);'}
#endif
`;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: wgsl ? '#ifdef GROCK\nvar gAlbSampler: sampler;\nvar gAlb: texture_2d_array<f32>;\nvar gNrmSampler: sampler;\nvar gNrm: texture_2d_array<f32>;\n#endif\n'
        : '#ifdef GROCK\nuniform highp sampler2DArray gAlb;\nuniform highp sampler2DArray gNrm;\n#endif\n',
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: code }; }
}
/** Give a material the ground's rock: triplanar strata, cracks and lichen (colour multiplied over its own) and relief. */
export function rockSurface(mat, o = {}) {
  const plug = new RockSurface(mat, { scale: 2.6, normal: .9, mix: 1, ...o });
  loadTextures(mat.getScene()).then(t => { if (!t) return; plug.setTextures(t); plug.ready?.(); }); return plug; }
