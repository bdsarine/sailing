// @ts-nocheck
// How a shot's burst and its splash are painted: two particle shaders, one sprite of each doing the work of dozens of puffs.
//
// The burst (paintBurst) is the struck ship of the films: soft rosy-tan dust, half see-through, whose edges melt into the air, dark
// where it comes out of the hole, with small dark splinters standing in it at every angle. Those are painted (bits(), below), in two
// layers that spread at paces of their own, so that they part as the burst swells; the larger ones that fly out of it are particles (fx.ts shards).
//
// The splash (paintWater) is worked out, not painted. Each finger of the water was thrown up at its own speed and falls as anything
// falls, so for any place in the sprite the speed that brought water there is known, and with it which finger it belongs to and
// whether that finger ever went so high. What the water carries (streaks, holes, drops) is fixed to it, and so is drawn out as it
// rises, hangs, and comes apart into drops.
//
// Each particle's colour carries its data (written every frame by fx.ts), two values in one number: the whole part | the fraction.
//   burst  r, g, b as in smokePaint.ts                             a  what the dust is of, x31 (0 sound oak .. .9 tar and old paint, 1 canvas) | how much is left
//   water  r  seed 0..255 | its lean on screen, x.35 +.5            g  how high it goes, m x8 | how far through its fall, / 2.2 (1 of 2.2: its highest)
//          b  half its sprite's width, m x8 | its foot, of that    a  how it widens as it goes, x63 | how much is left
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { particlesPixelShader } from '@babylonjs/core/Shaders/particles.fragment';
import { particlesPixelShaderWGSL } from '@babylonjs/core/ShadersWGSL/particles.fragment';
import { B, scene, engine } from './core';
import { PHONE } from '../render/device';
import { noise, swap, LINE, AFTER } from './smokePaint';

