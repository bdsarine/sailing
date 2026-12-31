// @ts-nocheck
// The raid: crews of twelve come ashore at dawn, slip into a sleeping Spanish town, break into its church, houses and
// warehouses, and carry what they find back to the boats before the militia turn out and the soldiers come from the fort.
// No rendering here: the view reads W and drains W.events for smoke, sound and news.
import { FORT_LB, FORT_RELOAD, FLAG_REACH } from './fortReach';
import { enterBuilding, stepDoorways } from './doorway';
import { RS } from './vessel';
import { ragged, hangFire, layShot } from '../sim/broadside';
import { pathFor, walkable, clearance, corridorAhead, paceFor, lineClear } from './nav';
import { stepSquads, setDest, orderGroupMove, orderStop, initSquad, doorSpot, free, route, reach, onWay, sees, passed } from './squad';
import { setupSkiffs, stepBoats } from './boats';
import { sight, views, behind, rear, errand } from './street';
import { stepEscape, resetEscape, boatParty, inSight, hitBoat, away, silenceBell } from './escape';
import { coverAt, coastD, BOUNDS, BUILDINGS, COVE, PLAZA, QUAY, ROAD, LANE, LOOKOUT, FORTS, pushAshore, hAt, inside } from './terrain';
/** Where the crews stand to load the boats: the sand at the head of the cove. */
export const LANDING = { x: COVE.x, z: COVE.z + 14 };
const ROAD_END = ROAD[ROAD.length - 1];

/* ---------- who fights ----------
 range (m); acc/scale: a ball hits with chance acc * exp(-d / scale); reload (s); melee: skill with the blade; def: how hard
 to cut; hp: cuts a man takes before he falls (the crews' range is their pistols: one shot each, fired as they close); morale out of 100; speed / run in m/s */
export const TYPES = {
  crew:     { name: 'Crew', icon: 'cutlass', range: 22, acc: .3, scale: 22, reload: 50, melee: 1.7, def: 1.15, hp: 2, morale: 64, speed: 3.4, run: 4.9 },
  bucc:     { name: 'Buccaneers', icon: 'longgun', range: 190, acc: .62, scale: 75, reload: 18, melee: 1.05, def: .95, hp: 2, morale: 64, speed: 3.3, run: 4.6 },
  sentry:   { name: 'Sentries', icon: 'musket', range: 100, acc: .35, scale: 40, reload: 24, melee: .8, def: .9, hp: 2, morale: 38, speed: 2.4, run: 3.4 },
  militia:  { name: 'Militia', icon: 'machete', range: 100, acc: .36, scale: 40, reload: 26, melee: .9, def: .9, hp: 2, morale: 52, speed: 2.8, run: 3.8 },
  soldiers: { name: 'Soldiers', icon: 'musket', range: 140, acc: .5, scale: 50, reload: 22, melee: 1.15, def: 1.05, hp: 2, morale: 66, speed: 2.9, run: 3.8 },
};
/** Stances: loose (the default), rush (fast, tight, no firing, hits hard), hold (stay put, spread out, fire). */
const SPACING = { loose: 1.9, rush: 1.15, hold: 2.4 };
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
export const DAWN = 420; // the town wakes by itself after seven minutes

export const W = { t: 0, units: [], events: [], pending: [], spawns: [], piles: [], folk: [], alarm: false, alarmT: 0, why: '', banked: 0, result: null, soldiersAt: 0, str: 1 };
let uid = 0;

/** Fewer men, each drawn and animated properly: the enemy's companies are cut to this share of their old strength (pairs
 stay pairs). The player's squads keep their five, which squad.ts is built round. */
export const MEN_SCALE = .45;
export function makeUnit(team, type, name, n, x, z, face) {
  const T = TYPES[type]; if (team && n > 2) n = Math.max(2, Math.round(n * MEN_SCALE));
  const u = { id: uid++, team, type, T, name, n0: n, n, x, z, cx: x, cz: z, face, goal: null, way: [], target: null, task: null, charge: false,
    stance: 'loose', hold: false, morale: T.morale, shock: 0, state: 'ok', fatigue: 0, melee: new Map(), dmg: new Map(), chargeT: new Map(),
    lastLoss: -99, routT: 0, rallied: false, think: Math.random(), speed: 0, loot: 0, fireT: 0, fireTgt: null, spotT: 0, spotted: false, provoked: false, eff: T.morale, repath: 0, crumbs: [], march: false, wide: 1, file: false, fitK: -1, base: { x, z }, men: [] };
  for (let i = 0; i < n; i++) { const s = slot(u, i);
    u.men.push({ x: s.x + rnd(.4), z: s.z + rnd(.4), alive: true, load: 1, fireAt: -1, yaw: face, deadT: 0, fallDir: 1, v: 0, unit: u, i, hp: T.hp, foe: null, next: Math.random(), swingT: -9, parryT: -9, stagT: -9 }); }
  return u;
}
/** A loose knot of men round the anchor (a sunflower spiral), bunched closer at a door while they break in. */
export function slot(u, i, x = u.x, z = u.z) {
  const sp = u.task && u.task.at ? 1.25 : SPACING[u.stance] || 1.9, r = sp * Math.sqrt(i + .5) * .62, a = i * 2.39996 + u.id * 1.3;
  return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
}
export const live = u => u.state !== 'gone' && u.n > 0;
export const fighting = u => live(u) && u.state !== 'rout';
/** Out of reach on foot: in a boat or on the ship's deck. */
const afloat = u => !!(u.boat || u.onShip);
const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cz - b.cz);
const foesOf = u => W.units.filter(o => o.team !== u.team && fighting(o));

/* ---------- where men stand ---------- */
const tilt = (x, z) => Math.hypot(hAt(x + 1, z) - hAt(x - 1, z), hAt(x, z + 1) - hAt(x, z - 1)) / 2;
/** Open ground to post a few men on, as near as may be to (x, z) and in reach of it: room m of clearance, level, and on a
 *  level with y (the gate they guard) if given; b: outside this building's gate. */
export function postAt(x, z, room = 2, y = null, b = null) {
  let best = null, bs = 1e9; const from = walkable(x, z);
  for (let r = 0; r <= 9; r++) for (let a = 0; a < (r ? 16 : 1); a++) { const px = x + Math.sin(a * Math.PI / 8) * r, pz = z + Math.cos(a * Math.PI / 8) * r;
    if (b && (px - b.doorX) * b.dx + (pz - b.doorZ) * b.dz < -.5 || !walkable(px, pz) || from && !lineClear(x, z, px, pz)) continue;
    const sc = r + Math.max(0, room - clearance(px, pz)) * 5 + Math.max(0, tilt(px, pz) - .2) * 30 + (y == null ? 0 : Math.max(0, Math.abs(hAt(px, pz) - y) - .4) * 8); if (sc < bs) { bs = sc; best = { x: px, z: pz }; } }
  return best || { x, z }; }
const SL = Array.from({ length: 16 }, () => ({ x: 0, z: 0 }));
/** The enemy's men standing: each gets a spot of his own round the anchor, on ground he can walk to from there, level with
 *  it and not in a wall or a yard behind one; soldiers facing a target, and a guard before its gate, stand in a line (two
 *  ranks where there is no room). Nearest man to each spot. Worked out again when the anchor, the company or the way they face changes. */
function fit(u, ax, az, at) {
  let k = 0; for (const m of u.men) if (m.alive) k++;
  const line = !at && (u.type === 'soldiers' && u.target != null || !!u.post && !u.target), turned = line && Math.abs(wrapA(u.face - (u.fitF || 0))) > .6;
  if (u.fitK === k && Math.hypot(ax - u.fitX, az - u.fitZ) < .6 && u.fitS === u.stance && u.fitL === line && !turned) return;
  u.fitK = k; u.fitX = ax; u.fitZ = az; u.fitS = u.stance; u.fitL = line; u.fitF = u.face;
  const fx = Math.sin(u.face), fz = Math.cos(u.face), per = line && clearance(ax, az) < 3.2 ? Math.ceil(k / 2) : k, y0 = hAt(ax, az);
  for (let i = 0; i < k; i++) { const p = SL[i]; let sx, sz;
    if (line) { const row = Math.floor(i / per), n = row ? k - per : per, la = (i - row * per - (n - 1) / 2) * 1.3 + (row ? .3 : 0), lo = -row * 1.5 + ((i * 7 + u.id) % 3 - 1) * .12; sx = ax + fx * lo + fz * la; sz = az + fz * lo - fx * la; }
    else { const q = slot(u, i, ax, az); sx = q.x; sz = q.z; }
    p.x = ax; p.z = az;
    for (let f = 1; f > .1; f -= .2) { const x = ax + (sx - ax) * f, z = az + (sz - az) * f; if (reach(ax, az, x, z) && clearance(x, z) > .3 && Math.abs(hAt(x, z) - y0) < .8) { p.x = x; p.z = z; break; } } }
  for (const m of u.men) m.sx = null;
  for (let i = 0; i < k; i++) { let b = null, bd = 1e9; for (const m of u.men) if (m.alive && m.sx == null) { const d = (m.x - SL[i].x) ** 2 + (m.z - SL[i].z) ** 2; if (d < bd) { bd = d; b = m; } } if (b) { b.sx = SL[i].x; b.sz = SL[i].z; } }
}
/** Put a company's men straight on their spots (one that has stood there since before the raid). */
function standAt(u) { fit(u, u.x, u.z, false); for (const m of u.men) { m.x = m.sx + rnd(.15); m.z = m.sz + rnd(.15); } }

/* ---------- orders ---------- */
// the player's squads go through squad.ts (anchor, formation, slots); the enemy's units walk their anchor here
export function goTo(u, x, z) { if (u.team === 0) { setDest(u, x, z); return; } u.way = route(u.x, u.z, x, z); u.goal = { x, z }; }
/** Close with a target: along the way there, as far as the point on it that is want metres from him (0: right up to him).
 *  Worked out again only when he has moved enough to matter, so nobody turns about in the street for a step of his. */
function close(u, tg, want, d) {
  if (u.goal && u.way.length && u.tgWant === want && Math.hypot(tg.cx - u.tgX, tg.cz - u.tgZ) < 2 + d * .08) return;
  u.tgX = tg.cx; u.tgZ = tg.cz; u.tgWant = want; const w = route(u.x, u.z, tg.cx, tg.cz); let px = u.x, pz = u.z;
  if (want) cut: for (let i = 0; i < w.length; i++) { const q = w[i], L = Math.hypot(q.x - px, q.z - pz), n = Math.ceil(L / 2);
    for (let k = 1; k <= n; k++) { const x = px + (q.x - px) * k / n, z = pz + (q.z - pz) * k / n; if (Math.hypot(tg.cx - x, tg.cz - z) <= want && clearance(x, z) > 1) { w.length = i; w.push({ x, z }); break cut; } }
    px = q.x; pz = q.z; }
  const e = w[w.length - 1]; if (u.team === 0) setDest(u, e.x, e.z, { path: w }); else { u.way = w; u.goal = e; } }
const freeHands = u => { if (u.team === 0) { u.hold = u.holdPos = false; if (u.stance === 'hold') u.stance = 'loose'; if (u.orders) u.orders.length = 0; } };
export function orderMove(u, x, z, face = null) { if (!fighting(u)) return; if (u.team === 0) { orderGroupMove([u], x, z, { face }); return; }
  u.resume = null; u.task = null; u.target = null; u.charge = false; goTo(u, x, z); }
export function orderAttack(u, t, charge = false) { if (!fighting(u) || !live(t) || t.team === u.team) return;
  u.target = t; u.task = null; u.resume = null; u.charge = charge; u.repath = 0; if (charge) u.stance = 'rush';
  if (u.team === 0) { freeHands(u); if (charge) u.stance = 'rush'; if (u.sq) u.sq.fresh = true; } }
