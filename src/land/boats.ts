// @ts-nocheck
// The ship's boats (skiffs) and the sloop: men board a skiff one at a time into its seats, the skiff rows as one unit,
// beaches and the men jump out and form up on the sand; or it goes alongside the sloop and the men climb her side one
// by one at the ladder and chains and regroup on deck.
//
// W.skiffs: [{ id, name, x, z, hdg, seats: [{ dx, dz, man }], state: 'beached' | 'afloat' | 'rowing' | 'alongside',
//              way: [], goal, speed }]. The view draws them from this (replacing the static boats in the cove).
// Skiff frame: +dz toward the bow, +dx to starboard; world = (x, z) + dx * (cos hdg, -sin hdg) + dz * (sin hdg, cos hdg)
// (the sim's and Babylon's convention: rotation.y = hdg puts local +z along the heading).
// More fields for the view: len, beam (m); y: the height the hull rests at (0 afloat; the sand when beached: the view
// adds its own swell when afloat); pitch (rad, bow up + when she lies on a sloping beach); oar: stroke phase (radians,
// 0..2pi: sin(oar) > 0 is the pull); oars: 0 shipped (in the boat) .. 1 out and rowing (eases in and out); seats[i].row:
// an oarsman's thwart (he faces aft); tow: an empty boat towing astern of the sloop; crew: the squads she brought ashore.
//
// The men: the boats code owns a man while m.ride is set (queuing at the bow, stepping in, sitting, jumping out, climbing
// the sloop's side) and while m.onShip is true (on her deck). squad.ts must leave those men alone (and units with u.boat
// set: every live man seated in a skiff; or u.onShip: every live man on the sloop's deck). For the view: m.anim ('idle',
// 'walk', 'wade', 'sit', 'climb'), m.y (height of his feet; for 'sit' the thwart he sits on), m.yaw, m.v (0 when sitting,
// so the walk clip does not play), m.hop (0..1 while jumping in or out, else undefined), m.seat (seat index or -1),
// m.rowing (true on a thwart while the oars are out: swing with ride.oar).
//
// A raid from the sea (startAboard) begins the other way round: the landing party on the sloop's deck and the boats
// towing astern. orderManBoats hauls a boat up alongside (SLOTS: two a side), and the men go over the rail and down her
// side into it one at a time (bPhase 'toRail', 'down', then 'aft' to a thwart); a manned boat lies alongside ('manned')
// until it is ordered away, or rows off at once to the beach it was given (orderLandFromShip).
import { W, LANDING, live } from './sim';
import { hAt, coastD, BOUNDS, pushAshore, inside } from './terrain';
import { pathFor, lineClear } from './nav';
import { orderGroupMove, formUp, route, passed } from './squad';
import { V } from './view';
import { RS } from './vessel';
import { cliffHere, kindAt, COAST, SEAWALL } from './terrain';

/* ---------- the boat ---------- */
const LEN = 6.6, BEAM = 1.9, SEAT_H = .5, FLOOR_H = .18;
/** Seats in the boat's frame, in the order they fill from the bow over the beach (stern first, so nobody climbs over
 *  anybody): the coxswain at the tiller, four thwarts of two oarsmen, the bowman. */
const SEATS = [[0, -2.55, 0], [-.48, -1.55, 1], [.48, -1.55, 1], [-.48, -.5, 1], [.48, -.5, 1], [-.48, .55, 1], [.48, .55, 1], [-.48, 1.6, 1], [.48, 1.6, 1], [0, 2.6, 0]];
const NAMES = ['Black Ned\u2019s boat', 'Calico\u2019s boat', 'Long Tom\u2019s boat', 'The Frenchman\u2019s boat', 'Old Sam\u2019s boat', 'The jolly boat', 'The longboat', 'The yawl'];
const VMAX = 2.3, ACC = .32, DEC = .55, STROKE_HZ = .42;
const DRAFT = -.45;          // she floats where the bottom is deeper than this; beaches where it rises above it
/* ---------- the ship ("the sloop" below: whichever class she is, vessel.ts RS; the land view sets her .1 m down) ---------- */
const SET_DOWN = -.1;
const topY = lz => RS.C.topY(RS.C.sAt(lz));
export const deckY = lz => RS.C.deckAt(lz) + SET_DOWN;
/** Her deck where men stand, as the view measured it from her model once it has loaded (so a man coming over the rail
 *  lands on the planks he is then drawn on), else the hull formula. */
const deckH = (lz, lx = 0) => { const v = V.deckAt ? V.deckAt(lz, lx) : null; return v ?? deckY(lz); };
const halfW = lz => RS.C.halfW(RS.C.sAt(lz));
/** Her half-breadth at a height: the great ships' sides lean in above the water, so a man on the ladder keeps to the planking. */
const sideW = (lz, y) => RS.C.sideX ? RS.C.sideX(lz, y) : halfW(lz);
/** How long a man is on her side, against the sloop's: a high-sided ship is a longer climb. */
const climbK = lz => Math.max(1, Math.min(1.7, Math.sqrt(topY(lz) / 2.2)));
/** Where men climb her side, in her frame: the battens and man-ropes at the gangway, and the main chains by the mast. */
const CLIMB = [{ lz: -.7, kind: 'ladder' }, { lz: 3.2, kind: 'chains' }];
const ALONG_Z = 1.1;                         // the skiff's middle lies abreast this point of her side
/** Places on her deck where boarders gather (her frame), filled as they come over the side. */
const DECK = [];
function deckPlaces() {
  DECK.length = 0;
  for (let lz = 6.6; lz >= -6.2; lz -= .85) for (const k of [-1.75, -.85, .85, 1.75]) {
    if (RS.masts.some(z => Math.abs(lz - z) < .6) && Math.abs(k) < 1) continue;
    const w = sideW(lz, topY(lz)); let lx = k * Math.min(1, (w - .7) / 1.75);
    // a great ship: along her gangways, and in the waist beside them, clear of the hatches and boats down her middle
    if (RS.L > 28) { const g = V.walkAt ? V.walkAt(lz) : 99; lx = Math.sign(k) * (g < 90 ? (Math.abs(k) > 1 ? g + .55 : g - .75) : w - (Math.abs(k) > 1 ? 1.9 : 2.8)); }
    DECK.push({ lx, lz, man: null }); }
}

const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth01 = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

/* scratch, so the steps allocate nothing */
const P = { x: 0, z: 0 }, Q = { x: 0, z: 0 };
function toWorld(sk, dx, dz, out) { const s = Math.sin(sk.hdg), c = Math.cos(sk.hdg); out.x = sk.x + dx * c + dz * s; out.z = sk.z - dx * s + dz * c; return out; }
function shipToWorld(lx, lz, out) { const S = W.ship, s = Math.sin(S.hdg), c = Math.cos(S.hdg); out.x = S.x + lx * c + lz * s; out.z = S.z - lx * s + lz * c; return out; }
function worldToShip(x, z, out) { const S = W.ship, s = Math.sin(S.hdg), c = Math.cos(S.hdg), dx = x - S.x, dz = z - S.z; out.x = dx * c - dz * s; out.z = dx * s + dz * c; return out; }
const seatY = (sk, dz) => sk.y + SEAT_H + dz * Math.sin(sk.pitch);

/* ---------- setting up ---------- */
let sid = 0;
function makeSkiff(name, x, z, hdg) {
  const sk = { id: sid++, name, x, z, hdg, y: 0, pitch: 0, len: LEN, beam: BEAM, state: 'beached', way: [], goal: null, speed: 0, oar: 0, oars: 0,
    seats: SEATS.map(([dx, dz, row]) => ({ dx, dz, row: !!row, man: null })), phase: 'idle', wait: [], queue: [], nextT: 0, crew: [], landAt: null, tow: false, towK: 0, emptyT: 0, jam: 0, beachT: 0 };
  settle(sk); return sk;
}
/** The ship's boats for the raid: drawn up on the sand at the head of the cove, bows up the beach, side by side. */
export function setupSkiffs() {
  W.skiffs = []; sid = 0; inited = false;
  deckPlaces();   // a raid again: her deck is clear (the last raid's men are gone)
  if (!WC) waterGrid();   // the boats' water map, once per page (~40 ms), so the first row order does not hitch
  const n = 6;   // ten seats each: sixty men, the landing party
  for (let i = 0; i < n; i++) { const sk = placeBeached(NAMES[i], LANDING.x - (n - 1) * 3.4 + i * 6.8 + rnd(.6), LANDING.z - 14); sk.hdg += rnd(.12); settle(sk); W.skiffs.push(sk); }
}
/** A boat drawn up at the waterline nearest (x, z): her middle just in the wash, bow pointing up the beach. */
function placeBeached(name, x, z) {
  // walk to the waterline along the shore's slope
  for (let k = 0; k < 80; k++) { const d = coastD(x, z); if (Math.abs(d - .4) < .3) break; const g = slopeDir(x, z); x += g.x * clamp(.4 - d, -1.5, 1.5); z += g.z * clamp(.4 - d, -1.5, 1.5); }
  const g = slopeDir(x, z); return makeSkiff(name, x, z, Math.atan2(g.x, g.z));
}
/** Unit vector up the shore (toward the land) at a point. */
function slopeDir(x, z) { const e = 1.5, gx = coastD(x + e, z) - coastD(x - e, z), gz = coastD(x, z + e) - coastD(x, z - e), L = Math.hypot(gx, gz) || 1; Q.x = gx / L; Q.z = gz / L; return Q; }
/** Height and trim of the hull: afloat on the water, or resting on the sand with her stern in the wash. */
function settle(sk) {
  if (sk.state === 'beached') { toWorld(sk, 0, LEN * .42, P); const yb = Math.max(hAt(P.x, P.z), -.05); toWorld(sk, 0, -LEN * .42, P); const ys = Math.max(hAt(P.x, P.z), -.05);
    sk.y = (yb + ys) / 2; sk.pitch = Math.atan2(yb - ys, LEN * .84); }
  else { sk.y = 0; sk.pitch *= .9; }
}
let inited = false;
/** First step: the squads now exist; each boat remembers the squads that came ashore in her (her crew). */
function initCrews() {
  inited = true; const ours = W.units.filter(u => u.team === 0); let seats = 0; for (const sk of W.skiffs) seats += sk.seats.length;
  let men0 = 0; for (const u of ours) men0 += u.n0;
  while (seats < men0 && W.skiffs.length < NAMES.length) { const k = W.skiffs.length, sk = placeBeached(NAMES[k], LANDING.x + (k - 2.5) * 6.8, LANDING.z - 14); W.skiffs.push(sk); seats += sk.seats.length; }
  // by name (a squad called after its boat's captain) first, then the nearest boat with room
  const room = new Map(W.skiffs.map(sk => [sk, sk.seats.length]));
  for (const u of ours) { let best = null;
    for (const sk of W.skiffs) { const cap = sk.name.split('\u2019')[0]; if (u.name && u.name.indexOf(cap) >= 0 && room.get(sk) >= u.n0) { best = sk; break; } }
    if (!best) { let bd = 1e9; for (const sk of W.skiffs) { const d = Math.hypot(sk.x - u.x, sk.z - u.z); if (room.get(sk) >= u.n0 && d < bd) { bd = d; best = sk; } } }
    if (best) { room.set(best, room.get(best) - u.n0); best.crew.push(u); u.homeBoat = best; } }
}

