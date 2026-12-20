// @ts-nocheck
// Entry to the raid ashore: switches the page from the naval game to the town and back.
import { engine } from '../game/core';
import { mode, setMode } from '../game/game';
import * as SIM from './sim';
import { W, step, setupRaid } from './sim';
import { navWarm } from './nav';
import { initView } from './view';
import { watchFrame, resetWatch } from '../render/quality';
import { mount, unmount, frame, ui } from './ui';

let looping = false;
export function start() {
  const V = initView(), { scene, build, sync } = V;
  (window as any).__land = { V, W, SIM };   // for headless looks and tests (tools/map/shoot.cjs)
  setupRaid(); navWarm(); build(); resetWatch();
  document.body.classList.add('on-land'); setMode('land');
  mount({ exit, again: start });
  if (!looping) { looping = true;
    scene.onBeforeRenderObservable.add(() => {
      const real = Math.min(.05, engine.getDeltaTime() / 1000), dt = ui.paused() ? 0 : real * ui.speed();
      // the simulation in steps of at most 1/20 s
      let left = dt; while (left > 1e-4) { const h = Math.min(.05, left); step(h); left -= h; }
      sync(dt); frame(real); W.events.length = 0; watchFrame(engine.getDeltaTime(), real); });
    engine.runRenderLoop(() => { if (mode === 'land') scene.render(); }); }
}
function exit() { document.body.classList.remove('on-land'); unmount(); setMode('chart'); }
