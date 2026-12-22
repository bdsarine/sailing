// @ts-nocheck
// A Spanish port on the battle's horizon, and the way from the sea battle into the raid ashore.
// Every battle (but the boarding test) has the port of San José somewhere off to one side, away from the Spaniards:
// the raid map itself, seen whole from the sea (game/isle: the raid's own ground, coast, town, forts and plants), with its
// town round the bay, the castle and the east fort on the headlands either side. Stand in toward her harbour (the bay's mouth):
// inside RAID_RANGE of it the camera swings in over the town, the screen goes dark and the raid ashore opens with your
// ship standing in from the sea, the boats towing astern and the landing party on deck (land/boats.ts
// startAboard). The battle waits where it was while you raid. When the boats are back (or you give up the raid) you
// are at sea again, standing out from the harbour, with whatever the raid cost you and brought in.
import { $, B, V3, C3, D2R, scene, engine } from './core';
import { P, SHIPS, syncShipPose } from './ship';
import { say } from './hud';
import { camTarget, cam, view, setView } from './camera';
import { pointName, sunDir } from './world';
import { mode, setMode, campaignFight } from './game';
import { camp, save } from '../campaign/state';
import { resetWakes } from './wakes';
import { ISLE, baked } from '../land/kit/island';
import { drawIslandSliced } from './isle';
import { warm } from '../render/warm';
import { whenIsle, ISLE_PREP } from './isle/prepare';

/** Within this many metres of the harbour mouth, the raid begins. */
export const RAID_RANGE = 420;
/** The port: its middle (C), the way her harbour faces (f, toward the sea she was sighted from), the harbour (H). */
export const PORT = { name: 'San José', on: false, x: 0, z: 0, fx: 0, fz: 1, hx: 0, hz: 0, raided: false, warned: 0, lock: null, root: null };
let hooks = { land: null };
/** main.ts hands over the raid's entry (land/land.ts start), so this module does not import the land code itself. */
export function portHooks(h) { Object.assign(hooks, h); }

/* ---------- the island: the raid map itself, placed and turned on the battle's sea ---------- */
// The port you see from the sea is the town you land in: the raid map (land/terrain.ts), closed into an island by
// land/kit/island.ts, drawn with the raid's own kit (photo ground, plastered and tiled town, star forts, cliffs and surf).
// Its own frame: x east, z south, the sea to the north; the harbour (where you stand in) is the bay's mouth, between the
// reefs. In the battle the map is turned so that its sea side faces f and its harbour lies at H.
/** The harbour in the map's own frame: the deep channel through the reef across the bay's mouth. */
const HARBOUR = { x: -25, z: -515 };
/** The island's middle in the map's frame, and a radius that takes in all of it. */
const MIDDLE = { x: -20, z: 130 }, REACH = 900;
let TH = 0, CT = 1, ST = 0, TX = 0, TZ = 0;   // the map's turn and the world place of its origin
/** World point -> the map's frame. */
export function toMap(x, z) { const dx = x - TX, dz = z - TZ; return { x: dx * CT - dz * ST, z: dx * ST + dz * CT }; }
/** The map's frame -> world. */
export function fromMap(x, z) { return { x: x * CT + z * ST + TX, z: -x * ST + z * CT + TZ }; }
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
/** Ground height (m above the sea) at a world point. */
export function islandH(x, z) { const q = toMap(x, z); return ISLE.hAt(q.x, q.z); }
/** Signed distance to the island's shore at a world point (+ on land). */
export function islandD(x, z) { const q = toMap(x, z); return ISLE.coastD(q.x, q.z); }
/** Put the map down with its harbour at world (hx, hz), facing the way (fx, fz). */
function setFrame(hx, hz, fx, fz) {
  PORT.fx = fx; PORT.fz = fz; TH = Math.atan2(-fx, -fz); CT = Math.cos(TH); ST = Math.sin(TH);
  TX = 0; TZ = 0; const h = fromMap(HARBOUR.x, HARBOUR.z); TX = hx - h.x; TZ = hz - h.z;
  PORT.hx = hx; PORT.hz = hz; const m = fromMap(MIDDLE.x, MIDDLE.z); PORT.x = m.x; PORT.z = m.z; }

/* ---------- placing it ---------- */
/** A fresh port for a new battle: off to one side, away from where the Spaniards were sighted, with nobody's starting
 *  place on the island or in her shoal water. With ?port in the address she lies dead ahead of you, close: for trying
 *  the raid quickly. */
