// Where a hull meets the sea, for the shaders (GLSL and WGSL, the same sums in each): how much foam lies on the water at
// a point near a ship, and how foam of a given density looks. The sea shaders draw it on the water; the froth material
// (frothMaterial below) draws it on the raised water of the bow wave and along the planking (game/wash.ts) and on the
// long wakes astern (game/wakes.ts), so all of it is one foam.
//
// The pattern (lace.ts) is fixed to the water, not to the ship. She drives past it: froth is solid where her bow breaks
// the sea, and as it is left behind its holes open into lace, spread outward and break up.
import * as BABYLON from '../babylon';
import { laceData, LACE_SIZE } from './lace';
import { PAL_UNIFORMS, SKY_UNIFORMS } from './palette';
import { SKY_SAMPLERS } from './sky';
const B: any = BABYLON;

/** The foam pattern, on the water: q in metres. gx, gy: how q changes from pixel to pixel (so it may
 *  be called only where there is foam). x: height of the lace, y: how thick the froth is, z: broad soft patches. */
export const LACE_GLSL = `
uniform sampler2D lace;
vec3 laceAt(vec2 q, float t, vec2 gx, vec2 gy){
  vec3 a=textureGrad(lace,q*.093+vec2(t*.0035,-t*.002),gx*.093,gy*.093).rgb;
  vec3 b=textureGrad(lace,vec2(q.y,-q.x)*.21+(a.b-.5)*.05+vec2(-t*.006,t*.005),vec2(gx.y,-gx.x)*.21,vec2(gy.y,-gy.x)*.21).rgb;
  return vec3(a.r*.58+b.r*.27+b.g*.15,b.g*.6+a.r*.4,a.b*.65+b.b*.35); }
// foam covers the water where the lace stands above a level that falls as the density d (0..1) rises. Far off, where the
// pattern is finer than a pixel, it is simply that much white.
float laceFoam(vec3 l, float d, float dist){
  float lv=mix(.84,.06,clamp(d,0.,1.)), f=(.55*smoothstep(lv-.05,lv+.05,l.x)+.45*smoothstep(lv,lv+.24,l.x))*smoothstep(0.,.14,d);
  return mix(f,clamp(d,0.,1.)*.85,smoothstep(120.,420.,dist)); }
// froth is not one flat white: thick heaps catch the light, the hollows between them are bluer and darker
vec3 frothTone(vec3 l){ float k=smoothstep(.2,.85,l.x*.45+l.y*.55); return mix(vec3(.62,.75,.82),vec3(1.06),k); }`;
export const LACE_WGSL = /* wgsl */`
var lace: texture_2d<f32>; var laceSampler: sampler;
fn laceAt(q: vec2f, t: f32, gx: vec2f, gy: vec2f) -> vec3f {
  let a = textureSampleGrad(lace, laceSampler, q * .093 + vec2f(t * .0035, -t * .002), gx * .093, gy * .093).rgb;
  let b = textureSampleGrad(lace, laceSampler, vec2f(q.y, -q.x) * .21 + vec2f((a.b - .5) * .05) + vec2f(-t * .006, t * .005), vec2f(gx.y, -gx.x) * .21, vec2f(gy.y, -gy.x) * .21).rgb;
  return vec3f(a.r * .58 + b.r * .27 + b.g * .15, b.g * .6 + a.r * .4, a.b * .65 + b.b * .35); }
fn laceFoam(l: vec3f, d: f32, dist: f32) -> f32 {
  let lv = mix(.84, .06, clamp(d, 0., 1.)); let f = (.55 * smoothstep(lv - .05, lv + .05, l.x) + .45 * smoothstep(lv, lv + .24, l.x)) * smoothstep(0., .14, d);
  return mix(f, clamp(d, 0., 1.) * .85, smoothstep(120., 420., dist)); }
fn frothTone(l: vec3f) -> vec3f { let k = smoothstep(.2, .85, l.x * .45 + l.y * .55); return mix(vec3f(.62, .75, .82), vec3f(1.06), k); }`;

