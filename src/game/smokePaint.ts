// @ts-nocheck
// Painted powder smoke: a particle shader that lights each puff like a painter would and lets it die by erosion.
//
// The puff sheet (tools/textures/smoke_paint.py) holds data, not colour: density and a surface normal for sixteen
// cauliflower billows. The shader lights that surface from the real sun with soft painted bands (warm sun, cool
// sky in the shadows), makes thin smoke glow when the sun is behind it, roughs the surface and the edges with
// brush-streak noise, and boils it on a stepped clock (eight steps a second, like hand-drawn animation). A puff
// thins by being eaten away from its edges in ragged shapes rather than fading as a soft blob, and a fresh
// muzzle blast glows with fire from inside for a moment.
//
// Each particle carries its own data in its colour, written every frame by fx.ts:
//   r  whole part: where the sun is, 255 behind the viewer (front-lit) to 0 behind the puff (back-lit);
//      fraction: which way the sun lies on screen, as a fraction of a turn from straight up
//   g  whole part: a random seed (0-255); fraction: where the waterline crosses the puff, 0 its bottom to 1 its top
//   b  fraction: age (0 born, almost 1 dead); whole part: how brightly a gun's flash lights it now, x64 (night.ts)
//   a  how much smoke is left (1 whole, 0 gone)
// Vertex colours are 32-bit floats, so packing two values in one is exact enough.
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { particlesPixelShader } from '@babylonjs/core/Shaders/particles.fragment';
import { particlesPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/particles.fragment';
import { B, V3, scene, engine } from './core';
import { SMOKE } from '../render/palette';

const GLSL_DECL = `uniform sampler2D noiseSampler;uniform vec3 smokeSun;uniform vec3 smokeAmb;uniform vec3 smokeRim;uniform vec4 smokeK;uniform vec4 smokeF;uniform vec4 smokeD;uniform vec4 smokeT;`;
const GLSL_BODY = `
float lz=floor(vColor.r)/255.*2.-1., ang=fract(vColor.r)*6.2831853, seed=floor(vColor.g)/255., wl=fract(vColor.g), age=fract(vColor.b), glw=floor(vColor.b)/64., vis=vColor.a;
float disp=smoothstep(smokeD.x,smokeD.y,age);
float tb=floor(smokeK.x*8.)/8.;
vec3 n1=texture2D(noiseSampler,vUV*5.+vec2(seed*7.13,seed*3.71)+vec2(tb*.021,-tb*.034)).rgb;
vec3 n2=texture2D(noiseSampler,vUV*13.+vec2(seed*5.3,seed*1.9)+vec2(-tb*.017,-tb*.06)).rgb;
vec4 textureColor=texture2D(diffuseSampler,vUV+(n1.gb-.5)*.012);
float dens=textureColor.r;
vec3 nrm=vec3(textureColor.g*2.-1.,textureColor.b*2.-1.,0.);
nrm.xy=nrm.xy*(1.-.6*disp)+(n2.rb-.5)*.45;
nrm.z=sqrt(max(1.-dot(nrm.xy,nrm.xy),.04)); nrm=normalize(nrm);
float sh=sqrt(max(1.-lz*lz,0.)); vec3 L=normalize(vec3(-sin(ang)*sh,cos(ang)*sh,lz));
float w=dot(nrm,L)*.5+.5;
float b3=w*3.; float band=(floor(b3)+smoothstep(.3,.7,fract(b3)))/3.;
float lit=mix(w,band,mix(smokeK.w,.25,disp));
float core=smoothstep(.15,1.,dens);
vec3 col=mix(smokeAmb,smokeSun,lit)*(1.-.22*core*(1.-lit));
float back=max(-lz,0.);
col+=smokeRim*(1.-smoothstep(0.,.65,dens))*back*1.7;
col+=smokeRim*pow(max(nrm.y,0.),2.)*(1.-nrm.z)*.55*(.35+back);
col*=(.9+.2*n2.g)*smokeT.rgb;
col=mix(col,mix(smokeAmb,smokeSun,.6)*(.95+.1*n2.g),smokeF.w*disp*.65);
col+=vec3(1.,.55,.25)*glw*(.55+.9*(1.-core))*(.8+.4*n1.r);
float fire=smoothstep(smokeF.y,0.,age)*smokeF.x;
float hot=core*fire*(.65+.35*n1.r);
vec3 flame=mix(vec3(1.,.36,.08)*1.5,vec3(1.,.78,.45)*2.2,smoothstep(.55,.95,hot));
col=mix(col,vec3(.32,.22,.15),fire*.3*(1.-smoothstep(.05,.45,hot)));
col=mix(col,flame,smoothstep(.2,.7,hot)*.75);
float e=max(1.-vis,.1);
float field=dens*(1.+(n1.r-.5)*.9+(n2.g-.5)*.45);
float ew=mix(smokeF.z,smokeD.z,disp); e=max(e,ew+.03);
float a=smoothstep(e-ew,e+ew,field)*smokeK.y*mix(1.,smokeD.w,disp)*(1.-smokeK.z*age)*smoothstep(wl,wl+.24,1.-fract(vUV.y*4.)+(n1.r-.5)*.2);
vec4 baseColor=vec4(col,a);
`;
const WGSL_DECL = `var noiseSamplerSampler: sampler;var noiseSampler: texture_2d<f32>;uniform smokeSun: vec3f;uniform smokeAmb: vec3f;uniform smokeRim: vec3f;uniform smokeK: vec4f;uniform smokeF: vec4f;uniform smokeD: vec4f;uniform smokeT: vec4f;`;
const WGSL_BODY = `
let lz=floor(input.vColor.r)/255.*2.-1.; let ang=fract(input.vColor.r)*6.2831853; let seed=floor(input.vColor.g)/255.; let wl=fract(input.vColor.g); let age=fract(input.vColor.b); let glw=floor(input.vColor.b)/64.; let vis=input.vColor.a;
let disp=smoothstep(uniforms.smokeD.x,uniforms.smokeD.y,age);
let tb=floor(uniforms.smokeK.x*8.)/8.;
let n1=textureSample(noiseSampler,noiseSamplerSampler,input.vUV*5.+vec2f(seed*7.13,seed*3.71)+vec2f(tb*.021,-tb*.034)).rgb;
let n2=textureSample(noiseSampler,noiseSamplerSampler,input.vUV*13.+vec2f(seed*5.3,seed*1.9)+vec2f(-tb*.017,-tb*.06)).rgb;
var textureColor: vec4f=textureSample(diffuseSampler,diffuseSamplerSampler,input.vUV+(n1.gb-.5)*.012);
let dens=textureColor.r;
var nrm=vec3f(textureColor.g*2.-1.,textureColor.b*2.-1.,0.);
nrm=vec3f(nrm.xy*(1.-.6*disp)+(n2.rb-.5)*.45,0.);
nrm=normalize(vec3f(nrm.xy,sqrt(max(1.-dot(nrm.xy,nrm.xy),.04))));
let sh=sqrt(max(1.-lz*lz,0.)); let L=normalize(vec3f(-sin(ang)*sh,cos(ang)*sh,lz));
let w=dot(nrm,L)*.5+.5;
let b3=w*3.; let band=(floor(b3)+smoothstep(.3,.7,fract(b3)))/3.;
let lit=mix(w,band,mix(uniforms.smokeK.w,.25,disp));
let core=smoothstep(.15,1.,dens);
var col=mix(uniforms.smokeAmb,uniforms.smokeSun,lit)*(1.-.22*core*(1.-lit));
let back=max(-lz,0.);
col+=uniforms.smokeRim*(1.-smoothstep(0.,.65,dens))*back*1.7;
col+=uniforms.smokeRim*pow(max(nrm.y,0.),2.)*(1.-nrm.z)*.55*(.35+back);
col*=(.9+.2*n2.g)*uniforms.smokeT.rgb;
col=mix(col,mix(uniforms.smokeAmb,uniforms.smokeSun,.6)*(.95+.1*n2.g),uniforms.smokeF.w*disp*.65);
col+=vec3f(1.,.55,.25)*glw*(.55+.9*(1.-core))*(.8+.4*n1.r);
let fire=smoothstep(uniforms.smokeF.y,0.,age)*uniforms.smokeF.x;
let hot=core*fire*(.65+.35*n1.r);
let flame=mix(vec3f(1.,.36,.08)*1.5,vec3f(1.,.78,.45)*2.2,smoothstep(.55,.95,hot));
col=mix(col,vec3f(.32,.22,.15),fire*.3*(1.-smoothstep(.05,.45,hot)));
col=mix(col,flame,smoothstep(.2,.7,hot)*.75);
let e=max(1.-vis,.1);
let field=dens*(1.+(n1.r-.5)*.9+(n2.g-.5)*.45);
let ew=mix(uniforms.smokeF.z,uniforms.smokeD.z,disp); let e2=max(e,ew+.03);
let a=smoothstep(e2-ew,e2+ew,field)*uniforms.smokeK.y*mix(1.,uniforms.smokeD.w,disp)*(1.-uniforms.smokeK.z*age)*smoothstep(wl,wl+.24,1.-fract(input.vUV.y*4.)+(n1.r-.5)*.2);
var baseColor: vec4f=vec4f(col,a);
`;
/** The engine's own particle shader with its colour worked out by body instead: the line of it that goes, and where the declarations go in (also for hitPaint.ts). */
export const LINE = {
  glsl: 'vec4 textureColor=texture2D(diffuseSampler,vUV);vec4 baseColor=(textureColor*textureMask+(vec4(1.,1.,1.,1.)-textureMask))*vColor;',
  wgsl: 'var textureColor: vec4f=textureSample(diffuseSampler,diffuseSamplerSampler,input.vUV);var baseColor: vec4f=(textureColor*uniforms.textureMask+( vec4f(1.,1.,1.,1.)-uniforms.textureMask))*input.vColor;' };
export const AFTER = { glsl: 'uniform sampler2D diffuseSampler;', wgsl: 'var diffuseSampler: texture_2d<f32>;' };
export const swap = (src, decl, line, body, declAfter) => {
  if (!src.includes(line) || !src.includes(declAfter)) throw new Error('smokePaint: the particle shader has changed');
  return src.replace(declAfter, declAfter + decl).replace(line, body);
};
ShaderStore.ShadersStore.smokePaintPixelShader = swap(particlesPixelShader.shader, GLSL_DECL, LINE.glsl, GLSL_BODY, AFTER.glsl);
ShaderStore.ShadersStoreWGSL.smokePaintPixelShader = swap(particlesPixelShaderWGSL.shader, WGSL_DECL, LINE.wgsl, WGSL_BODY, AFTER.wgsl);

export const smokeSheet = new B.Texture('./textures/smokeP.webp', scene, false, true);
export const noise = new B.Texture('./textures/smokeN.png', scene, false, true); noise.wrapU = noise.wrapV = B.Texture.WRAP_ADDRESSMODE;

/** Put a particle system on the painted shader.
 *  o.alpha: opacity of a whole puff; o.thin: how much it thins with age as well as eroding;
 *  o.fire: glow of fire inside a fresh puff, for the first o.fireAge of its life; o.paint: how strongly the light is banded;
 *  o.edge: softness of the eroding edge (small: crisp painted billow, large: soft haze).
 *  A puff disperses between ages o.disperse[0] and [1] (fractions of its life): its edge softens to o.edgeLate, its
 *  opacity falls to o.alphaLate of o.alpha, its lobes flatten and its light turns flat and sky-coloured (o.haze).
 *  o.tint: a colour the smoke is multiplied by (wood dust is warm brown). light: the light on it (palette SMOKE). */
export function paintSmoke(ps, o, light = SMOKE) {
  ps.particleTexture = smokeSheet; ps.painted = true;
  Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 15,
    spriteCellChangeSpeed: 0, spriteRandomStartCell: true });
  // the colour is data written by fx.ts each frame: no gradients, and no drift from colour1 to colourDead
  const c = new B.Color4(.5, .5, 0, 0); ps.color1 = c.clone(); ps.color2 = c.clone(); ps.colorDead = c.clone();
  const defs = []; ps.fillDefines(defs, ps.blendMode);
  const effect = engine.createEffectForParticles('smokePaint', ['smokeSun', 'smokeAmb', 'smokeRim', 'smokeK', 'smokeF', 'smokeD', 'smokeT'], ['noiseSampler'], defs.join('\n'),
    undefined, undefined, e => console.error('smokePaint', e), ps, engine.isWebGPU ? 1 : 0);
  ps.setCustomEffect(effect, 0);
  ps.onBeforeDrawParticlesObservable.add(ef => { if (!ef) return;
    ef.setTexture('noiseSampler', noise);
    ef.setVector3('smokeSun', light.sun); ef.setVector3('smokeAmb', light.amb); ef.setVector3('smokeRim', light.rim);
    ef.setFloat4('smokeK', performance.now() / 1000 % 1000, o.alpha, o.thin, o.paint ?? .7);
    ef.setFloat4('smokeF', o.fire || 0, o.fireAge || .1, o.edge ?? .045, o.haze || 0);
    const T = o.tint || [1, 1, 1]; ef.setFloat4('smokeT', T[0], T[1], T[2], 1);
    ef.setFloat4('smokeD', o.disperse?.[0] ?? 2, o.disperse?.[1] ?? 3, o.edgeLate ?? o.edge ?? .045, o.alphaLate ?? 1); });
  return ps;
}