const BURST = `
float lz=floor(vColor.r)/255.*2.-1., ang=fract(vColor.r)*6.2831853, seed=floor(vColor.g)/255., wl=fract(vColor.g), age=fract(vColor.b), glw=floor(vColor.b)/64., tone=floor(vColor.a)/31., vis=fract(vColor.a);
vec2 q=(vUV*2.-1.)*.86; float far=length(q), c=cos(seed*6.2831853), s=sin(seed*6.2831853); vec2 r=vec2(c*q.x-s*q.y,s*q.x+c*q.y);
vec3 n1=texture2D(diffuseSampler,r*.2+vec2(seed*7.13,seed*3.71),2.3).rgb;
vec3 n2=texture2D(diffuseSampler,r*(.46-.1*age)+vec2(seed*5.3,seed*1.9)+(n1.rg-.5)*.3,1.6).rgb;
vec2 p=q*1.12+(n1.rg-.5)*1.5+(n2.rg-.5)*.36;
float body=1.-smoothstep(0.,1.,length(p)), dens=body*(.5+1.15*n2.b)*(1.-smoothstep(.36,.86,far))*1.15;
float e=.26*(1.-vis), a=smoothstep(e,e+.72,dens)*vis*smoothstep(wl,wl+.24,vUV.y+(n1.r-.5)*.2);
float w=clamp(.52+.4*dot(p,vec2(-sin(ang),cos(ang)))+(n2.g-.5)*1.1+.1*lz,0.,1.), cloth=step(.95,tone);
vec3 dust=burstT.rgb*mix(mix(vec3(1.),vec3(.5,.47,.48),min(1.,tone*1.1)),vec3(.92,1.04,1.14),cloth);
vec3 col=mix(burstAmb*.95,burstSun*.95,w)*dust*(.8+.4*n1.b)*mix(vec3(1.),vec3(.66,.58,.54),clamp(tone*1.4,0.,1.)*body*(1.-.7*age)*(1.-cloth));
col+=vec3(1.,.55,.25)*glw*.3*(.5+.5*n1.r)*dust;
vec2 g=r+vec2(-s,c)*age*age*6., h=vec2(cos(age*2.2),sin(age*2.2));
float wood=max(texture2D(bitsSampler,vec2(h.x*g.x-h.y*g.y,h.y*g.x+h.x*g.y)*(.34-.14*age)+.5).r,texture2D(bitsSampler,vec2(h.x*g.y-h.y*g.x,-h.y*g.y-h.x*g.x)*(.25-.03*age)+.5).g)*min(1.,.62+tone*1.6)*(1.-smoothstep(.2,.5,age))*(1.-smoothstep(.45,.84,far))*smoothstep(0.,.12,a)*(1.-cloth);
col=mix(col,(burstAmb+burstSun*.5)*vec3(.075,.05,.035),wood);
vec4 baseColor=vec4(col,max(a*burstT.w,wood*.9));
`;
const BURST_WGSL = `
let lz=floor(input.vColor.r)/255.*2.-1.; let ang=fract(input.vColor.r)*6.2831853; let seed=floor(input.vColor.g)/255.; let wl=fract(input.vColor.g); let age=fract(input.vColor.b); let glw=floor(input.vColor.b)/64.; let tone=floor(input.vColor.a)/31.; let vis=fract(input.vColor.a);
let q=(input.vUV*2.-1.)*.86; let far=length(q); let c=cos(seed*6.2831853); let s=sin(seed*6.2831853); let r=vec2f(c*q.x-s*q.y,s*q.x+c*q.y);
let n1=textureSampleBias(diffuseSampler,diffuseSamplerSampler,r*.2+vec2f(seed*7.13,seed*3.71),2.3).rgb;
let n2=textureSampleBias(diffuseSampler,diffuseSamplerSampler,r*(.46-.1*age)+vec2f(seed*5.3,seed*1.9)+(n1.rg-.5)*.3,1.6).rgb;
let p=q*1.12+(n1.rg-.5)*1.5+(n2.rg-.5)*.36;
let body=1.-smoothstep(0.,1.,length(p)); let dens=body*(.5+1.15*n2.b)*(1.-smoothstep(.36,.86,far))*1.15;
let e=.26*(1.-vis); let a=smoothstep(e,e+.72,dens)*vis*smoothstep(wl,wl+.24,input.vUV.y+(n1.r-.5)*.2);
let w=clamp(.52+.4*dot(p,vec2f(-sin(ang),cos(ang)))+(n2.g-.5)*1.1+.1*lz,0.,1.); let cloth=step(.95,tone);
let dust=uniforms.burstT.rgb*mix(mix(vec3f(1.),vec3f(.5,.47,.48),min(1.,tone*1.1)),vec3f(.92,1.04,1.14),cloth);
var col=mix(uniforms.burstAmb*.95,uniforms.burstSun*.95,w)*dust*(.8+.4*n1.b)*mix(vec3f(1.),vec3f(.66,.58,.54),clamp(tone*1.4,0.,1.)*body*(1.-.7*age)*(1.-cloth));
col+=vec3f(1.,.55,.25)*glw*.3*(.5+.5*n1.r)*dust;
let g=r+vec2f(-s,c)*age*age*6.; let h=vec2f(cos(age*2.2),sin(age*2.2));
let wood=max(textureSample(bitsSampler,bitsSamplerSampler,vec2f(h.x*g.x-h.y*g.y,h.y*g.x+h.x*g.y)*(.34-.14*age)+.5).r,textureSample(bitsSampler,bitsSamplerSampler,vec2f(h.x*g.y-h.y*g.x,-h.y*g.y-h.x*g.x)*(.25-.03*age)+.5).g)*min(1.,.62+tone*1.6)*(1.-smoothstep(.2,.5,age))*(1.-smoothstep(.45,.84,far))*smoothstep(0.,.12,a)*(1.-cloth);
col=mix(col,(uniforms.burstAmb+uniforms.burstSun*.5)*vec3f(.075,.05,.035),wood);
var baseColor: vec4f=vec4f(col,max(a*uniforms.burstT.w,wood*.9));
`;
const WATER = `
float seed=floor(vColor.r)/255., lean=(fract(vColor.r)-.5)/.35, high=floor(vColor.g)/8., tau=max(fract(vColor.g)*2.2,.03), wide=floor(vColor.b)/8., foot=fract(vColor.b), flare=floor(vColor.a)/63., vis=fract(vColor.a);
float X=vUV.x*2.-1.+lean*.75, way=vUV.y*1.06+tau*tau, u=way/(2.*tau), sw=(X-lean*way)/max(foot+flare*way,.004);
vec2 m=vec2(sw*(foot+flare*.8)*wide,u*high);
vec3 n0=texture2D(diffuseSampler,vec2(seed*3.1,seed*7.7)+m*vec2(.06,.05),2.).rgb;
vec3 n2=texture2D(diffuseSampler,vec2(seed*2.7,seed*4.1)+m*vec2(.42,.13)+(n0.rg-.5)*.2,.4).rgb;
float sq=sw+(n0.r-.5)*.9*u+(n2.r-.5)*.7;
vec3 n1=texture2D(diffuseSampler,vec2(seed*5.3+sq*.23,seed*1.9),1.4).rgb;
float drop=texture2D(bitsSampler,vec2(seed*6.1,seed*8.3)+(m+(n0.gb-.5)*.6)*.36).b;
float head=(.52+.58*n1.g)*(1.06-.35*sq*sq), gone=smoothstep(.4,1.9,tau);
float dens=(1.-smoothstep(head-.22,head+.02,u))*(1.-smoothstep(.35,1.1,abs(sq)))*(1.15-.35*u)*(.12+1.35*n2.b);
float e=mix(.1,.8,gone), sheet=smoothstep(e,e+.5,dens);
float beads=(1.-smoothstep(head-.1,head+.16,u))*(1.-smoothstep(.6,1.5,abs(sq)))*drop*(.5+.9*n2.g)*(1.-smoothstep(1.55,2.05,tau));
float haze=(1.-smoothstep(0.,1.5,abs(sw+n0.r-.5)))*(1.-smoothstep(.35,1.,u))*(.3+.7*n0.b)*.4*(1.-.5*gone);
float a=max(max(sheet*.84,beads*.9),haze)*vis*smoothstep(.01,.11,vUV.y+(n1.r-.5)*.12)*(1.-smoothstep(.8,1.,abs(vUV.x*2.-1.)))*(1.-smoothstep(.93,1.,vUV.y));
float white=clamp(max(sheet,beads)*(.3+.9*n2.g),0.,1.);
vec3 lit=burstAmb*.62+burstSun*(.2+.46*clamp(.5+sw*.35+(n2.r-.5)*.8,0.,1.));
vec4 baseColor=vec4(mix(burstT.rgb*(burstAmb+burstSun*.6)*1.3,lit,.35+.65*white),a);
`;
const WATER_WGSL = `
let seed=floor(input.vColor.r)/255.; let lean=(fract(input.vColor.r)-.5)/.35; let high=floor(input.vColor.g)/8.; let tau=max(fract(input.vColor.g)*2.2,.03); let wide=floor(input.vColor.b)/8.; let foot=fract(input.vColor.b); let flare=floor(input.vColor.a)/63.; let vis=fract(input.vColor.a);
let X=input.vUV.x*2.-1.+lean*.75; let way=input.vUV.y*1.06+tau*tau; let u=way/(2.*tau); let sw=(X-lean*way)/max(foot+flare*way,.004);
let m=vec2f(sw*(foot+flare*.8)*wide,u*high);
let n0=textureSampleBias(diffuseSampler,diffuseSamplerSampler,vec2f(seed*3.1,seed*7.7)+m*vec2f(.06,.05),2.).rgb;
let n2=textureSampleBias(diffuseSampler,diffuseSamplerSampler,vec2f(seed*2.7,seed*4.1)+m*vec2f(.42,.13)+(n0.rg-.5)*.2,.4).rgb;
let sq=sw+(n0.r-.5)*.9*u+(n2.r-.5)*.7;
let n1=textureSampleBias(diffuseSampler,diffuseSamplerSampler,vec2f(seed*5.3+sq*.23,seed*1.9),1.4).rgb;
let drop=textureSample(bitsSampler,bitsSamplerSampler,vec2f(seed*6.1,seed*8.3)+(m+(n0.gb-.5)*.6)*.36).b;
let head=(.52+.58*n1.g)*(1.06-.35*sq*sq); let gone=smoothstep(.4,1.9,tau);
let dens=(1.-smoothstep(head-.22,head+.02,u))*(1.-smoothstep(.35,1.1,abs(sq)))*(1.15-.35*u)*(.12+1.35*n2.b);
let e=mix(.1,.8,gone); let sheet=smoothstep(e,e+.5,dens);
let beads=(1.-smoothstep(head-.1,head+.16,u))*(1.-smoothstep(.6,1.5,abs(sq)))*drop*(.5+.9*n2.g)*(1.-smoothstep(1.55,2.05,tau));
let haze=(1.-smoothstep(0.,1.5,abs(sw+n0.r-.5)))*(1.-smoothstep(.35,1.,u))*(.3+.7*n0.b)*.4*(1.-.5*gone);
let a=max(max(sheet*.84,beads*.9),haze)*vis*smoothstep(.01,.11,input.vUV.y+(n1.r-.5)*.12)*(1.-smoothstep(.8,1.,abs(input.vUV.x*2.-1.)))*(1.-smoothstep(.93,1.,input.vUV.y));
let white=clamp(max(sheet,beads)*(.3+.9*n2.g),0.,1.);
let lit=uniforms.burstAmb*.62+uniforms.burstSun*(.2+.46*clamp(.5+sw*.35+(n2.r-.5)*.8,0.,1.));
var baseColor: vec4f=vec4f(mix(uniforms.burstT.rgb*(uniforms.burstAmb+uniforms.burstSun*.6)*1.3,lit,.35+.65*white),a);
`;
const UNI = ['burstSun', 'burstAmb', 'burstT'];
for (const [name, glsl, wgsl] of [['hitBurst', BURST, BURST_WGSL], ['hitWater', WATER, WATER_WGSL]]) {
  ShaderStore.ShadersStore[name + 'PixelShader'] = swap(particlesPixelShader.shader, 'uniform sampler2D bitsSampler;uniform vec3 burstSun;uniform vec3 burstAmb;uniform vec4 burstT;', LINE.glsl, glsl, AFTER.glsl);
  ShaderStore.ShadersStoreWGSL[name + 'PixelShader'] = swap(particlesPixelShaderWGSL.shader, 'var bitsSamplerSampler: sampler;var bitsSampler: texture_2d<f32>;uniform burstSun: vec3f;uniform burstAmb: vec3f;uniform burstT: vec4f;', LINE.wgsl, wgsl, AFTER.wgsl); }

