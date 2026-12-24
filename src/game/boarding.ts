// @ts-nocheck
// Boarding: grapple, three deck zones with barricades, waves, swivels and counter-boarding.
import { ASHORE } from './ashore';
import { prepareBoarders, drawBoarders, clearBoarders } from './boarders';
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera, sizeK } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, DECK_DROP, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip, enemies } from './ship';
import { boardGap } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= boarding: grapple, three deck zones, waves of boarders ================= */
// Her deck in three zones. The forecastle and quarterdeck have "close quarters" barricades facing the waist,
// so boarders who land in the waist are shot at from both ends until they storm one.
// The zones belong to the ship being boarded and are set when the grapnels go across (zonesFor): the sloop's numbers,
// stretched to the brigantine's length; the man-of-war's from her deck table (manofwar.json: the forecastle, waist and
// quarterdeck between the steps of her sheer), and the frigate's and the 74's from theirs the same way (frigate.json,
// seventyfour.json: the waist is the open upper deck between the gangways); the schooner's from the sloop's, stretched,
// with her raised quarterdeck (schooner.json qd).
export const ZONES = [{ name: 'forecastle', z0: 4.6, z1: 8.2, barrZ: 4.6 }, { name: 'waist', z0: -2.4, z1: 4.6 }, { name: 'quarterdeck', z0: -7.4, z1: -2.4, barrZ: -2.4 }];
const SLOOP_ZONES = ZONES.map(z => ({ ...z }));
export function zonesFor(C) {
  if (C.J?.deck) { // the steps of her sheer split the deck table into flats; the waist is the lowest long flat, the
    // forecastle the flat forward of it, the quarterdeck the flat aft of it (the poop above that stays with her captain's)
    const D = C.J.deck, flats = []; let a = D[0];
    for (let i = 1; i < D.length; i++) { const p = D[i - 1], q = D[i]; if (q[0] - p[0] < .6 && Math.abs(q[1] - p[1]) > 1) { flats.push([a[0], p[0], (a[1] + p[1]) / 2]); a = q; } }
    flats.push([a[0], D.at(-1)[0], (a[1] + D.at(-1)[1]) / 2]);
    const inHull = flats.filter(f => f[1] > C.Z0 && f[0] < C.Z1).map(f => [Math.max(f[0], C.Z0), Math.min(f[1], C.Z1), f[2]]);
    const wi = inHull.reduce((b, f, i) => f[1] - f[0] > 4 && (b < 0 || f[2] < inHull[b][2]) ? i : b, -1);
    const W = inHull[wi], F = inHull[wi + 1], Q = inHull[wi - 1];
    if (W && F && Q) return [{ name: 'forecastle', z0: F[0], z1: F[1], barrZ: F[0] }, { name: 'waist', z0: W[0], z1: W[1] }, { name: 'quarterdeck', z0: Q[0], z1: Q[1], barrZ: Q[1] }]; }
  const k = C.L / 17.4, m = zz => C.Z0 + (zz + 8) * k;   // the sloop: Z0 -8, length 17.4
  // the schooner: the sloop's deck stretched, but her quarterdeck is the short raised deck abaft the mainmast
  // (schooner.json qd), its break the barricade; her fore deck about the foremast, as the sloop's
  if (C.J?.qd) { const q = C.J.qd, f0 = m(SLOOP_ZONES[0].z0), f1 = m(SLOOP_ZONES[0].z1);
    return [{ name: 'forecastle', z0: f0, z1: f1, barrZ: f0 }, { name: 'waist', z0: q.z1, z1: f0 }, { name: 'quarterdeck', z0: Math.max(C.Z0 + .6, q.z0 + .6), z1: q.z1, barrZ: q.z1 }]; }
  return SLOOP_ZONES.map(z => ({ ...z, z0: m(z.z0), z1: m(z.z1), ...(z.barrZ !== undefined ? { barrZ: m(z.barrZ) } : {}) }));
}
export const deckAt = z => E.C.deckAt(z);   // her deck: the ship being boarded
/** Half the width of a ship's deck at z, inside her bulwarks (the man-of-war's sides lean in above the breadth). */
export const deckHW = (C, z) => C.sideX ? C.sideX(z, C.deckAt(z) + .6) - .45 : C.halfW(C.sAt(z));
/** Figures on deck stand for this many men each, so a great ship's crew of 400 does not put 500 men on screen. */
const MAX_FIGURES = 220;
export const K_FIGHT = .06, WAVE = 12, CROSS = 2.2, WAVE_CD = 4, SWIVEL_CD = 10, HANDS_AT_SAILS = 8;
export function makeMan(name, r, g, b) {
  const body = B.MeshBuilder.CreateCylinder(name + 'b', { height: 1.15, diameterTop: .36, diameterBottom: .46, tessellation: 8 }, scene);
  const head = B.MeshBuilder.CreateSphere(name + 'h', { diameter: .3, segments: 6 }, scene); head.position.y = .76;
  const m = B.Mesh.MergeMeshes([body, head], true); m.material = mat(name + 'm', r, g, b, .05); m.position.y = -3000; return m; }
