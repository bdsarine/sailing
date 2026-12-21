// Hardware-independent workload, host-dependent timings. Never report these as browser FPS.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

if (!process.argv[2]) {
  const results = ['sloop', 'sloop&fleet'].map(query => {
    const run = spawnSync(process.execPath, [process.argv[1], query], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout);
  });
  console.log(JSON.stringify(results, null, 2));
} else {
  process.env.LAB_Q = '?webgl&benchmark&quality=high&day&' + process.argv[2];
  await import('./env.mjs');
  const print = console.log;
  console.log = console.info = console.warn = () => {};
  await import('./dist/main.js');
  const g = globalThis.__game;
  g.resetSeed();
  g.restart();
  const ships = g.SHIPS.filter(s => !s.gone).length;
  assert.equal(ships, process.argv[2].includes('fleet') ? 10 : 4);
  const dt = 1 / 60;
  for (let i = 0; i < 100; i++) g.tick(dt);
  const times = [], n = 400, t0 = g.BATTLE_TIME();
  globalThis.__tprof = {};
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    g.tick(dt);
    times.push(performance.now() - start);
  }
  assert.ok(Math.abs(g.BATTLE_TIME() - t0 - n * dt) < 1e-8);
  times.sort((a, b) => a - b);
  const systems = Object.fromEntries(Object.entries(globalThis.__tprof).map(([k, v]) => [k, v / n]));
  print(JSON.stringify({ renderer: 'NullEngine', ships, n, medianMs: times[199], p95Ms: times[379],
    p99Ms: times[395], maxMs: times.at(-1), meanMsBySystem: systems }));
  process.exit(0);
}
