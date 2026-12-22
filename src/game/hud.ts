// @ts-nocheck
// Captions and the HUD readouts.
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
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './boarding';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld } from './game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './input';
import { clickAlly, hasSelection, orderAttack, cmdText } from './command';

/* ================= messages, end of action ================= */
export function say(text, bad) { const el = document.createElement('div'); el.textContent = text; if (bad) el.className = 'foe-hit';
  const log = $('log'); log.append(el); while (log.children.length > 2) log.firstChild.remove();
  setTimeout(() => { el.style.opacity = 0; setTimeout(() => el.remove(), 900); }, 3600); }
/* ================= HUD ================= */
const COL = s => s.team === 0 ? '#e2c46a' : '#d0573f';
const others = () => SHIPS.filter(s => s !== P);
const short = s => (s.tagName || s.Name).replace(/^The /, '');
let built = false; // built on first use: hud.ts loads before ship.ts in the module cycle
const ORDER_WORDS = { target: 'your target', free: 'at will', follow: 'following' };
const ORDER_SHORT = { target: 'your target', free: 'at will', follow: 'follow' };
const ORDER_ICON = { // crosshair, burst, wake
  target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/></svg>',
  free: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v6M12 15v6M3 12h6M15 12h6M6 6l3.5 3.5M14.5 14.5L18 18M18 6l-3.5 3.5M9.5 14.5L6 18"/></svg>',
  follow: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18c4-1 6-5 8-9s4-5 8-5"/><path d="M15 3h5v5"/></svg>' };
function build() { built = true; const g = $('dots'), ns = 'http://www.w3.org/2000/svg';
  // a dot on the compass for each other ship
  for (const s of others()) { const d = document.createElementNS(ns, 'g'), c = document.createElementNS(ns, 'circle');
    c.setAttribute('cy', '-52'); c.setAttribute('r', '4'); c.setAttribute('fill', COL(s)); d.append(c); g.append(d); s.dot = d; }
  // a tag over every ship: her name, then hull (thick bar) with rigging and crew (thin bars) under it
  for (const s of SHIPS) { const el = document.createElement('div');
    el.className = 'tag ' + (s === P ? 'me' : s.team ? 'foe' : 'friend');
    el.innerHTML = `<b class="nm">${short(s)}</b><span class="hp"><i title="Hull"><s></s></i><i title="Rigging"><s></s></i><i title="Crew"><s></s></i></span><span class="sub"></span>`;
    if (s.team) { el.title = 'Make her your target (or, with allies selected, send them to attack her)'; el.addEventListener('click', () => { if (board) return; if (hasSelection()) orderAttack(s); else setTarget(s); }); }
    else if (s !== P) { el.title = 'Select her to give orders (shift-click to add)'; el.addEventListener('click', e => { if (!board) clickAlly(s, e.shiftKey); }); }
    $('tags').append(el); s.tag = el; s.tagBars = el.querySelectorAll('.hp s'); s.tagSub = el.querySelector('.sub'); s.tagHull = s.hull; } }

// where the tags go: over the masthead, in screen pixels; run after each frame is drawn
const _p = new V3(), _o = new V3();
let sized = '', cw = 1, ch = 1;
export function updateTags() { if (!built) build();
  const cam = scene.activeCamera; if (!cam) return;
  const w = engine.getRenderWidth(), h = engine.getRenderHeight();
  // (the canvas's size on the page, asked for only when it may have changed: asking makes the browser lay the page out again)
  if (sized !== w + 'x' + h + 'x' + innerWidth + 'x' + innerHeight) { sized = w + 'x' + h + 'x' + innerWidth + 'x' + innerHeight; cw = canvas.clientWidth; ch = canvas.clientHeight; }
  const vp = cam.viewport.toGlobal(w, h), m = scene.getTransformMatrix(), cp = cam.globalPosition;
  for (const s of SHIPS) { const el = s.tag;
    if (s.gone || (s === P && view === 1) || board) { el.style.display = 'none'; continue; }
    s.tagH ||= tagHeight(s);
    B.Vector3.TransformCoordinatesFromFloatsToRef(0, s.tagH, s.C.tagZ, s.root.getWorldMatrix(), _o);
    B.Vector3.ProjectToRef(_o, B.Matrix.IdentityReadOnly, m, vp, _p);
    const d = B.Vector3.Distance(_o, cp);
    if (_p.z < 0 || _p.z > 1 || d > 2600) { el.style.display = 'none'; continue; }
    const k = Math.max(.7, Math.min(1, 1.1 - d / 1600)), x = _p.x * cw / w, y = _p.y * ch / h;
    el.style.display = ''; el.style.opacity = d > 1900 ? (2600 - d) / 700 : '';
    placed.push({ el, x, y, k, d }); }
  // nearer ships keep their place; a farther tag that would overlap one is lifted above it
  placed.sort((a, b) => a.d - b.d);
  for (let i = 0; i < placed.length; i++) { const t = placed[i];
    for (let j = 0; j < i; j++) { const o = placed[j]; if (Math.abs(t.x - o.x) < 80 * Math.max(t.k, o.k) && Math.abs(t.y - o.y) < 32 * Math.max(t.k, o.k)) t.y = o.y - 34 * o.k; }
    t.el.style.transform = `translate(${t.x}px,${t.y}px) translate(-50%,-100%) translateY(-10px) scale(${t.k})`; }
  placed.length = 0; }
const placed = [];
// height of the masthead pennant above the waterline, from the dressed model (or the placeholder)
function tagHeight(s) { let top = 0; s.root.computeWorldMatrix(true);
  const inv = s.root.getWorldMatrix().clone().invert();
  for (const m of s.root.getChildMeshes(false)) { if (!m.isEnabled() || !m.getTotalVertices()) continue; m.computeWorldMatrix(true);
    const b = m.getBoundingInfo().boundingBox; for (const v of b.vectorsWorld) top = Math.max(top, B.Vector3.TransformCoordinates(v, inv).y); }
  return Math.min(Math.max(34, (s.C.flagY || 0) + 2), Math.max(12, top)) + 1.5; }   // (a great ship's masthead stands higher)

// what the tags say: refreshed with the rest of the HUD a few times a second
function updateTagText() {
  for (const s of SHIPS) { const el = s.tag, out = !fighting(s), [h, r, c] = s.tagBars;
    el.classList.toggle('on', s === E && !s.gone); el.classList.toggle('out', out && s !== P);
    h.style.width = Math.max(0, s.hull) + '%'; r.style.width = Math.max(0, s.rig) + '%'; c.style.width = Math.max(0, s.crew / s.crew0 * 100) + '%';
    if (s.hull < s.tagHull - .5) { el.classList.add('hit'); clearTimeout(s.tagT); s.tagT = setTimeout(() => el.classList.remove('hit'), 500); }
    s.tagHull = s.hull;
    const dist = Math.round(Math.hypot(s.x - P.x, s.z - P.z));
    s.tagSub.textContent = s.sinking ? 'sinking' : s.struck ? 'struck' : s === P ? (s.holes ? `leaking ${Math.round(s.flood)}%` : '')
      : s === E ? dist + ' m' : s.team === P.team ? cmdText(s) : '';
    s.tagSub.classList.toggle('bad', s === P && s.holes > 0); }
  for (const s of others()) { const dx = s.x - P.x, dz = s.z - P.z;
    s.dot.setAttribute('transform', `rotate(${Math.atan2(dx, dz) / D2R})`); s.dot.style.opacity = s === E || s.gone ? 0 : fighting(s) ? .9 : .35; }
  if ($('orderb').dataset.o !== P2.order) { const b = $('orderb'); b.dataset.o = P2.order;
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V3l12 4-12 4"/></svg>${ORDER_ICON[P2.order]}<span>${ORDER_SHORT[P2.order]}</span><kbd>C</kbd>`;
    b.title = `The Swallow's orders: ${ORDER_WORDS[P2.order]} · C or click to change`; }
}
export const updateFleet = updateTagText;
export const pct = (id, v) => { const el = $(id); el.style.width = Math.max(0, Math.min(100, v)) + '%'; };
const ARC = 138.2; // ring circumference, 2 pi 22
const side_ = i => i ? 1 : -1;
/** A broadside's guns, for the console: how many, and what they throw (the 74's 14 x 32-pdr, 14 x 18-pdr, 9 x 9-pdr). */
const batteries = [];
function battery(i) { if (batteries[i]) return batteries[i];
  const guns = P.guns.filter(g => g.side === side_(i)), by = new Map();
  for (const g of guns) if (g.lb) by.set(g.lb, (by.get(g.lb) || 0) + 1);
  const text = by.size ? [...by].sort((a, b) => b[0] - a[0]).map(([lb, k]) => `${k} × ${lb}-pdr`).join(', ') : `${guns.length} guns`;
  return (batteries[i] = { n: guns.length, text }); }
export function updateHud(off, lee) {
  if (!built) build();
  updateBoardHud(); updateTagText(); if (shownShot !== P.ammo) showShot(P.ammo, false);
  const deg = Math.round(((P.hdg / D2R) % 360 + 360) % 360);
  $('spd').textContent = (P.spd / .5144).toFixed(1) + ' kn';
  $('hdg').textContent = deg + '° ' + COMPASS[Math.round(deg / 22.5) % 16];
  $('pos').textContent = ptName(off) + (P.sail < 2 ? ' · ' + SAILS[P.sail].name.toLowerCase() : '');
  $('shipArrow').setAttribute('transform', `rotate(${deg})`); $('windArrow').setAttribute('transform', `rotate(${(wf / D2R + 360) % 360})`);
  const dx = E.x - P.x, dz = E.z - P.z;
  $('foeDot').setAttribute('transform', `rotate(${Math.atan2(dx, dz) / D2R})`); $('foeDot').style.opacity = E.gone ? 0 : 1;
  // broadsides: a brass ring fills as the guns are loaded; the loaded shot shows in the middle when ready
  for (const [i, side, arc, lab, ic] of [[0, 'sideP', 'lp', 'tp', 'ip'], [1, 'sideS', 'ls', 'ts', 'is']]) { const ready = P.load[i] >= 1;
    $(arc).style.strokeDashoffset = ARC * (1 - Math.min(1, P.load[i])); $(side).classList.toggle('ready', ready);
    $(ic).setAttribute('href', '#i-' + (ready ? P.loaded[i] : P.ammo));
    // while a broadside ripples down her side (a great ship's 30-odd guns take 8-10 s) the ring counts the guns gone off
    const left = P.pending.reduce((n, pd) => n + (pd.g.side === side_(i) ? 1 : 0), 0), n = battery(i).n;
    const l = $(lab); l.textContent = ready ? '' : left ? `${n - left}/${n}` : Math.round(P.load[i] * 100) + '%'; $(side).classList.toggle('first', !!P.first[i]);
    $(side).title = (i ? 'Starboard' : 'Port') + ' broadside · ' + (i ? 'L' : 'J') + ' · ' + battery(i).text + (ready ? ` · ${AMMO[P.loaded[i]].name.toLowerCase()} shot loaded` : '') + (P.first[i] ? ' · first broadside, loaded with care: it flies truer' : ''); }
  { const sd = E.gone ? 1 : (wrap(Math.atan2(E.x - P.x, E.z - P.z) - P.hdg) > 0 ? 1 : -1), si = sd < 0 ? 0 : 1, rate = P.tiltRate[si], dev = P.tilt[si] - P.tiltAvg[si];
    $('rollind').innerHTML = `<b class="${rate >= 0 ? 'up' : 'dn'}">${rate >= 0 ? '▲' : '▼'}</b> ${dev >= 0 ? '+' : ''}${dev.toFixed(1)}°`; $('rollind').title = `${sd < 0 ? 'Port' : 'Starboard'} deck is ${rate >= 0 ? 'rising: shot goes higher' : 'falling: shot goes lower'}`; }
  $('elev').innerHTML = `<i class="ico-elev"></i><b>${P.elev >= 0 ? '+' : ''}${P.elev.toFixed(1)}°</b>`; $('elev').title = 'Gun elevation above the horizon; your gun captains allow for the heel';
}
/** Show the shot to load next on the console (called when it changes). */
let shownShot = null;
export function showShot(k, flip = true) { shownShot = k;
  $('shoti').setAttribute('href', '#i-' + k); $('shotn').textContent = AMMO[k].name + (k === 'double' ? ' shot' : k === 'grape' ? 'shot' : ' shot');
  if (flip) { const b = $('shotb'); b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip'); } }

export let helpOn = true;
export const setHelp = on => { helpOn = on; $('help').hidden = !on; $('helpb').setAttribute('aria-pressed', on); };
$('helpb').addEventListener('click', () => setHelp(!helpOn)); setTimeout(() => { if (helpOn) setHelp(false); }, 12000);
