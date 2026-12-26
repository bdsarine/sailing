// @ts-nocheck
// The guarda costa's captain: pursuit, yawing to fire, gun-laying, morale.
import * as BABYLON from '../babylon';
import { ASHORE } from './ashore';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, SHIPS, setTarget, sailShip, fighting, foesOf, friendsOf, RUN_OUT } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= captains: every ship but yours =================
   Each AI ship picks a target, then scores headings every 0.4 s: get to fighting range, put a loaded broadside
   on the target, cross her bow or stern, and fire when the gun captains can lay a hit. Your consort obeys orders:
   'target' engage your target, 'free' engage whoever is nearest, 'follow' keep station on your weather quarter. */
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
/* Holding fire. Captains of the day saved the first, best-loaded broadside for close action: at a cable or less every
   ball tells, and a ship that fires at long range spends the broadside it then has to reload under her enemy's guns.
   So they close before firing: round and double inside HOLD metres, chain (to bring down a fleeing ship's rig) a little
   farther. Only a ship that is getting away is fired at from long range. The guns themselves are unchanged. */
const HOLD = { 0: 220, 1: 250 }, HOLD_CHAIN = 280, LONG = 340;
// a great ship cannot wait for a nimble enemy to come within a cable: her 29-gun broadside still tells at a quarter mile
const GREAT_HOLD = 270;
/* How each c.1760 class fights, from how she handles (hulls.ts: C.turn, C.irons, C.speed). The older ships keep the
   plain captain above.
   - 'gauge' (the schooner): weatherly and quick in stays, outgunned by anything square-rigged: she works to windward of
     her enemy and keeps the wind gauge (she can then choose when to close and when to haul off), and crosses bow and
     stern to rake rather than lie beam to beam.
   - 'range' (the frigate): the fastest thing afloat off the wind; she stands off at long gunshot, firing her twelves
     at a quarter mile, until the enemy is cut up (or she is), then closes for the kill like anyone else.
   - the 74 is a great ship (C.turn < .6), as the man-of-war: she lays herself broadside-on early and holds it, wears
     rather than tacks, and leads her target as she comes round (the code for great ships below). */
const TACTIC = { schooner: 'gauge', frigate: 'range' };
// the frigate opens at long gunshot, but not beyond it: at 330 m her twelves threw three broadsides into the sea
const RANGE_R = 230, RANGE_FIRE = 280;
// the schooner holds the gauge at a range her own guns reach: with the plain captain's 220 m she hung at 250-290 m to
// windward, just out of her own range and well inside a sloop's, and lost the long-range exchange
const GAUGE_HOLD = 300;
// but she only swings broadside-on to fire once she has borne down within this: further off she keeps closing, and fires
// only if her guns happen to bear (yawing at 240 m to windward with every broadside reloaded, she never came closer)
const GAUGE_YAW = 170;
/** How far off a captain opens fire (round and double shot) at a ship that is not getting away. */
const holdOf = (S, T) => ranging(S, T) ? RANGE_FIRE : S.C.turn < .6 ? GREAT_HOLD : TACTIC[S.C.kind] === 'gauge' ? GAUGE_HOLD : HOLD[S.team];
/** Is a 'range' captain still fighting at long gunshot? Until her target is cut up or she is hurt herself. */
const ranging = (S, T) => TACTIC[S.C.kind] === 'range' && T && !T.sinking && !T.struck && T.hull > 55 && T.rig > 45 && S.hull > 45 && S.crew > S.crew0 * .5;
const opening = (S, T) => ((T.vel.x - S.vel.x) * (T.x - S.x) + (T.vel.z - S.vel.z) * (T.z - S.z)) / Math.max(1, Math.hypot(T.x - S.x, T.z - S.z)) > 2.5;   // is she drawing clear away (2.5 m/s or more)?
/* The Spanish sloops' captains read your guns (the plan's phase 1). They keep off your loaded beam, above all with their own
   bow or stern toward you (where you would rake them); they bear down the moment you have fired the broadside that bears
   on them; with both their own broadsides empty they keep out of your reach till one is loaded; they come about to bring
   the loaded side to bear; they work to windward on the approach; and they save their first broadside, loaded with care,
   for FIRST_HOLD metres. Great ships keep their own way of fighting (below), and your consort keeps the plain captain.
   window.__classicAI (dev only: the battle lab's baseline) turns all of it off. */
