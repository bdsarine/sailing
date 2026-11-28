// @ts-nocheck
// Hull geometry, sails and rigging, ship construction, and the sailing, buoyancy and flooding step for a ship.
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
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= shared hull geometry (bow points +z, waterline y=0) ================= */
export const ST = 28, Z0 = -8, Z1 = 9.4, BEAM = 3.05;
export const halfW = s => s > 0 ? BEAM * (1 - Math.pow(s, 2.1)) : BEAM * (1 - .3 * s * s);
export const topY = s => 1.75 + .5 * s * s + .35 * Math.pow(Math.max(s, 0), 3);
export const keel = s => 1.5 - .6 * s;
export const sAt = z => ((z - Z0) / (Z1 - Z0)) * 2 - 1;
export const SEC = [[-1, 'top'], [-.99, .35], [-.93, -.3], [-.8, -.6], [-.55, -.86], [-.28, -.97], [0, -1], [.28, -.97], [.55, -.86], [.8, -.6], [.93, -.3], [.99, .35], [1, 'top']];
export const DECK_DROP = .72; // deck below the rail top (matches tools/blender/build_sloop.py)
export const MAST_Z = 3.6, GUN_Z = [3.0, .4, -2.2, -4.8]; // bow to stern
export const HULL_BOX = [new V3(-3.2, -1.9, -8.3), new V3(3.2, 2.7, 9.6)];
export const CREW_BOX = [new V3(-3, 1.6, -8), new V3(3, 3.8, 8.6)];
export const RIG_BOX = [new V3(-7.5, 3.2, -15.5), new V3(7.5, 26, 17.5)];

export function makeSail(name, parent, m, N = 12, flag = false) {
  const grid = (p00, p10, p01, p11, bill, amt, flut, t) => { const pa = [];
    const cell = (u, v) => { const a = V3.Lerp(p00, p01, v), b = V3.Lerp(p10, p11, v), p = V3.Lerp(a, b, u);
      const bulge = Math.sin(Math.PI * u) * Math.pow(Math.sin(Math.PI * Math.min(v * 1.05, 1)), .7) * (1 - .25 * v);
      const fl = flut * Math.sin(t * 13 + u * 9 + v * 4) * (flag ? u : Math.sin(Math.PI * u)) * .5;
      return p.add(bill.scale(amt * bulge + fl)); };
    if (flag) for (let j = 0; j <= N; j++) { const row = []; for (let i = 0; i <= N; i++) row.push(cell(i / N, j / N)); pa.push(row); }
    else for (let i = 0; i <= N; i++) { const row = []; for (let j = 0; j <= N; j++) row.push(cell(i / N, j / N)); pa.push(row); }
    return pa; };
  const z = V3.Zero(), mesh = B.MeshBuilder.CreateRibbon(name, { pathArray: grid(z, new V3(0, 0, -1), new V3(0, 1, 0), new V3(0, 1, -1), z, 0, 0, 0), updatable: true }, scene);
  mesh.material = m; mesh.parent = parent;
  return { mesh, set(p00, p10, p01, p11, bill, amt, flut, t) { B.MeshBuilder.CreateRibbon(name, { pathArray: grid(p00, p10, p01, p11, bill, amt, flut, t), instance: mesh }); } };
}
export function spar(name, a, b, d0, d1, parent) { const len = V3.Distance(a, b);
  const m = B.MeshBuilder.CreateCylinder(name, { height: len, diameterTop: d1, diameterBottom: d0, tessellation: 10 }, scene);
  m.position = V3.Center(a, b); const dir = b.subtract(a).normalize(), axis = V3.Cross(V3.Up(), dir);
  const ang = Math.acos(Math.max(-1, Math.min(1, V3.Dot(V3.Up(), dir))));
  if (axis.length() > 1e-5) m.rotationQuaternion = B.Quaternion.RotationAxis(axis.normalize(), ang);
  m.material = sparMat; m.parent = parent; return m; }
