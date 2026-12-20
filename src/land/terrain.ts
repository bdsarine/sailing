// @ts-nocheck
// The raid map: a long bay running in from the sea between jungle hills, a Spanish town at its head built round a
// plaza, a castle at the mouth and two forts by the town, a hidden cove down the coast with a trail through the hills,
// and the royal road south over the mountains. Laid out from a sketch (sketch pixels -> metres, see W2).
// World axes: x east, z south (the sea is to the north, at negative z). Metres; water level y = 0.
// The height field is sampled once into a grid, so heights, picking and the mesh all agree and lookups are cheap.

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
export const COAST = pts([[-80, 164], [-30, 162], [-10, 166], [2, 175], [14, 180], [28, 174], [45, 168], [70, 171], [92, 178], [110, 185], [150, 205], [190, 232],
  [235, 265], [280, 290], [320, 287], [338, 265], [322, 240], [280, 214], [230, 184], [175, 150], [125, 128], [170, 110], [230, 100], [300, 95], [380, 92], [460, 90]]);
// the land's west and east sides (beyond the playing area) wander south from the coast's ends; they count as shore too,
// so the coast's ends come down to the sea as headlands, not cut walls
const side = (a, k) => [a, ...Array.from({ length: 30 }, (_, i) => { const z = a.z + (i + 1) * (768 - a.z) / 30, t = (z - a.z) / 120;
  return { x: a.x + k * (9 * Math.sin(t * 2.1) + 4 * Math.sin(t * 5.3 + 1)) * Math.min(1, t), z }; })];
const WEST = side(COAST[0], 1), EAST = side(COAST[COAST.length - 1], -1);
const LAND = [...COAST, ...EAST.slice(1), ...WEST.slice(1).reverse()];
/** Every shoreline, for drawing surf and sand along: the coast and the land's two sides. */
export const SHORES = [COAST, WEST, EAST];
export const BOUNDS = { x0: W2(-30, 0).x, x1: W2(395, 0).x, z0: W2(0, 20).z, z1: W2(0, 478).z };
/** Where the boats come in: a little cove well down the coast, out of sight of the castle. */
export const COVE = W2(14, 177);
export const TRAIL = pts([[16, 186], [40, 205], [70, 222], [100, 236], [140, 262], [175, 288], [205, 312], [250, 318]]);
export const ROAD = pts([[292, 336], [296, 365], [302, 400], [310, 452], [313, 478]]);
export const PLAZA = { x: 0, z: 0, r: 14 };
export const QUAY = { x: -30, z0: -96, z1: -56, w: 5 };
export const LOOKOUT = W2(245, 140);           // a hill on the north shore of the bay, looking out to sea
const HILLS = [[115, 262, 60, 34, 34], [215, 384, 90, 42, 52], [245, 138, 62, 22, 26], [352, 192, 34, 44, 50], [60, 372, 50, 36, 32], [-20, 300, 40, 50, 30], [390, 330, 40, 60, 45]]
  .map(([x, y, rx, ry, h]) => ({ ...W2(x, y), rx: rx * S, rz: ry * S, h }));
const MANGROVE = [{ ...W2(333, 276), rx: 44, rz: 30 }, { ...W2(345, 262), rx: 28, rz: 22 }];
export const TOWN = { x0: -100, x1: 100, z0: -55, z1: 70 };

/* ---------- coast features: cliffs, sea caves, crags, the river and its bridges (map data for kit/coast.ts) ----------
 A cliff runs along the shore between two coast indices (fractions allowed: 2.5 is half way from COAST[2] to COAST[3]);
 h lists its height at even steps along it, and it tapers to nothing over the last `taper` metres at each end.
 A cave is a dark arch in a cliff face, `at` metres from the cliff's start. A crag is a bare rock face on a hillside,
 standing across `ang` (radians, the way it faces), `w` wide and `h` tall; with cave: true it has a cave mouth. */
