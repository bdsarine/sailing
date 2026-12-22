// @ts-nocheck
// The battle's skies as pictures: each light's clouds and clear air were worked out beforehand (tools/sky) with the light
// scattered through real air and through the thickness of every cloud, so drawing them costs a texture look-up or two.
//   clouds: public/textures/sky/<light>.webp, all round the sky with the sun (or moon) at bearing 0: rgb the square root of
//           their light over their scale, alpha how much sky they hide. They are turned to the sun's bearing, and drift.
//   air:    a small table from the sun's bearing round to the far side, by height: the same on both sides of the sun.
// The sky dome, the sea's reflection and the haze all read the same two, so they always agree. Under a storm the old sky
// (skyCol and stormClouds) comes back over them. The raid has its own fixed dawn and does not use this.
import * as BABYLON from '../babylon';
const B = BABYLON;

/** The uniforms the two pictures need, besides the palette's (palette.ts SKY_UNIFORMS). */
export const SKY_SAMPLERS = ['skyAir', 'skyCl'];

/* ---------- the shader side ---------- */
const PI = '3.14159265';
export const SKY_GLSL = `
uniform sampler2D skyAir; uniform sampler2D skyCl; uniform vec4 bakeK; uniform vec4 discK; uniform vec4 glint; uniform vec4 deepC;
// bakeK: the sun's bearing (radians), the clouds' drift (turns), their scale, how much they show; discK: the disc's size
// (radians), 1 for the moon, how many stars, how broad its light lies on the water; glint: that light, and its brightest
float skyV(float y){ return pow(asin(clamp(y,0.,1.))/1.5707963,.6); }
// a: the bearing from the sun, v: how far up the picture (worked out once for the air and the clouds)
float skyA(vec3 d){ return atan(d.x,d.z)-bakeK.x; }
vec3 airAt(float a, float v){ return textureLod(skyAir,vec2(sqrt(abs(a-6.2831853*floor(a/6.2831853+.5))/${PI}),v),0.).rgb; }
vec4 fairSky(vec3 d, float lod){ float a=skyA(d), v=skyV(d.y), k=bakeK.w*smoothstep(0.,.012,d.y); vec4 c=textureLod(skyCl,vec2(a/6.2831853+.5+bakeK.y,v),lod);
  return vec4(airAt(a,v)*(1.-c.a*k)+c.rgb*c.rgb*bakeK.z*k,1.-c.a*k); } // (w: how much of the open sky shows)
// the haze the sea and the ships fade into: the air a little above the horizon
vec3 hazeAt(vec3 d){ return airAt(skyA(d),.0732); }
// the sky as the sea reflects it (blurred by the waves too small to draw), and the haze; the storm's sky laid over both
vec3 skyRefl(vec3 d, float lod){ if(storm.x>=1.) return skyCol(d); vec3 c=fairSky(d,lod).rgb; return storm.x>0.?mix(c,skyCol(d),storm.x):c; }
vec3 skyHaze(vec3 d){ if(storm.x>=1.) return skyCol(d); vec3 c=hazeAt(d); return storm.x>0.?mix(c,skyCol(d),storm.x):c; }
// how brightly the sun or moon glitters off the waves too small to draw: a lobe that widens with distance, so its light
// lies on the sea as a path toward it instead of a round patch
vec3 glitter(vec3 n, vec3 v, vec3 l, float dist){ float a=mix(.07,.17,clamp(dist/700.,0.,1.))*discK.w, a2=a*a; vec3 h=normalize(v+l);
  float nh=max(dot(n,h),0.), nv=max(dot(n,v),.03), nl=max(dot(n,l),0.), k=nh*nh*(a2-1.)+1.;
  float g=1./((nv+sqrt(a2+(1.-a2)*nv*nv))*(nl+sqrt(a2+(1.-a2)*nl*nl))+1e-4), f=.02+.98*pow(1.-max(dot(v,h),0.),5.);
  return min(glint.rgb*(a2/(${PI}*k*k)*g*f*nl),vec3(glint.w)); }
`;
/** The dome: the air and clouds, and what is too fine for a picture: the disc of the sun or moon, and the stars. */
export const SKY_DOME_GLSL = `
float vn3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
// a cell grid on the sphere with one star in some of the cells, few bright and many faint, about a pixel wide
vec3 starLayer(vec3 d, float n, float share, float px){ vec3 i=floor(d*n); float h=hash3(i); if(h>share) return vec3(0.);
  vec3 c=normalize(i+.25+.5*vec3(hash3(i+3.1),hash3(i+7.7),hash3(i+1.3))); float r=length(cross(d,c))/px, m=pow(h/share,11.);
  return mix(vec3(.7,.8,1.),vec3(1.,.8,.58),pow(hash3(i+9.4),2.))*(exp(-r*r*2.4/(1.+.8*m))*(.07+2.8*m)); }
vec3 fairDome(vec3 d, float t){ float px=max(length(dFdx(d)),length(dFdy(d)));
  vec4 f=fairSky(d,max(0.,log2(px*651.9))); vec3 c=f.rgb; float open=f.w;
  float r=acos(clamp(dot(d,sunDir),-1.,1.))/max(discK.x,1e-4);
  if(discK.z>0.&&d.y>0.) c+=(starLayer(d,90.,.05,max(px,6e-4))*1.6+starLayer(d,210.,.1,max(px,5e-4))*.55)*(.8+.2*sin(t*3.+d.x*900.))*discK.z*open*open*smoothstep(0.,.16,d.y)*smoothstep(1.,6.,r);
  if(discK.x>0.&&r<1.15){ float e=px/discK.x, k=smoothstep(1.+e,1.-e,r); vec3 col=disc;
    if(discK.y>0.){ // the moon's face: seas and highlands, darker at the limb
      vec3 R=normalize(cross(vec3(0.,1.,0.),sunDir)), U=cross(sunDir,R); vec2 q=vec2(dot(d,R),dot(d,U))/sin(discK.x); float z=sqrt(max(0.,1.-dot(q,q))); vec3 n=vec3(q,z);
      col*=(mix(1.,.52,smoothstep(.42,.64,vn3(n*1.9+4.2)*.65+vn3(n*4.3)*.35))-.14+vn3(n*11.)*.16+vn3(n*23.)*.09)*mix(.72,1.,z); }
    c=mix(c,c*(1.-k*discK.y)+col*pow(open,1.5),k); }
  // at the sea's edge the sky meets the haze the sea fades into: no line between them
  if(d.y<.02) c=mix(hazeAt(d),c,smoothstep(-.001,.02,d.y));
  return d.y<0.?mix(c,low,clamp((-d.y-seaEdge())*6.,0.,1.)):c; }
`;

