// @ts-nocheck
// Rain: streaks about the camera, splashes on the sea and the decks, wet ships, and its sound. Reads W (weather.ts).
//
// The streaks are ONE static mesh drawn in one call: every drop is a quad whose vertices hold only a seed. The GPU
// wraps each drop into a box that follows the camera (so a moving camera passes through a fixed rain, which drifts with
// the wind), and stretches it along its fall as seen by the camera (the wind's slant plus the camera's own motion, the
// way an eye or a brush sees it). Four nested boxes give depth without thousands of drops: fine near streaks a few
// metres off, coarser ones out to 50 m, faint long ones to 150 m, and a handful of broad, very faint veils out to a few
// hundred metres, which read as the grey hatching of a squall in a painting. Beyond that the sky agent's horizon
// curtains and the haze take over. Nothing on the CPU per drop; with W.rain = 0 every part is switched off.
import { B, V3, C3, scene, engine } from './core';
import { t, windTo, WINDS, windIdx, ocean, seaMat } from './world';
import { waveHeight } from '../sim/waves';
import { SHIPS } from './ship';
import * as FX from './fx';
import { W } from './weather';

/* ================= the streaks ================= */
// S: box size (m); n: drops; w: drop width (m, the blur of a falling drop); a: opacity; len: streak length as seconds
// of fall (the eye's "exposure"); the far layers are longer, as a painter's strokes get longer the farther the rain is
const LAYERS = [
  { S: 11, n: 2400, w: .004, a: .42, len: 1 },
  { S: 34, n: 2600, w: .012, a: .32, len: 1.3 },
  { S: 110, n: 2000, w: .05, a: .2, len: 1.8 },
  // veils: broad, very faint strokes some 40 m long, drifting with the wind. Few and not too broad: each is a big quad,
  // and on a software renderer their overdraw was most of the rain's cost (320 x 14 m wide cost ~100 ms a frame)
  { S: 520, n: 140, w: 8, a: .06, len: 90 },
];
/** How much of a lightning flash each layer catches: little near the eye (a near streak lit white reads as a stick),
 *  most in the far rain and the veils, which light up as the grey hatching of the squall against the flash. */
const FLASH_K = [.12, .22, .55, 1];
const EXPOSURE = .03;   // base streak length in seconds of fall (about 0.3 m at 9 m/s)

