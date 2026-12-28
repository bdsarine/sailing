// @ts-nocheck
// Hull geometry, sails and rigging, ship construction, and the sailing, buoyancy and flooding step for a ship.
import { PLAN, CREW } from './plan';
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { runOut } from '../sim/broadside';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SLOOP, BRIGANTINE, MANOFWAR, SCHOONER, FRIGATE, SEVENTYFOUR } from './hulls';
import { buildShipRig, stepShipRig, furlSail, SET, ropeLook } from './rig';
import { buildSchoonerRig, stepSchoonerRig } from './schooner';
import { mend, shotAway, sparName, tipped } from './falling';
import { stumps } from './wreckage';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, AIR, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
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
import { W } from './weather';
import { Battered } from './battered';
/** How much faster ships move over the water than the speed they show (1 = true to the knots). */
export const PACE = 1.12;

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

/** How a sail bellies, by how it is cut: how free its two up-and-down edges and its foot are to leave the straight line between
 *  its corners (0 made fast, 1 held at the corners only). A square sail hangs from its yard by the head and by its clews, so
 *  all three bag out and the foot arches; a gaff sail is laced to its mast; a headsail runs on its stay. */
export const CUTS = { square: [1, 1, 1], gaff: [0, .75, .22], stay: [0, .7, .5], lateen: [.35, .7, .5] };
/** How far out the wind bags the cloth at u across, v up (1 at its deepest, a third of the way up). */
export function bellyAt(u, v, cut = CUTS.square) {
  const span = Math.sin(Math.PI*Math.max(0, Math.min(1, u))), w = Math.max(0, Math.min(1, v));
  const free = cut[0]*(1 - u) + cut[1]*u, edge = free*.3*Math.pow(Math.sin(Math.PI*w), .8), across = edge + (1 - edge)*Math.pow(span, .72);
  const deep = w < .36 ? 1 - (1 - .62*cut[2])*Math.pow(1 - w/.36, 2) : Math.pow(Math.cos(Math.PI/2*(w - .36)/.64), .72);
  return across*deep;
}
/** Cloth that bags out draws its edges in: how far a point moves toward the middle (of u) and up (of v), full of wind. */
export const drawnIn = (u, v, cut) => (u - .5)*-.085*(u < .5 ? cut[0] : cut[1])*Math.pow(Math.sin(Math.PI*Math.max(0, Math.min(1, v))), .8);
export const arched = (u, v, cut) => .075*cut[2]*Math.pow(Math.sin(Math.PI*u), .8)*Math.pow(1 - Math.max(0, Math.min(1, v)), 3);

// All sails of the same resolution and cut share their immutable spatial coefficients.
// sin(space + time) = sin(space) cos(time) + cos(space) sin(time).
const patterns = new Map();
function clothPattern(N, cut) {
  const key = N + ':' + cut; if (patterns.has(key)) return patterns.get(key);
  const M = N + 1, field = () => new Float64Array(M * M);
  const belly = field(), inward = field(), upward = field(), slack = field(), head = field();
  const gust = field(), gustCos = field(), gust2 = field(), gust2Cos = field(), gust3 = field(), gust3Cos = field();
  const left = field(), leftCos = field(), right = field(), rightCos = field();
  const ripple = field(), rippleCos = field(), flutter = field(), flutterCos = field(), swell = field(), swellCos = field();
  const clew = (u, v) => Math.exp(-(u*u + v*v) / .09);
  const hold = new Float32Array(M * M);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const u = i / N, v = j / N;
    const q = i*M+j, span = Math.sin(Math.PI*u);
    function wave(a, b, angle, weight = 1) {
      a[q] = Math.sin(angle)*weight;
      b[q] = Math.cos(angle)*weight;
    }
    wave(gust, gustCos, 6.283*(u*1.2 + v*.35));
    wave(gust2, gust2Cos, 6.283*(u*2.6 - v*.8));
    wave(gust3, gust3Cos, 6.283*(u*4.5 + v*2.1));
    wave(left, leftCos, (u-v)*22, clew(u,v));
    wave(right, rightCos, (1-u-v)*22, clew(1-u,v));
    wave(ripple, rippleCos, v*11 + u*5, Math.pow(Math.abs(2*u-1),4)*(1-.4*v));
    wave(flutter, flutterCos, u*9 + v*4);
    belly[q] = bellyAt(u, v, cut); inward[q] = drawnIn(u, v, cut); upward[q] = arched(u, v, cut);
    // the fullest part of the sail wanders: a broad swell from side to side and up and down in it
    wave(swell, swellCos, 3.6*(u - .5) + 2.2*(v - .4), belly[q]*span);
    slack[q] = Math.pow(v,1.2)*Math.pow(span,.6)*.22;
    head[q] = Math.sin(u*Math.PI*22)*Math.max(0,v-.88)*.4*span;
    hold[q] = Math.min(1, (1 - v) / .12) * (1 - Math.exp(-(u * u + v * v) / .02)) * (1 - Math.exp(-((1 - u) * (1 - u) + v * v) / .02)) * (1 - Math.exp(-((1 - u) * (1 - u) + (1 - v) * (1 - v)) / .015)) * (1 - Math.exp(-(u * u + (1 - v) * (1 - v)) / .015))
      * Math.min(1, cut[0] + u*8) * Math.min(1, cut[1] + (1 - u)*8) * Math.min(1, cut[2] + v*8); }
  const pattern = { belly, inward, upward, slack, head, hold, gust, gustCos, gust2, gust2Cos, gust3, gust3Cos,
    left, leftCos, right, rightCos, ripple, rippleCos, flutter, flutterCos, swell, swellCos };
  patterns.set(key, pattern);
  return pattern;
}

