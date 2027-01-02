// @ts-nocheck
// Entry to the raid ashore: switches the page from the naval game to the town and back.
// start() opens the raid as it always has (the crews on the sand of the cove, the boats drawn up behind them).
// start({ sea }) opens it from a sea battle (game/port.ts), whose last picture is held over the game meanwhile: the
// ship is where she was there, under the same sky, seen from the same place through the same lens, and that picture
// dissolves into this one once the town is ready to draw. She stands in to her anchorage with the landing party on
// deck and the boats towing astern (boats.ts startAboard), the camera with her until the player takes it. Leaving, the
// camera goes back to her and hands its place over to the battle in the same way (sea.leave).
import { advanceFrame } from '../sim/frame';
import { engine } from '../game/core';
import { mode, setMode } from '../game/game';
import { P } from '../game/ship';
import { mend } from '../game/falling';
import * as SIM from './sim';
import { W, step, setupRaid, sailAway, LANDING } from './sim';
import { startAboard } from './boats';
import { setRaidShip, landingSquads, RS } from './vessel';
import { waitForRaid } from './ready';
import { navWarm } from './nav';
import { initView, RAID_CAM, HELM_CAM, V as V_ } from './view';
import { Q, resetWatch } from '../render/quality';
import { mount, unmount, frame, ui, landSay } from './ui';
import { hold } from '../game/passage';
import { AHEAD, madeAlready } from './ahead';
import { BOUNDS } from './terrain';

let looping = false, opts = {}, active = false, held = false;   // active: the raid is on (its interface mounted); held: not on screen yet
const ease = x => x * x * (3 - 2 * x); let FOV = .8;   // (the raid's lens: across the picture on an upright phone, from the sea, as the battle's is; else up and down it)
export function start(o = {}) {
  cancelReady();
  opts = o || {}; const sea = opts.sea || null;
  // her class first (the view loads her model): the battle's own ship from the sea, the sloop from the chart
  const quick = AHEAD.ready;   // (all made while she sailed in: land/ahead.ts)
  const T = [], mark = import.meta.env.DEV ? n => T.push([n, Math.round(performance.now())]) : () => {}; mark('start'); (window as any).__starts = T;
  setRaidShip(sea && sea.cls || 'sloop');
  const V = initView(), { scene, build, sync, cam } = V;
  V.day.adapt = sea ? 0 : 1; V.day.begin(sea ? sea.turn ?? null : null, sea?.origin);   // the light and the weather out there, or the raid's own morning
  if (!sea) mend(P); V.loadShip(); mark('ship'); if (!sea) V.guns.her.wounds?.mend();   // (before the crew are set out along her deck; sound, unless she comes from a battle)
  (window as any).__land = { V, W, SIM, opts, leave: () => exit() };   // for headless looks and tests (tools/map/shoot.cjs)
  setupRaid(sea ? { squads: landingSquads(sea.crew) } : {}); if (sea) startAboard({ ...sea.at, helm: sea.helm }); navWarm(); build(); resetWatch(); mark('build');
  if (sea) { W.ship.black = !!sea.black; if (sea.hull != null) W.ship.hull = sea.hull; if (sea.load) W.ship.load = [...sea.load]; }
  document.body.classList.add('on-land'); document.body.classList.toggle('from-sea', !!sea); setMode('land');
  mount({ exit, again: () => start(opts), sea, speed: ui => { if (held || leaving) return;
    import('../render/speedtest').then(m => m.showSpeedTest({ engine, scene, Q, pipe: V.pipe, ships: [], sea: [], hold: on => ui.pause(on) })); } }); mark('mount');
  if (sea?.at?.roll) V.rideFrom(sea.at.roll);
  V.off.begin(sea); if (sea?.helm) V.gunnery.begin(sea);  sea?.say?.(landSay); mark('off');
  madeAlready(); active = true; held = !!sea; V.shot = null; V.room = sea ? BOUNDS.z0 - 420 : null;   // (how far out over the sea the camera may go)
  const R = sea?.helm ? helmCam() : RAID_CAM; Object.assign(cam, { lowerBetaLimit: R.betaMin, upperBetaLimit: R.betaMax, lowerRadiusLimit: R.rMin, upperRadiusLimit: R.rMax }); lens();
  if (sea) { // the camera where the battle's stood
    const c = sea.cam || { x: W.ship.x, y: 2, z: W.ship.z, alpha: -Math.PI / 2, beta: 1.2, radius: 200 };
    cam.upperBetaLimit = Math.max(R.betaMax, c.beta + .02); cam.lowerRadiusLimit = Math.min(R.rMin, c.radius); cam.upperRadiusLimit = Math.max(R.rMax, c.radius);
    cam.target.set(c.x, c.y, c.z); cam.alpha = c.alpha; cam.beta = c.beta; cam.radius = c.radius; still(cam);
    if (sea.helm) V.room = BOUNDS.z0 - 1500; else V.shot = { kind: 'in', t: 0, y: c.y, from: [c.alpha, c.beta, c.radius] };
    // the picture above it is let go once the town is on screen (its first frames can take a moment while shaders compile)
    cancelReady = waitForRaid(scene, () => { held = false; if (sea.lens) V.shot && (V.shot.lens = cam.fov); if (sea.reveal) sea.reveal(quick); }, quick ? 1 : 3); }
  else cancelReady = () => {};
  if (!looping) { looping = true;
    scene.onBeforeRenderObservable.add(() => {
      if (!active) return;   // left: the town is still held on screen, but nothing steps or updates
      const S = opts.sea, real = Math.min(.05, engine.getDeltaTime() / 1000), on = !ui.paused() && !held, dt = on ? real * ui.speed() : 0;
      if (document.hidden) return;
      const metrics = import.meta.env.DEV && window.__bench, started = metrics && performance.now();
      const elapsed = advanceFrame(on ? engine.getDeltaTime() * .001 * ui.speed() : 0, step);
      if (metrics) metrics.step(started, elapsed);
      if (S?.step && !leaving) S.step(on ? elapsed : 0, W.ship);
      if (held && S?.lens) cam.fov = S.lens();   // (what the held picture shows, as it creeps in)
      if (S) V.day.adapt = held ? 0 : Math.max(0, Math.min(1, V.day.adapt + (leaving ? -real / 2.5 : real / 7)));
      sync(held ? real : dt); frame(real); if (V.shot) shoot(V, held ? 0 : real); else { settleTilt(cam, real); if (S?.helm && !held) cam.fov += (FOV - cam.fov) * Math.min(1, real * 1.5); } W.events.length = 0; });
    engine.runRenderLoop(() => { if (mode === 'land') scene.render(); }); }
}
const still = cam => { cam.inertialAlphaOffset = cam.inertialBetaOffset = cam.inertialRadiusOffset = 0; };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
/** The camera with the ship, until the player takes it: in with her from the sea to her berth, the lens easing from the
 *  battle's to the raid's; then with the boats to the beach. And back to her, when the raid is done. */
