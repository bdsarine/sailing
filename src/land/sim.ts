// @ts-nocheck
// The raid: crews of twelve come ashore at dawn, slip into a sleeping Spanish town, break into its church, houses and
// warehouses, and carry what they find back to the boats before the militia turn out and the soldiers come from the fort.
// No rendering here: the view reads W and drains W.events for smoke, sound and news.
import { enterBuilding, stepDoorways } from './doorway';
import { RS } from './vessel';
import { ragged, hangFire, layShot } from '../sim/broadside';
import { pathFor } from './nav';
import { stepSquads, setDest, orderGroupMove, orderStop, initSquad, doorSpot, free } from './squad';
import { setupSkiffs, stepBoats } from './boats';
import { coverAt, BOUNDS, BUILDINGS, COVE, PLAZA, ROAD, LOOKOUT, FORTS, path, pushOut, pushAshore, paceAt, clearFine, hAt, inside } from './terrain';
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
    lastLoss: -99, routT: 0, rallied: false, think: Math.random(), speed: 0, loot: 0, fireT: 0, fireTgt: null, spotT: 0, spotted: false, provoked: false, eff: T.morale, repath: 0, crumbs: [], base: { x, z }, men: [] };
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
const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cz - b.cz);
const foesOf = u => W.units.filter(o => o.team !== u.team && fighting(o));

/* ---------- orders ---------- */
// the player's squads go through squad.ts (anchor, formation, slots); the enemy's units walk their anchor here
function goTo(u, x, z) { if (u.team === 0) { setDest(u, x, z); return; } u.goal = { x, z }; u.way = pathFor(u.x, u.z, x, z); }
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
  homes.forEach((h, i) => W.spawns.push({ at: W.t + 15 + i * 11, make: () => makeUnit(1, 'militia', ['Milicia del puerto', 'Milicia de la plaza', 'Milicia de San José', 'Vecinos armados', 'Milicia del camino'][i], 8, h.doorX, h.doorZ, 0) }));
  W.soldiersAt = W.t + 90; // the companies quartered up the royal road come in at the south edge of the map; they have a way to march yet
  ['Compañía del camino real', 'Segunda compañía'].forEach((nm, i) =>
    W.spawns.push({ at: W.soldiersAt + i * 30, make: () => makeUnit(1, 'soldiers', nm, 12, ROAD_END.x + rnd(4), ROAD_END.z - 4 - i * 3, Math.PI) }));
  // the townsfolk run for the road
  for (const b of BUILDINGS) if (b.kind === 'house' || b.kind === 'governor') { const out = pathFor(b.doorX, b.doorZ, ROAD[0].x, ROAD[0].z); for (let k = 0; k < 2; k++) {
    const f = { x: b.doorX + rnd(1.5), z: b.doorZ + rnd(1.5), yaw: 0, v: 0, gone: false, delay: Math.random() * 20, i: W.folk.length };
    f.way = out.map(q => ({ x: q.x, z: q.z })).concat(ROAD.slice(1).map(q => ({ x: q.x + rnd(3), z: q.z })), [{ x: ROAD_END.x, z: ROAD_END.z + 30 }]); W.folk.push(f); } }
}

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
    if (!p.by) { kill(m); continue; }                                   // a musket ball
    if (!p.by.alive || p.by.indoors) continue;
    if (p.cut) { m.hp--; m.stagT = t; W.events.push({ kind: 'cut', m, by: p.by }); if (m.hp <= 0) kill(m, p.by); else m.unit.shock += .4; }
    else { m.parryT = t; W.events.push({ kind: 'parry', m, by: p.by }); } }
  for (const u of W.units) { morale(u, dt); reload(u, dt); if (u.team) moveMen(u, dt); }
  stepDoorways(W.units, t, dt);
  stepSquads(dt); stepBoats(dt);   // the player's squads, then everyone's avoidance and steps (squad.ts); the boats (boats.ts)
  moveFolk(dt); shipStep(dt); forts(dt);
  // nobody left ashore: the raid is over
  // (a raid from the sea starts with everyone aboard: it is not over until somebody has been ashore)
  if ((!W.fromSea || W.landed) && !W.units.some(u => u.team === 0 && fighting(u) && !u.onShip)) sailAway();
}

