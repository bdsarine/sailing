// @ts-nocheck
// Squad movement for the player's men: squads of 5 following an invisible anchor, formations that suit the ground
// (wedge in the open, line on beaches, single file on quays and alleys), human timing and jitter, group orders,
// waypoints, facing, stuck handling.
//
// Data on a unit u (a squad; sim.ts makeUnit): u.anchor {x,z} is the invisible point the squad follows (u.x/u.z stay the
// anchor for compatibility); u.orders: queued waypoints [{x, z, face}] (shift-click); u.dest {x, z, face} the current
// destination; u.formation: 'wedge' | 'line' | 'column' | 'file' | 'spread' (what it is in now, for the HUD);
// u.holdPos: true = H (hold position, don't chase; u.hold mirrors it); u.slotOf: man index -> slot index (0 = leader).
// Data on a man m: m.anim: 'idle' | 'walk' | 'run' | 'wade' | 'sit' | 'climb' (the view picks clips from it; combat
// clips still come from m.foe/swingT etc. as now); m.y: height override (on a boat seat, the ship's deck, climbing);
// undefined = on the ground (hAt). m.ride: the skiff he sits in (boats.ts), m.onShip: on the sloop's deck.
//
// How it works. The anchor is the squad's point man's place: it walks the path (nav.pathFor, or a shared flow field for
// big group moves) at the slowest man's pace, easing off while men are still falling in. Each man has a slot: an
// offset (forward, right) in the current formation plus his own fixed +-5 % spacing and a little irregularity, which
// breathes slowly. While moving, offsets are laid along the anchor's trail (breadcrumbs), so a file snakes down an
// alley and a wedge bends round a corner instead of pivoting. Formations come from the clearance along the path ahead
// and behind (nav.corridorAhead / clearance): < ~3 m single file, < ~5.5 m a column of twos, else a line on the shore
// and a wedge in the open; offsets slide between shapes. Slots are reassigned on every order and formation change by
// minimum total squared distance (brute force over the 120 orders of 5 men), then any crossing pair is swapped (which
// always shortens the total), so nobody crosses anybody to reach his place; the file keeps the men's order along the
// path. Everyone (both sides) goes through rvo.rvoStep with a priority, then a cheap overlap pass.
import { W, fighting, duelSpot, duelPace } from './sim';
import { hAt, coastD, kindAt, streetD, pushOut, pushAshore } from './terrain';
import { water, walkable, paceFor, clearance, clearanceGrad, corridorAhead, pathFor, lineClear, lineCost, easyLine, nearestWalkable, flowField, onQuay, groundClass, depthAt, clearSolids } from './nav';
import { rvoStep } from './rvo';

const TAU = Math.PI * 2;
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
const turn = (a, b, k) => a + clamp(wrapA(b - a), -k, k);

/** Dev numbers: what the squads did (for tests and the HUD) and the cost of stepSquads (ms, EMA / max / last). */
export const SQ = { stats: { orders: 0, assigns: 0, crossRaw: 0, crossFinal: 0, stuck: 0, repath: 0, yields: 0, flowMoves: 0, forms: 0 }, ms: 0, msMax: 0, last: 0, steps: 0, log: [] };
const note = (kind, u, extra) => { const L = SQ.log; if (L.length > 300) L.splice(0, 100); L.push(Object.assign({ t: Math.round(W.t * 100) / 100, kind, u: u.name }, extra)); };

/** The squad code moves this man (not seated in a boat, climbing, on the sloop or gone home). */
export const free = m => m.alive && !m.aboard && !m.ride && !m.onShip && !m.passage;
/** Where a squad stands to break into a building: a few metres out from its door, facing it. */
export function doorSpot(b) {
  const d = b.door, nx = d === 'e' ? 1 : d === 'w' ? -1 : 0, nz = d === 's' ? 1 : d === 'n' ? -1 : 0;
  return { x: b.doorX + nx * 2.6, z: b.doorZ + nz * 2.6, face: nx || nz ? Math.atan2(-nx, -nz) : null };
}

/* ---------- the way there ---------- */
const GR = { x: 0, z: 0 };
/** pathFor, with its corners moved off the walls and the verge into the middle of the street or track (up to 3 m of room):
 *  men on the march round a corner in the open crossing, not along the house fronts, and keep to the track round a bend.
 *  Everybody on foot takes his way from here. */
export function route(ax, az, bx, bz) {
  const w = pathFor(ax, az, bx, bz); let px = ax, pz = az;
  for (let i = 0; i < w.length - 1; i++) { const q = w[i], n = w[i + 1]; let x = q.x, z = q.z, c = clearance(x, z); const p = paceFor(x, z);
    for (let s = 0; s < 8 && c < 3; s++) { clearanceGrad(x, z, GR); const nx = x + GR.x * .5, nz = z + GR.z * .5, c2 = clearance(nx, nz); if (c2 <= c + .05 || paceFor(nx, nz) < p) break; x = nx; z = nz; c = c2; }
    if (c >= 3 && x === q.x && z === q.z) { const o = verge(x, z, n.x - px, n.z - pz); if (o) { x = MX0; z = MZ0; } }   // no walls: midway between the verges
    if ((x !== q.x || z !== q.z) && lineCost(px, pz, x, z) + lineCost(x, z, n.x, n.z) <= (lineCost(px, pz, q.x, q.z) + lineCost(q.x, q.z, n.x, n.z)) * 1.12 + 1) { q.x = x; q.z = z; }
    px = q.x; pz = q.z; }
  // long legs down a street or along a bending track: points between, so the way keeps to the middle and off the verge; and
  // a leg that grazes something in an open place (the fountain) goes round it with room to spare
  px = ax; pz = az;
  for (let i = 0; i < w.length && w.length < 120;) { const q = w[i], L = Math.hypot(q.x - px, q.z - pz);
    if (L > 7) { let lo = 1.3, bx = 0, bz = 0; const n = Math.floor(L / 1.5);
      for (let k = 2; k < n - 1; k++) { const x = px + (q.x - px) * k / n, z = pz + (q.z - pz) * k / n, c = clearance(x, z); if (c < lo) { lo = c; bx = x; bz = z; } }
      if (lo < 1.3) { let c = lo; for (let s = 0; s < 6 && c < 2.6; s++) { clearanceGrad(bx, bz, GR); const nx = bx + GR.x * .5, nz = bz + GR.z * .5, c2 = clearance(nx, nz); if (c2 <= c + .05) break; bx = nx; bz = nz; c = c2; }
        if (c > lo + .7 && Math.min(Math.hypot(bx - px, bz - pz), Math.hypot(bx - q.x, bz - q.z)) > 2 && lineClear(px, pz, bx, bz) && lineClear(bx, bz, q.x, q.z)) { w.splice(i, 0, { x: bx, z: bz }); continue; } } }
    if (L > 16) { const n = Math.min(4, Math.floor(L / 8)); let k = 1, best = 0, bx = 0, bz = 0, bk = 0;   // the one most off the middle
      for (; k < n; k++) { const o = verge(px + (q.x - px) * k / n, pz + (q.z - pz) * k / n, q.x - px, q.z - pz); if (Math.abs(o) > Math.max(.7, best)) { best = Math.abs(o); bx = MX0; bz = MZ0; bk = k; } }
      if (bk && lineClear(px, pz, bx, bz) && lineClear(bx, bz, q.x, q.z)) { w.splice(i, 0, { x: bx, z: bz }); continue; } }
    px = q.x; pz = q.z; i++; }
  return w; }
let MX0 = 0, MZ0 = 0;
/** How far a point on a way is off the middle of it, across the direction (ex, ez); the middle into MX0/MZ0. 0 where it is
 *  no way, or an open place. */
function verge(x, z, ex, ez) { if (!onWay(x, z)) return 0; const L = Math.hypot(ex, ez) || 1; ex /= L; ez /= L; let a = 0, b = 0;
  while (a < 9 && onWay(x + ez * (a + .5), z - ex * (a + .5))) a += .5; if (a >= 9) return 0; while (b < 9 && onWay(x - ez * (b + .5), z + ex * (b + .5))) b += .5; if (b >= 9) return 0;
  const o = (a - b) / 2; MX0 = x + ez * o; MZ0 = z - ex * o; return o; }
/** Is the next point of a way (from index i) passed at (x, z)? Within r of it, but not before the one after is in sight: a
 *  post or a corner may stand between, and he would walk into it. */