/** The small sharp things in both: red and green, two scatterings of splinters, thickest in the middle; blue, drops of water, that repeat. */
let bitsTex = null;
function bits() { if (bitsTex) return bitsTex;
  const N = PHONE ? 128 : 256, k = N / 256, px = new Uint8Array(N * N * 4), TAU = Math.PI * 2; let seed = 41; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** One of them: at (x, y), turned by a, half as long as l and half as wide as w. A drop is round-ended, a splinter blunt at one end and drawn out to a point at the other. */
  const put = (ch, x, y, a, l, w, v = 255) => { const c = Math.cos(a), s = Math.sin(a), m = Math.ceil(l + 2), drop = ch === 2;
    for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) { const X = Math.round(x) + i, Y = Math.round(y) + j, dx = X - x, dy = Y - y; if (!drop && (X < 1 || Y < 1 || X > N - 2 || Y > N - 2)) continue;
      const u = (dx * c + dy * s) / l, off = Math.abs(dy * c - dx * s), h = w * (drop ? Math.sqrt(Math.max(0, 1 - u * u)) : u < .25 ? .35 + .65 * (u + 1) / 1.25 : 1 - .8 * (u - .25) / .75);
      const o = ((Y + N) % N * N + (X + N) % N) * 4 + ch; px[o] = Math.max(px[o], v * Math.min(1, Math.max(0, h - off + .5)) * Math.min(1, Math.max(0, (1 - Math.abs(u)) * l + .5))); } };
  for (const ch of [0, 1]) for (let i = 0; i < 54; i++) { const a = r() * TAU, knot = i % 5, d = Math.pow(r(), knot ? 1.5 : .7) * (knot ? 46 : 104) * k, z = Math.pow(r(), 2.6), x = N / 2 + (knot ? Math.cos(knot * 2.1 + ch) * 34 * k : 0), y = N / 2 + (knot ? Math.sin(knot * 2.1 + ch) * 34 * k : 0);   // (four in five of them in knots, and a few long to many short)
    put(ch, x + Math.cos(a) * d, y + Math.sin(a) * d, r() * TAU, (1.7 + z * 10) * k, (.75 + z * 1.2 + r() * .4) * k); }
  for (let i = 0; i < 520; i++) { const z = r() * r(); put(2, r() * N, r() * N, TAU / 4 + (r() - .5) * .5, (1.4 + z * 9) * k, (.8 + z * 2.6) * k, 110 + 145 * r()); }
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  bitsTex = B.RawTexture.CreateRGBATexture(px, N, N, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE); bitsTex.wrapU = bitsTex.wrapV = B.Texture.WRAP_ADDRESSMODE; return bitsTex; }

