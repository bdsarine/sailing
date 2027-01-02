// @ts-nocheck
// Entry point: per-frame loop, adaptive quality and start-up.
import { advanceFrame } from './sim/frame';
import { benchmark, resetSeed } from './render/benchmark';
import { instrument } from './render/metrics';
import { RESERVE, bench, P3, P4, E3, E4, E5, E6 } from './game/ship';
import { fleet, benchReserves } from './game/game';
import { IMPACT } from './game/impact';
import { prepareHands, stepHands } from './game/hands';
import { stepWeather, W, setStorm } from './game/weather';
import { stepWindFx } from './game/windfx';
import { stepRain } from './game/rain';
import { stepLightning } from './game/lightning';
import { stormLight } from './game/light';
import { stepNight } from './game/night';
import { stepFalls, rehearseFalls } from './game/falling';
import { rehearse, rehearsing } from './game/rehearse';
import { seaHear, gunSmoke } from './game/fx';
import './errors';
import { AMMO, RELOAD } from './sim/ballistics';
import { wrap } from './sim/sailing';
import { $, load, B, V3, C3, D2R, canvas, engine, scene, useGPU } from './game/core';
import { SUN_AZ, SUN_EL, sunDir, WINDS, windIdx, waveScale, wf, WIND_FROM, sky, skyMat, SEA, CELLS, sea, seaMat, POINT_WORDS, pointName, windSub, sailable, t, windTo, advanceWorld, randomizeWind, cycleWind, updateWorldVisuals } from './game/world';
import { hemi, sun, camTarget, cam, gunCam, lookYaw, lookPitch, gunDir, pipe, VIEWS, view, setView, drag, shake, kick, updateCamera } from './game/camera';
import { dynTex, mat, deckMat, canvasMat, sparMat, blackMat, jollyTex, burgundyTex } from './game/materials';
import { dot, stream, fx, rnd, burst, smoke, flash, splash, splinter, actx, noise, soundOn, audio, sound, toggleSound } from './game/fx';
import { ST, Z0, Z1, BEAM, halfW, topY, keel, sAt, SEC, MAST_Z, GUN_Z, HULL_BOX, CREW_BOX, RIG_BOX, makeSail, spar, makeShip, resetShip, P, P2, E, E1, E2, SHIPS, setTarget, fighting, foesOf, friendsOf, sailShip, separateShips } from './game/ship';
import { gunLay, rollOf, ballMat, ballBase, trail, shots, pool, hurtFlash, gauss, fire, discharge, segBox, killShot, hitShip, stepShots, stepAmmo, ammoBlast, noteSplash, report, watchRoll } from './game/gunnery';
import { thinkAI, aiMorale } from './game/ai';
import { aimMat, onMat, dotBase, DOTS, dots, ring, predict, aimTick, updateAim, aimOn, setAim } from './game/aim';
import { ZONES, deckAt, K_FIGHT, WAVE, CROSS, WAVE_CD, SWIVEL_CD, HANDS_AT_SAILS, makeMan, MAN, barMat, board, zoneDefs, boardReady, homeIn, DECK, homeOnP, zoneMid, reserveCount, spawnMan, startBoard, endBoard, killIn, count, pois, sendWave, swivel, cutLoose, stepBoard, boardCam, updateBoardHud } from './game/boarding';
import { say, pct, updateHud, helpOn, setHelp, updateTags } from './game/hud';
import { ended, endAt, checkEnd, announce, boardTest, restart, randomizeWorld, mode, setMode, campaignBattle } from './game/game';
import { keys, ammoKeys, setAmmo, tryFire, ORDER } from './game/input';
import { useSloopModel } from './game/model';
import { setupLighting } from './game/lighting';
import { updateWakes, resetWakes } from './game/wakes';
import { chartHooks } from './campaign/map';
import { primeGround } from './land/kit/ground';
import { prepareRaid } from './land/prepare';
import { ahead, AHEAD } from './land/ahead';
import { ISLE_PREP, whenLand } from './game/isle/prepare';
import { start as startLand } from './land/land';
import { ASHORE } from './game/ashore';
import { stepPort, portHooks } from './game/port';
import { camp } from './campaign/state';
import { PLAN, sailWith } from './game/plan';
import { stepForts } from './game/fortguns';
import * as PORTM from './game/port';
import { Q, watchFrame, resetWatch, newScene, bindResolution, bindClock, letGoPictures } from './render/quality';
import { perfHud } from './render/perfhud';
import { STUTTER, recordStutter } from './render/stutter';
import { onlyShown } from './render/shown';
import { PHONE } from './render/device';
import { TRIAL } from './render/trial';