export const MAN = [makeMan('pir', .8, .74, .6), makeMan('spa', .2, .3, .64)];
export const barMat = mat('barr', .38, .26, .15);
export let board = null;
export const zoneDefs = i => board.zones[i];
export function boardReady() {
  if (board || ended || P.sinking || E.gone || E.sinking) return { ok: false, why: '' };
  const dist = Math.hypot(E.x - P.x, E.z - P.z), rel = P.vel.subtract(E.vel).length();
  if (E.struck) return dist < 60 ? { ok: true, why: 'Take her' } : { ok: false, why: 'Close her to take possession' };
  if (dist > 30) return { ok: false, why: `Board · ${Math.round(dist)} m` };
  if (rel > 2.6) return { ok: false, why: 'Board · match speed' };
  return { ok: true, why: 'Board her!' };
}
export function homeIn(zi, x) { const Z = ZONES[zi], z = Z.z0 + .5 + Math.random() * (Z.z1 - Z.z0 - 1), w = deckHW(E.C, z) * .72;
  return new V3(x === undefined ? (Math.random() * 2 - 1) * w : Math.max(-w, Math.min(w, x)), deckAt(z) + .58, z); }
export const DECK = 3; // our own deck, as seen from her (we lie alongside at x = bs * boardGap())
export function homeOnP(hand) { const PC = P.C, z = hand ? PC.Z0 * .55 - Math.random() * 2.5 : PC.Z0 * .62 + Math.random() * PC.L * .62, w = deckHW(PC, z) * .7;
  return new V3(board.bs * boardGap() + (Math.random() * 2 - 1) * w, PC.deckAt(z) + .58, z + board.oz); }
export const zoneMid = zi => zi === DECK ? new V3(board.bs * boardGap(), 2, board.oz) : new V3(0, 2, (ZONES[zi].z0 + ZONES[zi].z1) / 2);
export const reserveCount = () => board.men.filter(m => m.team === 0 && m.zone === DECK && !m.hand && (m.st === 'fight' || m.st === 'walk')).length;
/** Men a number of figures stands for (the HUD speaks in men). */
const strength = men => men.reduce((total, m) => total + m.hands, 0);
const ready = m => !m.team && m.zone === DECK && !m.hand && m.st === 'fight';
export function spawnMan(team, zi, pos) { const m = MAN[team].createInstance('man'); m.parent = E.root; m.position.copyFrom(pos);
  const man = { m, team, hands: board.per, zone: zi, st: 'fight', home: pos.clone(), ph: Math.random() * 6.28, t0: t, via: 'side' }; board.men.push(man); return man; }