export function orderRaid(u, b) { if (!fighting(u) || b.taken) return; u.resume = null; u.target = null; u.charge = false;
  u.task = { kind: 'raid', b };
  if (u.team === 0) { freeHands(u); const s = doorSpot(b); u.task.spot = s; setDest(u, s.x, s.z, { face: s.face, fresh: true }); } else goTo(u, b.doorX, b.doorZ); }
export function orderBoats(u) { if (!fighting(u)) return; u.resume = null; u.target = null; u.charge = false; u.task = { kind: 'boats' };
  if (u.team === 0) { freeHands(u); const i = u.boatIdx ?? (u.id % 6), p = { x: LANDING.x - 17 + i * 7 + rnd(1.5), z: LANDING.z + 2 + (u.half || 0) * 6 }; pushAshore(p, 2); setDest(u, p.x, p.z, { fresh: true }); }
  else goTo(u, LANDING.x + rnd(12), LANDING.z + Math.random() * 6); }
export function orderHalt(u) { if (u.team === 0) { orderStop([u]); return; } u.resume = null; u.goal = null; u.way = []; u.target = null; u.task = null; u.charge = false; u.x = u.cx; u.z = u.cz; }
export function setStance(u, s) { if (fighting(u)) { u.stance = s; if (s !== 'rush') u.charge = false; } }

/* ---------- the alarm ---------- */
export function raiseAlarm(why) {
  if (W.alarm) return; W.alarm = true; W.alarmT = W.t; W.why = why; W.events.push({ kind: 'alarm', why });
  // the militia turn out of their houses in knots of eight; a rider goes for the fort
  const homes = BUILDINGS.filter(b => b.name === 'Casa').sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).filter((b, i) => i % 2 === 0).slice(0, 4);
  homes.forEach((h, i) => W.spawns.push({ at: W.t + 13 + i * 10, make: () => turnOut(makeUnit(1, 'militia', ['Milicia del puerto', 'Milicia de la plaza', 'Milicia de San José', 'Vecinos armados', 'Milicia del camino'][i], 8, h.doorX, h.doorZ, Math.atan2(h.dx, h.dz)), h, i % 2 ? null : 'hold') }));
  W.soldiersAt = W.t + (why === 'flag' ? 150 : 80); // the companies quartered up the royal road come in at the south edge of the map; they have a way to march yet
  ['Compañía del camino real', 'Segunda compañía'].forEach((nm, i) =>
    W.spawns.push({ at: W.soldiersAt + i * 30, make: () => Object.assign(makeUnit(1, 'soldiers', nm, 12, ROAD_END.x + rnd(4), ROAD_END.z - 4 - i * 3, Math.PI), { role: i ? 'cut' : null }) }));   // (the first after the crews, the second round behind them)
  // the townsfolk run for it, a household at a time as they wake
  folkWays();
  for (const b of BUILDINGS) if (b.kind === 'house' || b.kind === 'governor') { const e = b.entrance, home = { b, to: refuge(b), way: null }, wake = 1 + Math.random() * 24;
    for (let k = 0; k < 2; k++) W.folk.push({ x: e.x - e.nx * .5, z: e.z - e.nz * .5, yaw: Math.atan2(e.nx, e.nz), v: 1, gone: false, alive: true, unit: FOLK, i: W.folk.length, delay: wake + k * (1.2 + Math.random() * 1.6), at: 'home', home, on: false,
      way: null, wi: 0, to: home.to, lat: rnd(), spd: 2.5 + Math.random() * .9, tx: null, tz: null, chk: Math.random() * .5, still: 0, tries: 0, lx: 0, lz: 0, pvx: 0, pvz: 0, vmax: 3, ag: { x: 0, z: 0, vx: 0, vz: 0, r: .34, vmax: 3, prio: .3, out: { vx: 0, vz: 0 } } }); }
}
/** The militia come out of their house by its door, one after another (doorway.ts has them until they are in the street). */
function turnOut(u, b, role = null) { u.role = role; const e = b.entrance; if (b.openedAt == null) b.openedAt = W.t; b.nextExit = Math.max(b.nextExit || 0, W.t + .45); u.muster = true;
  for (const m of u.men) { m.x = e.x - e.nx * .85; m.z = e.z - e.nz * .85; m.indoors = true; m.passage = { b, phase: 'inside' }; }
  return u; }

/* ---------- one step ---------- */
let contactT = 0, pathBudget = 0;
export function step(dt) {
  if (W.result) return; pathBudget = 4;
  W.t += dt; const t = W.t;
  if (!W.alarm && t > DAWN) raiseAlarm('dawn');
  for (let i = W.spawns.length - 1; i >= 0; i--) if (W.spawns[i].at <= t) { const u = W.spawns[i].make(); W.units.push(u); W.spawns.splice(i, 1); W.events.push({ kind: 'arrive', u }); }
  for (const u of W.units) centre(u);
  { let n0 = 0, n = 0; for (const u of W.units) if (u.team === 0) { n0 += u.n0; if (fighting(u)) n += u.n; } W.str = n0 ? n / n0 : 0; }
  for (const u of W.units) if (u.team === 1 && (u.think -= dt) < 0) { u.think = 1; think(u); }
  for (const u of W.units) { if (u.team === 1 && (u.type === 'sentry' || u.post)) watch(u, dt); moveUnit(u, dt); tasks(u, dt); }
  if ((contactT -= dt) < 0) { contactT = .2; contacts(); for (const u of W.units) for (const m of u.men) m.foes = 0; for (const u of W.units) for (const m of u.men) if (m.alive && m.foe) m.foe.foes = (m.foe.foes || 0) + 1; }
  for (const u of W.units) { fire(u, dt); duels(u, dt); }
  for (const u of W.units) if (u.team === 0 && (u.think -= dt) < 0) { u.think = .7; boldness(u); }
  for (const u of W.units) for (const m of u.men) if (m.alive && m.fireAt >= 0 && t >= m.fireAt) manFire(m);
  for (let i = W.pending.length - 1; i >= 0; i--) { const p = W.pending[i]; if (p.at > t) continue; W.pending.splice(i, 1); const m = p.m; if (!m.alive || m.aboard || m.indoors) continue;
    if (!p.by) { kill(m); if (p.back) m.unit.shock += .9; continue; }                                   // a musket ball
    if (!p.by.alive || p.by.indoors) continue;
    if (p.cut) { m.hp--; m.stagT = t; W.events.push({ kind: 'cut', m, by: p.by }); if (m.hp <= 0) kill(m, p.by); else m.unit.shock += .4; }
    else { m.parryT = t; W.events.push({ kind: 'parry', m, by: p.by }); } }
  for (const u of W.units) { morale(u, dt); reload(u, dt); if (u.team) moveMen(u, dt); }
  stepDoorways(W.units, t, dt); moveFolk(dt);
  stepSquads(dt); stepBoats(dt); stepEscape(dt);   // the player's squads, then everyone's avoidance and steps (squad.ts); the boats (boats.ts)
  shipStep(dt); forts(dt); fires(dt);
  // nobody left ashore: the raid is over
  // (a raid from the sea starts with everyone aboard: it is not over until somebody has been ashore)
  if (!W.result && (!W.fromSea || W.landed) && !W.units.some(u => u.team === 0 && live(u) && !u.onShip && !(W.ship.sunk && u.boat && u.men.every(m => !m.alive || away(m)) && !u.boat.way.length))) sailAway();
}

function centre(u) { let x = 0, z = 0, n = 0;
  for (const m of u.men) if (m.alive && !m.aboard) {
    // Keep the squad anchor and its flag in the street even when the last man is inside.
    x += m.passage ? u.x : m.x; z += m.passage ? u.z : m.z; n++;
  }
  // a squad split between the shore and the boats is where its men on the shore are
  if (n && u.team === 0) { let k = 0, sx = 0, sz = 0; for (const m of u.men) if (ashore(m)) { k++; sx += m.passage ? u.x : m.x; sz += m.passage ? u.z : m.z; } if (k && k < n) { u.n = n; u.cx = sx / k; u.cz = sz / k; return; } }
  u.n = n; if (n) { u.cx = x / n; u.cz = z / n; } else if (u.state !== 'gone') { u.state = 'gone'; W.events.push({ kind: 'gone', u }); } }

/* ---------- moving the anchor along its path ---------- */
function moveUnit(u, dt) {
  if (u.state === 'gone') return;
  let run = u.stance === 'rush' || u.charge;
  if (u.state === 'rout') { run = true; u.routT += dt;
    if (!u.goal) { const exit = u.team === 0 ? { x: LANDING.x + rnd(10), z: LANDING.z } : { x: ROAD_END.x, z: ROAD_END.z + 20 }; goTo(u, exit.x, exit.z); } }
  else if (u.melee.size) { u.speed = 0; u.x += (u.cx - u.x) * Math.min(1, dt); u.z += (u.cz - u.z) * Math.min(1, dt); return; }
  else if (u.target && !u.hold) { const tg = u.target;
    if (!live(tg) || (tg.state === 'rout' && u.team === 0) || u.team && afloat(tg)) { u.target = null; u.charge = false; if (u.team === 0 && u.stance === 'rush') u.stance = 'loose'; u.goal = null; u.way = [];
      const r = u.resume; u.resume = null; if (r && r.kind === 'raid' && !r.b.taken) orderRaid(u, r.b); else if (r && r.kind === 'boats') orderBoats(u); }
    else { const d = dist(u, tg); if ((u.seeT = (u.seeT || 0) - dt) < 0) { u.seeT = .4; u.see = u.charge || d < 6 || views(u, tg); }
      const want = u.charge ? 0 : !u.see ? 5 : u.T.range * (u.team ? .38 : .6);   // (a wall between them: on, until they have him in view)
      if (d > want + (u.goal || u.charge ? 4 : 16)) { if ((u.repath -= dt) < 0 || !u.goal) { u.repath = 1.5; close(u, tg, want, d); } }
      else { u.goal = null; u.way = []; } u.face = Math.atan2(tg.cx - u.cx, tg.cz - u.cz); } }
  if (u.team === 0) return;   // the squad's anchor walks its way in squad.ts
  if (!u.goal || !u.way.length) { u.speed = 0; u.goal = null; u.march = false; return; }
  if (u.muster) { if (u.men.some(m => m.alive && m.passage)) { u.speed = 0; return; } u.muster = false; }   // still coming out of the house
  if (!u.march) setOff(u);
  const wp = u.way[0], dx = wp.x - u.x, dz = wp.z - u.z, d = Math.hypot(dx, dz);
  if (passed(u.way, u.x, u.z, 1.5)) { u.way.shift(); if (!u.way.length) { u.goal = null; u.speed = 0; } return; }
  u.face = turn(u.face, Math.atan2(dx, dz), dt * 8);
  // wait for stragglers; plunder is heavy
  let lag = 0, n = 0; for (const m of u.men) if (m.alive && !m.aboard && !m.passage && m.tx != null) { lag += Math.hypot(m.tx - m.x, m.tz - m.z); n++; }
  lag = n ? lag / n : 0;
  const v = (run ? u.T.run * (1 - .4 * u.fatigue) : u.T.speed) * (paceFor(u.x, u.z) || .6) * clamp(1.5 - lag / 10, .75, 1) * (1 - Math.min(.35, u.loot / 9000)) * (u.state === 'waver' ? .85 : 1);
  const s = Math.min(d, v * dt); u.x += dx / d * s; u.z += dz / d * s; u.speed = s / dt;
  // the way it came, for the column behind him (newest last)
  const C = u.crumbs, c = C[C.length - 1]; if (!c || (c.x - u.x) ** 2 + (c.z - u.z) ** 2 > .64) { const q = C.length > 11 ? C.shift() : { x: 0, z: 0 }; q.x = u.x; q.z = u.z; C.push(q); }
  // how wide they may go: a file through a gap, twos on a street or track, looser in the open
  if ((u.wideT = (u.wideT || 0) - dt) < 0) { u.wideT = .25; const r = corridorAhead(u.x, u.z, u.way, 4); u.file = r < (u.file ? 1.9 : 1.4); u.wideTo = onWay(u.x, u.z) || r < 5 ? 1 : 2.1; }
  u.wide += clamp(u.wideTo - u.wide, -dt, dt);
}
/** A company standing sets off: the anchor goes to the front of the men on the way there, so nobody has to run back to fall
 *  in behind it. */