const smartCaptain = S => S.team === 1 && S.C.turn >= .6 && !window.__classicAI;
const FIRST_HOLD = 170, THREAT_R = 330;
// guns loaded on both sides, near and nobody firing for this long: he stops manoeuvring and bears down to engage
const PATIENCE = 15;
/** Every captain but yours runs his guns out before a broadside (the telegraph), unless the lab wants the old ones. */
const runsOut = S => S.team === 1 && !window.__classicAI;
/** A helm call in the log: what an enemy captain is doing to you, at most one every 12 s and never the same twice running. */
function call(S, T, dist, key, text) { if (T !== P || dist > 700 || S.lastCall === key || t < (S.callAt || 0)) return; S.lastCall = key; S.callAt = t + 12; say(text, true); }
function pickTarget(S) {
  const foes = foesOf(S).filter(fighting); if (!foes.length) return null;
  if (S.cmd?.kind === 'attack' && fighting(S.cmd.ship)) return S.cmd.ship;   // your order (command.ts)
  if (!ASHORE.on && S === P2 && S.order === 'target' && fighting(E)) return E;
  // your men are ashore (port.ts stepAshore): the fight outside dies down. The Spaniards lie off and watch, till one is sent in; yours guard
  // the anchorage; and only ships that come within easy gunshot of one another go on
  if (ASHORE.on && S === ASHORE.hunter && fighting(P)) return P;
  if (ASHORE.on) { const near = S.team === 1 ? f => f !== P && dist2(S, f) < 240 : f => dist2(S, f) < 200 || dist2(P, f) < (f === ASHORE.hunter ? 480 : 360), keep = foes.filter(near);
    foes.length = 0; foes.push(...keep); if (S.tgt && !foes.includes(S.tgt)) S.tgt = null; if (!foes.length) return null; }
  // stick with the current target unless another is much closer: no dithering
  let best = S.tgt && fighting(S.tgt) && S.tgt.team !== S.team ? S.tgt : null, bd = best ? dist2(S, best) * .7 : 1e9;
  for (const f of foes) { const d = dist2(S, f) * (f === P ? .9 : 1); if (d < bd) { bd = d; best = f; } } // Spaniards prefer the pirate captain
  return best;
}
// would a broadside at T from S pass close to a friend on the way?
function friendInLine(S, T) { const dT = dist2(S, T), bT = Math.atan2(T.x - S.x, T.z - S.z);
  return friendsOf(S).some(f => { if (f.gone) return false; const d = dist2(S, f); if (d > dT + 15) return false;
    const off = Math.abs(wrap(Math.atan2(f.x - S.x, f.z - S.z) - bT)); return off < Math.PI / 2 && Math.sin(off) * d < 18; }); }
let ashoreT = 0;
/** Your ship at anchor with her men ashore fights her own guns: any broadside that bears on an enemy in reach. */
function keepWatch(dt) { if ((ashoreT -= dt) > 0 || P.sinking || P.struck || P.gone) return; ashoreT = .4;
  let F = null, d = 330; for (const f of foesOf(P)) if (fighting(f) && dist2(P, f) < d) { d = dist2(P, f); F = f; }
  ASHORE.near = F; if (F) { const am = P.ammo, el = P.elev; if (!tryBroadside(P, F)) P.elev = el; P.ammo = am; } }
