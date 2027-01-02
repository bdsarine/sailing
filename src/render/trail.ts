// @ts-nocheck
// The foam a ship leaves astern, laid on the sea by the graphics card.
//
// The processor only says where each ship has been: a point every few metres she sails, and how the course bends there (game/wakes.ts). How broad the foam
// is by now, how it wanders and frays, and how high the sea stands under it, the card works out for each corner from that. The height is taken from the
// same waves the sea itself is drawn from in that frame: on WebGPU the ocean's own picture of them, else the five long swells of sim/waves.ts.
import { B } from '../game/core';
import { wgsl } from './wgsl';

/** Points to a trail, seconds it lasts, ships there is room for, texels to a point, and across it how many strips (and where: 1 is its edge). */
export const N = 70, LIFE = 55, ROOM = 16, EACH = 3, ACROSS = [-1, -.6, -.25, 0, .25, .6, 1];
/** position: which point of the trail, where across it, whose. Texels: [x, z, when laid, metres sailed by then], [the way across (x, z), how tight she turned, her speed], [how open the sea is there]; and the last of a row: where
 *  her stern is now, her size, which trail it is. */
const BODY = `vec4 me=tAt(${N * EACH}.,position.z); vec4 p=tAt(position.x*${EACH}.,position.z); vec4 q=tAt(position.x*${EACH}.+1.,position.z); vec4 o=tAt(position.x*${EACH}.+2.,position.z); float age=now-p.z; float live=max(0.,1.-age/${LIFE}.)*o.y; vec3 at=vec3(p.x,-50.,p.y); vec2 lie=p.xy; float a=0.;
 if(live>0.){ float u=position.y; float w=min((1.6+age*.14+q.w*.25)*me.z*(1.+.28*tWander(p.w,me.w+11.)),q.z*.8); float side=3.; if(u>0.){ side=7.; }
  vec2 c=p.xy+q.xy*(tWander(p.w,me.w)*min(1.,position.x/6.)*(.5+age*.05)*me.z+w*u*(1.+.22*tWander(p.w*1.9,me.w+side)));
  float away=min(1.,distance(p.xy,me.xy)/me.z/14.); if(position.x<.5){ away=0.; } a=min(1.,q.w/3.2)*live*live*away*away*(3.-2.*away)*.6*WAKE*pow(max(0.,1.-u*u),1.6); lie=c; at=vec3(c.x,tSea(c)*o.x+.06,c.y); }`;
const TOOLS = `float tWander(float o,float ph){ return sin(o*.083+ph)*.6+sin(o*.21+ph*1.7)*.3+sin(o*.47+ph*2.3)*.1; }\n`;
export const TRAIL_GLSL = wake => `precision highp float;attribute vec3 position;uniform mat4 viewProjection;uniform highp sampler2D trails;uniform float now;uniform vec4 swell[5];uniform vec4 swellT[2];varying vec3 vPos;varying vec2 vQ;varying vec4 vC;
vec4 tAt(float x,float y){ return texelFetch(trails,ivec2(int(x+.5),int(y+.5)),0); }
float swT(int i){ return i<4?swellT[0][i]:swellT[1].x; }
float tSea(vec2 g){ vec2 p=g; for(int n=0;n<3;n++){ vec2 d=vec2(0.); for(int i=0;i<5;i++){ d+=swell[i].xy*swell[i].z*cos(swell[i].w*dot(swell[i].xy,p)-swT(i)); } p=g-d; } float y=0.; for(int i=0;i<5;i++){ y+=swell[i].z*sin(swell[i].w*dot(swell[i].xy,p)-swT(i)); } return y; }
${TOOLS}void main(){ ${BODY.replace('WAKE', wake.toFixed(4))} vPos=at; vQ=lie; vC=vec4(a,0.,1.,0.); gl_Position=viewProjection*vec4(at,1.); }`;
export const TRAIL_WGSL = wake => `attribute position: vec3f;uniform viewProjection: mat4x4f;uniform now: f32;uniform L0: f32;var trails: texture_2d<f32>;var disp0Sampler: sampler;var disp0: texture_2d<f32>;varying vPos: vec3f;varying vQ: vec2f;varying vC: vec4f;
fn tAt(x: f32,y: f32)->vec4f{ return textureLoad(trails,vec2i(i32(x+.5),i32(y+.5)),0); }
fn tSea(g: vec2f)->f32{ var p=g; for(var n=0;n<3;n++){ p=g-textureSampleLevel(disp0,disp0Sampler,p/uniforms.L0,0.).xz; } return textureSampleLevel(disp0,disp0Sampler,p/uniforms.L0,0.).y; }
${wgsl(TOOLS)}@vertex fn main(input: VertexInputs)->FragmentInputs { let position=vertexInputs.position; let now=uniforms.now; ${wgsl(BODY.replace('WAKE', wake.toFixed(4)))} vertexOutputs.vPos=at; vertexOutputs.vQ=lie; vertexOutputs.vC=vec4f(a,0.,1.,0.); vertexOutputs.position=uniforms.viewProjection*vec4f(at,1.); }`;
/** The mesh of them all: corner by corner, which point, where across, whose. */
export function trailMesh(scene) { const P = [], I = []; for (let s = 0; s < ROOM; s++) for (let j = 0; j < N; j++) for (let r = 0; r < ACROSS.length; r++) { const a = P.length / 3, b = a + ACROSS.length; P.push(j, ACROSS[r], s); if (j < N - 1 && r < ACROSS.length - 1) I.push(a, b, a + 1, a + 1, b, b + 1); }
  const m = new B.Mesh('wake', scene), d = new B.VertexData(); d.positions = P; d.indices = I; d.applyToMesh(m); Object.assign(m, { alphaIndex: 1, isPickable: false, alwaysSelectAsActiveMesh: true, doNotSyncBoundingInfo: true, hasVertexAlpha: true }); return m; }
