// @ts-nocheck
// Lit gun smoke: a particle shader that lights pre-computed billows from any side ("six-way" lighting).
//
// The two sheets (public/textures/gunsmoke_a.webp, gunsmoke_b.webp; made by tools/smoke/sim) hold, for four sequences of
// sixteen frames of real rolling smoke, how much light every bit of the visible smoke receives when lit from the right,
// left, above, below and the viewer's side, and how thick it is. The shader mixes those by where the sun really stands,
// adds the sky (blue in the hollows), lets thin smoke glow when the sun is behind it, rolls smoothly from each frame to
// the next, and wears a dying puff away into filaments. Texture reads: one noise, two of each sheet (the sheet with the
// light in it is read only where there is smoke).
//
// Each puff carries its data in its colour (32-bit floats: whole parts and a fraction each), written by writePuff and
// unpacked once per corner in the vertex shader, so the pixel shader only lights:
//   r  whole: sun behind the viewer .. behind the puff (0-127) + 128 x sequence (0-3) + 512 x mirrored;  fraction: sun's way on screen
//   g  whole: frame x 64 (0-960) + 1024 x sunlight reaching it (0-63);                                   fraction: open to the sky
//   b  whole: seed (0-63) + 64 x flash glow x 15 (0-60);                                                 fraction: softness
//   a  whole: smoke left (0-1023) + 1024 x fire (0-31);                                                  fraction: waterline
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { particlesPixelShader } from '@babylonjs/core/Shaders/particles.fragment';
import { particlesPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/particles.fragment';
import { particlesVertexShader } from '@babylonjs/core/Shaders/particles.vertex';
import { particlesVertexShaderWGSL } from '@babylonjs/core/ShadersWGSL/particles.vertex';
import { B, scene, engine } from './core';
import { SMOKE } from '../render/palette';

// One source for both languages: written in the part of GLSL that turns into WGSL word for word (see wgsl below).
const VARY = ['vUVs', 'vSide', 'vLit', 'vLife', 'vAt', 'vHot'], UNI = ['smokeSun', 'smokeSky', 'smokeSea', 'smokeRim', 'smokeK'];
const VERT = `
float r0=floor(IN_color.r); float g0=floor(IN_color.g); float b0=floor(IN_color.b); float a0=floor(IN_color.a);
float q=floor(r0/128.); float flip=floor(q/4.); float row=(q-4.*flip)*2.;
float lz=(r0-128.*q)/63.5-1.; float ang=(IN_color.r-r0)*6.2831853; float sh=sqrt(max(1.-lz*lz,0.));
float lx=-sin(ang)*sh*(1.-2.*flip); float ly=cos(ang)*sh;
float sun=floor(g0/1024.); float fr=(g0-1024.*sun)/64.; float f0=min(floor(fr),15.); float f1=min(f0+1.,15.); sun=sun/63.;
float u=mix(IN_offset.x,1.-IN_offset.x,flip); float h=IN_offset.y;
float r1=row+floor(f0/8.); float r2=row+floor(f1/8.);
OUT_vUVs=vec4((f0-8.*floor(f0/8.)+u)*.125,1.-(r1+1.-h)*.125,(f1-8.*floor(f1/8.)+u)*.125,1.-(r2+1.-h)*.125);
OUT_vSide=vec4(max(lx,0.)*lx,max(-lx,0.)*-lx,max(ly,0.)*ly,max(-ly,0.)*-ly)*sun;
OUT_vLit=vec4(max(lz,0.)*lz*sun,max(-lz,0.)*-lz*sun,(IN_color.g-g0)*1.02,fr-f0);
float heat=floor(a0/1024.); OUT_vLife=vec4((a0-1024.*heat)/1023.,(IN_color.b-b0)*1.02,(IN_color.a-a0)*1.02,u);
float glow=floor(b0/64.); float seed=(b0-64.*glow)/63.; float ta=seed*37.; vec2 c=vec2(u-.5,h-.5); vec2 t=vec2(U_smokeK.x*.011,U_smokeK.x*-.017);
OUT_vAt=vec4((c.x*cos(ta)-c.y*sin(ta))*1.35+seed*7.13+t.x,(c.x*sin(ta)+c.y*cos(ta))*.75+seed*3.71+t.y,IN_offset.x,h);
OUT_vHot=vec4(heat/31.,glow/15.,0.,0.);
`;
const FRAG = `
vec3 n=TEX(noiseSampler,IN_vAt.xy).rgb;
vec2 wob=(n.gb-.5)*(.0035+.004*IN_vLife.y);
vec3 s0=TEX(sheetSampler,IN_vUVs.xy+wob).rgb; vec3 s1=TEX(sheetSampler,IN_vUVs.zw+wob).rgb;
vec3 s=mix(s0,s1,IN_vLit.w);
float gone=1.-IN_vLife.x; float soft=IN_vLife.y;
float wear=gone*(.12+1.05*n.r)+.03;
float a=smoothstep(0.,mix(.5,1.05,soft),s.b*(1.+.35*(n.g-.5))-wear)*mix(U_smokeK.y,U_smokeK.z,soft)*min(IN_vLife.x*4.,1.);
vec2 rim=min(IN_vAt.zw,1.-IN_vAt.zw);
a=a*smoothstep(IN_vLife.z,IN_vLife.z+.2,IN_vAt.w+(n.r-.5)*.16)*min(min(rim.x,rim.y)*40.,1.);
if(a<.004){discard;}
vec3 d0=TEX(diffuseSampler,IN_vUVs.xy+wob).rgb; vec3 d1=TEX(diffuseSampler,IN_vUVs.zw+wob).rgb;
vec3 d=mix(d0,d1,IN_vLit.w);
float thin=1.-s.b;
float direct=dot(IN_vSide,vec4(d.r,d.g,d.b,s.r))+IN_vLit.x*s.g;
float around=(d.r+d.g+d.b+s.g)*.25;
direct=mix(direct,around*(IN_vLit.x+dot(IN_vSide,vec4(1.,1.,1.,1.))),.45*soft);
float open=(d.b*.6+s.g*.25+(d.r+d.g)*.075)*(.35+.65*IN_vLit.z);
vec3 col=U_smokeSun.rgb*direct+U_smokeSky.rgb*(.1+open)+U_smokeSea.rgb*s.r;
col=col+U_smokeRim.rgb*IN_vLit.y*(.05+thin*thin*1.3);
col=col*(.93+.14*n.b);
col=col+vec3(1.,.36,.1)*(IN_vHot.y*(.25+.75*around)*(.7+.6*n.g));
float fire=IN_vHot.x*smoothstep(.28,.8,s.b*(.45+.4*IN_vHot.x)+(n.g-.5)*.7);
vec3 flame=mix(vec3(1.,.2,.025),vec3(1.,.66,.26)*2.6,smoothstep(.35,.95,fire))*U_smokeK.w;
col=mix(mix(col,col*vec3(.6,.47,.36),IN_vHot.x*.7),flame,smoothstep(.08,.5,fire));
vec4 baseColor=vec4(sqrt(col),a);
`;
const wgsl = s => s.replace(/TEX\((\w+),/g, 'textureSample($1,$1Sampler,').replace(/\b(float|vec[234]) (\w+)=/g, (m, t, v) => `var ${v}: ${t === 'float' ? 'f32' : t + 'f'}=`)
  .replace(/\bvec([234])\(/g, 'vec$1f(').replace(/U_/g, 'uniforms.');
const vertW = s => wgsl(s).replace(/IN_/g, 'vertexInputs.').replace(/OUT_/g, 'vertexOutputs.'), fragW = s => wgsl(s).replace(/IN_/g, 'input.');
const glsl = s => s.replace(/TEX\(/g, 'texture2D(').replace(/IN_|OUT_|U_/g, '');
const put = (src, ...swaps) => { for (const [line, by] of swaps) { if (!src.includes(line)) throw new Error('smokeLit: the particle shader has changed'); src = src.replace(line, () => by); } return src; };
const varyG = VARY.map(v => `varying vec4 ${v};`).join(''), varyW = VARY.map(v => `varying ${v}: vec4f;`).join('');
const uniG = UNI.map(v => `uniform vec4 ${v};`).join(''), uniW = UNI.map(v => `uniform ${v}: vec4f;`).join('');
const S = ShaderStore.ShadersStore, W = ShaderStore.ShadersStoreWGSL;
S.smokeLitVertexShader = put(particlesVertexShader.shader, ['varying vec2 vUV;varying vec4 vColor;', `uniform vec4 smokeK;varying vec2 vUV;varying vec4 vColor;${varyG}`], ['vColor=color;', 'vColor=color;' + glsl(VERT)]);
W.smokeLitVertexShader = put(particlesVertexShaderWGSL.shader, ['varying vUV: vec2f;varying vColor: vec4f;', `uniform smokeK: vec4f;varying vUV: vec2f;varying vColor: vec4f;${varyW}`],
  ['vertexOutputs.vColor=vertexInputs.color;', 'vertexOutputs.vColor=vertexInputs.color;' + vertW(VERT)]);
S.smokeLitPixelShader = put(particlesPixelShader.shader, ['uniform sampler2D diffuseSampler;', `uniform sampler2D diffuseSampler;uniform sampler2D sheetSampler;uniform sampler2D noiseSampler;${uniG}${varyG}`],
  ['vec4 textureColor=texture2D(diffuseSampler,vUV);vec4 baseColor=(textureColor*textureMask+(vec4(1.,1.,1.,1.)-textureMask))*vColor;', glsl(FRAG)]);
W.smokeLitPixelShader = put(particlesPixelShaderWGSL.shader, ['var diffuseSampler: texture_2d<f32>;',
  `var diffuseSampler: texture_2d<f32>;var sheetSamplerSampler: sampler;var sheetSampler: texture_2d<f32>;var noiseSamplerSampler: sampler;var noiseSampler: texture_2d<f32>;${uniW}${varyW}`],
  ['var textureColor: vec4f=textureSample(diffuseSampler,diffuseSamplerSampler,input.vUV);var baseColor: vec4f=(textureColor*uniforms.textureMask+( vec4f(1.,1.,1.,1.)-uniforms.textureMask))*input.vColor;', fragW(FRAG)]);

const sheet = f => { const x = new B.Texture('./textures/' + f, scene, false, true); x.wrapU = x.wrapV = B.Texture.CLAMP_ADDRESSMODE; x.anisotropicFilteringLevel = 1; return x; };
const sheetA = sheet('gunsmoke_a.webp'), sheetB = sheet('gunsmoke_b.webp');
const noise = new B.Texture('./textures/smokeN.png', scene, false, true); noise.wrapU = noise.wrapV = B.Texture.WRAP_ADDRESSMODE;

/** Put a particle system on the lit shader. o.alpha: how solid a young billow's heart is; o.haze: the same for soft old smoke.
 *  Nothing is left for the first shot to load or compile: once the sheets are in, one empty draw warms everything up. */
export function litSmoke(ps, o = {}) {
  ps.particleTexture = sheetA; ps.painted = true; ps.isAnimationSheetEnabled = false;   // (the shader finds its own cells, two at a time)
  const c = new B.Color4(0, 0, 0, 0); ps.color1 = c.clone(); ps.color2 = c.clone(); ps.colorDead = c.clone();
  const defs = []; ps.fillDefines(defs, ps.blendMode);
  const effect = engine.createEffectForParticles('smokeLit', UNI.slice(), ['sheetSampler', 'noiseSampler'], defs.join('\n'),
    undefined, undefined, (e, m) => console.error('smokeLit', m), ps, engine.isWebGPU ? 1 : 0, 'smokeLit');
  ps.setCustomEffect(effect, 0);
  ps.onBeforeDrawParticlesObservable.add(ef => { if (!ef) return;
    ef.setTexture('sheetSampler', sheetB); ef.setTexture('noiseSampler', noise);
    const s = SMOKE.sun, a = SMOKE.amb, r = SMOKE.rim;   // (the palette's colours are as seen; light adds up in linear light)
    ef.setFloat4('smokeSun', s.x * s.x * 1.15, s.y * s.y * 1.15, s.z * s.z * 1.15, 0);
    ef.setFloat4('smokeSky', a.x * a.x * 1.1, a.y * a.y * 1.1, a.z * a.z * 1.1, 0);
    ef.setFloat4('smokeSea', a.x * a.x * .16, a.y * a.y * .3, a.z * a.z * .32, 0);
    ef.setFloat4('smokeRim', r.x * r.x, r.y * r.y, r.z * r.z, 0);
    ef.setFloat4('smokeK', performance.now() / 1000 % 3600, o.alpha ?? .96, o.haze ?? .5, 1.5); });
  const warm = scene.onAfterParticlesRenderingObservable.add(() => {
    if (!sheetB.isReady() || !noise.isReady() || !ps.isReady()) return;
    scene.onAfterParticlesRenderingObservable.remove(warm);
    if (!ps.particles.length) { ps._useFixedCapacityForSnapshot = true; ps.render(); ps._useFixedCapacityForSnapshot = false; } });
  return ps;
}

const T = Math.PI * 2, c1 = x => x < 0 ? 0 : x > 1 ? 1 : x, fr = x => c1(x) * .98;   // (.98: a fraction never rounds up to the next whole)
/** Write one puff's data for this frame. sunTurn is the sun's way on screen (turns anticlockwise from up), whatever the puff's own turn. */
export function writePuff(p, o) {
  const st = o.sunTurn - o.turn / T;
  p.color.r = Math.round((o.lz * .5 + .5) * 127) + 128 * (o.seq | 0) + (o.flip ? 512 : 0) + Math.min(.999, st - Math.floor(st));
  p.color.g = Math.round(Math.min(15, Math.max(0, o.frame)) * 64) + 1024 * Math.round(c1(o.sun) * 63) + fr(o.sky);
  p.color.b = Math.round(c1(o.seed) * 63) + 64 * Math.round(Math.min(4, Math.max(0, o.glow)) * 15) + fr(o.soft);
  p.color.a = Math.round(c1(o.vis) * 1023) + 1024 * Math.round(c1(o.heat) * 31) + fr(o.wl);
  p.angle = o.turn;
}