/* ================= ships ================= */
export function makeShip(o) {
  const root = new B.TransformNode(o.id, scene);
  const hullMat = mat(o.id + 'hull', 1, 1, 1, .08, true);
  const paths = [], cols = [], portTop = [], stbTop = [];
  for (let i = 0; i <= ST; i++) { const t = i / ST, z = Z0 + t * (Z1 - Z0), s = t * 2 - 1, w = halfW(s), ty = topY(s), d = keel(s), path = [];
    for (const [fx_, fy] of SEC) { const y = fy === 'top' ? ty : fy > 0 ? fy * ty : fy * d; path.push(new V3(fx_ * w, y, z));
      cols.push(y < -.08 ? new B.Color4(.8, .77, .68, 1) : y < .32 ? new B.Color4(.07, .06, .05, 1) : new B.Color4(...o.side, 1)); }
    paths.push(path); portTop.push(new V3(-w * .96, ty - DECK_DROP, z)); stbTop.push(new V3(w * .96, ty - DECK_DROP, z)); }
  const hull = B.MeshBuilder.CreateRibbon(o.id + 'h', { pathArray: paths, colors: cols }, scene); hull.material = hullMat; hull.parent = root;
  const st0 = paths[0], transom = B.MeshBuilder.CreateRibbon(o.id + 'tr', { pathArray: [st0, st0.map(p => new V3(0, p.y, p.z))] }, scene);
  transom.material = mat(o.id + 'trm', ...o.side, .04, true); transom.parent = root;
  const deck = B.MeshBuilder.CreateRibbon(o.id + 'dk', { pathArray: [portTop, stbTop] }, scene); deck.material = deckMat; deck.parent = root;
  const waleMat = mat(o.id + 'wale', ...o.wale, .1, true);
  const guns = [], proc = [hull, transom, deck]; // proc: placeholder parts replaced by the Blender model
  for (const side of [-1, 1]) { const a = [], b = [];
    paths.forEach(p => { const w = Math.abs(p[0].x) * 1.012 + .03; a.push(new V3(side * w, p[0].y - .32, p[0].z)); b.push(new V3(side * w, p[0].y - .58, p[0].z)); });
    const wale = B.MeshBuilder.CreateRibbon(o.id + 'w', { pathArray: [a, b] }, scene); wale.material = waleMat; wale.parent = root; proc.push(wale);
    GUN_Z.forEach((z, gi) => { const s = sAt(z), m = B.MeshBuilder.CreateCylinder(o.id + 'g', { height: 1.6, diameterTop: .22, diameterBottom: .32, tessellation: 10 }, scene);
      m.rotation.z = Math.PI / 2; const bx = halfW(s) + .35; m.position.set(side * bx, topY(s) - .2, z); m.material = blackMat; m.parent = root; proc.push(m);
      guns.push({ side, z, bx, mesh: m, muzzle: new V3(side * (bx + .85), topY(s) - .2, z) }); }); }
  proc.push(spar(o.id + 'mast', new V3(0, .9, MAST_Z), new V3(0, 24.5, MAST_Z), .5, .22, root));
  proc.push(spar(o.id + 'bs', new V3(0, 2.3, 7.6), new V3(0, 3.7, 17.5), .38, .18, root));
  const cabin = B.MeshBuilder.CreateBox(o.id + 'cab', { width: 3, height: .7, depth: 2.6 }, scene);
  cabin.position.set(0, 1.6, -4.6); cabin.material = mat(o.id + 'cabm', .3, .2, .12); cabin.parent = root; proc.push(cabin);
  const mainPivot = new B.TransformNode(o.id + 'mp', scene); mainPivot.parent = root; mainPivot.position.set(0, 0, MAST_Z);
  const topPivot = new B.TransformNode(o.id + 'tp', scene); topPivot.parent = root; topPivot.position.set(0, 0, MAST_Z);
  const boom = spar(o.id + 'boom', new V3(0, 4.1, -.3), new V3(0, 4.1, -15.2), .34, .26, mainPivot);
  const gaff = spar(o.id + 'gaff', new V3(0, 14.6, -.3), new V3(0, 18.6, -10.2), .3, .2, mainPivot);
  const yard = spar(o.id + 'yard', new V3(-5.4, 21.4, .45), new V3(5.4, 21.4, .45), .22, .22, topPivot);
  const sm = canvasMat(o.id + 'cv', o.canvas);
  const fm = mat(o.id + 'flag', 1, 1, 1, 0, true); fm.diffuseTexture = o.flag;
  const RIG = [[[0, 23.8, MAST_Z], [0, 3.7, 17.4]], [[0, 18, MAST_Z], [0, 3.2, 13]], [[0, 20, MAST_Z], [-2.9, 1.9, 1.2]], [[0, 20, MAST_Z], [2.9, 1.9, 1.2]],
    [[0, 20, MAST_Z], [-2.9, 1.9, 2.4]], [[0, 20, MAST_Z], [2.9, 1.9, 2.4]], [[0, 23, MAST_Z], [-2.6, 2.3, -3]], [[0, 23, MAST_Z], [2.6, 2.3, -3]]];
  const rig = B.MeshBuilder.CreateLineSystem(o.id + 'rig', { lines: RIG.map(l => l.map(p => new V3(...p))) }, scene); rig.color = new C3(.08, .07, .06); rig.parent = root;
  const wakeEm = new V3(), bowEm = new V3();
  const wake = stream(o.id + 'wake', 2500, wakeEm);
  Object.assign(wake, { minSize: 1, maxSize: 2.4, minLifeTime: 2, maxLifeTime: 4.5, minEmitPower: .6, maxEmitPower: 1.6, gravity: V3.Zero() });
  wake.addSizeGradient(0, .5); wake.addSizeGradient(1, 4.5); wake.addColorGradient(0, new B.Color4(1, 1, 1, .3)); wake.addColorGradient(1, new B.Color4(1, 1, 1, 0));
  const spray = stream(o.id + 'spray', 1500, bowEm);
  Object.assign(spray, { minSize: .3, maxSize: 1.1, minLifeTime: .5, maxLifeTime: 1.2, minEmitPower: 2, maxEmitPower: 4.5, gravity: new V3(0, -9, 0) });
  const dmgEm = new V3(), dmg = stream(o.id + 'dmg', 1200, dmgEm);
  Object.assign(dmg, { minSize: 3, maxSize: 6, minLifeTime: 5, maxLifeTime: 9, minEmitPower: .8, maxEmitPower: 1.6, emitRate: 0,
    color1: new B.Color4(.13, .12, .11, .7), color2: new B.Color4(.2, .19, .18, .6), colorDead: new B.Color4(.35, .34, .33, 0) });
  dmg.addSizeGradient(0, 2); dmg.addSizeGradient(1, 11);
  proc.push(boom, gaff, yard);
  const s = { o, root, guns, proc, mainPivot, topPivot, gaff, wake, spray, wakeEm, bowEm, dmg, dmgEm, sm, holesM: [],
    main: makeSail(o.id + 'ms', mainPivot, sm), top: makeSail(o.id + 'ts', topPivot, sm), jib: makeSail(o.id + 'jb', root, sm),
    flag: makeSail(o.id + 'fl', root, fm, 6, true), pending: [], inv: B.Matrix.Identity(), vel: V3.Zero() };
  resetShip(s); return s;
}
export function resetShip(s) { const o = s.o;
  Object.assign(s, { x: o.x, z: o.z, hdg: o.hdg * D2R, spd: 3.5, sail: 2, hoist: [1, 1, 1], heel: 0, pitch: 0, roll: 0, y: 0, rudder: 0, steer: 0, bill: [1, 1, 1],
    hull: 100, rig: 100, crew: o.crew, crew0: o.crew, holes: 0, flood: 0, struck: false, sinking: 0, gone: false, flagY: 0,
    load: [1, 1], loaded: ['round', 'round'], ammo: 'round', elev: 1, train: 0, want: o.hdg * D2R, think: 0, pending: [],
    steerF: 1, yardFall: 0, yardGone: false, armed: [null, null], tilt: [0, 0], tiltAvg: [0, 0], tiltRate: [0, 0], tiltInit: false, warnAt: 0, tgt: null, ramAt: 0, first: [true, true], boardAt: 0 });
  s.topPivot.position.y = 0; s.topPivot.rotation.z = 0; s.sm.redraw();
  s.holesM.forEach(m => m.dispose()); s.holesM.length = 0;
  s.root.setEnabled(true); s.wake.start(); s.spray.start(); }

