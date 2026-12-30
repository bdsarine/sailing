// @ts-nocheck
// The gear of Basse-Terre: the buccaneers' grills and hides, the planters' tobacco, what lies in yards and on the beach. The hides, the grill, the hammock,
// the pot, the pig and the rest that the poor towns had in common are drawn in towns/rustic.ts and towns/flora.ts; casks and chests in english/props.ts.
// y 0 is the ground.
import { OAK, OAKD, mul, mix, h2 } from '../english/parts';
import { leafSlope, pole, wattle, hide, LEAF, POLE, POLED } from '../towns/rustic';
import { plot, stumps } from '../towns/flora';
import { crag, ROCK } from './landmarks';
import { gnd, draped, lifted } from './houses';

const LEAFT = [.30, .42, .16], CURED = [.36, .23, .12];
/** One thick coil of rolled tobacco, standing or on its side. */
const roll = (K, s, y, t, r = .24, h = .52, c = CURED) => { const n = K.FAR ? 1 : 3; for (let i = 0; i < n; i++) K.drum('WD', s, y + h * i / n, t, r * (i % 2 ? 1 : .955), r * (i % 2 ? .955 : 1), h / n, 9, mul(c, .85 + .3 * h2(i, s)), i === n - 1); };
/** The tobacco spinner's place: a winding frame with its crank, leaf in a heap, finished rolls. Rollers were paid with a tenth of what they rolled. */
export function spinner(P) { const K = lifted(P, -.5, 0), H = lifted(P, -.5, 1.4); for (const s of [-.9, -.1]) { K.box('wood', [s - .06, s + .06], [-.1, 1.05], [-.06, .06], OAKD); K.box('wood', [s - .08, s + .08], [-.12, .10], [-.5, .5], OAKD, ''); } K.bar([-1.05, .9, 0], [.25, .9, 0], .05, OAK, 6); K.bar([.25, .9, 0], [.25, .62, .16], .03, OAK, 4); K.bar([.25, .62, .16], [.46, .62, .16], .03, OAK, 4); K.bar([-.80, .9, 0], [-.2, .9, 0], .19, CURED, 8); K.line([-.4, 1.05, 0], [-.5, .5, 1.2], .1, .03, CURED);
  for (let i = 0; i < (K.FAR ? 6 : 34); i++) { const a = i * 2.4, q = .55 * Math.sqrt(i / 34), s = -.5 + Math.cos(a) * q, t = 1.4 + Math.sin(a) * q, y = .05 + .30 * (1 - i / 34), c = mul(mix(CURED, [.46, .44, .20], h2(i, 1) < .3 ? .6 : 0), .8 + .6 * h2(i, 2)); H.put('CL', [[s, y, t], [s + Math.cos(a) * .34, y - .02, t + Math.sin(a) * .34], [s + Math.cos(a + .5) * .26, y + .07, t + Math.sin(a + .5) * .26]], [[.1, .1], [.2, .1], [.1, .2]], c, [0, 1, 0]); }
  for (const [s, y, t] of [[.95, 0, .2], [1.45, 0, .35], [1.15, 0, .75], [1.2, .52, .4]]) roll(lifted(P, 1.2, .4), s, y, t); K.solid(.1, .6, 2.8, 2); }
/** Rolls of tobacco stacked for shipping on two poles. */
export function rolls(K) { for (const t of [-.3, .3]) K.bar([-1, .06, t], [1, .06, t], .06, POLED, 4); for (let i = 0; i < 6; i++) roll(K, -.85 + (i % 4) * .54 + (i > 3 ? .27 : 0), .12 + (i > 3 ? .53 : 0), (h2(i, 1) - .5) * .12); for (let i = 0; i < 3; i++) roll(K, -.6 + i * .56, .12, .58, .23, .5, mul(CURED, 1.15)); K.solid(0, .2, 2.2, 1.2); }
/** A seedbed, 12 feet square, with a low fence and a shade of palm leaf laid over it on forks. */
export function seedbed(K, b) { const x = b.w / 2, d = b.d, h = .85; K.put('CB', [[-x, .10, -d / 2], [x, .10, -d / 2], [x, .10, d / 2], [-x, .10, d / 2]], [[0, 0], [2, 0], [2, 2], [0, 2]], [.38, .29, .22], [0, 1, 0]); for (const [a, c] of [[[-x, -d / 2], [x, -d / 2]], [[x, -d / 2], [x, d / 2]], [[x, d / 2], [-x, d / 2]], [[-x, d / 2], [-x, -d / 2]]]) K.bar([a[0], .10, a[1]], [c[0], .10, c[1]], .11, mul(OAK, .8), 5);
  if (!K.FAR) for (let i = 0; i < 90; i++) { const s = (h2(i, 1) - .5) * (b.w - .3), t = (h2(i, 2) - .5) * (d - .3), a = i, c = mul(LEAFT, .9 + .6 * h2(i, 3)); K.put('CL', [[s - .09 * Math.cos(a), .20, t - .09 * Math.sin(a)], [s, .13, t + .05], [s + .09 * Math.cos(a), .21, t + .09 * Math.sin(a)]], [[.1, .1], [.2, .1], [.1, .2]], c, [0, 1, 0]); }
  for (const s of [-x, 0, x]) for (const t of [-d / 2, d / 2]) K.bar([s, -.1, t], [s, h, t], .04, POLE, 4); for (const s of [-x, 0, x]) pole(K, [s, h, -d / 2 - .2], [s, h, d / 2 + .2], .035); leafSlope(K, [-x - .15, h + .03, -d / 2 - .1], [x * .35, h + .03, -d / 2 - .1], [x * .35, h + .10, d / 2 + .1], [-x - .15, h + .10, d / 2 + .1], { col: LEAF[1], sag: .02, lift: .12 }); K.solid(0, 0, b.w, d); }
