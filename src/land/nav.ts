// @ts-nocheck
// Navigation for the raid's men and boats: what is walkable (and how fast), water depth, clearance (how much room there
// is: open ground, a beach, a narrow quay or alley), paths, shared flow fields for big group moves.
// World axes as terrain.ts: x east, z south, metres, water level y = 0.
//
// Everything runs on one 1 m grid over the map (BOUNDS + a 20 m margin, ~890 x 956 cells), built once, lazily, on the
// first query (or navWarm() at load: ~50-100 ms on a desktop). Per cell, typed arrays only:
//   blk  0 walkable, 1 building (+ a .35 m pad) or a sea cliff's rock, 2 deep water, 3 quay piles / edge (water beside the deck), 4 map edge
//   dep  water depth in decimetres (0 dry; the quay deck is dry)
//   pace walking pace x100 (terrain pace x wading .45), 0 = blocked
//   clr  clearance in decimetres (exact Euclidean distance transform to the nearest blocked cell; capped at 25.5 m)
// Paths: A* over the grid with pace costs (typed-array heap, generation stamps: no per-call clearing or big allocations),
// then string-pulled with line of sight (keeping ~.45 m off walls and never cutting into slower going).
// Flow fields: Dijkstra over a box round the goal (and the squads, if given), time-sliced across frames.
import { hAt, coastD, kindAt, PACE, QUAY, BOUNDS, BUILDINGS, inCliff } from './terrain';

/* ---------- the grid ---------- */
const MARGIN = 20;
export const NAV = { res: 1, x0: Math.floor(BOUNDS.x0 - MARGIN), z0: Math.floor(BOUNDS.z0 - MARGIN), nx: 0, nz: 0, built: false, buildMs: 0 };
NAV.nx = Math.ceil(BOUNDS.x1 + MARGIN - NAV.x0); NAV.nz = Math.ceil(BOUNDS.z1 + MARGIN - NAV.z0);
const X0 = NAV.x0, Z0 = NAV.z0, NX = NAV.nx, NZ = NAV.nz, N = NX * NZ;
const SHALLOW_H = -1.1;      // ground below this is deep water for a man (chest-deep and more)
const BOAT_DM = 4;           // a ship's boat needs more than .4 m of water
const WADE = .45;            // pace factor wading
const BPAD = .35;            // building pad
let blk = null, dep = null, pace = null, clr = null;
const CTAB = new Float32Array(256); for (let p = 1; p < 256; p++) CTAB[p] = 100 / p; CTAB[0] = 1e9;

export const onQuay = (x, z) => Math.abs(x - QUAY.x) < QUAY.w / 2 && z > QUAY.z0 - 1 && z < QUAY.z1 + 1;

function build() {
  const t0 = performance.now();
  blk = new Uint8Array(N); dep = new Uint8Array(N); pace = new Uint8Array(N); clr = new Uint8Array(N);
  for (let j = 0; j < NZ; j++) { const z = Z0 + j + .5;
    for (let i = 0; i < NX; i++) { const x = X0 + i + .5, k = j * NX + i, h = hAt(x, z);
      if (i === 0 || j === 0 || i === NX - 1 || j === NZ - 1) { blk[k] = 4; dep[k] = h < 0 ? Math.min(255, -h * 10) : 0; continue; }
      const p = PACE[kindAt(x, z)] || .9;
      if (h >= 0) { pace[k] = Math.round(p * 100); }
      else { dep[k] = Math.min(255, Math.round(-h * 10)); if (h < SHALLOW_H) blk[k] = 2; else pace[k] = Math.round(p * WADE * 100); } } }
  // the quay: a dry deck on piles; the water along its sides is blocked (a man doesn't step off a deck 1 m up)
  const qi0 = Math.floor(QUAY.x - QUAY.w / 2 - 1.6 - X0), qi1 = Math.ceil(QUAY.x + QUAY.w / 2 + 1.6 - X0), qj0 = Math.floor(QUAY.z0 - 2.6 - Z0), qj1 = Math.ceil(QUAY.z1 + 1 - Z0);
  for (let j = qj0; j <= qj1; j++) for (let i = qi0; i <= qi1; i++) { const x = X0 + i + .5, z = Z0 + j + .5, k = j * NX + i;
    if (onQuay(x, z)) { blk[k] = 0; dep[k] = 0; pace[k] = 100; }
    else if (dep[k] > 0 && z < QUAY.z1 + 1) { blk[k] = 3; pace[k] = 0; } }
  // buildings (rasterised, with a small pad)
  for (const b of BUILDINGS) {
    const i0 = Math.max(0, Math.floor(b.x - b.w / 2 - BPAD - X0 - .5)), i1 = Math.min(NX - 1, Math.ceil(b.x + b.w / 2 + BPAD - X0 - .5));
    const j0 = Math.max(0, Math.floor(b.z - b.d / 2 - BPAD - Z0 - .5)), j1 = Math.min(NZ - 1, Math.ceil(b.z + b.d / 2 + BPAD - Z0 - .5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = X0 + i + .5, z = Z0 + j + .5;
      if (Math.abs(x - b.x) < b.w / 2 + BPAD && Math.abs(z - b.z) < b.d / 2 + BPAD) { const k = j * NX + i; blk[k] = 1; pace[k] = 0; } } }
  // the sea cliffs: solid rock from the water back to just behind the brink, for men and boats alike
  for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NX - 1; i++) { const x = X0 + i + .5, z = Z0 + j + .5, d = coastD(x, z);
    if (d > -13 && d < 26 && inCliff(x, z)) { const k = j * NX + i; blk[k] = 1; pace[k] = 0; } }
  distanceTransform(); buildCoarse();
  NAV.built = true; NAV.buildMs = performance.now() - t0;
}
const B = () => { if (!blk) build(); };
/** Build the grids now (e.g. while the raid loads) instead of on the first query. */
export function navWarm() { B(); return NAV.buildMs; }

