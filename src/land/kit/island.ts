// @ts-nocheck
// The raid map seen whole, from the sea: the land the raid walks on (terrain.ts) closed into an island, for drawing it on
// a sea battle's horizon (game/port.ts). The raid's height grid only reaches a little past its playing area, and its land
// runs on south off the edge of it; here the land's two sides come down into a rounded back country with its own hills,
// falling to a shore all round, so a ship can sail round the island and never see a cut edge.
// Everything is in the raid map's own coordinates (x east, z south, the sea to the north); port.ts places and turns it.
//   ISLE.hAt(x, z), ISLE.coastD(x, z), ISLE.kindAt(x, z), ISLE.splatAt(x, z): as terrain.ts, over the whole island
//   ISLE.RING: the closed shoreline; ISLE.BOX: the rectangle the island's ground mesh covers; islandGrid(n): that mesh
//   cliffAt(x, z): how a point lies to the nearest cliff's brink; cutBrinks: the ground mesh cut along the brinks
//   ISLE.CLIFFS, ISLE.CRAGS, ISLE.cliffHere, ISLE.cliffNear: the raid's cliffs and crags and the back shore's (for kit/coast.ts)
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import * as MAP from '../terrain';
import { splatAt as raidSplat, grid } from './grid';
import { cragRise } from './cragFace';
import { planAt } from './cliffShape';

const { smooth, vn, COAST, CLIFF_SET } = MAP;
// the raid's height grid (terrain.ts G, GM): BOUNDS widened by 170 m; inside it the island is the raid map itself. Its west
// strip (beyond x -700, past the raid's playing area and the land's cut west side) is left to the back country, so the
// island's west shore can have points and bays of its own.
const GX0 = MAP.BOUNDS.x0 - 170, GX1 = MAP.BOUNDS.x1 + 170, GZ0 = MAP.BOUNDS.z0 - 170, GZ1 = MAP.BOUNDS.z1 + 170;
/** How much of the raid map's own ground shows at (x, z): 1 well inside its height grid, 0 out beyond it. */
export function raidW(x, z) { return (1 - smooth(GZ1 - 90, GZ1 - 15, z)) * (1 - smooth(GX1 - 90, GX1 - 15, x)) * smooth(-705, -655, x); }

/* ---------- the shoreline all round ---------- */
// The raid's coast from the cove in the west to its east headland (COAST, up to x 540, where the back country takes over);
// then a cliffed north-east head and the east shore, with a cove and a small point; a high south-east head; the back shore
// with a deep sandy bay between two points; a cliffed south-west shore; and the west shore, two heads and a bay between,
// coming back up to the raid's west point. Points are in the map frame, clockwise seen from above (land on the right).
const P = a => a.map(([x, z]) => ({ x, z }));
const NE = P([[596, -472], [646, -478], [684, -468], [708, -446], [716, -412], [706, -378], [686, -350], [668, -318], [660, -280], [664, -244],
  [680, -214], [700, -190], [714, -160], [712, -126], [696, -100], [686, -62], [690, -14], [700, 36], [710, 86], [714, 136], [708, 186],
  [716, 232], [734, 280], [742, 330], [732, 380], [706, 424], [668, 470], [630, 512]]);
const BACK = P([[590, 556], [556, 590], [510, 618], [470, 640], [400, 700], [340, 738], [296, 756], [240, 768], [180, 770], [140, 748],
  [100, 726], [60, 718], [20, 726], [-20, 748], [-56, 780], [-92, 800], [-132, 816], [-176, 814], [-212, 796], [-250, 772], [-300, 744],
  [-350, 722], [-410, 700], [-470, 672], [-520, 640], [-570, 600], [-610, 560], [-650, 516], [-690, 470], [-724, 424], [-750, 380]]);
const WESTS = P([[-766, 320], [-776, 262], [-778, 206], [-768, 152], [-750, 112], [-738, 66], [-740, 10], [-754, -48], [-774, -110],
  [-784, -170], [-776, -226], [-760, -270]]);
