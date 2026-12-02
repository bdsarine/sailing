// @ts-nocheck
// Aim guide: runs the ballistics ahead to draw the arc and landing ring.
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= aim guide: the same ballistics, run ahead without scatter ================= */
export const aimMat = new B.StandardMaterial('aimM', scene); aimMat.disableLighting = true; aimMat.emissiveColor = new C3(1, .8, .38);
export const onMat = new B.StandardMaterial('onM', scene); onMat.disableLighting = true; onMat.emissiveColor = new C3(1, .38, .26);
export const dotBase = B.MeshBuilder.CreateSphere('aimDot', { diameter: .7, segments: 6 }, scene); dotBase.material = aimMat; dotBase.position.y = -2000; dotBase.isPickable = false;
export const DOTS = 44, dots = []; for (let i = 0; i < DOTS; i++) { const d = dotBase.createInstance('ad'); d.isPickable = false; dots.push(d); }
export const ring = B.MeshBuilder.CreateTorus('aimRing', { diameter: 2, thickness: .14, tessellation: 56 }, scene); ring.material = aimMat; ring.isPickable = false;
export function predict(s, side, kind, elev, tgt = E, az = 0) {
  const a = AMMO[kind], g = s.guns.filter(q => q.side === side)[1], wm = s.root.getWorldMatrix(), e = (elev + gunLay(s, side)) * D2R;
  let p = V3.TransformCoordinates(g.muzzle, wm);
  const v = V3.TransformNormal(new V3(side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az)), wm).normalize().scale(a.v0).add(s.vel);
  const pts = [p.clone()], h = 1 / 60, wv = windTo.scale(WINDS[windIdx].ms); let hit = null, end = null;
  for (let i = 0; i < 360 && !end; i++) {
    const rel = v.subtract(wv), sp = rel.length(), kk = dragK(a, sp); v.addInPlace(rel.scale(-kk * sp * h)); v.y -= G * h;
    const np = p.add(v.scale(h));
    if (!tgt.gone) { const la = V3.TransformCoordinates(p, tgt.inv), lb = V3.TransformCoordinates(np, tgt.inv), th = segBox(la, lb, tgt.C.HULL_BOX[0], tgt.C.HULL_BOX[1]);
      if (th >= 0) { end = V3.Lerp(p, np, th); hit = 'hull'; }
      else if (!hit && segBox(la, lb, tgt.C.RIG_BOX[0], tgt.C.RIG_BOX[1]) >= 0) hit = 'rig'; }
    if (!end && np.y < 2.5 && i > 2 && np.y <= waveHeight(np.x, np.z, t)) end = np;
    p = end || np; pts.push(p.clone()); }
  return { pts, end: p, hit, range: Math.hypot(p.x - pts[0].x, p.z - pts[0].z) };
}
export let aimTick = 0;
export function updateAim() {
  const show = aimOn && !P.sinking && !ended && !board;
  if (!show) { dots.forEach(d => d.setEnabled(false)); ring.setEnabled(false); $('aimtxt').textContent = ''; return; }
  if ((aimTick ^= 1)) return; // every other frame is plenty
  const rb = E.gone ? 1 : wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg), side = rb > 0 ? 1 : -1, si = side < 0 ? 0 : 1;
  const kind = P.load[si] >= 1 ? P.loaded[si] : P.ammo, r = predict(P, side, kind, P.elev), n = r.pts.length;
  const on = r.hit === 'hull', m = on ? onMat : aimMat;
  dotBase.material = m; ring.material = m;
  dots.forEach((d, i) => { const q = r.pts[Math.round(i / (DOTS - 1) * (n - 1))]; d.setEnabled(true); d.position.copyFrom(q);
    d.scaling.setAll(Math.max(.25, Math.min(7, V3.Distance(q, scene.activeCamera.position) / 80))); });
  ring.setEnabled(true); ring.position.copyFrom(r.end);
  // the ring shows where most of the broadside will fall: it grows with range (see discharge in gunnery.ts)
  { const a = AMMO[kind], sig = .55 * (P.first[si] ? .6 : 1) + a.spread * .5, d = V3.Distance(r.end, P.root.position), rad = Math.max(1, d * Math.tan(sig * 1.2 * D2R) * 1.3);
    ring.scaling.set(rad, 1, rad); } if (!on) ring.position.y = waveHeight(r.end.x, r.end.z, t) + .15;
  const spread = Math.max(2.5, r.range * Math.tan((AMMO[kind].spread + .18) * D2R)); ring.scaling.setAll(spread);
  const name = side < 0 ? 'Port' : 'Starboard';
  let txt;
  if (on) txt = `<b class="on">on target</b>`;
  else if (E.gone) txt = `lands ≈ ${Math.round(r.range)} m out`;
  else { const dE = Math.hypot(E.x - P.x, E.z - P.z), dL = Math.hypot(r.end.x - P.x, r.end.z - P.z);
    txt = r.hit === 'rig' ? `<b>high</b>` : dL < dE ? `<b>short</b> ${Math.round(dE - dL)} m` : `<b>over</b> ${Math.round(dL - dE)} m`; }
  $('aimtxt').innerHTML = `${name}: ${txt}`;
}

export let aimOn = true;
export const setAim = on => { aimOn = on; $('aimb').setAttribute('aria-pressed', on); };
$('aimb').addEventListener('click', () => setAim(!aimOn));
