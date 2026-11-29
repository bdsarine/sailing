// @ts-nocheck
// Land battle simulation: companies in formation, musketry, melee, morale, and the defenders' AI.
// No rendering here: the view reads W (units and their men) and drains W.events for smoke, flashes and sound.
import { hAt, coverAt, dryZ, BOUNDS } from './terrain';

/* ---------- unit types ----------
 range: farthest shot (m); engage: where an attack order halts to fire; acc/scale: hit chance acc * exp(-d / scale)
 reload: seconds per shot (a trained musketeer managed two or three a minute; shortened here, as the whole fight is); melee: kills per engaged man per second scale
 morale: steadiness out of 100; speed/run: m/s; loose: open order (buccaneers fight as skirmishers) */
export const TYPES = {
  sailors:  { name: 'Sailors', icon: 'musket', range: 150, engage: 70, acc: .48, scale: 52, reload: 15, melee: 1, def: 1, morale: 54, speed: 1.4, run: 3.3, files: 12 },
  bucc:     { name: 'Buccaneers', icon: 'longgun', range: 210, engage: 115, acc: .6, scale: 80, reload: 17, melee: .8, def: .9, morale: 66, speed: 1.4, run: 3.4, files: 12, loose: true },
  boarders: { name: 'Boarders', icon: 'cutlass', range: 22, engage: 0, acc: .5, scale: 14, reload: 1e9, melee: 2.1, def: 1.15, morale: 74, speed: 1.5, run: 3.8, files: 8, pistol: true, shock: true },
  regulars: { name: 'Infantería', icon: 'musket', range: 150, engage: 75, acc: .58, scale: 55, reload: 13, melee: 1.25, def: 1.05, morale: 70, speed: 1.3, run: 3.0, files: 12 },
  militia:  { name: 'Milicia', icon: 'musket', range: 130, engage: 65, acc: .4, scale: 45, reload: 17, melee: .7, def: .85, morale: 42, speed: 1.3, run: 3.1, files: 10 },
};
const FILE = 1.0, RANK = 1.35;
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));

/** The battle: every unit, the clock, and events for the view. */
export const W = { t: 0, units: [], events: [], result: null, endT: 0, alert: false, pending: [], str: [1, 1], men: [0, 0] };
let uid = 0;

export function makeUnit(team, type, name, n, x, z, face) {
  const T = TYPES[type];
  const u = { id: uid++, team, type, T, name, n0: n, n, x, z, cx: x, cz: z, face, files: Math.min(n, T.files), vx: 0, vz: 0,
    order: null, target: null, charge: false, run: false, hold: false, noAdvance: false, home: { x, z, face },
    morale: T.morale, shock: 0, state: 'ok', fatigue: 0, melee: new Map(), dmg: new Map(), chargeT: new Map(),
    lastLoss: -99, routT: 0, rallied: false, volleyT: 0, think: Math.random(), speed: 0, men: [] };
  for (let i = 0; i < n; i++) { const s = slot(u, i, n);
    u.men.push({ x: s.x + rnd(.3), z: s.z + rnd(.3), alive: true, load: 1, fireAt: -1, tgt: null, yaw: face, deadT: 0, fallDir: 1, v: 0, unit: u, i }); }
  return u;
}

/** Formation slot of the i-th of n men: ranks behind each other, centred on (u.x, u.z), facing u.face. */
export function slot(u, i, n, x = u.x, z = u.z, face = u.face, files = u.files) {
  const f = Math.max(1, Math.min(files, n)), ranks = Math.ceil(n / f), r = Math.floor(i / f), inRank = Math.min(f, n - r * f);
  const loose = u.T.loose ? 2.1 : 1, across = ((i % f) - (inRank - 1) / 2) * FILE * loose, back = (r - (ranks - 1) / 2) * RANK * (u.T.loose ? 1.6 : 1);
  const fx = Math.sin(face), fz = Math.cos(face);
  return { x: x + fz * across - fx * back, z: z - fx * across - fz * back };
}
/** Width and depth of a formation (for orders and the line preview). */
export const frontage = (u, files = u.files) => Math.max(1, Math.min(files, u.n)) * FILE * (u.T.loose ? 2.1 : 1);
export const depth = (u, files = u.files) => Math.ceil(u.n / Math.max(1, Math.min(files, u.n))) * RANK * (u.T.loose ? 1.6 : 1);

