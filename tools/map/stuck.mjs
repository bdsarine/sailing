// node tools/map/stuck.mjs [orders | crowd | raid | fickle | cross | sea | rout] [seed] [minutes] (Node 24). Does anybody ever get stuck?
// orders: six squads sent again and again to spots picked at random all over the map (streets, yards, doors, beaches, forts,
//   hills, right beside walls, stalls, wells and trees, the quay's end, fort ramps, the bridges and the river's banks; one
//   squad or several at a time, walking or running, some with a way to face, some with more points queued), nobody to fight.
// crowd: all squads sent to the same few narrow places at once, from every side.
// raid: a whole raid with crews that land on any beach, break into houses, fight and go back to the boats.
// fickle: as orders, but every squad is told something else again every few seconds.
// cross: in every street two or three squads start at each end and are sent to the other end.
// sea: the raid from the sea: over the ship's side into the boats, rowed to any beach, up into the town, back to the boats
//   with plunder, rowed to another beach or out to the ship and in again.
// rout: a raid in which now and then a company on either side breaks and runs.
// A man is stuck when he wants to be more than 2.5 m from where he stands and has moved less than .7 m in 6 s; a squad is
// lost when it takes far longer than its way is long, held up when it stands 15 s on the march. Also: anybody inside a
// wall or a solid thing for over a second, and boats and men in them that get no further. Prints where, and fails if there is any.
// ALL=1 prints every case. TRACE=t0,t1,x,z,r[,every] prints who stands where round a point. The clock is made up, so a seed always runs the same.
import { registerHooks } from 'node:module';

const real = performance.now.bind(performance); let clock = 0; performance.now = () => clock += .01;
const mode = process.argv[2] || 'orders', first = +(process.argv[3] || 1), minutes = +(process.argv[4] || 12);
// the sloop as vessel.ts has her, less her model
const SLOOP = '{kind:"sloop",Z0:-8,Z1:9.4,L:17.4,BEAM:3.05,mid:.7,halfW:()=>2.6,guns:[],battery:[],range:{round:480,grape:170},reload:24,speed:3,turn:.12,draught:-2.2,tough:1,masts:[]}';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './view' || specifier === './vessel') return { shortCircuit: true, url: 'data:text/javascript,export const V={},RS=' + SLOOP };
    return next(specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier, context);
  },
});
const M = await import('../../src/land/terrain.ts');
const { townData } = await import('../../src/land/kit/townData.ts');
const N = await import('../../src/land/nav.ts');
const S = await import('../../src/land/sim.ts');
const { initSquad, free, orderGroupMove, doorSpot } = await import('../../src/land/squad.ts');
const B = await import('../../src/land/boats.ts');
hooks.deregister();
const { W, step, setupRaid, orderRaid, orderBoats, orderMove, raiseAlarm, fighting, LANDING } = S;

let seed = first * 7919 + 13;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
Math.random = rnd; for (let i = 0; i < 5; i++) rnd();
const town = townData(M), solids = town.solids || [];
for (const d of town.entrances) M.BUILDINGS[d.id].entrance = d;
if (N.addSolids) N.addSolids(solids);
N.navWarm();

