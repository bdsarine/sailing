// @ts-nocheck
// The men on every ship in a battle: at the helm, the guns, the ropes and the rails, in the tops and on the shrouds.
//  - Figures: public/models/hands.glb, the raid's men made lighter (tools/crew/build_hands.mjs): each look near, middling and far,
//    one draw call for each that is in sight. It loads by itself while the battle gets under way; until then the decks are empty.
//  - Places: stations.json (tools/crew/stations.mjs), found on the ship models, so nobody stands in a gun or a hatch.
//  - What each man does follows what his ship is doing: her guns' loading, the side the enemy is on, her sails, shot coming in.
//  - As many stand as she has crew left: they fall as she loses men.
// They are only to be looked at: nothing here is read by the fighting (which counts s.crew), so a battle goes the same without them.
import { B, V3, scene } from './core';
import { loadMen, FIGHTERS } from '../land/men';
import { Anim, gaitTable, manner } from '../land/anim';
import { SHIPS, P, E, fighting, RUN_OUT } from './ship';
import { runOut } from '../sim/broadside';
import { wrap } from '../sim/sailing';
import { addShadow, shadows } from './lighting';
import { cam, gunCam, view } from './camera';
import { NIGHT } from './night';
import { t } from './world';
import { board } from './boarding';
import { boardersReady } from './boarders';
import { Q } from '../render/quality';
import { warm } from '../render/warm';
import STATIONS from './stations.json';

/** To how far (m, at the battle's own lens) the near and the middling figures are used, and past what none is drawn: he is a pixel or two there. */
const NEAR = 28, MID = 120, GONE = 1100;
const MOST = 72;            // of one look at one distance (ten sail: about 260 men in a dozen looks)
const SAILORS = [['pirate_long', 'pirate_gunner', 'pirate_lanky', 'pirate_locs', 'pirate_jerkin', 'pirate_old', 'pirate_frog'], ['militia_a', 'folk_a', 'militia_b', 'folk_b', 'militia_c']];
const LEADS = ['pirate_capt', 'officer'], MARINES = [null, ['soldier_a', 'soldier_b']];   // (a pirate has no soldiers: more hands instead)
/** Where the five fighters stand on the player's own ship, in their order: B-Stylez has the quarterdeck. (The man-of-war shows no helmsman, so Bill is her officer.) */
const POSTS = [['captain_'], ['tiller', 'helm', 'officer'], ['ram'], ['haul'], ['captain']];
const HOLDS = { haul: 'prop_rope', ram: 'prop_rammer', glass: 'prop_glass' };
const IDLES = ['idle', 'hidle', 'qidle'], GAIT = ['', 'h', 'q'];
/** What men on a ship are drawn with: lit by the sky as the ship is, so that a man in the shade is still to be seen (the boarders too: boarders.ts). */
export function menCloth(cloth) { const m = new B.PBRMaterial('handsM', scene); m.albedoTexture = cloth; m.metallic = 0; m.roughness = .85; m.directIntensity = 1.6; return m; }
/** How far a man holds himself upright when the deck is not: all the way would be 1. */
const PLUMB = .7;

let F = null, loading = null, ready = false, warmed = '';
const built = new Set();
/** Fetch the figures and get them ready to draw. Nobody waits for it (main.ts). */
export function prepareHands() {
  if (loading || globalThis.__HEADLESS) return;
  loading = Promise.resolve().then(() => window.HANDS_LOAD ? window.HANDS_LOAD() : window.HANDS_URL || './models/hands.glb')
    .then(url => loadMen(scene, url, MOST, { own: true, linear: true, shades: true, bones: n => n.endsWith('_f') ? 1 : n.endsWith('_m') ? 2 : 0, meta: window.HANDS_META_URL || './models/hands.json', material: menCloth }))
    .then(f => { f.flush();
      // the near and the middling throw their shadows as the lightest figure does (_s, never seen itself): drawn into every cascade, they are the dearer half
      for (const m of f.meshes) { m._fine = true; if (m.name.endsWith('_s')) { addShadow(m); m.receiveShadows = false; } else m.receiveShadows = !m.name.endsWith('_f'); }
      f.G = [GAIT.map(k => gaitTable(f.clips, k)), GAIT.map(k => gaitTable(f.clips, k))]; f.drill = gaitTable(f.clips, 'd'); F = f; return getReady(); })
    .catch(e => console.warn('The ships\' crews are unavailable:', e));
}
/** What the figures' programs depend on besides themselves (render/warm.ts): the gun lamp at night, and how the shadows are cut up. */
const wants = () => (NIGHT.on ? 'night' : 'day') + (shadows?.numCascades || 0);
async function getReady() {
  const w = wants(); warmed = w; if (built.has(w)) return; built.add(w); ready = false;
  // one of each, out of sight under the sea, drawn until nothing more has to be built for them
  for (const k in F.crowds) F.put(F.crowds[k], 0, -500, 0, 0, 0, 'idle', 0);
  F.flush(); await warm(F.meshes); F.flush(); ready = true;
}

