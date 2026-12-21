// npm run lab:build && node tools/lab/timing.mjs
import assert from 'node:assert/strict';
process.env.LAB_Q = '?webgl&sloop&day';
await import('./env.mjs');
await import('./dist/main.js');
const g = globalThis.__game;
const close = (x, y) => assert.ok(Math.abs(x-y) < 1e-8, x+' vs '+y);
for (const fps of [10, 15, 20, 30, 60, 120, 144]) {
  let elapsed = 0, draws = 0;
  for (let i=0;i<fps;i++) g.advanceFrame(1/fps, (dt, visual) => {
    assert.ok(dt > 0 && dt <= .05);
    elapsed += dt;
    if (visual !== null) { draws++; close(visual, 1/fps); }
  });
  close(elapsed, 1);
  assert.equal(draws, fps);
}
for (const dt of [0, -1, NaN, Infinity]) assert.equal(g.advanceFrame(dt, assert.fail), 0);
g.restart();
const before = g.BATTLE_TIME(), rig = g.P.flag, set = rig.set;
let updates = 0, steps = 0;
rig.set = (...args) => { updates++; return set(...args); };
g.advanceFrame(3, (dt, visual) => { steps++; g.tick(dt, visual); });
close(g.BATTLE_TIME()-before,.15);
assert.equal(steps,3);
assert.equal(updates,1);
g.boardTest();
g.advanceFrame(.09,g.tick);
assert.ok(g.board && g.board.phase === 'fight');
console.log('Frame pacing and bounded catch-up passed');
process.exit(0);