// spots to walk to: anywhere a player may click
const doors = M.BUILDINGS.filter(b => b.loot), tracks = [M.TRAIL, M.ROAD, M.LANE, ...(M.FORT_TRACKS || [])].flat().filter(p => p.z < 318 && p.x < 394);
function anywhere() { const k = rnd();
  for (let i = 0; i < 400; i++) { let x, z;
    if (k < .22) { const s = pick(M.STREETS).pts; const t = rnd(); x = s[0].x + (s[1].x - s[0].x) * t + rnd() * 6 - 3; z = s[0].z + (s[1].z - s[0].z) * t + rnd() * 6 - 3; }
    else if (k < .42) { x = -130 + rnd() * 260; z = -60 + rnd() * 170; }
    else if (k < .5) { const b = pick(doors); x = b.doorX + rnd() * 4 - 2; z = b.doorZ + rnd() * 4 - 2; }
    else if (k < .62 && solids.length) { const s = pick(solids), a = rnd() * 6.28, r = Math.hypot(s.w, s.d) / 2 + .4 + rnd() * 1.4; x = s.x + Math.cos(a) * r; z = s.z + Math.sin(a) * r; }   // right beside a stall, a well, a tree, a yard wall
    else if (k < .7) { const b = pick(M.BUILDINGS), a = rnd() * 6.28; x = b.x + Math.cos(a) * (b.w / 2 + 1); z = b.z + Math.sin(a) * (b.d / 2 + 1); }   // close along a house
    else if (k < .73) { x = M.QUAY.x + rnd() * 4 - 2; z = M.QUAY.z0 + rnd() * 6; }
    else if (k < .77) { const b = pick(M.BRIDGES), t = rnd() * 24 - 12, c = rnd() * 12 - 6; x = b.x + Math.sin(b.ang) * t + Math.cos(b.ang) * c; z = b.z + Math.cos(b.ang) * t - Math.sin(b.ang) * c; }   // the bridges and the banks beside them
    else if (k < .8) { const f = pick(M.FORTS), t = rnd() * 14; x = f.doorX + f.dx * t + rnd() * 4 - 2; z = f.doorZ + f.dz * t + rnd() * 4 - 2; }   // a fort's ramp
    else if (k < .91) { const p = pick(tracks); x = p.x + rnd() * 30 - 15; z = p.z + rnd() * 30 - 15; }
    else { x = M.BOUNDS.x0 + rnd() * (M.BOUNDS.x1 - M.BOUNDS.x0); z = M.BOUNDS.z0 + rnd() * (M.BOUNDS.z1 - M.BOUNDS.z0); if (M.coastD(x, z) < 2) continue; }
    if (N.walkable(x, z) && M.hAt(x, z) > -.6) return { x, z }; }
  return { x: 0, z: 20 }; }
const beaches = []; for (let z = M.BOUNDS.z0 + 3; z < M.BOUNDS.z1; z += 7) for (let x = M.BOUNDS.x0 + 3; x < M.BOUNDS.x1; x += 7) if (M.kindAt(x, z) === 1 && M.coastD(x, z) > 5 && M.coastD(x, z) < 11 && M.cliffHere(x, z) < 1.5 && N.walkable(x, z)) beaches.push({ x, z });

const found = [], late = [], seen = new Map(); let orders = 0, done = 0, walked = 0, wall = 0;
/** Where a man wants to be, or null when he is busy with something else (a fight, a door, a boat). */
function want(u, m) {
  if (!m.alive || m.aboard || m.indoors || m.passage || m.ride || m.onShip || m.foe || u.melee.size || u.state === 'gone') return null;
  if (u.sq && u.sq.yield) return null;                                     // stepping aside for another squad
  const v = Math.hypot(m.pvx || 0, m.pvz || 0); if (v < .5) return null;    // he isn't asking to move
  return v; }