function centre(u) { let x = 0, z = 0, n = 0;
  for (const m of u.men) if (m.alive && !m.aboard) {
    // Keep the squad anchor and its flag in the street even when the last man is inside.
    x += m.passage ? u.x : m.x; z += m.passage ? u.z : m.z; n++;
  }
  u.n = n; if (n) { u.cx = x / n; u.cz = z / n; } else if (u.state !== 'gone') { u.state = 'gone'; W.events.push({ kind: 'gone', u }); } }

/* ---------- moving the anchor along its path ---------- */
function moveUnit(u, dt) {
  if (u.state === 'gone') return;
  let run = u.stance === 'rush' || u.charge;
  if (u.state === 'rout') { run = true; u.routT += dt;
    if (!u.goal) { const exit = u.team === 0 ? { x: LANDING.x + rnd(10), z: LANDING.z } : { x: ROAD_END.x, z: ROAD_END.z + 20 }; goTo(u, exit.x, exit.z); } }
  else if (u.melee.size) { u.speed = 0; u.x += (u.cx - u.x) * Math.min(1, dt); u.z += (u.cz - u.z) * Math.min(1, dt); return; }
  else if (u.target && !u.hold) { const tg = u.target;
    if (!live(tg) || (tg.state === 'rout' && u.team === 0)) { u.target = null; u.charge = false; if (u.team === 0 && u.stance === 'rush') u.stance = 'loose'; u.goal = null; u.way = [];
      const r = u.resume; u.resume = null; if (r && r.kind === 'raid' && !r.b.taken) orderRaid(u, r.b); else if (r && r.kind === 'boats') orderBoats(u); }
    else { const d = dist(u, tg), want = u.charge ? 0 : u.T.range * (u.team ? .38 : .6);
      if (d > want + 4) { if ((u.repath -= dt) < 0 || !u.goal) { u.repath = 1.5; const k = want / (d || 1); goTo(u, tg.cx + (u.cx - tg.cx) * k, tg.cz + (u.cz - tg.cz) * k); } }
      else { u.goal = null; u.way = []; } u.face = Math.atan2(tg.cx - u.cx, tg.cz - u.cz); } }
  if (u.team === 0) return;   // the squad's anchor walks its way in squad.ts
  if (!u.goal || !u.way.length) { u.speed = 0; u.goal = null; return; }
  const wp = u.way[0], dx = wp.x - u.x, dz = wp.z - u.z, d = Math.hypot(dx, dz);
  if (d < 1.5) { u.way.shift(); if (!u.way.length) { u.goal = null; u.speed = 0; } return; }
  u.face = turn(u.face, Math.atan2(dx, dz), dt * 8);
  // wait for stragglers; plunder is heavy
  let lag = 0, n = 0; for (const m of u.men) if (m.alive && !m.aboard && n < 6) { const s = slot(u, m.si ?? m.i); lag += Math.hypot(s.x - m.x, s.z - m.z); n++; }
  lag = n ? lag / n : 0;
  const v = (run ? u.T.run * (1 - .4 * u.fatigue) : u.T.speed) * paceAt(u.x, u.z) * clamp(1.5 - lag / 10, .75, 1) * (1 - Math.min(.35, u.loot / 9000)) * (u.state === 'waver' ? .85 : 1);
  const s = Math.min(d, v * dt); u.x += dx / d * s; u.z += dz / d * s; u.speed = s / dt;
  // breadcrumbs, so men cut off from their place by a wall can follow the way the crew went
  const c = u.crumbs[u.crumbs.length - 1]; if (!c || Math.hypot(c.x - u.x, c.z - u.z) > 2) { u.crumbs.push({ x: u.x, z: u.z }); if (u.crumbs.length > 4) u.crumbs.shift(); }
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
    if (b.prog >= 1) { b.taken = true; u.loot += b.loot; u.task = null; W.events.push({ kind: 'looted', u, b, value: b.loot }); if (b.pile) W.piles = W.piles.filter(p => p !== b); }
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
/** A crew at the boats hands its plunder down into them. */
function bank(u) { if (u.team || !u.loot || !fighting(u) || Math.hypot(u.cx - LANDING.x, u.cz - LANDING.z) > 24) return;
  W.banked += u.loot; W.events.push({ kind: 'banked', u, value: u.loot }); u.loot = 0; }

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
  let tg = u.target && fighting(u.target) && dist(u, u.target) <= u.T.range ? u.target : null;
  if (!tg) { let bd = 1e9; for (const o of foesOf(u)) { const d = dist(u, o); if (d <= u.T.range && d < bd) { bd = d; tg = o; } }
    if (!tg) for (const o of W.units) if (o.team !== u.team && o.state === 'rout' && live(o) && dist(u, o) < u.T.range * .7) { tg = o; break; } }
  u.fireTgt = tg; if (!tg) return;
  for (const m of u.men) if (m.alive && !m.aboard && !m.passage && m.load >= 1 && m.fireAt < 0) m.fireAt = W.t + Math.random() * 1.6;
}
function manFire(m) {
  m.fireAt = -1; if (m.passage) return; const u = m.unit, tg = u.fireTgt; if (!fighting(u) || u.melee.size || !tg || !tg.n) return;
  const alive = tg.men.filter(v => v.alive && !v.aboard && !v.indoors); const v = alive[Math.floor(Math.random() * alive.length)]; if (!v) return;
  const d = Math.hypot(v.x - m.x, v.z - m.z); if (d > u.T.range * 1.1) return;
  m.load = 0; m.yaw = Math.atan2(v.x - m.x, v.z - m.z); m.shotT = W.t;
  W.events.push({ kind: 'shot', m, u }); if (!W.alarm) raiseAlarm('shot');
  tg.shock += .25 * (coverAt(tg.cx, tg.cz) ? .5 : 1) * Math.exp(-d / 100); tg.provoked = true; tg.shotAt = W.t; tg.shotBy = u;
  const c = coverAt(v.x, v.z), p = u.T.acc * Math.exp(-d / u.T.scale) * (c ? c.k : 1) * (u.state === 'waver' ? .6 : 1) * (tg.state === 'rout' ? 1.3 : 1);
  if (Math.random() < p) W.pending.push({ m: v, at: W.t + d / 420 });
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
        if (charging) { y.shock += 2; W.events.push({ kind: 'charge', u: x, v: y }); } }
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
      * (1 + .2 * Math.min(2, ganged)) * (v.state === 'rout' ? 2.5 : 1) * (W.t - f.swingT < SWING ? 1.3 : 1), .05, .85);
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
  if (u.team === 0) bank(u);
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
  if ((u.state === 'waver' && u.eff < 12) || (u.state === 'ok' && u.eff < 6)) rout(u);
  if (u.state === 'rout') {
    const e = W.units.find(o => o.team !== u.team && fighting(o) && dist(u, o) < 85);
    if (!u.rallied && u.routT > 10 && !e && frac > .3) { u.state = 'waver'; u.rallied = true; u.morale = Math.max(u.morale, 40); u.shock = 0;
      orderHalt(u); W.events.push({ kind: 'rally', u }); }
    else if (u.team === 0 ? Math.hypot(u.cx - LANDING.x, u.cz - LANDING.z) < 20 : u.cz > BOUNDS.z1 - 8) { u.state = 'gone'; u.home = u.team === 0;
      for (const m of u.men) if (m.alive) m.aboard = true; W.events.push({ kind: 'gone', u }); }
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
  let k = 0; for (const m of u.men) if (m.alive) m.si = k++;
  if (!k) return;
  const chargeAt = !u.melee.size && u.charge && u.target && dist(u, u.target) < 25 ? u.target : null;
  const ax = u.task && u.task.at ? u.task.b.doorX : u.x, az = u.task && u.task.at ? u.task.b.doorZ : u.z;
  const top = u.T.run * 1.1 * (1 - Math.min(.3, u.loot / 10000));
  for (const m of u.men) { if (!m.alive || m.aboard || m.indoors) continue;
    let tx, tz, chase = false;
    let duel = false;
    if (m.foe && m.foe.alive && u.state !== 'rout') { const p = duelSpot(m, m.foe); tx = p.x; tz = p.z; chase = duel = true; }
    else if ((u.melee.size || chargeAt) && u.state !== 'rout') { FB = null; FD = 14 * 14;
      if (u.melee.size) for (const f of u.melee.keys()) nearestOf(m, f); else nearestOf(m, chargeAt);
      if (FB) { const d = Math.sqrt(FD), k2 = Math.max(0, d - 1.4) / (d || 1); tx = m.x + (FB.x - m.x) * k2; tz = m.z + (FB.z - m.z) * k2; chase = true; } }
    if (!chase) { const s = slot(u, m.si, ax, az); pushOut(s); tx = s.x; tz = s.z;
      // a wall in the way: find a way round it (a path of his own, worked out now and then, a few men a step)
      if ((m.seeT = (m.seeT || 0) - dt) < 0) { m.seeT = .25 + Math.random() * .15;
        if (Math.hypot(tx - m.x, tz - m.z) > 2.5 && !clearFine(m.x, m.z, tx, tz)) {
          if ((!m.way || !m.way.length || Math.hypot(m.wayTo.x - tx, m.wayTo.z - tz) > 5) && pathBudget-- > 0) { m.way = pathFor(m.x, m.z, tx, tz); m.wayTo = { x: tx, z: tz }; } }
        else m.way = null; }
      if (m.way && m.way.length) { const w = m.way[0]; if (Math.hypot(w.x - m.x, w.z - m.z) < 1.2) m.way.shift(); else { tx = w.x; tz = w.z; } } }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    // keep pace with the crew from the first step, close up quickly, ease into place
    const sp = duel ? duelPace(d) : Math.min(top, Math.max(u.speed, chase ? u.T.run * .9 : 0) + d * 1.6) * Math.max(.6, paceAt(m.x, m.z) / Math.max(.45, paceAt(u.x, u.z))), v = Math.min(sp, d / dt);
    if (d > .02) { m.pvx = dx / d * v; m.pvz = dz / d * v; } else m.pvx = m.pvz = 0;
    m.vmax = top; m.prio = chase ? .6 : u.speed > .3 ? .5 : .3; m.faceWant = u.face;
  }
}
/** Loading: a man reloads standing (slower on the move), not in a melee or running away. */
function reload(u, dt) {
  if (u.melee.size || u.state === 'rout') return;
  for (const m of u.men) if (m.alive && !m.aboard && m.load < 1) m.load = Math.min(1, m.load + dt / (u.T.reload * (.9 + (m.i % 5) * .05)) * (u.speed > .2 ? .4 : 1));
}
function moveFolk(dt) {
  for (const f of W.folk) { if (f.gone) continue; if ((f.delay -= dt) > 0) continue;
    const wp = f.way[0]; if (!wp) { f.gone = true; continue; }
    const dx = wp.x - f.x, dz = wp.z - f.z, d = Math.hypot(dx, dz); if (d < 1.5) { f.way.shift(); continue; }
    const s = Math.min(d, 3.2 * dt); f.x += dx / d * s; f.z += dz / d * s; f.v = 3.2; f.yaw = Math.atan2(dx, dz); pushOut(f);
    if (f.z > BOUNDS.z1 + 10) f.gone = true; }
}