function shoot(V, dt) {
  const cam = V.cam, X = V.shot, S = W.ship; if (!dt) return; X.t += dt;
  // the player's own hand on the camera
  if (X.mark && X.kind === 'in' && (Math.abs(cam.alpha - X.mark[2]) > .02 || Math.abs(cam.radius - X.mark[3]) > .5 || Math.hypot(cam.target.x - X.mark[0], cam.target.z - X.mark[1]) > .5)) { V.shot = null; cam.fov = FOV; cam.lowerRadiusLimit = Math.min(cam.radius, RAID_CAM.rMin); return; }
  if (X.kind === 'in') {
    const k = ease(Math.min(1, X.t / 9)), [a, b, r] = X.from, far = Math.hypot(S.x - LANDING.x, S.z - LANDING.z);
    // where the boats are going, once they are away
    const B2 = (W.skiffs || []).filter(q => q.state === 'rowing' && q.seats.some(z => z.man)), go = B2.length ? 1 : 0; X.boats = (X.boats || 0) + (go - (X.boats || 0)) * Math.min(1, dt * .35);
    let bx = S.x, bz = S.z; if (B2.length) { bx = B2.reduce((q, z) => q + z.x, 0) / B2.length; bz = B2.reduce((q, z) => q + z.z, 0) / B2.length; X.last = [bx, bz]; } else if (X.last) [bx, bz] = X.last;
    // a little ahead of her, toward the town
    const ta = Math.atan2(-S.z, -S.x), lead = 26 * k, fx = S.x + Math.cos(ta) * lead, fz = S.z + Math.sin(ta) * lead, tx = fx + (bx - fx) * X.boats, tz = fz + (bz - fz) * X.boats;
    if (!X.mark) cam.target.set(tx, X.y, tz); else { const q = Math.min(1, dt * 3); cam.target.x += (tx - cam.target.x) * q + 0; cam.target.z += (tz - cam.target.z) * q; }
    cam.target.y = X.y + (3 - X.y) * k; const wa = ta + Math.PI + .35;   // from outside her, the town beyond
    cam.alpha = a + wrapA(wa - a) * k; cam.beta = b + (1.03 - b) * k; cam.radius = r + (150 * Math.pow(Math.max(1, SIM.SHIP.L / 17.4), .4) - 26 * X.boats - r) * k;
    cam.fov = (X.lens ?? FOV) + (FOV - (X.lens ?? FOV)) * k;
    if (k >= 1 && cam.upperBetaLimit > RAID_CAM.betaMax) cam.upperBetaLimit = RAID_CAM.betaMax;
    if (W.units.some(u => !u.team && u.men.some(m => m.alive && !m.onShip && !m.ride))) { V.shot = null; cam.lowerRadiusLimit = RAID_CAM.rMin; }   // ashore: it is yours
  } else { // home: over the land and down to her, as the battle's own free view would have her
    const k = ease(Math.min(1, X.t / X.T)), [a, b, r, x, y, z] = X.from;
    cam.target.set(x + (S.x - x) * k, y + (X.y - y) * k, z + (S.z - z) * k); cam.alpha = a + wrapA(X.a - a) * k; cam.beta = b + (1.2 - b) * k; cam.radius = r + (X.r - r) * k;
    if (X.t >= X.T) { const f = X.then; V.shot = null; f(); return; } }
  X.mark = [cam.target.x, cam.target.z, cam.alpha, cam.radius];
}
/** After the shot in from the sea: bring the tilt limit (and with it the camera) back up to the player's range, gently. */
function settleTilt(cam, dt) {
  const R = opts.sea?.helm ? helmCam() : RAID_CAM; if (cam.upperBetaLimit > R.betaMax) cam.upperBetaLimit = Math.max(R.betaMax, Math.min(cam.upperBetaLimit, cam.beta) - dt * .16);
  if (cam.upperRadiusLimit > R.rMax) cam.upperRadiusLimit = Math.max(R.rMax, Math.min(cam.upperRadiusLimit, cam.radius) * (1 - dt * .3));
}
/** (an upright phone sees much further up and down: looking no higher than this, the land fills it and not the sky) */
const helmCam = () => engine.getRenderWidth() < engine.getRenderHeight() ? { ...HELM_CAM, betaMax: .9 } : HELM_CAM;
/** The lens for the way the screen is held. */
function lens() { const c = initView().cam, tall = !!opts.sea && engine.getRenderWidth() < engine.getRenderHeight(); FOV = V_.fov = opts.sea?.helm ? tall ? 1.02 : .733 : tall ? .62 : .8;   // (at your own helm, the battle's own lens)
  c.fovMode = tall ? 1 : 0; if (!V_.shot) c.fov = FOV; }
