// @ts-nocheck
// The raid map: a cove to land in, a small Spanish town behind the beach, jungle inland, the road to the fort east.
// An analytic height field (units, picking and the mesh all agree), the buildings with their plunder, cover,
// and a grid path-finder so crews go round houses instead of through them.
// x runs along the coast (east is +x), z inland; the sea is at negative z. Metres; water level y = 0.

export const shore = x => 6 * Math.sin(x / 95) + 4 * Math.sin(x / 41 + 1.3);
export const BOUNDS = { x0: -330, x1: 340, z1: 320 };
export const dryZ = x => shore(x) + 4;

const fract = v => v - Math.floor(v);
const hash = (x, z) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453);
export const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function vn(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** The town sits on a gentle rise; the land around it is levelled into it. */
export const TOWN = { x0: 30, x1: 235, z0: 10, z1: 222 };
function townW(x, z) { const dx = Math.max(TOWN.x0 - x, 0, x - TOWN.x1), dz = Math.max(TOWN.z0 - z, 0, z - TOWN.z1); return 1 - smooth(0, 40, Math.hypot(dx, dz)); }

export function hAt(x, z) {
  const d = z - shore(x);
  let h = d * .05; if (h < -6) h = -6 + (h + 6) * .15;                                   // beach, shelving under the sea
  h += smooth(40, 70, d) * (1 - smooth(100, 140, d)) * (2 + 1.6 * vn(x * .03, z * .03)); // dunes
  h += smooth(90, 230, d) * (vn(x * .011 + 3, z * .011) * 7 + (d - 90) * .02);           // the land behind, rising to jungle hills
  h += smooth(8, 50, d) * .35 * vn(x * .09, z * .09);
  const w = townW(x, z) * smooth(4, 18, d);
  return h + (1 + Math.max(0, d) * .016 - h) * w;
}

/* ---------- the town ----------
 x, z: centre; w along x, d along z; h: wall height; door: which side faces the street (n = +z, s = -z, e = +x, w = -x)
 loot: pieces of eight to be had; search: seconds for a full crew of 12 to break in and strip it */
export const BUILDINGS = [
  { name: 'Iglesia de San José', kind: 'church', x: 112, z: 152, w: 16, d: 28, h: 9, door: 's', loot: 4000, search: 60, what: 'church plate' },
  { name: 'Casa del Gobernador', kind: 'governor', x: 154, z: 112, w: 16, d: 20, h: 8, door: 'w', loot: 3000, search: 50, what: 'the governor’s strongbox' },
  { name: 'Casa de Aduana', kind: 'customs', x: 125, z: 36, w: 16, d: 10, h: 6, door: 's', loot: 2500, search: 45, what: 'the customs chest' },
  { name: 'Almacén de cacao', kind: 'warehouse', x: 86, z: 40, w: 24, d: 10, h: 6, door: 's', loot: 1500, search: 38, what: 'sacks of cacao' },
  { name: 'Almacén de cueros', kind: 'warehouse', x: 168, z: 38, w: 26, d: 11, h: 6, door: 's', loot: 1200, search: 38, what: 'bales of hides' },
  { name: 'La Taberna', kind: 'house', x: 72, z: 112, w: 12, d: 14, h: 5, door: 'e', loot: 350, search: 16, what: 'the tavern’s takings' },
  ...[[56, 72], [82, 76], [150, 74], [186, 80], [204, 112], [196, 146], [166, 176], [140, 196], [86, 192], [56, 160], [42, 126], [210, 182], [58, 196]]
    .map(([x, z], i) => ({ name: 'Casa', kind: 'house', x, z, w: 8 + (i % 3), d: 9 + (i % 2) * 2, h: 4.5, door: ['s', 'e', 'w', 's', 'w', 'w', 's', 's', 'e', 'e', 'e', 'w', 'e'][i],
      loot: [250, 120, 400, 0, 300, 180, 450, 90, 220, 0, 160, 300, 60][i], search: 16, what: 'what the household had' })),
];
BUILDINGS.forEach((b, i) => { b.id = i; const o = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }[b.door];
  b.dx = o[0]; b.dz = o[1]; b.doorX = b.x + o[0] * (b.w / 2 + 3); b.doorZ = b.z + o[1] * (b.d / 2 + 3); });
/** The plaza, the quay and the road east (for drawing). */
export const PLAZA = { x: 112, z: 112, r: 24 };
export const QUAY = { x: 121, z0: -34, z1: 6, w: 6 };
export const ROAD = [[176, 112], [230, 116], [290, 124], [345, 128]];
/** Where the boats come in: a quiet cove west of the town. */
export const COVE = { x: -38, z: shore(-38) + 1 };

