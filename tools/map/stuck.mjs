// node tools/map/stuck.mjs [orders | raid | crowd] [seed] [minutes] (Node 24). Does anybody ever get stuck?
// orders: six squads sent again and again to spots picked at random all over the map (streets, yards, doors, beaches, forts,
//   hills, one squad or several at a time, walking or running), with nobody to fight.
// raid: a whole raid with crews that land on any beach, break into houses, fight and go back to the boats.
// crowd: all squads sent to the same few narrow places at once, from every side.
// A man is stuck when he wants to be more than 2.5 m from where he stands and has moved less than .7 m in 6 s; a squad is
// lost when it takes far longer than its way is long. Prints where, and fails if there is any.
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './view' || specifier === './vessel') return { shortCircuit: true, url: 'data:text/javascript,export const V={},RS={}' };
    return next(specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier, context);
  },
});
const M = await import('../../src/land/terrain.ts');
const { townData } = await import('../../src/land/kit/townData.ts');
const N = await import('../../src/land/nav.ts');
const S = await import('../../src/land/sim.ts');
const { initSquad, free, orderGroupMove } = await import('../../src/land/squad.ts');
hooks.deregister();
const { W, step, setupRaid, orderRaid, orderBoats, orderMove, raiseAlarm, fighting, LANDING } = S;

const mode = process.argv[2] || 'orders', first = +(process.argv[3] || 1), minutes = +(process.argv[4] || 12);
let seed = first * 7919 + 13;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)];
Math.random = rnd;
const town = townData(M);
for (const d of town.entrances) M.BUILDINGS[d.id].entrance = d;
if (N.addSolids) N.addSolids(town.solids);
N.navWarm();

// spots to walk to: anywhere a player may click
const doors = M.BUILDINGS.filter(b => b.loot), tracks = [M.TRAIL, M.ROAD, M.LANE, ...(M.FORT_TRACKS || [])].flat().filter(p => p.z < 318 && p.x < 394);
function anywhere() { const k = rnd();
  for (let i = 0; i < 400; i++) { let x, z;
    if (k < .3) { const s = pick(M.STREETS).pts; const t = rnd(); x = s[0].x + (s[1].x - s[0].x) * t + rnd() * 6 - 3; z = s[0].z + (s[1].z - s[0].z) * t + rnd() * 6 - 3; }
    else if (k < .55) { x = -130 + rnd() * 260; z = -60 + rnd() * 170; }
    else if (k < .65) { const b = pick(doors); x = b.doorX + rnd() * 4 - 2; z = b.doorZ + rnd() * 4 - 2; }
    else if (k < .85) { const p = pick(tracks); x = p.x + rnd() * 30 - 15; z = p.z + rnd() * 30 - 15; }
    else { x = M.BOUNDS.x0 + rnd() * (M.BOUNDS.x1 - M.BOUNDS.x0); z = M.BOUNDS.z0 + rnd() * (M.BOUNDS.z1 - M.BOUNDS.z0); if (M.coastD(x, z) < 2) continue; }
    if (N.walkable(x, z) && M.hAt(x, z) > -.6) return { x, z }; }
  return { x: 0, z: 20 }; }
const beaches = []; for (let z = M.BOUNDS.z0 + 3; z < M.BOUNDS.z1; z += 7) for (let x = M.BOUNDS.x0 + 3; x < M.BOUNDS.x1; x += 7) if (M.kindAt(x, z) === 1 && M.coastD(x, z) > 5 && M.coastD(x, z) < 11 && M.cliffHere(x, z) < 1.5 && N.walkable(x, z)) beaches.push({ x, z });

const found = [], late = [], seen = new Map(); let orders = 0, done = 0, walked = 0;
/** Where a man wants to be, or null when he is busy with something else (a fight, a door, a boat). */
function want(u, m) {
  if (!m.alive || m.aboard || m.indoors || m.passage || m.ride || m.onShip || m.foe || u.melee.size || u.state === 'gone') return null;
  if (u.sq && u.sq.yield) return null;                                     // stepping aside for another squad
  const v = Math.hypot(m.pvx || 0, m.pvz || 0); if (v < .5) return null;    // he isn't asking to move
  return v; }
function watchAll(dt) {
  const look = (key, who, x, z, wants, extra) => { let s = seen.get(key); if (!s) seen.set(key, s = { x, z, t: 0, px: x, pz: z, qx: x, qz: z, far: 0, q: 0 });
    // going to and fro: over 9 m walked in 12 s and still within 2.5 m of where he was
    s.far += Math.hypot(x - s.px, z - s.pz); s.px = x; s.pz = z; if (!wants) { s.q = s.far = 0; s.qx = x; s.qz = z; }
    if ((s.q += dt) >= 12) { if (s.far > 9 && Math.hypot(x - s.qx, z - s.qz) < 2.5) found.push({ who: who + ' to and fro', x: Math.round(x), z: Math.round(z), t: Math.round(W.t), ...extra }); s.q = s.far = 0; s.qx = x; s.qz = z; }
    if (Math.hypot(x - s.x, z - s.z) > .7 || !wants) { walked += Math.hypot(x - s.x, z - s.z); s.x = x; s.z = z; s.t = 0; s.told = false; return; }
    s.t += dt; if (s.t >= 6 && !s.told) { s.told = true; found.push({ who, x: Math.round(x), z: Math.round(z), t: Math.round(W.t), ...extra }); } };
  for (const u of W.units) for (const m of u.men) { const v = want(u, m); look(u.id * 100 + m.i, u.team ? (u.post ? 'garrison' : u.type) : 'pirate', m.x, m.z, v != null, { unit: u.name, goal: u.goal && [Math.round(u.goal.x), Math.round(u.goal.z)], at: [Math.round(u.x), Math.round(u.z)], state: u.state }); }
  for (const f of W.folk) if (!f.gone && !(f.delay > 0) && !f.in) look('f' + f.i, 'townsfolk', f.x, f.z, true, {}); }

