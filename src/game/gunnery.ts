// @ts-nocheck
// Broadsides: firing, shot flight with drag and ricochet, hit detection, damage, raking and volley reports.
import { shatter } from './debris';
import * as BABYLON from '@babylonjs/core';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { gunFlash } from './night';
import { dot, stream, fx, rnd, burst, smoke, dust, hitDust, chips, flash, splash, waterSplash, splinter, actx, noise, soundOn, audio, sound, toggleSound, blast } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip } from './ship';
import { thinkAI, aiMorale } from './ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= gunnery: real round-shot ballistics ================= */
// our gun captains lay the guns for the ship's heel and take out most of the rolling as they fire
export const gunLay = (s, side) => { if (s !== P || !P.tiltInit) return 0; const si = side < 0 ? 0 : 1;
  return -(P.tiltAvg[si] + .7 * (P.tilt[si] - P.tiltAvg[si])); };
export const rollOf = (s, side) => Math.asin(Math.max(-1, Math.min(1, V3.TransformNormal(new V3(side, 0, 0), s.root.getWorldMatrix()).y))) / D2R;

// balls are drawn about twice true size and leave a faint powder trail, so the eye can follow them
export const ballMat = mat('ballM', .05, .05, .05, .3); ballMat.emissiveColor = new C3(.1, .08, .06);
export const ballBase = B.MeshBuilder.CreateSphere('ball', { diameter: .55, segments: 8 }, scene); ballBase.material = ballMat; ballBase.position.y = -2000;
export const trail = fx('trail', 6000, { minSize: .4, maxSize: .7, minLifeTime: 1.6, maxLifeTime: 2.8, updateSpeed: 1 / 60, blendMode: B.ParticleSystem.BLENDMODE_STANDARD,
  color1: new B.Color4(.95, .94, .92, .2), color2: new B.Color4(.9, .9, .9, .15), colorDead: new B.Color4(.9, .9, .9, 0) });
trail.addSizeGradient(0, .35); trail.addSizeGradient(.3, 1.3); trail.addSizeGradient(1, 2.8);
// streak: a short, faint, tapered sliver behind each ball, about 0.06 s of flight long (so ~25 m at the muzzle,
// shrinking as the ball slows), kept a pixel or two wide at any range; one instanced cone, no per-frame geometry
export const streakMat = new B.StandardMaterial('streakM', scene);
Object.assign(streakMat, { disableLighting: true, emissiveColor: new C3(.5, .49, .47), alpha: .35, backFaceCulling: false });
streakMat.diffuseColor = new C3(0, 0, 0); streakMat.specularColor = new C3(0, 0, 0);
export const streakBase = B.MeshBuilder.CreateCylinder('streak', { height: 1, diameterTop: 1, diameterBottom: 0, tessellation: 6 }, scene);
streakBase.bakeTransformIntoVertices(B.Matrix.Translation(0, -.5, 0)); // wide end at the origin (the ball), tip at -y (behind)
streakBase.material = streakMat; streakBase.isPickable = false; streakBase.position.y = -2000; streakBase.alwaysSelectAsActiveMesh = true;
const streakPool = [], UPV = V3.Up(), sq = new B.Quaternion();
function placeStreak(m, p, v) { const sp = v.length(); if (sp < 1) { m.setEnabled(false); return; }
  const d = Math.min(2, Math.max(.18, V3.Distance(p, scene.activeCamera.position) * .0026));
  m.position.copyFrom(p); m.scaling.set(d, Math.min(30, sp * .06), d);
  const dir = v.scale(1 / sp), ax = V3.Cross(UPV, dir), ang = Math.acos(Math.max(-1, Math.min(1, dir.y)));
  if (ax.lengthSquared() > 1e-8) B.Quaternion.RotationAxisToRef(ax.normalize(), ang, sq); else sq.set(0, 0, 0, 1);
  m.rotationQuaternion = (m.rotationQuaternion || new B.Quaternion()).copyFrom(sq); }
