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
// The path is a ribbon of brass light that always faces the camera, with chevrons flowing along it toward where the
// shot will fall; there a reticle lies on the water (turning ring of ticks, a dashed inner circle), and when the shot
// would strike her hull the whole guide turns red and brackets close in round the mark. The further the fall of shot
// is from the target, the fainter the guide: bold when you are laid on her, a faint trace when you are well off.
export const aimMat = new B.StandardMaterial('aimM', scene); aimMat.disableLighting = true; aimMat.emissiveColor = new C3(1, .8, .38);
export const onMat = new B.StandardMaterial('onM', scene); onMat.disableLighting = true; onMat.emissiveColor = new C3(1, .38, .26);
export const dotBase = B.MeshBuilder.CreateSphere('aimDot', { diameter: .7, segments: 6 }, scene); dotBase.material = aimMat; dotBase.position.y = -2000; dotBase.isPickable = false; dotBase.setEnabled(false);
export const DOTS = 0, dots = [];
const GOLD = new C3(1.7, .98, .34), RED = new C3(1.8, .42, .26);
// colour comes from the material, the texture only says where it is (opacity): no dark fringes where the pattern fades out
function glowMat(name, tex) { const m = new B.StandardMaterial(name, scene); m.disableLighting = true; m.opacityTexture = tex;
  m.diffuseColor = new C3(0, 0, 0); m.emissiveColor = GOLD.clone(); m.backFaceCulling = false; m.fogEnabled = false; m.alphaMode = B.Engine.ALPHA_COMBINE; return m; }
// the ribbon's pattern: a soft glowing core with chevrons pointing down the path
const pathTex = new B.DynamicTexture('aimPathT', { width: 256, height: 64 }, scene, true); pathTex.hasAlpha = true; pathTex.wrapU = B.Texture.WRAP_ADDRESSMODE;
{ const g = pathTex.getContext(); g.clearRect(0, 0, 256, 64);
  let gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 64);
  g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(0, 29, 256, 6);
  g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,1)';
  for (const x of [60, 188]) { g.beginPath(); g.moveTo(x - 22, 10); g.lineTo(x + 6, 32); g.lineTo(x - 22, 54); g.stroke(); }
  pathTex.update(); }
