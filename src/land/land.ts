// @ts-nocheck
// Entry to the raid ashore: switches the page from the naval game to the town and back.
// start() opens the raid as it always has (the crews on the sand of the cove, the boats drawn up behind them).
// start({ sea: { port, ship, cls, crew, onReturn } }) opens it from a sea battle (game/port.ts): the sloop stands in to her anchorage
// off the cove with the landing party on deck and the boats towing astern (boats.ts startAboard), the camera comes in
// from the sea over her, and leaving the raid hands its result back to the battle (onReturn) instead of the chart.
import { engine } from '../game/core';
import { mode, setMode } from '../game/game';
import * as SIM from './sim';
import { W, step, setupRaid, sailAway, LANDING } from './sim';
import { startAboard } from './boats';
import { setRaidShip, landingSquads, RS } from './vessel';
import { navWarm } from './nav';
import { initView } from './view';
import { watchFrame, resetWatch } from '../render/quality';
import { mount, unmount, frame, ui } from './ui';

let looping = false, opts = {}, intro = null, active = false;   // active: the raid is on (its interface mounted)
export function start(o = {}) {
  opts = o || {}; const sea = opts.sea || null;
  // her class first (the view loads her model): the battle's own ship from the sea, the sloop from the chart
  setRaidShip(sea && sea.cls || 'sloop');
  const V = initView(), { scene, build, sync } = V;
  (window as any).__land = { V, W, SIM, introStep: dt => { if (intro) introCam(V.cam, dt); } };   // for headless looks and tests (tools/map/shoot.cjs)
  setupRaid(sea ? { squads: landingSquads(sea.crew) } : {}); if (sea) startAboard(); navWarm(); build(); resetWatch();
  document.body.classList.add('on-land'); setMode('land');
  mount({ exit, again: () => start(opts), sea });
  active = true;
  intro = sea ? { t: 0 } : null;
  // tell the battle once the town is on screen (its first frames can take a moment while shaders compile), so it can lift its curtain
  if (sea && sea.onReady) { let n = 0, done = false; const fire = () => { if (!done) { done = true; sea.onReady(); } };
    scene.executeWhenReady(() => { const ob = scene.onAfterRenderObservable.add(() => { if (++n >= 3) { scene.onAfterRenderObservable.remove(ob); fire(); } }); });
    setTimeout(fire, 12000); }
  if (!looping) { looping = true;
    scene.onBeforeRenderObservable.add(() => {
      if (!active) return;   // left: the town may still be drawn behind the fade back to sea, but nothing steps or updates
      const real = Math.min(.05, engine.getDeltaTime() / 1000), dt = ui.paused() ? 0 : real * ui.speed();
      // the simulation in steps of at most 1/20 s
      const metrics = import.meta.env.DEV && window.__bench, started = metrics && performance.now();
      let left = dt; while (left > 1e-4) { const h = Math.min(.05, left); step(h); left -= h; }
      if (metrics) metrics.step(started, dt);
      sync(dt); frame(real); if (intro) introCam(V.cam, real); W.events.length = 0; watchFrame(engine.getDeltaTime(), real); });
    engine.runRenderLoop(() => { if (mode === 'land') scene.render(); }); }
}
/** From the sea: the camera starts out over the water behind the sloop, looking in at the land, and comes in to frame her
 *  and the beach of the cove. Any camera move of the player's own ends it. */
function introCam(cam, dt) {
  const S = W.ship; if (!S) { intro = null; return; }
  if (!intro.t) { cam.target.set(S.x, 2, S.z); cam.alpha = -Math.PI / 2 - .25; cam.beta = 1.22; cam.radius = 420; }
  else if (Math.abs(cam.alpha - intro.mark[2]) > .02 || Math.abs(cam.radius - intro.mark[3]) > .5 || Math.hypot(cam.target.x - intro.mark[0], cam.target.z - intro.mark[1]) > .5) { intro = null; return; }   // the player took the camera
  intro.t += dt || 1e-3; const k = Math.min(1, dt * 1.1);
  const tx = S.x * .55 + LANDING.x * .45, tz = S.z * .55 + LANDING.z * .45;
  cam.target.x += (tx - cam.target.x) * k; cam.target.z += (tz - cam.target.z) * k; cam.target.y += (1 - cam.target.y) * k;
  cam.alpha += (-Math.PI / 2 + .35 - cam.alpha) * k; cam.beta += (1.02 - cam.beta) * k; cam.radius += (170 - cam.radius) * k;
  intro.mark = [cam.target.x, cam.target.z, cam.alpha, cam.radius];
  if (intro.t > 5) intro = null;
}
function exit() {
  const sea = opts.sea; intro = null; active = false;
  if (sea && !W.result) sailAway();   // leaving from the sea: whoever is at the boats comes off, anyone else is left
  document.body.classList.remove('on-land'); unmount();
  if (sea) { const r = W.result; opts = {}; if (sea.onReturn) sea.onReturn(r); return; }
  setMode('chart');
}
