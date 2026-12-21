import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({ configFile:false, server:{ middlewareMode:true, hmr:false },
  optimizeDeps:{ noDiscovery:true }, appType:'custom' });
try {
  const { palette, flushLook } = await server.ssrLoadModule('/src/land/palette.ts');
  let calls = 0;
  const sample = async () => new Float32Array([++calls]);
  const a = palette('crew','layout',sample), b = palette('crew','layout',sample);
  assert.equal(await a, await b);
  assert.equal(calls, 1);
  assert.notEqual(await palette('crew','new',sample), await a);
  await assert.rejects(palette('other','new',async () => { throw Error('failed'); }));
  assert.equal((await palette('other','new',sample))[0], 3);
  const uploads = [], visibility = [];
  const cr = { n:0, mesh:{
    setEnabled(v) { visibility.push(v); },
    thinInstanceBufferUpdated(kind) { uploads.push(kind); },
    thinInstancePartialBufferUpdate(kind,n,offset) {
      assert.equal(kind,'bakedVertexAnimationSettingsInstanced');
      assert.equal(offset,0); uploads.push(n);
    }
  }};
  for (const n of [0,0,3,2,0,0,1]) { cr.n = n; flushLook(cr); assert.equal(cr.n,0); }
  assert.deepEqual(uploads,['matrix',3,'matrix',2,'matrix',1]);
  assert.deepEqual(visibility,[false,true,false,true]);
  console.log('Shared bake, invalidation, retry and crowd uploads passed');
} finally { await server.close(); }