export const live = u => u.state !== 'gone' && u.n > 0;
export const fighting = u => live(u) && u.state !== 'rout';
const enemies = u => W.units.filter(o => o.team !== u.team && live(o));
const dist = (a, b) => Math.hypot(a.cx - b.cx, a.cz - b.cz);

/* ---------- orders (from the player, or the AI) ---------- */
export function orderMove(u, x, z, face = null, files = null) {
  if (u.state === 'rout' || u.state === 'gone') return;
  u.order = { x, z, face: face ?? u.face, files: files ?? u.files }; u.target = null; u.charge = false; }
export function orderAttack(u, t, charge = false) {
  if (u.state === 'rout' || u.state === 'gone' || !live(t) || t.team === u.team) return;
  u.target = t; u.order = null; u.charge = charge || !!u.T.shock; if (u.charge) u.run = true; }
export function orderHalt(u) { u.order = null; u.target = null; u.charge = false; u.x = u.cx; u.z = u.cz; }

/* ---------- one step ---------- */
let contactT = 0;
export function step(dt) {
  W.t += dt; const t = W.t;
  for (const u of W.units) centre(u);
  // each side's fighting strength: a side that has lost most of its men loses heart everywhere
  for (const team of [0, 1]) { let n0 = 0, n = 0; for (const u of W.units) if (u.team === team) { n0 += u.n0; if (fighting(u)) n += u.n; } W.str[team] = n0 ? n / n0 : 0; W.men[team] = n; }
  for (const u of W.units) if (u.team === 1) { if ((u.think -= dt) < 0) { u.think = 1; thinkAI(u); } }
    else autoPlayer(u);
  for (const u of W.units) moveUnit(u, dt);
  if ((contactT -= dt) < 0) { contactT = .2; contacts(); }
  for (const u of W.units) { fire(u); melee(u, dt); }
  for (const u of W.units) for (const m of u.men) if (m.alive) manFire(m);
  // shots in flight land after their time of flight
  for (let i = W.pending.length - 1; i >= 0; i--) { const p = W.pending[i]; if (p.at <= t) { W.pending.splice(i, 1); if (p.m.alive) kill(p.m, p.from); } }
  for (const u of W.units) { morale(u, dt); moveMen(u, dt); }
  checkEnd(dt);
}

function centre(u) { let x = 0, z = 0, n = 0;
  for (const m of u.men) if (m.alive) { x += m.x; z += m.z; n++; }
  u.n = n; if (n) { u.cx = x / n; u.cz = z / n; } else if (u.state !== 'gone') { u.state = 'gone'; W.events.push({ kind: 'gone', u }); } }

