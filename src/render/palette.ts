// @ts-nocheck
// The colours of the sky and sea for a time of day, read by the sky and sea shaders (GLSL and WGSL) as uniforms.
// PAL is the live palette the battle draws with; light.ts copies one of the battle's lights into it.
import { Vector3 as V3, Vector4 as V4 } from '../babylon';

/** zen, hor: sky at the zenith and at the horizon. sunC: the glow about the sun. disc: the sun's disc (and its glitter
 *  on the water, a third as bright). cloud, cloudLit: clouds away from and toward the sun. low: below the horizon.
 *  foamC: foam and white water. look: x haze thickness, y depth of the water's colour, z glow about the sun,
 *  w the band of light along the horizon under the sun. */
/** The raid's morning (land/view.ts draws with this one, by the plain sky of skyCol; the battle's lights are below). */
export const DAWN = { zen: [.14, .28, .48], hor: [.86, .81, .71], sunC: [1, .72, .42], disc: [3, 2.4, 1.6], cloud: [.96, .9, .82], cloudLit: [1, .86, .66],
  low: [.24, .33, .38], foamC: [.86, .9, .9], look: [1, 1, 1, 0], nite: [0, 0, 0, 0] };
/** The battle's lights. Their skies are pictures (render/sky.ts): here is what goes with each. disc is the disc's own
 *  light, low and foamC as above, and
 *  discK: the disc's size (radians), 1 for the moon, how many stars show, how broad the light lies on the water.
 *  glint: the sun's or moon's light on the water, and the brightest it may be. deepC: the water's own colour, and how much
 *  light comes through the crests. zen, hor, sunC, cloud, cloudLit and look serve only while a storm comes over (skyCol).
 *  DAY: a clear trade-wind day, deep blue overhead, white clouds along the horizon and a bright blue sea. */
export const DAY = { zen: [.12, .3, .56], hor: [.7, .75, .78], sunC: [.5, .42, .3], disc: [40, 38, 34], cloud: [.86, .88, .9], cloudLit: [1, .95, .86],
  low: [.03, .12, .19], foamC: [.9, .94, .96], look: [.45, 1, .5, 0], nite: [0, 0, 0, 0],
  discK: [.0096, 0, 0, .65], glint: [2.3, 2.2, 2, 1.7], deepC: [.012, .098, .165, 1] };
/** Late afternoon: a low gold sun, tall clouds, warm haze on the horizon, a road of gold on the water. */
export const GOLDEN = { zen: [.12, .22, .38], hor: [.72, .52, .32], sunC: [1, .66, .34], disc: [40, 32, 20], cloud: [.8, .72, .66], cloudLit: [1, .82, .58],
  low: [.1, .13, .15], foamC: [.95, .88, .78], look: [.55, 1, .8, .3], nite: [0, 0, 0, 0],
  discK: [.0096, 0, 0, .55], glint: [1.5, .86, .36, 1.5], deepC: [.011, .06, .1, .9] };
/** Sunset: the sun on the sea's edge, clouds on fire, a muted grey-blue overhead, and a road of fire on the water. */
export const DUSK = { zen: [.1, .08, .18], hor: [.8, .4, .28], sunC: [1, .46, .16], disc: [26, 13, 4.2], cloud: [.28, .2, .25], cloudLit: [1, .5, .26],
  low: [.1, .085, .085], foamC: [.64, .54, .49], look: [.6, .42, 1, 1], nite: [0, 0, 0, 0],
  discK: [.0148, 0, 0, .85], glint: [3, 1.3, .42, 2.6], deepC: [.008, .031, .042, .4] };
/** After sunset: no sun, soft gold along the horizon, grey-blue above; the sea takes the sky's colours. */
export const AFTERGLOW = { zen: [.12, .15, .28], hor: [.72, .46, .32], sunC: [.6, .3, .2], disc: [0, 0, 0], cloud: [.2, .19, .26], cloudLit: [.8, .42, .4],
  low: [.058, .056, .07], foamC: [.44, .44, .48], look: [.6, .3, .6, .8], nite: [0, 0, 0, 0],
  discK: [0, 0, .1, 1], glint: [0, 0, 0, 1], deepC: [.005, .022, .044, .25] };