const coastAt = f => { const i = Math.min(COAST.length - 2, Math.floor(f)), t = f - i, a = COAST[i], b = COAST[i + 1]; return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }; };
function coastLine(a, b) { const P = [coastAt(a)]; for (let i = Math.ceil(a); i < b; i++) if (i > a) P.push(COAST[i]); P.push(coastAt(b)); return P; }
export const CLIFFS = [
  { line: coastLine(0, 2.55), h: [24, 28, 22, 15], taper: 30, caves: [{ at: 70, w: 13, h: 12 }] },          // the west point, beyond the cove
  { line: coastLine(6.35, 9.5), h: [6, 9, 11, 8, 6], taper: 25, caves: [{ at: 120, w: 7, h: 5.5 }] },     // low cliffs between the cove and the bay
  { line: coastLine(18.75, 25), h: [10, 16, 20, 26, 30, 28, 24, 20], taper: 35, caves: [{ at: 210, w: 15, h: 13 }, { at: 430, w: 9, h: 7.5 }] }, // the castle's headland and the north coast
].map(c => { let L = 0; c.len = c.line.map((p, i) => (L += i ? Math.hypot(p.x - c.line[i - 1].x, p.z - c.line[i - 1].z) : 0)); c.L = L; return c; });
// ang left out: the crag faces straight down the hillside it stands on (worked out from HILLS); turn adds to that
export const CRAGS = [
  { x: -150, z: 168, w: 30, h: 16 }, { x: -400, z: 60, w: 24, h: 12, cave: true }, { x: -430, z: -150, w: 18, h: 9 },
  { x: 150, z: 44, w: 26, h: 14 }, { x: -70, z: -330, w: 18, h: 10 }, { x: 60, z: 210, w: 34, h: 18 }, { x: -560, z: 0, w: 26, h: 14 },
  { x: -150, z: 90, w: 28, h: 14, turn: .3 }, { x: -222, z: 112, w: 22, h: 12, cave: true }, { x: 110, z: -286, w: 30, h: 15 }, { x: 152, z: -228, w: 20, h: 11, turn: -.3 },
  { x: -332, z: -140, w: 22, h: 11 }, { x: 214, z: -22, w: 24, h: 13 },
].map(g => { if (g.ang != null) return g; let gx = 0, gz = 0;
  for (const H of HILLS) { const e = ell(g.x, g.z, H), k = H.h * Math.exp(-1.9 * e) * 3.8; gx += k * (g.x - H.x) / (H.rx * H.rx); gz += k * (g.z - H.z) / (H.rz * H.rz); }
  return { ...g, ang: Math.atan2(gx, gz) + (g.turn || 0) }; });
/** The river: from the hills south-east of the town, under the royal road, round the town's west side to the bay. */
export const RIVER = { pts: [{ x: 240, z: 210 }, { x: 150, z: 160 }, { x: 60, z: 140 }, { x: 0, z: 128 }, { x: -60, z: 112 }, { x: -100, z: 80 }, { x: -120, z: 40 },
  { x: -118, z: 0 }, { x: -104, z: -24 }, { x: -86, z: -56 }, { x: -66, z: -74 }, { x: -58, z: -88 }], w: 7, w1: 14 };
/** Bridges: a stone arch where the royal road crosses the river, planks on trestles where the trail from the cove does. */
export const BRIDGES = [{ kind: 'stone', x: 17.6, z: 131.4, ang: Math.atan2(12, 70), len: 26, w: 5.5 }, { kind: 'wood', x: -116.6, z: -2.4, ang: Math.atan2(90, 12), len: 22, w: 3 }];
/** The main street (Calle Real) from the waterfront to the edge of town, and the town's other cobbled streets. */
export const STREETS = [{ main: true, pts: [{ x: 17, z: -54 }, { x: 17, z: 60 }], w: 8 }, { pts: [{ x: -17, z: -46 }, { x: -17, z: 60 }], w: 7 },
  { pts: [{ x: -51, z: -46 }, { x: -51, z: 52 }], w: 7 }, { pts: [{ x: 51, z: -46 }, { x: 51, z: 52 }], w: 7 }, { pts: [{ x: -84, z: -17 }, { x: 84, z: -17 }], w: 7 },
  { pts: [{ x: -84, z: 17 }, { x: 84, z: 17 }], w: 7 }, { pts: [{ x: -80, z: 51 }, { x: 80, z: 51 }], w: 7 }, { main: true, pts: [{ x: -44, z: -51 }, { x: 28, z: -51 }], w: 6 }];
