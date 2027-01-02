// @ts-nocheck
// Getting away with it. The plunder counts only once it is on the ship's deck, so the way back is part of the raid:
//   - the boats have to be loaded, rowed out and climbed out of (orderToShip does all of it for a squad);
//   - the forts' guns and the soldiers on the beach fire at them, and a boat hit twice goes down with what is in her;
//   - once the town is up, companies keep coming in, each stronger than the last, and one of every lot makes for the
//     boats on the beach and staves them in if nobody stops it;
//   - the ship covers the beach with her own guns, and can send a boat back for whoever is left without one.
// Called by sim.ts step(), after the boats have moved (boats.ts).
import { W, LANDING, SHIP, live, fighting, makeUnit, goTo, kill, orderBoats, orderSail, ashore } from './sim';
import { orderEmbark, orderBoardShip, orderSkiffMove, orderManBoats, nearestBeach, canLoad, freeSeats, release, onDeck } from './boats';
import { formUp } from './squad';
import { BUILDINGS, ROAD, LANE, PLAZA, hAt, coastD, pushAshore } from './terrain';

const ROAD_END = ROAD[ROAD.length - 1], LANE_END = LANE[LANE.length - 2];
/** Seconds between one lot of soldiers and the next: the first, how much sooner each comes, and never less than. */
const EVERY = 85, SOONER = 4, LEAST = 56;
/** The bell silenced: how much longer the next lot is, and every one after it. */
const BELL_NOW = 60, BELL_LATER = 20;
/** No more of them on their feet at once than this, and no more in one raid (men; the garrisons aside). */
const AT_ONCE = 34, IN_ALL = 120;
/** Boats the enemy always leaves unbroken, so that there is a way off. */
const LEAVE_BOATS = 2;

export function resetEscape() { Object.assign(W, { wave: 0, nextWave: 0, sent: 0, cover: null, inTown: false, bell: true, rung: false }); tick = 0; }
const crews = () => W.units.filter(u => u.team === 0);
const landMen = u => { let n = 0; for (const m of u.men) if (ashore(m)) n++; return n; };
const seated = sk => { let n = 0; for (const s of sk.seats) if (s.man && s.man.alive) n++; return n; };
const usable = sk => sk.phase !== 'wreck' && sk.phase !== 'sinking' && !sk.gone;

/* ---------- back to the ship ---------- */
/** These squads (or all of them) go to the boats, row out to the ship and climb aboard. */
export function orderToShip(us = crews()) {
  us = us.filter(u => fighting(u) && !u.onShip); if (!us.length) return us;
  const S = W.ship;
  // lying off, she stands in as close as she can to shorten the row and bring her guns to bear (at your own helm that is yours to do)
  if (S && !S.sunk && !S.helm && !S.goal && Math.hypot(S.x - LANDING.x, S.z - LANDING.z) > 150) orderSail(LANDING.x, LANDING.z);
  const go = us.filter(u => landMen(u) && !u.melee.size); if (go.length) orderEmbark(go, null, true);
  for (const u of us) u.recall = true;
  return us; }
/** Men still on the shore, and how many of them have no seat to go to. */
export function stranded() {
  let men = 0, seats = 0; for (const u of crews()) if (live(u)) men += landMen(u); if (!men) return { men, short: 0 };
  for (const sk of W.skiffs) if (usable(sk) && !sk.tow && (canLoad(sk) || sk.fetch)) seats += sk.seats.length - seated(sk);
  return { men, short: Math.max(0, men - seats) }; }
/** A squad on her deck and a boat to take it: who would go back for them, or null. */
export function rescuers() {
  const S = W.ship; if (!S || S.sunk || Math.hypot(S.x - LANDING.x, S.z - LANDING.z) > 420) return null;
  if (!W.skiffs.some(sk => usable(sk) && (sk.tow || sk.phase === 'manned'))) return null;
  return crews().filter(u => fighting(u) && u.onShip && !u.men.some(m => m.alive && m.bPhase !== 'deck')).sort((a, b) => (a.n < 2) - (b.n < 2) || a.n - b.n)[0] || null; }