function setOff(u) { u.march = true; u.crumbs.length = 0; u.rkN = -1; const w = u.way[0]; let dx = w.x - u.x, dz = w.z - u.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; u.hx = dx; u.hz = dz;
  let f = 0; for (const m of u.men) if (m.alive && !m.passage) f = Math.max(f, (m.x - u.x) * dx + (m.z - u.z) * dz); f = Math.min(f, 3, d); const x = u.x + dx * f, z = u.z + dz * f; if (reach(u.x, u.z, x, z)) { u.x = x; u.z = z; } }
/** The enemy on the march: each man's place in the column behind the anchor, laid along the way it came, so it bends round
 *  a corner in the street. The man farthest along leads. Into m.sx, m.sz. */
function column(u) {
  let k = 0; for (const m of u.men) if (m.alive && !m.passage) k++;
  if (u.rkN !== k) { u.rkN = k; const w = u.way[0] || u.goal, hx = w ? w.x - u.x : 0, hz = w ? w.z - u.z : 1; const l = u.men.filter(m => m.alive && !m.passage).sort((a, b) => (b.x - a.x) * hx + (b.z - a.z) * hz); l.forEach((m, i) => { m.rk = i; }); }
  const C = u.crumbs, hx0 = u.hx, hz0 = u.hz;
  for (const m of u.men) { if (!m.alive || m.passage) continue; const i = m.rk || 0, odd = u.file || (k & 1 && i === k - 1);
    let left = u.file ? i * 1.5 : (i >> 1) * 1.75 + (i & 1) * .3, px = u.x, pz = u.z, hx = hx0, hz = hz0;
    for (let j = C.length - 1; j >= 0 && left > 0; j--) { const ex = px - C[j].x, ez = pz - C[j].z, L = Math.sqrt(ex * ex + ez * ez); if (L < .05) continue; hx = ex / L; hz = ez / L; const s = Math.min(L, left); px -= hx * s; pz -= hz * s; left -= s; }
    if (left > 0) { px -= hx * left; pz -= hz * left; }
    if (!walkable(px, pz)) { px = u.x; pz = u.z; }
    const la = (odd ? 0 : i & 1 ? .8 : -.8) * u.wide + ((m.i * 5 + u.id) % 3 - 1) * .14; m.sx = px + hz * la; m.sz = pz - hx * la;
    if (!reach(px, pz, m.sx, m.sz)) { m.sx = px; m.sz = pz; } }
}
const turn = (a, b, k) => { const d = wrapA(b - a); return a + clamp(d, -k, k); };

/* ---------- plunder ---------- */
function tasks(u, dt) {
  const k = u.task; if (!k) return; if (!fighting(u)) { u.task = null; return; }
  if (k.kind === 'raid') { const b = k.b;
    if (b.taken) { u.task = null; return; }
    const sp = u.team === 0 ? (k.spot || (k.spot = doorSpot(b))) : { x: b.doorX, z: b.doorZ };
    const at = !u.goal && Math.hypot(u.x - sp.x, u.z - sp.z) < 3;
    if (at && !k.at) { if (u.team) { u.x = b.doorX; u.z = b.doorZ; } W.events.push({ kind: 'breakin', u, b }); }
    k.at = at;
    if (!at) { if (!u.goal) goTo(u, sp.x, sp.z); return; }
    if (u.melee.size) return;
    if (!u.team && !b.pile) enterBuilding(u, b, W.t);
    const near = menAt(u, b); if (!near) return;
    // the work goes with everyone at this door, with diminishing returns: b.search is for one boat's crew (LOOT_MEN);
    // half that takes ~1.75x as long, double ~0.6x, and no more than 1.25x the pace. Each squad adds its share of that.
    let all = 0; for (const o of W.units) if (o.team === u.team && o.task && o.task.b === b && o.task.at && !o.melee.size) all += o === u ? near : menAt(o, b);
    all = Math.max(all, near); const rate = Math.min(1.25, Math.pow(all / LOOT_MEN, .8)), share = near / all;
    b.prog = (b.prog || 0) + dt * rate * share / (b.search * (1 - .5 * (b.breach || 0)));   // a wall stove in by the ship's guns is quicker work
    // breaking in is noisy: somebody may scream (about as likely per house however many break in), and the church bell will ring for certain
    if (!W.alarm && (b.kind === 'church' ? b.prog > .15 : Math.random() < dt * rate * share * (b.loot > 1000 ? .012 : .006))) raiseAlarm(b.kind === 'church' ? 'church' : 'scream');
    if (b.prog >= 1) { b.taken = true; silenceBell(b, 'taken'); u.loot += b.loot; u.task = null; W.events.push({ kind: 'looted', u, b, value: b.loot }); if (b.pile) W.piles = W.piles.filter(p => p !== b); }
  }
  if (k.kind === 'boats' && !u.goal) u.task = null;
}
/** A unit's men close enough to a building's door to be at work on it. */
function menAt(u, b) {
  let n = 0, inside = false;
  for (const m of u.men) {
    if (!m.alive || m.aboard || m.ride || m.onShip) continue;
    if (m.passage && (m.passage.b !== b || m.passage.phase === 'out')) continue;
    if (m.indoors) inside = true;
    if (Math.hypot(m.x - b.doorX, m.z - b.doorZ) < 12) n++;
  }
  // Preserve the crew's search rate, but never award progress from the street alone.
  return inside || b.pile || u.team ? n : 0;
}
/* ---------- sentries ---------- */
function watch(u, dt) {
  if (W.alarm || !fighting(u) || u.melee.size) { u.spotT = 0; return; }
  // dawn, and drowsy men: a crew creeping is seen at 30 m, a running one at 40, less in jungle or behind a wall, and only
  // in front of them; they take a few seconds to be sure and shout, long enough for a crew that rushes them from close by
  let seen = null; const k = u.post ? 1.2 : 1;
  for (const o of W.units) if (o.team === 0 && fighting(o)) { const d = dist(u, o), r = (o.stance === 'rush' ? 40 : 30) * k * (coverAt(o.cx, o.cz) ? .6 : 1);
    const ahead = Math.abs(wrapA(Math.atan2(o.cx - u.cx, o.cz - u.cz) - u.face)) < 1.75; if (d < r && (ahead || d < 10)) { seen = o; break; } }
  // the sloop: the lookout on the hill watches the sea, the forts their water
  const S = W.ship; if (!seen && S && !S.sunk && u.sea && Math.hypot(S.x - u.cx, S.z - u.cz) < u.sea) seen = S;
  if (seen) { if (!u.spotted) { u.spotted = true; W.events.push({ kind: 'spotted', u, v: seen, ship: seen === S }); } u.spotT += dt;
    if (seen !== S) u.face = turn(u.face, Math.atan2(seen.cx - u.cx, seen.cz - u.cz), dt * 2); if (u.spotT > (seen === S ? 6 : 8)) raiseAlarm(seen === S ? 'ship' : 'sentry'); }
  else { u.spotT = Math.max(0, u.spotT - dt * .5); if (!u.post) u.face = (u.home0 ?? (u.home0 = u.face)) + Math.sin(W.t * .12 + u.id) * .9; }
}

/* ---------- shooting: every man for himself, when loaded and in reach ---------- */
function fire(u, dt) {
  if ((u.fireT -= dt) > 0) return; u.fireT = .4;
  const pistols = u.type === 'crew' && u.target && fighting(u.target) && dist(u, u.target) < u.T.range;
  if (!fighting(u) || u.melee.size || ((u.stance === 'rush' || u.charge) && !pistols)) return;
  if (u.team === 0 && !W.alarm && !u.provoked) return;   // a crew keeps quiet until the town is up
  if (u.team === 1 && !W.alarm && !u.provoked) return;   // nor do sentries and garrisons before they have raised the alarm
  if (u.speed > .3 && !pistols) return;
  let tg = u.target && fighting(u.target) && dist(u, u.target) <= u.T.range && views(u, u.target) ? u.target : null;
  if (!tg) { let bd = 1e9; for (const o of foesOf(u)) { const d = dist(u, o); if (d <= u.T.range && d < bd && views(u, o)) { bd = d; tg = o; } }
    if (!tg) for (const o of W.units) if (o.team !== u.team && o.state === 'rout' && live(o) && dist(u, o) < u.T.range * .7 && views(u, o)) { tg = o; break; } }
  u.fireTgt = tg; if (!tg) return;
  for (const m of u.men) if (m.alive && !m.aboard && !m.passage && m.load >= 1 && m.fireAt < 0) m.fireAt = W.t + Math.random() * 1.6;
}
function manFire(m) {
  m.fireAt = -1; if (m.passage) return; const u = m.unit, tg = u.fireTgt; if (!fighting(u) || u.melee.size || !tg || !tg.n) return;
  // one of those he can see from where he stands; if there is none he keeps his shot
  const alive = tg.men.filter(v => v.alive && !v.aboard && !v.indoors); let v = null; while (alive.length && !v) { const k = Math.floor(Math.random() * alive.length), q = alive.splice(k, 1)[0]; if (sight(m.x, m.z, q.x, q.z)) v = q; } if (!v) return;
  const d = Math.hypot(v.x - m.x, v.z - m.z); if (d > u.T.range * 1.1) return;
  m.load = 0; m.yaw = Math.atan2(v.x - m.x, v.z - m.z); m.shotT = W.t;
  W.events.push({ kind: 'shot', m, u }); if (!W.alarm) raiseAlarm('shot');
  const back = behind(v, m.x, m.z) && !(v.ride && v.seat >= 0);   // shot at from behind
  tg.shock += (back ? .5 : .25) * (coverAt(tg.cx, tg.cz) ? .5 : 1) * Math.exp(-d / 100); tg.provoked = true; tg.shotAt = W.t; tg.shotBy = u;
  const c = coverAt(v.x, v.z), p = u.T.acc * Math.exp(-d / u.T.scale) * (c ? c.k : 1) * (u.state === 'waver' ? .6 : 1) * (tg.state === 'rout' ? 1.3 : 1);
  if (Math.random() < p * (v.ride && v.seat >= 0 ? .55 : 1)) W.pending.push({ m: v, at: W.t + d / 420, back });
}

/* ---------- hand to hand ---------- */
const REACH = 2.6;
function contacts() {
  for (const u of W.units) u.melee.clear();
  for (const a of W.units) { if (a.team !== 0 || !live(a)) continue;
    for (const b of W.units) { if (b.team !== 1 || !live(b) || dist(a, b) > 30) continue;
      let na = 0; const close = new Set();
      for (const m of a.men) { if (!m.alive || m.aboard || m.indoors) continue;
        for (const v of b.men) if (v.alive && !v.aboard && Math.abs(v.x - m.x) < REACH && Math.abs(v.z - m.z) < REACH && (v.x - m.x) ** 2 + (v.z - m.z) ** 2 < REACH * REACH) { na++; close.add(v); break; } }
      if (!na) continue; const nb = close.size;
      if (a.state !== 'rout') a.melee.set(b, na); if (b.state !== 'rout') b.melee.set(a, nb);
      if (a.state === 'rout') b.melee.set(a, Math.max(1, nb)); if (b.state === 'rout') a.melee.set(b, Math.max(1, na));
      for (const [x, y] of [[a, b], [b, a]]) if (!x.chargeT.has(y) || W.t - x.chargeT.get(y).t > 20) {
        const charging = (x.charge || x.stance === 'rush') && x.speed > 1.5; x.chargeT.set(y, { t: W.t, bonus: charging });
        if (charging) { const back = rear(y, x.cx, x.cz); y.shock += back ? 5 : 2; W.events.push({ kind: back ? 'flank' : 'charge', u: x, v: y }); } }
      a.provoked = b.provoked = true; } }
}
/* Each man in a fight takes one foe at a time: they circle, he cuts when he sees an opening, and the other parries or
 is cut. A man falls after T.hp cuts. Skill, a charge's first shock, fatigue, a wavering heart and being set on by two
 at once decide each exchange; a man who is running away is cut down. */
