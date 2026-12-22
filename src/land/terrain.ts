// @ts-nocheck
// The raid map: a round natural bay between two headlands, a reef across its mouth with one deep channel, a Spanish
// town on its inner shore built round a plaza, a castle on the west headland and a fort on the east, a river with
// mangroves coming in from the east, a hidden cove down the coast with a trail through the hills, and the royal road
// south over the mountains (art direction: tools/agents/briefs/ART_DIRECTION.md). Laid out from a sketch (sketch pixels -> metres, see W2).
// World axes: x east, z south (the sea is to the north, at negative z). Metres; water level y = 0.
// The height field is sampled once into a grid, so heights, picking and the mesh all agree and lookups are cheap.

import { planAt } from './kit/cliffShape';
import { cragRise, cragShelf } from './kit/cragFace';

export const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const fract = v => v - Math.floor(v);
const hash = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
export function vn(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/* ---------- the sketch, in metres ---------- */
const S = 2, X0 = 290, Y0 = 316;               // 2 m to a sketch pixel; the plaza at the origin
const W2 = (sx, sy) => ({ x: (sx - X0) * S, z: (sy - Y0) * S });
const pts = a => a.map(([x, y]) => W2(x, y));
// the shore, west to east, land to the south of it; it runs into the bay and out again
export const COAST = [[-740, -304], [-680, -306], [-620, -296], [-576, -282], [-552, -272], [-524, -284], [-490, -298],   // 0-6 the cove
  [-452, -322], [-412, -354], [-372, -392], [-332, -428], [-292, -458], [-252, -482], [-216, -496],               // 7-13 the west headland's sea face
  [-190, -492], [-176, -472], [-188, -444],                                                                     // 14-16 its point
  [-206, -404], [-222, -372], [-214, -346], [-192, -330], [-210, -314], [-232, -292], [-236, -256], [-226, -222], [-206, -180], [-172, -138], [-118, -100], // 17-27 the bay's west shore, a rocky point
  [-64, -72], [-20, -54], [20, -54], [60, -58], [100, -70], [140, -90], [172, -114], [196, -140],               // 28-35 the town's waterfront, the river mouth
  [206, -176], [200, -214], [214, -248], [244, -258], [278, -266], [298, -290], [292, -318], [264, -332], [228, -340], [206, -364], [196, -402], [182, -438], [154, -468], // 36-48 east shore, a cove
  [112, -490], [104, -510], [134, -530], [196, -540], [262, -526], [326, -500], [384, -480], [452, -470], [540, -466], [660, -464]] // 49-58 the east headland, the coast beyond
  .map(([x, z]) => ({ x, z }));
// the land's west and east sides (beyond the playing area) wander south from the coast's ends; they count as shore too,
// so the coast's ends come down to the sea as headlands, not cut walls
const side = (a, k) => [a, ...Array.from({ length: 30 }, (_, i) => { const z = a.z + (i + 1) * (768 - a.z) / 30, t = (z - a.z) / 120;
  return { x: a.x + k * (9 * Math.sin(t * 2.1) + 4 * Math.sin(t * 5.3 + 1)) * Math.min(1, t), z }; })];
const WEST = side(COAST[0], 1), EAST = side(COAST[COAST.length - 1], -1);
const LAND = [...COAST, ...EAST.slice(1), ...WEST.slice(1).reverse()];
/** Every shoreline, for drawing surf and sand along: the coast and the land's two sides. */
export const SHORES = [COAST, WEST, EAST];
export const BOUNDS = { x0: -640, x1: 400, z0: -592, z1: 324 };
/** Where the boats come in: a little cove well down the coast, out of sight of the castle. */
export const COVE = W2(14, 177);
export const TRAIL = pts([[16, 186], [40, 205], [70, 222], [100, 236], [140, 262], [175, 288], [205, 312], [250, 318]]);
export const ROAD = pts([[292, 336], [296, 365], [302, 400], [310, 452], [313, 478]]);
export const PLAZA = { x: 0, z: 0, r: 14 };
export const QUAY = { x: -30, z0: -96, z1: -56, w: 5 };
export const LOOKOUT = { x: -372, z: -248 };     // a hill between the cove and the bay, looking out to sea
// the hills ring the bay: x, z, radii and height in metres
const HILLS = [[-300, -420, 70, 45, 20], [-372, -250, 58, 48, 30], [-460, -120, 90, 70, 40], [-560, 40, 110, 90, 55], [-270, 120, 110, 70, 48],
  [-60, 270, 150, 70, 62], [170, 200, 110, 80, 58], [330, 40, 90, 100, 52], [340, -250, 80, 120, 48], [262, -470, 64, 36, 22]]
  .map(([x, z, rx, rz, h]) => ({ x, z, rx, rz, h }));
/** The reef across the bay's mouth: two shoals, one deep channel between them. */
export const REEF = [{ x: -106, z: -498, rx: 50, rz: 15 }, { x: 58, z: -522, rx: 34, rz: 12 }, { x: 176, z: -152, rx: 26, rz: 9 }];   // the last: the river's sandbar
const MANGROVE = [{ x: 206, z: -128, rx: 40, rz: 26 }, { x: 176, z: -110, rx: 26, rz: 16 }];
/** Where the castle, the east fort and the waterfront battery stand (the erosion keeps clear of them; BUILDINGS below). */
const FORTS0 = [{ x: -226, z: -462 }, { x: 170, z: -512 }, { x: 38, z: -50 }];
export const TOWN = { x0: -128, x1: 128, z0: -55, z1: 98 };

/* ---------- coast features: cliffs, sea caves, crags, the river and its bridges (map data for kit/coast.ts) ----------
 A cliff runs along the shore between two coast indices (fractions allowed: 2.5 is half way from COAST[2] to COAST[3]);
 h lists its height at even steps along it, and it tapers to nothing over the last `taper` metres at each end.
 A cave is a dark arch in a cliff face, `at` metres from the cliff's start. A crag is a bare rock face on a hillside,
 standing across `ang` (radians, the way it faces), `w` wide and `h` tall; with cave: true it has a cave mouth. */
const coastAt = f => { const i = Math.min(COAST.length - 2, Math.floor(f)), t = f - i, a = COAST[i], b = COAST[i + 1]; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; };
function coastLine(a, b) { const P = [coastAt(a)]; for (let i = Math.ceil(a); i < b; i++) if (i > a) P.push(COAST[i]); P.push(coastAt(b)); return P; }
export const CLIFFS = [
  { line: coastLine(0, 2.55), h: [22, 30, 24, 14], taper: 30, caves: [{ at: 70, w: 13, h: 12 }],                 // the west point, beyond the cove
    forms: [[16, 'slope', 9], [41, 'prow', 10], [90, 'cove', 5], [103, 'prow', 4, .8], [124, 'slump', 10]] },
  { line: coastLine(6.4, 9.5), h: [4, 6.5, 3.5, 7.5, 8.5, 4, 6.8, 4.5, 3.5], taper: 18, caves: [{ at: 118, w: 7, h: 5.5 }],     // low broken rock between the cove and the headland
    forms: [[12, 'shelf', 8], [30, 'slope', 9], [47, 'cove', 4.5, .9], [66, 'steps', 12], [84, 'slump', 5], [97, 'prow', 4, .8], [141, 'shelf', 12, .8], [152, 'cove', 3, .6]] },
  { line: coastLine(10, 15.3), h: [12, 18, 24, 28, 26, 20], taper: 30, caves: [{ at: 150, w: 14, h: 12 }],    // the west headland, under the castle
    forms: [[14, 'slump', 7, .9], [34, 'prow', 9], [52, 'gully', 5], [62, 'shoulder', 3.5], [81, 'steps', 13, .9], [100, 'gully', 3, .7], [118, 'shoulder', 9], [131, 'cove', 3.5, .7], [176, 'wall', 10]] },
  { line: coastLine(50.3, 55.5), h: [14, 22, 26, 22, 16], taper: 30, caves: [{ at: 160, w: 10, h: 8 }],          // the east headland
    forms: [[20, 'slope', 8, .7], [46, 'steps', 14], [66, 'cove', 3.5, .9], [76, 'shoulder', 5], [100, 'prow', 10], [121, 'gully', 6], [141, 'wall', 7], [184, 'cove', 9], [204, 'prow', 6], [231, 'slump', 15], [258, 'steps', 8], [278, 'gully', 4], [292, 'prow', 5, .7], [306, 'slope', 8]] },
].map(c => { let L = 0; c.len = c.line.map((p, i) => (L += i ? Math.hypot(p.x - c.line[i - 1].x, p.z - c.line[i - 1].z) : 0)); c.L = L; return c; });
// the brink holds still where a fort stands near it (kit/cliffShape.ts wears the rest back into gullies and buttresses)
for (const c of CLIFFS) c.calm = (s, r0 = 40, r1 = 55) => { let i = 0; while (i < c.len.length - 2 && c.len[i + 1] < s) i++; const a = c.line[i], b = c.line[i + 1], t = Math.min(1, (s - c.len[i]) / (c.len[i + 1] - c.len[i])), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
  return FORTS0.reduce((m, f) => Math.max(m, 1 - smooth(r0, r1, Math.hypot(x - f.x, z - f.z))), 0); };
// ang left out: the crag faces straight down the hillside it stands on (worked out from HILLS); turn adds to that
export const CRAGS = [
  { x: -330, z: -190, w: 26, h: 14 }, { x: -470, z: -110, w: 24, h: 12, cave: true }, { x: -560, z: 0, w: 26, h: 14 }, { x: -150, z: 160, w: 30, h: 16 },
  { x: -250, z: 100, w: 22, h: 12, cave: true }, { x: 60, z: 220, w: 34, h: 18 }, { x: 300, z: -190, w: 28, h: 14 }, { x: 320, z: -360, w: 22, h: 12 },
  { x: 260, z: 90, w: 24, h: 13 },
].map(g => { if (g.ang != null) return g; let gx = 0, gz = 0;
  for (const H of HILLS) { const e = ell(g.x, g.z, H), k = H.h * Math.exp(-1.9 * e) * 3.8; gx += k * (g.x - H.x) / (H.rx * H.rx); gz += k * (g.z - H.z) / (H.rz * H.rz); }
  return { ...g, ang: Math.atan2(gx, gz) + (g.turn || 0) }; });
/** The river: from the hills south-east of the town, down past its east side to the bay, mangroves at its mouth. */
export const RIVER = { pts: [{ x: 330, z: 230 }, { x: 272, z: 168 }, { x: 222, z: 108 }, { x: 198, z: 50 }, { x: 188, z: -10 }, { x: 180, z: -60 }, { x: 186, z: -100 }, { x: 198, z: -138 }], w: 7, w1: 14 };
/** The cart track east out of town, over the river by the stone bridge, to the farms. */
export const LANE = [{ x: 86, z: 17 }, { x: 140, z: 18 }, { x: 190, z: 17 }, { x: 240, z: 26 }, { x: 320, z: 12 }, { x: 410, z: 4 }];
/** Bridges: a stone arch where the cart track crosses the river. */
export const BRIDGES = [{ kind: 'stone', x: 189.5, z: 17, ang: Math.PI / 2, len: 26, w: 5.5 }];
/** The main street (Calle Real) from the waterfront to the edge of town, and the town's other cobbled streets. */
// The grid (the 1573 ordinances: a plaza, streets at right angles) at a 34 m pitch: cobbled in the old core, dirt lanes
// through the newer blocks at its edges (dirt: true, no paving drawn).
export const STREETS = [{ main: true, pts: [{ x: 17, z: -54 }, { x: 17, z: 94 }], w: 8 }, { pts: [{ x: -17, z: -46 }, { x: -17, z: 60 }], w: 7 },
  { pts: [{ x: -51, z: -46 }, { x: -51, z: 52 }], w: 7 }, { pts: [{ x: 51, z: -46 }, { x: 51, z: 52 }], w: 7 }, { pts: [{ x: -84, z: -17 }, { x: 84, z: -17 }], w: 7 },
  { pts: [{ x: -84, z: 17 }, { x: 84, z: 17 }], w: 7 }, { pts: [{ x: -80, z: 51 }, { x: 80, z: 51 }], w: 7 }, { main: true, pts: [{ x: -44, z: -51 }, { x: 28, z: -51 }], w: 6 },
  { dirt: true, pts: [{ x: -17, z: 60 }, { x: -17, z: 90 }], w: 5 }, { dirt: true, pts: [{ x: 51, z: 52 }, { x: 51, z: 88 }], w: 5 },
  { dirt: true, pts: [{ x: -51, z: 52 }, { x: -51, z: 82 }], w: 5 }, { dirt: true, pts: [{ x: -85, z: -30 }, { x: -85, z: 70 }], w: 5 },
  { dirt: true, pts: [{ x: 85, z: -40 }, { x: 85, z: 76 }], w: 5 }, { dirt: true, pts: [{ x: -118, z: 17 }, { x: -84, z: 17 }], w: 5 },
  { dirt: true, pts: [{ x: 84, z: 17 }, { x: 118, z: 17 }], w: 5 }, { dirt: true, pts: [{ x: -76, z: 85 }, { x: 80, z: 85 }], w: 5 },
  { dirt: true, pts: [{ x: 84, z: -17 }, { x: 116, z: -17 }], w: 5 }];
/** Distance to the nearest street's edge (negative on it). */
export function streetD(x, z) { let d = 1e9; for (const S of STREETS) { const [a, b] = S.pts, dx = Math.max(Math.min(a.x, b.x) - x, 0, x - Math.max(a.x, b.x)), dz = Math.max(Math.min(a.z, b.z) - z, 0, z - Math.max(a.z, b.z));
  d = Math.min(d, Math.hypot(dx, dz) - S.w / 2); } return d; }
/** Wooden piers off the waterfront (to look at: the men use the stone quay, QUAY) and the stone quay wall along the shore. */
export const PIERS = [{ x: 8, z0: -82, z1: -53, w: 3.6 }, { x: 18.5, z0: -80, z1: -53, w: 3 }];
/** The quay wall along the whole town front (kit/buildings.ts walks each stretch out to the water's edge from z), leaving
 out the battery's front (gaps: [x0, x1] where it stops). */
export const SEAWALL = { x0: -112, x1: 122, z: -54, gaps: [[26, 52]] };

/* ---------- distance to the shore (signed: + on land) ---------- */
function segD(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t); }
function inPoly(px, pz, Pl) { let c = false; for (let i = 0, j = Pl.length - 1; i < Pl.length; j = i++) { const a = Pl[i], b = Pl[j]; if ((a.z > pz) !== (b.z > pz) && px < (b.x - a.x) * (pz - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
function lineD(px, pz, L) { let d = 1e9; for (let i = 0; i < L.length - 1; i++) d = Math.min(d, segD(px, pz, L[i], L[i + 1])); return d; }
function coastExact(x, z) { let d = lineD(x, z, COAST);   // the sides wander no more than 15 m off their first point's x: skip one that can't be nearer
  if (Math.abs(x - WEST[0].x) - 15 < d) d = Math.min(d, lineD(x, z, WEST)); if (Math.abs(x - EAST[0].x) - 15 < d) d = Math.min(d, lineD(x, z, EAST));
  return inPoly(x, z, LAND) ? d : -d; }
function ell(x, z, e) { return ((x - e.x) / e.rx) ** 2 + ((z - e.z) / e.rz) ** 2; }

/* river: distance to its centreline, and how far along (0 at the source) */
function riverQ(x, z) { const P = RIVER.pts; let best = 1e9, at = 0, acc = 0;
  for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (L * L)));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (d < best) { best = d; at = acc + t * L; } acc += L; }
  return { d: best, s: at, L: acc }; }
/* cliffs: the nearest cliff, how far it is, its height there */
function cliffQ(x, z) { let best = null;
  for (const c of CLIFFS) { const P = c.line; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (!best || d < best.d) best = { d, c, s: c.len[i] + t * Math.sqrt(L2) }; } }
  return best; }
