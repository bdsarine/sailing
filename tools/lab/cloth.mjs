// Run after lab:build. The sum a sail is shaped by, as script has it (src/game/cloth.ts at): what the graphics card draws is the same sum in its own words.
import assert from 'node:assert/strict';
process.env.LAB_Q = '?webgl&sloop&day';
await import('./env.mjs');
const {ships} = await import('./dist/main.js');
const {P} = ships, V = globalThis.__game.B.Vector3, o = new V(), near = (p, x, y, z, e = 1e-4) => assert.ok(Math.hypot(p.x - x, p.y - y, p.z - z) < e, `${p} is not at ${x}, ${y}, ${z}`);
const corners = [new V(0,0,0), new V(5,0,0), new V(0,7,0), new V(4,7,0)], fwd = new V(0,0,1);
for (const sail of P.sm.torn.sails) {
  sail.parent = P.root;
  for (let i = 1; i <= 90; i++) sail.set(...corners, fwd, 1.2, .3, i / 60);
  // made fast at its head and its lower corners; the wind fills it between them; no point of it is anywhere impossible
  near(sail.at(0,0,o), 0,0,0, .2); near(sail.at(1,0,o), 5,0,0, .2);
  assert.ok(sail.at(.5,.45,o).z > .8, 'it does not draw');
  for (let u = 0; u <= 1; u += .125) for (let v = 0; v <= 1; v += .125) { sail.at(u,v,o); assert.ok([o.x,o.y,o.z].every(Number.isFinite)); assert.ok(o.z > -1 && o.z < 6 && o.y > -.5 && o.y < 7.6); }
  // clewed up, its clews have come toward the yard; furled, it is a roll along it
  const clew = [new V(), new V()];
  sail.furl(...corners, fwd, fwd, 1, .5, 0, clew); assert.ok(clew[0].y > 1 && clew[1].y > 1);
  sail.furl(...corners, fwd, fwd, 0, 0, 0, clew);
  for (let u = .1; u < 1; u += .2) for (let v = 0; v <= 1; v += .25) assert.ok(sail.at(u,v,o).y > 6, 'not furled');
  // taken from her, and given back
  sail.take(true); assert.ok(!sail.shown); sail.take(false); assert.ok(sail.shown);
}
// things that are thrown: each is written down once, the oldest making room
const {flung, burst} = await globalThis.__game.fx, ps = flung('flung-test', 4, {minSize: 1, maxSize: 1, minLifeTime: 1, maxLifeTime: 1, gravity: new V(0,-9.8,0)});
const last = burst(ps, new V(1,2,3), 3, i => new V(i,0,0), 1, 0, 2); assert.equal(ps.getActiveCount(), 3); assert.deepEqual([ps.D[0], ps.D[1], ps.D[2], ps.D[8]], [1,2,3,2]); last.s = .5; assert.equal(ps.D[2*16+8], 1);
burst(ps, new V(9,0,0), 2, () => new V()); assert.equal(ps.D[0], 9); assert.equal(ps.getActiveCount(), 4); ps.q.clear(); assert.equal(ps.getActiveCount(), 0);
console.log('Cloth and thrown things passed');
process.exit(0);