/* ---------- orders ---------- */
export const canLoad = sk => sk.phase === 'idle' && (sk.state === 'beached' || (sk.state === 'afloat' && hAt(sk.x, sk.z) > -1.1));
export const freeSeats = sk => { let n = 0; for (const s of sk.seats) if (!s.man) n++; return n - sk.wait.length - sk.queue.length; };
const liveMen = u => { let n = 0; for (const m of u.men) if (m.alive && !m.aboard && !m.ride && !m.onShip) n++; return n; };
/** These squads go to the skiff (nearest free if none given) and board one man at a time into seats. A squad that will
 *  not fit takes the rest of its men to the next boat. Returns the boats used. */
export function orderEmbark(units, skiff = null, ashoreOnly = false) {
  const used = [];
  // squads on the sloop's deck go down her side into a boat alongside
  const deck = units.filter(u => live(u) && u.team === 0 && u.state !== 'rout' && u.men.some(m => m.alive && m.onShip && m.bPhase === 'deck'));
  // (not when they have been called back to her: a squad may be split, some of it up already)
  if (deck.length && !ashoreOnly) used.push(...orderManBoats(deck, skiff));
  const us = units.filter(u => live(u) && u.team === 0 && u.state !== 'rout' && !u.onShip);
  const ref = skiff || (us[0] ? { x: us[0].cx, z: us[0].cz } : null); if (!ref) return used;
  us.sort((a, b) => Math.hypot(a.cx - ref.x, a.cz - ref.z) - Math.hypot(b.cx - ref.x, b.cz - ref.z));
  for (const u of us) {
    cancelEmbark(u);
    let left = []; for (const m of u.men) if (m.alive && !m.aboard && !m.ride && !m.onShip) left.push(m);
    if (!left.length) continue;
    // boats in order of preference: the one clicked, then the nearest that can take the whole squad, then any with room
    const cands = W.skiffs.filter(sk => canLoad(sk) && freeSeats(sk) > 0)
      .sort((a, b) => (a === skiff ? -1e6 : 0) + (freeSeats(a) >= left.length ? 0 : 500) + Math.hypot(a.x - u.cx, a.z - u.cz)
                    - ((b === skiff ? -1e6 : 0) + (freeSeats(b) >= left.length ? 0 : 500) + Math.hypot(b.x - u.cx, b.z - u.cz)));
    let first = null;
    for (const sk of cands) { if (!left.length) break; if (first && Math.hypot(sk.x - first.x, sk.z - first.z) > 60) continue;   // (those left over: only a boat close by)
      const k = Math.min(freeSeats(sk), left.length); if (k <= 0) continue;
      // nearest men to this boat go in her
      left.sort((a, b) => Math.hypot(a.x - sk.x, a.z - sk.z) - Math.hypot(b.x - sk.x, b.z - sk.z));
      const go = left.splice(0, k);
      for (const m of go) { m.bWait = sk; m.bWaitT = W.t; m.bAlone = !!first; sk.wait.push(m); }
      if (!used.includes(sk)) used.push(sk);
      if (!first) { first = sk; // the squad walks up to her bow; a second squad for the same boat stands off to one side
        const side = (sk.wait.length + sk.queue.length > go.length ? 1 : 0) + (sk.seats.some(s => s.man) ? 1 : 0);
        toWorld(sk, (side % 2 ? 1 : -1) * (side ? 2.6 : 0), LEN / 2 + 3.2, P); pushAshore(P, 1);
        u.bDest = { x: P.x, z: P.z }; orderGroupMove([u], P.x, P.z, { face: wrapA(sk.hdg + Math.PI) }); } }
  }
  return used;
}
/** Take back an embark order for a squad's men not yet in the boat (the UI or squad.ts call this on a new order). */
export function cancelEmbark(u) {
  u.recall = false;   // (escape.ts orderToShip: a new order takes that one back)
  for (const m of u.men) { const sk = m.bWait; if (sk) { pull(sk.wait, m); m.bWait = null; }
    if (m.ride && m.bPhase === 'queue') { pull(m.ride.queue, m); release(m); } }
  u.bDest = null;
}
function pull(a, x) { const i = a.indexOf(x); if (i >= 0) { a[i] = a[a.length - 1]; a.length--; } }
function pullOrdered(a, x) { const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); }
/** Row the skiff (with whoever is in it) to (x, z): beach it if that is the shore, else lie there. False if she cannot
 *  go (nobody to row, or nowhere for a boat to reach). */
export function orderSkiffMove(skiff, x, z, opts = {}) {
  const sk = skiff; if (!sk || sk.phase === 'unload' || sk.phase === 'climb') return false;
  if (sk.phase === 'man') { sk.after = { x, z }; return true; }   // still taking her men off the sloop: she goes when they are in
  let rowers = 0; for (const s of sk.seats) if (s.man && s.man.alive && s.man.bPhase === 'sit') rowers++;
  if (rowers < 1) return false;   // (one man can scull her, slowly)
  // whoever is still waiting on the beach for this boat stays ashore
  for (let i = sk.wait.length - 1; i >= 0; i--) sk.wait[i].bWait = null; sk.wait.length = 0;
  for (let i = sk.queue.length - 1; i >= 0; i--) release(sk.queue[i]); sk.queue.length = 0;
  let dest;
  if (hAt(x, z) < DRAFT - .2) dest = { x, z, beach: false };
  else { const b = beachPoint(x, z, sk); if (!b) return false; dest = b; }
  sk.goal = dest; sk.ship = null; sk.tow = false; sk.bBest = sk.bStuck = undefined;
  const from = sk.state === 'beached' ? backOff(sk) : sk;
  sk.way = boatPath(from.x, from.z, dest.beach ? dest.ax : dest.x, dest.beach ? dest.az : dest.z);
  if (!sk.way) { sk.goal = null; sk.way = []; return false; }
  if (dest.beach) sk.way.push({ x: dest.x, z: dest.z });
  sk.phase = sk.state === 'beached' ? 'launch' : 'row'; sk.launchT = 0; sk.state = sk.state === 'beached' ? 'beached' : 'rowing';
  return true;
}
/** Take the skiff alongside the sloop; its men climb up her side one by one and regroup on deck. */
export function orderBoardShip(skiff) {
  const sk = skiff, S = W.ship; if (!sk || !S || S.sunk || sk.phase === 'unload') return false;
  let n = 0; for (const s of sk.seats) if (s.man && s.man.alive && s.man.bPhase === 'sit') n++; if (n < 1) return false;
  for (let i = sk.wait.length - 1; i >= 0; i--) sk.wait[i].bWait = null; sk.wait.length = 0;
  for (let i = sk.queue.length - 1; i >= 0; i--) release(sk.queue[i]); sk.queue.length = 0;
  // her side toward the boat
  worldToShip(sk.x, sk.z, P); sk.side = P.x >= 0 ? 1 : -1; sk.ship = S; sk.goal = null; sk.tow = false;
  shipToWorld(sk.side * (halfW(ALONG_Z) + 6), ALONG_Z - 9, Q);
  const from = sk.state === 'beached' ? backOff(sk) : sk;
  sk.way = boatPath(from.x, from.z, Q.x, Q.z) || [{ x: Q.x, z: Q.z }];
  sk.phase = sk.state === 'beached' ? 'launch' : 'row'; sk.launchT = 0; if (sk.state !== 'beached') sk.state = 'rowing';
  return true;
}
/* ---------- a raid from the sea: the landing party starts on the sloop's deck ---------- */
/** Where boats lie alongside to be manned, in her frame: two a side, forward and aft of the mainmast's chains. */
const SLOTS = [{ side: 1, lz: 4.2 }, { side: -1, lz: 4.2 }, { side: 1, lz: -4 }, { side: -1, lz: -4 }];
const slotFree = i => !W.skiffs.some(o => o.slot === i && (o.phase === 'man' || o.phase === 'manned'));
const freeSlot = () => { for (let i = 0; i < SLOTS.length; i++) if (slotFree(i)) return i; return -1; };
/** Water deep enough for her whole hull, with a metre under her keel to spare, all along the line from a to b (her
 *  middle, and her sides out to her breadth and her ends along it). */
function shipLine(ax, az, bx, bz, spare = 1) {
  const L = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, lim = RS.draught - spare, hw = RS.BEAM, half = RS.L * .5;
  for (let d = -half; d <= L + half; d += 4) { const x = ax + ux * d, z = az + uz * d;
    if (hAt(x, z) > lim || hAt(x + uz * hw, z - ux * hw) > lim || hAt(x - uz * hw, z + ux * hw) > lim) return false; }
  return true;
}
/** The raid begins at sea (land.ts start with sea): her own ship comes in from the offing north of the bay mouth, under
 *  way, heading in for deep water inside the mouth, every squad on her deck and the boats towing astern in a line. From
 *  there the player sails her where he likes (ui: right-click the water) and anchors her (H, or where she stops). */
