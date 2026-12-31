// npm run lab:build && node tools/lab/regression.mjs
import assert from 'node:assert/strict';
process.env.LAB_Q = '?webgl&sloop&day';
let seed = 1;
Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
await import('./env.mjs');
const print = console.log;
console.log = console.info = console.warn = () => {};
const { game, boarding: b, ships: s, advanceWorld, CLASSES, sim, boats, vessel, nav, FORTS, PLAZA } = await import('./dist/main.js');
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
print('Boarding, contact and raid checks passed');
process.exit(0);
