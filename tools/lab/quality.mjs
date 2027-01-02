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
    run(40, 4); resetWatch(); // a scene change
    run(40, 4); watchFrame(2500);
    document.hidden = true; run(40, 20); document.hidden = false;
    assert.deepEqual(changes, []);
    // a slow frame the picture has no part in (or a phone saving its battery, which shows 30 a second whatever it draws): one cut, seen to
    // be no help, and put back
    run(33.4, 60); assert.deepEqual(changes, [1.2, 1]); changes.length = 0;
    // a hitch now and then is no reason to cut
    Q.set(2); for (let i = 0; i < 60; i++) { run(16.7, 1); watchFrame(200); } assert.deepEqual(changes, []);
    // a cut that was no help at sea does not stop one that is wanted ashore, but does within the same scene
    Q.set(2); changes.length = 0; run(50, 30); assert.deepEqual(changes, [1.2, 1]); run(60, 30); assert.deepEqual(changes, [1.2, 1]);
    newScene(); run(60, 6); assert.deepEqual(changes, [1.2, 1, 1.2]); Q.set(2); changes.length = 0;
    // a picture that is too much: every cut helps, and it goes on until the frames come fast enough, or there is no more to cut
    const melt = (start, k) => { const at = () => Q.name + engine.scale; let ms = start, last = at(); changes.length = 0; for (let t = 0; t < 90; t += ms / 1000) { watchFrame(ms); if (at() !== last) { last = at(); ms *= k; } } return ms; };
    Q.set(2); melt(120, .85); assert.deepEqual(changes, [1.2, 1.44, 1.5, 1.8, 2.1, 2.4]);
    assert.equal(localStorage.getItem('sailing.quality'), '2'); assert.equal(localStorage.getItem('sailing.sharp'), '0.3');
    for (const shadow of shadows) assert.deepEqual(shadow, { mapSize: 512, numCascades: 2 });
    resetWatch(); update();
    assert.equal(engine.scale, 2.4);
    run(16, 10);
    assert.equal(engine.scale, 2.4);
    run(16, 70);
    assert.equal(engine.scale, 1.5);
    Q.set(2);
    for (const shadow of shadows) assert.deepEqual(shadow, { mapSize: 1024, numCascades: 3 });
    // a screen with two dots to a pixel keeps its preset: sharpness alone brings it back to speed
    globalThis.devicePixelRatio = 2; update(); assert.equal(engine.scale, .5);
    const at = melt(29, .78); assert.deepEqual(changes, [.6, .7]); assert.ok(at < 20.5); assert.equal(Q.name, 'High');
    // a phone saving its battery shows 30 a second at the most: what was given up comes back, since it makes no difference there
    changes.length = 0; run(33.4, 150); assert.deepEqual(changes, [.8, .7, .6, .5]);
    Q.set(2); changes.length = 0;
    // between 40 and 60 frames a second with nothing left to give in sharpness, the preset stays
    run(16.7, 5); run(19, 40); assert.deepEqual(changes, []);
    globalThis.devicePixelRatio = 1; update(); globalThis.devicePixelRatio = 3;
    assert.ok(update()); assert.equal(engine.scale, .5);
    assert.equal(update(), false);
    Q.set(1); assert.equal(localStorage.getItem('sailing.quality'), '1');
  }
  // where a frame can be timed: late frames alone are no reason to cut, and what was given up comes back
  if (!Q.locked) {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'iPhone', platform: 'iPhone', maxTouchPoints: 5 }, configurable: true });
    localStorage.removeItem('sailing.quality'); localStorage.removeItem('sailing.sharp'); devicePixelRatio = 3; server.moduleGraph.invalidateAll();
    const M = await server.ssrLoadModule('/src/render/quality.ts'), q = M.Q, begin = [], end = [], real = performance.now; let now = 0, cost = 12, comes = 33.4;
    performance.now = () => now;
    try {
      M.bindClock({ _gl: { readPixels() {} }, onBeginFrameObservable: { add: f => begin.push(f) }, onEndFrameObservable: { add: f => end.push(f) } });
      const play = s => { for (let t = 0; t < s; t += comes / 1000) { for (const f of begin) f(); now += cost; for (const f of end) f(); M.watchFrame(comes); } };
      assert.equal(q.name, 'High'); assert.equal(q.land.name, 'Low'); assert.equal(q.made.name, 'Low');
      play(120); comes = 50; play(60); assert.equal(q.name + q.scale, 'High1');   // late, but not for want of speed
      const heavy = () => 30 + 8 * q.level + 60 / q.scale ** 2; for (let i = 0; i < 400; i++) { comes = cost = heavy(); play(.5); } assert.equal(q.name, 'Low');   // too much for it, and each cut helps
      comes = 16.7; cost = 8; play(400); assert.equal(q.name + q.scale, 'High1');  // and over
      M.newScene(true); assert.equal(q.name + q.scale, 'Low1.1'); assert.equal(q.sea.name, 'High');   // the raid has its own
      q.set(1); assert.equal(localStorage.getItem('sailing.quality.land'), '1'); assert.equal(localStorage.getItem('sailing.quality'), null);
      M.newScene(); assert.equal(q.name, 'High');
    } finally { performance.now = real; }
  }
  console.log(Q.locked ? 'Locked benchmark passed' : 'Adaptive quality passed', changes);
} finally {
  await server.close();
}
