// @ts-nocheck
// The time of day for a battle: the sun's height and colour, the sky and sea, the fill light, the haze over the ships, the
// camera's exposure and bloom, and the tint of the smoke and foam. Five lights: two by day (Trade wind, a clear blue day;
// Golden afternoon, a low gold sun), two at dusk (Fire sunset; Afterglow, the sun just gone) and one by night (Silver moon:
// moonlight alone, and properly dark; the moon stands where the sun would, so sunDir, the sun light and the shadows are
// the moon's then, and the guns' flashes are the only warm light, night.ts). Each light's sky is a picture made beforehand
// (render/sky.ts, tools/sky): el here must match the sun's height it was made with (Afterglow's sun is below the horizon
// there; here el is where its last glow lights the ships from).
import { B, V3, C3, D2R, scene } from './core';
import { sunDir, sea, ocean } from './world';
import { SAIL_MATS } from './materials';
import { hemi, sun, pipe, grade } from './camera';
import { probe, shadows } from './lighting';
import { SKY, useSky, skyScale, hazeColor } from '../render/sky';
import { DAY, GOLDEN, DUSK, AFTERGLOW, NIGHT, STORM, STORM_DUSK, STORM_NIGHT, PAL, setPal, mixPal, GLOW, SMOKE, SMOKE_DAY, SMOKE_GOLDEN, SMOKE_DUSK, SMOKE_AFTERGLOW, SMOKE_NIGHT, SMOKE_STORM, SMOKE_STORM_NIGHT, setSmoke } from '../render/palette';
import { setNight } from './night';

/** storm: which of STORM_LIGHTS a storm brings over it. say: a few words for the battle's opening line. */
const LIGHTS = {
  day: { name: 'Trade wind', storm: 'day', el: 36, az: 228, pal: DAY, sun: [1, .94, .84], sunI: 3.1, hemiD: [.7, .85, 1], hemiG: [.1, .2, .26], hemiI: .2, env: 1.05,
    fogD: .0004, exp: 1.12, con: 1.12, vig: [0, 0, 0], vigW: .5, bloomT: 1.6, bloomW: .18, glow: [1, 1, 1], shadow: .22, smoke: SMOKE_DAY, say: '' },
  golden: { name: 'Golden afternoon', storm: 'day', el: 12.6, az: 228, pal: GOLDEN, sun: [1, .8, .54], sunI: 3, hemiD: [.7, .78, 1], hemiG: [.14, .17, .2], hemiI: .2, env: 1.05,
    fogD: .00065, exp: 1.08, con: 1.14, vig: [.04, .03, .02], vigW: .7, bloomT: 1.7, bloomW: .22, glow: [1, .93, .82], shadow: .22, smoke: SMOKE_GOLDEN, say: ' The afternoon is wearing on and the light is gold on the water.' },
  dusk: { name: 'Fire sunset', storm: 'dusk', el: 1.9, az: 266, pal: DUSK, sun: [1, .58, .32], sunI: 2.1, hemiD: [.5, .47, .6], hemiG: [.07, .06, .07], hemiI: .26, env: 1.1,
    fogD: .0006, exp: 1.06, con: 1.18, vig: [.04, .03, .03], vigW: 1.1, bloomT: 1.5, bloomW: .3, glow: [.74, .61, .55], shadow: .3, smoke: SMOKE_DUSK, say: ' The sun is low over the sea and the light is going.' },
  afterglow: { name: 'Afterglow', storm: 'dusk', el: 5, az: 266, pal: AFTERGLOW, sun: [.96, .74, .62], sunI: .72, hemiD: [.52, .55, .7], hemiG: [.06, .058, .07], hemiI: .34, env: 1.25,
    fogD: .0006, exp: 1.12, con: 1.14, vig: [.02, .02, .03], vigW: 1.1, bloomT: 1.4, bloomW: .22, glow: [.54, .53, .56], cloth: .6, shadow: .6, smoke: SMOKE_AFTERGLOW, say: ' The sun is down, and the last of the light is on the sea.' },
  // a full moon low enough to see: dim, cold light, enough to read sails by; the exposure is opened up the way the eye
  // adapts; bloom low, so the moon, the lanterns and the flashes glow
  night: { name: 'Silver moon', storm: 'night', el: 14.5, az: 140, pal: NIGHT, sun: [.62, .76, 1], sunI: .27, hemiD: [.26, .38, .68], hemiG: [.008, .012, .022], hemiI: .075, env: 1.1,
    fogD: .0005, exp: 1.6, con: 1.12, vig: [0, .004, .012], vigW: 1.2, bloomT: .8, bloomW: .26, glow: [.12, .15, .21], cloth: .14, shadow: .35, smoke: SMOKE_NIGHT, say: ' It is night, the moon is up, and every gun will show as a flash in the dark.' },
};
/** The storm's light, blended over the time of day by W.storm (light.ts stormLight): the sun dimmed and diffused behind
 *  the overcast, cooler; a grey sky's light all round; a close grey-green haze; lower contrast but deep darks; no glare. */