export function thinkAI(dt) { if (ASHORE.on && (!ASHORE.helm || ASHORE.steer !== null)) keepWatch(dt); thinkAll(dt); }
function thinkAll(dt) { for (const S of SHIPS) if (S !== P || window.__autoP) thinkShip(S, dt); } // __autoP: dev tests let a captain sail your ship
function thinkShip(S, dt) {
  if (S.gone || (S.think -= dt) > 0) return;
  // Carry the fractional overrun so low refresh rates do not slow the captain.
  S.think = Math.max(-.05, S.think) + .4 + Math.random() * .05;
  if (S.struck || S.sinking || (board && S === E)) { S.steer = 0; return; }
  const T = pickTarget(S); S.tgt = T;
  // a ship you sent somewhere (command.ts) sails there and lies there, firing at whatever comes under her guns
  const mv = S.cmd?.kind === 'move' ? S.cmd : ASHORE.on && (!T || S === ASHORE.hunter) ? ASHORE.station(S) : null, follow = mv || (S === P2 && S.order === 'follow' && !S.cmd);
  // the Spaniards came for prizes: once your sloop is weakened, or they have the men, they run aboard her
  const C = S.C, great = C.turn < .6, TC = T?.C;   // great: a ship too slow on the helm to handle like a sloop
  // (a great ship fights with her guns: her captain runs aboard only a ship already crippled)
  const boarding = S.team === 1 && T === P && !board && !ASHORE.on && fighting(P) && S.hull > 35 && S.crew > 20 && (great ? P.rig < 45 || P.hull < 40
    : (S.crew >= P.crew * 1.2 || S.crew >= P.crew * .9 && (P.hull < 70 || P.rig < 60) || P.hull < 45 || P.rig < 35));
  // how long she takes to come round: her rate of turn at full helm (ship.ts sailShip), degrees per second
  const kn = S.spd / .5144, turnRate = C.turn * (3 + 7 * Math.min(kn / 6, 1)), turnTime = h => Math.abs(wrap(h - S.hdg)) / D2R / turnRate;
  const closeOff = Math.max(58, C.irons + 6), vsGreat = TC && TC.rig === 'ship' && !great, tac = TACTIC[C.kind], holdD = tac === 'gauge' ? GAUGE_HOLD : HOLD[S.team];
  // a ship that is slow in stays (the frigate: irons 64, a long hull) wears like a great ship: tacking, she hangs head to
  // wind and falls into irons
  const wears = great || tac === 'range';
  if (!T && !follow) { S.sail = 1; S.steer = 0; return; }
  // where to go: fighting range of the target, or station on your weather quarter
  let gx, gz, R, dist = 1e9, brg = 0, readySide = 0;
  if (follow || !T) { const back = 110, wx = Math.sin(WIND_FROM), wz = Math.cos(WIND_FROM);
    gx = P.x - Math.sin(P.hdg) * back + wx * 60; gz = P.z - Math.cos(P.hdg) * back + wz * 60; R = 0;
    if (mv) { gx = mv.x; gz = mv.z; } }
  // close action: everyone means to fight within a cable or so, where the guns cannot miss
  else { const lead = boarding ? 8 : 20; gx = T.x + T.vel.x * lead; gz = T.z + T.vel.z * lead; R = T.sinking ? 900 : boarding ? 0 : ranging(S, T) ? RANGE_R : great ? 75 : S.team === 1 ? 85 : 110;
    const dx = T.x - S.x, dz = T.z - S.z; dist = Math.hypot(dx, dz); brg = Math.atan2(dx, dz);
    readySide = S.load[1] >= .9 ? 1 : S.load[0] >= .9 ? -1 : 0; }
  // a smart captain reads your guns: which of your broadsides bears on him, and is it loaded?
  const smart = !follow && T && smartCaptain(S);
  let pounce = false, reloading = false, commit = false;
  if (smart && !T.sinking) { const tSide = wrap(Math.atan2(S.x - T.x, S.z - T.z) - T.hdg) > 0 ? 1 : 0;
    // every gun on both ships loaded and silent at close range: a stand-off. After PATIENCE s of it he takes the risk and
    // closes (still from her bow or stern quarter if he can), rather than circling her for ever
    const quiet = dist < 400 && Math.min(S.load[0], S.load[1], T.load[0], T.load[1]) >= 1;
    S.quietT = quiet ? (S.quietT || 0) + .4 : 0; commit = S.quietT > PATIENCE;
    // both his broadsides loaded: the one facing her target (she need not swing round to fire it)
    if (S.load[0] >= .9 && S.load[1] >= .9) readySide = wrap(brg - S.hdg) > 0 ? 1 : -1;
    // she has just fired the broadside that bears on him: he bears down now, before it is loaded again
    pounce = !boarding && T.load[tSide] < .6 && dist < 450;
    // his own guns both empty and hers loaded: he keeps out of her reach until one of his is ready again
    reloading = !boarding && !pounce && !readySide && Math.max(S.load[0], S.load[1]) < .75 && T.load[tSide] >= .8;
    // closing while she reloads, he makes for her stern (or across her bow, if he is already forward of her beam): there
    // his broadside rakes her and hers cannot bear
    if (pounce) { const ahead = Math.abs(wrap(Math.atan2(S.x - T.x, S.z - T.z) - T.hdg)) < Math.PI / 2, k = ahead ? 45 + T.spd * 8 : -45;
      R = 20; gx = T.x + Math.sin(T.hdg) * k; gz = T.z + Math.cos(T.hdg) * k; }
    else if (commit) { R = 60; gx = T.x + T.vel.x * 10; gz = T.z + T.vel.z * 10; }
    else if (reloading) R = Math.max(R, THREAT_R);
    S.intent = boarding ? 'run down to board' : pounce ? 'close while you reload' : commit ? 'bear down to engage' : reloading ? 'stand off to reload' : dist > holdD + 60 ? 'gain the gauge, then close' : 'broadside duel';
    if (pounce) call(S, T, dist, 'pounce', `${S.Name} bears down on us while we reload!`);
    else if (commit) call(S, T, dist, 'commit', `${S.Name} bears down to engage!`);
    else if (reloading && dist < 400) call(S, T, dist, 'stand', `${S.Name} sheers off to reload.`);
    else if (readySide && dist < 260 && Math.sign(wrap(brg - S.hdg)) !== readySide) call(S, T, dist, 'about', `${S.Name} comes about to bring her other broadside to bear.`); }
  else S.intent = mv ? 'sail where you sent her' : follow ? 'keep station' : !T ? '' : boarding ? 'run down to board' : 'close and fight';
  S.goal = T || follow ? { x: gx, z: gz, R } : null;
  // every enemy gun he must keep clear of, not only his target's (your consort's broadsides count as much as yours)
  const threats = smart ? foesOf(S).filter(f => fighting(f) && dist2(S, f) < THREAT_R + 250) : [];
  const near = follow ? Math.hypot(gx - S.x, gz - S.z) : dist;
  let best = S.hdg, bestScore = -1e9;
  for (let d = 0; d < 360; d += 10) { const h = d * D2R, off = Math.abs(wrap(wf - h)) / D2R; if (off < closeOff) continue;
    const sp = polar(Math.max(0, off - (C.irons - 52))) * C.polarK(off) * C.speed * 5.6;
    let nx, nz;
    if (!great) { nx = S.x + Math.sin(h) * sp * 20; nz = S.z + Math.cos(h) * sp * 20; }
    else { // she spends the first part of the 20 s coming round, still running on (about) her old course
      const tt = Math.min(20, turnTime(h)), mid = S.hdg + wrap(h - S.hdg) / 2;
      nx = S.x + Math.sin(mid) * S.spd * tt + Math.sin(h) * sp * (20 - tt); nz = S.z + Math.cos(mid) * S.spd * tt + Math.cos(h) * sp * (20 - tt); }
    const nd = Math.hypot(gx - nx, gz - nz), dl = wrap(h - S.hdg), aw = wrap(wf - S.hdg);
    // going about costs way (and a great ship may hang in stays): stay on this tack unless the other is clearly better
    const tackCost = Math.sign(aw) === Math.sign(dl) && Math.abs(aw) < Math.abs(dl) && great ? 2 : 0;
    let sc = -tackCost - Math.abs(nd - R) / (near > 400 ? 50 : near > holdD + 60 ? 40 : 90) + sp * .06 - Math.abs(wrap(h - S.hdg)) / Math.PI * (great ? 1.2 : .5);
    if (follow) { if (!mv) sc -= Math.abs(wrap(h - P.hdg)) / Math.PI * (near < 80 ? 2 : .3); } // on station: sail as she sails
    else if (dist < holdD + (great ? 180 : 60)) { const rb = wrap(brg - h) / D2R, err = readySide ? Math.abs(rb - readySide * 90) : Math.min(Math.abs(rb - 90), Math.abs(rb + 90));
      // a great ship lays herself broadside-on early and holds it: she has the guns, and cannot swing quickly
      // (the schooner's four-pounders tell only close in: holding the gauge, she uses it to bear down, and lies beam-on
      // only once within 170 m, or she hangs at long range to windward and loses the long-range exchange)
      sc -= err / 90 * (tac === 'gauge' && dist > 170 ? .5 : dist < 300 ? (great ? 2.6 : 1.8) : great ? 1.6 : .8);
      // a good captain crosses the enemy's bow or stern: there his whole broadside bears and hers cannot
      const ax = wrap(Math.atan2(nx - T.x, nz - T.z) - T.hdg); if (readySide) sc += Math.abs(Math.cos(ax)) * 1.1;
      // and against a great ship a small one keeps off her beam, where 29 guns bear, and works round to rake her
      if (vsGreat) { const na = Math.hypot(nx - T.x, nz - T.z); sc += Math.abs(Math.cos(ax)) * 1.6 - (na < 320 ? Math.max(0, Math.abs(Math.sin(ax)) - .45) * 2.4 : 0); }
      // the schooner rakes whatever she fights: across the bow or stern, never long on the beam
      if (tac === 'gauge') sc += Math.abs(Math.cos(ax)) * .9 - (Math.hypot(nx - T.x, nz - T.z) < 200 ? Math.max(0, Math.abs(Math.sin(ax)) - .6) * 1.2 : 0); }
    // the schooner keeps to windward of her enemy (the weather gauge): she can always bear down, he cannot come up to her
    // (but no reward for windward ground beyond her own range: there it only kept her out of the fight)
    if (tac === 'gauge' && T && !follow && dist < 700) { const up = (nx - T.x) * Math.sin(wf) + (nz - T.z) * Math.cos(wf), ub = Math.max(-1, Math.min(1, up / 120)) * .8;
      sc += Math.hypot(nx - T.x, nz - T.z) > GAUGE_HOLD ? Math.min(0, ub) : ub; }
    if (smart) { const tx = nx - T.x, tz = nz - T.z;
      // keep off a loaded enemy beam: the nearer and squarer on it the worse, and far worse bow- or stern-on to her (raked)
      // (less so lying close to his target with a broadside of his own ready; not at all once he has made up his mind to close)
      if (!commit) for (const F of threats) { const fx = nx - F.x, fz = nz - F.z, dF = Math.hypot(fx, fz), aF = wrap(Math.atan2(fx, fz) - F.hdg), si = aF > 0 ? 1 : 0;
        if (dF >= THREAT_R || F.load[si] < .7) continue; const be = Math.abs(Math.abs(aF) / D2R - 90); if (be >= 40) continue;
        const along = Math.abs(Math.cos(wrap(Math.atan2(-fx, -fz) - h)));
        sc -= (F === T && readySide && dist < 200 ? .5 : .75) * (1 - be / 40) * Math.min(1, (THREAT_R - dF) / 100) * (1 + 2 * Math.max(0, along - .75) / .25) * (F.load[si] >= 1 ? 1 : .6); }
      // on the approach, work to windward of her (the weather gauge): then he chooses when to close
      if (dist > holdD + 60 && dist < 900 && !pounce) sc += Math.max(-1, Math.min(1, (tx * Math.sin(wf) + tz * Math.cos(wf)) / 150)) * .45; }
    // keep clear of every other hull
    for (const o of SHIPS) if (o !== S && !o.gone && !(boarding && o === T)) { const od = Math.hypot(o.x - nx, o.z - nz); if (od < 45) sc -= (45 - od) / 15; }
    if (sc > bestScore) { bestScore = sc; best = h; } }
  // yaw to fire: in a chase, swing broadside-on for a moment, fire, then resume the chase
  const fleeing = T && opening(S, T), hold = (T ? (tac === 'gauge' && !ranging(S, T) ? GAUGE_YAW : smart && firstHeld(S, T) ? FIRST_HOLD - 30 : holdOf(S, T)) : HOLD[S.team]) + 20;   // (holding his first broadside he swings to fire only well inside FIRST_HOLD, or he circles her just out of it)
  // running down to board she still gives a broadside first (only the last 60 m are a straight run in)
  if (!follow && (!boarding || dist > 60) && (dist < hold || fleeing && dist < LONG) && !T.sinking) { let yaw = null, cost = 1e9;   // swing to fire only within range, or at a ship getting away
    for (const sd of [1, -1]) { if (S.load[sd < 0 ? 0 : 1] < 1) continue; let h = wrap(brg - sd * Math.PI / 2);
      // a great ship lays her broadside where the enemy will be by the time she has come round
      if (great) { const tt = Math.min(25, turnTime(h)), px = T.x + T.vel.x * tt - (S.x + S.vel.x * tt * .5), pz = T.z + T.vel.z * tt - (S.z + S.vel.z * tt * .5);
        h = wrap(Math.atan2(px, pz) - sd * Math.PI / 2); }
      if (Math.abs(wrap(wf - h)) / D2R < (wears && !great ? closeOff : C.irons + 4)) continue;
      // the c.1760 captains never swing through the wind to fire: the frigate would wear right round, and the schooner,
      // slowed to fighting sail, hung in stays and lay in irons under the enemy's guns; she goes about only with way on
      if (tac && !great) { const dl = wrap(h - S.hdg), aw = wrap(wf - S.hdg); if (Math.sign(aw) === Math.sign(dl) && Math.abs(aw) < Math.abs(dl) && (wears || kn < 6)) continue; }
      const c = Math.abs(wrap(h - S.hdg)); if (c < cost) { cost = c; yaw = h; } }
    if (yaw !== null) best = yaw; }
  if (T === P) { const ax = wrap(Math.atan2(S.x - P.x, S.z - P.z) - P.hdg) / D2R, rbE = Math.abs(Math.abs(wrap(brg - S.hdg) / D2R) - 90);
    if (dist < 450 && rbE < 25 && t > S.warnAt && (Math.abs(ax) < 28 || Math.abs(ax) > 152)) { S.warnAt = t + 18;
      say(`${S.Name} is crossing our ${Math.abs(ax) < 28 ? 'bow' : 'stern'}!`, true); } }
  S.want = best; S.steer = Math.max(-1, Math.min(1, wrap(S.want - S.hdg) / (25 * D2R)));
  if (tac && !wears) { // the schooner is quick in stays, but not from a standstill: at fighting sail, slowed in the press of
    // action, she went about at 2 kn, hung head to wind and lay in irons under the sloop's guns. So she goes about only with
    // way on her (4 kn): until then she keeps a good full on this tack to gather it; and in irons she pays off at once
    const dlt = wrap(S.want - S.hdg), a = wrap(wf - S.hdg), offNow = Math.abs(a) / D2R;
    if (offNow < C.irons - 2 && kn < 3) S.steer = a > 0 ? -1 : 1;
    else if (Math.sign(a) === Math.sign(dlt) && Math.abs(a) < Math.abs(dlt) && kn < 4) S.steer = Math.max(-1, Math.min(1, wrap(wf - Math.sign(a) * (closeOff + 10) * D2R - S.hdg) / (25 * D2R))); }
  if (wears) { // she wears rather than tacks: a great ship slow in stays would hang in irons, so she turns the long way,
    // away from the wind; and if she has fallen into irons she bears away on whichever side she is. (The frigate too: with
    // irons at 64 degrees and her length she hung in stays even from 7 kn, and lay there at 1-3 kn under the enemy's guns.)
    const dlt = wrap(S.want - S.hdg), a = wrap(wf - S.hdg), offNow = Math.abs(a) / D2R;
    if (offNow < C.irons + 2) S.steer = a > 0 ? -1 : 1;
    else if (Math.abs(dlt) > 5 * D2R && Math.sign(a) === Math.sign(dlt) && Math.abs(a) < Math.abs(dlt) + C.irons * D2R) S.steer = -Math.sign(dlt);
    // a ship that wears keeps her head at or above her close-hauled margin, never pinching up into the wind
    else if (!great && offNow < closeOff && Math.sign(dlt) === Math.sign(a)) S.steer = -Math.sign(a) * Math.min(1, (closeOff - offNow) / 6);
    else S.steer = Math.max(-1, Math.min(1, dlt / (12 * D2R))); }   // and puts her helm hard over sooner
  if (mv) S.sail = near < 45 ? 0 : near < 140 ? 1 : 2;   // arrived: she heaves to and lies there
  else if (follow) S.sail = near < 60 ? 1 : 2;
  else { const away = (T.vel.x * (T.x - S.x) + T.vel.z * (T.z - S.z)) / Math.max(1, dist) > 0; // is she running from us?
    S.sail = dist < (boarding ? 110 : 230) && !away ? 1 : 2; } // chase under full sail; fighting sail only once alongside
  if (windIdx === 3) S.sail = Math.min(S.sail, 1);   // in a gale no prudent master carries his courses and topgallants
  if (boarding) { if (S.boardSaid !== P.crew && dist < 220) { S.boardSaid = P.crew; say(`${S.Name} is running down on us to board!`, true); }
    // grapnels: close aboard and near enough the same speed
    if (dist < 34 && S.vel.subtract(P.vel).length() < 3.8 && t > S.boardAt) { S.boardAt = t + 20; setTarget(S); startBoard(true); return; } }
  // guns run out but no shot for 8 s: run them in again (and out once more when there is one)
  if (S.runAt) for (let i = 0; i < 2; i++) if (S.runAt[i] && t - S.runAt[i] > 8) S.runAt[i] = 0;
  // fire at the target, or at any other enemy that happens to sit on a loaded beam
  const cands = T ? [T, ...foesOf(S).filter(f => f !== T && fighting(f))] : foesOf(S).filter(fighting);
  for (const F of cands) if (tryBroadside(S, F)) break;
}
// elevations to try round the worked-out one: fine steps near it, then wider (heel, roll and both ships' way throw the
// simple estimate off; with only +-2 degrees a ship lying alongside could find no solution and hold her fire)
const SEARCH = [0]; for (let d = .25; d <= 4.01; d += d < 2 ? .25 : .5) SEARCH.push(d, -d);
export function tryBroadside(S, F) {
  const dx = F.x - S.x, dz = F.z - S.z, dist = Math.hypot(dx, dz), brg = Math.atan2(dx, dz);
  // shot: chain to cripple at middle range (the Spanish wanted prizes), double shot close in, grape at pistol shot
  S.ammo = dist < 60 ? 'grape' : dist < 130 ? 'double' : dist < 300 && F.rig > 55 && Math.random() < (S.team === 1 ? .7 : .3) ? 'chain' : 'round';
  const rb = wrap(brg - S.hdg) / D2R, side = rb > 0 ? 1 : -1, si = side < 0 ? 0 : 1, err = rb - side * 90;
  const maxRange = opening(S, F) ? LONG : ranging(S, F) ? RANGE_FIRE : S.loaded[si] === 'chain' ? Math.max(HOLD_CHAIN, holdOf(S, F)) : holdOf(S, F);   // hold fire for close action (a frigate at long gunshot excepted)
  const reach = smartCaptain(S) && firstHeld(S, F) ? Math.min(maxRange, FIRST_HOLD) : maxRange;
  // a Spanish crew runs its guns out as she comes onto her mark, a little before the guns bear (the player's warning)
  if (runsOut(S) && !F.sinking && S.load[si] >= 1 && Math.abs(err) < 45 && dist < reach + 40 && !(S.runAt && S.runAt[si])) runOut(S, si, F, dist);
  if (F.sinking || Math.abs(err) >= 26 || dist >= reach || S.load[si] < 1 || friendInLine(S, F)) return false;
  // train the guns with handspikes (up to 12 degrees), then lay them by working the shot out properly
  const az = Math.max(-12, Math.min(12, -side * err)) * D2R, kind = S.loaded[si];
  const base = elevFor(kind, dist) + Math.atan2(1.4, dist) / D2R - rollOf(S, side);
  // (quoins drawn, a gun could be depressed some 8 degrees: close aboard and heeled toward her she needs it)
  for (const d of SEARCH) { const e = base + d; if (e < -8 || e > 10) continue;
    if (predict(S, side, kind, e, F, az).hit === 'hull') { S.elev = e; S.train = az; S.tgt = F; return volley(S, side, F, dist); } }
  // close aboard and square on her beam, a gun captain does not wait for a perfect solution: he fires as she rolls
  // toward the enemy (no ship lies alongside an enemy with her guns loaded and silent)
  if (dist < 160 && Math.abs(err) < 14) { S.elev = Math.max(-8, Math.min(10, base)); S.train = az; S.tgt = F; return volley(S, side, F, dist); }
  return false;
}
/** Does a smart captain still hold his first broadside? Until either ship fires, he is hurt, she is getting away, or the
 *  stand-off has gone on PATIENCE s. */
