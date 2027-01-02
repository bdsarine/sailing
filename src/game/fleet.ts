// @ts-nocheck
// Where every moving part of every ship is, in one small picture on the graphics card.
//
// A ship is some fifty pieces: a hull in ten materials, yards that are braced round, batteries that run in and out, masts that
// can go by the board. Each used to be a mesh of its own with a material of its own, and each of those a thing for the processor
// to look at, sort, bind and draw, every frame, and again for the shadows. Now a ship's timber is one mesh (body.ts) whose every
// corner says which part it belongs to, and the card itself puts the corner where that part is: it reads the part's place here.
//
// The picture: three rows to a ship. In the first her parts (three texels each: the rows of a 3 by 4 matrix, from the part's own
// frame to the ship's) and, from LOOKS on, her materials' looks (two texels each: colour and roughness; metal, sky's light,
// shine, and how shot breaks it). The second is her sails' and colours' (cloth.ts), the third the ends of her running rigging (ropes.ts). It is sent once a frame, a few kilobytes for a whole battle.
import { B, engine, scene } from './core';
import '@babylonjs/core/Shaders/shadowMap.vertex';
import '@babylonjs/core/ShadersWGSL/shadowMap.vertex';

export const WIDE = 256, LOOKS = 128, MOST = 40, MANY = 32, HURT = LOOKS + MANY * 2;
const SLOTS = 40, ROWS = 3, D = new Float32Array(WIDE * SLOTS * ROWS * 4), taken = new Uint8Array(SLOTS);
let tex = null, high = 0, stale = true;
export const fleetTex = () => { if (!tex) { tex = new B.RawTexture(D, WIDE, SLOTS * ROWS, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.NEAREST_SAMPLINGMODE, B.Constants.TEXTURETYPE_FLOAT); tex.name = 'fleet'; tex.wrapU = tex.wrapV = B.Texture.CLAMP_ADDRESSMODE; } return tex; };

/** A ship's three rows. The first berth is nobody's: every part in it lies as it was modelled (what has come adrift is drawn from there). */
export function berth() { let i = taken.indexOf(0); if (i < 0) throw new Error('fleet: no berth left'); taken[i] = 1; high = Math.max(high, i + 1); D.fill(0, i * ROWS * WIDE * 4, (i + 1) * ROWS * WIDE * 4); for (let k = 0; k < MOST; k++) setPart(i * ROWS, k, null); return i * ROWS; }
export const unberth = row => { taken[row / ROWS] = 0; };
/** Part k of the ship at row lies as m (a Matrix) has it, in her own frame; null: as modelled; 0: it is not there. */
export function setPart(row, k, m) { let o = (row * WIDE + k * 3) * 4; stale = true;
  if (m === 0) { D.fill(0, o, o + 12); return; } if (!m) { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) D[o++] = r === c ? 1 : 0; return; }
  const q = m.m; for (let r = 0; r < 3; r++) { D[o++] = q[r]; D[o++] = q[4 + r]; D[o++] = q[8 + r]; D[o++] = q[12 + r]; } }
/** Look k of the ship at row. c: linear colour; role: battered.ts HOW, -1 where shot does nothing to it. */
export function setLook(row, k, { c, rough, metal = 0, env = 1, spec = 1, role = -1 }) { stale = true; D.set([c.r, c.g, c.b, rough, metal, env, spec, role], (row * WIDE + LOOKS + k * 2) * 4); }
/** How the ship at row lies in the world (m, her world matrix), and what the picture of her wounds is laid over (lay, battered.ts layOf; or null): after her looks. */
export function setHurt(row, m, lay) { const o = (row * WIDE + HURT) * 4, q = m.m; stale = true; for (let r = 0; r < 3; r++) { D[o + r * 4] = q[r * 4]; D[o + r * 4 + 1] = q[r * 4 + 1]; D[o + r * 4 + 2] = q[r * 4 + 2]; D[o + r * 4 + 3] = q[12 + r]; } if (lay) D.set(lay, o + 12); }
/** The second row of the ship at row (her cloth) and the third (her ropes), to be written to; call touched() after. */
export const clothRow = row => D.subarray((row + 1) * WIDE * 4, (row + 2) * WIDE * 4), ropeRow = row => D.subarray((row + 2) * WIDE * 4, (row + 3) * WIDE * 4);
export const touched = () => { stale = true; };
export const REST = berth();