/* ---------- movement of the formation's anchor ---------- */
function moveUnit(u, dt) {
  if (u.state === 'gone') return;
  let dest = null, face = null, run = u.run;
  if (u.state === 'rout') {
    u.routT += dt; run = true;
    const e = nearest(u), away = e ? Math.atan2(u.cx - e.cx, u.cz - e.cz) : (u.team ? 0 : Math.PI);
    // the landing party runs for the boats, the Spaniards for the hills
    dest = u.team === 0 ? { x: u.cx + Math.sin(away) * 30, z: dryZ(u.cx) - 2 } : { x: u.cx + Math.sin(away) * 30, z: BOUNDS.z1 + 30 };
    u.x = u.cx; u.z = u.cz; u.face = Math.atan2(dest.x - u.cx, dest.z - u.cz); u.speed = u.T.run * .95; return;
  }
  if (u.melee.size) { u.speed = 0; u.x += (u.cx - u.x) * Math.min(1, dt); u.z += (u.cz - u.z) * Math.min(1, dt); return; }
  if (u.target && !live(u.target)) { u.target = null; u.charge = false; }
  if (u.target) { const tg = u.target, d = dist(u, tg), to = Math.atan2(tg.cx - u.cx, tg.cz - u.cz);
    if (u.charge) { dest = { x: tg.cx, z: tg.cz }; run = true; face = to; }
    else if (d > u.T.engage && !u.noAdvance) { const k = (u.T.engage - 6) / d; dest = { x: tg.cx + (u.cx - tg.cx) * k, z: tg.cz + (u.cz - tg.cz) * k }; face = to; }
    else face = to; }
  else if (u.order) { dest = u.order; face = u.order.face;
    if (Math.hypot(dest.x - u.x, dest.z - u.z) < 1) { u.face = turn(u.face, face, dt * 1.2); u.files = u.order.files;
      if (Math.abs(wrapA(u.face - face)) < .02) { u.order = null; u.run = false; } u.speed = 0; return; } }
  else { // standing: turn to face an enemy that comes into range
    const e = inRangeTarget(u, true); if (e && u.T.range > 30) face = Math.atan2(e.cx - u.cx, e.cz - u.cz); }
  if (!dest) { if (face != null) u.face = turn(u.face, face, dt * .9); u.speed = 0; return; }
  const dx = dest.x - u.x, dz = dest.z - u.z, d = Math.hypot(dx, dz);
  // march facing the way we go; settle to the ordered facing over the last few metres
  const heading = Math.atan2(dx, dz); u.face = turn(u.face, d > 10 ? heading : face ?? heading, dt * (d > 10 ? 1.1 : .9));
  // wait for stragglers: the anchor slows when the men fall behind their places
  let lag = 0, n = 0; for (const m of u.men) if (m.alive && n < 12) { const s = slot(u, m.si ?? m.i, u.n); lag += Math.hypot(s.x - m.x, s.z - m.z); n++; }
  lag = n ? lag / n : 0;
  const v = (run ? u.T.run * (1 - .45 * u.fatigue) : u.T.speed) * clamp(1.5 - lag / 4, .25, 1) * (u.state === 'waver' ? .85 : 1);
  const s = Math.min(d, v * dt); u.x += dx / (d || 1) * s; u.z += dz / (d || 1) * s; u.speed = s / dt;
  u.z = Math.max(u.z, dryZ(u.x)); u.x = clamp(u.x, BOUNDS.x0, BOUNDS.x1); u.z = Math.min(u.z, BOUNDS.z1);
}
const turn = (a, b, k) => { const d = wrapA(b - a); return a + clamp(d, -k, k); };
function nearest(u, pred = live) { let best = null, bd = 1e9; for (const o of W.units) if (o.team !== u.team && pred(o)) { const d = dist(u, o); if (d < bd) { bd = d; best = o; } } return best; }

/* ---------- musketry ---------- */
function inArc(u, o, arc = 1.3) { return Math.abs(wrapA(Math.atan2(o.cx - u.cx, o.cz - u.cz) - u.face)) < arc; }
function inRangeTarget(u, anyArc = false) {
  const ok = o => live(o) && o.team !== u.team && dist(u, o) <= u.T.range && (anyArc || inArc(u, o));
  if (u.target && ok(u.target)) return u.target;
  let best = null, bd = 1e9; for (const o of W.units) if (ok(o)) { const d = dist(u, o) * (o.state === 'rout' ? 1.6 : 1); if (d < bd) { bd = d; best = o; } }
  return best;
}
/** A friendly company standing in the line of fire blocks a volley. */
function blocked(u, tg) { const ax = u.cx, az = u.cz, bx = tg.cx - ax, bz = tg.cz - az, L2 = bx * bx + bz * bz;
  for (const f of W.units) { if (f === u || f.team !== u.team || !live(f)) continue;
    const s = ((f.cx - ax) * bx + (f.cz - az) * bz) / L2; if (s < .05 || s > .95) continue;
    if (Math.hypot(ax + bx * s - f.cx, az + bz * s - f.cz) < frontage(f) / 2 + 2) return true; }
  return false; }
