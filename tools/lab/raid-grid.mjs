// Run after npm run build. Compare the shipped worker with the direct-start path.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { createServer } from 'vite';
const file = readdirSync('dist/assets').find(name => /^raid\.worker-.*\.js$/.test(name));
assert(file, 'Build the game first');
const server = await createServer({ configFile:false, server:{ middlewareMode:true, hmr:false },
  optimizeDeps:{ noDiscovery:true }, appType:'custom' });
try {
  const { raidGrid } = await server.ssrLoadModule('/src/land/kit/grid.ts');
  const { navFields, addSolids } = await server.ssrLoadModule('/src/land/nav.ts');
  const map = await server.ssrLoadModule('/src/land/terrain.ts');
  const { coastPixels } = await server.ssrLoadModule('/src/land/kit/coastData.ts');
  const { townData } = await server.ssrLoadModule('/src/land/kit/townData.ts');
  const townStart = performance.now(), directTown = townData(map);
  console.log('direct town ms', Math.round(performance.now()-townStart));
  addSolids(directTown.solids);
  for (const n of [320, 520]) {
    const worker = new Worker(`
      const { parentPort } = require('node:worker_threads');
      global.self = { postMessage: (data, options) => parentPort.postMessage(data, options.transfer) };
      import('./dist/assets/${file}').then(() => self.onmessage({ data: ${n} }));
    `, { eval:true });
    try {
      const [{ grid, fields, town, pixels }] = await once(worker, 'message');
      const start = performance.now(), direct = raidGrid(n);
      console.log(n, 'direct mesh generation ms', Math.round(performance.now() - start));
      for (const [key, value] of Object.entries({ ...direct, ...navFields() })) {
        const actual = grid[key] ?? fields[key];
        assert(Buffer.from(value.buffer).equals(Buffer.from(actual.buffer)), key);
      }
      for (const [name, { d }] of Object.entries(coastPixels())) assert(Buffer.from(d.buffer).equals(Buffer.from(pixels[name].d.buffer)), name);
      for (const [name, batch] of Object.entries(directTown.batches)) {
        for (const [key, value] of Object.entries(batch)) {
          assert(Buffer.from(value.buffer).equals(Buffer.from(town.batches[name][key].buffer)), name + key);
        }
      }
      assert(town.flags.length && town.flags.every(flag => map.FORTS[flag.f]));
      assert(town.posts.length && town.posts.every(post => map.FORTS[post.fort]));
      assert.equal(grid.indices.length, n * n * 6);
      assert(grid.nm.every(Number.isFinite));
    } finally { await worker.terminate(); }
  }
} finally { await server.close(); }
