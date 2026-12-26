// @ts-nocheck
// The raid's people as real figures: models/men.glb (Quaternius bodies; Universal Animation Library and KayKit clips, see
// tools/blender/build_men.py) and models/men.json (what each clip does: a gait's ground speed, when a stroke lands).
// Every clip is baked once into a texture of bone matrices (30 frames a second); each man is a thin instance that carries
// two points in that texture and a weight between them. The vertex shader reads both, each between its two nearest baked
// frames, and mixes them: clips cross-fade instead of popping, gaits blend by speed, and slow playback stays smooth.
// Hundreds of animated men still cost one draw call per look.
import { B, V3 } from '../game/core';
import '../render/meshopt';
import { cloth, finishFigure } from './finish';
import { palette, flushLook } from './palette';
import { settleKnees } from './knees';

/** The looks in men.glb (one mesh each), as men.json lists them once loaded. */
export let LOOKS = ['pirate_a', 'pirate_b', 'pirate_c', 'pirate_d', 'bucc', 'soldier', 'militia_a', 'militia_b', 'folk'];
/** The five fighters (tools/men/build_fighters.py): one of each, always on the player's side: the raid's crews (view.ts), his own
 *  ship's hands (game/hands.ts) and his boarders (game/boarders.ts). */
export const FIGHTERS = ['fighter_bstylez', 'fighter_bill', 'fighter_chefry', 'fighter_chaz', 'fighter_dpop'];
const FPS = 30;
/** Clips that hardly stir (a man standing, on guard, at his oar) are kept at so many rows a second instead: the shader fills in between. */
const SLOW = { idle: 5, didle: 5, hidle: 5, qidle: 5, bidle: 5, gguard: 5, guard: 10, idle2: 15, sit: 10 };

/* ---------- the shader: two clip positions, each read between baked frames, mixed by a weight ----------
 Per instance: x = frame A (fractional, absolute row in the texture), y = frame B, z = weight of B, w = how his body turns above
 the waist, whatever the clips do: round (looking where he will go), forward and sideways, packed into one number (packBody).
 How far each bone goes with that (the small of the back a little, the head more than the chest) and where his waist is
 travel in the last column of the bone matrices, which is otherwise always 0 0 0 1: no more texture reads, no more attributes.
 The last column of each man's own matrix is as idle, and carries the rest:
   0: a third clip position, for his body above the waist alone (a cut while his legs run on), and 2: its weight. It is hung on
      the waist of the legs under it; a man who has none costs nothing more.
   1: the ground under him and the length of his stride (packGround): his feet are raised or lowered to the slope they stand on,
      the most at the sole and not at all at the hips, and set nearer together or further apart than the clip has them.
 Replaces Babylon's own baked-animation include (only the men use it), for both WebGL and WebGPU. */
