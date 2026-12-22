// @ts-nocheck
// Navigation for the raid's men and boats: what is walkable (and how fast), water depth, clearance (how much room there
// is: open ground, a beach, a narrow quay or alley), paths, shared flow fields for big group moves.
// World axes as terrain.ts: x east, z south, metres, water level y = 0.
//
// Everything runs on one 1 m grid over the map (BOUNDS + a 20 m margin, ~1080 x 956 cells), built once, lazily, on the
// first query (or navWarm() at load, or in raid.worker.ts). Per cell, typed arrays only:
//   blk  0 walkable, 1 building or solid thing (small pad) or a sea cliff's rock, 2 deep water, 3 quay piles / edge (water beside the deck, the
//        foot of the sea wall, the ground beside a bridge), 4 map edge, 5 too steep, 6 walkable by itself but nobody can get there
//   dep  water depth in decimetres (0 dry; the quay deck is dry)
//   pace walking pace x100 (terrain pace x slope x wading .45), 0 = blocked: how fast a man goes here
//   rc   route cost, a code into RT (1 to ~150, in 2% steps): how much a man would rather not go here. Streets, the
//        plaza, the quay, bridges and tracks 1; yards and gardens, jungle, slopes, the river much more, so people go
//        round by the street although they could walk as fast across a garden
//   clr  clearance in decimetres (exact Euclidean distance transform to the nearest blocked cell; capped at 25.5 m)
// The town's solid things (stalls, carts, posts, the fountain, bastions) come from townData's solids: addSolids.
// Every door that can be looted, fort gate, track end, beach and the landing stays reachable: a solid that would shut
// one off is left out (NAV.dropped), a slope that would is opened (linkUp).
// Paths: A* over the grid with the route costs (typed-array heap, generation stamps: no per-call clearing or big
// allocations), then string-pulled: straight wherever that costs no more than the way found (so never across a yard to
// save a street corner), keeping ~.45 m off walls.
// Flow fields: Dijkstra over a box round the goal (and the squads, if given), time-sliced across frames.
import * as MAP from './terrain';
import { hAt, coastD, kindAt, streetD, PACE, QUAY, BOUNDS, BUILDINGS, BRIDGES, SEAWALL, PLAZA, TOWN, COVE, LOOKOUT, inCliff } from './terrain';

/* ---------- the grid ---------- */
const MARGIN = 20;
export const NAV = { res: 1, x0: Math.floor(BOUNDS.x0 - MARGIN), z0: Math.floor(BOUNDS.z0 - MARGIN), nx: 0, nz: 0, built: false, buildMs: 0, solids: 0, dropped: [], opened: 0, cut: [] };
NAV.nx = Math.ceil(BOUNDS.x1 + MARGIN - NAV.x0); NAV.nz = Math.ceil(BOUNDS.z1 + MARGIN - NAV.z0);
const X0 = NAV.x0, Z0 = NAV.z0, NX = NAV.nx, NZ = NAV.nz, N = NX * NZ;
const SHALLOW_H = -1.1;      // ground below this is deep water for a man (chest-deep and more)
const BOAT_DM = 4;           // a ship's boat needs more than .4 m of water
const WADE = .45;            // pace factor wading
const BPAD = .35;            // building pad
const SPAD = .25;            // pad round a solid thing: with 1 m cells, a 1.5 m gap between two of them stays open
const STEEP = 1;             // tan 45: ground steeper than this is climbed, not walked
let blk = null, dep = null, pace = null, rc = null, clr = null;
const RT = new Float32Array(256); for (let c = 0; c < 256; c++) RT[c] = 1.02 ** c;
const code = v => Math.max(0, Math.min(255, Math.round(Math.log(v) / Math.log(1.02))));
// what a metre costs a route, by ground kind (terrain.ts KIND): sea's edge, beach, open, jungle, mangrove, town off the
// streets, track, river, rock. Slower ground costs more than its pace alone: nobody pushes through it to save a few steps
const ROUTE = [1.25, 1.25, 1.4, 1.9, 2.7, 2.2, 1, 14, 2.4], WET = code(4);   // (wading)
const WALL = [code(1.3), code(1.1)];   // dearer within .6 m and 1.2 m of a wall: down the street, not along the house fronts
// how a slope slows a man (nothing up to 6 degrees, 2/3 pace at 35) and what it costs a route (much, from 20 degrees up; a
// quarter of that on a track): tables of pace and rc by ground kind (9: a made way) and tan x100
const SN = 201, PACES = new Uint8Array(10 * SN), RCS = new Uint8Array(10 * SN);
for (let q = 0; q < 10; q++) for (let i = 0; i < SN; i++) { const s = i / 100, up = .4 * s + 6 * Math.max(0, s - .36), track = q === 6 || q === 9;
  PACES[q * SN + i] = Math.round((track ? 1 : PACE[q] || .9) / (1 + .8 * Math.max(0, s - .1)) * 100); RCS[q * SN + i] = code(track ? 1 + up * .25 : ROUTE[q] * (1 + up)); }

export const onQuay = (x, z) => Math.abs(x - QUAY.x) < QUAY.w / 2 && z > QUAY.z0 - 1 && z < QUAY.z1 + 1;
/** The tracks as the map has them (the trail, the royal road, the cart track, the ways up to the forts): lists of points. */
const TRACKS = () => [MAP.TRAIL, MAP.ROAD, MAP.LANE, MAP.LOOK_PATH, ...(MAP.FORT_TRACKS || [])].filter(Boolean).map(t => t.pts || t);
const segments = L => { const o = []; for (const P of L) for (let i = 0; i < P.length - 1; i++) o.push([P[i], P[i + 1]]); return o; };
// each cell of the box round a rectangle (centre x, z; w along x and d along z before turning by ry; as Babylon and
// townData turn it) whose centre lies in it: fn(cell, along, across)
function eachIn(x, z, w, d, ry, fn) { const c = Math.cos(ry), s = Math.sin(ry), hx = Math.abs(c) * w / 2 + Math.abs(s) * d / 2, hz = Math.abs(s) * w / 2 + Math.abs(c) * d / 2;
  const i0 = Math.max(1, Math.floor(x - hx - X0 - .5)), i1 = Math.min(NX - 2, Math.ceil(x + hx - X0 - .5)), j0 = Math.max(1, Math.floor(z - hz - Z0 - .5)), j1 = Math.min(NZ - 2, Math.ceil(z + hz - Z0 - .5));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = X0 + i + .5 - x, dz = Z0 + j + .5 - z, al = dx * c - dz * s, ac = dx * s + dz * c;
    if (Math.abs(al) < w / 2 && Math.abs(ac) < d / 2) fn(j * NX + i, al, ac); } }

// the biggest joined-up piece of a 4 x 4 block of cells (a bit each, row by row)
const PIECE = new Uint16Array(65536);
function bigPiece(m) { if (!m || PIECE[m]) return PIECE[m]; let best = 0, bn = 0;
  for (let rem = m; rem;) { let f = rem & -rem, was = 0; while (f !== was) { was = f; f |= (f << 1 & 0xeeee | f >> 1 & 0x7777 | f << 4 | f >> 4) & m; }
    let n = 0; for (let q = f; q; q &= q - 1) n++; if (n > bn) { bn = n; best = f; } rem &= ~f; }
  return PIECE[m] = best; }

let solids = [], HARD = null, HASH = null;
/** The town's solid things ([{x, z, w, d, ry}], townData's solids), for the walkers' map: before the grids are built, or
 *  after (they are built again on the next query). Only the first list counts, so the worker and the view may both call. */
export function addSolids(list) { if (list && list.length && !HARD) HARD = list; if (NAV.solids || !list || !list.length) return;
  solids = list; NAV.solids = list.length; if (!blk) return;
  blk = null; NAV.built = false; FF_CACHE.length = 0; }

