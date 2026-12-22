// @ts-nocheck
// Where the port island's plants stand: the raid's own planting rules (land/view.ts: a broken jungle canopy with an
// emergent silk-cotton one tree in seven, palms along the beaches leaning out to the sea, mangrove at the river mouth,
// scrub and a few trees on the open ground, fruit trees in the town's yards; nothing on the streets, the tracks, the forts,
// bare rock or the wet sand) over the whole island (kit/island.ts ISLE), spaced for a ship's view of it: fewer, bigger
// crowns, so that from half a kilometre they close into a canopy.
// A pure function (no Babylon, no DOM): it can run in a worker. It hands back, per plant set, the copies' matrices
// (Babylon's row-vector layout, 16 floats each, in the map's own frame) and tints, sorted by the square cell they stand in
// so that a drawer can hand whole cells to the near, middle or far level (or none) by distance and view.
import { ISLE } from './island';
import * as MAP from '../terrain';

/** The plant sets: which kit plant each draws (kit/trees.ts treeKit: K[kind][variant]). */
export const PLANT_SETS = {
  broad0: ['broad', 0], broad1: ['broad', 1], broad2: ['broad', 2], broad3: ['broad', 3],
  palm0: ['palm', 0], palm1: ['palm', 1], bush0: ['bush', 0], man0: ['mangrove', 0],
};
// greens of several species (as the raid's): deep, olive, yellowish, blue-dark; the copy's colour multiplies the leaves
const GREENS = [[.9, 1, .88], [1.02, 1, .76], [1.12, 1.05, .7], [.82, .94, .95], [.95, 1.02, .82], [1.18, 1.04, .66], [.86, .9, .8]];

/* row-vector 3x3 rotations (Babylon's convention: v' = v M) */
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 1, 0, s, 0, c]; };
function rotAxis(x, y, z, t) { const L = Math.hypot(x, y, z) || 1; x /= L; y /= L; z /= L; const c = Math.cos(t), s = Math.sin(t), k = 1 - c;
  // Rodrigues (column form) transposed
  return [c + x * x * k, y * x * k + z * s, z * x * k - y * s, x * y * k - z * s, c + y * y * k, z * y * k + x * s, x * z * k + y * s, y * z * k - x * s, c + z * z * k]; }
const mul = (A, B) => { const R = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return R; };

