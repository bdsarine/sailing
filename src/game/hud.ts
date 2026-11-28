// @ts-nocheck
// Captions and the HUD readouts.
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
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= messages, end of action ================= */
export function say(text, bad) { const el = document.createElement('div'); el.textContent = text; if (bad) el.className = 'foe-hit';
  const log = $('log'); log.append(el); while (log.children.length > 2) log.firstChild.remove();
  setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 900); }, 3600); }
/* ================= HUD ================= */
export const pct = (id, v) => { const el = $(id); el.style.width = Math.max(0, Math.min(100, v)) + '%'; };
export function updateHud(off, lee) {
  updateBoardHud();
  const deg = Math.round(((P.hdg / D2R) % 360 + 360) % 360);
  $('spd').textContent = (P.spd / .5144).toFixed(1) + ' kn';
  $('hdg').textContent = deg + '° ' + COMPASS[Math.round(deg / 22.5) % 16];
  $('pos').textContent = ptName(off) + (P.sail < 2 ? ' · ' + SAILS[P.sail].name.toLowerCase() : '');
  $('mh').textContent = Math.round(P.hull) + '%' + (P.holes ? ` · leaking ${Math.round(P.flood)}%` : '');
  $('mh').className = P.hull < 40 || P.flood > 40 ? 'bad' : ''; $('mc').textContent = `${P.crew} · rig ${Math.round(P.rig)}%`;
  $('shipArrow').setAttribute('transform', `rotate(${deg})`); $('windArrow').setAttribute('transform', `rotate(${(wf / D2R + 360) % 360})`);
  const dx = E.x - P.x, dz = E.z - P.z, dist = Math.hypot(dx, dz);
  $('foeDot').setAttribute('transform', `rotate(${Math.atan2(dx, dz) / D2R})`); $('foeDot').style.opacity = E.gone ? 0 : 1;
  $('frng').textContent = E.gone ? 'sunk' : E.struck ? 'struck' : Math.round(dist) + ' m';
  pct('fh', E.hull); pct('fr', E.rig); pct('fc', E.crew / E.crew0 * 100);
  $('fhv').textContent = Math.round(E.hull) + '%'; $('frv').textContent = Math.round(E.rig) + '%'; $('fcv').textContent = E.crew;
  for (const [i, bar, lab] of [[0, 'lp', 'tp'], [1, 'ls', 'ts']]) { pct(bar, P.load[i] * 100); $(bar).className = P.load[i] >= 1 ? 'full' : '';
    $(lab).textContent = P.load[i] >= 1 ? AMMO[P.loaded[i]].name : Math.round(P.load[i] * 100) + '%'; }
  { const sd = E.gone ? 1 : (wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) > 0 ? 1 : -1), si = sd < 0 ? 0 : 1, rate = P.tiltRate[si], dev = P.tilt[si] - P.tiltAvg[si];
    $('rollind').innerHTML = `Roll <b class="${rate >= 0 ? 'up' : 'dn'}">${rate >= 0 ? '▲' : '▼'}</b> ${dev >= 0 ? '+' : ''}${dev.toFixed(1)}°`; $('rollind').title = `${sd < 0 ? 'Port' : 'Starboard'} deck is ${rate >= 0 ? 'rising: shot goes higher' : 'falling: shot goes lower'}`; }
  $('elev').innerHTML = `Elev <b>${P.elev >= 0 ? '+' : ''}${P.elev.toFixed(1)}°</b>`; $('elev').title = 'Gun elevation above the horizon; your gun captains allow for the heel';
  const rp = rollOf(P, -1), rs = -rp;
  const rng = r => { const e = P.elev + r; return e < -2.9 ? 'into the sea' : '≈ ' + Math.round(rangeFor(P.ammo, Math.min(10, e))) + ' m'; };
  $('roll').innerHTML = `Heel and roll now: port <b>${rp >= 0 ? '+' : ''}${rp.toFixed(1)}°</b> (${rng(rp)}) · starboard <b>${rs >= 0 ? '+' : ''}${rs.toFixed(1)}°</b> (${rng(rs)})`;
}

export let helpOn = true;
export const setHelp = on => { helpOn = on; $('help').hidden = !on; $('helpb').setAttribute('aria-pressed', on); };
$('helpb').addEventListener('click', () => setHelp(!helpOn)); setTimeout(() => { if (helpOn) setHelp(false); }, 12000);
