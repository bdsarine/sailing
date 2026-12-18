// @ts-nocheck
// The colours of the sky and sea for a time of day, read by the sky and sea shaders (GLSL and WGSL) as uniforms.
// PAL is the live palette the battle draws with; light.ts copies DAY or DUSK into it.
import { Vector3 as V3, Vector4 as V4 } from '@babylonjs/core';

/** zen, hor: sky at the zenith and at the horizon. sunC: the glow about the sun. disc: the sun's disc (and its glitter
 *  on the water, a third as bright). cloud, cloudLit: clouds away from and toward the sun. low: below the horizon.
 *  foamC: foam and white water. look: x haze thickness, y depth of the water's colour, z glow about the sun,
 *  w the band of light along the horizon under the sun. */
export const DAY = { zen: [.13, .32, .58], hor: [.93, .82, .66], sunC: [1, .72, .42], disc: [3, 2.4, 1.6], cloud: [.96, .9, .82], cloudLit: [1, .86, .66],
  low: [.32, .42, .48], foamC: [.86, .9, .9], look: [1, 1, 1, 0], nite: [0, 0, 0, 0] };
/** The sun a hand's breadth above the sea: a copper sky going violet overhead, clouds dark against it with burning
 *  edges, thick warm haze that swallows distant ships, and a road of fire on the water under the sun. */
export const DUSK = { zen: [.06, .09, .2], hor: [.82, .52, .38], sunC: [1, .46, .16], disc: [3.6, 1.8, .55], cloud: [.28, .22, .27], cloudLit: [1, .52, .24],
  low: [.4, .28, .28], foamC: [.6, .5, .47], look: [1.35, .42, 1.15, 1.25], nite: [0, 0, 0, 0] };
/** Night: the moon well up over the sea (sunDir is the moon then, and disc its face), a deep blue-black sky with stars,
 *  a pale moonlit haze along the horizon so ships stand out against it, clouds dark with silver edges, the sea nearly
 *  black but for a road of broken silver under the moon. nite.x: how many stars show. */
export const NIGHT = { zen: [.006, .011, .03], hor: [.05, .068, .11], sunC: [.42, .5, .68], disc: [2.4, 2.5, 2.7], cloud: [.03, .038, .055], cloudLit: [.36, .42, .55],
  low: [.012, .02, .032], foamC: [.15, .19, .25], look: [.8, .16, .7, .85], nite: [1, 0, 0, 4] };

/** The storm (light.ts blends it over the time of day by W.storm): a low, heavy overcast of slate with umber and olive
 *  in it, the horizon lost in grey rain, no sun to be seen but a paler rift toward it; the sea dark grey-green under it
 *  and its foam standing out white. STORM over the day, STORM_DUSK over the dusk (the rift low in the west, copper). */
export const STORM = { zen: [.36, .385, .39], hor: [.54, .565, .55], sunC: [.9, .84, .7], disc: [0, 0, 0], cloud: [.28, .29, .29], cloudLit: [.8, .78, .7],
  low: [.17, .2, .19], foamC: [.8, .83, .81], look: [2.2, .5, .55, 0] };
export const STORM_DUSK = { zen: [.14, .14, .16], hor: [.33, .29, .27], sunC: [.95, .48, .22], disc: [0, 0, 0], cloud: [.14, .12, .12], cloudLit: [.78, .44, .23],
  low: [.13, .11, .11], foamC: [.56, .52, .5], look: [2.1, .4, .6, .3] };
/** The storm at night: black overcast, a faint grey where the moon is behind it, the sea black, the foam grey-white;
 *  the lightning shows it all. */
export const STORM_NIGHT = { zen: [.02, .022, .028], hor: [.045, .05, .058], sunC: [.4, .44, .52], disc: [0, 0, 0], cloud: [.025, .027, .032], cloudLit: [.2, .22, .26],
  low: [.012, .014, .016], foamC: [.3, .33, .35], look: [2., .3, .5, 0], nite: [0, 0, 0, 4] };

/** storm and stormB are not part of a time of day's palette: light.ts writes them every frame while there is weather.
 *  storm: x cloud cover 0..1 (W.storm), y darkness (W.dark), z the lightning's flash (W.flash), w the flash's bearing
 *  (radians, atan2(x, z); > 9 = all round). stormB: xy how far the clouds have driven (integrated wind), zw the
 *  direction the wind blows toward (unit x, z). All zero in fair weather: the shaders skip the storm then. */