export function makeSail(name, parent, m, N = 24, flag = false, cut = CUTS.square) {
  const FULL = flag ? 1 : 2.4, M = N + 1, pattern = clothPattern(N, cut);
  const { belly, inward, upward, slack, head, hold, gust, gustCos, gust2, gust2Cos, gust3, gust3Cos,
    left, leftCos, right, rightCos, ripple, rippleCos, flutter, flutterCos, swell, swellCos } = pattern;
  const seed = [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % 1000 / 159;
  // The canvas as a membrane: every grid point moves along the sail's normal, pulled toward the wind's pressure, tied to
  // its neighbours (so a push travels across the cloth as a wave and comes back off the edges) and damped by the air.
  // It is held along the head and at the corners, and free in between, so the loose edges move most.
  const D = new Float32Array(M * M), DV = new Float32Array(M * M), stage = scene;
  function membrane(dt, t, amt, flut) {
    const sub = 3, h = dt / sub, k = 9, kc = 520, damp = 2.6 + 3 / (1 + flut * 6);
    // gust fronts sweeping across the sail, and a ragged, flogging push when she is up in the wind
    const amp = .34 + .15 * Math.min(amt, 2.4) + .9 * flut, g = .55 + .45 * Math.sin(t * .8 + seed * 1.7);
    for (let s_ = 0; s_ < sub; s_++) { const tt = t + s_ * h;
      const a = seed - tt*2.6, b = seed*3 - tt*4.4, c = seed*5 - tt*9;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
      for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
        const q = i * M + j;
        const lap = D[q - M] + D[q + M] + D[q - 1] + D[q + 1] - 4 * D[q];
        const p = amp*g*((gust[q]*ca + gustCos[q]*sa)*.55 + (gust2[q]*cb + gust2Cos[q]*sb)*.3
          + (gust3[q]*cc + gust3Cos[q]*sc)*.15*(1 + flut*4));
        DV[q] += (lap * kc + (p - D[q]) * k - DV[q] * damp) * h; }
      for (let q = 0; q < M * M; q++) { D[q] = (D[q] + DV[q] * h) * hold[q]; if (hold[q] === 0) DV[q] = 0; }
      // the free edges go with the cloth beside them
      for (let i = 1; i < N; i++) { D[i*M] = D[i*M + 1]*hold[i*M]; D[i] = D[M + i]*hold[i]; D[N*M + i] = D[(N - 1)*M + i]*hold[N*M + i]; } }
  }
  // Refill the same ribbon paths. Flags use the transposed UV orientation.
  const paths = Array.from({ length: M }, () => Array.from({ length: M }, () => V3.Zero()));
  const a = V3.Zero(), b = V3.Zero();
  // what the shot damage goes by (tears.ts): its grid, its corners as last set, when, and how loose the cloth hangs at each point
  const rec = { N, mesh: null, c: null, seen: -1e9, loose: null };
  function grid(p00, p10, p01, p11, bill, amt, flut, t) {
    const drift = Math.sin(t*.23 + seed)*.5, drift2 = Math.cos(t*.17 + seed*2)*.6;
    const cl = Math.cos(drift), sl = Math.sin(drift), cr = Math.cos(drift2), sr = Math.sin(drift2);
    const cf = Math.cos(t*13), sf = Math.sin(t*13), ce = Math.cos(t*8.5), se = Math.sin(t*8.5);
    const roll = seed*2.1 + Math.sin(t*.41 + seed)*1.5 + t*.35, cw = Math.cos(roll)*.13, sw = Math.sin(roll)*.13, loose = rec.loose, full = flag ? 0 : Math.min(1, Math.abs(amt)/1.6);
    const cx = (p10.x - p00.x + p11.x - p01.x)/2, cy = (p10.y - p00.y + p11.y - p01.y)/2, cz = (p10.z - p00.z + p11.z - p01.z)/2;
    for (let i = 0; i <= N; i++) {
      const u = i/N, width = (flag ? u : Math.sin(Math.PI*u))*flut*.5;
      const folds = (Math.sin(u*Math.PI*5 + 1.3 + drift)*.7 + Math.sin(u*Math.PI*3 + .4 + drift2)*.3)
        * (1.5 - Math.min(1, amt/2.5));
      V3.LerpToRef(p00, p10, u, a);
      V3.LerpToRef(p01, p11, u, b);
      for (let j = 0; j <= N; j++) {
        const q = i*M+j, p = flag ? paths[j][i] : paths[i][j];
        if (flag) V3.LerpToRef(a, b, j/N, p);
        else { const f = j/N + upward[q]*full, g = inward[q]*full; p.x = a.x + (b.x - a.x)*f + cx*g; p.y = a.y + (b.y - a.y)*f + cy*g; p.z = a.z + (b.z - a.z)*f + cz*g; }
        let offset = amt*(belly[q] + swell[q]*cw + swellCos[q]*sw)*FULL + width*(flutter[q]*cf + flutterCos[q]*sf);
        if (!flag) {
          const crease = (left[q]*cl + leftCos[q]*sl + right[q]*cr + rightCos[q]*sr)*.16 + head[q] + folds*slack[q];
          offset += (ripple[q]*ce - rippleCos[q]*se)*(.04 + flut*.3) + crease*Math.min(1,.35 + amt) + D[q];
          if (loose && loose[q]) offset += loose[q]*(.5*(flutter[q]*cf + flutterCos[q]*sf) + .25*(ripple[q]*ce - rippleCos[q]*se) + .35*Math.sin(t*5.3 + u*7) - .22*amt*belly[q]);
        }
        p.x += bill.x*offset; p.y += bill.y*offset; p.z += bill.z*offset;
      }
    }
    return paths;
  }
  const z = V3.Zero(), mesh = B.MeshBuilder.CreateRibbon(name, { pathArray: grid(z, new V3(0, 0, -1), new V3(0, 1, 0), new V3(0, 1, -1), z, 0, 0, 0), updatable: true }, scene);
  mesh.material = m; mesh.parent = parent; rec.mesh = mesh; if (!flag) m.torn?.add(rec);
  // the cloth has weight: its belly follows the wind like a damped spring, lagging, then filling with a little
  // overshoot (the 'pop' of a sail filling), and breathing with the gusts
  let A = 0, AV = 0, last = 0, frame = Math.floor(Math.random() * 6), lastBuilt = 0;
  return { mesh, cut, set(p00, p10, p01, p11, bill, amt, flut, t) {
    const dt = last ? Math.min(.05, Math.max(0, t - last)) : 0; last = t;
    if (!flag) { const c = rec.c ||= [new V3(), new V3(), new V3(), new V3()]; c[0].copyFrom(p00); c[1].copyFrom(p10); c[2].copyFrom(p01); c[3].copyFrom(p11); rec.seen = performance.now(); }
    // detail by distance: near sails get the full cloth; beyond 300 m no membrane and a new shape every third frame,
    // beyond 700 m every sixth (it is a few pixels across by then)
    const cam = stage.activeCamera, wp = parent?.getAbsolutePosition?.(), dist = cam && wp ? V3.Distance(cam.globalPosition, wp) : 0;
    const every = flag ? (dist > 400 ? 4 : 1) : dist > 700 ? 6 : dist > 300 ? 3 : 1;
    const gust = 1 + .12 * Math.sin(t * .63 + seed) + .07 * Math.sin(t * 1.7 + seed * 2.3) + .035 * Math.sin(t * 3.1 + seed);
    const target = amt * (flag ? 1 : gust);
    if (!dt) A = target; else { AV += ((target - A) * 26 - AV * 4.2) * dt; A += AV * dt; }
    if (!flag && dt && dist < 300) membrane(dt, t, A, flut);
    if (++frame % every && lastBuilt && t - lastBuilt < .5) return; lastBuilt = t;
    B.MeshBuilder.CreateRibbon(name, { pathArray: grid(p00, p10, p01, p11, bill, flag ? amt : A, flut, t), instance: mesh }); } };
}
export function spar(name, a, b, d0, d1, parent) { const len = V3.Distance(a, b);
  const m = B.MeshBuilder.CreateCylinder(name, { height: len, diameterTop: d1, diameterBottom: d0, tessellation: 10 }, scene);
  m.position = V3.Center(a, b); const dir = b.subtract(a).normalize(), axis = V3.Cross(V3.Up(), dir);
  const ang = Math.acos(Math.max(-1, Math.min(1, V3.Dot(V3.Up(), dir))));
  if (axis.length() > 1e-5) m.rotationQuaternion = B.Quaternion.RotationAxis(axis.normalize(), ang);
  m.material = sparMat; m.parent = parent; return m; }