/** A cliff's height s metres along it (tapering at the ends). */
export function cliffH(c, s) { const f = Math.max(0, Math.min(1, s / c.L)) * (c.h.length - 1), i = Math.min(c.h.length - 2, Math.floor(f)), h = c.h[i] + (c.h[i + 1] - c.h[i]) * (f - i);
  // (it dies away in ragged steps, not down a ramp)
  const v = Math.min(1, Math.min(s, c.L - s) / c.taper), q = v * 3 + .5 * (vn(s * .21, c.L) - .5) * (v < 1 ? 1 : 0), f3 = q - Math.floor(q), st = Math.max(0, Math.min(1, (Math.floor(q) + smooth(.45, .8, f3)) / 3)), sm = smooth(0, 1, v);
  return h * (sm + (st - sm) * .75 * (1 - (c.calm && v < 1 ? c.calm(s, 52, 68) : 0)) * smooth(0, .15, v) * (1 - smooth(.85, 1, v))); }
/** How far back from the waterline the cliff face stands (the ground is sea floor in front of it, plateau behind). */
export const CLIFF_SET = 2.6;
/** The height of the cliff at a point on (or within 8 m of) a cliff's line, else 0. */
export function cliffHere(x, z) { const q = cliffQ(x, z); return q && q.d < 8 ? cliffH(q.c, q.s) : 0; }
/** The nearest cliff: how far its line is from (x, z) and its height there (for colouring the sea deep beneath it). */
export function cliffNear(x, z) { const q = cliffQ(x, z); return q ? { d: q.d, H: cliffH(q.c, q.s), c: q.c, s: q.s } : { d: 1e9, H: 0 }; }
/** Is (x, z) inside a cliff's rock: from where it stands in the water back to `back` metres behind its brink? Nobody walks or
 *  rows there (nav.ts); what the ground's height says there is only what lies hidden under the face. */
