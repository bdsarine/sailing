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
import { sized } from '../render/device';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { particlesPixelShader } from '@babylonjs/core/Shaders/particles.fragment';
import { particlesPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/particles.fragment';
import { particlesVertexShader } from '@babylonjs/core/Shaders/particles.vertex';
import { particlesVertexShaderWGSL } from '@babylonjs/core/ShadersWGSL/particles.vertex';
import { B, engine } from './core';

// One source for both languages: written in the part of GLSL that turns into WGSL word for word (see wgsl below).
const VARY = ['vUVs', 'vSide', 'vLit', 'vLife', 'vAt', 'vHot'], UNI = ['smokeSun', 'smokeSky', 'smokeSea', 'smokeDeep', 'smokeBody', 'smokeRim', 'smokeK'];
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
OUT_vAt=vec4((c.x*cos(ta)-c.y*sin(ta))*1.1+seed*7.13+t.x,(c.x*sin(ta)+c.y*cos(ta))*1.9+seed*3.71+t.y,IN_offset.x,h);
OUT_vHot=vec4(heat/31.,glow/15.,0.,0.);
`;
const FRAG = `
vec3 n=TEXB(noiseSampler,IN_vAt.xy,.8).rgb;
vec2 wob=(n.gb-.5)*(.0022+.0055*IN_vLife.y);
float blur=IN_vLife.y*2.6;
vec3 s0=TEXB(sheetSampler,IN_vUVs.xy+wob,blur).rgb; vec3 s1=TEXB(sheetSampler,IN_vUVs.zw+wob,blur).rgb;
vec3 s=mix(s0,s1,IN_vLit.w);
float gone=1.-IN_vLife.x; float soft=IN_vLife.y;
float haze=soft*soft;
vec2 mid=(IN_vAt.zw-.5)*2.; float fog=max(1.-dot(mid,mid),0.); fog=fog*fog*(.45+.9*n.r);
s.b=mix(s.b,fog,.7*haze);
float wear=gone*mix(.12+1.05*n.r,.1,haze)+.03*(1.-haze)+soft*(1.-haze)*(.02+.26*n.r);
float a=smoothstep(0.,mix(.72,1.2,soft),s.b*(1.+.35*(n.g-.5))-wear)*mix(U_smokeK.y,U_smokeK.z,soft*(2.-soft))*mix(min(IN_vLife.x*4.,1.),IN_vLife.x,haze);
vec2 rim=min(IN_vAt.zw,1.-IN_vAt.zw);
a=a*smoothstep(IN_vLife.z,IN_vLife.z+.2,IN_vAt.w+(n.r-.5)*.16)*min(min(rim.x,rim.y)*40.,1.);
if(a<.004){discard;}
vec3 d0=TEXB(diffuseSampler,IN_vUVs.xy+wob,blur).rgb; vec3 d1=TEXB(diffuseSampler,IN_vUVs.zw+wob,blur).rgb;
vec3 d=mix(d0,d1,IN_vLit.w);
float thin=1.-s.b;
float direct=dot(IN_vSide,vec4(d.r,d.g,d.b,s.r))+IN_vLit.x*s.g;
float around=(d.r+d.g+d.b+s.g)*.25;
direct=mix(direct,around*(IN_vLit.x+dot(IN_vSide,vec4(1.,1.,1.,1.))),.25*soft);
direct=direct*direct*(1.12-.85*IN_vLit.x*(1.-around));
float open=(d.b*.6+s.g*.25+(d.r+d.g)*.075)*(.35+.65*IN_vLit.z)*(.45+.55*s.b); open=mix(open*(.3+.7*open),.42*(.35+.65*IN_vLit.z),.35*soft);
vec3 col=U_smokeSun.rgb*direct+mix(U_smokeSky.rgb,U_smokeDeep.rgb,(1.-open)*(1.-open))*(open*(.8-.4*direct))+U_smokeSea.rgb*(s.r*s.b)+U_smokeBody.rgb*((.4+.66*around)*(.74+.26*IN_vLit.z)*(1.+.5*IN_vLit.y));
col=col+U_smokeRim.rgb*IN_vLit.y*(.75*around*around+(.4+.8*thin)*thin);
col=col*((.9+.2*n.b)/(1.+.07*col.r*col.r));
col=col+vec3(1.,.47,.2)*(IN_vHot.y*(.03+.4*around*around*around)*(.8+.4*n.g));
float deep=(1.-around)*.85+(n.g-.5)*.28+s.b*.25;
float fire=smoothstep(1.02-.95*IN_vHot.x,1.5-.9*IN_vHot.x,deep)*min(IN_vHot.x*3.,1.);
vec3 flame=mix(vec3(1.,.21,.03),vec3(1.,.62,.24)*2.3,fire*fire*IN_vHot.x*(1.25-.95*around*around))*U_smokeK.w;
col=mix(mix(col,col*vec3(.62,.5,.4),IN_vHot.x),flame,fire);
vec4 baseColor=vec4(col*(.86+.14*col),a);
`;
const wgsl = s => s.replace(/TEXB\((\w+),/g, 'textureSampleBias($1,$1Sampler,').replace(/TEX\((\w+),/g, 'textureSample($1,$1Sampler,').replace(/\b(float|vec[234]) (\w+)=/g, (m, t, v) => `var ${v}: ${t === 'float' ? 'f32' : t + 'f'}=`)
  .replace(/\bvec([234])\(/g, 'vec$1f(').replace(/U_/g, 'uniforms.');
const vertW = s => wgsl(s).replace(/IN_/g, 'vertexInputs.').replace(/OUT_/g, 'vertexOutputs.'), fragW = s => wgsl(s).replace(/IN_/g, 'input.');
const glsl = s => s.replace(/TEXB?\(/g, 'texture2D(').replace(/IN_|OUT_|U_/g, '');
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

const sheetFor = (scene, f) => { const x = new B.Texture('./textures/' + sized(f), scene, false, true); x.wrapU = x.wrapV = B.Texture.CLAMP_ADDRESSMODE; x.anisotropicFilteringLevel = 1; return x; };

// The light's colours (palette.ts SMOKE, blended live under a storm) as light to add up: sun, light through the edges, sky.
// The palette was picked for the older painted smoke, which dust and hit smoke still use; from it, here:
//   - a very coloured sun (the fire sunset) is drawn halfway to white, as white smoke would show it, never orange paint;
//   - moonlight is raised, so a bank reads as dim silver against the dark sea and not as a hole in it;
//   - the lower the sun, the more of the light comes from the sky.
const LIT = new Float32Array(12);
function tint(o, c, g, k, w) { const x = c.x * c.x * g, y = c.y * c.y * g, z = c.z * c.z * g, l = .3 * x + .5 * y + .2 * z; LIT[o] = x + (l - x) * k; LIT[o + 1] = y + (l - y) * k; LIT[o + 2] = z + (l * w - z) * k; }
function lightNow(SMOKE, GLOW) {
  const s = SMOKE.sun, a = SMOKE.amb, r = SMOKE.rim, hi = Math.max(s.x, s.y, s.z), lo = Math.min(s.x, s.y, s.z), dim = 1 - Math.min(1, hi), night = dim * dim * dim * dim, up = 1 + 10 * night;
  let k = Math.min(1, Math.max(0, (1 - lo * lo / (hi * hi) - .4) / .48)); k = s.x > s.z ? .66 * k * k * (3 - 2 * k) : 0;   // how much a fiery sun is drawn to white
  const mauve = k, last = s.x > s.z && dim < .6 ? Math.min(1, Math.max(0, dim - .1) * 5) : 0; if (s.x > s.z && dim < .6) k = Math.max(k, .75 * last);   // (the last pink light after the sun has gone, too)
  const m = k + 1.6 * night, w = 1 - .3 * k;
  const b = Math.min(1, Math.max(0, (a.z / a.x - 1) / .4)), grey = (1 - b) * (1 - Math.min(1, (1 - lo / hi) / .2)), over = 1 - .55 * grey;   // b: how blue the sky is; grey: an overcast, with no sun to strike
  tint(0, s, 1.34 * up * over * (1 + .12 * k), m, w); tint(3, r, 1.6 * up * over * (1 + .35 * k), m, w);
  const g = (up + 4 * night) * (1 + .9 * Math.min(1, Math.max(0, 1 - a.z / .56))); const l = .33 * (a.x * a.x + a.y * a.y + a.z * a.z), e = .8 * night;
  LIT[6] = (a.x * a.x * (1 - e) + l * e) * g * (1 - .25 * mauve); LIT[7] = (a.y * a.y * (1 - e) + l * e) * g * (1 + .5 * mauve); LIT[8] = (a.z * a.z * (1 - e) + l * e) * g;
  // after sunset there is only a dull pink and a dull blue left, which mix to a dirty mauve: powder smoke is the palest thing out there
  if (last > 0) { const y = .3 * LIT[6] + .5 * LIT[7] + .2 * LIT[8]; for (let i = 6; i < 9; i++) LIT[i] += (y - LIT[i]) * .6 * last; for (let i = 0; i < 9; i++) LIT[i] *= 1 + .42 * last; }
  if (grey > 0) for (let i = 0; i < 9; i++) LIT[i] *= 1 + grey * ((i % 3 === 0 ? GLOW.r * 1.42 : (i % 3 === 1 ? GLOW.g : GLOW.b) * 1.27) - 1);   // (under a storm: as dim as the hour)
  LIT[9] = 1 + .5 * dim; LIT[10] = b; LIT[11] = Math.max(.2, 1 - 1.7 * night) * (1 - .2 * grey); }   // (by night only the moon and the guns light it)

// Old smoke (soft towards 1) turns to haze: read from blurrier and blurrier copies of the sheet, filled out by a round, noisy
// fog, and fading evenly instead of wearing into holes.

/** Put a particle system of a scene on the lit shader. light: the light on it (palette SMOKE), glow: how dim the hour is (palette GLOW). o.alpha: how solid a young billow's heart is; o.haze: the same for soft old smoke.
 *  Nothing is left for the first shot to load or compile: once the sheets are in, one empty draw warms everything up. */
export function litSmoke(ps, o, scene, light, glow) {
  const sheetA = sheetFor(scene, 'gunsmoke_a.webp'), sheetB = sheetFor(scene, 'gunsmoke_b.webp');
  const noise = new B.Texture('./textures/smokeN.png', scene, false, true); noise.wrapU = noise.wrapV = B.Texture.WRAP_ADDRESSMODE;
  ps.particleTexture = sheetA; ps.painted = true; ps.isAnimationSheetEnabled = false;   // (the shader finds its own cells, two at a time)
  const c = new B.Color4(0, 0, 0, 0); ps.color1 = c.clone(); ps.color2 = c.clone(); ps.colorDead = c.clone();
  // the shader works in linear light and the camera's pipeline does the exposure and tone mapping: no colour conversion here,
  // whether or not the pipeline exists yet when this is called (it decides these defines)
  const all = []; ps.fillDefines(all, ps.blendMode); const defs = all.filter(d => !/IMAGEPROCESSING/.test(d));
  const effect = engine.createEffectForParticles('smokeLit', UNI.slice(), ['sheetSampler', 'noiseSampler'], defs.join('\n'),
    undefined, undefined, (e, m) => console.error('smokeLit', m), ps, engine.isWebGPU ? 1 : 0, 'smokeLit');
  ps.setCustomEffect(effect, 0);
  ps.onBeforeDrawParticlesObservable.add(ef => { if (!ef) return;
    ef.setTexture('sheetSampler', sheetB); ef.setTexture('noiseSampler', noise);
    lightNow(light, glow);
    ef.setFloat4('smokeSun', LIT[0], LIT[1] * .985, LIT[2] * .95, 0); ef.setFloat4('smokeRim', LIT[3], LIT[4], LIT[5], 0);
    const b = LIT[10];
    ef.setFloat4('smokeSky', LIT[6] * (1 - .02 * b), LIT[7] * (.97 + .22 * b), LIT[8] * (.97 + .18 * b), 0);
    ef.setFloat4('smokeDeep', LIT[6] * (.7 - .14 * b), LIT[7] * (.7 + .3 * b), LIT[8] * (.76 + .4 * b), 0);
    // powder smoke is white all through: light that has bounced about inside it fills every shadow, however deep in the bank
    const q = LIT[11] * .95; ef.setFloat4('smokeBody', (LIT[6] * 1.15 + LIT[0] * .08) * q, (LIT[7] * (1.08 + .09 * b) + LIT[1] * .08) * q, (LIT[8] * 1.08 + LIT[2] * .08) * q, 0);
    ef.setFloat4('smokeSea', LIT[6] * .1, LIT[7] * .18, LIT[8] * .21, 0);
    ef.setFloat4('smokeK', performance.now() / 1000 % 3600, o.alpha ?? .74, o.haze ?? .28, LIT[9]); });
  const warm = scene.onAfterParticlesRenderingObservable.add(() => {
    if (!sheetB.isReady() || !noise.isReady() || !ps.isReady()) return;
    scene.onAfterParticlesRenderingObservable.remove(warm);
    if (!ps.particles.length) { ps._useFixedCapacityForSnapshot = true; (ps.drawNow ?? ps.render).call(ps); ps._useFixedCapacityForSnapshot = false; } });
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