/** byThem: the Spaniard has run aboard us and thrown her grapnels; her men come over at once. */
export function startBoard(byThem = false) {
  if (ASHORE.on) return;   // (half her men are ashore, and nobody would see it)
  // board whichever Spaniard is alongside, not only the one you were shooting at
  if (!board && !byThem) { const near = enemies().filter(o => !o.gone && !o.sinking).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
    if (near && near !== E && Math.hypot(near.x - P.x, near.z - P.z) < 70) setTarget(near); }
  if (byThem) { if (board || ended || E.gone || E.sinking) return; } else { const r = boardReady(); if (!r.ok) { say(r.why || 'Cannot board now.'); return; } }
  if (E.struck) { say('Your men swarm aboard and take possession of the prize.'); E.struck = true; return; }
  const lp = V3.TransformCoordinates(new V3(P.x, 0, P.z), E.inv), bs = lp.x >= 0 ? 1 : -1;
  ZONES.splice(0, 3, ...zonesFor(E.C));
  let per = Math.max(1, Math.ceil((E.crew + P.crew) / MAX_FIGURES));
  while (Math.ceil(P.crew / per) + Math.ceil(E.crew / per) > MAX_FIGURES) per++;
  const ozMax = Math.max(2, Math.abs(E.C.L - P.C.L) / 2 * .5);
  board = { phase: 'grapple', t0: t, bs, oz: Math.max(-ozMax, Math.min(ozMax, lp.z)), sel: 1, zones: [0, 1, 2, 3].map(i => ({ ctrl: i === 3 ? 1 : 0, taken: false, barr: null, shock: 0, eshock: 0 })),
    men: [], waveCd: 0, ctrCd: byThem ? 3.5 : 14, byThem, swivCd: 0, waves: 0, tick: 0, eStart: E.crew, pStart: P.crew, lines: null, per };
  prepareBoarders();
  P.sail = 0; E.sail = 0; P.armed = [null, null]; E.steer = 0;
  // defenders: a third forward, the rest split between waist and the quarterdeck with their captain
  const n = Math.ceil(E.crew / per), split = [Math.round(n * .28), Math.round(n * .34)]; split.push(n - split[0] - split[1]);
  board.eStartF = n;
  split.forEach((c, zi) => { for (let i = 0; i < c; i++) spawnMan(1, zi, homeIn(zi)); });
  // The last figure on either side can represent fewer hands than the others.
  if (n) board.men[n - 1].hands = E.crew - (n - 1) * per;
  const np = Math.ceil(P.crew / per);
  for (let i = 0; i < np; i++) { const hand = i < HANDS_AT_SAILS, m = spawnMan(0, DECK, homeOnP(hand)); m.hand = hand; } // our people, waiting on our own deck
  if (np) board.men[n + np - 1].hands = P.crew - (np - 1) * per;
  // close-quarters barricades, across her deck where the forecastle and quarterdeck look down into the waist
  for (const zi of [0, 2]) { const z = ZONES[zi].barrZ, w = deckHW(E.C, z) * 1.9;
    const b = B.MeshBuilder.CreateBox('barr', { width: w, height: .95, depth: .28 }, scene); b.material = barMat; b.parent = E.root; b.position.set(0, deckAt(z) + .47, z);
    board.zones[zi].barr = b; }
  // grapnel lines from her rail to ours, spread along the length both hulls share
  const railX = (C, z) => C.railHW ? C.railHW(C.sAt(z)) : C.halfW(C.sAt(z)), railY = (C, z) => C.rig === 'ship' ? C.topY(C.sAt(z)) : C.deckAt(z) + .9;
  const za = Math.max(E.C.Z0, P.C.Z0 + board.oz) * .6, zb = Math.min(E.C.Z1, P.C.Z1 + board.oz) * .6;
  const gr = []; for (let k = 0; k < 4; k++) { const z = za + (zb - za) * (k + .5) / 4, zp = z + .4 - board.oz;
    gr.push([new V3(bs * (railX(E.C, z) + .1), railY(E.C, z), z), new V3(bs * (boardGap() - railX(P.C, zp) - .1), railY(P.C, zp) + .3, z + .4)]); }
  board.lines = B.MeshBuilder.CreateLineSystem('grap', { lines: gr }, scene); board.lines.color = new C3(.12, .1, .08); board.lines.parent = E.root;
  $('gunp').hidden = true; $('boardp').hidden = false; setView(0);
  if (byThem) say(`Grapnels! ${E.Name} is alongside and boarding us. Stand by to repel boarders!`, true); else say('Grapnels away! Haul her alongside.');
  sound('crack', new V3(E.x, 3, E.z), .8);
}
export function endBoard(why) { if (!board) return;
  clearBoarders();
  board.men.forEach(m => m.m.dispose()); board.zones.forEach(z => z.barr && z.barr.dispose()); if (board.lines) board.lines.dispose();
  board = null; $('gunp').hidden = false; $('boardp').hidden = true; }