/** Whether there are men on the decks. */
export const handsUp = () => ready;

const HANDS = new Map();   // ship -> her men
export function clearHands() { HANDS.clear(); if (F && ready) F.flush(); }

const rnd = (a, b) => a + Math.random() * (b - a), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/** How many of her men on deck are on their feet: the same share as of her whole crew. */
const standing = (s, H) => s.crew <= 0 ? 0 : Math.max(1, Math.ceil(H.all * Math.min(1, s.crew / s.crew0)));
function muster(s) {
  const plan = STATIONS[s.C.kind]; if (!plan) return null;
  const own = s === P ? POSTS.map(r => plan.findIndex(st => st.role === r.find(k => plan.some(o => o.role === k)))) : [];
  const team = s.team === 0 ? 0 : 1, H = { men: [], side: s.team === 0 ? 1 : -1, sideAt: -9, load: [1, 1], hitZ: 0, hitAt: -9, sail: s.sail, sailAt: -9, crew: s.crew, foes: 0 }; let nth = SHIPS.indexOf(s) * 3;
  // on a slow machine a part of the watch stays below: the lookers-on first
  const idlers = m => m.role === 'watch' || m.role === 'marine' || m.role === 'top', few = Q.madeLevel === 0;
  plan.forEach((st, i) => { if (few && (idlers(st) || st.role === 'heave' && i % 2)) return;
    const lead = st.role === 'captain_' || st.role === 'officer', marine = st.role === 'marine' && MARINES[team], fighter = FIGHTERS[own.indexOf(i)];
    const look0 = st.role === 'captain_' || lead && team ? LEADS[team] : marine ? marine[i % 2] : SAILORS[team][nth++ % SAILORS[team].length], k = i % 3;
    const look = fighter && F.crowds[fighter] ? fighter : look0, build = F.build(look, i * 7 + nth), G = marine || team && lead ? F.drill : F.G[team][k], A = new Anim(F.clips, G); A.s = build.s * build.w;
    H.men.push({ st, look, build, A, idle: marine || team && lead ? 'didle' : IDLES[k], man: manner(i * 13 + nth, marine ? .3 : 1), role: st.role === 'captain_' ? 'officer' : st.role === 'marine' && !marine ? 'watch' : st.role,
      x: st.at[0] * (st.side || !st.gun && st.gun !== 0 ? 1 : H.side), y: st.at[1], z: st.at[2], yaw: st.yaw, side: st.side || H.side, way: null, u: rnd(0, .8), up: 1, till: 0, busy: '', late: rnd(0, 1.1), alive: true, diedAt: 0, h: Math.random() }); });
  for (const m of H.men) { const p = post(m, m.side); m.x = p[0]; m.yaw = p[3]; }
  H.all = H.men.length;
  // those she had lost before she came in sight, or before the boarders gave the decks back, are not there to fall again
  const gone = H.all - standing(s, H); H.men.map(m => m).sort((a, b) => (a.st.aloft || a.role === 'helm' || a.role === 'tiller' ? 1 : 0) - (b.st.aloft || b.role === 'helm' || b.role === 'tiller' ? 1 : 0) || a.h - b.h).slice(0, gone).forEach(m => { m.alive = false; m.diedAt = -99; });
  return H;
}
/** A gun's man's place on a side of the ship (1 starboard): the other side's is its mirror. */
function post(m, side) { const a = m.st.at, k = m.st.gun === undefined || m.st.side ? 1 : side; return [a[0] * k, a[1], a[2], k > 0 ? m.st.yaw : m.role === 'ram' ? Math.PI : -m.st.yaw]; }

