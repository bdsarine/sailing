// npm run lab:build && node tools/lab/regression.mjs
import assert from 'node:assert/strict';
process.env.LAB_Q = '?webgl&sloop&day';
let seed = 1;
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
await import('./env.mjs');
const print = console.log;
console.log = console.info = console.warn = () => {};
const { game, boarding: b, ships: s, advanceWorld, CLASSES, sim, boats, vessel, nav, street, escape, FORTS, PLAZA } = await import('./dist/main.js');
const { P, E1, E2 } = s;
const total = (men, team) => men.filter(m => m.team === team && m.st !== 'dead').reduce((a,m) => a + m.hands, 0);
const close = (x, y) => assert.ok(Math.abs(x-y) < 1e-4, x + ' != ' + y);
const frame = dt => { advanceWorld(dt); b.stepBoard(dt); game.checkEnd(); };

let captures = 0, retreats = 0, defeats = 0;
for (let trial = 0; trial < 100; trial++) {
  seed = trial + 320;
  game.boardTest();
  const fight = b.board;
  assert.equal(fight.phase, 'fight');
  fight.sel = 2;
  const dt = [1/60, 1/30, .05][trial % 3];
  for (let i = 0; i < 120 / dt && b.board && !game.ended; i++) {
    if (!fight.waveCd) b.sendWave();
    if (!fight.swivCd) b.swivel();
    frame(dt);
  }
  assert.ok(!b.board || game.ended, 'stuck boarding on seed ' + (trial + 320));
  assert.equal(P.crew, total(fight.men, 0));
  assert.equal(E1.crew, total(fight.men, 1));
  if (E1.struck) {
    captures++;
    assert.equal(b.board, null);
    assert.equal(P.sail, 2);
    assert.equal(s.E, E2);
    assert.equal(game.ended, false);
    assert.ok(fight.lines.isDisposed() && fight.men.every(m => m.m.isDisposed()));
    const crew = P.crew;
    b.cutLoose();
    assert.equal(P.crew, crew);
  } else if (game.ended) defeats++;
  else retreats++;
}
assert.ok(captures > 0);
print({ captures, retreats, defeats });

// All survivors, even attackers on our deck, surrender with their captain.
game.boardTest();
E2.struck = true;
b.sendWave();
const invader = b.board.men.find(m => m.team);
invader.zone = b.DECK;
b.board.zones[2].taken = true;
b.board.tick = .5;
const last = b.board;
frame(.05);
for (let i=0; i<85; i++) frame(.05); // four-second end-screen delay
assert.ok(game.ended && E1.struck && !b.board);
assert.equal(P.crew, total(last.men, 0));

// A morale surrender can arrive between boarding steps.
game.boardTest();
b.sendWave();
E1.struck = true;
const survivors = P.crew;
frame(.05);
assert.equal(b.board, null);
assert.equal(P.crew, survivors);
assert.equal(s.E, E2);

// A real retreat still leaves troops behind, and a real defeat still ends the game.
game.boardTest();
b.sendWave();
const before = P.crew;
b.cutLoose();
assert.equal(P.crew, before - b.WAVE);
assert.equal(b.board, null);
game.boardTest();
for (const m of b.board.men) if (!m.team) m.zone = 1;
b.board.men.find(m => m.team).zone = b.DECK;
b.board.tick = .5;
frame(.05);
for (let i=0; i<85; i++) frame(.05); // four-second end-screen delay
assert.ok(b.board.lost && P.struck && game.ended);

// Non-divisible crews have one partial figure. Losing it cannot debit a full figure.
game.boardTest();
b.endBoard();
P.crew = 599; E1.crew = 62;
b.startBoard();
const grouped = b.board;
assert.ok(grouped.per > 1);
for (const team of [0,1]) {
  const ship = team ? E1 : P;
  assert.equal(total(grouped.men, team), ship.crew);
  const m = grouped.men.filter(m => m.team === team).at(-1);
  const crew = ship.crew;
  m.zone = 4;
  b.killIn(team, 4, 1);
  assert.equal(ship.crew, crew - m.hands);
}
b.endBoard();
game.boardTest();
E1.x += 1; E1.z += 2; E1.hdg += .03;
s.syncShipPose(E1);
s.separateShips();
const vec = globalThis.__game.B.Vector3;
const offset = vec.TransformCoordinates(P.root.position, E1.inv);
close(offset.x, b.board.bs * s.boardGap());
close(offset.z, b.board.oz);
b.endBoard();

