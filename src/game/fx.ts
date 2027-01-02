// @ts-nocheck
// Particle effects (smoke, flashes, splashes, splinters, trails) and synthesised sound.
import { ASHORE } from './ashore';
import { Emissions } from '../render/emissions';
import { Flung } from '../render/flung';
import { GLOW, SMOKE } from '../render/palette';
import { paintSmoke } from './smokePaint';
import { paintBurst, paintWater } from './hitPaint';
import { laceData } from '../render/lace';
import { powderSmoke, stir, CAP } from './gunSmoke';
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';

/* ================= particles ================= */
export const dot = new B.DynamicTexture('dot', 64, scene, false);
{ const g = dot.getContext(), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); dot.hasAlpha = true; dot.update(); }
export function stream(name, cap, emitter) { const ps = new B.ParticleSystem(name, cap, scene); ps.particleTexture = dot; ps.emitter = emitter;
  ps.blendMode = B.ParticleSystem.BLENDMODE_STANDARD; ps.color1 = new B.Color4(1, 1, 1, .32); ps.color2 = new B.Color4(.9, .95, 1, .2);
  ps.colorDead = new B.Color4(1, 1, 1, 0); ps.start(); return ps; }
// burst systems: positions and directions come from a queue, so one system serves every gun and every splash
const bursts = new Set();
export function clearBursts() { for (const q of bursts) q.clear(); }
const makeFx = fx;   // (shotFx makes its own by this name)
export function fx(name, cap, o, sc = scene) { const ps = new B.ParticleSystem(name, cap, sc); ps.particleTexture = dot; ps.emitter = V3.Zero();
  ps.atSea = sc === scene; ps.emitRate = 0; ps.q = new Emissions(ps, () => ({ p: V3.Zero() }));
  bursts.add(ps.q);
  ps.onDisposeObservable.add(() => bursts.delete(ps.q));
  ps.startPositionFunction = (wm, pos, p) => { const it = ps.q.take(); if (!it) { pos.set(0, -500, 0); return; } pos.copyFrom(it.p); p._qd = it.d; p._k = it.k; p._a = it.a ?? 1; p._age0 = it.age0 || 0; p._s = it.s; p._z = 0; p._gk = 0; p._wall = it.wall; p.direction.copyFrom(it.d); };
  ps.startDirectionFunction = (wm, dir, p) => { if (p._qd) dir.copyFrom(p._qd); };
  // (the engine fills a dead one's place with a copy of the last, which leaves out all that is ours on it: put the last itself there, or a splash takes on the shape and place of a chip)
  ps.recycleParticle = p => { const all = ps._particles, last = all.pop(); if (last !== p) all[all.indexOf(p)] = last; p.metadata = null; ps._stockParticles.push(p); };
  Object.assign(ps, o); ps.start(); return ps; }
/** Small things that are thrown and then only fly (render/flung.ts): the same to burst(), and nothing to the processor once they are off. */
export function flung(name, cap, o, sc = scene) { const ps = new Flung(name, cap, { particleTexture: dot, ...o }, sc); ps.atSea = sc === scene; bursts.add(ps.q); return ps; }
/** The dice the effects throw. A shot's hit throws its own (impact.ts, inside own()), so that how a hit looks never changes how
 *  the battle goes: everything else here still throws the battle's. */