export function killIn(team, zi, n) { const list = board.men.filter(m => m.team === team && m.zone === zi && m.st === 'fight');
  let k = 0; for (; k < n && list.length; k++) { const m = list.splice(Math.floor(Math.random() * list.length), 1)[0]; m.st = 'dead'; m.t0 = t; m.fall = Math.random() < .5 ? 1 : -1;
    if (team === 0) P.crew = Math.max(0, P.crew - m.hands); else E.crew = Math.max(0, E.crew - m.hands); }
  return k; }
export const count = (team, zi, st = 'fight') => board.men.reduce((c, m) => c + (m.team === team && m.zone === zi && m.st === st ? 1 : 0), 0);
export const pois = x => { let n = Math.floor(x); if (Math.random() < x - n) n++; return n; };
export function sendWave() { if (board && board.phase === 'grapple') { say('Still hauling her alongside.'); return; }
  if (!board || board.phase !== 'fight') return;
  if (board.waveCd > 0) return;
  if (count(1, DECK) || count(1, DECK, 'cross')) { say('Clear our own deck first!', true); return; }
  const pool = board.men.filter(ready);
  if (!pool.length) { say('No men left to send.'); return; }
  if (!(board.sel >= 0 && board.sel <= 2)) board.sel = 1;   // a wave can only go to one of her three decks
  const n = Math.min(WAVE, pool.length), zi = board.sel, bs = board.bs; board.waveCd = WAVE_CD; board.waves++;
  const wave = pool.sort(() => Math.random() - .5).slice(0, n);
  wave.forEach((man, i) => { man.zone = zi; man.st = 'cross'; man.from = man.m.position.clone();
    man.home = homeIn(zi, bs * (1 + Math.random() * 1.3)); man.t0 = t + i * .12; man.via = zi === 1 ? 'side' : 'climb'; });
  const ord = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'][board.waves - 1] || 'Another';
  say(`${ord} wave boards at the ${ZONES[zi].name}!` + (board.per > 1 ? ` (${strength(wave)} men)` : ''));
  board.zones[zi].volleyAt = t + CROSS; board.zones[zi].volleyN = n;
}
export function swivel() { if (board && board.phase === 'grapple') { say('Still hauling her alongside.'); return; }
  if (!board || board.phase !== 'fight' || board.swivCd > 0) return; board.swivCd = SWIVEL_CD; if (!(board.sel >= 0 && board.sel <= 2)) board.sel = 1;
  const zi = board.sel, Z = ZONES[zi], local = new V3(0, deckAt((Z.z0 + Z.z1) / 2) + .8, (Z.z0 + Z.z1) / 2), wp = V3.TransformCoordinates(local, E.root.getWorldMatrix());
  const before = E.crew; killIn(1, zi, 1 + Math.floor(Math.random() * 4)); const k = before - E.crew; burst(splinter, wp, 22, () => new V3(rnd(4), 2 + Math.random() * 4, rnd(4)));
  burst(smoke, wp, 10, () => new V3(rnd(1), 1 + Math.random(), rnd(1))); sound('boom', wp, .6);
  say(k ? `Swivel guns sweep the ${Z.name}: ${k} down.` : `Swivel guns rake the ${Z.name}.`); }
// Deaths already debit the ship. Surrender recovers every surviving boarder,
// including those still crossing. Only a voluntary retreat leaves hands behind.
function capture() {
  E.struck = true;
  say(`The Spaniards throw down their arms! ${E.crew} prisoners taken.`);
  endBoard();
  P.sail = 2;
}
export function cutLoose() { if (!board || board.lost) return;
  if (E.struck && !E.sinking) { capture(); return; }
  if (count(1, DECK) || count(1, DECK, 'cross')) { say('Spaniards on our deck! Clear them before we cut loose.', true); return; }
  const left = Math.min(P.crew, strength(board.men.filter(m => !m.team && m.zone < DECK && m.st !== 'dead')));
  if (left) { P.crew = Math.max(0, P.crew - left); E.crew += Math.floor(left * .5); }
  say(left ? `Cut the grapnels! ${left} of our men are left aboard her.` : 'Cut the grapnels! Bear away.', !!left); endBoard(); P.sail = 2; }
