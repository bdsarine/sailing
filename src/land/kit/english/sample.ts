// @ts-nocheck
// A corner of an English port, to look at the kit by (land/gallery.ts): not a map of Port Royal, though it is put together by what is known of it.
// A low spit of sand with the harbour on one side (z < 0) and the open sea on the other; wharves all along the harbour; Thames Street
// behind them with the merchants' brick; the High Street, thirty feet wide, with the market, the stocks and the bell; the timber end of
// town behind; the fort at the point; and out along the beach the huts of a younger settlement, which Port Royal did not have.
import { PIECES } from './catalogue';
import { eaves } from './houses';

const cl = (v, a, b) => Math.max(a, Math.min(b, v)), sm = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const SEA = 0, DECK = 1.5, WHARF = { x0: -84, x1: 56 }, SOUTH = 128, WEST = -147;
const wob = x => 2.2 * Math.sin(x * .05) + 1.3 * Math.sin(x * .13 + 1);
/** How far a place is inside the shore (m), the wharves' stretch left out. */
export function inland(x, z) { const e = sm(56, 130, x), n = 3 + 16 * e + wob(x) * sm(56, 70, x), s = SOUTH - 34 * e + wob(x + 40), rx = x - (WEST + 34), rz = z - (n + s) / 2, half = (s - n) / 2; let d = Math.min(z - n, s - z); if (rx < 0) d = Math.min(d, half - Math.hypot(rx * half / 34, rz)); return d; }
export function hAt(x, z) { const lump = .10 * Math.sin(x * .11 + z * .07) * Math.sin(z * .13 - x * .05) + .04 * Math.sin(x * .5) * Math.sin(z * .43);
  const beach = d => d > 0 ? 1.45 * sm(0, 15, d) + .25 * sm(12, 34, d) : -1.1 * sm(0, -7, d) + Math.min(0, d + 5) * .10 - .02; const b = Math.max(-5.5, beach(inland(x, z)));
  const w = Math.min(sm(WHARF.x0 - .5, WHARF.x0 + .5, x), 1 - sm(WHARF.x1 - .5, WHARF.x1 + .5, x)); if (w > 0 && z < 40) { const q = z < 1.1 ? -4.4 : z < 2.4 ? -4.4 + (z - 1.1) / 1.3 * 5.80 : 1.39, k = sm(8, 24, z); return (q + (b - q) * k) * w + b * (1 - w) + lump * sm(6, 14, z); } return b + lump * sm(3, 14, inland(x, z)); }

export const STREETS = [{ x0: -84, x1: 60, z: 10.7, w: 5 }, { x0: -84, x1: 64, z: 48.6, w: 9.1 }, { x0: -84, x1: 74, z: 87.6, w: 8 }, { z0: 8, z1: 104, x: -43.2, w: 6.5 }, { z0: 8, z1: 104, x: 13.2, w: 6.2 }];