/* ================= ships ================= */
export function makeShip(o) {
  const C = o.cls || SLOOP;
  const root = new B.TransformNode(o.id, scene);
  const hullMat = mat(o.id + 'hull', 1, 1, 1, .08, true);
  const paths = [], cols = [], portTop = [], stbTop = [];
  for (let i = 0; i <= ST; i++) { const t = i / ST, z = C.Z0 + t * C.L, s = t * 2 - 1, w = C.halfW(s), ty = C.topY(s), d = C.keel(s), path = [];
    for (const [fx_, fy] of SEC) { const y = fy === 'top' ? ty : fy > 0 ? fy * ty : fy * d; path.push(new V3(fx_ * w, y, z));
      cols.push(y < -.08 ? new B.Color4(.8, .77, .68, 1) : y < .32 ? new B.Color4(.07, .06, .05, 1) : new B.Color4(...o.side, 1)); }
    paths.push(path); portTop.push(new V3(-w * .96, ty - C.DECK_DROP, z)); stbTop.push(new V3(w * .96, ty - C.DECK_DROP, z)); }
  const hull = B.MeshBuilder.CreateRibbon(o.id + 'h', { pathArray: paths, colors: cols }, scene); hull.material = hullMat; hull.parent = root;
  const st0 = paths[0], transom = B.MeshBuilder.CreateRibbon(o.id + 'tr', { pathArray: [st0, st0.map(p => new V3(0, p.y, p.z))] }, scene);
  transom.material = mat(o.id + 'trm', ...o.side, .04, true); transom.parent = root;
  const deck = B.MeshBuilder.CreateRibbon(o.id + 'dk', { pathArray: [portTop, stbTop] }, scene); deck.material = deckMat; deck.parent = root;
  const waleMat = mat(o.id + 'wale', ...o.wale, .1, true);
  const guns = [], proc = [hull, transom, deck]; // proc: placeholder parts replaced by the Blender model
  for (const side of [-1, 1]) { const a = [], b = [];
    paths.forEach(p => { const w = Math.abs(p[0].x) * 1.012 + .03; a.push(new V3(side * w, p[0].y - .32, p[0].z)); b.push(new V3(side * w, p[0].y - .58, p[0].z)); });
    const wale = B.MeshBuilder.CreateRibbon(o.id + 'w', { pathArray: [a, b] }, scene); wale.material = waleMat; wale.parent = root; proc.push(wale);
    if (C.GUN_LIST) C.GUN_LIST.forEach(gd => { const bx = C.sideX(gd.z, gd.y) + .1, m = B.MeshBuilder.CreateCylinder(o.id + 'g', { height: 1.6, diameterTop: .24, diameterBottom: .36, tessellation: 10 }, scene);
      m.rotation.z = Math.PI / 2; m.position.set(side * bx, gd.y, gd.z); m.material = blackMat; m.parent = root; proc.push(m);
      guns.push({ side, z: gd.z, y: gd.y, tier: gd.tier, lb: gd.lb, bx, base: bx, mesh: m, muzzle: new V3(side * (bx + (gd.tier === 'lower' || gd.tier === 'upper' ? .70 : .40)), gd.y, gd.z) }); });  // run out: muzzle .8 m (.5 m for sakers) outside the planking, as modelled
    else C.GUN_Z.forEach((z, gi) => { const s = C.sAt(z), m = B.MeshBuilder.CreateCylinder(o.id + 'g', { height: 1.6, diameterTop: .22, diameterBottom: .32, tessellation: 10 }, scene);
      m.rotation.z = Math.PI / 2; const bx = C.halfW(s) + .35; m.position.set(side * bx, C.topY(s) - .2, z); m.material = blackMat; m.parent = root; proc.push(m);
      guns.push({ side, z, bx, lb: C.gunLb, mesh: m, muzzle: new V3(side * (bx + .85), C.topY(s) - .2, z) }); }); }   // lb: the schooner's 4-pounders (undefined, i.e. the 6-pounder of the ballistics, for the sloop and brigantine)
  const brig = C.kind === 'brigantine', shipRig = C.rig === 'ship', schRig = C.rig === 'schooner', ownRig = shipRig || schRig;
  if (ownRig) { /* masts, spars and sails: rig.ts buildShipRig / schooner.ts buildSchoonerRig, below */ }
  else if (brig) { proc.push(spar(o.id + 'fmast', new V3(0, .9, C.FORE_Z), new V3(0, C.FORE_TOP, C.FORE_Z), .6, .24, root));
    proc.push(spar(o.id + 'mmast', new V3(0, .9, C.MAST_Z), new V3(0, C.MAIN_TOP, C.MAST_Z), .62, .24, root));
    proc.push(spar(o.id + 'bs', new V3(...C.BOWSPRIT[0]), new V3(...C.BOWSPRIT[1]), .46, .2, root)); }
  else { proc.push(spar(o.id + 'mast', new V3(0, .9, MAST_Z), new V3(0, 24.5, MAST_Z), .5, .22, root));
    proc.push(spar(o.id + 'bs', new V3(0, 2.3, 7.6), new V3(0, 3.7, 17.5), .38, .18, root)); }
  const [cx, cy, cz, cw, ch, cd] = C.cabin, cabin = B.MeshBuilder.CreateBox(o.id + 'cab', { width: cw, height: ch, depth: cd }, scene);
  cabin.position.set(cx, cy, cz); cabin.material = mat(o.id + 'cabm', .3, .2, .12); cabin.parent = root; proc.push(cabin);
  const mainPivot = new B.TransformNode(o.id + 'mp', scene); mainPivot.parent = root; mainPivot.position.set(0, 0, C.MAST_Z);
  const topPivot = new B.TransformNode(o.id + 'tp', scene); topPivot.parent = root; topPivot.position.set(0, 0, C.FORE_Z);
  let boom, gaff, yards = [];
  if (ownRig) { /* rig.ts, schooner.ts */ }
  else if (brig) { boom = spar(o.id + 'boom', new V3(0, C.BOOM.y, C.BOOM.z0), new V3(0, C.BOOM.y, C.BOOM.z1), .38, .28, mainPivot);
    gaff = spar(o.id + 'gaff', new V3(0, C.GAFF.y0, -.35), new V3(0, C.GAFF.y1, C.GAFF.z1), .32, .2, mainPivot);
    yards = C.SQUARES.map((q, i) => spar(o.id + 'yd' + i, new V3(-q.hw, q.y, .5), new V3(q.hw, q.y, .5), .3 - i * .05, .3 - i * .05, topPivot)); }
  else { boom = spar(o.id + 'boom', new V3(0, 4.1, -.3), new V3(0, 4.1, -15.2), .34, .26, mainPivot);
    gaff = spar(o.id + 'gaff', new V3(0, 14.6, -.3), new V3(0, 18.6, -10.2), .3, .2, mainPivot);
    yards = [spar(o.id + 'yard', new V3(-5.4, 21.4, .45), new V3(5.4, 21.4, .45), .22, .22, topPivot)]; }
  const sm = canvasMat(o.id + 'cv', o.canvas, o.cloth);
  const fm = mat(o.id + 'flag', 1, 1, 1, 0, true); fm.diffuseTexture = o.flag;
  // bunting is thin: lit from behind it glows rather than going black (a little of its own colour shows through)
  if (!o.flag._glow) { const sz = o.flag.getSize(), gt = new B.DynamicTexture(o.flag.name + '_glow', { width: sz.width, height: sz.height }, scene, true);
    gt.getContext().drawImage(o.flag.getContext().canvas, 0, 0); gt.update(); gt.level = .32; o.flag._glow = gt; }
  fm.emissiveTexture = o.flag._glow; fm.diffuseColor = new C3(.85, .85, .85);
  const RIG = ownRig ? [] : brig ? (() => { const F = C.FORE_Z, M = C.MAST_Z, L = [];
      L.push([[0, C.FORE_TOP - .6, F], [...C.BOWSPRIT[1]]], [[0, 22.9, F], [0, 4.5, 22.6]], [[0, 15.5, F], [0, 3.6, 13.6]],   // fore stays to the bowsprit
        [[0, C.MAIN_TOP - 1, M], [0, C.FORE_TOP - 1.5, F]], [[0, 16.5, M], [0, 14.5, F]]);                                       // main stays to the fore
      // shrouds and topmast shrouds down to the deadeyes on the channels, which sit between the gunports (build_sloop.py)
      for (const sd of [-1, 1]) { for (const [mz, top, zz] of [[F, 15, [5.2, 6.1]], [F, 22, [5.2]], [M, 17, [-2.4, -1.4]], [M, 24, [-2.4]]])
        for (const z of zz) { const w = C.halfW(C.sAt(z)) + .35; L.push([[0, top, mz], [sd * w, C.topY(C.sAt(z)) - .05, z]]); } }
      return L; })()
    : [[[0, 23.8, MAST_Z], [0, 3.7, 17.4]], [[0, 18, MAST_Z], [0, 3.2, 13]], [[0, 20, MAST_Z], [-2.9, 1.9, 1.2]], [[0, 20, MAST_Z], [2.9, 1.9, 1.2]],
      [[0, 20, MAST_Z], [-2.9, 1.9, 2.4]], [[0, 20, MAST_Z], [2.9, 1.9, 2.4]], [[0, 23, MAST_Z], [-2.6, 2.3, -3]], [[0, 23, MAST_Z], [2.6, 2.3, -3]]];
  let ropes = null; if (RIG.length) { const lines = RIG.map(l => l.map(p => new V3(...p))), rig = ropeLook(B.MeshBuilder.CreateLineSystem(o.id + 'rig', { lines, updatable: true }, scene), 'standing'); rig.parent = root; ropes = [{ mesh: rig, lines }]; }   // (falling.ts takes out what parts with a mast)
  const dmgEm = new V3(), dmg = o.air ? null : stream(o.id + 'dmg', 1200, dmgEm);
  if (dmg) { Object.assign(dmg, { minSize: 3, maxSize: 6, minLifeTime: 5, maxLifeTime: 9, minEmitPower: .8, maxEmitPower: 1.6, emitRate: 0,
    color1: new B.Color4(.13, .12, .11, .7), color2: new B.Color4(.2, .19, .18, .6), colorDead: new B.Color4(.35, .34, .33, 0) });
    dmg.addSizeGradient(0, 2); dmg.addSizeGradient(1, 11); }
  if (!ownRig) proc.push(boom, gaff, ...yards);
  // air: the clock and wind her sails and colours go by. A ship made for another scene brings her own (o.air), and the wounds of the ship she is (o.wounds)
  const s = { o, C, root, air: o.air || AIR, guns, proc, mainPivot, topPivot, gaff, ropes, dmg, dmgEm, sm, wounds: o.wounds || new Battered(C),
    main: ownRig ? null : makeSail(o.id + 'ms', mainPivot, sm, 24, false, CUTS.gaff), jib: ownRig ? null : makeSail(o.id + 'jb', root, sm, 24, false, CUTS.stay),
    flag: makeSail(o.id + 'fl', root, fm, 6, true), pending: [], inv: B.Matrix.Identity(), vel: V3.Zero() };
  if (schRig) buildSchoonerRig(s);   // schooner.ts: two gaff masts, fore topsail, staysail and jib
  else if (shipRig) buildShipRig(s);   // rig.ts: masts and yards (placeholders until the model loads), sails, rigging
  // cloth (materials.ts canvasMat): topsails wear the reef bands, the rest the plain cloth
  else if (brig) { s.squares = C.SQUARES.map((q, i) => makeSail(o.id + 'sq' + i, topPivot, q.name === 'topsail' ? sm.reef : sm)); s.stay = makeSail(o.id + 'st', root, sm, 24, false, CUTS.stay); }
  else s.top = makeSail(o.id + 'ts', topPivot, sm.reef);
  sm.torn.lay();   // (tears.ts: every sail made, each gets its own part of the picture of the damage)
  resetShip(s); return s;
}
/** Seconds a Spanish crew takes to run its guns out before a broadside (ai.ts): the player's warning. */
export const RUN_OUT = 1.5;
export function resetShip(s) { const o = s.o; if (s.sinking > 26) syncShipPose(s);
  Object.assign(s, { x: o.x, z: o.z, hdg: o.hdg * D2R, spd: 3.5, sail: 2, hoist: [1, 1, 1, 1, 1], heel: 0, pitch: 0, roll: 0, y: 0, vy: 0, vp: 0, rudder: 0, steer: 0, bill: [1, 1, 1],
    hull: 100, rig: 100, crew: o.crew, crew0: o.crew, holes: 0, flood: 0, struck: false, sinking: 0, gone: false, flagY: 0,
    load: [1, 1], loaded: ['round', 'round'], ammo: 'round', elev: 1, train: 0, want: o.hdg * D2R, think: 0, pending: [],
    steerF: 1, armed: [null, null], tilt: [0, 0], tiltAvg: [0, 0], tiltRate: [0, 0], tiltInit: false, warnAt: 0, tgt: null, ramAt: 0, first: [true, true], boardAt: 0, runAt: null, intent: '', goal: null, quietT: 0, lastCall: '' });
  mend(s); s.sm.redraw();
  if (!o.wounds) s.wounds.mend(); s.booms = 0; s.boomMax = undefined; s.hitRun = 0; s.boomAt = undefined;
  s.root.setEnabled(true); }

