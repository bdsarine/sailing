// @ts-nocheck
// Battle flow: random setup, end screens, restart, boarding test.
import { PLAN, listed, inWords, count as many } from './plan';
import { fitOut } from './model';
import { PHONE } from '../render/device';
import { ASHORE } from './ashore';
import { RESERVE, enemies, allies, bench, P3, P4, E3, E4, E5, E6 } from './ship';
import { IMPACT } from './impact';
import { clearHands } from './hands';
import { pickLight, lightSay } from './light';
import { battleShadows } from './lighting';
import { setStorm, stormWanted, weatherSay } from './weather';
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { clearBursts, dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip } from './ship';
import { MORE, KIND_NAME, boardGap } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { camp, save, makePrize } from '../campaign/state';
import { showChart, hideChart } from '../campaign/map';
import { resetWakes } from './wakes';
import { placePort, hidePort, PORT, harbourDist, portTag } from './port';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

export let ended = false, endAt = 0;
/** 'chart' while the campaign chart is up (the battle is paused and not drawn), 'battle' otherwise. */
export let mode = 'battle', campaignFight = false;
export function setMode(m) { mode = m; if (m === 'chart') showChart(); else hideChart(); if (m !== 'battle') portTag(false); }
const seen = new Map(); // what we last announced about each ship
const prizes = () => enemies().filter(s => s.struck && !s.sinking).length;
/** A fleet action: four of yours against six Spaniards, ten sail in all (?fleet in the address, or the menu). */
export let fleet = !PLAN && typeof location !== 'undefined' && /[?&]fleet\b/.test(location.search);
export function setFleet(on) { fleet = on; }
// news from around the battle, and keep your target on a ship that is still fighting
function watchFleet() {
  for (const s of SHIPS) { if (s === P) continue; const st = s.gone || s.sinking ? 'sunk' : s.struck ? 'struck' : 'up';
    if (seen.get(s) === st) continue; const was = seen.get(s); seen.set(s, st); if (!was) continue;
    const ours = s.team === 0;
    if (st === 'struck') say(ours ? `${s.Name} strikes her colours!` : `${s.Name} strikes! Her colours are coming down.`, ours);
    if (st === 'sunk') say(ours ? `${s.Name} is sinking!` : `${s.Name} is going down!`, ours); }
  if (!board && !fighting(E)) { const next = enemies().filter(fighting).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
    if (next) { setTarget(next); say(`Target: ${next.name}.`); } }
}
export function checkEnd() { if (ended) return;
  watchFleet();
  let title = '', text = '';
  const foes = enemies(), beaten = foes.every(s => !fighting(s)), n = prizes(), sunk = foes.filter(s => s.sinking || s.gone).length, m = foes.length;
  if (board && board.lost) { title = `${P.Name} is taken`; text = `The Spaniards carried your deck. ${P.crew} of your men are prisoners.`; }
  else if (P.sinking) { title = `${P.Name} is sinking`; text = 'The pumps could not keep up. Take to the boats.'; }
  else if (P.crew < 14) { title = 'Your crew is broken'; text = 'Too few hands to work the guns and sails. You strike your colours.'; P.struck = true; }
  else if (campaignFight && !ASHORE.on && foes.filter(fighting).every(s => Math.hypot(s.x - P.x, s.z - P.z) > 1400)) { title = 'You slip away'; text = 'The Spaniards fall astern and give up the chase.'; }
  else if (beaten && PLAN && !campaignFight) { const lost = allies().filter(s => s !== P && !fighting(s)).map((s, i) => i ? s.name : s.Name);
    title = n === m ? m === 1 ? 'She is yours' : 'Every one of them is yours' : n ? 'The day is yours' : m === 1 ? 'She founders' : 'The Spaniards are destroyed';
    text = (n ? `${m === 1 ? 'The Spaniard has struck' : n === m ? `All ${m} Spaniards have struck` : `${many(n)} of the ${m} Spaniards ${n === 1 ? 'has' : 'have'} struck`}${sunk ? `, ${sunk} went down` : ''}. ${n === 1 ? 'One prize' : n + ' prizes'} to take into port.` : m === 1 ? 'Too many holes between wind and water. There will be no prize today.' : 'Every one of them went down. There will be no prize today.') + (lost.length ? ` ${listed(lost)} ${lost.length === 1 ? 'was' : 'were'} lost.` : ''); }
  else if (beaten) { const consort = P2.gone || P2.sinking ? ' The Swallow went down with all hands.' : P2.struck ? ' The Swallow struck and is retaken.' : '';
    if (m === 2) { title = n === 2 ? 'Both guarda costas are yours' : n === 1 ? 'The day is yours' : 'Both guarda costas founder';
      text = (n === 2 ? 'Both Spaniards have struck. Two prizes to take into port.' : n === 1 ? `One Spaniard has struck, the other ${sunk ? 'went down' : 'is beaten'}. One prize to take into port.` : 'Too many holes between wind and water. There will be no prize today.') + consort; }
    else { title = n === m ? 'The whole squadron is yours' : n ? 'The day is yours' : 'The Spanish squadron is destroyed';
      text = (n ? `${n} of the ${m} Spaniards have struck${sunk ? `, ${sunk} went down` : ''}. ${n === 1 ? 'One prize' : n + ' prizes'} to take into port.` : 'Every one of them went down. There will be no prize today.') + consort; } }
  if (!title) return;
  if (!endAt) { endAt = t + 4; return; }
  if (t < endAt) return;
  ended = true; $('endT').textContent = title; $('endP').textContent = text; $('end').hidden = false;
  $('again').textContent = campaignFight ? 'Back to the chart' : 'Sail again'; $('tochart').hidden = campaignFight; }