/* ---------- the defenders ---------- */
function think(u) {
  if (!fighting(u) || u.melee.size) return;
  if (u.post) { const f = u.post, near = W.units.filter(o => o.team === 0 && fighting(o) && Math.hypot(o.cx - f.x, o.cz - f.z) < 140);
    if (!near.length || (!W.alarm && !u.provoked)) { u.target = null; u.charge = false; if (Math.hypot(u.cx - u.base.x, u.cz - u.base.z) > 6 && !u.goal) goTo(u, u.base.x, u.base.z); return; }
    let e = near[0]; for (const o of near) if (dist(u, o) < dist(u, e)) e = o; const ed = dist(u, e);
    if (ed < 35 && u.state === 'ok') { if (u.target !== e || !u.charge) orderAttack(u, e, true); } else if (u.target !== e) { u.target = e; u.charge = false; u.stance = 'loose'; u.repath = 0; } return; }
  if (u.team === 1 && !W.alarm && !u.provoked) return;   // nor do sentries and garrisons before they have raised the alarm
  const crews = W.units.filter(o => o.team === 0 && fighting(o)); if (!crews.length) { if (!u.goal) goTo(u, PLAZA.x + rnd(10), PLAZA.z + rnd(10)); return; }
  // go for whoever is nearest; soldiers favour a crew loaded with plunder
  let e = null, ed = 1e9; for (const c of crews) { const d = dist(u, c) * (u.type === 'soldiers' && c.loot ? .7 : 1); if (d < ed) { ed = d; e = c; } }
  ed = dist(u, e);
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
/** Push off: crews at the boats get away with what they carry; anyone else is left behind. */
export function sailAway() {
  if (W.result) return;
  const ours = W.units.filter(u => u.team === 0); let left = 0, leftLoot = 0;
  for (const u of ours) { const at = atBoats(u);
    if (at) { W.banked += u.loot; u.loot = 0; } else if (live(u)) { leftLoot += u.loot; for (const m of u.men) if (ashore(m)) { m.left = true; left++; } } }   // count the living, not u.n (a man killed this step would count twice)
  const dead = ours.reduce((a, u) => a + u.men.filter(m => !m.alive).length, 0), men0 = ours.reduce((a, u) => a + u.n0, 0);
  W.result = { banked: W.banked, dead, left, leftLoot, men: men0 - dead - left, men0, alarm: W.alarm, t: W.t, looted: BUILDINGS.filter(b => b.taken && b.loot).length };
  W.events.push({ kind: 'end', result: W.result });
}
// A squad loses its onShip flag before it gains its boat flag. Follow individual
// hands during that interval. A man still in the beach queue has no assigned seat.
export const ashore = m => m.alive && !m.aboard && !m.onShip && !(m.ride && m.seat >= 0);
/** Crews near the boats (for the sail-away button). */
export const atBoats = u => u.home || (live(u) && (Math.hypot(u.cx - LANDING.x, u.cz - LANDING.z) < 32 ||
  (u.men.some(m => m.alive) && !u.men.some(ashore))));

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
  Object.assign(W, { t: 0, events: [], pending: [], spawns: [], piles: [], folk: [], alarm: false, alarmT: 0, why: '', banked: 0, result: null, soldiersAt: 0, str: 1, fromSea: false, landed: false });   // fromSea: the raid began aboard (boats.ts startAboard); landed: a boat has put men ashore
  W.units = []; uid = 0; W.buildings = BUILDINGS; setupSkiffs();
  for (const b of BUILDINGS) {
    b.taken = !b.loot; b.prog = 0; b.breach = 0;
    b.openedAt = null; b.nextEntry = b.nextExit = 0;
  }
  for (const f of FORTS) { f.load = 1; f.breach = 0; f.lost = 0; f.silenced = false; }
  // six boats' crews of SQUADS_PER_BOAT squads of five (the captain's, then his mate's); Long Tom's are buccaneers
  // (from the sea: as many squads as her crew spares, nSq; the captains' squads first, then the mates')
  for (let q = 0; q < nSq; q++) { const i = q % 6, h = Math.floor(q / 6), [boat, a, b, ty] = CREWS[i], nm = h ? b : a;
    const p = { x: LANDING.x - 31 + i * 11.5 + h * 5, z: LANDING.z + 2 + h * 9 }; pushAshore(p, 4);   // each squad its own patch of sand
    const u = makeUnit(0, ty, nm, 5, p.x, p.z, 0); u.crew = boat; u.boatIdx = i; u.half = h; W.units.push(u); initSquad(u, true); }
  // sentries: where the trail comes out of the jungle, the plaza, the quay; a lookout on the hill over the bay mouth
  [['Centinelas del camino', -104, 14, -Math.PI / 2, 0], ['Centinelas de la plaza', 2, 12, Math.PI, 0], ['Centinelas del muelle', -30, -44, 0, 0], ['Vigía del cerro', LOOKOUT.x, LOOKOUT.z, Math.PI, 420]]
    .forEach(([nm, x, zz, f, sea]) => { const u = makeUnit(1, 'sentry', nm, 2, x, zz, f); u.sea = sea; W.units.push(u); });
  // each fort's garrison stands by its gate
  for (const f of FORTS) { const u = makeUnit(1, f.garrison >= 12 ? 'soldiers' : 'militia', 'Guarnición: ' + f.name.replace(/^(Castillo|Fuerte|Batería) de /, ''), f.garrison, f.doorX + f.dx * 4, f.doorZ + f.dz * 4, Math.atan2(f.dx, f.dz));
    u.post = f; u.sea = 240; W.units.push(u); }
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
  S.goal = { x: tx, z: tz }; }