function build() {
  const t0 = performance.now(), H = new Float32Array(N);
  blk = new Uint8Array(N); dep = new Uint8Array(N); pace = new Uint8Array(N); rc = new Uint8Array(N); clr = new Uint8Array(N);
  NAV.dropped = []; NAV.cut = []; NAV.opened = 0;
  for (let j = 0, k = 0; j < NZ; j++) { const z = Z0 + j + .5; for (let i = 0; i < NX; i++, k++) H[k] = hAt(X0 + i + .5, z); }
  // where the going is made: 1 a way (street, plaza, track), so no yard cost and no cliff
  const way = new Uint8Array(N), rect = (x0, z0, x1, z1) => eachIn((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0, k => { way[k] = 1; });
  for (const S of MAP.STREETS) { const [a, b] = S.pts, h = S.w / 2; rect(Math.min(a.x, b.x) - h, Math.min(a.z, b.z) - h, Math.max(a.x, b.x) + h, Math.max(a.z, b.z) + h); }
  rect(PLAZA.x - PLAZA.r, PLAZA.z - PLAZA.r, PLAZA.x + PLAZA.r, PLAZA.z + PLAZA.r);
  eachIn((TOWN.x0 + TOWN.x1) / 2, TOWN.z0 - 20, TOWN.x1 - TOWN.x0, 60, 0, k => { if (H[k] > 0 && !way[k] && streetD(X0 + k % NX + .5, Z0 + Math.floor(k / NX) + .5) < 0) way[k] = 1; });   // (the quay along the sea wall isn't in STREETS)
  for (const [a, b] of segments(TRACKS())) { const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(L / 16) || 1, ry = Math.atan2(b.x - a.x, b.z - a.z);
    for (let i = 0; i < n; i++) { const t = (i + .5) / n; eachIn(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 4, L / n + 4, ry, k => { way[k] = 1; }); } }
  // the last steps to a door or gate are never too steep, and nothing stands in them
  const lane = new Uint8Array(N); for (const b of BUILDINGS) if (b.kind !== 'row') { const o = b.dx ? b.w / 2 : b.d / 2, m = o + 2.8; eachIn(b.x + b.dx * m, b.z + b.dz * m, 2.6, 5.7, Math.atan2(b.dx, b.dz), k => { lane[k] = 1; }); }
  cutPieces(way, lane, ground(H, way, lane));
  // nobody climbs down the sea wall to wade along its foot, nor walks on its very edge (where the ground drops away under it)
  eachIn((SEAWALL.x0 + SEAWALL.x1) / 2, SEAWALL.z - 24, SEAWALL.x1 - SEAWALL.x0, 60, 0, k => { const x = X0 + k % NX + .5, z = Z0 + Math.floor(k / NX) + .5;
    if (!blk[k] && H[k] < 1.2 && Math.abs(coastD(x, z)) < 4 && !SEAWALL.gaps.some(([a, b]) => x > a && x < b)) blk[k] = 3; });
  // the quay: a dry deck on piles; the water along its sides is blocked (a man doesn't step off a deck 1 m up)
  const qi0 = Math.floor(QUAY.x - QUAY.w / 2 - 1.6 - X0), qi1 = Math.ceil(QUAY.x + QUAY.w / 2 + 1.6 - X0), qj0 = Math.floor(QUAY.z0 - 2.6 - Z0), qj1 = Math.ceil(QUAY.z1 + 1 - Z0);
  for (let j = qj0; j <= qj1; j++) for (let i = qi0; i <= qi1; i++) { const x = X0 + i + .5, z = Z0 + j + .5, k = j * NX + i;
    if (onQuay(x, z)) { blk[k] = 0; dep[k] = 0; pace[k] = 100; rc[k] = 0; lane[k] = 1; }
    else if (dep[k] > 0 && z < QUAY.z1 + 1) { blk[k] = 3; pace[k] = 0; } }
  // the bridges: the deck is street, and nobody climbs over its parapets where the ground lies well below them
  for (const b of BRIDGES) { eachIn(b.x, b.z, b.w + 3, b.len - 1, b.ang, (k, ac, al) => { if (Math.abs(ac) >= b.w / 2 && H[k] < hAt(b.x + Math.sin(b.ang) * b.len / 2 * Math.sign(al), b.z + Math.cos(b.ang) * b.len / 2 * Math.sign(al)) - .7) { blk[k] = 3; lane[k] = 1; } });
    const rim = b.w / 2 - (b.kind === 'stone' ? .7 : 0);   // (a stone parapet stands on the deck's edge)
    eachIn(b.x, b.z, b.w, b.len, b.ang, (k, ac) => { const on = Math.abs(ac) < rim; blk[k] = on ? 0 : 3; dep[k] = 0; pace[k] = on ? 100 : 0; rc[k] = 0; lane[k] = 1; }); }
  // buildings (rasterised, with a small pad)
  for (const b of BUILDINGS) eachIn(b.x, b.z, b.w + BPAD * 2, b.d + BPAD * 2, 0, k => { blk[k] = 1; });
  // the sea cliffs: solid rock from the water back to just behind the brink, for men and boats alike
  for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const x = X0 + i + .5, z = Z0 + j + .5, d = coastD(x, z); if (d > -13 && d < 26 && inCliff(x, z)) blk[j * NX + i] = 1; }
  // the town's solid things: small ones and thin ones still take the cell or the row of cells they stand in
  const cover = new Uint8Array(N), cells = solids.map(s => { const o = [];
    eachIn(s.x + .01, s.z + .01, Math.max(1, s.w + SPAD * 2), Math.max(1, s.d + SPAD * 2), s.ry || 0, k => { if ((!blk[k] || cover[k]) && !lane[k]) { blk[k] = 1; cover[k]++; o.push(k); } }); return o; });
  linkUp(cover, cells, H);
  distanceTransform();
  for (let k = 0; k < N; k++) if (blk[k]) pace[k] = 0; else if (clr[k] < 12) rc[k] = Math.min(255, rc[k] + WALL[clr[k] < 6 ? 0 : 1]);
  buildCoarse();
  NAV.built = true; NAV.buildMs = performance.now() - t0;
}

// depth, pace, route cost and the cliffs of every cell; answers which coarse cells (4 x 4, below) have cliff in them
function ground(H, way, lane) { const cliff = new Uint8Array(CN);
  const bk = blk, dp = dep, pc = pace, rt = rc;
  for (let j = 0, k = 0; j < NZ; j++) { const z = Z0 + j + .5;
    for (let i = 0; i < NX; i++, k++) { const h = H[k];
      if (i === 0 || j === 0 || i === NX - 1 || j === NZ - 1) { bk[k] = 4; dp[k] = h < 0 ? Math.min(255, -h * 10) : 0; continue; }
      if (h < SHALLOW_H) { dp[k] = Math.min(255, Math.round(-h * 10)); bk[k] = 2; continue; }
      let q = kindAt(X0 + i + .5, z);
      if (h < 0) { dp[k] = Math.round(-h * 10); pc[k] = Math.round((PACE[q] || .9) * WADE * 100); rt[k] = q === 7 ? RCS[7 * SN] : WET; continue; }
      const gx = H[k + 1] - H[k - 1], gz = H[k + NX] - H[k - NX], t = Math.sqrt(gx * gx + gz * gz) / 2; if (way[k] && q !== 7) q = 9;
      const c = q * SN + (t < 2 ? Math.round(t * 100) : 200); pc[k] = PACES[c]; rt[k] = RCS[c];
      // (too steep: judged over 4 m, so a boulder doesn't shut a hillside nor a flat stone in a cliff open it)
      if (q !== 6 && q !== 9 && !lane[k] && i > 1 && j > 1 && i < NX - 2 && j < NZ - 2) { const ex = H[k + 2] - H[k - 2], ez = H[k + 2 * NX] - H[k - 2 * NX]; if (ex * ex + ez * ez > 16 * STEEP * STEEP) { bk[k] = 5; cliff[(j >> 2) * CNX + (i >> 2)] = 1; } } } }
  return cliff; }