export function startAboard(at = null) {
  const S = W.ship; W.fromSea = true; W.landed = false;
  // the line in through the mouth that keeps deep water under her all the way (the castle's channel, x near 0), the
  // nearest to the middle of the channel; a 74 needs more water than a sloop
  const line = (from) => { for (let spare = 1; spare >= 0; spare -= .5)
    for (const gx of [-10, 0, -20, 10, -30, 20, -40, 30, -50, 40, -60, 50, -70, 60, -80])
      for (const gz of [-380, -360, -400, -340, -420, -320]) {
        if (from) { if (shipLine(from.x, from.z, gx, gz, spare)) return { sx: from.x, sz: from.z, gx, gz }; continue; }
        for (const ox of [0, 10, -10, 20, -20, 30, -30, 40, -40]) if (shipLine(gx + ox, -700, gx, gz, spare)) return { sx: gx + ox, sz: -700, gx, gz }; }
    return null; };
  S.legs = []; S.helm = !!at?.helm;
  if (S.helm) { S.x = at.x; S.z = at.z; S.hdg = at.hdg; S.spd = at.spd; S.goal = null; S.legs = null; S.sail = 1; S.lean = at.roll ? at.roll[2] * .8 / Math.max(.5, Math.min(6, at.spd)) : 0; }
  else if (at) { // from the battle (game/port.ts): where she was there, with the way she had on
    S.x = at.x; S.z = at.z; S.hdg = at.hdg; S.spd = at.spd; S.lean = at.roll ? at.roll[2] / Math.max(1, at.spd) : 0;   // (how far she heels for her way, as the wind had her)
    const b = nearestBeach(at.x, at.z), near = b && Math.hypot(b.x - at.x, b.z - at.z) < 210 && at.z > -470;
    const one = near ? null : line(at), two = near || one ? null : line(null);
    if (near) { S.goal = null; S.legs = null; }   // close in already: she lets go her anchor here
    else if (one) S.goal = { x: one.gx, z: one.gz };
    else if (two) { S.goal = { x: two.sx, z: Math.min(-560, Math.max(-700, at.z)) }; S.legs = [{ x: two.gx, z: two.gz }]; }
    else S.goal = { x: -10, z: -560 }; }
  else { const best = line(null) || { sx: -10, sz: -700, gx: -10, gz: -560 };   // (not for this bay: open water off the mouth)
    S.x = best.sx; S.z = best.sz; S.hdg = Math.atan2(best.gx - best.sx, best.gz - best.sz); S.spd = Math.min(2.2, RS.speed * .7);
    S.goal = { x: best.gx, z: best.gz }; }
  S.target = null; S.why = '';
  deckPlaces();
  let i = 0;
  for (const u of W.units) { if (u.team !== 0) continue;
    for (const m of u.men) { const p = DECK[i++ % DECK.length]; p.man = m;
      Object.assign(m, { onShip: true, bPhase: 'deck', bDeck: p, slx: p.lx, slz: p.lz, ride: null, seat: -1, bIdle: Math.random() * 4, bLook: Math.random() * 6.28, bYaw: 0, v: 0, anim: 'idle' });
      shipToWorld(p.lx, p.lz, P); m.x = P.x; m.z = P.z; m.y = deckH(p.lz, p.lx); m.yaw = S.hdg; }
    u.x = u.cx = S.x; u.z = u.cz = S.z; if (u.anchor) { u.anchor.x = S.x; u.anchor.z = S.z; } u.goal = null; if (u.way) u.way.length = 0;
    u.onShip = true; u.home = true; u.bHome = true; }
  W.veer = at ? W.skiffs.length * (LEN + 2) + 9 : 0; W.haul = false;   // (from the battle: they are veered out from under her counter as she stands in)
  W.skiffs.forEach((sk, j) => { Object.assign(sk, { tow: true, under: !!at, towK: j, state: 'alongside', phase: 'idle', way: [], goal: null, speed: S.spd, y: 0, pitch: 0, slot: -1 });
    shipToWorld((j % 2 ? 1.2 : -1.2), RS.Z0 - 6.5 - j * (LEN + 2), Q); sk.x = Q.x; sk.z = Q.z; sk.hdg = S.hdg; });
}
/** These squads, from the sloop's deck, go down her side into boats: the one given if it has room, else each squad's own
 *  boat, else any boat towing or alongside with seats. Each boat is hauled up alongside (two a side at a time; the rest
 *  wait in tow) and its men go over the rail one by one. dest: once a boat is manned she rows off for it (a beach, or a
 *  point on the water). Returns the boats used. */
export function orderManBoats(units, skiff = null, dest = null) {
  const used = [], S = W.ship; if (!S || S.sunk) return used;
  const ok = sk => sk && (sk.tow || sk.phase === 'man' || sk.phase === 'manned' || (sk.phase === 'idle' && sk.state === 'alongside')) && sk.seats.some(st => !st.man);
  for (const u of units) { if (!live(u) || u.team !== 0) continue;
    let men = u.men.filter(m => m.alive && m.onShip && m.bPhase === 'deck'); if (!men.length) continue;
    const cands = [skiff, u.homeBoat, ...W.skiffs].filter((sk, i, a) => ok(sk) && a.indexOf(sk) === i);
    for (const sk of cands) { if (!men.length) break;
      const go = men.splice(0, sk.seats.filter(st => !st.man).length);
      for (const m of go) { const si = sk.seats.findIndex(st => !st.man); const st = sk.seats[si]; st.man = m;
        Object.assign(m, { ride: sk, seat: si, bPhase: 'toRail', bT: 0, bLane: (si % 2), rowing: false }); }
      if (sk.phase !== 'man' && sk.phase !== 'manned') { sk.tow = false; sk.phase = 'man'; sk.slot = freeSlot(); sk.latchT = 0; sk.ready = false; }
      else if (sk.phase === 'manned') sk.phase = 'man';
      sk.downBusy = sk.downBusy || [null, null]; sk.downNext = sk.downNext || [0, 0];
      if (dest) sk.after = dest;
      if (!used.includes(sk)) used.push(sk); } }
  return used;
}
/** Squads on the sloop's deck: into the boats and away for (x, z), each boat its own stretch of the beach there. */
export function orderLandFromShip(units, x, z) {
  const deck = units.filter(u => live(u) && u.team === 0 && u.men.some(m => m.alive && m.onShip && m.bPhase === 'deck'));
  const boats = orderManBoats(deck, null, null);
  // along the shore at the point: the boats side by side, eight or nine metres apart
  const e = 3, gx = coastD(x + e, z) - coastD(x - e, z), gz = coastD(x, z + e) - coastD(x, z - e), gl = Math.hypot(gx, gz) || 1, tx = -gz / gl, tz = gx / gl;
  // (each boat's own place slid up or down to the water's edge there: on a curving shore ten metres along may be out on the water, where she would lie and wait with everyone in her)
  const dry = hAt(x, z) >= DRAFT - .2, edge = (px, pz) => { for (let k = 0; dry && k < 40 && hAt(px, pz) < -.1; k++) { const g = slopeDir(px, pz); px += g.x; pz += g.z; } return { x: px, z: pz }; };
  boats.forEach((sk, i) => { const o = (i - (boats.length - 1) / 2) * 10, p = edge(x + tx * o, z + tz * o); sk.after = { x: p.x, z: p.z, x0: x, z0: z }; });
  // the first landing of a raid from the sea makes that beach the landing: where the crews regroup, bank their plunder
  // and are taken off again (sim.ts LANDING; it starts at the cove)
  if (boats.length && W.fromSea && !W.landed && hAt(x, z) >= DRAFT - .2) { const p = landingUp(x, z); LANDING.x = p.x; LANDING.z = p.z; }
  return boats;
}
/** A place about ten metres up the beach from where boats run ashore at (x, z): out of the wash, clear of houses. */
function landingUp(x, z) {
  for (let k = 0; k < 80; k++) { const d = coastD(x, z); if (Math.abs(d) < .4) break; const g = slopeDir(x, z), s = clamp(-d, -1.5, 1.5); x += g.x * s; z += g.z * s; }
  const P2 = { x, z };
  for (let k = 0; k < 10; k++) { const g = slopeDir(P2.x, P2.z), nx = P2.x + g.x, nz = P2.z + g.z;
    if (inside(nx, nz, 1) || cliffHere(nx, nz) >= 1 || hAt(nx, nz) > 6) break; P2.x = nx; P2.z = nz; }
  pushAshore(P2, 4);
  for (let k = 0; k < 10 && hAt(P2.x, P2.z) < .3; k++) { const g = slopeDir(P2.x, P2.z); P2.x += g.x; P2.z += g.z; }
  return P2;
}
/* ---------- beaches a boat can land on ---------- */
let BEACHES = null;
/** Points along the coast (every ~6 m) where boats can run ashore and men walk up from the water: sand, no cliff, no
 *  wall or house, and the land behind it high and dry. Made once, the first time it is asked for. */
function beaches() {
  BEACHES = [];
  for (let i = 0; i + 1 < COAST.length; i++) { const a = COAST[i], b = COAST[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(L / 6));
    for (let k = 0; k < n; k++) { let x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      // onto the shore the ground really has there: a metre up from the water's edge
      for (let j = 0; j < 60; j++) { const d = coastD(x, z); if (Math.abs(d - 1) < .35) break; const g = slopeDir(x, z), s = clamp(1 - d, -2, 2); x += g.x * s; z += g.z * s; }
      if (Math.abs(coastD(x, z) - 1) > .8) continue;
      const g = slopeDir(x, z), ux = x + g.x * 6, uz = z + g.z * 6, wx = x - g.x * 8, wz = z - g.z * 8;
      if (kindAt(x, z) !== 1 && kindAt(x + g.x * 2, z + g.z * 2) !== 1) continue;   // sand
      if (cliffHere(x, z) >= 1 || cliffHere(ux, uz) >= 1) continue;                  // no cliff over it
      if (inside(x, z, 2) || inside(ux, uz, 1)) continue;                            // nor a wall, a fort or a house
      if (x > SEAWALL.x0 - 8 && x < SEAWALL.x1 + 8 && Math.abs(z - SEAWALL.z) < 30) continue;   // nor under the town's sea wall and quays
      if (hAt(ux, uz) < .3 || hAt(ux, uz) > 5 || hAt(wx, wz) > -.6) continue;        // dry land behind, water a boat floats in before it
      BEACHES.push({ x, z }); } }
  return BEACHES;
}
/** The nearest beach to (x, z) where the boats can land (a point just up from the water's edge), or null. */
export function nearestBeach(x, z) {
  const B = BEACHES || beaches(); let best = null, bd = 1e18;
  for (const p of B) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best ? { x: best.x, z: best.z } : null;
}
/** A boat hauled up to her place alongside, and held there by her painter while her men come down into her; manned,
 *  she lies there until she is ordered away (or goes at once, if she was given a place to row to). */