export const SWING = .45;   // seconds from raising the blade to the end of the stroke
/** The strokes a man may make, and when each one's blade arrives (s after he starts it): the figures' clips are timed to
 these (src/land/men.json, 'hit'). A lunge (cut1) carries him forward; it is the rarer stroke. */
export const STROKES = { cut2: .42, cut3: .65, cut4: .25, stab: .38, cut1: .38 };
const BLADE_STROKES = ['cut2', 'cut4', 'stab', 'cut3', 'cut2', 'cut4', 'stab', 'cut1'];
const GUN_STROKE = { bayonet: .38 };
/** A fencer holds his distance from his man, stepping in or back along the line between them (no circling): 1.75 m, or
 2.1 m just after he has been hit. Small errors wait until they are worth a step, so his feet stay put between strokes. */
export function duelSpot(m, f) {
  const dx = m.x - f.x, dz = m.z - f.z, d = Math.hypot(dx, dz) || .01, r = W.t - m.stagT < .5 ? 2.1 : 1.75;
  if (Math.abs(d - r) > (m.stepping ? .08 : .3)) { m.stepping = true; return { x: f.x + dx / d * r, z: f.z + dz / d * r }; }
  m.stepping = false; return { x: m.x, z: m.z };
}
/** How fast a fencer steps to his spot: a short, measured step, never a rush. */
export const duelPace = d => Math.min(1.1, .3 + d * 1.5);
function duels(u, dt) {
  if (!u.melee.size) { for (const m of u.men) m.foe = null; return; }
  const foes = [...u.melee.keys()];
  for (const m of u.men) { if (!m.alive || m.aboard || m.indoors) continue;
    let f = m.foe; if (f && (!f.alive || f.aboard || f.indoors || (f.x - m.x) ** 2 + (f.z - m.z) ** 2 > 16)) f = m.foe = null;
    if (!f) { let best = null, bs = 1e9;   // the nearest man not already fighting two
      for (const o of foes) for (const e of o.men) if (e.alive && !e.indoors && !e.aboard) { const d = (e.x - m.x) ** 2 + (e.z - m.z) ** 2; if (d > 36) continue;
        const sc = d + (e.foes || 0) * 9; if (sc < bs) { bs = sc; best = e; } }
      if (!best) continue; f = m.foe = best; if (!best.foe) { best.foe = m; best.next = Math.max(best.next, .5 + Math.random()); } m.next = Math.max(m.next, .6 + Math.random() * 1.2); }   // they square up first
    if (u.state === 'rout') continue;
    if ((m.next -= dt) > 0) continue;
    const d = Math.hypot(f.x - m.x, f.z - m.z); if (d > 2.1) { m.next = .2; continue; }
    // the stroke: lands when the blade comes down
    const gun = u.type !== 'crew' && u.type !== 'militia';   // muskets: the bayonet
    m.stroke = gun ? 'bayonet' : BLADE_STROKES[Math.floor(Math.random() * BLADE_STROKES.length)];
    const hitIn = gun ? GUN_STROKE.bayonet : STROKES[m.stroke];
    m.swingT = W.t; m.next = Math.max(hitIn + .9, (1.4 + Math.random() * 1.3)) / (1 - .35 * u.fatigue) * (u.state === 'waver' ? 1.3 : 1);
    const v = f.unit, ch = u.chargeT.get(v), shock = ch && ch.bonus && W.t - ch.t < 4 ? 1.25 : 1;
    let ganged = 0; for (const o of u.men) if (o !== m && o.alive && o.foe === f) ganged++;
    const p = clamp(.16 * u.T.melee / v.T.def * shock * (1 - .4 * u.fatigue) * (u.state === 'waver' ? .7 : 1) * (v.state === 'waver' ? 1.25 : 1)
      * (1 + .2 * Math.min(2, ganged)) * (v.state === 'rout' ? 2.5 : 1) * (W.t - f.swingT < SWING ? 1.3 : 1) * (f.foe !== m && behind(f, m.x, m.z) ? 1.4 : 1), .05, .85);
    const cut = Math.random() < p; W.pending.push({ m: f, at: W.t + hitIn, cut, by: m });
    // what is coming, so the figure can raise his guard in time or take the blow as it lands
    f.inc = { at: W.t + hitIn, cut, kill: cut && f.hp <= 1, by: m };
  }
}
export function kill(m, by = null) {
  m.alive = false; m.deadT = W.t; m.fallDir = Math.random() < .5 ? 1 : -1; m.foe = null;
  if (by) m.yaw = Math.atan2(by.x - m.x, by.z - m.z);   // he falls back, away from the blade
  const u = m.unit; u.shock += by ? .7 : 1.2; u.lastLoss = W.t; u.morale -= 36 / u.n0;
  W.events.push({ kind: 'die', m, u });
}

/* ---------- morale ---------- */
function morale(u, dt) {
  if (u.state === 'gone') return;
  if (u.boat || u.onShip) { u.fatigue = Math.max(0, u.fatigue - dt * .03); u.shock = 0; if (u.state === 'waver') u.state = 'ok'; u.speed = 0; return; }   // off the land: there is nowhere to run to
  u.shock = Math.max(0, u.shock - dt * (W.t - u.lastLoss > 6 ? .5 : .25));
  const moving = u.speed > .3, running = moving && (u.stance === 'rush' || u.charge || u.state === 'rout');
  u.fatigue = clamp(u.fatigue + dt * (u.melee.size ? .02 : running ? .025 : moving ? .003 : -.03), 0, 1);
  const frac = u.n / u.n0;
  let support = 0; for (const f of W.units) if (f !== u && f.team === u.team && fighting(f) && dist(u, f) < 45) { support = 5; break; }
  let outnumbered = 0; if (u.melee.size) { let them = 0, us = u.n || 1; for (const n of u.melee.values()) them += n;
    // squads of five: friends in the same fight count (they fight it together)
    for (const f of W.units) { if (f === u || f.team !== u.team || !f.melee.size) continue; for (const e of u.melee.keys()) if (f.melee.has(e)) { us += f.n; break; } }
    if (them > 1.6 * us) outnumbered = 8; }
  const home = u.type === 'militia' && Math.hypot(u.cx - PLAZA.x, u.cz - PLAZA.z) < 80 ? 8 : 0;   // they fight hard for their own street
  const loot = u.loot > 0 ? 6 : 0;                                                                  // and pirates for their plunder
  const army = u.team === 0 ? Math.max(0, .5 - W.str) * 40 : 0;
  u.meleeT = u.melee.size ? (u.meleeT || 0) + dt : 0; const blood = u.melee.size && u.meleeT < 8 ? 10 : 0;   // once blades are out, it takes a while to turn your back
  u.eff = u.morale - u.shock * 2.2 - (u.fatigue > .75 ? 8 : 0) - (frac < .4 ? 15 : 0) + support - outnumbered + home + loot - army + blood;
  const was = u.state;
  if (u.state === 'ok' && u.eff < 30) u.state = 'waver';
  else if (u.state === 'waver' && u.eff > 40) u.state = 'ok';
  if (((u.state === 'waver' && u.eff < 12) || (u.state === 'ok' && u.eff < 6)) && !(W.t < u.standT)) rout(u);
  if (u.state === 'rout') {
    const e = W.units.find(o => o.team !== u.team && fighting(o) && dist(u, o) < 85);
    if (!u.rallied && u.routT > 10 && !e && frac > .3) { u.state = 'waver'; u.rallied = true; u.morale = Math.max(u.morale, 40); u.shock = 0;
      orderHalt(u); W.events.push({ kind: 'rally', u }); }
    // a crew that has run as far as the water turns about: into a boat if there is one
    else if (u.team === 0) { if (Math.hypot(u.cx - LANDING.x, u.cz - LANDING.z) < 20) { u.state = 'waver'; u.morale = Math.max(u.morale, 45); u.shock = 0; u.fatigue = Math.min(u.fatigue, .7); u.standT = W.t + 30; orderHalt(u); u.recall = true; W.events.push({ kind: 'rally', u, boats: true }); } }
    else if (u.cz > BOUNDS.z1 - 8) { u.state = 'gone'; for (const m of u.men) if (m.alive) m.aboard = true; W.events.push({ kind: 'gone', u }); }
  }
  if (was !== u.state && u.state === 'waver') W.events.push({ kind: 'waver', u });
}
function rout(u) {
  u.state = 'rout'; u.routT = 0; u.target = null; u.task = null; u.charge = false; u.goal = null; W.events.push({ kind: 'rout', u });
  // a crew that breaks throws down what it carries; somebody else may pick it up
  if (u.loot) { const p = { name: 'Dropped plunder', kind: 'pile', pile: true, x: u.cx, z: u.cz, doorX: u.cx, doorZ: u.cz, w: 0, d: 0, loot: u.loot, search: 4, what: 'dropped plunder', prog: 0 };
    W.piles.push(p); W.events.push({ kind: 'dropped', u, value: u.loot }); u.loot = 0; }
  for (const f of W.units) { if (f === u || !fighting(f) || dist(u, f) > 80) continue; if (f.team === u.team) f.shock += 5; else f.morale = Math.min(f.T.morale + 10, f.morale + 5); }
}

/* ---------- the men ---------- */
/** The enemy's men: where each wants to go (his place round the anchor, his foe, the nearest enemy in a melee) as a
 preferred velocity; squad.ts then runs everyone through avoidance and moves them (the player's squads are all squad.ts). */