export function stepBoard(dt) {
  if (!board) return;
  if (E.sinking || P.sinking || E.gone) { endBoard(); return; }
  if (E.struck && !board.lost) { capture(); return; } // a morale surrender or outside fire
  if (board.phase === 'grapple' && t - board.t0 > 3.5) { board.phase = 'fight'; say('Lashed alongside. Choose where to board, then send the first wave.'); }
  board.waveCd = Math.max(0, board.waveCd - dt); board.swivCd = Math.max(0, board.swivCd - dt);
  // Movement timers are independent of the number drawn.
  for (const man of board.men) { const m = man.m;
    if (man.st === 'cross') { const u = (t - man.t0) / CROSS; if (u < 0) continue;
      if (u >= 1) { man.st = 'fight'; m.position.copyFrom(man.home); continue; }
      m.position.copyFrom(V3.Lerp(man.from, man.home, u)); m.position.y += Math.sin(Math.PI * u) * 1.3; }
    else if (man.st === 'walk') { const u = Math.min(1, (t - man.t0) / 1.6); m.position.copyFrom(V3.Lerp(man.from, man.home, u)); if (u >= 1) man.st = 'fight'; }
    else if (man.st === 'dead' && m.isEnabled(false)) {
      const u = Math.min(1, (t - man.t0) / .45); m.rotation.z = man.fall * u * Math.PI / 2; m.position.y = man.home.y - u * .38; }
  }
  drawBoarders(board, P, E, board.bs * boardGap(), t, dt, CROSS, DECK, deckHW, ZONES);
  if (board.phase !== 'fight') return;
  // pistol volley as each wave lands
  board.zones.forEach((Z, zi) => { if (Z.volleyAt && t >= Z.volleyAt) { const before = E.crew; killIn(1, zi, pois(Z.volleyN * .14 * (.6 + Math.random() * .8))); const k = before - E.crew;
    Z.volleyAt = 0; Z.shock = t + 3; const c = ZONES[zi], wp = V3.TransformCoordinates(new V3(0, deckAt((c.z0 + c.z1) / 2) + 1.2, (c.z0 + c.z1) / 2), E.root.getWorldMatrix());
    burst(smoke, wp, 14, () => new V3(rnd(2), .8 + Math.random(), rnd(2))); sound('crack', wp, .7); if (k) say(`A pistol volley drops ${k} at the ${c.name}.`); } });
  if ((board.tick += dt) < .5) return; board.tick = 0;
  const pMor = .75 + .25 * Math.min(1, P.crew / P.crew0), eMor = .6 + .4 * Math.min(1, E.crew / Math.max(1, board.eStart));
  board.zones.forEach((Z, zi) => {
    const a = count(0, zi), d = count(1, zi);
    if (a && d) {
      const climbers = board.men.filter(m => m.team === 0 && m.zone === zi && m.st === 'fight' && m.via === 'climb').length;
      const fromWaist = board.men.filter(m => m.team === 0 && m.zone === zi && m.st === 'fight' && m.via === 'waist').length;
      const barrUp = Z.barr && !Z.taken;
      const home = zi === DECK; // defending our own deck
      let A = home ? a * 1.25 * pMor : (a - climbers * .25) * 1.4 * pMor * (Z.shock > t ? 1.4 : 1);
      let D = home ? d * 1.3 * eMor * (Z.eshock > t ? 1.35 : 1) : d * eMor * (zi === 2 ? 1.15 : 1) * (barrUp ? 1 + .45 * fromWaist / a : 1);
      const kd = killIn(1, zi, pois(A * K_FIGHT * (.7 + Math.random() * .6))), ka = killIn(0, zi, pois(D * K_FIGHT * (.7 + Math.random() * .6)));
      if (ka + kd) sound('crack', V3.TransformCoordinates(zoneMid(zi), E.root.getWorldMatrix()), .25);
      // losing defenders fall back aft toward their captain
      const d2 = count(1, zi); if (zi < 2 && d2 > 0 && d2 <= 3 && d2 < a * .4 && !board.zones[zi + 1].taken) {
        board.men.filter(m => m.team === 1 && m.zone === zi && m.st === 'fight').forEach(m => { m.zone = zi + 1; m.st = 'walk'; m.t0 = t; m.from = m.m.position.clone(); m.home = homeIn(zi + 1); });
        say(`The Spaniards fall back from the ${ZONES[zi].name}.`); }
    }
    // crossfire: men in the waist are shot from the barricaded ends
    if (zi === 1 && a) for (const ez of [0, 2]) { const Ze = board.zones[ez]; if (Ze.taken) continue; const shooters = count(1, ez);
      if (shooters) killIn(0, 1, pois(shooters * .018)); }
    // a zone with only our men in it is taken
    if (zi < DECK && count(0, zi) && !count(1, zi) && !Z.taken) { Z.taken = true; if (Z.barr) { Z.barr.dispose(); Z.barr = null; }
      say(zi === 2 ? 'The quarterdeck is ours! Their captain is taken.' : `The ${ZONES[zi].name} is ours!`); }
    // defenders shift from quiet zones into the fight
    if (zi < DECK && count(0, zi) && count(1, zi)) for (const nz of [zi - 1, zi + 1]) { if (nz < 0 || nz > 2 || count(0, nz) || count(1, nz) < 3) continue;
      const m = board.men.find(q => q.team === 1 && q.zone === nz && q.st === 'fight'); if (m) { m.zone = zi; m.st = 'walk'; m.t0 = t; m.from = m.m.position.clone(); m.home = homeIn(zi); } }
    Z.ctrl = (count(0, zi) + count(0, zi, 'walk')) / Math.max(1, count(0, zi) + count(1, zi) + count(1, zi, 'walk'));
  });
  // idle boarders in taken zones press on to the chosen zone if it is next door
  const sel = board.sel; for (const zi of [0, 1, 2]) { if (zi === sel || Math.abs(zi - sel) !== 1 || !board.zones[zi].taken || board.zones[sel].taken) continue;
    board.men.filter(m => m.team === 0 && m.zone === zi && m.st === 'fight').forEach(m => { m.zone = sel; m.st = 'walk'; m.t0 = t; m.from = m.m.position.clone(); m.home = homeIn(sel); m.via = zi === 1 ? 'waist' : 'side'; }); }
  // her captain counter-attacks when he has idle men and our deck looks thin
  if ((board.ctrCd -= .5) <= 0 && !count(1, DECK) && !count(1, DECK, 'cross')) {
    const idle = board.men.filter(m => m.team === 1 && m.st === 'fight' && m.zone < DECK && !count(0, m.zone));
    const guard = count(0, DECK);
    const rush = board.byThem && !board.rushed; // her first rush, when she ran aboard us
    if (idle.length >= 6 && (rush || idle.length > guard * .7)) { board.rushed = true;
      const n = Math.min(rush ? 18 : 12, Math.floor(idle.length * .6));
      const rushers = idle.sort(() => Math.random() - .5).slice(0, n);
      rushers.forEach((m, i) => { m.zone = DECK; m.st = 'cross'; m.from = m.m.position.clone(); m.home = homeOnP(false); m.t0 = t + i * .12; });
      board.zones[DECK].eshock = t + CROSS + 3; board.zones[DECK].wasHit = true; board.ctrCd = 18;
      say(`They're boarding us! ${strength(rushers)} Spaniards coming over the rail. Repel boarders!`, true);
    } else board.ctrCd = 3; }
  if (count(1, DECK) && !count(0, DECK)) { board.lost = true; board.phase = 'over'; P.struck = true; say('They have carried our deck. We are taken!', true); return; }
  if (board.zones[DECK].wasHit && !count(1, DECK) && !count(1, DECK, 'cross')) { board.zones[DECK].wasHit = false;
    say('Boarders repelled! Our deck is clear. Send a wave to carry her (Space), or cut loose (X).'); }
  // a lull: nobody fighting, crossing or moving anywhere. If she ran aboard us and was beaten off, and we have not
  // boarded her back, a beaten captain cuts his grapnels and sheers off rather than wait to be carried; otherwise we
  // are reminded what we can do (it used to sit like this for ever, every man standing still)
  const busy = board.zones.some((Z, zi) => count(0, zi) && count(1, zi)) || board.men.some(m => m.st === 'cross' || m.st === 'walk');
  board.quiet = busy ? 0 : (board.quiet || 0) + .5;
  if (board.quiet >= 12) { board.quiet = 0;
    if (board.byThem && !board.waves) { say(`${E.Name} cuts her grapnels and sheers off!`, true); E.boardAt = t + 45; E.sail = 2; endBoard(); return; }
    say('The men wait on your word: send a wave (Space), or cut loose (X).'); }
  const defenders = board.men.filter(m => m.team === 1 && m.st !== 'dead').length, ours = board.men.filter(m => m.team === 0 && m.zone < DECK && (m.st === 'fight' || m.st === 'walk' || m.st === 'cross')).length;
  if (board.zones[2].taken || defenders <= Math.max(2, (board.eStartF ?? board.eStart) * .22)) {
    capture(); return; }
  if (!ours && reserveCount() < 4 && board.waves && !count(1, DECK)) { say('Our boarders are thrown back! Cut loose!', true); endBoard(); P.sail = 2; }
}
export function boardCam(dt) { const dir = new V3(P.x - E.x, 0, P.z - E.z), gap = dir.length(); if (gap < .1) return; dir.normalize();
  // Looking over our own ship into hers: the camera stands beyond ours, a little off the line between them. When ours
  // is the great ship, her tall side would hide the enemy and the fight on her deck, so the camera crosses to the
  // enemy's side, higher and further round toward her quarter, and looks across her deck at ours, the two hulls and the
  // men crossing between them all in the picture.
  const big = sizeK(P.C) > sizeK(E.C) * 1.3, from = big ? -1 : 1;
  const k = big ? .3 : 0;   // the target: on her, or a third of the way across toward us
  camTarget.position.copyFromFloats(E.x + dir.x * (3 + gap * k), E.y + 2, E.z + dir.z * (3 + gap * k));
  cam.alpha += wrap(Math.atan2(from * dir.z, from * dir.x) + (big ? .75 : .5) - cam.alpha) * Math.min(1, dt * 1.2);
  const want = big ? 30 + 34 * sizeK(P.C) * .5 + gap * .6 : 40 * Math.max(1, Math.max(P.C.L, E.C.L) / 17.4 * .8);   // stand back further from a great ship
  camTarget.position.y = big ? (E.y + Math.max(2, E.C.deckAt(0) - .5) + P.y + P.C.deckAt(0)) / 2 : E.y + Math.max(2, E.C.deckAt(0) - .5);
  cam.radius += (want - cam.radius) * Math.min(1, dt * 1.2); cam.beta += ((big ? .9 : .95) - cam.beta) * Math.min(1, dt * 1.2); }