const TWIST = '0.0043', BEND = '0.0047';   // a step of each, radians
/** Turned round (+ his right), bowed (+ forward) and leaning (+ his right) above the waist, radians, as one number the shader takes apart. */
const packBody = (t, b, s) => 1 + Math.max(0, Math.min(511, Math.round(t / +TWIST) + 256)) + 512 * Math.max(0, Math.min(255, Math.round(b / +BEND) + 128)) + 131072 * Math.max(0, Math.min(127, Math.round(s / +BEND) + 64));
/** How much of that each bone takes. */
const BODY = { Abdomen: .35, Torso: .68, Chest: 1, 'Shoulder.L': 1, 'UpperArm.L': 1, 'LowerArm.L': 1, 'Hand.L': 1, 'Shoulder.R': 1, 'UpperArm.R': 1, 'LowerArm.R': 1, 'Hand.R': 1, Neck: 1.15, Head: 1.3 };
/** The slope he stands on, as rise per metre to his right and ahead (each within .9), and his stride against the clip's (.6 to 1.2), as one number. */
const SLOPE = .9, packGround = (sx, sz, q) => 1 + Math.max(0, Math.min(254, Math.round(sx / SLOPE * 127) + 127)) + 256 * Math.max(0, Math.min(254, Math.round(sz / SLOPE * 127) + 127)) + 65536 * Math.max(0, Math.min(60, Math.round((q - .6) * 100)));
/** The figures' own axes, as the file has them: hundreds of metres, z up, x to his left, y behind him. */
const OWN = '100.0';
/** How much of the ground's slope (and of the stride) a height takes: all of it at the sole, none at the hip. The same in both shaders and in probe(). */
const FALL = [1.15, .83], fall = y => Math.max(0, Math.min(1, FALL[0] - y / FALL[1]));
const S = B.ShaderStore;
S.IncludesShadersStore.bakedVertexAnimationDeclaration = `#ifdef BAKED_VERTEX_ANIMATION_TEXTURE
uniform float bakedVertexAnimationTime;
#if !defined(WEBGL2) && !defined(WEBGPU)
uniform vec2 bakedVertexAnimationTextureSizeInverted;
#endif
uniform vec4 bakedVertexAnimationSettings;uniform sampler2D bakedVertexAnimationTexture;
#ifdef INSTANCES
attribute vec4 bakedVertexAnimationSettingsInstanced;
#endif
mat4 readMatrixFromRawSamplerVAT(sampler2D smp,float index,float frame){
#if defined(WEBGL2) || defined(WEBGPU)
int offset=int(index)*4;int frameUV=int(frame);return mat4(texelFetch(smp,ivec2(offset,frameUV),0),texelFetch(smp,ivec2(offset+1,frameUV),0),texelFetch(smp,ivec2(offset+2,frameUV),0),texelFetch(smp,ivec2(offset+3,frameUV),0));
#else
float offset=index*4.0;float frameUV=(frame+0.5)*bakedVertexAnimationTextureSizeInverted.y;float dx=bakedVertexAnimationTextureSizeInverted.x;
return mat4(texture2D(smp,vec2(dx*(offset+0.5),frameUV)),texture2D(smp,vec2(dx*(offset+1.5),frameUV)),texture2D(smp,vec2(dx*(offset+2.5),frameUV)),texture2D(smp,vec2(dx*(offset+3.5),frameUV)));
#endif
}
vec3 bodyTurn(vec3 v,vec3 s,vec3 c){v=vec3(c.z*v.x-s.z*v.z,v.y,s.z*v.x+c.z*v.z);v=vec3(v.x,c.y*v.y-s.y*v.z,s.y*v.y+c.y*v.z);return vec3(c.x*v.x+s.x*v.y,c.x*v.y-s.x*v.x,v.z);}
mat4 vatPose(float idx,vec4 s,vec3 u){
float a0=floor(s.x);mat4 m=readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,idx,a0);float ta=s.x-a0;
if(ta>0.002){m+=(readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,idx,a0+1.0)-m)*ta;}
if(s.z>0.002){float b0=floor(s.y);mat4 n=readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,idx,b0);float tb=s.y-b0;
if(tb>0.002){n+=(readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,idx,b0+1.0)-n)*tb;}m+=(n-m)*s.z;}
if(u.z>0.002&&m[0].w>0.01){float c0=floor(u.x);mat4 n=readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,idx,c0);float tc=u.x-c0;
if(tc>0.002){n+=(readMatrixFromRawSamplerVAT(bakedVertexAnimationTexture,idx,c0+1.0)-n)*tc;}
n[3].xyz+=vec3(m[3].w-n[3].w,m[1].w-n[1].w,m[2].w-n[2].w)/m[0].w;n[0].w=m[0].w;n[1].w=m[1].w;n[2].w=m[2].w;n[3].w=m[3].w;m+=(n-m)*(min(1.0,m[0].w*1.45)*u.z);}
return m;}
#endif
`;
const glslInf = (i, ix, w) => `#if NUM_BONE_INFLUENCERS>${i}\nVATInfluence+=vatPose(${ix},VS,VU)*${w};\n#endif\n`;
S.IncludesShadersStore.bakedVertexAnimation = `#ifdef BAKED_VERTEX_ANIMATION_TEXTURE
{
#ifdef INSTANCES
vec4 VS=bakedVertexAnimationSettingsInstanced;vec3 VU=vec3(finalWorld[0].w,finalWorld[1].w,finalWorld[2].w);finalWorld[0].w=0.;finalWorld[1].w=0.;finalWorld[2].w=0.;
#else
vec4 VS=bakedVertexAnimationSettings;vec3 VU=vec3(0.);
#endif
mat4 VATInfluence=vatPose(matricesIndices[0],VS,VU)*matricesWeights[0];
${glslInf(1, 'matricesIndices[1]', 'matricesWeights[1]')}${glslInf(2, 'matricesIndices[2]', 'matricesWeights[2]')}${glslInf(3, 'matricesIndices[3]', 'matricesWeights[3]')}${glslInf(4, 'matricesIndicesExtra[0]', 'matricesWeightsExtra[0]')}${glslInf(5, 'matricesIndicesExtra[1]', 'matricesWeightsExtra[1]')}${glslInf(6, 'matricesIndicesExtra[2]', 'matricesWeightsExtra[2]')}${glslInf(7, 'matricesIndicesExtra[3]', 'matricesWeightsExtra[3]')}float bk=VATInfluence[0].w;
if(VS.w>.5&&bk>.01){vec3 pv=vec3(VATInfluence[3].w-1.,VATInfluence[1].w,VATInfluence[2].w)/bk;float c0=VS.w-1.;float c2=floor(c0/131072.);c0-=c2*131072.;float c1=floor(c0/512.);c0-=c1*512.;
vec3 an=vec3((c0-256.)*${TWIST},(c1-128.)*${BEND},(c2-64.)*${BEND})*bk;vec3 sn=sin(an),cn=cos(an);
for(int i=0;i<4;i++){vec3 v=VATInfluence[i].xyz;if(i==3)v-=pv;v=bodyTurn(v,sn,cn);if(i==3)v+=pv;VATInfluence[i].xyz=v;}}
VATInfluence[0].w=0.;VATInfluence[1].w=0.;VATInfluence[2].w=0.;VATInfluence[3].w=1.;
if(VU.y>.5){float g0=VU.y-1.;float g2=floor(g0/65536.);g0-=g2*65536.;float g1=floor(g0/256.);g0-=g1*256.;vec3 q=(VATInfluence*vec4(positionUpdated,1.)).xyz;
float fl=clamp(${FALL[0]}-q.z*${OWN}/${FALL[1]},0.,1.);float dy=q.y*(g2*.01-.4)*fl;VATInfluence[3].y+=dy;VATInfluence[3].z-=((g0-127.)*q.x+(g1-127.)*(q.y+dy))*fl*${(SLOPE / 127).toFixed(6)};}
finalWorld=finalWorld*VATInfluence;}
#endif
`;
S.IncludesShadersStoreWGSL.bakedVertexAnimationDeclaration = `#ifdef BAKED_VERTEX_ANIMATION_TEXTURE
uniform bakedVertexAnimationTime: f32;uniform bakedVertexAnimationSettings: vec4<f32>;var bakedVertexAnimationTexture : texture_2d<f32>;
#ifdef INSTANCES
attribute bakedVertexAnimationSettingsInstanced : vec4<f32>;
#endif
fn readMatrixFromRawSamplerVAT(smp : texture_2d<f32>,index : f32,frame : f32)->mat4x4<f32>
{let offset=i32(index)*4;let frameUV=i32(frame);let m0=textureLoad(smp,vec2<i32>(offset+0,frameUV),0);let m1=textureLoad(smp,vec2<i32>(offset+1,frameUV),0);let m2=textureLoad(smp,vec2<i32>(offset+2,frameUV),0);let m3=textureLoad(smp,vec2<i32>(offset+3,frameUV),0);return mat4x4<f32>(m0,m1,m2,m3);}
fn bodyTurn(p : vec3<f32>,s : vec3<f32>,c : vec3<f32>)->vec3<f32>{var v=vec3<f32>(c.z*p.x-s.z*p.z,p.y,s.z*p.x+c.z*p.z);v=vec3<f32>(v.x,c.y*v.y-s.y*v.z,s.y*v.y+c.y*v.z);return vec3<f32>(c.x*v.x+s.x*v.y,c.x*v.y-s.x*v.x,v.z);}
fn vatPose(smp : texture_2d<f32>,idx : f32,s : vec4<f32>,u : vec3<f32>)->mat4x4<f32>{
let a0=floor(s.x);var m=readMatrixFromRawSamplerVAT(smp,idx,a0);let ta=s.x-a0;
if(ta>0.002){let m1=readMatrixFromRawSamplerVAT(smp,idx,a0+1.0);m=m+(m1-m)*ta;}
if(s.z>0.002){let b0=floor(s.y);var n=readMatrixFromRawSamplerVAT(smp,idx,b0);let tb=s.y-b0;
if(tb>0.002){let n1=readMatrixFromRawSamplerVAT(smp,idx,b0+1.0);n=n+(n1-n)*tb;}m=m+(n-m)*s.z;}
if(u.z>0.002&&m[0].w>0.01){let c0=floor(u.x);var n=readMatrixFromRawSamplerVAT(smp,idx,c0);let tc=u.x-c0;
if(tc>0.002){let n1=readMatrixFromRawSamplerVAT(smp,idx,c0+1.0);n=n+(n1-n)*tc;}
let d=vec3<f32>(m[3].w-n[3].w,m[1].w-n[1].w,m[2].w-n[2].w)/m[0].w;
n=mat4x4<f32>(vec4<f32>(n[0].xyz,m[0].w),vec4<f32>(n[1].xyz,m[1].w),vec4<f32>(n[2].xyz,m[2].w),vec4<f32>(n[3].xyz+d,m[3].w));m=m+(n-m)*(min(1.0,m[0].w*1.45)*u.z);}
return m;}
#endif
`;
const wgslInf = (i, ix, w) => `#if NUM_BONE_INFLUENCERS>${i}\nVATInfluence=VATInfluence+vatPose(bakedVertexAnimationTexture,vertexInputs.${ix},VS,VU)*vertexInputs.${w};\n#endif\n`;
S.IncludesShadersStoreWGSL.bakedVertexAnimation = `#ifdef BAKED_VERTEX_ANIMATION_TEXTURE
{
#ifdef INSTANCES
let VS=vertexInputs.bakedVertexAnimationSettingsInstanced;let VU=vec3<f32>(finalWorld[0].w,finalWorld[1].w,finalWorld[2].w);
finalWorld=mat4x4<f32>(vec4<f32>(finalWorld[0].xyz,0.0),vec4<f32>(finalWorld[1].xyz,0.0),vec4<f32>(finalWorld[2].xyz,0.0),finalWorld[3]);
#else
let VS=uniforms.bakedVertexAnimationSettings;let VU=vec3<f32>(0.0);
#endif
var VATInfluence : mat4x4<f32>=vatPose(bakedVertexAnimationTexture,vertexInputs.matricesIndices[0],VS,VU)*vertexInputs.matricesWeights[0];
${wgslInf(1, 'matricesIndices[1]', 'matricesWeights[1]')}${wgslInf(2, 'matricesIndices[2]', 'matricesWeights[2]')}${wgslInf(3, 'matricesIndices[3]', 'matricesWeights[3]')}${wgslInf(4, 'matricesIndicesExtra[0]', 'matricesWeightsExtra[0]')}${wgslInf(5, 'matricesIndicesExtra[1]', 'matricesWeightsExtra[1]')}${wgslInf(6, 'matricesIndicesExtra[2]', 'matricesWeightsExtra[2]')}${wgslInf(7, 'matricesIndicesExtra[3]', 'matricesWeightsExtra[3]')}let bk=VATInfluence[0].w;
if(VS.w>0.5&&bk>0.01){let pv=vec3<f32>(VATInfluence[3].w-1.0,VATInfluence[1].w,VATInfluence[2].w)/bk;var c0=VS.w-1.0;let c2=floor(c0/131072.0);c0=c0-c2*131072.0;let c1=floor(c0/512.0);c0=c0-c1*512.0;
let an=vec3<f32>((c0-256.0)*${TWIST},(c1-128.0)*${BEND},(c2-64.0)*${BEND})*bk;let sn=sin(an);let cn=cos(an);
VATInfluence=mat4x4<f32>(vec4<f32>(bodyTurn(VATInfluence[0].xyz,sn,cn),0.0),vec4<f32>(bodyTurn(VATInfluence[1].xyz,sn,cn),0.0),vec4<f32>(bodyTurn(VATInfluence[2].xyz,sn,cn),0.0),vec4<f32>(bodyTurn(VATInfluence[3].xyz-pv,sn,cn)+pv,1.0));
}else{VATInfluence=mat4x4<f32>(vec4<f32>(VATInfluence[0].xyz,0.0),vec4<f32>(VATInfluence[1].xyz,0.0),vec4<f32>(VATInfluence[2].xyz,0.0),vec4<f32>(VATInfluence[3].xyz,1.0));}
if(VU.y>0.5){var g0=VU.y-1.0;let g2=floor(g0/65536.0);g0=g0-g2*65536.0;let g1=floor(g0/256.0);g0=g0-g1*256.0;let q=(VATInfluence*vec4<f32>(positionUpdated,1.0)).xyz;
let fl=clamp(${FALL[0]}-q.z*${OWN}/${FALL[1]},0.0,1.0);let dy=q.y*(g2*0.01-0.4)*fl;
VATInfluence[3]=VATInfluence[3]+vec4<f32>(0.0,dy,-((g0-127.0)*q.x+(g1-127.0)*(q.y+dy))*fl*${(SLOPE / 127).toFixed(6)},0.0);}
finalWorld=finalWorld*VATInfluence;}
#endif
`;