// a coarse cell of wild ground that cliffs cut in pieces keeps only its biggest piece
function cutPieces(way, lane, cliff) {
  for (let j = 0; j + 4 <= NZ; j += 4) for (let i = 0; i + 4 <= NX; i += 4) { if (!cliff[(j >> 2) * CNX + (i >> 2)]) continue; const o = j * NX + i; let open = 0, made = 0;
    for (let c = 0; c < 16; c++) { const k = o + (c >> 2) * NX + (c & 3); if (blk[k] !== 5) open |= 1 << c; if (way[k] || lane[k]) made = 1; }
    if (made || open === 0xffff || !open) continue; const cut = open & ~bigPiece(open);
    if (cut) for (let c = 0; c < 16; c++) if (cut >> c & 1) { const k = o + (c >> 2) * NX + (c & 3); if (!blk[k] && !dep[k]) blk[k] = 5; } }
}

/** Every spot a raid needs a man to reach, as [name, x, z]: doors, gates and the ground before them, the landing, the
 *  lookout, the quay, both ends of the bridges, and the tracks. */
export function mustReach() { const o = [['landing', COVE.x, COVE.z + 14], ['lookout', LOOKOUT.x, LOOKOUT.z], ['quay', QUAY.x, QUAY.z0 + 2], ['quay foot', QUAY.x, QUAY.z1]];
  for (const b of BUILDINGS) if (b.kind !== 'row') { o.push([b.name + ' ' + b.id, b.doorX, b.doorZ]); if (b.kind === 'fort') o.push([b.name + ' gate', b.doorX + b.dx * 2.6, b.doorZ + b.dz * 2.6]); }
  for (const b of BRIDGES) for (const e of [-1, 1]) o.push([b.kind + ' bridge', b.x + Math.sin(b.ang) * b.len / 2 * e, b.z + Math.cos(b.ang) * b.len / 2 * e]);
  for (const [n, P] of TRACKS().entries()) for (const [i, p] of P.entries()) if (p.x > BOUNDS.x0 && p.x < BOUNDS.x1 && p.z > BOUNDS.z0 && p.z < BOUNDS.z1 && !MAP.inside(p.x, p.z, 1)) o.push(['track ' + n + ' point ' + i, p.x, p.z]);
  return o; }

// Everywhere a man can stand must join up with the plaza. Flood out from there; what is left over is either somewhere
// he must be able to go (mustReach, a beach a boat can land on, a big piece of open country), and then the easiest way
// through is opened (steep ground made passable, solids left out), or an odd ledge or shut yard, and then blocked (6).
function linkUp(cover, cells, H) {
  const bk = blk, dp = dep;
  const seen = new Uint8Array(N), st = new Int32Array(N), drop = new Set(); let from = null, g = null;   // seen: 1 joined, 2 not
  const flood = (k0, as) => { let n = 1, h = 0; st[0] = k0; seen[k0] = as;
    while (h < n) { const k = st[h++];
      if (seen[k + 1] !== as && !bk[k + 1]) { seen[k + 1] = as; st[n++] = k + 1; } if (seen[k - 1] !== as && !bk[k - 1]) { seen[k - 1] = as; st[n++] = k - 1; }
      if (seen[k + NX] !== as && !bk[k + NX]) { seen[k + NX] = as; st[n++] = k + NX; } if (seen[k - NX] !== as && !bk[k - NX]) { seen[k - NX] = as; st[n++] = k - NX; } }
    return n; };
  const home = nearestCell(cellOf(PLAZA.x, PLAZA.z + PLAZA.r - 1), 20, false); if (home < 0) return;
  { let n = 1; st[0] = home; while (n) { let a = st[--n]; if (seen[a]) continue; while (!bk[a - 1]) a--;   // the joined ground, a run of cells at a time
    let up = 0, dn = 0; for (let k = a; !bk[k]; k++) { seen[k] = 1; const u = !bk[k - NX] && !seen[k - NX], w = !bk[k + NX] && !seen[k + NX]; if (u && !up) st[n++] = k - NX; if (w && !dn) st[n++] = k + NX; up = u; dn = w; } } }
  const want = [], S4 = [1, -1, NX, -NX];
  for (const [name, x, z] of mustReach()) { const k = nearestCell(cellOf(x, z), 4, false); if (k < 0) NAV.cut.push(name); else if (seen[k] !== 1) want.push([k, name]); }
  const odd = []; for (let k = 0; k < N; k++) if (!bk[k] && !seen[k]) { let sand = -1, dry = 0; const n = flood(k, 2); odd.push(k);
    for (let i = 0; i < n; i++) { const q = st[i]; if (!dp[q]) { dry++; if (sand < 0 && n > 60 && kindAt(X0 + q % NX + .5, Z0 + Math.floor(q / NX) + .5) === 1) sand = q; } }
    if (sand >= 0 || dry > 1500) want.push([sand >= 0 ? sand : k, '']); }
  if (want.length) { from = new Int32Array(N); g = new Float32Array(N).fill(1e9); }
  for (const [k0, name] of want) { if (seen[k0] === 1) continue;   // outward from the lost ground through whatever is in the way, the least steep first
    let end = -1, nt = 1; st[0] = k0; g[k0] = 0; hn = 0; hpush(k0, 0);
    while (hn) { const f = hf[0], k = hpop(); if (f > g[k]) continue; if (seen[k] === 1) { end = k; break; }
      for (let d = 0; d < 4; d++) { const q = k + S4[d]; if (bk[q] && bk[q] !== 5 && !cover[q]) continue;
        const c = !bk[q] ? .05 : cover[q] ? 60 : 1 + 3 * Math.min(6, Math.hypot(H[q + 1] - H[q - 1], H[q + NX] - H[q - NX]) / 2), v = Math.fround(f + c); if (v < g[q]) { if (g[q] > 1e8) st[nt++] = q; g[q] = v; from[q] = k; hpush(q, v); } } }
    hn = 0; for (let i = 0; i < nt; i++) g[st[i]] = 1e9;
    if (end < 0) { if (name) NAV.cut.push(name); continue; }
    for (let k = end; ; k = from[k]) { if (cover[k]) cells.forEach((c, i) => { if (!drop.has(i) && c.includes(k)) { drop.add(i); for (const q of c) if (!--cover[q]) bk[q] = 0; } });
      for (let d = 0; d < 5; d++) { const q = d < 4 ? k + S4[d] : k; if (bk[q] === 5) { bk[q] = 0; NAV.opened++; } } if (k === k0) break; }
    flood(k0, 1); }
  for (const i of drop) NAV.dropped.push(solids[i]);
  if (drop.size && import.meta.env?.DEV) console.warn('nav: solids left out, they would shut off a door or a way', JSON.stringify(NAV.dropped));
  // (the ledges: small ones only. Bigger ground with no way to it at all is left walkable, for whoever may be put there)
  for (const k of odd) if (seen[k] === 2) { const n = flood(k, 3); let dry = 0; for (let i = 0; i < n; i++) if (!dp[st[i]]) dry++; if (dry < 1500) for (let i = 0; i < n; i++) bk[st[i]] = 6; }
}
const B = () => { if (!blk) build(); };
/** Build the grids now (e.g. while the raid loads) instead of on the first query. */
export function navWarm() { B(); return NAV.buildMs; }

/* exact Euclidean distance transform, separable: down and up the columns by counting, then along the rows (Felzenszwalb &
   Huttenlocher's envelope), leaving out whatever is farther than the 25.5 m cap and the insides of blocked ground */