addEventListener('resize', () => { if (active && !leaving) setTimeout(lens, 0); });
let leaving = false;
function exit() {
  const sea = opts.sea; if (leaving) return;
  if (sea && !W.result) sailAway();   // leaving from the sea: whoever is at the boats comes off, anyone else is left
  cancelReady(); held = false;
  if (!sea || !sea.leave) { close(); opts = {}; if (sea?.onReturn) sea.onReturn(W.result); else setMode('chart'); return; }
  leaving = true; W.haul = true; const V = initView(), cam = V.cam, S = W.ship, C = SIM.SHIP.C;
  unmount(); cam.upperBetaLimit = 1.25; cam.lowerRadiusLimit = 30; still(cam);
  const d = Math.hypot(cam.target.x - S.x, cam.target.z - S.z), out = Math.atan2(S.z, S.x);   // from the town's side of her, the open sea beyond
  V.shot = { kind: 'home', t: 0, T: Math.min(4.2, 2 + d / 220), y: 7 * Math.max(1, Math.pow(C.L / 17.4, .9)), a: out + Math.PI + .5, r: 130 * Math.pow(Math.max(1, C.L / 17.4), .5),
    from: [cam.alpha, cam.beta, cam.radius, cam.target.x, cam.target.y, cam.target.z],
    then: () => hold(() => { const c = { x: cam.target.x, y: cam.target.y, z: cam.target.z, alpha: cam.alpha, beta: cam.beta, radius: cam.radius }; close(); leaving = false; opts = {}; sea.leave({ landed: W.landed, result: W.result, cam: c, fov: cam.fov }); }) };
}
function close() { active = false; const V = initView(); V.off.end(); V.gunnery.end(); V.day.end(); V.shot = null; document.body.classList.remove('on-land', 'from-sea', 'aboard'); unmount(); }
let cancelReady = () => {};