export const passed = (w, x, z, r, i = 0) => { const d = Math.hypot(w[i].x - x, w[i].z - z); return d < .4 || d < r && (i + 1 >= w.length || lineClear(x, z, w[i + 1].x, w[i + 1].z)); };
/** Can a man at a step straight to b and stand there? */
export const reach = (ax, az, bx, bz) => walkable(bx, bz) && lineClear(ax, az, bx, bz);
/** On a street or a track, where men march in a narrow column whatever the yards beside it: true. */
export const onWay = (x, z) => kindAt(x, z) === 6 || (streetD(x, z) < .5 && x * x + z * z > 196);

/* ---------- scratch (no allocation in the steps) ---------- */
const MAXK = 16, MEN = new Array(MAXK).fill(null), MX = new Float64Array(MAXK), MZ = new Float64Array(MAXK);
const SX = new Float64Array(MAXK), SZ = new Float64Array(MAXK), FX = new Float64Array(MAXK), RX = new Float64Array(MAXK);
const BEST = new Int8Array(MAXK), CUR = new Int8Array(MAXK), ORD = new Int8Array(MAXK), PJ = new Float64Array(MAXK);
const PERM = [];
for (let k = 1; k <= 5; k++) { const a = [], p = [...Array(k).keys()];
  const rec = i => { if (i === k) { a.push(...p); return; } for (let j = i; j < k; j++) { [p[i], p[j]] = [p[j], p[i]]; rec(i + 1); [p[i], p[j]] = [p[j], p[i]]; } };
  rec(0); PERM[k] = Int8Array.from(a); }
const DIR = { x: 0, z: 0 }, DIR2 = { x: 0, z: 0 };
let PX = 0, PZ = 0, HX = 0, HZ = 1;          // trail sample: point and forward direction
let PB = 0;                                   // personal paths allowed this step

/* ---------- formations ---------- */
/** Offsets (forward FX, right RX; metres) of k slots of a formation, the anchor at the front. ring: the arrival
 *  formation faces outward (a loose ring) rather than toward a direction (a shallow arc). */
function shape(u, form, k, ring) {
  const sp = u.stance === 'rush' || u.charge ? .78 : u.stance === 'hold' ? 1.15 : 1;
  for (let s = 0; s < k; s++) { let fx = 0, rx = 0; const row = (s + 1) >> 1, side = s === 0 ? 0 : s & 1 ? -1 : 1;
    if (form === 'wedge') { rx = side * row * 2.3; fx = -row * 1.9; }
    else if (form === 'line') { rx = side * row * 2.3; fx = -(s & 1) * .35; }
    else if (form === 'column') { rx = (k & 1) && s === k - 1 ? 0 : s & 1 ? .85 : -.85; fx = -(s >> 1) * 1.8; }
    else if (form === 'file') fx = -s * 1.7;
    else if (ring && k > 1) { const a = s / k * TAU, r = 2.2 + .14 * k; rx = Math.sin(a) * r; fx = Math.cos(a) * r; }
    else { rx = side * row * 2.5; fx = -row * .6; }
    FX[s] = fx * sp; RX[s] = rx * sp; }
}
/** The free men of a squad into MEN; their slowest walking and running speeds into the squad. */
function gather(u) {
  let k = 0, vw = 1e9, vr = 1e9;
  for (const m of u.men) { if (!free(m) || k >= MAXK) continue; if (m.spd === undefined) initMan(u, m); MEN[k++] = m; if (m.spd < vw) vw = m.spd; if (m.runSpd < vr) vr = m.runSpd; }
  const sq = u.sq; if (sq) { sq.vWalk = k ? vw : u.T.speed; sq.vRun = k ? vr : u.T.run; }
  return k;
}
const orient = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
function crosses(i, j) { const ax = MX[i], az = MZ[i], bx = SX[BEST[i]], bz = SZ[BEST[i]], cx = MX[j], cz = MZ[j], dx = SX[BEST[j]], dz = SZ[BEST[j]];
  return orient(ax, az, bx, bz, cx, cz) * orient(ax, az, bx, bz, dx, dz) < 0 && orient(cx, cz, dx, dz, ax, az) * orient(cx, cz, dx, dz, bx, bz) < 0; }
function crossings(k) { let n = 0; for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) if (crosses(i, j)) n++; return n; }
/** Give each free man of the squad a slot of formation form, laid out from the anchor along the frame heading sq.fh:
 *  min total squared distance, then uncrossed; single file keeps the men's order along the way. */
function assign(u, form) {
  const sq = u.sq, k = gather(u); if (!k) return;
  shape(u, form, k, sq.ring);
  const sh = Math.sin(sq.fh), ch = Math.cos(sq.fh);
  for (let s = 0; s < k; s++) { SX[s] = u.x + sh * FX[s] + ch * RX[s]; SZ[s] = u.z + ch * FX[s] - sh * RX[s]; }
  for (let i = 0; i < k; i++) { MX[i] = MEN[i].x; MZ[i] = MEN[i].z; }
  if (form === 'file') {   // front man first: by how far along the heading each stands
    for (let i = 0; i < k; i++) { ORD[i] = i; PJ[i] = (MX[i] - u.x) * sh + (MZ[i] - u.z) * ch; }
    for (let i = 1; i < k; i++) { const v = ORD[i]; let j = i - 1; while (j >= 0 && PJ[ORD[j]] < PJ[v]) { ORD[j + 1] = ORD[j]; j--; } ORD[j + 1] = v; }
    for (let r = 0; r < k; r++) BEST[ORD[r]] = r;
  } else if (k <= 5) {
    const P = PERM[k], np = P.length / k; let bc = 1e18;
    for (let p = 0; p < np; p++) { let c = 0; const o = p * k;
      for (let i = 0; i < k && c < bc; i++) { const s = P[o + i], dx = MX[i] - SX[s], dz = MZ[i] - SZ[s]; c += dx * dx + dz * dz; }
      if (c < bc) { bc = c; for (let i = 0; i < k; i++) BEST[i] = P[o + i]; } }
  } else {                 // bigger groups (not the player's squads): greedy
    for (let s = 0; s < k; s++) CUR[s] = 0;
    for (let i = 0; i < k; i++) { let b = -1, bd = 1e18; for (let s = 0; s < k; s++) if (!CUR[s]) { const d = (MX[i] - SX[s]) ** 2 + (MZ[i] - SZ[s]) ** 2; if (d < bd) { bd = d; b = s; } } BEST[i] = b; CUR[b] = 1; }
  }
  const raw = crossings(k);
  if (raw) for (let it = 0; it < 20; it++) { let sw = false;
    for (let i = 0; i < k && !sw; i++) for (let j = i + 1; j < k; j++) if (crosses(i, j)) { const t = BEST[i]; BEST[i] = BEST[j]; BEST[j] = t; sw = true; break; }
    if (!sw) break; }
  const fin = raw ? crossings(k) : 0;
  SQ.stats.assigns++; SQ.stats.crossRaw += raw; SQ.stats.crossFinal += fin;
  const lat = form === 'file' ? .2 : form === 'column' ? .45 : 1;
  for (let i = 0; i < k; i++) { const m = MEN[i], s = BEST[i]; u.slotOf[m.i] = s; m.slot = s; m.tox = FX[s] + m.jz; m.trx = RX[s] + m.jx * lat; }
}
function setForm(u, f, force = false) {
  const sq = u.sq; if (sq.form === f && !force) return;
  if (sq.form !== f) { SQ.stats.forms++; if (sq.moving) note('form', u, { f, x: Math.round(u.x), z: Math.round(u.z) }); }
  sq.form = f; u.formation = f; sq.formT = W.t; if (f === 'file') sq.fileT = W.t;
  assign(u, f);
}
/** Formation for the room there is: c = narrowest clearance along the squad's way (ahead and behind). */
function pickForm(u, c) {
  const f = u.sq.form;
  if (c < (f === 'file' ? 3.4 : 2.9)) return 'file';
  if (c < (f === 'file' || f === 'column' ? 6.6 : 6)) return 'column';   // streets read ~5.5 m: a column of twos
  if (W.t - (u.sq.formT || 0) < 3 && (f === 'column' || f === 'line' || f === 'wedge')) return f;   // room either way: no changing about every few steps along a track's edge
  if (onWay(u.x, u.z)) return 'column';
  return groundClass(u.x, u.z) === 'shore' ? 'line' : 'wedge';
}