/** The whole shoreline, clockwise seen from above (land on the right going round: the coast west to east, then south). */
export const RING = [...COAST.slice(0, 58), ...NE, ...BACK, ...WESTS];
const RB = (() => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of RING) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } return { x0, x1, z0, z1 }; })();
/** The island's ground mesh: the shoreline's box and a band of shallows round it. */
export const BOX = { x0: RB.x0 - 140, x1: RB.x1 + 140, z0: Math.min(RB.z0, GZ0 + 60) - 100, z1: RB.z1 + 140 };

function segD(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t); }
function inPoly(px, pz, Pl) { let c = false; for (let i = 0, j = Pl.length - 1; i < Pl.length; j = i++) { const a = Pl[i], b = Pl[j]; if ((a.z > pz) !== (b.z > pz) && px < (b.x - a.x) * (pz - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
/** Signed distance to the island's whole shore (+ on land), exactly. */
function ringD(x, z) { let d = 1e9; for (let i = 0; i < RING.length; i++) d = Math.min(d, segD(x, z, RING[i], RING[(i + 1) % RING.length])); return inPoly(x, z, RING) ? d : -d; }

/* ---------- the back shore's cliffs and sea caves (map data for kit/coast.ts, like terrain.ts CLIFFS) ---------- */
// Each runs along the shoreline above (a slice of it, so the face stands exactly on the shore); h its height at even steps,
// tapering over `taper` metres at each end; caves `at` metres along. The raid's own four cliffs come first, unchanged.
const ringCut = (A, i0, i1, pre = null, post = null) => [...(pre ? [pre] : []), ...A.slice(i0, i1 + 1), ...(post ? [post] : [])];
const mid = (a, b, t = .5) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
const BACK_CLIFFS = [
  { line: ringCut(NE, 0, 7), h: [8, 20, 14, 26, 32, 22, 28, 18, 10], taper: 30, caves: [{ at: 150, w: 14, h: 12 }, { at: 205, w: 8, h: 6 }] },   // the north-east head
  { line: ringCut(NE, 10, 14), h: [8, 15, 11, 16, 9], taper: 22, caves: [{ at: 55, w: 9, h: 7 }] },                                       // the little point on the east shore
  { line: ringCut(NE, 20, 27), h: [10, 24, 18, 30, 36, 26, 32, 20, 12], taper: 30, caves: [{ at: 120, w: 15, h: 13 }] },                      // the south-east head
  { line: ringCut(BACK, 2, 6), h: [8, 16, 11, 19, 12], taper: 25, caves: [] },                                                             // the south-east shore
  { line: ringCut(BACK, 14, 21), h: [8, 20, 15, 28, 33, 22, 26, 14], taper: 28, caves: [{ at: 95, w: 13, h: 11 }] },                          // the south point
  { line: ringCut(BACK, 21, 26), h: [10, 22, 16, 25, 19, 10], taper: 28, caves: [{ at: 140, w: 10, h: 8 }] },                             // the south-west shore
  { line: ringCut(WESTS, 0, 5), h: [8, 20, 26, 17, 22, 10], taper: 28, caves: [{ at: 110, w: 12, h: 10 }] },                              // the west head
  { line: ringCut(WESTS, 7, 11), h: [8, 18, 13, 24, 28, 18], taper: 26, caves: [{ at: 150, w: 9, h: 7 }] },                               // the point north of the west bay
].map(c => { let L = 0; c.len = c.line.map((p, i) => (L += i ? Math.hypot(p.x - c.line[i - 1].x, p.z - c.line[i - 1].z) : 0)); c.L = L; return c; });
/** Every cliff on the island: the raid's (terrain.ts CLIFFS) and the back shore's. */
export const CLIFFS = [...MAP.CLIFFS, ...BACK_CLIFFS];
const CB = CLIFFS.map(c => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of c.line) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } return { x0, x1, z0, z1 }; });
/* the nearest cliff, how far it is, its height there (terrain.ts cliffQ, over all of them); r: don't look further than this */
function cliffQ(x, z, r = 1e9) { let best = null;
  for (let k = 0; k < CLIFFS.length; k++) { const b = CB[k], lim = best ? Math.min(best.d, r) : r; if (x < b.x0 - lim || x > b.x1 + lim || z < b.z0 - lim || z > b.z1 + lim) continue;
    const c = CLIFFS[k], P = c.line; for (let i = 0; i < P.length - 1; i++) { const a = P[i], q = P[i + 1], dx = q.x - a.x, dz = q.z - a.z, L2 = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
      const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t); if (!best || d < best.d) best = { d, c, s: c.len[i] + t * Math.sqrt(L2), px: a.x + dx * t, pz: a.z + dz * t }; } }
  return best && best.d <= r ? best : null; }