/** How strong the wake astern is, against the froth along her sides: the churn under her counter and the arms of the bow
 *  wave once she has passed (hullFoam below), and the long trail (wakes.ts). Near enough the share of the water it covers. */
export const WAKE = .5;
const W = WAKE.toFixed(3);
/** hullFoam: the density of foam (0..1 and over) that one ship puts on the water at q.
 *  sh: x, z, heading, speed m/s. k: her length and beam as multiples of the sloop's, her middle (hulls.ts seaK), and how
 *  hard her bow is driving into the sea now (wash.ts, 0..1.5). soft: the broad patches of the pattern there.
 *  Sets inside when the point is within her outline. Every hull is the sloop's outline, stretched. */
export const HULL_GLSL = `
// the sloop's half-beam at a station (same formula as ship.ts halfW), z from -8 (stern) to 9.4 (stem)
float halfW(float z){ float s=clamp((z+8.)/17.4*2.-1.,-1.,1.); return s>0. ? 3.05*(1.-pow(s,2.1)) : 3.05*(1.-.3*s*s); }
// whether q is near enough to a ship for her to put foam on it (most of the sea is not, and skips all of this)
bool hullNear(vec4 sh, vec4 k, vec2 q){ vec2 d=q-sh.xy; float sn=sin(sh.z), cs=cos(sh.z), a=9.4-((d.x*sn+d.y*cs-k.z)/k.x+.7);
  return a>-3. && a<88. && abs(d.x*cs-d.y*sn)<k.y*min(30.,6.+max(a,0.)*.42); }
float hullFoam(vec4 sh, vec4 k, vec2 q, float soft, inout float inside){
  if(!hullNear(sh,k,q)) return 0.;
  vec2 d=q-sh.xy;
  float sn=sin(sh.z), cs=cos(sh.z), lz=(d.x*sn+d.y*cs-k.z)/k.x+.7, lx=d.x*cs-d.y*sn, ax=abs(lx)/k.y;
  float a=9.4-lz;                                    // how far aft of the stem
  // (kept well inside the outline: on a great ship the stretched sloop outline overshoots her real stern, and a hole
  //  cut there let the sky show through as a pale patch under her counter)
  if(lz>-7.2&&lz<8.9&&ax<halfW(lz)*.88-.12){ inside=1.; return 0.; }
  float v=clamp(sh.w/4.,0.,1.3), p=k.w, f=0.;
  float zc=clamp(lz,-8.,9.4), dd=lz==zc ? ax-halfW(lz) : length(vec2(max(ax-halfW(zc),0.),lz-zc));
  // the froth rubbed off along the planking, wider as it runs aft; a little laps her even at rest
  float bw=.35+.45*v+max(a,0.)*.075*v; f+=(1.-smoothstep(bw*.2,bw,max(dd,0.)))*(.22+.68*v);
  if(a>0.){
    float o=ax-(lz<1. ? 3.05 : halfW(lz))+(soft-.5)*(.3+a*.11), arm=.35+a*.3, band=.35+a*.05, x=(o-arm)/band;   // from her side, outward, raggedly
    // the breaking crest of the bow wave: sharp on its outer face, trailing off within
    f+=v*v*(1.+.6*p)*exp(-a/(8.+9.*v))*(x>0. ? exp(-x*x*2.5) : exp(-x*x*.5))*1.15;
    // the froth it leaves between itself and her side, solid at the bow, opening into lace as it falls astern
    f+=(1.-smoothstep(arm*.7,arm*1.1+.15,o))*v*((.6+.45*p)*exp(-a/(4.5+4.*v))+.36*exp(-a/30.)); }
  // the churned water of her wake close under the stern (the long trail is a ribbon on the sea, wakes.ts)
  float b=-8.-lz; if(b>0.){ float wd=2.2+b*.12; f+=(1.-smoothstep(wd*.45,wd*1.15,ax))*smoothstep(0.,1.2,b)*v*(.9*exp(-b/11.)+.22*exp(-b/40.)); f*=mix(1.,${W},smoothstep(0.,7.,b)); }
  return f*(.5+.95*soft)*(1.-smoothstep(55.,88.,a)); }`;
