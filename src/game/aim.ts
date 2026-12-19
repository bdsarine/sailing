// @ts-nocheck
// Aim guide: runs the ballistics ahead to draw the arc and landing ring.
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
function glowMat(name, tex) { const m = new B.StandardMaterial(name, scene); m.disableLighting = true; m.opacityTexture = tex;
  m.diffuseColor = new C3(0, 0, 0); m.emissiveColor = GOLD.clone(); m.backFaceCulling = false; m.fogEnabled = false; m.alphaMode = B.Engine.ALPHA_COMBINE; return m; }
// the line: a faint continuous glow, and a thin bright core broken into dashes (they run outward along the flight)
const pathTex = new B.DynamicTexture('aimPathT', { width: 256, height: 64 }, scene, true); pathTex.hasAlpha = true; pathTex.wrapU = B.Texture.WRAP_ADDRESSMODE;
{ const g = pathTex.getContext(); g.clearRect(0, 0, 256, 64);
  let gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x++) { const ph = x / 256, a = ph < .62 ? 1 : ph < .7 ? 1 - (ph - .62) / .08 : ph > .96 ? (ph - .96) / .04 : 0;
    if (a <= 0) continue; g.fillStyle = `rgba(255,255,255,${.95 * a})`; g.fillRect(x, 29, 1, 6); }
  pathTex.update(); }