onlyShown(scene);
let paused = false, last = performance.now(), hud = 0;
document.addEventListener('visibilitychange', () => { paused = document.hidden; resetWatch(); last = performance.now(); });
/* ================= loop ================= */
let isMade = false;   // (the battle is ready to be fought: whenReady, below)
const applyQuality = bindResolution(engine); bindClock(engine); recordStutter(engine, () => smoke.getActiveCount?.() ?? 0);
Q.onChange(() => { $('gfxb').textContent = 'Graphics: ' + Q.name; });
let previousMode = mode;
engine.onEndFrameObservable.add(() => {
  if (useGPU && isMade) TRIAL.stage(mode === 'land' ? 'the raid' : mode === 'chart' ? 'the menu' : 'a battle');
  if (previousMode !== mode) { previousMode = mode; STUTTER.rest?.(); if (PHONE && mode !== 'chart') letGoPictures(engine.scenes.filter(s => s !== currentScene())); newScene(mode === 'land'); last = performance.now(); return; }
  if (mode !== 'chart' && !paused && isMade) STUTTER.step?.(engine.getDeltaTime()); else STUTTER.rest?.();
  if (mode !== 'chart' && !paused) watchFrame(engine.getDeltaTime());
});
$('gfxb').textContent = 'Graphics: ' + Q.name; $('gfxb').addEventListener('click', () => Q.set((Q.level + 2) % 3));
$('speedb').addEventListener('click', () => { if (mode !== 'battle' || !isMade || paused) return; $('drawer').hidden = true; $('moreb').setAttribute('aria-expanded', 'false');
  import('./render/speedtest').then(m => m.showSpeedTest({ engine, scene, Q, pipe, ships: SHIPS.map(s => s.root), sea: scene.meshes.filter(m => m.name === 'sea' || m.name === 'foam' || m.name === 'fftSea'), hold: on => { paused = on || document.hidden; last = performance.now(); },
    volley: () => { for (const s of SHIPS) if (!s.gone && !s.benched && !s.sinking) { const wm = s.root.getWorldMatrix(); for (const g of s.guns) gunSmoke(V3.TransformCoordinates(g.muzzle, wm), V3.TransformNormal(new V3(g.side, 0, 0), wm).normalize(), s.guns.length, g.lb, s.vel); } } })); });