const STORM_LIGHTS = {
  day: { pal: STORM, sun: [.8, .84, .84], sunI: .38, hemiD: [.62, .68, .68], hemiG: [.1, .12, .11], hemiI: .36, env: 1.25,
    fogD: .0017, exp: 1.02, con: 1.04, vig: [.02, .03, .03], vigW: 2.4, bloomT: 1.6, bloomW: .05, glow: [.7, .74, .73], shadow: .88, smoke: SMOKE_STORM },
  dusk: { pal: STORM_DUSK, sun: [.8, .62, .5], sunI: .28, hemiD: [.42, .4, .44], hemiG: [.06, .05, .05], hemiI: .38, env: 1.3,
    fogD: .0019, exp: 1.02, con: 1.08, vig: [.04, .03, .03], vigW: 2.6, bloomT: 1.4, bloomW: .08, glow: [.5, .45, .43], shadow: .88, smoke: SMOKE_STORM },
  night: { pal: STORM_NIGHT, sun: [.5, .55, .66], sunI: .08, hemiD: [.3, .34, .42], hemiG: [.01, .01, .013], hemiI: .1, env: 1.2,
    fogD: .0016, exp: 1.6, con: 1.06, vig: [0, .01, .02], vigW: 2.6, bloomT: .9, bloomW: .2, glow: [.1, .11, .13], shadow: .9, smoke: SMOKE_STORM_NIGHT },
};
/** The grade laid over the picture, as film is graded: colours a little quieter, mid tones and shadows leaned off blue and
 *  pink, and the lights lifted (sails, cloud and foam read as white, not grey). sat: colour, -100..100; mid, low: [hue in
 *  degrees, how much] for the mid tones and the shadows; hi, midX: the lift of the lights and the mid tones. A storm has
 *  none of it: its light is grey already. */
const GRADES = {
  day: { sat: -6, mid: [58, 24], low: [58, 24], hi: 50, midX: 10 },
  golden: { sat: -8, mid: [62, 24], low: [150, 28], hi: 55, midX: 18 },
  dusk: { sat: -20, mid: [65, 30], low: [165, 38], hi: 45, midX: 15 },
  afterglow: { sat: -10, mid: [65, 16], low: [165, 20], hi: 25, midX: 8 },
  night: { sat: 0, mid: [0, 0], low: [0, 0], hi: 0, midX: 0 },
};
function setGrade(which, k = 1) { const g = GRADES[which];
  grade.globalSaturation = g.sat * k; grade.midtonesHue = g.mid[0]; grade.midtonesDensity = g.mid[1] * k; grade.shadowsHue = g.low[0]; grade.shadowsDensity = g.low[1] * k;
  grade.highlightsExposure = g.hi * k; grade.midtonesExposure = g.midX * k; }
export let light = 'day';
/** Multiply a particle system's colours (and its colour gradients) by the light's tint, from the colours it was made with. */
function tintParticles(ps, g) {
  const keep = c => c && [c.r, c.g, c.b, c.a], put = (c, o) => { if (c && o) { c.r = o[0] * g[0]; c.g = o[1] * g[1]; c.b = o[2] * g[2]; } };
  const grads = ps.getColorGradients() || [];
  ps._c0 ??= { c1: keep(ps.color1), c2: keep(ps.color2), cd: keep(ps.colorDead), gr: grads.map(x => [keep(x.color1), keep(x.color2)]) };
  put(ps.color1, ps._c0.c1); put(ps.color2, ps._c0.c2); put(ps.colorDead, ps._c0.cd);
  grads.forEach((x, i) => { put(x.color1, ps._c0.gr[i]?.[0]); put(x.color2, ps._c0.gr[i]?.[1]); });
}
export const lightName = () => LIGHTS[light].name;

