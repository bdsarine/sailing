// @ts-nocheck
// Aim guide: runs the ballistics ahead to draw the arc and landing ring.
import { ASHORE } from './ashore';
import * as BABYLON from '../babylon';
import { registerShaders } from '../render/shaders';
import { WAVES, waveVec, setWaves, displaced, waveHeight } from '../sim/waves';
import { POLAR, polar, SAILS, wrap, ptName, COMPASS } from '../sim/sailing';
import { AMMO, RHO, G, RELOAD, cdSphere, dragK, RANGE, rangeFor, elevFor } from '../sim/ballistics';
import { $, load, B, V3, C3, D2R, canvas, engine, scene } from './core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip } from './ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, noteSplash, report, watchRoll } from './gunnery';
import { thinkAI, aiMorale } from './ai';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { say, pct, updateHud, helpOn, setHelp } from './hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';

/* ================= aim guide: the same ballistics, run ahead without scatter ================= */
// A slim brass line of the shot's flight, its dashes running out toward the fall of shot, ending in a ring on the water.
// It shows only while an enemy lies on your broadside: it fades in as one comes onto the beam and out as she draws off.
// When the shot would strike a ship's hull (any enemy's, not only your chosen target) line and ring turn red. The further
// the fall of shot from the nearest enemy on that side, the fainter the guide.
export const aimMat = new B.StandardMaterial('aimM', scene); aimMat.disableLighting = true; aimMat.emissiveColor = new C3(1, .8, .38);
export const onMat = new B.StandardMaterial('onM', scene); onMat.disableLighting = true; onMat.emissiveColor = new C3(1, .38, .26);
export const dotBase = B.MeshBuilder.CreateSphere('aimDot', { diameter: .7, segments: 6 }, scene); dotBase.material = aimMat; dotBase.position.y = -2000; dotBase.isPickable = false; dotBase.setEnabled(false);
export const DOTS = 0, dots = [];
// brass when laying, a clear red (well clear of the brass once tone-mapped) when she would strike
const GOLD = new C3(1.45, 1.02, .5), RED = new C3(2.1, .2, .12);
// colour comes from the material, the texture only says where it is (opacity): no dark fringes where the pattern fades out
function glowMat(name, tex, scene) { const m = new B.StandardMaterial(name, scene); m.disableLighting = true; m.opacityTexture = tex;
  m.diffuseColor = new C3(0, 0, 0); m.emissiveColor = GOLD.clone(); m.backFaceCulling = false; m.fogEnabled = false; m.alphaMode = B.Engine.ALPHA_COMBINE; return m; }