const cliffH = MAP.cliffH;
/** The height of the cliff at a point on (or within 8 m of) a cliff's line, else 0 (terrain.ts cliffHere, over all of them). */
export function cliffHere(x, z) { const q = cliffQ(x, z, 8); return q ? cliffH(q.c, q.s) : 0; }
/** The nearest cliff: how far its line is and its height there (terrain.ts cliffNear, over all of them). */
export function cliffNear(x, z) { const q = cliffQ(x, z); return q ? { d: q.d, H: cliffH(q.c, q.s), c: q.c, s: q.s } : { d: 1e9, H: 0 }; }

/* ---------- the back country: hills and ridges going on from the raid's own ---------- */
const ell = (x, z, e) => ((x - e.x) / e.rx) ** 2 + ((z - e.z) / e.rz) ** 2;
// the raid's own hills (terrain.ts HILLS, the same figures, so the two grounds agree where they blend), then the back country's
const HILLS = [[-300, -420, 70, 45, 20], [-372, -250, 58, 48, 30], [-460, -120, 90, 70, 40], [-560, 40, 110, 90, 55], [-270, 120, 110, 70, 48],
  [-60, 270, 150, 70, 62], [170, 200, 110, 80, 58], [330, 40, 90, 100, 52], [340, -250, 80, 120, 48], [262, -470, 64, 36, 22],
  [600, -380, 80, 70, 26], [610, -150, 90, 120, 40], [590, 120, 100, 150, 46], [620, 360, 100, 90, 40], [330, 520, 150, 110, 56], [80, 560, 170, 100, 58],
  [-180, 600, 150, 110, 54], [-430, 520, 130, 120, 50], [-640, 300, 100, 150, 46], [-660, 40, 80, 110, 34], [-680, -180, 70, 90, 28]].map(([x, z, rx, rz, h]) => ({ x, z, rx, rz, h }));
function ridges(x, z) { const wx = x + 70 * (vn(x * .0045, z * .0045) - .5), wz = z + 70 * (vn(x * .0045 + 9.3, z * .0045 + 3.1) - .5);
  let v = 0, a = .58, f = 1 / 260; for (let o = 0; o < 3; o++) { const n = 1 - Math.abs(2 * vn(wx * f + o * 17, wz * f - o * 11) - 1); v += a * n * n; a *= .5; f *= 2.03; } return v; }
// crags on the back country's hillsides, as the raid's (terrain.ts CRAGS): a rock face standing up out of the slope with a
// shelf of ground on top; ang (the way it faces) is worked out from the hills, straight down the slope
const BCRAGS = [{ x: 560, z: -140, w: 28, h: 14 }, { x: 560, z: 260, w: 30, h: 15, cave: true }, { x: 420, z: 560, w: 26, h: 13 }, { x: 200, z: 600, w: 32, h: 16 },
  { x: -60, z: 640, w: 26, h: 14, cave: true }, { x: -330, z: 580, w: 30, h: 15 }, { x: -560, z: 440, w: 24, h: 12 }, { x: -650, z: 160, w: 26, h: 13 }, { x: -640, z: -90, w: 22, h: 11 }]
  .map(g => { let gx = 0, gz = 0; for (const H of HILLS) { const e = ell(g.x, g.z, H), k = H.h * Math.exp(-1.9 * e) * 3.8; gx += k * (g.x - H.x) / (H.rx * H.rx); gz += k * (g.z - H.z) / (H.rz * H.rz); }
    return { ...g, ang: Math.atan2(gx, gz) }; });
