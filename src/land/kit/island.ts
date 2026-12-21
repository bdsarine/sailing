// @ts-nocheck
// The raid map seen whole, from the sea: the land the raid walks on (terrain.ts) closed into an island, for drawing it on
// a sea battle's horizon (game/port.ts). The raid's height grid only reaches a little past its playing area, and its land
// runs on south off the edge of it; here the land's two sides come down into a rounded back country with its own hills,
// falling to a shore all round, so a ship can sail round the island and never see a cut edge.
// Everything is in the raid map's own coordinates (x east, z south, the sea to the north); port.ts places and turns it.
//   ISLE.hAt(x, z), ISLE.coastD(x, z), ISLE.kindAt(x, z), ISLE.splatAt(x, z): as terrain.ts, over the whole island
//   ISLE.RING: the closed shoreline; ISLE.BOX: the rectangle the island's ground mesh covers; islandGrid(n): that mesh
import * as MAP from '../terrain';
import { splatAt as raidSplat, grid } from './grid';

const { smooth, vn, SHORES, COAST } = MAP;
// the raid's height grid (terrain.ts G, GM): BOUNDS widened by 170 m; inside it the island is the raid map itself
const GX0 = MAP.BOUNDS.x0 - 170, GX1 = MAP.BOUNDS.x1 + 170, GZ0 = MAP.BOUNDS.z0 - 170, GZ1 = MAP.BOUNDS.z1 + 170;
/** How much of the raid map's own ground shows at (x, z): 1 well inside its height grid, 0 out beyond it. */
export function raidW(x, z) { return (1 - smooth(GZ1 - 90, GZ1 - 15, z)) * (1 - smooth(GX1 - 90, GX1 - 15, x)) * smooth(GX0 + 15, GX0 + 60, x); }

/* ---------- the shoreline all round ---------- */
// the raid's land sides, as far south as the back country takes over; then a rounded south shore with a point and a bay
const [, WEST, EAST] = SHORES;
const CUT = 260;
const back = [[700, 330], [690, 420], [640, 520], [560, 600], [470, 640], [400, 700], [300, 760], [180, 770], [80, 740], [10, 760],
  [-90, 800], [-200, 790], [-300, 740], [-410, 700], [-520, 640], [-610, 560], [-690, 470], [-750, 380]].map(([x, z]) => ({ x, z }));
/** The whole shoreline, clockwise seen from above (land on the right going round: the coast west to east, then south). */
export const RING = [...COAST, ...EAST.slice(1).filter(p => p.z < CUT), ...back, ...WEST.slice(1).filter(p => p.z < CUT).reverse()];
const RB = (() => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of RING) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } return { x0, x1, z0, z1 }; })();
/** The island's ground mesh: the shoreline's box and a band of shallows round it. */
export const BOX = { x0: RB.x0 - 140, x1: RB.x1 + 140, z0: Math.min(RB.z0, GZ0 + 60) - 100, z1: RB.z1 + 140 };