const firstHeld = (S, T) => S.first[0] && S.first[1] && T.first[0] && T.first[1] && S.hull > 92 && S.rig > 92 && !opening(S, T) && !(S.quietT > PATIENCE);
function runOut(S, si, F, dist) { S.runAt ??= [0, 0]; S.runAt[si] = t;
  if (F === P && dist < 450 && t > (S.gunCallAt || 0)) { S.gunCallAt = t + 20; say(`${S.Name} runs out her guns!`, true); } }
/** Give the word: a Spanish crew fires only with its guns run out (RUN_OUT s, the muzzles showing are your warning). */
function volley(S, side, F, dist) { const si = side < 0 ? 0 : 1;
  if (runsOut(S)) { if (!S.runAt?.[si]) runOut(S, si, F, dist);
    if (t - S.runAt[si] < RUN_OUT) return true;
    S.runAt[si] = 0; }
  fire(S, side); return true; }

// a ship strikes when her crew, hull and pumps give out; sooner if her consorts are already beaten
export function aiMorale() { for (const S of SHIPS) { if (S === P || S.struck || S.sinking || S.gone) continue;
  const alone = !friendsOf(S).some(fighting), outnumbered = foesOf(S).filter(fighting).length > 1 + friendsOf(S).filter(fighting).length;
  const m = .5 * S.crew / S.crew0 + .3 * S.hull / 100 + .2 * (1 - S.flood / 100);
  if (m < (alone && outnumbered ? .5 : .38) || S.rig < 5 && S.hull < 35) S.struck = true; } }
