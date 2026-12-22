// The skies of the battle, worked out once and shipped as pictures (tools/sky/bake.cjs runs this; the game only reads the result).
//   air:    single scattering through Rayleigh, haze (Mie) and ozone, plus a simple stand-in for the rest of the scattering
//   clouds: cumulus marched through a tiling 3D noise (flat bases, billowed tops, lit through their own thickness), and a
//           sheet of high cirrus; both take the sun's colour as it reaches their height, so at dusk they burn by themselves
// Panorama, with the sun at bearing 0: u = bearing / 360 + .5, v = (height angle / 90) ^ .6 (more rows near the horizon,
// where the game looks). src/render/sky.ts reads it with the same mapping.
export const BAKE = /* wgsl */`
@group(0) @binding(0) var out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(1) var nzSampler: sampler;
@group(0) @binding(2) var nz: texture_3d<f32>;
@group(0) @binding(3) var<storage, read> P: array<vec4f>;
// P[0] sun direction, irradiance | P[1] sun tint, multiple scattering | P[2] haze, haze g, ozone, exposure
// P[3] cumulus cover, base km, height km, density | P[4] cirrus cover, cirrus height, seed x, seed z
// P[5] ambient on clouds (top) rgb, scale | P[6] ambient at the base rgb, silver lining | P[7] floor of light (airglow) rgb
// P[8] grade rgb, saturation | P[9] rows from, rows to, 1: the air alone, the sun's bearing among the clouds | P[10] horizon tint rgb, how high (sine) | P[11] tower share, cell km, detail, haze over distance
// P[12] the sunlight on the clouds, tinted
const RG = 6360.; const RA = 6440.; const BR = vec3f(5.802e-3, 13.558e-3, 33.1e-3); const BO = vec3f(.65e-3, 1.881e-3, .085e-3); const BM = 3.996e-3;
fn ray(o: vec3f, d: vec3f, r: f32) -> vec2f { let b = dot(o, d); let c = dot(o, o) - r * r; let h = b * b - c; if (h < 0.) { return vec2f(-1.); } let s = sqrt(h); return vec2f(-b - s, -b + s); }
fn dens(p: vec3f) -> vec3f { let h = max(length(p) - RG, 0.); return vec3f(exp(-h / 8.), exp(-h / 1.2) * P[2].x, max(0., 1. - abs(h - 25.) / 15.) * P[2].z); }
fn ext(o: vec3f) -> vec3f { return BR * o.x + vec3f(BM * 1.11 * o.y) + BO * o.z; }
// light from the sun reaching a point (0 in the earth's shadow, with a soft edge)
fn sunT(p: vec3f, l: vec3f) -> vec3f {
  let g = ray(p, l, RG - 1.); let r = length(p); let mu = dot(p, l) / r; let hz = -sqrt(max(0., 1. - (RG / r) * (RG / r)));
  let vis = smoothstep(-.012, .008, mu - hz); if (vis <= 0.) { return vec3f(0.); }
  let t1 = ray(p, l, RA).y; let n = 9; var od = vec3f(0.); var tp = 0.;
  for (var i = 0; i < n; i++) { let f = f32(i + 1) / f32(n); let t = t1 * f * f; let m = (t + tp) * .5; od += dens(p + l * m) * (t - tp); tp = t; }
  return exp(-ext(od)) * vis; }
fn hg(c: f32, g: f32) -> f32 { let k = 1. + g * g - 2. * g * c; return .0795775 * (1. - g * g) / pow(max(k, 1e-4), 1.5); }
fn air(o: vec3f, d: vec3f, l: vec3f) -> vec3f {
  let c = dot(d, l); let pr = .0596831 * (1. + c * c); let g = P[2].y; let pm = .1193662 * (1. - g * g) / (2. + g * g) * (1. + c * c) / pow(max(1. + g * g - 2. * g * c, 1e-4), 1.5);
  let t1 = ray(o, d, RA).y; let n = 24; var L = vec3f(0.); var od = vec3f(0.); var tp = 0.;
  for (var i = 0; i < n; i++) { let f = f32(i + 1) / f32(n); let t = t1 * f * f; let dt = t - tp; let p = o + d * (tp + dt * .5); tp = t;
    let q = dens(p) * dt; od += q * .5; let Tv = exp(-ext(od)); od += q * .5;
    let S = sunT(p, l);
    L += Tv * (S * (BR * q.x * pr + BM * q.y * pm) + (S * .75 + .25 * sunT(p, normalize(l + vec3f(0., .25, 0.)))) * (BR * q.x + BM * q.y * .8) * .0795775 * P[1].w); }
  return L * P[0].w * P[1].xyz; }
fn n3(p: vec3f) -> vec4f { return textureSampleLevel(nz, nzSampler, p, 0.); }
fn rm(v: f32, a: f32, b: f32) -> f32 { return clamp((v - a) / (b - a), 0., 1.); }
// how much cloud stands over a place (0..1), and how tall it is there
fn cover(q: vec2f) -> vec2f { let s = P[4].zw; let k = 1. / P[11].y;
  let a = n3(vec3f(q.x * k * .25 + s.x, .37, q.y * k * .25 + s.y)); let b = n3(vec3f(q.x * k * .062 + s.y, .71, q.y * k * .062 + s.x));
  let c = rm(a.r * .72 + b.a * .5, 1.02 - P[3].x * .62, 1.12); return vec2f(c, mix(.32, 1., clamp(rm(b.r, .45, .8) * P[11].x + c * .45, 0., 1.))); }
fn cloudD(p: vec3f, alt: f32, fine: bool) -> f32 {
  let q = p.xz; let cv = cover(q); if (cv.x <= .001) { return 0.; }
  let h = (alt - P[3].y) / (P[3].z * cv.y); if (h <= 0. || h >= 1.) { return 0.; }
  let prof = smoothstep(0., .07, h) * (1. - smoothstep(.35, 1., h) * .92);
  let s = n3(vec3f(q.x, alt * 1.25, q.y) / 4.2 + vec3f(P[4].z, 0., P[4].w)).r;
  var dn = rm(s * .55 + .45, 1. - cv.x * prof * 1.05, 1.);
  if (dn <= 0.) { return 0.; }
  if (fine) { let w = n3(vec3f(q.x, alt * 1.1, q.y) / 1.35 + vec3f(.3, 0., .7)); let e = n3(vec3f(q.x, alt, q.y) / .41);
    let er = mix(1. - w.g, w.g, clamp(h * 6., 0., 1.)) * .62 + mix(1. - e.b, e.b, clamp(h * 6., 0., 1.)) * .38;
    dn = rm(dn, (1. - er) * .62 * P[11].z, 1.); }
  return dn * mix(.55, 1.35, h) ; }
fn cumulus(o: vec3f, d: vec3f, l: vec3f, sky: vec3f, seed: f32) -> vec4f {
  let lo = RG + P[3].y; let hi = RG + P[3].y + P[3].z;
  let t0 = ray(o, d, lo).y; let t1 = min(ray(o, d, hi).y, 95.); if (t0 >= t1 || P[3].x <= 0.) { return vec4f(0., 0., 0., 1.); }
  var t = t0 + seed * .12; var T = 1.; var C = vec3f(0.); let c = dot(d, l); var dm = 0.; var wm = 0.; var skip = 0; var S = vec3f(0.); var tS = -99.;
  // the sun's light at cloud height, by distance (it barely changes across one cloud)
  for (var i = 0; i < 420; i++) { if (t > t1 || T < .015) { break; }
    let fs = .035 + t * .0035; let cs = .22 + t * .013;
    let p = o + d * t; let alt = length(p) - RG;
    if (skip <= 0) { if (cloudD(p, alt, false) <= 0.) { t += cs; continue; } t = max(t0, t - cs); skip = 10; continue; }
    let dn = cloudD(p, alt, true); if (dn <= 0.) { skip--; t += fs; continue; } skip = 10;
    let sg = dn * P[3].w; var tau = 0.; var ls = .05; var lt = 0.;
    for (var j = 0; j < 6; j++) { lt += ls; let lp = p + l * lt; let la = length(lp) - RG; if (la > hi - RG || la < P[3].y - .02) { if (la > hi - RG) { break; } } tau += cloudD(lp, la, j < 3) * P[3].w * ls; ls *= 1.75; }
    if (abs(t - tS) > .8) { S = sunT(p, l) * P[0].w * P[1].xyz * P[12].xyz; tS = t; } let h = clamp((alt - P[3].y) / P[3].z, 0., 1.);
    // light through the cloud: three goes at it, each reaching deeper and spreading wider
    let ph = mix(hg(c, .78) * P[6].w, hg(c, -.18), .5) ; var lit = exp(-tau) * ph * 1.25; lit += .55 * exp(-tau * .3) * mix(hg(c, .4), .0796, .5); lit += .42 * exp(-tau * .085) * .0796;
    let pw = mix(1., 1. - exp(-sg * .35 - tau * .8), .45 * clamp(.5 - c * .5, 0., 1.));
    let amb = mix(P[6].xyz, P[5].xyz, smoothstep(0., .75, h)) * P[5].w;
    let a = 1. - exp(-sg * fs); C += T * a * (S * lit * pw * 3.1 + amb); dm += T * a * t; wm += T * a; T *= 1. - a; t += fs; }
  if (wm <= 0.) { return vec4f(0., 0., 0., 1.); }
  let di = dm / wm; let Tv = exp(-(BR + vec3f(BM * P[2].x * .8)) * di * P[11].w); // the air between
  return vec4f(C * Tv + sky * (1. - Tv) * (1. - T), T); }
fn cirrus(o: vec3f, d: vec3f, l: vec3f, sky: vec3f) -> vec4f {
  if (P[4].x <= 0.) { return vec4f(0., 0., 0., 1.); }
  let t = ray(o, d, RG + P[4].y).y; let p = o + d * t; let q = p.xz * .011 + P[4].zw * 3.;
  let w = n3(vec3f(q * .5, .2)).a - .5; let u = vec2f(q.x * .75 + q.y * .3 + w * .32, (q.y * .9 - q.x * .35) * 2.6 + w * .5);
  let a = n3(vec3f(u * .55, .5)).a; let b = n3(vec3f(u * vec2f(1.7, 3.2) + w, .8)).a; let e = n3(vec3f(u * vec2f(4., 9.), .1)).a;
  let m = n3(vec3f(q * .22, .6)).a;
  var k = rm(a * .5 + b * .3 + e * .2 + (m - .5) * .7, .78 - P[4].x * .42, 1.02 - P[4].x * .2); k = k * k * .7 * smoothstep(0., .05, d.y);
  let c = dot(d, l); let S = sunT(p, l) * P[0].w * P[1].xyz * P[12].xyz;
  let L = S * (hg(c, .7) * .9 + .11) * 2.2 + P[5].xyz * P[5].w * .5; let Tv = exp(-(BR * .8 + vec3f(BM * P[2].x * .5)) * min(t, 160.) * .35);
  return vec4f(k * (L * Tv + sky * (1. - Tv)), 1. - k); }
fn grade(c: vec3f) -> vec3f { return max(mix(vec3f(dot(c, vec3f(.25, .6, .15))), c, P[8].w), vec3f(0.)) * P[8].xyz * P[2].w; }
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sz = vec2f(textureDimensions(out)); let ij = vec2u(id.x, id.y + u32(P[9].x)); if (f32(ij.y) >= P[9].y) { return; }
  // the air alone (P[9].z = 1) is the same on both sides of the sun: a small table from the sun's bearing round to the far side
  let onlyAir = P[9].z > 0.; let uv = (vec2f(ij) + .5) / sz; let az = select((uv.x - .5) * 6.2831853, uv.x * uv.x * 3.14159265, onlyAir) + P[9].w; let el = pow(uv.y, 1. / .6) * 1.5707963;
  let d = vec3f(sin(az) * cos(el), sin(el), cos(az) * cos(el)); let o = vec3f(0., RG + .03, 0.); let l = normalize(P[0].xyz);
  var sky = air(o, vec3f(d.x, max(d.y, .004), d.z), l) + P[7].xyz * (1. + 1.2 * exp(-d.y * 7.));
  sky = mix(sky, sky * P[10].xyz, exp(-d.y / max(P[10].w, .001)));
  if (onlyAir) { textureStore(out, ij, vec4f(grade(sky), 1.)); return; }
  let seed = fract(52.9829189 * fract(dot(vec2f(ij), vec2f(.06711056, .00583715))));
  let ci = cirrus(o, d, l, sky); let cu = cumulus(o, d, l, sky, seed);
  textureStore(out, ij, vec4f(grade(ci.rgb * cu.a + cu.rgb), 1. - cu.a * ci.a)); }
`;