export const HULL_WGSL = /* wgsl */`
fn halfW(z: f32) -> f32 { let s = clamp((z + 8.) / 17.4 * 2. - 1., -1., 1.); if (s > 0.) { return 3.05 * (1. - pow(s, 2.1)); } return 3.05 * (1. - .3 * s * s); }
fn hullNear(sh: vec4f, k: vec4f, q: vec2f) -> bool { let d = q - sh.xy; let sn = sin(sh.z); let cs = cos(sh.z); let a = 9.4 - ((d.x * sn + d.y * cs - k.z) / k.x + .7);
  return a > -3. && a < 88. && abs(d.x * cs - d.y * sn) < k.y * min(30., 6. + max(a, 0.) * .42); }
fn hullFoam(sh: vec4f, k: vec4f, q: vec2f, soft: f32, inside: ptr<function, f32>) -> f32 {
  if (!hullNear(sh, k, q)) { return 0.; }
  let d = q - sh.xy;
  let sn = sin(sh.z); let cs = cos(sh.z); let lz = (d.x * sn + d.y * cs - k.z) / k.x + .7; let lx = d.x * cs - d.y * sn; let ax = abs(lx) / k.y;
  let a = 9.4 - lz;
  if (lz > -7.2 && lz < 8.9 && ax < halfW(lz) * .88 - .12) { *inside = 1.; return 0.; }
  let v = clamp(sh.w / 4., 0., 1.3); let p = k.w; var f = 0.;
  let zc = clamp(lz, -8., 9.4); var dd = ax - halfW(lz); if (lz != zc) { dd = length(vec2f(max(ax - halfW(zc), 0.), lz - zc)); }
  let bw = .35 + .45 * v + max(a, 0.) * .075 * v; f += (1. - smoothstep(bw * .2, bw, max(dd, 0.))) * (.22 + .68 * v);
  if (a > 0.) {
    let o = ax - select(halfW(lz), 3.05, lz < 1.) + (soft - .5) * (.3 + a * .11); let arm = .35 + a * .3; let band = .35 + a * .05; let x = (o - arm) / band;
    f += v * v * (1. + .6 * p) * exp(-a / (8. + 9. * v)) * select(exp(-x * x * .5), exp(-x * x * 2.5), x > 0.) * 1.15;
    f += (1. - smoothstep(arm * .7, arm * 1.1 + .15, o)) * v * ((.6 + .45 * p) * exp(-a / (4.5 + 4. * v)) + .36 * exp(-a / 30.)); }
  let b = -8. - lz; if (b > 0.) { let wd = 2.2 + b * .12; f += (1. - smoothstep(wd * .45, wd * 1.15, ax)) * smoothstep(0., 1.2, b) * v * (.9 * exp(-b / 11.) + .22 * exp(-b / 40.)); f *= mix(1., ${W}, smoothstep(0., 7., b)); }
  return f * (.5 + .95 * soft) * (1. - smoothstep(55., 88., a)); }`;

