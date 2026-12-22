// node tools/map/check-doorways.mjs (Node 24). Real raid orders, pathfinding and
// generated door geometry. No renderer or ship model is needed for a land raid.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './view') return { shortCircuit: true, url: 'data:text/javascript,export const V={}' };
    if (specifier === './vessel') return { shortCircuit: true, url: new URL('./sloop.mjs', import.meta.url).href };
    return next(specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier + '.ts' : specifier, context);
  },
});
const map = await import('../../src/land/terrain.ts');
const { townData } = await import('../../src/land/kit/townData.ts');
const { W, step, setupRaid, orderRaid, orderMove, orderHalt } = await import('../../src/land/sim.ts');
const { initSquad, doorSpot } = await import('../../src/land/squad.ts');
hooks.deregister();

const targets = map.BUILDINGS.filter(b => b.loot);
const { entrances } = townData(map);
assert.deepEqual(entrances.map(d => d.id),targets.map(b => b.id));
for (const d of entrances) map.BUILDINGS[d.id].entrance = d;
let seed = 23;
Math.random = () => (seed = seed * 16807 % 2147483647)/2147483647;

function start(b, squads=1, count=5) {
  setupRaid({squads});
  W.units = W.units.slice(0,squads);
  W.ship = null;
  W.alarm = true;
  const spot = doorSpot(b);
  for (const [i,u] of W.units.entries()) {
    u.men.length = u.n = u.n0 = count;
    u.cx = u.x = spot.x + b.dz*i*2.5;
    u.cz = u.z = spot.z - b.dx*i*2.5;
    u.face = spot.face;
    initSquad(u,true);
    orderRaid(u,b);
  }
  return W.units[0];
}
const tick = () => step(1/30);
function until(predicate, limit=20) {
  const end = W.t + limit;
  while (!predicate() && W.t < end) tick();
  assert(predicate(), 'timed out at ' + W.t);
}
const outside = u => u.men.every(m=>!m.passage && !m.indoors && !map.inside(m.x,m.z));
for (const b of targets) {
  const u = start(b);
  const d = b.entrance;
  let entered = 0, exited = 0;
  for (let i = 0; i < (b.search+25)*30; i++) {
    const prev = u.men.map(m=>!!m.indoors);
    tick();
    for (const m of u.men) {
      if (prev[m.i] === !!m.indoors) continue;
      if (m.indoors) entered++; else exited++;
      const dx = m.x-d.x, dz = m.z-d.z;
      assert(Math.abs(dx*d.nz-dz*d.nx) < .1, b.name);
      assert(dx*d.nx + dz*d.nz < 0, b.name);
    }
    assert(!b.prog || entered, b.name+' progressed without entry');
    if (b.taken && outside(u)) break;
  }
  if(!b.taken||entered!==4||exited!==4||!outside(u)) console.log('problem',b.name,b.id,b.prog,entered,exited,u.x,u.z,u.goal,u.men.map(m=>[m.x,m.z,m.passage?.phase]));
  assert(b.taken && u.loot === b.loot && outside(u), b.name);
  assert.equal(entered,4,b.name);
  assert.equal(exited,entered,b.name);
}
console.log('Completed',targets.length,'raids.');

const tavern = targets.find(b=>b.name === 'La Taberna');
for (const count of [1,5]) {
  const u = start(tavern,1,count);
  until(()=>u.men.some(m=>m.indoors));
  const dest = {x:tavern.doorX, z:tavern.doorZ - 10};
  orderMove(u,dest.x,dest.z);
  until(()=>outside(u));
  until(()=>Math.hypot(u.cx-dest.x,u.cz-dest.z) < 3.5);
  assert(!u.loot && !tavern.taken);
}
{
  const u = start(tavern);
  until(()=>u.men.filter(m=>m.indoors).length === 4);
  orderHalt(u);
  const progress = tavern.prog;
  until(()=>outside(u));
  assert.equal(tavern.prog,progress);
  orderRaid(u,tavern);
  until(()=>tavern.taken && outside(u),40);
  assert.equal(u.loot,tavern.loot);
}
{
  const u = start(tavern,2);
  until(()=>W.units.every(s=>s.men.some(m=>m.indoors)));
  until(()=>tavern.taken && W.units.every(outside),40);
  assert.equal(u.loot + W.units[1].loot,tavern.loot);
  assert.equal(W.events.filter(e=>e.kind === 'looted').length,1);
}
{
  const u = start(tavern);
  const pile = { pile:true, doorX:u.x, doorZ:u.z, search:4, loot:123 };
  W.piles.push(pile);
  orderRaid(u,pile);
  until(()=>pile.taken);
  assert.equal(u.loot,123);
  assert(!W.piles.length && outside(u));
}
console.log('Interrupts, solo exit, shared door, restart and dropped loot passed.');