/** A clearing planted with tobacco between the stumps, as new ground was. b.w, b.d, b.n: stumps */
export function tobacco(K, b) { field(K, { ...b, crop: 'tobacco' }); if (K.FAR) return; const n = b.n ?? 4, w = b.w, d = b.d, D = draped(K); for (let i = 0; i < n; i++) { const s = (h2(i, w, 1) - .5) * w * .92, t = d * (.08 + .84 * h2(i, d, 2)), r = .20 + .16 * h2(i, 3), h = .35 + .4 * h2(i, 4); D.drum('WD', s, -.1, t, r * 1.3, r, h + .1, 7, mul([.36, .31, .26], .8 + .4 * h2(i, 5)), true); } }
/** A dug plot in rows (towns/flora.ts), laid over ground that slopes: a piece of each row at a time. */
export function field(K, b) { const n = K.FAR ? 1 : Math.max(1, Math.round(b.w / 2.6)), w = b.w / n; for (let i = 0; i < n; i++) plot(draped(K, -b.w / 2 + w * (i + .5)), { ...b, w }); }
/** An ox hide pegged out, where the ground is. */
export const pegged = (K, b) => hide(draped(K), b);
/** Billets of dyewood stripped of their bark, stacked to be shipped. */
export function dyewood(K) { for (let l = 0; l < 4; l++) for (let i = 0; i < 8 - l; i++) { const s = (i - (7 - l) / 2) * .21, z = (h2(i, l) - .5) * .22; K.bar([s, .10 + l * .17, -.75 + z], [s + (h2(l, i) - .5) * .05, .10 + l * .17, .75 + z], .085 + .02 * h2(i, l, 2), mul([.40, .20, .13], .75 + .6 * h2(i, l, 3)), K.FAR ? 3 : 5); } K.solid(0, 0, 1.8, 1.6); }
/** Bare limestone breaking through the ground: one large lump and some small. b.r, b.h2 */
export function outcrop(K, b) { const r = b.r ?? 1.6, h = b.h2 ?? 1.3, sd = b.seed ?? 3, G = gnd(K); let low = -.7; for (let i = 0; i < 8; i++) low = Math.min(low, G(Math.cos(i * .785) * r, Math.sin(i * .785) * r) - .35);   // (its foot goes down to where the slope is lowest)
  crag(K, { r, h, n: r > 2.5 ? 20 : 15, m: r > 2.5 ? 7 : 5, sd, taper: .58, low, col: mul(ROCK, b.dark ?? .92) }); if (K.FAR) return; for (let i = 0; i < (b.n ?? 3); i++) { const a = h2(i, sd) * 6.283, q = r * (1.1 + .5 * h2(i, sd, 2)), z = r * (.22 + .25 * h2(i, sd, 3)), c = [Math.cos(a) * q, Math.sin(a) * q], g = Math.min(G(...c), G(c[0] - z, c[1]), G(c[0] + z, c[1]), G(c[0], c[1] - z), G(c[0], c[1] + z)); crag(K, { r: z, h: G(...c) + z * .8, n: 9, m: 3, sd: sd + i + 4, s: c[0], t: c[1], low: g - .35, col: mul(ROCK, .88) }); } K.solid(0, 0, r * 1.4, r * 1.4); }
/** Trees felled to clear the ground and not yet burnt: a trunk with its stub branches, chips, and stumps. */
export function felled(K0, b) { const K = draped(K0), c = [.42, .36, .29]; K.bar([-2.8, .24, .5], [2.2, .22, -.1], .24, c, 7); K.drum('WD', 2.2, .05, -.1, .01, .01, .01, 5, c); K.bar([-1.4, .3, .3], [-2.4, 1.15, 1.1], .09, c, 5); K.bar([-.6, .3, .25], [-.9, 1.05, -.75], .08, c, 5); K.bar([-2.8, .24, .5], [-3.9, .5, 1.5], .11, c, 5); stumps(K, { n: b.n ?? 3, log: false }); K.solid(-.3, .2, 5, .5); }
/** A fence of stakes and withes that follows the ground. b.w long. */
export function wattleFence(K, b) { const G = gnd(K), n = Math.max(1, Math.round(b.w / 3)), w = b.w / n; for (let i = 0; i < n; i++) { const s = -b.w / 2 + w * (i + .5), K2 = K.sub(s, 0, i), y = G(s, 0), P = q => [q[0], q[1] + y, q[2]]; wattle({ ...K2, bar: (a, c, ...r) => K2.bar(P(a), P(c), ...r), box: (m, u, [y0, y1], t, ...r) => K2.box(m, u, [y0 + y, y1 + y], t, ...r) }, { w, h2: b.h2 }); } K.solid(0, 0, b.w, .15); }
/** What a kitchen throws out: bones, shells of turtle and conch, broken pots. */
export function scraps(K, b) { for (let i = 0; i < 22; i++) { const a = i * 2.4, q = .75 * Math.sqrt(i / 22), s = Math.cos(a) * q * 1.3, t = Math.sin(a) * q, k = i % 6; if (k === 0) { K.drum('CL', s, 0, t, .22, .10, .10, 7, mul([.42, .36, .24], .8 + .5 * h2(i, 1))); } else if (k < 3) K.bar([s - .12, .05, t], [s + .13, .07, t + .08], .024, [.82, .78, .66], 4, 'CL'); else if (k === 3) K.drum('CL', s, 0, t, .10, .02, .12, 5, [.86, .72, .62]); else K.put('CL', [[s, .03, t], [s + .16, .03, t + .05], [s + .05, .08, t + .15]], [[0, 0], [1, 0], [0, 1]], [.52, .36, .26], [0, 1, 0]); } }