/** Puts a particle system on one of the two. env: its scene's (fx.ts shotFx: the light on it, and what its grade asks of that light); tint: the colour of the dust, or of the sea through thin water; a: how solid it is. */
function paint(ps, name, { light, grade }, tint, a) {
  ps.particleTexture = noise; ps.painted = true;   // (light.ts leaves its colours alone: they are data)
  const c = new B.Color4(0, 0, 0, 0); ps.color1 = c.clone(); ps.color2 = c.clone(); ps.colorDead = c.clone();
  const defs = [], pic = bits(); ps.fillDefines(defs, ps.blendMode);
  ps.setCustomEffect(engine.createEffectForParticles(name, UNI.slice(), ['bitsSampler'], defs.join('\n'), undefined, undefined, (_, m) => console.error(name, m), ps, engine.isWebGPU ? 1 : 0), 0);
  const even = (tint[0] + tint[1] + tint[2]) / 3;
  // (by moonlight there is little colour to be seen, and what is pale by day is dim: the palette's light is that of powder smoke, the palest thing out there)
  ps.onBeforeDrawParticlesObservable.add(ef => { if (!ef) return; const s = light.sun, m = light.amb, sun = (s.x + s.y + s.z) / 3, sky = (m.x + m.y + m.z) / 3, lit = sun / (grade?.full ?? 1), k = (.5 + .5 * lit) * (grade?.lift ?? 1), c = k * (grade?.mute ?? 1), g = k - c, grey = Math.max(0, .5 - lit) * 1.6;
    ef.setTexture('bitsSampler', pic); ef.setFloat3('burstSun', s.x * c + sun * g, s.y * c + sun * g, s.z * c + sun * g); ef.setFloat3('burstAmb', m.x * c + sky * g, m.y * c + sky * g, m.z * c + sky * g); ef.setFloat4('burstT', tint[0] + (even - tint[0]) * grey, tint[1] + (even - tint[1]) * grey, tint[2] + (even - tint[2]) * grey, a); });
  return ps; }
export const paintBurst = (ps, env, tint) => paint(ps, 'hitBurst', env, tint, .8);
export const paintWater = (ps, env) => paint(ps, 'hitWater', env, [.12, .23, .28], 1);