function manStep(sk, dt) {
  const S = W.ship; if (!S || S.sunk) { sk.phase = 'idle'; sk.state = 'afloat'; sk.slot = -1; return; }
  if (sk.slot < 0 || !slotFree2(sk)) { sk.slot = freeSlot(); sk.latchT = 0; }
  if (sk.slot < 0) { towStep(sk, dt); sk.ready = false; return; }   // every place alongside is taken: she waits in tow
  sk.state = 'alongside'; sk.latchT = (sk.latchT || 0) + dt;
  const sl = SLOTS[sk.slot]; shipToWorld(sl.side * (halfW(sl.lz) + BEAM / 2 + .25), sl.lz, Q);
  const k = Math.min(1, dt * (sk.latchT < 3 ? .9 : 6));
  sk.x += (Q.x - sk.x) * k; sk.z += (Q.z - sk.z) * k; sk.hdg = wrapA(sk.hdg + wrapA(S.hdg - sk.hdg) * k); sk.speed = S.spd || 0; settle(sk);
  sk.ready = sk.latchT > 1.5 && Math.hypot(Q.x - sk.x, Q.z - sk.z) < .6;
  if (sk.phase === 'man') { let n = 0, wait = 0; for (const st of sk.seats) if (st.man && st.man.alive) { n++; if (st.man.bPhase !== 'sit') wait++; }
    if (!n) { sk.phase = 'idle'; sk.tow = true; sk.slot = -1; return; }   // nobody coming after all: back in tow
    if (!wait) { sk.phase = 'manned'; W.events.push({ kind: 'manned', skiff: sk });
      if (sk.after) { const a = sk.after; sk.after = null; sk.phase = 'manned';
        if (!orderSkiffMove(sk, a.x, a.z) && (a.x0 === undefined || !orderSkiffMove(sk, a.x0, a.z0)) && hAt(a.x, a.z) > DRAFT - 1) { sk.seek = { x: a.x, z: a.z }; sk.tries = 0; } } } }   // her stretch of shore will not do: the beach itself
}
const slotFree2 = sk => !W.skiffs.some(o => o !== sk && o.slot === sk.slot && (o.phase === 'man' || o.phase === 'manned'));
/** A man who was going down into a boat that left without him: back to a place on her deck. */
function backToDeck(m) {
  m.ride = null; m.seat = -1; m.bPhase = 'deck'; m.onShip = true; m.rowing = false; m.y = undefined;
  let best = null, bd = 1e9; for (const p of DECK) if (!p.man) { const d = (p.lx - m.slx) ** 2 + (p.lz - m.slz) ** 2; if (d < bd) { bd = d; best = p; } }
  if (best) best.man = m; m.bDeck = best || { lx: m.slx, lz: m.slz }; m.bIdle = W.t + 1;
}
/** The skiff at a world point (for the UI's picking), or null. */
export function skiffAt(x, z) {
  let best = null, bd = 1e9;
  for (const sk of W.skiffs || []) { const dx = x - sk.x, dz = z - sk.z, s = Math.sin(sk.hdg), c = Math.cos(sk.hdg), lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < BEAM / 2 + .7 && Math.abs(lz) < LEN / 2 + .7) { const d = lx * lx + lz * lz; if (d < bd) { bd = d; best = sk; } } }
  return best;
}
/** The skiff a squad sits in (every live man seated), or null: the UI sends its move orders to orderSkiffMove. */
export const skiffOf = u => u.boat || null;
/** Every live man of the squad is off the beach: seated in a boat or on the sloop's deck (for atBoats / sailAway). */
export const safeAboard = u => !!(u.boat || u.onShip);

/* ---------- where to go ---------- */
/** A place to run a boat ashore near (x, z): the point where her bow takes the ground, the approach line in from the sea
 *  (ax, az, eight boat-lengths out is too far: ten metres), and the heading up the beach. */
function beachPoint(x, z, sk) {
  // the nearest water of the right depth to the click
  let bx = 0, bz = 0, bd = 1e9;
  for (let r = 0; r <= 60; r += 2) { for (let a = 0, n = Math.max(1, Math.round(r * .8)); a < n; a++) { const t = a / n * 6.2832, px = x + Math.cos(t) * r, pz = z + Math.sin(t) * r, h = hAt(px, pz);
      if (h < -.25 && h > -.9 && px > BOUNDS.x0 - 60 && px < BOUNDS.x1 + 60) { const d = Math.hypot(px - x, pz - z) + Math.hypot(px - sk.x, pz - sk.z) * .02; if (d < bd) { bd = d; bx = px; bz = pz; } } }
    if (bd < 1e9 && r > Math.sqrt(bd) + 4) break; }
  if (bd === 1e9) return null;
  const g = slopeDir(bx, bz), gx = g.x, gz = g.z;
  // the approach: straight out to sea from there until the water is deep
  let ax = bx, az = bz; for (let k = 0; k < 30; k++) { ax -= gx * 1.5; az -= gz * 1.5; if (hAt(ax, az) < -1.9 && k > 5) break; }
  // where the men form up: up the beach from the bow
  let fx = bx, fz = bz; for (let k = 0; k < 40; k++) { fx += gx; fz += gz; if (coastD(fx, fz) > 5 && !inside(fx, fz, 1)) break; }
  return { x: bx + gx * 2, z: bz + gz * 2, ax, az, hdg: Math.atan2(gx, gz), beach: true, fx, fz };
}
/** Where a boat drawn up on the beach floats once she has been shoved off: two lengths straight astern. */
function backOff(sk) { toWorld(sk, 0, -LEN * 1.6, P); return { x: P.x, z: P.z }; }

/* ---------- a boat's way over the water ---------- */
// Coarse A* over water deep enough for a laden boat (4 m cells), used when nav.pathFor's boat planning is not there yet
// or its way crosses land. Arrays made once.
const GC = 4, GX0 = BOUNDS.x0 - 120, GZ0 = BOUNDS.z0 - 120, GNX = Math.ceil((BOUNDS.x1 - BOUNDS.x0 + 240) / GC), GNZ = Math.ceil((BOUNDS.z1 - BOUNDS.z0 + 240) / GC);
let WC = null, GG = null, FR = null, CL = null, HP = null, HK = null;
function waterGrid() { WC = new Uint8Array(GNX * GNZ); GG = new Float32Array(GNX * GNZ); FR = new Int32Array(GNX * GNZ); CL = new Uint8Array(GNX * GNZ); HP = new Float32Array(GNX * GNZ * 2); HK = new Int32Array(GNX * GNZ * 2);
  for (let j = 0; j < GNZ; j++) for (let i = 0; i < GNX; i++) { const x = GX0 + (i + .5) * GC, z = GZ0 + (j + .5) * GC; let h = hAt(x, z);
    for (const [ox, oz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) h = Math.max(h, hAt(x + ox, z + oz));
    WC[j * GNX + i] = h < -.8 ? (h < -1.8 ? 10 : 18) : 0; } }
const boatWater = (x, z) => hAt(x, z) < DRAFT - .2;
function lineWater(ax, az, bx, bz, skipEnd = 0) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.5);
  for (let k = 1; k < n; k++) { const t = k / n; if (L * (1 - t) < skipEnd) break; if (!boatWater(ax + (bx - ax) * t, az + (bz - az) * t)) return false; } return true; }
function boatPath(ax, az, bx, bz) {
  if (lineWater(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  // the navigator's boat planning, if its way is good for a boat
  let w = null; try { w = pathFor(ax, az, bx, bz, { boat: true }); } catch (e) { w = null; }
  if (w && w.length) { let px = ax, pz = az, ok = true; for (const p of w) { if (!lineWater(px, pz, p.x, p.z)) { ok = false; break; } px = p.x; pz = p.z; } if (ok) return w.map(p => ({ x: p.x, z: p.z })); }
  if (!WC) waterGrid();
  const ci = x => clamp(Math.floor((x - GX0) / GC), 0, GNX - 1), cj = z => clamp(Math.floor((z - GZ0) / GC), 0, GNZ - 1);
  const near = (i, j) => { if (WC[j * GNX + i]) return j * GNX + i; for (let r = 1; r < 10; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const ni = i + di, nj = j + dj; if (ni >= 0 && nj >= 0 && ni < GNX && nj < GNZ && WC[nj * GNX + ni]) return nj * GNX + ni; } return -1; };
  const s = near(ci(ax), cj(az)), t = near(ci(bx), cj(bz)); if (s < 0 || t < 0) return null;
  GG.fill(1e9); FR.fill(-1); CL.fill(0); let hn = 0;
  const ti = t % GNX, tj = (t - ti) / GNX, hh = k => { const i = k % GNX, j = (k - i) / GNX, dx = Math.abs(i - ti), dz = Math.abs(j - tj); return (Math.max(dx, dz) + .414 * Math.min(dx, dz)) * 10; };
  const push = (k, f) => { let i = hn++; HP[i] = f; HK[i] = k; while (i) { const p = (i - 1) >> 1; if (HP[p] <= HP[i]) break; const tf = HP[p], tk = HK[p]; HP[p] = HP[i]; HK[p] = HK[i]; HP[i] = tf; HK[i] = tk; i = p; } };
  const pop = () => { const k = HK[0]; hn--; if (hn) { HP[0] = HP[hn]; HK[0] = HK[hn]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hn && HP[l] < HP[m]) m = l; if (r < hn && HP[r] < HP[m]) m = r; if (m === i) break;
    const tf = HP[m], tk = HK[m]; HP[m] = HP[i]; HK[m] = HK[i]; HP[i] = tf; HK[i] = tk; i = m; } } return k; };
  GG[s] = 0; push(s, hh(s)); let found = false;
  while (hn && hn < HP.length - 16) { const k = pop(); if (CL[k]) continue; CL[k] = 1; if (k === t) { found = true; break; }
    const i = k % GNX, j = (k - i) / GNX;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= GNX || nj >= GNZ) continue;
      const nk = nj * GNX + ni, c = WC[nk]; if (!c || (di && dj && (!WC[j * GNX + ni] || !WC[nj * GNX + i]))) continue;
      const ng = GG[k] + c * (di && dj ? 1.414 : 1); if (ng < GG[nk]) { GG[nk] = ng; FR[nk] = k; push(nk, ng + hh(nk)); } } }
  if (!found) return null;
  const cells = []; for (let k = t; k !== -1; k = FR[k]) cells.push(k); cells.reverse();
  const pts = cells.map(k => { const i = k % GNX, j = (k - i) / GNX; return { x: GX0 + (i + .5) * GC, z: GZ0 + (j + .5) * GC }; }); pts[pts.length - 1] = { x: bx, z: bz };
  const out = []; let cx = ax, cz = az, i = 0;
  while (i < pts.length) { let j = Math.min(pts.length - 1, i + 60); while (j > i && !lineWater(cx, cz, pts[j].x, pts[j].z)) j--; out.push(pts[j]); cx = pts[j].x; cz = pts[j].z; i = j + 1; }
  return out;
}