/** Light the battle: one of LIGHTS. */
export function setLight(which) {
  if (!LIGHTS[which]) which = 'day';
  light = which; const L = LIGHTS[which]; const b = document.getElementById('lightb'); if (b) b.textContent = 'Light: ' + L.name;
  setNight(which === 'night'); clothLight(L.cloth ?? 1);
  const el = L.el * D2R, az = (which === 'night' ? moonAz : L.az) * D2R;
  sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  sun.direction = sunDir.scale(-1); sun.position = sun.direction.scale(-400); sun.diffuse = new C3(...L.sun); sun.intensity = L.sunI;
  st.sunLit = false; sailLight(1);
  hemi.diffuse = new C3(...L.hemiD); hemi.groundColor = new C3(...L.hemiG); hemi.intensity = L.hemiI;
  setPal(L.pal); setSmoke(L.smoke); useSky(which);
  hazeOver(); st.fogD = L.fogD;
  const ip = pipe.imageProcessing; ip.exposure = L.exp; ip.contrast = L.con; ip.vignetteColor = new B.Color4(...L.vig, 0); ip.vignetteWeight = L.vigW;
  pipe.bloomThreshold = L.bloomT; pipe.bloomWeight = L.bloomW; setGrade(which);
  if (shadows) shadows.darkness = L.shadow;
  // unlit white things take the colour of the light
  [GLOW.r, GLOW.g, GLOW.b] = L.glow;
  for (const ps of scene.particleSystems) if (ps.blendMode !== B.ParticleSystem.BLENDMODE_ADD && !ps.painted) tintParticles(ps, L.glow);
  for (const m of scene.materials) { if (m.name !== 'foamM') continue;
    m._em0 ??= [m.emissiveColor.r, m.emissiveColor.g, m.emissiveColor.b]; m.emissiveColor = new C3(m._em0[0] * L.glow[0], m._em0[1] * L.glow[1], m._em0[2] * L.glow[2]); }
  // the ships' ambient light and reflections come from a picture of the sky: take it again
  if (probe) { scene.environmentIntensity = L.env; probe.cubeTexture.resetRefreshCounter(); }
  st.applied = -1; st.probeS = 0; // the storm, if there is one, is laid over this afresh
}
/** What shines by itself a little, so as not to go black in the shade (the flags' cloth, a great ship's painted sides), does
 *  so only as far as there is light to do it by. */
function clothLight(k) { for (const t of scene.textures) if (/_glow$/.test(t.name)) t.level = .32 * k;
  for (const m of scene.materials) if (m._fill0) m.emissiveColor.copyFrom(m._fill0).scaleInPlace(k); }
/** The haze over ships and land: the colour the sky and sea fade into, on the bearing the camera looks. (The materials
 *  take the fog's colour as sRGB, so it is put to them that way.) */
const _hz = [.7, .75, .8], _fwd = new V3();
function hazeOver() { const c = scene.activeCamera; if (!c) return; c.getDirectionToRef(V3.Forward(), _fwd);
  const h = hazeColor(Math.atan2(_fwd.x, _fwd.z) - Math.atan2(sunDir.x, sunDir.z), _hz); if (h) scene.fogColor.set(Math.pow(h[0], 1 / 2.2), Math.pow(h[1], 1 / 2.2), Math.pow(h[2], 1 / 2.2)); }
/** How fast the clouds go round the sky (turns a second: a cloud ten kilometres off in the trade wind), and how far they may
 *  go before their light would no longer fit the sun's bearing. */
const DRIFT = 5e-5, DRIFT_MAX = .045;
/** Every frame: turn the pictured sky to the sun, let its clouds drift with the wind, and fade them in when they have just loaded. */
function skyUpdate(dt) {
  if (SKY.ready && SKY.amount < 1) { SKY.amount = Math.min(1, SKY.amount + dt * 1.5); if (SKY.amount === 1) probe?.cubeTexture.resetRefreshCounter(); }
  const side = windTo.x * sunDir.z - windTo.z * sunDir.x; // across the sun's bearing, to one side or the other
  st.turn = Math.max(-DRIFT_MAX, Math.min(DRIFT_MAX, st.turn - Math.sign(side) * DRIFT * dt * (1 + 2 * (W.gale || 0))));
  PAL.bakeK.set(Math.atan2(sunDir.x, sunDir.z), st.turn, skyScale(), SKY.ready ? SKY.amount : 0); hazeOver(); }
