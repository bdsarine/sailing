// @ts-nocheck
// The time of day for a battle: the sun's height and colour, the sky and sea palette, the fill light, the haze over the
// ships, the camera's exposure and bloom, and the tint of the smoke and foam. Day is the clear trade-wind afternoon;
// dusk is the sun a hand's breadth above the western sea, the sky copper under violet, the haze thick and warm,
// ships backlit against the glare and a road of fire on the water.
import { B, V3, C3, D2R, scene } from './core';
import { sunDir } from './world';
import { hemi, sun, pipe } from './camera';
import { probe, shadows } from './lighting';
import { DAY, DUSK, STORM, STORM_DUSK, PAL, setPal, mixPal, GLOW, SMOKE, SMOKE_DAY, SMOKE_DUSK, SMOKE_STORM, setSmoke } from '../render/palette';

const LIGHTS = {
  day: { name: 'Day', el: 17, az: 228, pal: DAY, sun: [1, .86, .66], sunI: 2.1, hemiD: [.75, .85, 1], hemiG: [.12, .2, .24], hemiI: .18, env: .9,
    fog: [.86, .8, .7], fogD: .0007, exp: 1.08, con: 1.12, vig: [.05, .08, .12], vigW: 1.6, bloomT: .9, bloomW: .22, glow: [1, 1, 1], shadow: .25, smoke: SMOKE_DAY },
  dusk: { name: 'Dusk', el: 4.5, az: 266, pal: DUSK, sun: [1, .56, .27], sunI: 2.0, hemiD: [.55, .46, .66], hemiG: [.07, .05, .07], hemiI: .26, env: 1.1,
    fog: [.5, .34, .3], fogD: .0012, exp: 1.04, con: 1.2, vig: [.12, .05, .04], vigW: 2.2, bloomT: .62, bloomW: .4, glow: [.74, .54, .46], shadow: .3, smoke: SMOKE_DUSK },
};
/** The storm's light, blended over the time of day by W.storm (light.ts stormLight): the sun dimmed and diffused behind
 *  the overcast, cooler; a grey sky's light all round; a close grey-green haze; lower contrast but deep darks; no glare. */
const STORM_LIGHTS = {
  day: { pal: STORM, sun: [.8, .84, .84], sunI: .38, hemiD: [.62, .68, .68], hemiG: [.1, .12, .11], hemiI: .36, env: 1.25,
    fogD: .0017, exp: 1.02, con: 1.04, vig: [.02, .03, .03], vigW: 2.4, bloomT: 1.4, bloomW: .1, glow: [.7, .74, .73], shadow: .88, smoke: SMOKE_STORM },
  dusk: { pal: STORM_DUSK, sun: [.8, .62, .5], sunI: .28, hemiD: [.42, .4, .44], hemiG: [.06, .05, .05], hemiI: .38, env: 1.3,
    fogD: .0019, exp: 1.02, con: 1.08, vig: [.04, .03, .03], vigW: 2.6, bloomT: 1.1, bloomW: .16, glow: [.5, .45, .43], shadow: .88, smoke: SMOKE_STORM },
};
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

/** Light the battle for a time of day ('day' or 'dusk'). */
export function setLight(which) {
  light = which; const L = LIGHTS[which]; const b = document.getElementById('lightb'); if (b) b.textContent = 'Light: ' + L.name;
  const el = L.el * D2R, az = L.az * D2R;
  sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  sun.direction = sunDir.scale(-1); sun.position = sun.direction.scale(-400); sun.diffuse = new C3(...L.sun); sun.intensity = L.sunI;
  hemi.diffuse = new C3(...L.hemiD); hemi.groundColor = new C3(...L.hemiG); hemi.intensity = L.hemiI;
  setPal(L.pal); setSmoke(L.smoke);
  scene.fogColor = new C3(...L.fog); scene.fogDensity = L.fogD;
  const ip = pipe.imageProcessing; ip.exposure = L.exp; ip.contrast = L.con; ip.vignetteColor = new B.Color4(...L.vig, 0); ip.vignetteWeight = L.vigW;
  pipe.bloomThreshold = L.bloomT; pipe.bloomWeight = L.bloomW;
  if (shadows) shadows.darkness = L.shadow;
  // unlit white things take the colour of the light
  [GLOW.r, GLOW.g, GLOW.b] = L.glow;
  for (const ps of scene.particleSystems) if (ps.blendMode !== B.ParticleSystem.BLENDMODE_ADD && !ps.painted) tintParticles(ps, L.glow);
  for (const m of scene.materials) { if (m.name !== 'wakeM' && m.name !== 'foamM') continue;
    m._em0 ??= [m.emissiveColor.r, m.emissiveColor.g, m.emissiveColor.b]; m.emissiveColor = new C3(m._em0[0] * L.glow[0], m._em0[1] * L.glow[1], m._em0[2] * L.glow[2]); }
  // the ships' ambient light and reflections come from a picture of the sky: take it again
  if (probe) { scene.environmentIntensity = L.env; probe.cubeTexture.resetRefreshCounter(); }
  st.applied = -1; st.probeS = 0; // the storm, if there is one, is laid over this afresh
}
export const reapplyLight = () => setLight(light);
/** A time of day for a new battle: ?dusk or ?day in the address to choose, otherwise dusk about one fight in three. */
export function pickLight() { const q = location.search; setLight(/dusk/.test(q) ? 'dusk' : /[?&]day/.test(q) ? 'day' : Math.random() < .35 ? 'dusk' : 'day'); }
export const toggleLight = () => setLight(light === 'day' ? 'dusk' : 'day');
/** A few words for the battle's opening line. */
export const lightSay = () => light === 'dusk' ? ' The sun is low over the sea and the light is going.' : '';