export const P = makeShip({ id: 'p', x: 0, z: 0, hdg: 200, crew: 80, side: [.24, .15, .09], wale: [.62, .44, .16], canvas: '#efe5cd', flag: jollyTex });
// your consort: a second Bermuda sloop, sailed by her own captain under your orders
export const P2 = makeShip({ id: 'p2', x: -150, z: -60, hdg: 200, crew: 66, side: [.2, .19, .16], wale: [.58, .56, .5], inner: [.18, .3, .22], canvas: '#ebe1c6', flag: jollyTex });
// two guarda costas of the Spanish coast guard
export const E1 = makeShip({ id: 'e', x: 600, z: 560, hdg: 228, crew: 64, fast: 1.06, side: [.42, .12, .08], wale: [.85, .7, .25], canvas: '#f6f1e4', flag: burgundyTex });
export const E2 = makeShip({ id: 'e2', x: 760, z: 640, hdg: 228, crew: 58, fast: 1.03, side: [.36, .2, .1], wale: [.8, .62, .3], inner: [.3, .22, .14], canvas: '#f1ead8', flag: burgundyTex });
export const SHIPS = [P, P2, E1, E2];
Object.assign(P, { name: 'your sloop', Name: 'Your sloop', team: 0 }); Object.assign(P2, { name: 'the Swallow', Name: 'The Swallow', team: 0, order: 'target' });
Object.assign(E1, { name: 'the San Antonio', Name: 'The San Antonio', team: 1 }); Object.assign(E2, { name: 'the Santa Rosa', Name: 'The Santa Rosa', team: 1 });
/** E is your current target: the enemy the HUD, aim guide, battle camera, gunner view and boarding work against. Live binding. */
export let E = E1;
export function setTarget(s) { if (s && s.team === 1) E = s; }
export const fighting = s => !s.gone && !s.sinking && !s.struck;
export const foesOf = s => SHIPS.filter(o => o.team !== s.team);
export const friendsOf = s => SHIPS.filter(o => o.team === s.team && o !== s);
export function sailShip(s, dt) {
  if (s.gone) return;
  const rel = wrap(wf - s.hdg), off = Math.abs(rel) / D2R, lee = rel > 0 ? -1 : 1, w = WINDS[windIdx];
  if (s.struck || s.sinking) s.sail = 0;
  const sf = SAILS[s.sail].f, rigF = .3 + .7 * s.rig / 100, floodF = 1 - s.flood * .006;
  s.rudder += ((s.sinking ? 0 : s.steer) - s.rudder) * Math.min(1, dt * 3);
  const kn = s.spd / .5144;
  s.hdg = wrap(s.hdg + s.rudder * s.steerF * dt * D2R * (3 + 7 * Math.min(kn / 6, 1)));
  const target = polar(off) * 11 * sf * w.f * rigF * floodF * (s.o.fast || 1) * .5144;
  s.spd += (target - s.spd) * dt * (target > s.spd ? .16 : .09);
  const fwd = new V3(Math.sin(s.hdg), 0, Math.cos(s.hdg)), side = new V3(fwd.z, 0, -fwd.x);
  s.x += fwd.x * s.spd * dt; s.z += fwd.z * s.spd * dt; s.vel.copyFrom(fwd.scale(s.spd));
  if (board && s === P) { // lashed alongside: haul in during the grapple, then ride with her
    const tw = V3.TransformCoordinates(new V3(board.bs * 8.3, 0, board.oz), E.root.getWorldMatrix()), k = board.phase === 'grapple' ? Math.min(1, dt * 1.1) : 1;
    s.x += (tw.x - s.x) * k; s.z += (tw.z - s.z) * k; s.hdg = wrap(s.hdg + wrap(E.hdg - s.hdg) * k); s.spd = E.spd; s.vel.copyFrom(E.vel); }
  const hB = waveHeight(s.x + fwd.x * 7, s.z + fwd.z * 7, t), hS = waveHeight(s.x - fwd.x * 6, s.z - fwd.z * 6, t);
  const hP = waveHeight(s.x - side.x * 2.6, s.z - side.z * 2.6, t), hR = waveHeight(s.x + side.x * 2.6, s.z + side.z * 2.6, t);
  const k = Math.min(1, dt * 2.2);
  const settle = s.flood * .018 + (s.sinking ? s.sinking * s.sinking * .02 : 0);
  s.y += ((hB + hS + hP + hR) / 4 + .12 - settle - s.y) * k;
  s.pitch += (Math.atan2(hS - hB, 13) * .8 + (s.sinking ? -s.sinking * .012 : 0) - s.pitch) * k;
  const heelT = lee * sf * w.f * rigF * Math.sin(Math.min(off, 120) * D2R) * 6.5 * D2R * (off < 50 ? .2 : 1) + s.flood * .004 + (s.sinking ? s.sinking * .02 : 0);
  s.heel += (heelT - s.heel) * dt * .8;
  s.roll += (Math.atan2(hR - hP, 5.2) * .6 - s.roll) * k;
  s.root.position.set(s.x, s.y, s.z);
  s.root.rotationQuaternion = B.Quaternion.RotationYawPitchRoll(s.hdg, s.pitch, -(s.roll + s.heel));
  s.root.computeWorldMatrix(true); s.root.getWorldMatrix().invertToRef(s.inv);
  // sails
  const want = [s.sail >= 1 ? (s.sail === 2 ? 1 : .72) : 0, s.sail === 2 && s.rig > 35 ? 1 : 0, s.sail >= 1 ? 1 : 0];
  for (let i = 0; i < 3; i++) s.hoist[i] += (want[i] - s.hoist[i]) * Math.min(1, dt * 1.2);
  const irons = off < 52, flut = irons ? .35 : off < 58 ? .12 : 0, ragged = (100 - s.rig) / 100 * .25;
  const boom = Math.max(4, Math.min(80, (off - 38) * .62)) * D2R;
  s.mainPivot.rotation.y += (-lee * boom - s.mainPivot.rotation.y) * Math.min(1, dt * 1.5);
  s.topPivot.rotation.y += (lee * Math.max(0, Math.min(38, (180 - off) * .42)) * D2R - s.topPivot.rotation.y) * Math.min(1, dt * 1.2);
  const bsign = (node, local) => Math.sign(V3.Dot(V3.TransformNormal(local, node.getWorldMatrix()).normalize(), windTo)) || 1;
  const press = (irons ? .25 : 1) * w.f;
  s.bill[0] += (bsign(s.mainPivot, new V3(1, 0, 0)) - s.bill[0]) * Math.min(1, dt * 2);
  s.bill[1] += (bsign(s.topPivot, new V3(0, 0, 1)) - s.bill[1]) * Math.min(1, dt * 2);
  const h0 = s.hoist[0], gy = 4.4 + 9.9 * h0, py = 4.4 + 13.7 * h0, pz = -1 - 8.6 * h0;
  s.gaff.position.y = 14.6 + (h0 - 1) * 11 + 2; s.gaff.setEnabled(h0 > .05); s.main.mesh.setEnabled(h0 > .03);
  if (h0 > .03) s.main.set(new V3(0, 4.4, -.6), new V3(0, 4.4, -14.6), new V3(0, gy, -.6), new V3(0, py, pz), new V3(s.bill[0], 0, 0), 1.6 * press * h0, flut + ragged, t);
  const h1 = s.hoist[1]; s.top.mesh.setEnabled(h1 > .03);
  if (h1 > .03) s.top.set(new V3(-6.2, 21.3 - 4.4 * h1, .45), new V3(6.2, 21.3 - 4.4 * h1, .45), new V3(-5.2, 21.3, .45), new V3(5.2, 21.3, .45), new V3(0, 0, s.bill[1]), 1.1 * press, flut * .6 + ragged, t + 1);
  const h2 = s.hoist[2]; s.jib.mesh.setEnabled(h2 > .03);
  const clew = new V3(lee * (.6 + Math.min(3.2, boom * 2.4)), 2.7, 7.6), tack = new V3(0, 3.7, 17.3), head = V3.Lerp(tack, new V3(0, 18.4, MAST_Z + .3), h2);
  const jn = V3.Cross(head.subtract(tack), clew.subtract(tack)).normalize();
  s.bill[2] += ((Math.sign(V3.Dot(V3.TransformNormal(jn, s.root.getWorldMatrix()), windTo)) || 1) - s.bill[2]) * Math.min(1, dt * 2);
  if (h2 > .03) s.jib.set(tack, clew, head, head, jn.scale(s.bill[2]), press * h2, flut * .8 + ragged, t + 2);
  const onDeck = s === P && view === 1; // gunner's view: sails and swinging spars hidden for a clear line of sight
  if (s.rig < 30 && !s.yardFall && !s.sinking) { s.yardFall = .001; say(s === P ? 'Our topsail yard comes crashing down!' : s === E ? 'Her topsail yard comes crashing down!' : `${s.Name}'s topsail yard comes down.`, s.team === 0); }
  if (s.yardFall && !s.yardGone) { s.yardFall += dt; const d = Math.min(1, s.yardFall / 1.5);
    s.topPivot.position.y = -d * d * 18; s.topPivot.rotation.z = d * .9 * (s.o.x > 0 ? 1 : -1); if (s.yardFall > 1.7) s.yardGone = true; }
  s.mainPivot.setEnabled(!onDeck); s.topPivot.setEnabled(!onDeck && !s.yardGone); if (onDeck) s.jib.mesh.setEnabled(false);
  s.dmgEm.copyFrom(V3.TransformCoordinates(new V3(rnd(1.5), 2.2, rnd(5)), s.root.getWorldMatrix()));
  s.dmg.emitRate = s.gone ? 0 : Math.max(0, 70 - s.hull) * .9 + (s.sinking ? 30 : 0);
  s.dmg.gravity = windTo.scale(WINDS[windIdx].ms * .25).add(new V3(0, 1.2, 0));
  // colours: struck = hauled down
  s.flagY += ((s.struck ? -20 : 0) - s.flagY) * Math.min(1, dt * .5);
  const fl = V3.TransformNormal(windTo, s.inv).normalize().scale(3.2), fy = 24.4 + s.flagY, f0 = new V3(0, fy, MAST_Z), fly = f0.add(new V3(fl.x, 0, fl.z));
  s.flag.set(f0, fly, new V3(0, fy + 2.2, MAST_Z), fly.add(new V3(0, 2.2, 0)), new V3(fl.z, 0, -fl.x).normalize(), 0, .55 * w.f, t * 1.7 + s.o.x);
  // guns run out when loaded, run in when firing
  for (const g of s.guns) { const L = s.load[g.side < 0 ? 0 : 1]; g.mesh.position.x = g.side * (g.bx - (L >= 1 ? 0 : .9 * (1 - Math.min(1, L * 3)))); }
  // wake and spray
  const wm = s.root.getWorldMatrix();
  s.wakeEm.copyFrom(V3.TransformCoordinates(new V3(0, .2, -8.4), wm)); s.wake.emitRate = s.sinking ? 0 : kn * 6; // churn under the counter; the trail itself is a ribbon on the sea (wakes.ts)
  s.wake.direction1 = fwd.scale(-.3).add(side.scale(1.3)); s.wake.direction2 = fwd.scale(-.3).subtract(side.scale(1.3));
  s.bowEm.copyFrom(V3.TransformCoordinates(new V3(0, .3, 8.6), wm));
  s.spray.emitRate = s.sinking ? 0 : Math.max(0, kn - 4) * 5; // a little steady spray; slamming into a crest throws the real sheets (wakes.ts)
  s.spray.direction1 = side.scale(1.2).add(new V3(0, 1.4, 0)).add(fwd.scale(.6)); s.spray.direction2 = side.scale(-1.2).add(new V3(0, 1.4, 0)).add(fwd.scale(.6));
  // flooding: holes let water in, the pumps fight it
  const inflow = s.holes * .32, pumps = (s.sinking ? 0 : 1) * .55 * Math.min(1, s.crew / (s.crew0 * .5));
  s.flood = Math.max(0, s.flood + (inflow - Math.min(inflow * .9, pumps)) * dt);
  if (!s.sinking && (s.flood >= 100 || s.hull <= 0)) { s.sinking = .01; s.struck = true; }
  if (s.sinking) { s.sinking += dt; if (s.sinking > 26) { s.gone = true; s.root.setEnabled(false); s.wake.stop(); s.spray.stop(); } }
}