const GLSL_V = `precision highp float;
attribute vec3 position; attribute vec2 uv; attribute vec2 uv2;
uniform mat4 viewProjection;
uniform vec3 camPos; uniform vec3 camFwd; uniform vec3 vel; uniform vec3 camVel;
uniform vec4 lay0; uniform vec4 lay1; uniform vec4 lay2; uniform vec4 lay3;
uniform vec4 off0; uniform vec4 off1; uniform vec4 off2; uniform vec4 off3;
uniform vec4 scr; uniform vec4 flk;
varying vec2 vUV; varying float vA; varying float vF;
vec3 wrapv(vec3 x, float s){ return x - s * floor(x / s); }
void main(){
  float L = uv2.x, r = uv2.y;
  vec4 lay = lay3, off = off3; float fk = flk.w;
  if (L < 2.5) { lay = lay2; off = off2; fk = flk.z; } if (L < 1.5) { lay = lay1; off = off1; fk = flk.y; } if (L < .5) { lay = lay0; off = off0; fk = flk.x; }
  float S = lay.x, k = (8. + floor(fract(r * 97.31) * 5.)) / 10.;
  vec3 c0 = camPos + camFwd * S * .35 - S * .5;
  vec3 p = c0 + wrapv(position * S + off.xyz * k - c0, S);
  vec3 q = abs(p - c0 - S * .5) / (S * .5);
  float a = lay.w * (1. - smoothstep(.65, 1., max(q.x, max(q.y, q.z)))) * (L > 2.5 ? smoothstep(S * .2, S * .4, length(p - camPos)) : 1.);
  a *= (.45 + fract(r * 13.7)) * step(r, lay.y);
  vec3 jit = vec3(fract(r * 31.1) - .5, 0., fract(r * 57.3) - .5) * 1.6;
  vec3 tl = p - (vel * k - camVel + jit) * off.w;
  vec4 ch = viewProjection * vec4(p, 1.), ct = viewProjection * vec4(tl, 1.);
  float keep = step(.2, ch.w) * step(.2, ct.w) * step(.002, a);
  vec2 sh = ch.xy / max(ch.w, .2) * scr.xy, st = ct.xy / max(ct.w, .2) * scr.xy;
  vec2 dv = sh - st; float lp = length(dv); vec2 dir = lp > .01 ? dv / lp : vec2(0., 1.); vec2 nr = vec2(-dir.y, dir.x);
  float wpx = lay.z * scr.z * scr.y / max(ch.w, .2), wd = max(wpx, 2.);
  // a drop's light is smeared along its streak: a long streak close to the eye is faint, not a bright stick; and a drop
  // never shows fatter than a few pixels (nearer than that, the finer layer draws the rain)
  a *= min(1., wpx / wd) * min(1., 70. / max(lp, 1.)) * (L > 2.5 ? 1. : 1. - smoothstep(1.8, 3.2, wpx));
  vec4 cc = mix(ct, ch, uv.y);
  cc.xy += (nr * wd * .5 * uv.x + dir * (uv.y * 2. - 1.) * wd * .5) / scr.xy * cc.w;
  vUV = uv; vA = a * keep; vF = fk;
  gl_Position = keep > .5 ? cc : vec4(2., 2., 2., 1.);
}`;
const GLSL_F = `precision highp float;
uniform vec4 col; uniform vec4 fcol;
varying vec2 vUV; varying float vA; varying float vF;
void main(){
  float x2 = 1. - vUV.x * vUV.x; float a = vA * x2 * x2 * smoothstep(0., .3, vUV.y) * (1. - smoothstep(.7, 1., vUV.y));
  if (a < .002) discard;
  gl_FragColor = vec4(col.rgb + fcol.rgb * vF, a * col.a);
}`;
const WGSL_V = /* wgsl */`
attribute position: vec3f; attribute uv: vec2f; attribute uv2: vec2f;
uniform viewProjection: mat4x4f;
uniform camPos: vec3f; uniform camFwd: vec3f; uniform vel: vec3f; uniform camVel: vec3f;
uniform lay0: vec4f; uniform lay1: vec4f; uniform lay2: vec4f; uniform lay3: vec4f;
uniform off0: vec4f; uniform off1: vec4f; uniform off2: vec4f; uniform off3: vec4f;
uniform scr: vec4f; uniform flk: vec4f;
varying vUV: vec2f; varying vA: f32; varying vF: f32;
fn wrapv(x: vec3f, s: f32) -> vec3f { return x - s * floor(x / s); }
@vertex fn main(input: VertexInputs) -> FragmentInputs {
  let L = vertexInputs.uv2.x; let r = vertexInputs.uv2.y;
  var lay = uniforms.lay3; var off = uniforms.off3; var fk = uniforms.flk.w;
  if (L < 2.5) { lay = uniforms.lay2; off = uniforms.off2; fk = uniforms.flk.z; } if (L < 1.5) { lay = uniforms.lay1; off = uniforms.off1; fk = uniforms.flk.y; } if (L < .5) { lay = uniforms.lay0; off = uniforms.off0; fk = uniforms.flk.x; }
  let S = lay.x; let k = (8. + floor(fract(r * 97.31) * 5.)) / 10.;
  let c0 = uniforms.camPos + uniforms.camFwd * S * .35 - vec3f(S * .5);
  let p = c0 + wrapv(vertexInputs.position * S + off.xyz * k - c0, S);
  let q = abs(p - c0 - vec3f(S * .5)) / (S * .5);
  var a = lay.w * (1. - smoothstep(.65, 1., max(q.x, max(q.y, q.z)))) * select(1., smoothstep(S * .2, S * .4, length(p - uniforms.camPos)), L > 2.5);
  a *= (.45 + fract(r * 13.7)) * step(r, lay.y);
  let jit = vec3f(fract(r * 31.1) - .5, 0., fract(r * 57.3) - .5) * 1.6;
  let tl = p - (uniforms.vel * k - uniforms.camVel + jit) * off.w;
  let ch = uniforms.viewProjection * vec4f(p, 1.); let ct = uniforms.viewProjection * vec4f(tl, 1.);
  let keep = step(.2, ch.w) * step(.2, ct.w) * step(.002, a);
  let sh = ch.xy / max(ch.w, .2) * uniforms.scr.xy; let st = ct.xy / max(ct.w, .2) * uniforms.scr.xy;
  let dv = sh - st; let lp = length(dv);
  var dir = vec2f(0., 1.); if (lp > .01) { dir = dv / lp; }
  let nr = vec2f(-dir.y, dir.x);
  let wpx = lay.z * uniforms.scr.z * uniforms.scr.y / max(ch.w, .2); let wd = max(wpx, 2.);
  a *= min(1., wpx / wd) * min(1., 70. / max(lp, 1.)) * select(1. - smoothstep(1.8, 3.2, wpx), 1., L > 2.5);
  var cc = mix(ct, ch, vertexInputs.uv.y);
  let o = (nr * wd * .5 * vertexInputs.uv.x + dir * (vertexInputs.uv.y * 2. - 1.) * wd * .5) / uniforms.scr.xy * cc.w;
  cc = vec4f(cc.xy + o, cc.zw);
  vertexOutputs.vUV = vertexInputs.uv; vertexOutputs.vA = a * keep; vertexOutputs.vF = fk;
  vertexOutputs.position = select(vec4f(2., 2., 2., 1.), cc, keep > .5);
}`;
const WGSL_F = /* wgsl */`
uniform col: vec4f; uniform fcol: vec4f;
varying vUV: vec2f; varying vA: f32; varying vF: f32;
@fragment fn main(input: FragmentInputs) -> FragmentOutputs {
  let x2 = 1. - input.vUV.x * input.vUV.x; let a = input.vA * x2 * x2 * smoothstep(0., .3, input.vUV.y) * (1. - smoothstep(.7, 1., input.vUV.y));
  if (a < .002) { discard; }
  fragmentOutputs.color = vec4f(uniforms.col.rgb + uniforms.fcol.rgb * input.vF, a * uniforms.col.a);
}`;