export function inCliff(x, z, back = 4) { const q = cliffQ(x, z); if (!q || q.d > 34 || cliffH(q.c, q.s) < 1.8) return false;
  const o = coastD(x, z) - CLIFF_SET; return o > -Math.max(.5, planAt(q.c, q.s, 'foot')) - .4 && o < planAt(q.c, q.s, 'rim') + back; }
let RB = null; // the river bed's height, sampled every 4 m along it (never rising downstream)

/* ---------- the ground, sampled every 2 m ---------- */
const G = 2, GM = 170, GX0 = BOUNDS.x0 - GM, GZ0 = BOUNDS.z0 - GM, GNX = Math.ceil((BOUNDS.x1 - BOUNDS.x0 + 2 * GM) / G) + 1, GNZ = Math.ceil((BOUNDS.z1 - BOUNDS.z0 + 2 * GM) / G) + 1; // covers the whole ground mesh
let HG = null, DG = null, KG = null;
/** Ground kinds: 0 sea, 1 beach, 2 open ground, 3 jungle, 4 mangrove, 5 town, 6 trail or road. */
export const KIND = { sea: 0, beach: 1, open: 2, jungle: 3, mangrove: 4, town: 5, track: 6, river: 7, rock: 8 };
function townW(x, z, f = 30) { const dx = Math.max(TOWN.x0 - x, 0, x - TOWN.x1), dz = Math.max(TOWN.z0 - z, 0, z - TOWN.z1); return 1 - smooth(0, f, Math.hypot(dx, dz)); }
function natural(x, z) { const d = coastExact(x, z); if (d < 0) return 0;
  let h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
  for (const H of HILLS) { const e = ell(x, z, H); h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 40, d); }
  h += Math.max(0, z - 120) * .04 * smooth(20, 80, d) + ridges(x, z) * 58 * smooth(40, 190, d) * (1 - townW(x, z, 110));
  const tw = townW(x, z) * smooth(3, 14, d); return h + (2 + Math.max(0, z + 50) * .045 - h) * tw; }
