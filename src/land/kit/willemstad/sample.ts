// @ts-nocheck
// A corner of Willemstad about 1712, to look at the kit by (land/gallery.ts): put together by what the plans of 1705 and 1707 show, not traced from them.
// The harbour is in front (z < 0), the open sea to the right beyond Fort Amsterdam, the shallow lagoon (the Waaigat) to the left. Seven short blocks of tall
// houses on the new ground along the water, whose edge is broken coral with no quay; a wide street; a row of long blocks; narrow lanes, and blocks running back to
// the wall. The fort is drawn too small, so its back does not reach the line of the town's back wall as it did: a short piece of wall joins them.
// Things here are turned from the true compass: the sun and the trade wind come from the right (the engine's east).
import { PIECES } from './catalogue';
import { WHITE } from './houses';
import { layout, cl, sm, patch, trod, worn } from '../towns/lay';

export const SEA = 0; const PI = Math.PI, E = PI / 2, W = -PI / 2;
const GAPS = [-86, -52, -14, 25];                       // where the rock opens on a landing
const shore = x => 1.1 * Math.sin(x * .09 + 1) + .7 * Math.sin(x * .23) - 3.2 * sm(76, 90, x) * (1 - sm(104, 118, x));
const lagoon = z => -121 + 5 * Math.sin(z * .045 + 1) - 34 * sm(70, 190, z), sea = z => 116 + 4 * Math.sin(z * .06) + 1.6 * Math.sin(z * .21) + 26 * sm(60, 200, z);
/** How far a place is inside the shore (m). */
export const inland = (x, z) => { const a = z - shore(x), b = x - lagoon(z), c = sea(z) - x, m = Math.min(a, b, c), k = 6; const q = [a, b, c].reduce((s, v) => s + Math.exp(-Math.min(60, v - m) / k), 0); return m - k * Math.log(q) * .8; };
const gapAt = x => { let g = 0; for (const c of GAPS) g = Math.max(g, 1 - sm(2.4, 5.5, Math.abs(x - c))); return g; };
/** The bare hills behind: steep sided, flat topped, cut by dry gullies. */
const hills = (x, z) => { const a = sm(132, 176, z + 10 * Math.sin(x * .021 + 2) + 5 * Math.sin(x * .05)); if (a <= 0) return 0; const m = .55 + .45 * Math.sin(x * .017 + .6) * Math.sin(z * .013 + x * .006 + 1), t = sm(.30, .62, m), g = .5 + .5 * Math.sin(x * .11 + Math.sin(z * .06) * 1.8), n = Math.sin(x * .31 + z * .17) * Math.sin(z * .27 - x * .12); return a * (4 + 13 * t * (.72 + .28 * g) + 2.2 * g + .7 * n) + 6 * a * sm(170, 230, z); };
/** How high the ground is at a place. The rock stands steep at the harbour and runs out more gently on the sea side. */
export function hAt(x, z) { const d = inland(x, z), k = z < 9 ? gapAt(x) : 0, ease = sm(100, 108, x) * sm(8, 22, z), lip = 1.05 * (sm(-.8, 1.7, d) * (1 - ease) + sm(-1.2, 5.4, d) * ease), rock = d > 0 ? lip + .5 * sm(1.5, 12, d) : lip - .75 * sm(.4, -3, d) - 1.7 * sm(-2, -11, d) + Math.min(0, d + 9) * .10, beach = d > 0 ? 1.55 * sm(-1.5, 11, d) : 1.55 * sm(-1.5, 11, d) - 1.6 * sm(0, -10, d) + Math.min(0, d + 9) * .10; let y = Math.max(-7, rock + (beach - rock) * Math.max(k, sm(-108, -116, x) * .8));
  if (d > 3) { const s = sm(3, 14, d), f = Math.min(sm(29, 33, x), 1 - sm(99, 104, x)) * sm(9, 13, z) * (1 - sm(84, 90, z)); y += s * (.45 * sm(20, 110, z) + .10 * Math.sin(x * .11 + z * .07) * Math.sin(z * .13 - x * .05) + .04 * Math.sin(x * .5) * Math.sin(z * .43)); y += (1.72 - y) * f; if (z > 118) y += hills(x, z) * sm(4, 40, d); } return y; }