/* ---------- the trail: the anchor's breadcrumbs, so formations bend along the way ---------- */
const TN = 40;
const resetTrail = u => { u.sq.tn = 0; };
function trailPush(u) { const sq = u.sq, tr = sq.tr;
  if (sq.tn) { const j = sq.th * 2; if ((tr[j] - u.x) ** 2 + (tr[j + 1] - u.z) ** 2 < .36) return; sq.th = (sq.th + 1) % TN; } else sq.th = 0;
  tr[sq.th * 2] = u.x; tr[sq.th * 2 + 1] = u.z; if (sq.tn < TN) sq.tn++; }
/** The point dist metres back along the trail (negative: ahead along the heading) into PX/PZ, its direction HX/HZ. */
function sampleTrail(u, dist) {
  const sq = u.sq; let hx = Math.sin(sq.hd), hz = Math.cos(sq.hd);
  if (dist <= 0) { PX = u.x - hx * dist; PZ = u.z - hz * dist; HX = hx; HZ = hz; return; }
  let px = u.x, pz = u.z, left = dist; const tr = sq.tr;
  for (let j = 0; j < sq.tn; j++) { const idx = ((sq.th - j + TN) % TN) * 2, qx = tr[idx], qz = tr[idx + 1], ex = px - qx, ez = pz - qz, seg = Math.sqrt(ex * ex + ez * ez);
    if (seg < 1e-4) continue; hx = ex / seg; hz = ez / seg;
    if (seg >= left) { PX = px - hx * left; PZ = pz - hz * left; HX = hx; HZ = hz; return; }
    left -= seg; px = qx; pz = qz; }
  PX = px - hx * left; PZ = pz - hz * left; HX = hx; HZ = hz;
}

/* ---------- setting up ---------- */
function initMan(u, m) {
  m.spd = u.T.speed * (1 + rnd(.05)); m.runSpd = u.T.run * (1 + rnd(.05)); m.jsp = rnd(.05); m.ph = Math.random() * TAU;
  m.jx = rnd(.3); m.jz = rnd(.3); m.ofx = m.tox = 0; m.orx = m.trx = 0; m.react = 0; m.sprint = false; m.stuckT = 0; m.rest = false; m.restX = m.restZ = 0; m.setT = m.setD = 0;
  m.chkT = Math.random() * .5; m.seeT = Math.random() * .3; m.lx = m.x; m.lz = m.z; m.way = null; m.blind = false; m.crumb = false; m.crx = 0; m.crz = 0;
  m.anim = m.anim || 'idle'; m.idleT = 2 + Math.random() * 6; m.ix = m.iz = m.cix = m.ciz = 0; m.look = 0; m.lookBase = rnd(.22);
  m.pace = 1; m.paceT = Math.random() * .25; m.pvx = m.pvz = 0; m.prio = .3; m.vmax = m.runSpd * 1.1; m.faceWant = u.face;
}
/** Squad state for a player unit (setupRaid calls it; stepSquads does it lazily for any other). place: put the men on
 *  their slots (a fresh squad standing easy). */
export function initSquad(u, place = false) {
  u.anchor = { x: u.x, z: u.z }; u.orders = []; u.dest = null; u.formation = 'spread'; u.holdPos = !!u.hold; u.slotOf = []; u.way = u.way || [];
  u.sq = { hd: u.face, fh: u.face, face: u.face, ring: true, form: 'spread', moving: false, arrived: true, go: 0, v: 0, vl: 0, waitT: 0, pressT: 0, vx: 0, vz: 0, lag: 0, k: -1,
    fileT: 0, chkT: Math.random() * .25, blkT: .5, blockT: 0, lcx: u.x, lcz: u.z, yield: null, flow: null, needPath: false, fresh: false, pace: 1,
    tr: new Float32Array(TN * 2), th: 0, tn: 0, t0: 0, vWalk: u.T.speed, vRun: u.T.run, pgx: u.x, pgz: u.z, pgT: 0, wayT: 0, yieldT: 0, passT: 0, pass: 0, look: [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }], lookN: 0 };
  for (const m of u.men) initMan(u, m);
  const k = gather(u); u.sq.k = k; assign(u, 'spread');
  if (place) { const sh = Math.sin(u.sq.fh), ch = Math.cos(u.sq.fh);
    for (let i = 0; i < k; i++) { const m = MEN[i]; m.ofx = m.tox; m.orx = m.trx; m.x = u.x + sh * m.tox + ch * m.trx + rnd(.25); m.z = u.z + ch * m.tox - sh * m.trx + rnd(.25);
      m.yaw = u.face + Math.atan2(m.trx, m.tox) * .8; m.lx = m.x; m.lz = m.z; } }
}

/* ---------- destinations ---------- */
/** Send the squad's anchor to (x, z). opts: face (radians on arrival, else the way it was going), path (waypoints to
 *  use), flow (a shared flow field toward the group's click point), fresh (a new order from the player: reassign
 *  slots, stagger the men's start). Internal re-paths (chasing a target, the next waypoint) leave the formation be. */
export function setDest(u, x, z, o = {}) {
  if (!u.sq) initSquad(u); const sq = u.sq;
  const fresh = !!(o.fresh || sq.fresh || sq.arrived); sq.fresh = false;
  u.dest = { x, z, face: o.face ?? null }; u.goal = u.dest;
  sq.flow = o.flow || null; sq.shared = o.shared || null; sq.t0 = W.t;
  sq.fox = sq.flow ? x - sq.flow.gx : 0; sq.foz = sq.flow ? z - sq.flow.gz : 0;   // this squad's offset from the group's click point
  sq.yield = null; sq.blockT = 0;
  if (fresh) startMove(u, o.path ? o.path[0] : u.dest);
  if (o.path) { u.way = o.path.slice(); sq.needPath = false; }
  else if (sq.flow) { u.way = [{ x, z }]; sq.needPath = false; }
  else if (o.fresh) { u.way = route(u.x, u.z, x, z); sq.needPath = false; }
  else if (Math.hypot(x - u.x, z - u.z) < 40 && easyLine(u.x, u.z, x, z)) { u.way = [{ x, z }]; sq.needPath = false; }
  else { sq.needPath = true; if (!u.way) u.way = []; }
  sq.moving = true; sq.arrived = false;
}
/** A squad standing still sets off: the frame turns toward the way, the anchor goes to the front of the men, slots are
 *  dealt out afresh, and the men start one after another, the leader first. */
function startMove(u, p0) {
  const sq = u.sq, k = gather(u); if (!k) return;
  let cx = 0, cz = 0; for (let i = 0; i < k; i++) { cx += MEN[i].x; cz += MEN[i].z; } cx /= k; cz /= k;
  const dx = p0.x - cx, dz = p0.z - cz; if (dx * dx + dz * dz > .25) sq.hd = Math.atan2(dx, dz); sq.fh = sq.hd; sq.ring = false;
  sq.moving = true; sq.arrived = false;
  const form = pickForm(u, clearance(cx, cz) || 99);
  shape(u, form, k, false); let mf = 0; for (let s = 0; s < k; s++) mf += FX[s]; mf /= k;
  const c = Math.min(Math.abs(mf), Math.hypot(dx, dz));     // the anchor goes to the front, but not past the goal
  u.x = cx + Math.sin(sq.hd) * c; u.z = cz + Math.cos(sq.hd) * c;
  if (!walkable(u.x, u.z)) { u.x = cx; u.z = cz; }
  resetTrail(u); sq.v = 0; sq.vl = 0;
  sq.form = ''; setForm(u, form, true);
  // the leader (slot 0) moves first, 50-80 ms after the word; the rest by 200 ms, each in his own time
  const t = W.t, lead = .05 + Math.random() * .03;
  for (let i = 0; i < k; i++) { const m = MEN[i]; m.react = t + (m.slot === 0 ? lead : lead + .02 + Math.random() * (.2 - lead - .02)); m.stuckT = 0; m.way = null; m.rest = false; m.sprint = false; }
  sq.go = t + lead; SQ.stats.orders++;
}
/** Arrived (or told to stop): spread out round the anchor, facing outward, the drag direction or the enemy. */
function arrive(u) {
  const sq = u.sq;
  u.goal = null; if (u.way) u.way.length = 0; sq.moving = false; sq.arrived = true; sq.v = 0; sq.vl = 0; sq.vx = sq.vz = 0; sq.flow = null; sq.yield = null; sq.needPath = false;
  let f = null;
  if (u.target && u.target.men) f = Math.atan2(u.target.cx - u.x, u.target.cz - u.z);
  else if (u.dest && u.dest.face != null) f = u.dest.face;
  sq.ring = f == null; sq.face = f == null ? sq.hd : f; sq.fh = sq.face;
  sq.form = ''; setForm(u, 'spread', true);
  for (const m of u.men) if (m.alive) { m.idleT = 1 + Math.random() * 5; m.sprint = false; m.rest = false; m.setT = 0; }
}
function nextOrArrive(u) {
  if (u.orders && u.orders.length) { const o = u.orders.shift(); setDest(u, o.x, o.z, { face: o.face, path: o.path, flow: o.flow, shared: o.shared }); note('waypoint', u, { x: Math.round(o.x), z: Math.round(o.z) }); }
  else arrive(u);
}