function riverBed() { const q = riverQ(0, 0), n = Math.ceil(q.L / 4) + 1; RB = new Float32Array(n); let acc = 0, i = 0; const P = RIVER.pts;
  for (let k = 0; k < n; k++) { const s = k * 4; while (i < P.length - 2 && acc + Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z) < s) { acc += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); i++; }
    const a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), t = Math.min(1, (s - acc) / L), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    RB[k] = Math.min(k ? RB[k - 1] - .02 : 99, natural(x, z) - 1.6, 14 * (1 - s / q.L) - 1.2); } }
/** The river bed's height s metres from the source. */
export function bedAt(s) { if (!RB) riverBed(); const f = Math.max(0, Math.min(RB.length - 1.001, s / 4)), i = Math.floor(f); return RB[i] + (RB[i + 1] - RB[i]) * (f - i); }
/** The river at (x, z): its half-width there, distance from the centre, the bed and the water surface. */
export function riverAt(x, z) { const q = riverQ(x, z), hw = (RIVER.w + (RIVER.w1 - RIVER.w) * q.s / q.L) / 2, bed = bedAt(q.s); return { d: q.d, s: q.s, L: q.L, hw, bed, surf: Math.max(.05, bed + .7) }; }
/* the hills' shape: warped, ridged noise, so they run in spurs and valleys down to the shore rather than sitting as blobs */
function ridges(x, z) { const wx = x + 70 * (vn(x * .0045, z * .0045) - .5), wz = z + 70 * (vn(x * .0045 + 9.3, z * .0045 + 3.1) - .5);
  let v = 0, a = .58, f = 1 / 260; for (let o = 0; o < 3; o++) { const n = 1 - Math.abs(2 * vn(wx * f + o * 17, wz * f - o * 11) - 1); v += a * n * n; a *= .5; f *= 2.03; } return v; }
const trackD = (x, z) => Math.min(lineD(x, z, TRAIL), lineD(x, z, ROAD), lineD(x, z, LANE));
/* water erosion: droplets run downhill over the height grid, picking up and dropping soil, cutting gullies into the hills.
 Seeded, so every load gets the same land. mask (0..1 per cell) keeps it off the town, the paths, cliffs, river and shore. */
function erode(Hm, mask, drops) { let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = 2, BR = [];
  for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) { const w = R + .5 - Math.hypot(di, dj); if (w > 0) BR.push([di, dj, w]); } const bw = BR.reduce((s, b) => s + b[2], 0); BR.forEach(b => b[2] /= bw);
  const hg = (px, pz) => { const i = Math.floor(px), j = Math.floor(pz), u = px - i, v = pz - j, k = j * GNX + i, a = Hm[k], b = Hm[k + 1], c = Hm[k + GNX], d = Hm[k + GNX + 1];
    return [a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v, ((b - a) * (1 - v) + (d - c) * v) / G, ((c - a) * (1 - u) + (d - b) * u) / G]; };
  for (let n = 0; n < drops; n++) { let px = 3 + r() * (GNX - 7), pz = 3 + r() * (GNZ - 7); if (mask[Math.floor(pz) * GNX + Math.floor(px)] < .05) continue;
    let dx = 0, dz = 0, sp = 1, wat = 1, sed = 0;
    for (let st = 0; st < 48; st++) { const i = Math.floor(px), j = Math.floor(pz), u = px - i, v = pz - j, k = j * GNX + i, [h, gx, gz] = hg(px, pz);
      dx = dx * .08 - gx * .92; dz = dz * .08 - gz * .92; const L = Math.hypot(dx, dz); if (L < 1e-6) break; dx /= L; dz /= L; px += dx; pz += dz;
      if (px < 3 || pz < 3 || px > GNX - 4 || pz > GNZ - 4) break; const nh = hg(px, pz)[0], dh = nh - h, m = mask[k];
      const cap = Math.max(-dh, .02) * sp * wat * 3.2;
      if (sed > cap || dh > 0) { const dep = (dh > 0 ? Math.min(dh, sed) : (sed - cap) * .25) * Math.max(m, .3); sed -= dep;
        Hm[k] += dep * (1 - u) * (1 - v); Hm[k + 1] += dep * u * (1 - v); Hm[k + GNX] += dep * (1 - u) * v; Hm[k + GNX + 1] += dep * u * v; }
      else { const ero = Math.min((cap - sed) * .3, -dh); for (const [di, dj, w] of BR) { const q = (j + dj) * GNX + i + di, e = ero * w * mask[q]; Hm[q] -= e; sed += e; } }
      sp = Math.sqrt(Math.max(0, sp * sp + dh * -4)); wat *= .985; } } }