const currentScene = () => mode === 'land' ? window.__land.V.scene : scene;
perfHud(engine, currentScene);
const metrics = import.meta.env.DEV && benchmark ? instrument(engine, currentScene) : null;
if (metrics) window.__bench = metrics;
let frameErrs = 0;
scene.onAfterRenderObservable.add(() => { if (mode === 'battle') try { updateTags(); } catch (e) { if (frameErrs++ < 3) window.__err('Tags', e); } });
scene.onBeforeRenderObservable.add(() => { try { frame(); } catch (e) { if (frameErrs++ < 3) window.__err('Frame', e); } });
function frame() {
  const now = performance.now(), elapsed = (now - last) / 1000; last = now;
  if (isMade && (paused || mode !== 'battle') || rehearsing) return;   // (until it is made ready it runs behind the chart as well: the sea and the sky have what they are drawn with only once they have moved)
  const started = metrics && performance.now();
  const dt = advanceFrame(elapsed, tick);
  metrics?.step(started, dt);
  if ((hud += dt) > .12) { hud = 0; const rel = wrap(wf - P.hdg); updateHud(Math.abs(rel) / D2R, rel > 0 ? -1 : 1); }
}
// one step of the simulation (also driven directly by the dev-only sim() hook for fast tests)
// dev-only: per-system timing of the frame's work (window.__tprof = {} turns it on; totals in ms by system)
const TP = !import.meta.env.DEV ? (k, f) => f() : (k, f) => { const P_ = window.__tprof; if (!P_) return f(); const a = performance.now(); f(); P_[k] = (P_[k] || 0) + performance.now() - a; };
function tick(dt, visualDt = dt) {
  TP('weather', () => { stepWeather(dt); advanceWorld(dt); });
  if (!window.__autoP) P.steer = ASHORE.steer ?? (keys.left ? -1 : 0) + (keys.right ? 1 : 0);   // (dev tests: under __autoP her captain's helm stands between his orders)
  TP('ai', () => { thinkAI(dt); watchRoll(dt); });
  TP('sail', () => { for (const s of SHIPS) { sailShip(s, dt, visualDt);
    const crewF = Math.max(.25, Math.min(1, s.crew / (s.crew0 * .5)));
    for (let i = 0; i < 2; i++) if (s.load[i] < 1 && !s.sinking) s.load[i] = Math.min(1, s.load[i] + dt / (s.C.reload || RELOAD) * crewF); } });
  TP('separate', separateShips);
  TP('shots', () => { stepShots(dt); stepAmmo(dt); }); TP('debris', () => IMPACT.step(dt)); TP('board', () => stepBoard(dt));
  TP('misc', () => { aiMorale(); checkEnd(); });
  if (visualDt === null) return;
  // Only the final substep updates the camera, wakes and other presentation.
  dt = visualDt;
  TP('wakes', () => updateWakes(dt)); TP('falls', () => stepFalls(dt, SHIPS, view === 1 ? P : null));   // (masts going over, and what floats)
  TP('aim', updateAim);
  TP('camera', () => { updateCamera(dt); stepWindFx(dt, SHIPS); seaHear(dt); }); const seaAt = view === 1 ? P : camTarget.position;   // the sea under what the camera looks at (the gunner stands on our deck)
  TP('hands', () => stepHands(dt));   // the men on deck, where the ships and the camera now are
  TP('storm', () => { stepRain(dt); stepLightning(dt); stormLight(dt); stepNight(dt); });
  TP('worldvis', () => updateWorldVisuals(seaAt.x, seaAt.z));
  if (!globalThis.__HEADLESS && PORTM.PORT.on && !PORTM.PORT.raided && PORTM.harbourDist() < 1250) {
    prepareRaid(Q.made.ground);
    primeGround();
  }
  TP('forts', () => stepForts(dt, ended || !!board));   // the town's forts, at a black flag
  TP('port', () => stepPort(dt, { ended, board }));   // the port on the horizon: her label, the shoals, and the raid when you stand in (port.ts)
}
function fit() { if (!applyQuality()) engine.resize(); const tall = engine.getRenderWidth() < engine.getRenderHeight();
  for (const c of [cam, gunCam]) c.fovMode = tall ? B.Camera.FOVMODE_HORIZONTAL_FIXED : B.Camera.FOVMODE_VERTICAL_FIXED;
  cam.fov = tall ? 1.02 : .733; gunCam.fov = tall ? 1.45 : 1.05; }
addEventListener('resize', fit); fit();
windTo.set(-Math.sin(wf), 0, -Math.cos(wf));
randomizeWorld(); SHIPS.forEach(resetShip); benchReserves();
for (const s of SHIPS) sailShip(s, 0);
// (nothing is drawn behind the loading screen until the ships wear their models: it was seconds of drawing, and of building
// shaders, for stand-ins nobody sees)
let dressed = false;
/** The raid is made ready while a battle with a port goes on (land/ahead.ts), once her island is up and you are on your way in to her: it is some seconds of work
 *  between the frames, which a battle that never goes near the land is spared. */
function getAhead() { if (AHEAD.stage === 'off' || !PORTM.PORT.on || PORTM.PORT.raided || !PORTM.PORT.root || rehearsing || !isMade) return;
  const lock = !!PORTM.PORT.lock; if (!lock && AHEAD.stage === 'idle' && !standingIn()) return;
  ahead(() => SHIPS.filter(s => s !== P && !s.gone && !s.benched).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z)).slice(0, PHONE ? 1 : 3), lock); }
// The chart needs none of the battle: it is up as soon as the page has read its script, and the ships are made ready behind it. A
// battle asked for before they are waits behind the loading screen (whenReady).
let made; const madeReady = new Promise(done => { made = done; });
function whenReady(go) { if (isMade) { go(); return; } document.body.append(load); load.classList.remove('gone'); madeReady.then(() => { go(); veil(); }); }
/** The loading screen fades. */
function veil() { load.classList.add('gone'); setTimeout(() => { if (load.classList.contains('gone')) load.remove(); }, 900); }
document.body.classList.add('making');   // (the port's island waits for it: port.ts)
const straightIn = /^#(boarding|battle|fight|land)\b/.test(location.hash);
chartHooks({ battle: () => whenReady(() => PLAN ? sailWith(null, P.C.kind) : campaignBattle()), held: on => { paused = on || document.hidden; last = performance.now(); }, skirmish: () => whenReady(restart), land: () => whenReady(() => startLand()), ship: P.C.kind,
  here: { ours: [P, ...SHIPS.filter(s => s !== P && s.team === 0 && !s.benched)].map(s => s.C.kind), foes: SHIPS.filter(s => s.team === 1 && !s.benched).map(s => s.C.kind) } });