const UNI = ['viewProjection', 'camPos', 'camFwd', 'vel', 'camVel', 'lay0', 'lay1', 'lay2', 'lay3', 'off0', 'off1', 'off2', 'off3', 'scr', 'col', 'fcol', 'flk'];
const gpu = engine.isWebGPU;
const rainMat = new B.ShaderMaterial('rainM', scene, gpu ? { vertexSource: WGSL_V, fragmentSource: WGSL_F } : { vertexSource: GLSL_V, fragmentSource: GLSL_F },
  { attributes: ['position', 'uv', 'uv2'], uniforms: UNI, needAlphaBlending: true, ...(gpu ? { shaderLanguage: B.ShaderLanguage.WGSL } : {}) });
rainMat.backFaceCulling = false; rainMat.disableDepthWrite = true; rainMat.alphaMode = B.Engine.ALPHA_COMBINE;

// the drops: four corners each (uv: x across -1..1, y tail 0 .. head 1), a seed (position) and layer + random (uv2)
const rain = (() => {
  const N = LAYERS.reduce((a, l) => a + l.n, 0), pos = new Float32Array(N * 12), uv = new Float32Array(N * 8), uv2 = new Float32Array(N * 8),
    idx = new Uint32Array(N * 6);
  let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let i = 0;
  LAYERS.forEach((l, li) => { for (let k = 0; k < l.n; k++, i++) { const x = r(), y = r(), z = r(), rr = r();
    for (let c = 0; c < 4; c++) { pos.set([x, y, z], (i * 4 + c) * 3); uv.set([c & 1 ? 1 : -1, c & 2 ? 1 : 0], (i * 4 + c) * 2); uv2.set([li, rr], (i * 4 + c) * 2); }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6); } });
  const m = new B.Mesh('rain', scene), vd = new B.VertexData();
  vd.positions = pos; vd.indices = idx; vd.applyToMesh(m, false);
  m.setVerticesData('uv', uv, false, 2); m.setVerticesData('uv2', uv2, false, 2);
  m.material = rainMat; m.alwaysSelectAsActiveMesh = true; m.isPickable = false; m.doNotSyncBoundingInfo = true;
  m.alphaIndex = 1000; m.applyFog = false; m.setEnabled(false);
  return m;
})();