// in a house, or in a solid thing by more than 10 cm (a 4 m hash of the solids)
const SH = new Map(); for (const s of solids) { const r = Math.hypot(s.w, s.d) / 2; for (let j = Math.floor((s.z - r) / 4); j <= (s.z + r) / 4; j++) for (let i = Math.floor((s.x - r) / 4); i <= (s.x + r) / 4; i++) { const k = i * 4096 + j; if (!SH.has(k)) SH.set(k, []); SH.get(k).push(s); } }
function inWall(x, z) { for (const d of town.entrances) if (Math.abs(x - d.x) < 2 && Math.abs(z - d.z) < 2) return false; if (M.inside(x, z, -.1)) return true; const l = SH.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)); if (l) for (const s of l) { const c = Math.cos(s.ry || 0), n = Math.sin(s.ry || 0), dx = x - s.x, dz = z - s.z; if (Math.abs(dx * c - dz * n) < s.w / 2 - .1 && Math.abs(dx * n + dz * c) < s.d / 2 - .1) return true; } return false; }
const tell = (who, x, z, extra) => found.push({ who, x: Math.round(x), z: Math.round(z), t: Math.round(W.t), ...extra });
function watchAll(dt) {
  const look = (key, who, x, z, wants, extra, on = true) => { let s = seen.get(key); if (!s) seen.set(key, s = { x, z, t: 0, px: x, pz: z, qx: x, qz: z, far: 0, q: 0, w: 0, top: 0, back: false });
    if (on && inWall(x, z)) { wall += dt; s.w += dt; if (s.w >= 1 && !s.toldW) { s.toldW = true; tell(who + ' in a wall', x, z, extra()); } } else { s.w = 0; s.toldW = false; }
    // going to and fro: over 9 m walked in 12 s and still within 2.5 m of where he was (once out and back again is no fault: a new order, a door shut to him)
    s.far += Math.hypot(x - s.px, z - s.pz); s.px = x; s.pz = z; s.top = Math.max(s.top, Math.hypot(x - s.qx, z - s.qz)); if (!wants) { s.q = s.far = s.top = 0; s.back = false; s.qx = x; s.qz = z; }
    if ((s.q += dt) >= 12) { const same = s.far > 9 && Math.hypot(x - s.qx, z - s.qz) < 2.5; if (same && (s.top < 3.5 || s.back)) tell(who + ' to and fro', x, z, extra()); s.back = same; s.q = s.far = s.top = 0; s.qx = x; s.qz = z; }
    if (Math.hypot(x - s.x, z - s.z) > .7 || !wants) { walked += Math.hypot(x - s.x, z - s.z); s.x = x; s.z = z; s.t = 0; s.told = false; return; }
    s.t += dt; if (s.t >= 6 && !s.told) { s.told = true; tell(who, x, z, extra()); } };
  // something that ought to get on: moved less than far metres in secs seconds
  const still = (key, who, x, z, on, far, secs, extra) => { let s = seen.get(key); if (!s) seen.set(key, s = { x, z, t: 0 }); if (!on || Math.hypot(x - s.x, z - s.z) > far) { s.x = x; s.z = z; s.t = 0; s.told = false; return; }
    if ((s.t += dt) >= secs && !s.told) { s.told = true; tell(who, x, z, extra()); } };
  for (const u of W.units) { const who = u.team ? (u.post ? 'garrison' : u.type) : 'pirate', extra = () => ({ unit: u.name, goal: u.goal && [Math.round(u.goal.x), Math.round(u.goal.z)], at: [Math.round(u.x), Math.round(u.z)], state: u.state });
    for (const m of u.men) { look(u.id * 100 + m.i, who, m.x, m.z, want(u, m) != null, extra, m.alive && !m.aboard && !m.indoors && !m.passage && !m.ride && !m.onShip);
      if (mode === 'sea') { const ph = m.alive && (m.bWait ? 'bound for a boat' : m.ride && m.bPhase !== 'sit' ? m.bPhase : null); let s = seen.get('b' + u.id * 100 + m.i); if (!s) seen.set('b' + u.id * 100 + m.i, s = {}); if (s.ph !== ph || m.bWait && Math.hypot(m.x - s.x, m.z - s.z) > 8) { s.ph = ph; s.t = 0; s.x = m.x; s.z = m.z; } else if (ph && (s.t += dt) >= (ph === 'toRail' ? 180 : 75) && !s.told) { s.told = true; tell('man ' + ph, m.x, m.z, extra()); } if (!ph) s.told = false; } }
    const foot = u.state !== 'gone' && !u.boat && !u.onShip && !u.melee.size && !u.muster && !(u.sq && W.t < u.sq.go) && u.men.some(m => m.alive && !m.ride && !m.onShip && !m.passage);
    still('u' + u.id, who + (u.team ? ' company' : ' squad') + ' held up', u.cx, u.cz, foot && !!u.goal && Math.hypot(u.goal.x - u.cx, u.goal.z - u.cz) > 4, 1.5, 15, extra); }
  for (const f of W.folk) if (!f.gone && !(f.delay > 0) && !f.in) look('f' + f.i, 'townsfolk', f.x, f.z, true, () => ({}), f.at === 'street');
  if (mode === 'sea') for (const k of W.skiffs) still('s' + k.id, 'boat ' + k.phase, k.x, k.z, ['launch', 'row', 'beaching', 'approach', 'unload'].includes(k.phase), .5, 25, () => ({ boat: k.name, state: k.state, goal: k.goal && [Math.round(k.goal.x), Math.round(k.goal.z)] })); }