/** A place on the beach, o metres along it from the landing (or from another point). */
function stretch(o, at = LANDING) { const S = W.ship, a = Math.atan2(S.x - at.x, S.z - at.z); return nearestBeach(at.x + Math.cos(a) * o, at.z - Math.sin(a) * o); }
/** A boat goes back to the landing for the men left there, or up to three if they are many: their crews stay at the oars. */
export function sendBack() {
  const b = nearestBeach(LANDING.x, LANDING.z) || LANDING, want = Math.max(1, Math.min(3, Math.ceil(stranded().short / 5))), sent = [], out = [];
  for (let i = 0; i < want; i++) { const u = rescuers(); if (!u) break;
    const boats = orderManBoats([u], W.skiffs.find(sk => usable(sk) && sk.tow) || null); if (!boats.length) break; u.recall = false; sent.push(u);
    for (const sk of boats) if (!out.includes(sk)) { out.push(sk); const q = stretch([0, 10, -10][out.length - 1] || 0) || b; sk.fetch = true; sk.tries = 0; sk.after = { x: q.x, z: q.z, x0: b.x, z0: b.z }; } }
  if (!sent.length) return null;
  orderToShip(crews().filter(o => !sent.includes(o) && live(o) && landMen(o))); return { u: sent[0], n: out.length, boats: out }; }

/** Looked at twice a second: whoever has been called back is got into a boat, and every full boat got away. */
function gather() {
  const S = W.ship, foe = (x, z, r) => W.units.some(e => e.team && fighting(e) && Math.hypot(e.cx - x, e.cz - z) < r);
  for (const u of crews()) { if (!u.recall) continue; if (!fighting(u)) continue; if (u.onShip) { u.recall = false; continue; }
    if (u.melee.size || !landMen(u)) continue;
    if (u.men.some(m => ashore(m) && (m.bWait || m.ride))) continue;            // on their way to her, or in the line at her bow
    if (u.target) { if (Math.hypot(u.target.cx - u.cx, u.target.cz - u.cz) < 14) continue; u.target = null; u.charge = false; if (u.stance === 'rush') u.stance = 'loose'; }
    const got = orderEmbark([u], null, true); u.recall = true;
    if (!got.length && !u.goal && Math.hypot(u.cx - LANDING.x, u.cz - LANDING.z) > 22) { orderBoats(u); u.recall = true; } }   // no boat for them: they wait at the landing
  const left = crews().some(u => live(u) && landMen(u));
  for (const sk of W.skiffs) { const w = sk.phase === 'row' && sk.way[0]; if (!w) { sk.mk = null; continue; } const d = Math.hypot(sk.x - w.x, sk.z - w.z);
    if (sk.mk !== w || d < sk.mkD - 3) { sk.mk = w; sk.mkD = d; sk.mkT = W.t; } else if (W.t - sk.mkT > 9) { sk.mkD = d; sk.mkT = W.t + 8; sk.slip = W.t + 14; } }   // she makes no way
  // sent back in, and she can take nobody up where she lies (other boats or wrecks have the landing, or it is too deep): along the shore, farther each time
  for (const sk of W.skiffs) { if (sk.phase !== 'manned') sk.seek = null; if (!(sk.phase === 'manned' ? sk.fetch || sk.seek : sk.fetch && sk.phase === 'idle' && !sk.tow && freeSeats(sk) > 0 && !canLoad(sk))) continue;
    const k = sk.tries = (sk.tries || 0) + 1, b = stretch((k + 1 >> 1) * 9 * (k & 1 ? 1 : -1) % 90, sk.seek || LANDING); if (b) orderSkiffMove(sk, b.x, b.z); }
  for (const sk of W.skiffs) { if (sk.phase !== 'idle' || sk.tow || sk.state !== 'beached' && sk.state !== 'afloat') continue;
    let n = 0, busy = sk.wait.length + sk.queue.length, home = sk.fetch; for (const s of sk.seats) if (s.man && s.man.alive) { n++; if (s.man.bPhase !== 'sit') busy++; else if (s.man.unit.recall) home = true; }
    if (!n || !home) continue;
    // set upon where she lies: out of her and at them
    if (sk.state === 'beached' && busy && foe(sk.x, sk.z, 8)) { sk.phase = 'unload'; sk.nextT = W.t; for (const s of sk.seats) if (s.man) s.man.unit.recall = true; sk.fetch = false; continue; }
    if (busy || sk.fetch && left && freeSeats(sk) > 0) continue;
    sk.fetch = false; for (const s of sk.seats) if (s.man) s.man.unit.recall = true;
    if (!S.sunk) orderBoardShip(sk);
    else if (sk.state === 'beached') { const d = Math.hypot(S.x - sk.x, S.z - sk.z) || 1, k = Math.min(1, 160 / d); orderSkiffMove(sk, sk.x + (S.x - sk.x) * k, sk.z + (S.z - sk.z) * k) || orderSkiffMove(sk, S.x, S.z); } }   // nothing to row to: out to sea, and away
}