/** Night: a full moon (sunDir is the moon then), clouds with silver edges, stars, and it is properly dark: no haze along
 *  the horizon, the sea nearly black but for the moon's narrow road, ships known by their sails. */
export const NIGHT = { zen: [.0025, .0045, .011], hor: [.008, .013, .026], sunC: [.1, .14, .22], disc: [3.2, 3.15, 3], cloud: [.012, .016, .026], cloudLit: [.14, .18, .27],
  low: [.002, .004, .009], foamC: [.05, .068, .1], look: [.6, .16, .5, .5], nite: [0, 0, 0, 4],
  discK: [.0157, 1, .5, .45], glint: [.05, .064, .088, .4], deepC: [.0006, .0025, .006, .06] };

/** The storm (light.ts blends it over the time of day by W.storm): a low, heavy overcast of slate with umber and olive
 *  in it, the horizon lost in grey rain, no sun to be seen but a paler rift toward it; the sea dark grey-green under it
 *  and its foam standing out white. STORM over the day, STORM_DUSK over the dusk (the rift low in the west, copper). */
export const STORM = { zen: [.36, .385, .39], hor: [.54, .565, .55], sunC: [.9, .84, .7], disc: [0, 0, 0], cloud: [.28, .29, .29], cloudLit: [.8, .78, .7],
  low: [.17, .2, .19], foamC: [.8, .83, .81], look: [2.2, .5, .55, 0], discK: [0, 0, 0, 1], glint: [0, 0, 0, 1], deepC: [.0116, .0588, .104, .5] };
export const STORM_DUSK = { zen: [.14, .14, .16], hor: [.33, .29, .27], sunC: [.95, .48, .22], disc: [0, 0, 0], cloud: [.14, .12, .12], cloudLit: [.78, .44, .23],
  low: [.13, .11, .11], foamC: [.56, .52, .5], look: [2.1, .4, .6, .3], discK: [0, 0, 0, 1], glint: [0, 0, 0, 1], deepC: [.0092, .047, .0832, .4] };
/** The storm at night: black overcast, a faint grey where the moon is behind it, the sea black, the foam grey-white;
 *  the lightning shows it all. */
export const STORM_NIGHT = { zen: [.006, .0068, .009], hor: [.013, .015, .019], sunC: [.075, .085, .108], disc: [0, 0, 0], cloud: [.007, .0078, .0098], cloudLit: [.04, .045, .056],
  low: [.003, .0035, .0045], foamC: [.1, .112, .122], look: [2., .3, .5, 0], nite: [0, 0, 0, 4], discK: [0, 0, 0, 1], glint: [0, 0, 0, 1], deepC: [.0016, .0075, .0135, .1] };

/** storm and stormB are not part of a time of day's palette: light.ts writes them every frame while there is weather.
 *  storm: x cloud cover 0..1 (W.storm), y darkness (W.dark), z the lightning's flash (W.flash), w the flash's bearing
 *  (radians, atan2(x, z); > 9 = all round). stormB: xy how far the clouds have driven (integrated wind), zw the
 *  direction the wind blows toward (unit x, z). All zero in fair weather: the shaders skip the storm then. */
export const STORM_UNIFORMS = ['storm', 'stormB'];
/** eye (light.ts writes it every frame; the WebGL sky and sea read it): x the camera's height, y where the sea's haze
 *  begins (its focus), z the nearest distance from the camera to the edge of the drawn patch of sea (0: no far sea). The
 *  sky paints the open sea beyond the patch below the horizon, hazed alike, so the patch never shows an edge. */
/** nite (night only; zero by day): x how many stars show (y, z, w unused).
 *  gunP: where the gunfire nearest the camera is lighting the sea (world x, y, z) and how brightly (w). night.ts writes
 *  gunP every frame while there is firing in the dark. */
export const NIGHT_UNIFORMS = ['nite', 'gunP'];
export const PAL_UNIFORMS = ['zen', 'hor', 'sunC', 'disc', 'cloud', 'cloudLit', 'low', 'foamC', 'look', ...STORM_UNIFORMS, 'eye', ...NIGHT_UNIFORMS];
/** Only for shaders that draw with the battle's pictured skies (render/sky.ts). bakeK is not part of a light's palette:
 *  light.ts writes it every frame (the sun's bearing, the clouds' drift, their scale, how much of them shows). */
