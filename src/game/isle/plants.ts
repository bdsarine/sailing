// @ts-nocheck
// The port island's plants: the raid's own jungle trees, palms, scrub and mangrove (land/kit/trees.ts treeKit, with its
// leaves' wind, kit/sway.ts), placed by land/kit/plants.ts islandPlants (a pure function: ctx.prepared.plants may bring
// its result from a worker) at the distances a ship sees the island from: the kit's middle level close in, its far level
// beyond, the far trees without their trunks past a few hundred metres (they are hidden under the crowns), nothing out
// of view. Whole cells of copies move between the levels as the camera moves (copied into each level's buffers).
import { scene, B } from '../core';
import { Q } from '../../render/quality';
import { treeKit } from '../../land/kit/trees';
import { setSwayTime } from '../../land/kit/sway';
import { islandPlants, PLANT_SETS } from '../../land/kit/plants';

const V3 = B.Vector3;
/* each kind's draws: [kit level, part, from, to] metres from the camera (the quality level stretches them; 'to' of 3200
   or more: no limit). Past THIN metres a cell draws only the first part of its copies, grown bigger (kit/plants.ts). */
const THIN = 780;
const DRAWS = {
  broad: [[1, 'leaf', 0, 230], [1, 'bark', 0, 230], [2, 'leaf', 230, 3200], [2, 'bark', 230, 480]],
  palm: [[1, 'leaf', 0, 260], [1, 'bark', 0, 260], [2, 'leaf', 260, 3200], [2, 'bark', 260, 3200]],
  bush: [[1, 'leaf', 0, 1500]],
  mangrove: [[1, 'leaf', 0, 1800], [1, 'bark', 0, 500]],
};

