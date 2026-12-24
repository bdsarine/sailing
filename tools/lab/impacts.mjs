// npm run lab:build && node tools/lab/impacts.mjs
// Every kind of hit, on every class of ship and on the water: none may fail, put a piece nowhere, pile up, or throw the battle's dice.
import assert from 'node:assert/strict';
process.env.LAB_Q = '?webgl&ship=' + (process.argv[2] || 'manofwar') + '&day';
await import('./env.mjs');
const print = console.log; console.log = console.info = console.warn = () => {};
await import('./dist/main.js');
const g = globalThis.__game, V = g.B.Vector3, { IMPACT } = await g.impact, { DEBRIS } = await g.debris, { rand, own, seedHits } = await g.fx;
seedHits(7); const roll = (a, b) => own(() => a + (b - a) * rand());
const battle = Math.random; let taken = 0; Math.random = () => { taken++; return battle(); };
let most = 0, hits = 0;
const look = () => { let n = 0; for (const m of DEBRIS.meshes) { n += m.isVisible ? m.thinInstanceCount : 0; const a = m._thinInstanceDataStorage?.matrixData; if (a) for (let i = 0; i < m.thinInstanceCount * 16; i++) assert.ok(Number.isFinite(a[i]), m.name + ' has a piece nowhere'); } most = Math.max(most, n); };
for (const s of g.SHIPS.slice(0, 7)) { const C = s.C, [lo, hi] = C.HULL_BOX;
  for (let i = 0; i < 400; i++) { hits++;
    const end = i % 9 === 0, side = i & 1 ? 1 : -1, lp = end ? new V(roll(-1, 1), roll(.2, hi.y), i % 2 ? lo.z : hi.z) : new V(side * hi.x, roll(-.4, hi.y), roll(lo.z, hi.z));
    const d = end ? new V(roll(-.2, .2), -.05, i % 2 ? 1 : -1) : new V(-side, roll(-.3, .05), roll(-2.5, 2.5)), v = V.TransformNormal(d.normalize(), s.root.getWorldMatrix()).scale(roll(60, 440));
    IMPACT.hull(s, lp, v, ['round', 'round', 'round', 'chain', 'grape', 'double'][i % 6], [undefined, 4, 9, 32][i % 4], roll(1, 70));
    if (i % 3 === 0) IMPACT.rig(s, new V(roll(-6, 6), roll(4, 20), roll(-10, 12)), new V(roll(-1, 1), roll(-.2, .2), roll(-1, 1)).normalize(), v, ['round', 'chain', 'grape'][i % 9 / 3], 6);
    if (i % 2 === 0) IMPACT.water(new V(roll(-90, 90), 0, roll(-90, 90)), v, ['plunge', 'skip', 'grape', 'plop'][i / 2 % 4], 9);
    if (i % 5 === 0) { IMPACT.step(1 / 30); look(); } } }
assert.equal(taken, 0, 'a hit threw the battle\'s dice ' + taken + ' times');
for (let i = 0; i < 40 * 30; i++) { IMPACT.step(1 / 30); if (i % 30 === 0) look(); }
assert.ok(DEBRIS.meshes.every(m => !m.isVisible), 'something is still lying about after 40 s');
print(`${hits} hits: all kinds pass, at most ${most} pieces at once, all gone after 40 s, no battle dice thrown`);
process.exit(0);