const U = { camPos: new V3(), camFwd: new V3(), vel: new V3(), camVel: new V3(), scr: new B.Vector4(), col: new B.Vector4(), fcol: new B.Vector4(), flk: new B.Vector4(),
  lay: LAYERS.map(() => new B.Vector4()), off: LAYERS.map(() => new B.Vector4()) };
for (const k of ['camPos', 'camFwd', 'vel', 'camVel']) rainMat.setVector3(k, U[k]);
rainMat.setVector4('scr', U.scr); rainMat.setVector4('col', U.col); rainMat.setVector4('fcol', U.fcol); rainMat.setVector4('flk', U.flk);
LAYERS.forEach((l, i) => { rainMat.setVector4('lay' + i, U.lay[i]); rainMat.setVector4('off' + i, U.off[i]); });
const drift = LAYERS.map(() => [0, 0, 0]);   // how far each layer's pattern has moved, wrapped (kept in doubles here)
let only = -1;   // tests: draw one layer alone
const lastCam = new V3(), camV = new V3(), tmp = new V3();
let lastCamObj = null;

/** The rain's colour: the light of the sky it falls through (the haze colour), a little lighter, so against dark hulls
 *  and sea it shows pale and against the sky it nearly vanishes. A lightning flash (fcol) lights each layer by FLASH_K:
 *  mostly the far rain and the veils. */
function rainColour(out) {
  const f = scene.fogColor, fl = Math.min(1, W.flash || 0);
  out.set(f.r * .8 + .14, f.g * .8 + .15, f.b * .8 + .17, 1);
  U.fcol.set(fl * .5, fl * .5, fl * .55, 0);
}
const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Wind speed now (m/s): the battle's wind, pushed toward a gale and by the gusts. */
const windMs = () => WINDS[windIdx].ms * (1 + .9 * (W.gale || 0)) * (1 + .45 * (W.gust || 0));

function stepStreaks(dt, cam, R) {
  const cp = cam.globalPosition;
  // the camera's own motion (smoothed; a jump, as when the view changes, is not motion)
  if (lastCamObj !== cam || V3.DistanceSquared(cp, lastCam) > 400 || dt <= 0) camV.setAll(0);
  else { cp.subtractToRef(lastCam, tmp).scaleInPlace(1 / dt); const k = 1 - Math.exp(-dt / .15);
    camV.x += (tmp.x - camV.x) * k; camV.y += (tmp.y - camV.y) * k; camV.z += (tmp.z - camV.z) * k;
    const l = camV.length(); if (l > 40) camV.scaleInPlace(40 / l); }
  lastCam.copyFrom(cp); lastCamObj = cam;
  // the fall: heavier rain has bigger, faster drops; the wind drives them aslant (drawn less than the physics would
  // have it: even a gale leaves the rain slanting at most about 40 degrees, as the painters drew a squall)
  const vf = 7 + 2 * R, wh = Math.min(.55 * windMs(), .85 * vf);
  U.vel.set(windTo.x * wh, -vf, windTo.z * wh);
  U.camPos.copyFrom(cp); cam.getDirectionToRef(B.Axis.Z, U.camFwd); U.camVel.copyFrom(camV);
  const H = engine.getRenderHeight(), Wd = engine.getRenderWidth(), p11 = cam.getProjectionMatrix().m[5];
  U.scr.set(Wd / 2, H / 2, p11, 0);
  const exp = EXPOSURE * (.75 + .5 * R);
  // seen from high up (the battle camera) the near boxes of drops all point away from the eye like a starfield: they
  // fade out as the camera climbs, the fine ones first; the veils and the haze carry the rain from up there
  const hy = cp.y, hk = [1 - smooth(25, 45, hy), 1 - smooth(30, 50, hy), 1 - smooth(45, 75, hy), 1];
  LAYERS.forEach((l, i) => {
    // the veils drift with the wind and sink slowly; the drops fall
    const d = drift[i], vy = i === 3 ? U.vel.y * .12 : U.vel.y, M = 10 * l.S;
    d[0] = (d[0] + U.vel.x * dt) % M; d[1] = (d[1] + vy * dt) % M; d[2] = (d[2] + U.vel.z * dt) % M;
    // denser in a squall: the near layers fill first, the veils only come in heavy rain
    const dens = (only >= 0 && only !== i) || hk[i] <= 0 ? 0 : i === 3 ? Math.max(0, (R - .15) / .85) : Math.min(1, R * (i === 0 ? 1.15 : 1));
    U.lay[i].set(l.S, dens, l.w * (i === 3 ? 1 : .8 + .4 * R), l.a * hk[i]);
    U.off[i].set(d[0], d[1], d[2], exp * l.len);
  });
  rainColour(U.col); U.flk.set(...FLASH_K);
}