// All class pairs, every 15 degrees. Check near misses, first contact, and matrices this frame.
game.restart();
for (const ship of s.SHIPS) ship.gone = ship !== P && ship !== E1;
P.vel.setAll(0); E1.vel.setAll(0);
const original = [P.C, E1.C];
let contacts = 0;
for (const a of Object.values(CLASSES)) for (const c of Object.values(CLASSES)) {
  P.C = a; E1.C = c;
  const touch = a.Z1 + c.Z1 - 1.6 + a.BEAM + c.BEAM + .1;
  for (let deg = 0; deg < 360; deg += 15) {
    const h = deg * Math.PI / 180;
    Object.assign(P, { x: 0, z: 0, hdg: h });
    Object.assign(E1, { x: Math.sin(h)*(touch+.01), z: Math.cos(h)*(touch+.01), hdg: h+Math.PI });
    s.separateShips();
    assert.equal(P.x, 0); assert.equal(P.z, 0);
    E1.x = Math.sin(h)*(touch-.02); E1.z = Math.cos(h)*(touch-.02);
    s.separateShips();
    close(Math.hypot(P.x, P.z), .01);
    close(Math.hypot(P.x-E1.x, P.z-E1.z), touch);
    for (const ship of [P,E1]) {
      close(ship.root.position.x, ship.x); close(ship.root.position.z, ship.z);
      close(vec.TransformCoordinates(ship.root.position, ship.inv).length(), 0);
    }
    contacts++;
  }
}
[P.C,E1.C] = original;
for (const h of [0, Math.PI/2]) {
  Object.assign(P, { x: 0, z: 0, hdg: Math.PI/2 });
  Object.assign(E1, { x: 0, z: 0, hdg: h });
  s.separateShips();
  const after = [P.x, P.z, E1.x, E1.z];
  s.separateShips();
  assert.deepEqual([P.x, P.z, E1.x, E1.z], after);
}
print({ contacts });

// #61. Switch classes, launch every squad toward the nearest beach and check the raid ledger.
for (const [kind, crew, count] of [['sloop',80,30], ['brigantine',130,50], ['seventyfour',600,60], ['sloop',80,30], ['sloop',14,10]]) {
  vessel.setRaidShip(kind);
  const w = sim.setupRaid({squads: vessel.landingSquads(crew)});
  boats.startAboard();
  assert.equal(sim.SHIP.kind, kind);
  const ours = w.units.filter(u => !u.team);
  assert.equal(ours.flatMap(u=>u.men).filter(m=>m.onShip).length, count);
  w.ship.goal = null;
  const beach = boats.nearestBeach(w.ship.x,w.ship.z);
  const launched = boats.orderLandFromShip(ours, beach.x, beach.z);
  assert.ok(launched.length && launched.every(sk => sk.after.x0 === beach.x && sk.after.z0 === beach.z));
  assert.equal(ours.flatMap(u=>u.men).filter(m=>m.ride).length, count);
  sim.step(.05); // aboard or descending the ship's side, before anyone has landed
  assert.ok(ours.every(sim.atBoats), 'counted hands changing boats as left ashore');
  if (kind === 'brigantine') {
    for (let i = 0; i < 6000 && !w.landed; i++) sim.step(.05);
    assert.ok(w.landed, 'no one reached the beach');
  }
  sim.sailAway();
  assert.equal(w.result.men + w.result.dead + w.result.left, count);
  if (!w.landed) assert.equal(w.result.left, 0);
}
// A mixed group has two survivors on deck, one in the boat, one waiting on shore and one casualty.
const mixed = sim.setupRaid({squads: 1});
const group = mixed.units[0];
group.cx = sim.LANDING.x + 100;
group.men[0].onShip = group.men[1].onShip = true;
Object.assign(group.men[2], { ride: {}, seat: 0 });
Object.assign(group.men[3], { ride: {}, seat: -1 });
group.men[4].alive = false;
assert.ok(!sim.atBoats(group));
sim.sailAway();
assert.deepEqual([mixed.result.dead, mixed.result.left, mixed.result.men], [1,1,3]);

// A squad keeps its own flow field however many others are ordered after it.
const from = [{ x: sim.LANDING.x, z: sim.LANDING.z }];
const field = i => nav.flowField(PLAZA.x + i * 6, PLAZA.z + 10, { from, sync: true });
const held = field(0), left = held.distAt(from[0].x, from[0].z), toGo = held.dist.slice();
assert.ok(Number.isFinite(left));
for (let i = 1; i < 12; i++) assert.notEqual(field(i).dist.buffer, held.dist.buffer, 'flow field memory taken from a squad');
assert.equal(held.distAt(from[0].x, from[0].z), left);
assert.deepEqual(held.dist, toGo);