export function updateBoardHud() {
  const r = boardReady(), bb = $('boardb'), near = !E.gone && Math.hypot(E.x - P.x, E.z - P.z) < 120;
  // the boarding prompt appears only when it matters: ready, or close enough to be worth a hint
  bb.hidden = !!board || !(r.ok || (near && r.why)); bb.textContent = (r.why || 'Board') + (r.ok ? ' · B' : ''); bb.title = 'Close to 30 m at about her speed, then press B'; bb.disabled = !r.ok; bb.classList.toggle('ready', r.ok);
  if (!board) return;
  const hands = (team, zone, crossing = false) => strength(board.men.filter(m =>
    m.team === team && m.zone === zone && m.st !== 'dead' && (m.st === 'cross') === crossing));
  board.zones.forEach((Z, zi) => { const a = hands(0, zi), d = hands(1, zi), c = hands(0, zi, true);
    $('zc' + zi).textContent = zi === DECK ? `${a} vs ${d + hands(1, zi, true)}` : Z.taken && !d ? 'taken' : `${a}${c ? ' +' + c : ''} vs ${d}`; pct('zb' + zi, Z.ctrl * 100);
    if (zi < DECK) $('zone' + zi).setAttribute('aria-pressed', board.sel === zi); });
  $('wave').textContent = board.phase === 'grapple' ? 'Hauling alongside…' : board.waveCd > 0 ? `Next wave in ${Math.ceil(board.waveCd)} s` : `Send wave (${strength(board.men.filter(ready).slice(0, WAVE))}) · Space`;
  $('wave').disabled = board.phase !== 'fight' || board.waveCd > 0 || !reserveCount();
  $('zone3').classList.toggle('alarm', count(1, DECK) + count(1, DECK, 'cross') > 0);
  $('swiv').textContent = board.swivCd > 0 ? `Swivels ${Math.ceil(board.swivCd)} s` : 'Swivels · Q'; $('swiv').disabled = board.phase !== 'fight' || board.swivCd > 0;
  $('resv').textContent = `${strength(board.men.filter(ready))} ready to board`;
}