export function announce() { const up = Math.abs(wrap(WIND_FROM - E1.sightedFrom)) < Math.PI / 2;
  if (PLAN) { const co = allies().filter(s => s !== P), n = PLAN.foes.length;
    say(`${windSub()}. ${n === 1 ? `A Spanish ${KIND_NAME[PLAN.foes[0]]} is` : `${many(n)} Spanish sail are`} sighted to the ${pointName(E1.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}${n > 1 ? ': ' + inWords(PLAN.foes) : ''}. ${co.length ? `${listed(co.map((s, i) => i ? s.name : s.Name))} ${co.length === 1 ? 'keeps' : 'keep'} company.` : 'You are alone.'}${weatherSay()}${lightSay()}`); }
  else if (fleet) say(`${windSub()}. A Spanish squadron of six sail is sighted to the ${pointName(E1.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}, the Santiago leading. The Swallow, the Kestrel and the Fortune keep company.${weatherSay()}${lightSay()}`);
  else if (greatFight()) say(`${windSub()}. Two Spanish guarda costas are sighted to the ${pointName(E1.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}, and the Santiago, a great ship of war, astern of them. The Swallow keeps company.${weatherSay()}${lightSay()}`);
  else say(`${windSub()}. Two Spanish guarda costas are sighted to the ${pointName(E1.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}. The Swallow keeps company.${weatherSay()}${lightSay()}`); }
/** Who sits out this fight. A fleet action brings in every ship. When you sail the man-of-war in an ordinary fight the
 *  Spaniards bring their own great ship, the Santiago, to stand with the two guarda costas (otherwise 58 guns against
 *  two sloops is no fight). Campaign fights keep their own numbers. */
export const greatFight = () => !PLAN && P.C.rig === 'ship' && !fleet && !campaignFight;
export function benchReserves() { if (PLAN) { [P2, P3, P4].forEach((s, i) => bench(s, i + 1 >= PLAN.ours.length)); [E1, E2, E3, E4, E5, E6].forEach((s, i) => bench(s, i >= PLAN.foes.length)); return; }
  RESERVE.forEach(s => bench(s, (!fleet || campaignFight) && !(s === E3 && greatFight()))); }
function resetAll() { clearBursts(); IMPACT.clear(); clearHands(); setMode('battle'); P2.root.setEnabled(true); resetWakes(); for (let i = shots.length - 1; i >= 0; i--) killShot(shots[i], i); shots.length = 0;
  endBoard(); randomizeWorld(); SHIPS.forEach(resetShip); benchReserves(); fitOut(SHIPS); battleShadows(); setTarget(E1); seen.clear(); resetCommands(); ended = false; endAt = 0; $('end').hidden = true; $('log').textContent = ''; }
// testing: skip the approach and start lashed alongside, ready to board
export function boardTest() {
  campaignFight = false; resetAll();
  const h = P.hdg, sx = Math.cos(h), sz = -Math.sin(h);
  E.x = P.x + sx * boardGap(); E.z = P.z + sz * boardGap(); E.hdg = h;
  // the others stand off, out of the fight for now
  P2.x = P.x - sx * 260; P2.z = P.z - sz * 260; E2.x = P.x + sx * 900; E2.z = P.z + sz * 900;
  for (const s of [P, E]) { s.sail = 0; s.spd = 0; s.hoist = [0, 0, 0, 0, 0]; sailShip(s, 0); }
  startBoard(); if (board) { board.phase = 'fight'; board.oz = 0; }
  hidePort();
  say('Boarding test: lashed alongside. Pick a zone (1 2 3) and send the first wave (Space).');
}
import { resetCommands } from './command';
export function restart() { campaignFight = false; resetAll(); announce(); portNews(); }
/** A word about the port on the horizon, after the sighting. */
function portNews() { if (!PORT.on) return; const d = harbourDist(), b = Math.atan2(PORT.hx - P.x, PORT.hz - P.z);
  setTimeout(() => { if (!ended && mode === 'battle') say(`The Spanish port of ${PORT.name} lies ${(d / 1000).toFixed(1)} km to the ${pointName(b)}. Stand in for her harbour, and anchor off it, to raid the town.`); }, 4200); }