// a light's sky has just come: the ships' reflections were taken without it
SKY.onReady = () => { probe?.cubeTexture.resetRefreshCounter(); };
export const reapplyLight = () => setLight(light);
/** The time of day chosen with the Light button, kept for the next battles until the page is reloaded (null: by chance). */
let chosen = null;
/** Where the moon stands (degrees from north): a new bearing for each night battle. */
let moonAz = LIGHTS.night.az;
/** The light for a new battle: ?day, ?golden, ?dusk, ?afterglow or ?night in the address to choose, or the one picked with
 *  the Light button; otherwise by chance: a day light half the time, a dusk three fights in ten (either of the two as
 *  likely), night one in five. */
export function pickLight() { const q = location.search, r = Math.random(); moonAz = Math.random() * 360;
  st.turn = 0;
  const asked = ['golden', 'afterglow', 'night', 'dusk', 'day'].find(k => new RegExp('[?&]' + k + '\\b').test(q));
  setLight(asked || chosen || (r < .2 ? 'night' : r < .35 ? 'dusk' : r < .5 ? 'afterglow' : r < .75 ? 'day' : 'golden')); }
/** The Light button: Trade wind, Golden afternoon, Fire sunset, Afterglow, Silver moon, round again. */
export const toggleLight = () => { const K = Object.keys(LIGHTS); setLight(chosen = K[(K.indexOf(light) + 1) % K.length]); };
/** A few words for the battle's opening line. */
export const lightSay = () => LIGHTS[light].say;

/* ================= the storm over the time of day, and the lightning's light ================= */
import { W } from './weather';
import { windTo } from './world';

const lerp = (a, b, f) => a + (b - a) * f;
const mix3 = (o, a, b, f) => { o.r = a[0] + (b[0] - a[0]) * f; o.g = a[1] + (b[1] - a[1]) * f; o.b = a[2] + (b[2] - a[2]) * f; return o; };
/** applied: the storm level the light was last laid at (-1: not yet); probeS / probeT: the level the sky probe was
 *  last taken at, and when; glowS: the level the smoke and foam were last tinted at; drift: the clouds' travel. */
const st = { applied: -1, probeS: 0, probeT: 0, glowS: 0, drift: [0, 0], bearing: 99, sunLit: false, sailK: 1, eyeHook: false, turn: 0, fogD: .0006 };
const _fd = new V3(), _sd = new V3();
/** The sails' own light (materials.ts canvasMat: strong sky fill and sun so cloth reads among the lightest things in a
 *  painting) scaled by k: under the overcast there is no sun to make them glow, and the sky is grey. */
function sailLight(k) { if (Math.abs(k - st.sailK) < .004 && k !== 1) return; st.sailK = k;
  for (const m of SAIL_MATS) { const b = m._sail0; if (!b) continue;
    m.environmentIntensity = b.env * k; m.directIntensity = b.dir * (.35 + .65 * k); m.subSurface.translucencyIntensity = b.tr * (.4 + .6 * k); } }
/** Where the camera is, for the WebGL sky's far sea (palette.ts eye): its height, where the haze begins, and how far
 *  the drawn patch of sea reaches (nearest edge). The reflection probe sees the sky as before (eye.z 0 while it draws). */
function eyeUpdate() {
  const c = scene.activeCamera, e = PAL.eye; if (!c) return;
  const p = c.globalPosition || c.position;
  e.x = Math.max(.5, p.y); e.y = Math.max(0, (c.radius || 0) - 150);
  // the sea's haze begins past what the camera looks at (e.y); the ships' and the land's is counted from the camera, so it is
  // thinned as the camera draws back, or they would turn to flat shapes of haze on clear water
  scene.fogDensity = st.fogD * 500 / (500 + e.y);
  if (!st.eyeHook && probe) { st.eyeHook = true; let keep = 0, high = 0;   // (the ships' reflections see the sky from the sea)
    probe.cubeTexture.onBeforeRenderObservable.add(() => { keep = PAL.eye.z; high = PAL.eye.x; PAL.eye.z = PAL.eye.x = 0; });
    probe.cubeTexture.onAfterRenderObservable.add(() => { PAL.eye.z = keep; PAL.eye.x = high; }); }
  if (ocean || !sea || sea.isDisposed()) { e.z = 0; return; }
  const half = 1300 * sea.scaling.x; e.z = Math.max(1, half - Math.max(Math.abs(p.x - sea.position.x), Math.abs(p.z - sea.position.z))); }