let dice = Math.random, hitSeed = (typeof performance !== 'undefined' ? performance.timeOrigin : 1) % 2147483647 | 0;
const hitDice = () => { hitSeed = hitSeed + 0x6D2B79F5 | 0; let x = Math.imul(hitSeed ^ hitSeed >>> 15, 1 | hitSeed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
export function own(f) { const was = dice; dice = hitDice; try { return f(); } finally { dice = was; } }
/** For test scripts: the same hits every time. */
export const seedHits = v => { hitSeed = v | 0; };
export const rand = () => (dice === hitDice ? hitDice() : Math.random());
export const rnd = (a = 1) => (rand() * 2 - 1) * a;
/** Emit n particles at pos (each a little jittered) going dirFn(i). a: their opacity (smoke and dust only), so a
 *  billow can be built from many faint puffs that merge instead of a few dense ones. age0: a fraction of its life the
 *  puff is born at (smoke and dust only): past the crisp, dense young billow of a gun's muzzle, already soft.
 *  size: how many times its usual size each is (hit dust, chips and water only: shotFx sized()). k: what else its kind needs to know
 *  (what the dust of a struck side is of and how drawn out it is, the shape of a body of water). */
export function burst(ps, pos, n, dirFn, a = 1, age0 = 0, size, k) {
  if (ASHORE.on && ps.atSea) return;   // (the battle is not being drawn: it would all go up at once when it is again)
  const jitter = ps.jit || 0;
  let last;
  if (ps.flung) { for (let i = 0; i < n; i++) { const x = pos.x + rnd(jitter), y = pos.y + rnd(jitter)*.5, z = pos.z + rnd(jitter), d = dirFn(i); last = ps.throw(x, y, z, d, (typeof size === 'function' ? size(i) : size) ?? 1); } return last; }
  for (let i = 0; i < n; i++) {
    const slot = ps.q.reserve();
    // Preserve the random stream used by combat even if an effect is saturated.
    const x = pos.x + rnd(jitter), y = pos.y + rnd(jitter)*.5, z = pos.z + rnd(jitter);
    const direction = dirFn(i), opacity = typeof a === 'function' ? a(i) : a;
    if (!slot) continue;
    slot.p.set(x, y, z); slot.d = direction; slot.a = opacity; slot.age0 = age0; slot.s = typeof size === 'function' ? size(i) : size; slot.k = k; slot.wall = ps.walled ? wall : null;
    last = slot;
  }
  return last;
}
/** The wall that dust is thrown from, for every burst within f: a point on it and the way it faces (in the ship's own frame, if root is
 *  hers), and how high it stands. The dust slides along it and over it: it cannot blow through planks, and a puff that did
 *  would be cut off by them in a straight line. vel: how she is going (m/s), which all that comes out of her has as well; open: only that, no wall. */
let wall = null;
export function against(w, f) { const was = wall; wall = w; try { return f(); } finally { wall = was; } }
export const wallHere = () => wall;
const slab = new V3();
function keepOff(p, frame) { const w = p._wall;
  if (w.frame !== frame) { w.frame = frame; if (w.root) { const m = w.root.getWorldMatrix(); V3.TransformCoordinatesToRef(w.at, m, w.p ||= new V3()); V3.TransformNormalToRef(w.nl, m, w.n ||= new V3()); w.n.normalize(); w.up = w.p.y + w.over; } }
  p.position.subtractToRef(w.p, slab); const off = V3.Dot(slab, w.n), need = p.size * .42; if (off >= need || off < -1.5) return;
  const along = Math.sqrt(Math.max(0, slab.lengthSquared() - off * off)), k = Math.min(1, Math.max(0, (w.up + need - p.position.y) / need)) * Math.min(1, Math.max(0, (w.wide + need - along) / need)); if (!k) return;
  p.position.addInPlace(w.n.scaleToRef((need - off) * k, slab)); const into = -V3.Dot(p.direction, w.n); if (into > 0) { p.direction.addInPlace(w.n.scaleToRef(into * k, slab)); p.direction.y += into * k * .12; } }
/** night.ts sets glow(position) -> how brightly the gun flashes light a puff there now (0 when nothing is firing in the
 *  dark), and active() -> whether any flash is lighting smoke this frame. */
const STILL = V3.Zero();
export const smokeHook = { glow: null, active: () => false };
/* The engine draws particles before anything see-through, so a wake's foam or a far beach would be painted over the smoke in
 * front of it. These systems are drawn instead by a stand-in mesh among the see-through things: after the foam, the wash and
 * the shallows (alphaIndex 0 to 4), before the rigging and the rain, in the order they were handed over. */
const late = [];
let lateNow = false;
export function drawLate(ps) {
  if (!late.length) {
    const m = new B.Mesh('lateSmoke', scene), vd = new B.VertexData(); vd.positions = [0, 0, 0, 0, 0, 0, 0, 0, 0]; vd.indices = [0, 1, 2]; vd.applyToMesh(m);
    m.material = new B.StandardMaterial('lateSmoke', scene); m.material.alpha = .5; m.material.disableLighting = true;
    m.alphaIndex = 500; m.isPickable = false; m.alwaysSelectAsActiveMesh = true; m.doNotSyncBoundingInfo = true;
    m.render = function () { if (lateNow) for (const p of late) p.drawNow(); return this; };
    // only in the picture itself, not in mirrors or shadow maps
    scene.onBeforeDrawPhaseObservable.add(() => { lateNow = true; }); scene.onAfterDrawPhaseObservable.add(() => { lateNow = false; });
  }
  ps.drawNow = ps.render; ps.render = () => 0; late.push(ps); return ps;
}
/** The sprite of torn water: a ragged burst of drops and strands with holes in it, not a soft ball. */
function sheetOf(scene) { const sheetTex = new B.DynamicTexture('sheetT', 128, scene, true);
  const g = sheetTex.getContext(); g.clearRect(0, 0, 128, 128); let seed = 23; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lobe = Array.from({ length: 11 }, () => .34 + .66 * r()), reach = a => { const u = (a / 6.2832 * 11 + 11) % 11, i = Math.floor(u), f = u - i; return lobe[i] * (1 - f) + lobe[(i + 1) % 11] * f; };
  const haze = g.createRadialGradient(64, 64, 4, 64, 64, 46); haze.addColorStop(0, 'rgba(255,255,255,.2)'); haze.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = haze; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { const a = r() * 6.2832, d = Math.pow(r(), .75) * 60 * reach(a), x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, k = 1 - d / 62, sz = .5 + r() * r() * 3.4 * (.4 + k);
    g.fillStyle = `rgba(255,255,255,${(.25 + .6 * r()) * (.45 + .55 * k)})`; g.beginPath(); g.ellipse(x, y, sz, sz * (1 + r() * 1.6), a + 1.57, 0, 7); g.fill(); }
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 26; i++) { const a = r() * 6.2832, d = 10 + r() * 38; g.fillStyle = `rgba(0,0,0,${.3 + .5 * r()})`; g.beginPath(); g.ellipse(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + r() * 5, 1.5 + r() * 3, r() * 3, 0, 7); g.fill(); }
  sheetTex.update(); sheetTex.hasAlpha = true; return sheetTex; }
/* ================= a gun's shot, for any scene =================
   Muzzle flash, powder smoke, wood dust, chips and splinters, water and foam: made once for the battle (below) and once for
   the raid ashore (land/gunfire.ts), from this one piece of code, so that a gun looks the same in both.
   env: what they need to know of the world they are in:
     sun      unit vector to the sun (Vector3)          wind(k, out)  the wind times k, m/s, into out
     sea(x,z) height of the water                       ground(x,z)   height of the land, or null at sea
     light    the powder smoke's colours (palette SMOKE)  glow        the tint of white water (palette GLOW)
     hook     a gun's light on the smoke by night (smokeHook)   woodDust  the tint of a hull hit's dust, if not the sea's own
     grade    what the scene's own grade asks of the light on a hit and its water: { full: how strong full daylight is here, lift: how much more of it, mute: how much of its colour } */
export function shotFx(scene, env) {
const systems = [], fx = (name, cap, o) => { const ps = makeFx(name, cap, o, scene); systems.push(ps); return ps; }, thrown = (name, cap, o) => { const ps = flung(name, cap, o, scene); systems.push(ps); return ps; };
/** Lets each particle be born its own size (burst's size): the engine works its size out afresh each frame, or, without a size
 *  gradient, leaves it as it was, when it is changed only once. */
const sized = ps => { const base = ps.updateFunction, grows = !!ps.getSizeGradients()?.length;
  ps.updateFunction = parts => { base(parts); for (let i = 0; i < parts.length; i++) { const p = parts[i]; if (p._s === undefined) continue; if (grows) p.size *= p._s; else if (!p._z) { p._z = 1; p.size *= p._s; } } }; return ps; };
const smokes = [];   // every painted smoke and dust here: turned to the sun and carried on the wind together, below
/* wood dust: the painted smoke shader (smokePaint.ts). Particles run in real units: m, m/s, s. */
function smokeFx(name, cap, o, paint) { const ps = fx(name, cap, Object.assign({ updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD }, o)); smokes.push(ps); return paintSmoke(ps, paint, env.light); }
// the guns' powder smoke: gunSmoke.ts moves it, smokeLit.ts draws it. burst(smoke, ...) still works, for smaller smokes
const smoke = fx('smoke', CAP, { updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, jit: .4 });
const { gunPuffs, blastPuffs } = powderSmoke(smoke, scene, env);
// the dust of what a shot breaks ashore: a small plume that drifts off and is gone in seconds
const dust = smokeFx('dust', 1500, { minSize: .5, maxSize: 1, minLifeTime: 3, maxLifeTime: 6, jit: .3 },
  { alpha: .7, thin: .4, paint: .3, edge: .16, haze: .6, disperse: [0, .4], edgeLate: .3, alphaLate: .35, tint: [.95, .84, .7] });
dust.addSizeGradient(0, .9); dust.addSizeGradient(.05, 2.8); dust.addSizeGradient(.3, 5); dust.addSizeGradient(1, 8);
dust.vis = a => Math.min(1, a / .01) * (1 - .95 * Math.pow(a, .9));
// a shot striking something solid: what it grinds to powder, blown out of the struck side, that slows, sags and thins over a few
// seconds (the struck-ship shot in the films: no fire, no white smoke). Soft-edged and thin, so that several puffs of
// different sizes make one ragged cloud (impact.ts says how many, how big and which way)
const hitDustOf = (name, cap, tint, o = {}) => { const hitDust = smokeFx(name, cap, { minSize: .7, maxSize: 1.2, minLifeTime: 3.2, maxLifeTime: 5.5, jit: .45 },
  { alpha: .9, thin: .4, paint: .1, edge: .48, haze: .7, disperse: [0, .4], edgeLate: .56, alphaLate: .6, tint, ...o });
// (it holds together at first, so that a jet of it is seen as a jet, and only then swells and merges)
const G = o.edge ? [1.1, 2.5, 3.8, 5.5] : [.7, 1.35, 3, 5.4]; hitDust.addSizeGradient(0, G[0]); hitDust.addSizeGradient(.05, G[1]); hitDust.addSizeGradient(.3, G[2]); hitDust.addSizeGradient(1, G[3]);
const most = o.edge ? 1 : .5;   // (so soft an edge would reach out to the picture's own border: only its denser part is shown)
hitDust.walled = true; hitDust.vis = a => most * Math.min(1, a / .035) * (1 - .97 * Math.pow(a, .7)); return sized(hitDust); };
// what a shot blows out of a ship's side (hitPaint.ts): three or four of these make a whole burst, each a metre or two of soft dust with splinters
// painted in it. It is flung out and stops in the air within a third of a second (SLOW: how fast it loses its way, per second), most of its size from the
// first; then it hangs, sinks and goes off down the wind, in her lee at first, thinning as it swells
const SLOW = 6.5, blow = fx('blow', 460, { updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minSize: 1, maxSize: 1, minLifeTime: 1.9, maxLifeTime: 2.8, jit: .1 });
for (const [a, g] of [[0, .3], [.02, .74], [.06, .96], [.12, 1.06], [1, 1.62]]) blow.addSizeGradient(a, g);
blow.walled = true; sized(blow); paintBurst(blow, env, (env.woodDust || [.4, .29, .2]).map((c, i) => c * [1.9, 1.8, 1.82][i]));
{ const base = blow.updateFunction, R = new V3(), U = new V3(), toCam = new V3(), drift = new V3(), part = (n, f) => Math.round(n) + Math.min(.996, Math.max(.004, f)); let beat = 0;
  blow.updateFunction = parts => { base(parts); const cam = scene.activeCamera; if (!parts.length || !cam) return; beat++;
    cam.getDirectionToRef(V3.Right(), R); cam.getDirectionToRef(V3.Up(), U); env.wind(.45, drift);
    const cp = cam.globalPosition, turn = (Math.atan2(-V3.Dot(env.sun, R), V3.Dot(env.sun, U)) / (2 * Math.PI) + 1) % 1, dt = blow._scaledUpdateSpeed, k = 1 - Math.exp(-SLOW * dt), glow = env.hook.active() ? env.hook.glow : null;
    for (let i = 0; i < parts.length; i++) { const p = parts[i], age = p.age / p.lifeTime, w = p._wall, u = w?.vel, g = u ? Math.exp(-1.4 * p.age) : 0, self = p.id * .618034 % 1, a = self * 6.2832, d = p.direction, tone = p._k ? p._k[0] : 0, long = p._k ? p._k[1] : 1;
      d.x += (drift.x * age + Math.cos(a) * .3 + (u ? u.x * g : 0) - d.x) * k; d.y += (-.2 - d.y) * k; d.z += (drift.z * age + Math.sin(a) * .3 + (u ? u.z * g : 0) - d.z) * k;   // (the air close alongside goes with her a while)
      if (w && !w.open) keepOff(p, beat);
      const low = p.size * .2 + .3; if (p.position.y < low) p.position.y += (low - p.position.y) * Math.min(1, dt * 1.5);
      cp.subtractToRef(p.position, toCam); const near = Math.min(1, toCam.length() / p.size * .8), lz = V3.Dot(env.sun, toCam.normalize());   // (one right before your eyes is thinner: you see out of it)
      // (drawn out along the way it was thrown, as far as that is seen from the side: long times as long as it is wide)
      let lies = 0; if (long > 1) { const v = p._qd, x = V3.Dot(v, R), y = V3.Dot(v, U); lies = Math.atan(y / (Math.abs(x) + 1e-6)) * Math.sign(x || 1); p.scale.x = 1 + (long - 1) * Math.hypot(x, y) / (v.length() + 1e-6); } else p.scale.x = 1; p.angle = lies;
      p.color.set(part((lz * .5 + .5) * 255, (turn - lies / 6.2832 + 1) % 1), part(self * 255, Math.abs(lies) > .5 ? 0 : .5 - (p.position.y - .3) / p.size), part(glow ? Math.min(250, glow(p.position) * 64) : 0, age), part(tone * 31, Math.min(1, age / .008) * Math.pow(1 - age, 1.2) * (p._a ?? 1) * near)); } }; }
// each frame, after the particles move: turn every puff so its lit side faces the sun on screen, and pick the
// lighting row from how far the sun is behind the viewer (front-lit) or behind the puff (back-lit, bright rim)
{ const toCam = new V3(), R = new V3(), U = new V3(), drift = new V3(), want = new V3();
  scene.onAfterParticlesRenderingObservable.add(() => { const cam = scene.activeCamera; if (!cam) return;
    cam.getDirectionToRef(V3.Right(), R); cam.getDirectionToRef(V3.Up(), U);
    const roll = Math.atan2(-V3.Dot(env.sun, R), V3.Dot(env.sun, U)), cp = cam.globalPosition;
    // the smoke slows from the blast and is carried off at most of the wind's speed, rising a little as it warms
    const dt = Math.min(.05, engine.getDeltaTime() / 1000), k = 1 - Math.exp(-dt * .9);
    env.wind(.8, drift); drift.y = .25;
    // each puff also gets its own small eddy velocity, so the bank tears apart and spreads instead of moving as a block
    for (const ps of smokes) for (const p of ps.particles) { if (!p._dv) p._dv = new V3(rnd(1.6), rnd(.35), rnd(1.6));
      drift.addToRef(p._dv, want); p.direction.x += (want.x - p.direction.x) * k; p.direction.y += (want.y + (ps.rise || 0) - p.direction.y) * k; p.direction.z += (want.z - p.direction.z) * k; }
    const frame = scene.getFrameId(), lit = env.hook.active(), glow = env.hook.glow, ground = env.ground;
    for (const ps of smokes) for (const p of ps.particles) {
      if (p._age0) { p.age = Math.max(p.age, p._age0 * p.lifeTime); p._age0 = 0; }   // born already past the crisp young billow
      if (p._shape === undefined) { p._shape = Math.floor(Math.random() * 16); p._tw = rnd(Math.PI); p._seed = Math.random(); }
      cp.subtractToRef(p.position, toCam); const near = toCam.length() / p.size; const lz = V3.Dot(env.sun, toCam.normalize());
      // a puff right around the camera wears into wisps, so you can see out of your own smoke
      const nk = Math.min(1, Math.max(0, (near - .25) / .9)), seeOut = .3 + .7 * nk * nk * (3 - 2 * nk);
      // the painted shader's data (smokePaint.ts): where the sun is, a seed, age, and how much smoke is left
      const age = Math.min(.996, Math.max(.004, p.age / p.lifeTime)), tw = p._tw * .15;   // (b's fraction: never a whole 1)
      // a growing puff floats up a little as it warms
      // (ashore: above the ground under it, _g, and fading out at the ground its foot is seen against, _gw: looked up every eighth frame)
      if (ground && !((p._gk = (p._gk || 0) + 1) % 8 - 1)) { const { x, z } = p.position, dx = cp.x - x, dz = cp.z - z, r = p.size * .5 / (Math.hypot(dx, dz) || 1);
        p._g = Math.max(0, ground(x, z)); p._gw = Math.max(0, Math.min(p._g, ground(x + dx * r, z + dz * r))); }
      if (p._wall) keepOff(p, frame);
      const g0 = ground ? p._g || 0 : 0, gw = ground ? p._gw || 0 : 0, floor = g0 + p.size * .2 + .5; if (p.position.y < floor) p.position.y += (floor - p.position.y) * Math.min(1, dt * 1.5);
      // puffs stay upright (so the shader can fade them out at the waterline); the sun's way on screen goes in as data
      const sunTurn = (((roll - tw) / (2 * Math.PI)) % 1 + 1) % 1, wl = Math.min(.996, Math.max(.004, .5 - (p.position.y - gw - .3) / p.size));   // (never a whole 0 or 1: rounding across the picture would tip it over, and half the puff would vanish along a straight edge)
      p.color.set(Math.round((lz * .5 + .5) * 255) + Math.min(.996, Math.max(.004, sunTurn)), Math.round(p._seed * 255) + wl,
        age + (lit ? Math.min(250, Math.round(glow(p.position) * 64)) : 0), ps.vis(age) * seeOut * (p._a ?? 1));
      p.cellIndex = p._shape; p.angle = tw; } }); }
// the flash at the port: a few short streaks along the line of fire, not a ball (the fire within the jet is gunSmoke.ts's)
const flash = fx('flash', 400, { updateSpeed: 1 / 60, minSize: .8, maxSize: 1.5, minScaleX: .6, maxScaleX: .9, minScaleY: 1.3, maxScaleY: 1.9, minLifeTime: .05, maxLifeTime: .11, blendMode: B.ParticleSystem.BLENDMODE_ADD,
  color1: new B.Color4(1, .86, .56, 1), color2: new B.Color4(1, .68, .34, 1), colorDead: new B.Color4(1, .46, .12, 0) });
flash.billboardMode = B.ParticleSystem.BILLBOARDMODE_STRETCHED;
const splash = fx('splash', 3000, { minSize: .5, maxSize: 1.4, minLifeTime: .9, maxLifeTime: 1.8, gravity: new V3(0, -9.8, 0), jit: .5,
  color1: new B.Color4(1, 1, 1, .8), color2: new B.Color4(.85, .93, .95, .6), colorDead: new B.Color4(1, 1, 1, 0) });
// a spray of small hard-edged flecks of wood and paint (the big pieces are 3D, in debris.ts)
const chipTex = new B.DynamicTexture('chip', 64, scene, true);
{ const g = chipTex.getContext(); g.clearRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.beginPath();
  [[10, 30], [24, 12], [40, 18], [56, 26], [50, 40], [30, 52], [14, 44]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
  chipTex.hasAlpha = true; chipTex.update(); }
const splinter = thrown('splinter', 1500, { minSize: .05, maxSize: .17, minLifeTime: .8, maxLifeTime: 1.8, gravity: new V3(0, -9.8, 0), updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD,   // (additive, dark wood added almost nothing: the chips were all but invisible)
  minAngularSpeed: -12, maxAngularSpeed: 12, minInitialRotation: 0, maxInitialRotation: 6.3,
  color1: new B.Color4(.68, .52, .33, 1), color2: new B.Color4(.3, .21, .13, 1), colorDead: new B.Color4(.4, .3, .2, 1) });
splinter.particleTexture = chipTex;
// chips of whatever a shot breaks ashore: thin slivers flung out in a fan, tumbling down
const sliverTex = new B.DynamicTexture('sliver', 64, scene, true);
{ const g = sliverTex.getContext(); g.clearRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.beginPath();
  [[6, 34], [20, 27], [42, 25], [60, 29], [44, 35], [24, 39]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill();
  sliverTex.hasAlpha = true; sliverTex.update(); }
const chipsOf = (name, cap, lit, dark, dead) => { const chips = thrown(name, cap, { minSize: .1, maxSize: .3, minLifeTime: 1.2, maxLifeTime: 2.4, gravity: new V3(0, -9.8, 0), updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD,
  minAngularSpeed: -14, maxAngularSpeed: 14, minInitialRotation: 0, maxInitialRotation: 6.3,
  color1: new B.Color4(...lit, 1), color2: new B.Color4(...dark, 1), colorDead: new B.Color4(...dead, 1) }); chips.particleTexture = sliverTex; return chips; };
// (light things: the air stops them soon, and they turn over as they go, so that each is now long, now short to the eye)
// the splinters of a struck side that are seen one by one (burst's size: how long, m): dark, as wood is against the sky or in pale dust, some browner where they are fresh broken
const shardTex = new B.DynamicTexture('shard', 64, scene, true);
{ const g = shardTex.getContext(); g.clearRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.beginPath(); [[3, 34], [8, 29], [15, 30], [27, 27], [45, 29], [62, 32], [47, 33], [39, 36], [20, 37], [12, 35], [7, 37]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill(); shardTex.hasAlpha = true; shardTex.update(); }
const shards = chipsOf('shards', 1500, [.24, .165, .105], [.07, .047, .031], [.12, .083, .055]); Object.assign(shards, { drag: 2.1, flips: true, minSize: 1.15, maxSize: 1.15, minScaleY: .22, maxScaleY: .55, particleTexture: shardTex, minLifeTime: .9, maxLifeTime: 2 });
// iron on iron: a gun struck, or a bolt
const sparks = thrown('sparks', 90, { updateSpeed: 1 / 60, minSize: .035, maxSize: .07, minScaleX: .5, maxScaleX: .8, minScaleY: 5, maxScaleY: 11, minLifeTime: .08, maxLifeTime: .38, gravity: new V3(0, -9.8, 0), blendMode: B.ParticleSystem.BLENDMODE_ADD,
  color1: new B.Color4(1, .72, .36, 1), color2: new B.Color4(1, .5, .18, 1), colorDead: new B.Color4(.7, .18, .04, 0) }); sparks.billboardMode = B.ParticleSystem.BILLBOARDMODE_STRETCHED;
/* ---- water (the shapes a shot throws it into are in impact.ts). Particles here run in real units (m, m/s, s). ---- */
const FALL = new V3(0, -9.8, 0), wet = (name, cap, o) => fx(name, cap, Object.assign({ updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, gravity: new V3(0, -9.8, 0) }, o));
const WATER = (a, b = 1) => new B.Color4(.86 * b, .9 * b, .93 * b, a);
// a spray sprite: a ragged vertical streak of droplets, so stretched particles read as water, not as soft balls
const sprayTex = new B.DynamicTexture('sprayT', { width: 64, height: 128 }, scene, true);
{ const g = sprayTex.getContext(); g.clearRect(0, 0, 64, 128); let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const core = g.createRadialGradient(32, 64, 2, 32, 64, 30); core.addColorStop(0, 'rgba(255,255,255,.55)'); core.addColorStop(1, 'rgba(255,255,255,0)');
  g.save(); g.scale(1, 2); g.fillStyle = core; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); g.restore();
  for (let i = 0; i < 260; i++) { const y = 8 + r() * 112, w = 22 * Math.sin(Math.PI * (y - 8) / 112), x = 32 + (r() * 2 - 1) * w, rad = .6 + r() * 2.2;
    g.fillStyle = `rgba(255,255,255,${.35 + r() * .6})`; g.beginPath(); g.ellipse(x, y, rad, rad * (1.5 + r() * 2), 0, 0, 7); g.fill(); }
  sprayTex.update(); sprayTex.hasAlpha = true; }
// torn water in gouts, one over another, that swell and come apart as they rise and fall: what goes into the sea beam-on throws them up (a mast: falling.ts)
const sheetTex = sheetOf(scene);
const gout = thrown('gout', 1200, { gravity: FALL, minSize: 1, maxSize: 1, minLifeTime: .95, maxLifeTime: 1.75, minInitialRotation: 0, maxInitialRotation: 6.3, minAngularSpeed: -1.2, maxAngularSpeed: 1.2 });
gout.particleTexture = sheetTex; gout.addColorGradient(0, WATER(.95)); gout.addColorGradient(.45, WATER(.8)); gout.addColorGradient(.8, WATER(.38, .97)); gout.addColorGradient(1, WATER(0));
gout.addSizeGradient(0, .55); gout.addSizeGradient(.3, 1.25); gout.addSizeGradient(1, 1.9);
/* The body of a splash (hitPaint.ts): one sprite, standing in the sea, for a whole jet of it. */
const jets = fx('jets', 260, { updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD, minSize: 1, maxSize: 1, minLifeTime: 3, maxLifeTime: 3 });
jets.billboardMode = B.ParticleSystem.BILLBOARDMODE_Y; jets.startDirectionFunction = (wm, dir) => dir.setAll(0); paintWater(jets, env);
/** Water thrown up from the sea at q. high: how far its highest finger would go (m); foot: how wide it is at the sea (m); flare: how much wider each metre on its way makes it;
 *  lean: how far it goes along for each metre up (Vector3, level); a: how solid. Its sprite reaches as far as the water does while there is any to see (REACH times as far as it is high,
 *  for each metre along or out), and lies to the side it leans to. */
const REACH = 1.5;
function jet(q, high, foot, flare, lean, a = 1) { const half = foot * .55 + (flare + Math.hypot(lean.x, lean.z) * .5) * high * REACH;
  burst(jets, q, 1, () => lean, a, 0, 1, { high, half, foot: foot * .5 / half, flare: Math.min(1, flare * high / half), seed: Math.floor(rand() * 255), top: Math.sqrt(high / 4.9), dip: .12 + high * .02, x: q.x, z: q.z }); }
{ const base = jets.updateFunction, R = new V3(), air = new V3(), part = (n, f) => Math.floor(n) + Math.min(.996, Math.max(.004, f));
  jets.updateFunction = parts => { base(parts); if (!parts.length) return; const cam = scene.activeCamera; if (!cam) return; cam.getDirectionToRef(V3.Right(), R); env.wind(.1, air); const dt = jets._scaledUpdateSpeed;
    for (let i = 0; i < parts.length; i++) { const p = parts[i], j = p._k; if (!j) continue; if (!p._z) { p._z = 1; p.lifeTime = j.top * 2.1; p.scale.set(j.half * 2, j.high * 1.06); }
      const lean = (R.x * p._qd.x + R.z * p._qd.z) * j.high, off = lean * REACH * .5; j.x += air.x * dt; j.z += air.z * dt;
      p.position.set(j.x + R.x * off, env.sea(j.x, j.z) + j.high * .53 - j.dip, j.z + R.z * off);   // (it stands on the swell)
      p.color.set(part(j.seed, lean / j.half * .35 + .5), part(j.high * 8, p.age / j.top / 2.2), part(j.half * 8, j.foot), part(j.flare * 63, p._a ?? 1)); } }; }
const drops = thrown('drops', 1600, { gravity: FALL, minSize: .1, maxSize: .25, minLifeTime: .8, maxLifeTime: 1.8, minScaleY: 1.5, maxScaleY: 3, color1: WATER(.9), color2: WATER(.75), colorDead: WATER(.2) });
drops.particleTexture = sprayTex; drops.billboardMode = B.ParticleSystem.BILLBOARDMODE_STRETCHED;
// what a ball drives out ahead of the dust: a hard thin spray of powder and shreds, gone in a third of a second
const spallOf = (name, cap, lit, dark) => { const spall = thrown(name, cap, { gravity: FALL, minSize: .28, maxSize: .7, minLifeTime: .07, maxLifeTime: .24, minScaleX: .2, maxScaleX: .4, minScaleY: 1.6, maxScaleY: 3.2,
  color1: new B.Color4(...lit, .42), color2: new B.Color4(...dark, .36), colorDead: new B.Color4(...lit, 0) }); spall.particleTexture = sprayTex; spall.billboardMode = B.ParticleSystem.BILLBOARDMODE_STRETCHED; return spall; };
// fine mist that hangs a few seconds and drifts off with the wind
const mist = wet('mist', 300, { minSize: 1.5, maxSize: 2.5, minLifeTime: 2.5, maxLifeTime: 4.5, gravity: new V3(0, -.3, 0), color1: WATER(.13), color2: WATER(.09), colorDead: WATER(0) });
mist.addSizeGradient(0, 1.2); mist.addSizeGradient(.3, 4); mist.addSizeGradient(1, 7);
sized(mist); mist.addLimitVelocityGradient(0, 12); mist.addLimitVelocityGradient(.15, 2); mist.limitVelocityDamping = .85;
// the foam ring: flat decals that ride the swell, spread and fade
const foamTex = new B.DynamicTexture('foamT', 256, scene, true);
{ const g = foamTex.getContext(), im = g.createImageData(256, 256), L = laceData();   // (the hulls' own foam, in a ragged ring round a thinner middle)
  const at = (x, y, c) => L[(((y & 255) * 256) + (x & 255)) * 4 + c] / 255;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const dx = x - 128, dy = y - 128, d = Math.hypot(dx, dy) * (.82 + .42 * at(x >> 1, y >> 1, 2)), ring = Math.exp(-Math.pow((d - 78) / 24, 2)), mid = .55 * Math.exp(-d / 55), out = Math.min(1, Math.max(0, (122 - Math.hypot(dx, dy)) / 26));
    const den = Math.min(.8, (ring * .56 + mid * 1.05) * out), h = at(x * 2, y * 2, 0) * .74 + at(x * 3, y * 3, 1) * .26, k = Math.max(0, Math.min(1, (h - (1 - den)) / .3)), o = (y * 256 + x) * 4; im.data[o] = im.data[o + 1] = im.data[o + 2] = 255; im.data[o + 3] = 180 * k * Math.min(1, den * 1.7); }
  g.putImageData(im, 0, 0); foamTex.update(); foamTex.hasAlpha = true; }
// (all of them are copies of one patch, drawn in one go, under everything that flies)
const FOAMS = 40, foamMesh = B.MeshBuilder.CreateGround('foam', { width: 1, height: 1 }, scene), foamMats = new Float32Array(FOAMS * 16), foamCols = new Float32Array(FOAMS * 4).fill(1), foams = [];
{ const fm = new B.StandardMaterial('foamM', scene);
  Object.assign(fm, { diffuseTexture: foamTex, useAlphaFromDiffuseTexture: true, emissiveColor: new C3(.55 * env.glow.r, .6 * env.glow.g, .62 * env.glow.b), specularColor: new C3(0, 0, 0), backFaceCulling: false });
  fm.diffuseColor = new C3(.75, .8, .82); fm._em0 = [.55, .6, .62]; Object.assign(foamMesh, { material: fm, isPickable: false, alphaIndex: 5, alwaysSelectAsActiveMesh: true, doNotSyncBoundingInfo: true, hasVertexAlpha: true });
  // (one is always there, hidden while there is nothing to see: see debris.ts)
  foamMesh.thinInstanceSetBuffer('matrix', foamMats, 16, false); foamMesh.thinInstanceSetBuffer('color', foamCols, 4, false); foamMesh.thinInstanceCount = 1; foamMesh.isVisible = false; }
function foamAt(p, r0, r1, life, a0) { const f = foams.length < FOAMS ? {} : foams.reduce((a, b) => a.left < b.left ? a : b); if (foams.length < FOAMS) foams.push(f); Object.assign(f, { x: p.x, z: p.z, r0, r1, life, left: life, a0, rot: rand() * 6.3 }); }
const clearFoam = () => { foams.length = 0; foamMesh.isVisible = false; };
scene.onBeforeRenderObservable.add(() => { if (!foams.length) return; const dt = Math.min(.05, engine.getDeltaTime() / 1000); let n = 0;
  for (let i = foams.length - 1; i >= 0; i--) if ((foams[i].left -= dt) <= 0) { foams[i] = foams[foams.length - 1]; foams.pop(); }
  for (const f of foams) { const k = 1 - f.left / f.life, r = 2 * (f.r0 + (f.r1 - f.r0) * (1 - (1 - k) * (1 - k))), c = Math.cos(f.rot) * r, s = Math.sin(f.rot) * r, o = n * 16;
    foamMats[o] = c; foamMats[o + 2] = -s; foamMats[o + 5] = 1; foamMats[o + 8] = s; foamMats[o + 10] = c; foamMats[o + 12] = f.x; foamMats[o + 13] = env.sea(f.x, f.z) + .06; foamMats[o + 14] = f.z; foamMats[o + 15] = 1;
    foamCols[n++ * 4 + 3] = f.a0 * (1 - k) * Math.min(1, k * 8); }
  foamMesh.isVisible = n > 0; foamMesh.thinInstanceCount = Math.max(1, n); foamMesh.thinInstanceBufferUpdated('matrix'); foamMesh.thinInstanceBufferUpdated('color'); });
/* ---- a gun goes off (what its shot does where it strikes: impact.ts) ---- */
/** The flash at the muzzle mz of a gun pointing along out (unit, level). */
function gunFlame(mz, out) { burst(flash, mz.add(out.scale(.6)), 4, i => out.scale(3 + 9 * i).add(new V3(rnd(1), rnd(1), rnd(1)))); }
/** Her powder smoke (gunSmoke.ts). guns: how many the ship carries, lb: the gun's shot, vel: the ship's velocity.
 *  It has random numbers of its own, but still takes its old share of combat's, so every shot after it flies as it did. */
function gunSmoke(mz, out, guns, lb = 6, vel = STILL) { stir(guns > 32 ? 35 : 49); gunPuffs(mz, out, lb || 6, vel, guns); }
return { systems, foams: [{ m: foamMesh }], blastPuffs, smoke, dust, flash, splash, splinter, drops, mist, wet, WATER, sprayTex, hitDustOf, chipsOf, spallOf, blow, SLOW, shards, sparks, jets, jet, gout, sheetTex, foamAt, clearFoam, gunFlame, gunSmoke };
}
/** The battle's. */
export const seaEnv = { get sun() { return sunDir; }, wind: (k, out) => windTo.scaleToRef(WINDS[windIdx].ms * k, out), sea: (x, z) => waveHeight(x, z, t), ground: null, light: SMOKE, glow: GLOW, hook: smokeHook };
export const SHOTFX = shotFx(scene, seaEnv);
export const { smoke, dust, flash, splash, splinter, drops, mist, gunFlame, gunSmoke, blastPuffs, wet, WATER, sprayTex } = SHOTFX;
// (a hit and its splash under the powder smoke: most of what they are seen through is the smoke of the guns that fired)
for (const ps of [SHOTFX.jets, drops, SHOTFX.blow, SHOTFX.shards, smoke, dust, flash]) drawLate(ps);
// the sea breaking against a hull (wash.ts): torn sheets of white water that burst, spread and fall back, and the
// drops flung out of them
export const hullSheet = flung('hullSheet', 700, { gravity: new V3(0, -9.8, 0), swell: [.6, 1.7], minSize: .85, maxSize: 1.25, minLifeTime: .55, maxLifeTime: 1.05, minInitialRotation: 0, maxInitialRotation: 6.3, minAngularSpeed: -1.4, maxAngularSpeed: 1.4 });
hullSheet.particleTexture = SHOTFX.sheetTex;
hullSheet.addColorGradient(0, WATER(.5, 1.05)); hullSheet.addColorGradient(.12, WATER(1, 1.05)); hullSheet.addColorGradient(.55, WATER(.75, 1.05)); hullSheet.addColorGradient(1, WATER(0));
export const hullDrops = flung('hullDrops', 1400, { gravity: new V3(0, -9.8, 0), minSize: .05, maxSize: .15, minLifeTime: .6, maxLifeTime: 1.3, minScaleY: 1.4, maxScaleY: 3, color1: WATER(.9), color2: WATER(.7), colorDead: WATER(.1) });
hullSheet.painted = hullDrops.painted = true;   // coloured to match the foam on the water (sprayTint), not by light.ts
hullDrops.particleTexture = sprayTex; hullDrops.billboardMode = B.ParticleSystem.BILLBOARDMODE_STRETCHED;
let sprayKey = -1;
/** The spray takes the colour of the sea's foam now (palette foamC, dimmed by k under a storm): only when it changes. */
export function sprayTint(c, k) { const key = c.x * k + c.y * k * 7 + c.z * k * 31; if (Math.abs(key - sprayKey) < .01) return; sprayKey = key;
  const put = o => { o.r = c.x * k; o.g = c.y * k; o.b = c.z * k; };
  for (const g of hullSheet.getColorGradients()) put(g.color1); for (const o of [hullDrops.color1, hullDrops.color2, hullDrops.colorDead]) put(o); }
/* ================= sound: cannon, splash, splinter (delayed by distance) ================= */
export let actx = null, noise = null, soundOn = true;
// recorded cannon (public/sounds): four takes each heard from aboard the firing ship ('near'), from close by ('mid')
// and from far off ('far'); and a limiter so a whole broadside doesn't distort
const CANNON = { near: [], mid: [], far: [] };
let cannonBuf = null;
export let master = null;
export function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)();
  noise = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  master = actx.createDynamicsCompressor(); master.threshold.value = -10; master.knee.value = 8; master.ratio.value = 6; master.attack.value = .003; master.release.value = .25; master.connect(actx.destination);
  for (const band of ['near', 'mid', 'far']) for (let k = 1; k <= 4; k++)
    fetch(`./sounds/cannon_${band}_${k}.mp3`).then(r => r.arrayBuffer()).then(b => actx.decodeAudioData(b)).then(b => { CANNON[band].push(b); cannonBuf = b; }).catch(() => {});
  fetch('./sounds/explosion_distant.mp3').then(r => r.arrayBuffer()).then(b => actx.decodeAudioData(b)).then(b => { blastBuf = b; }).catch(() => {});
  startSea();
  } catch (e) { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume().catch(() => {}); }