/** Where the island's plants stand, once worked out: the raid plants the same ones (land/view.ts). */
export const PLACED = { P: null };
export function drawPlants(ctx) {
  const t0 = performance.now();
  const P = ctx.prepared?.plants || islandPlants({ density: [.6, .8, 1][Q.madeLevel] ?? 1 });
  const tP = performance.now(); PLACED.P = P;
  // the kit's middle and far levels only, its far crowns of fewer, bigger leaf cards (half the triangles, the same crown)
  const TK = treeKit(scene, { low: Q.madeLevel === 0, levels: [1, 2], kinds: ['broad', 'palm', 'bush', 'mangrove'], crown: .5 });
  const tT = performance.now(), used = new Set(), draws = [];
  for (const key in P.sets) { const st = P.sets[key]; if (!st.n) continue; const [kind, v] = PLANT_SETS[key];
    for (const [lv, part, from, to] of DRAWS[kind]) { const lvs = TK[kind][v], L = lvs[Math.min(lv, lvs.length - 1)], m0 = L && L[part]; if (!m0) continue;
      const mesh = used.has(m0) ? m0.clone(m0.name + key) : m0; used.add(mesh);
      mesh.name = 'isle_' + mesh.name; mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.receiveShadows = false;
      const M = new Float32Array(st.n * 16), C = part === 'leaf' ? new Float32Array(st.n * 4) : null;
      M.set(st.mats.subarray(0, 16)); if (C) C.set(st.cols.subarray(0, 4));
      mesh.doNotSyncBoundingInfo = true; mesh.thinInstanceSetBuffer('matrix', M, 16, false); if (C) mesh.thinInstanceSetBuffer('color', C, 4, false);
      // (one copy while switched off, for the shader compile below: an empty one would compile without its tints)
      mesh.thinInstanceCount = 1; mesh.setEnabled(false);
      draws.push({ mesh, st, from, to, M, C, cnt: 0 }); } }
  // the kit's other levels and plants are not drawn here
  for (const kind of ['broad', 'palm', 'under', 'bush', 'mangrove', 'tuft']) for (const v of TK[kind]) for (const L of v) for (const m of [L.leaf, L.bark]) if (m && !used.has(m)) m.dispose(false, false);
  const meshes = draws.map(d => d.mesh);
  const tris = Object.fromEntries(draws.map(d => [d.mesh.name, d.mesh.getTotalIndices() / 3]));
  // compile the leaves' alpha-cut shaders now rather than when a level first comes into view
  const tK = performance.now();
  for (const D of draws) D.mesh.material.forceCompilationAsync(D.mesh, { useInstances: true }).catch(() => {});

  /* the split, whenever the camera has moved a few metres or turned (or the island itself has moved) */
  const NC = P.NC, cells = P.cells, lvl = new Float32Array(NC), cw = new V3(), inv = new B.Matrix(), camL = new V3();
  let lastX = 1e9, lastY = 0, lastZ = 0, lastFx = 0, lastFy = 0, lastFz = 0, lastRoot = '', frame = 0;
  function split(cam) {
    const root = ctx.root, wm = root.getWorldMatrix(), rk = wm.m[0].toFixed(5) + wm.m[2].toFixed(5) + wm.m[12].toFixed(2) + wm.m[14].toFixed(2);
    const cp = cam.globalPosition, fw = cam.getDirection(B.Axis.Z);
    if (rk === lastRoot && Math.hypot(cp.x - lastX, cp.y - lastY, cp.z - lastZ) < 6 && fw.x * lastFx + fw.y * lastFy + fw.z * lastFz > .998) return;
    const ts = performance.now();
    lastRoot = rk; lastX = cp.x; lastY = cp.y; lastZ = cp.z; lastFx = fw.x; lastFy = fw.y; lastFz = fw.z;
    wm.invertToRef(inv); V3.TransformCoordinatesToRef(cp, inv, camL);
    const planes = B.Frustum.GetPlanes(cam.getTransformationMatrix(true)), stretch = Q.cur.lod, cull = Q.cur.cull, thinAt = THIN / stretch;
    // each cell's distance, or -1 when it is out of view (with a margin: the split waits for a turn of a few degrees)
    for (let c = 0; c < NC; c++) { const x = cells[c * 4], y = cells[c * 4 + 1], z = cells[c * 4 + 2], r = cells[c * 4 + 3];
      const d = Math.max(0, Math.hypot(x - camL.x, y - camL.y, z - camL.z) - r * .6);
      V3.TransformCoordinatesFromFloatsToRef(x, y, z, wm, cw); let vis = true;
      for (let p = 0; p < 6; p++) { const pl = planes[p], nn = pl.normal; if (nn.x * cw.x + nn.y * cw.y + nn.z * cw.z + pl.d < -r - 40) { vis = false; break; } }
      lvl[c] = vis ? d : -1; }
    for (const D of draws) { const { st, M, C } = D, from = D.from / stretch, to = D.to >= 3200 ? 1e9 : D.to * (D.to > 1000 ? cull : 1) / stretch; let k = 0;
      for (let c = 0; c < NC; c++) { const d = lvl[c]; if (d < from || d >= to) continue; const a = st.start[c]; let b = st.start[c + 1]; if (a === b) continue;
        const thin = st.far && d > thinAt, src = thin ? st.far : st.mats; if (thin) b = a + Math.ceil((b - a) * st.thin);
        M.set(src.subarray(a * 16, b * 16), k * 16); if (C) C.set(st.cols.subarray(a * 4, b * 4), k * 4); k += b - a; }
      D.cnt = k; D.mesh.setEnabled(k > 0);
      // (an empty level is switched off, never drawn with no copies: see land/view.ts lodSet)
      if (k) { D.mesh.thinInstanceCount = k; D.mesh.thinInstanceBufferUpdated('matrix'); if (C) D.mesh.thinInstanceBufferUpdated('color'); } }
    ms.split = Math.round((performance.now() - ts) * 10) / 10;
    if (SHOW) console.warn('isle plants: ' + JSON.stringify({ ...stats(), ms: ms })); }
  const SHOW = /[?&]plantstats\b/.test(location.search);
  const update = (t, cam) => { setSwayTime(t); if (cam && (++frame & 1)) split(cam); };
  const ms = { place: Math.round(tP - t0), kit: Math.round(tT - tP), setup: Math.round(tK - tT), compile: Math.round(performance.now() - tK), split: 0 };
  const stats = () => ({ tris: draws.reduce((s, D) => s + (D.mesh.isEnabled() ? D.cnt * tris[D.mesh.name] : 0), 0), draws: draws.filter(D => D.mesh.isEnabled()).length });
  globalThis.__islePlants = { counts: P.counts, tris, ms, stats };
  return { meshes, update, plants: P, draws, tris, ms, stats };
}
