// @ts-nocheck
// Entry to the raid ashore: switches the page from the naval game to the town and back.
// start() opens the raid as it always has (the crews on the sand of the cove, the boats drawn up behind them).
// start({ sea: { port, ship, cls, crew, onReturn } }) opens it from a sea battle (game/port.ts): the sloop stands in to her anchorage
// off the cove with the landing party on deck and the boats towing astern (boats.ts startAboard), the camera comes in
// from the sea over her, and leaving the raid hands its result back to the battle (onReturn) instead of the chart.
import { advanceFrame } from '../sim/frame';
import { engine } from '../game/core';
import { mode, setMode } from '../game/game';
import * as SIM from './sim';
import { W, step, setupRaid, sailAway, LANDING } from './sim';
import { startAboard } from './boats';
import { setRaidShip, landingSquads, RS } from './vessel';
import { waitForRaid } from './ready';
import { navWarm } from './nav';
import { initView, RAID_CAM } from './view';
import { resetWatch } from '../render/quality';
import { mount, unmount, frame, ui } from './ui';

let looping = false, opts = {}, intro = null, active = false;   // active: the raid is on (its interface mounted)
export function start(o = {}) {
  cancelReady();
  opts = o || {}; const sea = opts.sea || null;
  // her class first (the view loads her model): the battle's own ship from the sea, the sloop from the chart
  setRaidShip(sea && sea.cls || 'sloop');
  const V = initView(), { scene, build, sync } = V;
  V.loadShip();   // (before the crew are set out along her deck)
  (window as any).__land = { V, W, SIM, introStep: dt => { if (intro) introCam(V.cam, dt); } };   // for headless looks and tests (tools/map/shoot.cjs)
  setupRaid(sea ? { squads: landingSquads(sea.crew) } : {}); if (sea) startAboard(); navWarm(); build(); resetWatch();
  document.body.classList.add('on-land'); setMode('land');
  mount({ exit, again: () => start(opts), sea });
  active = true;
  intro = sea ? { t: 0 } : null;
  // the shot in from the sea starts lower than the player's camera may go (a look in at the land over the sloop);
  // afterwards the tilt limit eases back to the player's range (below), so the view never jumps
  V.cam.upperBetaLimit = intro ? Math.max(RAID_CAM.betaMax, 1.22) : RAID_CAM.betaMax;
  // tell the battle once the town is on screen (its first frames can take a moment while shaders compile), so it can lift its curtain
  cancelReady = sea?.onReady ? waitForRaid(scene, sea.onReady) : () => {};
  if (!looping) { looping = true;
    scene.onBeforeRenderObservable.add(() => {
      if (!active) return;   // left: the town may still be drawn behind the fade back to sea, but nothing steps or updates
      const real = Math.min(.05, engine.getDeltaTime() / 1000), dt = ui.paused() ? 0 : real * ui.speed();
      if (document.hidden) return;
      const metrics = import.meta.env.DEV && window.__bench, started = metrics && performance.now();
      const elapsed = advanceFrame(ui.paused() ? 0 : engine.getDeltaTime() * .001 * ui.speed(), step);
      if (metrics) metrics.step(started, elapsed);
      sync(dt); frame(real); if (intro) introCam(V.cam, real); else settleTilt(V.cam, real); W.events.length = 0; });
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
/** After the shot in from the sea: bring the tilt limit (and with it the camera) back up to the player's range, gently. */
function settleTilt(cam, dt) {
  if (cam.upperBetaLimit > RAID_CAM.betaMax) cam.upperBetaLimit = Math.max(RAID_CAM.betaMax, Math.min(cam.upperBetaLimit, cam.beta) - dt * .25);
}
function exit() {
  const sea = opts.sea; intro = null; active = false;
  if (sea && !W.result) sailAway();   // leaving from the sea: whoever is at the boats comes off, anyone else is left
  cancelReady();
  document.body.classList.remove('on-land'); unmount();
  if (sea) { const r = W.result; opts = {}; if (sea.onReturn) sea.onReturn(r); return; }
  setMode('chart');
}
let cancelReady = () => {};
