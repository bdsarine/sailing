// node tools/lab/quality.mjs — exercise the actual quality module without a GPU.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import './env.mjs';
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true }, appType: 'custom' });
try {
  const { Q, bindResolution, bindShadows, watchFrame, resetWatch, newScene } =
    await server.ssrLoadModule('/src/render/quality.ts');
  const changes = [];
  const engine = {
    scale: 1,
    getHardwareScalingLevel() { return this.scale; },
    setHardwareScalingLevel(value) { changes.push(value); this.scale = value; },
  };
  const update = bindResolution(engine);
  const run = (ms, seconds) => {
    for (let i = 0; i < seconds * 1000 / ms; i++) watchFrame(ms);
  };
  const shadows = [{}, {}];
  for (const generator of shadows) bindShadows({ onDisposeObservable: { add() {} } }, generator);
  if (Q.locked) {
    globalThis.devicePixelRatio = 2;
    update();
    run(40, 90); Q.set(0);
    assert.deepEqual(changes, []);
    assert.equal(Q.name, 'High');
    assert.equal(localStorage.getItem('sailing.quality'), null);
  } else {
    Q.set(2); update();
    run(40, 9); resetWatch(); // a scene change
    run(40, 9); watchFrame(1000);
    document.hidden = true; run(40, 20); document.hidden = false;
    assert.deepEqual(changes, []);
    // a phone saving its battery shows 30 frames a second, whatever it draws: nothing to cut
    run(33.4, 60); assert.deepEqual(changes, []);
    // a slow frame the picture has no part in: one cut, seen to be no help, and put back
    run(40, 80); assert.deepEqual(changes, [1.2, 1]); changes.length = 0;
    // a cut that was no help at sea does not stop one that is wanted ashore, but does within the same scene
    Q.set(2); changes.length = 0; run(50, 30); assert.deepEqual(changes, [1.2, 1]); run(60, 30); assert.deepEqual(changes, [1.2, 1]);
    newScene(); run(60, 12); assert.deepEqual(changes, [1.2, 1, 1.2]); Q.set(2); changes.length = 0;
    // a picture that is too much: every cut helps, and it goes on until the frames come fast enough, or there is no more to cut
    Q.set(2); let ms = 120, last = engine.scale; for (let t = 0; t < 120; t += ms / 1000) { watchFrame(ms); if (engine.scale !== last) { last = engine.scale; ms *= .85; } }
    assert.deepEqual(changes, [1.2, 1.5, 1.75, 2, 2.25]);
    assert.equal(localStorage.getItem('sailing.quality'), '2');
    for (const shadow of shadows) assert.deepEqual(shadow, { mapSize: 512, numCascades: 2 });
    resetWatch(); update();
    assert.equal(engine.scale, 2.25);
    run(16, 15);
    assert.equal(engine.scale, 2.25);
    run(16, 55);
    assert.equal(engine.scale, 1.5);
    Q.set(2);
    for (const shadow of shadows) assert.deepEqual(shadow, { mapSize: 1024, numCascades: 3 });
    run(25, 40);
    assert.equal(engine.scale, 1);
    globalThis.devicePixelRatio = 3;
    assert.ok(update()); assert.equal(engine.scale, .5);
    assert.equal(update(), false);
    Q.set(1); assert.equal(localStorage.getItem('sailing.quality'), '1');
  }
  console.log(Q.locked ? 'Locked benchmark passed' : 'Adaptive quality passed', changes);
} finally {
  await server.close();
}