/** Work done a little at a time while a game goes on: await breathe() between the parts. Each spell is 6 ms, or a quarter of what the
 *  last pause took where frames are slow, so that it still gets done there. */
function spells() { let spell = 6, until = performance.now() + spell;
  return async () => { const now = performance.now(); if (now < until) return; await new Promise(resolve => setTimeout(resolve, 0)); const then = performance.now(); spell = Math.max(6, Math.min(250, (then - now) / 4)); until = then + spell; }; }

/** A figure seen from far off hangs on the n bones that move each corner the most: that many fewer places in the texture to read. */
function fewerBones(m, n) {
  const K = B.VertexBuffer, J = Array.from(m.getVerticesData(K.MatricesIndicesKind)), W = Array.from(m.getVerticesData(K.MatricesWeightsKind));
  for (let i = 0; i < W.length; i += 4) { const q = [0, 1, 2, 3].map(c => [W[i + c], J[i + c]]).sort((a, b) => b[0] - a[0]), sum = q.slice(0, n).reduce((a, b) => a + b[0], 0) || 1;
    q.forEach(([w, j], c) => { W[i + c] = c < n ? w / sum : 0; J[i + c] = j; }); }
  m.setVerticesData(K.MatricesIndicesKind, J); m.setVerticesData(K.MatricesWeightsKind, W); m.numBoneInfluencers = n;
}
/** A figure that only throws a shadow needs no colours and no edges: its corners are joined, which leaves a quarter of them to pose. */
function weld(m) {
  const K = B.VertexBuffer, P = m.getVerticesData(K.PositionKind), J = m.getVerticesData(K.MatricesIndicesKind), W = m.getVerticesData(K.MatricesWeightsKind), I = m.getIndices();
  const at = new Map(), of = [], p = [], j = [], w = [], idx = [];
  for (let i = 0; i < P.length / 3; i++) { const k = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 1e4)).join(); let q = at.get(k);
    if (q === undefined) { at.set(k, q = p.length / 3); for (let c = 0; c < 3; c++) p.push(P[i * 3 + c]); for (let c = 0; c < 4; c++) { j.push(J[i * 4 + c]); w.push(W[i * 4 + c]); } } of.push(q); }
  for (let t = 0; t < I.length; t += 3) { const a = of[I[t]], b = of[I[t + 1]], c = of[I[t + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  for (const k of m.getVerticesDataKinds()) m.removeVerticesData(k);
  m.setVerticesData(K.PositionKind, p); m.setVerticesData(K.MatricesIndicesKind, j); m.setVerticesData(K.MatricesWeightsKind, w); m.setIndices(idx, p.length / 3);
}
/** The same figure with the triangles left out that can't be missed at a distance (men.worker.ts says which): no corner of what is left stands
 *  farther than FAR's from the figure as it was, and its colours keep their edges. It is drawn with the figure's own corners. */
function lighter(m, name, idx) {
  const c = new B.Mesh(name, m.getScene()), n = m.getTotalVertices(); c.parent = m.parent; c.position.copyFrom(m.position); c.scaling.copyFrom(m.scaling); if (m.rotationQuaternion) c.rotationQuaternion = m.rotationQuaternion.clone(); else c.rotation.copyFrom(m.rotation);
  for (const k of m.getVerticesDataKinds()) c.setVerticesBuffer(m.getVertexBuffer(k), false, n);
  c.setIndices(idx, n); c.skeleton = m.skeleton; c.numBoneInfluencers = m.numBoneInfluencers; c.doNotSyncBoundingInfo = true; c.of = m.name; c.shade = true; return c; }
/** Asks a worker for the lighter figures, one at a time: ask(name, p, c, i) resolves to the triangles for each of FAR, or null if there is no worker to ask. */
function asker() {
  let w = null; const waits = new Map(), end = e => { if (w) console.warn('No lighter figures:', e?.message || e); w?.terminate(); w = null; for (const f of waits.values()) f(null); waits.clear(); };
  try { w = new Worker(new URL('./men.worker.ts', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { if (data.error) return end(data.error); waits.get(data.name)?.(data.out); waits.delete(data.name); }; w.onerror = w.onmessageerror = end; } catch (e) { end(e); }
  return { ask: (name, p, c, i) => !w ? Promise.resolve(null) : new Promise(done => { waits.set(name, done); setTimeout(() => { if (waits.delete(name)) done(null); }, 30000); const P = Float32Array.from(p), C = c ? Float32Array.from(c) : null, I = Uint32Array.from(i); w.postMessage({ name, P, C, I, far: FAR.map(f => f[1]) }, [P.buffer, I.buffer, ...(C ? [C.buffer] : [])]); }),
    end: () => { w?.terminate(); w = null; } }; }
/** The lighter figures, and how far (m) their surface may stand from the full one's: less than half a pixel of a sharp screen at 45 m
 *  for the one that is seen, less than a texel of the nearest shadow for the other. */
const FAR = [['_m', .008], ['_s', .012]];
/** max: the most men of one look at once. o, for figures that are not the raid's (the ships' crews: game/hands.ts):
 *  meta: where their json is; far: two lighter figures of each look besides, one to be seen at a distance and one that only throws the shadow (view.ts); material: what to draw them with, linear: which takes its colours as light, not as a screen has them; own: a set apart, which leaves LOOKS and the raid's kept palette alone. */
export async function loadMen(scene, url, max = 260, o: any = {}) {
  const metaUrl = o.meta || window.MEN_META_URL || url.replace(/\.glb$/, '.json');   // the packaged game gives the model as data, so it names the json separately
  const [c, meta] = await Promise.all([B.LoadAssetContainerAsync(url, scene, { pluginExtension: '.glb' }),
    fetch(metaUrl).then(r => r.ok ? r.json() : { clips: {} }).catch(() => ({ clips: {} }))]);
  c.addAllToScene(); const breathe = spells();
  // each look's height and breadth, and the company it dresses (crew, bucc, soldier, militia, folk)
  const lookMeta = meta.looks || {};
  const names = Object.keys(lookMeta).length ? Object.keys(lookMeta) : LOOKS; if (!o.own) LOOKS = names;
  const lookGroups = {};
  for (const [k, v] of Object.entries(lookMeta)) (lookGroups[v.group] = lookGroups[v.group] || []).push(k);
  const meshes = {}, root = c.meshes[0];
  for (const m of c.meshes) if (names.includes(m.name)) meshes[m.name] = m;
  const anyMesh = meshes[names[0]], skel = anyMesh.skeleton, nb = skel.bones.length, per = (nb + 1) * 16;
  for (const g of c.animationGroups) g.stop();
  // bake: every clip, frame by frame, into one tall texture
  const clips = {}; let total = 0;
  const groups = c.animationGroups.filter(g => g.targetedAnimations.length);
  for (const g of groups) { const fps = g.targetedAnimations[0].animation.framePerSecond || 60, len = Math.max(0, Math.round((g.to - g.from) / fps * FPS)) / FPS, n = Math.max(1, Math.round(len * (meta.clips?.[g.name]?.rate || SLOW[g.name] || FPS)) + 1);
    const m = meta.clips?.[g.name] || {};
    clips[g.name] = { name: g.name, start: total, n, len, rate: len ? (n - 1) / len : FPS, yaw: m.yaw || null, jog: m.jog, run: m.run, loop: m.loop ?? true, fwd: m.fwd || 0, left: m.left || 0, hit: m.hit, moveF: m.moveF || 0,
      root: m.root || null, g, fps }; total += n; }
  const layout = JSON.stringify([skel.bones.map(b => b.name),
    groups.map(g => [g.name, g.from, g.to, clips[g.name].n, clips[g.name].fps])]);
  // A yielded bake must never draw the unposed source figures.
  const visible = c.meshes.map(m => m.isVisible);
  for (const m of c.meshes) m.isVisible = false;
  const data = await (o.own ? (_u, _l, sample) => sample() : palette)(url, layout, async () => {
    const rows = new Float32Array(per * total);
    root.computeWorldMatrix(true);
    for (const k of Object.values(clips)) {
      const g = k.g;
      g.start(false, 1, g.from, g.to);
      g.pause();
      try {
        for (let i = 0; i < k.n; i++) {
          g.goToFrame(Math.min(g.to, g.from + i * k.fps / k.rate));
          for (const tn of c.transformNodes) tn.computeWorldMatrix(true);
          skel.prepare(true);
          const mats = skel.getTransformMatrices(anyMesh);
          rows.set(mats.subarray(0, per), (k.start + i) * per);
          await breathe();
        }
      } finally { g.stop(); }
    }
    settleKnees(anyMesh, rows, per, clips);
    // each bone's share in the turning of the body, and the waist it turns about (skeleton space), in the matrices' spare column
    const waist = skel.bones.findIndex(b => b.name === 'Abdomen'), w0 = waist < 0 ? null : skel.bones[waist].getAbsoluteInverseBindMatrix().clone().invert().getTranslation(), share = skel.bones.map(b => BODY[b.name] || 0);
    if (w0) for (let f = 0; f < total; f++) { const o = f * per, a = o + waist * 16, px = w0.x * rows[a] + w0.y * rows[a + 4] + w0.z * rows[a + 8] + rows[a + 12], py = w0.x * rows[a + 1] + w0.y * rows[a + 5] + w0.z * rows[a + 9] + rows[a + 13], pz = w0.x * rows[a + 2] + w0.y * rows[a + 6] + w0.z * rows[a + 10] + rows[a + 14];
      share.forEach((k, i) => { if (k) { const q = o + i * 16; rows[q + 3] = k; rows[q + 7] = k * py; rows[q + 11] = k * pz; rows[q + 15] = 1 + k * px; } }); }
    return rows;
  }).catch(error => { c.dispose(); throw error; });
  for (const k of Object.values(clips)) delete k.g;
  // the poses are in the picture now: the bones never move again, and need not be worked out anew for every frame
  skel.prepare(true); skel.prepare = () => {};
  const tex = B.RawTexture.CreateRGBATexture(data, (nb + 1) * 4, total, scene, false, false, B.Texture.NEAREST_SAMPLINGMODE, B.Constants.TEXTURETYPE_FLOAT);
  const mgr = new B.BakedVertexAnimationManager(scene); mgr.texture = tex; mgr.time = 0;
  // the figures: stay where the loader put them (their world matrix turns glTF's right hand into Babylon's left);
  // each man's placement D is carried through that: instance = W D W^-1
  let mat = o.material?.(cloth(scene));
  if (!mat) { mat = new B.StandardMaterial('menM', scene); mat.specularColor = new B.Color3(.06, .06, .06); mat.diffuseTexture = cloth(scene); }
  const crowds = {}, all = [...names];   // (names is LOOKS: the figures made here are no looks of their own)
  const helper = o.far ? asker() : null;
    for (const name of all) { const m = meshes[name]; if (!m) continue;
    await breathe();
    if (!m.shade) finishFigure(m, anyMesh, o.linear);
    if (!m.shade && o.bones?.(name)) fewerBones(m, o.bones(name));
    // o.shades: a copy of the lightest figure that is never seen, only thrown as a shadow (hands.ts)
    if (o.shades && name.endsWith('_f')) { const c2 = m.clone(name.slice(0, -1) + 's', null); c2.makeGeometryUnique(); weld(c2); c2.numBoneInfluencers = m.numBoneInfluencers; c2.shade = true; c2.layerMask = 0; meshes[c2.name] = c2; all.push(c2.name); c.meshes.push(c2); visible.push(true); c2.isVisible = false; }
    if (helper && !m.of) { const K = B.VertexBuffer, got = await helper.ask(name, m.getVerticesData(K.PositionKind), m.getVerticesData(K.ColorKind), m.getIndices());
      if (got) FAR.forEach(([suf], q) => { const c2 = lighter(m, name + suf, got[q]); if (suf === '_s') c2.layerMask = 0; meshes[c2.name] = c2; all.push(c2.name); c.meshes.push(c2); visible.push(true); c2.isVisible = false; }); }
    m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.bakedVertexAnimationManager = mgr;
    m.hasVertexAlpha = false;   // glTF's RGBA vertex colours would put the men in the blended pass, drawn over the water they wade in
    const W = m.computeWorldMatrix(true).clone(), Wi = W.clone().invert();
    const M = new Float32Array(max * 16), Sb = new Float32Array(max * 4);
    m.thinInstanceSetBuffer('matrix', M, 16, false); m.thinInstanceSetBuffer('bakedVertexAnimationSettingsInstanced', Sb, 4, false); m.thinInstanceCount = 0;
    crowds[name] = { mesh: m, M, S: Sb, W, Wi, n: 0, max }; }
  helper?.end();
  c.meshes.forEach((m, i) => { m.isVisible = visible[i]; });
  // nothing else from the file is drawn
  for (const m of c.meshes) if (!crowds[m.name] && m !== root) m.setEnabled(false);
  const _q = new B.Quaternion(), _p = new V3(), _s = new V3(1, 1, 1), _d = new B.Matrix(), _t = new B.Matrix(), _o = new B.Matrix();
  /** One man's own height and breadth: his look's, give or take a little by seed. Scales his figure (and his stride: see anim.ts). */
  function build(look, seed = 0) { const m = lookMeta[look] || {}, h = (x) => { x = Math.sin(seed * 12.9898 + x * 78.233) * 43758.5453; return x - Math.floor(x); };
    return { s: (m.h || 1) * (.975 + .05 * h(1)), w: (m.w || 1) * (.97 + .06 * h(2)) }; }
  /** A clip's row in the texture at time t (fractional: the shader reads between baked frames). */
  function row(clip, t, loop) {
    const k = clips[clip] || clips.idle; let f = t * k.rate;
    if (k.n < 2) return k.start;
    // a loop's last baked frame repeats its first: the period is n - 1 frames
    if (loop) { const p = k.n - 1; f = ((f % p) + p) % p; } else f = Math.max(0, Math.min(k.n - 1, f));
    return k.start + Math.min(f, k.n - 1.001);
  }
  function place(cr, x, y, z, yaw, pitch, v, frame = null, roll = 0) {
    if (cr.n >= cr.max) return false;
    if (v) _s.set(v.s * v.w, v.s, v.s * v.w); else _s.set(1, 1, 1);
    B.Quaternion.RotationYawPitchRollToRef(yaw, pitch, -roll, _q); _p.set(x, y, z); B.Matrix.ComposeToRef(_s, _q, _p, _d);   // roll: + to his right
    if (frame) _d.multiplyToRef(frame, _d);
    cr.W.multiplyToRef(_d, _t); _t.multiplyToRef(cr.Wi, _o); _o.copyToArray(cr.M, cr.n * 16); return true;
  }
  /** Put a man in a crowd's next slot: position, facing (yaw), lean (pitch), and a frame of a clip (time t into it). */
  function put(cr, x, y, z, yaw, pitch, clip, t, loop = true, v = null) {
    if (!place(cr, x, y, z, yaw, pitch, v)) return; const fr = row(clip, t, loop);
    cr.S[cr.n * 4] = fr; cr.S[cr.n * 4 + 1] = fr; cr.S[cr.n * 4 + 2] = 0; cr.S[cr.n * 4 + 3] = 0; cr.n++; }
  /** Put a man posed by an animator's output: two clip positions and the weight of the second; v his build (see build()). */
  function putPose(cr, x, y, z, yaw, pitch, P, lod = 0, v = null, frame = null) {
    if (!place(cr, x, y, z, yaw, pitch, v, frame, P.roll || 0)) return;
    let a, b, w;
    if (lod) {
      a = b = Math.round(P.w > .5 ? row(P.b, P.tb, P.lb) : row(P.a, P.ta, P.la));
      w = 0;
    } else {
      a = row(P.a, P.ta, P.la); b = row(P.b, P.tb, P.lb); w = P.w;
    }
    cr.S[cr.n * 4] = a; cr.S[cr.n * 4 + 1] = b; cr.S[cr.n * 4 + 2] = w;
    cr.S[cr.n * 4 + 3] = P.twist || P.bend || P.side ? packBody(P.twist, P.bend, P.side) : 0;
    const o = cr.n * 16; if (P.uw > .004) { cr.M[o + 3] = lod ? Math.round(row(P.u, P.tu, P.lu)) : row(P.u, P.tu, P.lu); cr.M[o + 11] = lod ? Math.round(P.uw) : P.uw; }
    if (P.gx || P.gz || P.q && P.q !== 1) cr.M[o + 7] = packGround(P.gx || 0, P.gz || 0, P.q || 1);
    cr.n++; }
  /** The same, for a man of this look: the lighter figure if he is far (loadMen's o.far), and his shadow thrown by the lightest. */
  function show(look, far, ...pose) {
    const cr = far && crowds[look + '_m'] || crowds[look], i = cr.n; putPose(cr, ...pose); if (cr.n === i) return;
    const sh = crowds[look + '_s']; if (!sh || sh.n >= sh.max) return;
    for (let k = 0; k < 16; k++) sh.M[sh.n * 16 + k] = cr.M[i * 16 + k]; for (let k = 0; k < 4; k++) sh.S[sh.n * 4 + k] = cr.S[i * 4 + k]; sh.n++; }
  // a mesh with no thin instances would be drawn once as itself, at the origin: hide a look nobody wears this frame
  function flush() { for (const name in crowds) flushLook(crowds[name]); }
  /** For tests: where each foot's heel and ball are in the world for a pose (as the shader would put them).
   *  Returns [heelL, ballL, heelR, ballR] as [x, y, z]. */
  const feet = (() => { const m = anyMesh, P = m.getVerticesData(B.VertexBuffer.PositionKind), I = m.getVerticesData(B.VertexBuffer.MatricesIndicesKind),
      Wt = m.getVerticesData(B.VertexBuffer.MatricesWeightsKind), out = [];
    for (const nm of ['Foot.L', 'Foot.R']) { const bi = skel.bones.findIndex(b => b.name === nm); let heel = null, ball = null;
      for (let v = 0; v < P.length / 3; v++) { let w = 0; for (let k = 0; k < 4; k++) if (I[v * 4 + k] === bi) w += Wt[v * 4 + k]; if (w < .95) continue;
        const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], low = p[1] < 0.04;
        if (!low) continue; if (!heel || p[2] < heel[2]) heel = p; if (!ball || p[2] > ball[2]) ball = p; }
      // the ball of the foot (where it bends at push-off) rather than the tip of the shoe: about 70% of the way from the heel
      ball = heel.map((h, i) => h + (ball[i] - h) * .7); out.push([bi, heel], [bi, ball]); }
    return out; })();
  const _m = new Float32Array(16), _M = new B.Matrix(), _v = new V3();
  function matAt(f, bi) { const f0 = Math.floor(f), f1 = Math.min(f0 + 1, total - 1), u = f - f0;
    for (let i = 0; i < 16; i++) _m[i] = data[f0 * per + bi * 16 + i] * (1 - u) + data[f1 * per + bi * 16 + i] * u; }
  function probe(look, x, z, yaw, P) { _s.set(1, 1, 1); const cr = crowds[look], a = row(P.a, P.ta, P.la), b = row(P.b, P.tb, P.lb), w = P.w, res = [];
    B.Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, _q); _p.set(x, 0, z); B.Matrix.ComposeToRef(_s, _q, _p, _d);
    for (const [bi, pt] of feet) { matAt(a, bi); const A = Array.from(_m); matAt(b, bi); for (let i = 0; i < 16; i++) _m[i] = A[i] * (1 - w) + _m[i] * w;
      B.Matrix.FromArrayToRef(_m, 0, _M); _v.set(pt[0], pt[1], pt[2]); B.Vector3.TransformCoordinatesToRef(_v, _M, _v);
      B.Vector3.TransformCoordinatesToRef(_v, cr.W, _v); { const f = fall(_v.y), dz = _v.z * ((P.q || 1) - 1) * f; _v.z += dz; _v.y += ((P.gx || 0) * _v.x + (P.gz || 0) * _v.z) * f; }
      B.Vector3.TransformCoordinatesToRef(_v, _d, _v); res.push([_v.x, _v.y, _v.z]); }
    return res; }
  return { crowds, clips, put, putPose, show, flush, probe, build, groups: lookGroups, looks: lookMeta, meshes: Object.values(crowds).map(c => c.mesh), FPS };
}