/** (x, z) from a crag's own standpoint: along its face, and back into the hill. */
const cragUV = (g, x, z) => { const dx = x - g.x, dz = z - g.z; return [dx * Math.cos(g.ang) - dz * Math.sin(g.ang), -(dx * Math.sin(g.ang) + dz * Math.cos(g.ang))]; };
function build() {
  if (!RB) riverBed();
  HG = new Float32Array(GNX * GNZ); DG = new Float32Array(GNX * GNZ); KG = new Uint8Array(GNX * GNZ); const EM = new Float32Array(GNX * GNZ);
  const CNX = (GNX >> 2) + 2, CNZ = (GNZ >> 2) + 2, CD = new Float32Array(CNX * CNZ); for (let j = 0; j < CNZ; j++) for (let i = 0; i < CNX; i++) CD[j * CNX + i] = coastExact(GX0 + i * 4 * G, GZ0 + j * 4 * G);
  for (let j = 0; j < GNZ; j++) for (let i = 0; i < GNX; i++) {
    const x = GX0 + i * G, z = GZ0 + j * G, k = j * GNX + i;
    // the shore distance exactly near the shore, and from a coarse 8 m grid of it further off (it changes smoothly there)
    const ci = Math.min(CNX - 2, i >> 2), cj = Math.min(CNZ - 2, j >> 2), cu = (i - ci * 4) / 4, cv = (j - cj * 4) / 4, ck = cj * CNX + ci;
    const dc = (CD[ck] * (1 - cu) + CD[ck + 1] * cu) * (1 - cv) + (CD[ck + CNX] * (1 - cu) + CD[ck + CNX + 1] * cu) * cv, d = Math.abs(dc) < 30 ? coastExact(x, z) : dc; DG[k] = d;
    let h;
    if (d < 0) { h = Math.max(-9, d * .09 * (.55 + 1.1 * vn(x * .011 + 4.2, z * .011 + 7.7)));   // the shelf runs out wide off some stretches, drops off quickly off others
      // dredged water off the town's quay wall (SEAWALL, below): deep enough to lie alongside a few metres out
      if (x > -116 && x < 126 && z > -150 && z < -40 && d > -45 && !(x > 26 && x < 52)) { const w = 1 - smooth(28, 45, -d); h = Math.min(h, h + (-(.8 + 3.7 * smooth(0, 10, -d)) - h) * w); }   // (blending back into the natural floor by 45 m out)
      for (const R of REEF) { const e = ell(x, z, R) * (1 + .5 * (vn(x * .035, z * .035) - .5)); if (e < 2.2) h = Math.max(h, -.6 - 1.2 * e + .5 * vn(x * .12, z * .12) - (e > 1 ? (e - 1) * 4 : 0)); } }
    else {
      h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
      for (const H of HILLS) { const e = ell(x, z, H); h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 40, d) * (1 + .25 * Math.abs(vn(x * .045 + H.x, z * .045) * 2 - 1) * Math.exp(-e)); }
      h += Math.max(0, z - 120) * .04 * smooth(20, 80, d);
      h += ridges(x, z) * 58 * smooth(40, 190, d) * (1 - townW(x, z, 110));
      const tw = townW(x, z) * smooth(3, 14, d); h += (2 + Math.max(0, z + 50) * .045 - h) * tw;
      // the quay apron: filled level with the quay wall's coping (1.55) behind the wall along the town front, rising into the town
      if (x > SEAWALL.x0 - 2 && x < SEAWALL.x1 + 2 && z > -150 && z < -30 && !SEAWALL.gaps.some(([a, b]) => x > a - 1 && x < b + 1)) h = Math.max(h, 1.55 * (1 - smooth(16, 26, d)) + h * smooth(16, 26, d));
      const tr = trackD(x, z); if (tr < 8) h -= (1 - tr / 8) * .4;
      // crags: a shelf standing up out of the hillside for the rain to run round (shaped below)
      for (const g of CRAGS) h += cragShelf(g, ...cragUV(g, x, z));
    }
    // a cliff: sea floor in front of the face, the clifftop behind it, rolling back into the hills
    const cq = cliffQ(x, z); let cliff = 0, ctop = false, brink = 99;
    if (cq && cq.d < 120) { const H = cliffH(cq.c, cq.s); if (H > .5) { const set = d - CLIFF_SET - planAt(cq.c, cq.s, 'rim') + Math.min(1.2, .35 * Math.abs(planAt(cq.c, cq.s + 1, 'rim') - planAt(cq.c, cq.s - 1, 'rim')));   // (a little nearer on the flank of a point, where this grid is coarse)
      brink = set; if (d > -30 && set < 1.5 && cq.d < 30 && d >= 0 && H < 1.7) ;   // (past the end of the rock: the beach runs on)
      else if (d > -30 && set < 1.5 && cq.d < 30) { cliff = 1; h = Math.min(h, -2.5 - Math.max(0, -d) * .25); }
      else if (set >= 1.5) { ctop = H > 3 && cq.d < 45; const s2 = cq.s + (vn(x * .045 + 3, z * .045) - .5) * 16 * smooth(4, 20, set), tf = 1 + (planAt(cq.c, s2, 'top') - 1) * FORTS0.reduce((m, f) => m * smooth(33, 48, Math.hypot(x - f.x, z - f.z)), 1), top = H * (tf + (1 - tf) * smooth(4, 30 + 22 * planAt(cq.c, s2, 'gully'), set)) + .5 + vn(x * .08, z * .08) * 1.5 - smooth(10, 110, set) * H * .55; if (top > h) { h = h + (top - h) * smooth(1.5, 4, set) * (1 - smooth(40, 120, cq.d)); cliff = set < 9 ? 2 : 0; } } } }
    // the river: a channel cut down to its bed, banks sloping up either side
    const rq = riverAt(x, z); let wet = false;
    if (d >= -2 && rq.d < rq.hw + 12) { const bank = rq.bed + .2 + Math.max(0, rq.d - rq.hw * .6) * .55; if (bank < h) h = rq.d < rq.hw + 1 ? Math.min(h, bank) : h + (bank - h) * (1 - smooth(rq.hw + 1, rq.hw + 12, rq.d)); wet = rq.d < rq.hw; }
    HG[k] = h;
    if (d > 30 && !cliff && !ctop) EM[k] = smooth(30, 80, d) * smooth(6, 18, h) * (1 - townW(x, z, 60)) * smooth(10, 30, trackD(x, z)) * smooth(rq.hw + 8, rq.hw + 30, rq.d)
      * (cq ? smooth(40, 90, cq.d) : 1) * FORTS0.reduce((m, f) => m * smooth(30, 60, Math.hypot(x - f.x, z - f.z)), 1) * CRAGS.reduce((m, g) => m * smooth(20, 45, Math.hypot(x - g.x, z - g.z)), 1);
    // what grows there
    let kind = d < 0 ? 0 : d < 5 + 22 * vn(x * .013 + 3.7, z * .013 - 1.2) ? 1 : 2;   // the beach, wide in the bights, a strip by the points
    if (d >= 0) { const tw = townW(x, z), tr = trackD(x, z);
      if (MANGROVE.some(m => ell(x, z, m) < 1)) kind = 4;
      else if (tw > .55) kind = 5;
      else if (tr < 3.5) kind = 6;
      else if (d > 26 && (h > 5 || vn(x * .025 + 11, z * .025) > .38)) kind = 3; }
    if (d < 0 && d > -6 && MANGROVE.some(m => ell(x, z, m) < 1)) kind = 4;
    if (cliff === 2 && brink < 4.5) kind = 8;            // a bare rocky brink along the cliff edge...
    else if (ctop && kind === 1) kind = 2;                         // ...and grass and scrub on the clifftop, not beach sand
    if (wet && d >= 0) kind = 7;
    KG[k] = kind;
  }
  if (!NO_ERODE) { const t0 = performance.now(); erode(HG, EM, 90000); ERODE_MS = performance.now() - t0; }
  // the crags' ground: the shelves worn into knolls, highest off the middle, under rock built on them (kit/cragFace.ts). After
  // the rain, so that shaping a crag re-cuts no valley, and fading out well short of the tracks, which stay as they are
  for (const g of CRAGS) { const R = g.w / 2 + 40, i0 = Math.max(0, Math.ceil((g.x - R - GX0) / G)), i1 = Math.min(GNX - 1, Math.floor((g.x + R - GX0) / G)), j0 = Math.max(0, Math.ceil((g.z - R - GZ0) / G)), j1 = Math.min(GNZ - 1, Math.floor((g.z + R - GZ0) / G));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = GX0 + i * G, z = GZ0 + j * G, k = j * GNX + i, uv = cragUV(g, x, z), dh = cragRise(g, ...uv) - cragShelf(g, ...uv);
      if (dh && KG[k] !== 0 && KG[k] !== 8) HG[k] += dh * smooth(20, 30, trackD(x, z)) * smooth(4, 14, DG[k]); } }
}
export let ERODE_MS = 0;
const NO_ERODE = typeof location !== 'undefined' && /[?&]noerode/.test(location.search);
/** The ground grid's fields as built here (heights, shore distance, kinds), to hand to a worker: a worker sets
 *  globalThis.__terrainFields to them before it imports this module, which then takes them instead of building its own. */