/** Every frame, after the ships have moved and the camera is placed (main.ts). */
const _n = new V3(), _w = new V3(), _up = new V3(), UP = new V3(0, 1, 0), AHEAD = new V3(0, 0, 1);
export function stepHands(dt) {
  if (!F) return;
  if (ready && wants() !== warmed) getReady();
  if (!ready) return;
  const eye = (view === 1 ? gunCam : cam), at = eye.globalPosition, lens = Math.tan(eye.fov / 2) / .3839 * Q.cur.lod;
  for (const s of SHIPS) {
    if (s.gone || s.benched || !s.root.isEnabled()) { if (s.gone) HANDS.delete(s); continue; }
    if (board && (s === P || s === E) && boardersReady()) { HANDS.delete(s); continue; }   // the boarders have the decks (boarders.ts)
    const far = V3.Distance(at, s.root.position) * lens; if (far > GONE) continue;
    let H = HANDS.get(s); if (!H) { H = muster(s); if (!H) continue; HANDS.set(s, H); }
    crew(s, H, dt, far); draw(s, H, dt, at, lens, far);
  }
  F.flush();
}
/** Shot has struck her here (gunnery.ts leaves it on the ship): those near it get down. */
const HOT = 3.2;

function crew(s, H, dt, far) {
  const tgt = s === P ? E : s.tgt || P;
  // which side they fight: where the enemy lies, unless he is nearly ahead or astern; not in the middle of loading the other
  let side = H.side, brg = 0, dist = 1e9;
  if (tgt && !tgt.gone) { brg = wrap(Math.atan2(tgt.x - s.x, tgt.z - s.z) - s.hdg); dist = Math.hypot(tgt.x - s.x, tgt.z - s.z); if (Math.abs(Math.sin(brg)) > .35 && dist < 900) side = brg > 0 ? 1 : -1; }
  if (side !== H.side && t - H.sideAt > 6 && !s.pending.length) { H.side = side; H.sideAt = t; }
  const si = H.side < 0 ? 0 : 1, L = s.load[si], out = s.runAt ? L >= 1 && s.runAt[si] ? Math.min(1, (t - s.runAt[si]) / RUN_OUT) : 0 : runOut(L), going = s.runAt ? out > 0 && out < 1 : L > .12 && L < .4;
  if (s.sail !== H.sail) { H.sail = s.sail; H.sailAt = t; }
  const peace = s.struck || s.sinking || !fighting(s), won = !peace && H.cheer > t;
  // a prize taken: her side sees it, and shouts
  const foes = SHIPS.reduce((n, o) => n + (o.team !== s.team && !o.benched && fighting(o) ? 1 : 0), 0); if (foes < H.foes && !peace) H.cheer = t + 7; H.foes = foes;
  const hot = s.hitAt && s.hitAt.t !== H.hitAt ? s.hitAt : null; if (hot) { H.hitAt = hot.t; H.hitZ = hot.z; }
  // those she has lost
  const stand = standing(s, H); let up = 0; for (const m of H.men) if (m.alive) up++;
  if (up > stand) { const L2 = H.men.filter(m => m.alive).sort((a, b) => (a.st.aloft ? 60 : 0) + Math.abs(a.z - H.hitZ) + a.h * 5 - (b.st.aloft ? 60 : 0) - Math.abs(b.z - H.hitZ) - b.h * 5); for (let i = 0; i < up - stand; i++) { const m = L2[i]; m.alive = false; m.diedAt = t; if (m.st.aloft) m.diedAt = -99; else { // he falls where there is room (stations.json): on his back if it lies behind him, on his face if before
        const k = m.st.gun === undefined || m.st.side ? 1 : m.side, way = m.way || m.st.fall === undefined ? m.yaw : m.st.fall * k, face = Math.cos(way - m.yaw) > 0 && !m.way; m.lie = face ? way : m.way ? way : way + Math.PI; m.way = null; m.A.action(face ? 'die3' : m.h < .5 ? 'die1' : 'die2', { hold: true, fade: .08 }); } } }
  for (const m of H.men) { const A = m.A; if (!m.alive) { if (m.lie !== undefined) m.yaw += clamp(wrap(m.lie - m.yaw), -5 * dt, 5 * dt); continue; }
    let yaw = m.yaw0 ?? post(m, m.side)[3], act = m.idle, rate = .85 + m.h * .3;
    if (hot && !m.st.aloft && !m.way && Math.abs(m.z - hot.z) < HOT + m.h * 2 && !A.busy()) A.action('duck', { rate: .85 + m.h * .4 });
    if (m.st.gun !== undefined) {
      if (!m.st.side && m.side !== H.side && t - H.sideAt > m.late && !peace) { m.side = H.side; const p = post(m, m.side), o = (m.st.over || []).map(q => [q[0], q[2], q[1]]); m.way = [...(m.side < 0 ? o : o.reverse()), [p[0], p[1], p[2]]]; A.cancel(); }
      const here = !m.st.side || m.st.side === H.side, fired = here && L < 1 && !s.pending.some(q => q.g.side === H.side && Math.abs(q.g.z - m.st.gun) < .3);   // (they go off one by one)
      if (!here || peace) act = m.idle;
      else if (m.role === 'ram') { if (fired && L < (s.runAt ? .82 : .22)) act = 'ram'; }   // (while she is run in, ship.ts)
      else if (going && (fired || L >= 1)) act = 'heave';
      else if (m.role === 'captain') { if (dist < 700 || fired) act = 'ready'; }
      else if (fired && !s.runAt && (t * .11 + m.h * 7) % 1 < .45) act = 'heave';   // (then she is trained round, a heave at a time)
    } else if (m.role === 'haul' || m.role === 'pull') {
      // a spell at the ropes, a breather; every man to them when she makes or takes in sail
      const all = t - H.sailAt < 9 + m.h * 3; if (t > m.till) { const on = m.busy !== 'on', g = m.role === 'pull' ? H.gang ??= {} : null; if (g) { if (!(g.till > t)) { g.on = !g.on; g.till = t + (g.on ? rnd(7, 12) : rnd(6, 14)); } m.busy = g.on ? 'on' : ''; m.till = g.till; } else { m.busy = on ? 'on' : ''; m.till = t + (on ? rnd(5, 10) : rnd(5, 16)); } }
      if (!peace && (all || m.busy)) { act = m.role; rate = m.role === 'pull' ? 1 : .9 + m.h * .25; }
    } else if (m.role === 'helm' || m.role === 'tiller') act = s.sinking || s.struck ? m.idle : m.role;
    else if (m.role === 'climb') {
      if (t > m.till && !m.move) { m.goal = peace ? .06 : m.up > 0 ? rnd(.55, .84) : rnd(.08, .3); m.move = Math.sign(m.goal - m.u); m.up = -m.up; }
      const run = Math.hypot(m.st.to[0] - m.st.at[0], m.st.to[1] - m.st.at[1], m.st.to[2] - m.st.at[2]);
      if (m.move) { m.u += m.move * dt * .44 / run; if ((m.goal - m.u) * m.move <= 0) { m.move = 0; m.till = t + rnd(3, 11); } }
      act = 'climb'; rate = m.move || 0;
    } else { // lookers-on: officers, marines, the lookout, the men along the rail and in the tops
      if (!peace && dist < 1200) { const w = m.role === 'officer' ? 9 : 1.0, d = clamp(wrap(brg - yaw), -w, w); yaw = m.role === 'officer' ? brg : yaw + d; }
      if (m.role === 'officer' && !peace) { if (t > m.till) { m.busy = m.busy ? '' : dist > 130 ? 'glass' : ''; m.till = t + rnd(6, 12); } if (m.busy) act = 'glass'; }
    }
    if (won && !m.st.aloft && m.role !== 'helm' && m.role !== 'tiller' && m.h < .8) { act = 'cheer'; rate = .85 + m.h * .4; }
    if (m.way) { // over to the other side
      const g = m.way[0], dx = g[0] - m.x, dz = g[2] - m.z, d = Math.hypot(dx, dz), v = 2.3 + m.h * .9;
      if (d < v * dt + .02) { m.x = g[0]; m.y = g[1]; m.z = g[2]; m.way.shift(); if (!m.way.length) m.way = null; } else { m.x += dx / d * v * dt; m.z += dz / d * v * dt; m.y += (g[1] - m.y) * Math.min(1, v * dt / d); }
      yaw = d > .05 ? Math.atan2(dx, dz) : m.yaw; act = null; A.move(v);
    }
    m.act = act; if (act) A.stand(act, rate);
    m.yaw += clamp(wrap(yaw - m.yaw), -4 * dt, 4 * dt);
  }
}