export function placePort(enemyBrg, ph) {
  PORT.raided = false; PORT.warned = 0; PORT.lock = null; PORT.on = true;
  const near = /[?&]port\b/.test(location.search);
  const clear = s => seaD(s.o.x, s.o.z) < -160;
  for (let k = 0; k < 40; k++) {
    let brg, D;
    if (near) { brg = ph; D = 720; }
    else { brg = enemyBrg + Math.PI + (Math.random() < .5 ? -1 : 1) * (.55 + Math.random() * .7); D = 1250 + Math.random() * 350 + k * 25; }
    const hx = Math.sin(brg) * D, hz = Math.cos(brg) * D, L = Math.hypot(hx, hz);
    setFrame(hx, hz, -hx / L, -hz / L);
    if (near) { // move anyone who would start on her or in her shoals out into the sea, along the way she faces
      for (const s of SHIPS) { if (s === P) continue; let n = 0; while (!clear(s) && n++ < 60) { s.o.x += PORT.fx * 25; s.o.z += PORT.fz * 25; } }
      break; }
    if (SHIPS.every(clear)) break; }
  build();
}
/** islandD, but while the back country's ground is still being baked in the worker (isle/prepare.ts), the distance to
 *  the island's shoreline itself (ISLE.RING) rather than baking it here: near enough for placing a battle round her. */
function seaD(x, z) {
  if (baked() || globalThis.__HEADLESS) return islandD(x, z);   // (the lab bakes it here, as it always did)
  const q = toMap(x, z), R = ISLE.RING; let d = 1e9, inside = false;
  for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[j], b = R[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t)); if ((a.z > q.z) !== (b.z > q.z) && q.x < (b.x - a.x) * (q.z - a.z) / (b.z - a.z) + a.x) inside = !inside; }
  return inside ? d : -d; }
/** No port (the boarding test). */
export function hidePort() { PORT.on = false; if (node) node.setEnabled(false); if (tag) tag.hidden = true; }

/* ---------- drawing it ---------- */
// Built once, in the map's own frame under one node, the first time a battle has a port (the page's first battle is placed
// as it loads): the heavy data is worked out in a worker (isle/prepare.ts) and the meshes made from it one part at a time
// with frames drawn between, the node kept switched off until the last part is made and its shaders are compiled, so the
// island comes up whole on the horizon a few seconds later (1.2 km off and more, in the haze). Each battle after that
// only moves and turns the node. PORT.root is set once the island is there. The headless lab (globalThis.__HEADLESS)
// draws nothing: it needs only the island's ground (ISLE), for ground() below.
let isle = null, node = null, asked = false;
function build() {
  if (!node) node = new B.TransformNode('port', scene);
  place();
  if (asked || globalThis.__HEADLESS) return;
  asked = true; const t0 = performance.now();
  whenIsle(pre => drawIslandSliced(node, pre, I => {
    isle = I; PORT.buildMs = I.ms; PORT.buildMsBy = I.msBy;
    PORT.prep = { ...ISLE_PREP, jobs: { ...ISLE_PREP.jobs }, readyMs: 0, worker: !!pre };
    compile(I.meshes, () => { PORT.root = node; PORT.prep.readyMs = Math.round(performance.now() - t0); place(); warmIsle(I.meshes); }); }));
}
/** Get everything of hers ready to draw, her near details too, which used to stall the game as each came into view: a few
 *  meshes at a time, so it is spread thinly over the first seconds she stands on the horizon. */
async function warmIsle(meshes) {
  const all = [...new Set(meshes.flatMap(m => m ? [m, ...m.getChildMeshes(false)] : []))].filter(m => m.material && m.getTotalVertices());
  while ($('load')) await new Promise(r => setTimeout(r, 300));   // (the loading screen has enough to do without her)
  for (let i = 0; i < all.length; i += 3) await warm(all.slice(i, i + 3));
}
/** Compile every material the island draws with before it shows (so its first frame doesn't stall on them); done() when
 *  they are ready, or after a few seconds whatever happens. */