export function terrainFields() { if (!HG) build(); return { HG, DG, KG }; }
function adoptTerrain(f) { if (f && f.HG && f.HG.length === GNX * GNZ && f.DG.length === GNX * GNZ && f.KG.length === GNX * GNZ) { HG = f.HG; DG = f.DG; KG = f.KG; } }
adoptTerrain(globalThis.__terrainFields);
function sample(A, x, z) { const fx = Math.max(0, Math.min(GNX - 1.001, (x - GX0) / G)), fz = Math.max(0, Math.min(GNZ - 1.001, (z - GZ0) / G));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * GNX + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + GNX] * (1 - u) + A[k + GNX + 1] * u) * v; }
export const hAt = (x, z) => { if (!HG) build(); return sample(HG, x, z); };
/** Signed distance to the shore, + on land. */
export const coastD = (x, z) => { if (!HG) build(); return sample(DG, x, z); };
export function kindAt(x, z) { if (!HG) build(); const i = Math.max(0, Math.min(GNX - 1, Math.round((x - GX0) / G))), j = Math.max(0, Math.min(GNZ - 1, Math.round((z - GZ0) / G))); return KG[j * GNX + i]; }
/** Walking pace on this ground: jungle and mangrove are slow going, tracks and streets quick. */
export const PACE = [0, .9, .9, .62, .45, 1, 1, .35, .5];
export const paceAt = (x, z) => PACE[kindAt(x, z)] || .9;
/** A man who has stepped into the sea walks back out of it. */
export function pushAshore(p, margin = .6) { const d = coastD(p.x, p.z); if (d >= margin) return;
  const e = 1.5, gx = coastD(p.x + e, p.z) - coastD(p.x - e, p.z), gz = coastD(p.x, p.z + e) - coastD(p.x, p.z - e), L = Math.hypot(gx, gz) || 1;
  p.x += gx / L * (margin - d); p.z += gz / L * (margin - d); }
export const deep = (x, z) => hAt(x, z) < -2;
/** The deck of a bridge under (x, z), or null: men crossing walk on it rather than down in the river. */
export function bridgeDeck(x, z) { for (const b of BRIDGES) { const dx = x - b.x, dz = z - b.z, al = dx * Math.sin(b.ang) + dz * Math.cos(b.ang), ac = dx * Math.cos(b.ang) - dz * Math.sin(b.ang);
  if (Math.abs(al) < b.len / 2 && Math.abs(ac) < b.w / 2) { const e = b.len / 2, ya = hAt(b.x - Math.sin(b.ang) * e, b.z - Math.cos(b.ang) * e), yb = hAt(b.x + Math.sin(b.ang) * e, b.z + Math.cos(b.ang) * e);
    const k = (al + e) / (2 * e), arch = b.kind === 'stone' ? Math.sin(k * Math.PI) * .9 : 0; return ya + (yb - ya) * k + arch + (b.kind === 'stone' ? .35 : .45); } } return null; }

/* ---------- the town, after the Laws of the Indies ----------
 a grid of square blocks round the plaza; the church on the plaza, the governor's house and the cabildo facing it, the
 customs house on the waterfront by the quay, warehouses near the water, houses in the blocks, thatched huts at the edge.
 x, z: centre; w along x, d along z; h: wall height; door: the side on the street (n = -z toward the bay, s = +z, e, w).
 loot: pieces of eight to be had; search: seconds for ten men (two squads) to break in and strip it (sim.ts tasks). */
const P = 34; // block pitch: 26 m blocks, 8 m streets
export const BUILDINGS = [];
const add = b => BUILDINGS.push(b);
add({ name: 'Iglesia de San Felipe', kind: 'church', x: 0, z: -P, w: 14, d: 24, h: 9, door: 's', loot: 4000, search: 60, what: 'church plate' });
add({ name: 'Casa del Gobernador', kind: 'governor', x: P, z: 0, w: 18, d: 16, h: 8, door: 'w', loot: 3000, search: 50, what: 'the governor’s strongbox' });
add({ name: 'Cabildo', kind: 'house', x: -P, z: 0, w: 16, d: 14, h: 7, door: 'e', loot: 600, search: 20, what: 'the town chest' });
add({ name: 'Real Aduana', kind: 'customs', x: -8, z: -50, w: 18, d: 9, h: 6, door: 's', loot: 2500, search: 45, what: 'the customs chest' });
add({ name: 'Almacén de cacao', kind: 'warehouse', x: -2 * P, z: -P - 2, w: 24, d: 11, h: 6, door: 's', loot: 1500, search: 38, what: 'sacks of cacao' });
add({ name: 'Almacén de cueros', kind: 'warehouse', x: 2 * P, z: -P - 2, w: 24, d: 11, h: 6, door: 's', loot: 1200, search: 38, what: 'bales of hides' });
add({ name: 'Convento de San Francisco', kind: 'church', x: -2 * P, z: P + 2, w: 13, d: 22, h: 8, door: 'e', loot: 1600, search: 45, what: 'the friars’ silver' });
add({ name: 'La Taberna', kind: 'house', x: 0, z: P - 4, w: 12, d: 10, h: 5, door: 'n', loot: 350, search: 16, what: 'the tavern’s takings' });
{ let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let bj = -1; bj <= 2; bj++) for (let bi = -3; bi <= 3; bi++) { if (!bi && !bj) continue; // the plaza
    const cx = bi * P, cz = bj * P, outer = Math.abs(bi) === 3 || bj === 2;
    for (const [ox, oz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) { const x = cx + ox, z = cz + oz, s = r();
      if (BUILDINGS.some(b => Math.abs(b.x - x) < b.w / 2 + 6 && Math.abs(b.z - z) < b.d / 2 + 6) || coastD(x, z) < 10 || s < (outer ? .55 : .22)) continue;
      add({ name: 'Casa', kind: 'house', x, z, w: 9, d: 10, h: 4.5, door: s < .6 ? (oz > 0 ? 's' : 'n') : (ox > 0 ? 'e' : 'w'), loot: [0, 120, 220, 300, 450, 160, 90][Math.floor(r() * 7)], search: 16, what: 'what the household had' }); } }
  // thatched huts at the edge of town, along the road and the trail
  // (the old town's edge has filled in: the huts stand out beyond the newer blocks, along the lanes, the road and the trail)
  for (const [x, z] of [[-122, 34], [-126, 58], [-108, 92], [-62, 104], [-30, 106], [40, 106], [70, 100], [124, 70], [128, 40], [122, -6], [-126, -4], [-140, 12], [6, 118], [30, 124], [-112, -28]])
    add({ name: 'Bohío', kind: 'hut', x, z, w: 6, d: 6, h: 2.6, door: z > 90 ? 'n' : x > 0 ? 'w' : 'e', loot: [0, 40, 80, 20][Math.floor(r() * 4)], search: 8, what: 'a few coins' }); }