/* ---------- every step ---------- */
export function stepBoats(dt) {
  if (!W.skiffs || !dt) return;
  if (!inited) initCrews();
  if (W.haul) W.veer = Math.min(W.skiffs.length * (LEN + 2) + 9, (W.veer || 0) + dt * 18); else if (W.veer > 0) W.veer = Math.max(0, W.veer - dt * Math.min(5, 1 + W.veer * .5));
  for (const sk of W.skiffs) { rowStep(sk, dt); loadStep(sk, dt); }
  for (let i = 0; i < W.skiffs.length; i++) for (let j = i + 1; j < W.skiffs.length; j++) keepApart(W.skiffs[i], W.skiffs[j], dt);
  for (const sk of W.skiffs) for (const st of sk.seats) if (st.man) riderStep(sk, st, dt);
  for (const sk of W.skiffs) for (let i = 0; i < sk.queue.length; i++) queueStep(sk, sk.queue[i], i, dt);
  deckStep(dt);
  squadsStep();
}

/* the boat itself: shoving off, rowing with the stroke, turning, running ashore, lying alongside */
function rowStep(sk, dt) {
  const S = W.ship;
  // oars out while she pulls, boated when she lies still
  const pulling = sk.phase === 'row' || sk.phase === 'beaching' || sk.phase === 'approach';
  sk.oars = clamp(sk.oars + (pulling ? dt / 1.6 : -dt / 2.2), 0, 1);
  if (sk.oars > 0) sk.oar = (sk.oar + dt * 6.2832 * STROKE_HZ * (.75 + .25 * sk.oars)) % 6.2832;
  if (sk.phase === 'sinking') { sk.speed *= Math.max(0, 1 - dt * .6); sk.x += Math.sin(sk.hdg) * sk.speed * dt; sk.z += Math.cos(sk.hdg) * sk.speed * dt; sk.y = -.075 * sk.sinkT; sk.pitch = -.03 * sk.sinkT; return; }
  if (sk.phase === 'wreck') return;
  if (sk.phase === 'launch') {   // two men put their shoulders to her and she slides back into the water
    let busy = false; for (const s of sk.seats) if (s.man && s.man.bPhase !== 'sit') busy = true;
    if (busy) return;
    sk.launchT += dt; const v = Math.min(1.1, sk.launchT * .7);
    const s = Math.sin(sk.hdg), c = Math.cos(sk.hdg); sk.x -= s * v * dt; sk.z -= c * v * dt; sk.speed = -v;
    toWorld(sk, 0, LEN * .45, P);
    if (hAt(P.x, P.z) < DRAFT - .35 || sk.launchT > 9) { sk.state = 'rowing'; sk.phase = sk.ship ? 'row' : 'row'; }
    else if (hAt(sk.x, sk.z) < -.05) sk.state = 'afloat';
    settle(sk); return; }
  if (sk.phase === 'alongside' || sk.phase === 'climb') { alongside(sk, dt); return; }
  if (sk.phase === 'man' || sk.phase === 'manned') { manStep(sk, dt); return; }
  if (sk.tow) { towStep(sk, dt); return; }
  if (sk.phase !== 'row' && sk.phase !== 'beaching' && sk.phase !== 'approach') { // lying still: drifts to a stop
    sk.speed *= Math.max(0, 1 - dt * 1.5); if (Math.abs(sk.speed) > .01) { sk.x += Math.sin(sk.hdg) * sk.speed * dt; sk.z += Math.cos(sk.hdg) * sk.speed * dt; }
    settle(sk); return; }
  // rowers: the more oars the quicker, a little faster empty
  let n = 0, oars = 0; for (const s of sk.seats) if (s.man && s.man.alive && s.man.bPhase === 'sit') { n++; if (s.row) oars++; }
  if (n < 1) { sk.phase = 'idle'; sk.state = 'afloat'; sk.way.length = 0; return; }
  const vmax = Math.min(VMAX, .7 + .23 * oars) * (.5 + .5 * (sk.hull ?? 1)) * (sk.phase === 'approach' ? .7 : 1);
  // the alongside approach: the sloop moves, so the target moves with her
  if (sk.ship) { if (S.sunk) { sk.ship = null; sk.phase = 'idle'; sk.state = 'afloat'; return; }
    if (!sk.way.length || sk.phase === 'approach') { // last leg: come up under her quarter and lay her alongside
      // (one boat at a time at the ladder: the next lies off her quarter until it is clear)
      const taken = W.skiffs.some(o => o !== sk && o.side === sk.side && (o.phase === 'alongside' || o.phase === 'climb') || o !== sk && o.phase === 'approach' && o.side === sk.side && (o.apT || 0) > (sk.apT || 0));
      sk.phase = 'approach'; if (taken) sk.apT = 0; else sk.apT = (sk.apT || 0) + dt; const fwd = taken ? -13 : Math.max(-9, -9 + sk.apT * 2.2);
      shipToWorld(sk.side * (halfW(ALONG_Z) + BEAM / 2 + .25 + Math.max(0, -fwd) * .35), Math.min(ALONG_Z, ALONG_Z + fwd), Q);
      steer(sk, Q.x, Q.z, dt, Math.min(VMAX * 1.2, Math.max(.4, (S.spd || 0) + Math.hypot(Q.x - sk.x, Q.z - sk.z) * .5)), S.hdg);
      // her bowman gets a line aboard: at once if she comes up fair, and after a while however she lies (the ship may be swinging to bring her guns to bear)
      const off = Math.hypot(Q.x - sk.x, Q.z - sk.z); if (!taken && fwd >= 0 && (off < 1.4 && Math.abs(wrapA(sk.hdg - S.hdg)) < .5 || off < 6 && sk.apT > 14 || off < 12 && sk.apT > 30)) { sk.phase = 'alongside'; sk.state = 'alongside'; sk.latchT = 0; sk.climbNext = W.t + 1.2; sk.apT = 0; }
      return; } }
  // follow the way
  const wp = sk.way[0]; if (!wp) { arrive(sk); return; }
  const last = sk.way.length === 1, beachLeg = last && sk.goal && sk.goal.beach;
  const d = Math.hypot(wp.x - sk.x, wp.z - sk.z);
  if (!last && d < 6) { sk.way.shift(); return; }
  if (beachLeg) { // straight in up the beach: she runs on and grounds
    sk.phase = 'beaching'; toWorld(sk, 0, LEN * .45, P); const hb = hAt(P.x, P.z);
    // another boat already lies where she meant to land: if she makes no headway for a few seconds, the men go over the
    // side here and wade the rest of the way
    if (d < (sk.bBest ?? 1e9) - .3) { sk.bBest = d; sk.bStuck = 0; } else if ((sk.bStuck = (sk.bStuck || 0) + dt) > 4 && hAt(sk.x, sk.z) > -1.3) {
      sk.speed = 0; sk.state = 'afloat'; sk.phase = sk.fetch ? 'idle' : 'unload'; sk.way.length = 0; sk.nextT = W.t + .4; sk.bBest = sk.bStuck = undefined; settle(sk); return; }
    if (hb > -.2) { // the forefoot takes the sand: she slides on a little and stops
      sk.beachT += dt; sk.speed = Math.max(0, sk.speed - dt * (1.6 + 3 * Math.max(0, hb + .2)));
      sk.x += Math.sin(sk.hdg) * sk.speed * dt; sk.z += Math.cos(sk.hdg) * sk.speed * dt;
      if (sk.speed < .05) { sk.state = 'beached'; sk.phase = sk.fetch ? 'idle' : 'unload'; if (sk.fetch) sk.goal = null; sk.way.length = 0; sk.nextT = W.t + .5 + Math.random() * .3; sk.beachT = 0; settle(sk); }
      else settle(sk);
      return; }
    steer(sk, wp.x, wp.z, dt, Math.min(vmax, 1.6), sk.goal.hdg); return; }
  steer(sk, wp.x, wp.z, dt, last ? Math.min(vmax, Math.sqrt(2 * DEC * .6 * d) + .1) : vmax, null);
  if (last && d < 1.5) arrive(sk);
}
function arrive(sk) { sk.way.length = 0;
  if (sk.ship) { sk.phase = 'approach'; return; }
  if (sk.goal && sk.goal.beach) return;
  sk.phase = 'idle'; sk.state = 'afloat'; sk.goal = null; }
/** If the ship lies between the boat and (tx, tz): into Q, the corner to pull for first, round her bow or her stern, whichever is the shorter way (else she would lie grinding along the ship's side). */
function round(sk, tx, tz) {
  const S = W.ship; if (!S || S.sunk || Math.hypot(sk.x - S.x, sk.z - S.z) > RS.L + 12) return false;
  worldToShip(sk.x, sk.z, Q); const ax = Q.x, az = Q.z; worldToShip(tx, tz, Q); const bx = Q.x, bz = Q.z, w = RS.BEAM / 2 + 1.5, z0 = RS.Z0 - 2, z1 = RS.Z1 + 3;
  let hit = false; for (let i = 1; i < 40 && !hit; i++) { const k = i / 40 * Math.min(1, (RS.L * 1.5 + 12) / (Math.hypot(bx - ax, bz - az) || 1)), x = ax + (bx - ax) * k, z = az + (bz - az) * k; hit = Math.abs(x) < w && z > z0 && z < z1; }
  if (!hit) return false;
  const s = ax < 0 ? -1 : 1, past = az > z1 + 1 ? 1 : az < z0 - 1 ? -1 : 0, e = past || (Math.abs(z1 - az) + Math.abs(z1 - bz) < Math.abs(z0 - az) + Math.abs(z0 - bz) ? 1 : -1);
  shipToWorld((past ? -s : s) * (w + 2.5), e > 0 ? z1 + 4 : z0 - 4, Q); return true; }