function distanceTransform() {
  const bk = blk, cl = clr;
  const CAP = 27, g = new Uint8Array(N), v = new Int32Array(NX), f = new Float64Array(NX), zz = new Float64Array(NX + 1), DM = new Uint8Array(CAP * CAP);
  for (let q = 1; q < CAP * CAP; q++) DM[q] = Math.min(255, Math.round((Math.sqrt(q) - .5) * 10));
  for (let k = 0; k < NX; k++) g[k] = bk[k] ? 0 : CAP;
  for (let k = NX; k < N; k++) if (!bk[k]) { const u = g[k - NX]; g[k] = u < CAP ? u + 1 : CAP; }
  for (let k = N - NX - 1; k >= 0; k--) { const u = g[k + NX] + 1; if (u < g[k]) g[k] = u; }
  for (let j = 0; j < NZ; j++) { const o = j * NX; let k = -1;
    for (let q = 0; q < NX; q++) { const a = g[o + q]; if (a === CAP || !a && q && q < NX - 1 && !g[o + q - 1] && !g[o + q + 1]) continue; const fq = a * a + q * q; let s = -1e20;
      while (k >= 0 && (s = (fq - f[k]) / (2 * (q - v[k]))) <= zz[k]) k--;
      if (k < 0) s = -1e20; k++; v[k] = q; f[k] = fq; zz[k] = s; }
    if (k < 0) { cl.fill(255, o, o + NX); continue; }
    zz[k + 1] = 1e20; const top = k; k = 0;
    for (let q = 0; q < NX; q++) { if (!g[o + q]) continue; while (k < top && zz[k + 1] < q) k++; const r = q - v[k], a = g[o + v[k]], d = r * r + a * a; cl[o + q] = d < CAP * CAP ? DM[d] : 255; } }
}

const cellOf = (x, z) => { const i = Math.floor(x - X0), j = Math.floor(z - Z0); return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i; };

/* ---------- point queries ---------- */
/** Water under a point: 'dry', 'shallow' (wadeable: slows men, they wade) or 'deep' (men cannot enter; boats can).
 *  depth: metres of water (0 when dry). The quay deck counts as dry. */
export function water(x, z) { if (onQuay(x, z)) return { kind: 'dry', depth: 0 }; const h = hAt(x, z);
  return h >= 0 ? { kind: 'dry', depth: 0 } : h > SHALLOW_H ? { kind: 'shallow', depth: -h } : { kind: 'deep', depth: -h }; }
/** Water depth in metres here (0 dry or on the quay); allocation-free. */
export function depthAt(x, z) { if (onQuay(x, z)) return 0; const h = hAt(x, z); return h < 0 ? -h : 0; }
/** Is a man here wading (shallow water)? */
export function wading(x, z) { B(); const k = cellOf(x, z); return k >= 0 && !blk[k] && dep[k] > 0; }
/** Can a man stand here (walls and deep water block; the quay is walkable). */
export function walkable(x, z) { B(); const k = cellOf(x, z); return k >= 0 && blk[k] === 0; }
/** Can a ship's boat float here (more than ~.4 m of water, not the quay). */
export function boatable(x, z) { B(); const k = cellOf(x, z); return k >= 0 && passBoat(k); }
/** Speed factor for a man here: ground pace (jungle, mangrove...) times the slope, times wading in shallow water
 *  (~.45). 0 = blocked. */
export function paceFor(x, z) { B(); const k = cellOf(x, z); return k < 0 ? 0 : pace[k] / 100; }
/** Metres from here to the nearest wall, deep water, quay edge or map edge (how much room a squad has). O(1),
 *  bilinear over the distance transform; 0 inside anything blocked. Capped at 25.5 m. */
export function clearance(x, z) { B();
  const fx = x - X0 - .5, fz = z - Z0 - .5; let i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return 0;
  const u = fx - i, w = fz - j, k = j * NX + i;
  if (!clr[k] && blk[k] || !clr[k + 1] && blk[k + 1] || !clr[k + NX] && blk[k + NX] || !clr[k + NX + 1] && blk[k + NX + 1]) { const c = cellOf(x, z); return c < 0 || blk[c] ? 0 : clr[c] / 10; }
  return ((clr[k] * (1 - u) + clr[k + 1] * u) * (1 - w) + (clr[k + NX] * (1 - u) + clr[k + NX + 1] * u) * w) / 10; }
/** Out of any solid thing he has been pressed into, by its true size and a hand's breadth more (the 1 m cells only follow
 *  its outline roughly). Things in a gateway or a door's last steps, which the grid leaves open, are let be. */
export function clearSolids(p) { if (!HARD) return; B();
  if (!HASH) { HASH = new Map(); for (const s of HARD) { const c = cellOf(s.x, s.z); if (c < 0 || !blk[c]) continue; const co = Math.cos(s.ry || 0), si = Math.sin(s.ry || 0), hx = (Math.abs(co) * s.w + Math.abs(si) * s.d) / 2 + .15, hz = (Math.abs(si) * s.w + Math.abs(co) * s.d) / 2 + .15, q = { x: s.x, z: s.z, w: s.w / 2 + .15, d: s.d / 2 + .15, co, si };
    for (let j = Math.floor((s.z - hz - Z0) / 4); j <= Math.floor((s.z + hz - Z0) / 4); j++) for (let i = Math.floor((s.x - hx - X0) / 4); i <= Math.floor((s.x + hx - X0) / 4); i++) { const k = j * 4096 + i, l = HASH.get(k); if (l) l.push(q); else HASH.set(k, [q]); } } }
  const l = HASH.get(Math.floor((p.z - Z0) / 4) * 4096 + Math.floor((p.x - X0) / 4)); if (!l) return;
  for (const s of l) { const dx = p.x - s.x, dz = p.z - s.z; let a = dx * s.co - dz * s.si, c = dx * s.si + dz * s.co; const ea = s.w - Math.abs(a), ec = s.d - Math.abs(c); if (ea <= 0 || ec <= 0) continue;
    if (ea < ec) a = a < 0 ? -s.w : s.w; else c = c < 0 ? -s.d : s.d; const nx = s.x + a * s.co + c * s.si, nz = s.z - a * s.si + c * s.co; if (walkable(nx, nz)) { p.x = nx; p.z = nz; } } }
/** Unit direction away from the nearest obstacle (the clearance gradient), written into out {x, z}; zero in the open. */
export function clearanceGrad(x, z, out = { x: 0, z: 0 }) { B(); const k = cellOf(x, z); out.x = 0; out.z = 0;
  const i = k % NX, j = (k - i) / NX; if (k < 0 || i < 1 || j < 1 || i >= NX - 1 || j >= NZ - 1 || clr[k] >= 250) return out;
  const gx = clr[k + 1] - clr[k - 1] + .5 * (clr[k + 1 - NX] - clr[k - 1 - NX] + clr[k + 1 + NX] - clr[k - 1 + NX]);
  const gz = clr[k + NX] - clr[k - NX] + .5 * (clr[k + NX + 1] - clr[k - NX + 1] + clr[k + NX - 1] - clr[k - NX - 1]);
  const L = Math.hypot(gx, gz); if (L > 1e-6) { out.x = gx / L; out.z = gz / L; } return out; }
/** The narrowest clearance along a path ahead (from x,z through the waypoints, for the next len metres), sampled
 *  every metre. */
export function corridorAhead(x, z, way, len = 14) { let m = clearance(x, z), px = x, pz = z, left = len;
  if (way) for (let w = 0; w < way.length && left > 0; w++) { const q = way[w], d = Math.hypot(q.x - px, q.z - pz); if (d < 1e-6) continue;
    const run = Math.min(d, left), n = Math.ceil(run);
    for (let k = 1; k <= n; k++) { const t = Math.min(run, k) / d, c = clearance(px + (q.x - px) * t, pz + (q.z - pz) * t); if (c < m) m = c; }
    left -= d; px = q.x; pz = q.z; }
  return m; }
/** What sort of ground this is for a squad's formation: 'blocked' | 'deep' | 'shallow' (wading) | 'narrow' (quay,
 *  alleys, gaps: clearance < 3.2 m: single file) | 'shore' (the beach strip within ~22 m of the waterline: line) |
 *  'open' (wedge). */