/* ---------- the campaign: fights on the voyage, and what they leave behind ---------- */
// a fight on the voyage: your sloop and the Swallow as the chart left them
export function campaignBattle() {
  campaignFight = true; resetAll();
  Object.assign(P, { crew: camp.crew, crew0: camp.crew, hull: camp.hull, rig: camp.rig });
  if (camp.consort.alive) Object.assign(P2, { crew: camp.consort.crew, crew0: camp.consort.crew, hull: camp.consort.hull, rig: camp.consort.rig });
  else { P2.gone = true; P2.root.setEnabled(false); }
  const up = Math.abs(wrap(WIND_FROM - E1.sightedFrom)) < Math.PI / 2;
  say(`${windSub()}. The Spaniards bear down from the ${pointName(E1.sightedFrom)}, ${up ? 'to windward' : 'to leeward'}.${camp.consort.alive ? ' The Swallow keeps company.' : ''}${weatherSay()}${lightSay()}`);
}
// the end of a campaign fight: carry crew, damage, the Swallow's fate and any prizes back to the chart
function backToChart() {
  const lost = (board && board.lost) || P.sinking || P.struck;
  if (lost) { camp.over = true; camp.overText = $('endP').textContent; camp.voyage = null; }
  else {
    Object.assign(camp, { crew: P.crew, hull: Math.max(5, Math.round(P.hull)), rig: Math.max(10, Math.round(P.rig)) });
    if (camp.consort.alive) { if (P2.gone || P2.sinking || P2.struck) camp.consort.alive = false;
      else Object.assign(camp.consort, { crew: P2.crew, hull: Math.max(5, Math.round(P2.hull)), rig: Math.max(10, Math.round(P2.rig)) }); }
    for (const s of enemies()) if (s.struck && !s.sinking && !s.gone) camp.prizes.push(makePrize(s.Name.replace(/^The /, 'the ')));
    camp.fights++; camp.day += 1; if (camp.voyage) camp.voyage.fought = true;
  }
  save(); campaignFight = false; $('end').hidden = true; setMode('chart');
}
$('again').addEventListener('click', () => campaignFight ? backToChart() : restart());
$('tochart').addEventListener('click', () => { $('end').hidden = true; campaignFight = false; setMode('chart'); });
export function randomizeWorld() {
  setStorm(stormWanted(), true); randomizeWind(); pickLight();   // the weather chosen (?storm or the drawer) is there from the start
  const ph = sailable(Math.random() * Math.PI * 2, 80); P.o.x = 0; P.o.z = 0; P.o.hdg = ph / D2R;
  // the consort sails in company, a cable or so on your quarter
  const q = ph + Math.PI + (Math.random() < .5 ? -1 : 1) * .7; P2.o.x = Math.sin(q) * 170; P2.o.z = Math.cos(q) * 170; P2.o.hdg = P.o.hdg;
  const brg = Math.random() * Math.PI * 2, d = 750 + Math.random() * 300;
  E1.o.x = Math.sin(brg) * d; E1.o.z = Math.cos(brg) * d;
  E1.o.hdg = sailable(wrap(brg + Math.PI + (Math.random() * 2 - 1) * 40 * D2R), 62) / D2R;
  // her consort in line astern of her
  const a = E1.o.hdg * D2R + Math.PI + (Math.random() * 2 - 1) * .5; E2.o.x = E1.o.x + Math.sin(a) * 180; E2.o.z = E1.o.z + Math.cos(a) * 180; E2.o.hdg = E1.o.hdg;
  E1.sightedFrom = brg;
  placePort(brg, ph);   // the port on the horizon, away from the Spaniards (port.ts)
  // a fleet action: the rest of the Spanish squadron in line astern of her, and your two more consorts in line on your quarter
  [E3, E4, E5, E6].forEach((s, i) => { const k = 2 + i, b = a + (Math.random() * 2 - 1) * .15; s.o.x = E1.o.x + Math.sin(b) * 180 * k; s.o.z = E1.o.z + Math.cos(b) * 180 * k; s.o.hdg = E1.o.hdg; });
  MORE.forEach((s, i) => { const b = 2 * ph + 2 * Math.PI - q, k = 1 + i; s.o.x = Math.sin(b) * 170 * k; s.o.z = Math.cos(b) * 170 * k; s.o.hdg = P.o.hdg; });   // (on the other quarter)
  [P3, P4].forEach((s, i) => { const k = 2 + i; s.o.x = Math.sin(q) * 170 * k; s.o.z = Math.cos(q) * 170 * k; s.o.hdg = P.o.hdg; });
}
