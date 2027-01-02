// @ts-nocheck
// A Spanish port on the battle's horizon, and the way from the sea battle into the raid ashore.
// Every battle (but the boarding test) has the port of San José somewhere off to one side, away from the Spaniards:
// the raid map itself, seen whole from the sea (game/isle: the raid's own ground, coast, town, forts and plants), with its
// town round the bay, the castle and the east fort on the headlands either side. Stand in toward her harbour (the bay's
// mouth) and inside RAID_RANGE of it you may anchor off the town (the button, or N): the camera comes in over your ship,
// that picture is held and dissolves into the raid's own (passage.ts), which starts with the same ship in the same place,
// under the same sky, seen from the same spot (land/land.ts), and she stands in to her anchorage from there. The battle
// goes on meanwhile, undrawn (stepAshore): your ship is where the raid has her, the others fight on or watch her, and may
// come in after her. When the boats are back the way out is the same again, from where she lies.
import { PHONE, letGo } from '../render/device';
import { $, B, V3, C3, D2R, scene, engine } from './core';
import { P, SHIPS, syncShipPose } from './ship';
import { say, updateHud } from './hud';
import { ASHORE, raidStyle } from './ashore';
import { hAt as bayH } from '../land/terrain';
import { DRAUGHT } from '../land/vessel';
import { stepLightning } from './lightning';
import { W as SKYW } from './weather';
import { hold, dissolve, through, crept } from './passage';
import { fighting, foesOf } from './ship';
import { clearBursts } from './fx';
import { camTarget, cam, view, setView, sizeK } from './camera';
import { pointName, sunDir, wf, shelterSea } from './world';
import { jollyTex } from './materials';
import { SHORE, shoreMap, swellAt } from '../land/shelter';
import { mode, setMode, campaignFight } from './game';
import { camp, save } from '../campaign/state';
import { resetWakes } from './wakes';
import { ISLE, baked } from '../land/kit/island';
import { drawIslandSliced } from './isle';
import { warm } from '../render/warm';
import { outerOf } from './isle/outer';
import { whenIsle, whenLand, freeIsle, ISLE_PREP } from './isle/prepare';

/** Within this many metres of the harbour mouth, you may anchor and raid the town. */
export const RAID_RANGE = 560;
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
export function hidePort() { PORT.on = false; shelterSea(null); if (btn) btn.hidden = true; if (node) node.setEnabled(false); if (tag) tag.hidden = true; }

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
    freeIsle(); isle = I; PORT.buildMs = I.ms; PORT.buildMsBy = I.msBy;
    PORT.prep = { ...ISLE_PREP, jobs: { ...ISLE_PREP.jobs }, readyMs: 0, worker: !!pre };
    compile(I.meshes, () => { PORT.root = node; PORT.prep.readyMs = Math.round(performance.now() - t0); place(); warmIsle(I.meshes); }); }));
}
/** Get everything of hers ready to draw, her near details too, which used to stall the game as each came into view: a few
 *  meshes at a time, so it is spread thinly over the first seconds she stands on the horizon. */
async function warmIsle(meshes) {
  await outerOf(meshes);
  const all = [...new Set(meshes.flatMap(m => m ? [m, ...m.getChildMeshes(false)] : []))].filter(m => m.material && m.getTotalVertices());
  while ($('load') || document.body.classList.contains('making')) await new Promise(r => setTimeout(r, 300));   // (the loading screen has enough to do without her)
  for (let i = 0; i < all.length; i += 3) await warm(all.slice(i, i + 3));
  PORT.warmed = true;
  if (PHONE) letGo(all);   // (drawn from the graphics card's copy; nothing asks for ours again)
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
  if (PORT.on) { shelterSea(null); whenLand(() => { if (PORT.on) shelterSea({ rect: SHORE, px: shoreMap, at: swellAt }, TH, TX, TZ); }); }   // (open sea until the ground is here: no battle starts before, main.ts)
  root.computeWorldMatrix(true);
  // (children hung under other children too: anything a part parents to its own meshes)
  for (const m of root.getChildMeshes(false)) { m.unfreezeWorldMatrix(); m.computeWorldMatrix(true); m.freezeWorldMatrix(); }
}
/* ---------- each step of the battle ---------- */
let tag = null, wasView = 0;
function tagEl() { if (tag) return tag; tag = document.createElement('div'); tag.id = 'porttag';
  Object.assign(tag.style, { position: 'fixed', left: '0', top: '0', transform: 'translate(-50%,-100%)', pointerEvents: 'none', font: '600 13px/1.25 Georgia, serif', color: '#f3e6c4',
    textShadow: '0 1px 3px #000, 0 0 8px rgba(0,0,0,.6)', textAlign: 'center', whiteSpace: 'nowrap', zIndex: 4 });
  document.body.append(tag); return tag; }