export function groundClass(x, z) { B(); const k = cellOf(x, z); if (k < 0) return 'blocked';
  const b = blk[k]; if (b === 2) return 'deep'; if (b) return 'blocked'; if (dep[k] > 0) return 'shallow';
  if (clr[k] < 32) return 'narrow'; const d = coastD(x, z); return d < 22 && !onQuay(x, z) ? 'shore' : 'open'; }
/** Nearest walkable point (cell centre) to x,z within r metres, written into out; null if none. */
export function nearestWalkable(x, z, r = 12, out = { x: 0, z: 0 }) { B(); const k0 = cellOf(clampX(x), clampZ(z)), k = nearestCell(k0, r, false);
  if (k < 0) return null; if (k === cellOf(x, z)) { out.x = x; out.z = z; return out; } out.x = X0 + k % NX + .5; out.z = Z0 + Math.floor(k / NX) + .5; return out; }
const clampX = x => Math.max(X0 + 1.5, Math.min(X0 + NX - 1.5, x)), clampZ = z => Math.max(Z0 + 1.5, Math.min(Z0 + NZ - 1.5, z));
const passMan = k => blk[k] === 0, passBoat = k => dep[k] >= BOAT_DM && (blk[k] === 0 || blk[k] === 2 || blk[k] === 6);
function nearestCell(k, r, boat) { if (k < 0) return -1; const ok = boat ? passBoat : passMan; if (ok(k)) return k;
  const ci = k % NX, cj = (k - ci) / NX; let best = -1, bd = 1e9;
  for (let rr = 1; rr <= r; rr++) { for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
      if (Math.abs(di) !== rr && Math.abs(dj) !== rr) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
      const q = j * NX + i, d = di * di + dj * dj; if (d < bd && ok(q)) { bd = d; best = q; } }
    if (best >= 0 && rr * rr >= bd) return best; }
  return best; }

/* ---------- line of sight ---------- */
/** Straight line walkable for a man (walls, solid things, deep water, cliffs, the quay edge): grid walk every .5 m. */
export function lineClear(ax, az, bx, bz) { return lineCost(ax, az, bx, bz) < Infinity; }
/** What walking straight from a to b costs a route (metres on a street, more off it: see rc above); Infinity if something
 *  is in the way. minClr: decimetres to keep off walls (relaxed near the ends). */
export function lineCost(ax, az, bx, bz, minClr = 0) { B();
  const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L * 2), ka = cellOf(ax, az), kb = cellOf(bx, bz); if (!n) return 0; if (ka < 0 || kb < 0) return Infinity;
  const mc = Math.min(minClr, clr[ka], clr[kb]); let c = (RT[rc[ka]] + RT[rc[kb]]) / 2;
  for (let s = 1; s < n; s++) { const t = s / n, k = cellOf(ax + (bx - ax) * t, az + (bz - az) * t); if (k < 0 || blk[k] || clr[k] < mc) return Infinity; c += RT[rc[k]]; }
  return c * L / n; }
/** Is straight there as good as any way round: nothing between, and no dearer going than at the dearer end? (A squad may
 *  then walk it without a path; it won't cut across a garden or a river.) */
export function easyLine(ax, az, bx, bz) { B(); const ka = cellOf(ax, az), kb = cellOf(bx, bz), L = Math.hypot(bx - ax, bz - az); if (ka < 0 || kb < 0 || blk[ka] || blk[kb]) return false;
  const c = lineCost(ax, az, bx, bz, 5); return c <= L * 1.12 + .3 || L < 12 && c <= L * Math.max(RT[rc[ka]], RT[rc[kb]]) * 1.02; }
function losBoat(ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L * 2);
  for (let s = 1; s < n; s++) { const t = s / n, k = cellOf(ax + (bx - ax) * t, az + (bz - az) * t); if (k < 0 || !passBoat(k)) return false; }
  return true; }

/* ---------- A* ---------- */
let gArr = null, fromArr = null, stArr = null, gen = 0;          // st: gen*2 (+1 closed)
let hk = new Int32Array(1 << 16), hf = new Float32Array(1 << 16), hn = 0;
let raw = new Int32Array(4096);
function hpush(k, f) { if (hn >= hk.length) { const a = new Int32Array(hk.length * 2), b = new Float32Array(hk.length * 2); a.set(hk); b.set(hf); hk = a; hf = b; }
  let i = hn++; while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hk[i] = hk[p]; hf[i] = hf[p]; i = p; } hk[i] = k; hf[i] = f; }
function hpop() { const top = hk[0], lk = hk[--hn], lf = hf[hn]; let i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hk[i] = hk[c]; hf[i] = hf[c]; i = c; }
  hk[i] = lk; hf[i] = lf; return top; }
const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
export const PATH_STATS = { pops: 0, ms: 0, found: true };
function stepCost(k, boat) { if (boat) return dep[k] < 10 ? 1.5 : 1;
  return RT[rc[k]]; }

/** Waypoints for a man or squad from a to b (the last is b, or the nearest walkable point to b when b itself is
 *  blocked); boat: true plans over water deep enough for a ship's boat (> ~.4 m) and may end its last leg in the
 *  shallows / on the sand of a beach. opts.maxNodes caps the search (default 250k); when the goal can't be reached
 *  the path leads as close as it got. */