/* ---------- the anchor ---------- */
function stepAnchor(u, dt) {
  const sq = u.sq; sq.vx = sq.vz = 0;
  if (u.melee.size) { sq.v = 0; sq.vl = 0; u.speed = 0; mirror(u); return; }     // a fight: sim.ts keeps the anchor on the men
  if (!u.goal) { if (!sq.arrived) arrive(u); }
  else if (W.t >= sq.go) {
    let wx = 0, wz = 0, have = false; const g = u.goal;
    if (sq.flow) { const f = sq.flow, dg = Math.hypot(g.x - u.x, g.z - u.z);
      if (dg < 26 || (!f.ready && W.t - sq.t0 > .6)) { sq.flow = null;
        if (dg < 40 && easyLine(u.x, u.z, g.x, g.z)) { u.way.length = 0; u.way.push(g); }
        else if (!f.ready && sq.shared && sq.shared.length) { u.way = sq.shared.slice(); u.way.push(g); }   // still building: the group's one shared path
        else sq.needPath = true; }
      else if (f.ready) {
        // follow the field as the group's middle would from here (keeping this squad's place in the group), unless that
        // way is blocked for it or leads another way than its own feet would go (a corner of a street): then the field at its feet
        const d = f.dirAt(u.x, u.z, DIR), o = d && (sq.fox || sq.foz) ? f.dirAt(u.x - sq.fox, u.z - sq.foz, DIR2) : null;
        if (o && d.x * o.x + d.z * o.z > .8 && lineClear(u.x, u.z, u.x + o.x * 4, u.z + o.z * 4)) { d.x = o.x; d.z = o.z; }
        if (d) { let gx = d.x, gz = d.z; const c = clearance(u.x, u.z);   // the field hugs the walls: keep off them, toward the middle of the street
          if (c < 2.6) { clearanceGrad(u.x, u.z, GR); const k = .7 * (1 - c / 2.6); gx += GR.x * k; gz += GR.z * k; if (gx * d.x + gz * d.z < .3 || !walkable(u.x + gx * 3, u.z + gz * 3)) { gx = d.x; gz = d.z; } }
          const L = Math.hypot(gx, gz) || 1; if (!(f.distAt(u.x + gx / L * 1.5, u.z + gz / L * 1.5) < f.distAt(u.x, u.z) - .2)) { const q = f.stepAt(u.x, u.z, DIR2); if (q) { gx = q.x; gz = q.z; } }   // no nearer that way
          wx = u.x + gx * 3; wz = u.z + gz * 3; have = true; } else { sq.flow = null; sq.needPath = true; } } }
    if (!sq.flow && !have) {
      const thru = u.orders && u.orders.length > 0;   // a queued waypoint is passed through, not stopped at
      while (u.way.length) { if (passed(u.way, u.x, u.z, u.way.length > 1 || thru ? 1.6 : .4)) u.way.shift(); else break; }
      if (u.way.length) { wx = u.way[0].x; wz = u.way[0].z; have = true; }
      else if (!sq.needPath) nextOrArrive(u);
    }
    if (have) {
      const dx = wx - u.x, dz = wz - u.z, d = Math.hypot(dx, dz) || 1e-6; let ux = dx / d, uz = dz / d;
      const run = u.stance === 'rush' || u.charge || u.state === 'rout';
      // the slowest man's pace, the going under the anchor, the plunder; easing off while men are still falling in
      let v = (run ? sq.vRun * (1 - .4 * u.fatigue) : sq.vWalk) * sq.pace * clamp(1.35 - sq.lag / 5, .15, 1) * (1 - Math.min(.35, u.loot / 9000)) * (u.state === 'waver' ? .85 : 1);
      if (sq.yield) v = 0;
      // keep the squad's own ground: ease off behind a squad ahead in the same lane, edge sideways from one alongside
      // (not near the destination, whose spots are already apart, nor where the ground gives no room)
      // the sideways step is its own velocity, so a squad held up behind another still fans out past it where there is room
      let vl = 0; const vb = v;
      if (!rout(u) && !(u.target && u.target.men)) { separation(u, ux, uz); v *= SEPV;   // (not running, nor closing with an enemy)
        if (SEPL) { const g = u.goal, k = SEPL * clamp(Math.hypot(g.x - u.x, g.z - u.z) / 12 - .35, 0, 1) * Math.min(1, d / 4);
          if (k && sideOk(u.x, u.z, ux * .5 + uz * Math.sign(k), uz * .5 - ux * Math.sign(k))) vl = vb * k * .7; } }
      sq.v += clamp(v - sq.v, -dt * 5, dt * 2.2); sq.vl += clamp(vl - sq.vl, -dt * 2.5, dt * 2.5);
      const s = Math.min(d, sq.v * dt); let nx = u.x + ux * s + uz * sq.vl * dt, nz = u.z + uz * s - ux * sq.vl * dt;
      if (sq.vl && !walkable(nx, nz)) { sq.vl = 0; nx = u.x + ux * s; nz = u.z + uz * s; }
      u.x = nx; u.z = nz; sq.vx = ux * sq.v + uz * sq.vl; sq.vz = uz * sq.v - ux * sq.vl;
      const sp = Math.hypot(sq.vx, sq.vz); if (sp > .15) sq.hd = turn(sq.hd, Math.atan2(sq.vx, sq.vz), dt * 3);
      trailPush(u);
    } else { sq.v = Math.max(0, sq.v - dt * 5); sq.vl = 0; }
  }
  if (!sq.moving) sq.hd = turn(sq.hd, sq.face, dt * 2.5);
  sq.pass += clamp((sq.moving && W.t < sq.passT ? .85 : 0) - sq.pass, -dt * .8, dt * .8);
  // every quarter second: the going, the formation for the room there is, who gives way on a narrow quay
  if ((sq.chkT -= dt) < 0) { sq.chkT = .25;
    const p = paceFor(u.x, u.z); sq.pace = p > 0 ? Math.max(.4, p) : .6;
    // edged out of sight of the next point on its way: a new way from here, not through the wall
    if (sq.moving && u.goal && !sq.flow && !sq.needPath && u.way.length && W.t > (sq.wayT || 0) && walkable(u.x, u.z) && !lineClear(u.x, u.z, u.way[0].x, u.way[0].z)) { sq.needPath = true; sq.wayT = W.t + 2; }
    if (sq.moving && W.t >= sq.go) {
      let look = u.way;
      if (sq.flow && sq.flow.ready) { let x = u.x, z = u.z; sq.lookN = 0;
        for (let i = 0; i < 4; i++) { const d = sq.flow.dirAt(x, z, DIR); if (!d) break; x += d.x * 3; z += d.z * 3; sq.look[i].x = x; sq.look[i].z = z; sq.lookN++; }
        look = sq.look; for (let i = sq.lookN; i < 4; i++) { sq.look[i].x = i ? sq.look[i - 1].x : u.x; sq.look[i].z = i ? sq.look[i - 1].z : u.z; } }   // short: the rest repeat the last point (no allocation)
      let c = corridorAhead(u.x, u.z, look, 9);
      sampleTrail(u, 6); c = Math.min(c, clearance(PX, PZ) || 99);
      sampleTrail(u, 3); c = Math.min(c, clearance(PX, PZ) || 99);
      setForm(u, pickForm(u, c));
      yieldCheck(u, c);
    } else if (!sq.moving && u.target && u.target.men && fighting(u.target)) {   // standing off a target: keep facing it
      const f = Math.atan2(u.target.cx - u.x, u.target.cz - u.z); if (Math.abs(wrapA(f - sq.face)) > .6) { sq.face = sq.fh = f; sq.ring = false; sq.form = ''; setForm(u, 'spread', true); } }
  }
  // the whole squad blocked: start again from where the men are
  if ((sq.blkT -= dt) < 0) { sq.blkT = .5;
    const cm = Math.hypot(u.cx - sq.lcx, u.cz - sq.lcz); sq.lcx = u.cx; sq.lcz = u.cz;
    if (sq.moving && u.goal && !sq.yield && W.t > sq.go + .5 && cm < .25 && Math.hypot(u.x - u.cx, u.z - u.cz) > 4.5) sq.blockT += .5; else sq.blockT = 0;
    // or the anchor itself gets nowhere, though it walks
    if (!sq.moving || !u.goal || sq.yield || sq.v < .4 || W.t < sq.go || (u.x - sq.pgx) ** 2 + (u.z - sq.pgz) ** 2 > 2.25) { sq.pgx = u.x; sq.pgz = u.z; sq.pgT = 0; } else if ((sq.pgT += .5) >= 4) { sq.pgT = 0; sq.blockT = 2; }
    if (sq.blockT >= 2) { sq.blockT = 0; u.x = u.cx; u.z = u.cz; resetTrail(u); sq.flow = null; u.way = route(u.x, u.z, u.goal.x, u.goal.z); sq.needPath = false;
      SQ.stats.repath++; note('repath', u, { x: Math.round(u.x), z: Math.round(u.z) }); }
  }
  mirror(u);
}
function mirror(u) { const sq = u.sq; u.anchor.x = u.x; u.anchor.z = u.z; u.speed = sq.v; u.face = sq.hd; }
/** Squads keep their own ground on the move, a loose band of small parties rather than one crowd: each squad is a
 *  body (its men's middle sq.bx/bz and reach sq.br, from stepSquads) and wants GAP metres of open ground between it and
 *  the next. Into SEPV: the speed factor for this squad (it eases off behind a squad ahead in its lane, so on a quay or
 *  trail they go one after another, not through each other); into SEPL: how hard to edge sideways (+ right) away from
 *  squads alongside or standing in the way. f = the anchor's unit direction of travel. */