/* ---------- the forts: guns facing the water, a gate on the land side ---------- */
add({ name: 'Castillo de San Felipe', kind: 'fort', x: FORTS0[0].x, z: FORTS0[0].z, w: 24, d: 24, h: 6, door: 's', loot: 500, search: 35, what: 'the castle’s pay chest', guns: 4, range: 320, garrison: 12 });
add({ name: 'Fuerte Santiago', kind: 'fort', x: FORTS0[1].x, z: FORTS0[1].z, w: 22, d: 22, h: 5.5, door: 's', loot: 300, search: 30, what: 'the fort’s pay chest', guns: 4, range: 300, garrison: 12 });
add({ name: 'Batería de San Jerónimo', kind: 'fort', x: 38, z: -50, w: 20, d: 10, h: 4, door: 's', loot: 150, search: 20, what: 'the gunners’ pay', guns: 3, range: 260, garrison: 8 });
/* ---------- the rows: attached houses filling each block along its streets, courtyards behind (to look at only) ----------
 Each row is one BUILDINGS entry (loot 0: nothing to take, but men can't walk through it) holding its units, house by house
 along the row (in +x for rows facing n or s, in +z for rows facing e or w): [length, wall height]. Rows keep clear of the
 gameplay buildings, a lane in front of each of their doors, the forts and the shore. kit/buildings.ts draws them. */
{ let seed = 29; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, F = 12.4;
  const MAIN = STREETS.filter(s => s.main), onMain = (x, z) => MAIN.some(s => { const [a, b] = s.pts; return x > Math.min(a.x, b.x) - s.w / 2 - 1 && x < Math.max(a.x, b.x) + s.w / 2 + 1 && z > Math.min(a.z, b.z) - s.w / 2 - 1 && z < Math.max(a.z, b.z) + s.w / 2 + 1; });
  const hit = (x0, z0, x1, z1) => BUILDINGS.some(b => { const g = b.kind === 'row' ? -.01 : b.kind === 'fort' ? 8 : b.kind === 'church' ? 3 : .15;
    if (x1 > b.x - b.w / 2 - g && x0 < b.x + b.w / 2 + g && z1 > b.z - b.d / 2 - g && z0 < b.z + b.d / 2 + g) return true;
    if (b.kind === 'row' || b.kind === 'fort') return false; const o = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[b.door], fx = b.x + o[0] * b.w / 2, fz = b.z + o[1] * b.d / 2;
    const hw = b.kind === 'governor' || b.kind === 'customs' ? (o[0] ? b.d : b.w) / 2 + .5 : 2.6, reach = b.kind === 'governor' || b.kind === 'customs' ? 12 : 9; // the lane to its door (the arcade's width for the grand ones)
    const lx0 = o[0] ? Math.min(fx, fx + o[0] * reach) : b.x - hw, lx1 = o[0] ? Math.max(fx, fx + o[0] * reach) : b.x + hw, lz0 = o[1] ? Math.min(fz, fz + o[1] * reach) : b.z - hw, lz1 = o[1] ? Math.max(fz, fz + o[1] * reach) : b.z + hw;
    return x1 > lx0 && x0 < lx1 && z1 > lz0 && z0 < lz1; });
  const dry = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].every(([x, z]) => coastD(x, z) > 5);
  // the old core (|bi| <= 2, bj <= 1) is built up all round; the newer blocks at its edge only along a side or two, the rest
  // still garden plots and yards (solares), so the town frays into the country instead of stopping at a line
  for (let bj = -1; bj <= 2; bj++) for (let bi = -3; bi <= 3; bi++) { if (!bi && !bj) continue; const cx = bi * P, cz = bj * P, outer = Math.abs(bi) === 3 || bj === 2;
    for (const [side, nx, nz] of [['n', 0, -1], ['s', 0, 1], ['e', 1, 0], ['w', -1, 0]]) { if (outer && (r() < .55 || (Math.abs(bi) === 3 && Math.sign(nx) === Math.sign(bi)) || (bj === 2 && nz > 0))) continue; const ew = !!nx, fx = cx + nx * F, fz = cz + nz * F, S = .2, N = Math.round(2 * F / S);
      const rect = (a, b, D) => { const ix = fx - nx * D, iz = fz - nz * D; return ew ? [Math.min(fx, ix), cz + a, Math.max(fx, ix), cz + b] : [cx + a, Math.min(fz, iz), cx + b, Math.max(fz, iz)]; };
      const md = []; for (let k = 0; k < N; k++) { const a = -F + k * S; md.push([6.5, 5, 4].find(D => { const q = rect(a, a + S, D); return !hit(...q) && dry(...q); }) || 0); }
      for (let k = 0; k < N;) { if (!md[k]) { k++; continue; } let e = k, D = 9; while (e < N && md[e]) D = Math.min(D, md[e++]); const a = -F + k * S, Lt = (e - k) * S; k = e;
        if (Lt < 3.6) continue; const n = Math.max(1, Math.round(Lt / 6.4)), w = Array.from({ length: n }, () => .8 + r() * .4), sw = w.reduce((s, v) => s + v, 0);
        const q = rect(a, a + Lt, D), units = w.map(v => [Lt * v / sw, r() < .72 ? 6 + r() * 1.3 : 4.3 + r() * .6]);
        add({ name: 'Casas', kind: 'row', x: (q[0] + q[2]) / 2, z: (q[1] + q[3]) / 2, w: q[2] - q[0], d: q[3] - q[1], h: Math.max(...units.map(u => u[1])), door: side, loot: 0, search: 0, what: '', units, main: onMain(fx + nx * 4, fz + nz * 4) }); } } } }