/* exact Euclidean distance transform (Felzenszwalb & Huttenlocher), separable: columns then rows */
function distanceTransform() {
  const INF = 1e20, M = Math.max(NX, NZ), f = new Float64Array(M), d = new Float64Array(M), v = new Int32Array(M), zz = new Float64Array(M + 1);
  const g = new Float32Array(N);
  const dt1 = n => { let k = 0; v[0] = 0; zz[0] = -INF; zz[1] = INF;
    for (let q = 1; q < n; q++) { let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= zz[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; zz[k] = s; zz[k + 1] = INF; }
    k = 0; for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; const r = q - v[k]; d[q] = r * r + f[v[k]]; } };
  for (let i = 0; i < NX; i++) { for (let j = 0; j < NZ; j++) f[j] = blk[j * NX + i] ? 0 : INF; dt1(NZ); for (let j = 0; j < NZ; j++) g[j * NX + i] = d[j]; }
  for (let j = 0; j < NZ; j++) { const o = j * NX; for (let i = 0; i < NX; i++) f[i] = g[o + i]; dt1(NX);
    for (let i = 0; i < NX; i++) { const k = o + i; clr[k] = blk[k] ? 0 : Math.min(255, Math.round((Math.sqrt(d[i]) - .5) * 10)); } }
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
export function boatable(x, z) { B(); const k = cellOf(x, z); return k >= 0 && dep[k] >= BOAT_DM && (blk[k] === 0 || blk[k] === 2); }
/** Speed factor for a man here: ground pace (jungle, mangrove...) times wading in shallow water (~.45). 0 = blocked. */
export function paceFor(x, z) { B(); const k = cellOf(x, z); return k < 0 ? 0 : pace[k] / 100; }
/** Metres from here to the nearest wall, deep water, quay edge or map edge (how much room a squad has). O(1),
 *  bilinear over the distance transform; 0 inside anything blocked. Capped at 25.5 m. */
export function clearance(x, z) { B();
  const fx = x - X0 - .5, fz = z - Z0 - .5; let i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return 0;
  const u = fx - i, w = fz - j, k = j * NX + i;
  if (!clr[k] && blk[k] || !clr[k + 1] && blk[k + 1] || !clr[k + NX] && blk[k + NX] || !clr[k + NX + 1] && blk[k + NX + 1]) { const c = cellOf(x, z); return c < 0 || blk[c] ? 0 : clr[c] / 10; }
  return ((clr[k] * (1 - u) + clr[k + 1] * u) * (1 - w) + (clr[k + NX] * (1 - u) + clr[k + NX + 1] * u) * w) / 10; }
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
const passMan = k => blk[k] === 0, passBoat = k => dep[k] >= BOAT_DM && (blk[k] === 0 || blk[k] === 2);
function nearestCell(k, r, boat) { if (k < 0) return -1; const ok = boat ? passBoat : passMan; if (ok(k)) return k;
  const ci = k % NX, cj = (k - ci) / NX; let best = -1, bd = 1e9;
  for (let rr = 1; rr <= r; rr++) { for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
      if (Math.abs(di) !== rr && Math.abs(dj) !== rr) continue; const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= NX || j >= NZ) continue;
      const q = j * NX + i, d = di * di + dj * dj; if (d < bd && ok(q)) { bd = d; best = q; } }
    if (best >= 0 && rr * rr >= bd) return best; }
  return best; }

