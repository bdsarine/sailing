// @ts-nocheck
// Lights, cameras (orbit and gunner-on-deck), post-processing, views and camera shake.
import { PHONE } from '../render/device';
import * as BABYLON from '../babylon';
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
cam.lowerRadiusLimit = 18; cam.upperRadiusLimit = 2600;   // far enough back to keep a scattered battle in frame
cam.lowerBetaLimit = .3; cam.upperBetaLimit = 1.52;        // never tilt below the horizon
cam.wheelDeltaPercentage = .01; cam.minZ = .5; cam.maxZ = 7000; cam.fov = .733;   // about 42 degrees: a slightly long lens draws the other ships in, as in the paintings
cam.attachControl(canvas, true); cam.lockedTarget = camTarget;
// gunner's eye: a camera standing on our own deck
export const gunCam = new B.UniversalCamera('gunCam', new V3(0, 5, 0), scene);
gunCam.minZ = .15; gunCam.maxZ = 7000; gunCam.fov = 1.05; gunCam.inputs.clear();
export let lookYaw = 0, lookPitch = 0, gunDir = null;
export const pipe = new B.DefaultRenderingPipeline('pp', true, scene, [cam, gunCam]);
pipe.samples = PHONE ? 2 : 4; pipe.fxaaEnabled = false; pipe.bloomEnabled = true; pipe.bloomThreshold = .9; pipe.bloomWeight = .22; pipe.bloomKernel = 64; pipe.bloomScale = .5;
pipe.imageProcessing.toneMappingEnabled = true; pipe.imageProcessing.toneMappingType = B.ImageProcessingConfiguration.TONEMAPPING_ACES;
pipe.imageProcessing.exposure = 1.08; pipe.imageProcessing.contrast = 1.12;
// the grade of each light (light.ts): on from the start, since turning it on makes the last pass's shader again; its values are free to change
export const grade = pipe.imageProcessing.colorCurves = new B.ColorCurves(); pipe.imageProcessing.colorCurvesEnabled = true;
pipe.imageProcessing.vignetteEnabled = true; pipe.imageProcessing.vignetteWeight = 1.6; pipe.imageProcessing.vignetteColor = new B.Color4(.05, .08, .12, 0);
export const VIEWS = ['Battle', 'Gunner', 'Ship', 'Free'];
export let view = 0;
export const setView = v => { view = v; $('camn').textContent = VIEWS[v]; scene.activeCamera = v === 1 ? gunCam : cam; if (v === 1) { lookYaw = lookPitch = 0; gunDir = null; } };
$('camb').addEventListener('click', () => setView((view + 1) % 4));
export let drag = null;
canvas.addEventListener('pointerdown', e => { userAt = performance.now(); if (view === 1) drag = { x: e.clientX, y: e.clientY }; else setView(3); });
// the player moving the free camera themselves: hold off the automatic tracking while they do and for a moment after
let userAt = -1e9;
canvas.addEventListener('pointermove', e => { if (e.buttons) userAt = performance.now(); });
canvas.addEventListener('wheel', () => { userAt = performance.now(); }, { passive: true });
addEventListener('pointermove', e => { if (!drag || view !== 1) return;
  lookYaw += (e.clientX - drag.x) * .004; lookPitch = Math.max(-.7, Math.min(.6, lookPitch - (e.clientY - drag.y) * .004)); drag = { x: e.clientX, y: e.clientY }; });
addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('dblclick', () => { lookYaw = lookPitch = 0; });
export let shake = 0;
export const kick = a => { shake = Math.min(1.6, shake + a); };

/** The battle view: every ship still afloat in frame with room to spare. The camera looks across the line the ships
 *  are spread along (so they sit side by side on the wide screen), on whichever side it is already nearest, and pulls
 *  back or closes in so the farthest masthead or hull stays well inside the picture: as the ships draw together it
 *  zooms in by itself. */