// the line: a faint glow and a row of round dots (two to a tile; the tile is laid along the line in proportion to the
// line's width, so the dots stay round on screen however near or far), running out toward the fall of shot
function pathTexFor(scene) { const pathTex = new B.DynamicTexture('aimPathT', { width: 256, height: 64 }, scene, true); pathTex.hasAlpha = true; pathTex.wrapU = B.Texture.WRAP_ADDRESSMODE;
{ const g = pathTex.getContext(); g.clearRect(0, 0, 256, 64);
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
  for (const cx of [64, 192]) { const rg = g.createRadialGradient(cx, 32, 0, cx, 32, 15); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(.55, 'rgba(255,255,255,.95)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.beginPath(); g.arc(cx, 32, 15, 0, 7); g.fill(); }
  pathTex.update(); } return pathTex; }
/** One guide (line and ring) for one broadside: each side has its own, so both show when enemies lie on both beams. */
function makeGuide(side, scene, T) {
  const pathMat = glowMat('aimPathM' + side, T.path, scene), retMat = glowMat('aimRetM' + side, T.ret, scene);
  const K = 60, ribbon = new B.Mesh('aimPath' + side, scene), rPos = new Float32Array(K * 2 * 3), rUV = new Float32Array(K * 2 * 2), rCol = new Float32Array(K * 2 * 4), rIdx = [];
  for (let i = 0; i < K - 1; i++) { const a = i * 2; rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const vd = new B.VertexData(); vd.positions = rPos; vd.indices = rIdx; vd.uvs = rUV; vd.colors = rCol; vd.applyToMesh(ribbon, true);
  ribbon.material = pathMat; ribbon.hasVertexAlpha = true; ribbon.isPickable = false; ribbon.alwaysSelectAsActiveMesh = true; ribbon.setEnabled(false);
  const ring = B.MeshBuilder.CreateGround('aimRing' + side, { width: 2, height: 2 }, scene); ring.material = retMat; ring.isPickable = false; ring.setEnabled(false);
  return { side, T, si: side < 0 ? 0 : 1, pathMat, retMat, K, ribbon, rPos, rUV, rCol, ring, fade: 0, lockT: 0, vis: 0 };
}
// the ring on the water: a thin circle with four ticks pointing in; locked on, a firmer ring, longer ticks, a soft fill
function reticleTexFwd(name, locked, scene) { const N = 512, t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), c = N / 2; t.hasAlpha = true;
  g.clearRect(0, 0, N, N);
  let gr = g.createRadialGradient(c, c, 0, c, c, c * .84); gr.addColorStop(0, `rgba(255,255,255,${locked ? .16 : .04})`); gr.addColorStop(.8, `rgba(255,255,255,${locked ? .1 : .03})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  gr = g.createRadialGradient(c, c, c * .7, c, c, c); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.45, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  g.strokeStyle = '#fff'; g.lineCap = 'round';
  g.lineWidth = locked ? 11 : 7; g.beginPath(); g.arc(c, c, c * .82, 0, 7); g.stroke();
  const t0 = locked ? .52 : .64, t1 = .76; g.lineWidth = locked ? 10 : 7;
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; g.beginPath(); g.moveTo(c + Math.cos(a) * c * t0, c + Math.sin(a) * c * t0); g.lineTo(c + Math.cos(a) * c * t1, c + Math.sin(a) * c * t1); g.stroke(); }
  t.update(); return t; }
/** A pair of guides (port, starboard) for a scene: the battle's here, the raid's in land/shore.ts. */
export function makeGuides(sc) { const T = { path: pathTexFor(sc), ret: reticleTexFwd('aimRetT', false, sc), lock: reticleTexFwd('aimLockT', true, sc) }; return [makeGuide(-1, sc, T), makeGuide(1, sc, T)]; }
const guides = makeGuides(scene), pathTex = guides[0].T.path;
/** The guide's ring for each side (kept for callers that want the starboard one). */
export const ring = guides[1].ring;

/** The gun the guide (and the captains' gun-laying) works from: the second gun of the side; on a ship with gun decks,
 *  the upper-deck gun nearest amidships, which is where the broadside's fall of shot centres. */
export function aimGun(s, side) { if (s._aimG?.[side]) return s._aimG[side];
  const list = s.guns.filter(q => q.side === side), mid = (s.C.Z0 + s.C.Z1) / 2;
  const g = list.some(q => q.tier === 'upper') ? list.filter(q => q.tier === 'upper').sort((a, b) => Math.abs(a.z - mid) - Math.abs(b.z - mid))[0] : list[1] || list[0];
  (s._aimG ||= {})[side] = g; return g; }
/** land(p, to): where the shot would meet the shore on its way, if it would (land/shore.ts). */
export function predict(s, side, kind, elev, tgt = E, az = 0, land = null) {
  const list = Array.isArray(tgt) ? tgt : [tgt]; let hitS = null;
  const a = AMMO[kind], g = aimGun(s, side), wm = s.root.getWorldMatrix(), e = (elev + gunLay(s, side)) * D2R;
  let p = V3.TransformCoordinates(g.muzzle, wm);
  const v = V3.TransformNormal(new V3(side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az)), wm).normalize().scale(a.v0).add(s.vel);
  const pts = [p.clone()], h = 1 / 60, wv = windTo.scale(WINDS[windIdx].ms); let hit = null, end = null, wall = null;
  for (let i = 0; i < 360 && !end; i++) {
    const rel = v.subtract(wv), sp = rel.length(), kk = dragK(a, sp); v.addInPlace(rel.scale(-kk * sp * h)); v.y -= G * h;
    const np = p.add(v.scale(h));
    for (const T of list) { if (end || !T || T.gone) continue; const la = V3.TransformCoordinates(p, T.inv), lb = V3.TransformCoordinates(np, T.inv), th = segBox(la, lb, T.C.HULL_BOX[0], T.C.HULL_BOX[1]);
      if (th >= 0) { end = V3.Lerp(p, np, th); hit = 'hull'; hitS = T; }
      else if (!hit && segBox(la, lb, T.C.RIG_BOX[0], T.C.RIG_BOX[1]) >= 0) { hit = 'rig'; hitS = T; } }
    if (!end && land) { const q = land(p, np); if (q) { end = q.p; hit = q.wall ? 'hull' : 'land'; wall = q.wall; } }
    if (!end && np.y < 2.5 && i > 2 && np.y <= waveHeight(np.x, np.z, t)) end = np;
    p = end || np; pts.push(p.clone()); }
  return { pts, wall, end: p, sea: { x: p.x, z: p.z }, hit, ship: hitS, range: Math.hypot(p.x - pts[0].x, p.z - pts[0].z) };
}
export let aimTick = 0;
let flow = 0, lastNow = 0;
const lerp = (a, b, k) => a + (b - a) * k;
// an enemy is "on the broadside" within ARC_FULL of the beam; the guide fades
// out quickly as she draws off, gone by ARC_GONE, or beyond the guns' reach
const ARC_FULL = 12 * D2R, ARC_GONE = 26 * D2R, AIM_RANGE = 1000, foes = [];
const pickSide = (side) => { let best = null, bestErr = 9, bestRb = 0;
  for (const f of foes) { const rb = wrap(Math.atan2(f.x - P.x, f.z - P.z) - P.hdg); if ((rb > 0 ? 1 : -1) !== side) continue;
    const err = Math.abs(Math.abs(rb) - Math.PI / 2) - (f === E ? 3 * D2R : 0); if (err < bestErr) { bestErr = err; best = f; bestRb = rb; } }
  return { best, err: bestErr, rb: bestRb }; };
export function updateAim() {
  const now = performance.now() / 1000, dt = lastNow ? Math.min(.1, now - lastNow) : 0; lastNow = now;
  foes.length = 0;
  for (const f of foesOf(P)) { if (f.gone || f.sinking || f.struck || f.benched) continue; if (Math.hypot(f.x - P.x, f.z - P.z) <= AIM_RANGE) foes.push(f); }
  // your guns always point square out from her side: nothing trains them onto an enemy, you aim by turning the ship.
  // The nearest enemy on each side only decides whether that side's guide is shown.
  const picks = [pickSide(-1), pickSide(1)];
  const show = aimOn && !ASHORE.going && !P.sinking && !ended && !board;
  if (!show) { for (const g of guides) { g.ribbon.setEnabled(false); g.ring.setEnabled(false); g.vis = 0; g.fade = 0; } return; }
  flow = (flow + dt * .5) % 1; pathTex.uOffset = -flow;
  const cp = scene.activeCamera.globalPosition;
  for (const G_ of guides) { const pk = picks[G_.si], T = pk.best;
    const visT = T ? Math.max(0, Math.min(1, (ARC_GONE - pk.err) / (ARC_GONE - ARC_FULL))) : 0;
    G_.vis = lerp(G_.vis, visT, Math.min(1, dt * (visT > G_.vis ? 3.5 : 3)));
    if (G_.vis < .01) { G_.ribbon.setEnabled(false); G_.ring.setEnabled(false); continue; }
    drawGuide(G_, T, cp, dt, now, foes); }
}
/** see: how this picture shows the guide, if it is not the battle's: { land, to(p) -> the same place there, dim }. */
export function drawGuide(G_, T, cp, dt, now, foes, see = null) {
  const { side, si, K, rPos, rUV, rCol } = G_;
  const kind = P.load[si] >= 1 ? P.loaded[si] : P.ammo, r = predict(P, side, kind, P.elev, foes, 0, see?.land), n = r.pts.length;
  const on = r.hit === 'hull', ashore = r.hit === 'land' || see && on && !r.ship, sea = waveHeight(r.end.x, r.end.z, t); if (see) { for (const p of r.pts) see.to(p); see.to(r.end); }
  // how near the fall of shot is to her: full strength laid on, fading toward a faint trace well off
  let target = 1;
  if (!on && !ashore && T && !T.gone) { const e = r.sea, miss = Math.max(0, Math.hypot(e.x - T.x, e.z - T.z) - T.C.L * .5);
    target = .35 + .65 * Math.max(0, 1 - miss / (25 + Math.hypot(T.x - P.x, T.z - P.z) * .35)); }
  G_.fade = lerp(G_.fade, target, Math.min(1, dt * 6)); G_.lockT = lerp(G_.lockT, on ? 1 : 0, Math.min(1, dt * (on ? 14 : 8)));
  const A = G_.fade * G_.vis, lockT = G_.lockT;
  const col = C3.Lerp(GOLD, RED, lockT); if (see) col.scaleInPlace(see.dim); G_.pathMat.emissiveColor.copyFrom(col); G_.retMat.emissiveColor.copyFrom(col);
  // the path, resampled evenly along its length, a ribbon turned to face the eye, kept a steady width on screen
  const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + V3.Distance(r.pts[i - 1], r.pts[i]));
  const total = L[n - 1] || 1; let j = 0, uu = 0, lastS = 0;
  for (let k = 0; k < K; k++) { const s = k / (K - 1) * total; while (j < n - 2 && L[j + 1] < s) j++;
    const f = (s - L[j]) / ((L[j + 1] - L[j]) || 1), q = V3.Lerp(r.pts[j], r.pts[j + 1], f), tan = r.pts[j + 1].subtract(r.pts[j]).normalize();
    const toEye = cp.subtract(q), dist = toEye.length(), side_ = V3.Cross(tan, toEye.normalize()).normalize();
    const u = k / (K - 1), w = Math.max(.22, dist * .0042) * (.45 + .55 * Math.min(1, u * 6)) * (1 + lockT * .2);
    rPos.set([q.x + side_.x * w, q.y + side_.y * w, q.z + side_.z * w, q.x - side_.x * w, q.y - side_.y * w, q.z - side_.z * w], k * 6);
    uu += (s - lastS) / (8 * w); lastS = s; rUV.set([uu, 0, uu, 1], k * 4);
    const a = A * Math.min(1, u * 8) * (1 - Math.pow(Math.max(0, u - .96) / .04, 2) * .6); rCol.set([1, 1, 1, a, 1, 1, 1, a], k * 8); }
  G_.ribbon.updateVerticesData(B.VertexBuffer.PositionKind, rPos); G_.ribbon.updateVerticesData(B.VertexBuffer.UVKind, rUV); G_.ribbon.updateVerticesData(B.VertexBuffer.ColorKind, rCol);
  G_.ribbon.setEnabled(true);
  // the ring: lies on the water where the shot falls (or on her side, when it strikes), as wide as the fall of shot
  G_.fall = ashore ? { x: r.end.x, z: r.end.z, wall: r.wall } : null; G_.ship = on ? r.ship : null;
  const ring = G_.ring; ring.setEnabled(true); ring.position.copyFrom(r.end);
  const spread = Math.max(2.5, r.range * Math.tan((AMMO[kind].spread + .18) * D2R)), pulse = 1 + .05 * Math.sin(now * 4);
  const rad = Math.max(7, spread * (1.05 + .35 * (1 - lockT))) * pulse;
  ring.scaling.set(rad, 1, rad);
  if (ashore) ring.position.y += .4; else if (!on) ring.position.y = sea + .2; else ring.position.y = Math.max(ring.position.y, sea + .2);
  G_.retMat.opacityTexture = lockT > .5 ? G_.T.lock : G_.T.ret; G_.retMat.alpha = A;
}

export let aimOn = true;
export const setAim = on => { aimOn = on; $('aimb').setAttribute('aria-pressed', on); };
$('aimb').addEventListener('click', () => setAim(!aimOn));