// your ship: ?ship=sloop|brigantine|manofwar in the address (or ?sloop, ?brig, ?mow), else the last choice made with the
// Ship button in the drawer (localStorage), else the man-of-war (for now, while she is being tried out)
export const SHIP_KEY = 'sailing.ship';
const CLS = { sloop: SLOOP, brigantine: BRIGANTINE, manofwar: MANOFWAR, schooner: SCHOONER, frigate: FRIGATE, seventyfour: SEVENTYFOUR };
/** The i-th ship of a side, as a quick battle's choice has her (plan.ts); as she always was without one. A slot nobody sails in is a plain sloop, never fitted out. */
const as = (o, side, i) => { if (!PLAN) return makeShip(o); const kind = PLAN[side][i] || 'sloop', C = CLS[kind];
  return makeShip({ ...o, cls: C, crew: kind === 'sloop' ? Math.min(o.crew, 80) : CREW[kind], tex: side === 'foes' && C.rig === 'ship' ? { frieze: friezeRed(C) } : undefined }); };
const P_CLS = (() => { if (PLAN) return CLS[PLAN.ours[0]]; const q = typeof location !== 'undefined' ? location.search : '';
  if (/[?&](sloop|ship=sloop)\b/.test(q)) return SLOOP;
  if (/[?&](brig|brigantine|ship=brigantine)\b/.test(q)) return BRIGANTINE;
  if (/[?&](mow|ship=manofwar)\b/.test(q)) return MANOFWAR;
  // the ships of c.1760: ?ship=schooner|frigate|seventyfour (or ?schooner, ?frigate, ?74, ?ship=74)
  if (/[?&](schooner|ship=schooner)\b/.test(q)) return SCHOONER;
  if (/[?&](frigate|ship=frigate)\b/.test(q)) return FRIGATE;
  if (/[?&](74|ship=74|ship=seventyfour)(?=&|$)/.test(q)) return SEVENTYFOUR;
  let saved = null; try { saved = localStorage.getItem(SHIP_KEY); } catch (e) {}
  return { sloop: SLOOP, brigantine: BRIGANTINE, schooner: SCHOONER, frigate: FRIGATE, seventyfour: SEVENTYFOUR }[saved] || MANOFWAR; })();
export const P = makeShip({ id: 'p', x: 0, z: 0, hdg: 200, crew: { manofwar: 300, brigantine: 130, schooner: 75, frigate: 210, seventyfour: 600 }[P_CLS.kind] || 80, cls: P_CLS, side: [.33, .24, .16], wale: [.6, .47, .28], canvas: '#ebe5d6',
  // an old merchantman's dress: oiled natural wood, an ochre strake along the gunports, dark wood above
  paint: { bands: [[.3, 1.15, '#8a6a4a'], [1.15, 1.62, '#c9a560'], [1.62, 3, '#6e5238']], lines: [[1.15, '#2a2018'], [1.62, '#2a2018']] }, flag: jollyTex });
// your consort: a second Bermuda sloop, sailed by her own captain under your orders
export const P2 = as({ id: 'p2', x: -150, z: -60, hdg: 200, crew: 66, side: [.27, .24, .2], wale: [.56, .53, .46], inner: [.18, .3, .22], canvas: '#e6dfcc',
  paint: { bands: [[.3, .95, '#3a332c'], [.95, 3, '#8a8478']], lines: [[.95, '#c4b48c']] }, flag: jollyTex }, 'ours', 1);
// two guarda costas of the Spanish coast guard
export const E1 = as({ id: 'e', x: 600, z: 560, hdg: 228, crew: 64, side: [.4, .19, .12], wale: [.12, .1, .09], canvas: '#efeadc',
  // Spanish: black below, a red band along the ports, blue above, picked out in gold
  paint: { bands: [[.3, 1.0, '#2c2622'], [1.0, 1.6, '#9a3a2a'], [1.6, 3, '#3c4a6a']], lines: [[1.0, '#c9a24c'], [1.6, '#c9a24c'], [2.1, '#c9a24c']] }, flag: burgundyTex }, 'foes', 0);
export const E2 = as({ id: 'e2', x: 760, z: 640, hdg: 228, crew: 58, side: [.35, .25, .16], wale: [.7, .56, .32], inner: [.3, .22, .14], canvas: '#e7e0ce',
  paint: { bands: [[.3, 1.05, '#4a3626'], [1.05, 1.55, '#b89a5c'], [1.55, 3, '#5c3e2c']], lines: [[1.05, '#2a2018'], [1.55, '#2a2018']] }, flag: burgundyTex }, 'foes', 1);
// the rest of a fleet action: two more consorts for you, four more Spaniards (a brigantine flagship among them).
// They sit out ordinary fights (benched); a fleet action brings them all in, ten sail in all.
export const P3 = as({ id: 'p3', x: -300, z: -120, hdg: 200, crew: 60, side: [.3, .26, .2], wale: [.5, .42, .3], canvas: '#e8e1cf',
  paint: { bands: [[.3, 1.0, '#4a4036'], [1.0, 1.45, '#a89060'], [1.45, 3, '#6a5a48']], lines: [[1.0, '#2a2018'], [1.45, '#2a2018']] }, flag: jollyTex }, 'ours', 2);
export const P4 = as({ id: 'p4', x: -450, z: -180, hdg: 200, crew: 58, side: [.25, .22, .18], wale: [.6, .3, .2], canvas: '#e3dbc8',
  paint: { bands: [[.3, .95, '#2e2a26'], [.95, 1.5, '#7a2e22'], [1.5, 3, '#5a4c40']], lines: [[.95, '#b89c5c']] }, flag: jollyTex }, 'ours', 3);