const GAP = 3.5;
let SEPV = 1, SEPL = 0;
const rout = u => u.state === 'rout';
function separation(u, fx, fz) {
  const sq = u.sq, rx = fz, rz = -fx, ax = sq.bx, az = sq.bz, ar = sq.br; SEPV = 1; SEPL = 0; if (!sq.foot) return;
  const hx = Math.sin(sq.hd), hz = Math.cos(sq.hd);
  for (const o of W.units) { const q = o.sq; if (o === u || o.team !== 0 || !q || !q.foot || o.state === 'gone') continue;
    const dx = q.bx - ax, dz = q.bz - az, D = ar + q.br + GAP, d2 = dx * dx + dz * dz; if (d2 > D * D) continue;
    const d = Math.sqrt(d2) || 1e-3, lon = dx * fx + dz * fz, la = dx * rx + dz * rz, w = (D - d) / D;
    const ohx = Math.sin(q.hd), ohz = Math.cos(q.hd), same = hx * ohx + hz * ohz;
    if (q.moving && same > .3) {
      // a squad ahead in my lane, going my way: I keep my distance
      // (if each is ahead of the other, the one with more of the way left gives way; a squad kept waiting long presses on)
      if (lon > 1 && Math.abs(la) < ar + q.br + 1 && W.t > sq.pressT) { const mutual = -(dx * ohx + dz * ohz) > 1;
        if (!mutual || q.rem < sq.rem - .5 || (q.rem <= sq.rem + .5 && o.id < u.id)) { const dmin = ar + q.br + .8; SEPV = Math.min(SEPV, clamp((d - dmin) / (D - dmin), 0, 1)); } }
      if (lon < -1) continue;            // one coming up behind: it is the one to give ground
    }
    let side = la > .4 ? -1 : la < -.4 ? 1 : same < 0 ? 1 : u.id < o.id ? 1 : -1;   // head on: each keeps to his right
    SEPL += side * w * (q.moving ? 1.6 : 2.6); }
  SEPL = clamp(SEPL, -1.1, 1.1);
  if (SEPV < .25) { if ((sq.waitT += DT) > 6) { sq.waitT = 0; sq.pressT = W.t + 2; } } else sq.waitT = Math.max(0, sq.waitT - DT);
}
let DT = .05;
/** Room to edge that way: open ground (not into a wall, the water's edge or slower going). */
function sideOk(x, z, nx, nz) { const px = x + nx * 2.5, pz = z + nz * 2.5; if (!walkable(px, pz)) return false;
  const c0 = clearance(x, z), c1 = clearance(px, pz); if (c1 < Math.min(c0, 2.6) - .2) return false;
  const p0 = paceFor(x, z), p1 = paceFor(px, pz); return p1 >= Math.min(p0 * .85, .8); }   // off the trail into open scrub, not into the jungle
/** Each squad's body for separation: the middle of its men on foot and how far they reach from it. */
function bodies() {
  for (const u of W.units) { const sq = u.sq; if (u.team !== 0 || !sq) continue; sq.foot = false; if (u.state === 'gone' || u.boat || u.onShip) continue;
    let n = 0, x = 0, z = 0; for (const m of u.men) if (free(m)) { x += m.x; z += m.z; n++; } if (!n) continue;
    x /= n; z /= n; let r = 0; for (const m of u.men) if (free(m)) { const e = (m.x - x) ** 2 + (m.z - z) ** 2; if (e > r) r = e; }
    sq.bx = x; sq.bz = z; sq.br = clamp(Math.sqrt(r) + .4, 1.4, 4.5); sq.foot = true;
    // how much of its way is left (who goes first in a lane)
    let rem = 0; const g = u.goal;
    if (sq.moving && g) { const f = sq.flow && sq.flow.done ? sq.flow.distAt(u.x, u.z) : Infinity;   // the group's field at its own feet: one yardstick for all
      if (f < 1e8) rem = f; else { let px = u.x, pz = u.z; const w = u.way; if (w) for (let i = 0; i < w.length; i++) { rem += Math.hypot(w[i].x - px, w[i].z - pz); px = w[i].x; pz = w[i].z; }
        rem += Math.hypot(g.x - px, g.z - pz); } }
    sq.rem = rem; }
}
/** Two squads meeting head on in a narrow place: the one that came into it first keeps going; the other halts and
 *  steps to the side until it has passed. */
function yieldCheck(u, c) {
  const sq = u.sq, was = sq.yield; sq.yield = null;
  if (sq.form !== 'file' && c >= 3.4 || W.t < sq.pressT) return;
  const fx = Math.sin(sq.hd), fz = Math.cos(sq.hd);
  for (const o of W.units) { const q = o.sq; if (o === u || o.team !== 0 || !q || !q.moving || o.state === 'gone' || q.yield === u) continue;
    const ox = o.x - u.x, oz = o.z - u.z; if (ox * ox + oz * oz > 18 * 18 || ox * fx + oz * fz < 0) continue;
    if (Math.cos(q.hd - sq.hd) > -.3) continue;
    if (c >= 1.5) { sq.passT = W.t + 2.5; return; }   // room for two files (a bridge, a wide gate): each keeps to his right and they pass
    const mine = sq.form === 'file' ? sq.fileT : 1e9, theirs = q.form === 'file' ? q.fileT : 1e9;
    if (theirs < mine || (theirs === mine && o.id < u.id)) { sq.yield = o; break; } }
  if (sq.yield && was && (sq.yieldT += .25) > 9) { sq.yield = null; sq.yieldT = 0; sq.pressT = W.t + 5; } else if (!sq.yield) sq.yieldT = 0;   // (long enough: he goes too, and they squeeze by)
  if (sq.yield && sq.yield !== was) { SQ.stats.yields++; note('yield', u, { to: sq.yield.name }); }
}

/* ---------- the men ---------- */
/** Has he a clear run at that man? Looked at three times a second. */
export function sees(m, f) { if (m.runAt !== f || W.t > m.runT) { m.runAt = f; m.runT = W.t + .3 + (m.i % 4) * .02; m.runOk = lineClear(m.x, m.z, f.x, f.z); } return m.runOk; }
let FB = null, FD = 0;
function nearestFoeMan(m, o) { if (!o || !o.men) return; for (const e of o.men) if (e.alive && !e.aboard && !e.ride) { const d = (e.x - m.x) ** 2 + (e.z - m.z) ** 2; if (d < FD) { FD = d; FB = e; } } }
function findCrumb(u, m) { const sq = u.sq, tr = sq.tr;
  for (let j = 0; j < Math.min(sq.tn, 12); j++) { const idx = ((sq.th - j + TN) % TN) * 2; if (lineClear(m.x, m.z, tr[idx], tr[idx + 1])) { m.crx = tr[idx]; m.crz = tr[idx + 1]; return true; } }
  return false; }
