// @ts-nocheck
// The WebGPU sea: an FFT ocean (thousands of waves from a JONSWAP spectrum, computed on the GPU in three cascades of
// 250 m, 17 m and 5 m), drawn on a radial mesh centred on the camera, with foam where waves fold (the Jacobian),
// light through the crests, sky reflection, sun glitter, and the hull mask / waterline foam / bow wave of each ship.
// The largest cascade is read back to the CPU so ships float, and shots splash, on the swell that is drawn.
import * as BABYLON from '../babylon';
import { WavesGenerator } from './fft/wavesGenerator';
import { WavesSettings } from './fft/wavesSettings';
import { ComputeHelper } from './fft/computeHelper';
import { LACE_WGSL, HULL_WGSL, frothWGSL, laceTexture } from './hullWater';
import { PAL_UNIFORMS, SKY_UNIFORMS, DAY_PAL, applyPal, applySky, isV4 } from './palette';
import { SKY, SKY_SAMPLERS, SKY_WGSL, SKY_WGSL_DECL, SKY_DOME_WGSL } from './sky';

const B = BABYLON;

/* ---------- shared WGSL: sky colour, noise, the sloop's half-beam, the hull foam ---------- */
/** The palette's uniforms (palette.ts), declared in each shader that uses skyCol. */
const PALU = PAL_UNIFORMS.map(k => `uniform ${k}: ${isV4(k) ? 'vec4f' : 'vec3f'};`).join(' ');
const COMMON = /* wgsl */`
// the palette (palette.ts) comes in as uniforms: both shaders that include this declare them
// storm.x cloud cover, y darkness, z the lightning's flash, w its bearing (> 9: all round); stormB.xy cloud drift, zw wind
const FLASH = vec3f(.68, .78, 1.);
const GUNC = vec3f(1., .5, .2);
// how much of a flash this direction gets: the whole sky some, toward the bolt most
fn flashW(d: vec3f) -> f32 { let b = uniforms.storm.w; if (b > 9.) { return 1.; }
  return .15 + 1.25 * pow(max(dot(normalize(d.xz + vec2f(1e-5)), vec2f(sin(b), cos(b))) * .5 + .5, 0.), 4.); }
// from high up the drawn sea ends below the true horizon (about 7 km off): down to there the sky stays the haze the sea fades into
// the sea's haze: it begins past what the camera is looking at (foc), thinner as the camera draws back, so that the sea does
// not dissolve halfway up the picture; whole before the drawn sea ends
fn seaHaze(dist: f32, foc: f32) -> f32 { let h = 1. - exp(-pow(max(dist - foc, 0.) * (.85 / (1000. + .6 * foc)) * uniforms.look.x, 1.5)); return max(h, smoothstep(4200., 6600., dist)); }
// how much of the sea the haze may take in fair weather (the battle): never all of it, so the sea still meets the sky in a line
fn hazeTop() -> f32 { return mix(.74, 1., uniforms.storm.x); }
fn seaEdge() -> f32 { return uniforms.eye.x / 5600.; }
fn skyCol(d: vec3f, sunDir: vec3f) -> vec3f { let y = max(d.y, 0.);
  var c = mix(uniforms.hor, uniforms.zen, pow(y, .42));
  let s = max(dot(d, sunDir), 0.);
  c += uniforms.sunC * (pow(s, 6.) * .32 + pow(s, 48.) * .55 + pow(s, 14.) * .25 * uniforms.look.w) * uniforms.look.z;
  let az = max(dot(normalize(d.xz + vec2f(1e-5)), normalize(sunDir.xz + vec2f(1e-5))), 0.);
  c += uniforms.sunC * pow(az, 3.) * exp(-y * 9.) * .45 * uniforms.look.w;
  if (uniforms.storm.x > 0.) { // the overcast's low masses darken the sky above the horizon band (what the sea reflects), and the flash
    c = mix(c, uniforms.cloud * 1.15, uniforms.storm.x * .45 * smoothstep(.03, .3, y)) * (1. - .15 * uniforms.storm.y);
    c += FLASH * uniforms.storm.z * flashW(d) * (.08 + .16 * smoothstep(0., .2, y)); }
  if (d.y < 0.) { c = mix(c, uniforms.low, clamp((-d.y - seaEdge()) * 6., 0., 1.)); }
  return c; }
// night: stars, fading toward the horizon's haze (palette.ts nite.x)
fn hash3(p0: vec3f) -> f32 { var p = fract(p0 * .1031); p += dot(p, p.zyx + vec3f(31.32)); return fract((p.x + p.y) * p.z); }
fn stars(d: vec3f, t: f32) -> vec3f { if (uniforms.nite.x <= 0. || d.y < .02) { return vec3f(0.); }
  let p = d * 260.; let i = floor(p); let f = fract(p) - vec3f(.5); let h = hash3(i);
  if (h < .992) { return vec3f(0.); }
  let m = (h - .992) / .008; let r = length(f - (vec3f(hash3(i + vec3f(3.1)), hash3(i + vec3f(7.7)), hash3(i + vec3f(1.3))) - vec3f(.5)) * .5);
  let b = smoothstep(.32, 0., r) * (.25 + 1.6 * m * m) * (.75 + .25 * sin(t * (2. + 5. * h) + h * 40.));
  return mix(vec3f(.75, .82, 1.), vec3f(1., .9, .75), fract(h * 91.)) * b * uniforms.nite.x * smoothstep(.02, .25, d.y); }
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1., 0.)), f.x), mix(hash2(i + vec2f(0., 1.)), hash2(i + vec2f(1., 1.)), f.x), f.y); }
fn fbm(p0: vec2f) -> f32 { var p = p0; var v = 0.; var a = .5; for (var i = 0; i < 5; i++) { v += a * vnoise(p); p *= 2.03; a *= .5; } return v; }
// three octaves, for broad shapes whose fine detail nobody sees (the storm's warps, rifts and scud, foam streaks): cheaper
fn fbm3(p: vec2f) -> f32 { return .5 * vnoise(p) + .25 * vnoise(p * 2.03) + .125 * vnoise(p * 4.12) + .0625; }
`;
/** The froth material's fragment shader (hullWater.ts), with this sea's sky and haze. */
export const FROTH_WGSL = frothWGSL(PALU, COMMON + SKY_WGSL_DECL + SKY_WGSL);