function fire(u) {
  if (u.state === 'rout' || u.state === 'gone' || u.hold || u.melee.size || u.T.reload > 1e8 && !u.T.pistol) return;
  const t = W.t; if (t < u.volleyT) return;
  if (u.T.pistol) { // boarders fire their pistols once, at the moment of the charge
    if (!u.charge || !u.target || dist(u, u.target) > u.T.range) return; }
  else if (u.speed > .2) return; // muskets are fired standing
  const tg = inRangeTarget(u); if (!tg || blocked(u, tg)) return;
  let ready = 0; for (const m of u.men) if (m.alive && m.load >= 1) ready++;
  if (!ready || (!u.T.pistol && ready < u.n * .6)) return;
  // the officer gives the word; buccaneers pick their own moment over a few seconds
  const spread = u.T.loose ? 3 : .6;
  for (const m of u.men) if (m.alive && m.load >= 1) { m.fireAt = t + Math.random() * spread; m.tgt = tg; }
  u.volleyT = t + spread + 1.5; W.events.push({ kind: 'volley', u, n: ready });
  // being shot at is frightening even when the balls miss; cover helps
  tg.shock += ready * .12 * (coverAt(tg.cx, tg.cz) ? .5 : 1) * Math.exp(-dist(u, tg) / 120);
}
function manFire(m) {
  if (m.fireAt < 0 || W.t < m.fireAt) return; m.fireAt = -1;
  const u = m.unit, tg = m.tgt; if (u.state === 'rout' || u.melee.size) return; m.load = 0;
  W.events.push({ kind: 'shot', m, u });
  if (!tg || !tg.n) return;
  const alive = tg.men.filter(v => v.alive); const v = alive[Math.floor(Math.random() * alive.length)];
  const d = Math.hypot(v.x - m.x, v.z - m.z), c = coverAt(v.x, v.z);
  const p = u.T.acc * Math.exp(-d / u.T.scale) * (c ? c.k : 1) * (u.state === 'waver' ? .6 : 1) * (tg.state === 'rout' ? 1.3 : 1) * (1 - .25 * u.fatigue);
  if (Math.random() < p) W.pending.push({ m: v, at: W.t + d / 420, from: m });
}