/** WGSL: the same, word for word. textures and uniforms are declared by SKY_WGSL_DECL in the shader that includes it. */
export const SKY_WGSL_DECL = 'var skyAir: texture_2d<f32>; var skyAirSampler: sampler; var skyCl: texture_2d<f32>; var skyClSampler: sampler; uniform bakeK: vec4f; uniform discK: vec4f; uniform glint: vec4f; uniform deepC: vec4f;';
export const SKY_WGSL = /* wgsl */`
fn skyV(y: f32) -> f32 { return pow(asin(clamp(y, 0., 1.)) / 1.5707963, .6); }
fn skyA(d: vec3f) -> f32 { return atan2(d.x, d.z) - uniforms.bakeK.x; }
fn airAt(a: f32, v: f32) -> vec3f { return textureSampleLevel(skyAir, skyAirSampler, vec2f(sqrt(abs(a - 6.2831853 * floor(a / 6.2831853 + .5)) / ${PI}), v), 0.).rgb; }
fn fairSky(d: vec3f, lod: f32) -> vec4f { let a = skyA(d); let v = skyV(d.y); let k = uniforms.bakeK.w * smoothstep(0., .012, d.y); let c = textureSampleLevel(skyCl, skyClSampler, vec2f(a / 6.2831853 + .5 + uniforms.bakeK.y, v), lod);
  return vec4f(airAt(a, v) * (1. - c.a * k) + c.rgb * c.rgb * uniforms.bakeK.z * k, 1. - c.a * k); }
fn hazeAt(d: vec3f) -> vec3f { return airAt(skyA(d), .0732); }
fn skyRefl(d: vec3f, l: vec3f, lod: f32) -> vec3f { let S = uniforms.storm.x; if (S >= 1.) { return skyCol(d, l); } let c = fairSky(d, lod).rgb; if (S > 0.) { return mix(c, skyCol(d, l), S); } return c; }
fn skyHaze(d: vec3f, l: vec3f) -> vec3f { let S = uniforms.storm.x; if (S >= 1.) { return skyCol(d, l); } let c = hazeAt(d); if (S > 0.) { return mix(c, skyCol(d, l), S); } return c; }
fn glitter(n: vec3f, v: vec3f, l: vec3f, dist: f32) -> vec3f { let a = mix(.07, .17, clamp(dist / 700., 0., 1.)) * uniforms.discK.w; let a2 = a * a; let h = normalize(v + l);
  let nh = max(dot(n, h), 0.); let nv = max(dot(n, v), .03); let nl = max(dot(n, l), 0.); let k = nh * nh * (a2 - 1.) + 1.;
  let g = 1. / ((nv + sqrt(a2 + (1. - a2) * nv * nv)) * (nl + sqrt(a2 + (1. - a2) * nl * nl)) + 1e-4); let f = .02 + .98 * pow(1. - max(dot(v, h), 0.), 5.);
  return min(uniforms.glint.rgb * (a2 / (${PI} * k * k) * g * f * nl), vec3f(uniforms.glint.w)); }
`;
export const SKY_DOME_WGSL = /* wgsl */`
fn vn3(p: vec3f) -> f32 { let i = floor(p); var f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3f(1., 0., 0.)), f.x), mix(hash3(i + vec3f(0., 1., 0.)), hash3(i + vec3f(1., 1., 0.)), f.x), f.y), mix(mix(hash3(i + vec3f(0., 0., 1.)), hash3(i + vec3f(1., 0., 1.)), f.x), mix(hash3(i + vec3f(0., 1., 1.)), hash3(i + vec3f(1., 1., 1.)), f.x), f.y), f.z); }
fn starLayer(d: vec3f, n: f32, share: f32, px: f32) -> vec3f { let i = floor(d * n); let h = hash3(i); if (h > share) { return vec3f(0.); }
  let c = normalize(i + vec3f(.25) + .5 * vec3f(hash3(i + vec3f(3.1)), hash3(i + vec3f(7.7)), hash3(i + vec3f(1.3)))); let r = length(cross(d, c)) / px; let m = pow(h / share, 11.);
  return mix(vec3f(.7, .8, 1.), vec3f(1., .8, .58), pow(hash3(i + vec3f(9.4)), 2.)) * (exp(-r * r * 2.4 / (1. + .8 * m)) * (.07 + 2.8 * m)); }
fn fairDome(d: vec3f, sunDir: vec3f, t: f32, px: f32) -> vec3f { let K = uniforms.discK;
  let f = fairSky(d, max(0., log2(px * 651.9))); var c = f.rgb; let open = f.w;
  let r = acos(clamp(dot(d, sunDir), -1., 1.)) / max(K.x, 1e-4);
  if (K.z > 0. && d.y > 0.) { c += (starLayer(d, 90., .05, max(px, 6e-4)) * 1.6 + starLayer(d, 210., .1, max(px, 5e-4)) * .55) * (.8 + .2 * sin(t * 3. + d.x * 900.)) * K.z * open * open * smoothstep(0., .16, d.y) * smoothstep(1., 6., r); }
  if (K.x > 0. && r < 1.15) { let e = px / K.x; let k = smoothstep(1. + e, 1. - e, r); var col = uniforms.disc;
    if (K.y > 0.) { // the moon's face: seas and highlands, darker at the limb
      let R = normalize(cross(vec3f(0., 1., 0.), sunDir)); let U = cross(sunDir, R); let q = vec2f(dot(d, R), dot(d, U)) / sin(K.x); let z = sqrt(max(0., 1. - dot(q, q))); let n = vec3f(q, z);
      col *= (mix(1., .52, smoothstep(.42, .64, vn3(n * 1.9 + vec3f(4.2)) * .65 + vn3(n * 4.3) * .35)) - .14 + vn3(n * 11.) * .16 + vn3(n * 23.) * .09) * mix(.72, 1., z); }
    c = mix(c, c * (1. - k * K.y) + col * pow(open, 1.5), k); }
  if (d.y < .02) { c = mix(hazeAt(d), c, smoothstep(-.001, .02, d.y)); }
  if (d.y < 0.) { // the open sea past the end of the drawn one, as pale as the haze leaves it
    let far = mix(uniforms.deepC.rgb, fairSky(normalize(vec3f(d.x, .3 * length(d.xz), d.z)), 6.).rgb, .5); let top = hazeTop() * .15 + .85;
    c = mix(mix(far, c, top), uniforms.low, clamp((-d.y - seaEdge()) * 6., 0., 1.)); } return c; }
`;

