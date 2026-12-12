// @ts-nocheck
// The colours of the sky and sea for a time of day, read by the sky and sea shaders (GLSL and WGSL) as uniforms.
// PAL is the live palette the battle draws with; light.ts copies DAY or DUSK into it.
import { Vector3 as V3, Vector4 as V4 } from '@babylonjs/core';

/** zen, hor: sky at the zenith and at the horizon. sunC: the glow about the sun. disc: the sun's disc (and its glitter
 *  on the water, a third as bright). cloud, cloudLit: clouds away from and toward the sun. low: below the horizon.
 *  foamC: foam and white water. look: x haze thickness, y depth of the water's colour, z glow about the sun,
 *  w the band of light along the horizon under the sun. */
export const DAY = { zen: [.13, .32, .58], hor: [.93, .82, .66], sunC: [1, .72, .42], disc: [3, 2.4, 1.6], cloud: [.96, .9, .82], cloudLit: [1, .86, .66],
  low: [.32, .42, .48], foamC: [.86, .9, .9], look: [1, 1, 1, 0] };
/** The sun a hand's breadth above the sea: a copper sky going violet overhead, clouds dark against it with burning
 *  edges, thick warm haze that swallows distant ships, and a road of fire on the water under the sun. */
export const DUSK = { zen: [.06, .09, .2], hor: [.82, .52, .38], sunC: [1, .46, .16], disc: [3.6, 1.8, .55], cloud: [.28, .22, .27], cloudLit: [1, .52, .24],
  low: [.4, .28, .28], foamC: [.6, .5, .47], look: [1.35, .42, 1.15, 1.25] };

export const PAL_UNIFORMS = ['zen', 'hor', 'sunC', 'disc', 'cloud', 'cloudLit', 'low', 'foamC', 'look'];
const make = p => Object.fromEntries(PAL_UNIFORMS.map(k => [k, k === 'look' ? new V4(...p[k]) : new V3(...p[k])]));
/** The palette the battle sky and sea draw with (Vector3/Vector4, changed in place). */
export const PAL = make(DAY);
export const DAY_PAL = make(DAY);
export function setPal(p) { for (const k of PAL_UNIFORMS) PAL[k].fromArray(p[k]); }
/** Blend two palettes into PAL (f = 0: a, 1: b). */
export function mixPal(a, b, f) { for (const k of PAL_UNIFORMS) PAL[k].fromArray(a[k].map((v, i) => v + (b[k][i] - v) * f)); }
export function applyPal(mat, pal = PAL) { for (const k of PAL_UNIFORMS) k === 'look' ? mat.setVector4(k, pal[k]) : mat.setVector3(k, pal[k]); }
/** How unlit white things (smoke, foam, wakes) are tinted by the light: white by day, copper at dusk. light.ts sets it. */
export const GLOW = { r: 1, g: 1, b: 1 };
/** Powder smoke's light (smokePaint.ts): sun on the lit side, sky in the shadows, and the glow through thin smoke. */
export const SMOKE_DAY = { sun: [1, .96, .88], amb: [.4, .45, .56], rim: [1, .93, .8] };
export const SMOKE_DUSK = { sun: [1, .64, .38], amb: [.3, .26, .36], rim: [1, .56, .24] };
export const SMOKE = { sun: new V3(...SMOKE_DAY.sun), amb: new V3(...SMOKE_DAY.amb), rim: new V3(...SMOKE_DAY.rim) };
export function setSmoke(s) { for (const k of ['sun', 'amb', 'rim']) SMOKE[k].fromArray(s[k]); }