const FILL = .7;   // the ships may fill this much of the picture, from the centre to the edge
/** How far down the screen the ships may be (0 to 1): to the foot of it, or on a touch screen to the steering buttons. Looked
 *  up a few times a second: asking makes the browser lay the page out on the spot. */
let _hb = 1, _hbAt = -1e9;
function footOfView() { const now = performance.now(); if (now - _hbAt < 200) return _hb;
  _hbAt = now; const b = document.querySelector('.touch.steer')?.getBoundingClientRect(), H = canvas.clientHeight || innerHeight; return _hb = b?.height ? b.top / H : 1; }
function battleFrame(dt) {
  // On an upright phone there is no width to put a fleet side by side in: every ship was a speck, kilometres off. There it
  // stands behind our own ship and looks past her at her target, who is then farther up the tall picture.
  const aspect = engine.getAspectRatio(cam), tall = aspect < 1, duel = tall && !P.gone && !E.gone && E !== P;
  const live = duel ? [P, E] : SHIPS.filter(s => !s.gone);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const s of live) { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); }
  let cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const off = Math.hypot(E.x - P.x, E.z - P.z), lean = duel ? Math.min(.5, 45 / Math.max(1, off)) : 0;
  // the line they are spread along: the long axis of their positions (for two ships, the line between them)
  let sxx = 0, szz = 0, sxz = 0; for (const s of live) { const dx = s.x - cx, dz = s.z - cz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
  const across = .5 * Math.atan2(2 * sxz, sxx - szz), c1 = across + Math.PI / 2 + .35, c2 = across - Math.PI / 2 - .35;
  const want = duel ? Math.atan2(P.z - E.z, P.x - E.x) + .3 : Math.abs(wrap(c1 - cam.alpha)) < Math.abs(wrap(c2 - cam.alpha)) ? c1 : c2;
  if (duel) { cx = P.x + (E.x - P.x) * lean; cz = P.z + (E.z - P.z) * lean; }
  cam.alpha += wrap(want - cam.alpha) * Math.min(1, dt * .5);
  // the higher the camera looks down, the better ships far apart in depth stay apart on screen
  const spread = Math.hypot(x1 - x0, z1 - z0), beta = 1.36 - Math.min(.42, Math.max(0, spread - 200) / 2400);   // a scattered battle is seen from higher, looking down
  cam.beta += (beta - cam.beta) * Math.min(1, dt * .5);
  camTarget.position.x += (cx - camTarget.position.x) * Math.min(1, dt * 1.5); camTarget.position.z += (cz - camTarget.position.z) * Math.min(1, dt * 1.5); camTarget.position.y = duel ? -4 : 9;
  // how far back to stand: for each hull and masthead, the distance at which it sits inside FILL of the half-picture
  const a = cam.alpha, b = cam.beta, back = new V3(Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)), fwd = back.scale(-1);
  const right = new V3(fwd.z, 0, -fwd.x).normalize(), up = V3.Cross(fwd, right).normalize(); if (up.y < 0) up.scaleInPlace(-1);
  // (cam.fov is the picture's width when it is upright, its height when it lies: main.ts fit())
  const f0 = Math.tan(cam.fov / 2), t0 = tall ? f0 / aspect : f0, tanH = (tall ? f0 : f0 * aspect) * FILL, T = camTarget.position;
  // up the picture they may go to FILL; down only to just above the steering buttons, if there are any
  const hb = footOfView();
  const tUp = t0 * FILL, tDown = t0 * Math.max(.15, Math.min(FILL, (2 * hb - 1) * .9));   // hb: where they start, from the top
  let need = 60;
  for (const s of live) { const half = (s.C.Z1 - s.C.Z0) / 2 + 4;   // her own length, and a little sea round her
    for (const y of [0, s.C.flagY + 3]) { const p = new V3(s.x - T.x, y - T.y, s.z - T.z), d = V3.Dot(p, fwd), xs = Math.abs(V3.Dot(p, right)) + half, ys = V3.Dot(p, up);
      need = Math.max(need, xs / tanH - d, (ys + 2) / tUp - d, (-ys + 2) / tDown - d, 40 - d); } }
  need = Math.min(duel ? 150 * sizeK(P.C) : cam.upperRadiusLimit, need);
  cam.radius += (need - cam.radius) * Math.min(1, dt * (need > cam.radius ? .9 : .4));   // back off quickly, close in gently
}