const pathMat = glowMat('aimPathM', pathTex);
const K = 60, ribbon = new B.Mesh('aimPath', scene), rPos = new Float32Array(K * 2 * 3), rUV = new Float32Array(K * 2 * 2), rCol = new Float32Array(K * 2 * 4), rIdx = [];
for (let i = 0; i < K - 1; i++) { const a = i * 2; rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
{ const vd = new B.VertexData(); vd.positions = rPos; vd.indices = rIdx; vd.uvs = rUV; vd.colors = rCol; vd.applyToMesh(ribbon, true); }
ribbon.material = pathMat; ribbon.hasVertexAlpha = true; ribbon.isPickable = false; ribbon.alwaysSelectAsActiveMesh = true;
// the reticle on the water
function reticleTex(name, locked) { const N = 512, t = new B.DynamicTexture(name, { width: N, height: N }, scene, true), g = t.getContext(), c = N / 2; t.hasAlpha = true;
  g.clearRect(0, 0, N, N);
  let gr = g.createRadialGradient(c, c, 0, c, c, c); gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(.55, 'rgba(255,255,255,.06)'); gr.addColorStop(.86, 'rgba(255,255,255,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N); g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  g.lineWidth = 9; g.beginPath(); g.arc(c, c, c * .82, 0, 7); g.stroke();
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, l = i % 6 === 0 ? .16 : .07; g.lineWidth = i % 6 === 0 ? 9 : 5;
    g.beginPath(); g.moveTo(c + Math.cos(a) * c * .82, c + Math.sin(a) * c * .82); g.lineTo(c + Math.cos(a) * c * (.82 - l), c + Math.sin(a) * c * (.82 - l)); g.stroke(); }
  g.lineWidth = 6; g.setLineDash([22, 16]); g.beginPath(); g.arc(c, c, c * .46, 0, 7); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.arc(c, c, 10, 0, 7); g.fill();
  if (locked) { g.lineWidth = 12; for (let q = 0; q < 4; q++) { const a = q * Math.PI / 2 + Math.PI / 4, x = c + Math.cos(a) * c * .62, y = c + Math.sin(a) * c * .62, dx = -Math.sign(Math.cos(a)) * 46, dy = -Math.sign(Math.sin(a)) * 46;
    g.beginPath(); g.moveTo(x + dx, y); g.lineTo(x, y); g.lineTo(x, y + dy); g.stroke(); } }
  t.update(); return t; }
const retTex = reticleTex('aimRetT', false), lockTex = reticleTex('aimLockT', true), retMat = glowMat('aimRetM', retTex);
export const ring = B.MeshBuilder.CreateGround('aimRing', { width: 2, height: 2 }, scene); ring.material = retMat; ring.isPickable = false;

export function predict(s, side, kind, elev, tgt = E, az = 0) {
  const a = AMMO[kind], g = s.guns.filter(q => q.side === side)[1], wm = s.root.getWorldMatrix(), e = (elev + gunLay(s, side)) * D2R;
  let p = V3.TransformCoordinates(g.muzzle, wm);
  const v = V3.TransformNormal(new V3(side * Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az)), wm).normalize().scale(a.v0).add(s.vel);
  const pts = [p.clone()], h = 1 / 60, wv = windTo.scale(WINDS[windIdx].ms); let hit = null, end = null;
  for (let i = 0; i < 360 && !end; i++) {
    const rel = v.subtract(wv), sp = rel.length(), kk = dragK(a, sp); v.addInPlace(rel.scale(-kk * sp * h)); v.y -= G * h;
    const np = p.add(v.scale(h));
    if (!tgt.gone) { const la = V3.TransformCoordinates(p, tgt.inv), lb = V3.TransformCoordinates(np, tgt.inv), th = segBox(la, lb, tgt.C.HULL_BOX[0], tgt.C.HULL_BOX[1]);
      if (th >= 0) { end = V3.Lerp(p, np, th); hit = 'hull'; }
      else if (!hit && segBox(la, lb, tgt.C.RIG_BOX[0], tgt.C.RIG_BOX[1]) >= 0) hit = 'rig'; }
    if (!end && np.y < 2.5 && i > 2 && np.y <= waveHeight(np.x, np.z, t)) end = np;
    p = end || np; pts.push(p.clone()); }
  return { pts, end: p, hit, range: Math.hypot(p.x - pts[0].x, p.z - pts[0].z) };
}
export let aimTick = 0;
let fade = 0, lockT = 0, flow = 0, lastNow = 0;
const lerp = (a, b, k) => a + (b - a) * k;
export function updateAim() {
  const show = aimOn && !P.sinking && !ended && !board;
  if (!show) { ribbon.setEnabled(false); ring.setEnabled(false); $('aimtxt').textContent = ''; fade = 0; return; }
  const now = performance.now() / 1000, dt = lastNow ? Math.min(.1, now - lastNow) : 0; lastNow = now;
  flow = (flow + dt * .9) % 1; pathTex.uOffset = -flow;
  const rb = E.gone ? 1 : wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg), side = rb > 0 ? 1 : -1, si = side < 0 ? 0 : 1;
  const kind = P.load[si] >= 1 ? P.loaded[si] : P.ammo, r = predict(P, side, kind, P.elev), n = r.pts.length;
  const on = r.hit === 'hull';
  // how near the fall of shot is to her: full strength laid on, fading to a faint trace well off
  let target = 1;
  if (!on && !E.gone) { const miss = Math.max(0, Math.hypot(r.end.x - E.x, r.end.z - E.z) - E.C.L * .5);
    target = .18 + .82 * Math.max(0, 1 - miss / (25 + Math.hypot(E.x - P.x, E.z - P.z) * .35)); }
  fade = lerp(fade, target, Math.min(1, dt * 6)); lockT = lerp(lockT, on ? 1 : 0, Math.min(1, dt * 10));
  const col = C3.Lerp(GOLD, RED, lockT); pathMat.emissiveColor.copyFrom(col); retMat.emissiveColor.copyFrom(col);
  // the path, resampled evenly along its length, a ribbon turned to face the eye, kept a steady width on screen
  const L = [0]; for (let i = 1; i < n; i++) L.push(L[i - 1] + V3.Distance(r.pts[i - 1], r.pts[i]));
  const total = L[n - 1] || 1, cp = scene.activeCamera.globalPosition; let j = 0;
  for (let k = 0; k < K; k++) { const s = k / (K - 1) * total; while (j < n - 2 && L[j + 1] < s) j++;
    const f = (s - L[j]) / ((L[j + 1] - L[j]) || 1), q = V3.Lerp(r.pts[j], r.pts[j + 1], f), tan = r.pts[j + 1].subtract(r.pts[j]).normalize();
    const toEye = cp.subtract(q), dist = toEye.length(), side_ = V3.Cross(tan, toEye.normalize()).normalize();
    const u = k / (K - 1), w = Math.max(.35, dist * .0065) * (.35 + .65 * Math.min(1, u * 6)) * (1 + lockT * .25);
    rPos.set([q.x + side_.x * w, q.y + side_.y * w, q.z + side_.z * w, q.x - side_.x * w, q.y - side_.y * w, q.z - side_.z * w], k * 6);
    const uu = s / 9; rUV.set([uu, 0, uu, 1], k * 4);
    const a = fade * Math.min(1, u * 8) * (1 - Math.pow(Math.max(0, u - .96) / .04, 2) * .6); rCol.set([1, 1, 1, a, 1, 1, 1, a], k * 8); }
  ribbon.updateVerticesData(B.VertexBuffer.PositionKind, rPos); ribbon.updateVerticesData(B.VertexBuffer.UVKind, rUV); ribbon.updateVerticesData(B.VertexBuffer.ColorKind, rCol);
  ribbon.setEnabled(true);
  // the reticle: lies on the water where the shot falls (or on her side, when it strikes), as wide as the fall of shot
  ring.setEnabled(true); ring.position.copyFrom(r.end);
  const spread = Math.max(2.5, r.range * Math.tan((AMMO[kind].spread + .18) * D2R)), pulse = 1 + .05 * Math.sin(now * 4) + (1 - lockT) * 0;
  const rad = Math.max(7, spread * (1.05 + .35 * (1 - lockT))) * pulse;
  ring.scaling.set(rad, 1, rad); ring.rotation.y = now * .35;
  if (!on) ring.position.y = waveHeight(r.end.x, r.end.z, t) + .2; else ring.position.y = Math.max(ring.position.y, waveHeight(r.end.x, r.end.z, t) + .2);
  retMat.opacityTexture = lockT > .5 ? lockTex : retTex; retMat.alpha = fade;
  const name = side < 0 ? 'Port' : 'Starboard';
  let txt;
  if (on) txt = `<b class="on">on target</b>`;
  else if (E.gone) txt = `lands ≈ ${Math.round(r.range)} m out`;
  else { const dE = Math.hypot(E.x - P.x, E.z - P.z), dL = Math.hypot(r.end.x - P.x, r.end.z - P.z);
    txt = r.hit === 'rig' ? `<b>high</b>` : dL < dE ? `<b>short</b> ${Math.round(dE - dL)} m` : `<b>over</b> ${Math.round(dL - dE)} m`; }
  $('aimtxt').innerHTML = `${name}: ${txt}`;
}

export let aimOn = true;
export const setAim = on => { aimOn = on; $('aimb').setAttribute('aria-pressed', on); };
$('aimb').addEventListener('click', () => setAim(!aimOn));