// Making the raid ready ahead leaves the forts' loading alone; landing takes it over.
for (const f of FORTS) f.seaLoad = .3;
sim.setupRaid({ squads: 6, ahead: true });
assert.ok(FORTS.every(f => f.load === .3 && f.seaLoad === .3));
for (const f of FORTS) f.seaLoad = .4;
sim.setupRaid({ squads: 6 });
assert.ok(FORTS.every(f => f.load === .4 && f.seaLoad === undefined));
sim.setupRaid({ squads: 6 });
assert.ok(FORTS.every(f => f.load === 1));
print('Flow field and fort checks passed');
// Raids: a wall stops a ball; the defenders have tasks of their own; the bell; a taken fort's guns.
const place = (u, x, z, yaw = 0) => { u.x = u.cx = x; u.z = u.cz = z; u.face = yaw; u.goal = null; u.way = []; u.men.forEach((m, i) => { m.x = x + (i % 3) * .8 - .8; m.z = z + (i >> 1) * .8 - .8; m.yaw = yaw; m.vx = m.vz = 0; }); if (u.anchor) { u.anchor.x = x; u.anchor.z = z; } };
{ const w = sim.setupRaid({ squads: 6 }), c = w.buildings.find(b => b.kind === 'church');
  assert.ok(!street.sight(c.x - c.w, c.z, c.x + c.w, c.z) && street.sight(c.x - c.w, c.z - c.d, c.x + c.w, c.z - c.d) === street.sight(c.x + c.w, c.z - c.d, c.x - c.w, c.z - c.d));
  assert.ok(street.behind({ x: 0, z: 0, yaw: 0 }, 0, -5) && !street.behind({ x: 0, z: 0, yaw: 0 }, 0, 5) && !street.behind({ x: 0, z: 0, yaw: 0 }, 5, 0));
  // every shot in a whole fight has a clear way to somebody
  sim.raiseAlarm('shot'); let shots = 0;
  for (const u of w.units) if (!u.team) sim.orderRaid(u, w.buildings.find(b => b.loot >= 1000 && b.kind !== 'fort' && !b.taken));
  for (let i = 0; i < 30 * 240 && !w.result; i++) { sim.step(1 / 30); for (const e of w.events) if (e.kind === 'shot') { shots++; const t = e.u.fireTgt; assert.ok(t.men.some(v => street.sight(e.m.x, e.m.z, v.x, v.z)) || e.u.cx !== e.u.cx); } w.events.length = 0; }
  assert.ok(shots > 10, 'shots ' + shots); assert.ok(w.units.some(u => u.keep), 'nobody holds a door'); assert.ok(w.units.some(u => u.role === 'cut'), 'nobody goes round'); }
{ const w = sim.setupRaid({ squads: 6 }), c = w.buildings.find(b => b.kind === 'church'), other = w.buildings.filter(b => b.kind === 'church')[1];
  sim.raiseAlarm('shot'); w.inTown = true; sim.step(1 / 30); const due = w.nextWave; escape.silenceBell(other, 'taken'); assert.equal(w.nextWave, due); escape.silenceBell(c, 'taken'); assert.equal(w.nextWave, due + 60); escape.silenceBell(c, 'down'); assert.equal(w.nextWave, due + 60); }
{ const w = sim.setupRaid({ squads: 6 }), f = FORTS[2], us = w.units.find(u => !u.team), foe = sim.makeUnit(1, 'soldiers', 'Prueba', 12, 0, 0, 0);
  w.units = [us, foe]; w.alarm = true; w.soldiersAt = 1e9; f.taken = true; place(us, f.doorX + f.dx * 5, f.doorZ + f.dz * 5); let a = null; for (let r = 60; r < 200 && !a; r += 10) for (let q = 0; q < 24 && !a; q++) { const x = f.x + Math.sin(q * Math.PI / 12) * r, z = f.z + Math.cos(q * Math.PI / 12) * r, k = Math.max(f.w, f.d) * .75 / r; if (nav.walkable(x, z) && street.sight(f.x + (x - f.x) * k, f.z + (z - f.z) * k, x, z)) a = { x, z }; }
  let fired = 0;
  const hold = () => { place(foe, a.x, a.z); foe.think = 9; foe.men.forEach(m => { m.load = 0; }); us.think = 9; us.stance = 'hold'; };
  for (let i = 0; i < 30 * 60; i++) { if (sim.live(foe)) hold(); sim.step(1 / 30); for (const e of w.events) if (e.kind === 'fortfire') { assert.ok(e.ours); fired++; } w.events.length = 0; if (w.result) break; }
  assert.ok(fired >= 1, 'the taken guns are silent'); assert.ok(foe.n < foe.n0, 'and hit nobody'); assert.equal(us.men.filter(m => !m.alive).length, 0);
  f.taken = false; }
print('Street, bell and captured gun checks passed');
print('Boarding, contact and raid checks passed');
process.exit(0);