setupRaid({ squads: 6 }); if (mode !== 'sea') W.ship = null; const ours = W.units.filter(u => u.team === 0);
const put = (u, p) => { u.x = u.cx = p.x; u.z = u.cz = p.z; u.men.forEach((m, i) => { m.x = p.x + (i % 3 - 1) * .8; m.z = p.z + (i / 3 | 0) * .8; }); initSquad(u, true); for (const m of u.men) if (!N.walkable(m.x, m.z)) { m.x = p.x; m.z = p.z; } };
const length = (a, b) => { let L = 0, q = a; for (const p of N.pathFor(a.x, a.z, b.x, b.z)) { L += Math.hypot(p.x - q.x, p.z - q.z); q = p; } return L; };
const fights = mode === 'raid' || mode === 'rout' || mode === 'sea';
if (!fights) { W.alarm = true; W.units = ours; ours.forEach(u => { put(u, anywhere()); u.busy = 0; }); }
else if (mode === 'sea') { B.startAboard(); W.ship.goal = null; ours.forEach(u => { u.wait = 0; }); }
else { const at = pick(beaches); LANDING.x = at.x; LANDING.z = at.z; ours.forEach((u, i) => { const p = N.nearestWalkable(at.x + (i % 3 - 1) * 7, at.z + (i / 3 | 0) * 5, 12) || at; put(u, p); }); }
const NARROW = [[19, -46], [189, 17], [-30, -90], [38, -38], [170, -494], [-243, -462], [0, 12], [-85, 85], [17, 99], [-118, 17]].filter(p => N.walkable(...p)).map(([x, z]) => ({ x, z }));
const send = (u, p, run, from = { x: u.cx, z: u.cz }) => { orders++; u.stance = run ? 'rush' : 'loose'; const L = length(from, p); u.to = p; u.by = W.t + 25 + L / 1.1; u.len = L; };
const face = () => rnd() < .3 ? rnd() * 6.28 : null;
function arrivals(i) { if (i % 15) return; for (const u of ours) {
  if (u.to && !u.goal) { const d = Math.hypot(u.cx - u.to.x, u.cz - u.to.z); if (d < 14) done++; else late.push({ unit: u.name, why: 'stopped short', at: [Math.round(u.x), Math.round(u.z)], to: [Math.round(u.to.x), Math.round(u.to.z)], t: Math.round(W.t) }); u.to = null; u.wait = W.t + rnd() * 3; }
  else if (u.to && W.t > u.by) { late.push({ unit: u.name, why: 'late', len: Math.round(u.len), at: [Math.round(u.cx), Math.round(u.cz)], to: [Math.round(u.to.x), Math.round(u.to.z)], t: Math.round(W.t) }); u.to = null; } } }