/** Show or hide the port's label (hidden whenever the battle is not on screen). */
export function portTag(on) { if (tag) tag.hidden = !on; }
/** The way in: a button at the foot of the screen, shown while she is near enough. */
let btn = null;
function button() { if (btn) return btn; btn = document.createElement('button'); btn.id = 'landing'; btn.type = 'button'; btn.className = 'hud'; btn.hidden = true;
  btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><path d="M12 7v13M8 10h8M4.5 13.5C5 18 8 20 12 20s7-2 7.5-6.5"/></svg>Anchor off ${PORT.name} <kbd>N</kbd>`;
  btn.title = 'Stand in to the anchorage and land the boats · N'; btn.addEventListener('click', () => goIn()); document.body.append(btn); return btn; }
addEventListener('keydown', e => { if (e.code === 'KeyN' && !e.repeat && btn && !btn.hidden && mode === 'battle') goIn(); });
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
  const can = !PORT.lock && !PORT.raided && !ctx.ended && !ctx.board && !P.sinking && !P.struck && !P.gone && !!hooks.land;
  if (can && d < RAID_RANGE || btn) button().hidden = !(can && mode === 'battle' && (d < RAID_RANGE || !btn.hidden && d < RAID_RANGE + 60));
  if (PORT.lock) { lockStep(dt); return; }
  if (!can) return;
  if (d < 1250 && PORT.warned < 1) { PORT.warned = 1; say(`${PORT.name} is ${(d / 1000).toFixed(1)} km off. Stand in for her harbour to raid the town.`); }
  if (d < RAID_RANGE && PORT.warned < 2) { PORT.warned = 2; say(`We are off ${PORT.name}. Give the word to anchor and land the boats.`); }
}
/** Her label over the harbour, with the distance: placed after each frame is drawn, with that frame's camera. */
function placeTag() {
  const el = tag, d = PORT.d || harbourDist(); if (!el || el.hidden || !PORT.on) return;
  { _p.set(PORT.hx, 34, PORT.hz); const vp = scene.activeCamera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
    const s = V3.Project(_p, B.Matrix.IdentityReadOnly, scene.getTransformMatrix(), vp), k = engine.getHardwareScalingLevel();
    const fw = scene.activeCamera.getDirection(B.Axis.Z); _o.copyFrom(_p).subtractInPlace(scene.activeCamera.globalPosition);
    if (V3.Dot(fw, _o) < 0 || s.z > 1) el.style.display = 'none';
    else { el.style.display = ''; el.style.left = s.x * k + 'px'; el.style.top = s.y * k + 'px';
      el.innerHTML = `${PORT.name}${PORT.raided ? ' <i style="font-weight:400">(sacked)</i>' : ''}<br><span style="font-weight:400;font-size:12px;opacity:.85">${d > 950 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 10) * 10 + ' m'}</span>`; } }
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
/** The word is given: the camera comes in over her, looking past her at the town. */
export function goIn() { if (PORT.lock || PORT.raided || !hooks.land) return;
  ASHORE.helm = raidStyle() === 'captain'; PORT.lock = { t: 0, handed: false, own: ASHORE.helm }; ASHORE.going = true; if (btn) btn.hidden = true; wasView = view; if (view !== 3) setView(3);
  say(ASHORE.helm ? `Standing in for ${PORT.name}. She is yours to sail, Captain.` : `Standing in for ${PORT.name}. Clear away the boats!`); }
const ease = x => x * x * (3 - 2 * x);
function lockStep(dt) {
  const L = PORT.lock; if (L.handed) return; L.t += dt;
  // at your own helm: your own view of her too, only no lower or further off than the raid's may be (land/ui.ts)
  if (L.own) { L.from ??= [cam.beta, cam.radius]; const k = ease(Math.min(1, L.t / 1.8)), b1 = Math.min(L.from[0], 1.2), r1 = Math.max(70, Math.min(L.from[1], 330 * Math.sqrt(sizeK(P.C))));
    if (L.t < 1.85) { cam.beta = L.from[0] + (b1 - L.from[0]) * k; cam.radius = L.from[1] + (r1 - L.from[1]) * k; }
    if (L.t > 9 || L.t > 1.9 && hooks.ahead?.(true) !== false) { L.handed = true; hold(enterRaid); } return; }
  // (the free view keeps her in the middle: camera.ts)
  L.from ??= [cam.alpha, cam.beta, cam.radius]; const [a0, b0, r0] = L.from, k = ease(Math.min(1, L.t / 3.2));
  const m = toMap(P.x, P.z), brg = Math.atan2(PORT.x - P.x, PORT.z - P.z), want = Math.atan2(-Math.cos(brg), -Math.sin(brg)) + .3;   // from over her quarter, the town beyond
  cam.alpha = a0 + wrapA(want - a0) * k; cam.beta = b0 + (1.24 - b0) * k; cam.radius = r0 + (120 * Math.sqrt(sizeK(P.C)) - r0) * k;
  if (L.t > 3.3 && (hooks.ahead?.(true) !== false || L.t > 9)) { L.handed = true; hold(enterRaid); }
}
/** Where the battle's camera stands, in the raid's own map (what it looks at is camTarget: a camera locked onto something does not say). */
const camMap = c => { const T = camTarget.position, t = toMap(T.x, T.z); return { x: t.x, y: T.y, z: t.z, alpha: c.alpha + TH, beta: c.beta, radius: c.radius }; };
function enterRaid() {
  // The landing party depends on her surviving crew. Only losses are debited on return.
  try {
    const p = toMap(P.x, P.z);
    ASHORE.on = true; ASHORE.hunter = null; for (const s of SHIPS) s.berth = null; ASHORE.near = null; ASHORE.station = station; ASHORE.told = false;
    { let d = 1e9; for (const f of foesOf(P)) if (fighting(f)) d = Math.min(d, Math.hypot(f.x - P.x, f.z - P.z)); ASHORE.quiet = d < 700 ? 100 : 240; }
    hooks.land({ sea: { black: P.o.flag === jollyTex, port: PORT.name, ship: P.Name, cls: P.C.kind, crew: P.crew, turn: TH, origin: { x: TX, z: TZ }, hull: P.hull, load: [...P.load],
      at: { x: p.x, z: p.z, hdg: P.hdg - TH, spd: P.spd, roll: [P.y, P.pitch, P.heel, P.roll] }, cam: camMap(cam), helm: ASHORE.helm, heave: () => { P.sail = 0; }, fromMap, fov: cam.fov, lens: () => through(cam.fov), lensMode: cam.fovMode, reveal: quick => dissolve(quick ? .7 : 1.6),
      toMap, step: stepAshore, leave: r => backToSea(r), others: () => SHIPS.filter(s => s !== P && !s.gone), show: f => { ASHORE.show = f; }, say: f => { ASHORE.say = f; } } });
  } catch (e) { console.error(e); ASHORE.on = ASHORE.going = ASHORE.helm = false; ASHORE.show = ASHORE.say = null; PORT.lock = null; setMode('battle'); dissolve(.4); }
}
/** How the raid's map lies on this battle's sea. */
export const portFrame = () => ({ turn: TH, origin: { x: TX, z: TZ } });
/** Where a ship with nobody to fight waits while yours lies off the town: a Spaniard out beyond gunshot, across the harbour mouth; a consort just outside it, between; and the way in for the Spaniard who comes for you. */
function station(s) { if (s.team === P.team) { const k = SHIPS.indexOf(s), w = fromMap(HARBOUR.x + (k % 2 ? 110 : -110), HARBOUR.z - 110 - k * 30); return { kind: 'move', x: w.x, z: w.z }; }
  if (s === ASHORE.hunter) { // in through the mouth, and to a berth a hundred metres or so to seaward of you
    const m = toMap(s.x, s.z), p = toMap(P.x, P.z), out = m.z < HARBOUR.z - 70 && p.z > HARBOUR.z - 60, w = out ? fromMap(HARBOUR.x + 15, HARBOUR.z - 45) : fromMap(p.x + (m.x > p.x ? 45 : -45), p.z - 115); return { kind: 'move', x: w.x, z: w.z }; }
  // well off already, in open water: she heaves to where she is (a point to windward might be an hour's beating)
  { const d = Math.hypot(s.x - P.x, s.z - P.z), z = toMap(s.x, s.z).z; if (s.berth && d > 480) return s.berth; s.berth = d > 560 && d < 1500 && z < HARBOUR.z - 90 ? { kind: 'move', x: s.x, z: s.z } : null; if (s.berth) return s.berth; }
  const k = SHIPS.indexOf(s) % 5 - 2, w = fromMap(HARBOUR.x + k * 190, HARBOUR.z - 560 - Math.abs(k) * 60); return { kind: 'move', x: w.x, z: w.z }; }
let hudT = 0, shotAt = 'round';
/** The battle while the raid is on, every frame of it. S: the raid's ship (land/sim.ts W.ship), which is this one. */
function stepAshore(dt, S) {
  if (ASHORE.helm) { sailAshore(dt, S); return; }
  const pin = () => { const w = fromMap(S.x, S.z); P.x = w.x; P.z = w.z; P.hdg = S.hdg + TH; P.spd = S.spd || 0; P.steer = P.rudder = 0; P.sail = S.spd > .3 ? 1 : 0; };
  pin(); P.ammo = S.ammo; P.load[0] = S.load[0]; P.load[1] = S.load[1];
  const had = P.hull; if (S.hull < P.hull) P.hull = S.hull;   // the forts' work
  if (!P.sinking && dt > 0) { const n = Math.max(1, Math.ceil(dt / .05)); for (let i = 0; i < n; i++) hooks.tick(dt / n, null); if ((SKYW.storm || 0) > .2) stepLightning(dt); }
  for (let i = 0; i < 2; i++) if (P.load[i] < S.load[i] - .3) S.load[i] = P.load[i];   // she has fired that side
  S.hull = Math.max(0, Math.min(S.hull, P.hull)); if (P.sinking) S.hull = 0; pin(); syncShipPose(P);
  // her guns' other work: an enemy in reach, on this map (land/sim.ts swings her broadside to him)
  const F = ASHORE.near; S.threat = F && fighting(F) ? toMap(F.x, F.z) : null;
  hunt(dt, S);
  if ((hudT += dt) > .15) { hudT = 0; const rel = wrapA(wf - P.hdg); updateHud(Math.abs(rel) / D2R, rel > 0 ? -1 : 1); }
}
/** The Spaniards watch for a while; then the nearest of them comes in. */
function hunt(dt, S) {
  if (ASHORE.hunter && !fighting(ASHORE.hunter)) { ASHORE.hunter = null; ASHORE.quiet = 150; }
  if (!ASHORE.hunter && !S.sunk) { ASHORE.quiet -= dt;
    const foes = foesOf(P).filter(fighting); { const far = f => Math.hypot(f.x - P.x, f.z - P.z) + (f.C.turn < .6 ? 700 : 0); foes.sort((a, b) => far(a) - far(b)); }   // (a handy ship sooner than a great one)
    if (foes.length && ASHORE.quiet < 40 && !ASHORE.told) { ASHORE.told = true; say(`${foes[0].Name} is getting under way outside. She means to come in.`, true); }
    if (foes.length && ASHORE.quiet <= 0) { ASHORE.hunter = foes[0]; ASHORE.told = false; say(`${foes[0].Name} is standing in for our anchorage!`, true); } }
}
/** At your own helm: she is sailed, fought and hurt here as in any battle, and the raid's ship is wherever this one is. */
function sailAshore(dt, S) {
  if (S.hull < P.hull) P.hull = S.hull;   // the forts' work
  if (dt > 0 && !P.gone) { const n = Math.max(1, Math.ceil(dt / .05)), h = dt / n; for (let i = 0; i < n; i++) { const x = P.x, z = P.z, a = P.hdg; hooks.tick(h, null); keepOff(h, x, z, a); } if ((SKYW.storm || 0) > .2) stepLightning(dt); }
  const m = toMap(P.x, P.z);
  Object.assign(S, { helm: true, x: m.x, z: m.z, hdg: wrapA(P.hdg - TH), spd: P.spd, lean: P.heel * .8 / Math.max(.5, Math.min(6, P.spd)), sail: P.sail, goal: null, legs: null, target: null, threat: null, hull: P.sinking || P.gone ? 0 : Math.min(S.hull, P.hull) });
  S.load[0] = P.load[0]; S.load[1] = P.load[1]; hunt(dt, S);
  if ((hudT += dt) > .12) { hudT = 0; const rel = wrapA(wf - P.hdg); updateHud(Math.abs(rel) / D2R, rel > 0 ? -1 : 1); }
}
/** The bay's own shoals, by how deep she draws: she may not run her middle, bow or stern onto them (or, on them already, any further). She takes the ground softly, and is eased off. */
function keepOff(dt, x0, z0, a0) {
  const C = P.C, k = C.L * .42, lim = -(DRAUGHT[C.kind] || 2.2);
  const high = (x, z, a) => { const p = toMap(x, z), q = toMap(x + Math.sin(a) * k, z + Math.cos(a) * k), r = toMap(x - Math.sin(a) * k, z - Math.cos(a) * k); return Math.max(bayH(p.x, p.z), bayH(q.x, q.z), bayH(r.x, r.z)); };
  const now = high(P.x, P.z, P.hdg); if (now < lim) return; const was = high(x0, z0, a0); if (now <= was + 1e-3 && was >= lim) return;
  if (high(x0, z0, P.hdg) > Math.max(lim, was)) P.hdg = a0; P.x = x0; P.z = z0; P.spd *= Math.max(0, 1 - dt * 1.6);
  const e = 6, h = (x, z) => high(x, z, P.hdg), gx = h(P.x + e, P.z) - h(P.x - e, P.z), gz = h(P.x, P.z + e) - h(P.x, P.z - e), g = Math.hypot(gx, gz); if (g > .01) { P.x -= gx / g * dt * .9; P.z -= gz / g * dt * .9; }
  syncShipPose(P); if (performance.now() - (ground.t || 0) > 7000) { ground.t = performance.now(); say('Shoal water! She touches the ground. Turn her away.', true); }
}
/** The raid is over (its last picture is held: land.ts): at sea again, seen from the same place, with what it cost and brought.
 *  r: the raid's result; c: where its camera stood, and through what lens, in its own map. */
function backToSea({ landed, result: r, cam: c, fov }) {
  ASHORE.steer = null; ASHORE.on = ASHORE.going = ASHORE.helm = false; ASHORE.show = ASHORE.say = null; hooks.letGo?.(); PORT.lock = null; PORT.raided = !!landed; if (tag) tag.hidden = false;
  clearBursts(); resetWakes(); P.sail = P.sail && P.spd > .3 ? P.sail : 0;   // (under way she keeps the canvas she has)
  setView(3); camTarget.position.set(P.x, c.y, P.z);
  cam.alpha = c.alpha - TH; cam.beta = c.beta; cam.radius = c.radius; cam.inertialAlphaOffset = cam.inertialBetaOffset = cam.inertialRadiusOffset = 0;
  const lost = r ? r.dead + r.left : 0; P.crew = Math.max(1, P.crew - lost);
  if (r && campaignFight) { camp.gold = (camp.gold || 0) + r.banked; save(); }
  setMode('battle');
  // a frame or two for the sea to settle, then through the held picture, and the lens eases back to the battle's
  const full = cam.fov; let n = 0;
  const o = scene.onBeforeRenderObservable.add(() => { n++;
    if (n < 4) { cam.fov = 2 * Math.atan(Math.tan(fov / 2) / crept()); return; }
    if (n === 4) { back = { t: 0, from: cam.fov, to: full, ob: o }; dissolve(1.5); }
    back.t = Math.min(1, back.t + engine.getDeltaTime() / 3500); cam.fov = back.from + (back.to - back.from) * ease(back.t);
    if (back.t >= 1) { cam.fov = full; scene.onBeforeRenderObservable.remove(o); } });
  setTimeout(() => { setTimeout(() => { P.stow = false; }, 5000); if (P.gone || P.sinking) return; P.sail ||= 1; if (!landed) say('We stand out to sea again.'); else if (r) say(r.banked ? `The boats are back from ${PORT.name} with ${Math.round(r.banked).toLocaleString('en')} pieces of eight.${lost ? ` ${lost} men lost.` : ''}` : `The boats are back from ${PORT.name} with nothing.${lost ? ` ${lost} men lost.` : ''}`, !r.banked); }, 1500);
}
let back = null;
/** For tests and the dev console: put her just outside the harbour, standing in. */
export function nearHarbour(dist = RAID_RANGE + 60) { const w = fromMap(HARBOUR.x, HARBOUR.z - dist); P.x = w.x; P.z = w.z; P.hdg = Math.atan2(-PORT.fx, -PORT.fz); }
export const portInfo = () => ({ ...PORT, root: undefined, lock: PORT.lock && { ...PORT.lock }, dist: harbourDist(), bearing: pointName(Math.atan2(PORT.hx - P.x, PORT.hz - P.z)) });