/* ---------- line of sight ---------- */
/** Straight line walkable for a man (walls, deep water, the quay edge): grid walk every .5 m. */
export function lineClear(ax, az, bx, bz) { B(); return los(ax, az, bx, bz, 0, 1e9, false); }
// all samples walkable (or boatable), clearance >= minClr dm (relaxed near the ends) and cost no worse than lim
function los(ax, az, bx, bz, minClr, lim, boat) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L * 2); if (!n) return true;
  const ka = cellOf(ax, az), kb = cellOf(bx, bz); if (ka < 0 || kb < 0) return false;
  const mc = Math.min(minClr, clr[ka], clr[kb]);
  for (let s = 1; s < n; s++) { const t = s / n, k = cellOf(ax + (bx - ax) * t, az + (bz - az) * t);
    if (k < 0) return false;
    if (boat) { if (!passBoat(k)) return false; continue; }
    if (blk[k] || clr[k] < mc || CTAB[pace[k]] > lim) return false; }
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
  let c = CTAB[pace[k]]; if (dep[k]) c *= 1.3; if (clr[k] < 6) c *= 1.25; return c; }

/** Waypoints for a man or squad from a to b (the last is b, or the nearest walkable point to b when b itself is
 *  blocked); boat: true plans over water deep enough for a ship's boat (> ~.4 m) and may end its last leg in the
 *  shallows / on the sand of a beach. opts.maxNodes caps the search (default 250k); when the goal can't be reached
 *  the path leads as close as it got. */