/* ---------- the froth material: water and foam on a mesh of its own ---------- */
// Vertex data. uv: where the point lies on the pattern (metres on the water). color: r foam density, g how opaque the
// water itself is there (0 on a wake: only its foam shows), b opacity of the whole, a how much light comes through it.
export const FROTH_V_GLSL = `precision highp float;
attribute vec3 position; attribute vec2 uv; attribute vec4 color; uniform mat4 viewProjection;
varying vec3 vPos; varying vec2 vQ; varying vec4 vC;
void main(){ vPos=position; vQ=uv; vC=color; gl_Position=viewProjection*vec4(position,1.); }`;
/** SKY_FN: shaders.ts (the palette, the pictured sky, seaHaze...). */
export const frothGLSL = (SKY_FN: string) => `precision highp float;
varying vec3 vPos; varying vec2 vQ; varying vec4 vC; uniform vec3 camPos; uniform float time; uniform float focus;` + SKY_FN + LACE_GLSL + `
void main(){ float dist=length(camPos-vPos); vec3 v=(camPos-vPos)/dist;
  vec3 l=laceAt(vQ,time,dFdx(vQ),dFdy(vQ)); float fm=laceFoam(l,vC.r*(.6+.8*l.z),dist);
  float al=max(fm,vC.g*(1.-.35*l.z))*vC.b; if(al<.01) discard;
  vec3 n=normalize(cross(dFdx(vPos),dFdy(vPos))); if(n.y<0.) n=-n; n=normalize(n*.55+vec3(l.x-.5,1.,l.y-.5)*.6);   // the mesh is coarse: soften its facets
  vec3 rd=reflect(-v,n); rd.y=abs(rd.y); float fres=.02+.98*pow(1.-max(dot(n,v),0.),5.);
  vec3 body=mix(deepC.rgb*mix(vec3(1.),vec3(4.,3.,2.1)*(.35+.65*deepC.w),vC.a),foamC*vec3(.42,.68,.7),.75*min(vC.r,1.));
  if(storm.x>0.){ float s=dot(body,vec3(.3,.55,.15)); body=mix(body,vec3(.8,1.05,.92)*s*.8+vec3(.008,.014,.011),storm.x*.9); }
  vec3 fc=mix(foamC,vec3(dot(foamC,vec3(.3,.5,.2)))*vec3(.96,1.,.99),.5*storm.x)*(1.-.38*storm.x)*(1.-.2*storm.y);
  vec3 col=mix(body,skyRefl(rd,6.),fres*.7); col=mix(col,fc*(.66+.36*max(dot(n,sunDir),0.))*frothTone(l),fm);
  vec3 fd=-v; fd.y=max(fd.y,0.); col+=FLASH*storm.z*flashW(fd)*(.04+.4*fm);
  if(gunP.w>0.){ vec3 gv=gunP.xyz-vPos; float gd=dot(gv,gv); col+=GUNC*gunP.w*(.25+.75*max(dot(n,normalize(gv)),0.))*(.35+1.2*fm)/(1.+gd*.004); }
  gl_FragColor=vec4(mix(col,skyHaze(fd),seaHaze(dist,focus)),al); }`;
export const FROTH_V_WGSL = /* wgsl */`
attribute position: vec3f; attribute uv: vec2f; attribute color: vec4f;
uniform viewProjection: mat4x4f;
varying vPos: vec3f; varying vQ: vec2f; varying vC: vec4f;
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  vertexOutputs.vPos = vertexInputs.position; vertexOutputs.vQ = vertexInputs.uv; vertexOutputs.vC = vertexInputs.color;
  vertexOutputs.position = uniforms.viewProjection * vec4f(vertexInputs.position, 1.); }`;