/** The island's plants. o.density scales every count (the quality level: .6 Low, .8 Medium, 1 High); o.cell: the cells' size. */
export function islandPlants(o: any = {}) {
  const dens = o.density ?? 1, CS = o.cell ?? 60, BX = ISLE.BOX, BRIGHT = o.bright ?? 1.45;
  let s = 4242; const q = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const { hAt, coastD, kindAt } = ISLE;
  const raw = {}; for (const k in PLANT_SETS) raw[k] = { M: [], C: [], X: [], Z: [] };
  const tint = (k = 1) => { const g = (.72 + q() * .3) * k * BRIGHT, P = GREENS[Math.floor(q() * GREENS.length)]; return [P[0] * g, P[1] * g, P[2] * g, 1]; };
  const push = (key, R, sx, sy, x, y, z, col) => { const st = raw[key];
    st.M.push(R[0] * sx, R[1] * sx, R[2] * sx, 0, R[3] * sy, R[4] * sy, R[5] * sy, 0, R[6] * sx, R[7] * sx, R[8] * sx, 0, x, y, z, 1); st.C.push(...col); st.X.push(x); st.Z.push(z); };
  // a plant standing upright (a slight random lean up to `tilt` radians), turned at random
  const put = (key, x, z, sc, sy = sc, tilt = 0, col = tint(), dy = -.15) => {
    let R = rotY(q() * 6.283); if (tilt) { const a = q() * 6.283; R = mul(R, rotAxis(Math.cos(a), 0, Math.sin(a), (q() - .5) * tilt)); }
    push(key, R, sc, sy, x, hAt(x, z) + dy * sy, z, col); };
  // a palm leans out over the sand toward the water (down the slope of the distance to the shore), more near the edge
  const putPalm = (key, x, z, sc, d) => { const gx = coastD(x + 3, z) - coastD(x - 3, z), gz = coastD(x, z + 3) - coastD(x, z - 3), gl = Math.hypot(gx, gz) || 1;
    let lx = -gx / gl, lz = -gz / gl; const near = Math.max(0, 1 - d / 40), wob = (q() - .5) * 1.1, c = Math.cos(wob), sn = Math.sin(wob); [lx, lz] = [lx * c - lz * sn, lx * sn + lz * c];
    const th = near > 0 ? .06 + near * (.12 + q() * .16) : q() * .1;
    // the trunk's own curve bends toward +x: turn it to lean the same way as the tilt
    const R = mul(rotY(-Math.atan2(lz, lx)), rotAxis(lz, 0, -lx, th));
    push(key, R, sc, sc, x, hAt(x, z) - .15, z, tint(1.02)); };

  /* what keeps a spot clear: the raid's buildings and forts (with their bastions and glacis), the plaza, the bridges, the
     river, the streets, the cliff edges */
  const BLD = MAP.BUILDINGS.map(b => ({ x: b.x, z: b.z, hw: b.w / 2, hd: b.d / 2, pad: b.kind === 'fort' ? 0 : 2.5, fort: b.kind === 'fort' }));
  const FR = MAP.FORTS.map(f => ({ x: f.x, z: f.z, r: f.w * 1.4 + 16 }));
  const RV = MAP.RIVER.pts; let rx0 = 1e9, rx1 = -1e9, rz0 = 1e9, rz1 = -1e9; for (const p of RV) { rx0 = Math.min(rx0, p.x); rx1 = Math.max(rx1, p.x); rz0 = Math.min(rz0, p.z); rz1 = Math.max(rz1, p.z); }
  const TW = MAP.TOWN, inRaid = (x, z) => x > MAP.BOUNDS.x0 - 150 && x < MAP.BOUNDS.x1 + 150 && z > MAP.BOUNDS.z0 - 150 && z < MAP.BOUNDS.z1 + 150;
  function clearOf(x, z, pad, d) {
    if (!inRaid(x, z)) return true;
    for (const f of FR) if (Math.hypot(x - f.x, z - f.z) < f.r + pad) return false;
    if (x > TW.x0 - 40 && x < TW.x1 + 40 && z > TW.z0 - 40 && z < TW.z1 + 40) {
      for (const b of BLD) if (!b.fort && Math.abs(x - b.x) < b.hw + b.pad + pad && Math.abs(z - b.z) < b.hd + b.pad + pad) return false;
      if (Math.hypot(x - MAP.PLAZA.x, z - MAP.PLAZA.z) < MAP.PLAZA.r + 2 + pad || MAP.streetD(x, z) < 3 + pad) return false; }
    for (const b of MAP.BRIDGES) if (Math.hypot(x - b.x, z - b.z) < b.len / 2 + 12) return false;
    if (x > rx0 - 30 && x < rx1 + 30 && z > rz0 - 30 && z < rz1 + 30) { const rq = MAP.riverAt(x, z); if (rq.d < rq.hw + 1.5 + pad) return false; }
    if (d < 30 && ISLE.cliffNear(x, z).d < 7 + pad) return false;
    return true; }
  const slope = (x, z) => Math.hypot(hAt(x + 3, z) - hAt(x - 3, z), hAt(x, z + 3) - hAt(x, z - 3)) / 6;
  const edge = (x, z, k, e = 12) => kindAt(x + e, z) !== k || kindAt(x - e, z) !== k || kindAt(x, z + e) !== k || kindAt(x, z - e) !== k;
  const n = { tree: 0, palm: 0, bush: 0, man: 0, yard: 0 };

  /* one pass over a jittered grid: each spot keeps at most one plant, so the canopy is even, never clumped or bare */
  const J = 9.5 / Math.sqrt(dens);
  for (let gz = BX.z0; gz < BX.z1; gz += J) for (let gx = BX.x0; gx < BX.x1; gx += J) {
    const x = gx + (q() - .5) * J * .9, z = gz + (q() - .5) * J * .9, k = kindAt(x, z);
    if (k === 0 || k === 6 || k === 7 || k === 8 || k === 1 && MAP.trackD(x, z) < 3.5) continue;
    const d = coastD(x, z); if (d < 1) continue;
    const r = q();
    if (k === 3) {   // the jungle: round-headed and spreading trees, one in seven an emergent silk-cotton above them
      const sl = slope(x, z); if (sl > 1.2) continue;
      const e = edge(x, z, 3), steep = 1 - Math.max(0, Math.min(1, (sl - .8) / .4)) * .6;
      if (r < (e ? .5 : .74) * steep && clearOf(x, z, 3, d)) { const v = q(), w = v < .1 ? 2 : v < .48 ? 1 : 0, sc = (w === 2 ? .95 : 1.25) + q() * .45 - Math.min(sl, 1.2) * .15;
        put('broad' + w, x, z, sc, sc * (.88 + q() * .25), .08, tint(.95 + q() * .1)); n.tree++; }
      // the understorey between the trunks: thickets that close the canopy's gaps seen from the sea
      if ((r >= (e ? .5 : .74) * steep || q() < .35) && clearOf(x, z, 1, d)) { const bx = x + (q() - .5) * J * .6, bz = z + (q() - .5) * J * .6, sc = 2 + q() * 1.4;
        if (kindAt(bx, bz) === 3) { put('bush0', bx, bz, sc, sc * (.7 + q() * .4), 0, tint(.9), -.1); n.bush++; } }
      continue; }
    if (k === 1) {   // the beach: palms on the dry sand above the wet, leaning to the water
      if (d > 5 && d < 50 && r < .62 && clearOf(x, z, 3, d)) { putPalm('palm' + (q() < .5 ? 0 : 1), x, z, .95 + q() * .45, d); n.palm++; }
      continue; }
    if (k === 2) {   // open ground: scrub, a few trees, palms toward the shore
      if (r < (d < 45 ? .24 : .03) && clearOf(x, z, 3, d)) { putPalm('palm' + (q() < .5 ? 0 : 1), x, z, .9 + q() * .4, d); n.palm++; }
      else if (r > .9 && clearOf(x, z, 3, d)) { const sc = 1.05 + q() * .4; put('broad' + (q() < .6 ? 0 : 1), x, z, sc, sc, .08); n.tree++; }
      else if (r > .66 && clearOf(x, z, 1, d)) { const sc = 1.5 + q() * 1.1; put('bush0', x, z, sc, sc * (.7 + q() * .4), 0, tint(.9), -.1); n.bush++; }
      continue; }
    if (k === 4) {   // mangrove at the river mouth: a closed thicket on prop roots
      for (let t = 0; t < 3; t++) { const mx = x + (q() - .5) * J, mz = z + (q() - .5) * J; if (kindAt(mx, mz) !== 4) continue;
        const sc = 1 + q() * .6; put('man0', mx, mz, sc, sc, 0, tint(.85), Math.max(hAt(mx, mz), -.4) - hAt(mx, mz) - .1); n.man++; }
      continue; }
    if (k === 5) {   // fruit trees in the yards and gardens behind the houses (mango, tamarind, citrus)
      if (r < .22 && clearOf(x, z, 2, d)) { put('broad0', x, z, .6 + q() * .35); n.yard++; }   // (the round tree, small: no draws of their own)
      continue; }
  }

  /* sorted by cell: the cells' grid over the island's box, each set's copies in cell order with each cell's first copy */
  const NX = Math.ceil((BX.x1 - BX.x0) / CS), NZ = Math.ceil((BX.z1 - BX.z0) / CS), NC = NX * NZ;
  const cy0 = new Float32Array(NC).fill(1e9), cy1 = new Float32Array(NC).fill(-1e9);
  const cellOf = (x, z) => Math.min(NZ - 1, Math.max(0, Math.floor((z - BX.z0) / CS))) * NX + Math.min(NX - 1, Math.max(0, Math.floor((x - BX.x0) / CS)));
  const sets = {}, THIN = o.thin ?? { broad: .6, palm: .7, bush: .5 };
  for (const key in raw) { const st = raw[key], N = st.X.length, cell = new Int32Array(N), start = new Int32Array(NC + 1);
    for (let i = 0; i < N; i++) { const c = cell[i] = cellOf(st.X[i], st.Z[i]); start[c + 1]++; const y = st.M[i * 16 + 13]; if (y < cy0[c]) cy0[c] = y; if (y > cy1[c]) cy1[c] = y; }
    for (let c = 0; c < NC; c++) start[c + 1] += start[c];
    // (in a random order within each cell, so that any first part of a cell is spread all over it)
    const fill = start.slice(0, NC), mats = new Float32Array(N * 16), cols = new Float32Array(N * 4), perm = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(q() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (const i of perm) { const j = fill[cell[i]]++; for (let e = 0; e < 16; e++) mats[j * 16 + e] = st.M[i * 16 + e]; for (let e = 0; e < 4; e++) cols[j * 4 + e] = st.C[i * 4 + e]; }
    // seen from far off, a cell draws only its first copies (o.thin of them), their crowns grown to cover the same ground
    // and a little more (from far off the gaps between crowns open out into the ground below)
    const TH = THIN[PLANT_SETS[key][0]]; let far = null;
    if (TH) { far = new Float32Array(mats); const g = Math.sqrt(1 / TH) * (o.grow ?? 1.15), gy = Math.sqrt(g);
      for (let i = 0; i < N; i++) for (let e = 0; e < 12; e++) if ((e & 3) !== 3) far[i * 16 + e] *= (e >> 2) === 1 ? gy : g; }
    sets[key] = { n: N, mats, cols, start, far, thin: TH || 1 }; }
  // each cell's middle and bounding radius (half its diagonal, half its height range, and a tall tree's crown)
  const cells = new Float32Array(NC * 4);
  for (let c = 0; c < NC; c++) { const i = c % NX, j = (c - i) / NX, lo = cy0[c] < 1e8 ? cy0[c] : 0, hi = cy1[c] > -1e8 ? cy1[c] : 0;
    cells[c * 4] = BX.x0 + (i + .5) * CS; cells[c * 4 + 1] = (lo + hi) / 2 + 8; cells[c * 4 + 2] = BX.z0 + (j + .5) * CS; cells[c * 4 + 3] = Math.hypot(CS * .71, (hi - lo) / 2) + 16; }
  return { sets, cells, NC, CS, counts: n };
}