export function pathFor(ax, az, bx, bz, opts = {}) {
  B(); const t0 = performance.now(), boat = !!opts.boat, pass = boat ? passBoat : passMan;
  let ks = nearestCell(cellOf(clampX(ax), clampZ(az)), 20, boat), kt0 = cellOf(clampX(bx), clampZ(bz)), kt = nearestCell(kt0, boat ? 60 : 20, boat);
  let ex = bx, ez = bz;                                    // the exact end point
  if (kt < 0 || ks < 0) { PATH_STATS.found = false; return [{ x: bx, z: bz }]; }
  if (kt !== kt0) { if (boat) { const e = beachEnd(kt, bx, bz); ex = e.x; ez = e.z; } else { ex = X0 + kt % NX + .5; ez = Z0 + Math.floor(kt / NX) + .5; } }
  const tx = kt % NX, tz = (kt - tx) / NX;
  // close and in plain sight: straight there
  const ka = cellOf(ax, az);
  if (ka >= 0 && pass(ka) && Math.hypot(ex - ax, ez - az) < 60 && los(ax, az, X0 + tx + .5, Z0 + tz + .5, 5, Math.max(stepCost(ka, boat), stepCost(kt, boat)) * 1.01, boat)) {
    PATH_STATS.pops = 0; PATH_STATS.ms = performance.now() - t0; PATH_STATS.found = true; return [{ x: ex, z: ez }]; }
  // long way: plan on the 4 m coarse grid first and search the fine grid only in a corridor round that route
  let found = false, best = ks, pops = 0;
  const far = Math.max(Math.abs(ks % NX - tx), Math.abs(Math.floor(ks / NX) - tz)) > 90;
  if (far && coarseCorridor(ks, kt, boat)) { const r = astar(ks, kt, boat, 60000, true); found = r.found; best = r.best; pops = r.pops; }
  if (!found) { const r = astar(ks, kt, boat, opts.maxNodes || 250000, false); found = r.found; best = r.best; pops += r.pops; }
  let end = found ? kt : best; if (!found) { ex = X0 + end % NX + .5; ez = Z0 + Math.floor(end / NX) + .5; }
  let n = 0; for (let k = end; k !== -1; k = fromArr[k]) { if (n >= raw.length) { const a = new Int32Array(raw.length * 2); a.set(raw); raw = a; } raw[n++] = k; }
  // raw[n-1] is the start ... raw[0] the end: string-pull
  const out = []; let cx = ax, cz = az, i = n - 1;
  const cxOf = k => X0 + k % NX + .5, czOf = k => Z0 + Math.floor(k / NX) + .5;
  if (ka !== ks) { cx = cxOf(ks); cz = czOf(ks); out.push({ x: cx, z: cz }); }
  // farthest raw cell in sight: gallop (1, 2, 4, 8 ... cells on), then bisect between the last seen and the first not
  while (i > 0) { const ck = cellOf(cx, cz) < 0 ? ks : cellOf(cx, cz), sc = stepCost(ck, boat);
    const vis = j => { const k = raw[j], x = cxOf(k), z = czOf(k); return Math.hypot(x - cx, z - cz) <= 80 && los(cx, cz, x, z, 5, Math.max(sc, stepCost(k, boat)) * 1.01, boat); };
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

/* coarse 4 m grid: mean step cost of the walkable (boatable) fine cells in each 4x4 block; 0 = none */
const CNX = Math.ceil(NX / 4), CNZ = Math.ceil(NZ / 4), CN = CNX * CNZ;
let cMan = null, cBoat = null, cg2 = null, cFrom = null, cSt = null, cStamp = null, cgen = 0, cG = 0;
let chk = new Int32Array(4096), chf = new Float32Array(4096), chn = 0;
function buildCoarse() { cMan = new Float32Array(CN); cBoat = new Float32Array(CN); cg2 = new Float32Array(CN); cFrom = new Int32Array(CN); cSt = new Uint32Array(CN); cStamp = new Uint32Array(CN);
  for (let cj = 0; cj < CNZ; cj++) for (let ci = 0; ci < CNX; ci++) { let sm = 0, nm = 0, nb = 0, sb = 0;
    for (let j = cj * 4; j < cj * 4 + 4 && j < NZ; j++) for (let i = ci * 4; i < ci * 4 + 4 && i < NX; i++) { const k = j * NX + i;
      if (passMan(k)) { sm += stepCost(k, false); nm++; } if (passBoat(k)) { sb += stepCost(k, true); nb++; } }
    const c = cj * CNX + ci; cMan[c] = nm >= 2 ? sm / nm : 0; cBoat[c] = nb >= 2 ? sb / nb : 0; } }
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
// coarse A* from kt's block back to ks's block (so cg2 is the cost-to-goal, the fine search's heuristic); stamps a corridor (2 blocks either side of the route) into cStamp with cgen
function coarseCorridor(ks, kt, boat) {
  if (!cMan) buildCoarse(); const C = boat ? cBoat : cMan;
  const ti = (ks % NX) >> 2, tj = Math.floor(ks / NX) >> 2, si = (kt % NX) >> 2, sj = Math.floor(kt / NX) >> 2, cs = sj * CNX + si, ct = tj * CNX + ti; // searched backwards: g = cost to the goal
  if (++cG > 0x7ffffff0) { cSt.fill(0); cG = 1; } const G2 = cG * 2;
  chn = 0; cg2[cs] = 0; cFrom[cs] = -1; cSt[cs] = G2; chpush(cs, 0); let found = false, pops = 0;
  while (chn && pops < 40000) { const k = chpop(); if (cSt[k] !== G2) continue; cSt[k] = G2 + 1; pops++; if (k === ct) { found = true; break; }
    const i = k % CNX, j = (k - i) / CNX, gk = cg2[k];
    for (let d = 0; d < 8; d++) { const ni = i + DI[d], nj = j + DJ[d]; if (ni < 0 || nj < 0 || ni >= CNX || nj >= CNZ) continue;
      const nk = nj * CNX + ni, c = C[nk]; if (!c || cSt[nk] === G2 + 1) continue;
      if (d >= 4 && (!C[k + DI[d]] || !C[k + DJ[d] * CNX])) continue;
      const ng = Math.fround(gk + DL[d] * 4 * c);
      if (cSt[nk] !== G2 || ng < cg2[nk]) { cg2[nk] = ng; cFrom[nk] = k; cSt[nk] = G2; const dx = Math.abs(ni - ti), dz = Math.abs(nj - tj); chpush(nk, ng + (dx > dz ? dx + .4142 * dz : dz + .4142 * dx) * 4.2); } } }
  if (!found) return false;
  if (++cgen > 0xfffffff0) { cStamp.fill(0); cgen = 1; }
  for (let k = ct; k !== -1; k = cFrom[k]) { const i = k % CNX, j = (k - i) / CNX;
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < CNX && b < CNZ) cStamp[b * CNX + a] = cgen; } }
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
 *  travel left (pace-weighted; Infinity unreached). ready: true once built. The build is time-sliced: reading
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
  /** Travel cost left (pace-weighted metres) from x,z; Infinity if unreached / outside the box / not ready. */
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
}
const _c = { x: 0, z: 0 };

// Only the immutable field data crosses threads. A* scratch stays local.
export function navFields() { B(); return { blk, dep, pace, clr }; }
export function adoptFields(fields, ms) {
  if (blk) return;
  ({ blk, dep, pace, clr } = fields);
  NAV.built = true; NAV.buildMs = ms;
  // coarseCorridor creates its coarse tables lazily.
}