/** A cannon heard from d metres. Aboard the ship that fires it (the gunner's view, or the camera on her deck) one of
 *  the 'near' takes plays; otherwise a 'mid' take close by, a 'far' take further off, crossfading between them around
 *  250-400 m. Each take is picked at random and pitched a hair differently, so a broadside is never one sound repeated.
 *  The recordings are quieter than the old one: GAIN brings them to the same loudness, capped near the guns. */
const GAIN = 6.5;
function take(band) { const L = CANNON[band].length ? CANNON[band] : CANNON.mid.length ? CANNON.mid : CANNON.far.length ? CANNON.far : CANNON.near; return L[Math.floor(Math.random() * L.length)]; }
// at most this many cannon takes sound at once (each rings on for seconds): a great ship's broadside, or a fleet action,
// is a rolling thunder, not forty recordings stacked into a roar
const MAX_TAKES = 16; let takesOn = 0;
function playTake(buf, at, v, lpHz) { if (!buf || v <= .001 || takesOn >= MAX_TAKES) return;
  const src = actx.createBufferSource(); src.buffer = buf; src.playbackRate.value = .95 + Math.random() * .09;
  takesOn++; src.onended = () => { takesOn--; };
  const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lpHz;
  const g = actx.createGain(); g.gain.setValueAtTime(v, at); src.connect(lp).connect(g).connect(master); src.start(at); }