BUILDINGS.forEach((b, i) => { b.id = i; const o = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[b.door];
  b.dx = o[0]; b.dz = o[1]; b.doorX = b.x + o[0] * (b.w / 2 + 3); b.doorZ = b.z + o[1] * (b.d / 2 + 3);
  // For simulation without the town renderer. The built map supplies the exact sill.
  b.entrance = { x: b.doorX - b.dx*3, z: b.doorZ - b.dz*3, nx: b.dx, nz: b.dz };
});
export const FORTS = BUILDINGS.filter(b => b.kind === 'fort');
/* more wharves along the town front: each from the quay wall straight out to about 3 m of water (to look at, like PIERS above) */
for (const [x, w] of [[-92, 3.2], [-62, 3.6], [72, 3.4], [104, 3]]) { let z = -40; while (coastD(x, z) > 0 && z > -140) z -= .5; const z1 = z + 1.4; let z0 = z1 - 18;
  while (hAt(x, z0) > -3 && z0 > z1 - 60) z0 -= 2; PIERS.push({ x, z0, z1, w }); }

/* ---------- cover: rocks, walls, jungle and mangrove ---------- */
export const COVER = [{ ...W2(40, 196), r: 10, kind: 'rocks' }, { x: -262, z: -70, r: 9, kind: 'rocks' }].map(c => ({ ...c, k: .4 }));
const WALL = { kind: 'wall', k: .5 }, JUNGLE = { kind: 'jungle', k: .55 }, SWAMP = { kind: 'mangrove', k: .6 };
export function coverAt(x, z) {
  for (const c of COVER) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return c;
  const k = kindAt(x, z); if (k === 3) return JUNGLE; if (k === 4) return SWAMP;
  for (const b of BUILDINGS) if (Math.abs(x - b.x) < b.w / 2 + 2.5 && Math.abs(z - b.z) < b.d / 2 + 2.5) return WALL;
  return null; }
export function inside(x, z, pad = 0) { for (const b of BUILDINGS) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return b; return null; }
export function pushOut(p) { const b = inside(p.x, p.z, .45); if (!b) return;
  const ox = p.x - b.x, oz = p.z - b.z, px = b.w / 2 + .45 - Math.abs(ox), pz = b.d / 2 + .45 - Math.abs(oz);
  if (px < pz) p.x += Math.sign(ox || 1) * px; else p.z += Math.sign(oz || 1) * pz; }

/* ---------- paths: A* over a 3 m grid, preferring tracks and streets to jungle and swamp ---------- */
const C = 3, CX0 = BOUNDS.x0, CZ0 = BOUNDS.z0, NX = Math.ceil((BOUNDS.x1 - CX0) / C), NZ = Math.ceil((BOUNDS.z1 - CZ0) / C);
let cost = null; // 0 = impassable, else tenths of a step
function blockGrid() { cost = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = CX0 + (i + .5) * C, z = CZ0 + (j + .5) * C;
    cost[j * NX + i] = coastD(x, z) < 1 || inside(x, z, 1.4) ? 0 : Math.round(10 / (PACE[kindAt(x, z)] || .9)); } }
const cell = (x, z) => [Math.max(0, Math.min(NX - 1, Math.floor((x - CX0) / C))), Math.max(0, Math.min(NZ - 1, Math.floor((z - CZ0) / C)))];
const costAt = (i, j) => i >= 0 && j >= 0 && i < NX && j < NZ ? cost[j * NX + i] : 0;
/** Straight-line walkable, and no slower going than at either end (so a path never cuts across the jungle). */
export function clear(ax, az, bx, bz) { if (!cost) blockGrid(); const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.5);
  const [ai, aj] = cell(ax, az), [bi, bj] = cell(bx, bz), lim = Math.max(costAt(ai, aj) || 10, costAt(bi, bj) || 10);
  for (let k = 1; k < n; k++) { const t = k / n, [i, j] = cell(ax + (bx - ax) * t, az + (bz - az) * t), c = costAt(i, j); if (!c || c > lim) return false; } return true; }
/** Straight-line walkable, tested against walls and water only (for a single man close by). */
export function clearFine(ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L);
  for (let k = 1; k < n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (inside(x, z, .3) || coastD(x, z) < 0) return false; } return true; }
/** Waypoints from a to b; the last one is b itself. */
export function path(ax, az, bx, bz) {
  if (!cost) blockGrid();
  if (Math.hypot(bx - ax, bz - az) < 40 && clear(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  let [si, sj] = cell(ax, az), [ti, tj] = cell(bx, bz);
  if (!costAt(ti, tj)) { const n = nearestFree(ti, tj); if (!n) return [{ x: bx, z: bz }]; [ti, tj] = n; }
  if (!costAt(si, sj)) { const n = nearestFree(si, sj); if (n) [si, sj] = n; }
  const N = NX * NZ, g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N), heap = [];
  const s = sj * NX + si, t = tj * NX + ti, hh = k => { const i = k % NX, j = (k - i) / NX, dx = Math.abs(i - ti), dz = Math.abs(j - tj); return (Math.max(dx, dz) + .414 * Math.min(dx, dz)) * 10; };
  const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
    if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  g[s] = 0; push(s, hh(s)); let found = false, it = 0;
  while (heap.length && it++ < 200000) { const [, k] = pop(); if (closed[k]) continue; closed[k] = 1; if (k === t) { found = true; break; }
    const i = k % NX, j = (k - i) / NX;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const ni = i + di, nj = j + dj, c = costAt(ni, nj); if (!c) continue;
      if (di && dj && (!costAt(i + di, j) || !costAt(i, j + dj))) continue;
      const nk = nj * NX + ni, ng = g[k] + c * (di && dj ? 1.414 : 1); if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(nk, ng + hh(nk)); } } }
  if (!found) return [{ x: bx, z: bz }];
  const cells = []; for (let k = t; k !== -1; k = from[k]) cells.push(k); cells.reverse();
  const P2 = cells.map(k => { const i = k % NX, j = (k - i) / NX; return { x: CX0 + (i + .5) * C, z: CZ0 + (j + .5) * C }; });
  P2[P2.length - 1] = { x: bx, z: bz };
  const out = []; let cx = ax, cz = az, i = 0;
  while (i < P2.length) { let j = Math.min(P2.length - 1, i + 40); while (j > i && !clear(cx, cz, P2[j].x, P2[j].z)) j--; out.push(P2[j]); cx = P2[j].x; cz = P2[j].z; i = j + 1; }
  return out;
}
function nearestFree(i, j) { for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (costAt(i + di, j + dj)) return [i + di, j + dj]; return null; }
