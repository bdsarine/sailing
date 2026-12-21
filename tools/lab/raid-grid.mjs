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
  const { navFields } = await server.ssrLoadModule('/src/land/nav.ts');
  for (const n of [320, 520]) {
    const worker = new Worker(`
      const { parentPort } = require('node:worker_threads');
      global.self = { postMessage: (data, options) => parentPort.postMessage(data, options.transfer) };
      import('./dist/assets/${file}').then(() => self.onmessage({ data: ${n} }));
    `, { eval:true });
    try {
      const [{ grid, fields }] = await once(worker, 'message');
      const start = performance.now(), direct = raidGrid(n);
      console.log(n, 'direct mesh generation ms', Math.round(performance.now() - start));
      for (const [key, value] of Object.entries({ ...direct, ...navFields() })) {
        const actual = grid[key] ?? fields[key];
        assert(Buffer.from(value.buffer).equals(Buffer.from(actual.buffer)), key);
      }
      assert.equal(grid.indices.length, n * n * 6);
      assert(grid.nm.every(Number.isFinite));
    } finally { await worker.terminate(); }
  }
} finally { await server.close(); }