/* ---------- melee ---------- */
const REACH = 2.2;
/** Which companies are in contact, and how many of each one's men can strike. */
function contacts() {
  for (const u of W.units) u.melee.clear();
  for (const a of W.units) { if (a.team !== 0 || !live(a)) continue;
    for (const b of W.units) { if (b.team !== 1 || !live(b)) continue;
      if (dist(a, b) > (frontage(a) + frontage(b)) / 2 + depth(a) + depth(b) + 4) continue;
      let na = 0, nb = 0; const close = new Set();
      for (const m of a.men) { if (!m.alive) continue;
        for (const v of b.men) if (v.alive && Math.abs(v.x - m.x) < REACH && Math.abs(v.z - m.z) < REACH && (v.x - m.x) ** 2 + (v.z - m.z) ** 2 < REACH * REACH) { na++; close.add(v); break; } }
      nb = close.size;
      if (!na) continue;
      // routing men do not fight back, they are cut down as they run
      if (a.state !== 'rout') a.melee.set(b, na); if (b.state !== 'rout') b.melee.set(a, nb);
      for (const [x, y] of [[a, b], [b, a]]) if (!x.chargeT.has(y) || W.t - x.chargeT.get(y).t > 20) {
        const charging = (x.charge || x.run) && x.speed > 1.5; x.chargeT.set(y, { t: W.t, bonus: charging });
        if (charging) { const side = flank(y, x); y.shock += side > 1 ? 10 : 4; W.events.push({ kind: 'charge', u: x, v: y }); } }
      if (a.state === 'rout') b.melee.set(a, Math.max(1, nb)); if (b.state === 'rout') a.melee.set(b, Math.max(1, na)); } }
}
/** 1 from the front, 1.4 from a flank, 2 from behind (attacker `a` against `u`). */
function flank(u, a) { const c = Math.cos(wrapA(Math.atan2(a.cx - u.cx, a.cz - u.cz) - u.face)); return c > .5 ? 1 : c > -.5 ? 1.4 : 2; }
function melee(u, dt) {
  if (!u.melee.size || u.state === 'rout') return;
  for (const [v, n] of u.melee) {
    const ch = u.chargeT.get(v), bonus = ch && ch.bonus && W.t - ch.t < 5 ? 2 : 1, side = flank(v, u);
    const rate = n * .03 * u.T.melee * bonus * side * (1 - .5 * u.fatigue) * (u.state === 'waver' ? .7 : 1) * (v.state === 'rout' ? 3 : 1) / v.T.def;
    if (side > 1) v.shock += dt * (side > 1.5 ? 4 : 1.5);
    let acc = (u.dmg.get(v) || 0) + rate * dt;
    while (acc >= 1) { acc -= 1; const victim = closestMan(v, u); if (victim) kill(victim, null); }
    u.dmg.set(v, acc); }
}
function closestMan(v, u) { let best = null, bd = 1e9; for (const m of v.men) if (m.alive) { const d = (m.x - u.cx) ** 2 + (m.z - u.cz) ** 2; if (d < bd) { bd = d; best = m; } } return best; }

export function kill(m, from) {
  m.alive = false; m.deadT = W.t; m.fallDir = Math.random() < .5 ? 1 : -1;
  const u = m.unit; u.shock += 1.5; u.lastLoss = W.t; u.morale -= 50 / u.n0;
  W.events.push({ kind: 'die', m, u });
}

/* ---------- morale ---------- */
function morale(u, dt) {
  if (u.state === 'gone') return;
  u.shock = Math.max(0, u.shock - dt * (W.t - u.lastLoss > 6 ? .5 : .25));
  const moving = u.speed > .3, running = moving && (u.run || u.charge || u.state === 'rout');
  u.fatigue = clamp(u.fatigue + dt * (u.melee.size ? .02 : running ? .03 : moving ? .004 : -.025), 0, 1);
  const frac = u.n / u.n0;
  let support = 0; for (const f of W.units) if (f !== u && f.team === u.team && fighting(f) && dist(u, f) < 45) { support = 5; break; }
  let outnumbered = 0; if (u.melee.size) { let them = 0; for (const [, n] of u.melee) them += n; if (them > 1.6 * (u.n || 1)) outnumbered = 8; }
  const army = Math.max(0, .5 - W.str[u.team]) * 40; // up to -20 as the side's strength falls below half
  const eff = u.morale - u.shock * 2.2 - (u.fatigue > .75 ? 8 : 0) - (frac < .4 ? 15 : 0) + support - outnumbered - army;
  u.eff = eff;
  const was = u.state;
  if (u.state === 'ok' && eff < 32) u.state = 'waver';
  else if (u.state === 'waver' && eff > 42) u.state = 'ok';
  if ((u.state === 'waver' && eff < 14) || (u.state === 'ok' && eff < 8)) rout(u);
  if (u.state === 'rout') {
    // rally once, when clear of the enemy
    const e = nearest(u, fighting);
    if (!u.rallied && u.routT > 10 && (!e || dist(u, e) > 85) && frac > .3) { u.state = 'waver'; u.rallied = true; u.morale = Math.max(u.morale, 40); u.shock = 0;
      u.order = null; u.target = null; u.charge = false; u.run = false; u.x = u.cx; u.z = u.cz; W.events.push({ kind: 'rally', u }); }
    // gone from the field: into the boats, or over the hill
    else if (u.team === 0 ? u.cz < dryZ(u.cx) + 2 && u.routT > 4 : u.cz > BOUNDS.z1 - 5) { u.state = 'gone'; for (const m of u.men) if (m.alive) m.fled = true; W.events.push({ kind: 'gone', u }); }
  }
  if (was !== u.state && u.state === 'waver') W.events.push({ kind: 'waver', u });
}
function rout(u) {
  u.state = 'rout'; u.routT = 0; u.order = null; u.target = null; u.charge = false; W.events.push({ kind: 'rout', u });
  for (const f of W.units) { if (f === u || !fighting(f) || dist(u, f) > 80) continue; if (f.team === u.team) f.shock += 6; else f.morale = Math.min(f.T.morale + 10, f.morale + 6); }
}