function stepMen(u, dt, k) {
  const sq = u.sq, t = W.t, a = Math.min(1, dt * 1.3), moving = sq.moving, run = u.stance === 'rush' || u.charge || u.state === 'rout', rout = u.state === 'rout', hold = !!u.hold;
  const sh = Math.sin(sq.fh), ch = Math.cos(sq.fh), rhx = Math.cos(sq.hd), rhz = -Math.sin(sq.hd);
  const near = !rout && (u.melee.size > 0 || (u.charge && u.target && u.target.men && Math.hypot(u.cx - u.target.cx, u.cz - u.target.cz) < 25));
  let lag = 0, nl = 0;
  for (let i = 0; i < k; i++) { const m = MEN[i];
    m.ofx += (m.tox - m.ofx) * a; m.orx += (m.trx - m.orx) * a;
    const b = 1 + m.jsp + .035 * Math.sin(t * .4 + m.ph);   // his own spacing, breathing slowly
    let sx, sz;
    let ox = u.x, oz = u.z;   // the point his place is measured from: he can always get to it
    if (moving) { sampleTrail(u, -m.ofx * b); sx = PX + HZ * m.orx * b; sz = PZ - HX * m.orx * b; if (walkable(PX, PZ)) { ox = PX; oz = PZ; } }
    else { const fx = m.ofx * b, rx = m.orx * b; sx = u.x + sh * fx + ch * rx; sz = u.z + ch * fx - sh * rx;
      // standing easy: a step this way or that now and then, a look round
      if ((m.idleT -= dt) < 0) { m.idleT = 3 + Math.random() * 7; m.ix = rnd(.45); m.iz = rnd(.45); m.look = Math.random() < .55 ? rnd(.9) : 0; }
      const e = Math.min(1, dt * .8); m.cix += (m.ix - m.cix) * e; m.ciz += (m.iz - m.ciz) * e; sx += m.cix; sz += m.ciz; }
    if (sq.yield) { sx += rhx * 1.4; sz += rhz * 1.4; } else if (sq.pass > .01) { sx += rhx * sq.pass; sz += rhz * sq.pass; }
    if (!moving && m.rest) { sx = m.restX; sz = m.restZ; }   // his place was taken: he stands where he got to
    else if (!reach(ox, oz, sx, sz)) { const qx = (sx + ox) * .5, qz = (sz + oz) * .5; if (reach(ox, oz, qx, qz)) { sx = qx; sz = qz; } else { sx = ox; sz = oz; } }   // not in a wall, nor on the far side of one
    // a fight: his own man, or the nearest enemy close by (holding: only what comes to him)
    let tx = sx, tz = sz, chase = false, duel = false; const f = m.foe;
    if (f && f.alive && !rout && (!hold || (f.x - sx) ** 2 + (f.z - sz) ** 2 < 16)) {   // fencing: hold the distance along the line to him (sim.ts)
      const p = duelSpot(m, f); tx = p.x; tz = p.z; chase = duel = true; }
    else if (near) { FB = null; FD = (hold ? 4 : 14) ** 2;
      if (u.melee.size) for (const o of u.melee.keys()) nearestFoeMan(m, o); else nearestFoeMan(m, u.target);
      if (FB && !sees(m, FB)) { if (!u.melee.size) FB = null; }   // a wall between them: he keeps with his squad, which goes round
      if (FB && (!hold || (FB.x - sx) ** 2 + (FB.z - sz) ** 2 < 16)) { const d = Math.sqrt(FD), k2 = Math.max(0, d - 1.4) / (d || 1); tx = m.x + (FB.x - m.x) * k2; tz = m.z + (FB.z - m.z) * k2; chase = true; } }
    const dslot = Math.hypot(sx - m.x, sz - m.z);
    if (!chase) {
      // a wall between him and his place: follow the anchor's breadcrumbs, or a path of his own once he is stuck
      if ((m.seeT -= dt) < 0) { m.seeT = .3 + Math.random() * .1; m.blind = dslot > 2.2 && !lineClear(m.x, m.z, sx, sz);
        if (!m.blind) m.way = null; else if (!(m.way && m.way.length) && !(m.crumb = findCrumb(u, m)) && PB > 0) { PB--; m.way = pathFor(m.x, m.z, u.x, u.z); } }
      if (m.way && m.way.length) { if (passed(m.way, m.x, m.z, 1.2)) m.way.shift(); if (m.way.length) { tx = m.way[0].x; tz = m.way[0].z; } }
      else if (m.blind && m.crumb) { tx = m.crx; tz = m.crz; }
      if ((m.chkT -= dt) < 0) { m.chkT = .5; const mv = Math.hypot(m.x - m.lx, m.z - m.lz); m.lx = m.x; m.lz = m.z;
        if (t > m.react && dslot > 1.6 && mv < .2 && !sq.yield) m.stuckT += .5; else m.stuckT = 0;
        // standing easy, and he gets no nearer his place in a second and a half (somebody has it): he stands where he is
        if (moving || t < m.react || dslot < .3) m.setT = 0; else { if (!m.setT || dslot < m.setD - .5) { m.setT = 0; m.setD = dslot; }
          if ((m.setT += .5) >= (m.blind ? 5 : m.rest ? .5 : 2)) { m.setT = 0; m.rest = true; m.restX = m.x; m.restZ = m.z; m.way = null; m.stuckT = 0; } }
        if (m.stuckT >= 2 && PB > 0) { PB--; m.stuckT = 0; m.way = pathFor(m.x, m.z, u.x, u.z); m.blind = true; SQ.stats.stuck++; note('stuck', u, { i: m.i, x: Math.round(m.x), z: Math.round(m.z) }); } }
    } else { m.stuckT = 0; m.lx = m.x; m.lz = m.z; }
    // the velocity he would like
    if ((m.paceT -= dt) < 0) { m.paceT = .25 + Math.random() * .05; const p = paceFor(m.x, m.z); m.pace = p > 0 ? Math.max(.4, p) : .6; }
    const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz); let pvx = 0, pvz = 0;
    if (chase) { const cap = m.runSpd * .9 * m.pace, sp = duel ? Math.min(duelPace(d), d / dt) : Math.min(cap, d / dt * .8); if (d > .02) { pvx = dx / d * sp; pvz = dz / d * sp; } m.sprint = false; m.prio = .6; }
    else if (t >= m.react) {
      if (dslot > 2.8) m.sprint = true; else if (dslot < 1) m.sprint = false;       // fallen behind: a short run to catch up
      const cap = (run || m.sprint ? m.runSpd * (run ? 1.05 : 1) : m.spd * 1.15) * m.pace;
      if ((m.way && m.way.length) || (m.blind && m.crumb)) { if (d > .05) { pvx = dx / d * cap; pvz = dz / d * cap; } }
      else if (moving || d > .15) { pvx = sq.vx + dx * 1.7; pvz = sq.vz + dz * 1.7; }
      // his place has fallen behind him (the squad closing into a file, or slowing): he eases off, he doesn't turn back for it
      if (moving && !m.way && !m.blind && dslot < 7) { const hx = Math.sin(sq.hd), hz = Math.cos(sq.hd), f = pvx * hx + pvz * hz; if (f < 0) { pvx -= hx * f; pvz -= hz * f; } }
      const s = Math.hypot(pvx, pvz); if (s > cap) { pvx *= cap / s; pvz *= cap / s; }
      if (s * dt > d && !moving) { const q = d / (s * dt); pvx *= q; pvz *= q; }
      lag += dslot; nl++;
      m.prio = sq.yield ? .1 : moving ? (sq.form === 'file' ? .85 : .55) : .25;
    } else m.prio = .3;
    m.pvx = pvx; m.pvz = pvz; m.vmax = m.runSpd * 1.1;
    m.faceWant = moving ? sq.hd : sq.ring ? sq.fh + Math.atan2(m.orx, m.ofx) * .9 + m.look : sq.face + m.lookBase + m.look * .6;
  }
  sq.lag = nl ? lag / nl : 0;
}

