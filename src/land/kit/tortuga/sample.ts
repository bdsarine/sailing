// @ts-nocheck
// A Basse-Terre to look at the kit by (land/gallery.ts), put together from the two old pictures of the place (1654 and 1667): not a survey, and pressed
// together, since the real rock with Levasseur's ruin stood half a kilometre inland. From the harbour, left to right: the forest, the stream, a row of eight
// houses along the beach, the three-cornered work on the shore, the forest again. Behind the row the houses stand loose, with footpaths between them, round
// a mound with the tall cross. Then the ground climbs: tobacco clearings on the left, the battery and Blondel's fort on the right, behind them the ruin
// on its rock with the pavilion west of it, and over it all the woods. x runs left to right, the water lies at z < 0.
import { PIECES } from './catalogue';
import { layout, cl, sm, patch, trod, worn } from '../towns/lay';
import { curve } from './waterfront';

export const SEA = 0;
const S = Math.PI, E = Math.PI / 2;
/** The shore: how far up the picture the sea reaches at x. Two low points close the bay in; the shore work stands on a small one of its own. */
export const shore = x => 1.4 * Math.sin(x * .045 + .6) + .9 * Math.sin(x * .13 + 2) - 9 * Math.exp(-(((x + 142) / 26) ** 2)) - 4.5 * Math.exp(-(((x - 74) / 15) ** 2)) - 11 * Math.exp(-(((x - 150) / 24) ** 2));
/** The stream, from the woods to the beach: its bends as points, the smooth line through them, and that line as a table by z (its x, how much nearer than along x it lies, half
 *  its width), so that hAt() need not measure it piece by piece. */
const BROOK = curve([[-64, 176], [-70, 150], [-82, 128], [-85, 108], [-94, 88], [-90, 68], [-97, 50], [-93, 34], [-98, 20], [-95.4, 9], [-96.6, -4]], 1), Z0 = -4, Z1 = 176;
const wide = (z, d) => 1.45 + .42 * Math.sin(z * .21 + 1) + .28 * Math.sin(z * .083 + 2.4) + .9 * sm(9, 1, d);   // (d: how far inside the shore; it spreads over the beach)
const LINE = Array.from({ length: Z1 - Z0 + 1 }, (_, i) => { const z = Z0 + i; let j = 0; while (j < BROOK.length - 2 && BROOK[j + 1][1] > z) j++; const [a, b] = BROOK[j], [c, d] = BROOK[j + 1], x = a + (c - a) * (z - b) / (d - b); return [x, Math.abs(d - b) / Math.hypot(c - a, d - b), wide(z, z - shore(x))]; });
/** How far a place is from the stream's edge (m): below 0 in its water. */
const wet = (x, z) => { if (x > -50) return 99; const k = cl(z - Z0, 0, Z1 - Z0 - .001), i = Math.floor(k), t = k - i, a = LINE[i], b = LINE[i + 1]; return Math.abs(x - a[0] - (b[0] - a[0]) * t) * (a[1] + (b[1] - a[1]) * t) - a[2] - (b[2] - a[2]) * t; };
/** How deep its bed is cut, by how far inside the shore it is; the cut runs out under the sea. */
const cut = d => .34 * sm(-7, 0, d) + .58 * sm(0, 14, d);
/** Level ground cut for the works: middle x, z, half its width and depth, its height, how far its sides run out in front, behind, and left and right. */
const PADS = [{ x: 44, z: 115.6, w: 28.5, d: 17.4, y: 17.2, f: 7, b: 9, s: 9 }, { x: 47, z: 79.6, w: 18.4, d: 4, y: 9.4, f: 6, b: 7, s: 7 }, { x: 74, z: 14.5, w: 11, d: 6.5, y: 1.85, f: 5, b: 9, s: 6 }, { x: -59, z: 133.6, w: 3, d: 3, y: 21.6, f: 8, b: 8, s: 7 }, { x: -34, z: 142, w: 12, d: 11.5, y: 23.5, f: 13, b: 10, s: 9 }],
  // and a little for the houses on the slopes, dug level: [x, z, half width, half depth]
  DUG = [[-56, 80.4, 9, 6.4], [88, 72, 3.6, 2.6], [-75, 81, 1.8, 2.2], [-77.4, 69.4, 2, 2.2], [-81.4, 74, 2, 2], [-27.4, 65.6, 2.8, 3.6], [-12, 62.6, 3.6, 2.6], [52, 56, 3.2, 3.2], [-18.8, 115.4, 3, 3.4], [-68, 121, 3.6, 2.6], [-70.4, 88.8, 3, 2.4], [-42.4, 74.6, 2.4, 2.4], [-67.8, 70.2, 2.2, 2.2], [31, 48, 2.6, 3.6], [79.4, 41.4, 2.6, 3.6]];
