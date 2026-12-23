// A ship model's triangles in the game's own frame (x starboard, y up from the waterline, z to the bow), part by part, and
// a height map of everything a man could stand on or bump into. Used by stations.mjs to find room on deck.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export async function triangles(kind) {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(join(ROOT, 'public/models', kind + '.glb')), out = [];
  for (const node of doc.getRoot().listNodes()) { const mesh = node.getMesh(); if (!mesh) continue; const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) { const P = prim.getAttribute('POSITION'), ix = prim.getIndices(), n = P.getCount(), v = new Float32Array(n * 3), e = [];
      for (let i = 0; i < n; i++) { P.getElement(i, e); const [x, y, z] = e;
        v[i * 3] = -(m[0] * x + m[4] * y + m[8] * z + m[12]); v[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; v[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]; }
      out.push({ part: node.getName(), material: prim.getMaterial()?.getName() || '', v, ix: ix ? ix.getArray() : Uint32Array.from({ length: n }, (_, i) => i) }); } }
  return out;
}

/** Columns of surface heights on a grid of step m: at(x, z) is a sorted list of [y, how level it is, part]. */
export function columns(parts, x0, x1, z0, z1, step) {
  const nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step), cells = Array.from({ length: nx * nz }, () => []);
  for (const p of parts) for (let t = 0; t < p.ix.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => p.ix[t + k] * 3), v = p.v;
    const ax = v[a], ay = v[a + 1], az = v[a + 2], bx = v[b], by = v[b + 1], bz = v[b + 2], cx = v[c], cy = v[c + 1], cz = v[c + 2];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az;
    const nxx = uy * wz - uz * wy, nyy = uz * wx - ux * wz, nzz = ux * wy - uy * wx, flat = Math.abs(nyy) / (Math.hypot(nxx, nyy, nzz) || 1);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / step - .5)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / step)), k0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / step - .5)), k1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - z0) / step));
    if (Math.abs(det) < 1e-9) { // on edge: mark the cells its line passes over
      for (let s = 0; s <= 8; s++) for (const [px, py, pz] of [[ax + ux * s / 8, ay + uy * s / 8, az + uz * s / 8], [ax + wx * s / 8, ay + wy * s / 8, az + wz * s / 8]]) { const i = Math.floor((px - x0) / step), k = Math.floor((pz - z0) / step); if (i >= 0 && i < nx && k >= 0 && k < nz) cells[k * nx + i].push([py, 0, p.part]); } continue; }
    let hit = false;
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + .5) * step, z = z0 + (k + .5) * step, l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; hit = true; cells[k * nx + i].push([l1 * ay + l2 * by + l3 * cy, flat, p.part]); }
    if (!hit) for (const [px, py, pz] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz], [(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3]]) { const i = Math.floor((px - x0) / step), k = Math.floor((pz - z0) / step); if (i >= 0 && i < nx && k >= 0 && k < nz) cells[k * nx + i].push([py, flat, p.part]); } }
  for (const c of cells) c.sort((p, q) => p[0] - q[0]);
  return { nx, nz, x0, z0, step, cells, at(x, z) { const i = Math.floor((x - x0) / step), k = Math.floor((z - z0) / step); return i < 0 || k < 0 || i >= nx || k >= nz ? [] : cells[k * nx + i]; } };
}