/** A Spanish ship's friezes are red where an English ship's are blue: the texture model.ts swaps in (o.tex) for a class
 *  with a painted frieze (public/textures/mow_frieze_red.webp, frigate_frieze_red.webp, seventyfour_frieze_red.webp).
 *  window.<KIND>_FRIEZE_RED_URL (MOW_FRIEZE_RED_URL for the man-of-war) lets a host page supply it. If the file is
 *  missing she keeps the model's own frieze. */
export function friezeRed(C) { const k = C.kind === 'manofwar' ? 'mow' : C.kind;
  return (typeof window !== 'undefined' && window[k.toUpperCase() + '_FRIEZE_RED_URL']) || `./textures/${k}_frieze_red.webp`; }
// the Spanish flagship: a great ship of war (her friezes red where an English ship's are blue: o.tex swaps the texture).
// 'side' and 'paint' are unused by her model (her topsides carry their own texture); o.hullTint, if given, multiplies it.
export const E3 = as({ id: 'e3', x: 920, z: 720, hdg: 228, crew: 300, cls: MANOFWAR, side: [.38, .2, .13], wale: [.12, .1, .09], canvas: '#f0ebde',
  tex: { frieze: friezeRed(MANOFWAR) },
  paint: { bands: [[.3, 1.1, '#2a2420'], [1.1, 1.65, '#8e3426'], [1.65, 3, '#2e3c5a']], lines: [[1.1, '#c9a24c'], [1.65, '#c9a24c'], [2.2, '#c9a24c']] }, flag: burgundyTex }, 'foes', 2);
export const E4 = as({ id: 'e4', x: 1080, z: 800, hdg: 228, crew: 60, side: [.36, .24, .15], wale: [.66, .54, .3], canvas: '#e9e2cf',
  paint: { bands: [[.3, 1.0, '#3e2e22'], [1.0, 1.5, '#a8905a'], [1.5, 3, '#4e3828']], lines: [[1.0, '#2a2018'], [1.5, '#2a2018']] }, flag: burgundyTex }, 'foes', 3);
export const E5 = as({ id: 'e5', x: 1240, z: 880, hdg: 228, crew: 56, side: [.33, .22, .14], wale: [.12, .1, .09], canvas: '#ebe4d2',
  paint: { bands: [[.3, 1.0, '#2c2622'], [1.0, 1.55, '#6e3a2a'], [1.55, 3, '#3a3026']], lines: [[1.0, '#b89a54'], [1.55, '#b89a54']] }, flag: burgundyTex }, 'foes', 4);
export const E6 = as({ id: 'e6', x: 1400, z: 960, hdg: 228, crew: 54, side: [.37, .25, .17], wale: [.7, .58, .34], canvas: '#e6dfcb',
  paint: { bands: [[.3, 1.05, '#46362a'], [1.05, 1.5, '#b69c62'], [1.5, 3, '#5a4232']], lines: [[1.05, '#2a2018'], [1.5, '#2a2018']] }, flag: burgundyTex }, 'foes', 5);
// a fifth and a sixth of yours, only when a quick battle asks for them
export const MORE = PLAN ? [['p5', 'the Providence', [.28, .2, .15], '#e9e0cb'], ['p6', 'the Endeavour', [.24, .23, .2], '#e4dcc6']].slice(0, Math.max(0, PLAN.ours.length - 4)).map(([id, name, side, canvas], i) =>
  Object.assign(as({ id, x: -600 - i * 150, z: -240, hdg: 200, crew: 60, side, wale: [.5, .4, .28], canvas,
    paint: { bands: [[.3, 1, '#40382f'], [1, 1.5, '#9c8350'], [1.5, 3, '#574a3c']], lines: [[1, '#2a2018'], [1.5, '#2a2018']] }, flag: jollyTex }, 'ours', 4 + i), { name, Name: 'T' + name.slice(1), team: 0, order: 'target' })) : [];
export const SHIPS = [P, P2, E1, E2, P3, P4, E3, E4, E5, E6, ...MORE];
export const RESERVE = [P3, P4, E3, E4, E5, E6];
/** Every ship of a side in this fight (benched reserves are not in it). */
export const enemies = () => SHIPS.filter(s => s.team === 1 && !s.benched);
export const allies = () => SHIPS.filter(s => s.team === 0 && !s.benched);
/** Take a ship out of this fight entirely: hidden, silent, ignored. */
export function bench(s, on) { s.benched = on; if (on) { s.gone = true; s.root.setEnabled(false); } }
export const KIND_NAME = { sloop: 'sloop', brigantine: 'brigantine', manofwar: 'man-of-war', schooner: 'schooner', frigate: 'frigate', seventyfour: 'seventy-four' };
Object.assign(P, { name: 'your ' + KIND_NAME[P.C.kind], Name: 'Your ' + KIND_NAME[P.C.kind], team: 0 });
// your ship's own name on her tag. The man-of-war: a lion at her beakhead, as on most English great ships of the day.
// The c.1760 ships are pirate names of the old trade, the kind a crew gave a prize when they took her and made her
// their own: the Revenge (Blackbeard's and Bonnet's sloop), the Fancy (Henry Every's) and the Royal Fortune
// (Bartholomew Roberts's flagship, herself a French man-of-war taken and turned against her owners).
P.tagName = { manofwar: 'Golden Lion', schooner: 'Revenge', frigate: 'Fancy', seventyfour: 'Royal Fortune' }[P.C.kind]; Object.assign(P2, { name: 'the Swallow', Name: 'The Swallow', team: 0, order: 'target' });
Object.assign(E1, { name: 'the San Antonio', Name: 'The San Antonio', team: 1 }); Object.assign(E2, { name: 'the Santa Rosa', Name: 'The Santa Rosa', team: 1 });
Object.assign(P3, { name: 'the Kestrel', Name: 'The Kestrel', team: 0, order: 'target' }); Object.assign(P4, { name: 'the Fortune', Name: 'The Fortune', team: 0, order: 'target' });
Object.assign(E3, { name: 'the Santiago', Name: 'The Santiago', team: 1 }); Object.assign(E4, { name: 'the Concepción', Name: 'The Concepción', team: 1 });
Object.assign(E5, { name: 'the San José', Name: 'The San José', team: 1 }); Object.assign(E6, { name: 'the Carmen', Name: 'The Carmen', team: 1 });
/** E is your current target: the enemy the HUD, aim guide, battle camera, gunner view and boarding work against. Live binding. */
export let E = E1;
export function setTarget(s) { if (s && s.team === 1) E = s; }
export const fighting = s => !s.gone && !s.sinking && !s.struck;
export const foesOf = s => SHIPS.filter(o => o.team !== s.team);
export const friendsOf = s => SHIPS.filter(o => o.team === s.team && o !== s);
/** How deep she sits below the waterline she is drawn with (y = 0 on the hull), m: enough that her pale bottom is mostly
 *  under water. The great ships' is painted a little higher, but a two-decker's lowest guns are so near the water that she
 *  has to float light to keep it out of the ports. */