const pathMat = glowMat('aimPathM', pathTex);
const K = 60, ribbon = new B.Mesh('aimPath', scene), rPos = new Float32Array(K * 2 * 3), rUV = new Float32Array(K * 2 * 2), rCol = new Float32Array(K * 2 * 4), rIdx = [];
for (let i = 0; i < K - 1; i++) { const a = i * 2; rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
{ const vd = new B.VertexData(); vd.positions = rPos; vd.indices = rIdx; vd.uvs = rUV; vd.colors = rCol; vd.applyToMesh(ribbon, true); }
ribbon.material = pathMat; ribbon.hasVertexAlpha = true; ribbon.isPickable = false; ribbon.alwaysSelectAsActiveMesh = true;
// the ring on the water: a thin circle with four ticks pointing in; locked on, a firmer ring, longer ticks, a soft fill
function reticleTex(name, locked) { const N = 512, t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), c = N / 2; t.hasAlpha = true;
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
const retTex = reticleTex('aimRetT', false), lockTex = reticleTex('aimLockT', true), retMat = glowMat('aimRetM', retTex);
export const ring = B.MeshBuilder.CreateGround('aimRing', { width: 2, height: 2 }, scene); ring.material = retMat; ring.isPickable = false;

/** The gun the guide (and the captains' gun-laying) works from: the second gun of the side; on a ship with gun decks,
 *  the upper-deck gun nearest amidships, which is where the broadside's fall of shot centres. */
export function aimGun(s, side) { if (s._aimG?.[side]) return s._aimG[side];
  const list = s.guns.filter(q => q.side === side), mid = (s.C.Z0 + s.C.Z1) / 2;
  const g = list.some(q => q.tier === 'upper') ? list.filter(q => q.tier === 'upper').sort((a, b) => Math.abs(a.z - mid) - Math.abs(b.z - mid))[0] : list[1] || list[0];
  (s._aimG ||= {})[side] = g; return g; }
export function predict(s, side, kind, elev, tgt = E, az = 0) {
  const list = Array.isArray(tgt) ? tgt : [tgt]; let hitS = null;
  const a = AMMO[kind], g = aimGun(s, side), wm = s.root.getWorldMatrix(), e = (elev + gunLay(s, side)) * D2R;
  let p = V3.TransformCoordinates(g.muzzle, wm);
  const v = V3.TransformNormal(new V3(side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az)), wm).normalize().scale(a.v0).add(s.vel);
  const pts = [p.clone()], h = 1 / 60, wv = windTo.scale(WINDS[windIdx].ms); let hit = null, end = null;
  for (let i = 0; i < 360 && !end; i++) {
    const rel = v.subtract(wv), sp = rel.length(), kk = dragK(a, sp); v.addInPlace(rel.scale(-kk * sp * h)); v.y -= G * h;
    const np = p.add(v.scale(h));
    for (const T of list) { if (end || !T || T.gone) continue; const la = V3.TransformCoordinates(p, T.inv), lb = V3.TransformCoordinates(np, T.inv), th = segBox(la, lb, T.C.HULL_BOX[0], T.C.HULL_BOX[1]);
      if (th >= 0) { end = V3.Lerp(p, np, th); hit = 'hull'; hitS = T; }
      else if (!hit && segBox(la, lb, T.C.RIG_BOX[0], T.C.RIG_BOX[1]) >= 0) { hit = 'rig'; hitS = T; } }
    if (!end && np.y < 2.5 && i > 2 && np.y <= waveHeight(np.x, np.z, t)) end = np;
    p = end || np; pts.push(p.clone()); }
  return { pts, end: p, hit, ship: hitS, range: Math.hypot(p.x - pts[0].x, p.z - pts[0].z) };
}
export let aimTick = 0;
let fade = 0, lockT = 0, flow = 0, lastNow = 0, vis = 0, lastSide = 1;
const lerp = (a, b, k) => a + (b - a) * k;
const ARC_FULL = 28 * D2R, ARC_GONE = 55 * D2R, AIM_RANGE = 1000, foes = [];
export function updateAim() {
  const show = aimOn && !P.sinking && !ended && !board;
  if (!show) { ribbon.setEnabled(false); ring.setEnabled(false); $('aimtxt').textContent = ''; fade = 0; vis = 0; return; }
  const now = performance.now() / 1000, dt = lastNow ? Math.min(.1, now - lastNow) : 0; lastNow = now;
  flow = (flow + dt * .6) % 1; pathTex.uOffset = -flow;
  // the enemy nearest your beam (your chosen target wins a near tie): the guide shows for her side, fading in as she comes
  // onto the beam and out as she draws off it, or beyond the guns' reach
  foes.length = 0; let best = null, bestErr = 9, bestRb = 0;
  for (const f of foesOf(P)) { if (f.gone || f.sinking || f.struck || f.benched) continue; const d = Math.hypot(f.x - P.x, f.z - P.z); if (d > AIM_RANGE) continue;
    foes.push(f); const rb = wrap(Math.atan2(f.x - P.x, f.z - P.z) - P.hdg), err = Math.abs(Math.abs(rb) - Math.PI / 2) - (f === E ? 4 * D2R : 0);
    if (err < bestErr) { bestErr = err; best = f; bestRb = rb; } }
  const visT = best ? Math.max(0, Math.min(1, (ARC_GONE - bestErr) / (ARC_GONE - ARC_FULL))) : 0;
  vis = lerp(vis, visT, Math.min(1, dt * (visT > vis ? 2.2 : 1.4)));
  if (vis < .01) { ribbon.setEnabled(false); ring.setEnabled(false); $('aimtxt').textContent = ''; return; }
  if (best && visT > .05) lastSide = bestRb > 0 ? 1 : -1;
  const side = lastSide, si = side < 0 ? 0 : 1, T = best || E;
  const kind = P.load[si] >= 1 ? P.loaded[si] : P.ammo, r = predict(P, side, kind, P.elev, foes), n = r.pts.length;
  const on = r.hit === 'hull';
  // how near the fall of shot is to her: full strength laid on, fading toward a faint trace well off
  let target = 1;
  if (!on && T && !T.gone) { const miss = Math.max(0, Math.hypot(r.end.x - T.x, r.end.z - T.z) - T.C.L * .5);
    target = .35 + .65 * Math.max(0, 1 - miss / (25 + Math.hypot(T.x - P.x, T.z - P.z) * .35)); }
  fade = lerp(fade, target, Math.min(1, dt * 6)) ; lockT = lerp(lockT, on ? 1 : 0, Math.min(1, dt * (on ? 14 : 8)));
  const A = fade * vis;
  const col = C3.Lerp(GOLD, RED, lockT); pathMat.emissiveColor.copyFrom(col); retMat.emissiveColor.copyFrom(col);
  // the path, resampled evenly along its length, a ribbon turned to face the eye, kept a steady width on screen
  const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + V3.Distance(r.pts[i - 1], r.pts[i]));
  const total = L[n - 1] || 1, cp = scene.activeCamera.globalPosition; let j = 0;
  for (let k = 0; k < K; k++) { const s = k / (K - 1) * total; while (j < n - 2 && L[j + 1] < s) j++;
    const f = (s - L[j]) / ((L[j + 1] - L[j]) || 1), q = V3.Lerp(r.pts[j], r.pts[j + 1], f), tan = r.pts[j + 1].subtract(r.pts[j]).normalize();
    const toEye = cp.subtract(q), dist = toEye.length(), side_ = V3.Cross(tan, toEye.normalize()).normalize();
    const u = k / (K - 1), w = Math.max(.25, dist * .0048) * (.3 + .7 * Math.min(1, u * 6)) * (1 + lockT * .2);
    rPos.set([q.x + side_.x * w, q.y + side_.y * w, q.z + side_.z * w, q.x - side_.x * w, q.y - side_.y * w, q.z - side_.z * w], k * 6);
    const uu = s / 9; rUV.set([uu, 0, uu, 1], k * 4);
    const a = A * Math.min(1, u * 8) * (1 - Math.pow(Math.max(0, u - .96) / .04, 2) * .6); rCol.set([1, 1, 1, a, 1, 1, 1, a], k * 8); }
  ribbon.updateVerticesData(B.VertexBuffer.PositionKind, rPos); ribbon.updateVerticesData(B.VertexBuffer.UVKind, rUV); ribbon.updateVerticesData(B.VertexBuffer.ColorKind, rCol);
  ribbon.setEnabled(true);
  // the reticle: lies on the water where the shot falls (or on her side, when it strikes), as wide as the fall of shot
  ring.setEnabled(true); ring.position.copyFrom(r.end);
  const spread = Math.max(2.5, r.range * Math.tan((AMMO[kind].spread + .18) * D2R)), pulse = 1 + .05 * Math.sin(now * 4) + (1 - lockT) * 0;
  const rad = Math.max(7, spread * (1.05 + .35 * (1 - lockT))) * pulse;
  ring.scaling.set(rad, 1, rad);
  if (!on) ring.position.y = waveHeight(r.end.x, r.end.z, t) + .2; else ring.position.y = Math.max(ring.position.y, waveHeight(r.end.x, r.end.z, t) + .2);
  retMat.opacityTexture = lockT > .5 ? lockTex : retTex; retMat.alpha = A;
  const name = side < 0 ? 'Port' : 'Starboard';
  let txt;
  if (on) txt = `<b class="on">on target</b>${r.ship && r.ship !== E ? ' · ' + r.ship.Name : ''}`;
  else if (!T || T.gone) txt = `lands ≈ ${Math.round(r.range)} m out`;
  else { const dE = Math.hypot(T.x - P.x, T.z - P.z), dL = Math.hypot(r.end.x - P.x, r.end.z - P.z);
    txt = r.hit === 'rig' ? `<b>high</b>` : dL < dE ? `<b>short</b> ${Math.round(dE - dL)} m` : `<b>over</b> ${Math.round(dL - dE)} m`; }
  $('aimtxt').innerHTML = `${name}: ${txt}`;
}

export let aimOn = true;
export const setAim = on => { aimOn = on; $('aimb').setAttribute('aria-pressed', on); };
$('aimb').addEventListener('click', () => setAim(!aimOn));