let FB = null, FD = 0;
function nearestOf(m, o) { for (const e of o.men) if (e.alive && !e.indoors && !e.aboard && !e.ride) { const d = (e.x - m.x) ** 2 + (e.z - m.z) ** 2; if (d < FD) { FD = d; FB = e; } } }
function moveMen(u, dt) {
  if (!u.n) return;
  const chargeAt = !u.melee.size && u.charge && u.target && dist(u, u.target) < 25 ? u.target : null;
  const ax = u.task && u.task.at ? u.task.b.doorX : u.x, az = u.task && u.task.at ? u.task.b.doorZ : u.z;
  const top = u.T.run * 1.1 * (1 - Math.min(.3, u.loot / 10000));
  if (u.march && u.goal) column(u); else if (!u.melee.size) fit(u, ax, az, !!(u.task && u.task.at));
  for (const m of u.men) { if (!m.alive || m.aboard || m.indoors) continue;
    let tx, tz, chase = false;
    let duel = false;
    if (m.foe && m.foe.alive && u.state !== 'rout') { const p = duelSpot(m, m.foe); tx = p.x; tz = p.z; chase = duel = true; }
    else if ((u.melee.size || chargeAt) && u.state !== 'rout') { FB = null; FD = 14 * 14;
      if (u.melee.size) for (const f of u.melee.keys()) nearestOf(m, f); else nearestOf(m, chargeAt);
      if (FB && !u.melee.size && !sees(m, FB)) FB = null;   // a wall between them: he keeps with his company, which goes round
      if (FB) { const d = Math.sqrt(FD), k2 = Math.max(0, d - 1.4) / (d || 1); tx = m.x + (FB.x - m.x) * k2; tz = m.z + (FB.z - m.z) * k2; chase = true; } }
    if (!chase) { tx = m.sx ?? ax; tz = m.sz ?? az;
      // standing, and he can't get to his spot (somebody has it): he stands where he got to
      if ((m.setT = (m.setT || 0) - dt) < 0) { m.setT = .5; const d = Math.hypot(tx - m.x, tz - m.z);
        if (u.march || m.sx == null || d < .3) m.setN = 0; else { if (!m.setN || d < m.setD - .5) { m.setN = 0; m.setD = d; } if (++m.setN >= (m.way ? 10 : 4)) { m.setN = 0; m.sx = tx = m.x; m.sz = tz = m.z; m.way = null; } } }
      // a wall in the way: find a way round it (a path of his own, worked out now and then, a few men a step)
      if ((m.seeT = (m.seeT || 0) - dt) < 0) { m.seeT = .25 + Math.random() * .15;
        if (Math.hypot(tx - m.x, tz - m.z) > 2.5 && !lineClear(m.x, m.z, tx, tz)) {
          if ((!m.way || !m.way.length || Math.hypot(m.wayTo.x - tx, m.wayTo.z - tz) > 5) && pathBudget-- > 0) { m.way = pathFor(m.x, m.z, tx, tz); m.wayTo = { x: tx, z: tz }; } }
        else m.way = null; }
      if (m.way && m.way.length) { const w = m.way[0]; if (passed(m.way, m.x, m.z, 1.2)) m.way.shift(); else { tx = w.x; tz = w.z; } } }
    m.tx = tx; m.tz = tz;
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    // keep pace with the crew from the first step, close up quickly, ease into place
    const sp = duel ? duelPace(d) : Math.min(top, Math.max(u.speed, chase ? u.T.run * .9 : 0) + d * 1.6) * Math.max(.6, (paceFor(m.x, m.z) || .6) / Math.max(.45, paceFor(u.x, u.z))), v = Math.min(sp, d / dt);
    if (d > .02) { m.pvx = dx / d * v; m.pvz = dz / d * v; } else m.pvx = m.pvz = 0;
    // on the march, his place behind him (the column closing up for a gap): he eases off, he doesn't turn back for it
    if (u.march && !chase && !m.way && d < 7) { const hx = Math.sin(u.face), hz = Math.cos(u.face), f = m.pvx * hx + m.pvz * hz; if (f < 0) { m.pvx -= hx * f; m.pvz -= hz * f; } }
    m.vmax = top; m.prio = chase ? .6 : u.speed > .3 ? .5 : .3; m.faceWant = u.face;
  }
}
/** Loading: a man reloads standing (slower on the move), not in a melee or running away. */
function reload(u, dt) {
  if (u.melee.size || u.state === 'rout') return;
  for (const m of u.men) if (m.alive && !m.aboard && m.load < 1) m.load = Math.min(1, m.load + dt / (u.T.reload * (.9 + (m.i % 5) * .05)) * (u.speed > .2 ? .4 : 1));
}

/* ---------- the townsfolk ----------
 Each household comes out of its own door and runs by the streets for the royal road, the cart track east or the nearest
 church, whichever suits where it lives (nobody takes the trail: the pirates come that way). They keep to their own side
 of the street, give way to one another and to the men (squad.ts integrate), and slip in at the nearest door when they
 run into pirates or can get no further. */
const FOLK = { team: 1, state: 'ok', T: { speed: 3 }, face: 0 };
const SOUTH = { x: ROAD_END.x, z: ROAD_END.z + 14, way: null }, EAST = { x: LANE[LANE.length - 1].x, z: LANE[LANE.length - 1].z, way: null };
const DOORS = BUILDINGS.filter(b => b.loot && b.kind !== 'fort'), CHURCHES = BUILDINGS.filter(b => b.kind === 'church').map(b => ({ b, homes: 0 }));
/** The ways out of town, once a raid: everybody who takes one shares it from where it leaves the streets. */
function folkWays() { for (const [o, L, i] of [[SOUTH, ROAD, 0], [EAST, LANE, 1]]) if (!o.way) { o.x0 = L[i].x; o.z0 = L[i].z; o.way = route(o.x0, o.z0, o.x, o.z); } for (const c of CHURCHES) c.homes = 0; }
function refuge(b) { const r = Math.random();
  if (r < .6) for (const c of CHURCHES) if (c.homes < 7 && Math.hypot(c.b.doorX - b.doorX, c.b.doorZ - b.doorZ) < 55) { c.homes++; return c; }
  return b.x > 60 && r < .75 ? EAST : SOUTH; }
const front = (b, d) => ({ x: b.entrance.x + b.entrance.nx * d, z: b.entrance.z + b.entrance.nz * d });
/** Pirates ashore within r metres of a point. */
function pirates(x, z, r) { for (const u of W.units) if (u.team === 0 && live(u) && !u.boat && !u.onShip && (u.cx - x) ** 2 + (u.cz - z) ** 2 < r * r) return u; return null; }
/** Where on the way he runs next: his own line across the width of the street, not everybody on one. */
function aim(f) { const q = f.way[f.wi], n = f.way[f.wi + 1] || q; let dx = q.x - f.x, dz = q.z - f.z, L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  const ex = n.x - q.x, ez = n.z - q.z, M = Math.hypot(ex, ez); if (M > .1) { dx += ex / M; dz += ez / M; L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; }
  const w = n === q && f.to.b ? 0 : f.lat * clamp(clearance(q.x, q.z) - .7, 0, streetish(q) ? 2.6 : 1.7); f.tx = q.x + dz * w; f.tz = q.z - dx * w; f.nx = dx; f.nz = dz;
  if (w && !reach(q.x, q.z, f.tx, f.tz)) { f.tx = q.x; f.tz = q.z; } }
const streetish = q => q.z < ROAD[0].z && Math.abs(q.x) < 100;
function setWay(f, w) { f.way = w; f.wi = 0; aim(f); }
/** Off the street: the nearest door no pirate is at, rather away from them than past them. */
function hide(f, e) { let b = null, bs = 70;
  for (const d of DOORS) { if (d.taken || d.prog > 0) continue; const x = d.entrance.x, z = d.entrance.z, l = Math.hypot(x - f.x, z - f.z); if (l > 60 || pirates(x, z, 14)) continue;
    const s = l + (e && (x - f.x) * (e.cx - f.x) + (z - f.z) * (e.cz - f.z) > 0 ? 20 : 0); if (s < bs) { bs = s; b = d; } }
  if (!b) return false; f.to = { b }; const p = front(b, 1.9); setWay(f, route(f.x, f.z, p.x, p.z)); return true; }
/** Through a doorway: straight, a step at a time, nothing in the way. */
function stepTo(f, p, dt) { const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz), s = Math.min(d, 2.1 * dt); if (d > .01) { f.x += dx / d * s; f.z += dz / d * s; f.yaw = turn(f.yaw, Math.atan2(dx, dz), dt * 9); } f.v = s / dt || .01; return d - s < .05; }
function moveFolk(dt) {
  let paths = 1;   // ways worked out this step
  for (const f of W.folk) { if (f.gone || (f.delay -= dt) > 0) continue;
    if (f.at === 'home') { const b = f.home.b;   // pirates at the door: stay in and keep quiet
      if (b.taken || b.prog > 0 || f.tries > 8) { f.gone = true; continue; }
      if (pirates(b.doorX, b.doorZ, 16)) { f.tries++; f.delay = 4 + Math.random() * 4; continue; }
      if (b.openedAt == null) { b.openedAt = W.t; f.delay = .45; } f.at = 'out'; f.tries = 0; continue; }
    if (f.at === 'out') { if (!f.way && !f.home.way && paths > 0) { paths--; const o = f.to, p = front(f.home.b, 2.2), q = o.b ? front(o.b, 1.9) : { x: o.x0, z: o.z0 }, w = route(p.x, p.z, q.x, q.z); f.home.way = o.b ? w : w.concat(o.way); }
      if (stepTo(f, front(f.home.b, 2.2), dt) && f.home.way) { f.at = 'street'; f.on = true; setWay(f, f.home.way); f.lx = f.x; f.lz = f.z; }
      continue; }
    if (f.at === 'in') { if (stepTo(f, front(f.to.b, -.7), dt)) f.gone = true; continue; }
    if (f.z > BOUNDS.z1 + 8 || f.x > BOUNDS.x1 - 2) { f.gone = true; f.on = false; continue; }
    f.pvx = f.pvz = 0; f.faceWant = f.yaw;
    let dx = f.tx - f.x, dz = f.tz - f.z, d = Math.hypot(dx, dz); const last = f.wi >= f.way.length - 1;
    if (last && f.to.b && d < 1.6) {   // at the door: in, one after another
      const b = f.to.b; if (pirates(b.doorX, b.doorZ, 9)) { if (paths > 0) { paths--; hide(f, pirates(b.doorX, b.doorZ, 9)); } }
      else { if (b.openedAt == null) { b.openedAt = W.t; b.nextFolk = W.t + .45; } if (b.fT !== W.t) { b.fD0 = b.fT > W.t - .1 ? b.fD : 9; b.fD = 9; b.fT = W.t; } if (d < b.fD) b.fD = d;   // whoever stands nearest it first
        if (W.t >= (b.nextFolk || 0) && d < b.fD0 + .05) { b.nextFolk = W.t + (b.kind === 'church' ? .5 : .7); f.at = 'in'; f.on = false; } }
      if (d < .5) continue; }
    else if (!(last && f.to.b) && (d < 1.2 && (d < .5 || last || lineClear(f.x, f.z, f.way[f.wi + 1].x, f.way[f.wi + 1].z)) || d < 4 && dx * f.nx + dz * f.nz < 0)) { if (last) { if (!f.to.b) { f.gone = true; f.on = false; } continue; } f.wi++; aim(f); dx = f.tx - f.x; dz = f.tz - f.z; d = Math.hypot(dx, dz); }
    if ((f.chk -= dt) < 0) { f.chk = .5; const mv = Math.hypot(f.x - f.lx, f.z - f.lz); f.lx = f.x; f.lz = f.z; f.still = mv < .3 && !(last && f.to.b && d < 6) ? f.still + .5 : 0;
      const e = pirates(f.x + f.nx * 6, f.z + f.nz * 6, 13);
      if (e && !(f.to.b && f.fled) && paths > 0) { paths--; f.fled = hide(f, e); continue; }
      if (paths > 0 && (f.still >= 1.5 || d > 2 && !lineClear(f.x, f.z, f.tx, f.tz))) { paths--;   // held up, or pushed out of sight of his line: another way; then indoors
        if (f.still >= 1.5) { f.still = 0; f.lat = rnd(); f.tries++; } if (f.tries > 2) { f.tries = 0; f.fled = hide(f, null) || (f.gone = true, f.on = false, true); continue; }
        const q = f.way[f.wi], w = route(f.x, f.z, q.x, q.z), rest = f.way.slice(f.wi + 1); setWay(f, w.concat(rest)); continue; } }
    const v = f.spd * (paceFor(f.x, f.z) || .6) * (last && f.to.b ? clamp(d / 3, .35, 1) : 1); f.pvx = dx / (d || 1) * v; f.pvz = dz / (d || 1) * v; f.vmax = v * 1.15; } }

/* ---------- the defenders ---------- */
/** No pirate ashore: they march to where a boat is coming in, near enough to fire on the beach, else fall in by the plaza
 *  (each company its own ground), and never down to the water after a ship. */