export const STORM_UNIFORMS = ['storm', 'stormB'];
/** eye (light.ts writes it every frame; the WebGL sky and sea read it): x the camera's height, y where the sea's haze
 *  begins (its focus), z the nearest distance from the camera to the edge of the drawn patch of sea (0: no far sea). The
 *  sky paints the open sea beyond the patch below the horizon, hazed alike, so the patch never shows an edge. */
/** nite (night only; zero by day): x how many stars show; y how bright the glow of gunfire is on the sky and haze, z its
 *  bearing from the camera (radians, atan2(x, z)), w how tightly it is gathered toward that bearing (an exponent).
 *  gunP: where the gunfire nearest the camera is lighting the sea (world x, y, z) and how brightly (w). night.ts writes
 *  y, z, w and gunP every frame while there is firing in the dark. */
export const NIGHT_UNIFORMS = ['nite', 'gunP'];
export const PAL_UNIFORMS = ['zen', 'hor', 'sunC', 'disc', 'cloud', 'cloudLit', 'low', 'foamC', 'look', ...STORM_UNIFORMS, 'eye', ...NIGHT_UNIFORMS];
const V4K = new Set(['look', ...STORM_UNIFORMS, 'eye', ...NIGHT_UNIFORMS]);
export const isV4 = k => V4K.has(k);
const make = p => Object.fromEntries(PAL_UNIFORMS.map(k => [k, V4K.has(k) ? new V4(...(p[k] || [0, 0, 0, 0])) : new V3(...p[k])]));
/** The palette the battle sky and sea draw with (Vector3/Vector4, changed in place). */
export const PAL = make(DAY);
export const DAY_PAL = make(DAY);
/** Copy a time of day's palette into PAL (the storm uniforms are left alone). */
export function setPal(p) { for (const k of PAL_UNIFORMS) if (p[k]) PAL[k].fromArray(p[k]); }
/** Blend two palettes into PAL (f = 0: a, 1: b), without allocating. */
export function mixPal(a, b, f) { for (const k of PAL_UNIFORMS) { const x = a[k], y = b[k]; if (!x || !y) continue; const o = PAL[k];
  o.x = x[0] + (y[0] - x[0]) * f; o.y = x[1] + (y[1] - x[1]) * f; o.z = x[2] + (y[2] - x[2]) * f; if (x.length > 3) o.w = x[3] + (y[3] - x[3]) * f; } }
export function applyPal(mat, pal = PAL) { for (const k of PAL_UNIFORMS) V4K.has(k) ? mat.setVector4(k, pal[k]) : mat.setVector3(k, pal[k]); }
/** How unlit white things (smoke, foam, wakes) are tinted by the light: white by day, copper at dusk. light.ts sets it. */
export const GLOW = { r: 1, g: 1, b: 1 };
/** Powder smoke's light (smokePaint.ts): sun on the lit side, sky in the shadows, and the glow through thin smoke. */
export const SMOKE_DAY = { sun: [1, .96, .88], amb: [.4, .45, .56], rim: [1, .93, .8] };
export const SMOKE_DUSK = { sun: [1, .64, .38], amb: [.3, .26, .36], rim: [1, .56, .24] };
/** Powder smoke under the storm: no sun on it, the grey of the overcast all round. */
export const SMOKE_STORM = { sun: [.62, .64, .63], amb: [.36, .38, .38], rim: [.7, .7, .66] };
/** Powder smoke by moonlight: grey-blue on the lit side, nearly black in its shadows; the gun flashes light it (night.ts). */
export const SMOKE_NIGHT = { sun: [.3, .35, .46], amb: [.05, .065, .1], rim: [.38, .44, .58] };
export const SMOKE_STORM_NIGHT = { sun: [.14, .15, .17], amb: [.05, .055, .06], rim: [.16, .17, .19] };
export const SMOKE = { sun: new V3(...SMOKE_DAY.sun), amb: new V3(...SMOKE_DAY.amb), rim: new V3(...SMOKE_DAY.rim) };
export function setSmoke(s) { for (const k of ['sun', 'amb', 'rim']) SMOKE[k].fromArray(s[k]); }