/* ---------- the storm's clouds (sky only) ---------- */
// After Backhuysen's and van de Velde's gales: heavy rolling masses of slate with umber and olive in them, darker
// underneath, lit at the edges where a rift opens toward the sun; ragged scud driving low and fast with the wind; rain
// curtains hanging to the sea; the horizon lost in grey rain. d: the view direction, c: the sky behind, sd: d . sun.
// The lightning lights the clouds from inside. Same as shaders.ts (GLSL).
const STORM_CLOUDS = /* wgsl */`
fn stormClouds(d: vec3f, c: vec3f, sd: f32) -> vec3f {
  let S = uniforms.storm.x; let y = max(d.y, 0.); let dk = 1. - .15 * uniforms.storm.y; let hl = length(d.xz);
  let n2 = d.xz / (hl + 1e-5); let w = uniforms.stormB.zw; let sxz = normalize(uniforms.sunDir.xz + vec2f(1e-5));
  let p = d.xz / (y + .1); let uv = p * 1.2 - uniforms.stormB.xy;
  let u = uv + (vec2f(fbm3(uv * .45 + vec2f(1.7)), fbm3(uv * .45 + vec2f(9.2))) - vec2f(.5)) * .9;
  let m = fbm(u); let mu = fbm(u - n2 * .11 * smoothstep(0., .6, hl) + sxz * .06);
  let rd = normalize(uniforms.sunDir + vec3f(0., .12, 0.)); let rr = dot(d, rd);
  let rz = smoothstep(.88, .99, rr + (fbm3(u * .6 + vec2f(5.3)) - .5) * .25) * S;
  let th = mix(.8, .37, S) + dot(n2, w) * .14 * (1. - S) + rz * .3;
  let cov = smoothstep(th, th + .16, m); let rf = rz * (1. - smoothstep(th - .15, th + .05, m));
  let sh = clamp(.55 + (m - mu) * 5., 0., 1.); let core = smoothstep(th + .08, th + .4, m);
  let bl = smoothstep(.35, .95, rr); let hi = smoothstep(.12, .7, y); let tn = vnoise(u * .7 + vec2f(9.));
  let tint = mix(mix(vec3f(1.05, .98, .88), vec3f(.95, 1., 1.04), smoothstep(.3, .5, tn)), vec3f(.99, 1.01, .91), smoothstep(.62, .78, tn));
  var cc = uniforms.cloud * tint * (mix(.55, 1.25, sh) * mix(1., .65, core) * mix(1., .62, bl * core) * mix(1., .62, hi) * mix(.88, 1.1, vnoise(u * 5. + vec2f(3.))));
  let edge = smoothstep(th - .02, th + .05, m) * (1. - smoothstep(th + .05, th + .22, m));
  let lit = (1. - core) * (.2 * sh * sd * sd + 1.2 * edge * bl * S + .35 * sh * (1. - bl) * (1. - hi));
  cc = mix(cc, uniforms.cloudLit, clamp(lit, 0., 1.) * .85) * dk;
  var o = mix(c * (1. + .12 * S) * mix(1.05, .82, hi) + uniforms.sunC * .6 * rf * dk, cc, cov);
  let ps = p * 1.3 - uniforms.stormB.xy * 3.6; let sw = vec2f(dot(ps, w), dot(ps, vec2f(-w.y, w.x)));
  let sc = smoothstep(.55, .75, fbm3(vec2f(sw.x * .95, sw.y * 1.05) + (u - uv) * .8 + vec2f(17.))) * smoothstep(0., .04, y) * (1. - smoothstep(.12, .35, y)) * S;
  o = mix(o, uniforms.cloud * vec3f(.8, .78, .74) * dk, sc * .7);
  let pr = vec2f(n2.y, -n2.x); let a = n2 + pr * y * dot(pr, w) * 1.4;
  let rc = smoothstep(.42, .72, vnoise(n2 * 2.6 + uniforms.stormB.xy * .25 + vec2f(3.)));
  let st = vnoise(a * 70. + vec2f(0., y * 3.)) * .5 + vnoise(a * 190.) * .5;
  let band = smoothstep(0., .012, y) * (1. - smoothstep(.06, .2, y));
  o = mix(o, o * .6 + uniforms.cloud * .12 * dk, rc * band * (.4 + .6 * st) * .7 * S);
  o = mix(o, c, exp(-y * 24.) * .85);
  return o + FLASH * uniforms.storm.z * flashW(d) * (.08 + .5 * cov * (1. - .6 * core) + .25 * sc); }`;