setupRaid({ squads: 6 }); W.ship = null; const ours = W.units.filter(u => u.team === 0);
const put = (u, p) => { u.x = u.cx = p.x; u.z = u.cz = p.z; u.men.forEach((m, i) => { m.x = p.x + (i % 3 - 1) * .8; m.z = p.z + (i / 3 | 0) * .8; }); initSquad(u, true); };
const length = (a, b) => { let L = 0, q = a; for (const p of N.pathFor(a.x, a.z, b.x, b.z)) { L += Math.hypot(p.x - q.x, p.z - q.z); q = p; } return L; };
if (mode !== 'raid') { W.alarm = true; W.units = ours; ours.forEach(u => { put(u, anywhere()); u.busy = 0; }); }
else { const at = pick(beaches); LANDING.x = at.x; LANDING.z = at.z; ours.forEach((u, i) => { const p = N.nearestWalkable(at.x + (i % 3 - 1) * 7, at.z + (i / 3 | 0) * 5, 12) || at; put(u, p); }); }
const NARROW = [[19, -46], [189, 17], [-30, -90], [38, -38], [170, -494], [-243, -462], [0, 12], [-85, 85], [17, 99], [-118, 17]].filter(p => N.walkable(...p)).map(([x, z]) => ({ x, z }));
const send = (u, p, run) => { orders++; u.stance = run ? 'rush' : 'loose'; const L = length({ x: u.x, z: u.z }, p); u.to = p; u.by = W.t + 25 + L / 1.1; u.len = L; };
for (let i = 0; i < minutes * 60 * 30 && !W.result; i++) {
  if (mode === 'raid') {
    if (i === 40 * 30) raiseAlarm('test');
    if (i % 30 === 0) for (const u of ours) if (fighting(u) && !u.task && !u.target && !u.melee.size && !u.goal) { if (u.loot > 1200) orderBoats(u); else { const b = pick(doors); if (!b.taken) orderRaid(u, b); } }
  } else if (i % 15 === 0) for (const u of ours) {
    if (u.to && !u.goal) { const d = Math.hypot(u.x - u.to.x, u.z - u.to.z); if (d < 14) done++; else late.push({ unit: u.name, why: 'stopped short', at: [Math.round(u.x), Math.round(u.z)], to: [Math.round(u.to.x), Math.round(u.to.z)] }); u.to = null; u.wait = W.t + rnd() * 3; }
    else if (u.to && W.t > u.by) { late.push({ unit: u.name, why: 'late', len: Math.round(u.len), at: [Math.round(u.x), Math.round(u.z)], to: [Math.round(u.to.x), Math.round(u.to.z)] }); u.to = null; }
    if (!u.to && !(W.t < u.wait)) { const run = rnd() < .3, idle = ours.filter(o => !o.to && !(W.t < o.wait));
      const p = mode === 'crowd' ? NARROW[Math.floor(W.t / 45) % NARROW.length] : anywhere();
      if (mode === 'crowd' || rnd() < .25 && idle.length > 1) { orderGroupMove(idle, p.x, p.z, {}); for (const o of idle) send(o, o.goal || p, run); break; }
      orderMove(u, p.x, p.z); send(u, u.goal || p, run); } }
  step(1 / 30); W.events.length = 0; if (i % 6 === 0) watchAll(.2);
}
const near = {}; for (const f of found) { const k = `${f.who} near ${Math.round(f.x / 5) * 5}, ${Math.round(f.z / 5) * 5}`; near[k] = (near[k] || 0) + 1; }
console.log(`${mode} ${first}: ${Math.round(W.t / 60)} min, ${orders} orders, ${done} arrived, ${late.length} late or short, ${Math.round(walked / 1000)} km walked, ${found.length} times somebody was stuck` + (mode === 'raid' ? `, landed at ${Math.round(LANDING.x)}, ${Math.round(LANDING.z)}` : ''));
for (const [k, n] of Object.entries(near).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('   ' + n + ' x ' + k);
for (const l of late.slice(0, 8)) console.log('   ' + JSON.stringify(l)); if (process.env.ALL) for (const f of found.slice(0, 40)) console.log('   ' + JSON.stringify(f));
process.exitCode = found.length || late.length ? 1 : 0;