/** What has to work out its parts' places before they are drawn: body.ts. */
const before = new Set();
export const posing = f => { before.add(f); return () => before.delete(f); };
let frame = -1;
/** Before anything of a frame is drawn, in whichever scene: what moved is put in its place, and the picture sent if it changed. */
function send(stage) { for (const f of before) f(stage); if (!stale || !high) return; stale = false; const t = fleetTex(); engine.updateTextureData(t.getInternalTexture(), D.subarray(0, WIDE * high * ROWS * 4), 0, 0, WIDE, high * ROWS, 0, 0, false); }
const seen = new WeakSet();
/** Have this scene's ships kept in place (once for each scene that draws one). */
export function keepPosed(stage) { if (seen.has(stage) || globalThis.__HEADLESS) return; seen.add(stage); stage.onBeforeRenderObservable.add(() => send(stage)); }

/* ---------- in the shaders ---------- */
const GL = 'attribute float partAt;attribute vec2 fleetAt;uniform highp sampler2D fleet;\nvec4 fleetT(int x,float y){ return texelFetch(fleet,ivec2(x,int(y)),0); }\n';
const WG = 'attribute partAt: f32;attribute fleetAt: vec2f;var fleet: texture_2d<f32>;\nfn fleetT(x: i32,y: f32)->vec4f{ return textureLoad(fleet,vec2i(x,i32(y)),0); }\n';
/** partAt: the part, and 64 times the look. fleetAt: the ship's row for her parts, and for her looks (the same for every corner: one value a mesh). */
const PUT_GL = '{ int fk=int(mod(partAt+.5,64.))*3; vec4 f0=fleetT(fk,fleetAt.x); vec4 f1=fleetT(fk+1,fleetAt.x); vec4 f2=fleetT(fk+2,fleetAt.x); vec4 fp=vec4(positionUpdated,1.); positionUpdated=vec3(dot(f0,fp),dot(f1,fp),dot(f2,fp));\n#ifdef NORMAL\nnormalUpdated=vec3(dot(f0.xyz,normalUpdated),dot(f1.xyz,normalUpdated),dot(f2.xyz,normalUpdated));\n#endif\n}\n';
const PUT_WG = '{ let fk: i32=(i32(vertexInputs.partAt+.5)%64)*3; let f0=fleetT(fk,vertexInputs.fleetAt.x); let f1=fleetT(fk+1,vertexInputs.fleetAt.x); let f2=fleetT(fk+2,vertexInputs.fleetAt.x); let fp=vec4f(positionUpdated,1.); positionUpdated=vec3f(dot(f0,fp),dot(f1,fp),dot(f2,fp));\n#ifdef NORMAL\nnormalUpdated=vec3f(dot(f0.xyz,normalUpdated),dot(f1.xyz,normalUpdated),dot(f2.xyz,normalUpdated));\n#endif\n}\n';