/* ================= splashes on the sea and the decks ================= */
// where a drop lands: a pale fleck of a dimple with a little crown of droplets thrown up from it (bold enough to
// read as a fleck at 20 m, which is all a splash is from a ship's deck)
const crownTex = new B.DynamicTexture('rainCrown', 64, scene, true);
{ const g = crownTex.getContext(); g.clearRect(0, 0, 64, 64); let s = 3; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const base = g.createRadialGradient(32, 52, 1, 32, 52, 20); base.addColorStop(0, 'rgba(255,255,255,.9)'); base.addColorStop(.5, 'rgba(255,255,255,.35)'); base.addColorStop(1, 'rgba(255,255,255,0)');
  g.save(); g.translate(0, 52); g.scale(1, .4); g.fillStyle = base; g.beginPath(); g.arc(32, 0, 20, 0, 7); g.fill(); g.restore();
  for (let i = 0; i < 7; i++) { const a = Math.PI * (.18 + .64 * i / 6) + (r() - .5) * .15, h = 20 + r() * 18;
    const x = 32 - Math.cos(a) * (8 + r() * 10), y = 52 - Math.sin(a) * h;
    g.strokeStyle = `rgba(255,255,255,${.3 + r() * .25})`; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(32 - Math.cos(a) * 5, 50); g.lineTo(x, y); g.stroke();
    g.fillStyle = `rgba(255,255,255,${.7 + r() * .3})`; g.beginPath(); g.arc(x, y, 2.6 + r() * 1.6, 0, 7); g.fill(); }
  crownTex.hasAlpha = true; crownTex.update(); }
/** A splash system: bursts queued by position (no allocation), each lives a fifth of a second. */
function splashSystem(name, cap, minSize, maxSize) {
  const q = new Float32Array(cap * 3); let head = 0, tail = 0;
  const ps = new B.ParticleSystem(name, cap, scene);
  Object.assign(ps, { particleTexture: crownTex, emitter: V3.Zero(), emitRate: 0, manualEmitCount: 0, updateSpeed: 1 / 60, isLocal: false,
    minLifeTime: .15, maxLifeTime: .28, minSize, maxSize, minEmitPower: 0, maxEmitPower: 0, gravity: V3.Zero(), blendMode: B.ParticleSystem.BLENDMODE_STANDARD,
    color1: new B.Color4(1, 1, 1, .6), color2: new B.Color4(1, 1, 1, .4), colorDead: new B.Color4(1, 1, 1, 0) });
  ps.startPositionFunction = (wm, pos) => { if (tail === head) { pos.set(0, -500, 0); return; }
    const j = tail * 3; pos.set(q[j], q[j + 1], q[j + 2]); tail = (tail + 1) % cap; };
  ps.startDirectionFunction = (wm, dir) => dir.set(0, .3, 0);
  // a sprite is centred on its point: lift it so the dimple, at the bottom of the sprite, sits on the surface
  ps.lift = (minSize + maxSize) * .3;
  ps.at = (x, y, z) => { const nx = (head + 1) % cap; if (nx === tail) return;
    const j = head * 3; q[j] = x; q[j + 1] = y + ps.lift; q[j + 2] = z; head = nx; ps.manualEmitCount = Math.max(0, ps.manualEmitCount) + 1; };
  ps.reset = () => { head = tail = 0; };
  return ps;
}
const seaSplash = splashSystem('rainSplashSea', 400, .28, .55), deckSplash = splashSystem('rainSplashDeck', 300, .16, .3);
let seaAcc = 0, deckAcc = 0, splashOn = false, spawnK = 1;
const lp = new V3(), wp = new V3();
function stepSplashes(dt, cam, R) {
  if (!splashOn) { seaSplash.start(); deckSplash.start(); splashOn = true; }
  const cp = cam.globalPosition, f = U.camFwd, yaw = Math.atan2(f.x, f.z);
  // the sea: dimples and crowns of fresh drops within some 30 m, where the camera is low enough to see them
  const lowK = Math.max(0, 1 - Math.max(0, cp.y - 8) / 40);
  seaAcc += dt * 420 * R * lowK * spawnK;
  for (; seaAcc >= 1; seaAcc--) { const a = yaw + (Math.random() - .5) * 1.6, d = 3 + 30 * Math.pow(Math.random(), 1.3);
    const x = cp.x + Math.sin(a) * d, z = cp.z + Math.cos(a) * d; seaSplash.at(x, waveHeight(x, z, t), z); }
  // the decks of ships close by: a fine patter of crowns on the planking
  for (const s of SHIPS) { if (s.gone || !s.root.isEnabled()) continue;
    const dx = s.x - cp.x, dz = s.z - cp.z, d2 = dx * dx + dz * dz; if (d2 > 80 * 80) continue;
    const C = s.C; deckAcc += dt * 240 * R * (C.L / 17.4) * spawnK;
    if (deckAcc < 1) continue;
    const wm = s.root.getWorldMatrix();
    for (; deckAcc >= 1; deckAcc--) { const z = C.Z0 + 1 + (C.L - 2) * Math.random(), y = C.deckAt(z);
      const hw = C.sideX ? C.sideX(z, y) - .45 : C.halfW(C.sAt(z)) * .85;
      lp.set((Math.random() * 2 - 1) * Math.max(.3, hw), y + .02, z); V3.TransformCoordinatesToRef(lp, wm, wp);
      deckSplash.at(wp.x, wp.y, wp.z); } }
  // their colour: the light they are seen in (unlit, they would glow white under a storm sky), a little brighter
  // than the rain, as broken water catches the light
  const c = U.col; for (const ps of [seaSplash, deckSplash]) { const k = ps === seaSplash ? 1.25 : 1.15;
    ps.color1.set(c.x * k, c.y * k, c.z * k, .5); ps.color2.set(c.x * k * .9, c.y * k * .9, c.z * k * .9, .34); ps.colorDead.set(c.x, c.y, c.z, 0); }
}