/** Pull toward (tx, tz): turn the bow round (quicker with way on), ease the speed when the turn is sharp, the boat
 *  surging on each stroke. endHdg: lay her on this heading as she gets close (alongside, up the beach). */
function steer(sk, tx, tz, dt, vWant, endHdg) {
  if (sk.phase === 'row' && round(sk, tx, tz)) { tx = Q.x; tz = Q.z; }
  const dx = tx - sk.x, dz = tz - sk.z, d = Math.hypot(dx, dz);
  let want = Math.atan2(dx, dz);
  if (endHdg != null && d < 8) want = wrapA(endHdg + wrapA(want - endHdg) * clamp(d / 8, .3, 1));
  const err = wrapA(want - sk.hdg), rate = .16 + .22 * Math.min(1, Math.abs(sk.speed) / 1.5);
  sk.hdg = wrapA(sk.hdg + clamp(err, -rate * dt, rate * dt));
  if (Math.abs(err) > 1.1) vWant = Math.min(vWant, .5);
  else if (Math.abs(err) > .5) vWant = Math.min(vWant, 1.1);
  sk.speed += clamp(vWant - sk.speed, -DEC * dt, ACC * dt);
  const surge = 1 + .14 * Math.sin(sk.oar) * sk.oars;   // each pull of the oars, then the glide
  let nx = sk.x + Math.sin(sk.hdg) * sk.speed * surge * dt, nz = sk.z + Math.cos(sk.hdg) * sk.speed * surge * dt;
  // do not run on the shore by accident (only the beaching leg goes aground), nor into the sloop
  toWorld(sk, 0, LEN * .5, P); const bx = P.x + (nx - sk.x), bz = P.z + (nz - sk.z);
  const hNew = hAt(bx, bz);
  if (sk.phase !== 'beaching' && hNew > DRAFT + .1 && hNew > hAt(P.x, P.z) - .01) { // the bow would take the ground: hold water and pull her head round
    sk.speed = 0; sk.jam += dt; sk.hdg = wrapA(sk.hdg + clamp(err, -.18 * dt, .18 * dt));
    if (sk.jam > 3 && sk.way.length) { const g = sk.way[sk.way.length - 1]; sk.way = boatPath(sk.x, sk.z, sk.goal && sk.goal.beach ? sk.goal.ax : g.x, sk.goal && sk.goal.beach ? sk.goal.az : g.z) || []; if (sk.goal && sk.goal.beach) sk.way.push({ x: sk.goal.x, z: sk.goal.z }); sk.jam = 0; }
    nx = sk.x; nz = sk.z; } else sk.jam = 0;
  const S = W.ship; if (S && !S.sunk && sk.phase !== 'approach') { worldToShip(nx, nz, Q); if (Math.abs(Q.x) < halfW(Q.z) + 1.4 && Q.z > RS.Z0 - 1 && Q.z < RS.Z1 + 2) { const lx = (Q.x < 0 ? -1 : 1) * (halfW(Q.z) + 1.4), lz = Q.z; shipToWorld(lx, lz, Q); nx = Q.x; nz = Q.z; sk.speed *= .97; } }
  sk.x = nx; sk.z = nz; settle(sk);
}
/** Lying alongside: her painter fast to the sloop's side, she moves and turns with her. */
function alongside(sk, dt) {
  const S = W.ship; if (!S || S.sunk) { sk.phase = 'idle'; sk.state = 'afloat'; sk.ship = null; return; }
  sk.latchT = (sk.latchT || 0) + dt;
  shipToWorld(sk.side * (halfW(ALONG_Z) + BEAM / 2 + .25), ALONG_Z, Q);
  const k = Math.min(1, dt * (sk.latchT < 2 ? 1.5 : 6));
  sk.x += (Q.x - sk.x) * k; sk.z += (Q.z - sk.z) * k; sk.hdg = wrapA(sk.hdg + wrapA(S.hdg - sk.hdg) * k); sk.speed = S.spd || 0; settle(sk);
  // empty: drop astern on her painter and tow
  let any = false; for (const s of sk.seats) if (s.man) any = true;
  if (!any && sk.phase === 'climb') { sk.emptyT += dt; if (sk.emptyT > 2) { sk.phase = 'idle'; sk.tow = true; sk.emptyT = 0; let n = 0; for (const o of W.skiffs) if (o !== sk && o.tow) n++; sk.towK = n; } }
}
function towStep(sk, dt) {
  const S = W.ship; if (!S || S.sunk) { sk.tow = false; sk.state = 'afloat'; return; }
  sk.state = 'alongside';
  const v = W.veer || 0, lz = RS.Z0 - 6.5 - sk.towK * (LEN + 2) + v, in0 = Math.min(lz, RS.Z0 + 3); sk.under = v > 0 && lz > RS.Z0 + 3;
  shipToWorld((sk.towK % 2 ? 1.2 : -1.2) * (v > 0 ? Math.max(.25, Math.min(1, (RS.Z0 - in0) / 12)) : 1), in0, Q);
  const k = v > 0 ? 1 : Math.min(1, dt * .8); sk.x += (Q.x - sk.x) * k; sk.z += (Q.z - sk.z) * k; sk.hdg = wrapA(sk.hdg + wrapA(S.hdg - sk.hdg) * k * .7); sk.speed = S.spd || 0; settle(sk);
}
function keepApart(a, b, dt) {
  if (a.state === 'beached' && b.state === 'beached') return; if ((a.tow || a.phase === 'alongside' || a.phase === 'man' || a.phase === 'manned') && (b.tow || b.phase === 'alongside' || b.phase === 'man' || b.phase === 'manned')) return;
  const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz, R = BEAM + 1.2; if (d2 > (LEN + 1) * (LEN + 1)) return;
  // (a boat held up among those towing astern shoulders through between them: escape.ts gather)
  if (a.slip > W.t && b.state === 'alongside' || b.slip > W.t && a.state === 'alongside') return;
  // hulls as a short row of circles along each keel
  let px = 0, pz = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const ax = a.x + Math.sin(a.hdg) * i * 2.2, az = a.z + Math.cos(a.hdg) * i * 2.2, bx = b.x + Math.sin(b.hdg) * j * 2.2, bz = b.z + Math.cos(b.hdg) * j * 2.2;
    const ex = bx - ax, ez = bz - az, e = Math.hypot(ex, ez); if (e < R && e > 1e-3) { px += ex / e * (R - e); pz += ez / e * (R - e); } }
  if (!px && !pz) return;
  const held = o => o.state === 'beached' || o.phase === 'alongside' || o.phase === 'man' || o.phase === 'manned' || o.tow;
  const fa = held(a) ? 0 : held(b) ? 1 : .5, k = Math.min(1, dt * 3);
  a.x -= px * fa * k; a.z -= pz * fa * k; b.x += px * (1 - fa) * k; b.z += pz * (1 - fa) * k;
}