const lump = (x, z) => .16 * Math.sin(x * .11 + z * .07) * Math.sin(z * .13 - x * .05) + .05 * Math.sin(x * .5 + 1) * Math.sin(z * .43);
/** How the ground climbs from the sea to the woods, z by height: the beach's back, the town, the steep below the fort, its shelf, the hill. */
const RISE = [[-20, 0], [14, .2], [56, 2.6], [72, 5.6], [98, 14.6], [134, 18.8], [172, 33], [222, 52]], SL = RISE.map((p, i) => { const a = RISE[Math.max(0, i - 1)], c = RISE[Math.min(RISE.length - 1, i + 1)]; return (c[1] - a[1]) / (c[0] - a[0]); });
function rise(z) { let i = 0; while (i < RISE.length - 2 && z > RISE[i + 1][0]) i++; const [a, p] = RISE[i], [c, q] = RISE[i + 1], w = c - a, t = cl((z - a) / w, 0, 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p + (t3 - 2 * t2 + t) * w * SL[i] + (3 * t2 - 2 * t3) * q + (t3 - t2) * w * SL[i + 1] + Math.max(0, z - 222) * .4; }
/** The ground before anything was dug, but for the great works. */
function land(x, z) { const d = z - shore(x); if (d < 0) return Math.max(-6, rise(z) * sm(-6, 0, d) - 1.0 * sm(0, -8, d) + Math.min(0, d + 6) * .11);
  const side = sm(98, 150, Math.abs(x + 4)), zz = z - 5 * sm(-20, -60, x) * sm(50, 80, z) + side * 40 * sm(6, 50, d);
  let y = 1.5 * sm(0, 13, d) + rise(zz) + lump(x, z) * (1 + 3 * sm(40, 100, z)) * sm(4, 14, d) + sm(64, 120, z) * 3.0 * (patch(x, z, 27) - .5);
  y += 1.7 * Math.exp(-((x * x + (z - 43) ** 2) / 30));   // the mound with the cross
  for (const p of PADS) { const dx = Math.max(0, Math.abs(x - p.x) - p.w) / p.s, dz = z < p.z ? Math.max(0, p.z - p.d - z) / p.f : Math.max(0, z - p.z - p.d) / p.b, q = Math.hypot(dx, dz); if (q < 1) y += (p.y - y) * (1 - sm(0, 1, q)); }
  return y; }
const LEVEL = DUG.map(([x, z, w, d]) => ({ x, z, w, d, y: land(x, z) - .12, r: Math.max(2.4, d * 1.2) }));
/** How high the ground is at a place. */
export function hAt(x, z) { let y = land(x, z); if (z > 36) for (const p of LEVEL) { const dx = Math.max(0, Math.abs(x - p.x) - p.w), dz = Math.max(0, Math.abs(z - p.z) - p.d); if (dx < p.r && dz < p.r) { const q = Math.hypot(dx, dz) / p.r; if (q < 1) y += (p.y - y) * (1 - sm(0, 1, q)); } } return brook(x, z, y); }
/** The stream's bed cut into it. */
const brook = (x, z, y) => { if (x < -50 && z < Z1 + 8) { const k = wet(x, z); if (k < 2.8) y -= cut(z - shore(x)) * (1 - sm(-1.1, 2.7, k)); } return y; };

/** The footpaths. */
const PATHS = [
  { P: [[-92, 11], [-70, 10.5], [-46, 12.2], [-22, 9.6], [2, 11], [24, 9.8], [46, 11.6], [62, 14]], w: 3.4 },          // along the beach, before the houses
  { P: [[-10, 8], [-9, 20], [-6, 30], [-1.5, 38]], w: 2.8 }, { P: [[2, 47], [6, 56], [16, 63], [27, 70], [24, 82], [15, 92], [10.5, 104], [12, 108.5], [17, 108.6]], w: 2.4 },   // to the cross, and on up to the battery and the fort's gate
  { P: [[-3, 40], [-16, 41], [-30, 34], [-46, 37], [-62, 34], [-76, 37], [-91, 33]], w: 2.2 }, { P: [[-46, 37], [-50, 50], [-58, 64], [-55, 72]], w: 2.4 },                       // to the stream, to the tobacco house
  { P: [[5, 42], [20, 40], [34, 36], [50, 32], [62, 22]], w: 2.4 }, { P: [[4, 54], [-4, 66], [-7, 80], [-8.6, 90]], w: 1.7 }, { P: [[-8.6, 90], [-18, 110], [-27, 122], [-32, 129]], w: 1.4 }, { P: [[-32, 127], [-44, 124.6], [-54, 128], [-58, 130]], w: 1.4 },   // to the shore work; to the ruin, and past it to the pavilion
  { P: [[34, 36], [38, 48], [36, 60], [28, 69]], w: 1.8 }, { P: [[-55, 90], [-62, 104], [-66, 118]], w: 1.3 }, { P: [[27, 70], [29, 76]], w: 2 }, { P: [[62, 40], [74, 52], [84, 66]], w: 1.4 }, { P: [[50, 32], [62, 40]], w: 1.6 },
  { P: [[-38, 11], [-36, 24], [-30, 34]], w: 1.7 }, { P: [[22, 10], [24, 24], [20, 40]], w: 1.8 }, { P: [[-62, 11], [-60, 24], [-62, 34]], w: 1.6 }];
/** How much of a place is cleared, 0 (forest) .. 1 (open): the town, the fields, the hill before the fort and round it, three small clearings on the hills. */
const HOLES = [[-68, 121, 10, 8], [87, 72, 10, 8], [-34, 139, 21, 23], [-30, 116, 15, 17], [-57, 131, 11, 11], [-52, 118, 12, 12], [96, 30, 8, 8]];
export function open(x, z) { const n = (patch(x, z, 9) - .5) * 9 + (patch(x, z, 23) - .5) * 9, e = (a, b, r) => sm(-r, r, Math.min(x - a, b - x) + n); const back = x < 6 ? 101 + 4 * Math.sin(x * .09) : 148; let m = Math.min(e(-103, x > 0 && z > 60 ? 86 - .06 * (z - 60) : 99, 5), 1 - sm(-5, 5, z - back + n)); for (const [a, b, r, q] of HOLES) m = Math.max(m, 1 - sm(.7, 1.15, Math.hypot((x - a) / r, (z - b) / q) + n * .02)); return m; }

export function sample() {
  const L = layout(PIECES, 11), { put, thing, tree, r, taken } = L, at = (list, f) => list.forEach(q => f(...q));

  // the row on the beach: eight, uneven, gables and long sides to the water
  put('wineShop', -70, 15.5, S + .05, { age: 1 }); put('gableCase', -55.5, 18.5, S - .06, { age: 2, w: 4 }); put('longHouse', -42, 14.8, S + .03, { age: 1 }); put('joined', -25, 17.2, S - .05, { age: 3 });
  put('gableCase', 1.5, 16.4, S + .08, { age: 0, d: 7, wall: 'plank' }); put('storehouse', 14.8, 16.6, S - .02); put('settler', 32, 18.6, S + .10, { age: 2, lean: true, w: 6.8 }); put('longHouse', 46.6, 17.6, S - .07, { w: 11.4, age: 3, wall: 'reed', seed: 5 });
  // behind them, loose, round the cross
  put('chapel', -13.5, 45.5, E - .08, { age: 0 }); put('boardHouse', -24.4, 28, S - .22, { roof: 1, tone: 0 }); put('settler', -45, 30, S + .16, { age: 1, lean: true }); put('plankHouse', -29.5, 45.6, S + .10); put('gableCase', -68.6, 28, S + .28, { age: 3 }); put('plankCase', -79, 45, S - .22, { age: 2 }); put('settler', -64.5, 47.6, S - .34, { age: 0, wall: 'daub', w: 6 });
  put('settler', -40, 58, S + .3, { age: 2, wall: 'plank' }); put('gableCase', -26.5, 62.8, S - .3, { age: 1, w: 3.8, d: 6 }); put('settler', -12, 60.6, S + .12, { age: 3, skin: 'fan' }); put('governor', 17.6, 46.4, S - .05); put('boardHouse', 13, 30, S + .14, { roof: 2, tone: 2, w: 5.4 }); put('gableCase', 29.4, 45, S + .36, { age: 2 }); put('settler', 45.4, 40.6, S - .16, { age: 1, w: 6.2 });
  put('boardHouse', 53, 53.4, S - .3, { skin: 'palm', tone: 1, age: 2 }); put('joined', 64.5, 46, S + .24, { age: 1, flip: true }); put('gableCase', 80, 38, S - .16, { age: 3, wall: 'plank' }); put('guardhouse', 60.4, 28.6, S - .3);
  // the tobacco ground, and the huts by it; three lone houses on the hills
  put('tobaccoHouse', -56, 74.5, S + .06); put('slaveHut', -76.5, 68, S - .4, { age: 2 }); put('slaveHut', -80.6, 73.6, S - 1.2, { age: 3, wall: 'reed' }); put('slaveHut', -75.6, 79.4, S + .3, { age: 1 }); put('settler', -68, 119, S - .2, { age: 2 }); put('settler', 87, 70, S + .3, { age: 1 }); put('gableCase', -20, 113, S + .5, { age: 3, d: 5.6 });
  // the works
  put('fort', 44, 98, S); put('battery', 47, 75.4, S); put('shoreWork', 74, 4.6, S); put('ruin', -34, 135.5, S); put('pavilion', -59, 130.9, S);
  put('palisade', 29.6, 87.6, E, { w: 19 }); put('palisade', 65, 87.8, E, { w: 18.6 });

  // on the beach
  at([['chaloupe', -58, 5.4, 1.35], ['chaloupe', 28, 5.0, -1.3, { paint: [.24, .28, .22] }], ['canoe', -34, 5.2, .12], ['canoe', -30.8, 5.8, .3, { len: 7 }], ['canoe', 53, 5.4, -.4], ['rollers', 9, 6.4, .06, { d: 7.4 }], ['nets', -85, 8.6, .25], ['nets', 38.6, 7.4, -.12, { w: 7.6 }]], (n, x, z, a, o) => thing(n, x, z, a, o || {}));
  at([['chaloupe', 9.4, -1.4, .06, { y: .04, load: true }], ['chaloupe', -14, -9, 1.2, { y: 0, paint: null }], ['canoe', -47, -5.4, 1.9, { y: 0 }], ['bark', -26, -21, 1.25, { y: 0 }], ['bark', 40, -27, -1.1, { y: 0, len: 13 }]], (n, x, z, a, o) => thing(n, x, z, a, o));
  at([['casks', 3.6, 9.4, .3], ['casks', 20.6, 8, -.2, { n: 7 }], ['casks', -76.4, 11.4, .1, { kind: 'stack' }], ['casks', -62.8, 13.6, .6, { n: 4 }], ['goods', 16.4, 9.2, .4], ['goods', -48, 8.2, -.3], ['rolls', 24.4, 11.6, .1], ['rolls', 7.4, 12.2, .3], ['dyewood', 27.6, 12.6, .5], ['dyewood', -18.6, 10.8, -.2], ['hides', 13, 7.2, .3]], (n, x, z, a, o) => thing(n, x, z, a, o || {}));
  // the buccaneers' corner, between the houses and the shore work
  thing('smokehouse', 71.6, 32.4, S + .2); thing('hideStore', 53.6, 26.4, S - .5); thing('ajoupa', 67.6, 39, S - .6); thing('tent', 77, 28.6, S + .5); at([['boucan', 66.6, 26.4, .3], ['boucan', 69.4, 24.4, -.2, { smoke: .7 }], ['hide', 61.4, 35.4, .2], ['hide', 64.2, 36.4, -.3, { tone: 0 }], ['hide', 57.6, 34.8, .5, { tone: 2 }], ['hide', 73.8, 37.6, .1, { tone: 1 }], ['hides', 56.6, 27.4, .4], ['kettle', 74.6, 33.4 - 6.2, 0], ['hammock', 80, 32.6, 1.2], ['scraps', 70.8, 27.2, .4], ['woodpile', 75.4, 36.4, .9]], (n, x, z, a, o) => thing(n, x, z, a, o || {}));
  // yards: kitchens downwind (west) and behind, gardens with a fence, washing, pigs
  at([['kitchen', -38.6, 24.2, S + .2], ['kitchen', -35.8, 53.4, S - .1], ['kitchen', 24.6, 55, S + .1], ['kitchen', -72.4, 53.2, S - .5, { smoke: .5 }], ['kitchen', 33.4, 27.6, S + .3], ['kitchen', 58.8, 59.6, S, { smoke: .6 }], ['cassava', -52, 45, S + .2], ['cassava', 38.8, 54, S - .2, { smoke: .3 }], ['cassava', -70.4, 87.4, S]], (n, x, z, a, o) => thing(n, x, z, a, o || {}));
  at([['manioc', -52.5, 53.2, S + .1, { w: 6.4 }], ['manioc', -23.8, 52.8 + 1.6, S - .1, { w: 5, crop: 'greens', d: 3.4 }], ['manioc', 9.4, 55.4, S + .1, { w: 6.6, d: 4.4 }], ['manioc', 27.6, 58.8, S - .1, { crop: 'greens', w: 5.4, d: 3.6 }], ['manioc', 72, 53.6, S + .2, { w: 6, crop: 'manioc' }], ['manioc', -86.4, 52.8, S - .2, { w: 5.4, d: 5 }], ['manioc', 91, 77.4, S + .3, { w: 5, d: 4 }], ['manioc', -73.6, 125.6, S - .2, { w: 6, d: 4.4 }]], (n, x, z, a, o) => thing(n, x, z, a, o));
  at([[-52.4, 52.6, .1, 7.4], [-49, 55.2, .1 + E, 5.2], [9.6, 54.8, .1, 7.4], [6, 57.4, .1 + E, 5], [27.6, 58.2, -.1, 6.2], [30.6, 60.4, -.1 + E, 4.2], [-86.4, 52.2, -.2, 6.4], [24.8, 41.6, -.05, 5.4], [12.2, 41.4, -.05, 6]], (x, z, a, w) => thing('fence', x, z, a, { w }));
  at([['washing', -19.6, 23.4, .3], ['washing', -57, 40.8, -.4], ['washing', 38, 44.4 - 8.6, .7, { w: 4.6 }], ['washing', -33, 66, .2], ['hammock', -48.4, 24.6, .4], ['hammock', 7.6, 24.6, -.5], ['pig', -40.6, 38.8, .8], ['pig', -42, 40, 2.2, { col: [.46, .36, .28] }], ['pig', 41.6, 27.4, -.4], ['pig', -72.6, 61.6, 1.4], ['pig', -71.4, 62.6, .3, { col: [.36, .27, .20] }], ['hens', -18.4, 33.8, 0, { n: 5 }], ['hens', 36.4, 41.4, .8], ['hens', -58, 53, 0, { n: 5 }], ['woodpile', -33.4, 26.4, .8], ['woodpile', 22, 59.8, .2], ['woodpile', -44.6, 63.6, 1.2], ['scraps', -40.4, 21.4, 0], ['scraps', 29.8, 29.4, 1], ['scraps', 20.6, 56.4, 2], ['kettle', -61, 56.4, 0, { smoke: .7 }], ['kettle', -82.6, 66.4, 0, { smoke: .5 }]], (n, x, z, a, o) => thing(n, x, z, a, o || {}));
  // and more of the same where people live close: fences between yards, wood, pots, a rack of fish, a table's worth of rubbish
  at([['rack', -89.6, 14.6, .5], ['rack', 41.2, 10.6, -.3], ['rack', -34.6, 10.2, .2, { w: 2.2 }], ['washing', 2.4, 28.8, -.6, { w: 3.6 }], ['washing', 71.8, 43, 1.9, { w: 3.6 }], ['washing', -86, 40.4, .8, { w: 4.4 }], ['hammock', -74.4, 24, 1.1], ['hammock', 50.6, 36.2, .5], ['woodpile', -63.6, 21.4, .4], ['woodpile', 6.8, 33.4, -.4], ['woodpile', 56.4, 48.4, .9], ['woodpile', -83.6, 49.2, -.3], ['casks', -21.8, 41.6, .3, { n: 3 }], ['casks', 25.8, 40, 1.4, { n: 4 }], ['casks', 58.6, 23, .2, { n: 3 }], ['casks', -18, 13.4, .2, { n: 4 }], ['goods', 27.6, 8.4, .8], ['hides', 48.8, 13.4, .2], ['hide', -52.6, 64.4, .4, { tone: 1 }], ['hide', -36.6, 30.6, .9, { tone: 3 }], ['pig', 8.6, 62.6, .9], ['pig', 9.6, 61.6, 2.4, { col: [.44, .34, .26] }], ['hens', -46.4, 41.8, 1], ['hens', 48.2, 47.2, 0, { n: 5 }], ['hens', 4.4, 25.4, 2], ['scraps', -57.4, 51.2, 0], ['scraps', 61.2, 57.4, 1], ['scraps', -87, 17.4, 2], ['kettle', 47.4, 59.8, 0, { smoke: .7 }], ['kettle', -29, 24.6, 0, { smoke: .6 }], ['rolls', -47.4, 70.8, .4], ['dyewood', 42.6, 13.8, -.3]], (n, x, z, a, o) => thing(n, x, z, a, o || {}));
  at([[-36.4, 40.6, E + .1, 7], [-20.6, 36.6, .12, 8.4], [-50, 36.4, E - .2, 6], [36.4, 41.6, E + .3, 6], [58, 42.4, E - .3, 6], [-72.4, 41.2, E + .3, 7], [42, 63.8, -.3, 9], [70, 57.4, .2, 7.4], [-88, 57.6, -.2, 5.6], [19.6, 56.6, E, 5], [-66, 58.4, -.3, 7], [-14, 71.6, .1, 9], [-24.6, 74.6, -.08, 10]], (x, z, a, w) => thing('fence', x, z, a, { w }));
  // tobacco: beds, plots between the stumps, the spinner by the great house
  at([[-34, 80, .06, 11, 9], [-20.6, 79.6, -.08, 9, 7.4], [-37.4, 91.4, .1, 12, 6.4], [-84.6, 86, .1, 8, 7], [-48.6, 96.6, .05, 9, 4.6]], (x, z, a, w, d) => thing('tobacco', x, z, S + a, { w, d, n: Math.round(w * d / 16) })); thing('seedbed', -67.8, 63.6 + 6.6, .1); thing('seedbed', -42.4, 74.6, -.1); thing('spinner', -52.6, 69.6, S + .2); thing('rolls', -60.8, 71.4, .1); at([[-24, 92, .4], [-70, 95.4, 1.2], [-88, 98.6, 2], [6, 74, .8]], (x, z, a) => thing('felled', x, z, a));

  thing('cross', 0, 43, .12); { // its water stands level with the banks' foot, and goes under the sea's where it comes down to it
    const Q = BROOK.filter(p => p[1] > 1), D = Q.map(([x, z]) => cut(z - shore(x)) * .21), up = Q.map((p, i) => hAt(...p) + D[i]); thing('brook', 0, 0, 0, { P: Q, y: 0, W: Q.map(([x, z]) => wide(z, z - shore(x))), D: D.map((d, i) => up[i] > .02 ? d : -1.4), S: up.map(y => sm(.85, .06, y)) }); }
  // bananas and lataniers near the houses
  at([[-49.6, 21.4, 2.2], [-32.4, 38.2 + 14, 2], [36.4, 30.4, 2.3], [25.4, 52.4, 1.9], [-84.4, 58.8, 2.1], [57.2, 63, 2], [-15.4, 66.6, 1.8], [84.6, 45, 2.2], [-61.6, 21.6, 1.8]], (x, z, h2) => thing('banana', x, z, 0, { h2 })); at([[-83.4, 21, 4.4], [-31.8, 20.4, 3.6], [-3.6, 24.2, 4.8], [40.2, 23.4, 4.0], [58.4, 16.8, 3.4], [-90, 41, 4.6], [4.6, 70, 3.8], [-46, 45.4, 3.2], [88.4, 24.6, 4.6], [90, 20.6, 3.4], [-20.6, 100.6, 4.2], [38.6, 64.2, 3.6], [70, 66, 4.4], [-1.6, 85, 3], [-86.6, 25.4, 3.2]], (x, z, h2) => thing('palmetto', x, z, 0, { h2 }));
  // limestone breaking out: on the hill, by the stream, along the two points
  at([[12, 80, 2.4, 1.8], [3.4, 100, 3.0, 2.6], [-16, 86, 1.7, 1.1], [73, 88, 2.8, 2.4], [70.6, 70, 2.0, 1.4], [-4, 108, 2.2, 1.8], [-25.6, 130, 2.6, 1.9], [-51.4, 137.4, 1.9, 1.3], [-45, 162, 4.6, 3.2], [-21, 161, 4.0, 2.4], [-2, 128, 4.4, 4.4], [-52, 118, 3.4, 3], [-101, 28, 1.6, 1], [-88.6, 74, 1.8, 1.2], [-104, 4, 2.6, 1.6], [-112, 0, 3.4, 2.2], [-124, -5, 3.6, 2.6], [-137, -7.4, 4.2, 3], [96, 1, 2.4, 1.5], [106, -1, 3.2, 2.2], [118, -4, 3.4, 2.6], [131, -8, 4.4, 3.2], [146, -11, 4.4, 3.4], [88, 6.6, 1.6, 1], [20, 153, 5, 5.6], [54, 157, 4.4, 4.2], [82, 146, 4.6, 5], [92, 108, 3.6, 3.2], [89, 92, 2.6, 2], [8, 66.5, 1.4, .8]], (x, z, a, h2, i) => thing('outcrop', x, z, x, { r: a, h2, seed: Math.abs(Math.round(x * 3 + z)) % 97 + 1 }));

  // the woods: great trees on the rock, close, with undergrowth at their edge; the clearing keeps a few
  const G = (l = 1) => { const k = l * (.76 + .48 * r()), w = r(); return w < .14 ? [1.10 * k, 1.02 * k, .50 * k] : w < .5 ? [.66 * k, .86 * k, .52 * k] : [.80 * k, .94 * k, .54 * k]; }, B = { x0: -196, x1: 200, z0: -24, z1: 212 };
  const rocks = L.THINGS.filter(p => p.piece === 'outcrop'), rock = (x, z) => rocks.some(p => Math.hypot(x - p.x, z - p.z) < (p.r || 2) * 1.05), works = [[44, 118, 34, 24], [47, 80, 21, 8], [-34, 142, 15, 15], [-59, 133.6, 4.4, 4.4]], work = (x, z) => works.some(([a, b, w, d]) => Math.abs(x - a) < w && Math.abs(z - b) < d);
  for (let z = B.z0; z < B.z1; z += 5.3) for (let x = B.x0; x < B.x1; x += 5.3) { const px = x + (r() - .5) * 4.6, pz = z + (r() - .5) * 4.6, d = pz - shore(px); if (d < 7 || hAt(px, pz) < 1.0) continue; const o = open(px, pz); if (o > .42 || rock(px, pz) || work(px, pz) || wet(px, pz) < .9) continue; const edge = o > .06 || d < 16, q = r(); if (edge) tree('broad', q < .7 ? 0 : 1, px, pz, .72 + .4 * r(), G()); else tree('broad', q < .42 ? 0 : q < .88 ? 1 : 2, px, pz, .95 + .5 * r(), G()); }
  for (let z = B.z0; z < 160; z += 3.1) for (let x = -150; x < 160; x += 3.1) { const px = x + (r() - .5) * 2.8, pz = z + (r() - .5) * 2.8, d = pz - shore(px); if (d < 5.5) continue; const o = open(px, pz); if (o < .10 || o > .80 || work(px, pz) || rock(px, pz) || taken(px, pz, .6) || trod(PATHS, px, pz) > .3 || wet(px, pz) < .4) continue; const q = r(); tree(q < .62 ? 'bush' : 'under', q * 90 & 1, px, pz, .8 + .75 * r(), G()); }
  for (let i = 0; i < 150; i++) { const k = 1 + Math.floor(r() * (BROOK.length - 3)), t = r(), [a, b] = BROOK[k], [c, d] = BROOK[k + 1], g = r() < .5 ? 1 : -1, q = 2.3 + 1.9 * r(), l = Math.hypot(c - a, d - b), x = a + (c - a) * t - (d - b) / l * q * g, z = b + (d - b) * t + (c - a) / l * q * g; if (z > 12 && wet(x, z) > .5 && trod(PATHS, x, z) < .2) tree(r() < .6 ? 'under' : 'bush', i & 1, x, z, .55 + .5 * r(), G(1.2)); }   // what grows by the water
  // in the clearing: scrub in clumps on the slopes and along fences, grass where nobody walks, a few trees left for shade
  const free = (x, z, m = .5) => open(x, z) > .7 && !work(x, z) && !taken(x, z, m) && trod(PATHS, x, z) < .15 && worn(L.BUILDINGS, x, z, 2.5) < .5 && wet(x, z) > .3;
  for (let i = 0; i < 230; i++) { const x = -100 + 196 * r(), z = 18 + 122 * r(), n = 2 + Math.floor(r() * 5), wild = sm(50, 84, z) * .55 + (patch(x, z, 12) - .45) * 1.4; if (r() > wild) continue; for (let j = 0; j < n; j++) { const a = r() * 6.28, q = .3 + 1.1 * r(), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; if (free(px, pz)) tree(r() < .75 ? 'bush' : 'under', i & 1, px, pz, .75 + .8 * r(), G(1.2)); } }
  for (let i = 0; i < 1100; i++) { const x = -100 + 196 * r(), z = 14 + 122 * r(); if (r() < (patch(x, z, 7) - .30) * 1.6 && free(x, z, .2)) tree('tuft', 0, x, z, 1 + .9 * r(), [.86 + .3 * r(), 1.05, .55]); }
  at([[-10.5, 30.6, 0, .9], [36.4, 47.6 + 11, 1, .82], [-60, 42, 0, .8], [-34, 72, 0, .95], [70, 60.4, 1, .8], [-87, 32, 1, .95], [24.4, 34.6, 0, .72], [-84, 62, 0, 1.0]], (x, z, v, s) => { tree('broad', v, x, z, s, G(1.1)); tree('broad', 0, x + .3, z + .15, s * .92, G(1.1)); });   // (two crowns to a tree: from far off one alone is full of holes)

  const near = L.BUILDINGS.filter(b => b.kind !== 'fort');
  // the beaten ground inside the works
  const yard = (x, z) => { const n = (patch(x, z, 2) - .5) * 1.6, q = (a, b, w, d) => sm(-1, .6, Math.min(w - Math.abs(x - a), d - Math.abs(z - b)) + n); return Math.max(q(44, 113, 27, 13), q(47, 79, 18, 5), z > 5 && z < 21 ? sm(-1, .6, (21 - z) * .62 - Math.abs(x - 74) + n) : 0); };
  // the stream's bed is left bare (a layer drawn there would cover the water from far off), its banks wet and green
  const dry = (x, z) => sm(.4, 1.6, wet(x, z));
  const GROUND = { step: 1.7, base: { tex: 'sand', scale: 5, tint: [1.02, 1.0, .95] }, layers: [
    // the clearing's dry earth, yellow brown, from the top of the beach up; stony in places; dry grass and green where feet do not go
    { tex: 'sand', scale: 6, tint: [.97, .82, .60], at: (x, z) => sm(8, 19, z - shore(x) + (patch(x, z, 6) - .5) * 9) * .92 * dry(x, z) },
    { tex: 'earth', scale: 7, tint: [1.22, 1.08, .84], at: (x, z) => sm(10, 22, z - shore(x)) * cl((patch(x, z, 11) - .30) * 1.3, 0, .55) * dry(x, z) },
    { tex: 'grass', scale: 5, tint: [1.05, 1.08, .72], at: (x, z) => sm(12, 24, z - shore(x)) * cl((patch(x, z, 9) - .40) * 2.1 + (patch(x, z, 2.6) - .5) * .9 + sm(52, 88, z) * .42 + (1 - sm(1.5, 8.5, wet(x, z))) * .7, 0, .90) * dry(x, z) * (1 - trod(PATHS, x, z)) * (1 - .92 * worn(near, x, z, 4.2)) },
    { tex: 'litter', scale: 4, tint: [.80, .78, .58], at: (x, z) => sm(6, 13, z - shore(x)) * (1 - sm(.22, .62, open(x, z))) * dry(x, z) },
    { tex: 'rock', scale: 7, tint: [1.0, .97, .88], at: (x, z, h) => { let m = 0; for (const p of rocks) { const q = Math.hypot(x - p.x, z - p.z); if (q < p.r * 2.6) m = Math.max(m, 1 - sm(p.r * 1.0, p.r * 2.4, q + (patch(x, z, 1.9) - .5) * 1.8)); } const e = 1.1, g = Math.hypot(hAt(x + e, z) - hAt(x - e, z), hAt(x, z + e) - hAt(x, z - e)) / (2 * e); return Math.max(m, h > 3 ? sm(.58, .95, g + (patch(x, z, 3.1) - .5) * .5) * .8 * dry(x, z) : 0); } },
    // trodden ground: paler and harder on the paths, darker at the doors
    { tex: 'sand', scale: 4, tint: [1.0, .92, .76], at: (x, z) => Math.max(trod(PATHS, x, z) * .82, yard(x, z) * .9) * dry(x, z) },
    { tex: 'mud', scale: 4, tint: [1.42, 1.24, .98], at: (x, z) => sm(8, 15, z - shore(x)) * worn(near, x, z, 2.4) * .52 },
    // wet mud and sand along the stream
    { tex: 'wet', scale: 4, tint: [.80, .74, .58], at: (x, z) => { const k = wet(x, z); return k > 5 ? 0 : sm(-.5, .1, k) * (1 - sm(.7, 2.7, k + (patch(x, z, 1.5) - .5) * 1.8)) * .92; } }] };
  return { ...L, FORTS: L.BUILDINGS.filter(b => b.kind === 'fort'), STREETS: [], GROUND, BACK: { tint: [.42, .52, .28], rise: 60, bump: 10 }, hAt, SEA, LOOK: [0, 3, 44], bounds: { x0: -200, x1: 204, z0: -60, z1: 218 } }; }