/* ---------- loading ---------- */
const DIR = './textures/sky/';
/** ready: the pictures of the light asked for are in; amount: how much of its clouds show (they fade in when they come). */
export const SKY = { scene: null, light: '', air: null, clouds: null, blankAir: null, blankCl: null, meta: null, bin: null, ready: false, amount: 0, onReady: null, rims: {} };
let files = null;
const load = () => files ??= Promise.all([fetch(DIR + 'sky.json').then(r => r.json()), fetch(DIR + 'air.bin').then(r => r.arrayBuffer())]).then(([m, b]) => { SKY.meta = m; SKY.bin = new Uint16Array(b); });

/** Called once by the battle's scene (world.ts), before the sky's material is made. */
export function initSky(scene) { SKY.scene = scene; const T = B.Constants;
  SKY.blankAir = B.RawTexture.CreateRGBATexture(new Uint8Array([90, 110, 130, 255]), 1, 1, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
  SKY.blankCl = B.RawTexture.CreateRGBATexture(new Uint8Array([0, 0, 0, 0]), 1, 1, scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE);
  SKY.air = SKY.blankAir; SKY.clouds = SKY.blankCl; }

/** Ask for a light's sky. It is there at once if it was the last one asked for; otherwise its air comes with the first
 *  answer and its clouds fade in when their picture has loaded (light.ts onReady: the ships' reflections are taken again). */
export function useSky(light) {
  if (SKY.light === light || globalThis.__HEADLESS) return; SKY.light = light; SKY.ready = false; SKY.amount = 0;
  SKY.scene.addPendingData?.(SKY);   // (while the page loads, its loading screen waits for the sky)
  const done = () => SKY.scene.removePendingData?.(SKY);
  load().then(() => { if (SKY.light !== light) return; const [W, H] = SKY.meta.air, n = W * H, at = SKY.meta.looks[light].at * n * 3, d = new Uint16Array(n * 4);
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = SKY.bin[at + i * 3 + c]; d[i * 4 + 3] = 15360; }
    const a = new B.RawTexture(d, W, H, B.Constants.TEXTUREFORMAT_RGBA, SKY.scene, false, false, B.Texture.BILINEAR_SAMPLINGMODE, B.Constants.TEXTURETYPE_HALF_FLOAT); a.wrapU = a.wrapV = B.Texture.CLAMP_ADDRESSMODE;
    if (SKY.air !== SKY.blankAir) SKY.air.dispose(); SKY.air = a; if (SKY.clouds !== SKY.blankCl) SKY.clouds.dispose(); SKY.clouds = SKY.blankCl; SKY.onReady?.();
    const t = new B.Texture(DIR + light + '.webp', SKY.scene, { noMipmap: false, invertY: false, samplingMode: B.Texture.TRILINEAR_SAMPLINGMODE,
      onLoad: () => { if (SKY.light !== light) { t.dispose(); return done(); } t.wrapU = B.Texture.WRAP_ADDRESSMODE; t.wrapV = B.Texture.CLAMP_ADDRESSMODE; SKY.clouds = t; SKY.ready = true; SKY.amount = SKY.shown ? 0 : 1; SKY.shown = true; SKY.onReady?.(); done(); },
      onError: (m) => { console.warn('The clouds did not load:', m); done(); } });
  }).catch(e => { console.warn('The sky did not load:', e); done(); }); }
export const skyScale = () => SKY.meta?.looks[SKY.light]?.scale ?? 1;

/** The haze's colour toward a bearing (radians from the sun's), for the fog on ships and land: the lowest two degrees of
 *  the air, as the sea fades into. Linear light; null until the sky is in. */
export function hazeColor(fromSun, out) {
  if (!SKY.meta || !SKY.light) return null; const [W] = SKY.meta.air, H = B.FromHalfFloat;
  const rim = SKY.rims[SKY.light] ??= (() => { const at = SKY.meta.looks[SKY.light].at * W * SKY.meta.air[1] * 3, r = []; for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) { let s = 0; for (let y = 3; y < 7; y++) s += H(SKY.bin[at + (y * W + i) * 3 + c]); r.push(s / 4); } return r; })();
  let a = Math.abs(fromSun) % (2 * Math.PI); if (a > Math.PI) a = 2 * Math.PI - a; const x = Math.max(0, Math.min(W - 1.001, Math.sqrt(a / Math.PI) * W - .5)), i = Math.floor(x), f = x - i;
  for (let c = 0; c < 3; c++) out[c] = rim[i * 3 + c] * (1 - f) + rim[i * 3 + 3 + c] * f; return out; }