const draught = C => C.rig !== 'ship' ? .18 : Math.max(.08, Math.min(.34, .34 - (2 - C.PORTS.sill) * .36));
export function sailShip(s, dt, visualDt = dt) {
  if (s.gone) { if (s.sinking) under(s, dt); return; }
  const C = s.C;
  const rel = wrap(wf - s.hdg), off = Math.abs(rel) / D2R, lee = rel > 0 ? -1 : 1, w = WINDS[windIdx];
  if (s.struck || s.sinking) s.sail = 0;
  const sf = SAILS[s.sail].f, rigF = .3 + .7 * s.rig / 100, floodF = 1 - s.flood * .006;
  s.rudder += ((s.sinking ? 0 : s.steer) - s.rudder) * Math.min(1, dt * 3);
  const kn = s.spd / .5144;
  s.hdg = wrap(s.hdg + s.rudder * s.steerF * C.turn * dt * D2R * (3 + 7 * Math.min(kn / 6, 1)));
  const target = polar(Math.max(0, off - (C.irons - 52))) * C.polarK(off) * C.speed * 11 * sf * w.f * rigF * floodF * (s.o.fast || 1) * .5144;
  s.spd += (target - s.spd) * dt * C.accel * (target > s.spd ? .16 : .09);
  const fwd = new V3(Math.sin(s.hdg), 0, Math.cos(s.hdg)), side = new V3(fwd.z, 0, -fwd.x);
  // ships cover ground a little faster than their speed reads (the log still shows true knots): at true pace a battle drags
  const way = s.spd * PACE; s.x += fwd.x * way * dt; s.z += fwd.z * way * dt; s.vel.copyFrom(fwd.scale(way));
  if (board && s === P) { // lashed alongside: haul in during the grapple, then ride with her
    const tw = V3.TransformCoordinates(new V3(board.bs * boardGap(), 0, board.oz), E.root.getWorldMatrix()), k = board.phase === 'grapple' ? Math.min(1, dt * 1.1) : 1;
    s.x += (tw.x - s.x) * k; s.z += (tw.z - s.z) * k; s.hdg = wrap(s.hdg + wrap(E.hdg - s.hdg) * k); s.spd = E.spd; s.vel.copyFrom(E.vel); }
  const zb = C.Z1 * .745, zs = -C.Z0 * .75, sw = C.BEAM * .85;   // where she feels the sea: near the bow, the counter, and each side
  const hB = waveHeight(s.x + fwd.x * zb, s.z + fwd.z * zb, t), hS = waveHeight(s.x - fwd.x * zs, s.z - fwd.z * zs, t);
  const hP = waveHeight(s.x - side.x * sw, s.z - side.z * sw, t), hR = waveHeight(s.x + side.x * sw, s.z + side.z * sw, t);
  const k = Math.min(1, dt * 2.2);
  const settle = s.flood * .018 + (s.sinking ? s.sinking * s.sinking * .02 : 0);
  // she has weight: the sea pushes her up and tips her, and she answers late and carries on a little past it (a damped
  // spring, slower the longer she is), so her bow drives into a crest before it lifts and drops into the trough after
  // it, instead of sliding over every wave. She floats with the water over the lower half of her wale.
  const wn = 2.5 * Math.pow(17.4 / C.L, .42), h = Math.min(dt, .05);
  s.vy += ((hB + hS + hP + hR) / 4 - draught(C) - settle - s.y) * wn * wn * h - s.vy * 1.15 * wn * h; s.y += s.vy * h;
  s.vp += (Math.atan2(hS - hB, zb + zs) * .85 + (s.sinking ? -s.sinking * .012 : 0) - s.pitch) * wn * wn * 1.2 * h - s.vp * 1.05 * wn * h; s.pitch += s.vp * h;
  const heelT = lee * sf * w.f * rigF * C.heelK * Math.sin(Math.min(off, 120) * D2R) * 6.5 * D2R * (off < C.irons - 2 ? .2 : 1) + s.flood * .004 + (s.sinking ? s.sinking * .02 : 0);
  s.heel += (heelT * (1 + .3 * W.gust) - s.heel) * dt * .8;   // a gust lays her over (the wind's push goes as its speed squared)
  s.roll += (Math.atan2(hP - hR, sw * 2) * .6 - s.roll) * k;   // (as heel: positive puts her starboard side down)
  syncShipPose(s);
  // sails
  const irons = off < C.irons, flut = (irons ? .35 : off < C.irons + 6 ? .12 : 0) + .08 * W.gust * W.gale, ragged = (100 - s.rig) / 100 * .25;
  if (visualDt !== null) updateRig(s, visualDt, C, off, lee, w, irons, flut, ragged);
  const onDeck = s === P && view === 1; // gunner's view: sails and swinging spars hidden for a clear line of sight
  // what her cut rigging can no longer hold up (falling.ts)
  const lost = shotAway(s, dt);
  if (lost && (lost.told || s === P || s === E)) { const what = sparName(s, lost.id), low = /^\w+0$/.test(lost.id); say(`${s === P ? 'Our' : s === E ? 'Her' : s.Name + "'s"} ${what} ${low ? 'goes by the board' : s === P || s === E ? 'comes crashing down' : 'comes down'}${s === P || s === E ? '!' : '.'}`, s.team === 0); }
  s.mainPivot.setEnabled(!onDeck); s.topPivot.setEnabled(!onDeck); if (onDeck) { if (s.jib && !s.jib.gone) s.jib.mesh.setEnabled(false); if (s.stay && !s.stay.gone) s.stay.mesh.setEnabled(false); }
  // a battered ship smokes: from below 70% hull, faint puffs of the painted powder smoke rise off her deck (not the old
  // flat dots), more the worse she is hurt and heavily as she sinks; born soft (past the gun-muzzle billow) and thin,
  // so they gather into a pale haze trailing downwind rather than separate blobs
  s.dmg.emitRate = 0;
  if (!s.gone) { s.smokeAcc = (s.smokeAcc || 0) + dt * (Math.max(0, 70 - s.hull) * .03 + (s.sinking ? 2 : 0));
    while (s.smokeAcc >= 1) { s.smokeAcc -= 1; const z = C.Z0 + (.15 + Math.random() * .7) * (C.Z1 - C.Z0);
      const at = V3.TransformCoordinates(new V3(rnd(C.halfW(C.sAt(z)) * .5), C.deckAt(z) + .5, z), s.root.getWorldMatrix());
      burst(smoke, at, 1, () => new V3(rnd(.4), .8 + Math.random() * 1.2, rnd(.4)), .1 + Math.random() * .12 + (s.sinking ? .08 : 0), .03 + Math.random() * .03); } }
  // colours: struck = hauled down
  s.flagY += ((s.struck ? -20 : 0) - s.flagY) * Math.min(1, dt * .5);
  if (visualDt !== null) flyColours(s, w);
  // guns run out when loaded, run in when firing. The Spanish captains (s.runAt, ai.ts) keep theirs run in until they
  // mean to fire, then run them out over RUN_OUT seconds: the muzzles coming out are your warning of a broadside
  for (const g of s.guns) { const i = g.side < 0 ? 0 : 1, L = s.load[i];
    const out = s.runAt ? (L >= 1 && s.runAt[i] ? Math.min(1, (t - s.runAt[i]) / RUN_OUT) : 0) : runOut(L);
    g.mesh.position.x = g.side * ((g.base ?? g.bx) - .9 * (1 - out)); }
  // flooding: holes let water in, the pumps fight it
  const inflow = s.holes * .32, pumps = (s.sinking ? 0 : 1) * .55 * Math.min(1, s.crew / (s.crew0 * .5));
  s.flood = Math.max(0, s.flood + (inflow - Math.min(inflow * .9, pumps)) * dt);
  if (!s.sinking && (s.flood >= 100 || s.hull <= 0)) { s.sinking = .01; s.struck = true; }
  if (s.sinking) { s.sinking += dt; if (s.sinking > 26) s.gone = true; }
}
/** She is out of the fight and only to be looked at: down she goes, faster and faster, until the sea is over whatever of her still stood out of it. (Only what is drawn
 *  moves: her own numbers stay as they were when she went, for the next battle begins from them.) */
function under(s, dt) { if (!s.root.isEnabled(false)) return; s.sinking += dt; const T = s.sinking - 26, { y, pitch } = s; if (T < 8) { s.y -= T * (1.1 + T * .65); s.pitch -= .02 * T; } else s.root.setEnabled(false); syncShipPose(s); s.y = y; s.pitch = pitch; }

/** Her colours at the masthead, streaming downwind. */
function flyColours(s, w) {
  const C = s.C, { t, windTo } = s.air;
  const at = s.colours?.at;   // (they are at another masthead when their own is shot away: falling.ts)
  const fl = V3.TransformNormal(windTo, s.inv).normalize().scale(3.2), fx = at ? at.x : 0, fy = (at ? at.y : C.flagY) + s.flagY, fz = at ? at.z : s.flagZ ?? C.MAST_Z, f0 = new V3(fx, fy, fz), fly = f0.add(new V3(fl.x, 0, fl.z));
  s.flag.set(f0, fly, new V3(fx, fy + 2.2, fz), fly.add(new V3(0, 2.2, 0)), new V3(fl.z, 0, -fl.x).normalize(), 0, .55 * w.f, t * 1.7 + s.o.x);
}
/** Sails, spars, running rigging, colours and guns of a ship that something else sails (the raid's: land/raidship.ts), for
 *  this frame, in her own air. Her place is her root's; s.sail and s.load say what she shows. f: the wind's push (1 a trade wind). */