/* ---------- the men ---------- */
function moveMen(u, dt) {
  if (u.state === 'gone' && !u.men.some(m => m.alive && m.fled)) return;
  // assign slots to the living in order, so the ranks close up as men fall
  let k = 0; for (const m of u.men) if (m.alive) m.si = k++;
  const foes = u.melee.size ? [...u.melee.keys()] : u.charge && u.target && dist(u, u.target) < 30 ? [u.target] : null;
  for (const m of u.men) { if (!m.alive) continue;
    let tx, tz, v = Math.max(u.speed * 1.15, 1.2);
    if (u.state === 'rout' || u.state === 'gone') { const dir = u.face; tx = m.x + Math.sin(dir + (m.i % 7 - 3) * .06) * 10; tz = m.z + Math.cos(dir + (m.i % 7 - 3) * .06) * 10; v = u.T.run * (.85 + (m.i % 5) * .04); }
    else if (foes) { let best = null, bd = 1e9; for (const f of foes) for (const e of f.men) if (e.alive) { const d = (e.x - m.x) ** 2 + (e.z - m.z) ** 2; if (d < bd) { bd = d; best = e; } }
      if (best && bd < 14 * 14) { const d = Math.sqrt(bd), k2 = Math.max(0, d - .9) / (d || 1); tx = m.x + (best.x - m.x) * k2; tz = m.z + (best.z - m.z) * k2; v = u.T.run * .8; }
      else { const s = slot(u, m.si, u.n); tx = s.x; tz = s.z; v = u.charge ? u.T.run : v; } }
    else { const s = slot(u, m.si, u.n); tx = s.x; tz = s.z; }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
    // catch up faster when out of place, never faster than a run
    const sp = Math.min(u.T.run * 1.05, v + Math.max(0, d - 1.5) * .6), s = Math.min(d, sp * dt);
    if (d > .02) { m.x += dx / d * s; m.z += dz / d * s; }
    m.z = Math.max(m.z, u.state === 'gone' ? -20 : dryZ(m.x) - 3);
    m.v = s / dt;
    const want = d > .3 && m.v > .3 ? Math.atan2(dx, dz) : u.melee.size && foes ? m.yaw : u.face; m.yaw = turn(m.yaw, want, dt * 5);
    // reloading: slower on the move, not at all in a fight or a rout
    if (m.load < 1 && u.T.reload < 1e8 && !u.melee.size && u.state !== 'rout') m.load = Math.min(1, m.load + dt / (u.T.reload * (.9 + (m.i % 5) * .05)) * (u.speed > .2 ? .4 : 1));
  }
  // men who fled out to the boats or over the hills leave the field
  if (u.state === 'gone') for (const m of u.men) if (m.alive && m.fled && (u.team === 0 ? m.z < dryZ(m.x) - 2.5 : m.z > BOUNDS.z1 + 20)) m.alive = false, m.gone = true;
}