/* ================= the storm over the time of day, and the lightning's light ================= */
import { W } from './weather';
import { windTo } from './world';

const lerp = (a, b, f) => a + (b - a) * f;
const mix3 = (o, a, b, f) => { o.r = a[0] + (b[0] - a[0]) * f; o.g = a[1] + (b[1] - a[1]) * f; o.b = a[2] + (b[2] - a[2]) * f; return o; };
/** applied: the storm level the light was last laid at (-1: not yet); probeS / probeT: the level the sky probe was
 *  last taken at, and when; glowS: the level the smoke and foam were last tinted at; drift: the clouds' travel. */
const st = { applied: -1, probeS: 0, probeT: 0, glowS: 0, drift: [0, 0], bearing: 99 };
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
  const s = W.storm < .002 ? 0 : Math.min(1, W.storm), f = Math.max(0, Math.min(1.5, W.flash || 0)), dark = Math.max(0, Math.min(1, W.dark || 0));
  // the clouds drive with the wind (the shaders read the travel; faster in a gale)
  st.drift[0] += windTo.x * dt * (.004 + .012 * s + .006 * (W.gale || 0)); st.drift[1] += windTo.z * dt * (.004 + .012 * s + .006 * (W.gale || 0));
  if (s === 0 && f === 0) {
    if (st.applied !== 0 && st.applied !== -1) setLight(light);  // back to fair weather: the time of day as it was (and its sky probe)
    st.applied = 0; PAL.storm.set(0, 0, 0, 99); return; }
  const L = LIGHTS[light], X = STORM_LIGHTS[light];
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
  if (fl > 0) { const k = fl / (1 + fl); hemi.diffuse.r = lerp(hemi.diffuse.r, FLASH_HEMI[0], k); hemi.diffuse.g = lerp(hemi.diffuse.g, FLASH_HEMI[1], k); hemi.diffuse.b = lerp(hemi.diffuse.b, FLASH_HEMI[2], k);
    hemi.intensity += .75 * fl; hemi.groundColor.r += .05 * fl; hemi.groundColor.g += .06 * fl; hemi.groundColor.b += .08 * fl; }
  // the haze over the ships matches the sea's haze: the horizon of the sky
  const fogK = (1 - .22 * dark * s);
  scene.fogColor.r = lerp(L.fog[0], PAL.hor.x * fogK, s) + .1 * fl; scene.fogColor.g = lerp(L.fog[1], PAL.hor.y * fogK, s) + .12 * fl; scene.fogColor.b = lerp(L.fog[2], PAL.hor.z * fogK, s) + .15 * fl;
  scene.fogDensity = lerp(L.fogD, X.fogD, s) * (1 + .25 * dark * s);
  const ip = pipe.imageProcessing; ip.exposure = lerp(L.exp, X.exp, s) * (1 - .06 * dark * s) + .22 * fl; ip.contrast = lerp(L.con, X.con, s);
  mix3(ip.vignetteColor, L.vig, X.vig, s); ip.vignetteWeight = lerp(L.vigW, X.vigW, s);
  pipe.bloomThreshold = lerp(L.bloomT, X.bloomT, s); pipe.bloomWeight = lerp(L.bloomW, X.bloomW, s);
  if (shadows) shadows.darkness = lerp(L.shadow, X.shadow, s);
  if (probe) scene.environmentIntensity = lerp(L.env, X.env, s) * dk + .6 * fl;
  for (const k of ['sun', 'amb', 'rim']) { const a = L.smoke[k], b = X.smoke[k]; SMOKE[k].set(lerp(a[0], b[0], s), lerp(a[1], b[1], s), lerp(a[2], b[2], s)); }
  // smoke, foam and wakes take the storm's grey: walking every particle system is not free, so only in steps
  if (Math.abs(s - st.glowS) > .04 || (s >= .999 && st.glowS < .999) || st.applied === -1) { st.glowS = s;
    for (let i = 0; i < 3; i++) _glow[i] = lerp(L.glow[i], X.glow[i], s);
    [GLOW.r, GLOW.g, GLOW.b] = _glow;
    for (const ps of scene.particleSystems) if (ps.blendMode !== B.ParticleSystem.BLENDMODE_ADD && !ps.painted) tintParticles(ps, _glow);
    for (const m of scene.materials) { if (m.name !== 'wakeM' && m.name !== 'foamM') continue;
      m._em0 ??= [m.emissiveColor.r, m.emissiveColor.g, m.emissiveColor.b]; m.emissiveColor.set(m._em0[0] * _glow[0], m._em0[1] * _glow[1], m._em0[2] * _glow[2]); } }
  // the ships' ambient light and reflections come from a picture of the sky: take it again when the storm has moved on
  // enough (never during a flash, never more than every 2 s; once more when it settles)
  st.probeT += dt;
  if (probe && f < .01 && (st.probeT > 2 || st.applied === -1) && (Math.abs(s - st.probeS) > .07 || (Math.abs(s - st.probeS) > .004 && Math.abs(W.target - W.storm) < .003))) {
    st.probeS = s; st.probeT = 0; probe.cubeTexture.resetRefreshCounter(); }
  st.applied = s;
}
// dev-only: the weather state and the flash hook, for test scripts (the module a script imports may not be the game's own)
if (import.meta.env.DEV) window.__storm = { W, flashAt, PAL };
