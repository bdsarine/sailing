// @ts-nocheck
// The guarda costa's captain: pursuit, yawing to fire, gun-laying, morale.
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
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, E, SHIPS, sailShip } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= the guarda costa's captain ================= */
export function thinkAI(dt) {
  if ((E.think -= dt) > 0 || E.gone) return; E.think = .4;
  if (E.struck || E.sinking || board) { E.steer = 0; return; }
  const dx = P.x - E.x, dz = P.z - E.z, dist = Math.hypot(dx, dz), brg = Math.atan2(dx, dz);
  const R = P.sinking ? 900 : 190, readySide = E.load[1] >= .9 ? 1 : E.load[0] >= .9 ? -1 : 0;
  let best = E.hdg, bestScore = -1e9;
  for (let d = 0; d < 360; d += 10) { const h = d * D2R, off = Math.abs(wrap(wf - h)) / D2R; if (off < 58) continue;
    const sp = polar(off) * 5.6, nx = E.x + Math.sin(h) * sp * 20, nz = E.z + Math.cos(h) * sp * 20;
    const nd = Math.hypot(P.x + P.vel.x * 20 - nx, P.z + P.vel.z * 20 - nz);
    let sc = -Math.abs(nd - R) / (dist > 400 ? 50 : 90) + sp * .06 - Math.abs(wrap(h - E.hdg)) / Math.PI * .5;
    if (dist < 420) { const rb = wrap(brg - h) / D2R, err = readySide ? Math.abs(rb - readySide * 90) : Math.min(Math.abs(rb - 90), Math.abs(rb + 90)); sc -= err / 90 * (dist < 300 ? 1.8 : .8);
      // a good captain crosses the enemy's bow or stern: there his whole broadside bears and hers cannot
      const ax = wrap(Math.atan2(nx - P.x, nz - P.z) - P.hdg); if (readySide) sc += Math.abs(Math.cos(ax)) * 1.1; }
    if (sc > bestScore) { bestScore = sc; best = h; } }
  // yaw to fire: in a chase, swing broadside-on for a moment, fire, then resume the chase
  if (dist < 500 && !P.sinking) { let yaw = null, cost = 1e9;
    for (const sd of [1, -1]) { if (E.load[sd < 0 ? 0 : 1] < 1) continue; const h = wrap(brg - sd * Math.PI / 2);
      if (Math.abs(wrap(wf - h)) / D2R < 56) continue; const c = Math.abs(wrap(h - E.hdg)); if (c < cost) { cost = c; yaw = h; } }
    if (yaw !== null) best = yaw; }
  { const ax = wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) / D2R, rbE = Math.abs(Math.abs(wrap(brg - E.hdg) / D2R) - 90);
    if (dist < 450 && rbE < 25 && t > E.warnAt && (Math.abs(ax) < 28 || Math.abs(ax) > 152)) { E.warnAt = t + 18;
      say(Math.abs(ax) < 28 ? 'She is crossing our bow!' : 'She is crossing our stern!', true); } }
  E.want = best; E.steer = Math.max(-1, Math.min(1, wrap(E.want - E.hdg) / (25 * D2R)));
  // shot: chain to cripple at middle range (the Spanish wanted prizes), round close in, grape very close
  E.ammo = dist < 120 ? 'grape' : dist > 150 && dist < 290 && P.rig > 55 && Math.random() < .5 ? 'chain' : 'round'; // chain only where it carries
  // fire when the target sits on the beam, in range, and the deck is near level on that side
  const rb = wrap(brg - E.hdg) / D2R, side = rb > 0 ? 1 : -1, si = side < 0 ? 0 : 1;
  const opening = (P.vel.x * dx + P.vel.z * dz) / Math.max(1, dist) > 0; // is she running from us?
  E.sail = dist < 230 && !opening ? 1 : 2; // chase under full sail; fighting sail only once alongside
  const err = rb - side * 90;
  if (!P.sinking && Math.abs(err) < 16 && dist < 700 && E.load[si] >= 1) {
    // train the guns with handspikes (up to 12 degrees), then lay them by working the shot out properly
    const az = Math.max(-12, Math.min(12, -side * err)) * D2R, kind = E.loaded[si];
    const base = elevFor(kind, dist) + Math.atan2(1.4, dist) / D2R - rollOf(E, side);
    for (const d of [0, .25, -.25, .5, -.5, .9, -.9, 1.4, -1.4, 2]) { const e = base + d; if (e < -3 || e > 9) continue;
      if (predict(E, side, kind, e, P, az).hit === 'hull') { E.elev = e; E.train = az; fire(E, side); break; } } }
}

export function aiMorale() { if (E.struck || E.sinking) return;
  const m = .5 * E.crew / E.crew0 + .3 * E.hull / 100 + .2 * (1 - E.flood / 100);
  if (m < .38 || E.rig < 5 && E.hull < 35) E.struck = true; }
