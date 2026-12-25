// @ts-nocheck
// Keyboard, touch and button controls.
import { enemies, SHIP_KEY } from './ship';
import { ASHORE, raidStyle, setRaidStyle } from './ashore';
import { fleet, setFleet } from './game';
import { toggleLight, lightName } from './light';
import { W, setStorm, weatherName, stormWanted } from './weather';
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals, ocean, seaMul, setSeaMul } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp, showShot } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld, mode } from './game';

/* ================= input ================= */
export const keys = {};
export const ammoKeys = { Digit1: 'round', Digit2: 'chain', Digit3: 'grape', Digit4: 'double' };
export function setAmmo(k) { if (!AMMO[k] || k === P.ammo) return; P.ammo = k; showShot(k); }
export const cycleAmmo = () => setAmmo(ORDER[(ORDER.indexOf(P.ammo) + 1) % ORDER.length]);
export function tryFire(side) { if (ended) return; const si = side < 0 ? 0 : 1;
  if (P.load[si] < 1 || P.sinking || P.struck) { say(P.load[si] < 1 ? `${side < 0 ? 'Port' : 'Starboard'} guns are still loading.` : 'The guns cannot fire.'); return; }
  if (fire(P, side)) ASHORE.fired?.(side); }
/** The ship's own keys, in the battle and at her helm in a raid (where the arrows move the camera). */
function shipKey(e) {
  if (ASHORE.away && /^Key[WASDQ]$/.test(e.code)) return;   // (a raid with something else picked: these move the view, land/ui.ts)
  if (/^Key[ADWSJLRFQ]$|^Digit[1-4]$/.test(e.code)) ASHORE.hand = performance.now();
  if (e.code === 'KeyA') keys.left = true; if (e.code === 'KeyD') keys.right = true; if (e.repeat) return;
  if (e.code === 'KeyW') P.sail = Math.min(2, P.sail + 1); if (e.code === 'KeyS') P.sail = Math.max(0, P.sail - 1);
  if (e.code === 'KeyJ') tryFire(-1); if (e.code === 'KeyL') tryFire(1); if (e.code === 'KeyG') setAim(!aimOn);
  if (e.code === 'KeyR') P.elev = Math.min(9, P.elev + .5); if (e.code === 'KeyF') P.elev = Math.max(-3, P.elev - .5);
  if (ammoKeys[e.code]) setAmmo(ammoKeys[e.code]); if (e.code === 'KeyQ') cycleAmmo(); if (e.code === 'KeyT') nextTarget(); }