/* ---------- sky ---------- */
// baked: the battle draws with the pictured skies (sky.ts); without it (the raid) the sky is skyCol's plain one
const SKY_V = /* wgsl */`
attribute position: vec3f;
uniform worldViewProjection: mat4x4f;
varying vDir: vec3f;
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  vertexOutputs.vDir = vertexInputs.position;
  vertexOutputs.position = uniforms.worldViewProjection * vec4f(vertexInputs.position, 1.);
  // the dome is 2.5 km across its radius and land can stand beyond it: draw it at the far plane, whatever the order
  vertexOutputs.position.z = vertexOutputs.position.w * .99999;
}`;
const SKY_F = baked => /* wgsl */`
uniform sunDir: vec3f;
uniform time: f32; uniform outK: f32;
${PALU}
varying vDir: vec3f;
${COMMON}
${baked ? SKY_WGSL_DECL + SKY_WGSL + SKY_DOME_WGSL : ''}
${STORM_CLOUDS}
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  let d = normalize(input.vDir); let s = max(dot(d, uniforms.sunDir), 0.); let px = max(length(dpdx(d)), length(dpdy(d)));
${baked ? `  var c = vec3f(0.); let S = uniforms.storm.x;
  if (S < 1.) { c = fairDome(d, uniforms.sunDir, uniforms.time, px); }
  if (S > 0.) { c = mix(c, skyCol(d, uniforms.sunDir), S); }` : `  var c = skyCol(d, uniforms.sunDir); c += uniforms.disc * smoothstep(.9993, .9997, s);
  if (uniforms.nite.x > 0.) { c += stars(d, uniforms.time) * (1. - uniforms.storm.x) * (1. - smoothstep(.97, .999, s)); }
  if (d.y > .01 && uniforms.storm.x < .999) { let uv = d.xz / (d.y + .12) * 1.4 + vec2f(uniforms.time * .006, uniforms.time * .002);
    let cl = smoothstep(.48, .78, fbm(uv)); let lit = pow(s, 3.);
    let cc = mix(uniforms.cloud, uniforms.cloudLit, lit) * mix(.82, 1.08, fbm(uv * 2. + 3.));
    c = mix(c, cc, cl * smoothstep(.01, .22, d.y) * .85 * (1. - uniforms.storm.x)); }`}
  if (uniforms.storm.x > 0. && d.y > -.05) { c = stormClouds(d, c, s); }
  fragmentOutputs.color = vec4f(c * uniforms.outK, 1.);
}`;