/** Wooden piers off the waterfront (to look at: the men use the stone quay, QUAY) and the stone quay wall along the shore. */
export const PIERS = [{ x: 8, z0: -82, z1: -53, w: 3.6 }, { x: 24, z0: -76, z1: -54, w: 3 }];
export const SEAWALL = { x0: -48, x1: 30, z: -54 };

/* ---------- distance to the shore (signed: + on land) ---------- */
function segD(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t); }
function inPoly(px, pz, Pl) { let c = false; for (let i = 0, j = Pl.length - 1; i < Pl.length; j = i++) { const a = Pl[i], b = Pl[j]; if ((a.z > pz) !== (b.z > pz) && px < (b.x - a.x) * (pz - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
function lineD(px, pz, L) { let d = 1e9; for (let i = 0; i < L.length - 1; i++) d = Math.min(d, segD(px, pz, L[i], L[i + 1])); return d; }
function coastExact(x, z) { const d = Math.min(lineD(x, z, COAST), x < WEST[0].x + 160 ? lineD(x, z, WEST) : 1e9, x > EAST[0].x - 160 ? lineD(x, z, EAST) : 1e9); return inPoly(x, z, LAND) ? d : -d; }   // (a side is only looked at near it)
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
  return h * smooth(0, c.taper, s) * smooth(0, c.taper, c.L - s); }
/** How far back from the waterline the cliff face stands (the ground is sea floor in front of it, plateau behind). */
export const CLIFF_SET = 2.6;
/** The height of the cliff at a point on (or within 8 m of) a cliff's line, else 0. */
export function cliffHere(x, z) { const q = cliffQ(x, z); return q && q.d < 8 ? cliffH(q.c, q.s) : 0; }
/** The nearest cliff: how far its line is from (x, z) and its height there (for colouring the sea deep beneath it). */
export function cliffNear(x, z) { const q = cliffQ(x, z); return q ? { d: q.d, H: cliffH(q.c, q.s) } : { d: 1e9, H: 0 }; }
let RB = null; // the river bed's height, sampled every 4 m along it (never rising downstream)

/* ---------- relief: the land's undulation, for the eye (gameplay places are left level) ----------
 Dunes in ridges behind the beaches, hummocks on the open ground, broad folds and narrow gullies down the hills. None
 where the town, forts, cove, quay, lookout, bridges and cliff brinks are, and it fades out toward the tracks so their
 beds stay smooth. Added to the ground before the town, tracks, cliffs and river are cut into it. */
const CALM = [{ ...W2(162, 128), r: 34 }, { ...W2(236, 274), r: 32 }, { x: 38, z: -50, r: 26 }, { ...COVE, r: 46 }, { ...LOOKOUT, r: 18 }, { x: QUAY.x, z: (QUAY.z0 + QUAY.z1) / 2, r: 34 },
  ...BRIDGES.map(b => ({ x: b.x, z: b.z, r: b.len / 2 + 10 }))];
function relief(x, z, d, h, tr, cq) {
  let k = (1 - townW(x, z)) ** 2 * smooth(3, 12, tr);
  for (const c of CALM) k *= smooth(c.r, c.r + 22, Math.hypot(x - c.x, z - c.z));
  if (cq && cq.d < 60) k *= smooth(25, 60, cq.d);
  if (k <= 0) return 0;
  // dunes: ridges running along the shore 7-60 m in, hummocky, highest just behind the beach
  const dz = smooth(7, 16, d) * (1 - smooth(34, 60, d)), ph = d * .42 + (vn(x * .025, z * .025) - .5) * 5;
  const dune = dz * Math.pow(.5 + .5 * Math.sin(ph), 1.6) * (.5 + vn(x * .07 + 3, z * .07)) * 1.4;
  const hum = smooth(12, 40, d) * ((vn(x * .06 + 9, z * .06 - 4) - .5) * 1.2 + (vn(x * .13 - 2, z * .13 + 6) - .5) * .4);
  // hills: broad folds (ridged noise, warped so they wander) and narrow gullies cut down into them
  const hill = smooth(3, 16, h) * (1 + h * .02), wx = x + (vn(x * .011, z * .011) - .5) * 70, wz = z + (vn(x * .011 + 5, z * .011 + 5) - .5) * 70;
  const r1 = 1 - Math.abs(vn(wx * .017, wz * .017) * 2 - 1), r2 = 1 - Math.abs(vn(wx * .03 + 7, wz * .03 - 3) * 2 - 1);
  const fold = hill * ((r1 * r1 - .4) * 4.2 - Math.pow(r2, 3) * 2.6 + (vn(x * .08, z * .08) - .5) * 1.2);
  return k * (dune + hum + fold); }

/* ---------- the ground, sampled every 2 m ---------- */
const G = 2, GM = 170, GX0 = BOUNDS.x0 - GM, GZ0 = BOUNDS.z0 - GM, GNX = Math.ceil((BOUNDS.x1 - BOUNDS.x0 + 2 * GM) / G) + 1, GNZ = Math.ceil((BOUNDS.z1 - BOUNDS.z0 + 2 * GM) / G) + 1; // covers the whole ground mesh
let HG = null, DG = null, KG = null;
/** Ground kinds: 0 sea, 1 beach, 2 open ground, 3 jungle, 4 mangrove, 5 town, 6 trail or road. */
export const KIND = { sea: 0, beach: 1, open: 2, jungle: 3, mangrove: 4, town: 5, track: 6, river: 7, rock: 8 };
function townW(x, z) { const dx = Math.max(TOWN.x0 - x, 0, x - TOWN.x1), dz = Math.max(TOWN.z0 - z, 0, z - TOWN.z1); return 1 - smooth(0, 30, Math.hypot(dx, dz)); }
function natural(x, z) { const d = coastExact(x, z); if (d < 0) return 0;
  let h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
  for (const H of HILLS) { const e = ell(x, z, H); h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 40, d); }
  const tw = townW(x, z) * smooth(3, 14, d); return h + (2 + Math.max(0, z + 50) * .012 - h) * tw; }
function riverBed() { const q = riverQ(0, 0), n = Math.ceil(q.L / 4) + 1; RB = new Float32Array(n); let acc = 0, i = 0; const P = RIVER.pts;
  for (let k = 0; k < n; k++) { const s = k * 4; while (i < P.length - 2 && acc + Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z) < s) { acc += Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z); i++; }
    const a = P[i], b = P[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), t = Math.min(1, (s - acc) / L), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    RB[k] = Math.min(k ? RB[k - 1] - .02 : 99, natural(x, z) - 1.6, 14 * (1 - s / q.L) - 1.2); } }
