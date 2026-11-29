// @ts-nocheck
import * as B from '@babylonjs/core';
import { WavesGenerator } from '../src/render/fft/wavesGenerator';
import { WavesSettings } from '../src/render/fft/wavesSettings';
const out = (s) => { document.getElementById('o').textContent += s + '\n'; console.log(s); };
const engine = new B.WebGPUEngine(document.getElementById('c')); await engine.initAsync();
const scene = new B.Scene(engine); new B.FreeCamera('c', new B.Vector3(0, 5, -10), scene);
const st = new WavesSettings(); st.depth = 500; Object.assign(st.local, { windSpeed: 8.5, windDirection: 0 });
const gen = new WavesGenerator(64, st, scene, { setTexture() {} }, null);
let f = 0;
engine.runRenderLoop(() => { if (f < 30) gen.initializeCascades(); gen.update(f * .1); scene.render(); f++; if (f % 10 === 0) out('frame ' + f); });
const stat = async (name, tx) => { const a = await Promise.race([tx.readPixels(), new Promise(r => setTimeout(() => r(null), 8000))]); if (!a) { out(name + ' timeout'); return; }
  let s = 0, mx = 0; for (let i = 0; i < a.length; i++) { s += Math.abs(a[i]); mx = Math.max(mx, Math.abs(a[i])); } out(`${name} ${a.constructor.name} ${a.length} sum=${s.toFixed(4)} max=${mx.toFixed(4)}`); };
setTimeout(async () => { const c = gen.getCascade(0);
  await stat('h0', c._initialSpectrum.initialSpectrum); await stat('wavesData', c._initialSpectrum.wavesData); await stat('DyDxz', c._DyDxz);
  await stat('displacement', c.displacement); out('frames ' + f); out('DONE'); }, 6000);