export function sample() {
  const L = layout(PIECES, 11), { put, row, thing, tree, taken, r } = L;
  /** Houses side by side along a lane that runs back from the harbour: their fronts on x, facing ry (E or W), z from z0 on. */
  const file = (x, z0, ry, list) => { let z = z0; list.forEach((q, i) => { if (typeof q === 'number') { z += q; return; } const [piece, o = {}] = q, w = o.w ?? PIECES[piece].w, lo = i === 0 || typeof list[i - 1] === 'number', hi = i === list.length - 1 || typeof list[i + 1] === 'number'; put(piece, x, z + w / 2, ry, { ...(ry > 0 ? { endR: lo, endL: hi } : { endL: lo, endR: hi }), ...o }); z += w; }); return z; };

  /* ---------- the waterfront: seven short blocks on the ground filled in from 1708 ---------- */
  const F = 13; row(-96, F, PI, [['packhouse', { w: 7, d: 14, col: WHITE[3], shut: 'tar' }], ['packhouse', { w: 6.6, d: 13.4, storeys: 2, shut: 'red', back: .3 }]]);
  row(-79.4, F, PI, [['tall', { w: 5.1, d: 13.5 }], ['tuit', { w: 4.7, d: 13.2, back: .2 }], ['shop', { w: 5.2, d: 13, awning: false }]]);
  row(-61.4, F, PI, [['eaveHouse', { w: 7.6, d: 9.6, balcony: true, bays: 3, storeys: 2 }], ['tall', { w: 5.4, d: 13.6, hoist: true }]]);
  row(-45.4, F, PI, [['tuit', { w: 4.8, d: 13, gable: 'flat' }], ['tall', { w: 5.4, d: 13.6, back: .2, balcony: true }], ['brickHouse', { w: 4.9, d: 12.8 }]]);
  row(-27.2, F, PI, [['packhouse', { w: 6.4, d: 14, shut: 'green' }], ['tuit', { w: 4.9, d: 13 }], ['shop', { w: 5, d: 13.2, storeys: 3 }]]);
  row(-8, F, PI, [['tall', { w: 5.4, d: 13.4 }], ['stepHouse', { w: 5.2, d: 12.6, back: .3 }]]);
  row(5.4, F, PI, [['tuit', { w: 4.9, d: 13.2 }], ['penha', { d: 13.6 }]]); put('weighHouse', 25.6, 16, PI, {});

  /* ---------- the wide street, and the long blocks behind it ---------- */
  const S1 = 36, S2 = 64; row(-95, S1, PI, [['eaveHouse', { w: 7.2 }], ['tuit', { w: 5.2, d: 11 }]]); row(-79, S1, PI, [['keuken', {}], ['shop', { w: 5.6, d: 11, ware: 'bread' }]]); row(-62.6, S1, PI, [['heeren', {}]]); row(-46.6, S1, PI, [['tall', { w: 5.2, d: 11.6 }], ['tuit', { w: 4.7, d: 11 }], ['brickHouse', { w: 4.9, d: 10.8, brick: 'red' }]]);
  row(-28, S1, PI, [['kuiper', {}], ['shop', { w: 5.6, d: 11.4, ware: 'cloth' }]]); row(-12.4, S1, PI, [['tuit', { w: 5, d: 11.6 }], ['eaveHouse', { w: 7.4, d: 9 }]]); row(3.8, S1, PI, [['shop', { w: 5.4, d: 11 }], ['tall', { w: 5.2, d: 12 }], ['tuit', { w: 4.9, d: 11, gable: 'flat' }]]);
  row(-94.6, S2, 0, [['lowHouse', { w: 5.4 }], ['tuit', { w: 5, d: 9 }]]); row(-78.4, S2, 0, [['tuit', { w: 5.1, d: 9.4 }], ['lowHouse', { w: 5.2, d: 8 }]]); row(-62, S2, 0, [['eaveHouse', { w: 6.8, d: 7.8 }], ['lowHouse', { w: 4.9 }]]); row(-46, S2, 0, [['lowHouse', { w: 5.2 }], ['tuit', { w: 4.8, d: 9.4 }]]); row(-28, S2, 0, [['tuit', { w: 5, d: 9 }], ['lowHouse', { w: 5.6, d: 7.6, ridge: 's' }]]); row(-11.6, S2, 0, [['lowHouse', { w: 5.4 }], ['tuit', { w: 5, d: 9.2 }]]); row(5, S2, 0, [['eaveHouse', { w: 6.6, d: 7.6 }], ['tuit', { w: 5, d: 9 }]]);

  /* ---------- narrow blocks running back to the wall ---------- */
  const X = i => -95 + i * 20.6, BW = 17.4, Z3 = 68;
  // the first is the Company's yard
  put('workshop', X(0) + 4.2, Z3 + 1.5, PI, {}); put('quarters', X(0) + BW, Z3 + 20, E, { w: 13 }); put('workshop', X(0) + 4.4, Z3 + 27.4, 0, { trade: 'cooper', w: 7.4 }); thing('timber', X(0) + 6, Z3 + 14.5, .1);
  file(X(1), Z3, W, [['tuit', { w: 5, d: 7.6 }], ['lowHouse', { w: 5, d: 7.2 }], ['lowHouse', { w: 5.2, d: 7.4, ridge: 's' }], 5, ['tuit', { w: 5.2, d: 7.4 }]]); file(X(1) + BW, Z3, E, [['eaveHouse', { w: 6.4, d: 7.2 }], ['tuit', { w: 4.8, d: 7.6 }], 5.4, ['lowHouse', { w: 5.4, d: 7.4 }], ['lowHouse', { w: 5, d: 7 }]]);
  put('synagogue', X(2) + BW / 2, Z3 + .4, PI, {}); file(X(2) + 2, Z3 + 23.4, W, [['lowHouse', { w: 5, d: 7 }]]); file(X(2) + BW - 1, Z3 + 23, E, [['lowHouse', { w: 5.4, d: 7, ridge: 's' }]]);
  file(X(3), Z3, W, [['tuit', { w: 5.2, d: 7.8 }], ['tuit', { w: 4.8, d: 7.4 }], 4.8, ['lowHouse', { w: 5.4, d: 7.2 }], ['lowHouse', { w: 5.2, d: 7 }]]); file(X(3) + BW, Z3, E, [['tuit', { w: 5, d: 7.4 }], ['lowHouse', { w: 5.4, d: 7.2 }], 6, ['tuit', { w: 5, d: 7.6 }], ['lowHouse', { w: 5, d: 7 }]]);
  file(X(4), Z3, W, [['eaveHouse', { w: 6.6, d: 7.4 }], 4.6, ['tuit', { w: 5, d: 7.4 }], ['lowHouse', { w: 5.2, d: 7 }]]); file(X(4) + BW, Z3, E, [['tuit', { w: 5.2, d: 7.6 }], ['tuit', { w: 4.9, d: 7.2 }], ['lowHouse', { w: 5.4, d: 7.2, ridge: 's' }], 6.4, ['lowHouse', { w: 5, d: 7 }]]);
  file(X(5), Z3, W, [['tuit', { w: 5, d: 7.4 }], ['lowHouse', { w: 5.4, d: 7 }], ['lowHouse', { w: 5, d: 7.2 }], 5.6, ['lowHouse', { w: 5.4, d: 7 }]]); file(X(5) + BW, Z3, E, [['lowHouse', { w: 5.4, d: 7.2 }], ['tuit', { w: 5, d: 7.4 }], 5, ['lowHouse', { w: 5.6, d: 7.2, ridge: 's' }]]);

  // the wedge between the last lane and the fort: a slanting row, its fronts to the fort
  put('shop', 33.4, 40.4, E, { w: 5.6, d: 9.8, endR: true, ware: 'jugs' }); put('tall', 32.8, 45.7, E, { w: 5, d: 9.4 }); put('eaveHouse', 32.2, 51.5, E, { w: 6.6, d: 8.6 }); put('tuit', 31.6, 57.3, E, { w: 5, d: 8, endL: true }); put('lowHouse', 31, 64.6, E, { w: 5.4, d: 7, endR: true, ridge: 's', endL: true });

  /* ---------- the fort, the wall ---------- */
  const FX = 66; put('fort', FX, 12, PI, { garrison: 1 }); put('governor', FX, 18.9, PI, {}); put('church', FX, 48, PI, {}); put('seaBattery', 92, 1.6, PI, {});
  for (let i = 0; i < 7; i++) put('townWall', -103.5, 33 + i * 10, W, { stair: i === 2, endL: i === 0, endR: false }); put('townWall', -103.5, 101.8, W, { w: 7.6, endL: false }); put('townWall', -99.2, 106, 0, { w: 4.4, endL: false, endR: false }); put('bastion', -112, 113.6, -PI / 4, {}); const BZ = 106; for (let i = 0; i < 9; i++) put('townWall', -97 + 9 * i + 4.5, BZ, 0, { w: 9, stair: i === 4, endL: false, endR: i === 8 }); put('gate', -12.4, BZ, 0, {}); for (let i = 0; i < 4; i++) put('townWall', -8.9 + 9.6 * i + 4.8, BZ, 0, { w: 9.6, stair: i === 1, endL: i === 0, endR: false }); put('bastion', 41, 114, PI / 4, {}); put('townWall', 31.4, 106, 0, { w: 4.2, endL: false, endR: false }); put('townWall', 36.2, 94.6, E, { w: 20, endL: false, endR: false });

  /* ---------- the shore ---------- */
  // the rock follows the water's true edge: along the harbour, and round the point on the sea side
  const edge = (x, z, dx, dz) => { for (let i = 0; i < 60 && inland(x, z) < 0; i++) { x += dx * .5; z += dz * .5; } return [x, z]; };
  for (let x = -108; x < 104; x += 8.4) { const c = x + 4.2; if (GAPS.some(g => Math.abs(g - c) < 7)) continue; const [, z0] = edge(x, -8, 0, 1), [, z1] = edge(x + 8.4, -8, 0, 1); thing('coral', c, (z0 + z1) / 2 - 2.7, PI + Math.atan((z0 - z1) / 8.4) * -1, { w: 9, y: SEA, h2: .95 + .3 * r() }); }
  for (let z = 14; z < 104; z += 9.6) { const [x0] = edge(130, z, -1, 0), [x1] = edge(130, z + 9.6, -1, 0); thing('coral', (x0 + x1) / 2 + 3.7, z + 4.8, E + Math.atan((x1 - x0) / 9.6), { w: 10, y: SEA, h2: .85 + .4 * r() }); }
  thing('stage', -52, -8.2, PI, { y: 1.05, d: 9 }); thing('stage', 25, -7.6, PI, { y: 1.05, d: 8.6 }); thing('mooring', -31, 1.9, PI, {}); thing('mooring', 9, 1.8, PI, { line: [7.8, .9, -12.2], sag: .5 }); thing('mooring', 58, 2, PI, {});
  thing('careened', -85, -5.6, W, { y: SEA }); thing('sloop', -6, -10.5, W + .06, { y: SEA }); 
  for (const [x, z, a, o] of [[-49, -5, .1, {}], [-15.4, -1.2, .35, { paint: [.42, .20, .16] }], [28.6, -4.8, -.08, {}], [22, -3, .3, { canoe: true }], [-38, -9, 1.3, { canoe: true }]]) thing('boat', x, z, a, { y: .02, ...o });


  /* ---------- goods on the shore, and what goes on there ---------- */
  const T = (n, list) => { for (const [x, z, a = 0, o = {}] of list) thing(n, x, z, a, o); };
  T('salt', [[-102, 11.6, .2, { w: 6 }], [-107, 17.6, .6, { w: 5 }], [-101.8, 19, 0, { w: 4 }], [-107, 9.6, 1, { w: 4 }]]); T('dyewood', [[-93.4, 9.2, .1], [-90.4, 9.6, -.05, { n: 6 }], [-23.6, 9.6, 1.5]]); T('goods', [[-54.8, 5.2, .2, { kind: 'wine' }], [-48.6, 4.6, 1.3, { kind: 'mixed' }], [-57.6, 9.4, 0, { kind: 'sacks' }], [-19.4, 5.4, .3, { kind: 'bales' }], [-16.6, 9.2, .1, { kind: 'water' }], [-25.6, 5.6, 1, { kind: 'mixed' }], [22, 6.4, .4, { kind: 'mixed' }], [30.4, 5.2, .1, { kind: 'water' }], [-38.4, 9.4, 0, { kind: 'wine', n: 3 }], [-76, 8.6, .2, { kind: 'mixed' }], [14.4, 9.4, .1, { kind: 'sacks' }], [-97.6, 6.8, 1.2, { kind: 'bales' }]]);
  T('hides', [[-87.6, 6.4, .3], [-21.8, 4.4, .9], [-85.4, 7, -.3]]); T('tiles', [[-63.6, 8.8, .1], [-14.4, 40, 1.57]]); T('timber', [[-70, 5.8, .12], [44, 6.6, -.1]]); T('shears', [[-13.6, 2.6, PI]]); T('scales', [[-45, 5.6, .3], [18.6, 5.2, -.2]]); T('anchor', [[-65, 3.6, .6], [36.4, 5.4, 2], [3.6, 4.8, 1.1]]); T('net', [[-41.4, 4.4, .1, { w: 6 }], [40, 9.6, .5, { w: 6 }], [51.6, 7.4, -.2]]); T('casks', [[-61, 5.6, .3, { n: 4, kind: 'barrels' }], [-31, 9.6, .1, { kind: 'stack' }], [7.4, 9.8, 0, { n: 3, kind: 'barrels' }], [27.6, 11.6, .2, { n: 4 }]]);
  T('stall', [[20.4, 10.6, .1, { what: 'fish', col: [.70, .63, .50] }], [31.4, 11, -.2, { what: 'fish', col: [.62, .54, .42] }], [-4.2, 31.4, .06, { what: 'fruit' }], [.6, 31.8, -.05, { what: 'fowl', col: [.66, .60, .48] }], [5.2, 31.2, .1, { what: 'fruit', col: [.74, .66, .50] }], [-36, 31.4, 1.6, { what: 'fruit', col: [.60, .50, .40] }]]);
  T('boat', [[-90.6, 1.9, 2.0, { paint: null }], [46.6, 1.2, 2.4, { canoe: true }], [-55.6, 1, .5, { paint: [.42, .22, .16] }], [34.4, .8, -.5, {}]]); T('beasts', [[-34, 8, .4, { kind: 'donkey' }], [-22, 30.6, 1.5, { kind: 'donkey' }], [-68.6, 10.2, 0, { kind: 'hens' }], [-80, 32, 0, { kind: 'hens', n: 4 }], [12, 33, 0, { kind: 'hens' }], [32.4, 79.6, 0, { n: 4 }], [-66, 117, 0, { n: 4 }], [52, 124, 1, { n: 3 }], [108, 40, 0, { n: 3 }]]);
  // the street
  T('casks', [[-84.4, 29, .2, { kind: 'barrels', n: 4 }], [-50.6, 33.4, .1, { kind: 'barrels', n: 3 }], [-26.4, 33.6, 0, { n: 3 }], [16.6, 28.4, .3, { kind: 'stack' }], [-68, 28.2, 0, { kind: 'stack' }]]); T('goods', [[-90, 33.4, .1, { kind: 'mixed' }], [-41, 28.4, .2, { kind: 'sacks' }], [-13.6, 28.6, .5, { kind: 'water' }], [22.6, 33, 1.4, { kind: 'mixed' }], [-58, 29, 0, { kind: 'bales' }]]);

  // in the fort's court, and in the wedge of open ground beside it
  T('casks', [[58.4, 37.4, .3, { kind: 'barrels', n: 5 }], [75.6, 60.4, 0, { kind: 'stack' }]]); T('timber', [[73.4, 40.6, 1.5, { w: 4.4 }]]); T('washing', [[56.6, 57.6, E, { w: 4.6 }], [56.6, 52, E, { w: 4 }], [76, 52.6, E, { w: 4.6 }]]); T('goods', [[60.6, 42.6, .4, { kind: 'mixed' }], [37.6, 32.6, 1.2, { kind: 'water', n: 4 }], [38.2, 48.6, .2, { kind: 'mixed' }]]); T('beasts', [[70.6, 45.6, 0, { kind: 'hens', n: 5 }], [37.8, 56.4, 0, { kind: 'donkey' }], [36.6, 70.6, 0, { kind: 'hens' }]]); T('stall', [[37.6, 41, W, { what: 'fowl', col: [.70, .60, .44] }]]); T('hides', [[37.2, 60.6, .4]]);

  /* ---------- the yards between the houses ---------- */
  const lot = (x0, x1, z0, z1, o = {}) => { const m = (x0 + x1) / 2, w = x1 - x0; for (const x of o.ends ?? [x0 + .2, x1 - .2]) thing('yardWall', x, (z0 + z1) / 2, E, { w: z1 - z0 - .1, gate: r() < .3 }); if (o.mid !== false) thing('yardWall', m, (z0 + z1) / 2, E, { w: z1 - z0 - .3 }); for (const [a, c] of [[x0 + 2.4, 1], [m + 2.3, 0]]) { if (r() < .82) thing('kitchen', a, c ? z0 + 3 : z1 - 3.1, c ? 0 : PI, { w: 3.2 + .4 * r(), d: 2.7 }); } if (r() < .75) thing('cistern', x1 - 2.1, z0 + 2.7, 0, { w: 3 }); if (r() < .8) thing('washing', x0 + w * .27, z1 - 1.0, .05, { w: Math.min(4, w * .42) }); if (r() < .7) thing('beasts', m - w * .12, z0 + 4, 0, { kind: 'hens', n: 3 }); if (r() < .5) thing('cactus', m - .9, z1 - 1.0, 0, { n: 4, h2: 2.6, agave: false }); };
  for (const [a, c] of [[-94.8, -82.8], [-78.8, -67.2], [-62.4, -50.6], [-46.4, -36.2], [-27.8, -17], [-11.6, -.6], [4, 16.6]]) lot(a, c, 47.9, 54.4);

  // and in the gaps of the back blocks: a wall to the lane with a gate, a kitchen or a cistern, whatever grows
  const gap = (x, z, ry, w, k) => { thing('yardWall', x, z, ry, { w: w - .1, gate: true }); const e = ry > 0 ? -1 : 1; if (k === 'c') thing('cistern', x + e * 3.4, z, ry, { w: Math.min(3.4, w - 1) }); else if (k === 'k') thing('kitchen', x + e * 3.2, z, ry, { w: Math.min(3.6, w - 1) }); else { thing('cactus', x + e * 2.6, z + .8, 0, { n: 5 }); thing('washing', x + e * 4.6, z - .4, ry, { w: 3.6 }); } if (k !== 'k') thing('beasts', x + e * 1.8, z - .9, 0, { kind: 'hens', n: 3 }); };
  gap(X(1), Z3 + 17.7, W, 5, 'k'); gap(X(1) + BW, Z3 + 13.9, E, 5.4, 'c'); gap(X(3), Z3 + 12.4, W, 4.8, 'c'); gap(X(3) + BW, Z3 + 13.4, E, 6, 'w'); gap(X(4), Z3 + 8.9, W, 4.6, 'k'); gap(X(4) + BW, Z3 + 18.7, E, 6.4, 'w'); gap(X(5), Z3 + 18.2, W, 5.6, 'w'); gap(X(5) + BW, Z3 + 12.9, E, 5, 'k');
  for (const [i, z] of [[1, 7], [1, 24], [3, 6], [3, 22], [4, 5], [4, 26], [5, 6], [5, 24]]) thing('washing', X(i) + BW / 2 - .1, Z3 + z, E, { w: 3 });
  T('goods', [[X(0) + 13.4, 71.6, .4, { kind: 'water' }], [X(0) + 9.6, 92.6, .1, { kind: 'mixed' }]]); T('casks', [[X(0) + 12, 76.4, .2, { kind: 'barrels', n: 5 }], [X(2) + 1, 98.4, 0, { n: 3, kind: 'barrels' }]]); T('beasts', [[X(0) + 10.4, 84, 0, { n: 3 }]]);

  /* ---------- outside the wall: the loose stone walls and the belt of thorn, the churchyard, the road ---------- */
  thing('graves', -40, 131, 0, { w: 14, d: 10 }); for (const [x, z, a, w] of [[-40, 120, 0, 14.6], [-47.3, 126, E, 11.5], [-32.7, 126, E, 11.5], [-44.6, 131.8, 0, 5.4], [-35.4, 131.8, 0, 5.4]]) thing('looseWall', x, z, a, { w, h2: 1.1 });
  for (let x = -96; x < 34; x += 9.2) if (Math.abs(x + 9) > 7) { thing('looseWall', x + 4.4, 114.6 + .8 * Math.sin(x), .03 * Math.sin(x * 3), { w: 8.8, h2: 1.55 }); thing('brush', x + 4.4, 116.8 + .8 * Math.sin(x), .05, { w: 8.6, d: 1.9, h2: 1.6 }); if (Math.abs(x + 40) > 12) thing('looseWall', x + 4.6, 119 + .9 * Math.sin(x * 2), -.04, { w: 8.4, h2: .85 }); }
  // the sea side of the fort: sheds and a wall of piled stone
  T('looseWall', [[106, 32, E, { w: 13, h2: 1.3 }], [106.8, 46, E + .1, { w: 13, h2: 1.3 }], [106.6, 60, E - .05, { w: 13, h2: 1.2 }]]); thing('workshop', 102.4, 66.6, W, { w: 7.4, d: 4.6, trade: 'cooper' }); T('cactusHedge', [[29.6, 80, E, { w: 11 }], [32.4, 74.4, 0, { w: 5.4 }], [32.4, 85.6, 0, { w: 5.4 }]]); T('kitchen', [[32, 92.4, W, { w: 3.6 }]]);

  /* ---------- what grows: cactus, thorn, agave; nothing green for long ---------- */
  const PATHS = [{ P: [[-104, 8], [-60, 7.4], [-20, 8], [30, 8.6], [66, 13]], w: 6.5 }, { P: [[66, 13], [66, 19]], w: 5 }, { P: [[-100, 31], [20, 31.2], [31, 30], [33, 12]], w: 7.5 }, { P: [[33, 27], [37, 40], [36.4, 66], [28, 71], [27.4, 100]], w: 5 }, { P: [[-98, 66], [30, 66]], w: 3.4 }, { P: [[-98, 100.8], [34, 100.8]], w: 2.8 }, ...[0, 1, 2, 3, 4].map(i => ({ P: [[X(i) + BW + 1.6, 66], [X(i) + BW + 1.6, 100]], w: 3 })), ...[-81, -65, -48.4, -30.2, -11.2, 2].map(x => ({ P: [[x, 9], [x, 34]], w: 2.6 })), { P: [[-12.4, 100], [-12.4, 118], [-20, 138], [-8, 162], [6, 200], [2, 232]], w: 3.6 }, { P: [[-12.6, 118], [30, 128], [80, 140], [120, 170]], w: 2.4 }, { P: [[-13, 121], [-40, 119.6 + 14], [-80, 140], [-110, 170]], w: 2 }, ...GAPS.map(c => ({ P: [[c, -2], [c, 9]], w: 4 }))];
  const near = (x, z) => trod(PATHS, x, z) > .1, G2 = (n, k, x0, x1, z0, z1, m, o) => { for (let i = 0, t = 0; i < n && t < n * 14; t++) { const x = x0 + (x1 - x0) * r(), z = z0 + (z1 - z0) * r(); if (inland(x, z) < 5 || near(x, z) || taken(x, z, m)) continue; thing(k, x, z, k === 'thorn' ? (r() - .5) * .7 : r() * 6, o(r)); i++; } };
  G2(16, 'thorn', -100, 110, 123, 150, 2, q => ({ h2: 2.2 + 1.3 * q() })); G2(26, 'thorn', -140, 150, 150, 215, 1.5, q => ({ h2: 2 + 1.2 * q() })); G2(7, 'thorn', 100, 113, 16, 110, 2, q => ({ h2: 1.8 + q() })); G2(5, 'thorn', -118, -106, 26, 110, 2, q => ({ h2: 1.8 + q() })); T('thorn', [[37.4, 63, .1, { h2: 3 }], [33.6, 82.6, -.2, { h2: 2.8 }], [39.6, 98, 0, { h2: 2.6 }], [47, 92, .2, { h2: 3 }], [72, 96, 0, { h2: 2.7 }]]);
  G2(20, 'cactus', -110, 115, 121, 158, 1.6, q => ({ n: 4 + Math.floor(4 * q()), h2: 2.6 + 2.2 * q() })); G2(9, 'cactus', 40, 112, 84, 118, 1.6, q => ({ n: 5, h2: 2.6 + 1.6 * q() })); G2(12, 'cactus', -130, 140, 158, 205, 1.4, q => ({ n: 4, h2: 3 + 2 * q() })); G2(6, 'cactus', -118, -106, 26, 108, 1.6, q => ({ n: 4, h2: 2.4 + 1.4 * q() }));
  for (let i = 0, t = 0; i < 1300 && t < 9000; t++) { const x = -190 + 420 * r(), z = 108 + 120 * r(), g = patch(x, z, 17); if (inland(x, z) < 4 || near(x, z) || taken(x, z, .8) || g < .45 && r() < .88) continue; const big = r() < .30, d = .75 + .5 * r(); tree(big ? 'bush' : 'tuft', big ? i % 2 : 0, x, z, big ? .8 + .9 * r() : 1 + .9 * r(), big ? [d * 1.75, d * 1.45, d * 1.1] : [d * 1.7, d * 1.4, d * .85]); i++; }
  for (let i = 0, t = 0; i < 110 && t < 3000; t++) { const s2 = r() < .5, x = s2 ? 99 + 14 * r() : -120 + 18 * r(), z = 12 + 96 * r(); if (inland(x, z) < 4 || taken(x, z, .6)) continue; const d = .8 + .5 * r(); tree(r() < .15 ? 'bush' : 'tuft', 0, x, z, .5 + .5 * r(), [d * 1.15, d, d * .62]); i++; }

  // the ground: pale coral dust; bare rock near the water and on the slopes; brown where feet and wheels go; dirt round the houses; dry growth outside
  const slope = (x, z) => Math.hypot(hAt(x + 1.5, z) - hAt(x - 1.5, z), hAt(x, z + 1.5) - hAt(x, z - 1.5)) / 3, town = L.BUILDINGS.filter(b => b.kind !== 'fort' && b.kind !== 'church'), FT = { x0: 41, x1: 91, z0: 19, z1: 78 };
  const GROUND = { base: { tex: 'sand', scale: 6, tint: [1.0, .98, .95] }, layers: [
    { tex: 'earth', scale: 7, tint: [1.28, 1.16, 1.02], at: (x, z) => z > 107 ? cl(.10 + .75 * sm(.38, .72, patch(x, z, 21) * .65 + patch(x + 40, z, 6) * .35), 0, .8) : x > FT.x0 && x < FT.x1 && z > FT.z0 && z < FT.z1 ? .22 * patch(x, z, 5) : z > 28 && x < 36 && x > -101 ? .42 * patch(x, z, 7) + (z < 101 ? .5 * worn(town, x, z, 2.6) * (.3 + .7 * patch(x, z, 3)) : 0) : .18 * patch(x, z, 6) },
    { tex: 'rock', scale: 9, tint: [1.08, 1.02, .94], at: (x, z) => { const d = inland(x, z); return cl((z > 106 ? .85 * sm(.52, .74, patch(x, z, 15) * .55 + patch(x, z, 5) * .45) + 1.1 * sm(.34, .62, slope(x, z)) : z < 11 || x > 98 || x < -103 ? .5 * sm(.5, .74, patch(x, z, 6)) : 0) + .95 * (1 - sm(1.2, 4.6, d + 2 * patch(x, z, 3))) * (1 - gapAt(x) * (z < 9)), 0, 1); } },
    { tex: 'wet', scale: 5, tint: [1.22, 1.12, .98], at: (x, z) => .92 * trod(PATHS, x, z) * (.65 + .45 * patch(x, z, 4)) },
  ] };
  return { ...L, FORTS: L.BUILDINGS.filter(b => b.kind === 'fort'), STREETS: [], GROUND, hAt, SEA, LOOK: [-2, 3, 28], bounds: { x0: -210, x1: 250, z0: -110, z1: 230 } }; }