/* ---------- the defenders ---------- */
function thinkAI(u) {
  if (!fighting(u) || u.melee.size) return;
  const foes = W.units.filter(o => o.team === 0 && live(o)); if (!foes.length) return;
  if (!W.alert && (W.t > 50 || foes.some(f => W.units.some(d => d.team === 1 && dist(f, d) < 210)))) W.alert = true;
  if (!W.alert) return;
  let e = null, ed = 1e9; for (const f of foes) { const d = dist(u, f) * (f.state === 'rout' ? 1.4 : 1); if (d < ed) { ed = d; e = f; } }
  const strong = W.men[1] > W.men[0] * 1.8;
  if (strong && u.state === 'ok') { // the attackers are spent: go and finish them
    if (ed < 90 && u.fatigue < .7) orderAttack(u, e, true); else { u.target = e; u.noAdvance = false; u.charge = false; } return; }
  if (u.type === 'militia') {
    // the militia hold their ground in the scrub and shoot; they give way if pressed hard
    u.noAdvance = true;
    if (ed < 22 && Math.random() < .3) { const a = Math.atan2(u.cx - e.cx, u.cz - e.cz); orderMove(u, u.cx + Math.sin(a) * 35, u.cz + Math.cos(a) * 35, Math.atan2(e.cx - u.cx, e.cz - u.cz)); return; }
    if (Math.hypot(u.cx - u.home.x, u.cz - u.home.z) > 60) { orderMove(u, u.home.x, u.home.z, u.home.face); return; }
    if (!u.order) u.target = e; return; }
  // regulars: close and fire; charge a wavering company, or one already locked in a fight with a friend
  const busy = foes.find(f => f.melee.size && [...f.melee.keys()].some(k => k.team === 1) && dist(u, f) < 130 && fighting(f));
  if (u.state === 'ok' && u.fatigue < .6 && (busy || (e.state !== 'ok' && ed < 110))) { orderAttack(u, busy || e, true); u.noAdvance = false; return; }
  // otherwise stand and let them come: fire once in range; advance only if the attackers hang back out of reach
  const inRange = ed <= u.T.range * .85; u.idle = inRange ? 0 : (u.idle || 0) + 1;
  if (u.charge) { u.charge = false; u.run = false; }
  u.target = e; u.order = null; u.noAdvance = inRange || u.idle < 35;
}
/** The player's companies shoot at what they can see when not under orders. */
function autoPlayer(u) { /* firing at will is handled in fire(); nothing else to do yet */ }

/* ---------- the end ---------- */
function checkEnd(dt) {
  if (W.result) return;
  const beaten = team => !W.units.some(u => u.team === team && fighting(u));
  const lost = beaten(0), won = beaten(1);
  if (lost || won) { W.endT += dt; if (W.endT > 3) { W.result = won && !lost ? 'win' : 'loss'; W.events.push({ kind: 'end', result: W.result }); } } else W.endT = 0;
}

/* ---------- the skirmish: a landing party on the beach, the garrison's companies inland ---------- */
export function setupSkirmish() {
  W.t = 0; W.units.length = 0; W.events.length = 0; W.pending.length = 0; W.result = null; W.endT = 0; W.alert = false; uid = 0;
  const z0 = x => dryZ(x) + 14;
  W.units.push(
    makeUnit(0, 'sailors', 'Larboard Watch', 24, -70, z0(-70), 0),
    makeUnit(0, 'sailors', 'Starboard Watch', 24, -25, z0(-25), 0),
    makeUnit(0, 'boarders', 'Boarders', 24, 15, z0(15), 0),
    makeUnit(0, 'bucc', 'Buccaneers', 24, 60, z0(60) + 4, 0),
    makeUnit(0, 'sailors', 'Topmen', 24, 105, z0(105), 0),
    makeUnit(1, 'regulars', 'San Felipe', 30, -60, 205, Math.PI),
    makeUnit(1, 'regulars', 'El Rosario', 30, 40, 200, Math.PI),
    makeUnit(1, 'regulars', 'Granaderos', 30, -10, 240, Math.PI),
    makeUnit(1, 'militia', 'Milicia de Trinidad', 30, -95, 232, Math.PI),
    makeUnit(1, 'militia', 'Milicia de Santiago', 30, 120, 248, Math.PI),
  );
  return W;
}