/** Every crag on the island: the raid's and the back country's. */
export const CRAGS = [...MAP.CRAGS, ...BCRAGS];
function backH(x, z, d) {
  let h;
  // the sea floor: a shelf off the beaches (the turquoise shallows: kit/coast.ts colours them by depth), dropping away
  // beyond it, so the island stands in deep water a little way out
  if (d < 0) h = Math.max(-16, d * .09 * (.55 + 1.1 * vn(x * .011 + 4.2, z * .011 + 7.7)) - .25 * Math.max(0, -d - 25));
  else { h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
    for (const H of HILLS) { const e = ell(x, z, H); if (e < 6) h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 40, d) * (1 + .25 * Math.abs(vn(x * .045 + H.x, z * .045) * 2 - 1) * Math.exp(-e)); }
    // the raid's land rises toward the mountains in the south (terrain.ts); here that rise holds on over the island's spine
    h += .04 * Math.max(0, Math.min(z, 470) - 120) * smooth(20, 80, d);
    // ridges and spurs as the raid's, a little lower out in the back country (no erosion there to wear them down)
    h += ridges(x, z) * 58 * (1 - .25 * smooth(0, 1, 1 - raidW(x, z) - .0)) * smooth(40, 190, d);
    for (const g of BCRAGS) { const dx = x - g.x, dz = z - g.z; h += cragRise(g, dx * Math.cos(g.ang) - dz * Math.sin(g.ang), -(dx * Math.sin(g.ang) + dz * Math.cos(g.ang))); } }
  // a cliff: sea floor in front of the face, the clifftop behind it, rolling back into the hills (terrain.ts, the same rule;
  // but straight up at the brink: islandGrid cuts the ground there, and a slope would only pull its edge down)
  const cq = cliffQ(x, z, 120);
  if (cq) { const H = cliffH(cq.c, cq.s); if (H > .5) { const set = d - CLIFF_SET - planAt(cq.c, cq.s, 'rim');
    if (d >= 0 && H < 1.7 && set < 1.5) ;   // (past the end of the rock: the beach runs on)
    else if (d > -30 && set < 1.5 && cq.d < 30) h = Math.min(h, -2.5 - Math.max(0, -d) * .25);
    else if (d < 0) { const deep = -2.5 + d * .25; if (deep < h) h += (deep - h) * (1 - smooth(25, 90, cq.d)) * smooth(2, 8, H); }   // deep water on out from the foot (no shelf rising again 30 m off)
    else if (set >= 1.5) { const tf = planAt(cq.c, cq.s, 'top'), top = H * (tf + (1 - tf) * smooth(4, 32, set)) + .5 + vn(x * .08, z * .08) * 1.5 - smooth(10, 110, set) * H * .55; if (top > h) h += (top - h) * smooth(1.5, 2.2, set) * (1 - smooth(40, 120, cq.d)); } } }
  return h; }

/* ---------- the island: the raid map inside its grid, the back country beyond, blended across a band ---------- */
const D = { hAt: 0, coastD: 0, w: 0 };
function at(x, z) { const w = raidW(x, z);
  if (w >= 1) { D.w = 1; D.hAt = MAP.hAt(x, z); D.coastD = MAP.coastD(x, z); return D; }
  const d = ringD(x, z), h = backH(x, z, d);
  if (w <= 0) { D.w = 0; D.hAt = h; D.coastD = d; return D; }
  D.w = w; D.hAt = h + (MAP.hAt(x, z) - h) * w; D.coastD = d + (MAP.coastD(x, z) - d) * w; return D; }