const MUSTER = [[-10, 13], [10, 13], [0, -13], [-13, 0], [13, 0], [0, 15]];
function meet(u) {
  if (u.target) { u.target = null; u.charge = false; u.goal = null; u.way = []; }
  // a boat pulling away: down to the water's edge, and fire on her
  { let sk = null, sd = 230; for (const s of W.skiffs || []) if (inSight(s) && !(s.goal && s.goal.beach)) { const d = Math.hypot(s.x - u.cx, s.z - u.cz); if (d < sd) { sd = d; sk = s; } }
    if (sk) { if (sd < u.T.range * .55) { u.goal = null; u.way = []; u.face = Math.atan2(sk.x - u.cx, sk.z - u.cz); return; }
      if (u.goal && u.meetX === sk.id) return; const q = { x: sk.x, z: sk.z }; if (coastD(q.x, q.z) > -90) { pushAshore(q, 3); if (Math.hypot(q.x - u.cx, q.z - u.cz) > 5) { u.meetX = sk.id; goTo(u, q.x, q.z); } else { u.goal = null; u.way = []; } return; } } }
  let p = null, bd = 260; for (const s of W.skiffs || []) if (s.goal && s.goal.beach && (s.phase === 'row' || s.phase === 'beaching')) { const d = Math.hypot(s.goal.fx - u.cx, s.goal.fz - u.cz); if (d < bd) { bd = d; p = s.goal; } }
  if (p) { if (bd < 45) { if (u.goal) { u.goal = null; u.way = []; } u.face = Math.atan2(p.fx - u.cx, p.fz - u.cz); return; }
    if (u.goal && u.meetX === p.fx && u.meetZ === p.fz) return; u.meetX = p.fx; u.meetZ = p.fz; goTo(u, p.fx, p.fz); return; }
  const [x, z] = MUSTER[u.id % MUSTER.length]; if (!u.goal && Math.hypot(u.cx - PLAZA.x - x, u.cz - PLAZA.z - z) > 8) { goTo(u, PLAZA.x + x, PLAZA.z + z); u.meetX = null; } }
function think(u) {
  if (!fighting(u) || u.melee.size) return;
  if (u.post) { const f = u.post, near = W.units.filter(o => o.team === 0 && fighting(o) && !afloat(o) && Math.hypot(o.cx - f.x, o.cz - f.z) < 140);
    if (!near.length || (!W.alarm && !u.provoked)) { if (u.target) { u.target = null; u.charge = false; u.goal = null; u.way = []; } if (Math.hypot(u.cx - u.base.x, u.cz - u.base.z) > 6) { if (!u.goal) goTo(u, u.base.x, u.base.z); } else if (!u.goal) u.face = Math.atan2(f.dx, f.dz); return; }
    let e = near[0]; for (const o of near) if (dist(u, o) < dist(u, e)) e = o; const ed = dist(u, e);
    if (ed < 35 && u.state === 'ok') { if (u.target !== e || !u.charge) orderAttack(u, e, true); } else if (u.target !== e) { u.target = e; u.charge = false; u.stance = 'loose'; u.repath = 0; } return; }
  if (u.team === 1 && !W.alarm && !u.provoked) return;   // nor do sentries and garrisons before they have raised the alarm
  if (boatParty(u)) return;
  const crews = W.units.filter(o => o.team === 0 && fighting(o) && !afloat(o)); if (!crews.length) { meet(u); return; }
  if (errand(u, crews)) return;
  // go for whoever is nearest; soldiers favour a crew loaded with plunder
  let e = null, ed = 1e9; for (const c of crews) { const d = dist(u, c) * (u.type === 'soldiers' && c.loot ? .7 : 1) * (c === u.target ? .8 : 1); if (d < ed) { ed = d; e = c; } }
  ed = dist(u, e) - (u.charge && e === u.target ? 12 : 0);   // once at him, not off again for a few steps' difference
  const bold = u.type === 'soldiers' ? ed < 55 || e.state !== 'ok' : u.type === 'militia' ? ed < 35 || e.state !== 'ok' || (e.n < u.n * .8 && ed < 70) : e.state === 'rout' || (e.state === 'waver' && ed < 60);
  if (u.state === 'ok' && u.fatigue < .7 && bold) { if (u.target !== e || !u.charge) orderAttack(u, e, true); return; }
  if (u.target !== e || u.charge) { u.target = e; u.charge = false; u.stance = 'loose'; u.repath = 0; }
}

/* A crew with nothing to do falls on any enemy close by, as pirates would: it does not stand and trade shots. A crew on
 'hold' stays put; one breaking into a house defends the door; buccaneers keep their distance and shoot. */
function boldness(u) {
  if (!fighting(u) || u.state !== 'ok' || u.stance === 'hold' || u.type === 'bucc' || u.melee.size || (u.target && u.charge) || u.boat || u.onShip) return;
  // shot at: go for the men doing it, unless carrying plunder to the boats
  const sb = u.shotBy; if (sb && fighting(sb) && W.t - u.shotAt < 6 && dist(u, sb) < 130 && !u.loot && u.target !== sb) {
    const task = u.task; orderAttack(u, sb, true); u.resume = task; W.events.push({ kind: 'engage', u, v: sb }); return; }
  if (u.target || u.goal) return;
  const r = u.task && u.task.at ? 18 : 45; let e = null, ed = r;
  for (const o of W.units) if (o.team === 1 && fighting(o) && (W.alarm || o.provoked)) { const d = dist(u, o); if (d < ed) { ed = d; e = o; } }
  if (!e) return; const task = u.task; orderAttack(u, e, true); u.resume = task; W.events.push({ kind: 'engage', u, v: e });
}

/* ---------- the end ---------- */
/** She makes sail: whoever is on her deck, or in a boat close alongside, gets away with what he carries; anyone else is left behind (escape.ts away). */
export function sailAway() {
  if (W.result) return;
  const ours = W.units.filter(u => u.team === 0); let left = 0, leftLoot = 0;
  for (const u of ours) { let off = 0, not = 0; for (const m of u.men) if (m.alive) { if (away(m)) off++; else { not++; m.left = true; } }   // count the living, not u.n (a man killed this step would count twice)
    left += not; const g = off + not ? Math.round(u.loot * off / (off + not)) : 0; W.banked += g; if (not) leftLoot += u.loot - g; u.loot = 0; }
  const dead = ours.reduce((a, u) => a + u.men.filter(m => !m.alive).length, 0), men0 = ours.reduce((a, u) => a + u.n0, 0);
  W.result = { banked: W.banked, dead, left, leftLoot, men: men0 - dead - left, men0, alarm: W.alarm, t: W.t, sunk: W.ship.sunk, looted: BUILDINGS.filter(b => b.taken && b.loot).length };
  W.events.push({ kind: 'end', result: W.result });
}
// A squad loses its onShip flag before it gains its boat flag. Follow individual
// hands during that interval. A man still in the beach queue has no assigned seat.
export const ashore = m => m.alive && !m.aboard && !m.onShip && !(m.ride && m.seat >= 0);
/** Every living man of the squad is off, or close enough alongside to be taken off (for the sail-away button). */
export const atBoats = u => u.men.some(m => m.alive) && u.men.every(m => !m.alive || away(m));

/* ---------- setting up ---------- */
/** Squads of five per boat: 1 lands 30 men, 2 lands 60. Raise it to bring the mates' squads back. */
export const SQUADS_PER_BOAT = 1;
/** A house's search time (b.search) is for one boat's crew at its door, so the raid keeps its pace whatever the number above. */
const LOOT_MEN = 5 * SQUADS_PER_BOAT;
export const CREWS = [['Black Ned\u2019s boat', 'Black Ned\u2019s men', 'Gunner Hale\u2019s men', 'crew'], ['Calico\u2019s boat', 'Calico\u2019s men', 'Jenkins\u2019s men', 'crew'],
  ['Long Tom\u2019s boat', 'Long Tom\u2019s guns', 'Dutch Piet\u2019s guns', 'bucc'], ['The Frenchman\u2019s boat', 'The Frenchman\u2019s men', 'Le Basque\u2019s men', 'crew'],
  ['Old Sam\u2019s boat', 'Old Sam\u2019s men', 'Whistling Dick\u2019s men', 'crew'], ['The jolly boat', 'Diego\u2019s men', 'One-eyed Will\u2019s men', 'crew']];
export function setupRaid(o: any = {}) {
  LANDING.x = COVE.x; LANDING.z = COVE.z + 14;   // (a raid from the sea may land elsewhere: boats.ts moves it)
  const nSq = Math.max(1, Math.min(12, o.squads || 6 * SQUADS_PER_BOAT));
  W.ship = { x: -585, z: -350, hdg: Math.PI / 2, spd: 0, goal: null, target: null, ammo: 'round', load: [1, 1], balls: [], why: '', fired: 0, hull: 100, sunk: false };
  Object.assign(W, { t: 0, events: [], pending: [], spawns: [], piles: [], folk: [], alarm: false, alarmT: 0, why: '', banked: 0, result: null, soldiersAt: 0, str: 1, fromSea: false, landed: false, fireSaid: -99, shot: 'round' }); resetEscape();   // fromSea: the raid began aboard (boats.ts startAboard); landed: a boat has put men ashore
  W.units = []; uid = 0; W.buildings = BUILDINGS; setupSkiffs();
  for (const b of BUILDINGS) {
    if (b.loot0 === undefined) b.loot0 = b.loot; b.loot = b.loot0; b.fire = b.burn = 0; b.burning = b.burnt = b.stove = b.ashes = false; b.stage = b.towerHits = 0; b.towerAt = null; b.fireAt = null;
    b.taken = !b.loot; b.prog = 0; b.breach = 0;
    b.openedAt = null; b.nextEntry = b.nextExit = b.nextFolk = 0;
  }
  // (made ready ahead, the battle still going on: the forts go on loading at sea, and are asked again when you land)
  for (const f of FORTS) { f.manned = f.ourSaid = f.fireSaid = false; f.load = f.seaLoad ?? 1; if (!o.ahead) f.seaLoad = undefined; f.breach = 0; f.lost = 0; f.silenced = false; }
  // six boats' crews of SQUADS_PER_BOAT squads of five (the captain's, then his mate's); Long Tom's are buccaneers
  // (from the sea: as many squads as her crew spares, nSq; the captains' squads first, then the mates')
  for (let q = 0; q < nSq; q++) { const i = q % 6, h = Math.floor(q / 6), [boat, a, b, ty] = CREWS[i], nm = h ? b : a;
    const p = { x: LANDING.x - 31 + i * 11.5 + h * 5, z: LANDING.z + 2 + h * 9 }; pushAshore(p, 4);   // each squad its own patch of sand
    const u = makeUnit(0, ty, nm, 5, p.x, p.z, 0); u.crew = boat; u.boatIdx = i; u.half = h; W.units.push(u); initSquad(u, true); }
  // sentries: where the trail comes into the streets, the plaza, the head of the quay; a lookout on the hill over the bay mouth
  [['Centinelas del camino', -104, 14, -Math.PI / 2, 0], ['Centinelas de la plaza', 2, 12, Math.PI, 0], ['Centinelas del muelle', QUAY.x, -51, 0, 0], ['Vigía del cerro', LOOKOUT.x, LOOKOUT.z, Math.PI, 420]]
    .forEach(([nm, x, zz, f, sea]) => { const p = postAt(x, zz, 1.8), u = makeUnit(1, 'sentry', nm, 2, p.x, p.z, f); u.sea = sea; standAt(u); W.units.push(u); });
  // each fort's garrison stands by its gate
  for (const f of FORTS) { const p = postAt(f.doorX + f.dx * 2.5, f.doorZ + f.dz * 2.5, 2.4, hAt(f.doorX + f.dx, f.doorZ + f.dz), f), u = makeUnit(1, f.garrison >= 12 ? 'soldiers' : 'militia', 'Guarnición: ' + f.name.replace(/^(Castillo|Fuerte|Batería) de /, ''), f.garrison, p.x, p.z, Math.atan2(f.dx, f.dz));
    u.post = f; standAt(u); u.sea = 240; W.units.push(u); }
  return W;
}

/* ---------- the sloop offshore ----------
 Four guns a side (6-pounders). She turns to bring a broadside to bear (at anchor, by a spring on her cable; under way, by
 the helm) and fires when it bears and the guns are loaded. Round shot reaches 480 m and skips on along the ground after it
 lands; grape is a cone of small balls, deadly inside 170 m. Neither cares whose men it falls among. */