export function pathFor(ax, az, bx, bz, opts = {}) {
  B(); const t0 = performance.now(), boat = !!opts.boat, pass = boat ? passBoat : passMan;
  let ks = nearestCell(cellOf(clampX(ax), clampZ(az)), boat ? 20 : 40, boat), kt0 = cellOf(clampX(bx), clampZ(bz)), kt = nearestCell(kt0, boat ? 60 : 20, boat);
  if (kt < 0 && !boat && kt0 >= 0) kt = nearestCell(kt0, 400, false);   // (out at sea: the shore nearest it, never straight out over the water)
  let ex = bx, ez = bz;                                    // the exact end point
  if (kt < 0 || ks < 0) { PATH_STATS.found = false; return [{ x: bx, z: bz }]; }
  if (kt !== kt0) { if (boat) { const e = beachEnd(kt, bx, bz); ex = e.x; ez = e.z; } else { ex = X0 + kt % NX + .5; ez = Z0 + Math.floor(kt / NX) + .5; } }
  const tx = kt % NX, tz = (kt - tx) / NX;
  // close and in plain sight: straight there
  const ka = cellOf(ax, az);
  if (ka >= 0 && pass(ka) && Math.hypot(ex - ax, ez - az) < 60 && (boat ? losBoat(ax, az, X0 + tx + .5, Z0 + tz + .5) : easyLine(ax, az, X0 + tx + .5, Z0 + tz + .5))) {
    PATH_STATS.pops = 0; PATH_STATS.ms = performance.now() - t0; PATH_STATS.found = true; return [{ x: ex, z: ez }]; }
  // long way: plan on the 4 m coarse grid first and search the fine grid only in a corridor round that route
  let found = false, best = ks, pops = 0;
  const far = Math.max(Math.abs(ks % NX - tx), Math.abs(Math.floor(ks / NX) - tz)) > 90;
  // (by the coarse cells' biggest pieces, which surely join; if that fails, by any part of them and with more room)
  if (far) for (const wide of [2, 8]) { cBits = wide === 2 ? 3 : 12; if (found || !coarseCorridor(ks, kt, boat, wide)) continue; const r = astar(ks, kt, boat, 60000, true); found = r.found; best = r.best; pops += r.pops; }
  if (!found) { const r = astar(ks, kt, boat, opts.maxNodes || 250000, false); found = r.found; best = r.best; pops += r.pops; }
  let end = found ? kt : best; if (!found) { ex = X0 + end % NX + .5; ez = Z0 + Math.floor(end / NX) + .5; }
  let n = 0; for (let k = end; k !== -1; k = fromArr[k]) { if (n >= raw.length) { const a = new Int32Array(raw.length * 2); a.set(raw); raw = a; } raw[n++] = k; }
  // raw[n-1] is the start ... raw[0] the end: string-pull
  const out = []; let cx = ax, cz = az, i = n - 1;
  const cxOf = k => X0 + k % NX + .5, czOf = k => Z0 + Math.floor(k / NX) + .5;
  if (ka !== ks) { cx = cxOf(ks); cz = czOf(ks); out.push({ x: cx, z: cz }); }
  // farthest raw cell in sight: gallop (1, 2, 4, 8 ... cells on), then bisect between the last seen and the first not
  // (in sight: nothing between, and straight there costs no more than the way found, give or take a step)
  while (i > 0) { const g0 = gArr[raw[i]];
    const vis = j => { const k = raw[j], x = cxOf(k), z = czOf(k); return Math.hypot(x - cx, z - cz) <= 80 && (boat ? losBoat(cx, cz, x, z) : lineCost(cx, cz, x, z, 5) <= (gArr[k] - g0) * 1.02 + .4); };
    let ok = i - 1, bad = -1;
    for (let st = 2; ; st *= 2) { const j = i - st; if (j < 0) { if (vis(0)) ok = 0; else bad = 0; break; } if (vis(j)) ok = j; else { bad = j; break; } }
    if (bad >= 0) { let lo = bad, hi = ok; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (vis(m)) hi = m; else lo = m; } ok = hi; }
    if (ok === 0) break; cx = cxOf(raw[ok]); cz = czOf(raw[ok]); out.push({ x: cx, z: cz }); i = ok; }
  out.push({ x: ex, z: ez });
  PATH_STATS.pops = pops; PATH_STATS.ms = performance.now() - t0; PATH_STATS.found = found;
  return out;
}
const AR = { found: false, best: 0, pops: 0 };
function astar(ks, kt, boat, maxNodes, corr) {
  if (!gArr) { gArr = new Float32Array(N); fromArr = new Int32Array(N); stArr = new Uint32Array(N); }
  if (++gen > 0x7ffffff0) { stArr.fill(0); gen = 1; }
  const pass = boat ? passBoat : passMan, tx = kt % NX, tz = (kt - tx) / NX;
  const G2 = gen * 2, W8 = boat ? 1.05 : 1.15, cg = cgen, CG2 = cG * 2;
  hn = 0; gArr[ks] = 0; fromArr[ks] = -1; stArr[ks] = G2; hpush(ks, 0);
  let pops = 0, found = false, best = ks, bestH = 1e9;
  while (hn && pops < maxNodes) { const k = hpop(); if (stArr[k] !== G2) continue; stArr[k] = G2 + 1; pops++;
    if (k === kt) { found = true; break; }
    const i = k % NX, j = (k - i) / NX;
    { const dx = Math.abs(i - tx), dz = Math.abs(j - tz), h = dx > dz ? dx + .4142 * dz : dz + .4142 * dx; if (h < bestH) { bestH = h; best = k; } }
    const gk = gArr[k];
    for (let d = 0; d < 8; d++) { const nk = k + DI[d] + DJ[d] * NX; if (!pass(nk)) continue;
      if (d >= 4 && (!pass(k + DI[d]) || !pass(k + DJ[d] * NX))) continue;
      const ni = i + DI[d], nj = j + DJ[d];
      if (corr && cStamp[(nj >> 2) * CNX + (ni >> 2)] !== cg) continue;
      const s = stArr[nk]; if (s === G2 + 1) continue;
      const ng = Math.fround(gk + DL[d] * stepCost(nk, boat));
      if (s !== G2 || ng < gArr[nk]) { gArr[nk] = ng; fromArr[nk] = k; stArr[nk] = G2;
        const dx = Math.abs(ni - tx), dz = Math.abs(nj - tz); let h = (dx > dz ? dx + .4142 * dz : dz + .4142 * dx) * W8;
        if (corr) { const hc = coarseH(ni, nj, CG2); if (hc > h) h = hc; }
        hpush(nk, ng + h); } } }
  AR.found = found; AR.best = best; AR.pops = pops; return AR; }

/* coarse 4 m grid: mean step cost of the walkable (boatable) fine cells in each 4x4 block, dearer the more of it is shut;
   0 = none. cGo: can a man step from this block's biggest piece into that of the next one east (1), south (2); from any
   part of it into any part of the next (4, 8) */
const CNX = Math.ceil(NX / 4), CNZ = Math.ceil(NZ / 4), CN = CNX * CNZ;
let cMan = null, cBoat = null, cGo = null, cg2 = null, cFrom = null, cSt = null, cStamp = null, cgen = 0, cG = 0;
let chk = new Int32Array(4096), chf = new Float32Array(4096), chn = 0;
function buildCoarse() { cMan = new Float32Array(CN); cBoat = new Float32Array(CN); cGo = new Uint8Array(CN);
  for (let cj = 0; cj < CNZ; cj++) for (let ci = 0; ci < CNX; ci++) { let sm = 0, nm = 0, nb = 0, sb = 0;
    for (let j = cj * 4; j < cj * 4 + 4 && j < NZ; j++) for (let i = ci * 4; i < ci * 4 + 4 && i < NX; i++) { const k = j * NX + i;
      if (passMan(k)) { sm += stepCost(k, false); nm++; } if (passBoat(k)) { sb += stepCost(k, true); nb++; } }
    const c = cj * CNX + ci; cMan[c] = nm ? sm / nm * (1 + (16 - nm) / 20) : 0;
    cBoat[c] = nb >= 2 ? sb / nb : 0; }
  const all = new Uint16Array(CN), big = new Uint16Array(CN);
  for (let cj = 0; cj < CNZ; cj++) for (let ci = 0; ci < CNX; ci++) { const c = cj * CNX + ci; if (!cMan[c]) continue; let m = 0;
    for (let q = 0; q < 16; q++) { const i = ci * 4 + (q & 3), j = cj * 4 + (q >> 2); if (i < NX && j < NZ && !blk[j * NX + i]) m |= 1 << q; } all[c] = m; big[c] = bigPiece(m); }
  const E = (a, b) => (a >> 3 & b & 0x1111) !== 0, S = (a, b) => (a >> 12 & b & 15) !== 0;
  for (let c = 0; c < CN; c++) { if (!all[c]) continue; if (c % CNX < CNX - 1) cGo[c] |= (E(big[c], big[c + 1]) ? 1 : 0) | (E(all[c], all[c + 1]) ? 4 : 0); if (c + CNX < CN) cGo[c] |= (S(big[c], big[c + CNX]) ? 2 : 0) | (S(all[c], all[c + CNX]) ? 8 : 0); } }
// the coarse cost-to-goal at a fine cell, bilinear between block centres (blocks the coarse search never reached are
// left out); 0 if none
function coarseH(i, j, CG2) { const fx = (i + .5) / 4 - .5, fz = (j + .5) / 4 - .5, ci = Math.floor(fx), cj = Math.floor(fz), u = fx - ci, v = fz - cj;
  let s = 0, w = 0;
  for (let q = 0; q < 4; q++) { const a = ci + (q & 1), b = cj + (q >> 1); if (a < 0 || b < 0 || a >= CNX || b >= CNZ) continue; const c = b * CNX + a;
    if (cSt[c] < CG2) continue; const wt = ((q & 1) ? u : 1 - u) * ((q >> 1) ? v : 1 - v) + 1e-3; s += cg2[c] * wt; w += wt; }
  return w ? s / w * 1.04 : 0; }
function chpush(k, f) { if (chn >= chk.length) { const a = new Int32Array(chk.length * 2), b = new Float32Array(chk.length * 2); a.set(chk); b.set(chf); chk = a; chf = b; }
  let i = chn++; while (i) { const p = (i - 1) >> 1; if (chf[p] <= f) break; chk[i] = chk[p]; chf[i] = chf[p]; i = p; } chk[i] = k; chf[i] = f; }
