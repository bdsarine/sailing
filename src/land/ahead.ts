// @ts-nocheck
// The raid, made ready while you sail in (main.ts calls ahead() before every frame of a battle that has a port). Making its
// scene takes a second or more, and the graphics card has some hundreds of programs to build for it: done when you anchored,
// that stopped the game. So the scene is made a piece at a time between the battle's frames (view.ts makeSome), set out
// as it will be, and then drawn, a few of its meshes in a frame, underneath the battle's own picture, which goes over it. The
// card's programs are built aside meanwhile (render/warm.ts aside). When you anchor it is only shown.
import { scene as sea } from '../game/core';
import { portFrame, toMap } from '../game/port';
import { startAboard } from './boats';
import { P, SHIPS } from '../game/ship';
import { Q } from '../render/quality';
import { PHONE, letGo } from '../render/device';
import { aside, waiting } from '../render/warm';
import { raidReady, prepareRaid } from './prepare';
import { setRaidShip, landingSquads } from './vessel';
import { setupRaid } from './sim';
import { makeSome, V } from './view';
import { navWarm } from './nav';

export const AHEAD = { stage: 'idle', ms: 0, frames: 0, pieces: [], get ready() { return this.stage === 'ready'; } };
let rest = 0, batch = 0, list = null, kind = '', calm = 0, asked = 0;
const BATCH = 6;
/** One piece of the work: true if there is more of the same to do at once. */
function piece(others) {
  switch (AHEAD.stage) {
    case 'idle': if (!asked) asked = performance.now(); prepareRaid(Q.made.ground);
      if (!raidReady() && performance.now() - asked < 45000) return false; setRaidShip(P.C.kind); kind = P.C.kind; AHEAD.stage = 'scene'; return true;
    case 'scene': if (makeSome()) AHEAD.stage = 'her'; return true;
    case 'her': setRaidShip(P.C.kind); kind = P.C.kind; { const f = portFrame(); V.day.adapt = 0; V.day.begin(f.turn, f.origin); } V.loadShip(); AHEAD.stage = 'men'; return false;
    case 'men': { const p = toMap(P.x, P.z); setupRaid({ squads: landingSquads(P.crew), ahead: true }); startAboard({ x: p.x, z: p.z, hdg: P.hdg - portFrame().turn, spd: P.spd }); navWarm(); } AHEAD.stage = 'set'; return false;
    case 'set': V.build(); V.sync(0); AHEAD.stage = 'others'; return false;
    case 'others': { const S = others().find(s => !V.off.has(s)); if (S && V.off.prepare(S)) return false; AHEAD.stage = 'warm'; list = null; return false; }
    case 'warm': return draw();
  }
  return false; }
/** Draw a few of its meshes, unseen, with what they need ordered and not waited for. */
function draw() {
  const { scene, cam } = V;
  if (!list) { list = scene.meshes.filter(m => m.material && m.getTotalVertices() > 0 && !m.isDisposed()); batch = 0; calm = 0; }
  const some = batch < list.length ? list.slice(batch, batch + BATCH) : [], all = !some.length; batch += BATCH;
  const was = some.map(m => [m, m.isEnabled(false), m.isVisible, m.alwaysSelectAsActiveMesh, m.thinInstanceCount]), chain = [];
  for (const m of some) { m.isVisible = m.alwaysSelectAsActiveMesh = true; if (m.hasThinInstances && !m.thinInstanceCount) m.thinInstanceCount = 1; for (let n = m; n; n = n.parent) if (!n.isEnabled(false)) { chain.push(n); n.setEnabled(true); } }
  const pick = scene.getActiveMeshCandidates, lod = scene.customLODSelector, set = new Set(some), casters = V.shadows.getShadowMap()?.renderList;
  if (!all) { scene.getActiveMeshCandidates = () => ({ data: some, length: some.length }); scene.customLODSelector = (m, c) => set.has(m) ? m : m.getLOD(c); if (casters) V.shadows.getShadowMap().renderList = some.filter(m => casters.includes(m)); }
  const seen = scene.skipFrustumClipping;
  try { aside(() => scene.render()); } finally {
    scene.skipFrustumClipping = seen; scene.getActiveMeshCandidates = pick; scene.customLODSelector = lod; if (!all && casters) V.shadows.getShadowMap().renderList = casters;
    for (const n of chain) n.setEnabled(false); for (const [m, , vis, act, n] of was) { m.isVisible = vis; m.alwaysSelectAsActiveMesh = act; if (n === 0) m.thinInstanceCount = 0; } }
  if (all) { calm = !waiting() && scene.getEngine().areAllEffectsReady() ? calm + 1 : 0; if (calm >= 2) { AHEAD.stage = 'ready'; list = null; lighten(); } }
  return false; }

const SCENERY = /^(kCliffs|kSand|kShallows|kSurf|kSwash|lwater|lground|tree|palm|bush|under|tuft|mangrove)/;
/** A phone keeps no second copy of the scenery's meshes. */
function lighten() { if (PHONE) letGo(V.scene.meshes.filter(m => SCENERY.test(m.name))); }
/** Between two frames of the battle. others: the ships about, nearest first; hurry: you have anchored, and it is all that is waited for. */
export function ahead(others, hurry = false) {
  if (AHEAD.stage === 'ready') { if (P.C.kind !== kind) AHEAD.stage = 'her'; else return true; }
  if (document.hidden || sea.isLoading) return false;
  if (rest-- > 0 && !hurry) return false;
  const t0 = performance.now(), most = hurry ? 24 : 4; let more = true;
  try { while (more && performance.now() - t0 < most) more = piece(others); } catch (e) { console.warn('raid ahead:', e); AHEAD.stage = 'off'; return false; }
  const ms = performance.now() - t0; AHEAD.ms += ms; AHEAD.frames++; if (import.meta.env.DEV && ms > 12) AHEAD.pieces.push([AHEAD.stage, Math.round(ms)]);
  rest = ms > 12 ? 8 : AHEAD.stage === 'warm' ? 2 : 1;   // (a long piece is followed by a rest, so that no two hitches come together)
  return AHEAD.ready; }
/** A raid was opened by itself (from the chart): everything it needs has been made. */
export function madeAlready() { if (AHEAD.stage !== 'ready') { AHEAD.stage = 'ready'; kind = P.C.kind; } }