/** The river bed's height s metres from the source. */
export function bedAt(s) { if (!RB) riverBed(); const f = Math.max(0, Math.min(RB.length - 1.001, s / 4)), i = Math.floor(f); return RB[i] + (RB[i + 1] - RB[i]) * (f - i); }
/** The river at (x, z): its half-width there, distance from the centre, the bed and the water surface. */
export function riverAt(x, z) { const q = riverQ(x, z), hw = (RIVER.w + (RIVER.w1 - RIVER.w) * q.s / q.L) / 2, bed = bedAt(q.s); return { d: q.d, s: q.s, L: q.L, hw, bed, surf: Math.max(.05, bed + .7) }; }
function build() {
  if (!RB) riverBed();
  HG = new Float32Array(GNX * GNZ); DG = new Float32Array(GNX * GNZ); KG = new Uint8Array(GNX * GNZ);
  for (let j = 0; j < GNZ; j++) for (let i = 0; i < GNX; i++) {
    const x = GX0 + i * G, z = GZ0 + j * G, k = j * GNX + i, d = coastExact(x, z); DG[k] = d;
    const cq = cliffQ(x, z); let h;
    if (d < 0) h = Math.max(-9, d * .09);
    else {
      h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
      for (const H of HILLS) { const e = ell(x, z, H); h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 40, d) * (1 + .25 * Math.abs(vn(x * .045 + H.x, z * .045) * 2 - 1) * Math.exp(-e)); }
      h += Math.max(0, z - 120) * .04 * smooth(20, 80, d);
      const tr = Math.min(lineD(x, z, TRAIL), lineD(x, z, ROAD));
      h = Math.max(h + relief(x, z, d, h, tr, cq), Math.min(h, 1.2));
      const tw = townW(x, z) * smooth(3, 14, d); h += (2 + Math.max(0, z + 50) * .012 - h) * tw;
      // the tracks: a worn, sunken lane with low banks either side (left alone in the town)
      if (tr < 9) h += (-.55 * (1 - smooth(1.5, 4.5, tr)) + .3 * smooth(3.5, 5.5, tr) * (1 - smooth(6, 9, tr))) * (1 - townW(x, z));
      // crags: a rock face stands up out of the hillside, with a shelf of ground on top
      for (const g of CRAGS) { const dx = x - g.x, dz = z - g.z, along = dx * Math.cos(g.ang) - dz * Math.sin(g.ang), back = -(dx * Math.sin(g.ang) + dz * Math.cos(g.ang));
        if (Math.abs(along) < g.w / 2 + 10 && back > -2 && back < 30) h += g.h * .7 * smooth(-1, 3, back) * (1 - smooth(8, 30, back)) * (1 - smooth(g.w / 2 - 4, g.w / 2 + 10, Math.abs(along))); }
    }
    // a cliff: sea floor in front of the face, the clifftop behind it, rolling back into the hills
    let cliff = 0, ctop = false;
    if (cq && cq.d < 120) { const H = cliffH(cq.c, cq.s); if (H > .5) { const set = d - CLIFF_SET;
      if (d > -30 && set < 1.5 && cq.d < 30) { cliff = 1; h = Math.min(h, -2.5 - Math.max(0, -d) * .25); }
      else if (set >= 1.5) { ctop = H > 3 && cq.d < 45; const top = H + .5 + vn(x * .08, z * .08) * 1.5 - smooth(10, 110, set) * H * .55; if (top > h) { h = h + (top - h) * smooth(1.5, 4, set) * (1 - smooth(40, 120, cq.d)); cliff = set < 9 ? 2 : 0; } } } }
    // the river: a channel cut down to its bed, banks sloping up either side
    const rq = riverAt(x, z); let wet = false;
    if (d >= -2 && rq.d < rq.hw + 12) { const bank = rq.bed + .2 + Math.max(0, rq.d - rq.hw * .6) * .55; if (bank < h) h = rq.d < rq.hw + 1 ? Math.min(h, bank) : h + (bank - h) * (1 - smooth(rq.hw + 1, rq.hw + 12, rq.d)); wet = rq.d < rq.hw; }
    HG[k] = h;
    // what grows there
    let kind = d < 0 ? 0 : d < 22 ? 1 : 2;
    if (d >= 0) { const tw = townW(x, z), tr = Math.min(lineD(x, z, TRAIL), lineD(x, z, ROAD));
      if (MANGROVE.some(m => ell(x, z, m) < 1)) kind = 4;
      else if (tw > .55) kind = 5;
      else if (tr < 3.5) kind = 6;
      else if (d > 26 && (h > 5 || vn(x * .025 + 11, z * .025) > .38)) kind = 3; }
    if (d < 0 && d > -6 && MANGROVE.some(m => ell(x, z, m) < 1)) kind = 4;
    if (cliff === 2 && d - CLIFF_SET < 4.5) kind = 8;            // a bare rocky brink along the cliff edge...
    else if (ctop && kind === 1) kind = 2;                         // ...and grass and scrub on the clifftop, not beach sand
    if (wet && d >= 0) kind = 7;
    KG[k] = kind;
  }
}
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
add({ name: 'La Taberna', kind: 'house', x: 0, z: P - 4, w: 12, d: 10, h: 5, door: 'n', loot: 350, search: 16, what: 'the tavern’s takings' });
{ let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let bj = -1; bj <= 1; bj++) for (let bi = -2; bi <= 2; bi++) { if (!bi && !bj) continue; // the plaza
    const cx = bi * P, cz = bj * P;
    for (const [ox, oz] of [[-7, -7], [7, -7], [-7, 7], [7, 7]]) { const x = cx + ox, z = cz + oz, s = r();
      if (BUILDINGS.some(b => Math.abs(b.x - x) < b.w / 2 + 6 && Math.abs(b.z - z) < b.d / 2 + 6) || coastD(x, z) < 10 || s < .22) continue;
      add({ name: 'Casa', kind: 'house', x, z, w: 9, d: 10, h: 4.5, door: s < .6 ? (oz > 0 ? 's' : 'n') : (ox > 0 ? 'e' : 'w'), loot: [0, 120, 220, 300, 450, 160, 90][Math.floor(r() * 7)], search: 16, what: 'what the household had' }); } }
  // thatched huts at the edge of town, along the road and the trail
  for (const [x, z] of [[-86, 30], [-88, 52], [-70, 66], [-30, 66], [30, 64], [62, 60], [88, 40], [90, 12], [-92, -6], [24, 84], [-14, 84]])
    add({ name: 'Bohío', kind: 'hut', x, z, w: 6, d: 6, h: 2.6, door: z > 50 ? 'n' : x > 0 ? 'w' : 'e', loot: [0, 40, 80, 20][Math.floor(r() * 4)], search: 8, what: 'a few coins' }); }