/* the men coming down to her bow and stepping in, one at a time */
function loadStep(sk, dt) {
  // men walking down with their squad join the line at her bow when they are close, or soon anyway
  for (let i = sk.wait.length - 1; i >= 0; i--) { const m = sk.wait[i];
    if (!m.alive || m.aboard || m.unit.state === 'rout') { m.bWait = null; sk.wait[i] = sk.wait[sk.wait.length - 1]; sk.wait.length--; continue; }
    if (!canLoad(sk)) { m.bWait = null; sk.wait[i] = sk.wait[sk.wait.length - 1]; sk.wait.length--; continue; }
    const d = Math.hypot(m.x - sk.x, m.z - sk.z);
    if (m.passage) continue;
    if (d < 9 && lineClear(m.x, m.z, m.x + (sk.x - m.x) * .5, m.z + (sk.z - m.z) * .5) || W.t - m.bWaitT > 6 && (m.bAlone || !m.unit.goal)) { sk.wait[i] = sk.wait[sk.wait.length - 1]; sk.wait.length--; m.bWait = null; take(m, sk, 'queue'); m.bQ = sk.queue.length; sk.queue.push(m); } }
  if (!sk.queue.length || W.t < sk.nextT) return;
  if (!canLoad(sk) && sk.phase !== 'idle') return;
  // the next man in: leader first among those at the bow, then whoever is nearest it
  toWorld(sk, 0, LEN / 2 + .6, P); let best = -1, bs = 1e9;
  for (let i = 0; i < sk.queue.length; i++) { const m = sk.queue[i], d = Math.hypot(m.x - P.x, m.z - P.z); if (d > 3.2) continue; const sc = d + (m.unit.slotOf ? (m.unit.slotOf[m.i] || 0) : m.i) * .25; if (sc < bs) { bs = sc; best = i; } }
  if (best < 0) return;
  let seat = -1; for (let i = 0; i < sk.seats.length; i++) if (!sk.seats[i].man) { seat = i; break; } if (seat < 0) return;
  const m = sk.queue[best]; sk.queue.splice(best, 1);
  sk.seats[seat].man = m; m.seat = seat; m.bPhase = 'step'; m.bT = 0; m.bx0 = m.x; m.bz0 = m.z;
  sk.nextT = W.t + .4 + Math.random() * .4;
  W.events.push({ kind: 'board', m, skiff: sk, seat });
}
function take(m, sk, phase) { m.bpx = m.x; m.bpz = m.z; m.ride = sk; m.bPhase = phase; m.bT = 0; m.seat = -1; m.way = null; m.bWay = null; m.foe = null; m.fireAt = -1; }
export function release(m) { m.ride = null; m.bPhase = null; m.seat = -1; m.hop = undefined; m.rowing = false; m.y = undefined; m.anim = 'idle'; }
/** A man in the line at the bow: a loose knot beside her stem, every man waiting his turn. */
function queueStep(sk, m, k, dt) {
  if (!m.alive) { pullOrdered(sk.queue, m); release(m); return; }
  const side = k % 2 ? 1 : -1, row = Math.floor(k / 2);
  toWorld(sk, side * (.9 + row * .55 + (m.i % 3) * .15), LEN / 2 + 1.1 + row * .9, P);
  const d = Math.hypot(P.x - m.x, P.z - m.z);
  if (d > 6 && !m.bWay && !lineClear(m.x, m.z, m.x + (P.x - m.x) * .8, m.z + (P.z - m.z) * .8)) m.bWay = route(m.x, m.z, P.x, P.z);   // some way off, and not in sight of her: round by the way, not through the houses
  while (m.bWay && m.bWay.length && passed(m.bWay, m.x, m.z, 1.2)) m.bWay.shift();
  if (m.bWay && m.bWay.length > 1) { P.x = m.bWay[0].x; P.z = m.bWay[0].z; }
  walkTo(m, P.x, P.z, dt, d > 8 ? 3.2 : 1.5);
  if (m.v < .2) m.yaw = turnTo(m.yaw, Math.atan2(sk.x - m.x, sk.z - m.z), dt * 3);
}
/** A man the boats code owns walks: his own position (m.bpx, m.bpz) is the truth, so nothing else drags him about. */
function walkTo(m, tx, tz, dt, v) {
  const dx = tx - m.bpx, dz = tz - m.bpz, d = Math.hypot(dx, dz);
  if (d < .05) { m.x = m.bpx; m.z = m.bpz; m.v = 0; m.anim = 'idle'; m.y = undefined; return true; }
  const s = Math.min(d, v * Math.min(1, d / .6 + .3) * dt); m.bpx += dx / d * s; m.bpz += dz / d * s; m.x = m.bpx; m.z = m.bpz; m.v = s / dt;
  m.yaw = turnTo(m.yaw, Math.atan2(dx, dz), dt * 8); m.anim = m.v > .3 ? (hAt(m.x, m.z) < -.15 ? 'wade' : 'walk') : 'idle'; m.y = undefined; return d - s < .05;
}
const turnTo = (a, b, k) => a + clamp(wrapA(b - a), -k, k);
/** A man who has a seat: stepping to her bow, hopping over, going aft to his thwart; sitting; jumping out; climbing. */
function riderStep(sk, st, dt) {
  const m = st.man;
  if (!m.alive) { st.man = null; m.ride = null; m.rowing = false; return; }   // his body slumps where he was
  m.bT += dt;
  const seatFace = st.row ? wrapA(sk.hdg + Math.PI) : sk.hdg;
  switch (m.bPhase) {
    case 'step': { toWorld(sk, (m.i % 2 ? .35 : -.35), LEN / 2 + .35, P); if (walkTo(m, P.x, P.z, dt, 1.4) || m.bT > 3) { m.bPhase = 'hop'; m.bT = 0; m.bx0 = m.x; m.bz0 = m.z; m.by0 = hAt(m.x, m.z); } break; }
    case 'hop': { // over the gunwale by the bow: a step up and in
      const k = smooth01(m.bT / .55); toWorld(sk, st.dx * .4, LEN / 2 - .9, P);
      m.x = m.bx0 + (P.x - m.bx0) * k; m.z = m.bz0 + (P.z - m.bz0) * k; m.y = m.by0 + (seatY(sk, LEN / 2 - .9) - SEAT_H + FLOOR_H - m.by0) * k + Math.sin(k * Math.PI) * .38;
      m.hop = k; m.anim = 'walk'; m.v = 0; m.yaw = turnTo(m.yaw, wrapA(sk.hdg + Math.PI), dt * 6);
      if (m.bT >= .55) { m.bPhase = 'aft'; m.bT = 0; m.hop = undefined; m.blz = LEN / 2 - .9; } break; }
    case 'aft': { // along the bottom boards to his thwart
      const goal = st.dz, step = Math.min(Math.abs(goal - m.blz), 1.3 * dt); m.blz += Math.sign(goal - m.blz) * step;
      toWorld(sk, st.dx * clamp(1 - Math.abs(goal - m.blz), 0, 1), m.blz, P); m.x = P.x; m.z = P.z; m.y = seatY(sk, m.blz) - SEAT_H + FLOOR_H;
      m.anim = 'walk'; m.v = 1.2; m.yaw = turnTo(m.yaw, goal < m.blz ? wrapA(sk.hdg + Math.PI) : sk.hdg, dt * 6);
      if (Math.abs(goal - m.blz) < .02) { m.bPhase = 'sit'; m.bT = 0; } break; }
    case 'sit': { toWorld(sk, st.dx, st.dz, P); m.x = P.x; m.z = P.z; m.y = seatY(sk, st.dz); m.v = 0; m.anim = 'sit'; m.hop = undefined;
      m.yaw = turnTo(m.yaw, seatFace, dt * 5); m.rowing = st.row && sk.oars > .5;
      // unloading on a beach: one man at a time over the bow and sides, bowman first
      if (sk.phase === 'unload' && W.t >= sk.nextT && nextOut(sk) === st) { m.bPhase = 'out'; m.bT = 0; m.rowing = false; sk.nextT = W.t + .45 + Math.random() * .35;
        m.bx0 = m.x; m.bz0 = m.z; m.by0 = m.y; const side = st.dx === 0 ? 0 : Math.sign(st.dx);
        toWorld(sk, side ? side * (BEAM / 2 + .75) : rnd(.4), side ? st.dz + .5 : LEN / 2 + .9, P); m.bx1 = P.x; m.by1 = hAt(P.x, P.z); m.bz1 = P.z;
        W.events.push({ kind: 'jump', m, skiff: sk }); }
      // alongside the sloop: up her side at the ladder and the chains, one man at a time at each
      else if (sk.phase === 'alongside' || sk.phase === 'climb') climbTurn(sk, st);
      break; }
    case 'toRail': { // on the sloop's deck: to the rail abreast his boat, and wait his turn to go down
      if (sk.phase !== 'man' && sk.phase !== 'manned') { st.man = null; backToDeck(m); break; }
      const S = W.ship; if (sk.slot < 0) { m.v = 0; m.anim = 'idle'; shipToWorld(m.slx, m.slz, P); m.x = P.x; m.z = P.z; m.y = deckH(m.slz, m.slx); break; }
      const sl = SLOTS[sk.slot], lz = sl.lz + (m.bLane ? 1.35 : -1.35), lx = sl.side * (sideW(lz, topY(lz)) - .55);
      const dx = lx - m.slx, dz = lz - m.slz, d = Math.hypot(dx, dz);
      if (d > .03) { const s = Math.min(d, 1.3 * Math.min(1, d / .5 + .3) * dt); m.slx += dx / d * s; m.slz += dz / d * s; m.v = s / dt; m.anim = m.v > .3 ? 'walk' : 'idle'; m.bYaw = Math.atan2(dx, dz); }
      else { m.v = 0; m.anim = 'idle'; m.bYaw = turnTo(m.bYaw ?? 0, sl.side * Math.PI / 2, dt * 4); }
      shipToWorld(m.slx, m.slz, P); m.x = P.x; m.z = P.z; m.y = deckH(m.slz, m.slx); m.yaw = wrapA(S.hdg + (m.bYaw || 0));
      const L = m.bLane ? 1 : 0;
      if (d < .1 && sk.ready && !sk.downBusy[L] && W.t >= sk.downNext[L]) {   // over the side
        sk.downBusy[L] = m; if (m.bDeck && m.bDeck.man === m) m.bDeck.man = null; m.bDeck = null; m.onShip = false;
        m.bPhase = 'down'; m.bT = 0; m.bDur = (1.9 + Math.random() * .5) * climbK(lz); m.bLz = lz; m.bSide = sl.side; m.bY0 = m.y;
        W.events.push({ kind: 'downside', m, skiff: sk }); }
      break; }
    case 'down': { // over the rail, then hand under hand down her side into the boat
      const S = W.ship, T = m.bDur, k = Math.min(1, m.bT / T), side = m.bSide, lz = m.bLz, rail = topY(lz) + SET_DOWN + .05, hw = sideW(lz, topY(lz));
      worldToShip(sk.x, sk.z, Q); const blz = lz - Q.z;   // where along the boat he comes down (boat and sloop lie parallel)
      const floor = seatY(sk, blz) - SEAT_H + FLOOR_H + .25;
      let lx, y;
      if (k < .25) { const a = smooth01(k / .25); lx = side * (hw - .55 + .83 * a); y = m.bY0 + (rail - .35 - m.bY0) * a + Math.sin(a * Math.PI) * .5; }
      else { const a = smooth01((k - .25) / .75); y = rail - .35 + (floor - (rail - .35)) * a; lx = side * (sideW(lz, y) + .28 - .1 * (1 - a)); }
      shipToWorld(lx, lz, P); m.x = P.x; m.z = P.z; m.y = y; m.v = 0; m.anim = 'climb'; m.yaw = wrapA(S.hdg - side * Math.PI / 2);
      if (k >= 1) { const L = m.bLane ? 1 : 0; sk.downBusy[L] = null; sk.downNext[L] = W.t + .3 + Math.random() * .3;
        m.bPhase = 'aft'; m.bT = 0; m.blz = clamp(blz, -LEN / 2 + .6, LEN / 2 - .6); m.y = undefined; }
      break; }
    case 'out': { // up on the gunwale, over, and down into the wash
      const T = .6, k = smooth01(m.bT / T);
      m.x = m.bx0 + (m.bx1 - m.bx0) * k; m.z = m.bz0 + (m.bz1 - m.bz0) * k; m.y = m.by0 + (m.by1 - m.by0) * k + Math.sin(k * Math.PI) * .45;
      m.hop = k; m.anim = 'walk'; m.v = 0; m.yaw = turnTo(m.yaw, Math.atan2(m.bx1 - m.bx0, m.bz1 - m.bz0), dt * 8);
      if (m.bT >= T) { st.man = null; ashore(sk, m); } break; }
    case 'toClimb': { // stands and moves along the boat to the foot of the ladder
      const c = CLIMB[m.bC], dzb = c.lz - ALONG_Z, step = Math.min(Math.abs(dzb - m.blz), 1.2 * dt); m.blz += Math.sign(dzb - m.blz) * step;
      toWorld(sk, -sk.side * (BEAM / 2 - .3), m.blz, P); m.x = P.x; m.z = P.z; m.y = seatY(sk, m.blz) - SEAT_H + FLOOR_H + .25;
      m.anim = 'walk'; m.v = step > 1e-4 ? 1.2 : 0; m.yaw = turnTo(m.yaw, wrapA(sk.hdg - sk.side * Math.PI / 2), dt * 6);
      if (Math.abs(dzb - m.blz) < .02) { m.bPhase = 'climb'; m.bT = 0; m.bDur = (2 + Math.random() * .8) * climbK(c.lz); m.bh0 = m.y; } break; }
    case 'climb': { // hand over hand up the hull to the rail, then over it and down on deck
      const c = CLIMB[m.bC], S = W.ship, T = m.bDur, k = Math.min(1, m.bT / T), side = sk.side;
      const rail = topY(c.lz) + SET_DOWN + .05, hw = sideW(c.lz, topY(c.lz));
      let lx, y;
      if (k < .8) { const a = smooth01(k / .8); y = m.bh0 + (rail - .35 - m.bh0) * a; lx = side * (sideW(c.lz, y) + .28 - .1 * a); m.anim = 'climb'; }
      else { const a = smooth01((k - .8) / .2); lx = side * (hw - .1 - .9 * a); y = rail - .35 + Math.sin(a * Math.PI) * .5 + (deckH(c.lz, lx) - rail + .35) * a; m.anim = 'climb'; }
      shipToWorld(lx, c.lz, P); m.x = P.x; m.z = P.z; m.y = y; m.v = 0; m.yaw = wrapA(S.hdg - side * Math.PI / 2);
      if (k >= 1) { st.man = null; onDeck(sk, m, lx, c.lz); } break; }
  }
}
/** The next man out over the side: from the bow aft, the coxswain last. */
function nextOut(sk) { for (let i = sk.seats.length - 1; i >= 0; i--) { const s = sk.seats[i]; if (s.man && s.man.alive && s.man.bPhase === 'sit') return s; } return null; }
/** In the wash beside the boat: he is his squad's again, and walks up the sand to his place. */
function ashore(sk, m) {
  release(m); m.anim = hAt(m.x, m.z) < -.15 ? 'wade' : 'walk';
  const u = m.unit;
  if (u.bLand !== sk.landN) { u.bLand = sk.landN; // the first man of his squad out: the squad forms up on the sand
    const g = sk.goal && sk.goal.beach ? sk.goal : null; let fx, fz;
    if (g) { fx = g.fx; fz = g.fz; } else { toWorld(sk, 0, LEN / 2 + 6, P); pushAshore(P, 4); fx = P.x; fz = P.z; }
    // two squads from one boat stand side by side
    let k = 0; for (const s of sk.crewNow || []) { if (s === u) break; k++; }
    const lat = (k - ((sk.crewNow ? sk.crewNow.length : 1) - 1) / 2) * 5, c = Math.cos(sk.hdg), s = Math.sin(sk.hdg);
    fx += c * lat; fz -= s * lat; Q.x = fx; Q.z = fz; pushAshore(Q, 3); fx = Q.x; fz = Q.z;
    u.boat = null; u.home = u.bHome ? false : u.home; u.bHome = false;
    u.x = fx; u.z = fz; if (u.anchor) { u.anchor.x = fx; u.anchor.z = fz; } u.goal = null; if (u.way) u.way.length = 0;
    formUp(u, fx, fz, sk.hdg); W.landed = true;
    W.events.push({ kind: 'landed', u, skiff: sk }); }
}
/** Alongside: whose turn it is to climb at each point. */
function climbTurn(sk, st) {
  const m = st.man; if (W.t < sk.climbNext) return;
  for (let c = 0; c < CLIMB.length; c++) {
    if (sk.climbBusy && sk.climbBusy[c]) continue;
    // the man seated nearest this point goes
    const dzb = CLIMB[c].lz - ALONG_Z; let best = null, bd = 1e9;
    for (const s of sk.seats) if (s.man && s.man.alive && s.man.bPhase === 'sit') { const d = Math.abs(s.dz - dzb) + Math.abs(s.dx + sk.side * .5) * .3; if (d < bd) { bd = d; best = s; } }
    if (best !== st) continue;
    if (!sk.climbBusy) sk.climbBusy = [null, null];
    sk.climbBusy[c] = m; m.bPhase = 'toClimb'; m.bT = 0; m.bC = c; m.blz = st.dz; m.rowing = false;
    sk.phase = 'climb'; sk.climbNext = W.t + .7 + Math.random() * .5;
    W.events.push({ kind: 'climb', m, skiff: sk, at: CLIMB[c].kind });
    return; }
}
/** Over her rail: on deck, he walks to a place with his squad. */
export function onDeck(sk, m, lx, lz) {
  if (sk.climbBusy) for (let c = 0; c < sk.climbBusy.length; c++) if (sk.climbBusy[c] === m) sk.climbBusy[c] = null;
  m.ride = null; m.seat = -1; m.bPhase = 'deck'; m.onShip = true; m.slx = lx; m.slz = lz; m.bT = 0;
  // a deck place near his mates who are already aboard, else near where he came over the side
  const u = m.unit; let ax = lx, az = lz, n = 0;
  for (const o of u.men) if (o !== m && o.onShip && o.bDeck) { ax += o.bDeck.lx; az += o.bDeck.lz; n++; }
  if (n) { ax /= n + 1; az /= n + 1; ax = ax * .5 + Math.sign(lx) * .5; }
  let best = null, bd = 1e9; for (const p of DECK) if (!p.man) { const d = (p.lx - ax) ** 2 + (p.lz - az) ** 2; if (d < bd) { bd = d; best = p; } }
  if (best) best.man = m; m.bDeck = best || { lx: lx * .5, lz };
  m.bIdle = W.t + 2 + Math.random() * 4; m.bLook = Math.random() * 6.28;
  W.events.push({ kind: 'ondeck', m });
}
/** Men on the sloop: their places are in her frame, so they go where she goes. */
function deckStep(dt) {
  const S = W.ship; if (!S) return;
  for (const u of W.units) { if (u.team !== 0) continue; for (const m of u.men) { if (!m.onShip) continue;
    if (!m.alive) { if (m.bDeck && m.bDeck.man === m) m.bDeck.man = null; worldToShip(m.x, m.z, Q); m.slx = Q.x; m.slz = Q.z; m.onShip = false; continue; }
    if (m.bPhase !== 'deck' || !m.bDeck) continue;   // going to the rail to man a boat: riderStep has him
    const p = m.bDeck, dx = p.lx - m.slx, dz = p.lz - m.slz, d = Math.hypot(dx, dz);
    if (d > .03) { const s = Math.min(d, 1.1 * Math.min(1, d / .5 + .3) * dt); m.slx += dx / d * s; m.slz += dz / d * s; m.v = s / dt; m.anim = m.v > .3 ? 'walk' : 'idle';
      m.bYaw = Math.atan2(dx, dz); }
    else { m.v = 0; m.anim = 'idle';
      if (W.t > m.bIdle) { m.bIdle = W.t + 3 + Math.random() * 6; m.bLook = Math.random() < .6 ? Math.sign(p.lx || 1) * Math.PI / 2 + rnd(.7) : rnd(Math.PI); } // looks out over the side, or about him
      m.bYaw = turnTo(m.bYaw ?? 0, m.bLook, dt * 1.5); }
    shipToWorld(m.slx, m.slz, P); m.x = P.x; m.z = P.z; m.y = deckH(m.slz, m.slx); m.yaw = wrapA(S.hdg + (m.bYaw || 0)); } }
}
/** The squads: in a boat (every live man seated), landed, or aboard the sloop (bank their plunder there). */
function squadsStep() {
  for (const u of W.units) { if (u.team !== 0 || u.state === 'gone') continue;
    let n = 0, sat = 0, deck = 0, boat = null;
    for (const m of u.men) { if (!m.alive || m.aboard) continue; n++; if (m.ride && m.bPhase === 'sit') { sat++; boat = boat || m.ride; } else if (m.onShip && m.bPhase === 'deck') deck++; }
    if (n && sat === n) { if (u.boat !== boat) { u.boat = boat; if (!u.home) { u.home = true; u.bHome = true; } }
      u.x = boat.x; u.z = boat.z; if (u.anchor) { u.anchor.x = boat.x; u.anchor.z = boat.z; } u.goal = null; if (u.way && u.way.length) u.way.length = 0;
      u.target = null; u.task = null; u.charge = false; if (u.orders && u.orders.length) u.orders.length = 0; u.dest = null; u.bDest = null; }
    else if (u.boat && sat < n) { u.boat = null; if (u.bHome) { u.home = false; u.bHome = false; } }
    if (u.onShip && deck < n) { u.onShip = false; if (u.bHome) { u.home = false; u.bHome = false; } }   // going down her side into the boats
    if (n && deck === n) { if (!u.onShip) { u.onShip = true; if (!u.home) { u.home = true; u.bHome = true; } W.events.push({ kind: 'onship', u });
        if (u.loot) { W.banked += u.loot; W.events.push({ kind: 'banked', u, value: u.loot }); u.loot = 0; } }
      u.boat = null; const S = W.ship; u.x = S.x; u.z = S.z; if (u.anchor) { u.anchor.x = S.x; u.anchor.z = S.z; } u.goal = null; if (u.way && u.way.length) u.way.length = 0;
      u.target = null; u.task = null; u.charge = false; if (u.orders && u.orders.length) u.orders.length = 0; u.dest = null; }
  }
  // who is in each boat now (for landing them side by side)
  for (const sk of W.skiffs) { if (sk.phase === 'unload') { if (!sk.crewNowSet) { sk.crewNowSet = true; sk.landN = (sk.landN || 0) + 1; sk.crewNow = []; for (const s of sk.seats) if (s.man && !sk.crewNow.includes(s.man.unit)) sk.crewNow.push(s.man.unit); } }
    else sk.crewNowSet = false;
    if (sk.phase === 'unload') { let any = false; for (const s of sk.seats) if (s.man) any = true; if (!any) { sk.phase = 'idle'; sk.goal = null; } } }
}