/** t: a unit, a building, or a point { x, z } on land. */
export function orderBombard(t) { const S = W.ship; S.target = t; S.goal = null; S.why = ''; }
export function ceaseFire() { W.ship.target = null; W.ship.why = ''; }
export function setShot(a) { W.ship.ammo = a; }
export const targetPoint = t => !t ? null : t.men ? (live(t) ? { x: t.cx, z: t.cz } : null) : t.w !== undefined && t.d !== undefined && !t.pile ? { x: t.x, z: t.z } : { x: t.x, z: t.z };
function shipStep(dt) {
  const S = W.ship; if (!S) return;
  // guns waiting their turn, and shot in flight (a gun fires when its shot's t passes 0)
  for (let i = S.balls.length - 1; i >= 0; i--) { const b = S.balls[i]; b.t += dt; if (!b.fly) { if (b.t < 0) continue; leave(b); } if (b.t >= b.tf) { S.balls.splice(i, 1); land(b); } }
  if (S.sunk) { S.spd = 0; S.target = null; S.goal = null; return; }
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
  else if (S.goal) { const d = Math.hypot(S.goal.x - S.x, S.goal.z - S.z); wantHdg = Math.atan2(S.goal.x - S.x, S.goal.z - S.z); want = d > 8 ? SHIP.speed : 0; if (d < 8) S.goal = null; }
  // a big ship turns hard on the spot (way off her) rather than swinging her ends across a shoal; she never turns her
  // bow or stern onto shallower ground than it lies on now
  if (wantHdg != null) { const err = wrapA(wantHdg - S.hdg), tr = RS.turn * (S.spd > 1 ? 1 : .6), h1 = S.hdg + clamp(err, -dt * tr, dt * tr);
    if (hullDeep(S.x, S.z, h1) || hullDepth(S.x, S.z, h1) >= hullDepth(S.x, S.z, S.hdg) - 1e-3) S.hdg = h1;
    const sharp = Math.abs(err); if (sharp > .5) want = Math.min(want, RS.L > 22 ? .35 : .9); if (sharp > 1.2) want = Math.min(want, RS.L > 22 ? .2 : .6); }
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
  if (b.atShip) { const d = Math.hypot(S.x - b.from.x, S.z - b.from.z); b.x1 = S.x + Math.sin(S.hdg) * S.spd * (d / 300) + b.ox; b.z1 = S.z + Math.cos(S.hdg) * S.spd * (d / 300) + b.oz; b.y1 = onHull(S, b.x1, b.z1) ? 1.5 : 0; }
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
/** Where a ball comes down: a wall, the water, or the ground and whoever stands on it (and on, if it skips). */
function land(b) {
  const x = b.x1, z = b.z1;
  if (b.atShip) { const S = W.ship; // a fort's shot at the sloop: a hit if it falls within her length
    if (!S.sunk && onHull(S, x, z)) { S.hull = Math.max(0, S.hull - (2.5 + Math.random() * 2) / RS.tough); W.events.push({ kind: 'shiphit', x, z, from: b.from, b });
      if (S.hull <= 0) { S.sunk = true; W.events.push({ kind: 'sunk' }); } }
    else W.events.push({ kind: 'splash', x, z, grape: false, b });
    return; }
  const hit = inside(x, z, .4);
  const near = (px, pz, r) => { for (const u of W.units) if (live(u) && Math.hypot(u.cx - px, u.cz - pz) < r) u.shock += b.grape ? .6 : 2.5; };
  if (hit && !hit.pile) { if (!b.grape) hit.breach = Math.min(1, (hit.breach || 0) + (hit.kind === 'fort' ? .05 : .12)); near(x, z, 18); W.events.push({ kind: 'impact', x, z, wall: hit, grape: b.grape, b }); return; }
  if (hAt(x, z) < -.3) { W.events.push({ kind: 'splash', x, z, grape: b.grape, b }); return; }
  // round shot skips on for twenty-odd metres at a man's height; grape stops where it falls
  const len = b.grape ? 1.5 : 32, rad = b.grape ? 1 : 1.35, killed = [];
  for (const u of W.units) { if (!live(u) || Math.hypot(u.cx - (x + b.dx * len / 2), u.cz - (z + b.dz * len / 2)) > len / 2 + 25) continue;
    for (const m of u.men) { if (!m.alive || m.aboard || m.indoors || killed.length >= (b.grape ? 2 : 5)) continue;
      const px = m.x - x, pz = m.z - z, s = clamp(px * b.dx + pz * b.dz, 0, len), ex = px - b.dx * s, ez = pz - b.dz * s;
      if (ex * ex + ez * ez < rad * rad && Math.random() < (b.grape ? .6 : .8)) { killed.push(m); } } }
  for (const m of killed) kill(m);
  near(x, z, b.grape ? 10 : 20);
  W.events.push({ kind: 'impact', x, z, grape: b.grape, dx: b.dx, dz: b.dz, len, killed, b });
}

/* ---------- the forts' guns ----------
 Each fort's guns look out over the water. Once the town is up they fire at the sloop whenever she is in reach (castle 320 m,
 Santiago 300, the battery 260), a few guns every half minute. Stove-in walls (her shot) or the gate forced and the fort
 stripped (her crews) silence them. */
/** The forts' guns are drawn as long 24-pounders: the size of their shot and the weight of their report (not the harm they do). */
const FORT_LB = 24;
function forts(dt) {
  const S = W.ship;
  for (const f of FORTS) {
    if (!f.silenced && (f.taken || f.breach >= 1)) { f.silenced = true; W.events.push({ kind: 'silenced', f, how: f.taken ? 'taken' : 'breached' }); }
    if (f.silenced) continue;
    f.load = Math.min(1, f.load + dt / 28);
    if (!W.alarm || !S || S.sunk || f.load < 1) continue;
    const d = Math.hypot(S.x - f.x, S.z - f.z); if (d > f.range) continue;
    f.load = 0; const a = Math.atan2(S.x - f.x, S.z - f.z), sd = .04 * d + 5, balls = [];
    const { times, dur, order } = ragged(Array.from({ length: Math.max(1, Math.round(f.guns * (1 - (f.lost || 0)))) }, (_, g) => g), g => g / f.guns);   // as raggedly as a ship's
    order.forEach((g, i) => { const mx = f.x + Math.sin(a) * (f.w / 2 + 1) + Math.cos(a) * (g - f.guns / 2) * 3, mz = f.z + Math.cos(a) * (f.d / 2 + 1) - Math.sin(a) * (g - f.guns / 2) * 3;
      balls.push({ lead: true, n: i, x0: mx, z0: mz, y0: hAt(f.x, f.z) + f.h, t: -Math.min(dur, times[i] + hangFire()), tf: 1e9, grape: false, atShip: true, from: f, lb: FORT_LB, ox: gauss() * sd, oz: gauss() * sd }); });
    S.balls.push(...balls); W.events.push({ kind: 'fortfire', f, balls, rx: Math.sin(a), rz: Math.cos(a) });
  }
}
