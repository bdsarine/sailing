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
export let engine;
try { engine = new B.Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true, antialias: true }, false); }
catch (e) { load.textContent = 'This browser cannot run WebGL, which the demo needs.'; throw e; }
export const scene = new B.Scene(engine);
scene.clearColor = new B.Color4(.85, .8, .7, 1);
scene.fogMode = B.Scene.FOGMODE_EXP2; scene.fogDensity = .0007; scene.fogColor = new C3(.86, .8, .7);
