import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { Observable } from '@babylonjs/core/Misc/observable.js';
const server = await createServer({ configFile:false, server:{ middlewareMode:true, hmr:false },
  optimizeDeps:{ noDiscovery:true }, appType:'custom' });
try {
  const { waitForRaid } = await server.ssrLoadModule('/src/land/ready.ts');
  const scene = { onReadyObservable:new Observable(), onAfterRenderObservable:new Observable() };
  const ready = () => scene.onReadyObservable.notifyObservers(scene);
  const frame = () => scene.onAfterRenderObservable.notifyObservers(scene);
  let reveals = 0;
  const begin = () => waitForRaid(scene, () => reveals++);
  begin()(); ready(); frame();
  const cancel = begin(); ready(); frame(); cancel(); frame(); frame();
  assert.equal(reveals,0);
  begin(); frame(); ready(); frame(); frame();
  assert.equal(reveals,0);
  frame(); frame();
  assert.equal(reveals,1);
  const real = globalThis.setTimeout;
  let expire;
  try {
    globalThis.setTimeout = fn => { expire = fn; return 0; };
    begin();
  } finally { globalThis.setTimeout = real; }
  expire(); expire(); ready(); frame();
  assert.equal(reveals,2);
  for (const obs of Object.values(scene)) assert(!obs.hasObservers());
  console.log('Early exit, restart, reveal and timeout passed');
} finally { await server.close(); }