export const shots = [], pool = [];
export function hurtFlash() { const f = $('hitfx'); f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 70); }
export const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / .5;
export function fire(s, side) {
  const si = side < 0 ? 0 : 1;
  if (s.load[si] < 1 || s.sinking || s.struck || board) return false;
  const kind = s.loaded[si], volley = { s, side, kind, first: s.first[si], live: 0, left: 4, hull: 0, rig: 0, crew: 0, short: 0, over: 0, target: s === P ? E : (s.tgt || P) };
  s.load[si] = 0; s.loaded[si] = s.ammo; s.first[si] = false;
  const guns = s.guns.filter(g => g.side === side);
  // A period broadside is ragged, not a drum roll: the word runs from bow to stern but each crew fires when its gun
  // bears (often as the roll brings her muzzles onto the enemy), so the guns go in uneven clusters with gaps between,
  // a gun now and then hangs fire, and the odd one misfires altogether. 4-6 s from first gun to last (the frigate's
  // single deck of twelves and her six-pounders above as well); a great ship's two decks take 8-10 s, a 74's 37 guns
  // on four tiers (lower and upper deck, quarterdeck, forecastle) 9-11 s.
  const big = guns.length > 16, dur = guns.length > 32 ? 9 + Math.random() * 2 : big ? 8 + Math.random() * 2 : 4 + Math.random() * 2;
  // uneven gaps: random (exponential) intervals, so some guns come close together and others after a pause
  const gaps = guns.map(() => -Math.log(1 - Math.random() * .97)), sum = gaps.reduce((a, b) => a + b, 0);
  let acc = -gaps[0]; const times = gaps.map(g => (acc += g) / Math.max(1e-6, sum - gaps[0]) * dur);  // first gun at 0, last at dur
  // roughly bow to stern, but neighbouring guns (and the two decks) fire out of turn
  const order = guns.map(g => ({ g, k: (s.C.Z1 - g.z) / s.C.L + gauss() * (big ? .07 : .1) })).sort((a, b) => a.k - b.k);
  order.forEach(({ g }, i) => {
    const hang = Math.random() < .08 ? .4 + Math.random() * .9 : 0;          // a slow match or damp priming: late
    s.pending.push({ at: t + Math.min(dur, times[i] + hang), g, volley, dud: Math.random() < .03 }); });   // misfire
  volley.left = guns.length;
  return true;
}
/** How hard a gun's shot hits, against the six-pounder the ballistics are worked out for: a 32-pounder ball carries
 *  over five times the iron and smashes through far more oak. Kept well under the true ratio so a lower-deck broadside
 *  wrecks a sloop without simply deleting her. Every gun's g.lb comes from its class (the JSON's GUNS tiers: the
 *  frigate's 12s and 6s, the 74's 32s, 18s and 9s; the schooner's C.gunLb 4s; the sloop's and brigantine's none, i.e. 6).
 *  The same lb sizes the ball in flight (discharge). Duels worked out with these numbers (Node, NullEngine, 150 m, each
 *  side's best laid broadsides, two to four trials): a 74 leaves a sloop at 70-95% hull after one broadside and needs
 *  six to eight to finish her (the man-of-war about the same), and five
 *  for the 1660 man-of-war; 74 against frigate, the 74 beats her in about 3.5 broadsides (85 s)
 *  and the frigate needs about 6 (115 s), so the frigate's hope is her speed and handiness, raking and not lying
 *  beam to beam; schooner and sloop are an even match, the brigantine beats the schooner on guns. */
export const shotK = g => g?.lb ? Math.pow(g.lb / 6, .3) : 1;
/** A ship's balls are scored against a sloop's four-gun broadside: a battery of 29 guns has each ball count for less,
 *  so a great ship's broadside cripples a sloop rather than erasing her, and two great ships slug it out for a while. */