export function showShip(s, dt, f = 1) {
  const C = s.C, { windTo } = s.air, w = { f };
  s.root.computeWorldMatrix(true).invertToRef(s.inv);
  const wl = V3.TransformNormal(windTo, s.inv), rel = wrap(Math.atan2(-wl.x, -wl.z)), off = Math.abs(rel) / D2R, lee = rel > 0 ? -1 : 1, irons = off < C.irons;
  updateRig(s, dt, C, off, lee, w, irons, irons ? .35 : off < C.irons + 6 ? .12 : 0, 0);
  flyColours(s, w);
  const ends = stumps(s.root.getScene()); if (s.spars.stumps.length || ends.mesh.isVisible) ends.step();   // (once more after the last is gone)
  for (const g of s.guns) g.mesh.position.x = g.side * ((g.base ?? g.bx) - .9 * (1 - runOut(s.load[g.side < 0 ? 0 : 1])));
}

const _sv = Array.from({ length: 4 }, () => new V3()), _sb = new V3();
/** A gaff sail taken in (s.stow; h under .15): the canvas rolled along the boom, from the tack at za to the clew at zc.
 *  At sea a sloop or brigantine that strikes her sails simply has none; lying at anchor they are there to be seen. */
function stowGaff(s, y, za, zc, h) {
  const q = s.fzMain || (s.fzMain = { sail: s.main, N: 24, fat: 1.5 }), [a, b, c, d] = _sv, bv = _sb.set(s.bill[0], 0, 0);
  const x = -s.bill[0] * .34;   // (so the roll lies over the boom, not beside it)
  a.set(x, y + 6, za); b.set(x, y + 8, zc + 2); c.set(x, y, za); d.set(x, y, zc);
  return furlSail(q, a, b, c, d, bv, bv, 0, h / .15, 0, 1);
}
/** A square sail being clewed up and furled on its yard (rig.ts furlSail), as the ship-rigged classes always do. */
function stowSquare(s, key, sail, y, hw, foot, fw, z, h, ph) {
  const q = (s.fzSq ||= {})[key] ||= { sail, N: 24 }, [a, b, c, d] = _sv;
  a.set(-fw, foot, z); b.set(fw, foot, z); c.set(-hw, y, z); d.set(hw, y, z);
  return furlSail(q, a, b, c, d, _fwd, _sb.set(0, 0, s.bill[1]), 1.4 * h, h, ph, 1);
}
const _fwd = new V3(0, 0, 1);
/** A gaff lowered to the boom: it settles level along it, its jaws jy up the mast, its peak py up. a0: its rise when set. */
function settleGaff(s, jy, py, reach, a0) { s.gaff.position.y = (jy + py) / 2 + .42; s.gaff.rotation.x = Math.atan2(py - jy, reach) - a0; }

/** Show a sail or not, unless it is off her (falling.ts has it then). Whether there is any setting of it to do. */
const shows = (sail, on) => { if (sail.gone) return false; sail.mesh.setEnabled(on); return true; };
// Mesh updates are shared by all the physics steps for a single rendered frame.
function updateRig(s, dt, C, off, lee, w, irons, flut, ragged) {
  const { t, windTo } = s.air;
  // the main boom swings off to 80 degrees running; the schooner's long main boom only to 65, or it passes between her
  // lee main shrouds (in practice it brought up against them)
  const boom = Math.max(4, Math.min(C.rig === 'schooner' ? 65 : 80, (off - 38) * .62)) * D2R;
  s.mainPivot.rotation.y += (-lee * boom - s.mainPivot.rotation.y) * Math.min(1, dt * 1.5);
  s.topPivot.rotation.y += (lee * Math.max(0, Math.min(38, (180 - off) * .42)) * D2R - s.topPivot.rotation.y) * Math.min(1, dt * 1.2);
  const bsign = (node, local) => Math.sign(V3.Dot(V3.TransformNormal(local, node.getWorldMatrix()).normalize(), windTo)) || 1;
  const press = (irons ? .25 : 1) * w.f;
  s.bill[0] += (bsign(s.mainPivot, new V3(1, 0, 0)) - s.bill[0]) * Math.min(1, dt * 2);
  s.bill[1] += (bsign(s.topPivot, new V3(0, 0, 1)) - s.bill[1]) * Math.min(1, dt * 2);
  if (C.rig === 'ship') stepShipRig(s, dt, { off, lee, irons, flut, ragged, press, boom, w, onDeck: s === P && view === 1 });
  else if (C.rig === 'schooner') stepSchoonerRig(s, dt, { off, lee, irons, flut, ragged, press, boom, w, onDeck: s === P && view === 1 });
  else if (C.kind === 'brigantine') { // fighting sail: topsail, mainsail reefed, headsails; full sail adds the course and the topgallant
    const want = [s.sail >= 1 ? (s.sail === 2 ? 1 : .72) : 0, s.sail >= 1 ? 1 : 0, s.sail >= 1 ? 1 : 0, s.sail === 2 ? 1 : 0, s.sail === 2 && s.rig > 35 ? 1 : 0];
    for (let i = 0; i < 5; i++) s.hoist[i] += (want[i] - s.hoist[i]) * Math.min(1, dt * 1.2);
    const h0 = s.hoist[0], Bm = C.BOOM, Gf = C.GAFF, lift = (Gf.y0 - Bm.y - .6) * h0, liftP = (Gf.y1 - Bm.y - .6) * h0;
    s.gaff.position.y = (Gf.y0 + Gf.y1) / 2 + (h0 - 1) * (Gf.y0 - Bm.y - 1.2); s.gaff.setEnabled(s.stow || h0 > .05); const main = shows(s.main, s.stow || h0 > .03);
    if (s.stow) settleGaff(s, Bm.y + .35 + lift, Bm.y + .35 + liftP, -Gf.z1 - .35, Math.atan2(Gf.y1 - Gf.y0, -Gf.z1 - .35));
    if (!main) { /* gone by the board */ }
    else if (s.stow && h0 < .15) stowGaff(s, Bm.y + .12, -.7, Bm.z1 + .7, h0);
    else if (h0 > .03) s.main.set(new V3(0, Bm.y + .35, -.7), new V3(0, Bm.y + .35, Bm.z1 + .7), new V3(0, Bm.y + .35 + lift, -.7), new V3(0, Bm.y + .35 + liftP, -.7 + (Gf.z1 + .7) * h0),
      new V3(s.bill[0], 0, 0), 1.6 * press * h0, flut + ragged, t);
    C.SQUARES.forEach((q, i) => { const h = s.hoist[q.hoist], sq = s.squares[i]; if (!shows(sq, s.stow || h > .03)) return;
      if (s.stow && h < SET && stowSquare(s, i, sq, q.y - .1, q.hw - .3, q.foot, q.fw, .55, h, 1 + i)) return;
      if (h > .03) { const fy = q.y - (q.y - q.foot) * h, h0 = new V3(-q.hw + .3, q.y - .1, .55), h1 = new V3(q.hw - .3, q.y - .1, .55); if (sq.tip) { tipped(h0, sq.tip, q.y); tipped(h1, sq.tip, q.y); }   // (its yard cockbilled)
        sq.set(new V3(-q.fw, fy, .55), new V3(q.fw, fy, .55), h0, h1,
        new V3(0, 0, s.bill[1]), (1.42 - i * .14) * press, flut * .6 + ragged, t + 1 + i); } });
    const h2 = s.hoist[2]; shows(s.jib, h2 > .03); shows(s.stay, h2 > .03);
    const sheet = Math.min(3, boom * 2.2);
    for (const [sl, spec, clew] of [[s.jib, C.JIB, new V3(lee * (.8 + sheet), 5.2, C.FORE_Z + 6.2)], [s.stay, C.STAY, new V3(lee * (.4 + sheet * .7), 4.4, C.FORE_Z + 1.6)]]) {
      const tack = new V3(...spec.tack), head = V3.Lerp(tack, new V3(0, spec.head, C.FORE_Z + .3), h2), n = V3.Cross(head.subtract(tack), clew.subtract(tack)).normalize();
      s.bill[2] += ((Math.sign(V3.Dot(V3.TransformNormal(n, s.root.getWorldMatrix()), windTo)) || 1) - s.bill[2]) * Math.min(1, dt * 1);
      if (h2 > .03 && !sl.gone) sl.set(tack, clew, head, head, n.scale(s.bill[2]), press * h2, flut * .8 + ragged, t + 2); }
  } else {
    const want = [s.sail >= 1 ? (s.sail === 2 ? 1 : .72) : 0, s.sail === 2 && s.rig > 35 ? 1 : 0, s.sail >= 1 ? 1 : 0];
    for (let i = 0; i < 3; i++) s.hoist[i] += (want[i] - s.hoist[i]) * Math.min(1, dt * 1.2);
    const h0 = s.hoist[0], down = s.peakDown * h0, gy = 4.4 + 9.9 * h0, py = 4.4 + 13.7 * h0 - 7.1 * down, pz = -1 - 8.6 * h0 - .4 * down;
    s.gaff.position.y = 14.6 + (h0 - 1) * 11 + 2; s.gaff.setEnabled(s.stow || h0 > .05); const main = shows(s.main, s.stow || h0 > .03);
    // her peak halyards went with the topmast: the gaff hangs down by its jaws, and the head of the mainsail in bags under it (falling.ts)
    if (down > 0 || s.gaff.rotation.x) { s.gaff.rotation.x = -.72 * down; s.gaff.position.y -= 3.7 * down; }
    if (s.stow) settleGaff(s, gy, py, 9.9, .384);
    if (!main) { /* gone by the board */ }
    else if (s.stow && h0 < .15) stowGaff(s, 4.14, -.6, -14.6, h0);
    else if (h0 > .03) s.main.set(new V3(0, 4.4, -.6), new V3(0, 4.4, -14.6), new V3(0, gy, -.6), new V3(0, py, pz), new V3(s.bill[0], 0, 0), 1.6 * press * h0, flut + ragged, t);
    const h1 = s.hoist[1];
    if (!shows(s.top, s.stow || h1 > .03)) { /* gone with its yard */ }
    else if (s.stow && h1 < SET && stowSquare(s, 't', s.top, 21.3, 5.2, 16.9, 6.2, .45, h1, 1)) { /* clewed up, or furled */ }
    else if (h1 > .03) s.top.set(new V3(-6.2, 21.3 - 4.4 * h1, .45), new V3(6.2, 21.3 - 4.4 * h1, .45), new V3(-5.2, 21.3, .45), new V3(5.2, 21.3, .45), new V3(0, 0, s.bill[1]), 1.5 * press, flut * .6 + ragged, t + 1);
    const h2 = s.hoist[2]; shows(s.jib, h2 > .03);
    const clew = new V3(lee * (.6 + Math.min(3.2, boom * 2.4)), 2.7, 7.6), tack = new V3(0, 3.7, 17.3), head = V3.Lerp(tack, new V3(0, 18.4, MAST_Z + .3), h2);
    const jn = V3.Cross(head.subtract(tack), clew.subtract(tack)).normalize();
    s.bill[2] += ((Math.sign(V3.Dot(V3.TransformNormal(jn, s.root.getWorldMatrix()), windTo)) || 1) - s.bill[2]) * Math.min(1, dt * 2);
    if (h2 > .03 && !s.jib.gone) s.jib.set(tack, clew, head, head, jn.scale(s.bill[2]), press * h2, flut * .8 + ragged, t + 2);
  }
}