export const SHIP = RS;   // her class's guns, reload, speed, turning and draught (vessel.ts: the battle's ship, or the sloop)
const deep = (x, z) => hAt(x, z) < SHIP.draught;
/** Deep enough for her whole length: her middle, and her bow and stern on this heading. */
/** The least water under her (metres, deeper = larger) at her middle, bow and stern. */
const hullDepth = (x, z, h) => { const k = RS.L * .42, sx = Math.sin(h) * k, sz = Math.cos(h) * k; return -Math.max(hAt(x, z), hAt(x + sx, z + sz), hAt(x - sx, z - sz)); };
const hullDeep = (x, z, h) => { const k = RS.L * .42, sx = Math.sin(h) * k, sz = Math.cos(h) * k; return deep(x, z) && deep(x + sx, z + sz) && deep(x - sx, z - sz); };
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
export function orderSail(x, z) { const S = W.ship; S.target = null; S.why = '';
  // stop short of the shoals: walk back along the line toward her until the water is deep enough
  let tx = x, tz = z; for (let k = 0; k < 60 && !hullDeep(tx, tz, Math.atan2(tx - S.x, tz - S.z)); k++) { tx += (S.x - tx) * .08; tz += (S.z - tz) * .08; }
  S.goal = { x: tx, z: tz }; S.legs = null; }
/** t: a unit, a building, or a point { x, z } on land. */
export function orderBombard(t) { const S = W.ship; S.target = t; S.goal = null; S.legs = null; S.why = ''; }
export function ceaseFire() { W.ship.target = null; W.ship.why = ''; }
export function setShot(a) { W.ship.ammo = W.shot = a; }
export const targetPoint = t => !t ? null : t.men ? (live(t) ? { x: t.cx, z: t.cz } : null) : t.w !== undefined && t.d !== undefined && !t.pile ? { x: t.x, z: t.z } : { x: t.x, z: t.z };
function shipStep(dt) {
  const S = W.ship; if (!S) return;
  // guns waiting their turn, and shot in flight (a gun fires when its shot's t passes 0)
  for (let i = S.balls.length - 1; i >= 0; i--) { const b = S.balls[i]; b.t += dt; if (!b.fly) { if (b.t < 0) continue; leave(b); } if (b.t >= b.tf) { S.balls.splice(i, 1); land(b); } }
  if (S.sunk) { S.spd = 0; S.target = null; S.goal = null; return; }
  if (S.helm) { if (S.hull <= 0) { S.sunk = true; W.events.push({ kind: 'sunk' }); } return; }   // (she is sailed and fought by the battle's own hand: game/port.ts)
  for (let i = 0; i < 2; i++) S.load[i] = Math.min(1, S.load[i] + dt / SHIP.reload);
  let wantHdg = null, want = 0;
  const tp = targetPoint(S.target); if (S.target && !tp) S.target = null;
  if (tp) { const d = Math.hypot(tp.x - S.x, tp.z - S.z), brg = Math.atan2(tp.x - S.x, tp.z - S.z), range = SHIP.range[S.ammo];
    if (d > range * .95) { // out of reach: stand in toward it while the water is deep enough
      wantHdg = brg; want = SHIP.speed;
      const ax = S.x + Math.sin(S.hdg) * (RS.L * .5 + 6), az = S.z + Math.cos(S.hdg) * (RS.L * .5 + 6); if (!deep(ax, az)) { want = 0; S.why = 'shoal'; } else S.why = ''; }
    else { S.why = '';
      const rel = wrapA(brg - S.hdg), side = rel > 0 ? 1 : 0; wantHdg = brg - (side ? 1 : -1) * Math.PI / 2;
      if (Math.abs(wrapA(wantHdg - S.hdg)) < .12 && S.load[side] >= 1) broadside(side, tp, d); } }
  else if (S.goal) { const d = Math.hypot(S.goal.x - S.x, S.goal.z - S.z); wantHdg = Math.atan2(S.goal.x - S.x, S.goal.z - S.z); const more = S.legs?.length || 0; want = d > 8 ? S.legs ? Math.min(6.5, SHIP.speed + (more ? 90 : d) / 26) : SHIP.speed : 0;   // (standing in from the sea she carries her way in, and takes it off as she nears her berth)
    if (d < (more ? 25 : 8)) { S.goal = more ? S.legs.shift() : null; if (!S.goal) S.legs = null; } }
  // an enemy in reach while she lies at anchor: a spring on the cable brings her broadside round to him (port.ts stepAshore)
  else if (S.threat) { const brg = Math.atan2(S.threat.x - S.x, S.threat.z - S.z), a = brg - Math.PI / 2, b = brg + Math.PI / 2; wantHdg = Math.abs(wrapA(a - S.hdg)) < Math.abs(wrapA(b - S.hdg)) ? a : b; if (Math.abs(wrapA(wantHdg - S.hdg)) < .06) wantHdg = null; }
  // a big ship turns hard on the spot (way off her) rather than swinging her ends across a shoal; she never turns her
  // bow or stern onto shallower ground than it lies on now
  if (wantHdg != null) { const err = wrapA(wantHdg - S.hdg), tr = RS.turn * (S.spd > 1 ? 1 : .6), h1 = S.hdg + clamp(err, -dt * tr, dt * tr);
    if (hullDeep(S.x, S.z, h1) || hullDepth(S.x, S.z, h1) >= hullDepth(S.x, S.z, S.hdg) - 1e-3) S.hdg = h1;
    const sharp = Math.abs(err); if (sharp > .5) want = Math.min(want, RS.L > 22 ? .35 : .9); if (sharp > 1.2) want = Math.min(want, RS.L > 22 ? .2 : .6); }
  if (S.hull <= 0 && !S.sunk) { S.sunk = true; W.events.push({ kind: 'sunk' }); }   // (sunk by the ships outside)
  S.spd += clamp(want - S.spd, -dt * .5, dt * .3);
  const nx = S.x + Math.sin(S.hdg) * S.spd * dt, nz = S.z + Math.cos(S.hdg) * S.spd * dt;
  // a move into deep water, or (touching ground) one that is no shallower under her than where she lies: she works off;
  // held fast for 8 s with nowhere better to go, she gives up the order
  if (hullDeep(nx, nz, S.hdg) || hullDepth(nx, nz, S.hdg) >= hullDepth(S.x, S.z, S.hdg) - 1e-3) { S.x = nx; S.z = nz; S.stuckT = 0; }
  else { if (S.spd > .5) S.why = 'shoal'; S.spd = 0; S.stuckT = (S.stuckT || 0) + dt; if (S.goal && S.stuckT > 8) { S.goal = null; S.stuckT = 0; } }
}
/** Does a ball coming down at (x, z) strike her? The sloop as always (within 8 m of her middle); a bigger ship within her
 *  own outline, a metre or so to spare (her side and the boats alongside). */
function onHull(S, x, z) { if (RS.kind === 'sloop') return Math.hypot(S.x - x, S.z - z) < 8;
  const dx = x - S.x, dz = z - S.z, c = Math.cos(S.hdg), s = Math.sin(S.hdg), lx = dx * c - dz * s, lz = dx * s + dz * c;
  return lz > RS.Z0 - 1.5 && lz < RS.Z1 + 1.5 && Math.abs(lx) < RS.halfW(lz) + 1.5; }
function broadside(side, tp, d) {
  const S = W.ship, sg = side ? 1 : -1, grape = S.ammo === 'grape';
  S.load[side] = 0; S.fired++; if (!W.alarm) raiseAlarm('guns');
  // the guns go off as raggedly as in the naval battles (sim/broadside.ts): each is laid as it fires (leave)
  const { times, dur, order } = ragged(RS.battery, g => (RS.Z1 - g.z) / RS.L), sd = grape ? .07 * d + 2 : .016 * d + 1.5;
  order.forEach((g, i) => { const wait = Math.min(dur, times[i] + hangFire());
    for (let k = 0; k < (grape ? 7 : 1); k++) S.balls.push({ gun: g, n: i, lead: !k, sg, lb: g.lb, grape, t: -wait, tf: 1e9, tgt: S.target, tx: tp.x, tz: tp.z, ox: gauss() * sd, oz: gauss() * sd }); });
}
/** A gun goes off: from where its muzzle is now, at where its target is now (give or take its aim, ox and oz), by the naval
 *  guns' own ballistics, over whatever stands between. */
function leave(b) {
  const S = W.ship;
  if (b.boat) { const k = b.boat, v = (k.speed || 0) * Math.hypot(k.x - b.from.x, k.z - b.from.z) / 300; b.x1 = k.x + Math.sin(k.hdg) * v + b.ox; b.z1 = k.z + Math.cos(k.hdg) * v + b.oz; b.y1 = 0; }
  else if (b.atShip) { const d = Math.hypot(S.x - b.from.x, S.z - b.from.z); b.x1 = S.x + Math.sin(S.hdg) * S.spd * (d / 300) + b.ox; b.z1 = S.z + Math.cos(S.hdg) * S.spd * (d / 300) + b.oz; b.y1 = onHull(S, b.x1, b.z1) ? 1.5 : 0; }
  else if (b.from) { const tp = targetPoint(b.tgt) || { x: b.tx, z: b.tz }; b.x1 = tp.x + b.ox; b.z1 = tp.z + b.oz; }   // a taken fort's guns, in your hands
  else { const fx = Math.sin(S.hdg), fz = Math.cos(S.hdg), g = b.gun, tp = targetPoint(b.tgt) || { x: b.tx, z: b.tz };
    b.x0 = S.x + fz * b.sg * g.x + fx * g.z; b.z0 = S.z - fx * b.sg * g.x + fz * g.z; b.y0 = g.y; b.x1 = tp.x + b.ox; b.z1 = tp.z + b.oz; }
  const wall = b.atShip ? null : inside(b.x1, b.z1, .4);
  if (!b.atShip) b.y1 = Math.max(0, hAt(b.x1, b.z1)) + (wall && !wall.pile ? wall.h * .45 : 0);
  b.L = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) || 1; b.dx = (b.x1 - b.x0) / b.L; b.dz = (b.z1 - b.z0) / b.L;
  const clear = (s, y) => { const x = b.x0 + b.dx * s, z = b.z0 + b.dz * s, g = hAt(x, z); if (g > 0 && y < g + Math.min(1, (b.L - s) * .025)) return false;
    const w = inside(x, z, 1); return !w || w === wall || w === b.from || w.pile || y > hAt(w.x, w.z) + w.h + 2; };
  b.fly = layShot(b.grape ? 'grape' : 'round', b.L, b.y0, b.y1, clear); b.tf = b.fly.tf;
  W.events.push({ kind: 'gun', b });
}
/** A ball the battle's own guns sent ashore (shore.ts), at the place it struck. */
export const strikeShot = b => land(b);
/** Where a ball comes down: a wall, the water, or the ground and whoever stands on it (and on, if it skips). */
function land(b) {
  const x = b.x1, z = b.z1;
  if (b.atShip) { const S = W.ship; // a fort's shot at the sloop: a hit if it falls within her length
    if ((b.boat || Math.random() < .1) && hitBoat(x, z, b)) return;
    if (!S.sunk && onHull(S, x, z)) { S.hull = Math.max(0, S.hull - (2.5 + Math.random() * 2) * (W.fromSea ? .3 : 1) / RS.tough);   // (from the sea it is the battle's own hull, and has to last)
      W.events.push({ kind: 'shiphit', x, z, from: b.from, b });
      if (S.hull <= 0) { S.sunk = true; W.events.push({ kind: 'sunk' }); } }
    else W.events.push({ kind: 'splash', x, z, grape: false, b });
    return; }
  const hit = b.wall !== undefined ? b.wall : inside(x, z, .4);
  const near = (px, pz, r) => { for (const u of W.units) if (live(u) && Math.hypot(u.cx - px, u.cz - pz) < r) u.shock += b.grape ? .6 : 2.5; };
  if (hit && !hit.pile) { if (!b.grape) hit.breach = Math.min(1, (hit.breach || 0) + (hit.kind === 'fort' ? .05 : .12)); near(x, z, 18); if (!b.grape) struck(hit, x, z); W.events.push({ kind: 'impact', x, z, wall: hit, grape: b.grape, b }); return; }
  if (hAt(x, z) < -.3) { W.events.push({ kind: 'splash', x, z, grape: b.grape, b }); return; }
  // round shot skips on for twenty-odd metres at a man's height; grape stops where it falls
  const len = b.grape ? 1.5 : 32, rad = b.grape ? 1 : 1.35, killed = [];
  for (const u of W.units) { if (!live(u) || Math.hypot(u.cx - (x + b.dx * len / 2), u.cz - (z + b.dz * len / 2)) > len / 2 + 25) continue;
    for (const m of u.men) { if (!m.alive || m.aboard || m.indoors || killed.length >= (b.grape ? 2 : 5)) continue;
      const px = m.x - x, pz = m.z - z, s = clamp(px * b.dx + pz * b.dz, 0, len), ex = px - b.dx * s, ez = pz - b.dz * s;
      if (ex * ex + ez * ez < rad * rad && Math.random() < (b.grape ? .6 : .8)) { killed.push(m); } } }
  for (const m of killed) { if (!b.grape) m.blown = { x: b.dx, z: b.dz, k: 1 }; kill(m); }
  near(x, z, b.grape ? 10 : 20);
  W.events.push({ kind: 'impact', x, z, grape: b.grape, dx: b.dx, dz: b.dz, len, killed, b });
}