/* ---------- everyone: avoidance, moving, no overlaps, animation ---------- */
const AG = [], AM = [];
let OX = new Float64Array(256), OZ = new Float64Array(256);
const HN = 4096, HEAD = new Int32Array(HN); let NEXT = new Int32Array(256);
const cellKey = (ix, iz) => (Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663)) & (HN - 1);
const deepAt = (x, z) => hAt(x, z) < -.9 && !walkable(x, z);
function integrate(dt) {
  let n = 0;
  for (const u of W.units) { if (u.state === 'gone') continue;
    for (const m of u.men) { if (!free(m)) continue;
      let ag = m.ag; if (!ag) ag = m.ag = { x: 0, z: 0, vx: 0, vz: 0, r: .36, vmax: 5, prio: .5, out: { vx: 0, vz: 0 } };
      ag.x = m.x; ag.z = m.z; ag.vx = m.pvx || 0; ag.vz = m.pvz || 0; ag.vmax = m.vmax || 5; ag.prio = m.prio ?? .5;
      if (n < AG.length) { AG[n] = ag; AM[n] = m; } else { AG.push(ag); AM.push(m); } n++; } }
  for (const f of W.folk) { if (!f.on) continue;   // the townsfolk out in the streets give way like anybody else (sim.ts moveFolk)
    const ag = f.ag; ag.x = f.x; ag.z = f.z; ag.vx = f.pvx; ag.vz = f.pvz; ag.vmax = f.vmax; ag.prio = .3;
    if (n < AG.length) { AG[n] = ag; AM[n] = f; } else { AG.push(ag); AM.push(f); } n++; }
  if (AG.length !== n) { AG.length = n; AM.length = n; }
  if (OX.length < n) { OX = new Float64Array(n * 2); OZ = new Float64Array(n * 2); NEXT = new Int32Array(n * 2); }
  rvoStep(AG, dt);
  for (let i = 0; i < n; i++) { const m = AM[i], o = AG[i].out, ox = m.x, oz = m.z; OX[i] = ox; OZ[i] = oz;
    let nx = ox + (o.vx || 0) * dt, nz = oz + (o.vz || 0) * dt;
    if (m.unit.team === 0 && deepAt(nx, nz)) { if (!deepAt(nx, oz)) nz = oz; else if (!deepAt(ox, nz)) nx = ox; else { nx = ox; nz = oz; } }
    m.x = nx; m.z = nz; }
  separate(n, dt);
  const t = W.t;
  for (let i = 0; i < n; i++) { const m = AM[i], u = m.unit;
    pushOut(m); clearSolids(m);
    if (u.team && !u.march && u.state !== 'gone') { const px = m.x, pz = m.z; pushAshore(m); const d = Math.hypot(m.x - px, m.z - pz), top = 2 * dt; if (d > top) { m.x = px + (m.x - px) * top / d; m.z = pz + (m.z - pz) * top / d; } }   // out of the wash, at a walk (on the march their way may lead through a ford)
    // nobody is shoved into a wall or a solid thing: he slides along it; and who is in one all the same comes out
    if (!walkable(m.x, m.z)) { const ax = OX[i], az = OZ[i];
      if (walkable(ax, az)) { if (walkable(m.x, az)) m.z = az; else if (walkable(ax, m.z)) m.x = ax; else { m.x = ax; m.z = az; } }
      else if (nearestWalkable(ax, az, 6, GR)) { const dx = GR.x - ax, dz = GR.z - az, d = Math.hypot(dx, dz) || 1, s = Math.min(d, 1.6 * dt); m.x = ax + dx / d * s; m.z = az + dz / d * s; } }
    const ex = m.x - OX[i], ez = m.z - OZ[i], v = Math.sqrt(ex * ex + ez * ez) / dt || .001; m.v = v;
    const f = m.foe && m.foe.alive ? m.foe : null;
    const go = v > (u.march || u.sq && u.sq.moving ? 1.1 : .4);   // jostled in a press on the march he sidesteps, his face to the way
    const want = f ? Math.atan2(f.x - m.x, f.z - m.z) : t - (m.shotT || -9) < 1.2 ? m.yaw : go ? Math.atan2(ex, ez) : (m.faceWant ?? u.face);
    m.yaw = turn(m.yaw, want, dt * (f ? 10 : go ? 7 : 3.5));
    const wet = depthAt(m.x, m.z) > .06;   // shallow water (deep is blocked; the quay deck is dry); allocation-free
    m.anim = wet ? 'wade' : v > .5 && (m.sprint || v > u.T.speed * 1.22) ? 'run' : v > .4 ? 'walk' : 'idle'; }
}
/** Nobody stands inside anybody: whatever avoidance left, near pairs are pushed apart (a 1.5 m hash, no allocation). */
function separate(n, dt) {
  HEAD.fill(-1);
  for (let i = 0; i < n; i++) { const m = AM[i], h = cellKey(Math.floor(m.x / 1.5), Math.floor(m.z / 1.5)); NEXT[i] = HEAD[h]; HEAD[h] = i; }
  const R = .62, R2 = R * R, s = Math.min(1, dt * 8) * .5;
  for (let i = 0; i < n; i++) { const m = AM[i], cx = Math.floor(m.x / 1.5), cz = Math.floor(m.z / 1.5); let px = 0, pz = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let j = HEAD[cellKey(cx + di, cz + dj)]; j >= 0; j = NEXT[j]) { if (j === i) continue;
      const o = AM[j], dx = m.x - o.x, dz = m.z - o.z, d2 = dx * dx + dz * dz; if (d2 >= R2) continue;
      const d = Math.sqrt(d2) || .01, k = (R - d) / R; px += (d2 > 1e-6 ? dx / d : (i < j ? 1 : -1)) * k; pz += (d2 > 1e-6 ? dz / d : 0) * k; }
    if (px || pz) { m.x += px * s; m.z += pz * s; } }
}

/** Every simulation step, from sim.ts: the player's squads (anchor and men), then everyone's avoidance and moves (the
 *  enemy's men come with a preferred velocity from sim.ts moveMen). */
export function stepSquads(dt) {
  const t0 = performance.now(); let paths = 1; PB = 1; DT = dt;   // A* calls a step: one for a squad, one for a man
  bodies();
  for (const u of W.units) {
    if (u.team !== 0 || u.state === 'gone') continue;
    if (!u.sq) initSquad(u);
    if (u.boat || u.onShip) { u.sq.vx = u.sq.vz = 0; continue; }          // in a skiff or aboard: boats.ts has them
    const k = gather(u); if (!k) { u.sq.vx = u.sq.vz = 0; continue; }
    if (k !== u.sq.k) { u.sq.k = k; assign(u, u.sq.form || 'spread'); }   // a man down (or back): close up
    if (u.sq.needPath && u.goal && paths > 0) { paths--; u.way = route(u.x, u.z, u.goal.x, u.goal.z); u.sq.needPath = false; }
    stepAnchor(u, dt);
    if (gather(u) !== k) continue;
    stepMen(u, dt, k);
  }
  integrate(dt);
  const ms = performance.now() - t0; SQ.last = ms; SQ.ms = SQ.ms ? SQ.ms * .97 + ms * .03 : ms; if (ms > SQ.msMax) SQ.msMax = ms; SQ.steps++;
}

/* ---------- orders ---------- */
function release(u) { u.resume = null; u.task = null; u.target = null; u.charge = false; u.hold = u.holdPos = false; if (u.stance === 'hold') u.stance = 'loose'; }
const ours = units => (units || []).filter(u => u && u.team === 0 && fighting(u) && !u.onShip);
/** A squad's own spot near p, for a click at (x, z): room to stand, 9 m from the others' (got), on the street like the click
 *  itself, not over the wall in a yard it would have to go round the block for. */
function spotNear(p, x, z, got) {
  const way = onWay(x, z), ok = (px, pz) => walkable(px, pz) && got.every(q => (q.x - px) ** 2 + (q.z - pz) ** 2 > (q.r2 || 81));
  if (ok(p.x, p.z) && lineClear(x, z, p.x, p.z) && (!way || onWay(p.x, p.z)) && clearance(p.x, p.z) > 1) return p;
  let bs = 1e9, bx = p.x, bz = p.z, any = walkable(p.x, p.z);
  for (const [ox, oz] of [[p.x, p.z], [x, z]]) for (let r = 0; r <= 40; r += 2) for (let a = 0; a < (r ? 16 : 1); a++) { const px = ox + Math.sin(a * TAU / 16) * r, pz = oz + Math.cos(a * TAU / 16) * r;
    const sc = Math.hypot(px - p.x, pz - p.z) * .5 + Math.hypot(px - x, pz - z); if (sc >= bs || !ok(px, pz)) continue;
    const c = sc + (way && !onWay(px, pz) ? 30 : 0) + Math.max(0, 2 - clearance(px, pz)) * 5 + (lineClear(x, z, px, pz) ? 0 : 12); if (c < bs) { bs = c; bx = px; bz = pz; any = true; } }
  if (!any) { const q = nearestWalkable(p.x, p.z, 20); if (q) { bx = q.x; bz = q.z; } }
  return { x: bx, z: bz }; }