if (!straightIn && !globalThis.__HEADLESS) { setMode('chart'); veil(); }
function standingIn() { const d = PORTM.harbourDist(); if (d > (PHONE ? 900 : 1300)) return false; if (d < 800) return true;
  const b = Math.atan2(PORTM.PORT.hx - P.x, PORTM.PORT.hz - P.z); return P.spd > 1 && Math.abs(wrap(b - P.hdg)) < .9; }
engine.runRenderLoop(() => { if (mode !== 'battle' && isMade || !dressed) return; try { getAhead(); scene.render(); } catch (e) { if (frameErrs++ < 3) window.__err('Render', e); } });
useSloopModel(SHIPS.filter(s => !s.benched)).finally(() => { dressed = true; setupLighting(SHIPS); prepareHands();   // (the crews: the battle does not wait for them)
  scene.executeWhenReady(async () => { if (PORTM.PORT.on) await new Promise(r => whenLand(r)); await rehearse().catch(e => console.warn('rehearse:', e)); try { rehearseFalls(SHIPS); } catch (e) { console.warn('rehearse:', e); } isMade = true; document.body.classList.remove('making'); if (straightIn) veil(); made();
  const land = () => startLand();
  portHooks({ land: o => startLand(o), tick, letGo: () => { keys.left = keys.right = false; }, ahead: () => AHEAD.ready || AHEAD.stage === 'off' });
  if (!PHONE) aheadOfRaid();
  resetSeed();
  if (location.hash === '#boarding') boardTest(); else if (location.hash === '#battle') restart(); else if (location.hash === '#fight' && camp.voyage && !PLAN) { history.replaceState(null, '', location.pathname + location.search); campaignBattle(); } else if (location.hash === '#land') land(); else if (mode !== 'chart') setMode('chart'); }); });
// The raid's island (its ground, town and cliffs) is worked out by a worker as soon as the page is free for it, so that a raid opened
// from the chart, too, finds it ready and does not stand still for it. (A battle that comes near the port asks for it anyway: tick().)
function aheadOfRaid() { setTimeout(() => { if (mode === 'chart' && ISLE_PREP.state === 'busy') return aheadOfRaid(); if (mode !== 'land') prepareRaid(Q.made.ground); }, 2500); }
// the captains' debug overlay, only when asked for (?aidebug): their plans, goal points and your gun arcs
if (/[?&]aidebug\b/.test(location.search)) import('./game/aidebug').then(m => m.start());
// dev-only handle for poking at the scene from the console or test scripts
if (import.meta.env.DEV) Object.assign(window, { __game: { B, Q, resetSeed, get mode() { return mode; }, get ended() { return ended; }, tick, advanceFrame, BATTLE_TIME: () => t, scene, engine, cam, gunCam, camTarget, P, P2, E1, E2, P3, P4, E3, E4, E5, E6, SHIPS, fire, startBoard, sendWave, ZONES, get board() { return board; }, boardTest, restart, get view() { return view; }, setView, setTarget, hitShip, ammoBlast, shots, get E() { return E; },
W, setStorm, get weather() { return import('./game/weather'); }, get windfx() { return import('./game/windfx'); }, get lightning() { return import('./game/lightning'); }, get rain() { return import('./game/rain'); },
  get fx() { return import('./game/fx'); },
  get impact() { return import('./game/impact'); },
  get debris() { return import('./game/debris'); }, get falling() { return import('./game/falling'); }, get wreckage() { return import('./game/wreckage'); },
  get world() { return import('./game/world'); },
  get land() { return Promise.all([import('./land/sim'), import('./land/view').then(m => m.V), import('./land/ui')]); },
  sim(sec) { for (let i = 0; i < sec * 20; i++) tick(.05); } } });
if (import.meta.env.DEV) window.__game.port = PORTM;
