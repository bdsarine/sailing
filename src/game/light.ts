// @ts-nocheck
// The time of day for a battle: the sun's height and colour, the sky and sea palette, the fill light, the haze over the
// ships, the camera's exposure and bloom, and the tint of the smoke and foam. Day is the clear trade-wind afternoon;
// dusk is the sun a hand's breadth above the western sea, the sky copper under violet, the haze thick and warm,
// ships backlit against the glare and a road of fire on the water.
import { B, V3, C3, D2R, scene } from './core';
import { sunDir } from './world';
import { hemi, sun, pipe } from './camera';
import { probe, shadows } from './lighting';
import { DAY, DUSK, setPal, GLOW, SMOKE_DAY, SMOKE_DUSK, setSmoke } from '../render/palette';

const LIGHTS = {
  day: { name: 'Day', el: 17, az: 228, pal: DAY, sun: [1, .86, .66], sunI: 2.1, hemiD: [.75, .85, 1], hemiG: [.12, .2, .24], hemiI: .18, env: .9,
    fog: [.86, .8, .7], fogD: .0007, exp: 1.08, con: 1.12, vig: [.05, .08, .12], vigW: 1.6, bloomT: .9, bloomW: .22, glow: [1, 1, 1], shadow: .25, smoke: SMOKE_DAY },
  dusk: { name: 'Dusk', el: 4.5, az: 266, pal: DUSK, sun: [1, .56, .27], sunI: 2.0, hemiD: [.55, .46, .66], hemiG: [.07, .05, .07], hemiI: .26, env: 1.1,
    fog: [.5, .34, .3], fogD: .0012, exp: 1.04, con: 1.2, vig: [.12, .05, .04], vigW: 2.2, bloomT: .62, bloomW: .4, glow: [.74, .54, .46], shadow: .3, smoke: SMOKE_DUSK },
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
}
export const reapplyLight = () => setLight(light);
/** A time of day for a new battle: ?dusk or ?day in the address to choose, otherwise dusk about one fight in three. */
export function pickLight() { const q = location.search; setLight(/dusk/.test(q) ? 'dusk' : /[?&]day/.test(q) ? 'day' : Math.random() < .35 ? 'dusk' : 'day'); }
export const toggleLight = () => setLight(light === 'day' ? 'dusk' : 'day');
/** A few words for the battle's opening line. */
export const lightSay = () => light === 'dusk' ? ' The sun is low over the sea and the light is going.' : '';