/* ================= rain on the sea, for the sea shaders ================= */
/** rainK for the sea shaders: x how hard it rains (0..1), y a clock (s). Set every frame on the sea material once its
 *  shader declares the uniform 'rainK' (sky agent: see the snippet in the rain report). */
export const rainK = new B.Vector4(0, 0, 0, 0);
function feedSea(R) {
  rainK.set(R * seaK, t % 3600, 0, 0);
  const m = ocean ? ocean.mat : seaMat;
  if (m && !m.isDisposed?.() && m.options?.uniforms?.includes('rainK')) m.setVector4('rainK', rainK);
}

/* ================= wet ships ================= */
// once a second: hull, deck, spar and sail materials darken a little and turn glossier as they wet, and dry slowly
// after; the colours and roughness they were made with are kept, and taken again if anything else changes them
const WETM = new WeakMap();
let wet = 0, wetShown = 0, wetClock = 0;
function wetKind(m, ids) {
  const n = m.name;
  if (n === 'deck' || n === 'spar') return 'wood';
  if (/glass|flag/.test(n)) return null;
  for (const id of ids) { if (!n.startsWith(id)) continue; const rest = n.slice(id.length);
    if (rest === 'cv' || rest === 'cvR') return 'sail';
    if (rest[0] === '_' || /^(hull|trm|wale|cabm)$/.test(rest)) return 'wood'; }
  return null;
}
const same = (c, a) => c && a && Math.abs(c.r - a[0]) < 1e-4 && Math.abs(c.g - a[1]) < 1e-4 && Math.abs(c.b - a[2]) < 1e-4;
function wetPass() {
  const ids = SHIPS.map(s => s.o.id).sort((a, b) => b.length - a.length), f = wet;
  for (const m of scene.materials) {
    let e = WETM.get(m);
    if (e === undefined) { const kind = wetKind(m, ids); e = kind ? { kind } : null; WETM.set(m, e); }
    if (!e) continue;
    if (m instanceof B.PBRMaterial) {
      // (re)take the originals if this is new or something else has changed the colour since we set it
      if (!e.a || !same(m.albedoColor, e.set) || Math.abs(m.roughness - e.rset) > 1e-4) { e.a = [m.albedoColor.r, m.albedoColor.g, m.albedoColor.b]; e.r = m.roughness; }
      const dk = 1 - (e.kind === 'sail' ? .13 : .22) * f, rk = e.kind === 'sail' ? 1 - .055 * f : 1 - .32 * f;   // wet canvas: a touch glossier (.9 -> ~.85), no more, or it shows liquid glints
      m.albedoColor.set(e.a[0] * dk, e.a[1] * dk, e.a[2] * dk); m.roughness = Math.max(.2, e.r * rk);
      e.set = [m.albedoColor.r, m.albedoColor.g, m.albedoColor.b]; e.rset = m.roughness;
    } else if (m instanceof B.StandardMaterial) {
      if (!e.a || !same(m.diffuseColor, e.set) || !same(m.specularColor, e.sset)) { e.a = [m.diffuseColor.r, m.diffuseColor.g, m.diffuseColor.b]; e.s = [m.specularColor.r, m.specularColor.g, m.specularColor.b]; }
      const dk = 1 - .2 * f, sp = .1 * f;
      m.diffuseColor.set(e.a[0] * dk, e.a[1] * dk, e.a[2] * dk); m.specularColor.set(e.s[0] + sp, e.s[1] + sp, e.s[2] + sp);
      e.set = [m.diffuseColor.r, m.diffuseColor.g, m.diffuseColor.b]; e.sset = [m.specularColor.r, m.specularColor.g, m.specularColor.b];
    }
  }
  wetShown = f;
}
function stepWet(dt, R) {
  const want = Math.min(1, R * 1.4);
  wet += (want - wet) * Math.min(1, dt / (want > wet ? 14 : 150));   // soaked in half a minute of rain; dries over minutes
  if (wet < .003 && want === 0) wet = 0;
  if ((wetClock += dt) < 1) return; wetClock = 0;
  if (Math.abs(wet - wetShown) > .008 || (wet === 0 && wetShown !== 0)) wetPass();
}

