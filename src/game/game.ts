// @ts-nocheck
// Battle flow: random setup, end screens, restart, boarding test.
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
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

export let ended = false, endAt = 0;
export function checkEnd() { if (ended) return;
  let title = '', text = '';
  if (board && board.lost) { title = 'Your sloop is taken'; text = `The Spaniards carried your deck. ${P.crew} of your men are prisoners.`; }
  else if (E.struck && !E.sinking && board && board.won) { title = 'Her deck is yours'; text = `Your boarders carried the guarda costa. ${E.crew} Spaniards have thrown down their arms; you lost ${board.pStart - P.crew} men. She is your prize.`; }
  else if (E.struck && !E.sinking) { title = 'She strikes her colours'; text = `The guarda costa hauls down her flag with ${E.crew} men left standing. She is your prize.`; }
  else if (E.sinking) { title = 'The guarda costa founders'; text = 'Too many holes between wind and water. There will be no prize today.'; }
  else if (P.sinking) { title = 'Your sloop is sinking'; text = 'The pumps could not keep up. Take to the boats.'; }
  else if (P.crew < 14) { title = 'Your crew is broken'; text = 'Too few hands to work the guns and sails. You strike your colours.'; P.struck = true; }
  if (!title) return;
  if (!endAt) { endAt = t + 4; if (E.struck && !E.sinking) say('She strikes! Her colours are coming down.'); return; }
  if (t < endAt) return;
  ended = true; $('endT').textContent = title; $('endP').textContent = text; $('end').hidden = false; }
export function announce() { const up = Math.abs(wrap(WIND_FROM - E.sightedFrom)) < Math.PI / 2;
  say(`${windSub()}. A Spanish guarda costa is sighted to the ${pointName(E.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}.`); }
// testing: skip the approach and start lashed alongside, ready to board
export function boardTest() {
  for (let i = shots.length - 1; i >= 0; i--) killShot(shots[i], i);
  endBoard(); randomizeWorld(); resetShip(P); resetShip(E); ended = false; endAt = 0; $('end').hidden = true; $('log').textContent = '';
  const h = P.hdg, sx = Math.cos(h), sz = -Math.sin(h);
  E.x = P.x + sx * 8.3; E.z = P.z + sz * 8.3; E.hdg = h;
  for (const s of [P, E]) { s.sail = 0; s.spd = 0; s.hoist = [0, 0, 0]; sailShip(s, 0); }
  startBoard(); if (board) { board.phase = 'fight'; board.oz = 0; }
  say('Boarding test: lashed alongside. Pick a zone (1 2 3) and send the first wave (Space).');
}
export function restart() { for (let i = shots.length - 1; i >= 0; i--) killShot(shots[i], i); shots.length = 0;
  endBoard(); randomizeWorld(); resetShip(P); resetShip(E); ended = false; endAt = 0; $('end').hidden = true; $('log').textContent = ''; announce(); }
$('again').addEventListener('click', restart);
export function randomizeWorld() {
  randomizeWind();
  const ph = sailable(Math.random() * Math.PI * 2, 80); P.o.x = 0; P.o.z = 0; P.o.hdg = ph / D2R;
  const brg = Math.random() * Math.PI * 2, d = 700 + Math.random() * 300;
  E.o.x = Math.sin(brg) * d; E.o.z = Math.cos(brg) * d;
  E.o.hdg = sailable(wrap(brg + Math.PI + (Math.random() * 2 - 1) * 40 * D2R), 62) / D2R;
  E.sightedFrom = brg;
}