/* ---------- the forts: guns facing the water, a gate on the land side ---------- */
add({ name: 'Castillo de San Felipe', kind: 'fort', ...W2(162, 128), w: 24, d: 24, h: 6, door: 'e', loot: 500, search: 35, what: 'the castle’s pay chest', guns: 4, range: 320, garrison: 12 });
add({ name: 'Fuerte Santiago', kind: 'fort', ...W2(236, 274), w: 22, d: 22, h: 5.5, door: 's', loot: 300, search: 30, what: 'the fort’s pay chest', guns: 4, range: 300, garrison: 12 });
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
  for (let bj = -1; bj <= 1; bj++) for (let bi = -2; bi <= 2; bi++) { if (!bi && !bj) continue; const cx = bi * P, cz = bj * P;
    for (const [side, nx, nz] of [['n', 0, -1], ['s', 0, 1], ['e', 1, 0], ['w', -1, 0]]) { const ew = !!nx, fx = cx + nx * F, fz = cz + nz * F, S = .2, N = Math.round(2 * F / S);
      const rect = (a, b, D) => { const ix = fx - nx * D, iz = fz - nz * D; return ew ? [Math.min(fx, ix), cz + a, Math.max(fx, ix), cz + b] : [cx + a, Math.min(fz, iz), cx + b, Math.max(fz, iz)]; };
      const md = []; for (let k = 0; k < N; k++) { const a = -F + k * S; md.push([6.5, 5, 4].find(D => { const q = rect(a, a + S, D); return !hit(...q) && dry(...q); }) || 0); }
      for (let k = 0; k < N;) { if (!md[k]) { k++; continue; } let e = k, D = 9; while (e < N && md[e]) D = Math.min(D, md[e++]); const a = -F + k * S, Lt = (e - k) * S; k = e;
        if (Lt < 3.6) continue; const n = Math.max(1, Math.round(Lt / 6.4)), w = Array.from({ length: n }, () => .8 + r() * .4), sw = w.reduce((s, v) => s + v, 0);
        const q = rect(a, a + Lt, D), units = w.map(v => [Lt * v / sw, r() < .72 ? 6 + r() * 1.3 : 4.3 + r() * .6]);
        add({ name: 'Casas', kind: 'row', x: (q[0] + q[2]) / 2, z: (q[1] + q[3]) / 2, w: q[2] - q[0], d: q[3] - q[1], h: Math.max(...units.map(u => u[1])), door: side, loot: 0, search: 0, what: '', units, main: onMain(fx + nx * 4, fz + nz * 4) }); } } } }
BUILDINGS.forEach((b, i) => { b.id = i; const o = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[b.door];
  b.dx = o[0]; b.dz = o[1]; b.doorX = b.x + o[0] * (b.w / 2 + 3); b.doorZ = b.z + o[1] * (b.d / 2 + 3); });
export const FORTS = BUILDINGS.filter(b => b.kind === 'fort');

/* ---------- cover: rocks, walls, jungle and mangrove ---------- */
export const COVER = [{ ...W2(40, 196), r: 10, kind: 'rocks' }, { ...W2(205, 250), r: 9, kind: 'rocks' }].map(c => ({ ...c, k: .4 }));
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