function draw(s, H, dt, at, lens, far) {
  const M = s.root.getWorldMatrix(), e = M.m, C = s.C, gunner = view === 1 && s === P, aim = gunner && gunCam.getDirection(AHEAD); if (aim) { aim.y = 0; aim.normalize(); }
  // which way is up, in her frame: a man on a leaning deck stands nearly upright
  V3.TransformNormalToRef(UP, s.inv, _up); const ux = _up.x * PLUMB, uz = _up.z * PLUMB;
  // far off they are moved on every third frame, by as much
  const slow = far > 260; H.tick = (H.tick || 0) + 1; H.owed = (H.owed || 0) + dt; const go = !slow || H.tick % 3 === 0, step = go ? H.owed : 0; if (go) H.owed = 0;
  for (const m of H.men) { const A = m.A;
    if (!m.alive && t - m.diedAt > 12) continue;
    if (m.st.aloft && s.bare?.some(z => Math.abs(z - m.z) < 2.6)) continue;   // (the mast he was on has gone by the board: falling.ts)
    let P_ = m.P; if (go || !P_) { P_ = m.P = A.update(step); const [f, l] = A.take(); if (!m.alive && (f || l)) { const sn = Math.sin(m.yaw), cs = Math.cos(m.yaw), w = Math.max(.3, (C.sideX ? C.sideX(m.z, m.y + .6) : C.halfW(C.sAt(m.z))) - .75); m.x = clamp(m.x + f * sn - l * cs, -w, w); m.z += f * cs + l * sn; } }
    let x = m.x, y = m.y, z = m.z, pitch = 0, roll = 0; const sn = Math.sin(m.yaw), cs = Math.cos(m.yaw);
    if (m.role === 'climb') { const a = m.st.at, b = m.st.to; x = a[0] + (b[0] - a[0]) * m.u; y = a[1] + (b[1] - a[1]) * m.u; z = a[2] + (b[2] - a[2]) * m.u; const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); pitch = Math.asin(((b[0] - a[0]) * sn + (b[2] - a[2]) * cs) / l); roll = Math.asin(((b[0] - a[0]) * cs - (b[2] - a[2]) * sn) / l); const o = .3; x -= sn * o; z -= cs * o; P_.gx = P_.gz = 0; }
    else if (m.alive) { pitch = Math.asin(clamp(ux * sn + uz * cs, -.5, .5)); roll = Math.asin(clamp(ux * cs - uz * sn, -.5, .5)); P_.gz = Math.tan(pitch); P_.gx = Math.tan(roll); }
    else P_.gx = P_.gz = 0;
    const wx = x * e[0] + y * e[4] + z * e[8] + e[12], wy = x * e[1] + y * e[5] + z * e[9] + e[13], wz = x * e[2] + y * e[6] + z * e[10] + e[14];
    if (s.sinking && wy < -.3) { m.alive = false; m.diedAt = -99; continue; }   // the sea has the deck he stood on
    const dx = wx - at.x, dy = wy + 1 - at.y, dz = wz - at.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (gunner && (d < 2.4 || d < 12 && dx * aim.x + dz * aim.z > 0 && Math.abs(dx * aim.z - dz * aim.x) < .62)) continue;   // not in the gunner's own eyes, nor between him and his mark
    P_.roll = roll; P_.twist = 0; P_.bend = A.base.kind === 'loco' ? m.man.bend : 0; P_.q = A.base.kind === 'loco' ? m.man.q : 1;
    const k = d * lens, lod = k < NEAR ? '' : k < MID ? '_m' : '_f';
    F.putPose(F.crowds[m.look + lod], x, y, z, m.yaw, pitch, P_, k > MID ? 1 : 0, m.build, M);
    if (k < MID) F.putPose(F.crowds[m.look + '_s'], x, y, z, m.yaw, pitch, P_, 1, m.build, M);
    const h = m.alive && k < MID && A.cur === A.base && HOLDS[m.act]; if (h) F.putPose(F.crowds[h], x, y, z, m.yaw, pitch, P_, 0, m.build, M);
    if (m.alive && k < MID && m.act === 'pull' && m.st.lead) F.putPose(F.crowds.prop_tail, x, y, z, m.yaw, pitch, P_, 0, null, M);
  }
}
if (import.meta.env.DEV) window.__hands = { HANDS, get F() { return F; }, get ready() { return ready; } };