// the back country's ground, sampled once on a 4 m grid like the raid's (heights, shore distance), so lookups are cheap
const BG = 4, BNX = Math.ceil((BOX.x1 - BOX.x0) / BG) + 1, BNZ = Math.ceil((BOX.z1 - BOX.z0) / BG) + 1;
let BH = null, BD = null;
function bake() { BH = new Float32Array(BNX * BNZ); BD = new Float32Array(BNX * BNZ);
  // the shore distance: exact near the shore, interpolated from a coarse 16 m grid further off
  const CN = 4, CNX = Math.ceil(BNX / CN) + 2, CNZ = Math.ceil(BNZ / CN) + 2, CD = new Float32Array(CNX * CNZ);
  for (let j = 0; j < CNZ; j++) for (let i = 0; i < CNX; i++) CD[j * CNX + i] = ringD(BOX.x0 + i * CN * BG, BOX.z0 + j * CN * BG);
  for (let j = 0; j < BNZ; j++) for (let i = 0; i < BNX; i++) { const x = BOX.x0 + i * BG, z = BOX.z0 + j * BG, k = j * BNX + i;
    if (raidW(x, z) >= 1) { BH[k] = MAP.hAt(x, z); BD[k] = MAP.coastD(x, z); continue; }
    const ci = Math.min(CNX - 2, Math.floor(i / CN)), cj = Math.min(CNZ - 2, Math.floor(j / CN)), cu = (i - ci * CN) / CN, cv = (j - cj * CN) / CN, ck = cj * CNX + ci;
    const dc = (CD[ck] * (1 - cu) + CD[ck + 1] * cu) * (1 - cv) + (CD[ck + CNX] * (1 - cu) + CD[ck + CNX + 1] * cu) * cv;
    const d = Math.abs(dc) < 70 ? ringD(x, z) : dc, w = raidW(x, z), h = backH(x, z, d);
    BH[k] = w > 0 ? h + (MAP.hAt(x, z) - h) * w : h; BD[k] = w > 0 ? d + (MAP.coastD(x, z) - d) * w : d; } }
/** The baked back country (heights, shore distance), for a worker to hand back (game/isle/prepare.ts); adoptBake takes
 *  them instead of baking here; baked() tells whether lookups are ready without a bake. */
export function bakeData() { if (!BH) bake(); return { BH, BD }; }
export function adoptBake(b) { if (b && b.BH && b.BH.length === BNX * BNZ && b.BD.length === BNX * BNZ) { BH = b.BH; BD = b.BD; return true; } return false; }
export const baked = () => !!BH;
function sample(which, x, z) { if (!BH) bake(); const A = which ? BD : BH, fx = Math.max(0, Math.min(BNX - 1.001, (x - BOX.x0) / BG)), fz = Math.max(0, Math.min(BNZ - 1.001, (z - BOX.z0) / BG));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * BNX + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + BNX] * (1 - u) + A[k + BNX + 1] * u) * v; }
const outside = (x, z) => x < BOX.x0 || x > BOX.x1 || z < BOX.z0 || z > BOX.z1;
/** Ground height (m above the sea) anywhere on or round the island; deep water away from it. */
export function hAt(x, z) {
  // (the reefs lie a little deeper than in the raid: the sea battle's swell bared their tops in its troughs, dark as oil)
  if (raidW(x, z) >= 1) { const h = MAP.hAt(x, z); return h > -1.7 && h < 0 && MAP.coastD(x, z) < -20 ? -1.7 : h; }
  if (outside(x, z)) return -30; return sample(0, x, z); }
/** Signed distance to the island's shore (+ on land). Away from the island, a rough figure (always well out at sea). */
export function coastD(x, z) { if (raidW(x, z) >= 1) return MAP.coastD(x, z);
  if (outside(x, z)) { const cx = Math.max(BOX.x0, Math.min(BOX.x1, x)), cz = Math.max(BOX.z0, Math.min(BOX.z1, z)); return sample(1, cx, cz) - Math.hypot(x - cx, z - cz); }
  return sample(1, x, z); }