/* ---------- cover ---------- */
export const COVER = [
  { x: -20, z: 110, r: 26, kind: 'scrub' }, { x: 8, z: 205, r: 30, kind: 'scrub' }, { x: 255, z: 62, r: 20, kind: 'scrub' },
  { x: 250, z: 215, r: 30, kind: 'scrub' }, { x: -70, z: 170, r: 28, kind: 'scrub' }, { x: 120, z: 262, r: 36, kind: 'scrub' },
  { x: -85, z: 38, r: 10, kind: 'rocks' }, { x: 28, z: 32, r: 8, kind: 'rocks' },
].map(c => ({ ...c, k: c.kind === 'rocks' ? .4 : .55 }));
const WALL = { kind: 'wall', k: .5 };
/** Cover at a point: scrub, rocks, or the lee of a wall. Returns { k } (multiplies the chance of a hit) or null. */
export function coverAt(x, z) {
  for (const c of COVER) if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) return c;
  for (const b of BUILDINGS) if (Math.abs(x - b.x) < b.w / 2 + 2.5 && Math.abs(z - b.z) < b.d / 2 + 2.5) return WALL;
  return null; }
export function inside(x, z, pad = 0) { for (const b of BUILDINGS) if (Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad) return b; return null; }
/** Push a point out of any building it has walked into. */
export function pushOut(p) { const b = inside(p.x, p.z, .45); if (!b) return;
  const ox = p.x - b.x, oz = p.z - b.z, px = b.w / 2 + .45 - Math.abs(ox), pz = b.d / 2 + .45 - Math.abs(oz);
  if (px < pz) p.x += Math.sign(ox || 1) * px; else p.z += Math.sign(oz || 1) * pz; }

/* ---------- paths: A* over a 3 m grid ---------- */
const C = 3, GX0 = BOUNDS.x0, GZ0 = -12, NX = Math.ceil((BOUNDS.x1 - GX0) / C), NZ = Math.ceil((BOUNDS.z1 + 10 - GZ0) / C);
let grid = null;
function block() { grid = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = GX0 + (i + .5) * C, z = GZ0 + (j + .5) * C;
    grid[j * NX + i] = z < dryZ(x) - 2 || inside(x, z, 1.4) ? 1 : 0; } }
const cell = (x, z) => [Math.max(0, Math.min(NX - 1, Math.floor((x - GX0) / C))), Math.max(0, Math.min(NZ - 1, Math.floor((z - GZ0) / C)))];
const free = (i, j) => i >= 0 && j >= 0 && i < NX && j < NZ && !grid[j * NX + i];
/** Straight-line walkable? (sampled every metre and a half) */
export function clear(ax, az, bx, bz) { if (!grid) block(); const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 1.5);
  for (let k = 1; k < n; k++) { const t = k / n, [i, j] = cell(ax + (bx - ax) * t, az + (bz - az) * t); if (!free(i, j)) return false; } return true; }
/** Straight-line walkable, tested against the walls themselves (finer than clear, for a single man). */
export function clearFine(ax, az, bx, bz) { const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L);
  for (let k = 1; k < n; k++) { const t = k / n; if (inside(ax + (bx - ax) * t, az + (bz - az) * t, .3)) return false; } return true; }
/** Waypoints from a to b, round the buildings; the last one is b itself. */
export function path(ax, az, bx, bz) {
  if (!grid) block();
  if (clear(ax, az, bx, bz)) return [{ x: bx, z: bz }];
  let [si, sj] = cell(ax, az), [ti, tj] = cell(bx, bz);
  if (!free(ti, tj)) { const n = nearestFree(ti, tj); if (!n) return [{ x: bx, z: bz }]; [ti, tj] = n; }
  if (!free(si, sj)) { const n = nearestFree(si, sj); if (n) [si, sj] = n; }
  const N = NX * NZ, g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N), heap = [];
  const s = sj * NX + si, t = tj * NX + ti, hh = k => { const i = k % NX, j = (k - i) / NX, dx = Math.abs(i - ti), dz = Math.abs(j - tj); return Math.max(dx, dz) + .414 * Math.min(dx, dz); };
  const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
    if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  g[s] = 0; push(s, hh(s)); let found = false, it = 0;
  while (heap.length && it++ < 60000) { const [, k] = pop(); if (closed[k]) continue; closed[k] = 1; if (k === t) { found = true; break; }
    const i = k % NX, j = (k - i) / NX;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (!free(ni, nj)) continue;
      if (di && dj && (!free(i + di, j) || !free(i, j + dj))) continue; // no cutting corners
      const nk = nj * NX + ni, ng = g[k] + (di && dj ? 1.414 : 1); if (ng < g[nk]) { g[nk] = ng; from[nk] = k; push(nk, ng + hh(nk)); } } }
  if (!found) return [{ x: bx, z: bz }];
  const cells = []; for (let k = t; k !== -1; k = from[k]) cells.push(k); cells.reverse();
  const pts = cells.map(k => { const i = k % NX, j = (k - i) / NX; return { x: GX0 + (i + .5) * C, z: GZ0 + (j + .5) * C }; });
  pts[pts.length - 1] = { x: bx, z: bz };
  // pull the string: keep only the corners we cannot see past
  const out = []; let cx = ax, cz = az, i = 0;
  while (i < pts.length) { let j = pts.length - 1; while (j > i && !clear(cx, cz, pts[j].x, pts[j].z)) j--; out.push(pts[j]); cx = pts[j].x; cz = pts[j].z; i = j + 1; }
  return out;
}
function nearestFree(i, j) { for (let r = 1; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if (free(i + di, j + dj)) return [i + di, j + dj]; return null; }
