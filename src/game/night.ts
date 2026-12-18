// @ts-nocheck
// Night battles: the moon is the only steady light (light.ts NIGHT puts it where the sun would be), and every gun that
// fires throws a flash into the dark. A flash here does four cheap things, all faded out within about half a second:
//   - a glare sprite at the muzzle, sized to the distance, so a gun miles off still shows as a spark on the horizon;
//   - one shared point light (the "gun lamp") at the brightest flash near the camera, so her hull, sails and her
//     neighbour's side light up orange for an instant;
//   - the powder smoke around the flash glows from inside (fx.ts packs the glow into each puff, smokePaint.ts draws it);
//   - the sky's haze low over the sea toward the firing glows, and the sea around the firing ship takes the light
//     (palette.ts nite and gunP, read by the sky and sea shaders), so a far-off action reads as flashes in the distance.
// Nothing here runs by day: the lamp is switched off and the shaders skip it all while nite.y and gunP.w are 0.
import { B, V3, C3, scene } from './core';
import { PAL } from '../render/palette';
import { fx, burst, smokeHook } from './fx';

/** on: the battle is fought at night (light.ts setLight). */
export const NIGHT = { on: false };
/** Flashes still burning: world position, age t (s), strength k (by the gun's shot weight), a little flicker. */
const FL = [], ACT = [];
let lamp = null, glare = null;
/** The gun lamp's reach (m) and brightness for a full flash (StandardMaterial-style falloff, so the PBR hulls and the
 *  StandardMaterial flags and shot take it alike). */
const LAMP_RANGE = 60, LAMP_I = 3.2;
/** How far (m) a flash lights the smoke around it, and how strongly. */
const SMOKE_R = 16, SMOKE_K = 1.4;

function make() {
  lamp = new B.PointLight('gunLamp', new V3(0, -200, 0), scene);
  lamp.diffuse = new C3(1, .58, .28); lamp.specular = new C3(.7, .4, .2); lamp.intensity = 0; lamp.range = LAMP_RANGE;
  lamp.falloffType = B.Light.FALLOFF_STANDARD;
  glare = fx('glare', 400, { minSize: 4, maxSize: 4, minLifeTime: .09, maxLifeTime: .15, blendMode: B.ParticleSystem.BLENDMODE_ADD,
    color1: new B.Color4(1, .78, .5, 1), color2: new B.Color4(1, .62, .32, 1), colorDead: new B.Color4(1, .35, .08, 0) });
  smokeHook.glow = smokeGlow; smokeHook.active = () => NIGHT.on && ACT.length > 0;
}

/** Fight at night or not (light.ts). The lamp is made the first time, and switched off by day so it costs nothing. */
export function setNight(on) {
  NIGHT.on = on;
  if (on && !lamp) make();
  if (lamp) lamp.setEnabled(on);
  if (!on) { FL.length = 0; ACT.length = 0; PAL.nite.y = 0; PAL.gunP.w = 0; }
}

/** A gun fires (gunnery.ts discharge): mz the muzzle, out the way the gun points (unit), lb its shot weight. */
export function gunFlash(mz, out, lb = 6) {
  if (!NIGHT.on || !glare) return;
  if (FL.length > 48) FL.shift();
  const k = Math.min(1.5, .8 + lb / 45);
  FL.push({ x: mz.x + out.x * 2.5, y: mz.y + .6, z: mz.z + out.z * 2.5, t: 0, k, fl: .85 + .3 * Math.random(), s: k });
  const cam = scene.activeCamera, d = cam ? V3.Distance(cam.globalPosition, mz) : 100;
  burst(glare, mz.add(out.scale(1.6)), 1, () => out.scale(3));
  glare.q[glare.q.length - 1].s = Math.max(1.8, d * .032) * (.8 + .4 * Math.random());
}

/** How brightly the flashes light a puff of smoke at p now (for fx.ts). */
function smokeGlow(p) {
  let g = 0;
  for (const f of ACT) { const dx = p.x - f.x, dy = p.y - f.y, dz = p.z - f.z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < SMOKE_R * SMOKE_R * 9) g += f.s * Math.exp(-d2 / (2 * SMOKE_R * SMOKE_R)); }
  return Math.min(3.8, g * SMOKE_K);
}

/** Every frame (main.ts), after the storm's light: age the flashes and lay their light on the lamp, the sky and the sea. */
export function stepNight(dt) {
  if (!NIGHT.on || !lamp) return;
  for (const q of glare.particles) if (q._s) q.size = q._s;
  const cam = scene.activeCamera; if (!cam) return;
  const cp = cam.globalPosition;
  let best = null, bw = 0, sx = 0, sz = 0, sw = 0;
  ACT.length = 0;
  for (let i = FL.length - 1; i >= 0; i--) { const f = FL[i]; f.t += dt;
    if (f.t > .7) { FL.splice(i, 1); continue; }
    // full for the instant of the blast, then gone in a tenth of a second or so, with a flicker as the powder burns
    const s = f.k * f.fl * (f.t < .04 ? 1 : Math.exp(-(f.t - .04) / .09)) * (.9 + .2 * Math.random()); f.s = s;
    const dx = f.x - cp.x, dz = f.z - cp.z, d = Math.hypot(dx, dz) + 1;
    // the lamp and the sea's pool of light go to the brightest flash, near ones counting most
    const wn = s / (1 + (d / 250) * (d / 250)); if (wn > bw) { bw = wn; best = f; }
    // the glow on the haze: the firing well off counts most (close by, the smoke and hulls carry the light)
    const ws = s * Math.min(1, d / 250) / (1 + (d / 3000) * (d / 3000)); sx += dx / d * ws; sz += dz / d * ws; sw += ws;
    if (s > .03) ACT.push(f); }
  if (best && best.s > .01) { lamp.position.set(best.x, best.y + 1.5, best.z); lamp.intensity = LAMP_I * best.s;
    PAL.gunP.set(best.x, best.y, best.z, .35 * best.s); }
  else { lamp.intensity = 0; PAL.gunP.w = 0; }
  if (sw > .005) { const len = Math.hypot(sx, sz);
    PAL.nite.y = .16 * Math.min(4, sw); PAL.nite.z = Math.atan2(sx, sz); PAL.nite.w = 1.5 + 14 * Math.pow(Math.min(1, len / sw), 3); }
  else PAL.nite.y = 0;
}
// dev-only: for test scripts
if (import.meta.env.DEV) window.__night = { NIGHT, FL, gunFlash, setNight, get glare() { return glare; } };