/** How much bigger than the sloop a ship is, for camera distances (the man-of-war: about twice her length, three
 *  times her height of mast): 1 for the sloop; the schooner about 1.2, the frigate 2, the 74 2.6. */
export const sizeK = C => Math.max(1, Math.pow(C.L / 17.4, .9));
/** Where the gunner stands (ship coordinates), side: the side the enemy is on. On the sloop and brigantine (and the
 *  schooner), a little to the other side of the deck, eyes 2.8 m above the waterline (1.75 m above the deck). On a great ship, amidships in the waist on the engaged
 *  side's gangway, his eye about 0.85 m above the rail (deck + 1.7 is at the rail itself on her tall bulwarks, which
 *  would hide everything but the sky), so he looks over her side and across the water at the enemy. */
export function gunEye(C, side) {
  // the schooner: in her waist between the masts, abreast the guns, eyes 1.75 m above her deck (as the sloop's)
  if (C.rig === 'schooner') { const z = (C.MAST_Z + C.FORE_Z) / 2 - 1; return new V3(-side * .6, C.deckAt(z) + 1.75, z); }
  if (C.rig !== 'ship') return new V3(-side * .6, 2.8, .9);
  // in the fore part of the waist (z about 7: the waist runs -2.9..10.2), 3 m forward of the entering port's gilt
  // pediment (by the mainmast, build_manofwar.py choose_entry) and 3.5 m short of the forecastle's breast rail.
  // The frigate and the 74 have gangways along the sides of the open waist (frigate.json / seventyfour.json gangways):
  // there he stands on the engaged side's gangway, eyes 1.6 m above its planks, looking over the rail
  const z = (C.MAST_Z + C.FORE_Z) / 2 - .5, rail = C.topY(C.sAt(z)), gw = C.J?.gangways;
  const y = Math.max(C.deckAt(z) + 1.7, rail + .85, gw ? gw.y + 1.6 : 0);
  return new V3(side * Math.max(0, C.sideX(z, rail) - (gw ? gw.w * .6 : 1.4)), y, z); }
/** A great ship's gunner looks out over her side, within this much (radians) of the beam: an enemy fine on the bow or
 *  quarter would otherwise turn his eye along her own deck, at the bulkheads, the boats and the rigging. */
const GUN_ARC = .55;
/** (Not in use: the player found it made the free view worse.) Free view: swing round by itself to keep the ship you are fighting (E) in the picture, looking past your ship
 *  toward her, so she doesn't drift out of frame while you are busy steering and firing. Only once she is near the
 *  edge (a dead zone in the middle leaves the view alone), gently, and never while you are moving the camera
 *  yourself (and for 2.5 s after). It stands aside altogether when enemies are close on BOTH sides of you, so
 *  lining up a broadside on one ship never flips the view round to the other. */
const TRACK_NEAR = 500, TRACK_DEAD = .32, TRACK_HOLD = .18;
function trackTarget(dt) {
  if (performance.now() - userAt < 2500 || !E || !fighting(E) || E.team === P.team) return;
  let port = false, stbd = false;
  for (const o of foesOf(P)) { if (!fighting(o) || Math.hypot(o.x - P.x, o.z - P.z) > TRACK_NEAR) continue;
    if (wrap(Math.atan2(o.x - P.x, o.z - P.z) - P.hdg) > 0) stbd = true; else port = true; }
  if (port && stbd) return;
  // the arc camera sits at target + r*(cos a, ., sin a) and looks back at it: to look from our ship toward her,
  // stand on the far side of our ship from her
  const want = Math.atan2(-(E.z - P.z), -(E.x - P.x)), err = wrap(want - cam.alpha);
  if (Math.abs(err) < TRACK_DEAD) return;
  cam.alpha += (err - Math.sign(err) * TRACK_HOLD) * Math.min(1, dt * .9);
}