function chpop() { const top = chk[0], lk = chk[--chn], lf = chf[chn]; let i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= chn) break; if (c + 1 < chn && chf[c + 1] < chf[c]) c++; if (chf[c] >= lf) break; chk[i] = chk[c]; chf[i] = chf[c]; i = c; }
  chk[i] = lk; chf[i] = lf; return top; }
// coarse A* from kt's block back to ks's block (so cg2 is the cost-to-goal, the fine search's heuristic); stamps a corridor (wide blocks either side of the route) into cStamp with cgen
let cBits = 3; const cStep = (k, di, dj) => dj ? cGo[dj > 0 ? k : k - CNX] & cBits & 10 : cGo[di > 0 ? k : k - 1] & cBits & 5;
function coarseCorridor(ks, kt, boat, wide = 2) {
  if (!cg2) { cg2 = new Float32Array(CN); cFrom = new Int32Array(CN); cSt = new Uint32Array(CN); cStamp = new Uint32Array(CN); }
  const C = boat ? cBoat : cMan;
  const ti = (ks % NX) >> 2, tj = Math.floor(ks / NX) >> 2, si = (kt % NX) >> 2, sj = Math.floor(kt / NX) >> 2, cs = sj * CNX + si, ct = tj * CNX + ti; // searched backwards: g = cost to the goal
  if (++cG > 0x7ffffff0) { cSt.fill(0); cG = 1; } const G2 = cG * 2;
  chn = 0; cg2[cs] = 0; cFrom[cs] = -1; cSt[cs] = G2; chpush(cs, 0); let found = false, pops = 0;
  while (chn && pops < 40000) { const k = chpop(); if (cSt[k] !== G2) continue; cSt[k] = G2 + 1; pops++; if (k === ct) { found = true; break; }
    const i = k % CNX, j = (k - i) / CNX, gk = cg2[k];
    for (let d = 0; d < 8; d++) { const ni = i + DI[d], nj = j + DJ[d]; if (ni < 0 || nj < 0 || ni >= CNX || nj >= CNZ) continue;
      const nk = nj * CNX + ni, c = C[nk]; if (!c || cSt[nk] === G2 + 1) continue;
      if (d >= 4 && (!C[k + DI[d]] || !C[k + DJ[d] * CNX])) continue;
      if (!boat && (d < 4 ? !cStep(k, DI[d], DJ[d]) : !(cStep(k, DI[d], 0) && cStep(k + DI[d], 0, DJ[d]) || cStep(k, 0, DJ[d]) && cStep(k + DJ[d] * CNX, DI[d], 0)))) continue;
      const ng = Math.fround(gk + DL[d] * 4 * c);
      if (cSt[nk] !== G2 || ng < cg2[nk]) { cg2[nk] = ng; cFrom[nk] = k; cSt[nk] = G2; const dx = Math.abs(ni - ti), dz = Math.abs(nj - tj); chpush(nk, ng + (dx > dz ? dx + .4142 * dz : dz + .4142 * dx) * 4.2); } } }
  if (!found) return false;
  if (++cgen > 0xfffffff0) { cStamp.fill(0); cgen = 1; }
  for (let k = ct; k !== -1; k = cFrom[k]) { const i = k % CNX, j = (k - i) / CNX;
    for (let dj = -wide; dj <= wide; dj++) for (let di = -wide; di <= wide; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < CNX && b < CNZ) cStamp[b * CNX + a] = cgen; } }
  return true; }

// a boat heading for a point it can't float at: from the last boatable cell run on toward it while there is water
// (or until ~2 m up the sand), so it grounds on the beach
function beachEnd(kt, bx, bz) { const sx = X0 + kt % NX + .5, sz = Z0 + Math.floor(kt / NX) + .5, L = Math.hypot(bx - sx, bz - sz), n = Math.ceil(L * 2);
  let px = sx, pz = sz;
  for (let s = 1; s <= n; s++) { const t = s / n, x = sx + (bx - sx) * t, z = sz + (bz - sz) * t, k = cellOf(x, z);
    if (k < 0 || blk[k] === 1 || blk[k] === 3 || onQuay(x, z) || (!dep[k] && coastD(x, z) > 2)) break; px = x; pz = z; }
  return { x: px, z: pz }; }

/* ---------- flow fields ---------- */
const FF_CACHE = [], FF_MAX = 4, FF_POOL = [];
let ffWin = 0, ffSpent = 0;
export const FLOW_STATS = { lastBuildMs: 0, lastCells: 0, slices: 0 };
/** A shared flow field toward a goal, for big group moves: dirAt(x,z[,out]) -> {x,z} unit direction (bilinear-smoothed
 *  downhill; null where it cannot reach or outside its box, or before it is ready), distAt(x,z) -> cost-metres of
 *  travel left (in street metres; Infinity unreached). ready: true once built. The build is time-sliced: reading
 *  .ready (or calling navTick) advances it by at most ~2.5 ms per 14 ms of wall time across all fields, so it never
 *  stalls a frame; callers use pathFor until it is ready. Cached by goal cell (4 kept).
 *  opts (added): from: [{x,z}] points to cover (the squads), so the box spans them and the goal (+40 m); without it
 *  the box is 200 m round the goal; sync: true builds it at once (tests, loading). */
export function flowField(gx, gz, opts = {}) {
  B(); const kg0 = cellOf(clampX(gx), clampZ(gz));
  let x0 = gx - 200, x1 = gx + 200, z0 = gz - 200, z1 = gz + 200;
  if (opts.from && opts.from.length) { x0 = x1 = gx; z0 = z1 = gz;
    for (const p of opts.from) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    x0 -= 40; x1 += 40; z0 -= 40; z1 += 40; }
  for (let c = 0; c < FF_CACHE.length; c++) { const f = FF_CACHE[c];
    if (f.kg === kg0 && f.x0 <= x0 - X0 + 1 && f.z0 <= z0 - Z0 + 1 && f.x0 + f.w >= x1 - X0 - 1 && f.z0 + f.h >= z1 - Z0 - 1 || f.kg === kg0 && !opts.from) {
      if (c) { FF_CACHE.splice(c, 1); FF_CACHE.unshift(f); } if (opts.sync) f.pump(1e9, true); return f; } }
  const f = new Field(gx, gz, kg0, x0, z0, x1, z1);
  FF_CACHE.unshift(f); if (FF_CACHE.length > FF_MAX) { const old = FF_CACHE.pop(); FF_POOL.push(old.dist); if (FF_POOL.length > 2) FF_POOL.shift(); }
  if (opts.sync) f.pump(1e9, true);
  return f; }
