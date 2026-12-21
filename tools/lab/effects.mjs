// npm run lab:build && node tools/lab/effects.mjs
import assert from 'node:assert/strict';
process.env.LAB_Q = '?webgl&sloop&night';
await import('./env.mjs');
await import('./dist/main.js');
const g = globalThis.__game, {fx, burst} = await g.fx, V = g.B.Vector3;
const ps = fx('queue-test', 3, {});
const send = (x, n) => burst(ps, new V(x,0,0), n, i => new V(i,1,0), .5, .2);
const take = () => {
  const p = {direction: V.Zero()}, at = V.Zero();
  ps.startPositionFunction(null, at, p);
  assert.equal(p._a, .5);
  assert.equal(p._age0, .2);
  return [at.x, p.direction.x];
};
send(5,2); send(8,1000);
assert.equal(ps.manualEmitCount,3);
assert.deepEqual([take(), take(), take()], [[5,0],[5,1],[8,0]]);
assert.equal(ps.q.take(), undefined);
ps.manualEmitCount = 0;
send(1,3);
take();
ps.manualEmitCount = 0; // renderer accepted only part of a burst
send(9,1);
assert.deepEqual(take(), [9,0]);
assert.equal(ps.q.take(), undefined);
ps.manualEmitCount = 0;
send(10,1);
g.restart();
assert.equal(ps.q.take(), undefined);
assert.equal(ps.manualEmitCount,0);
assert.ok(g.fire(g.P,1));
for (let i=0;i<30;i++) g.sim(.05);
console.log('Burst capacity, order, saturation, restart and night broadside passed');
process.exit(0);