export function sample() {
  const BUILDINGS = [], THINGS = []; let id = 0;
  const put = (piece, x, z, dx, dz, o = {}) => { const q = PIECES[piece], w = o.w ?? q.w, d = o.d ?? q.d, side = Math.abs(dx) > .5; const b = { id: id++, name: q.title, piece, kind: q.kind, x: x - dx * d / 2, z: z - dz * d / 2, w: side ? d : w, d: side ? w : d, h: q.h, dx, dz, loot: q.group === 'house' || q.group === 'landmark' ? 1 : 0, search: 0, ...o, ...(q.preset.stuff ? { h: eaves({ ...q.preset, ...o }) } : {}), seed: o.seed ?? id * 3.7 }; b.w = side ? d : w; b.d = side ? w : d; BUILDINGS.push(b); return b; };
  // a row of houses along a street: x from x0 on, their fronts on z, facing dz; a gap is a number, a house [piece, settings]
  const row = (x0, z, dz, list) => { let x = x0; list.forEach((q, i) => { if (typeof q === 'number') { x += q; return; } const [piece, o = {}] = q, w = o.w ?? PIECES[piece].w, lo = i === 0 || typeof list[i - 1] === 'number', hi = i === list.length - 1 || typeof list[i + 1] === 'number';
      put(piece, x + w / 2, z + (o.back || 0) * -dz, 0, dz, { ...o, ...(dz > 0 ? { endL: lo, endR: hi } : { endL: hi, endR: lo }) }); x += w; }); return x; };
  const thing = (piece, x, z, ry = 0, o = {}) => THINGS.push({ piece, x, z, ry, seed: THINGS.length * 2.9 + 3, ...o }), S = Math.PI, E = Math.PI / 2, W = -Math.PI / 2;

  // Thames Street, looking on the harbour
  row(-83.5, 13.4, -1, [['warehouse', { w: 18, d: 9.4 }], ['wharfHouse', { w: 7.2, sign: 'anchor' }], ['brickShop', { w: 5.4, storeys: 3, d: 9 }], ['snead', { sash: 0 }]]);
  row(-39.6, 13.4, -1, [['curvedGable', {}], ['brickHouse', { w: 5, storeys: 3, skin: 'tile', cornice: true }], ['row3', {}], 1.25, ['wharfHouse', { w: 6.8, trim: [.66, .64, .58], tone: 1 }], ['brickShop', { w: 5.2, cornice: true, balcony: true, bays: 2 }], ['gableHouse', { w: 5, storeys: 2 }], ['brickHouse', { w: 4.7, storeys: 3, skin: 'tile' }]]);
  row(16.6, 13.4, -1, [['tavern', {}], ['wharfHouse', { w: 7, tone: 3 }], ['brickHouse', { w: 5.2, pent: true }], ['warehouse', { w: 14.5, d: 9, skin: 'shingle', tone: 0 }]]);
  // the High Street's harbour side: backs to the yards
  row(-83, 43.8, 1, [['brickHouse', { w: 5.4, balcony: true, bays: 2 }], ['brickShop', { w: 5.2, use: 'shop', ware: 'pewter' }], ['gableHouse', { w: 5.1 }], ['boardShop', { w: 5.2, d: 7.6 }], ['brickHouse', { w: 4.8, storeys: 3, skin: 'tile' }], 1.2, ['lowShop', { w: 8.4 }]]);
  row(-39.6, 43.8, 1, [['brickShop', { w: 5.4, sign: 'loaf', ware: 'bread' }], ['boardHouse', { w: 5, col: [.36, .33, .31], trim: [.9, .88, .82] }], ['gableHouse', { w: 5.3, use: 'tavern', sign: 'grapes' }], ['brickHouse', { w: 5, pent: true }], ['boardShop', { w: 5.4, storeys: 2 }], 1.3, ['brickHouse', { w: 5.6, bays: 2, balcony: true, cornice: true, skin: 'tile' }], ['brickShop', { w: 5.2, ware: 'cloth' }], ['gableHouse', { w: 5, storeys: 3 }], ['boardHouse', { w: 4.6 }]]);
  row(16.6, 43.8, 1, [['brickShop', { w: 5.6, ware: 'jugs' }], ['brickHouse', { w: 5.2, skin: 'tile' }], ['boardHouse', { w: 5 }], 1.2, ['gableHouse', { w: 5.4, use: 'tavern', sign: 'feathers', stuff: 'brick' }], ['brickHouse', { w: 5 }], ['cottage', { w: 6 }]]);
  // its other side: the King's House, houses, the market place with the Exchange, houses
  put('kingsHouse', -73.4, 55, 0, -1, {}); put('gaol', -53.2, 53.4, 0, -1, {});
  row(-39.6, 53.4, -1, [['brickHouse', { w: 5.4, storeys: 2, balcony: true, bays: 2 }], ['brickShop', { w: 5 }]]); put('exchange', -16.4, 57.4, 0, -1, { w: 15.2 }); row(-4, 53.4, -1, [['gableHouse', { w: 5.2, skin: 'tile' }], ['boardShop', { w: 5.4 }], 1]);
  row(16.6, 53.4, -1, [['brickHouse', { w: 5.2, storeys: 3 }], ['boardHouse', { w: 5.2 }], ['brickShop', { w: 5.4 }], ['cottage', { w: 5.4 }]]);
  // St Paul's at the street's east end, its tower toward it
  put('church', 58, 48.6, -1, 0, { w: 11, d: 27 });
  row(58.5, 23, -1, [['boardHouse', { w: 5.2 }], ['brickHouse', { w: 5 }], ['cottage', { w: 6 }], 1.6, ['boardShop', { w: 5.4 }], ['cottage', { w: 5.8 }]]); row(56, 61.5, -1, [['cottage', { w: 5.6 }], ['boardHouse', { w: 5 }], ['brickHouse', { w: 5.2 }], 2, ['framed', {}]]); row(52, 82.8, 1, [['cottage', { w: 6 }], ['boardHouse', { w: 5 }], 2, ['cottage', { w: 5.8 }]]);
  // the timber end of town
  row(-82, 82.8, 1, [['framed', {}], 1.6, ['boardShop', { w: 5.4 }], ['boardHouse', { w: 5 }], 3, ['cottage', { w: 6.2 }]]); row(-39.6, 82.8, 1, [['honeyLane', {}], 3.4, ['boardHouse', { w: 5.2 }], ['cottage', { w: 5.6 }], 2.6, ['brickHouse', { w: 5, storeys: 2 }], ['boardShop', { w: 5.4 }]]); row(16.6, 82.8, 1, [['boardHouse', { w: 5.2 }], ['cottage', { w: 5.6 }], 2.4, ['framed', { w: 11, stuff: 'board' }]]);
  row(-80, 91.8, -1, [['cottage', { w: 5.8 }], ['boardHouse', { w: 5 }], 3, ['meetingHouse', {}], 4.6, ['cottage', { w: 6 }]]); row(-39.6, 91.8, -1, [['boardHouse', { w: 5 }], ['boardShop', { w: 5.2 }], 1.4, ['cottage', { w: 6 }], ['boardHouse', { w: 5 }], 4, ['cottage', { w: 6.4 }], ['boardHouse', { w: 5.2 }]]); row(16.6, 91.8, -1, [['cottage', { w: 6 }], 3, ['boardHouse', { w: 5.4 }], ['cottage', { w: 5.6 }]]);
  // the works: the fort at the point, its gate toward the town, and the line of guns on the sea side
  put('fort', -89.6, 64, 1, 0, { garrison: 1 }); for (const x of [-49, -24.8, -.6]) put('battery', x, 117.4, 0, 1, {});
  // the young settlement along the beach
  put('clapboard', 92, 82, 0, -1, {}); put('clapboard', 106, 78, 0, -1, { thatch: true, w: 7.4, col: [.62, .58, .52] }); put('palmettoHut', 100, 60, 0, -1); put('palmettoHut', 112, 57, 0, -1, { seed: 9 }); put('logwoodHut', 124, 62, 0, -1); put('palisade', 131.5, 62, 1, 0, { w: 26 });
  for (const [x, z, ry] of [[120, 74, 1.2], [96, 90, 2]]) thing('goods', x, z, ry);

  for (const [a, b, c] of [[72, 41.4, 24], [72, 55.9, 24]]) thing('yardWall', a, b, 0, { w: c, h: 1.1, gate: false }); thing('yardWall', 86.6, 48.6, E, { w: 14.4, h: 1.1, gate: false });
  // yards: a cookroom at the back of a lot, a privy, a fence between neighbours
  const yard = (x, z, dz, w, o = {}) => { if (o.cook !== false) thing('cookroom', x + (o.flip ? -1 : 1) * (w / 2 - 2), z + dz * 1.7, dz > 0 ? S : 0, { w: 3.2, d: 2.8, tone: Math.floor(Math.abs(x)) & 3 }); if (o.privy !== false) thing('privy', x - (o.flip ? -1 : 1) * (w / 2 - .9), z + dz * .6, dz > 0 ? S : 0); };
  for (const [x, z, w] of [[-76, 29.4, 8], [-65, 27.5, 7], [-56, 28, 6.5], [-48, 27.5, 7]]) yard(x, z, -1, w, { flip: x < -60 }); for (const [x, z, w, f] of [[-36.6, 28, 7], [-30.2, 29.6, 5, 1], [-22, 32.8, 5], [-16.5, 32.8, 5, 1], [-6, 28.4, 7], [1, 28.4, 6, 1], [7.5, 28.4, 6]]) yard(x, z, -1, w, { flip: f }); for (const [x, z, w] of [[21, 29, 7], [29, 30.4, 7], [37, 28, 7], [45, 27, 7]]) yard(x, z, -1, w);
  for (const x of [-79, -72, -60.2, -54.5, -32.4, -26, -9.4, -2, 4.6, 24.6, 33, 41]) thing('fence', x, 28.6, W, { w: 9 }); for (const x of [-66, -45, 11.5, 19, 50]) thing('yardWall', x, 28.6, W, { w: 8, gate: false }); for (const [x, z] of [[-69, 31], [-25.8, 32.6], [3, 31.4], [36, 31.6]]) thing('cistern', x, z);
  for (const [x, z, c] of [[-74.1, 22.95, 0], [-29.7, 21.7, 1], [22, 20.2, 0], [31, 23.1, 1]]) thing('shade', x, z, S, { canvas: c, w: 4 });
  for (const [x, z] of [[-79, 69.4], [-66, 70.4], [-52, 67], [-35, 68], [-28, 68.6], [-1, 68], [20, 68], [27, 68.4], [34, 68]]) yard(x, z, 1, 6.4, { flip: x > 0 }); for (const x of [-60, -47, -31.6, 6, 23.6, 30.4]) thing('fence', x, 69.4, W, { w: 10 });
  for (const [x, z] of [[-78, 103], [-70, 103.4], [-34, 103], [-20, 103.4], [2, 103], [20, 103], [32, 103]]) yard(x, z, 1, 6.4);

  // the backs of the lots are fenced from each other
  for (const [x0, x1, z] of [[-82, -46.6, 34.6], [-39.4, 10, 34.6], [16.8, 51, 34.6], [-64, -46.6, 65.6], [-39.4, -26, 74.2], [1, 9.6, 65.4], [16.8, 37, 65.8]]) { const n = Math.max(1, Math.round((x1 - x0) / 6)), w = (x1 - x0) / n; for (let i = 0; i < n; i++) thing('fence', x0 + w * (i + .5), z, 0, { w }); }

  // the wharves
  let x = WHARF.x0; for (const w of [14, 14, 14]) { thing('wharf', x + w / 2, 0, S, { w, y: DECK - .02 }); x += w; } thing('stairs', x + 1.3, 0, S, { y: DECK - .02 }); x += 2.6; for (const w of [13, 13]) { thing('wharf', x + w / 2, 0, S, { w, y: DECK - .02 }); x += w; } thing('careening', x + 9, 0, S, { w: 18, d: 8, y: DECK - .02 }); x += 18; thing('stairs', x + 1.3, 0, S, { y: DECK - .02 }); x += 2.6; for (const w of [14, 14]) { thing('wharf', x + w / 2, 0, S, { w, y: DECK - .02 }); x += w; } thing('pileQuay', (x + WHARF.x1) / 2, 0, S, { w: WHARF.x1 - x, y: DECK - .02 });
  thing('crane', -63, .4, S, { y: DECK - .02 }); thing('wherryBridge', 63, -17, S, { d: 20, w: 3.2, y: DECK - .1 }); thing('turtlePens', 78, 4.2, 0, { w: 8, d: 5.5, y: 1.5 });
  for (const [px, pz, a, o] of [[-75, -2.2, E, {}], [-42.2, -4.2, .2, { paint: [.40, .22, .18] }], [-34, -1.9, E, { canoe: true }], [6.6, -4.4, S, {}], [20, -2, W, { len: 6.8, paint: [.30, .30, .22] }], [66.8, -8, .06, {}], [59.4, -11, S, { canoe: true }], [66.6, -1, .1, { paint: [.40, .22, .18] }]]) thing('boat', px, pz, a, { y: .0, ...o }); for (const [px, pz, a, o] of [[92, 21, .3, {}], [101, 25, -.2, { canoe: true }], [112, 25.5, .1, { paint: [.4, .24, .18] }]]) thing('boat', px, pz, a, o);
  // on the wharves and in the streets
  for (const [px, pz, a, o] of [[-79, 4, 0, { n: 6 }], [-70.5, 3.4, .3, { kind: 'pipes', n: 3 }], [-54, 3.6, 0, { n: 5 }], [-38, 4, .2, { kind: 'stack' }], [-31.5, 3.2, .1, { n: 6 }], [-24.5, 4.2, 0, { kind: 'barrels', n: 5 }], [10.5, 3.4, .2, { n: 5 }], [24, 3.6, 0, { kind: 'pipes', n: 4 }], [36, 4, .2, { n: 6 }], [44, 3.8, 0, { kind: 'stack' }], [31, 10.6, 0, { kind: 'barrels', n: 4 }], [-76, 11.6, 0, { n: 4 }], [40.5, 11.4, .1, { n: 5 }]]) thing('casks', px, pz, a, o);
  for (const [n, px, pz, a, o] of [['scales', -48, 4.6, .2], ['scales', 29, 4.4, -.3], ['goods', -68.6, 6.6, .2], ['goods', -21, 3.4, 1.2], ['goods', 17.4, 4.4, .4], ['goods', 38.5, 5.6, 1.4], ['anchor', 13.6, 5, .5], ['anchor', -58, 4.6, 1.8], ['wagon', -28, 9.6, 1.35], ['jars', 8, 5.4, 0], ['jars', -43.6, 11.9, .4], ['jars', 14.5, 40.4, 0], ['drinkers', 24.6, 11.3, .3], ['drinkers', -26.4, 45.6, .4], ['drinkers', 35.6, 45.6, 0], ['brickPile', -46, 9, .1], ['brickPile', 47, 50.4, 1.5], ['brickPile', 9.6, 89, 0], ['wagon', 22, 50.4, 1.5]]) thing(n, px, pz, a, o || {});
  // the fruit market about the stocks, the fish market by the wherry bridge
  thing('stocks', -20.4, 50.6, S); thing('marketBell', -16.4, 50.8, S); for (const [px, pz, a, w, c] of [[-26.2, 55.4, W, 'fruit'], [-26.2, 59.4, W, 'fowl', [.60, .50, .38]], [-6.2, 58.8, E, 'fruit', [.70, .66, .56]], [-6.2, 62.8, E, 'fowl'], [-9.4, 50.3, 0, 'fruit'], [-27, 50.4, .1, 'fruit', [.66, .58, .44]]]) thing('stall', px, pz, a, { what: w, col: c }); for (const [px, pz, a, w, c] of [[57.8, 9.6, 0, 'fish'], [53.2, 9.2, .1, 'fish', [.66, .60, .48]], [70.6, 14.4, .2, 'turtle'], [75, 13.8, -.1, 'turtle', [.70, .62, .50]]]) thing('stall', px, pz, a, { what: w, col: c });
  thing('breastwork', 122, 88, 0, { w: 9 }); return { BUILDINGS, THINGS, FORTS: BUILDINGS.filter(b => b.kind === 'fort'), STREETS, hAt, SEA, bounds: { x0: -210, x1: 260, z0: -110, z1: 210 } }; }