/** Advance pending flow-field builds by up to ms milliseconds (call once a frame if you like; reading .ready does it). */
export function navTick(ms = 2) { for (const f of FF_CACHE) if (!f.done) { f.pump(ms, true); break; } }
const FCAPN = 250000;   // cells in a flow field's box at most (1 MB of Float32)
class Field {
  constructor(gx, gz, kg, x0, z0, x1, z1) {
    this.gx = gx; this.gz = gz; this.kg = kg;
    // the box, in grid cells, capped at FCAP x FCAP round the goal
    let i0 = Math.floor(x0 - X0), i1 = Math.ceil(x1 - X0), j0 = Math.floor(z0 - Z0), j1 = Math.ceil(z1 - Z0);
    const gi = kg % NX, gj = (kg - gi) / NX;
    const area = (i1 - i0 + 1) * (j1 - j0 + 1);
    if (area > FCAPN) { const sc = Math.sqrt(FCAPN / area), w = Math.floor((i1 - i0) * sc), h = Math.floor((j1 - j0) * sc);
      // shrink round the box's centre, then slide it so the goal stays inside with 20 m to spare
      const ci = (i0 + i1) >> 1, cj = (j0 + j1) >> 1; i0 = ci - (w >> 1); j0 = cj - (h >> 1);
      i0 = Math.min(Math.max(i0, gi + 20 - w), gi - 20); j0 = Math.min(Math.max(j0, gj + 20 - h), gj - 20); i1 = i0 + w; j1 = j0 + h; }
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(NX - 1, i1); j1 = Math.min(NZ - 1, j1);
    this.x0 = i0; this.z0 = j0; this.w = i1 - i0 + 1; this.h = j1 - j0 + 1; const n = this.w * this.h;
    let d = null; for (let p = 0; p < FF_POOL.length; p++) if (FF_POOL[p].length >= n) { d = FF_POOL.splice(p, 1)[0]; break; }
    this.dist = d || new Float32Array(n); this.dist.fill(Infinity, 0, n);
    this.hk = new Int32Array(Math.min(n * 2, 1 << 17)); this.hf = new Float32Array(this.hk.length); this.hn = 0;
    this.done = false; this.ms = 0; this.cells = 0;
    const g = nearestCell(kg, 20, false);
    if (g < 0 || g % NX < i0 || g % NX > i1 || Math.floor(g / NX) < j0 || Math.floor(g / NX) > j1) { this.done = true; return; }
    const li = g % NX - i0, lj = Math.floor(g / NX) - j0; this.goalL = lj * this.w + li; this.dist[this.goalL] = 0; this.push(this.goalL, 0);
  }
  get ready() { if (!this.done) this.pump(2); return this.done; }
  push(k, f) { if (this.hn >= this.hk.length) { const a = new Int32Array(this.hk.length * 2), b = new Float32Array(this.hk.length * 2); a.set(this.hk); b.set(this.hf); this.hk = a; this.hf = b; }
    const hk = this.hk, hf = this.hf; let i = this.hn++; while (i) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hk[i] = hk[p]; hf[i] = hf[p]; i = p; } hk[i] = k; hf[i] = f; }
  pump(ms, force = false) {
    const now = performance.now();
    if (now - ffWin > 14) { ffWin = now; ffSpent = 0; }
    const budget = force ? ms : Math.min(ms, 2.5 - ffSpent); if (budget <= 0) return;
    const t0 = now, W = this.w, H = this.h, dist = this.dist, ox = this.x0, oz = this.z0;
    let it = 0;
    while (this.hn) {
      if ((++it & 31) === 0 && performance.now() - t0 > budget) break;
      const hk = this.hk, hf = this.hf, k = hk[0], f = hf[0], lk = hk[--this.hn], lf = hf[this.hn]; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= this.hn) break; if (c + 1 < this.hn && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hk[i] = hk[c]; hf[i] = hf[c]; i = c; }
      hk[i] = lk; hf[i] = lf;
      if (f > dist[k]) continue; this.cells++;
      const li = k % W, lj = (k - li) / W, gk = (lj + oz) * NX + li + ox;
      for (let d = 0; d < 8; d++) { const ni = li + DI[d], nj = lj + DJ[d]; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const nk = gk + DI[d] + DJ[d] * NX; if (blk[nk]) continue;
        if (d >= 4 && (blk[gk + DI[d]] || blk[gk + DJ[d] * NX])) continue;
        const nl = nj * W + ni, ng = Math.fround(f + DL[d] * stepCost(nk, false)); if (ng < dist[nl]) { dist[nl] = ng; this.push(nl, ng); } }
    }
    const spent = performance.now() - t0; this.ms += spent; ffSpent += spent; FLOW_STATS.slices++;
    if (!this.hn) { this.done = true; this.hk = this.hf = null; FLOW_STATS.lastBuildMs = this.ms; FLOW_STATS.lastCells = this.cells; }
  }
  /** Travel cost left (street metres, by the route costs) from x,z; Infinity if unreached / outside the box / not ready. */
  distAt(x, z) { if (!this.done) return Infinity; const li = Math.floor(x - X0) - this.x0, lj = Math.floor(z - Z0) - this.z0;
    if (li < 0 || lj < 0 || li >= this.w || lj >= this.h) return Infinity; return this.dist[lj * this.w + li]; }
  // downhill vector of one cell (sum over neighbours of the drop per metre), into _c; false if unreached
  cellDir(li, lj) { const W = this.w, H = this.h, dist = this.dist, dc = dist[lj * W + li]; if (dc === Infinity) return false;
    let vx = 0, vz = 0;
    for (let d = 0; d < 8; d++) { const ni = li + DI[d], nj = lj + DJ[d]; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const dn = dist[nj * W + ni]; if (dn >= dc) continue; const s = (dc - dn) / (DL[d] * DL[d]); vx += DI[d] * s; vz += DJ[d] * s; }
    const L = Math.hypot(vx, vz); if (L < 1e-9) { _c.x = 0; _c.z = 0; return dc === 0; } _c.x = vx / L; _c.z = vz / L; return true; }
  /** Unit direction to walk from x,z (bilinear blend of the four nearest cells' downhill directions); null if it
   *  can't reach from here. out: optional {x,z} to write into (no allocation). */
  dirAt(x, z, out) {
    if (!this.done) return null;
    const dgx = this.gx - x, dgz = this.gz - z, dg = Math.hypot(dgx, dgz);
    const fx = x - X0 - .5 - this.x0, fz = z - Z0 - .5 - this.z0, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    let vx = 0, vz = 0, wsum = 0;
    for (let c = 0; c < 4; c++) { const ci = i + (c & 1), cj = j + (c >> 1); if (ci < 0 || cj < 0 || ci >= this.w || cj >= this.h) continue;
      if (!this.cellDir(ci, cj)) continue; const wt = ((c & 1) ? u : 1 - u) * ((c >> 1) ? v : 1 - v) + 1e-4; vx += _c.x * wt; vz += _c.z * wt; wsum += wt; }
    if (!wsum) { if (dg < 1.5) { const o = out || { x: 0, z: 0 }; o.x = dg ? dgx / dg : 0; o.z = dg ? dgz / dg : 0; return o; } return null; }
    let L = Math.hypot(vx, vz);
    if (dg < 2.5 || L < 1e-6) { vx = dgx; vz = dgz; L = dg || 1; }   // on the goal cell: straight to the point
    const o = out || { x: 0, z: 0 }; o.x = vx / L; o.z = vz / L; return o; }
  /** The same by whole steps: toward the farthest in sight of the next few cells downhill. Rougher, but always nearer the
   *  goal, for the few spots where the blended directions cancel out. */
  stepAt(x, z, out) { if (!this.done) return null; const W = this.w, H = this.h, dist = this.dist; let li = Math.floor(x - X0) - this.x0, lj = Math.floor(z - Z0) - this.z0, bx = 0, bz = 0;
    if (li < 0 || lj < 0 || li >= W || lj >= H) return null;
    for (let s = 0; s < 4; s++) { let b = dist[lj * W + li], bd = -1; const gk = (lj + this.z0) * NX + li + this.x0;
      for (let d = 0; d < 8; d++) { const ni = li + DI[d], nj = lj + DJ[d]; if (ni < 0 || nj < 0 || ni >= W || nj >= H || d >= 4 && (blk[gk + DI[d]] || blk[gk + DJ[d] * NX])) continue; const v = dist[nj * W + ni]; if (v < b) { b = v; bd = d; } }
      if (bd < 0) break; li += DI[bd]; lj += DJ[bd]; const px = X0 + this.x0 + li + .5, pz = Z0 + this.z0 + lj + .5; if (s && !lineClear(x, z, px, pz)) break; bx = px - x; bz = pz - z; }
    const L = Math.hypot(bx, bz); if (L < 1e-6) return null; out.x = bx / L; out.z = bz / L; return out; }
}
const _c = { x: 0, z: 0 };

// Only the immutable field data (and the coarse grid's) crosses threads. A* scratch stays local.
export function navFields() { B(); return { blk, dep, pace, rc, clr, cMan, cBoat, cGo }; }
// The worker built its fields with the town's solids in them: info is its NAV, so addSolids here adds nothing twice.
export function adoptFields(fields, info) {
  if (blk) return;
  ({ blk, dep, pace, rc, clr, cMan, cBoat, cGo } = fields);
  Object.assign(NAV, info);
}