/* ---------- sea ---------- */
const SEA_V = /* wgsl */`
attribute position: vec3f;
uniform world: mat4x4f;
uniform viewProjection: mat4x4f;
uniform camPos: vec3f;
uniform L0: f32; uniform L1: f32; uniform L2: f32;
uniform lodScale: f32;
uniform shoreB: vec4f; uniform shoreM: vec4f; uniform mapR: vec4f;
var disp0: texture_2d<f32>; var disp0Sampler: sampler;
var disp1: texture_2d<f32>; var disp1Sampler: sampler;
var disp2: texture_2d<f32>; var disp2Sampler: sampler;
var shore: texture_2d<f32>; var shoreSampler: sampler;
varying vWorld: vec3f;
varying vLod: vec4f;
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  var wp = (uniforms.world * vec4f(vertexInputs.position, 1.)).xyz;
  let xz = wp.xz; let dist = max(1., length(uniforms.camPos - wp));
  let l0 = min(uniforms.lodScale * uniforms.L0 / dist, 1.);
  let l1 = min(uniforms.lodScale * uniforms.L1 / dist, 1.);
  let l2 = min(uniforms.lodScale * uniforms.L2 / dist, 1.);
  // far away the mesh is coarse: read the big cascade from a blurrier mip so distant swell does not shimmer
  let spacing = max(.5, length(xz - uniforms.camPos.xz) * .045);
  let mip0 = 0.;
  // where this is on the sea the waves are worked out for (mapR: the raid's map lies turned and moved on it; the battle's is the sea itself)
  let R = uniforms.mapR; let mq = vec2f(xz.x * R.x + xz.y * R.y + R.z, xz.y * R.x - xz.x * R.y + R.w);
  var d = textureSampleLevel(disp0, disp0Sampler, mq / uniforms.L0, mip0).xyz * l0;
  let big = d.y;
  d += textureSampleLevel(disp1, disp1Sampler, mq / uniforms.L1, 0.).xyz * l1 * step(spacing, 3.);
  d += textureSampleLevel(disp2, disp2Sampler, mq / uniforms.L2, 0.).xyz * l2 * step(spacing, 1.);
  d = vec3f(d.x * R.x - d.z * R.y, d.y, d.x * R.y + d.z * R.x);
  // the swell dies down toward a shore and in sheltered water (setShore: 1 in the open sea, 0 at the water's edge)
  d *= textureSampleLevel(shore, shoreSampler, ((xz - uniforms.shoreM.zw) * mat2x2f(uniforms.shoreM.x, -uniforms.shoreM.y, uniforms.shoreM.y, uniforms.shoreM.x) - uniforms.shoreB.xy) * uniforms.shoreB.zw, 0.).r;
  wp += d;
  vertexOutputs.vWorld = wp;
  // w: how far this point stands above the big swell around it, for light glowing through the crests
  vertexOutputs.vLod = vec4f(l0, l1, l2, max(d.y - big * .8 + .26, 0.) / 4.7);
  vertexOutputs.position = uniforms.viewProjection * vec4f(wp, 1.);
}`;
const SEA_F = baked => /* wgsl */`
uniform camPos: vec3f;
uniform sunDir: vec3f;
uniform time: f32; uniform outK: f32;
uniform L0: f32; uniform L1: f32; uniform L2: f32;
uniform foamBias: f32; uniform capAt: f32;
uniform ship0: vec4f; uniform ship1: vec4f; uniform ship2: vec4f; uniform ship3: vec4f;
uniform shipK0: vec4f; uniform shipK1: vec4f; uniform shipK2: vec4f; uniform shipK3: vec4f;
uniform focus: f32; uniform rainK: vec4f;
uniform shoreB: vec4f; uniform shoreM: vec4f; uniform mapR: vec4f;
${PALU}
var shore: texture_2d<f32>; var shoreSampler: sampler;
var der0: texture_2d<f32>; var der0Sampler: sampler;
var der1: texture_2d<f32>; var der1Sampler: sampler;
var der2: texture_2d<f32>; var der2Sampler: sampler;
var turb0: texture_2d<f32>; var turb0Sampler: sampler;
var turb1: texture_2d<f32>; var turb1Sampler: sampler;
var turb2: texture_2d<f32>; var turb2Sampler: sampler;
varying vWorld: vec3f;
varying vLod: vec4f;
${COMMON}
${baked ? SKY_WGSL_DECL + SKY_WGSL : ''}
${LACE_WGSL}
${HULL_WGSL}

fn rainHash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
// rain on the sea (rain.ts sets rainK: x how hard it rains 0..1, y a clock): rings spreading from drops close to the
// camera, as a slope to add to the normal (xy), and the white of the freshest splashes (z)
fn rainRings(q: vec2f, dist: f32) -> vec3f {
  var o = vec3f(0.); let amt = uniforms.rainK.x; if (amt < .01 || dist > 45.) { return o; } let nl = select(1, 2, dist < 22.);   // rings only near the eye
  for (var l = 0; l < 2; l++) { if (l >= nl) { break; } let sc = select(2.9, 1.7, l == 0); let p = q * sc + f32(l) * 31.7; let id = floor(p); let f = fract(p);
    for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j)); let c = id + g; let h = rainHash(c); let h2 = rainHash(c + 17.3);
      if (h2 > amt * .85 + .1) { continue; }
      let ph = uniforms.rainK.y * (.8 + .6 * h) + h * 7.; let cyc = floor(ph); let age = fract(ph);
      let d = f - g - (.15 + .7 * vec2f(rainHash(c + cyc * .37), rainHash(c + cyc * .71 + 5.)));
      let r = length(d); let x = (r - age * .6) * 26.;
      let env = (1. - age) * (1. - age) * exp(-x * x * .09);
      o = vec3f(o.xy + d / max(r, .001) * sin(x) * env * sc, o.z + (1. - smoothstep(0., .15, age)) * (1. - smoothstep(.02, .09, r)));
    } } }
  let fade = amt * (1. - smoothstep(12., 45., dist));
  return vec3f(o.xy * .07 * fade, min(o.z, 1.) * fade);
}

@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  let p = input.vWorld; let q = p.xz; let t = uniforms.time; let lod = input.vLod;
  let R = uniforms.mapR; let mq = vec2f(q.x * R.x + q.y * R.y + R.z, q.y * R.x - q.x * R.y + R.w);   // (as in the vertex shader)
  let uv0 = mq / uniforms.L0; let uv1 = mq / uniforms.L1; let uv2 = mq / uniforms.L2;
  // slopes from all three cascades -> the normal; the Jacobian (how much the surface folds) -> whitecaps
  let der = textureSample(der0, der0Sampler, uv0) + textureSample(der1, der1Sampler, uv1) * lod.y + textureSample(der2, der2Sampler, uv2) * lod.z;
  let jac = textureSample(turb0, turb0Sampler, uv0).x + textureSample(turb1, turb1Sampler, uv1).x + textureSample(turb2, turb2Sampler, uv2).x;
  let sh = textureSample(shore, shoreSampler, ((q - uniforms.shoreM.zw) * mat2x2f(uniforms.shoreM.x, -uniforms.shoreM.y, uniforms.shoreM.y, uniforms.shoreM.x) - uniforms.shoreB.xy) * uniforms.shoreB.zw); let calm = sh.r;   // as in the vertex shader
  var inside = 0.;
  let gx = dpdx(mq); let gy = dpdy(mq); var lc = vec3f(0.); var hd = 0.; var hf = 0.; let dist = length(uniforms.camPos - p);
  if (hullNear(uniforms.ship0, uniforms.shipK0, q) || hullNear(uniforms.ship1, uniforms.shipK1, q) || hullNear(uniforms.ship2, uniforms.shipK2, q) || hullNear(uniforms.ship3, uniforms.shipK3, q)) {
    lc = laceAt(mq, t, gx, gy);
    hd = hullFoam(uniforms.ship0, uniforms.shipK0, q, lc.z, &inside) + hullFoam(uniforms.ship1, uniforms.shipK1, q, lc.z, &inside) + hullFoam(uniforms.ship2, uniforms.shipK2, q, lc.z, &inside) + hullFoam(uniforms.ship3, uniforms.shipK3, q, lc.z, &inside);
    if (inside > .5) { discard; } // never draw the sea inside a hull
    hf = laceFoam(lc, hd, dist); }
  let sw = vec2f(der.x / (1. + der.z), der.y / (1. + der.w)) * sh.g; let slope = vec2f(sw.x * R.x - sw.y * R.y, sw.x * R.y + sw.y * R.x);
  var n = normalize(vec3f(-slope.x, 1., -slope.y));
  let v = (uniforms.camPos - p) / dist; let rr = rainRings(q, dist); n = normalize(n + vec3f(rr.x, 0., rr.y));
  var foam = clamp((-jac + uniforms.foamBias) * 2.4, 0., 1.) * calm * calm;
  var brk = .55 + .9 * vnoise(mq * 1.3 + vec2f(t * .2, 0.));
  if (uniforms.storm.x > 0.) { // a gale tears the breaking crests' foam downwind into streaks (not round blotches)
    let w = uniforms.stormB.zw; let wq = vec2f(dot(q, w), dot(q, vec2f(-w.y, w.x)));
    brk = mix(brk, smoothstep(.3, .75, fbm3(vec2f(wq.x * .28 - t * .3, wq.y * 1.9))) * 1.3, uniforms.storm.x); }
  foam = clamp(foam * brk + hf, 0., 1.);
${baked ? `  // whitecaps: only the few crests that fold hardest, and thin and full of holes: the water shows through, or they look like
  // ice. How hard the sea folds changes with the wind, the detail and the moment, so the bar is set against its own average
  // (the last mip), capAt times its spread. turb0.y remembers a break briefly, so a cap thins and fades instead of blinking
  // out. (The gale has its own foam.)
  let tb = textureSample(turb0, turb0Sampler, uv0).y; let ta = textureSampleLevel(turb0, turb0Sampler, vec2f(.5), 12.).yz;
  let ts = sqrt(max(ta.y - (1. - ta.x) * (1. - ta.x), 1e-5));
  let cap = clamp((ta.x - tb) / ts - uniforms.capAt, 0., 1.) * calm * calm * (1. - uniforms.storm.x);
  if (cap > .01) { let l = laceAt(mq, t, gx, gy); foam = max(foam, .5 * smoothstep(.6, 1.08, l.x * .62 + l.z * .16 + cap * .5)); }` : ''}
  // water body: deep blue-green, lit from within where a crest stands up against the sun
  let L = uniforms.sunDir;
  let H = normalize(-n + L);
  let sss = pow(clamp(dot(v, -H), 0., 1.), 5.) * 30. * .15;
  ${baked ? 'let deep = uniforms.deepC.rgb; let thru = uniforms.deepC.w;' : 'let deep = vec3f(.014, .1, .15) * uniforms.look.y; let thru = uniforms.look.y;'}
  var body = mix(deep, clamp(deep + vec3f(.154, .886, .99) * sss * lod.w * .55 * thru, vec3f(0.), vec3f(1.)), lod.z);
  body = mix(body, uniforms.deepC.rgb * vec3f(2.2, 1.9, 1.45), sh.b * .7);   // the cove's own water: clear and green over its sand (land/shelter.ts)
  if (uniforms.storm.x > 0.) { let l = dot(body, vec3f(.3, .55, .15)); body = mix(body, vec3f(.8, 1.05, .92) * l * .8 + vec3f(.008, .014, .011), uniforms.storm.x * .9); } // a dark grey-green under the overcast
  // reflection of the sky, Fresnel weighted; the sun's glitter, sharper close to, blurrier far off
  let ndv = max(dot(n, v), 0.); let fres = (.02 + .98 * pow(1. - ndv, 5.)) * (1. - .3 * uniforms.storm.x);
  var rd = reflect(-v, n); rd.y = abs(rd.y);
${baked ? `  rd = normalize(vec3f(rd.x, max(rd.y, .02) + .02, rd.z)); let sky = skyRefl(rd, L, 4.6 + 2. * clamp(dist / 500., 0., 1.));
  var col = mix(body, sky, fres) + glitter(n, v, L, dist) * (1. - foam) * mix(1., .05 + .5 * smoothstep(.38, .8, vnoise(mq * vec2f(.05, .13) + vec2f(t * .05, t * .02))) * (.25 + .75 * smoothstep(.45, .75, vnoise(mq * .9 + vec2f(t * .5, -t * .35)))), sh.b);` : `  let sky = skyCol(rd, L);
  let rough = mix(1400., 160., clamp(dist / 900., 0., 1.));
  let sp = max(dot(rd, L), 0.);
  var col = mix(body, sky, fres) + uniforms.disc * .333 * (pow(sp, rough) * 7. + pow(sp, 60.) * (.12 + .5 * uniforms.look.w)) * (1. - foam);`}
  let fl = .6 + .4 * max(dot(n, L), 0.);
  if (uniforms.storm.x > 0.) { // spindrift: foam blown off the crests lies in streaks along the wind
    let w = uniforms.stormB.zw; let wq = vec2f(dot(q, w), dot(q, vec2f(-w.y, w.x)));
    let sq = vec2f(wq.x - t * 1.2, wq.y);
    let sk = smoothstep(.62, .9, vnoise(sq * vec2f(.03, .5)) * .6 + vnoise(sq * vec2f(.12, 1.7) + vec2f(5.)) * .4) * smoothstep(.4, .7, vnoise(q * .05 + vec2f(t * .02)));
    foam = max(foam, sk * .45 * uniforms.storm.x * exp(-dist * .003)); }
  // foam under the overcast takes its grey light: greyer and dimmer than the sunlit white
  let S = uniforms.storm.x; let fc = mix(uniforms.foamC, vec3f(dot(uniforms.foamC, vec3f(.3, .5, .2))) * vec3f(.96, 1., .99), .5 * S) * (1. - .38 * S) * (1. - .2 * uniforms.storm.y);
  col = mix(col, uniforms.foamC * vec3f(.34, .62, .64) * (1. - .38 * S), min(hd, 1.) * .55);   // the milky green of the air driven under the froth about a hull
${baked ? '  col = mix(col, uniforms.foamC * vec3f(.3, .6, .62), cap * .22);   // and the air beaten under them' : ''}
  col = mix(col, fc * fl * mix(vec3f(1.), frothTone(lc), min(hd, 1.)), foam * (.9 - .15 * S));
  // haze toward the horizon, into the same sky
  col = mix(col, vec3f(dot(col, vec3f(.3, .45, .25))) * 1.08 + .015, uniforms.rainK.x * .35); col = mix(col, uniforms.foamC * .8, rr.z * .45);
  var fd = normalize(p - uniforms.camPos); fd.y = max(fd.y, 0.);
  col += FLASH * uniforms.storm.z * flashW(fd) * (.04 + .4 * foam);   // the flash on the water and its foam
  if (uniforms.gunP.w > 0.) { let gv = uniforms.gunP.xyz - p; let gd = dot(gv, gv);   // night: a gun's flash lights the sea around her
    col += GUNC * uniforms.gunP.w * (.25 + .75 * max(dot(n, normalize(gv)), 0.)) * (.35 + 1.2 * foam + fres * 1.5) / (1. + gd * .004); }
  let fg = seaHaze(dist, uniforms.focus)${baked ? ' * hazeTop()' : ''};   // haze begins past what the camera is looking at
  ${baked ? 'if (fg > .002) { col = mix(col, skyHaze(fd, L), fg); }' : 'col = mix(col, skyCol(fd, L), fg);'}
  fragmentOutputs.color = vec4f(col * uniforms.outK, 1.);
}`;