const FLASH_HEMI = [.93, .95, 1];
const _glow = [1, 1, 1];

/** For lightning.ts: the next flashes light the clouds on this bearing (the direction from the camera toward the bolt,
 *  world x and z; need not be unit). flashAt() with no arguments: the flash lights the whole sky alike (sheet lightning
 *  inside the cloud). The bearing holds until it is set again. */
export function flashAt(dirX, dirZ) { st.bearing = dirX === undefined || (dirX === 0 && dirZ === 0) ? 99 : Math.atan2(dirX, dirZ); }

/** Every frame (main.ts): blend the storm's sky and light over the time of day by W.storm (cloud cover, palette,
 *  light) and W.dark (how dark), and add the lightning's flash (W.flash). Costs nothing in fair weather. */
export function stormLight(dt) {
  if (import.meta.env.DEV && window.__stormForce) Object.assign(W, window.__stormForce);   // test scripts: hold the weather
  eyeUpdate();
  const s = W.storm < .002 ? 0 : Math.min(1, W.storm), f = Math.max(0, Math.min(1.5, W.flash || 0)), dark = Math.max(0, Math.min(1, W.dark || 0));
  // the clouds drive with the wind (the shaders read the travel; faster in a gale)
  st.drift[0] += windTo.x * dt * (.004 + .012 * s + .006 * (W.gale || 0)); st.drift[1] += windTo.z * dt * (.004 + .012 * s + .006 * (W.gale || 0));
  skyUpdate(dt);
  if (s === 0 && f === 0) {
    if ((st.applied !== 0 && st.applied !== -1) || st.sunLit) setLight(light);  // back to fair weather: the time of day as it was (and its sky probe)
    st.applied = 0; PAL.storm.set(0, 0, 0, 99); return; }
  const L = LIGHTS[light], X = STORM_LIGHTS[L.storm];
  // the sky and sea
  if (s !== st.applied) mixPal(L.pal, X.pal, s);
  PAL.storm.set(s, dark * s, f, st.bearing);
  PAL.stormB.set(st.drift[0], st.drift[1], windTo.x, windTo.z);
  // the scene's light: the preset blended toward the storm, then the flash (cold white-blue, from the whole sky)
  const fl = f > 0 ? f * (.8 + .4 * Math.random()) : 0;   // flicker
  const dk = 1 - .18 * dark * s;                           // squalls darken it further
  mix3(sun.diffuse, L.sun, X.sun, s); sun.intensity = lerp(L.sunI, X.sunI, s) * dk;
  mix3(hemi.diffuse, L.hemiD, X.hemiD, s); mix3(hemi.groundColor, L.hemiG, X.hemiG, s);
  hemi.intensity = lerp(L.hemiI, X.hemiI, s) * dk;
  // the flash: mostly a hard cold light from the bolt's side of the sky (the sun's light is borrowed for it: no new light,
  // so no shader changes), a little from the whole sky, so ships stand out lit on one side and dark on the other
  if (fl > 0) { const k = fl / (1 + fl) * .6; hemi.diffuse.r = lerp(hemi.diffuse.r, FLASH_HEMI[0], k); hemi.diffuse.g = lerp(hemi.diffuse.g, FLASH_HEMI[1], k); hemi.diffuse.b = lerp(hemi.diffuse.b, FLASH_HEMI[2], k);
    hemi.intensity += .22 * fl; hemi.groundColor.r += .02 * fl; hemi.groundColor.g += .025 * fl; hemi.groundColor.b += .03 * fl;
    const b = st.bearing > 9 ? Math.atan2(sunDir.x, sunDir.z) : st.bearing, el = st.bearing > 9 ? .9 : .42;
    _fd.set(-Math.sin(b) * Math.cos(el), -Math.sin(el), -Math.cos(b) * Math.cos(el)); _sd.copyFrom(sunDir).scaleInPlace(-1);
    const m = Math.min(1, fl * 1.5); V3.LerpToRef(_sd, _fd, m, sun.direction); sun.direction.normalize(); sun.direction.scaleToRef(-400, sun.position);
    sun.diffuse.r = lerp(sun.diffuse.r, FLASH_HEMI[0], m); sun.diffuse.g = lerp(sun.diffuse.g, FLASH_HEMI[1], m); sun.diffuse.b = lerp(sun.diffuse.b, FLASH_HEMI[2], m);
    sun.intensity += 2.4 * fl; st.sunLit = true; }
  else if (st.sunLit) { sunDir.scaleToRef(-1, sun.direction); sun.direction.scaleToRef(-400, sun.position); st.sunLit = false; }
  // the haze over the ships matches the sea's haze: the horizon of the sky
  const fogK = (1 - .22 * dark * s);
  const F = scene.fogColor; F.r = lerp(F.r, PAL.hor.x * fogK, s) + .05 * fl; F.g = lerp(F.g, PAL.hor.y * fogK, s) + .06 * fl; F.b = lerp(F.b, PAL.hor.z * fogK, s) + .08 * fl;
  st.fogD = lerp(L.fogD, X.fogD, s) * (1 + .25 * dark * s);
  const ip = pipe.imageProcessing; ip.exposure = lerp(L.exp, X.exp, s) * (1 - .06 * dark * s) + .08 * fl; ip.contrast = lerp(L.con, X.con, s);
  mix3(ip.vignetteColor, L.vig, X.vig, s); ip.vignetteWeight = lerp(L.vigW, X.vigW, s);
  pipe.bloomThreshold = lerp(L.bloomT, X.bloomT, s); pipe.bloomWeight = lerp(L.bloomW, X.bloomW, s); setGrade(light, 1 - s);
  if (shadows) shadows.darkness = Math.max(0, lerp(L.shadow, X.shadow, s) - .4 * Math.min(1, fl));   // the flash throws shadows
  if (probe) scene.environmentIntensity = lerp(L.env, X.env, s) * dk + .25 * fl;
  sailLight(1 - .55 * s * (1 + .2 * dark));
  for (const k of ['sun', 'amb', 'rim']) { const a = L.smoke[k], b = X.smoke[k]; SMOKE[k].set(lerp(a[0], b[0], s), lerp(a[1], b[1], s), lerp(a[2], b[2], s)); }
  // smoke, foam and wakes take the storm's grey: walking every particle system is not free, so only in steps
  if (Math.abs(s - st.glowS) > .04 || (s >= .999 && st.glowS < .999) || st.applied === -1) { st.glowS = s;
    for (let i = 0; i < 3; i++) _glow[i] = lerp(L.glow[i], X.glow[i], s);
    [GLOW.r, GLOW.g, GLOW.b] = _glow;
    for (const ps of scene.particleSystems) if (ps.blendMode !== B.ParticleSystem.BLENDMODE_ADD && !ps.painted) tintParticles(ps, _glow);
    for (const m of scene.materials) { if (m.name !== 'foamM') continue;
      // foam lies on dark water under a grey sky: dimmer and greyer than the smoke's tint
      const wk = 1 - .15 * s;
      m._em0 ??= [m.emissiveColor.r, m.emissiveColor.g, m.emissiveColor.b]; m.emissiveColor.set(m._em0[0] * _glow[0] * wk, m._em0[1] * _glow[1] * wk, m._em0[2] * _glow[2] * wk); } }
  // the ships' ambient light and reflections come from a picture of the sky: take it again when the storm has moved on
  // enough (never during a flash, never more than every 2 s; once more when it settles)
  st.probeT += dt;
  if (probe && f < .01 && (st.probeT > 2 || st.applied === -1) && (Math.abs(s - st.probeS) > .07 || (Math.abs(s - st.probeS) > .004 && Math.abs(W.target - W.storm) < .003))) {
    st.probeS = s; st.probeT = 0; probe.cubeTexture.resetRefreshCounter(); }
  st.applied = s;
}
// dev-only: the weather state and the flash hook, for test scripts (the module a script imports may not be the game's own)
if (import.meta.env.DEV) window.__storm = { W, flashAt, PAL };
