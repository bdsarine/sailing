// @ts-nocheck
// Particle effects (smoke, flashes, splashes, splinters, trails) and synthesised sound.
import * as BABYLON from '@babylonjs/core';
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
export function fx(name, cap, o) { const ps = new B.ParticleSystem(name, cap, scene); ps.particleTexture = dot; ps.emitter = V3.Zero();
  ps.emitRate = 0; ps.manualEmitCount = 0; ps.q = [];
  ps.startPositionFunction = (wm, pos, p) => { const it = ps.q.shift(); if (!it) { pos.set(0, -500, 0); return; } pos.copyFrom(it.p); p._qd = it.d; p.direction.copyFrom(it.d); };
  ps.startDirectionFunction = (wm, dir, p) => { if (p._qd) dir.copyFrom(p._qd); };
  Object.assign(ps, o); ps.start(); return ps; }
export const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
export function burst(ps, pos, n, dirFn) { for (let i = 0; i < n; i++) ps.q.push({ p: pos.add(new V3(rnd(ps.jit || 0), rnd(ps.jit || 0) * .5, rnd(ps.jit || 0))), d: dirFn(i) });
  ps.manualEmitCount = Math.max(0, ps.manualEmitCount) + n; }
/* powder smoke: a lit sprite sheet (tools/textures/smoke.py): 4 dense billows + 4 thin wisps, x 4 lighting rows */
const smokeTex = new B.Texture('./textures/smoke.png', scene, false, true); smokeTex.hasAlpha = true;
function smokeFx(name, cap, o) { const ps = fx(name, cap, o); ps.particleTexture = smokeTex;
  Object.assign(ps, { isAnimationSheetEnabled: true, spriteCellWidth: 256, spriteCellHeight: 256, startSpriteCellID: 0, endSpriteCellID: 31,
    spriteCellChangeSpeed: 0, spriteRandomStartCell: true, updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD }); return ps; } // updateSpeed 1/60: sizes in m, speeds in m/s, lifetimes in s
// the bank: big slow puffs that hang, spread and drift downwind for most of a minute
export const smoke = smokeFx('smoke', 5000, { minSize: 3, maxSize: 6, minLifeTime: 25, maxLifeTime: 45, jit: 2 }); smoke.wisp = true;
// thin from the start and thinning further while it keeps spreading, so a bank reads as a drifting veil, not a wall
smoke.addSizeGradient(0, 4); smoke.addSizeGradient(.04, 12); smoke.addSizeGradient(.25, 34); smoke.addSizeGradient(.6, 62); smoke.addSizeGradient(1, 90);
smoke.addColorGradient(0, new B.Color4(1, 1, 1, 0)); smoke.addColorGradient(.02, new B.Color4(1, 1, 1, .5));
smoke.addColorGradient(.12, new B.Color4(.98, .98, .98, .26)); smoke.addColorGradient(.35, new B.Color4(.97, .97, .97, .11));
smoke.addColorGradient(.7, new B.Color4(.96, .96, .96, .04)); smoke.addColorGradient(1, new B.Color4(.95, .95, .95, 0));
// the jet: a dense grey cone blasted out of the muzzle, slowed by the air within a second or two
export const smokeJet = smokeFx('smokeJet', 2000, { minSize: 1.2, maxSize: 2.4, minLifeTime: 1.4, maxLifeTime: 2.6, jit: .3 });
smokeJet.addSizeGradient(0, 1.2); smokeJet.addSizeGradient(.25, 5); smokeJet.addSizeGradient(1, 9);
smokeJet.addColorGradient(0, new B.Color4(.8, .78, .75, .95)); smokeJet.addColorGradient(.4, new B.Color4(.88, .87, .85, .6));
smokeJet.addColorGradient(1, new B.Color4(.92, .92, .92, 0));
smokeJet.addLimitVelocityGradient(0, 60); smokeJet.addLimitVelocityGradient(.2, 6); smokeJet.addLimitVelocityGradient(1, 1); smokeJet.limitVelocityDamping = .8;
// each frame, after the particles move: turn every puff so its lit side faces the sun on screen, and pick the
// lighting row from how far the sun is behind the viewer (front-lit) or behind the puff (back-lit, bright rim)
{ const toCam = new V3(), R = new V3(), U = new V3(), drift = new V3(), want = new V3();
  scene.onAfterParticlesRenderingObservable.add(() => { const cam = scene.activeCamera; if (!cam) return;
    cam.getDirectionToRef(V3.Right(), R); cam.getDirectionToRef(V3.Up(), U);
    const roll = Math.atan2(-V3.Dot(sunDir, R), V3.Dot(sunDir, U)), cp = cam.globalPosition;
    // the bank slows from the blast and is carried off at most of the wind's speed, rising a little as it warms
    const dt = Math.min(.05, engine.getDeltaTime() / 1000), k = 1 - Math.exp(-dt * .9);
    windTo.scaleToRef(WINDS[windIdx].ms * .8, drift); drift.y = .25;
    // each puff also gets its own small eddy velocity, so the bank tears apart and spreads instead of moving as a block
    for (const p of smoke.particles) { if (!p._dv) p._dv = new V3(rnd(1.6), rnd(.35), rnd(1.6));
      drift.addToRef(p._dv, want); p.direction.x += (want.x - p.direction.x) * k; p.direction.y += (want.y - p.direction.y) * k; p.direction.z += (want.z - p.direction.z) * k; }
    for (const ps of [smoke, smokeJet]) for (const p of ps.particles) {
      if (p._shape === undefined) { p._shape = Math.floor(Math.random() * 4) + (ps.wisp && Math.random() < .85 ? 4 : 0); p._tw = rnd(Math.PI); }
      cp.subtractToRef(p.position, toCam); const lz = V3.Dot(sunDir, toCam.normalize());
      p.cellIndex = p._shape + 8 * (lz > .55 ? 0 : lz > .1 ? 1 : lz > -.4 ? 2 : 3);
      p.angle = roll + (p._shape < 4 ? p._tw * .13 : p._tw); } }); } // wisps barely shade, so they can turn freely