/** Each squad's own spot round the click point, keeping their places relative to one another (turned to the drag
 *  facing, if any), at least ~10.5 m apart and on walkable ground; a shared flow field for big moves. */
function planGroup(units, x, z, o) {
  const us = ours(units), n = us.length; if (!n) return [];
  const q = !!o.queue, face = o.face ?? null;
  const base = us.map(u => { const last = q ? (u.orders && u.orders.length ? u.orders[u.orders.length - 1] : u.goal ? u.dest : null) : null; return last ? { x: last.x, z: last.z } : { x: u.cx, z: u.cz }; });
  let Cx = 0, Cz = 0; for (const p of base) { Cx += p.x; Cz += p.z; } Cx /= n; Cz /= n;
  const off = base.map(p => ({ x: p.x - Cx, z: p.z - Cz }));
  if (n > 1) {
    const R = 5 + 5.5 * Math.sqrt(n); let mo = 0; for (const v of off) mo = Math.max(mo, Math.hypot(v.x, v.z));
    if (mo > R) for (const v of off) { v.x *= R / mo; v.z *= R / mo; }
    if (face != null && Math.hypot(x - Cx, z - Cz) > 1) { const r = face - Math.atan2(x - Cx, z - Cz), c = Math.cos(r), s = Math.sin(r);
      for (const v of off) { const vx = v.x * c + v.z * s, vz = -v.x * s + v.z * c; v.x = vx; v.z = vz; } }
    // apart enough that each squad keeps its own ground when it spreads out there (~10.5 m between spots; facing a
    // way, ~13 m side by side, as each stands in a shallow arc across that way)
    const hf = face != null ? face : Math.atan2(x - Cx, z - Cz), fx = Math.sin(hf), fz = Math.cos(hf), ws = face != null ? 1 / 1.25 : 1;
    for (const v of off) { const lo = v.x * fx + v.z * fz, la = (v.x * fz - v.z * fx) * ws; v.x = la; v.z = lo; }   // (lateral scaled, along)
    for (let it = 0; it < 16; it++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = off[i], b = off[j]; let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= 10.5) continue; if (d < 1e-3) { dx = Math.cos(i + j); dz = Math.sin(i + j); d = 1; } const k = (10.5 - d) / 2 / d;
      a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    for (const v of off) { const la = v.x / ws, lo = v.z; v.x = la * fz + lo * fx; v.z = -la * fx + lo * fz; }
  }
  const far = Math.hypot(x - Cx, z - Cz);
  const flow = n >= 4 || far > 180 ? flowField(x, z, { from: base }) : null;
  // one A* from the middle of the group (not one per squad): the preview while the field builds, and the fallback
  let shared = null; if (flow && !flow.ready) { shared = route(Cx, Cz, x, z); shared.pop(); }
  // clear of other squads standing (or bound) there too: they are not told to move, so nobody can take their place
  const got = []; for (const o of W.units) { if (o.team !== 0 || us.includes(o) || !fighting(o) || o.boat || o.onShip) continue; const g = o.orders && o.orders.length ? o.orders[o.orders.length - 1] : o.goal || o; got.push({ x: g.x, z: g.z, r2: 30 }); }
  return us.map((u, i) => { const p = spotNear({ x: x + off[i].x, z: z + off[i].z }, x, z, got); got.push(p); return { u, x: p.x, z: p.z, face, flow, shared, from: base[i], path: null }; });
}
function traceFlow(e) { const f = e.flow, out = []; if (!f || !f.ready) return e.shared ? [...e.shared, { x: e.x, z: e.z }] : [{ x: e.x, z: e.z }];
  let x = e.from.x, z = e.from.z;
  for (let s = 0; s < 240; s++) { if (Math.hypot(f.gx - x, f.gz - z) < 26) break; const d = f.dirAt(x, z, DIR); if (!d) break; x += d.x * 2; z += d.z * 2; if (s % 3 === 2) out.push({ x, z }); }
  out.push({ x: e.x, z: e.z }); return out; }
/** Where each man of the squad will stand on arrival at e (the spread formation, facing e.face or the way in). */
function endSlots(e, path) {
  const u = e.u; if (!u.sq) initSquad(u); const k = gather(u); if (!k) return [];
  const L = path.length, a = L > 1 ? path[L - 2] : e.from, ring = e.face == null;
  const h = ring ? Math.atan2(e.x - a.x, e.z - a.z) : e.face;
  shape(u, 'spread', k, ring); const sh = Math.sin(h), ch = Math.cos(h), out = [];
  for (let s = 0; s < k; s++) { let x = e.x + sh * FX[s] + ch * RX[s], z = e.z + ch * FX[s] - sh * RX[s]; if (!reach(e.x, e.z, x, z)) { x = (x + e.x) / 2; z = (z + e.z) / 2; }
    out.push({ x, z, yaw: ring ? h + Math.atan2(RX[s], FX[s]) : h }); }
  return out;
}
let PLAN = null;
const sameUnits = (a, b) => a.length === b.length && a.every((u, i) => u === b[i]);
/** What a move order to (x, z) would do, for the UI to draw in the same frame as the click: per squad its path (from
 *  where it is, or from its last waypoint when queueing) and its men's end slots. The plan is kept, so the
 *  orderGroupMove that follows with the same arguments uses it as drawn. */
export function previewMove(units, x, z, opts = {}) {
  const plan = planGroup(units, x, z, opts);
  for (const e of plan) if (!e.flow) e.path = route(e.from.x, e.from.z, e.x, e.z);
  PLAN = { units: units.slice(), x, z, face: opts.face ?? null, queue: !!opts.queue, plan, t: performance.now() };
  return plan.map(e => { const p = e.path || traceFlow(e), path = [{ x: e.from.x, z: e.from.z }, ...p]; return { u: e.u, path, slots: endSlots(e, path) }; });
}
/** Move these squads to (x, z). Several squads: each gets its own spot round the point, keeping their positions
 *  relative to one another. face: radians to face on arrival (right-drag), else the direction of travel.
 *  queue: true appends a waypoint (shift) instead of replacing the orders. */
export function orderGroupMove(units, x, z, opts = {}) {
  const face = opts.face ?? null, queue = !!opts.queue;
  const plan = PLAN && PLAN.x === x && PLAN.z === z && PLAN.face === face && PLAN.queue === queue && performance.now() - PLAN.t < 3000 && sameUnits(PLAN.units, units) ? PLAN.plan : planGroup(units, x, z, opts);
  PLAN = null;
  for (const e of plan) { const u = e.u; if (!u.sq) initSquad(u);
    if (queue && (u.goal || u.orders.length) && !u.task && !u.target) { u.orders.push({ x: e.x, z: e.z, face: e.face, path: e.path, flow: e.flow, shared: e.shared }); continue; }
    release(u); u.orders.length = 0;
    setDest(u, e.x, e.z, { face: e.face, fresh: true, path: e.path, flow: e.flow, shared: e.shared });
    if (e.flow) SQ.stats.flowMoves++;
  }
}
/** S: stop where they are. */
export function orderStop(units) {
  for (const u of ours(units)) { if (!u.sq) initSquad(u); const hold = u.hold; release(u); u.hold = u.holdPos = hold; if (hold) u.stance = 'hold';
    u.orders.length = 0; u.dest = null; if (u.way) u.way.length = 0; u.sq.flow = null; u.sq.needPath = false;
    if (u.n) { u.x = u.cx; u.z = u.cz; } resetTrail(u); arrive(u); mirror(u); }
}
/** H: hold position (they stand and fight where they are, no chasing). on = false releases. */
export function orderHold(units, on = true) {
  for (const u of ours(units)) { if (on) orderStop([u]); u.hold = u.holdPos = !!on; u.stance = on ? 'hold' : u.stance === 'hold' ? 'loose' : u.stance;
    if (u.sq && !u.sq.moving) { u.sq.form = ''; setForm(u, 'spread', true); } }
}
/** Form a squad up at (x, z) facing face (used by boats.ts when men land from a skiff or regroup on deck). */
export function formUp(u, x, z, face) {
  if (!u.sq) initSquad(u); const sq = u.sq;
  u.orders.length = 0; if (u.way) u.way.length = 0; u.x = x; u.z = z; resetTrail(u); sq.flow = null; sq.needPath = false;
  if (face != null) sq.hd = face;
  u.dest = { x, z, face: face ?? null }; arrive(u); u.dest = null; mirror(u);
  const t = W.t; for (const m of u.men) if (free(m)) { m.react = t + .05 + Math.random() * .15; m.stuckT = 0; m.way = null; }
}
