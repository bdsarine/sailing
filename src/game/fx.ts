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
export const smoke = fx('smoke', 3000, { minSize: 2, maxSize: 4, minLifeTime: 14, maxLifeTime: 24, jit: .6, blendMode: B.ParticleSystem.BLENDMODE_STANDARD });
smoke.addSizeGradient(0, 2); smoke.addSizeGradient(.1, 8); smoke.addSizeGradient(1, 22);
smoke.addColorGradient(0, new B.Color4(.95, .93, .9, .7)); smoke.addColorGradient(.3, new B.Color4(.86, .85, .83, .45)); smoke.addColorGradient(1, new B.Color4(.8, .8, .8, 0));
smoke.addLimitVelocityGradient(0, 14); smoke.addLimitVelocityGradient(.08, 6); smoke.limitVelocityDamping = .92;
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
