// @ts-nocheck
// Sun, wind and swell state, the sky and sea meshes, and the world clock.
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene, useGPU } from './core';
import { setHeightProvider } from '../sim/waves';
import { OceanGPU } from '../render/oceanGPU';
import { PAL, PAL_UNIFORMS, applyPal } from '../render/palette';

/* ================= world: sun, wind, waves ================= */
export const SUN_AZ = 228 * D2R, SUN_EL = 17 * D2R;
/** Toward the sun. Changed in place by light.ts for the time of day. */
export const sunDir = new V3(Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL));
export const WINDS = [{ name: 'Light', q: .5, f: .62, ms: 3.5, sub: 'Light airs from the east-north-east' },
               { name: 'Trade', q: .8, f: 1, ms: 7, sub: 'Trade wind from the east-north-east' },
               { name: 'Fresh', q: 1.12, f: 1.12, ms: 10, sub: 'Fresh trade wind, white horses about' }];
export let windIdx = 1, waveScale = .8, wf = 65 * D2R;
export let WIND_FROM = 65 * D2R; // set at random for each battle
registerShaders(B);
export const sky = B.MeshBuilder.CreateSphere('sky', { diameter: 5000, segments: 24, sideOrientation: B.Mesh.BACKSIDE }, scene);
sky.infiniteDistance = true;
export const skyMat = new B.ShaderMaterial('skyM', scene, { vertex: 'sky', fragment: 'sky' }, { attributes: ['position'], uniforms: ['worldViewProjection', 'sunDir', 'time', ...PAL_UNIFORMS] });
skyMat.backFaceCulling = false; skyMat.disableDepthWrite = true; sky.material = skyMat; sky.applyFog = false;
export const SEA = 2600, CELLS = 440;
export const sea = B.MeshBuilder.CreateGround('sea', { width: SEA, height: SEA, subdivisions: CELLS }, scene);
export const seaMat = new B.ShaderMaterial('seaM', scene, { vertex: 'sea', fragment: 'sea' },
  { attributes: ['position'], uniforms: ['world', 'viewProjection', 'time', 'waves', 'camPos', 'sunDir', 'rough', 'ships', 'shipK', 'focus', ...PAL_UNIFORMS] });
seaMat.backFaceCulling = false; sea.material = seaMat; sea.alwaysSelectAsActiveMesh = true;
/** WebGPU: the FFT ocean replaces the Gerstner sea (which stays as the WebGL fallback). */
export const ocean = useGPU ? new OceanGPU(scene, sky, sunDir, PAL) : null;
if (ocean) { sea.dispose(); seaMat.dispose(); skyMat.dispose(); setHeightProvider((x, z) => ocean.heightAt(x, z)); }
/** Where each hull is, for the sea shader: [x, z, heading, speed] x 4. */
export function setSeaShips(a, k) { if (ocean) for (let i = 0; i < 4; i++) ocean.setShip(i, a[i * 4], a[i * 4 + 1], a[i * 4 + 2], a[i * 4 + 3], k[i * 4], k[i * 4 + 1], k[i * 4 + 2]);
  else { seaMat.setArray4('ships', Array.from(a)); seaMat.setArray4('shipK', Array.from(k)); } }
export const POINT_WORDS = { N: 'north', E: 'east', S: 'south', W: 'west' };
export const pointName = rad => { const c = COMPASS[Math.round((((rad / D2R) % 360) + 360) % 360 / 22.5) % 16];
  return c.length === 3 ? `${POINT_WORDS[c[0]]}-${POINT_WORDS[c[1]]}${POINT_WORDS[c[2]]}` : c.split('').map(ch => POINT_WORDS[ch]).join('-'); };
export const windSub = () => `${['Light airs', 'A steady breeze', 'A fresh wind'][windIdx]} from the ${pointName(WIND_FROM)}`;
export const sailable = (h, minOff) => { for (let i = 0; i < 36; i++) { if (Math.abs(wrap(WIND_FROM - h)) >= minOff * D2R) return h; h = wrap(h + 10 * D2R); } return h; };
export let t = 0;
export const windTo = new V3();
/** Advance the clock, the swell and the gently shifting wind. */
export function advanceWorld(dt) {
  t += dt;
  waveScale += (WINDS[windIdx].q - waveScale) * Math.min(1, dt * .4); setWaves(WIND_FROM, waveScale);
  wf = WIND_FROM + Math.sin(t * .05) * 5 * D2R + Math.sin(t * .13) * 2 * D2R;
  windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
}
/** A random wind for a fresh battle: any direction, usually a steady breeze. */
export function randomizeWind() {
  WIND_FROM = Math.random() * Math.PI * 2; wf = WIND_FROM;
  windIdx = [0, 1, 1, 1, 2][Math.floor(Math.random() * 5)]; waveScale = WINDS[windIdx].q; setWaves(WIND_FROM, waveScale);
  windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
  $('wind').textContent = 'Wind: ' + WINDS[windIdx].name; $('sub').textContent = windSub();
}
/** The Wind button: light, trade, fresh. */
export function cycleWind() { windIdx = (windIdx + 1) % 3; $('wind').textContent = 'Wind: ' + WINDS[windIdx].name; $('sub').textContent = windSub(); }
/** Keep the sea mesh centred where the camera looks and feed the sky and sea shaders. */
export function updateWorldVisuals(px, pz) {
  if (ocean) { ocean.setWind(windIdx, new V3(-Math.sin(WIND_FROM), 0, -Math.cos(WIND_FROM))); ocean.update(t, scene.activeCamera); return; } // the mean wind: the spectrum is rebuilt only when it really changes
  // pulled far back, the camera would see past the patch of sea: stretch it (coarser cells far off, where nobody can tell)
  const k = Math.max(1, (scene.activeCamera.radius || 0) / 550); sea.scaling.x = sea.scaling.z = k;
  const cell = SEA / CELLS * k; sea.position.x = Math.round(px / cell) * cell; sea.position.z = Math.round(pz / cell) * cell;
  skyMat.setVector3('sunDir', sunDir); skyMat.setFloat('time', t); applyPal(skyMat); applyPal(seaMat);
  seaMat.setFloat('time', t); seaMat.setArray4('waves', Array.from(waveVec));
  seaMat.setVector3('camPos', scene.activeCamera.position); seaMat.setFloat('focus', Math.max(0, (scene.activeCamera.radius || 0) - 150)); seaMat.setVector3('sunDir', sunDir); seaMat.setFloat('rough', .7 + .3 * waveScale);
}