function compile(meshes, done) {
  let left = 1, fired = false; const end = () => { if (!fired && --left <= 0) { fired = true; done(); } };
  const seen = new Set();
  for (const m of meshes) { const mt = m.material; if (!mt || !mt.forceCompilationAsync) continue; const k = mt.uniqueId + (m.hasThinInstances ? 'i' : '');
    if (seen.has(k)) continue; seen.add(k); left++;
    mt.forceCompilationAsync(m, { useInstances: !!m.hasThinInstances }).then(end, end); }
  setTimeout(() => { left = 0; end(); }, 6000);
  end();
}
/** Put the node where this battle's port is (and show it, once the island is built). */
function place() {
  const root = node; root.setEnabled(PORT.on && !!PORT.root);
  root.position.set(TX, 0, TZ); root.rotation.set(0, TH, 0);
  root.computeWorldMatrix(true);
  // (children hung under other children too: anything a part parents to its own meshes)
  for (const m of root.getChildMeshes(false)) { m.unfreezeWorldMatrix(); m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
}
/* ---------- each step of the battle ---------- */
let tag = null, fade = null, wasView = 0;
function tagEl() { if (tag) return tag; tag = document.createElement('div'); tag.id = 'porttag';
  Object.assign(tag.style, { position: 'fixed', left: '0', top: '0', transform: 'translate(-50%,-100%)', pointerEvents: 'none', font: '600 13px/1.25 Georgia, serif', color: '#f3e6c4',
    textShadow: '0 1px 3px #000, 0 0 8px rgba(0,0,0,.6)', textAlign: 'center', whiteSpace: 'nowrap', zIndex: 4 });
  document.body.append(tag); return tag; }
function fadeEl() { if (fade) return fade; fade = document.createElement('div'); fade.id = 'seafade';
  Object.assign(fade.style, { position: 'fixed', inset: '0', background: '#05080c', opacity: '0', transition: 'opacity .9s ease', pointerEvents: 'none', zIndex: 60,
    display: 'flex', alignItems: 'center', justifyContent: 'center', font: 'italic 22px Georgia, serif', color: '#e9dcb8', letterSpacing: '.04em' });
  document.body.append(fade); return fade; }
/** Show or hide the port's label (hidden whenever the battle is not on screen). */
export function portTag(on) { if (tag) tag.hidden = !on; }
export function setFade(on, text = '') { const f = fadeEl(); f.textContent = text; f.style.pointerEvents = on ? 'auto' : 'none'; f.style.opacity = on ? '1' : '0'; }
/** How far the harbour is (metres) from where you are, and which way. */
export const harbourDist = () => Math.hypot(P.x - PORT.hx, P.z - PORT.hz);
const _p = new V3(), _o = new V3();
/** The port's label over her harbour, with the distance; and the raid's trigger. Called every battle step from main.ts. */
export function stepPort(dt, ctx) {
  if (!PORT.on) { if (tag) tag.hidden = true; return; }
  for (const s of SHIPS) ground(s);
  if (isle && mode === 'battle') isle.update(performance.now() / 1000, scene.activeCamera);   // the surf rolling in, the swash on the sand, the trees in the wind
  const d = harbourDist();
  const el = tagEl(); el.hidden = mode !== 'battle'; PORT.d = d;
  if (PORT.lock) { lockStep(dt); return; }
  if (PORT.raided || ctx.ended || ctx.board || P.sinking || P.struck || P.gone) return;
  if (d < 1250 && PORT.warned < 1) { PORT.warned = 1; say(`${PORT.name} is ${(d / 1000).toFixed(1)} km off. Stand in within ${RAID_RANGE} m of her harbour and the boats go away.`); }
  if (d < RAID_RANGE) beginLock();
}
/** Her label over the harbour, with the distance: placed after each frame is drawn, with that frame's camera. */
function placeTag() {
  const el = tag, d = PORT.d || harbourDist(); if (!el || el.hidden || !PORT.on) return;
  { _p.set(PORT.hx, 34, PORT.hz); const vp = scene.activeCamera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    const s = V3.Project(_p, B.Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp), k = engine.getHardwareScalingLevel();
    const fw = scene.activeCamera.getDirection(B.Axis.Z); _o.copyFrom(_p).subtractInPlace(scene.activeCamera.globalPosition);
    if (V3.Dot(fw, _o) < 0 || s.z > 1) el.style.display = 'none';
    else { el.style.display = ''; el.style.left = s.x * k + 'px'; el.style.top = s.y * k + 'px';
      el.innerHTML = `${PORT.name}${PORT.raided ? ' <i style="font-weight:400">(sacked)</i>' : ''}<br><span style="font-weight:400;font-size:12px;opacity:.85">${d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m'}${!PORT.raided && d < 1400 ? ' · raid inside ' + RAID_RANGE + ' m' : ''}</span>`; } }
}
scene.onAfterRenderObservable.add(() => { if (mode === 'battle') try { placeTag(); } catch (e) { /* a label is not worth a broken frame */ } });
/** Keep every ship off the island and out of her shoal water: a ship that stands in too close is pushed back out the
 *  way the shore faces, losing her way. */
function ground(s) {
  if (s.gone) return; if (Math.hypot(s.x - PORT.x, s.z - PORT.z) > REACH + 200) return;
  const clear = (x, z) => islandD(x, z) < -(14 + (s.C.BEAM || 3)) && islandH(x, z) < -3.2;
  if (clear(s.x, s.z)) return;
  for (let n = 0; n < 30 && !clear(s.x, s.z); n++) { const e = 3, gx = islandD(s.x + e, s.z) - islandD(s.x - e, s.z), gz = islandD(s.x, s.z + e) - islandD(s.x, s.z - e), g = Math.hypot(gx, gz) || 1;
    s.x -= gx / g * 2; s.z -= gz / g * 2; }
  s.spd *= .9; syncShipPose(s);
  if (s === P && performance.now() - (ground.t || 0) > 6000) { ground.t = performance.now(); say('Shoal water under her forefoot! Bear away.', true); }
}

/* ---------- into the raid, and back ---------- */
function beginLock() {
  PORT.lock = { t: 0, handed: false }; wasView = view; if (view !== 3) setView(3);
  say(`Standing in for ${PORT.name}. Clear away the boats!`);
}
function lockStep(dt) {
  const L = PORT.lock; L.t += dt;
  // the camera swings round from the sea and in over the harbour and the town
  const mx = (P.x + PORT.hx) / 2, mz = (P.z + PORT.hz) / 2, k = Math.min(1, dt * 1.4);
  camTarget.position.x += (mx - camTarget.position.x) * k; camTarget.position.z += (mz - camTarget.position.z) * k; camTarget.position.y += (12 - camTarget.position.y) * k;
  const want = Math.atan2(PORT.fz, PORT.fx) + .45;
  cam.alpha += wrapA(want - cam.alpha) * k; cam.beta += (1.2 - cam.beta) * k; cam.radius += (300 - cam.radius) * k;
  if (L.t > 2 && !L.faded) { L.faded = true; setFade(true, 'The boats go away for ' + PORT.name + '…'); }
  if (L.t > 3 && !L.handed) { L.handed = true; enterRaid(); }
}
function enterRaid() {
  if (!hooks.land) { PORT.lock = null; setFade(false); return; }
  // The landing party depends on her surviving crew. Only losses are debited on return.
  try { hooks.land({ sea: { port: PORT.name, ship: P.Name, cls: P.C.kind, crew: P.crew, onReturn: backToSea, onReady: () => setFade(false) } }); }
  catch (e) { console.error(e); PORT.lock = null; setMode('battle'); setFade(false); return; }
}
/** The raid is over: back at sea, standing out from the harbour, with what it cost and brought. */
function backToSea(r) {
  setFade(true, 'Back aboard…');
  setTimeout(() => {
    setMode('battle'); PORT.lock = null; PORT.raided = true;
    // she stands out from the harbour, clear of the shoals, heading for the open sea
    const w = fromMap(HARBOUR.x, HARBOUR.z - RAID_RANGE - 80); P.x = w.x; P.z = w.z; P.hdg = Math.atan2(PORT.fx, PORT.fz); P.spd = Math.min(P.spd || 0, 3);
    syncShipPose(P);
    const lost = r ? r.dead + r.left : 0; P.crew = Math.max(1, P.crew - lost);
    if (r && campaignFight) { camp.gold = (camp.gold || 0) + r.banked; save(); }
    resetWakes(); setView(wasView === 3 ? 3 : wasView); camTarget.position.set(P.x, 9, P.z);
    setFade(false);
    if (r) say(r.banked ? `The boats are back from ${PORT.name} with ${Math.round(r.banked).toLocaleString('en')} pieces of eight.${lost ? ` ${lost} men lost.` : ''}` : `The boats are back from ${PORT.name} with nothing.${lost ? ` ${lost} men lost.` : ''}`, !r.banked);
  }, 400);
}
/** For tests and the dev console: put her just outside the harbour, standing in. */
export function nearHarbour(dist = RAID_RANGE + 60) { const w = fromMap(HARBOUR.x, HARBOUR.z - dist); P.x = w.x; P.z = w.z; P.hdg = Math.atan2(-PORT.fx, -PORT.fz); }
export const portInfo = () => ({ ...PORT, root: undefined, lock: PORT.lock && { ...PORT.lock }, dist: harbourDist(), bearing: pointName(Math.atan2(PORT.hx - P.x, PORT.hz - P.z)) });