/** A disc of rings around the camera: 0.6 m apart close to, growing 4% per ring out to about 8 km. */
function radialMesh(scene) {
  const RINGS = 160, SEG = 256, pos = [], idx = [];
  pos.push(0, 0, 0);
  for (let i = 1; i <= RINGS; i++) { const r = 15 * (Math.pow(1.04, i) - 1);
    for (let j = 0; j < SEG; j++) { const a = j / SEG * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
  for (let j = 0; j < SEG; j++) idx.push(0, 1 + j, 1 + (j + 1) % SEG);
  for (let i = 1; i < RINGS; i++) for (let j = 0; j < SEG; j++) {
    const a = 1 + (i - 1) * SEG + j, b = 1 + (i - 1) * SEG + (j + 1) % SEG, c = a + SEG, d = b + SEG;
    idx.push(a, c, b, b, c, d); }
  const m = new B.Mesh('fftSea', scene), vd = new B.VertexData();
  vd.positions = pos; vd.indices = idx; vd.applyToMesh(m);
  m.alwaysSelectAsActiveMesh = true; m.isPickable = false;
  return m;
}

/** Wind speed in m/s for the spectrum, from the game's wind index. */
const WIND_MS = [5.5, 8.5, 11.5];
/** Target RMS wave height (m) for each wind: about 0.9, 1.5 and 2.2 m significant height. The spectrum is scaled to hit it. */
const SIGMA = [.22, .38, .55];

/** Every half-float value, by its bits: the read-back map is half floats, and a table is far quicker than decoding each. */
const HALF = Float32Array.from({ length: 65536 }, (_, i) => B.FromHalfFloat(i));

/** How far past its average the big swell must fold to break into a whitecap, for each wind: in spreads (standard
 *  deviations) of the folding, so it holds at any ocean size. Very few crests in a trade wind, a few more in a fresh one. */
const CAP_AT = [9, 2.5, 2];

export class OceanGPU {
  /** pal: the palette to draw with (palette.ts PAL for the battle, changed in place; a fixed one otherwise).
   *  baked: draw with the pictured skies (sky.ts). of: another ocean whose waves these are (the raid's sea is the battle's:
   *  the same waves, seen from a map that lies turned on it: place()). */
  constructor(scene, sky, sunDir, pal = DAY_PAL, baked = false, of = null) {
    this.of = of; this.mapR = new B.Vector4(1, 0, 0, 0);
    this.scene = scene; this.sunDir = sunDir; this.pal = pal; this.baked = baked; const more = baked ? SKY_UNIFORMS : [], tex = baked ? SKY_SAMPLERS : [];
    if (of) { this.N = of.N; this.gen = of.gen; } else {
    this.settings = new WavesSettings();
    Object.assign(this.settings, { depth: 500, lambda: 1 });
    // 256 x 256 per cascade; ?fft=64 (or 128) for slow machines and software-rendered tests
    this.N = [64, 128, 256].includes(+new URLSearchParams(location.search).get('fft')) ? +new URLSearchParams(location.search).get('fft') : 256;
    this.gen = new WavesGenerator(this.N, this.settings, scene, { setTexture() {} }, null);
    }
    this.L = this.gen.lengthScale;
    // the sky
    const skyMat = new B.ShaderMaterial('skyGPU', scene, { vertexSource: SKY_V, fragmentSource: SKY_F(baked) },
      { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time', 'outK', ...PAL_UNIFORMS, ...more], samplers: tex, shaderLanguage: B.ShaderLanguage.WGSL });
    skyMat.backFaceCulling = false; skyMat.disableDepthWrite = true; sky.material = skyMat; this.skyMat = skyMat;
    // the sea
    this.mesh = radialMesh(scene);
    const mat = new B.ShaderMaterial('seaGPU', scene, { vertexSource: SEA_V, fragmentSource: SEA_F(baked) }, {
      attributes: ['position'],
      uniforms: ['world', 'viewProjection', 'camPos', 'sunDir', 'time', 'L0', 'L1', 'L2', 'lodScale', 'foamBias', 'capAt', 'shoreB', 'shoreM', 'mapR', 'ship0', 'ship1', 'ship2', 'ship3', 'shipK0', 'shipK1', 'shipK2', 'shipK3', 'focus', "rainK", 'outK', ...PAL_UNIFORMS, ...more],
      samplers: ['disp0', 'disp1', 'disp2', 'der0', 'der1', 'der2', 'turb0', 'turb1', 'turb2', 'shore', 'lace', ...tex],
      shaderLanguage: B.ShaderLanguage.WGSL });
    mat.backFaceCulling = false; this.mat = mat; this.mesh.material = mat;
    mat.setTexture('lace', laceTexture(scene));
    for (let i = 0; i < 3; i++) { const c = this.gen.getCascade(i); mat.setTexture('disp' + i, c.displacement); mat.setTexture('der' + i, c.derivatives); }
    // no shore until one is given (the battle): a 1 x 1 white texture, the open sea everywhere
    const open = new B.RawTexture(new Uint8Array([255, 255, 0, 255]), 1, 1, B.Constants.TEXTUREFORMAT_RGBA, scene, false, false, B.Texture.NEAREST_SAMPLINGMODE);
    this.open = open; mat.setVector4('shoreM', new B.Vector4(1, 0, 0, 0)); mat.setTexture('shore', open); mat.setVector4('shoreB', new B.Vector4(0, 0, 0, 0));
    mat.setFloat('L0', this.L[0]); mat.setFloat('L1', this.L[1]); mat.setFloat('L2', this.L[2]); mat.setFloat('lodScale', 7.13); mat.setFloat('foamBias', 2.72); mat.setFloat('capAt', 0);
    this.ships = [0, 1, 2, 3].map(() => new B.Vector4(1e6, 1e6, 0, 0)); this.shipK = [0, 1, 2, 3].map(() => new B.Vector4(1, 1, .7, 0));
    this.wind = { idx: -1, from: 1e9 };
    this.outK = 1;   // how bright it is all drawn (the raid opens its picture up more than the battle: daylight.ts)
    this.waveMul = 1; // the test slider's multiplier on the wind's wave height
  }
  /** A shore for the swell to die down toward: tex.r is 1 in the open sea and 0 at the water's edge (g the same for its ripples alone), over the rectangle
   x0..x0+w, z0..z0+h (clamped beyond it). The waves, their slopes and their whitecaps are all scaled by it. */
  /** The same, where the shore's map lies turned by a on this sea, its origin at (x, z); tex null: no shore, the open sea. */
  shoreAt(tex, r, a, x, z) { if (!tex) { this.mat.setTexture('shore', this.open); this.mat.setVector4('shoreB', new B.Vector4(0, 0, 0, 0)); return; } this.setShore(tex, r.x0, r.z0, r.w, r.h); this.mat.setVector4('shoreM', new B.Vector4(Math.cos(a), Math.sin(a), x, z)); }
  setShore(tex, x0, z0, w, h) { tex.wrapU = tex.wrapV = B.Texture.CLAMP_ADDRESSMODE; this.mat.setTexture('shore', tex); this.mat.setVector4('shoreB', new B.Vector4(x0, z0, 1 / w, 1 / h)); }
  /** Target RMS wave height (m) for the current wind and slider. Significant wave height is about 4x this. */
  sigma() { return SIGMA[Math.max(0, this.wind.idx)] * this.waveMul; }
  /** Scale the sea for testing: m times the wind's usual height. The spectrum is rebuilt and recalibrated. */
  setWaveMul(m) {
    if (this.of) { this.of.setWaveMul(m); return; }
    if (Math.abs(m - this.waveMul) < 1e-3) return;
    if (this.gain) this.gain *= Math.pow(m / this.waveMul, 2); // energy goes as height squared: a close first guess
    this.waveMul = m;
    if (this.wind.idx < 0) return;
    this.calib = 0; const w = this.wind; this.wind = { idx: -1, from: 1e9 }; this.setWind(w.idx, this._windTo, true);
  }
  /** Retune the spectrum when the wind changes: windTo is the direction the wind blows toward. */
  setWind(idx, windTo, recalibrating = false) {   // (windTo: on the sea the waves are worked out for)
    if (this.of) { this.of.setWind(idx, windTo); this.mat.setFloat('capAt', CAP_AT[idx]); return; }
    this._windTo = windTo;
    const ang = Math.atan2(windTo.z, windTo.x) * 180 / Math.PI;
    if (idx === this.wind.idx && Math.abs(ang - this.wind.from) < 1) return;
    this.wind = { idx, from: ang };
    const ms = WIND_MS[idx]; this.mat.setFloat('capAt', CAP_AT[idx]);
    if (!recalibrating) { this.calib = 0; this.gain = Math.pow(SIGMA[idx] * this.waveMul / 2.5, 2); } this.readAt = this.gen.reads || 0; // first guess at the gain, refined by measurement below
    Object.assign(this.settings.local, { scale: this.gain, windSpeed: ms, windDirection: ang, fetch: 150000, spreadBlend: .9, swell: .3, peakEnhancement: 3.3, shortWavesFade: .02 });
    // a long swell from a little off the wind, left by weather far to windward
    Object.assign(this.settings.swell, { scale: .55 * this.gain, windSpeed: ms * .9, windDirection: ang + 20, fetch: 600000, spreadBlend: 1, swell: 1, peakEnhancement: 3.3, shortWavesFade: .02 });
    this.gen.initializeCascades(); this.warm = 0;
  }
  setShip(i, x, z, hdg, spd, kl = 1, kb = 1, kc = .7, drive = 0) { this.ships[i].set(x, z, hdg, spd); this.shipK[i].set(kl, kb, kc, drive); }
  /** How this map lies on the other ocean's sea: turned by a, its origin at (x, z). */
  place(a, x, z) { this.mapR.set(Math.cos(a), Math.sin(a), x, z); }
  /** The waves at this moment: once a frame. */
  run(time) {
    if (this.of) { this.of.run(time); return; }
    // compute shaders compile asynchronously and a dispatch before they are ready does nothing: keep building the
    // initial spectrum for the first frames so it is there once they are
    if ((this.warm = (this.warm || 0) + 1) < 90) this.gen.initializeCascades();
    this.gen.update(time);
    // calibrate: measure the RMS height of the read-back swell and rescale the spectrum toward the target, a few times
    if (this.calib < 4 && this.warm > 30 && (this.gen.reads || 0) > (this.readAt || 0) + 1 && this.gen.waterHeightMap) {
      this.readAt = this.gen.reads;
      const m = this.gen.waterHeightMap, H = B.FromHalfFloat; let ss = 0, n = 0;
      for (let i = 1; i < m.length; i += 4 * 7) { const v = H(m[i]); ss += v * v; n++; }
      const sig = Math.sqrt(ss / n), want = this.sigma();
      if (sig < 1e-3) { /* not running yet */ } else if (Math.abs(sig / want - 1) > .08) { this.gain *= Math.pow(want / sig, 2); this.calib++; const w = this.wind; this.wind = { idx: -1, from: 1e9 }; this.setWind(w.idx, this._windTo, true); }
      else this.calib = 4; }
  }
  /** Once a frame, before drawing. */
  update(time, cam) {
    this.run(time);
    const mat = this.mat, cp = cam.globalPosition;
    // keep the disc under the camera, snapped so its rings do not crawl over the waves
    this.mesh.position.set(Math.round(cp.x / 4) * 4, 0, Math.round(cp.z / 4) * 4);
    for (let i = 0; i < 3; i++) mat.setTexture('turb' + i, this.gen.getCascade(i).turbulence);
    mat.setVector3('camPos', cp); mat.setVector3('sunDir', this.sunDir); mat.setFloat('time', time); mat.setFloat('focus', Math.max(0, (cam.radius || 0) - 150));
    this.ships.forEach((s, i) => mat.setVector4('ship' + i, s)); this.shipK.forEach((k, i) => mat.setVector4('shipK' + i, k));
    this.skyMat.setVector3('sunDir', this.sunDir); this.skyMat.setFloat('time', time); mat.setFloat('outK', this.outK); mat.setVector4('mapR', this.mapR); this.skyMat.setFloat('outK', this.outK);
    if (!this.baked) { applyPal(mat, this.pal); applyPal(this.skyMat, this.pal); return; }
    for (const m of [mat, this.skyMat]) { applySky(m, this.pal); m.setTexture('skyAir', SKY.air); m.setTexture('skyCl', SKY.clouds); }
  }
  /** The picture of the long waves, as they stand in this frame (x, z: how far the water is carried along, y: up), and how much sea it covers (L[0], m). */
  get swellMap() { return this.gen.getCascade(0).displacement; }
  /** Water height at (x, z) from the read-back of the largest cascade (horizontal displacement undone by iteration).
   *  Called a few thousand times a frame (ten ships, their wakes and the water along their sides), so it makes no garbage. */
  heightAt(x, z) {
    if (this.of) { const R = this.mapR; return this.of.heightAt(x * R.x + z * R.y + R.z, z * R.x - x * R.y + R.w); }
    const map = this.gen.waterHeightMap; if (!map) return 0;
    const N = this.N, k = N / this.L[0], F = HALF; let px = x, pz = z;
    for (let it = 0; ; it++) {
      const fx = px * k, fz = pz * k, x0 = Math.floor(fx), z0 = Math.floor(fz), tx = fx - x0, tz = fz - z0;
      const i0 = ((x0 % N) + N) % N, j0 = ((z0 % N) + N) % N, i1 = i0 + 1 === N ? 0 : i0 + 1, j1 = j0 + 1 === N ? 0 : j0 + 1;
      const a = (j0 * N + i0) * 4, b = (j0 * N + i1) * 4, c = (j1 * N + i0) * 4, d = (j1 * N + i1) * 4;
      const wa = (1 - tx) * (1 - tz), wb = tx * (1 - tz), wc = (1 - tx) * tz, wd = tx * tz;
      if (it === 3) return F[map[a + 1]] * wa + F[map[b + 1]] * wb + F[map[c + 1]] * wc + F[map[d + 1]] * wd;
      px = x - (F[map[a]] * wa + F[map[b]] * wb + F[map[c]] * wc + F[map[d]] * wd);
      pz = z - (F[map[a + 2]] * wa + F[map[b + 2]] * wb + F[map[c + 2]] * wc + F[map[d + 2]] * wd); }
  }
}
export { ComputeHelper };