const batteryK = s => Math.min(1, 16 / Math.max(1, s.guns.length / 2));
export function discharge(s, g, volley) {
  const a = AMMO[volley.kind], wm = s.root.getWorldMatrix(), mz = V3.TransformCoordinates(g.muzzle, wm);
  // Why long shots miss: loose-fitting balls (windage), uneven powder, the deck moving as the match goes down.
  // About half a degree of scatter and 4-5% in muzzle velocity: nine in ten hit at 100 m, one in five at 500 m.
  // The first broadside, loaded with care before the action, flies truer.
  const hand = (s === P ? .55 : .65) * (volley.first ? .6 : 1), sig = hand + a.spread * .5, vSig = volley.first ? .02 : .045;
  for (let b = 0; b < a.balls; b++) {
    const e = (s.elev + gunLay(s, g.side) + gauss() * sig) * D2R, az = (s === P && s.trainS ? s.trainS[g.side < 0 ? 0 : 1] : s.train) + gauss() * sig * 1.2 * D2R;   // your crews train their guns onto the enemy (aim.ts)
    const local = new V3(g.side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az));
    const dir = V3.TransformNormal(local, wm).normalize();
    const m = pool.pop() || ballBase.createInstance('b'); m.setEnabled(true); m.scaling.setAll((volley.kind === 'grape' ? .45 : volley.kind === 'chain' ? 1.3 : 1) * (g.lb ? Math.cbrt(g.lb / 6) : 1));
    m.position.copyFrom(mz);
    shots.push({ p: mz.clone(), v: dir.scale(a.v0 * (1 + gauss() * vSig)).add(s.vel), a, kind: volley.kind, owner: s, volley, mesh: m, age: 0, rigDone: false, k: shotK(g), bk: batteryK(s),
      streak: volley.kind === 'grape' ? null : (streakPool.pop() || streakBase.createInstance('st')) });
    volley.live++;
  }
  const out = V3.TransformNormal(new V3(g.side, 0, 0), wm).normalize();
  burst(flash, mz.add(out.scale(.8)), 4, () => out.scale(6).add(new V3(rnd(1), rnd(1), rnd(1))));
  gunFlash(mz, out, g.lb || 6);   // at night: the flash lights the dark (night.ts)
  const wv = windTo.scale(WINDS[windIdx].ms);
  // one stream of puffs, blown out of the port at falling speeds so it lies along the line of fire and merges
  // a great ship's broadside (29 guns) gives fewer puffs per gun: they merge into one bank anyway, and it keeps the
  // smoke within its particle budget in a fleet action
  const np = s.guns.length > 32 ? 5 : 7;
  burst(smoke, mz.add(out.scale(.6)), np, i => out.scale(2 + (i / np) * 13 + Math.random() * 2).add(wv.scale(.3)).add(new V3(rnd(3), rnd(.8) + .2, rnd(3))));
  // and every other gun of it is heard: the takes ring for seconds and overlap into one long roll anyway
  if (s.guns.length <= 32 || (volley.sn = (volley.sn || 0) + 1) % 2) sound('boom', mz, g.lb ? Math.min(1.25, .8 + g.lb / 80) : 1);
  if (s === P) kick(view === 1 ? .22 : .12); else kick(.12 * Math.max(0, 1 - V3.Distance(mz, scene.activeCamera.position) / 500));
}
export function segBox(a, b, mn, mx) { let t0 = 0, t1 = 1;
  for (const ax of ['x', 'y', 'z']) { const d = b[ax] - a[ax];
    if (Math.abs(d) < 1e-9) { if (a[ax] < mn[ax] || a[ax] > mx[ax]) return -1; }
    else { let u = (mn[ax] - a[ax]) / d, v = (mx[ax] - a[ax]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return -1; } }
  return t0; }
export function killShot(sh, i) { if (sh.streak) { sh.streak.setEnabled(false); streakPool.push(sh.streak); sh.streak = null; }
  shots.splice(i, 1); sh.mesh.setEnabled(false); pool.push(sh.mesh); sh.volley.live--; if (sh.volley.live <= 0 && sh.volley.left <= 0) report(sh.volley); }
const rimMat = new B.StandardMaterial('holeRim', scene); rimMat.diffuseColor = new B.Color3(.34, .28, .2); rimMat.specularColor = new B.Color3(0, 0, 0); rimMat.emissiveColor = new B.Color3(.05, .04, .025);
/** Shot striking something: 'hull' (planking), 'rig' (spars and sails), 'water' (a ball falling in) or 'skip' (a
 *  ball skipping off a wave). Silent for now: the old synthesized splash and crack were removed, to be replaced
 *  with recorded sounds (play them here, e.g. through fx.ts's playTake/master as blast() does). */
function impactSound(kind, pos, gain = 1) {}
export function hitShip(sh, tgt, hp, lp) {
  const a = sh.a, rv = sh.v.subtract(tgt.vel).length(), wk = sh.k || 1, E_ = .5 * a.m * rv * rv * wk, dcm = a.d * 100;
  const pen = E_ / (dcm * dcm * 46); // cm of oak penetrated (calibrated to period trials); heavier shot goes deeper
  // a great ship's sides are two feet of oak and her frames close-set: the same hit hurts her hull and rig far less
  const tough = (tgt.C.tough || 1) / (sh.bk || 1), rigTough = tgt.C.rigTough || 1;   // (bk: batteryK)
  const vol = sh.volley, mine = sh.owner === P, onUs = tgt === P;
  // raking: a ball travelling along her length rather than across it
  const dl = V3.TransformNormal(sh.v, tgt.inv); const along = Math.abs(dl.z) / Math.max(1e-6, Math.hypot(dl.x, dl.z));
  const rake = along > .8 && pen > 14, fromStern = dl.z > 0;
  if (tgt === P) { kick(rake ? .9 : .55); hurtFlash();
    if (view === 1) burst(splinter, gunCam.position.add(gunCam.getForwardRay(3).direction.scale(3)), 14, () => new V3(rnd(5), 2 + Math.random() * 4, rnd(5))); }
  if (rake) { vol.rake = (vol.rake || 0) + 1;
    tgt.hull -= 4 * wk / tough; const extra = 2 + Math.round(Math.random() * 4 * wk); tgt.crew = Math.max(0, tgt.crew - extra); vol.crew += extra;
    // raking still tells on a great ship: down her length, through the stern windows, at her tiller and her masts
    if (fromStern) tgt.steerF = Math.max(.35, tgt.steerF - .2 / Math.sqrt(tough)); else tgt.rig = Math.max(0, tgt.rig - 8 * wk / rigTough);
    if (!vol.rakeSaid && (mine || onUs)) { vol.rakeSaid = true;
      say(mine ? `Raked her from ${fromStern ? 'astern' : 'ahead'}! ${fromStern ? 'Her steering is hurt.' : 'Shot tears down her length.'}`
               : `She rakes us from ${fromStern ? 'astern' : 'ahead'}! ${fromStern ? 'The tiller is damaged.' : 'Shot tears down our length.'}`, !mine); } }
  if (pen > 14 && Math.abs(lp.x) > 1 && tgt.holesM.length < 80) { const TC = tgt.C, sideX = Math.sign(lp.x), zz = Math.max(TC.Z0 + .5, Math.min(TC.Z1 - 1, lp.z));
    // a ragged black hole in a ring of pale torn wood where the planking was stove in
    const r = .14 + Math.random() * .1, rr = r * (1.4 + Math.random() * .35), y = Math.max(.1 + rr, Math.min(TC.topY(TC.sAt(zz)) - rr - .1, lp.y));
    // lay it on the planking itself: the side leans in above the waterline (tumblehome), so find the surface with a ray
    const wmH = tgt.root.getWorldMatrix(), invH = wmH.clone().invert();
    const o = V3.TransformCoordinates(new V3(sideX * (TC.halfW(TC.sAt(zz)) + 1.5), y, zz), wmH), dir = V3.TransformNormal(new V3(-sideX, 0, 0), wmH).normalize();
    // (on a great ship only her hull part is tried: the merged carving and upperworks are big meshes, slow to ray-test)
    const great = TC.rig === 'ship';
    const pk = scene.pickWithRay(new B.Ray(o, dir, 3), m => (great ? m.metadata?.part === 'hull' && m.isDescendantOf(tgt.root) : m.isDescendantOf(tgt.root)) && !m.name.startsWith('hole') && !m.name.includes('wale'));
    let at = new V3(sideX * TC.halfW(TC.sAt(zz)), y, zz), nl = new V3(sideX, 0, 0);
    if (pk?.hit) { at = V3.TransformCoordinates(pk.pickedPoint, invH); const nw = pk.getNormal(true, true); if (nw) { nl = V3.TransformNormal(nw, invH).normalize(); if (nl.x * sideX < 0) nl.scaleInPlace(-1); } }
    const face = B.Quaternion.FromLookDirectionLH(nl, V3.Up()), spin = Math.random() * 6.3;
    for (const [rad, m, off] of [[rr, rimMat, .025], [r, blackMat, .04]]) {
      const d = B.MeshBuilder.CreateDisc('hole', { radius: rad, tessellation: 13, sideOrientation: B.Mesh.DOUBLESIDE, updatable: true }, scene);
      const pp = d.getVerticesData('position'); for (let i = 3; i < pp.length; i += 3) { const k = .55 + Math.random() * .7; pp[i] *= k; pp[i + 1] *= k; }
      d.updateVerticesData('position', pp); d.material = m; d.parent = tgt.root;
      d.rotationQuaternion = face.multiply(B.Quaternion.RotationAxis(new V3(0, 0, 1), spin));
      d.position.copyFrom(at.add(nl.scale(off))); tgt.holesM.push(d); } }
  // wood, not fire: splinters and torn plank off the struck face (and across the deck if it went through), a spray of
  // chips, and a little plume of wood dust
  const wmT = tgt.root.getWorldMatrix(), nrm = Math.abs(lp.x) > .6 ? V3.TransformNormal(new V3(Math.sign(lp.x), 0, 0), wmT).normalize() : sh.v.normalizeToNew().scale(-1);
  shatter(hp, sh.v, nrm, pen > 14, tgt, Math.min(1.2, .25 + a.m / 3.5));
  // the burst out of her side: dark chips flung out in a fan and falling into the sea, a few light splinters, and a dense
  // brown cloud of wood dust blown outward, wider than tall (heavier shot, a bigger burst)
  const big = Math.min(1.4, .55 + a.m / 6), back = sh.v.normalizeToNew().scale(-1), sideW = V3.Cross(nrm, V3.Up()).normalize();
  burst(chips, hp.add(nrm.scale(.3)), Math.round(34 * big), () => nrm.scale(4 + Math.random() * 10).add(back.scale(1.5)).add(sideW.scale(rnd(5))).add(new V3(0, .5 + Math.random() * 5.5, 0)));
  burst(splinter, hp, Math.round(12 * big), () => nrm.scale(2 + Math.random() * 7).add(new V3(rnd(3), 1 + Math.random() * 4, rnd(3))));
  burst(hitDust, hp.add(nrm.scale(.6)), Math.round(9 * big), () => nrm.scale(2.5 + Math.random() * 6).add(back.scale(1.2)).add(sideW.scale(rnd(3))).add(new V3(0, .2 + Math.random() * 1.6, 0)),
    () => .7 + Math.random() * .3);
  impactSound('hull', hp);
  if (pen > 14) { // through the planking: splinters fly across the deck
    tgt.hull -= (2 + E_ / 25000) / tough; vol.hull++;
    const hurt = Math.round(Math.random() * Math.min(4 * wk, E_ / 50000 + .6)); tgt.crew = Math.max(0, tgt.crew - hurt); vol.crew += hurt;
    if (lp.y < .45 && !tgt.sinking) { tgt.holes += 1 / tough; if (mine || onUs) say(mine ? 'A shot holes her between wind and water.' : 'We are holed below the waterline! Man the pumps.', !mine); }
  } else { tgt.hull -= .4 / tough; vol.hull++; }
  tgt.hull = Math.max(0, tgt.hull);
  hitPrimed(tgt);
}
/** A powder explosion aboard: now and then a ship that has taken real damage (not yours) has a cartridge or a
 *  powder tub go up on deck. Random, likelier the more she is hurt and just after she is hit; two or three times a
 *  ship at most, 15 s apart. No fireball: a dark burst of timber and dust, bigger than a shot's, under a column of
 *  the guns' powder smoke, and a distant explosion heard after the sound has travelled. It hurts her a little. */
const BLAST_FROM = 75, BLAST_GAP = 15;
function hitPrimed(tgt) { tgt.primeAt = t; }
export function stepAmmo(dt) {
  for (const s of SHIPS) {
    if (s === P || !fighting(s) || s.hull >= BLAST_FROM) continue;
    if (s.booms === undefined) s.booms = 0;
    if (s.boomMax === undefined) s.boomMax = 2 + (Math.random() < .5 ? 1 : 0);
    if (s.booms >= s.boomMax || t - (s.boomAt ?? -1e9) < BLAST_GAP) continue;
    // chance a second: rises as she is battered, and much higher in the moments after a hit
    const hurt = 1 - s.hull / BLAST_FROM, fresh = t - (s.primeAt ?? -1e9) < 3 ? 6 : 1;
    if (Math.random() < dt * .006 * (.3 + hurt) * fresh) ammoBlast(s);
  }
}
export function ammoBlast(s) {
  s.booms = (s.booms || 0) + 1; s.boomAt = t;
  const C = s.C, z = C.Z0 + (.2 + Math.random() * .6) * (C.Z1 - C.Z0), side = Math.random() < .5 ? -1 : 1;
  const local = new V3(side * C.halfW(C.sAt(z)) * .6, C.deckAt(z) + .4, z), wm = s.root.getWorldMatrix();
  const hp = V3.TransformCoordinates(local, wm), nrm = V3.TransformNormal(new V3(side, 0, 0), wm).normalize(), up = new V3(0, 1, 0);
  blast(hp);
  // the burst: dark, heavy timber and splintered plank thrown up and out, and a cloud of dust
  const v = nrm.add(up).normalize().scale(-60);
  shatter(hp, v, nrm, true, s, 2.4); shatter(hp, up.scale(-60), up, true, s, 1.6);
  burst(splinter, hp, 110, () => nrm.scale(2 + Math.random() * 9).add(new V3(rnd(7), 4 + Math.random() * 11, rnd(7))));
  // dust: a faint brown cloud low about her side, many thin puffs overlapping so it has no edges
  burst(dust, hp, 18, () => new V3(rnd(2.2), .2 + Math.random() * .8, rnd(2.2)).add(nrm.scale(.4 + Math.random() * 1.4)), () => .14 + Math.random() * .12, .12);
  // the smoke: the guns' powder smoke, a soft billow that rises off her deck and leans away on the wind, built of
  // many faint overlapping puffs (thicker at its root, thinning as it climbs) so it reads as one cloud, not dots
  const NS = 34;
  burst(smoke, hp.add(up.scale(.4)), NS, i => up.scale(.3 + (i / NS) * 2.4 + Math.random() * .6).add(new V3(rnd(1.4), 0, rnd(1.4))).add(nrm.scale(.2 + Math.random() * .9)),
    i => (.32 - .18 * i / NS) * (.75 + Math.random() * .5), .045);
  kick(V3.Distance(hp, scene.activeCamera.globalPosition) < 150 ? .5 : .15);
  s.hull = Math.max(0, s.hull - 3 / (C.tough || 1)); s.crew = Math.max(0, s.crew - Math.round(2 + Math.random() * 5));
}
export function stepShots(dt) {
  const N = 4, h = dt / N, wv = windTo.scale(WINDS[windIdx].ms);
  for (let i = shots.length - 1; i >= 0; i--) { const sh = shots[i]; let dead = false; const prev = sh.p.clone();
    for (let n = 0; n < N && !dead; n++) {
      const rel = sh.v.subtract(wv), v = rel.length(), kk = dragK(sh.a, v);
      sh.v.addInPlace(rel.scale(-kk * v * h)); sh.v.y -= G * h;
      const np = sh.p.add(sh.v.scale(h));
      for (const tgt of SHIPS) { if (tgt === sh.owner || tgt.gone) continue;
        const a = V3.TransformCoordinates(sh.p, tgt.inv), b = V3.TransformCoordinates(np, tgt.inv);
        if (!sh.rigDone && segBox(a, b, tgt.C.RIG_BOX[0], tgt.C.RIG_BOX[1]) >= 0) { sh.rigDone = true;
          if (Math.random() < sh.a.rigP) { tgt.rig = Math.max(0, tgt.rig - sh.a.rigD * (sh.k || 1) * (sh.bk || 1) / (tgt.C.rigTough || 1)); sh.volley.rig++; impactSound('rig', np, .4); tgt.sm.hole(sh.kind !== 'grape'); if (sh.kind === 'chain') tgt.sm.hole(true); } }
        if (segBox(a, b, tgt.C.CREW_BOX[0], tgt.C.CREW_BOX[1]) >= 0 && !sh.crewDone) { sh.crewDone = true;
          const pc = sh.kind === 'grape' ? .45 : .2; if (Math.random() < pc) { const hurt = 1 + (Math.random() < .3 ? 1 : 0); tgt.crew = Math.max(0, tgt.crew - hurt); sh.volley.crew += hurt; } }
        const th = segBox(a, b, tgt.C.HULL_BOX[0], tgt.C.HULL_BOX[1]);
        if (th >= 0) { const lp = V3.Lerp(a, b, th); hitShip(sh, tgt, V3.Lerp(sh.p, np, th), lp); dead = true; break; } }
      if (dead) break;
      if (np.y < 2.5 && sh.age > .04) { const surf = waveHeight(np.x, np.z, t);
        if (np.y <= surf) { const hv = Math.hypot(sh.v.x, sh.v.z), graze = Math.atan2(-sh.v.y, hv) / D2R;
          if (graze < 8 && hv > 100 && sh.kind !== 'grape') { // shallow angle: the ball skips off the sea
            sh.v.y = Math.abs(sh.v.y) * .4; sh.v.x *= .72; sh.v.z *= .72; np.y = surf + .05;
            waterSplash(np, sh.v, 'skip'); impactSound('skip', np, .5);
          } else { noteSplash(sh, np); waterSplash(np, sh.v, sh.kind === 'grape' ? 'grape' : 'plunge');
            if (sh.kind !== 'grape') impactSound('water', np); dead = true; } } }
      sh.p.copyFrom(np);
    }
    sh.age += dt; sh.mesh.position.copyFrom(sh.p);
    if (sh.streak) { sh.streak.setEnabled(true); placeStreak(sh.streak, sh.p, sh.v); }
    // wisps spaced by distance, not by frame, so the trail stays an even thread at any frame rate
    // (with many balls in the air at once, as after a great ship's broadside, the wisps are spaced wider)
    const gap = (sh.kind === 'grape' ? 6 : 2.5) * Math.max(1, shots.length / 24);
    const puffs = Math.min(40, Math.ceil(V3.Distance(prev, sh.p) / gap)), eyeAt = scene.activeCamera.position;
    for (let k = 1; k <= puffs; k++) { const q = V3.Lerp(prev, sh.p, k / puffs); if (V3.DistanceSquared(q, eyeAt) > 900) burst(trail, q, 1, () => V3.Zero()); }
    if (dead || sh.age > 12) killShot(sh, i);
  }
  for (const s of SHIPS) for (let i = s.pending.length - 1; i >= 0; i--) { const pd = s.pending[i];
    if (t >= pd.at) { s.pending.splice(i, 1); pd.volley.left--; if (!s.gone && !pd.dud) discharge(s, pd.g, pd.volley); else if (pd.volley.live <= 0 && pd.volley.left <= 0) report(pd.volley); } }
}
export function noteSplash(sh, p) { const tg = sh.volley.target, o = sh.owner;
  if (Math.hypot(p.x - o.x, p.z - o.z) < Math.hypot(tg.x - o.x, tg.z - o.z)) sh.volley.short++; else sh.volley.over++; }
export function report(v) { if (v.done) return; v.done = true; const mine = v.s === P;
  if (!mine && v.target !== P) return; // other ships' volleys are seen, not reported
  const bits = [];
  if (v.hull) bits.push(`${v.hull} into ${mine ? 'her' : 'our'} hull`);
  if (v.rig) bits.push(`${v.rig} through ${mine ? 'her' : 'our'} rigging`);
  if (v.rake) bits.push(`${v.rake} raking`);
  if (v.crew) bits.push(`${v.crew} ${mine ? 'of her men' : 'of ours'} down`);
  if (v.short) bits.push(`${v.short} short`); if (v.over) bits.push(`${v.over} over`);
  const what = v.kind === 'grape' ? 'grape' : v.kind === 'chain' ? 'chain shot' : 'broadside';
  say((mine ? `Your ${what}: ` : `${v.s.Name}'s ${what}: `) + (bits.join(', ') || 'lost in the smoke') + '.', !mine); }

// track how each broadside is tilting: the heel (average) and the roll around it, for the gun captains and the roll indicator
export function watchRoll(dt) { if (!dt) return;
  for (const si of [0, 1]) { const side = si ? 1 : -1, tl = rollOf(P, side);
    if (!P.tiltInit) { P.tilt[si] = P.tiltAvg[si] = tl; if (si) P.tiltInit = true; }
    P.tiltRate[si] += ((tl - P.tilt[si]) / dt - P.tiltRate[si]) * Math.min(1, dt * 8); P.tilt[si] = tl; P.tiltAvg[si] += (tl - P.tiltAvg[si]) * dt * .4;
  } }