/** PALU, COMMON: oceanGPU.ts (the palette's uniforms, the pictured sky and the rest). */
export const frothWGSL = (PALU: string, COMMON: string) => /* wgsl */`
uniform camPos: vec3f; uniform time: f32; uniform focus: f32; uniform sunDir: vec3f;
${PALU}
varying vPos: vec3f; varying vQ: vec2f; varying vC: vec4f;
${COMMON}
${LACE_WGSL}
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  let dist = length(uniforms.camPos - input.vPos); let v = (uniforms.camPos - input.vPos) / dist;
  let l = laceAt(input.vQ, uniforms.time, dpdx(input.vQ), dpdy(input.vQ)); let fm = laceFoam(l, input.vC.r * (.6 + .8 * l.z), dist);
  var n = normalize(cross(dpdx(input.vPos), dpdy(input.vPos)));
  let al = max(fm, input.vC.g * (1. - .35 * l.z)) * input.vC.b; if (al < .01) { discard; }
  if (n.y < 0.) { n = -n; } n = normalize(n * .55 + vec3f(l.x - .5, 1., l.y - .5) * .6);
  var rd = reflect(-v, n); rd.y = abs(rd.y); let fres = .02 + .98 * pow(1. - max(dot(n, v), 0.), 5.);
  let S = uniforms.storm.x; let L = uniforms.sunDir;
  var body = mix(uniforms.deepC.rgb * mix(vec3f(1.), vec3f(4., 3., 2.1) * (.35 + .65 * uniforms.deepC.w), input.vC.a), uniforms.foamC * vec3f(.42, .68, .7), .75 * min(input.vC.r, 1.));
  if (S > 0.) { let s = dot(body, vec3f(.3, .55, .15)); body = mix(body, vec3f(.8, 1.05, .92) * s * .8 + vec3f(.008, .014, .011), S * .9); }
  let fc = mix(uniforms.foamC, vec3f(dot(uniforms.foamC, vec3f(.3, .5, .2))) * vec3f(.96, 1., .99), .5 * S) * (1. - .38 * S) * (1. - .2 * uniforms.storm.y);
  var col = mix(body, skyRefl(rd, L, 6.), fres * .7); col = mix(col, fc * (.66 + .36 * max(dot(n, L), 0.)) * frothTone(l), fm);
  var fd = -v; fd.y = max(fd.y, 0.); col += FLASH * uniforms.storm.z * flashW(fd) * (.04 + .4 * fm);
  if (uniforms.gunP.w > 0.) { let gv = uniforms.gunP.xyz - input.vPos; let gd = dot(gv, gv);
    col += GUNC * uniforms.gunP.w * (.25 + .75 * max(dot(n, normalize(gv)), 0.)) * (.35 + 1.2 * fm) / (1. + gd * .004); }
  let fg = seaHaze(dist, uniforms.focus) * hazeTop();
  fragmentOutputs.color = vec4f(mix(col, skyHaze(fd, L), fg), al);
}`;

/** The foam pattern as a texture (one per scene). */
let laceT: any = null;
export function laceTexture(scene: any): any {
  if (laceT) return laceT;
  laceT = new B.RawTexture(laceData(), LACE_SIZE, LACE_SIZE, B.Constants.TEXTUREFORMAT_RGBA, scene, true, false, B.Texture.TRILINEAR_SAMPLINGMODE);
  laceT.wrapU = laceT.wrapV = B.Texture.WRAP_ADDRESSMODE; laceT.anisotropicFilteringLevel = 4; laceT.name = 'lace';
  return laceT;
}
/** Water and foam for a mesh built in world space, drawn just over the sea. wgsl: its fragment shader (oceanGPU.ts
 *  FROTH_WGSL) on WebGPU; left out, the GLSL one registered in shaders.ts. */
export function frothMaterial(name: string, scene: any, wgsl?: string, vertex?: string, more: any = {}): any {
  const o = { attributes: more.attributes || ['position', 'uv', 'color'], uniforms: [...(more.uniforms || []), 'viewProjection', 'camPos', 'sunDir', 'time', 'focus', ...PAL_UNIFORMS, ...SKY_UNIFORMS], samplers: [...(more.samplers || []), 'lace', ...SKY_SAMPLERS], needAlphaBlending: true };
  const m = wgsl ? new B.ShaderMaterial(name, scene, { vertexSource: vertex || FROTH_V_WGSL, fragmentSource: wgsl }, { ...o, shaderLanguage: B.ShaderLanguage.WGSL })
    : new B.ShaderMaterial(name, scene, vertex ? { vertexSource: vertex, fragment: 'froth' } : { vertex: 'froth', fragment: 'froth' }, o);
  m.setTexture('lace', laceTexture(scene)); m.backFaceCulling = false; m.zOffset = -2; m.disableDepthWrite = true;
  return m;
}
