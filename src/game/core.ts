// @ts-nocheck
// Engine, scene and small DOM helpers shared by everything.
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';


export const $ = id => document.getElementById(id);
export const load = $('load');
export const B = BABYLON, V3 = B.Vector3, C3 = B.Color3, D2R = Math.PI / 180;
export const canvas = $('c');
/** WebGPU when the browser has it (the FFT ocean needs compute shaders); WebGL 2 otherwise, or with ?webgl in the URL. */
const wantGPU = !/[?&]webgl\b/.test(location.search) && !!navigator.gpu && await B.WebGPUEngine.IsSupportedAsync.catch(() => false);
export let engine, useGPU = false;
if (wantGPU) try {
  engine = new B.WebGPUEngine(canvas, { antialias: true, stencil: true, adaptToDeviceRatio: false }); await engine.initAsync(); useGPU = true;
  if (import.meta.env.DEV) engine._device.addEventListener('uncapturederror', e => console.warn('GPU validation: ' + e.error.message.slice(0, 600)));
  engine._device.lost.then(i => console.warn('WebGPU device lost: ' + i.reason + ' ' + i.message));
} catch (e) { console.warn('WebGPU failed to start, using WebGL:', e); engine?.dispose?.(); engine = null; }
// the battle lab (tools/lab) runs the whole simulation in Node with no screen: a NullEngine draws nothing
if (!engine && globalThis.__HEADLESS) engine = new B.NullEngine();
if (!engine) try { engine = new B.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, antialias: true }, false); }
catch (e) { load.textContent = 'This browser cannot run WebGL or WebGPU, which the game needs.'; throw e; }
export const scene = new B.Scene(engine);
scene.clearColor = new B.Color4(.85, .8, .7, 1);
scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .0007; scene.fogColor = new C3(.86, .8, .7);