addEventListener('keydown', e => { audio(); if (mode === 'land' && ASHORE.on && ASHORE.helm && !e.ctrlKey && !e.metaKey && e.target.tagName !== 'INPUT') { shipKey(e); return; } if (mode !== 'battle') return;
  if (e.code === 'KeyB' && !e.repeat) { startBoard(); return; }
  if (board) { const k = e.code;
    if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') { board.sel = +k.slice(-1) - 1; return; }
    if (k === 'Space') { e.preventDefault(); if (!e.repeat) sendWave(); return; }
    if (k === 'KeyQ') { swivel(); return; } if (k === 'KeyX') { cutLoose(); return; } }
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') { keys.left = true; e.preventDefault(); }
  if (e.code === 'KeyD' || e.code === 'ArrowRight') { keys.right = true; e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') { P.sail = Math.min(2, P.sail + 1); e.preventDefault(); }
  if (e.code === 'KeyS' || e.code === 'ArrowDown') { P.sail = Math.max(0, P.sail - 1); e.preventDefault(); }
  if (e.code === 'KeyJ') tryFire(-1); if (e.code === 'KeyL') tryFire(1);
  if (e.code === 'KeyV') setView((view + 1) % 4); if (e.code === 'KeyG') setAim(!aimOn); if (e.code === 'KeyH') setHelp(!helpOn);
  if (e.code === 'KeyR') P.elev = Math.min(9, P.elev + .5); if (e.code === 'KeyF') P.elev = Math.max(-3, P.elev - .5);
  if (ammoKeys[e.code]) setAmmo(ammoKeys[e.code]); if (e.code === 'KeyQ') cycleAmmo();
  if (e.code === 'KeyT') nextTarget(); if (e.code === 'KeyC') setOrder(ORDERS[(ORDERS.indexOf(P2.order) + 1) % ORDERS.length]); });
addEventListener('keyup', e => { if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false; if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false; });
addEventListener('blur', () => { keys.left = keys.right = false; });
$('shotb').addEventListener('click', cycleAmmo);
// the broadside rings fire on a click or tap
document.querySelectorAll('.side[data-fire]').forEach(el => el.addEventListener('pointerdown', e => { e.preventDefault(); audio(); tryFire(+el.dataset.fire); }));
export const ORDER = ['round', 'chain', 'grape', 'double'];
// your target, and the Swallow's orders
export const ORDERS = ['target', 'free', 'follow'];
const ORDER_SAY = { target: 'The Swallow will engage your target.', free: 'The Swallow will engage at will.', follow: 'The Swallow will keep station on our weather quarter.' };
export function setOrder(o) { if (P2.order === o) return; P2.order = o; P2.think = 0; if (fighting(P2)) say(ORDER_SAY[o]); }
export function nextTarget() { if (board) return; const live = enemies().filter(fighting); if (!live.length) return;
  const n = live[(live.indexOf(E) + 1) % live.length]; if (n !== E) { setTarget(n); say(`Target: ${n.name}.`); } }
$('orderb').addEventListener('click', () => setOrder(ORDERS[(ORDERS.indexOf(P2.order) + 1) % ORDERS.length]));
// settings drawer: opens from the menu button, closes on a click elsewhere or Escape
const drawer = $('drawer'), moreb = $('moreb'), openDrawer = on => { drawer.hidden = !on; moreb.setAttribute('aria-expanded', on); };
moreb.addEventListener('click', e => { e.stopPropagation(); openDrawer(drawer.hidden); });
addEventListener('pointerdown', e => { if (!drawer.hidden && !drawer.contains(e.target) && e.target !== moreb && !moreb.contains(e.target)) openDrawer(false); });
addEventListener('keydown', e => { if (e.code === 'Escape') openDrawer(false); });
document.querySelectorAll('.touch button').forEach(b => { const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); audio(); ASHORE.hand = performance.now(); try { b.setPointerCapture(e.pointerId); } catch (_) {}
    if (k === 'left' || k === 'right') keys[k] = true; else if (k === 'fireP') tryFire(-1); else if (k === 'fireS') tryFire(1);
    else if (k === 'eUp') P.elev = Math.min(9, P.elev + .5); else if (k === 'eDn') P.elev = Math.max(-3, P.elev - .5);
    else if (k === 'sail') P.sail = Math.min(2, P.sail + 1); else if (k === 'furl') P.sail = Math.max(0, P.sail - 1);
    else if (k === 'ammo') cycleAmmo(); else if (k === 'board') { if (board) sendWave(); else startBoard(); } });
  const up = () => { if (k === 'left' || k === 'right') keys[k] = false; };
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); });
addEventListener('pointerdown', e => { audio(); if (e.pointerType === 'touch') document.body.classList.add('is-touch'); }, { capture: true });
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('is-touch');
$('boardb').addEventListener('click', () => { if (board) sendWave(); else startBoard(); }); $('btest').addEventListener('click', boardTest); $('wave').addEventListener('click', sendWave); $('swiv').addEventListener('click', swivel); $('cut').addEventListener('click', cutLoose);
// only her three decks can be chosen ('Our deck' shares the look but is not a target)
document.querySelectorAll('.zone[data-z]').forEach(z => z.addEventListener('click', () => { const zi = +z.dataset.z; if (board && zi >= 0 && zi <= 2) board.sel = zi; }));
$('wind').addEventListener('click', cycleWind);
$('fleetb').addEventListener('click', () => { setFleet(!fleet); $('fleetb').textContent = 'Battle: ' + (fleet ? '4 v 6' : '2 v 2'); restart(); });
$('fleetb').textContent = 'Battle: ' + (fleet ? '4 v 6' : '2 v 2');
// the ship you sail: ships are built when the page loads, so choosing another reloads with ?ship=... (and remembers it).
// The button goes round all six: the c.1715 sloop and brigantine, the 1660 man-of-war, the c.1760 schooner, frigate and 74.
{ const KINDS = ['sloop', 'brigantine', 'manofwar', 'schooner', 'frigate', 'seventyfour'],
    LABEL = { sloop: 'Sloop', brigantine: 'Brigantine', manofwar: 'Man-of-war', schooner: 'Schooner', frigate: 'Frigate', seventyfour: 'Seventy-four' };
  $('shipb').textContent = 'Ship: ' + LABEL[P.C.kind];
  $('shipb').addEventListener('click', () => { const next = KINDS[(KINDS.indexOf(P.C.kind) + 1) % KINDS.length];
    try { localStorage.setItem(SHIP_KEY, next); } catch (e) {}
    // every older way of choosing (?sloop, ?brig, ?mow, ?schooner, ?frigate, ?74) gives way to ?ship=
    const q = new URLSearchParams(location.search); for (const k of ['sloop', 'brig', 'brigantine', 'mow', 'manofwar', 'schooner', 'frigate', '74', 'seventyfour']) q.delete(k); q.set('ship', next);
    location.search = q.toString().replace(/=(?=&|$)/g, ''); }); }
{ const show = () => { $('raidb').textContent = 'Raids: ' + (raidStyle() === 'captain' ? 'like the battles' : 'classic'); };
  $('raidb').addEventListener('click', () => { setRaidStyle(raidStyle() === 'captain' ? 'classic' : 'captain'); show(); }); show(); }
$('lightb').addEventListener('click', () => { toggleLight(); $('lightb').textContent = 'Light: ' + lightName(); });
// the weather: a storm front comes over (or blows through) in half a minute or so, mid-battle
{ const show = () => { $('weatherb').textContent = 'Weather: ' + weatherName; };
  $('weatherb').addEventListener('click', () => { const on = !stormWanted(); setStorm(on, false); show();
    if (mode === 'battle') say(on ? 'The sky is going black to windward. A storm is coming down on us.' : 'The storm is blowing itself out; the sky is clearing to windward.'); });
  show(); }
// the Waves slider: wave height on the WebGPU ocean (x the wind's usual sea, drawn at random for each battle; shown with the significant wave height)
if (ocean) {
  const el = $('waves'), out = $('wavesv'); let timer = 0; $('wavesl').hidden = false;
  const show = () => { if (!timer) el.value = seaMul; out.textContent = (+el.value).toFixed(2).replace(/0$/, '') + '× · ' + (4 * ocean.sigma()).toFixed(1) + ' m'; };
  el.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { setSeaMul(+el.value); timer = 0; show(); }, 120); show(); });
  el.addEventListener('keydown', e => e.stopPropagation()); // arrow keys move the slider, not the ship
  setInterval(show, 500); show();
}
$('snd').addEventListener('click', toggleSound);

// no text selection or selection-drag anywhere in the game (see index.html's user-select rule)
addEventListener('selectstart', e => { const el = e.target; if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) e.preventDefault(); });