/** In a material of a ship's timber: its corners go where their part is, and each wears the look it was given. map: how it shines is in a picture of its own. */
export class Posed extends B.MaterialPluginBase {
  constructor(m, map) { super(m, 'Posed', 300, { POSED: false, LOOKMAP: false }); this.map = map; this._enable(true); }
  prepareDefines(d) { d.POSED = true; d.LOOKMAP = this.map; }
  getClassName() { return 'Posed'; }
  isCompatible() { return true; }
  getAttributes(list) { list.push('partAt', 'fleetAt'); }
  getSamplers(list) { list.push('fleet'); }
  hasTexture(t) { return t === tex; }
  bindForSubMesh(ubo) { ubo.setTexture('fleet', fleetTex()); }
  getCustomCode(type, lang) { const w = lang === B.ShaderLanguage.WGSL;
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: (w ? WG : GL) + `${w ? 'varying vLook: vec2f;' : 'varying vec2 vLook;'}\n`, CUSTOM_VERTEX_UPDATE_POSITION: w ? PUT_WG : PUT_GL,
      // (what has come off her is no part of her side any more, and is not shot about with it: 32 more)
      CUSTOM_VERTEX_MAIN_END: w ? 'vertexOutputs.vLook=vec2f(floor(vertexInputs.partAt/64.)+select(0.,32.,vertexInputs.fleetAt.x!=vertexInputs.fleetAt.y),vertexInputs.fleetAt.y);' : 'vLook=vec2(floor(partAt/64.)+(fleetAt.x!=fleetAt.y?32.:0.),fleetAt.y);' };
    const at = w ? 'fragmentInputs.vLook' : 'vLook', v4 = w ? 'let' : 'vec4';
    const get = i => w ? `textureLoad(fleet,vec2i(${LOOKS + i}+2*(i32(${at}.x+.5)%32),i32(${at}.y+.5)),0)` : `texelFetch(fleet,ivec2(${LOOKS + i}+2*int(mod(${at}.x+.5,32.)),int(${at}.y+.5)),0)`;
    // (hT: the numbers of her wounds' picture; hTo: a way in the world, as it is in her own frame; hAtP: a place. WebGPU lets so few things through from corner to pixel that these are worked out here)
    const hurt = w ? `fn hT(k: f32)->vec4f{ return textureLoad(fleet,vec2i(${HURT + 3}+i32(k),i32(fragmentInputs.vLook.y+.5)),0); }\nfn hR(k: i32)->vec4f{ return textureLoad(fleet,vec2i(${HURT}+k,i32(fragmentInputs.vLook.y+.5)),0); }\nfn hTo(v: vec3f)->vec3f{ return vec3f(dot(hR(0).xyz,v),dot(hR(1).xyz,v),dot(hR(2).xyz,v)); }\nfn hAtP(v: vec3f)->vec3f{ return hTo(v-vec3f(hR(0).w,hR(1).w,hR(2).w)); }\n`
      : `vec4 hT(float k){ return texelFetch(fleet,ivec2(${HURT + 3}+int(k),int(vLook.y+.5)),0); }\nvec4 hR(int k){ return texelFetch(fleet,ivec2(${HURT}+k,int(vLook.y+.5)),0); }\nvec3 hTo(vec3 v){ return vec3(dot(hR(0).xyz,v),dot(hR(1).xyz,v),dot(hR(2).xyz,v)); }\nvec3 hAtP(vec3 v){ return hTo(v-vec3(hR(0).w,hR(1).w,hR(2).w)); }\n`;
    return { CUSTOM_FRAGMENT_DEFINITIONS: `${w ? 'varying vLook: vec2f;var fleet: texture_2d<f32>;var<private> look0: vec4f;var<private> look1: vec4f;' : 'varying vec2 vLook;uniform highp sampler2D fleet;vec4 look0;vec4 look1;'}\n#ifdef WOUNDS\n${hurt}#endif\n`,
      CUSTOM_FRAGMENT_MAIN_BEGIN: `look0=${get(0)};look1=${get(1)};if(${at}.x>31.5){look1.w=-1.;}\n`,
      CUSTOM_FRAGMENT_UPDATE_ALPHA: 'surfaceAlbedo*=look0.rgb;\n',
      CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: '#ifndef LOOKMAP\nmetallicRoughness.r=look1.x;metallicRoughness.g=look0.w;\n#endif\n',
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: '#ifdef REFLECTION\nfinalIrradiance*=look1.y;finalRadianceScaled*=look1.y;\n#endif\n#ifdef SPECULARTERM\nfinalSpecularScaled*=look1.z;\n#endif\n' }; }
}

/* ---------- in the shadow maps ---------- */
/** Babylon draws shadows with a shader of its own, which knows nothing of a material's plugins: the same lines are put into that. */
const shades = [{ on: 'POSED', gl: [GL, PUT_GL], wg: [WG, PUT_WG] }];
/** Something else that has the card shape it: what goes into the shadows' shader for it. Meshes say which they are: mesh._posed = on. */
export const shadesAs = (on, gl, wg) => { shades.push({ on, gl, wg }); };
let patched = false;
function patch() { if (patched) return; patched = true; for (const { on, gl, wg } of shades) for (const [store, [defs, put]] of [[B.ShaderStore.ShadersStore, gl], [B.ShaderStore.ShadersStoreWGSL, wg]]) { const k = 'shadowMapVertexShader', s = store[k];
    store[k] = s.replace('#define CUSTOM_VERTEX_DEFINITIONS', () => `#ifdef ${on}\n${defs}#endif\n#define CUSTOM_VERTEX_DEFINITIONS`).replace('#include<instancesVertex>', () => `#ifdef ${on}\n${put}#endif\n#include<instancesVertex>`); } }
/** Let shadow generator sg cast what is posed here. */
export function castsPosed(sg) { patch(); const old = sg._prepareShadowDefines, was = sg.onBeforeShadowMapRenderObservable;
  sg.customShaderOptions = { shaderName: 'shadowMap', attributes: ['partAt', 'fleetAt', 'slackAt'], samplers: ['fleet'] };
  sg._prepareShadowDefines = function (sub, inst, defines, tr) { const on = sub.getMesh()._posed; if (on) defines.push('#define ' + on); return old.call(this, sub, inst, defines, tr); };
  let posed = false; sg.onBeforeShadowMapRenderMeshObservable.add(m => { posed = !!m._posed; }); was.add(e => { if (posed) e.setTexture('fleet', fleetTex()); }); return sg; }

/** One value for a whole mesh, where a shader looks for one to each corner. */
export const oneFor = (poses, looks = poses) => new B.VertexBuffer(engine, new Float32Array([poses, looks]), 'fleetAt', false, false, 2, true);