const idle = u => !u.to && !(W.t < u.wait);
const drive = {
  orders() { for (const u of ours) if (idle(u)) { const run = rnd() < .3, all = ours.filter(idle), p = anywhere();
    if (rnd() < .25 && all.length > 1) { orderGroupMove(all, p.x, p.z, { face: face() }); for (const o of all) send(o, o.goal || p, run); break; }
    orderMove(u, p.x, p.z, face()); send(u, u.goal || p, run);
    if (rnd() < .25) { let L = u.len, q = u.goal || p; for (let k = 1 + Math.floor(rnd() * 3); k--;) { const n = anywhere(); orderGroupMove([u], n.x, n.z, { queue: true }); const e = u.orders[u.orders.length - 1]; if (!e) break; L += length(q, e); q = e; } u.to = { x: q.x, z: q.z }; u.len = L; u.by = W.t + 25 + L / 1.1; } } },
  crowd() { for (const u of ours) if (idle(u)) { const all = ours.filter(idle), run = rnd() < .3, p = NARROW[Math.floor(W.t / 45) % NARROW.length]; orderGroupMove(all, p.x, p.z, {}); for (const o of all) send(o, o.goal || p, run); break; } },
  fickle() { for (const u of ours) if (!(W.t < u.next)) { u.next = W.t + 2 + rnd() * 9; const p = rnd() < .7 && u.goal ? N.nearestWalkable(u.cx + rnd() * 60 - 30, u.cz + rnd() * 60 - 30, 20) || anywhere() : anywhere();
    if (rnd() < .2) { orderGroupMove(ours, p.x, p.z, { face: face() }); for (const o of ours) o.next = W.t + 2 + rnd() * 9; orders += 6; break; } orders++; orderMove(u, p.x, p.z, face()); u.stance = rnd() < .3 ? 'rush' : 'loose'; } },
  cross() { if (ours.some(u => !idle(u))) return; const L = [...M.STREETS.map(s => s.pts), ...M.BRIDGES.map(b => [-1, 1].map(e => ({ x: b.x + Math.sin(b.ang) * 18 * e, z: b.z + Math.cos(b.ang) * 18 * e }))), [{ x: M.QUAY.x, z: M.QUAY.z0 + 3 }, { x: M.QUAY.x, z: M.QUAY.z1 + 8 }]], per = rnd() < .5 ? 2 : 6;
    for (let k = 0; k < 6; k += per) { const s = L[(drive.n = (drive.n ?? first * 5) + 1) % L.length], a = N.nearestWalkable(s[0].x, s[0].z, 12), b = N.nearestWalkable(s[1].x, s[1].z, 12); if (!a || !b) continue; const D = Math.hypot(b.x - a.x, b.z - a.z), cut = D > 90 ? 45 / D : .5, c = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const ends = [-1, 1].map(e => N.nearestWalkable(c.x + (b.x - a.x) * cut * e, c.z + (b.z - a.z) * cut * e, 12) || c);
      for (let i = 0; i < per; i++) { const u = ours[k + i], e = i & 1, o = (i >> 1) * 7; const p = N.nearestWalkable(ends[e].x + (ends[e].x - c.x) / (D * cut || 1) * o, ends[e].z + (ends[e].z - c.z) / (D * cut || 1) * o, 12) || ends[e]; put(u, p); u.goal = null; orderMove(u, ends[1 - e].x, ends[1 - e].z); send(u, u.goal || ends[1 - e], rnd() < .3); } } },
  raid(i) { if (i % 30 === 0) for (const u of ours) if (fighting(u) && !u.task && !u.target && !u.melee.size && !u.goal) { if (u.loot > 1200) orderBoats(u); else { const b = pick(doors); if (!b.taken) orderRaid(u, b); } } },
  rout(i) { drive.raid(i); if (i && i % (30 * 25) === 0) { const l = W.units.filter(u => fighting(u) && (u.team === 0 ? ours.filter(fighting).length > 2 : !u.post)); if (l.length) { const u = pick(l); u.shock += 60; } } },
  // the crews go in by boat, up to raid, back to the beach they landed on, into the boats, and off again
  sea(i) { if (i % 30) return; if (i === 30) { const at = pick(beaches); B.orderLandFromShip(ours, at.x, at.z); return; }
    for (const u of ours) { if (!fighting(u) || u.target || u.melee.size) continue; const men = u.men.filter(m => m.alive && !m.aboard);
      if (u.boat) { const k = u.boat; if (k.seats.filter(s => s.man && s.man.alive).length < 2) continue;   // (one man can't row her)
        if (k.phase === 'idle' && !k.queue.length && !k.wait.length && !(W.t < k.rest)) { k.rest = W.t + 20; const go = rnd() < .75 && B.nearestBeach(k.x + rnd() * 400 - 200, k.z + rnd() * 300 - 150); orders++; if (go ? !B.orderSkiffMove(k, go.x, go.z) : !B.orderBoardShip(k)) { k.fails = (k.fails || 0) + 1; if (k.fails > 3) tell('boat will not go', k.x, k.z, { boat: k.name, to: go && [Math.round(go.x), Math.round(go.z)] }); } else k.fails = 0; } continue; }
      if (u.onShip) { if (!(W.t < u.wait)) { u.wait = W.t + 60; const at = B.nearestBeach(W.ship.x + rnd() * 500 - 250, W.ship.z + rnd() * 500); if (at) { orders++; B.orderLandFromShip([u], at.x, at.z); } } continue; }
      if (men.some(m => m.ride || m.onShip || m.bWait) || u.goal || u.task || W.t < u.wait) continue;
      if (!u.trip) { u.trip = 1; const near = doors.filter(b => !b.taken).sort((a, b) => Math.hypot(a.doorX - u.cx, a.doorZ - u.cz) - Math.hypot(b.doorX - u.cx, b.doorZ - u.cz)).slice(0, 12); if (near.length && rnd() < .5) orderRaid(u, pick(near)); else { const p = N.nearestWalkable(u.cx + rnd() * 120 - 60, u.cz + rnd() * 120 - 60, 40); if (p) orderMove(u, p.x, p.z); } u.wait = W.t + 3; }
      else if (u.trip === 1) { u.trip = 2; orders++; if (rnd() < .3 && u.loot) orderBoats(u); else if (!B.orderEmbark([u]).length) u.trip = 1; u.wait = W.t + 5; }
      else { u.trip = 0; u.wait = W.t + 2; } } },
};
const TR = (process.env.TRACE || '').split(',').map(Number);
function trace(i) { const [t0, t1, x, z, r, every = 1] = TR; if (!(W.t >= t0 && W.t <= t1) || i % Math.round(every * 30)) return; const f = v => v == null ? '-' : v.toFixed(1), rows = [];
  for (let b = z - r; b <= z + r; b++) { let s = ''; for (let a = x - r; a <= x + r; a++) s += N.walkable(a, b) ? N.clearance(a, b) < 1 ? ',' : '.' : '#'; rows.push([...s]); }
  const mark = (a, b, c) => { const q = rows[Math.round(b - z + r)]; if (q && q[Math.round(a - x + r)] !== undefined) q[Math.round(a - x + r)] = c; };
  const near = W.units.filter(u => u.state !== 'gone' && Math.hypot(u.cx - x, u.cz - z) < r + 12);
  console.log(`--- t ${f(W.t)}`); near.forEach((u, n) => { const c = String.fromCharCode(97 + n); mark(u.x, u.z, c.toUpperCase()); for (const m of u.men) if (m.alive && !m.aboard) mark(m.x, m.z, c);
    const q = u.sq || {}; console.log(`${c} ${u.name} ${u.state} ${u.stance} anchor ${f(u.x)},${f(u.z)} goal ${u.goal ? f(u.goal.x) + ',' + f(u.goal.z) : '-'} way ${(u.way || []).slice(0, 4).map(p => f(p.x) + ',' + f(p.z)).join(' ')} form ${q.form} v ${f(q.v ?? u.speed)} lag ${f(q.lag)} flow ${!!q.flow} yield ${q.yield ? q.yield.name : '-'} melee ${u.melee.size} target ${u.target ? u.target.name : '-'} loot ${u.loot}`);
    if (process.env.MEN) for (const m of u.men) if (m.alive) console.log(`    ${m.i} at ${f(m.x)},${f(m.z)} wants ${f(m.pvx)},${f(m.pvz)} gets ${f(m.ag?.out.vx)},${f(m.ag?.out.vz)} blind ${!!m.blind} way ${m.way ? m.way.slice(0, 3).map(p => f(p.x) + ',' + f(p.z)).join(' ') : '-'} ${m.passage ? 'door ' + m.passage.phase : ''} ${m.bPhase || ''}`); });
  for (const p of W.folk) if (!p.gone && Math.hypot(p.x - x, p.z - z) < r) { mark(p.x, p.z, '*'); if (process.env.MEN) console.log(`  * folk ${p.i} ${p.at} at ${f(p.x)},${f(p.z)} for ${f(p.tx)},${f(p.tz)} wants ${f(p.pvx)},${f(p.pvz)} gets ${f(p.ag.out.vx)},${f(p.ag.out.vz)} tries ${p.tries} still ${p.still} leg ${p.wi}/${(p.way || []).length} delay ${f(p.delay)}`); } console.log(rows.map((q, j) => String(Math.round(z - r + j)).padStart(5) + ' ' + q.join('')).join('\n')); }