/** Place the active camera: battle overview, boarding view, gunner on deck, chase or free. */
export function updateCamera(dt) {
  // camera
  const dist = Math.hypot(E.x - P.x, E.z - P.z);
  if (board && view !== 3) { boardCam(dt);
  } else if (view === 0 && SHIPS.filter(s => !s.gone).length > 1) { battleFrame(dt);
  } else if (view === 1) { // gunner: standing on our deck behind the guns, eyes on her
    const wm = P.root.getWorldMatrix(), side = E.gone ? 1 : (wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) > 0 ? 1 : -1);
    const eye = V3.TransformCoordinates(gunEye(P.C, side), wm); gunCam.position.copyFrom(eye);
    const look = E.gone ? V3.TransformNormal(new V3(side, 0, 0), wm) : new V3(E.x, E.y + 3, E.z).subtract(eye);
    look.y = Math.max(-.2, Math.min(.2, look.y / Math.max(1, Math.hypot(look.x, look.z)))) * Math.hypot(look.x, look.z);
    if (P.C.rig === 'ship') { const h = Math.hypot(look.x, look.z), rel = wrap(Math.atan2(look.x, look.z) - P.hdg), beam = side * Math.PI / 2;
      const a = P.hdg + beam + Math.max(-GUN_ARC, Math.min(GUN_ARC, wrap(rel - beam))); look.x = Math.sin(a) * h; look.z = Math.cos(a) * h; }
    look.normalize();
    gunDir = gunDir ? V3.Lerp(gunDir, look, Math.min(1, dt * 3)).normalize() : look;
    const yaw = Math.atan2(gunDir.x, gunDir.z) + lookYaw, pitch = Math.asin(gunDir.y) + lookPitch;
    gunCam.setTarget(eye.add(new V3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).scale(60)));
    gunCam.upVector = V3.Lerp(V3.Up(), V3.TransformNormal(V3.Up(), wm), .75).normalize(); // the horizon tilts with the deck
  } else { const k = sizeK(P.C), ty = P.y + 7 * k;
    // follow her exactly over the water but ease the height, so her heave in a seaway doesn't jerk the whole view
    camTarget.position.copyFromFloats(P.x, Math.abs(camTarget.position.y - ty) > 6 ? ty : camTarget.position.y + (ty - camTarget.position.y) * Math.min(1, dt * 1.5), P.z);
    if (view === 2 || view === 1) { const want = Math.atan2(-Math.cos(P.hdg), -Math.sin(P.hdg)) + .55; cam.alpha += wrap(want - cam.alpha) * Math.min(1, dt * .8);
      cam.radius += (55 * k - cam.radius) * Math.min(1, dt * .8); } }
  if (shake > .01) { const j = new V3(rnd(1), rnd(1), rnd(1)).scale(shake * (view === 1 ? .12 : .9));
    if (view === 1) gunCam.position.addInPlace(j); else camTarget.position.addInPlace(j); shake *= Math.exp(-dt * 5); }
  keepAboveSea();
}
/** The orbit camera never goes under the water: if its height over the target would put it below the wave under it
 *  (plus a margin), tilt it back up. Runs after every view has placed it, so dragging, zooming and the battle framing
 *  all stop at the surface. */
function keepAboveSea() {
  if (scene.activeCamera !== cam) return;
  const tp = cam.target, r = cam.radius, x = tp.x + r * Math.cos(cam.alpha) * Math.sin(cam.beta), z = tp.z + r * Math.sin(cam.alpha) * Math.sin(cam.beta);
  const floor = waveHeight(x, z, t) + 2.5;
  if (tp.y + r * Math.cos(cam.beta) < floor) cam.beta = Math.acos(Math.max(-1, Math.min(1, (floor - tp.y) / r)));
}