/* ---------- more of them, and more again ---------- */
function reinforce() {
  if (!W.alarm) return; if (W.fromSea && !W.landed) { W.nextWave = 0; return; }   // (at a black flag the town is up before anyone has landed: they are not sent for yet)
  // (the church bell calls each lot in; with nobody left to ring it they are longer coming)
  if (!W.nextWave) {   // the clock starts once somebody is in the town, or has been fighting for it
    if (!W.inTown && crews().some(u => live(u) && !u.boat && !u.onShip && (Math.hypot(u.cx - PLAZA.x, u.cz - PLAZA.z) < 170 || u.task?.at))) W.inTown = true;
    if (!W.inTown) return; W.nextWave = Math.max(W.soldiersAt + 30, W.t) + EVERY + (W.bell ? 0 : BELL_NOW); }
  if (W.bell && !W.rung && W.nextWave - W.t < 24) { W.rung = true; W.events.push({ kind: 'bell' }); } if (W.t < W.nextWave) return;
  const k = ++W.wave; W.nextWave = W.t + Math.max(LEAST, EVERY - SOONER * k) + (W.bell ? 0 : BELL_LATER); W.rung = false;
  let up = 0; for (const u of W.units) if (u.team && !u.post && fighting(u)) up += u.n; if (up >= AT_ONCE || W.sent >= IN_ALL) { W.wave--; return; }
  const n = Math.min(3, 2 + Math.floor(k / 4)), size = 11 + Math.min(9, k * 2);
  for (let i = 0; i < n && up < AT_ONCE; i++) { const p = i % 2 && k > 1 ? LANE_END : ROAD_END, a = i === 0;
    const u = makeUnit(1, 'soldiers', a ? 'Compañía de la ribera' : `${['Tercera', 'Cuarta', 'Quinta', 'Sexta', 'Séptima', 'Octava'][(W.wave + i) % 6]} compañía`, size, p.x + i * 2.5 - 3, p.z - 4 - (i >> 1) * 4, Math.PI);
    u.forBoats = a; u.role = i === 1 ? k % 2 ? 'cut' : 'hold' : null; if (a) u.stance = 'rush'; up += u.n; W.sent += u.n; W.units.push(u); W.events.push({ kind: 'arrive', u, wave: k, first: a }); }
}
/** (sim.ts) A church is in your hands, or its tower down: is it the one that rings the alarm? */
export function silenceBell(b, how) { if (!W.bell || b !== BUILDINGS.find(q => q.kind === 'church')) return; W.bell = false; if (W.nextWave) W.nextWave += BELL_NOW; W.events.push({ kind: 'bellout', b, how }); }
/** Boats lying empty on the sand that they may break up. */
const prey = () => { const L = W.skiffs.filter(usable); return L.length <= LEAVE_BOATS ? [] : L.filter(sk => sk.state === 'beached' && sk.phase === 'idle' && !seated(sk)); };
/** (sim.ts think) The company sent for the boats: true while it has eyes for nothing else. */
export function boatParty(u) {
  if (!u.forBoats) return false;
  for (const o of W.units) if (!o.team && fighting(o) && !o.boat && !o.onShip && Math.hypot(o.cx - u.cx, o.cz - u.cz) < 26) { if (u.stance === 'rush' && !u.charge) u.stance = 'loose'; return false; }
  let sk = null, bd = 1e9; for (const s of prey()) { const d = Math.hypot(s.x - u.cx, s.z - u.cz) * (s === u.prey ? .7 : 1); if (d < bd) { bd = d; sk = s; } }
  if (!sk) { u.prey = null; if (u.stance === 'rush') u.stance = 'loose'; return false; }
  if (u.target) { u.target = null; u.charge = false; u.goal = null; u.way = []; }
  const x = sk.x + Math.sin(sk.hdg) * 5, z = sk.z + Math.cos(sk.hdg) * 5;
  if (Math.hypot(u.cx - x, u.cz - z) < 5) { u.goal = null; u.way = []; u.face = Math.atan2(sk.x - u.cx, sk.z - u.cz); u.stance = 'loose'; u.prey = sk; return true; }
  if (u.prey !== sk || !u.goal) { u.prey = sk; u.stance = 'rush'; const p = { x, z }; pushAshore(p, 1); goTo(u, p.x, p.z); }
  return true; }