function segD(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t); }
function inPoly(px, pz, Pl) { let c = false; for (let i = 0, j = Pl.length - 1; i < Pl.length; j = i++) { const a = Pl[i], b = Pl[j]; if ((a.z > pz) !== (b.z > pz) && px < (b.x - a.x) * (pz - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
/** Signed distance to the island's whole shore (+ on land), exactly. */
function ringD(x, z) { let d = 1e9; for (let i = 0; i < RING.length; i++) d = Math.min(d, segD(x, z, RING[i], RING[(i + 1) % RING.length])); return inPoly(x, z, RING) ? d : -d; }

/* ---------- the back country: hills and ridges going on from the raid's own ---------- */
const ell = (x, z, e) => ((x - e.x) / e.rx) ** 2 + ((z - e.z) / e.rz) ** 2;
const HILLS = [[560, 120, 110, 160, 48], [600, 420, 110, 90, 40], [330, 470, 140, 100, 58], [80, 560, 170, 110, 66], [-180, 560, 150, 110, 60],
  [-430, 460, 130, 120, 52], [-620, 260, 100, 140, 44], [-560, 40, 110, 90, 30], [-60, 270, 150, 70, 30], [170, 200, 110, 80, 30]].map(([x, z, rx, rz, h]) => ({ x, z, rx, rz, h }));
function ridges(x, z) { const wx = x + 70 * (vn(x * .0045, z * .0045) - .5), wz = z + 70 * (vn(x * .0045 + 9.3, z * .0045 + 3.1) - .5);
  let v = 0, a = .58, f = 1 / 260; for (let o = 0; o < 3; o++) { const n = 1 - Math.abs(2 * vn(wx * f + o * 17, wz * f - o * 11) - 1); v += a * n * n; a *= .5; f *= 2.03; } return v; }
function backH(x, z, d) {
  if (d < 0) return Math.max(-14, d * .09 * (.55 + 1.1 * vn(x * .011 + 4.2, z * .011 + 7.7)));
  let h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
  for (const H of HILLS) { const e = ell(x, z, H); h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 50, d) * (1 + .25 * Math.abs(vn(x * .045 + H.x, z * .045) * 2 - 1) * Math.exp(-e)); }
  h += ridges(x, z) * 58 * smooth(40, 190, d);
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
function sample(which, x, z) { if (!BH) bake(); const A = which ? BD : BH, fx = Math.max(0, Math.min(BNX - 1.001, (x - BOX.x0) / BG)), fz = Math.max(0, Math.min(BNZ - 1.001, (z - BOX.z0) / BG));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * BNX + i;
  return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + BNX] * (1 - u) + A[k + BNX + 1] * u) * v; }
const outside = (x, z) => x < BOX.x0 || x > BOX.x1 || z < BOX.z0 || z > BOX.z1;
/** Ground height (m above the sea) anywhere on or round the island; deep water away from it. */
export function hAt(x, z) { if (raidW(x, z) >= 1) return MAP.hAt(x, z); if (outside(x, z)) return -30; return sample(0, x, z); }
/** Signed distance to the island's shore (+ on land). Away from the island, a rough figure (always well out at sea). */
export function coastD(x, z) { if (raidW(x, z) >= 1) return MAP.coastD(x, z);
  if (outside(x, z)) { const cx = Math.max(BOX.x0, Math.min(BOX.x1, x)), cz = Math.max(BOX.z0, Math.min(BOX.z1, z)); return sample(1, cx, cz) - Math.hypot(x - cx, z - cz); }
  return sample(1, x, z); }
/** What grows there (terrain.ts KIND): the raid's own inside its grid; beach, rock, scrub and jungle in the back country. */
export function kindAt(x, z) { if (raidW(x, z) > .5) return MAP.kindAt(x, z);
  const d = coastD(x, z); if (d < 0) return 0; if (d < 5 + 18 * vn(x * .013 + 3.7, z * .013 - 1.2)) return 1;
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
    const sl = Math.hypot(hAt(x + 2, z) - hAt(x - 2, z), hAt(x, z + 2) - hAt(x, z - 2)) / 4;
    rock = Math.max(k === 8 ? .8 : 0, smooth(.95, 1.6, sl) * (.1 + .9 * smooth(.5, .75, vn(x * .03 + 3, z * .03))));
    rock = Math.min(1, rock); earth *= 1 - rock; litter = Math.max(0, litter * (1 - rock - earth));
    const tot = wet + sand + earth + rock + litter; if (tot > 1) { wet /= tot; sand /= tot; earth /= tot; rock /= tot; litter /= tot; } }
  const o = [wet, sand, earth, mud, rock, litter, Math.min(1, Math.max(0, dry)), dark];
  if (w <= 0) return o;
  const r = raidSplat(x, z); return o.map((v, i) => v + (r[i] - v) * w); }

/** The island's ground mesh data (kit/ground.ts buildGround's `prepared`): an even grid over BOX, its rows and columns
 *  drawn in closer over the town and the bay (where a ship comes nearest) and spread out over the back country. */
export function islandGrid(subdivisions) {
  const GX = (BOX.x0 + BOX.x1) / 2, GZ = (BOX.z0 + BOX.z1) / 2, GW = BOX.x1 - BOX.x0, GH = BOX.z1 - BOX.z0;
  const warp = (c0, w, bands) => { const N = 2048, cdf = new Float32Array(N + 1); for (let i = 0; i < N; i++) { const v = c0 - w / 2 + (i + .5) / N * w;
      cdf[i + 1] = cdf[i] + 1 + bands.reduce((s, [a, b, k]) => s + k * smooth(a - 60, a, v) * (1 - smooth(b, b + 60, v)), 0); }
    return u => { const t = (u / w + .5) * cdf[N]; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m] <= t) lo = m; else hi = m; }
      return c0 - w / 2 + (lo + (t - cdf[lo]) / Math.max(1e-6, cdf[lo + 1] - cdf[lo])) / N * w; }; };
  const WX = warp(GX, GW, [[-260, 240, 1.6], [-640, 260, .5]]), WZ = warp(GZ, GH, [[-560, 120, 1.4], [120, 400, .3]]);
  const g = grid({ x: GX, z: GZ, w: GW, h: GH, subdivisions, warp: [WX, WZ], hAt, splatAt });
  // drop the triangles wholly out under deep water (the sea there is drawn by the battle's own ocean) and keep the
  // shallows' floor from rising through it
  const keep = []; const I = g.indices, P = g.p;
  for (let i = 0; i < I.length; i += 3) { if (P[I[i] * 3 + 1] > -7 || P[I[i + 1] * 3 + 1] > -7 || P[I[i + 2] * 3 + 1] > -7) keep.push(I[i], I[i + 1], I[i + 2]); }
  g.indices = new Uint32Array(keep);
  return g;
}

export const ISLE = { ...MAP, hAt, coastD, kindAt, splatAt, RING, BOX, raidW, SHORES: [RING] };