let spent = 0, worst = 0, steps = 0;
for (let i = 0; i < minutes * 60 * 30 && !W.result; i++) {
  clock += 33;
  if (fights && i === 40 * 30) raiseAlarm('test');
  if (!fights) arrivals(i); if (!fights ? i % 15 === 0 : true) drive[mode](i);
  const t0 = real(); step(1 / 30); const ms = real() - t0; spent += ms; steps++; if (i > 90 && ms > worst) worst = ms;
  W.events.length = 0; if (i % 6 === 0) watchAll(.2); if (process.env.TRACE) trace(i);
}
const near = {}; for (const f of found) { const k = `${f.who} near ${Math.round(f.x / 5) * 5}, ${Math.round(f.z / 5) * 5}`; near[k] = (near[k] || 0) + 1; }
const count = f => found.filter(o => f(o.who)).length, fro = w => w.endsWith('to and fro'), inw = w => w.endsWith('in a wall'), held = w => w.endsWith('held up'), boat = w => /^(boat|man) /.test(w);
console.log(`${mode} ${first}: ${Math.round(W.t / 60)} min, ${orders} orders, ${done} arrived, ${late.length} late or short, ${Math.round(walked / 1000)} km walked, ${count(w => !fro(w) && !inw(w) && !held(w) && !boat(w))} stuck, ${count(fro)} to and fro, ${count(held)} held up, ${count(inw)} in a wall (${wall.toFixed(0)} s), ${count(boat)} boat; step ${(spent / steps).toFixed(3)} ms, worst ${worst.toFixed(0)}` + (fights ? `; landed at ${Math.round(LANDING.x)}, ${Math.round(LANDING.z)}` : ''));
for (const [k, n] of Object.entries(near).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('   ' + n + ' x ' + k);
for (const l of late.slice(0, 8)) console.log('   ' + JSON.stringify(l)); if (process.env.ALL) for (const f of found.slice(0, 60)) console.log('   ' + JSON.stringify(f));
process.exitCode = found.length || late.length ? 1 : 0;