function breakBoats(dt) {
  for (const u of W.units) { const sk = u.prey; if (!sk || !fighting(u) || u.goal || u.melee.size || sk.phase !== 'idle' || sk.state !== 'beached' || seated(sk) || Math.hypot(u.cx - sk.x, u.cz - sk.z) > 14) continue;
    if (!sk.stove) W.events.push({ kind: 'staving', u, sk }); sk.stove = (sk.stove || 0) + dt * u.n / 5 / 16;
    if (sk.stove >= 1) { if (prey().length) wreck(sk); else sk.stove = .01; u.prey = null; } } }
function wreck(sk, why = 'stove') { sk.phase = 'wreck'; sk.hull = 0; for (const m of sk.wait) m.bWait = null; sk.wait.length = 0; for (const m of sk.queue) release(m); sk.queue.length = 0; W.events.push({ kind: 'boatlost', sk, why }); }

/* ---------- shot at on the water ---------- */
/** Is she worth a fort's powder: afloat, with men in her, and clear of the ship? */
export const inSight = sk => usable(sk) && !sk.tow && (sk.state === 'rowing' || sk.state === 'afloat') && (sk.phase === 'row' || sk.phase === 'launch' || sk.phase === 'beaching' || sk.phase === 'idle') && seated(sk) > 0;
/** A ball comes down at (x, z): does it strike a boat? */
export function hitBoat(x, z, b) {
  for (const sk of W.skiffs) { if (!usable(sk) || sk.tow || sk.phase === 'man' || sk.phase === 'manned') continue; const dx = x - sk.x, dz = z - sk.z, s = Math.sin(sk.hdg), c = Math.cos(sk.hdg);
    if (Math.abs(dx * c - dz * s) > sk.beam / 2 + .6 || Math.abs(dx * s + dz * c) > sk.len / 2 + .5) continue;
    sk.hull = (sk.hull ?? 1) - .55; const men = sk.seats.filter(q => q.man && q.man.alive).map(q => q.man).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
    let dead = 0; for (const m of men.slice(0, 2)) if (Math.random() < .55 && Math.hypot(m.x - x, m.z - z) < 2.6) { kill(m); dead++; }
    W.events.push({ kind: 'boathit', sk, x, z, b, dead, sinking: sk.hull <= 0 });
    if (sk.hull <= 0) { if (sk.state === 'beached') wreck(sk, 'shot'); else { sk.phase = 'sinking'; sk.sinkT = 0; sk.way.length = 0; for (const m of sk.wait) m.bWait = null; sk.wait.length = 0; for (const m of sk.queue) release(m); sk.queue.length = 0; } }
    return true; }
  return false; }
