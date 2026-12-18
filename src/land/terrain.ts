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
const LAND = [...COAST, W2(460, 700), W2(-80, 700)];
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

/* ---------- distance to the shore (signed: + on land) ---------- */
function segD(px, pz, a, b) { const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - a.x - dx * t, pz - a.z - dz * t); }
function inPoly(px, pz, Pl) { let c = false; for (let i = 0, j = Pl.length - 1; i < Pl.length; j = i++) { const a = Pl[i], b = Pl[j]; if ((a.z > pz) !== (b.z > pz) && px < (b.x - a.x) * (pz - a.z) / (b.z - a.z) + a.x) c = !c; } return c; }
function lineD(px, pz, L) { let d = 1e9; for (let i = 0; i < L.length - 1; i++) d = Math.min(d, segD(px, pz, L[i], L[i + 1])); return d; }
function coastExact(x, z) { const d = lineD(x, z, COAST); return inPoly(x, z, LAND) ? d : -d; }
const ell = (x, z, e) => ((x - e.x) / e.rx) ** 2 + ((z - e.z) / e.rz) ** 2;

/* ---------- the ground, sampled every 2 m ---------- */
const G = 2, GX0 = BOUNDS.x0 - 80, GZ0 = BOUNDS.z0 - 80, GNX = Math.ceil((BOUNDS.x1 - BOUNDS.x0 + 160) / G) + 1, GNZ = Math.ceil((BOUNDS.z1 - BOUNDS.z0 + 160) / G) + 1;
let HG = null, DG = null, KG = null;
/** Ground kinds: 0 sea, 1 beach, 2 open ground, 3 jungle, 4 mangrove, 5 town, 6 trail or road. */
export const KIND = { sea: 0, beach: 1, open: 2, jungle: 3, mangrove: 4, town: 5, track: 6 };
function townW(x, z) { const dx = Math.max(TOWN.x0 - x, 0, x - TOWN.x1), dz = Math.max(TOWN.z0 - z, 0, z - TOWN.z1); return 1 - smooth(0, 30, Math.hypot(dx, dz)); }
function build() {
  HG = new Float32Array(GNX * GNZ); DG = new Float32Array(GNX * GNZ); KG = new Uint8Array(GNX * GNZ);
  for (let j = 0; j < GNZ; j++) for (let i = 0; i < GNX; i++) {
    const x = GX0 + i * G, z = GZ0 + j * G, k = j * GNX + i, d = coastExact(x, z); DG[k] = d;
    let h;
    if (d < 0) h = Math.max(-9, d * .09);
    else {
      h = Math.min(d * .06, 1.6) + smooth(15, 70, d) * (1.2 + vn(x * .02, z * .02) * 3 + vn(x * .07 + 5, z * .07) * 1.2);
      for (const H of HILLS) { const e = ell(x, z, H); h += H.h * 1.35 * Math.exp(-1.9 * e) * smooth(5, 40, d) * (1 + .25 * Math.abs(vn(x * .045 + H.x, z * .045) * 2 - 1) * Math.exp(-e)); }
      h += Math.max(0, z - 120) * .04 * smooth(20, 80, d);
      const tw = townW(x, z) * smooth(3, 14, d); h += (2 + Math.max(0, z + 50) * .012 - h) * tw;
      const tr = Math.min(lineD(x, z, TRAIL), lineD(x, z, ROAD)); if (tr < 8) h -= (1 - tr / 8) * .4;
    }
    HG[k] = h;
    // what grows there
    let kind = d < 0 ? 0 : d < 22 ? 1 : 2;
    if (d >= 0) { const tw = townW(x, z), tr = Math.min(lineD(x, z, TRAIL), lineD(x, z, ROAD));
      if (MANGROVE.some(m => ell(x, z, m) < 1)) kind = 4;
      else if (tw > .55) kind = 5;
      else if (tr < 3.5) kind = 6;
      else if (d > 26 && (h > 5 || vn(x * .025 + 11, z * .025) > .38)) kind = 3; }
    if (d < 0 && d > -6 && MANGROVE.some(m => ell(x, z, m) < 1)) kind = 4;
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
export const PACE = [0, .9, .9, .62, .45, 1, 1];
export const paceAt = (x, z) => PACE[kindAt(x, z)] || .9;
/** A man who has stepped into the sea walks back out of it. */
export function pushAshore(p, margin = .6) { const d = coastD(p.x, p.z); if (d >= margin) return;
  const e = 1.5, gx = coastD(p.x + e, p.z) - coastD(p.x - e, p.z), gz = coastD(p.x, p.z + e) - coastD(p.x, p.z - e), L = Math.hypot(gx, gz) || 1;
  p.x += gx / L * (margin - d); p.z += gz / L * (margin - d); }
export const deep = (x, z) => hAt(x, z) < -2;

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