/* ================= the sound ================= */
// a steady hiss of rain on the sea (two noise loops, one per ear), a low roar under it in a downpour, a patter of
// drops, and on deck the duller drumming of rain on planking and canvas; synthesised once, looped, mixed by W.rain
let SND = null, quiet = 0, sndClock = 0;
const BUF = {};
function patter(ctx, secs, perSec, kind) {
  const sr = ctx.sampleRate, n = Math.floor(secs * sr), b = ctx.createBuffer(2, n, sr), ch = [b.getChannelData(0), b.getChannelData(1)];
  let s = kind === 'deck' ? 99 : 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0, N = Math.floor(secs * perSec); i < N; i++) {
    const at = Math.floor(r() * n), amp = .08 + .92 * Math.pow(r(), 3), pan = r();
    if (kind === 'deck') {   // a tap on wood: a short damped tone and a click
      const f = 380 + r() * 900, dec = .004 + r() * .01, len = Math.floor(dec * 5 * sr);
      for (let j = 0; j < len; j++) { const tt = j / sr, v = amp * Math.exp(-tt / dec) * (Math.sin(6.2832 * f * tt) * .8 + (j < 30 ? (r() - .5) * 1.2 : 0));
        const k = (at + j) % n; ch[0][k] += v * (1 - pan); ch[1][k] += v * pan; }
    } else {                 // a drop on water: a tiny bright tick
      const dec = .0008 + r() * .0025, len = Math.floor(dec * 6 * sr); let prev = 0;
      for (let j = 0; j < len; j++) { const w = (r() - .5) * Math.exp(-j / sr / dec), v = (w - prev) * amp; prev = w;
        const k = (at + j) % n; ch[0][k] += v * (1 - pan); ch[1][k] += v * pan; } }
  }
  return b;
}
function buildSound(ctx) {
  const out = ctx.createGain(); out.gain.value = 0; out.connect(FX.master || ctx.destination);
  const nb = FX.noise || (() => { const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
  const src = (buf, rate = 1, off = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(0, off); return s; };
  const filt = (type, f, Q = .7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; return b; };
  const gain = () => { const g = ctx.createGain(); g.gain.value = 0; g.connect(out); return g; };
  const L = src(nb, 1, 0), Rr = src(nb, .985, 1.1), mg = ctx.createChannelMerger(2);
  L.connect(mg, 0, 0); Rr.connect(mg, 0, 1);
  const hiss = gain(); mg.connect(filt('highpass', 1100, .5)).connect(filt('lowpass', 7500, .5)).connect(filt('peaking', 3200, .8)).connect(hiss);
  const roar = gain(); L.connect(filt('bandpass', 380, .6)).connect(roar);
  BUF.sea ||= patter(ctx, 3.1, 260, 'sea'); BUF.deck ||= patter(ctx, 2.7, 70, 'deck');
  const pat = gain(), P1 = src(BUF.sea, 1); P1.connect(filt('highpass', 1600, .5)).connect(pat);
  const deck = gain(), D1 = src(BUF.deck, 1); D1.connect(filt('lowpass', 3000, .6)).connect(deck);
  return { out, hiss, roar, pat, deck, srcs: [L, Rr, P1, D1] };
}
function stepSound(dt, cam, R) {
  const ctx = FX.actx;
  if (!ctx || ctx.state !== 'running') return;   // the context is made by the player's first click or key (fx.ts audio)
  if (!SND) { if (R < .01) return; SND = buildSound(ctx); }
  quiet = R < .005 ? quiet + dt : 0;
  if (quiet > 4) { SND.srcs.forEach(s => { try { s.stop(); } catch (e) {} }); SND.out.disconnect(); SND = null; return; }
  if ((sndClock += dt) < .12) return; sndClock = 0;
  // on deck (the gunner, or the camera down among the ships): louder, and the drumming on the planks
  const cp = cam.globalPosition; let near = 1e9;
  for (const s of SHIPS) if (!s.gone) near = Math.min(near, Math.hypot(s.x - cp.x, s.z - cp.z) + Math.max(0, cp.y - 12));
  const onDeck = cam.name === 'gunCam' ? 1 : Math.max(0, Math.min(1, (45 - near) / 30)), now = ctx.currentTime, tc = .35;
  const g = (FX.soundOn ? 1 : 0), gust = W.gust || 0;
  // held for a moment and then let fall: if the game stops calling (paused, or back to the chart) the rain fades out
  const og = SND.out.gain; og.cancelScheduledValues(now); og.setValueAtTime(og.value, now); og.linearRampToValueAtTime(g, now + .15);
  og.setValueAtTime(g, now + .6); og.linearRampToValueAtTime(0, now + 1.4);
  SND.hiss.gain.setTargetAtTime(.075 * Math.pow(R, 1.2) * (1 + .4 * gust) * (.8 + .35 * onDeck), now, tc);
  SND.roar.gain.setTargetAtTime(.06 * Math.pow(R, 1.8) * (1 + .3 * gust), now, tc);
  SND.pat.gain.setTargetAtTime(.22 * R * (.45 + .55 * onDeck), now, tc);
  SND.deck.gain.setTargetAtTime(.35 * R * onDeck, now, tc);
}

/** For tests: soak the ships at once (0..1). */
let forced = null, seaK = 1;
export const _test = { soak(v) { wet = v; wetClock = 1; }, force(v) { forced = v; }, spawn(k) { spawnK = k; }, only(i) { only = i; }, seaRain(k) { seaK = k; },
  sound: () => SND && { hiss: SND.hiss.gain.value, roar: SND.roar.gain.value, pat: SND.pat.gain.value, deck: SND.deck.gain.value, out: SND.out.gain.value } };

/* ================= every frame ================= */
let on = false;
export function stepRain(dt) {
  const cam = scene.activeCamera, R = Math.max(0, Math.min(1, forced ?? W.rain ?? 0));
  stepWet(dt, R);
  if (cam) stepSound(dt, cam, R);
  if (R < .002 || !cam) {
    if (on) { rain.setEnabled(false); seaSplash.stop(); deckSplash.stop(); seaSplash.reset(); deckSplash.reset(); splashOn = false; seaAcc = deckAcc = 0; feedSea(0); on = false; }
    return; }
  if (!on) { rain.setEnabled(true); on = true; }
  stepStreaks(dt, cam, R); stepSplashes(dt, cam, R); feedSea(R);
}