/* ================= collisions: hulls as capsules along the keel, pushed apart; a hard ram hurts both ================= */
function segClosest(ax, az, bx, bz, cx, cz, dx, dz) { // closest points between segments AB and CD (2D)
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz, wx = ax - cx, wz = az - cz;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz, D = a * c - b * b;
  let sc = D < 1e-6 ? 0 : Math.max(0, Math.min(1, (b * e - c * d) / D)), tc = (b * sc + e) / c;
  if (tc < 0) { tc = 0; sc = Math.max(0, Math.min(1, -d / a)); } else if (tc > 1) { tc = 1; sc = Math.max(0, Math.min(1, (b - d) / a)); }
  return [ax + ux * sc, az + uz * sc, cx + vx * tc, cz + vz * tc];
}
/** Lying alongside to board: her centreline from ours. */
export const boardGap = () => P.C.BEAM + E.C.BEAM + 2.2;
/** Keep picking, shot tests and rendering in the same frame after a position correction. */
export function syncShipPose(s) {
  s.root.position.set(s.x, s.y, s.z);
  s.root.rotationQuaternion = B.Quaternion.RotationYawPitchRoll(s.hdg, s.pitch, -(s.roll + s.heel));
  s.root.computeWorldMatrix(true); s.root.getWorldMatrix().invertToRef(s.inv);
}

const radius = C => Math.max(Math.abs(C.Z0 + .6), Math.abs(C.Z1 - .8)) + C.BEAM;
function ends(s) {
  const a = s.C.Z0 + .6, b = s.C.Z1 - .8, x = Math.sin(s.hdg), z = Math.cos(s.hdg);
  return [s.x + x * a, s.z + z * a, s.x + x * b, s.z + z * b];
}
// Crossing or coincident keels have no closest-point normal. Use the shorter
// separating translation along either keel normal, preserving a stable tie.
function crossed(a, b, gap) {
  let best = { push: Infinity, ux: 0, uz: 0 };
  for (const line of [a, b]) {
    let x = line[3] - line[1], z = line[0] - line[2];
    const length = Math.hypot(x, z);
    x /= length; z /= length;
    const a0 = a[0]*x + a[1]*z, a1 = a[2]*x + a[3]*z;
    const b0 = b[0]*x + b[1]*z, b1 = b[2]*x + b[3]*z;
    const forward = Math.max(a0, a1) - Math.min(b0, b1) + gap;
    const back = Math.max(b0, b1) - Math.min(a0, a1) + gap;
    const push = Math.min(forward, back) / 2;
    if (push < best.push) best = { push, ux: forward <= back ? x : -x, uz: forward <= back ? z : -z };
  }
  return best;
}
function translate(s, dx, dz) {
  s.x += dx; s.z += dz;
  syncShipPose(s);
}
export function separateShips() {
  // P sails before E. Once lashed, use the enemy's current pose, including its turn this tick.
  const lashed = board && board.phase !== 'grapple' && !E.gone && !P.gone;
  if (lashed) {
    const at = V3.TransformCoordinates(new V3(board.bs * boardGap(), 0, board.oz), E.root.getWorldMatrix());
    P.x = at.x; P.z = at.z; P.hdg = E.hdg; P.spd = E.spd; P.vel.copyFrom(E.vel); syncShipPose(P);
  }
  for (let i = 0; i < SHIPS.length; i++) for (let j = i + 1; j < SHIPS.length; j++) { const A = SHIPS[i], Bs = SHIPS[j];
    if (A.gone || Bs.gone || (lashed && A === P && Bs === E)) continue;
    const dx = A.x - Bs.x, dz = A.z - Bs.z, reach = radius(A.C) + radius(Bs.C) + .1;
    if (dx * dx + dz * dz > reach * reach) continue;
    const a = ends(A), b = ends(Bs);
    const [p1x, p1z, p2x, p2z] = segClosest(...a, ...b), nx = p2x - p1x, nz = p2z - p1z;
    const d = Math.hypot(nx, nz), gap = A.C.BEAM + Bs.C.BEAM + .1;
    if (gap - d <= 1e-7) continue;
    const { ux, uz, push } = d > 1e-6 ? { ux: nx/d, uz: nz/d, push: (gap - d)/2 } : crossed(a, b, gap);
    translate(A, -ux * push, -uz * push); translate(Bs, ux * push, uz * push);
    if (lashed && (A === P || A === E)) translate(A === P ? E : P, -ux * push, -uz * push);
    if (lashed && (Bs === P || Bs === E)) translate(Bs === P ? E : P, ux * push, uz * push);
    const closing = (A.vel.x - Bs.vel.x) * ux + (A.vel.z - Bs.vel.z) * uz; // m/s toward each other
    A.spd *= .985; Bs.spd *= .985;
    if (closing > 1.5 && t > (A.ramAt || 0) && t > (Bs.ramAt || 0)) { A.ramAt = Bs.ramAt = t + 2;
      const dmg = closing * 2.5; A.hull = Math.max(0, A.hull - dmg / (A.C.tough || 1)); Bs.hull = Math.max(0, Bs.hull - dmg / (Bs.C.tough || 1));   // a great ship shrugs off a sloop
      sound('crack', new V3((p1x + p2x) / 2, 2, (p1z + p2z) / 2), 1);
      if (A === P || Bs === P) say(`We run foul of ${(A === P ? Bs : A).name}!`, true); } }
}
