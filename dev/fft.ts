// @ts-nocheck
// The sea's waves worked out both ways, in one pass (src/render/fft/onepass.ts) and one butterfly step at a time, from the same
// noise at the same times: prints how far apart they are and how long each takes. ?fft=64|128|256
import * as B from '@babylonjs/core';
import { WavesGenerator } from '../src/render/fft/wavesGenerator';
import { WavesSettings } from '../src/render/fft/wavesSettings';
const out = (s) => { document.getElementById('o').textContent += s + '\n'; console.log(s); };
const engine = new B.WebGPUEngine(document.getElementById('c')); await engine.initAsync();
engine._device.addEventListener('uncapturederror', e => out('GPU: ' + e.error.message.slice(0, 500)));
const scene = new B.Scene(engine), N = +(new URLSearchParams(location.search).get('fft') || 256), done = () => engine._device.queue.onSubmittedWorkDone();
const make = steps => { let s = 7; const was = Math.random; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); const st = new WavesSettings(); st.depth = 500; Object.assign(st.local, { windSpeed: 8.5, windDirection: 30 });
  const g = new WavesGenerator(N, st, scene, { setTexture() {} }, null, steps); Math.random = was; return g; };
const one = make(false), steps = make(true); engine.getDeltaTime = () => 1000 / 60;
const wait = ms => new Promise(r => setTimeout(r, ms));
for (let k = 0; k < 12; k++) { for (const g of [one, steps]) { g.initializeCascades(); g.update(0); } engine.flushFramebuffer(); await done(); await wait(60); }
out('in one pass: ' + !!one._one?.ready);
// the folding remembers what it was, so start both from the same: until then one of them may have had to wait for its programs
for (let k = 0; k < 90; k++) { for (const g of [one, steps]) g.update(3 + k / 60); engine.flushFramebuffer(); if (k % 15 === 14) await done(); }
let bad = 0;
for (let i = 0; i < 3; i++) for (const name of ['displacement', 'derivatives', 'turbulence']) for (const level of name === 'displacement' ? [0] : [0, 1, 3, 5]) {
  const [a, b] = await Promise.all([one, steps].map(g => g.getCascade(i)[name].readPixels(0, level))); let worst = 0, big = 0; const H = v => a instanceof Uint16Array ? B.FromHalfFloat(v) : v;
  for (let k = 0; k < a.length; k++) { const x = H(a[k]), y = H(b[k]); big = Math.max(big, Math.abs(y)); worst = Math.max(worst, Math.abs(x - y)); } if (!(worst <= big * .004) || !big) bad++;
  out(`${name} ${i} level ${level}: largest ${big.toPrecision(4)}, farthest apart ${worst.toPrecision(3)}`); }
for (const [n, g] of [['one pass', one], ['step by step', steps], ['one pass', one], ['step by step', steps]]) { await done(); let cpu = 0; const t = performance.now(); for (let k = 0; k < 20; k++) { const c = performance.now(); g.update(9 + k / 60); engine.flushFramebuffer(); cpu += performance.now() - c; } await done(); out(`${n}: ${((performance.now() - t) / 20).toFixed(2)} ms a frame, page's own share ${(cpu / 20).toFixed(2)}`); }
out(bad ? `DIFFERENT in ${bad}` : 'THE SAME'); window.__done = true;