/** What grows there (terrain.ts KIND): the raid's own inside its grid; beach, rock, scrub and jungle in the back country. */
export function kindAt(x, z) { if (raidW(x, z) > .5) return MAP.kindAt(x, z);
  const d = coastD(x, z); if (d < 0) return 0;
  const cq = d < 60 ? cliffQ(x, z, 50) : null, H = cq ? cliffH(cq.c, cq.s) : 0;
  if (H > .5 && d - CLIFF_SET - planAt(cq.c, cq.s, 'rim') < 4.5) return 8;                                         // a bare rocky brink along a cliff's edge
  if (!(H > 3 && cq.d < 45) && d < 5 + 18 * vn(x * .013 + 3.7, z * .013 - 1.2)) return 1;   // beach (but grass and scrub on a clifftop)
  const h = hAt(x, z), sl = Math.hypot(hAt(x + 3, z) - hAt(x - 3, z), hAt(x, z + 3) - hAt(x, z - 3)) / 6;
  if (sl > 1.1) return 8; return d > 26 && (h > 5 || vn(x * .025 + 11, z * .025) > .38) ? 3 : 2; }
/** The ground's splat weights (kit/grid.ts splatAt): the raid's own inside its grid, simpler ones in the back country. */
export function splatAt(x, z) {
  const w = raidW(x, z); if (w >= 1) return raidSplat(x, z);
  const d = coastD(x, z), h = hAt(x, z), n = vn(x * .05, z * .05), n2 = vn(x * .21 + 7, z * .21), n3 = vn(x * .11 - 3, z * .11 + 9);
  let wet = 0, sand = 0, earth = 0, mud = 0, rock = 0, litter = 0, dry = .35 + .4 * n * n, dark = 0;
  if (d < 0) { wet = 1; dark = smooth(.5, 10, -d) * .85; }
  else { const k = kindAt(x, z), beach = k === 1 ? 1 : 1 - smooth(4, 14, d), wl = 1 - smooth(1.5, 5 + n2 * 2, d);
    wet = beach * wl; sand = beach * (1 - wl) * (1 - smooth(14, 24, d + n3 * 6) * .55);
    dry += beach * .4 + (1 - smooth(18, 50, d)) * .25 + smooth(4, 30, h) * .2;
    litter = (k === 3 ? 1 : 0) * (.3 + .45 * smooth(.3, .7, n3));
    const n4 = vn(x * .07 + 21, z * .07 - 8); earth = (k === 2 ? 1 : .5 * (k === 3 ? 1 : 0)) * smooth(.62, .85, n4) * .7;
    // rock: a cliff's bare brink; and steep hillsides, coming in by degrees and in patches (a plain limit on the slope made a
    // saw's edge of it, tooth by tooth along the ground's triangles)
    const sl = Math.hypot(hAt(x + 4, z) - hAt(x - 4, z), hAt(x, z + 4) - hAt(x, z - 4)) / 8, cq = k === 8 && d < 40 ? cliffAt(x, z) : null;
    rock = Math.max(cq && cq.set < 4.5 ? .8 : 0, smooth(.85, 1.55, sl + .7 * (n3 - .5) + .3 * (n2 - .5)) * (.25 + .6 * smooth(.35, .7, vn(x * .03 + 3, z * .03))));
    earth = Math.max(earth, smooth(.7, 1.2, sl) * .5 * smooth(.35, .65, n2));
    { const flat = 1 - smooth(.3, .6, sl); sand *= flat; wet *= .3 + .7 * flat; }   // (no beach climbs a bank)
    rock = Math.min(1, rock); earth *= 1 - rock; litter = Math.max(0, litter * (1 - rock - earth));
    const tot = wet + sand + earth + rock + litter; if (tot > 1) { wet /= tot; sand /= tot; earth /= tot; rock /= tot; litter /= tot; } }
  const o = [wet, sand, earth, mud, rock, litter, Math.min(1, Math.max(0, dry)), dark];
  if (w <= 0) return o;
  const r = raidSplat(x, z); return o.map((v, i) => v + (r[i] - v) * w); }