export const SKY_UNIFORMS = ['bakeK', 'discK', 'glint', 'deepC'];
const V4K = new Set(['look', ...STORM_UNIFORMS, 'eye', ...NIGHT_UNIFORMS, ...SKY_UNIFORMS]), ALL = [...PAL_UNIFORMS, ...SKY_UNIFORMS];
export const isV4 = k => V4K.has(k);
const make = p => Object.fromEntries(ALL.map(k => [k, V4K.has(k) ? new V4(...(p[k] || [0, 0, 0, 0])) : new V3(...p[k])]));
/** The palette the battle sky and sea draw with (Vector3/Vector4, changed in place). */
export const PAL = make(DAY);
export const DAY_PAL = make(DAWN);
/** Copy a time of day's palette into PAL (the storm uniforms are left alone). */
export function setPal(p) { for (const k of ALL) if (p[k]) PAL[k].fromArray(p[k]); }
/** A palette of its own, to be kept in step with another (copyPal): the raid's, which lies turned against the battle's (land/daylight.ts). */
export const clonePal = (p = PAL) => Object.fromEntries(ALL.map(k => [k, p[k].clone()]));
export function copyPal(from, to) { for (const k of ALL) to[k].copyFrom(from[k]); }
/** Blend two palettes into PAL (f = 0: a, 1: b), without allocating. */
export function mixPal(a, b, f) { for (const k of ALL) { const x = a[k], y = b[k]; if (!x || !y) continue; const o = PAL[k];
  o.x = x[0] + (y[0] - x[0]) * f; o.y = x[1] + (y[1] - x[1]) * f; o.z = x[2] + (y[2] - x[2]) * f; if (x.length > 3) o.w = x[3] + (y[3] - x[3]) * f; } }
export function applyPal(mat, pal = PAL) { for (const k of PAL_UNIFORMS) V4K.has(k) ? mat.setVector4(k, pal[k]) : mat.setVector3(k, pal[k]); }
/** The palette for a shader that draws with the pictured skies: the four more it needs. */
export function applySky(mat, pal = PAL) { applyPal(mat, pal); for (const k of SKY_UNIFORMS) mat.setVector4(k, pal[k]); }
/** How unlit white things (smoke, foam, wakes) are tinted by the light: white by day, copper at dusk. light.ts sets it. */
export const GLOW = { r: 1, g: 1, b: 1 };
/** Powder smoke's light (smokePaint.ts): sun on the lit side, sky in the shadows, and the glow through thin smoke. */
export const SMOKE_DAY = { sun: [1, .96, .88], amb: [.4, .45, .56], rim: [1, .93, .8] };
export const SMOKE_GOLDEN = { sun: [1, .84, .62], amb: [.38, .4, .5], rim: [1, .8, .5] };
export const SMOKE_AFTERGLOW = { sun: [.68, .57, .52], amb: [.29, .3, .36], rim: [.74, .56, .46] };
export const SMOKE_DUSK = { sun: [1, .64, .38], amb: [.3, .26, .36], rim: [1, .56, .24] };
/** Powder smoke under the storm: no sun on it, the grey of the overcast all round. */
export const SMOKE_STORM = { sun: [.62, .64, .63], amb: [.36, .38, .38], rim: [.7, .7, .66] };
/** Powder smoke by moonlight: grey-blue on the lit side, nearly black in its shadows; the gun flashes light it (night.ts). */
export const SMOKE_NIGHT = { sun: [.12, .145, .2], amb: [.016, .022, .038], rim: [.16, .19, .27] };
export const SMOKE_STORM_NIGHT = { sun: [.07, .076, .088], amb: [.02, .022, .026], rim: [.08, .086, .1] };
export const SMOKE = { sun: new V3(...SMOKE_DAY.sun), amb: new V3(...SMOKE_DAY.amb), rim: new V3(...SMOKE_DAY.rim) };
export function setSmoke(s) { for (const k of ['sun', 'amb', 'rim']) SMOKE[k].fromArray(s[k]); }