/** She fills, and is gone in ten seconds. The men swim for the nearest boat with room, the ship or the shore, if one is close; the plunder goes to the bottom. */
function founder(sk) {
  const S = W.ship, share = new Map(); let saved = 0, lost = 0, gold = 0;
  for (const s of sk.seats) { const m = s.man; if (!m || !m.alive) continue; share.set(m.unit, (share.get(m.unit) || 0) + 1); }
  for (const [u, n] of share) { const all = u.men.filter(m => m.alive).length, g = Math.round(u.loot * n / all); u.loot -= g; gold += g; }
  const other = W.skiffs.filter(o => o !== sk && usable(o) && !o.tow && o.state !== 'beached' && ['row', 'approach', 'idle'].includes(o.phase) && Math.hypot(o.x - sk.x, o.z - sk.z) < 45).sort((a, b) => Math.hypot(a.x - sk.x, a.z - sk.z) - Math.hypot(b.x - sk.x, b.z - sk.z));
  const formed = new Set();
  for (const s of sk.seats) { const m = s.man; s.man = null; if (!m || !m.alive) continue; m.rowing = false;
    const o = other.find(q => q.seats.some(t => !t.man));
    if (o) { const i = o.seats.findIndex(t => !t.man); o.seats[i].man = m; Object.assign(m, { ride: o, seat: i, bPhase: 'sit', bT: 0 }); saved++; }
    else if (S && !S.sunk && Math.hypot(S.x - sk.x, S.z - sk.z) < SHIP.L / 2 + 40) { onDeck(sk, m, (sk.side || 1) * 1.2, 0); saved++; }
    else if (coastD(sk.x, sk.z) > -45) { const b = nearestBeach(sk.x, sk.z), u = m.unit; release(m); m.x = m.bpx = b.x + Math.random() * 4 - 2; m.z = m.bpz = b.z + Math.random() * 4 - 2; saved++;
      if (!formed.has(u)) { formed.add(u); const p = { x: b.x, z: b.z }; pushAshore(p, 4); u.boat = null; u.bHome = u.home = false; u.x = u.cx = p.x; u.z = u.cz = p.z; if (u.anchor) { u.anchor.x = p.x; u.anchor.z = p.z; } u.goal = null; if (u.way) u.way.length = 0; formUp(u, p.x, p.z, sk.hdg); } }
    else { m.ride = null; m.seat = -1; kill(m); lost++; } }
  sk.gone = true; W.events.push({ kind: 'boatlost', sk, why: 'sunk', saved, lost, gold }); }

/* ---------- the ship covers them ---------- */
const COVER = 125;
/** The enemy nearest the landing (or the boats putting off from it) whom her guns may fire on without hitting your own men, within reach of her. */
export function coverMark(reach) {
  const S = W.ship; if (!W.alarm || !S || S.sunk) return null; let best = null, bd = COVER;
  for (const u of W.units) { if (!u.team || !fighting(u) || u.post || u.men.every(m => !m.alive || m.indoors)) continue;
    const d = Math.hypot(u.cx - LANDING.x, u.cz - LANDING.z); if (d > bd || Math.hypot(u.cx - S.x, u.cz - S.z) > reach) continue;
    if (W.units.some(o => !o.team && live(o) && o.men.some(m => m.alive && !m.onShip && !m.indoors && Math.hypot(m.x - u.cx, m.z - u.cz) < 30))) continue;
    bd = d; best = u; }
  return best; }
function cover() {   // (at your own helm her mate does it: shore.ts)
  const S = W.ship; if (!S || S.sunk || S.helm) return;
  if (S.target && S.target !== W.cover) { W.cover = null; return; }   // you have given her a mark of your own
  const t = S.goal ? null : coverMark(SHIP.range.round * .9);
  if (t) { if (!W.cover) W.events.push({ kind: 'cover', u: t }); S.ammo = Math.hypot(t.cx - S.x, t.cz - S.z) < SHIP.range.grape * .9 ? 'grape' : 'round'; S.target = t; }
  else if (S.target) { S.target = null; S.ammo = W.shot || 'round'; }
  W.cover = t; }

/* ---------- each step ---------- */
let tick = 0;
export function stepEscape(dt) {
  reinforce(); breakBoats(dt);
  for (let i = W.skiffs.length - 1; i >= 0; i--) { const sk = W.skiffs[i]; if (sk.phase === 'sinking' && (sk.sinkT += dt) > 10) founder(sk); if (sk.gone) W.skiffs.splice(i, 1); }
  if ((tick -= dt) > 0) return; tick = .5; gather(); cover(); }

/* ---------- who is away, and who is not ---------- */
/** Off, if she sailed this minute: on her deck, going up or down her side, or in a boat close enough to be picked up (any boat well out, if she is lost). */
export const away = m => { if (!m.alive) return false; if (m.onShip || m.aboard) return true; if (!(m.ride && m.seat >= 0)) return false;
  const sk = m.ride, S = W.ship; if (S.sunk) return sk.state !== 'beached' && !(sk.phase === 'launch'); return !(Math.hypot(sk.x - S.x, sk.z - S.z) > SHIP.L / 2 + 34); };
/** Living men who would be left, on the land and in the boats. */
export function wouldLeave() { let land = 0, boats = 0; for (const u of crews()) for (const m of u.men) if (m.alive && !away(m)) { if (ashore(m)) land++; else boats++; } return { land, boats, all: land + boats }; }