/* ================= collisions: hulls as capsules along the keel, pushed apart; a hard ram hurts both ================= */
function segClosest(ax, az, bx, bz, cx, cz, dx, dz) { // closest points between segments AB and CD (2D)
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = ax - cx, wz = az - cz;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz, D = a * c - b * b;
  let sc = D < 1e-6 ? 0 : Math.max(0, Math.min(1, (b * e - c * d) / D)), tc = (b * sc + e) / c;
  if (tc < 0) { tc = 0; sc = Math.max(0, Math.min(1, -d / a)); } else if (tc > 1) { tc = 1; sc = Math.max(0, Math.min(1, (b - d) / a)); }
  return [ax + ux * sc, az + uz * sc, cx + vx * tc, cz + vz * tc];
}
const HULL_R = 3.1, KEEL_A = -7.4, KEEL_B = 8.6;
export function separateShips() {
  for (let i = 0; i < SHIPS.length; i++) for (let j = i + 1; j < SHIPS.length; j++) { const A = SHIPS[i], Bs = SHIPS[j];
    if (A.gone || Bs.gone || Math.abs(A.x - Bs.x) + Math.abs(A.z - Bs.z) > 40) continue;
    const ends = s => [s.x + Math.sin(s.hdg) * KEEL_A, s.z + Math.cos(s.hdg) * KEEL_A, s.x + Math.sin(s.hdg) * KEEL_B, s.z + Math.cos(s.hdg) * KEEL_B];
    const [p1x, p1z, p2x, p2z] = segClosest(...ends(A), ...ends(Bs)), nx = p2x - p1x, nz = p2z - p1z, d = Math.hypot(nx, nz), over = 2 * HULL_R - d;
    if (over <= 0) continue;
    const ux = d > 1e-4 ? nx / d : 1, uz = d > 1e-4 ? nz / d : 0, push = over / 2;
    A.x -= ux * push; A.z -= uz * push; Bs.x += ux * push; Bs.z += uz * push;
    const closing = (A.vel.x - Bs.vel.x) * ux + (A.vel.z - Bs.vel.z) * uz; // m/s toward each other
    A.spd *= .985; Bs.spd *= .985;
    if (closing > 1.5 && t > (A.ramAt || 0) && t > (Bs.ramAt || 0)) { A.ramAt = Bs.ramAt = t + 2;
      const dmg = closing * 2.5; A.hull = Math.max(0, A.hull - dmg); Bs.hull = Math.max(0, Bs.hull - dmg);
      sound('crack', new V3((p1x + p2x) / 2, 2, (p1z + p2z) / 2), 1);
      if (A === P || Bs === P) say(`We run foul of ${(A === P ? Bs : A).name}!`, true); } }
}