export const flash = fx('flash', 400, { minSize: 1.6, maxSize: 3, minLifeTime: .06, maxLifeTime: .14, blendMode: B.ParticleSystem.BLENDMODE_ADD,
  color1: new B.Color4(1, .8, .4, 1), color2: new B.Color4(1, .55, .2, 1), colorDead: new B.Color4(1, .3, 0, 0) });
export const splash = fx('splash', 3000, { minSize: .5, maxSize: 1.4, minLifeTime: .9, maxLifeTime: 1.8, gravity: new V3(0, -9.8, 0), jit: .5,
  color1: new B.Color4(1, 1, 1, .8), color2: new B.Color4(.85, .93, .95, .6), colorDead: new B.Color4(1, 1, 1, 0) });
export const splinter = fx('splinter', 1500, { minSize: .15, maxSize: .45, minLifeTime: .6, maxLifeTime: 1.3, gravity: new V3(0, -9.8, 0),
  color1: new B.Color4(.45, .3, .15, 1), color2: new B.Color4(.3, .2, .1, 1), colorDead: new B.Color4(.3, .2, .1, 0) });
/* ================= sound: cannon, splash, splinter (delayed by distance) ================= */
export let actx = null, noise = null, soundOn = true;
export function audio() { if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)();
  noise = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume().catch(() => {}); }
export function sound(kind, pos, gain = 1) { if (!actx || !soundOn) return;
  const d = V3.Distance(pos, scene.activeCamera.position), at = actx.currentTime + d / 343, vol = gain * Math.min(1, 70 / (d + 40));
  const src = actx.createBufferSource(); src.buffer = noise; const f = actx.createBiquadFilter(), g = actx.createGain();
  const S = { boom: ['lowpass', 520, 1.3, 1.4], splash: ['bandpass', 900, .55, .5], crack: ['highpass', 1300, .7, .16] }[kind];
  f.type = S[0]; f.frequency.value = S[1]; g.gain.setValueAtTime(vol * S[2], at); g.gain.exponentialRampToValueAtTime(.0001, at + S[3]);
  src.connect(f).connect(g).connect(actx.destination); src.start(at, Math.random()); src.stop(at + S[3] + .05);
  if (kind === 'boom') { const o = actx.createOscillator(), og = actx.createGain(); o.frequency.setValueAtTime(70, at); o.frequency.exponentialRampToValueAtTime(30, at + .4);
    og.gain.setValueAtTime(vol * .9, at); og.gain.exponentialRampToValueAtTime(.0001, at + .5); o.connect(og).connect(actx.destination); o.start(at); o.stop(at + .55); } }
/** The Sound button. */
export function toggleSound() { soundOn = !soundOn; $('snd').setAttribute('aria-pressed', soundOn); audio(); }