/* ---------- the brinks: where the ground stops and the rock begins ---------- */
/** How a point lies to the nearest cliff: { c, s, H, set (metres back from the brink; negative out over the sea), px, pz (the
 *  shore beside it) }, or null more than r metres from any, or where the cliff is too low to need more than a slope. */
export function cliffAt(x, z, r = 34) { const q = cliffQ(x, z, r); if (!q) return null; const H = cliffH(q.c, q.s); if (H < 2) return null;
  q.H = H; q.set = (raidW(x, z) >= 1 ? MAP.coastD(x, z) : at(x, z).coastD) - CLIFF_SET - planAt(q.c, q.s, 'rim'); return q; }
/** The clifftop's height at a point near the brink: read TOPB metres behind the brink, as the rock's own top is
 *  (kit/coastData.ts topBack), where the height grids know nothing of the drop. */
const TOPB = 7;
function topAt(x, z, q) { if (q.set < TOPB) { const dx = x - q.px, dz = z - q.pz, l = Math.hypot(dx, dz) || 1, k = (TOPB - q.set) / l; x += dx * k; z += dz * k; } return raidW(x, z) >= 1 ? MAP.hAt(x, z) : at(x, z).hAt; }
// The ground's triangles are 3 to 5 m across, so one with a corner on the clifftop and another at the sea floor is a green
// ramp that stands out through a sheer face, or leaves a slot behind the brink. Instead every such triangle is cut along
// the brink itself (EDGE metres behind it, under the lip of the rock's cap) and only its part on the clifftop kept, level
// out to the cut; so the ground follows whatever plan the cliffs have (cliffShape.ts), and never shows on the face.
const EDGE = .8;
function cutBrinks(g, uvAt) {
  const { p, uv, A, Bw, indices: I } = g, nv = p.length / 3, S = new Float32Array(nv).fill(99), V = { p: [], uv: [], A: [], Bw: [] }, seen = new Map(), out = []; let n = nv, cut = 0;
  for (let v = 0; v < nv; v++) { const x = p[v * 3], z = p[v * 3 + 2], q = cliffAt(x, z); if (!q) continue; S[v] = q.set - EDGE;
    if (S[v] < 0) p[v * 3 + 1] = Math.min(p[v * 3 + 1], -2.5); else if (q.set < TOPB) p[v * 3 + 1] = topAt(x, z, q); }
  // the brink's place along an edge from a clifftop corner a to one out over the sea b
  const put = (x, z, q, y) => { const w = splatAt(x, z); V.p.push(x, q ? topAt(x, z, q) : y, z); V.uv.push(...uvAt(x, z)); for (let i = 0; i < 4; i++) { V.A.push(w[i]); V.Bw.push(w[i + 4]); } return n++; };
  const edge = (a, b) => { const k = a * nv + b; if (seen.has(k)) return seen.get(k); let lo = 0, hi = 1, x = p[a * 3], z = p[a * 3 + 2], q = null; const ax = x, az = z, bx = p[b * 3], bz = p[b * 3 + 2];
    for (let i = 0; i < 6; i++) { const t = (lo + hi) / 2, x1 = ax + (bx - ax) * t, z1 = az + (bz - az) * t, q1 = cliffAt(x1, z1); if (q1 && q1.set < EDGE) hi = t; else { lo = t; x = x1; z = z1; q = q1; } }
    const v = put(x, z, q || cliffAt(x, z), p[a * 3 + 1]); seen.set(k, v); return v; };
  // and once more between two such places, where the brink bends in or out between them
  const bend = (a, b) => { const i = (a - nv) * 3, j = (b - nv) * 3; let x = (V.p[i] + V.p[j]) / 2, z = (V.p[i + 2] + V.p[j + 2]) / 2, q = cliffAt(x, z); if (!q || Math.abs(q.set - EDGE) < .4) return -1;
    for (let k = 0; k < 2 && q; k++) { const m = Math.max(-2, Math.min(4, EDGE - q.set)), dx = x - q.px, dz = z - q.pz, l = Math.hypot(dx, dz) || 1; x += dx / l * m; z += dz / l * m; q = cliffAt(x, z); }
    return q && q.set > -.5 ? put(x, z, q, 0) : -1; };
  for (let t = 0; t < I.length; t += 3) { let T = [I[t], I[t + 1], I[t + 2]]; const low = T.filter(v => S[v] < 0).length;
    if (low === 0 || low === 3) { out.push(...T); continue; } cut++;
    while (low === 2 ? S[T[0]] < 0 : S[T[2]] >= 0) T = [T[1], T[2], T[0]];   // (turned so its last corner, or last two, are out over the sea)
    const [a, b, c] = T, e = edge(low === 2 ? a : b, low === 2 ? b : c), f = edge(a, c), m = bend(e, f), R = low === 2 ? [a, e] : [a, b, e]; if (m >= 0) R.push(m); R.push(f);
    const o = m >= 0 ? R.indexOf(m) : 0; for (let i = 1; i < R.length - 1; i++) out.push(R[o], R[(o + i) % R.length], R[(o + i + 1) % R.length]); }
  const add = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  g.p = add(p, V.p); g.uv = add(uv, V.uv); g.A = add(A, V.A); g.Bw = add(Bw, V.Bw); g.indices = new Uint32Array(out); g.cut = cut;
  g.nm = new Float32Array(g.p.length); VertexData.ComputeNormals(g.p, g.indices, g.nm);   // (again: the clifftop's edge is not a slope any more)
}