function cannon(at, d, vol, ears) {
  const aboard = (ears?.name === 'gunCam' && d < 45) || d < 22;
  const v = Math.min(.35, vol * 1.3) * GAIN, air = 900 + 17000 * Math.pow(Math.max(0, 1 - Math.max(0, d - 500) / 1200), 2);
  if (aboard) { playTake(take('near'), at, v, 20000); return; }
  const f = Math.min(1, Math.max(0, (d - 250) / 150)); // 0 close, 1 far
  if (f < 1) playTake(take('mid'), at, v * Math.cos(f * Math.PI / 2), air);
  if (f > 0) playTake(take('far'), at, v * Math.sin(f * Math.PI / 2), air); }
/** ears: the camera that hears it (the raid passes its own). */
export function sound(kind, pos, gain = 1, ears = scene.activeCamera) { if (!actx || !soundOn) return;
  const d = V3.Distance(pos, ears.globalPosition), at = actx.currentTime + d / 343, vol = gain * Math.min(1, 70 / (d + 40));
  if (kind === 'boom' && cannonBuf) { cannon(at, d, vol, ears); return; }
  const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain();
  const S = { boom: ['lowpass', 520, 1.3, 1.4], splash: ['bandpass', 900, .55, .5], crack: ['highpass', 1300, .7, .16] }[kind];
  f.type = S[0]; f.frequency.value = S[1]; g.gain.setValueAtTime(vol * S[2], at); g.gain.exponentialRampToValueAtTime(.0001, at + S[3]);
  src.connect(f).connect(g).connect(actx.destination); src.start(at, Math.random()); src.stop(at + S[3] + .05);
  if (kind === 'boom') { const o = actx.createOscillator(), og = actx.createGain(); o.frequency.setValueAtTime(70, at); o.frequency.exponentialRampToValueAtTime(30, at + .4);
    og.gain.setValueAtTime(vol * .9, at); og.gain.exponentialRampToValueAtTime(.0001, at + .5); o.connect(og).connect(actx.destination); o.start(at); o.stop(at + .55); } }
