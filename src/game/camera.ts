// @ts-nocheck
// Lights, cameras (orbit and gunner-on-deck), post-processing, views and camera shake.
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= light, camera, post ================= */
export const hemi = new B.HemisphericLight('hemi', new V3(0, 1, 0), scene);
hemi.intensity = .55; hemi.diffuse = new C3(.75, .85, 1); hemi.groundColor = new C3(.12, .2, .24);
export const sun = new B.DirectionalLight('sun', sunDir.scale(-1), scene); sun.intensity = 2.1; sun.diffuse = new C3(1, .86, .66);
export const camTarget = new B.TransformNode('camT', scene);
export const cam = new B.ArcRotateCamera('cam', 0, 1.4, 260, camTarget.position, scene);
cam.lowerRadiusLimit = 18; cam.upperRadiusLimit = 900; cam.lowerBetaLimit = .3; cam.upperBetaLimit = 1.52;
cam.wheelDeltaPercentage = .01; cam.minZ = .5; cam.maxZ = 7000; cam.fov = .9;
cam.attachControl(canvas, true); cam.lockedTarget = camTarget;
// gunner's eye: a camera standing on our own deck
export const gunCam = new B.UniversalCamera('gunCam', new V3(0, 5, 0), scene);
gunCam.minZ = .15; gunCam.maxZ = 7000; gunCam.fov = 1.05; gunCam.inputs.clear();
export let lookYaw = 0, lookPitch = 0, gunDir = null;
export const pipe = new B.DefaultRenderingPipeline('pp', true, scene, [cam, gunCam]);
pipe.samples = 4; pipe.fxaaEnabled = false; pipe.bloomEnabled = true; pipe.bloomThreshold = .9; pipe.bloomWeight = .22; pipe.bloomKernel = 32; pipe.bloomScale = .5;
pipe.imageProcessing.toneMappingEnabled = true; pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
pipe.imageProcessing.exposure = 1.08; pipe.imageProcessing.contrast = 1.12;
pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.6; pipe.imageProcessing.vignetteColor = new B.Color4(.05, .08, .12, 0);
export const VIEWS = ['Battle', 'Gunner', 'Ship', 'Free'];
export let view = 0;
export const setView = v => { view = v; $('camb').textContent = 'View: ' + VIEWS[v]; scene.activeCamera = v === 1 ? gunCam : cam; if (v === 1) { lookYaw = lookPitch = 0; gunDir = null; } };
$('camb').addEventListener('click', () => setView((view + 1) % 4));
export let drag = null;
canvas.addEventListener('pointerdown', e => { if (view === 1) drag = { x: e.clientX, y: e.clientY }; else setView(3); });
addEventListener('pointermove', e => { if (!drag || view !== 1) return;
  lookYaw += (e.clientX - drag.x) * .004; lookPitch = Math.max(-.7, Math.min(.6, lookPitch - (e.clientY - drag.y) * .004)); drag = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('dblclick', () => { lookYaw = lookPitch = 0; });
export let shake = 0;
export const kick = a => { shake = Math.min(1.6, shake + a); };

/** Place the active camera: battle overview, boarding view, gunner on deck, chase or free. */
export function updateCamera(dt) {
  // camera
  const dist = Math.hypot(E.x - P.x, E.z - P.z);
  if (board && view !== 3) { boardCam(dt);
  } else if (view === 0 && !E.gone) { const mx = P.x + (E.x - P.x) * .45, mz = P.z + (E.z - P.z) * .45;
    camTarget.position.copyFromFloats(mx, 9, mz);
    const across = Math.atan2(E.z - P.z, E.x - P.x), c1 = across + Math.PI / 2 + .35, c2 = across - Math.PI / 2 - .35;
    const want = Math.abs(wrap(c1 - cam.alpha)) < Math.abs(wrap(c2 - cam.alpha)) ? c1 : c2;
    cam.alpha += wrap(want - cam.alpha) * Math.min(1, dt * .5);
    cam.radius += (Math.min(520, Math.max(60, dist * .55 + 34)) - cam.radius) * Math.min(1, dt * .6);
    cam.beta += (1.4 - cam.beta) * Math.min(1, dt * .5);
  } else if (view === 1) { // gunner: standing on our deck behind the guns, eyes on her
    const wm = P.root.getWorldMatrix(), side = E.gone ? 1 : (wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) > 0 ? 1 : -1);
    const eye = V3.TransformCoordinates(new V3(-side * .6, 2.8, .9), wm); gunCam.position.copyFrom(eye);
    const look = E.gone ? V3.TransformNormal(new V3(side, 0, 0), wm) : new V3(E.x, E.y + 3, E.z).subtract(eye);
    look.y = Math.max(-.2, Math.min(.2, look.y / Math.max(1, Math.hypot(look.x, look.z)))) * Math.hypot(look.x, look.z); look.normalize();
    gunDir = gunDir ? V3.Lerp(gunDir, look, Math.min(1, dt * 3)).normalize() : look;
    const yaw = Math.atan2(gunDir.x, gunDir.z) + lookYaw, pitch = Math.asin(gunDir.y) + lookPitch;
    gunCam.setTarget(eye.add(new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).scale(60)));
    gunCam.upVector = V3.Lerp(V3.Up(), V3.TransformNormal(V3.Up(), wm), .75).normalize(); // the horizon tilts with the deck
  } else { camTarget.position.copyFromFloats(P.x, P.y + 7, P.z);
    if (view === 2 || view === 1) { const want = Math.atan2(-Math.cos(P.hdg), -Math.sin(P.hdg)) + .55; cam.alpha += wrap(want - cam.alpha) * Math.min(1, dt * .8);
      cam.radius += (55 - cam.radius) * Math.min(1, dt * .8); } }
  if (shake > .01) { const j = new V3(rnd(1), rnd(1), rnd(1)).scale(shake * (view === 1 ? .12 : .9));
    if (view === 1) gunCam.position.addInPlace(j); else camTarget.position.addInPlace(j); shake *= Math.exp(-dt * 5); }
}