/** The island's ground mesh data (kit/ground.ts buildGround's `prepared`): an even grid over BOX, its rows and columns
 *  drawn in closer over the town and the bay (where a ship comes nearest) and spread out over the back country. */
export function islandGrid(subdivisions) {
  const GX = (BOX.x0 + BOX.x1) / 2, GZ = (BOX.z0 + BOX.z1) / 2, GW = BOX.x1 - BOX.x0, GH = BOX.z1 - BOX.z0;
  const warp = (c0, w, bands) => { const N = 2048, cdf = new Float32Array(N + 1); for (let i = 0; i < N; i++) { const v = c0 - w / 2 + (i + .5) / N * w;
      cdf[i + 1] = cdf[i] + 1 + bands.reduce((s, [a, b, k]) => s + k * smooth(a - 60, a, v) * (1 - smooth(b, b + 60, v)), 0); }
    return u => { const t = (u / w + .5) * cdf[N]; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m] <= t) lo = m; else hi = m; }
      return c0 - w / 2 + (lo + (t - cdf[lo]) / Math.max(1e-6, cdf[lo + 1] - cdf[lo])) / N * w; }; };
  // (and a little closer again along the back shore's east, west and south sides, where its cliffs stand)
  const WX = warp(GX, GW, [[-260, 240, 1.6], [-640, 260, .5], [-800, -700, .7], [640, 760, .7]]), WZ = warp(GZ, GH, [[-560, 120, 1.4], [120, 400, .3], [660, 830, .7]]);
  const g = grid({ x: GX, z: GZ, w: GW, h: GH, subdivisions, warp: [WX, WZ], hAt, splatAt });
  cutBrinks(g, (x, z) => [(x - GX) / GW + .5, (z - GZ) / GH + .5]);
  // drop the triangles wholly out under deep water (the sea there is drawn by the battle's own ocean) and keep the
  // shallows' floor from rising through it
  const keep = []; const I = g.indices, P = g.p;
  for (let i = 0; i < I.length; i += 3) { if (P[I[i] * 3 + 1] > -7 || P[I[i + 1] * 3 + 1] > -7 || P[I[i + 2] * 3 + 1] > -7) keep.push(I[i], I[i + 1], I[i + 2]); }
  g.indices = new Uint32Array(keep);
  return g;
}

export const ISLE = { ...MAP, hAt, coastD, kindAt, splatAt, RING, BOX, raidW, SHORES: [RING], CLIFFS, CRAGS, cliffHere, cliffNear };