/** The Sound button. */
export function toggleSound() { soundOn = !soundOn; $('snd').setAttribute('aria-pressed', soundOn); audio(); seaLevel(); }

/** The sea all about: a long recording of waves (public/sounds/sea_ambience.mp3, 4.4 min) looped very quietly under
 *  everything. Streamed through an <audio> element rather than decoded whole (a decoded copy would be ~90 MB). */
const SEA_VOL = .1;
let seaEl = null, seaGain = null;
function startSea() { if (seaEl || !actx) return;
  try { seaEl = new Audio('./sounds/sea_ambience.mp3'); seaEl.loop = true; seaEl.crossOrigin = 'anonymous';
    seaGain = actx.createGain(); seaGain.gain.value = 0; actx.createMediaElementSource(seaEl).connect(seaGain).connect(master);
    seaEl.play().then(() => seaLevel()).catch(() => {}); } catch (e) { seaEl = null; } }
function seaLevel() { if (!seaGain) return; seaGain.gain.setTargetAtTime(soundOn ? SEA_VOL * seaNear : 0, actx.currentTime, .8); }
/** The sea is loudest with your ears near it (the gunner's view, ~6-8 m up) and fades as the camera climbs:
 *  half as loud ~25 m above the deck-level height, about a tenth from the high battle view. Every frame (main.ts). */
let seaNear = 1, seaT = 0;
export function seaHear(dt) { if (!seaGain || !scene.activeCamera) return;
  const h = Math.max(0, scene.activeCamera.globalPosition.y - 8);
  seaNear = 1 / (1 + h / 25); if ((seaT += dt) > .25) { seaT = 0; seaLevel(); } }

/** A ship badly hit all at once (gunnery.ts bigHit): a recorded distant explosion, heard from d metres after the
 *  sound has travelled, muffled by distance like the guns; about as loud as a gun at the same range, a little more. */
let blastBuf = null;
export function blast(pos) { if (!actx || !soundOn || !blastBuf) return;
  const d = V3.Distance(pos, scene.activeCamera.globalPosition), at = actx.currentTime + d / 343, vol = Math.min(1, 70 / (d + 40));
  const air = 900 + 17000 * Math.pow(Math.max(0, 1 - Math.max(0, d - 500) / 1200), 2);
  playTake(blastBuf, at, Math.min(.35, vol * 1.3) * GAIN * .11, air); }
