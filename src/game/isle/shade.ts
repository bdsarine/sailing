// @ts-nocheck
// How the battle's light falls on the port island's rock and ground. The ships take the sky's light from a picture of the
// sky (game/lighting.ts); the island's plain materials only have the weak fill light, so a face turned from the sun went
// black; and the battle's sun is so strong for them that every face turned toward it, square or slanting, came out the
// same flat white, with no form left in the rock (and at sunset a sickly yellow, its red being cut off first). So here
// the shade is lit by the sky (its colour, and as much of it as the time of day has: light.ts sets hemi, sun and GLOW,
// the storm's too), and a rock face is as bright as it is square to the sun.
//   shade(materials, { top, k }) -> update(): top: how bright the sun may make them by day (1: a face square to it just white;
//     more for the ground, which lies aslant); k: how much of the sky's light their shade gets
import { hemi, sun } from '../camera';
import { GLOW } from '../../render/palette';

/** How much of the sky's light reaches the shade, against the sun's. */
const SKY = .27;
export function shade(materials, { top = 1.12, k = 1 } = {}) {
  const ms = materials.filter(m => m?.emissiveColor).map(m => ({ m, e: m.emissiveColor.clone(), d: null, own: null })); let last = '';
  return () => { const g = (GLOW.r + GLOW.g + GLOW.b) / 3, h = hemi.diffuse, c = sun.diffuse, key = sun.intensity + ',' + g + ',' + h.r + ',' + h.b;
    // (a material's own colour changes once, when its photographs have loaded: kit/ground.ts)
    for (const w of ms) if (w.m.diffuseColor !== w.own) { w.d = w.m.diffuseColor.clone(); w.own = w.m.diffuseColor = w.d.clone(); last = ''; }
    if (key === last) return; last = key;
    const s = Math.min(1, (1.12 + (top - 1.12) * Math.min(1, c.b / c.r)) / Math.max(.01, sun.intensity)), a = SKY * k * g;
    for (const { m, e, d, own } of ms) { m.emissiveColor.set(e.r + h.r * a, e.g + h.g * a, e.b + h.b * a); own.set(d.r * s, d.g * s, d.b * s); } };
}