/* ---------- fire, and the churches' towers ----------
 Hot iron, broken lamps and scattered hearths: a shot into a house may set it alight, thatch and stores soonest. It takes half a
 minute to get hold and two or three to burn out. While it burns the plunder in it burns too, its walls grow weaker (quicker to
 search, while there is anything left), and the wind may carry it to the houses to leeward. A church's bell tower takes three shots
 or so through it: it stands a moment, then drops, and whoever is under it is killed. */
const TINDER = { hut: .5, warehouse: .36, house: .24, row: .24, governor: .2, customs: .24, church: .14 };
const WIND = { x: -.406, z: .914 }, MOST_FIRES = 9;
/** The way the wind blows (view.ts), for the sparks. */
export function setLandWind(x, z) { WIND.x = x; WIND.z = z; }
function ignite(b, x, z) { if (b.burning || b.burnt || !TINDER[b.kind] || BUILDINGS.reduce((n, q) => n + (q.burning ? 1 : 0), 0) >= MOST_FIRES) return false;
  b.burning = true; b.fire = .05; b.fireAt = { x, z }; W.events.push({ kind: 'fire', b });
  for (const f of W.folk) if (f.at === 'home' && f.home.b === b) f.delay = Math.min(f.delay, Math.random() * 2);   // everybody out
  return true; }
function struck(b, x, z) {
  if (Math.random() < (TINDER[b.kind] || 0)) ignite(b, x, z);
  if (b.belfry && !b.towerAt) { const d = Math.hypot(x - b.belfry.x, z - b.belfry.z); b.towerHits += d < b.belfry.r + 2 ? 1 : .5; W.events.push({ kind: 'towerhit', b }); if (b.towerHits >= 3) b.towerAt = W.t + 1.5; }
}
let fireT = 0;
function fires(dt) {
  for (const b of BUILDINGS) {
    if (b.towerAt && b.towerAt > 0 && W.t >= b.towerAt) { b.towerAt = -1; W.events.push({ kind: 'towerfall', b }); silenceBell(b, 'down'); const T = b.belfry;
      for (const u of W.units) for (const m of u.men) if (m.alive && !m.aboard && !m.indoors && Math.hypot(m.x - T.x, m.z - T.z) < T.r + 2.5) { m.blown = { x: m.x - T.x, z: m.z - T.z, k: .5 }; kill(m); } }
    if (!b.burning) continue;
    b.fire = b.burn < .85 ? Math.min(1, b.fire + dt / 28) : Math.max(.06, 1 - (b.burn - .85) / .15);
    b.burn = Math.min(1, b.burn + dt * (.25 + .75 * b.fire) / 150);
    if (b.loot0 && !b.taken) { b.loot = Math.round(b.loot0 * Math.max(0, 1 - 1.15 * b.burn) / 10) * 10; if (!b.loot) { b.taken = b.ashes = true; W.events.push({ kind: 'burnt', b }); } }
    b.breach = Math.max(b.breach || 0, Math.min(.9, b.burn * .9));
    const st = b.burn >= 1 ? 3 : b.burn > .62 ? 2 : b.burn > .28 ? 1 : 0; if (st > b.stage) { b.stage = st; W.events.push({ kind: 'charred', b, char: [0, .4, .75, 1][st] }); }
    if (b.burn >= 1) { b.burning = false; b.burnt = true; b.fire = 0; }
  }
  if ((fireT += dt) < 1) return; fireT = 0;
  for (const b of BUILDINGS) { if (!b.burning || b.fire < .7) continue;
    for (const o of BUILDINGS) { if (o === b || o.burning || o.burnt || !TINDER[o.kind]) continue; const gx = Math.max(0, Math.abs(o.x - b.x) - (o.w + b.w) / 2), gz = Math.max(0, Math.abs(o.z - b.z) - (o.d + b.d) / 2), gap = Math.hypot(gx, gz); if (gap > 11) continue;
      const L = Math.hypot(o.x - b.x, o.z - b.z) || 1, lee = ((o.x - b.x) * WIND.x + (o.z - b.z) * WIND.z) / L; if (lee < -.2) continue;
      if (Math.random() < .011 * TINDER[o.kind] / .24 * (.4 + lee) * (1 - gap / 14)) ignite(o, clamp(b.x, o.x - o.w / 2, o.x + o.w / 2), clamp(b.z, o.z - o.d / 2, o.z + o.d / 2)); } }
}

/* ---------- a fort you have taken ----------
 Three men or more by its gate, and not at blows with anybody, heave its guns round and serve them: at the nearest company in reach, never
 one close to your own men. They leave it, and the guns are still. */
const OWN_CLEAR = 28;
function ourGuns(f, dt) {
  if (!f.taken || f.breach >= 1 || !W.alarm) return;
  let hands = 0; for (const u of W.units) if (!u.team && fighting(u) && !u.melee.size && !u.task) for (const m of u.men) if (m.alive && !m.passage && !m.aboard && !m.onShip && Math.hypot(m.x - f.doorX, m.z - f.doorZ) < 20) hands++;
  const was = f.manned; f.manned = hands >= 3; if (!f.manned) return; if (!was) f.load = Math.min(f.load, .55);
  f.load = Math.min(1, f.load + dt / FORT_RELOAD); if (f.load < 1) return;
  let tg = null, td = f.range; for (const u of W.units) { if (!u.team || !fighting(u) || u.men.every(m => !m.alive || m.indoors)) continue; const d = Math.hypot(u.cx - f.x, u.cz - f.z); if (d >= td || d < 32) continue;
    { const r = Math.max(f.w, f.d) * .75 / d; if (!sight(f.x + (u.cx - f.x) * r, f.z + (u.cz - f.z) * r, u.cx, u.cz)) continue; }   // (nor through the houses)
    if (W.units.some(o => !o.team && live(o) && o.men.some(m => m.alive && !m.onShip && !m.indoors && Math.hypot(m.x - u.cx, m.z - u.cz) < OWN_CLEAR))) continue; td = d; tg = u; }
  if (!tg) return;
  f.load = 0; const a = Math.atan2(tg.cx - f.x, tg.cz - f.z), grape = td < 150, sd = grape ? .035 * td + 1.5 : .015 * td + 1, n = Math.max(1, Math.round(f.guns * (1 - (f.lost || 0)))), balls = [], all = [];
  const { times, dur, order } = ragged(Array.from({ length: n }, (_, g) => g), g => g / f.guns);
  order.forEach((g, i) => { const x0 = f.x + Math.sin(a) * (f.w / 2 + 1) + Math.cos(a) * (g - n / 2) * 3, z0 = f.z + Math.cos(a) * (f.d / 2 + 1) - Math.sin(a) * (g - n / 2) * 3, wait = Math.min(dur, times[i] + hangFire());
    for (let k = 0; k < (grape ? 6 : 1); k++) { const b = { lead: !k, n: i, x0, z0, y0: hAt(f.x, f.z) + f.h, t: -wait, tf: 1e9, grape, atShip: false, from: f, tgt: tg, tx: tg.cx, tz: tg.cz, lb: FORT_LB, ox: gauss() * sd, oz: gauss() * sd }; all.push(b); if (!k) balls.push(b); } });
  W.ship.balls.push(...all); W.events.push({ kind: 'fortfire', f, ours: true, tg, balls, all, rx: Math.sin(a), rz: Math.cos(a) });
}

/* ---------- the forts' guns ----------
 Each fort's guns look out over the water. Once the town is up they fire at the sloop whenever she is in reach (castle 320 m,
 Santiago 300, the battery 260), a few guns every half minute. Stove-in walls (her shot) or the gate forced and the fort
 stripped (her crews) silence them. At a black flag they wait for nobody: they open as soon as she is within FLAG_REACH times that. */
function forts(dt) {
  const S = W.ship;
  for (const f of FORTS) {
    if (!f.silenced && (f.taken || f.breach >= 1)) { f.silenced = true; W.events.push({ kind: 'silenced', f, how: f.taken ? 'taken' : 'breached' }); }
    if (f.silenced) { ourGuns(f, dt); continue; }
    f.load = Math.min(1, f.load + dt / FORT_RELOAD);
    if (!S || !W.alarm && !S.black) continue;
    let d = S.sunk ? 1e9 : Math.hypot(S.x - f.x, S.z - f.z), T = S; const ship = d <= f.range * (S.black ? FLAG_REACH : 1);
    // the boats pulling out, when they are nearer than she is or she is out of reach; else every other time
    let sk = null, bd = f.range * .85; if (W.alarm && W.landed !== false) for (const k of W.skiffs || []) if (k.ship && inSight(k)) { const e = Math.hypot(k.x - f.x, k.z - f.z); if (e < bd) { bd = e; sk = k; } }
    if (sk && (!ship || (f.turn = !f.turn))) { T = sk; d = bd; } else if (!ship) continue;
    if (!W.alarm) raiseAlarm('flag'); if (f.load < 1) continue;
    f.load = 0; const a = Math.atan2(T.x - f.x, T.z - f.z), sd = T === S ? .04 * d + 5 : .026 * d + 3, balls = [];
    const { times, dur, order } = ragged(Array.from({ length: Math.max(1, Math.round(f.guns * (1 - (f.lost || 0)))) }, (_, g) => g), g => g / f.guns);   // as raggedly as a ship's
    order.forEach((g, i) => { const mx = f.x + Math.sin(a) * (f.w / 2 + 1) + Math.cos(a) * (g - f.guns / 2) * 3, mz = f.z + Math.cos(a) * (f.d / 2 + 1) - Math.sin(a) * (g - f.guns / 2) * 3;
      balls.push({ lead: true, n: i, x0: mx, z0: mz, y0: hAt(f.x, f.z) + f.h, t: -Math.min(dur, times[i] + hangFire()), tf: 1e9, grape: false, atShip: true, boat: T === S ? null : T, from: f, lb: FORT_LB, ox: gauss() * sd, oz: gauss() * sd }); });
    S.balls.push(...balls); W.events.push({ kind: 'fortfire', f, boat: T !== S, balls, rx: Math.sin(a), rz: Math.cos(a) });
  }
}
