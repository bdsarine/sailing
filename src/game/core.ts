// @ts-nocheck
// Engine, scene and small DOM helpers shared by everything.
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { PHONE, IOS } from '../render/device';
import { TRIAL } from '../render/trial';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';


export const $ = id => document.getElementById(id);
export const load = $('load');
export const B = BABYLON, V3 = B.Vector3, C3 = B.Color3, D2R = Math.PI / 180;
export const canvas = $('c');
/** WebGPU when the browser has it (the FFT ocean needs compute shaders); WebGL 2 otherwise, or with ?webgl in the URL.
 *  Also WebGL 2 on an iPhone or iPad (?webgpu forces the other), and after WebGPU was lost while the game was loading. */
const GAVE_UP = 'sailing.webgpuLost';
const lostBefore = () => { try { return sessionStorage.getItem(GAVE_UP) === '1'; } catch { return false; } };
const wantGPU = !/[?&]webgl\b/.test(location.search) && (/[?&]webgpu\b/.test(location.search) || (TRIAL.on ? !TRIAL.simple : !IOS) && !lostBefore()) && !!navigator.gpu && await B.WebGPUEngine.IsSupportedAsync.catch(() => false);
export let engine, useGPU = false;
if (wantGPU) try {
  engine = new B.WebGPUEngine(canvas, { antialias: !PHONE, stencil: true, adaptToDeviceRatio: false }); await engine.initAsync(); useGPU = true;
  if (import.meta.env.DEV) engine._device.addEventListener('uncapturederror', e => console.warn('GPU validation: ' + e.error.message.slice(0, 600)));
  engine._device.lost.then(i => { console.warn('WebGPU device lost: ' + i.reason + ' ' + i.message);
    // lost while the battle is still being made ready (behind the loading screen or the chart), it would never appear: start again, once, with WebGL
    if (i.reason !== 'destroyed' && (TRIAL.on || !load.classList.contains('gone') || document.body.classList.contains('making')) && !lostBefore()) try { sessionStorage.setItem(GAVE_UP, '1'); if (lostBefore()) location.reload(); } catch { /* no storage: it could go round for ever */ } });
} catch (e) { console.warn('WebGPU failed to start, using WebGL:', e); engine?.dispose?.(); engine = null; }
TRIAL.stage(useGPU ? 'loading' : '');
// the battle lab (tools/lab) runs the whole simulation in Node with no screen: a NullEngine draws nothing
if (!engine && globalThis.__HEADLESS) engine = new B.NullEngine();
// (a phone's canvas only takes the finished picture, whose edges are smoothed before that (camera.ts): smoothing it again cost some 30 MB for nothing)
if (!engine) try { engine = new B.Engine(canvas, !PHONE, { preserveDrawingBuffer: true, stencil: true, antialias: !PHONE }, false); }
catch (e) { load.textContent = 'This browser cannot run WebGL or WebGPU, which the game needs.'; throw e; }
/** The naval battle's scene, except while onStage() is building something for another. */
export let scene = new B.Scene(engine);
/** Build something of the battle's (a ship: ship.ts, rig.ts, model.ts...) for another scene on this engine: whatever
 *  build() makes, it makes there. build() must finish before it returns (no await inside); what it leaves behind to run
 *  every frame has to look its scene up from its own mesh. */
export function onStage(stage, build) { const home = scene; scene = stage; try { return build(); } finally { scene = home; } }
scene.clearColor = new B.Color4(.85, .8, .7, 1);
scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .0007; scene.fogColor = new C3(.86, .8, .7);
